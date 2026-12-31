/**
 * atlas-three-terrain-bake — Incremental dirty-chunk & dirty-rect derived surface baking
 * (#1498 Slice 2): time-independent horizon AO, signed coastline distance field & local cavity.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts
 *
 * Packs derived channels directly into vertex attribute `aTerrainBake` (3 floats/vertex)
 * AND into the existing 512x512 RGBA `heightTex` (`R`=height, `G`=signed coast SDF,
 * `B`=horizon/hillshade relief, `A`=255) — ZERO extra `sampler2D` units, ~0 ms render overhead.
 */

import { DataUtils } from 'three';

export const TERRAIN_BAKE_COAST_MAX_WU = 24;
export const TERRAIN_BAKE_CHUNK_COAST_MAX_WU = 18;
export const TERRAIN_BAKE_HORIZON_RADIUS_CELLS = 4;
export const TERRAIN_BAKE_HALO_TEXELS = 20;

export type TerrainPixelRect = {
  readonly minCol: number;
  readonly minRow: number;
  readonly maxCol: number;
  readonly maxRow: number;
};

export type TerrainHeightTexBakeStats = {
  readonly rebakedPixels: number;
  readonly totalPixels: number;
  readonly isIncremental: boolean;
};

// Exact integer 1-ring directions (avoids diagonal rounding duplication at step=1)
const EIGHT_GRID_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

const DEFAULT_SUN_DIR: readonly [number, number, number] = [-16, 11.5, 11.5];

