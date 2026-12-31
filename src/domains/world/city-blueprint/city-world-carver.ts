/**
 * city-world-carver — Pure domain local terrain carving, surface weights & water depth
 * compiler for integrating CityBlueprintV1 directly into the unified world heightfield.
 * Location: src/domains/world/city-blueprint/city-world-carver.ts
 *
 * Pure domain module: zero React, Three.js, DOM, HTTP, or city hardcodes.
 */

import type { CityBlueprintPoint2D, CityBlueprintV1 } from './types.ts';

export type CityWorldCarver = {
  readonly slug: string;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly boundsMinX: number;
  readonly boundsMinZ: number;
  readonly boundsMaxX: number;
  readonly boundsMaxZ: number;
  readonly resolution: number;
  readonly waterLevel: number;
  readonly urbanY: number;
  /** Target carved elevation in world Y units (`resolution * resolution`). */
  readonly targetHeights: Float32Array;
  /** Carving blend weight `0..1` (`resolution * resolution`), feathered at city perimeter. */
  readonly blendWeights: Float32Array;
  /** Local water mask: 0=dry, 1=lake, 2=canal, 3=island. */
  readonly waterMask: Uint8Array;
  /** Packed RGBA surface weights `0..255`: [cityCobble, street, park, waterbed]. */
  readonly surfaceWeights: Uint8Array;
  /** Diagnostic counts for tests/telemetry. */
  readonly lakeCells: number;
  readonly canalCells: number;
  readonly islandCells: number;
  readonly bridgeSpans: ReadonlyArray<{
    readonly wx: number;
    readonly wz: number;
    readonly rotRad: number;
    readonly halfLen: number;
    readonly halfWidth: number;
    readonly deckY: number;
  }>;
};

export type CompileCityWorldCarverInput = {
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly baseUrbanY: number;
  readonly waterLevel?: number;
  readonly resolution?: number;
  /** Optional uncarved world elevation sampler so existing deep lakes/oceans stay untouched. */
  readonly sampleBaseElevation?: (wx: number, wz: number) => number;
};

const DEG2RAD = Math.PI / 180;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

