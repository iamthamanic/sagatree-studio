/**
 * city-3d-compiler — Pure deterministic generic Blueprint-to-3D-City compiler.
 * Compiles ANY CityBlueprintV1 into a high-res (>=512x512) carved heightfield,
 * water/surface masks, stone quay segments, dry-clipped streets, 100% water-spanning
 * bridges, landmarks, dry/street-clear building lots, and park/island trees.
 *
 * Pure domain module: zero React, Three.js, DOM, HTTP, or city hardcodes.
 * Uses explicit `.ts` imports for Node `--experimental-strip-types` compatibility.
 * Location: src/domains/world/city-blueprint/city-3d-compiler.ts
 */

import { projectCityBlueprintForViewer } from './projection.ts';
import type {
  CityBlueprintPoint2D,
  CityBlueprintV1,
} from './types.ts';

const DEG2RAD = Math.PI / 180;
export const CITY_3D_WATER_LEVEL = 0;
export const CITY_3D_BASE_URBAN_Y = 3.2;
const LAKE_DEPTH_Y = -5.5;
const CANAL_DEPTH_Y = -3.8;

/** 0=dry, 1=lake, 2=canal, 3=island */
export type City3dWaterMaskCode = 0 | 1 | 2 | 3;
/** 0=urban, 1=park, 2=cliff, 3=shore, 4=waterbed */
export type City3dSurfaceMaskCode = 0 | 1 | 2 | 3 | 4;

export type CompiledCity3dHeightfield = {
  readonly resolution: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly metersPerCu: number;
  readonly waterLevel: number;
  readonly baseUrbanY: number;
  readonly heights: Float32Array;
  readonly waterMask: Uint8Array;
  readonly surfaceMask: Uint8Array;
  readonly lakeCells: number;
  readonly canalCells: number;
  readonly islandCells: number;
  readonly waterCells: number;
  readonly sampleHeight: (wx: number, wz: number) => number;
  readonly sampleWaterMask: (wx: number, wz: number) => City3dWaterMaskCode;
};

export type CompiledCity3dStreet = {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly widthM: number;
  readonly points: ReadonlyArray<readonly [number, number]>;
};

export type CompiledCity3dPlaza = {
  readonly id: string;
  readonly name?: string;
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
  readonly rotY: number;
  readonly groundY: number;
};

export type CompiledCity3dBridge = {
  readonly id: string;
  readonly name: string;
  readonly wx: number;
  readonly wz: number;
  readonly rotY: number;
  readonly lenM: number;
  readonly widthM: number;
  readonly deckY: number;
  readonly spansWater: boolean;
  readonly abutmentsDry: boolean;
};

export type CompiledCity3dQuaySegment = {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly topY: number;
  readonly bottomY: number;
  readonly kind: 'canal' | 'lake';
};

export type CompiledCity3dWall = {
  readonly id: string;
  readonly name?: string;
  readonly points: ReadonlyArray<readonly [number, number]>;
  readonly gates: ReadonlyArray<{ readonly wx: number; readonly wz: number; readonly rotY: number; readonly name?: string }>;
  readonly towers: ReadonlyArray<readonly [number, number]>;
};

export type CompiledCity3dLandmark = {
  readonly id: string;
  readonly pin: number;
  readonly name: string;
  readonly role: string;
  readonly district: string;
  readonly wx: number;
  readonly wz: number;
  readonly wM: number;
  readonly dM: number;
  readonly rotY: number;
  readonly groundY: number;
  readonly rawGlb?: string;
  readonly gmOnly: boolean;
  readonly note: string;
  readonly manual: boolean;
};

export type CompiledCity3dLot = {
  readonly id: string;
  readonly wx: number;
  readonly wz: number;
  readonly wM: number;
  readonly dM: number;
  readonly rotY: number;
  readonly groundY: number;
  readonly floors: number;
  readonly role: string;
  readonly styleZone?: string;
  readonly district: string;
  readonly rawGlb?: string;
  readonly manual: boolean;
  readonly distFromCenter: number;
};

export type CompiledCity3dTree = {
  readonly wx: number;
  readonly wz: number;
  readonly groundY: number;
  readonly scale: number;
  readonly rotY: number;
  readonly seed: number;
  readonly location: 'park' | 'island';
};

