/**
 * atlas-heightfield — ATL2-D04 editable heightfield chunks (canonical terrain).
 * Location: src/domains/world/atlas/atlas-heightfield.ts
 *
 * Pure domain — no React / Host. Heights live on UnifiedCanvasDoc; polygons
 * remain untouched. Versioned chunk + brush ops + shore/water rules.
 */

export const ATLAS_HEIGHTFIELD_FORMAT = 'sagatree-atlas-heightfield-v1' as const;
export const ATLAS_HEIGHTFIELD_VERSION = 1 as const;

/** Absolute height clamp (world units). Extreme values rejected on parse. */
export const ATLAS_HEIGHT_MIN = -120;
export const ATLAS_HEIGHT_MAX = 450;
export const ATLAS_HEIGHTFIELD_MAX_CELLS = 128 * 128;
/** Cover product 0–1000 frame (PRODUCT_WORLD_RECT) with one sheet. */
export const ATLAS_HEIGHTFIELD_DEFAULT_CELL = 20;
export const ATLAS_HEIGHTFIELD_DEFAULT_SIZE = 50;
export const ATLAS_HEIGHTFIELD_DEFAULT_WATER = 0;
export const ATLAS_HEIGHTFIELD_MAP_EXTENT = 1000;
export const ATLAS_HEIGHTFIELD_BIOME_MAX_CODE = 7;

export type AtlasHeightBrushMode = 'raise' | 'lower' | 'smooth' | 'flatten';

export type AtlasSculptStrengthPresetId = 'fine' | 'normal' | 'mountain';

export const ATLAS_SCULPT_STRENGTH_PRESETS: Readonly<Record<AtlasSculptStrengthPresetId, number>> = {
  fine: 1.5,
  normal: 6.0,
  mountain: 22.0,
};

export type AtlasHeightfieldAssetRef = {
  readonly kind: 'inline' | 'host-asset';
  /** Host asset id when kind=host-asset; otherwise omitted. */
  readonly assetId?: string;
  readonly version: number;
};

export type AtlasHeightfield = {
  readonly format: typeof ATLAS_HEIGHTFIELD_FORMAT;
  readonly version: typeof ATLAS_HEIGHTFIELD_VERSION;
  readonly assetRef: AtlasHeightfieldAssetRef;
  /** World X of cell (0,0) corner. */
  readonly originX: number;
  /** World Z of cell (0,0) corner. */
  readonly originZ: number;
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  /** Row-major heights, length === cols * rows. */
  readonly heights: readonly number[];
  /** Shore / water plane; cells below are water-classified. */
  readonly waterLevel: number;
  /** Optional persisted per-cell biome codes (0=auto, 1..7 explicit biome, length === cols * rows). */
  readonly biomeMask?: readonly number[];
  /** Optional persisted per-cell biome blend weights (0..100, length === cols * rows). */
  readonly biomeWeights?: readonly number[];
  /** Optional deterministic seed for feathered biome transition noise (#1310). */
  readonly biomeSeed?: number;
  /**
   * True when lazily created exclusively to hold `biomeMask`/`biomeWeights` without authored
   * elevation — renderers keep procedural or parent relief while sampling biome masks (#1310).
   */
  readonly biomeOnly?: boolean;
  /**
   * True when `heights` store additive elevation deltas relative to a canonical base relief
   * (e.g. Terra Cona `3400×3400` expandable ocean/continent world), rather than absolute Y.
   */
  readonly deltaMode?: boolean;
  /** Optional world-projection version stamp (e.g. `3` for Terra Cona `1.281:1` aspect). */
  readonly projectionVersion?: number;
};

export type AtlasHeightBrushStroke = {
  readonly mode: AtlasHeightBrushMode;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly strength: number;
  /** Flatten target height when mode=flatten. */
  readonly targetHeight?: number;
  /** Flat inner plateau fraction (0..0.85, default 0.45) for mode=flatten (#1311). */
  readonly plateauRatio?: number;
  /** Optional base relief sampler when sculpting a `deltaMode` heightfield. */
  readonly baseElevationSampler?: (x: number, z: number) => number;
};

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