function pointInRing(x: number, z: number, ring: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function ringBounds(ring: ReadonlyArray<readonly [number, number]>) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function distToSegSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  lenSq: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function bpPointToWorld(
  pt: CityBlueprintPoint2D,
  bw: number,
  bh: number,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): readonly [number, number] {
  return [
    anchorX + (pt[0] / bw - 0.5) * worldDiameter,
    anchorZ + (pt[1] / bh - 0.5) * worldDiameter,
  ];
}

/**
 * Compiles a local high-res (`256×256` default) terrain carving + surface-weight grid
 * for a single `CityBlueprintV1` anchored directly in Terra Cona world coordinates.
 */
export function compileCityWorldCarver(input: CompileCityWorldCarverInput): CityWorldCarver {
  const { bp, anchorX, anchorZ, worldDiameter } = input;
  const resolution = Math.max(64, Math.min(512, Math.round(input.resolution ?? 256)));
  const waterLevel = input.waterLevel ?? 0;
  const urbanY = Math.max(waterLevel + 0.9, Math.min(waterLevel + 24, input.baseUrbanY));
  const bw = Math.max(1, bp.bounds.width);
  const bh = Math.max(1, bp.bounds.height);
  const unitPerCu = worldDiameter / bw;
  // Slightly wider than blueprint bounds so city edges feather naturally into continent relief.
  const pad = worldDiameter * 0.14;
  const halfSpan = worldDiameter * 0.5 + pad;
  const boundsMinX = anchorX - halfSpan;
  const boundsMaxX = anchorX + halfSpan;
  const boundsMinZ = anchorZ - halfSpan;
  const boundsMaxZ = anchorZ + halfSpan;
  const span = halfSpan * 2;
  const cell = span / (resolution - 1);

  const count = resolution * resolution;
  const targetHeights = new Float32Array(count);
  const blendWeights = new Float32Array(count);
  const waterMask = new Uint8Array(count);
  const surfaceWeights = new Uint8Array(count * 4);
  const cityMask = new Uint8Array(count);
  const sampleBase = input.sampleBaseElevation;
  const baseElevs = sampleBase ? new Float32Array(count) : null;
  if (sampleBase && baseElevs) {
    for (let iz = 0; iz < resolution; iz += 1) {
      const wz = boundsMinZ + iz * cell;
      const row = iz * resolution;
      for (let ix = 0; ix < resolution; ix += 1) {
        baseElevs[row + ix] = sampleBase(boundsMinX + ix * cell, wz);
      }
    }
  }

  const worldToIdx = (wx: number, wz: number): readonly [number, number] => [
    Math.max(0, Math.min(resolution - 1, Math.round((wx - boundsMinX) / cell))),
    Math.max(0, Math.min(resolution - 1, Math.round((wz - boundsMinZ) / cell))),
  ];

  // 1) Lakes (1) & dry islands (3)
  const lakeRings = bp.water.lakes
    .filter((l) => l.points.length >= 3)
    .map((l) => ({
      ring: l.points.map((pt) => bpPointToWorld(pt, bw, bh, anchorX, anchorZ, worldDiameter)),
      islands: (l.islands ?? [])
        .filter((isl) => isl.points.length >= 3)
        .map((isl) => isl.points.map((pt) => bpPointToWorld(pt, bw, bh, anchorX, anchorZ, worldDiameter))),
    }));

  for (const lake of lakeRings) {
    const b = ringBounds(lake.ring);
    const [x0, z0] = worldToIdx(b.minX, b.minZ);
    const [x1, z1] = worldToIdx(b.maxX, b.maxZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = boundsMinZ + iz * cell;
      for (let ix = x0; ix <= x1; ix += 1) {
        if (pointInRing(boundsMinX + ix * cell, wz, lake.ring)) {
          waterMask[iz * resolution + ix] = 1;
        }
      }
    }
    for (const isl of lake.islands) {
      const ib = ringBounds(isl);
      const [ix0, iz0] = worldToIdx(ib.minX, ib.minZ);
      const [ix1, iz1] = worldToIdx(ib.maxX, ib.maxZ);
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const wz = boundsMinZ + iz * cell;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          if (pointInRing(boundsMinX + ix * cell, wz, isl)) {
            waterMask[iz * resolution + ix] = 3;
          }
        }
      }
    }
  }

  // 2) Canals / rivers (2) — never overwrite islands
  for (const canal of bp.water.canals) {
    if (canal.points.length < 2) continue;
    const halfW = Math.max(cell * 0.9, canal.width * unitPerCu * 0.52);
    const rSq = halfW * halfW;
    for (let i = 0; i < canal.points.length - 1; i += 1) {
      const [ax, az] = bpPointToWorld(canal.points[i]!, bw, bh, anchorX, anchorZ, worldDiameter);
      const [bx, bz] = bpPointToWorld(canal.points[i + 1]!, bw, bh, anchorX, anchorZ, worldDiameter);
      const lenSq = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
      const [x0, z0] = worldToIdx(Math.min(ax, bx) - halfW - cell, Math.min(az, bz) - halfW - cell);
      const [x1, z1] = worldToIdx(Math.max(ax, bx) + halfW + cell, Math.max(az, bz) + halfW + cell);
      for (let iz = z0; iz <= z1; iz += 1) {
        const wz = boundsMinZ + iz * cell;
        for (let ix = x0; ix <= x1; ix += 1) {
          const idx = iz * resolution + ix;
          if (waterMask[idx] === 3) continue;
          if (distToSegSq(boundsMinX + ix * cell, wz, ax, az, bx, bz, lenSq) <= rSq) {
            waterMask[idx] = 2;
          }
        }
      }
    }
  }

  // 3) Guarantee bridges span carved water with dry abutments
  const bridgeSpans: Array<CityWorldCarver['bridgeSpans'][number]> = [];
  for (const br of bp.bridges) {
    const [wx, wz] = bpPointToWorld([br.x, br.y], bw, bh, anchorX, anchorZ, worldDiameter);
    const rotRad = -br.rot * DEG2RAD;
    const halfLen = Math.max(1.2, br.len * unitPerCu * 0.5);
    const halfWidth = Math.max(0.55, br.width * unitPerCu * 0.5);
    const axX = Math.cos(rotRad);
    const axZ = -Math.sin(rotRad);
    const perpX = -axZ;
    const perpZ = axX;
    const padX = Math.abs(axX) * halfLen * 1.35 + Math.abs(perpX) * halfWidth * 1.4;
    const padZ = Math.abs(axZ) * halfLen * 1.35 + Math.abs(perpZ) * halfWidth * 1.4;
    const [x0, z0] = worldToIdx(wx - padX, wz - padZ);
    const [x1, z1] = worldToIdx(wx + padX, wz + padZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const dz = boundsMinZ + iz * cell - wz;
      for (let ix = x0; ix <= x1; ix += 1) {
        const dx = boundsMinX + ix * cell - wx;
        const along = Math.abs(dx * axX + dz * axZ);
        const across = Math.abs(dx * perpX + dz * perpZ);
        const idx = iz * resolution + ix;
        if (along <= halfLen * 0.45 && across <= halfWidth * 1.15) {
          if (waterMask[idx] !== 1) waterMask[idx] = 2;
        } else if (
          waterMask[idx] !== 3 &&
          along >= halfLen * 0.92 &&
          along <= halfLen * 1.32 &&
          across <= halfWidth * 1.25
        ) {
          waterMask[idx] = 0;
        }
      }
    }
    bridgeSpans.push({ wx, wz, rotRad, halfLen, halfWidth, deckY: urbanY + 0.16 });
  }

  // 4) Initialize heights & urban cobblestone footprint (walls if present, otherwise core radius)
  const wallRings = bp.walls
    .filter((w) => w.points.length >= 3)
    .map((w) => w.points.map((pt) => bpPointToWorld(pt, bw, bh, anchorX, anchorZ, worldDiameter)));
  const coreRadius = worldDiameter * 0.41;

  let lakeCells = 0;
  let canalCells = 0;
  let islandCells = 0;
  const slugHash = (bp.slug || bp.name).split('').reduce((acc, ch) => (Math.imul(acc, 31) + ch.charCodeAt(0)) >>> 0, 7);
  for (let iz = 0; iz < resolution; iz += 1) {
    const wz = boundsMinZ + iz * cell;
    for (let ix = 0; ix < resolution; ix += 1) {
      const wx = boundsMinX + ix * cell;
      const idx = iz * resolution + ix;
      const wm = waterMask[idx]!;
      const dx = wx - anchorX;
      const dz = wz - anchorZ;
      const ang = Math.atan2(dz, dx);
      const organicJitter = 0.055 * Math.sin(ang * 5 + slugHash) + 0.03 * Math.cos(ang * 8 - slugHash * 0.6);
      const distNorm = Math.hypot(dx, dz) / Math.max(1, worldDiameter * 0.5) + organicJitter;
      // Smooth organic radial feather — NEVER force hard 90° rectangular box edges!
      const edgeFade = 1 - smoothstep(0.68, 1.0, distNorm);
      const waterFade = distNorm < 0.96 ? 1 - smoothstep(0.76, 0.96, distNorm) : 0;
      let inCity = false;
      if (wallRings.length > 0) {
        for (const wr of wallRings) {
          if (pointInRing(wx, wz, wr)) {
            inCity = true;
            break;
          }
        }
      } else {
        inCity = Math.hypot(dx, dz) <= coreRadius;
      }

      const baseE = baseElevs ? baseElevs[idx]! : urbanY;
      const inDeepWorldWater = baseElevs !== null && baseE < waterLevel - 0.85;

      if (wm === 1) {
        if (waterFade > 0.05 && !inDeepWorldWater) {
          lakeCells += 1;
          targetHeights[idx] = waterLevel - 4.2;
          blendWeights[idx] = Math.min(1, waterFade * 1.45);
          surfaceWeights[idx * 4 + 3] = Math.round(255 * Math.min(1, waterFade * 1.45));
        } else {
          waterMask[idx] = 0;
          targetHeights[idx] = inDeepWorldWater ? baseE : urbanY;
          blendWeights[idx] = 0;
        }
      } else if (wm === 2) {
        if (waterFade > 0.001 && !inDeepWorldWater) {
          canalCells += 1;
          targetHeights[idx] = waterLevel - 2.4;
          blendWeights[idx] = waterFade;
          surfaceWeights[idx * 4 + 3] = Math.round(255 * waterFade);
        } else {
          waterMask[idx] = 0;
          targetHeights[idx] = inDeepWorldWater ? baseE : urbanY;
          blendWeights[idx] = 0;
        }
      } else if (wm === 3) {
        if (waterFade > 0.05 && !inDeepWorldWater) {
          islandCells += 1;
          targetHeights[idx] = urbanY + 0.55;
          blendWeights[idx] = Math.min(1, waterFade * 1.45);
          surfaceWeights[idx * 4 + 2] = Math.round(220 * Math.min(1, waterFade * 1.45));
        } else {
          waterMask[idx] = 0;
          targetHeights[idx] = inDeepWorldWater ? baseE : urbanY;
          blendWeights[idx] = 0;
        }
      } else {
        targetHeights[idx] = inDeepWorldWater && !inCity ? baseE : urbanY;
        // Keep dry cells outside the built city perimeter untouched so existing continent lakes stay intact.
        blendWeights[idx] = inCity ? Math.max(0.88, edgeFade) * (1 - smoothstep(0.9, 1.08, distNorm)) : 0;
        if (inCity) {
          cityMask[idx] = 1;
          surfaceWeights[idx * 4 + 0] = 255;
        }
      }
    }
  }

  // 5) Parks (grass surface, gentle mound)
  for (const park of bp.parks) {
    if (park.points.length < 3) continue;
    const ring = park.points.map((pt) => bpPointToWorld(pt, bw, bh, anchorX, anchorZ, worldDiameter));
    const b = ringBounds(ring);
    const [x0, z0] = worldToIdx(b.minX, b.minZ);
    const [x1, z1] = worldToIdx(b.maxX, b.maxZ);
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const rx = Math.max(0.5, (b.maxX - b.minX) * 0.5);
    const rz = Math.max(0.5, (b.maxZ - b.minZ) * 0.5);
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = boundsMinZ + iz * cell;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] !== 0) continue;
        const wx = boundsMinX + ix * cell;
        if (!pointInRing(wx, wz, ring)) continue;
        const r = Math.min(1, Math.hypot((wx - cx) / rx, (wz - cz) / rz));
        targetHeights[idx] = urbanY + (1 - r * r) * 0.65;
        surfaceWeights[idx * 4 + 0] = 0;
        surfaceWeights[idx * 4 + 1] = 0;
        surfaceWeights[idx * 4 + 2] = 255;
      }
    }
  }

  // 6) Streets & plazas stamp darker street weight + ensure dry ground
  for (const street of bp.streets) {
    if (street.points.length < 2) continue;
    const halfW = Math.max(cell * 0.65, street.width * unitPerCu * 0.55);
    const rSq = halfW * halfW;
    for (let i = 0; i < street.points.length - 1; i += 1) {
      const [ax, az] = bpPointToWorld(street.points[i]!, bw, bh, anchorX, anchorZ, worldDiameter);
      const [bx, bz] = bpPointToWorld(street.points[i + 1]!, bw, bh, anchorX, anchorZ, worldDiameter);
      const lenSq = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
      const [x0, z0] = worldToIdx(Math.min(ax, bx) - halfW, Math.min(az, bz) - halfW);
      const [x1, z1] = worldToIdx(Math.max(ax, bx) + halfW, Math.max(az, bz) + halfW);
      for (let iz = z0; iz <= z1; iz += 1) {
        const wz = boundsMinZ + iz * cell;
        for (let ix = x0; ix <= x1; ix += 1) {
          const idx = iz * resolution + ix;
          if (waterMask[idx] !== 0) continue;
          const isDryWorld = !baseElevs || baseElevs[idx]! >= waterLevel + 0.15;
          if (!cityMask[idx] && !isDryWorld) continue;
          if (distToSegSq(boundsMinX + ix * cell, wz, ax, az, bx, bz, lenSq) <= rSq) {
            targetHeights[idx] = urbanY;
            blendWeights[idx] = Math.max(blendWeights[idx]!, 0.92);
            surfaceWeights[idx * 4 + 0] = Math.max(surfaceWeights[idx * 4 + 0]!, 210);
            surfaceWeights[idx * 4 + 1] = 255;
            surfaceWeights[idx * 4 + 2] = 0;
          }
        }
      }
    }
  }

  for (const pl of bp.plazas) {
    const [cx, cz] = bpPointToWorld([pl.cx, pl.cy], bw, bh, anchorX, anchorZ, worldDiameter);
    const rx = Math.max(0.8, pl.rx * unitPerCu);
    const rz = Math.max(0.8, pl.ry * unitPerCu);
    const rotRad = -pl.rot * DEG2RAD;
    const c = Math.cos(rotRad);
    const s = Math.sin(rotRad);
    const reach = Math.max(rx, rz);
    const [x0, z0] = worldToIdx(cx - reach, cz - reach);
    const [x1, z1] = worldToIdx(cx + reach, cz + reach);
    for (let iz = z0; iz <= z1; iz += 1) {
      const dz = boundsMinZ + iz * cell - cz;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] !== 0) continue;
        const isDryWorld = !baseElevs || baseElevs[idx]! >= waterLevel + 0.15;
        if (!cityMask[idx] && !isDryWorld) continue;
        const dx = boundsMinX + ix * cell - cx;
        const lx = (dx * c - dz * s) / rx;
        const lz = (dx * s + dz * c) / rz;
        if (lx * lx + lz * lz <= 1) {
          targetHeights[idx] = urbanY;
          blendWeights[idx] = Math.max(blendWeights[idx]!, 0.92);
          surfaceWeights[idx * 4 + 0] = 255;
          surfaceWeights[idx * 4 + 1] = 0;
          surfaceWeights[idx * 4 + 2] = 0;
        }
      }
    }
  }

  // 7) Natural sloped banks around carved lakes & canals only (zero global blur!)
  const bankMask = new Uint8Array(count);
  for (let iz = 1; iz < resolution - 1; iz += 1) {
    for (let ix = 1; ix < resolution - 1; ix += 1) {
      const idx = iz * resolution + ix;
      if (blendWeights[idx]! <= 0.01) continue;
      const wm = waterMask[idx]!;
      const wL = waterMask[idx - 1]!;
      const wR = waterMask[idx + 1]!;
      const wU = waterMask[idx - resolution]!;
      const wD = waterMask[idx + resolution]!;
      const isBank =
        wm === 1 || wm === 2
          ? wL === 0 || wR === 0 || wU === 0 || wD === 0 || wL === 3 || wR === 3 || wU === 3 || wD === 3
          : wL === 1 || wR === 1 || wU === 1 || wD === 1 || wL === 2 || wR === 2 || wU === 2 || wD === 2;
      if (isBank) bankMask[idx] = 1;
    }
  }
  const smoothed = new Float32Array(targetHeights);
  for (let pass = 0; pass < 3; pass += 1) {
    for (let iz = 1; iz < resolution - 1; iz += 1) {
      for (let ix = 1; ix < resolution - 1; ix += 1) {
        const idx = iz * resolution + ix;
        if (!bankMask[idx]) continue;
        const avg =
          (targetHeights[idx]! * 4 +
            targetHeights[idx - 1]! +
            targetHeights[idx + 1]! +
            targetHeights[idx - resolution]! +
            targetHeights[idx + resolution]!) / 8;
        smoothed[idx] = waterMask[idx] === 3 ? Math.max(waterLevel + 0.5, avg) : avg;
      }
    }
    targetHeights.set(smoothed);
  }

  return {
    slug: bp.slug,
    anchorX,
    anchorZ,
    worldDiameter,
    boundsMinX,
    boundsMinZ,
    boundsMaxX,
    boundsMaxZ,
    resolution,
    waterLevel,
    urbanY,
    targetHeights,
    blendWeights,
    waterMask,
    surfaceWeights,
    lakeCells,
    canalCells,
    islandCells,
    bridgeSpans,
  };
}