const finiteOr = (v: number | undefined, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

// Reusable scratch buffers to eliminate GC churn during continuous terrain sculpting
let scratchLandDist = new Float32Array(0);
let scratchSeaDist = new Float32Array(0);
let scratchHeights = new Float32Array(0);

function ensureScratch(len: number): {
  land: Float32Array;
  sea: Float32Array;
  h: Float32Array;
} {
  if (scratchLandDist.length < len) {
    scratchLandDist = new Float32Array(len);
    scratchSeaDist = new Float32Array(len);
    scratchHeights = new Float32Array(len);
  }
  return { land: scratchLandDist, sea: scratchSeaDist, h: scratchHeights };
}

function sweepChamfer(
  buf: Float32Array,
  w: number,
  h: number,
  stepX: number,
  stepZ: number,
  diag: number,
): void {
  for (let r = 0; r < h; r += 1) {
    const rowOff = r * w;
    for (let c = 0; c < w; c += 1) {
      const i = rowOff + c;
      let d = buf[i]!;
      if (c > 0) d = Math.min(d, buf[i - 1]! + stepX);
      if (r > 0) {
        d = Math.min(d, buf[i - w]! + stepZ);
        if (c > 0) d = Math.min(d, buf[i - w - 1]! + diag);
        if (c < w - 1) d = Math.min(d, buf[i - w + 1]! + diag);
      }
      buf[i] = d;
    }
  }
  for (let r = h - 1; r >= 0; r -= 1) {
    const rowOff = r * w;
    for (let c = w - 1; c >= 0; c -= 1) {
      const i = rowOff + c;
      let d = buf[i]!;
      if (c < w - 1) d = Math.min(d, buf[i + 1]! + stepX);
      if (r < h - 1) {
        d = Math.min(d, buf[i + w]! + stepZ);
        if (c < w - 1) d = Math.min(d, buf[i + w + 1]! + diag);
        if (c > 0) d = Math.min(d, buf[i + w - 1]! + diag);
      }
      buf[i] = d;
    }
  }
}

/**
 * Compute per-vertex `aTerrainBake` (`[horizonAo, coastDistNorm, cavity]`):
 * - `.x` `horizonAo` in `[0.35, 1.0]`: time-of-day-independent 8-direction horizon occlusion
 *   (safe with dynamic day/evening/night CSM lighting — no inverted moonlit slopes!)
 * - `.y` `coastDistNorm` in `[-1, 1]`: padded cross-chunk signed Chamfer distance to `waterLevel`
 * - `.z` `cavity` in `[0, 1]`: local Laplacian concavity (`0.5` flat, `< 0.5` hollow/crater)
 */
export function bakeTerrainChunkSurfaceChannels(params: {
  readonly heights: ArrayLike<number>;
  readonly resolution: number;
  readonly stepX: number;
  readonly stepZ: number;
  readonly waterLevel: number;
  readonly sunDir?: readonly [number, number, number];
  readonly sampleOutside?: (c: number, r: number) => number;
}): Float32Array {
  const { heights, resolution: res, sampleOutside } = params;
  const waterLevel = finiteOr(params.waterLevel, 0);
  const stepX = Math.max(1e-3, finiteOr(params.stepX, 1));
  const stepZ = Math.max(1e-3, finiteOr(params.stepZ, 1));
  const avgStep = 0.5 * (stepX + stepZ);
  const stride = res + 1;
  const count = stride * stride;
  const out = new Float32Array(count * 3);

  const hAt = (c: number, r: number): number => {
    if (c >= 0 && c <= res && r >= 0 && r <= res) {
      return finiteOr(heights[r * stride + c], 0);
    }
    if (sampleOutside) return finiteOr(sampleOutside(c, r), 0);
    const cc = Math.max(0, Math.min(res, c));
    const cr = Math.max(0, Math.min(res, r));
    return finiteOr(heights[cr * stride + cc], 0);
  };

  // 1) Cross-chunk padded height + SDF cache so inland/coastal borders have ZERO SDF seam
  //    and every outside height sample is fetched AT MOST ONCE (never re-sampled in the 8-dir AO march).
  //    Preserve full world-space SDF radius on fine chunks (cap 64 covers down to ~0.28 wu/cell).
  const minStep = Math.min(stepX, stepZ);
  const maxHorizonRadius = TERRAIN_BAKE_HORIZON_RADIUS_CELLS;
  const sdfPad = sampleOutside
    ? Math.max(1, Math.min(64, Math.ceil(TERRAIN_BAKE_CHUNK_COAST_MAX_WU / minStep) + 1))
    : 0;
  const pad = Math.max(sdfPad, sampleOutside ? maxHorizonRadius : 0);
  const padW = stride + pad * 2;
  const padCount = padW * padW;
  const scratch = ensureScratch(padCount);
  const hBuf = scratch.h;
  const landDist = scratch.land;
  const seaDist = scratch.sea;
  const BIG = 1e6;
  const diag = Math.hypot(stepX, stepZ);

  for (let pr = 0; pr < padW; pr += 1) {
    const r = pr - pad;
    const rowOff = pr * padW;
    for (let pc = 0; pc < padW; pc += 1) {
      const c = pc - pad;
      const h = hAt(c, r);
      const isLand = h >= waterLevel;
      const idx = rowOff + pc;
      hBuf[idx] = h;
      landDist[idx] = isLand ? BIG : 0;
      seaDist[idx] = isLand ? 0 : BIG;
    }
  }
  sweepChamfer(landDist, padW, padW, stepX, stepZ, diag);
  sweepChamfer(seaDist, padW, padW, stepX, stepZ, diag);

  const invCoastMax = 1 / TERRAIN_BAKE_CHUNK_COAST_MAX_WU;
  const subCellOffset = 0.5 * minStep;
  const hCached = (c: number, r: number): number => {
    const pc = Math.max(0, Math.min(padW - 1, c + pad));
    const pr = Math.max(0, Math.min(padW - 1, r + pad));
    return hBuf[pr * padW + pc]!;
  };

  for (let r = 0; r <= res; r += 1) {
    const pRowOff = (r + pad) * padW;
    for (let c = 0; c <= res; c += 1) {
      const idx = r * stride + c;
      const pIdx = pRowOff + (c + pad);
      const h0 = hBuf[pIdx]!;
      const hL = hCached(c - 1, r);
      const hR = hCached(c + 1, r);
      const hU = hCached(c, r - 1);
      const hD = hCached(c, r + 1);

      // 8-direction integer-ring horizon occlusion (time-independent ambient darkening)
      let occSum = 0;
      for (let d = 0; d < EIGHT_GRID_DIRS.length; d += 1) {
        const [dx, dz] = EIGHT_GRID_DIRS[d]!;
        let maxSin = 0;
        for (let step = 1; step <= maxHorizonRadius; step += 1) {
          const sc = c + dx * step;
          const sr = r + dz * step;
          const hs = hCached(sc, sr);
          const dh = hs - h0;
          if (dh > 0) {
            const distWu = Math.max(avgStep * 0.5, Math.hypot((sc - c) * stepX, (sr - r) * stepZ));
            const sinAngle = dh / Math.hypot(distWu, dh);
            if (sinAngle > maxSin) maxSin = sinAngle;
          }
        }
        occSum += maxSin;
      }
      const horizonAo = Math.max(0.35, Math.min(1, 1 - (occSum / EIGHT_GRID_DIRS.length) * 0.92));

      // Signed coastline distance normalized to [-1, 1] with sub-cell crossing offset
      const isLand = h0 >= waterLevel;
      const dRaw = isLand ? landDist[pIdx]! : seaDist[pIdx]!;
      const rawDist = dRaw >= BIG * 0.5 ? (isLand ? BIG : -BIG) : isLand ? Math.max(0, dRaw - subCellOffset) : -Math.max(0, dRaw - subCellOffset);
      const coastNorm =
        rawDist >= BIG * 0.5
          ? 1
          : rawDist <= -BIG * 0.5
            ? -1
            : Math.max(-1, Math.min(1, rawDist * invCoastMax));

      // Local Laplacian cavity (`0.5` flat, `< 0.5` concave hollow/crater, `> 0.5` ridge)
      const avgNeighbors =
        0.25 * (hL + hR + hU + hD) * 0.65 +
        0.25 * (hCached(c - 1, r - 1) + hCached(c + 1, r - 1) + hCached(c - 1, r + 1) + hCached(c + 1, r + 1)) * 0.35;
      const lap = (h0 - avgNeighbors) / Math.max(0.5, avgStep);
      const cavity = Math.max(0, Math.min(1, 0.5 + Math.max(-0.5, Math.min(0.5, lap * 0.85))));

      const o = idx * 3;
      out[o] = horizonAo;
      out[o + 1] = coastNorm;
      out[o + 2] = cavity;
    }
  }
  return out;
}

/**
 * Compute world-bounds -> clamped pixel rectangle with halo expansion.
 * Returns `null` if `dirtyWorldBounds` lies completely outside `textureBounds`.
 */
export function worldBoundsToDirtyPixelRect(params: {
  readonly dirtyWorldBounds: {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  };
  readonly textureBounds: {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  };
  readonly width: number;
  readonly height: number;
  readonly haloTexels?: number;
}): TerrainPixelRect | null {
  const { dirtyWorldBounds: d, textureBounds: b, width, height } = params;
  if (width <= 0 || height <= 0) return null;
  if (
    !Number.isFinite(d.minX) ||
    !Number.isFinite(d.maxX) ||
    !Number.isFinite(d.minZ) ||
    !Number.isFinite(d.maxZ)
  ) {
    return null;
  }
  const halo = Math.max(0, Math.floor(params.haloTexels ?? TERRAIN_BAKE_HALO_TEXELS));
  const spanX = Math.max(1e-3, b.maxX - b.minX);
  const spanZ = Math.max(1e-3, b.maxZ - b.minZ);
  const rawMinCol = Math.floor(((d.minX - b.minX) / spanX) * width) - halo;
  const rawMaxCol = Math.ceil(((d.maxX - b.minX) / spanX) * width) + halo;
  const rawMinRow = Math.floor(((d.minZ - b.minZ) / spanZ) * height) - halo;
  const rawMaxRow = Math.ceil(((d.maxZ - b.minZ) / spanZ) * height) + halo;
  if (rawMaxCol < 0 || rawMinCol >= width || rawMaxRow < 0 || rawMinRow >= height) {
    return null;
  }
  return {
    minCol: Math.max(0, Math.min(width - 1, rawMinCol)),
    maxCol: Math.max(0, Math.min(width - 1, rawMaxCol)),
    minRow: Math.max(0, Math.min(height - 1, rawMinRow)),
    maxRow: Math.max(0, Math.min(height - 1, rawMaxRow)),
  };
}

/**
 * Pack derived coastline distance field (`G`) and relief hillshade (`B`) directly
 * into the existing RGBA `heightTex` (`R` = height preserved untouched, `A` = 255).
 *
 * When `dirtyRect` is provided (the modified height rect), expands:
 * - `writeRect` by `sdfHalo` texels (every pixel whose nearest shore could change)
 * - `computeRect` by another `sdfHalo` texels (so every pixel in `writeRect` sees all shores
 *   within `TERRAIN_BAKE_COAST_MAX_WU` — guaranteeing **bit-exact parity** with a full bake!)
 */
export function bakeWorldHeightTexDerivedChannels(params: {
  readonly rgba: Uint8Array | Uint16Array;
  readonly width: number;
  readonly height: number;
  readonly heightMin: number;
  readonly heightMax: number;
  readonly waterLevel: number;
  readonly stepX: number;
  readonly stepZ: number;
  readonly dirtyRect?: TerrainPixelRect | null;
}): TerrainHeightTexBakeStats {
  const { rgba, width, height, heightMin, heightMax } = params;
  const isHalf = rgba instanceof Uint16Array;
  const waterLevel = finiteOr(params.waterLevel, 0);
  const stepX = Math.max(1e-3, finiteOr(params.stepX, 1));
  const stepZ = Math.max(1e-3, finiteOr(params.stepZ, 1));
  const minStep = Math.min(stepX, stepZ);
  const diag = Math.hypot(stepX, stepZ);
  const totalPixels = width * height;
  const sdfHalo = Math.ceil(TERRAIN_BAKE_COAST_MAX_WU / minStep) + 2;

  let writeRect: TerrainPixelRect;
  let computeRect: TerrainPixelRect;
  let isIncremental = false;

  if (params.dirtyRect) {
    const dr = params.dirtyRect;
    writeRect = {
      minCol: Math.max(0, dr.minCol - sdfHalo),
      minRow: Math.max(0, dr.minRow - sdfHalo),
      maxCol: Math.min(width - 1, dr.maxCol + sdfHalo),
      maxRow: Math.min(height - 1, dr.maxRow + sdfHalo),
    };
    const writeArea = (writeRect.maxCol - writeRect.minCol + 1) * (writeRect.maxRow - writeRect.minRow + 1);
    if (writeArea < totalPixels * 0.75) {
      isIncremental = true;
      computeRect = {
        minCol: Math.max(0, writeRect.minCol - sdfHalo),
        minRow: Math.max(0, writeRect.minRow - sdfHalo),
        maxCol: Math.min(width - 1, writeRect.maxCol + sdfHalo),
        maxRow: Math.min(height - 1, writeRect.maxRow + sdfHalo),
      };
    } else {
      writeRect = { minCol: 0, minRow: 0, maxCol: width - 1, maxRow: height - 1 };
      computeRect = writeRect;
    }
  } else {
    writeRect = { minCol: 0, minRow: 0, maxCol: width - 1, maxRow: height - 1 };
    computeRect = writeRect;
  }

  const subW = Math.max(1, computeRect.maxCol - computeRect.minCol + 1);
  const subH = Math.max(1, computeRect.maxRow - computeRect.minRow + 1);
  const subCount = subW * subH;
  const inv255 = 1 / 255;
  const hRange = heightMax - heightMin;
  const readNorm = (idx: number): number =>
    isHalf ? DataUtils.fromHalfFloat(rgba[idx] ?? 0) : (rgba[idx] ?? 0) * inv255;
  const writeChannel = (idx: number, norm01: number): void => {
    const clamped = Number.isFinite(norm01) ? Math.max(0, Math.min(1, norm01)) : 0;
    rgba[idx] = isHalf ? DataUtils.toHalfFloat(clamped) : Math.round(clamped * 255);
  };
  const alphaValue = isHalf ? DataUtils.toHalfFloat(1) : 255;

  const scratch = ensureScratch(subCount);
  const hBuf = scratch.h;
  const landDist = scratch.land;
  const seaDist = scratch.sea;
  const BIG = 1e6;

  for (let sr = 0; sr < subH; sr += 1) {
    const row = computeRect.minRow + sr;
    const rowOff = row * width;
    const sRowOff = sr * subW;
    for (let sc = 0; sc < subW; sc += 1) {
      const col = computeRect.minCol + sc;
      const hNorm = readNorm((rowOff + col) * 4);
      const h = heightMin + hNorm * hRange;
      const si = sRowOff + sc;
      hBuf[si] = h;
      const isLand = h >= waterLevel;
      landDist[si] = isLand ? BIG : 0;
      seaDist[si] = isLand ? 0 : BIG;
    }
  }

  sweepChamfer(landDist, subW, subH, stepX, stepZ, diag);
  sweepChamfer(seaDist, subW, subH, stepX, stepZ, diag);

  const sunLen = Math.hypot(DEFAULT_SUN_DIR[0], DEFAULT_SUN_DIR[1], DEFAULT_SUN_DIR[2]) || 1;
  const sx = DEFAULT_SUN_DIR[0] / sunLen;
  const sy = DEFAULT_SUN_DIR[1] / sunLen;
  const sz = DEFAULT_SUN_DIR[2] / sunLen;
  const invMax = 1 / TERRAIN_BAKE_COAST_MAX_WU;
  const inv2StepX = 1 / (2 * stepX);
  const inv2StepZ = 1 / (2 * stepZ);

  const readFullH = (c: number, r: number): number => {
    const cc = Math.max(0, Math.min(width - 1, c));
    const rr = Math.max(0, Math.min(height - 1, r));
    return heightMin + readNorm((rr * width + cc) * 4) * hRange;
  };

  let rebakedPixels = 0;
  for (let row = writeRect.minRow; row <= writeRect.maxRow; row += 1) {
    const sr = row - computeRect.minRow;
    const sRowOff = sr * subW;
    const rowOff = row * width;
    for (let col = writeRect.minCol; col <= writeRect.maxCol; col += 1) {
      const sc = col - computeRect.minCol;
      const si = sRowOff + sc;
      const isLand = hBuf[si]! >= waterLevel;
      const rawDist = isLand ? landDist[si]! : -seaDist[si]!;
      const distNorm =
        rawDist >= BIG * 0.5
          ? 1
          : rawDist <= -BIG * 0.5
            ? -1
            : Math.max(-1, Math.min(1, rawDist * invMax));
      const gNorm = distNorm * 0.5 + 0.5;

      // Anisotropic slope sampled from full rgba so zero normal seam occurs at writeRect edges
      const hL = readFullH(col - 1, row);
      const hR = readFullH(col + 1, row);
      const hU = readFullH(col, row - 1);
      const hD = readFullH(col, row + 1);
      const nx = (hL - hR) * inv2StepX;
      const nz = (hU - hD) * inv2StepZ;
      const nLen = Math.hypot(nx, 1, nz) || 1;
      const ndl = Math.max(0, (nx / nLen) * sx + (1 / nLen) * sy + (nz / nLen) * sz);
      const bNorm = 0.5 + 0.5 * ndl;

      const off = (rowOff + col) * 4;
      writeChannel(off + 1, gNorm);
      writeChannel(off + 2, bNorm);
      rgba[off + 3] = alphaValue;
      rebakedPixels += 1;
    }
  }
  return {
    rebakedPixels,
    totalPixels,
    isIncremental,
  };
}