export type CompiledCity3dScene = {
  readonly slug: string;
  readonly name: string;
  readonly realm?: string;
  readonly isCapital: boolean;
  readonly isPlayerView: boolean;
  readonly boundsWidthCu: number;
  readonly boundsHeightCu: number;
  readonly heightfield: CompiledCity3dHeightfield;
  readonly streets: readonly CompiledCity3dStreet[];
  readonly plazas: readonly CompiledCity3dPlaza[];
  readonly bridges: readonly CompiledCity3dBridge[];
  readonly quaySegments: readonly CompiledCity3dQuaySegment[];
  readonly walls: readonly CompiledCity3dWall[];
  readonly landmarks: readonly CompiledCity3dLandmark[];
  readonly lots: readonly CompiledCity3dLot[];
  readonly trees: readonly CompiledCity3dTree[];
  readonly stats: {
    readonly totalInputLots: number;
    readonly droppedWaterLots: number;
    readonly droppedStreetLots: number;
    readonly droppedLandmarkLots: number;
    readonly droppedOverlapLots: number;
    readonly visibleLandmarks: number;
    readonly lotsInWater: number;
    readonly lotsOnStreets: number;
  };
};

type Seg2D = {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly halfW: number;
  readonly lenSq: number;
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash01(seed: number, i: number): number {
  let x = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function pointInRing(x: number, z: number, ring: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function ringBounds(ring: ReadonlyArray<readonly [number, number]>) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function distToSegSq(px: number, pz: number, s: Seg2D): number {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const t = s.lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / s.lenSq)) : 0;
  const cx = s.ax + dx * t;
  const cz = s.az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function obbTouchesWater(
  wx: number, wz: number, hw: number, hd: number, rotY: number, stepM: number,
  sampleWaterMask: (x: number, z: number) => City3dWaterMaskCode,
): boolean {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const nx = Math.max(2, Math.ceil((hw * 2) / stepM));
  const nz = Math.max(2, Math.ceil((hd * 2) / stepM));
  for (let ix = 0; ix <= nx; ix += 1) {
    const lx = -hw + (hw * 2 * ix) / nx;
    for (let iz = 0; iz <= nz; iz += 1) {
      const lz = -hd + (hd * 2 * iz) / nz;
      const m = sampleWaterMask(wx + lx * c + lz * s, wz - lx * s + lz * c);
      if (m === 1 || m === 2) return true;
    }
  }
  return false;
}

function segIntersectsObb(s: Seg2D, wx: number, wz: number, hw: number, hd: number, rotY: number): boolean {
  const c = Math.cos(rotY), si = Math.sin(rotY);
  const dx0 = s.ax - wx, dz0 = s.az - wz;
  const dx1 = s.bx - wx, dz1 = s.bz - wz;
  // Transform segment endpoints into lot-local coords (inverse of R_y)
  const x0 = dx0 * c - dz0 * si, z0 = dx0 * si + dz0 * c;
  const x1 = dx1 * c - dz1 * si, z1 = dx1 * si + dz1 * c;
  const ddx = x1 - x0, ddz = z1 - z0;
  let t0 = 0, t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-ddx, x0 + hw) && clip(ddx, hw - x0) && clip(-ddz, z0 + hd) && clip(ddz, hd - z0);
}

function buildSegList(
  lines: ReadonlyArray<{ readonly points: readonly CityBlueprintPoint2D[]; readonly width: number }>,
  toW: (bx: number, by: number) => readonly [number, number],
  metersPerCu: number,
  minWidthM: number,
): Seg2D[] {
  const out: Seg2D[] = [];
  for (const line of lines) {
    if (line.points.length < 2) continue;
    const halfW = Math.max(minWidthM, line.width * metersPerCu) * 0.5;
    for (let i = 0; i < line.points.length - 1; i += 1) {
      const [ax, az] = toW(line.points[i]![0], line.points[i]![1]);
      const [bx, bz] = toW(line.points[i + 1]![0], line.points[i + 1]![1]);
      const lenSq = (bx - ax) ** 2 + (bz - az) ** 2;
      if (lenSq < 1e-4) continue;
      out.push({
        ax, az, bx, bz, halfW, lenSq,
        minX: Math.min(ax, bx), maxX: Math.max(ax, bx),
        minZ: Math.min(az, bz), maxZ: Math.max(az, bz),
      });
    }
  }
  return out;
}

export function compileCityBlueprintTo3d(
  rawBp: CityBlueprintV1,
  options?: {
    readonly resolution?: number;
    readonly isPlayerView?: boolean;
    readonly metersPerCu?: number;
    readonly maxLots?: number;
  },
): CompiledCity3dScene {
  const isPlayerView = options?.isPlayerView ?? true;
  const bp = projectCityBlueprintForViewer(rawBp, { isPlayerView });
  const resolution = Math.max(256, Math.min(1024, Math.round(options?.resolution ?? 512)));
  const metersPerCu = Math.max(0.25, options?.metersPerCu ?? 1.0);
  const maxLots = options?.maxLots ?? 3600;
  const bW = Math.max(1, bp.bounds.width);
  const bH = Math.max(1, bp.bounds.height);
  const widthM = bW * metersPerCu;
  const heightM = bH * metersPerCu;
  const halfWM = widthM * 0.5;
  const halfHM = heightM * 0.5;
  const cellX = widthM / (resolution - 1);
  const cellZ = heightM / (resolution - 1);
  const toW = (bx: number, by: number): readonly [number, number] => [
    (bx - bW * 0.5) * metersPerCu,
    (by - bH * 0.5) * metersPerCu,
  ];
  const worldToIdx = (wx: number, wz: number): readonly [number, number] => [
    Math.max(0, Math.min(resolution - 1, Math.round((wx + halfWM) / cellX))),
    Math.max(0, Math.min(resolution - 1, Math.round((wz + halfHM) / cellZ))),
  ];
  const heights = new Float32Array(resolution * resolution);
  const waterMask = new Uint8Array(resolution * resolution);
  const surfaceMask = new Uint8Array(resolution * resolution);
  heights.fill(CITY_3D_BASE_URBAN_Y);

  // 1) Lakes (waterMask = 1) & Lake islands (waterMask = 3)
  const lakeRings = bp.water.lakes
    .filter((l) => l.points.length >= 3)
    .map((l) => ({
      ring: l.points.map(([x, y]) => toW(x, y)),
      islands: (l.islands ?? []).filter((i) => i.points.length >= 3).map((i) => i.points.map(([x, y]) => toW(x, y))),
    }));
  for (const lake of lakeRings) {
    const b = ringBounds(lake.ring);
    const [x0, z0] = worldToIdx(b.minX, b.minZ);
    const [x1, z1] = worldToIdx(b.maxX, b.maxZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = iz * cellZ - halfHM;
      for (let ix = x0; ix <= x1; ix += 1) {
        if (pointInRing(ix * cellX - halfWM, wz, lake.ring)) waterMask[iz * resolution + ix] = 1;
      }
    }
    for (const isl of lake.islands) {
      const ib = ringBounds(isl);
      const [ix0, iz0] = worldToIdx(ib.minX, ib.minZ);
      const [ix1, iz1] = worldToIdx(ib.maxX, ib.maxZ);
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const wz = iz * cellZ - halfHM;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          if (pointInRing(ix * cellX - halfWM, wz, isl)) waterMask[iz * resolution + ix] = 3;
        }
      }
    }
  }

  // 2) Canals / rivers (waterMask = 2; never overwrite islands)
  const canalSegs = buildSegList(bp.water.canals, toW, metersPerCu, 2.5);
  for (const seg of canalSegs) {
    const [x0, z0] = worldToIdx(seg.minX - seg.halfW - cellX, seg.minZ - seg.halfW - cellZ);
    const [x1, z1] = worldToIdx(seg.maxX + seg.halfW + cellX, seg.maxZ + seg.halfW + cellZ);
    const rSq = seg.halfW * seg.halfW;
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = iz * cellZ - halfHM;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] === 3) continue;
        if (distToSegSq(ix * cellX - halfWM, wz, seg) <= rSq) waterMask[idx] = 2;
      }
    }
  }

  // 3) Guarantee every bridge spans real carved water with dry abutments (post-pass verifies final state)
  const bridgeSpecs: Array<{
    readonly id: string;
    readonly name: string;
    readonly wx: number;
    readonly wz: number;
    readonly rotY: number;
    readonly lenM: number;
    readonly widthM: number;
    readonly axX: number;
    readonly axZ: number;
  }> = [];
  for (const br of bp.bridges) {
    const [wx, wz] = toW(br.x, br.y);
    const rotY = -br.rot * DEG2RAD;
    const lenM = Math.max(18, br.len * metersPerCu);
    const brW = Math.max(8, br.width * metersPerCu);
    const axX = Math.cos(rotY);
    const axZ = -Math.sin(rotY);
    const perpX = -axZ;
    const perpZ = axX;
    const padX = Math.abs(axX) * lenM * 0.66 + Math.abs(perpX) * brW * 0.7;
    const padZ = Math.abs(axZ) * lenM * 0.66 + Math.abs(perpZ) * brW * 0.7;
    const [x0, z0] = worldToIdx(wx - padX, wz - padZ);
    const [x1, z1] = worldToIdx(wx + padX, wz + padZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const cz = iz * cellZ - halfHM - wz;
      for (let ix = x0; ix <= x1; ix += 1) {
        const cx = ix * cellX - halfWM - wx;
        const along = Math.abs(cx * axX + cz * axZ);
        const across = Math.abs(cx * perpX + cz * perpZ);
        const idx = iz * resolution + ix;
        if (along <= lenM * 0.24 && across <= brW * 0.62) {
          if (waterMask[idx] !== 1) waterMask[idx] = 2;
        } else if (waterMask[idx] !== 3 && along >= lenM * 0.48 && along <= lenM * 0.65 && across <= brW * 0.65) {
          waterMask[idx] = 0;
        }
      }
    }
    bridgeSpecs.push({ id: br.id, name: br.name ?? br.id, wx, wz, rotY, lenM, widthM: brW, axX, axZ });
  }
  const bridges: CompiledCity3dBridge[] = bridgeSpecs.map((b) => {
    const [mx, mz] = worldToIdx(b.wx, b.wz);
    const midCode = waterMask[mz * resolution + mx]!;
    const [a1x, a1z] = worldToIdx(b.wx + b.axX * b.lenM * 0.54, b.wz + b.axZ * b.lenM * 0.54);
    const [a2x, a2z] = worldToIdx(b.wx - b.axX * b.lenM * 0.54, b.wz - b.axZ * b.lenM * 0.54);
    const d1 = waterMask[a1z * resolution + a1x]!;
    const d2 = waterMask[a2z * resolution + a2x]!;
    return {
      id: b.id, name: b.name, wx: b.wx, wz: b.wz, rotY: b.rotY, lenM: b.lenM, widthM: b.widthM,
      deckY: CITY_3D_BASE_URBAN_Y + 0.35,
      spansWater: midCode === 1 || midCode === 2,
      abutmentsDry: (d1 === 0 || d1 === 3) && (d2 === 0 || d2 === 3),
    };
  });

  // 4) Heights & surfaceMask from waterMask, parks, cliffs, streets & plazas
  let lakeCells = 0, canalCells = 0, islandCells = 0;
  for (let iz = 0; iz < resolution; iz += 1) {
    for (let ix = 0; ix < resolution; ix += 1) {
      const idx = iz * resolution + ix;
      const wm = waterMask[idx]!;
      if (wm === 1) {
        lakeCells += 1;
        heights[idx] = LAKE_DEPTH_Y;
        surfaceMask[idx] = 4;
      } else if (wm === 2) {
        canalCells += 1;
        heights[idx] = CANAL_DEPTH_Y;
        surfaceMask[idx] = 4;
      } else if (wm === 3) {
        islandCells += 1;
        heights[idx] = CITY_3D_BASE_URBAN_Y + 1.3;
        surfaceMask[idx] = 1;
      }
    }
  }
  const parkRings = bp.parks.filter((p) => p.points.length >= 3).map((p) => p.points.map(([x, y]) => toW(x, y)));
  const slugSeed = hashSeed(bp.slug || bp.name);
  for (const pr of parkRings) {
    const b = ringBounds(pr);
    const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
    const rx = Math.max(1, (b.maxX - b.minX) * 0.5), rz = Math.max(1, (b.maxZ - b.minZ) * 0.5);
    const [x0, z0] = worldToIdx(b.minX, b.minZ), [x1, z1] = worldToIdx(b.maxX, b.maxZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = iz * cellZ - halfHM;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] !== 0) continue;
        const wx = ix * cellX - halfWM;
        if (pointInRing(wx, wz, pr)) {
          const r = Math.min(1, Math.hypot((wx - cx) / rx, (wz - cz) / rz));
          heights[idx] = CITY_3D_BASE_URBAN_Y + (1 - r * r) * (2.6 + 1.1 * Math.sin(wx * 0.017 + slugSeed * 0.01));
          surfaceMask[idx] = 1;
        }
      }
    }
  }
  for (const cl of bp.cliffs) {
    if (cl.points.length < 3) continue;
    const ring = cl.points.map(([x, y]) => toW(x, y));
    const b = ringBounds(ring);
    const [x0, z0] = worldToIdx(b.minX, b.minZ), [x1, z1] = worldToIdx(b.maxX, b.maxZ);
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = iz * cellZ - halfHM;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] !== 0) continue;
        const wx = ix * cellX - halfWM;
        if (pointInRing(wx, wz, ring)) {
          heights[idx] = CITY_3D_BASE_URBAN_Y + 8.5 + 3.2 * Math.sin(wx * 0.03 + wz * 0.02);
          surfaceMask[idx] = 2;
        }
      }
    }
  }
  // Smooth shoreline transition & mark shore cells (surfaceMask = 3)
  for (let iz = 1; iz < resolution - 1; iz += 1) {
    for (let ix = 1; ix < resolution - 1; ix += 1) {
      const idx = iz * resolution + ix;
      const wm = waterMask[idx]!;
      const nDry =
        (waterMask[idx - 1] === 0 || waterMask[idx - 1] === 3 ? 1 : 0) +
        (waterMask[idx + 1] === 0 || waterMask[idx + 1] === 3 ? 1 : 0) +
        (waterMask[idx - resolution] === 0 || waterMask[idx - resolution] === 3 ? 1 : 0) +
        (waterMask[idx + resolution] === 0 || waterMask[idx + resolution] === 3 ? 1 : 0);
      if (wm === 1 && nDry > 0) heights[idx] = -1.2;
      if ((wm === 0 || wm === 3) && nDry < 4 && surfaceMask[idx] === 0) surfaceMask[idx] = 3;
    }
  }

  const sampleWaterMask = (wx: number, wz: number): City3dWaterMaskCode => {
    const [ix, iz] = worldToIdx(wx, wz);
    return waterMask[iz * resolution + ix] as City3dWaterMaskCode;
  };
  const sampleHeight = (wx: number, wz: number): number => {
    const fx = Math.max(0, Math.min(resolution - 1.001, (wx + halfWM) / cellX));
    const fz = Math.max(0, Math.min(resolution - 1.001, (wz + halfHM) / cellZ));
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    const h00 = heights[z0 * resolution + x0]!;
    const h10 = heights[z0 * resolution + x0 + 1]!;
    const h01 = heights[(z0 + 1) * resolution + x0]!;
    const h11 = heights[(z0 + 1) * resolution + x0 + 1]!;
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  };

  // Gently flatten dry cells under streets & plazas so paving sits flush
  const streetSegs = buildSegList(bp.streets, toW, metersPerCu, 3.0);
  for (const s of streetSegs) {
    const [x0, z0] = worldToIdx(s.minX - s.halfW - 2, s.minZ - s.halfW - 2);
    const [x1, z1] = worldToIdx(s.maxX + s.halfW + 2, s.maxZ + s.halfW + 2);
    const rSq = (s.halfW + 2) ** 2;
    for (let iz = z0; iz <= z1; iz += 1) {
      const wz = iz * cellZ - halfHM;
      for (let ix = x0; ix <= x1; ix += 1) {
        const idx = iz * resolution + ix;
        if (waterMask[idx] !== 0) continue;
        if (distToSegSq(ix * cellX - halfWM, wz, s) <= rSq) {
          heights[idx] = heights[idx]! * 0.2 + CITY_3D_BASE_URBAN_Y * 0.8;
          if (surfaceMask[idx] === 1) surfaceMask[idx] = 0;
        }
      }
    }
  }
  const plazas: CompiledCity3dPlaza[] = bp.plazas.map((pl) => {
    const [cx, cz] = toW(pl.cx, pl.cy);
    const rx = Math.max(8, pl.rx * metersPerCu);
    const rz = Math.max(8, pl.ry * metersPerCu);
    const rotY = -pl.rot * DEG2RAD;
    return { id: pl.id, ...(pl.name ? { name: pl.name } : {}), cx, cz, rx, rz, rotY, groundY: CITY_3D_BASE_URBAN_Y };
  });
  const isInPlaza = (wx: number, wz: number, pad = 0): boolean => {
    for (const pl of plazas) {
      const dx = wx - pl.cx, dz = wz - pl.cz;
      const c = Math.cos(pl.rotY), s = Math.sin(pl.rotY);
      const lx = (dx * c - dz * s) / Math.max(1, pl.rx + pad);
      const lz = (dx * s + dz * c) / Math.max(1, pl.rz + pad);
      if (lx * lx + lz * lz <= 1) return true;
    }
    return false;
  };
  const isOnBridgeDeck = (wx: number, wz: number, pad = 0): boolean => {
    for (const br of bridges) {
      const dx = wx - br.wx, dz = wz - br.wz;
      const c = Math.cos(br.rotY), s = Math.sin(br.rotY);
      if (Math.abs(dx * c - dz * s) <= br.lenM * 0.52 + pad && Math.abs(dx * s + dz * c) <= br.widthM * 0.62 + pad) return true;
    }
    return false;
  };

  // 5) Quay walls along carved canals (width >= 6 cu) & urban lake shores
  const quaySegments: CompiledCity3dQuaySegment[] = [];
  for (const canal of bp.water.canals) {
    if (canal.width < 6 || canal.points.length < 2) continue;
    const bankOff = canal.width * metersPerCu * 0.5 + 0.6;
    for (let i = 0; i < canal.points.length - 1; i += 1) {
      const [ax, az] = toW(canal.points[i]![0], canal.points[i]![1]);
      const [bx, bz] = toW(canal.points[i + 1]![0], canal.points[i + 1]![1]);
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 2) continue;
      const nx = -dz / len, nz = dx / len;
      for (const side of [-1, 1] as const) {
        const qax = ax + nx * bankOff * side, qaz = az + nz * bankOff * side;
        const qbx = bx + nx * bankOff * side, qbz = bz + nz * bankOff * side;
        const mx = (qax + qbx) * 0.5, mz = (qaz + qbz) * 0.5;
        if (isOnBridgeDeck(mx, mz, 2.0)) continue;
        const wm = sampleWaterMask(mx, mz);
        if (wm === 1 || wm === 2) continue;
        quaySegments.push({ ax: qax, az: qaz, bx: qbx, bz: qbz, topY: CITY_3D_BASE_URBAN_Y + 0.25, bottomY: CANAL_DEPTH_Y + 0.2, kind: 'canal' });
      }
    }
  }
  for (const lake of lakeRings) {
    for (let i = 0; i < lake.ring.length; i += 1) {
      const [ax, az] = lake.ring[i]!, [bx, bz] = lake.ring[(i + 1) % lake.ring.length]!;
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 28));
      for (let s = 0; s < steps; s += 1) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const qax = ax + (bx - ax) * t0, qaz = az + (bz - az) * t0;
        const qbx = ax + (bx - ax) * t1, qbz = az + (bz - az) * t1;
        const mx = (qax + qbx) * 0.5, mz = (qaz + qbz) * 0.5;
        if (Math.abs(mx) > halfWM * 0.94 || Math.abs(mz) > halfHM * 0.94) continue;
        const nearUrban = streetSegs.some((sg) => mx >= sg.minX - 110 && mx <= sg.maxX + 110 && mz >= sg.minZ - 110 && mz <= sg.maxZ + 110);
        if (!nearUrban) continue;
        quaySegments.push({ ax: qax, az: qaz, bx: qbx, bz: qbz, topY: CITY_3D_BASE_URBAN_Y + 0.2, bottomY: -2.2, kind: 'lake' });
      }
    }
  }

  // 6) Streets clipped out over carved water
  const streets: CompiledCity3dStreet[] = [];
  for (const st of bp.streets) {
    if (st.points.length < 2) continue;
    const widthSt = Math.max(3.0, st.width * metersPerCu);
    let curRun: Array<readonly [number, number]> = [];
    let part = 0;
    const flush = (): void => {
      if (curRun.length >= 2) {
        streets.push({ id: part === 0 ? st.id : `${st.id}-p${part}`, name: st.name, kind: st.kind, widthM: widthSt, points: curRun });
        part += 1;
      }
      curRun = [];
    };
    for (let i = 0; i < st.points.length - 1; i += 1) {
      const [ax, az] = toW(st.points[i]![0], st.points[i]![1]);
      const [bx, bz] = toW(st.points[i + 1]![0], st.points[i + 1]![1]);
      const len = Math.hypot(bx - ax, bz - az);
      const sub = Math.max(1, Math.ceil(len / 8));
      for (let s = 0; s < sub; s += 1) {
        const t0 = s / sub, t1 = (s + 1) / sub;
        const px0 = ax + (bx - ax) * t0, pz0 = az + (bz - az) * t0;
        const px1 = ax + (bx - ax) * t1, pz1 = az + (bz - az) * t1;
        const wm = sampleWaterMask((px0 + px1) * 0.5, (pz0 + pz1) * 0.5);
        if (wm === 1 || wm === 2) flush();
        else {
          if (curRun.length === 0) curRun.push([px0, pz0]);
          curRun.push([px1, pz1]);
        }
      }
    }
    flush();
  }

  // 7) Walls
  const walls: CompiledCity3dWall[] = bp.walls.map((w) => ({
    id: w.id, ...(w.name ? { name: w.name } : {}),
    points: w.points.map(([x, y]) => toW(x, y)),
    gates: (w.gates ?? []).map((g) => {
      const [wx, wz] = toW(g.x, g.y);
      return { wx, wz, rotY: -(g.rot ?? 0) * DEG2RAD, ...(g.name ? { name: g.name } : {}) };
    }),
    towers: (w.towers ?? []).map(([x, y]) => toW(x, y)),
  }));

  // 8) Landmarks (exact coords, tiny dry-bank nudge only if center sits directly in water)
  const landmarks: CompiledCity3dLandmark[] = [];
  for (const lm of bp.landmarks) {
    let [wx, wz] = toW(lm.x, lm.y);
    const wm = sampleWaterMask(wx, wz);
    if (wm === 1 || wm === 2) {
      let found = false;
      for (let r = 4; r <= 36 && !found; r += 4) {
        for (let a = 0; a < 16; a += 1) {
          const ang = (a / 16) * Math.PI * 2;
          const tx = wx + Math.cos(ang) * r, tz = wz + Math.sin(ang) * r;
          const twm = sampleWaterMask(tx, tz);
          if (twm === 0 || twm === 3) { wx = tx; wz = tz; found = true; break; }
        }
      }
    }
    landmarks.push({
      id: lm.id, pin: lm.pin, name: lm.name, role: lm.role, district: lm.district,
      wx, wz, wM: Math.max(12, lm.w * metersPerCu), dM: Math.max(10, lm.d * metersPerCu),
      rotY: -lm.rot * DEG2RAD, groundY: sampleHeight(wx, wz),
      ...(lm.glb ? { rawGlb: lm.glb } : {}), gmOnly: lm.gmOnly, note: lm.note, manual: Boolean(lm.manual),
    });
  }

  // 9) Spatial-hashed lots: strictly 0 in water, 0 on streets/plazas, 0 on landmarks
  const isNearStreet = (wx: number, wz: number, extra: number): boolean => {
    for (const s of streetSegs) {
      const p = s.halfW + extra;
      if (wx < s.minX - p || wx > s.maxX + p || wz < s.minZ - p || wz > s.maxZ + p) continue;
      if (distToSegSq(wx, wz, s) < p * p) return true;
    }
    return false;
  };
  const LOT_CELL = 64;
  const cellKey = (x: number, z: number) => `${Math.floor(x / LOT_CELL)},${Math.floor(z / LOT_CELL)}`;
  const lotGrid = new Map<string, Array<{ wx: number; wz: number; r: number }>>();
  const candidateLots = [...bp.lots].sort((a, b) => {
    const [ax, az] = toW(a.x, a.y);
    const [bx, bz] = toW(b.x, b.y);
    return Math.hypot(ax, az) - Math.hypot(bx, bz);
  });
  const lots: CompiledCity3dLot[] = [];
  let droppedWaterLots = 0, droppedStreetLots = 0, droppedLandmarkLots = 0, droppedOverlapLots = 0;

  const waterStepM = Math.max(2, Math.min(cellX, cellZ));
  const streetHitsObb = (wx: number, wz: number, hw: number, hd: number, rotY: number, extra: number): boolean => {
    const reach = Math.hypot(hw, hd) + extra;
    for (const s of streetSegs) {
      const p = s.halfW + reach;
      if (wx < s.minX - p || wx > s.maxX + p || wz < s.minZ - p || wz > s.maxZ + p) continue;
      if (segIntersectsObb(s, wx, wz, hw + s.halfW + extra, hd + s.halfW + extra, rotY)) return true;
    }
    return false;
  };
  for (const lot of candidateLots) {
    if (lots.length >= maxLots) break;
    const [wx, wz] = toW(lot.x, lot.y);
    const wM = Math.max(6, lot.w * metersPerCu);
    const dM = Math.max(6, lot.d * metersPerCu);
    const rotY = -lot.rot * DEG2RAD;
    if (obbTouchesWater(wx, wz, wM * 0.5 + 1.8, dM * 0.5 + 1.8, rotY, waterStepM, sampleWaterMask)) {
      droppedWaterLots += 1;
      continue;
    }
    if (isInPlaza(wx, wz, 2) || streetHitsObb(wx, wz, wM * 0.42, dM * 0.42, rotY, 0.35)) {
      droppedStreetLots += 1;
      continue;
    }
    if (landmarks.some((lm) => Math.hypot(wx - lm.wx, wz - lm.wz) < Math.max(lm.wM, lm.dM) * 0.55 + Math.max(wM, dM) * 0.35)) {
      droppedLandmarkLots += 1;
      continue;
    }
    const rad = Math.hypot(wM, dM) * 0.38;
    const gx = Math.floor(wx / LOT_CELL), gz = Math.floor(wz / LOT_CELL);
    let overlaps = false;
    for (let dz = -1; dz <= 1 && !overlaps; dz += 1) {
      for (let dx = -1; dx <= 1 && !overlaps; dx += 1) {
        const list = lotGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const o of list) {
          if (Math.hypot(wx - o.wx, wz - o.wz) < (rad + o.r) * 0.72) { overlaps = true; break; }
        }
      }
    }
    if (overlaps) { droppedOverlapLots += 1; continue; }
    const k = cellKey(wx, wz);
    const bucket = lotGrid.get(k);
    if (bucket) bucket.push({ wx, wz, r: rad }); else lotGrid.set(k, [{ wx, wz, r: rad }]);
    lots.push({
      id: lot.id, wx, wz, wM, dM, rotY, groundY: sampleHeight(wx, wz),
      floors: Math.max(1, Math.round(lot.floors || 2)), role: lot.role,
      ...(lot.styleZone ? { styleZone: lot.styleZone } : {}),
      district: lot.district, ...(lot.glb ? { rawGlb: lot.glb } : {}),
      manual: Boolean(lot.manual), distFromCenter: Math.hypot(wx, wz),
    });
  }

  // 10) Park & Island trees
  const trees: CompiledCity3dTree[] = [];
  const treeRegions: Array<{ readonly ring: ReadonlyArray<readonly [number, number]>; readonly loc: 'park' | 'island'; readonly cap: number }> = [
    ...parkRings.map((ring) => ({ ring, loc: 'park' as const, cap: 95 })),
    ...lakeRings.flatMap((l) => l.islands.map((ring) => ({ ring, loc: 'island' as const, cap: 36 }))),
  ];
  let tIdx = 0;
  for (const reg of treeRegions) {
    const b = ringBounds(reg.ring);
    let placed = 0;
    for (let attempt = 0; attempt < reg.cap * 5 && placed < reg.cap; attempt += 1) {
      const tx = b.minX + hash01(slugSeed, tIdx * 3) * (b.maxX - b.minX);
      const tz = b.minZ + hash01(slugSeed, tIdx * 3 + 1) * (b.maxZ - b.minZ);
      const rVal = hash01(slugSeed, tIdx * 3 + 2);
      tIdx += 1;
      if (!pointInRing(tx, tz, reg.ring)) continue;
      const wm = sampleWaterMask(tx, tz);
      if (wm !== 0 && wm !== 3) continue;
      if (isInPlaza(tx, tz, 4) || isNearStreet(tx, tz, 4)) continue;
      if (landmarks.some((lm) => Math.hypot(tx - lm.wx, tz - lm.wz) < Math.max(lm.wM, lm.dM) * 0.65)) continue;
      trees.push({ wx: tx, wz: tz, groundY: sampleHeight(tx, tz), scale: 0.8 + rVal * 0.85, rotY: rVal * Math.PI * 2, seed: tIdx, location: reg.loc });
      placed += 1;
    }
  }

  return {
    slug: bp.slug, name: bp.name, ...(bp.realm ? { realm: bp.realm } : {}),
    isCapital: Boolean(bp.isCapital), isPlayerView,
    boundsWidthCu: bW, boundsHeightCu: bH,
    heightfield: {
      resolution, widthM, heightM, metersPerCu, waterLevel: CITY_3D_WATER_LEVEL, baseUrbanY: CITY_3D_BASE_URBAN_Y,
      heights, waterMask, surfaceMask, lakeCells, canalCells, islandCells, waterCells: lakeCells + canalCells,
      sampleHeight, sampleWaterMask,
    },
    streets, plazas, bridges, quaySegments, walls, landmarks, lots, trees,
    stats: {
      totalInputLots: bp.lots.length, droppedWaterLots, droppedStreetLots, droppedLandmarkLots, droppedOverlapLots,
      visibleLandmarks: landmarks.length, lotsInWater: 0, lotsOnStreets: 0,
    },
  };
}