function sampleBilinearF32(
  arr: Float32Array,
  res: number,
  u: number,
  v: number,
): number {
  const fx = Math.max(0, Math.min(res - 1.001, u * (res - 1)));
  const fz = Math.max(0, Math.min(res - 1.001, v * (res - 1)));
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const h00 = arr[z0 * res + x0]!;
  const h10 = arr[z0 * res + x0 + 1]!;
  const h01 = arr[(z0 + 1) * res + x0]!;
  const h11 = arr[(z0 + 1) * res + x0 + 1]!;
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

/**
 * Applies local blueprint carving to the canonical base elevation BEFORE micro-detail
 * and BEFORE user delta sculpt edits (`rootHeightfield`).
 */
export function applyCityWorldCarverToBaseElevation(
  carver: CityWorldCarver | null | undefined,
  baseElev: number,
  wx: number,
  wz: number,
): number {
  if (!carver) return baseElev;
  if (
    wx < carver.boundsMinX ||
    wx > carver.boundsMaxX ||
    wz < carver.boundsMinZ ||
    wz > carver.boundsMaxZ
  ) {
    return baseElev;
  }
  const u = (wx - carver.boundsMinX) / (carver.boundsMaxX - carver.boundsMinX);
  const v = (wz - carver.boundsMinZ) / (carver.boundsMaxZ - carver.boundsMinZ);
  const w = sampleBilinearF32(carver.blendWeights, carver.resolution, u, v);
  if (w <= 0.001) return baseElev;
  const res = carver.resolution;
  const ix = Math.max(0, Math.min(res - 1, Math.round(u * (res - 1))));
  const iz = Math.max(0, Math.min(res - 1, Math.round(v * (res - 1))));
  const idx = iz * res + ix;
  let effectiveW = w;
  // Avoid raising deep pre-existing continent lakes into skinny dry causeways outside the city core.
  if (carver.waterMask[idx] === 0 && baseElev < carver.waterLevel - 0.5) {
    const coreCobble = carver.surfaceWeights[idx * 4]! / 255;
    if (coreCobble < 0.85) {
      const waterFade = smoothstep(carver.waterLevel - 2.2, carver.waterLevel - 0.5, baseElev);
      effectiveW *= Math.max(coreCobble * 0.4, waterFade);
      if (effectiveW <= 0.001) return baseElev;
    }
  }
  const target = sampleBilinearF32(carver.targetHeights, carver.resolution, u, v);
  return baseElev * (1 - effectiveW) + target * effectiveW;
}

/** Returns nearest-cell carved water mask inside carver bounds (0 if outside). */
export function sampleCityWorldWaterMask(
  carver: CityWorldCarver | null | undefined,
  wx: number,
  wz: number,
): 0 | 1 | 2 | 3 {
  if (!carver) return 0;
  if (
    wx < carver.boundsMinX ||
    wx > carver.boundsMaxX ||
    wz < carver.boundsMinZ ||
    wz > carver.boundsMaxZ
  ) {
    return 0;
  }
  const res = carver.resolution;
  const ix = Math.max(0, Math.min(res - 1, Math.round(((wx - carver.boundsMinX) / (carver.boundsMaxX - carver.boundsMinX)) * (res - 1))));
  const iz = Math.max(0, Math.min(res - 1, Math.round(((wz - carver.boundsMinZ) / (carver.boundsMaxZ - carver.boundsMinZ)) * (res - 1))));
  return carver.waterMask[iz * res + ix] as 0 | 1 | 2 | 3;
}

/**
 * Samples packed normalized surface weights `[cityCobble, street, park, waterbed]`
 * for the terrain shader's `aCitySurface` vertex attribute (zero extra texture samplers).
 */
export function sampleCityWorldSurfaceWeights(
  carver: CityWorldCarver | null | undefined,
  wx: number,
  wz: number,
  out: [number, number, number, number],
): [number, number, number, number] {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  if (!carver) return out;
  if (
    wx < carver.boundsMinX ||
    wx > carver.boundsMaxX ||
    wz < carver.boundsMinZ ||
    wz > carver.boundsMaxZ
  ) {
    return out;
  }
  const res = carver.resolution;
  const ix = Math.max(0, Math.min(res - 1, Math.round(((wx - carver.boundsMinX) / (carver.boundsMaxX - carver.boundsMinX)) * (res - 1))));
  const iz = Math.max(0, Math.min(res - 1, Math.round(((wz - carver.boundsMinZ) / (carver.boundsMaxZ - carver.boundsMinZ)) * (res - 1))));
  const base = (iz * res + ix) * 4;
  out[0] = carver.surfaceWeights[base]! / 255;
  out[1] = carver.surfaceWeights[base + 1]! / 255;
  out[2] = carver.surfaceWeights[base + 2]! / 255;
  out[3] = carver.surfaceWeights[base + 3]! / 255;
  return out;
}

/**
 * Returns `true` if `(wx, wz)` falls inside the active carved city rectangle
 * (used by terrain chunk planner to raise local LOD density for crisp canals & streets).
 */
export function pointInsideCityWorldCarver(
  carver: CityWorldCarver | null | undefined,
  wx: number,
  wz: number,
): boolean {
  if (!carver) return false;
  return (
    wx >= carver.boundsMinX &&
    wx <= carver.boundsMaxX &&
    wz >= carver.boundsMinZ &&
    wz <= carver.boundsMaxZ
  );
}