export function clampAtlasHeight(h: number): number {
  return Math.min(ATLAS_HEIGHT_MAX, Math.max(ATLAS_HEIGHT_MIN, h));
}

export function emptyAtlasHeightfield(seed?: Partial<AtlasHeightfield>): AtlasHeightfield {
  const cols = seed?.cols && seed.cols > 0 ? Math.min(128, Math.floor(seed.cols)) : ATLAS_HEIGHTFIELD_DEFAULT_SIZE;
  const rows = seed?.rows && seed.rows > 0 ? Math.min(128, Math.floor(seed.rows)) : ATLAS_HEIGHTFIELD_DEFAULT_SIZE;
  const cellSize =
    seed?.cellSize && seed.cellSize > 0 ? seed.cellSize : ATLAS_HEIGHTFIELD_DEFAULT_CELL;
  const len = cols * rows;
  const heights =
    seed?.heights && seed.heights.length === len
      ? seed.heights.map((h) => clampAtlasHeight(finite(h) ? h : 0))
      : Array.from({ length: len }, () => 0);
  /* Default origin covers the product map frame [0, extent] unless overridden. */
  const defaultOrigin = 0;
  const biomeMask =
    seed?.biomeMask && seed.biomeMask.length === len
      ? seed.biomeMask.map((c) =>
          finite(c) ? Math.max(0, Math.min(ATLAS_HEIGHTFIELD_BIOME_MAX_CODE, Math.round(c))) : 0,
        )
      : undefined;
  const biomeWeights =
    seed?.biomeWeights && seed.biomeWeights.length === len
      ? seed.biomeWeights.map((w) => (finite(w) ? Math.max(0, Math.min(100, Math.round(w))) : 0))
      : undefined;
  const biomeSeed = finite(seed?.biomeSeed) ? Math.round(seed.biomeSeed) : undefined;
  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: seed?.assetRef ?? { kind: 'inline', version: ATLAS_HEIGHTFIELD_VERSION },
    originX: finite(seed?.originX) ? seed.originX : defaultOrigin,
    originZ: finite(seed?.originZ) ? seed.originZ : defaultOrigin,
    cellSize,
    cols,
    rows,
    heights,
    waterLevel: finite(seed?.waterLevel) ? seed.waterLevel : ATLAS_HEIGHTFIELD_DEFAULT_WATER,
    ...(biomeMask ? { biomeMask } : {}),
    ...(biomeWeights ? { biomeWeights } : {}),
    ...(biomeSeed !== undefined ? { biomeSeed } : {}),
    ...(seed?.deltaMode ? { deltaMode: true } : {}),
    ...(finite(seed?.projectionVersion) && Number.isInteger(seed.projectionVersion) && seed.projectionVersion >= 1
      ? { projectionVersion: seed.projectionVersion }
      : {}),
  };
}

export function parseAtlasHeightfield(raw: unknown): AtlasHeightfield | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.format !== ATLAS_HEIGHTFIELD_FORMAT) return null;
  if (o.version !== ATLAS_HEIGHTFIELD_VERSION) return null;
  if (!finite(o.originX) || !finite(o.originZ) || !finite(o.cellSize) || o.cellSize <= 0) return null;
  if (!finite(o.cols) || !finite(o.rows)) return null;
  const cols = Math.floor(o.cols);
  const rows = Math.floor(o.rows);
  if (cols < 2 || rows < 2 || cols * rows > ATLAS_HEIGHTFIELD_MAX_CELLS) return null;
  if (!Array.isArray(o.heights) || o.heights.length !== cols * rows) return null;
  const heights: number[] = [];
  for (const h of o.heights) {
    if (!finite(h) || h < ATLAS_HEIGHT_MIN || h > ATLAS_HEIGHT_MAX) return null;
    heights.push(h);
  }
  let assetRef: AtlasHeightfieldAssetRef = { kind: 'inline', version: ATLAS_HEIGHTFIELD_VERSION };
  if (o.assetRef != null && typeof o.assetRef === 'object' && !Array.isArray(o.assetRef)) {
    const ar = o.assetRef as Record<string, unknown>;
    if (ar.kind === 'host-asset' && typeof ar.assetId === 'string' && ar.assetId.length > 0) {
      assetRef = {
        kind: 'host-asset',
        assetId: ar.assetId,
        version: finite(ar.version) ? Math.floor(ar.version) : ATLAS_HEIGHTFIELD_VERSION,
      };
    } else if (ar.kind === 'inline') {
      assetRef = {
        kind: 'inline',
        version: finite(ar.version) ? Math.floor(ar.version) : ATLAS_HEIGHTFIELD_VERSION,
      };
    } else {
      return null;
    }
  }
  let biomeMask: number[] | undefined;
  if (o.biomeMask !== undefined) {
    if (!Array.isArray(o.biomeMask) || o.biomeMask.length !== cols * rows) return null;
    biomeMask = [];
    for (const c of o.biomeMask) {
      if (!finite(c) || !Number.isInteger(c) || c < 0 || c > ATLAS_HEIGHTFIELD_BIOME_MAX_CODE) {
        return null;
      }
      biomeMask.push(c);
    }
  }
  let biomeWeights: number[] | undefined;
  if (o.biomeWeights !== undefined) {
    if (!Array.isArray(o.biomeWeights) || o.biomeWeights.length !== cols * rows) return null;
    biomeWeights = [];
    for (const w of o.biomeWeights) {
      if (!finite(w) || !Number.isInteger(w) || w < 0 || w > 100) return null;
      biomeWeights.push(w);
    }
  }
  let biomeSeed: number | undefined;
  if (o.biomeSeed !== undefined) {
    if (!finite(o.biomeSeed) || !Number.isInteger(o.biomeSeed)) return null;
    biomeSeed = o.biomeSeed;
  }
  let projectionVersion: number | undefined;
  if (o.projectionVersion !== undefined) {
    if (!finite(o.projectionVersion) || !Number.isInteger(o.projectionVersion) || o.projectionVersion < 1) {
      return null;
    }
    projectionVersion = o.projectionVersion;
  }
  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef,
    originX: o.originX,
    originZ: o.originZ,
    cellSize: o.cellSize,
    cols,
    rows,
    heights,
    waterLevel: finite(o.waterLevel) ? o.waterLevel : ATLAS_HEIGHTFIELD_DEFAULT_WATER,
    ...(biomeMask ? { biomeMask } : {}),
    ...(biomeWeights ? { biomeWeights } : {}),
    ...(biomeSeed !== undefined ? { biomeSeed } : {}),
    ...(o.biomeOnly === true && o.deltaMode !== true ? { biomeOnly: true } : {}),
    ...(o.deltaMode === true ? { deltaMode: true } : {}),
    ...(projectionVersion !== undefined ? { projectionVersion } : {}),
  };
}

export function serializeAtlasHeightfield(hf: AtlasHeightfield): AtlasHeightfield {
  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { ...hf.assetRef },
    originX: hf.originX,
    originZ: hf.originZ,
    cellSize: hf.cellSize,
    cols: hf.cols,
    rows: hf.rows,
    heights: [...hf.heights],
    waterLevel: hf.waterLevel,
    ...(hf.biomeMask ? { biomeMask: [...hf.biomeMask] } : {}),
    ...(hf.biomeWeights ? { biomeWeights: [...hf.biomeWeights] } : {}),
    ...(hf.biomeSeed !== undefined ? { biomeSeed: hf.biomeSeed } : {}),
    ...(hf.biomeOnly ? { biomeOnly: true } : {}),
    ...(hf.deltaMode ? { deltaMode: true } : {}),
    ...(hf.projectionVersion !== undefined ? { projectionVersion: hf.projectionVersion } : {}),
  };
}

export function snapshotAtlasHeightfield(hf: AtlasHeightfield): AtlasHeightfield {
  return serializeAtlasHeightfield(hf);
}

export function heightfieldIndex(cols: number, col: number, row: number): number {
  return row * cols + col;
}

export function sampleHeightfield(hf: AtlasHeightfield, x: number, z: number): number {
  const u = (x - hf.originX) / hf.cellSize;
  const v = (z - hf.originZ) / hf.cellSize;
  const c0 = Math.floor(u);
  const r0 = Math.floor(v);
  if (c0 < 0 || r0 < 0 || c0 >= hf.cols - 1 || r0 >= hf.rows - 1) return 0;
  const tx = u - c0;
  const ty = v - r0;
  const i00 = heightfieldIndex(hf.cols, c0, r0);
  const i10 = heightfieldIndex(hf.cols, c0 + 1, r0);
  const i01 = heightfieldIndex(hf.cols, c0, r0 + 1);
  const i11 = heightfieldIndex(hf.cols, c0 + 1, r0 + 1);
  const h00 = hf.heights[i00] ?? 0;
  const h10 = hf.heights[i10] ?? 0;
  const h01 = hf.heights[i01] ?? 0;
  const h11 = hf.heights[i11] ?? 0;
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * ty;
}

export function isWaterCell(hf: AtlasHeightfield, col: number, row: number): boolean {
  const i = heightfieldIndex(hf.cols, col, row);
  const h = hf.heights[i];
  return finite(h) && h < hf.waterLevel;
}

/**
 * Shore rule: cells that were submerged stay below waterLevel unless leaveWater.
 * Also clamps candidates that would cross the shore from dry→wet without leaveWater
 * only when previously submerged (raise cannot create land from water).
 */
export function applyShoreRule(
  height: number,
  waterLevel: number,
  opts?: { readonly leaveWater?: boolean; readonly wasSubmerged?: boolean },
): number {
  const h = clampAtlasHeight(height);
  if (opts?.leaveWater) return h;
  if (opts?.wasSubmerged) return Math.min(h, waterLevel - 0.01);
  if (h < waterLevel) return Math.min(h, waterLevel - 0.01);
  return h;
}

export function applyHeightBrush(
  hf: AtlasHeightfield,
  stroke: AtlasHeightBrushStroke,
): AtlasHeightfield {
  if (!finite(stroke.x) || !finite(stroke.z) || !finite(stroke.radius) || stroke.radius <= 0) {
    return hf;
  }
  const strength = finite(stroke.strength) ? stroke.strength : 1;
  const radius = stroke.radius;
  const next = hf.heights.slice();
  const r2 = radius * radius;
  let changed = false;
  for (let row = 0; row < hf.rows; row++) {
    for (let col = 0; col < hf.cols; col++) {
      const cx = hf.originX + (col + 0.5) * hf.cellSize;
      const cz = hf.originZ + (row + 0.5) * hf.cellSize;
      const dx = cx - stroke.x;
      const dz = cz - stroke.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      const u = Math.sqrt(d2) / radius;
      let falloff: number;
      if (stroke.mode === 'flatten') {
        const plateau = finite(stroke.plateauRatio)
          ? Math.max(0, Math.min(0.85, stroke.plateauRatio))
          : 0.45;
        if (u <= plateau) {
          falloff = 1;
        } else {
          const rim = Math.max(0, Math.min(1, 1 - (u - plateau) / Math.max(1e-4, 1 - plateau)));
          falloff = rim * rim * (3 - 2 * rim);
        }
      } else {
        const w = 1 - u;
        falloff = w * w;
      }
      const i = heightfieldIndex(hf.cols, col, row);
      const cur = next[i] ?? 0;
      let h = cur;
      if (hf.deltaMode === true) {
        const sampler = stroke.baseElevationSampler;
        const baseElev = sampler ? sampler(cx, cz) : 0;
        if (stroke.mode === 'raise') {
          h = clampAtlasHeight(cur + strength * falloff);
        } else if (stroke.mode === 'lower') {
          h = clampAtlasHeight(cur - strength * falloff);
        } else if (stroke.mode === 'flatten') {
          const target = finite(stroke.targetHeight) ? stroke.targetHeight : baseElev + cur;
          const desiredDelta = clampAtlasHeight(target - baseElev);
          h = clampAtlasHeight(cur + (desiredDelta - cur) * Math.min(1, strength * falloff));
        } else {
          // smooth — average 3×3 neighborhood of combined elevation (reads immutable hf.heights)
          let sum = 0;
          let n = 0;
          for (let rr = row - 1; rr <= row + 1; rr++) {
            for (let cc = col - 1; cc <= col + 1; cc++) {
              if (rr < 0 || cc < 0 || rr >= hf.rows || cc >= hf.cols) continue;
              const ncx = hf.originX + (cc + 0.5) * hf.cellSize;
              const ncz = hf.originZ + (rr + 0.5) * hf.cellSize;
              const idx = heightfieldIndex(hf.cols, cc, rr);
              sum += (sampler ? sampler(ncx, ncz) : 0) + (hf.heights[idx] ?? 0);
              n++;
            }
          }
          const avg = n > 0 ? sum / n : baseElev + cur;
          const desiredDelta = clampAtlasHeight(avg - baseElev);
          h = clampAtlasHeight(cur + (desiredDelta - cur) * Math.min(1, strength * falloff));
        }
        // Keep JSON payloads compact for 128×128 expandable delta heightfields (<< 1 MB).
        h = Math.round(h * 100) / 100;
        if (h === 0) h = 0;
      } else {
        const wasSubmerged = cur < hf.waterLevel;
        if (stroke.mode === 'raise') {
          h = cur + strength * falloff;
        } else if (stroke.mode === 'lower') {
          h = cur - strength * falloff;
        } else if (stroke.mode === 'flatten') {
          const target = finite(stroke.targetHeight) ? stroke.targetHeight : 0;
          h = cur + (target - cur) * Math.min(1, strength * falloff);
        } else {
          // smooth — average 3×3 neighborhood
          let sum = 0;
          let n = 0;
          for (let rr = row - 1; rr <= row + 1; rr++) {
            for (let cc = col - 1; cc <= col + 1; cc++) {
              if (rr < 0 || cc < 0 || rr >= hf.rows || cc >= hf.cols) continue;
              sum += next[heightfieldIndex(hf.cols, cc, rr)] ?? 0;
              n++;
            }
          }
          const avg = n > 0 ? sum / n : cur;
          h = cur + (avg - cur) * Math.min(1, strength * falloff);
        }
        h = applyShoreRule(h, hf.waterLevel, { wasSubmerged });
      }
      if (h !== cur) {
        next[i] = h;
        changed = true;
      }
    }
  }
  if (!changed) return hf;
  const { biomeOnly: _dropBiomeOnly, ...rest } = hf;
  return {
    ...rest,
    heights: next,
    assetRef: { ...hf.assetRef, version: hf.assetRef.version + 1 },
  };
}

/** Zero all heights (delete hill) and clear biome masks while keeping chunk frame. */
export function clearAtlasHeightfield(hf: AtlasHeightfield): AtlasHeightfield {
  const zeros = Array.from({ length: hf.cols * hf.rows }, () => 0);
  const { biomeMask: _bm, biomeWeights: _bw, biomeOnly: _bo, ...rest } = hf;
  return {
    ...rest,
    heights: zeros,
    assetRef: { ...hf.assetRef, version: hf.assetRef.version + 1 },
  };
}

/** Build triangle list for 3D mesh (y-up): [x,y,z] verts as flat quads → 2 tris. */
export function heightfieldMeshTriangles(
  hf: AtlasHeightfield,
): readonly (readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]])[] {
  return heightfieldChunkMeshTriangles(hf, {
    minCol: 0,
    maxCol: hf.cols - 1,
    minRow: 0,
    maxRow: hf.rows - 1,
    stride: 1,
  });
}

export type AtlasHeightfieldChunkWindow = {
  readonly minCol: number;
  readonly maxCol: number;
  readonly minRow: number;
  readonly maxRow: number;
  readonly stride?: number;
};

/**
 * Chunk-subset + LOD-stride triangulation of an `AtlasHeightfield` (Phase 1.3).
 * Never truncates chunk boundary edges (`maxCol`/`maxRow` clamped cleanly).
 */
export function heightfieldChunkMeshTriangles(
  hf: AtlasHeightfield,
  window: AtlasHeightfieldChunkWindow,
): readonly (readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]])[] {
  if (hf.cols < 2 || hf.rows < 2) return [];
  const stride = Math.max(1, Math.floor(window.stride ?? 1));
  const minCol = Math.max(0, Math.min(hf.cols - 2, Math.floor(window.minCol)));
  const maxCol = Math.max(minCol + 1, Math.min(hf.cols - 1, Math.floor(window.maxCol)));
  const minRow = Math.max(0, Math.min(hf.rows - 2, Math.floor(window.minRow)));
  const maxRow = Math.max(minRow + 1, Math.min(hf.rows - 1, Math.floor(window.maxRow)));

  const tris: [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ][] = [];
  for (let row = minRow; row < maxRow; row += stride) {
    const r1 = Math.min(maxRow, row + stride);
    for (let col = minCol; col < maxCol; col += stride) {
      const c1 = Math.min(maxCol, col + stride);
      const x0 = hf.originX + col * hf.cellSize;
      const z0 = hf.originZ + row * hf.cellSize;
      const x1 = hf.originX + c1 * hf.cellSize;
      const z1 = hf.originZ + r1 * hf.cellSize;
      const y00 = hf.heights[heightfieldIndex(hf.cols, col, row)] ?? 0;
      const y10 = hf.heights[heightfieldIndex(hf.cols, c1, row)] ?? 0;
      const y01 = hf.heights[heightfieldIndex(hf.cols, col, r1)] ?? 0;
      const y11 = hf.heights[heightfieldIndex(hf.cols, c1, r1)] ?? 0;
      const p00: [number, number, number] = [x0, y00, z0];
      const p10: [number, number, number] = [x1, y10, z0];
      const p01: [number, number, number] = [x0, y01, z1];
      const p11: [number, number, number] = [x1, y11, z1];
      tris.push([p00, p10, p11]);
      tris.push([p00, p11, p01]);
    }
  }
  return tris;
}

export function heightfieldContentFingerprint(hf: AtlasHeightfield | null | undefined): string {
  if (!hf) return 'hf:none';
  let sum = 0;
  for (let i = 0; i < hf.heights.length; i++) sum += (hf.heights[i] ?? 0) * (i + 1);
  let biomeSuffix = '';
  if (hf.biomeMask) {
    let maskSum = 0;
    let weightSum = 0;
    for (let i = 0; i < hf.biomeMask.length; i++) {
      maskSum += (hf.biomeMask[i] ?? 0) * ((i % 97) + 1);
      weightSum += (hf.biomeWeights?.[i] ?? 0) * ((i % 89) + 1);
    }
    biomeSuffix = `:bm${maskSum}:${weightSum}:${hf.biomeSeed ?? 0}`;
  }
  const modeSuffix = `${hf.biomeOnly ? ':biomeOnly' : ''}${hf.deltaMode ? ':delta' : ''}${hf.projectionVersion ? `:pv${hf.projectionVersion}` : ''}`;
  return `hf:${hf.cols}x${hf.rows}:${hf.cellSize}:${hf.waterLevel}:${hf.assetRef.version}:${sum.toFixed(3)}${modeSuffix}${biomeSuffix}`;
}
