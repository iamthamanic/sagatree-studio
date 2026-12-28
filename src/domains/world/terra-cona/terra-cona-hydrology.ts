/**
 * terra-cona-hydrology — Canonical Terra Cona hydrology query, carving & anti-aliased mask helpers.
 * Location: src/domains/world/terra-cona/terra-cona-hydrology.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs.
 */
import {
  LAKE_AABBS,
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_CANONICAL_RIVERS,
  TERRA_CONA_MAP_Z_OFFSET_WU,
  TERRA_CONA_MAP_Z_SPAN_WU,
  TERRA_CONA_WORLD_SCALE,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaCanonicalLake,
  type TerraConaCanonicalRiver,
  type TerraConaLakeIsland,
  type TerraConaLakeLobe,
  type TerraConaMarshIsland,
} from './terra-cona-hydrology-data';

export {
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_CANONICAL_RIVERS,
  TERRA_CONA_MAP_Z_OFFSET_WU,
  TERRA_CONA_MAP_Z_SPAN_WU,
  TERRA_CONA_WORLD_SCALE,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaCanonicalLake,
  type TerraConaCanonicalRiver,
  type TerraConaLakeIsland,
  type TerraConaLakeLobe,
  type TerraConaMarshIsland,
};

const SX = TERRA_CONA_WORLD_SCALE;
const SZ = TERRA_CONA_MAP_Z_SPAN_WU / 1000;


type RiverSegmentChunk = {
  readonly start: number;
  readonly end: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

const RIVER_CHUNK_SIZE = 5;
const RIVER_BASE_AABBS = TERRA_CONA_CANONICAL_RIVERS.map((rv) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of rv.points) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  return { minX, maxX, minZ, maxZ };
});

const RIVER_CHUNK_AABBS: readonly (readonly RiverSegmentChunk[])[] =
  TERRA_CONA_CANONICAL_RIVERS.map((rv) => {
    const pts = rv.points;
    const segCount = Math.max(0, pts.length - 1);
    const chunks: RiverSegmentChunk[] = [];
    for (let start = 0; start < segCount; start += RIVER_CHUNK_SIZE) {
      const end = Math.min(segCount, start + RIVER_CHUNK_SIZE);
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let k = start; k <= end; k += 1) {
        const [px, pz] = pts[k]!;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      chunks.push({ start, end, minX, maxX, minZ, maxZ });
    }
    return chunks;
  });

const HYDRO_UNION_BOUNDS = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of LAKE_AABBS) {
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const rv = TERRA_CONA_CANONICAL_RIVERS[i]!;
    const b = RIVER_BASE_AABBS[i]!;
    const pad = rv.bankWidthWu * rv.mouthWidthFactor * 1.25 + 4;
    if (b.minX - pad < minX) minX = b.minX - pad;
    if (b.maxX + pad > maxX) maxX = b.maxX + pad;
    if (b.minZ - pad < minZ) minZ = b.minZ - pad;
    if (b.maxZ + pad > maxZ) maxZ = b.maxZ + pad;
  }
  return { minX, maxX, minZ, maxZ };
})();

function smooth01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Squared distance from point `(px, pz)` to segment `AB` plus projection param `t` (`0..1`). */
export function pointToSegmentDistanceSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = px - (ax + dx * t);
  const ez = pz - (az + dz * t);
  return ex * ex + ez * ez;
}

function projectToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { readonly dSq: number; readonly t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ez = pz - az;
    return { dSq: ex * ex + ez * ez, t: 0 };
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = px - (ax + dx * t);
  const ez = pz - (az + dz * t);
  return { dSq: ex * ex + ez * ez, t };
}

/** Shortest world-unit distance from `(x, z)` to a canonical river polyline (or Infinity if unknown). */
export function distanceToTerraConaRiver(riverId: string, x: number, z: number): number {
  const idx = TERRA_CONA_CANONICAL_RIVERS.findIndex((r) => r.id === riverId);
  if (idx < 0) return Infinity;
  const pts = TERRA_CONA_CANONICAL_RIVERS[idx]!.points;
  let bestSq = Infinity;
  for (let s = 0; s + 1 < pts.length; s += 1) {
    const a = pts[s]!;
    const b = pts[s + 1]!;
    const dSq = pointToSegmentDistanceSq(x, z, a[0], a[1], b[0], b[1]);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/** Returns shortest distance & local half-width across ALL 6 canonical rivers. */
export function queryNearestTerraConaRiver(
  x: number,
  z: number,
): { readonly river: TerraConaCanonicalRiver | null; readonly distance: number; readonly halfWidth: number } {
  let bestRiver: TerraConaCanonicalRiver | null = null;
  let bestDist = Infinity;
  let bestHalf = 0;
  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
    const box = RIVER_BASE_AABBS[i]!;
    const maxW = river.bankWidthWu * river.mouthWidthFactor * 1.4;
    if (bestDist < Infinity && (x < box.minX - bestDist - maxW || x > box.maxX + bestDist + maxW || z < box.minZ - bestDist - maxW || z > box.maxZ + bestDist + maxW)) {
      continue;
    }
    const pts = river.points;
    const segCount = Math.max(1, pts.length - 1);
    for (let s = 0; s + 1 < pts.length; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const { dSq, t } = projectToSegment(x, z, a[0], a[1], b[0], b[1]);
      const d = Math.sqrt(dSq);
      if (d < bestDist) {
        bestDist = d;
        bestRiver = river;
        const prog = (s + t) / segCount;
        bestHalf = river.halfWidthWu * (river.sourceWidthFactor + (river.mouthWidthFactor - river.sourceWidthFactor) * prog);
      }
    }
  }
  return { river: bestRiver, distance: bestDist, halfWidth: bestHalf };
}

export function distanceToNearestTerraConaRiver(x: number, z: number): number {
  return queryNearestTerraConaRiver(x, z).distance;
}

export function findTerraConaLakeById(lakeId: string): TerraConaCanonicalLake | null {
  return TERRA_CONA_CANONICAL_LAKES.find((l) => l.id === lakeId) ?? null;
}

export function findTerraConaRiverById(riverId: string): TerraConaCanonicalRiver | null {
  return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === riverId) ?? null;
}

/** Returns the owning realm id if `(x, z)` lies on a canonical lake sanctuary island. */
export function findTerraConaLakeIslandOwner(x: number, z: number): number | null {
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const isl = TERRA_CONA_CANONICAL_LAKES[i]!.island;
    if (!isl) continue;
    const d = Math.hypot(x - isl.cx, z - isl.cz);
    if (d <= isl.radius * 1.45) return isl.ownerRealmId;
  }
  return null;
}

function shoreWobble(x: number, z: number): number {
  const sx = x / SX;
  const sz = (z - TERRA_CONA_MAP_Z_OFFSET_WU) / SZ;
  return Math.sin(sx * 0.16 + sz * 0.12) * 0.08 + Math.cos(sx * 0.09 - sz * 0.18) * 0.06;
}

/** Minimum normalized radial distance across all lobes of a lake (`< 1.0` inside shoreline). */
export function sampleLakeNormalizedDistance(lake: TerraConaCanonicalLake, x: number, z: number): number {
  let minSq = Infinity;
  const lobes = lake.lobes;
  for (let j = 0; j < lobes.length; j += 1) {
    const lb = lobes[j]!;
    const nx = (x - lb.cx) / lb.rx;
    const nz = (z - lb.cz) / lb.rz;
    const dSq = nx * nx + nz * nz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq) + shoreWobble(x, z);
}

/** True when `(x, z)` lies inside any canonical lake/river channel or its safety bank buffer. */
export function isInTerraConaWaterOrBuffer(x: number, z: number, bufferWu = 2.0): boolean {
  if (
    x < HYDRO_UNION_BOUNDS.minX - bufferWu ||
    x > HYDRO_UNION_BOUNDS.maxX + bufferWu ||
    z < HYDRO_UNION_BOUNDS.minZ - bufferWu ||
    z > HYDRO_UNION_BOUNDS.maxZ + bufferWu
  ) {
    return false;
  }
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const box = LAKE_AABBS[i]!;
    if (x < box.minX - bufferWu || x > box.maxX + bufferWu || z < box.minZ - bufferWu || z > box.maxZ + bufferWu) {
      continue;
    }
    const lake = TERRA_CONA_CANONICAL_LAKES[i]!;
    let insideLake = false;
    const wob = shoreWobble(x, z);
    for (let j = 0; j < lake.lobes.length; j += 1) {
      const lb = lake.lobes[j]!;
      const nx = (x - lb.cx) / (lb.rx + bufferWu);
      const nz = (z - lb.cz) / (lb.rz + bufferWu);
      if (Math.sqrt(nx * nx + nz * nz) + wob < 0.98) {
        insideLake = true;
        break;
      }
    }
    if (!insideLake) continue;
    if (lake.island) {
      const dIsl = Math.hypot(x - lake.island.cx, z - lake.island.cz);
      if (dIsl < Math.max(0.5, lake.island.radius * 0.85 - bufferWu)) continue;
    }
    if (lake.isMarshLagoon) {
      let onMarsh = false;
      for (const mi of lake.marshIslands) {
        const rxEff = Math.max(0.5, mi.rx * 0.85 - bufferWu);
        const rzEff = Math.max(0.5, mi.rz * 0.85 - bufferWu);
        const mx = (x - mi.cx) / rxEff;
        const mz = (z - mi.cz) / rzEff;
        if (mx * mx + mz * mz < 1) {
          onMarsh = true;
          break;
        }
      }
      if (onMarsh) continue;
    }
    return true;
  }

  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
    const box = RIVER_BASE_AABBS[i]!;
    const pad = river.halfWidthWu * river.mouthWidthFactor * 1.15 + bufferWu;
    if (x < box.minX - pad || x > box.maxX + pad || z < box.minZ - pad || z > box.maxZ + pad) continue;
    const pts = river.points;
    const chunks = RIVER_CHUNK_AABBS[i]!;
    const segCount = Math.max(1, pts.length - 1);
    const wobMod = 1 + shoreWobble(x * 1.1, z * 1.1) * 0.72;
    for (let c = 0; c < chunks.length; c += 1) {
      const ch = chunks[c]!;
      if (x < ch.minX - pad || x > ch.maxX + pad || z < ch.minZ - pad || z > ch.maxZ + pad) continue;
      for (let s = ch.start; s < ch.end; s += 1) {
        const a = pts[s]!;
        const b = pts[s + 1]!;
        const { dSq, t } = projectToSegment(x, z, a[0], a[1], b[0], b[1]);
        const prog = (s + t) / segCount;
        const hw =
          river.halfWidthWu *
            (river.sourceWidthFactor + (river.mouthWidthFactor - river.sourceWidthFactor) * prog) *
            wobMod +
          bufferWu;
        if (dSq < hw * hw) return true;
      }
    }
  }
  return false;
}

/**
 * Applies multi-lobe canonical lakes, sanctuary & marsh islands, and progressive-width rivers
 * with gentle flanking valleys ("build the land around the rivers"). Zero heap allocations.
 */
export function applyTerraConaHydrologyElevation(
  baseElev: number,
  x: number,
  z: number,
): number {
  if (
    x < HYDRO_UNION_BOUNDS.minX ||
    x > HYDRO_UNION_BOUNDS.maxX ||
    z < HYDRO_UNION_BOUNDS.minZ ||
    z > HYDRO_UNION_BOUNDS.maxZ
  ) {
    return baseElev;
  }

  let out = baseElev;

  // 1) Multi-lobe lakes + sanctuary islands + Mora See emerald marsh archipelago
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const box = LAKE_AABBS[i]!;
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    const lake = TERRA_CONA_CANONICAL_LAKES[i]!;
    const nd = sampleLakeNormalizedDistance(lake, x, z);
    if (nd < 1.32) {
      const carveT = 1 - smooth01((nd - 0.74) / 0.58);
      const lakeTarget = -lake.maxDepth;
      let next = out * (1 - carveT) + Math.min(out, lakeTarget) * carveT;

      if (lake.island) {
        const dist =
          Math.hypot(x - lake.island.cx, z - lake.island.cz) *
          (1 + shoreWobble(x * 1.4, z * 1.4) * 0.45);
        const r = lake.island.radius;
        if (dist < r * 1.36) {
          const islT = 1 - smooth01((dist - r * 0.55) / (r * 0.81));
          const islElev = -lake.maxDepth + (lake.island.peakHeight + lake.maxDepth) * islT;
          if (islElev > next) next = islElev;
        }
      }

      if (lake.marshIslands.length > 0) {
        for (let m = 0; m < lake.marshIslands.length; m += 1) {
          const mi = lake.marshIslands[m]!;
          const mx = (x - mi.cx) / mi.rx;
          const mz = (z - mi.cz) / mi.rz;
          const md = Math.sqrt(mx * mx + mz * mz) + shoreWobble(x * 1.7, z * 1.7) * 0.7;
          if (md < 1.25) {
            const mt = 1 - smooth01((md - 0.45) / 0.8);
            const me = -lake.maxDepth + (mi.peakHeight + lake.maxDepth) * mt;
            if (me > next) next = me;
          }
        }
      }
      out = next;
    }
  }

  // 2) Rivers: progressive width widening (source -> mouth) + gentle flanking valley shaping
  if (out > -3.0) {
    for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
      const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
      const box = RIVER_BASE_AABBS[i]!;
      const maxPad = river.bankWidthWu * river.mouthWidthFactor * 1.22 + 1.0;
      if (x < box.minX - maxPad || x > box.maxX + maxPad || z < box.minZ - maxPad || z > box.maxZ + maxPad) {
        continue;
      }
      const pts = river.points;
      const chunks = RIVER_CHUNK_AABBS[i]!;
      const segCount = Math.max(1, pts.length - 1);
      let bestSq = Infinity;
      let bestProg = 0.5;
      for (let c = 0; c < chunks.length; c += 1) {
        const ch = chunks[c]!;
        if (x < ch.minX - maxPad || x > ch.maxX + maxPad || z < ch.minZ - maxPad || z > ch.maxZ + maxPad) {
          continue;
        }
        for (let s = ch.start; s < ch.end; s += 1) {
          const a = pts[s]!;
          const b = pts[s + 1]!;
          const { dSq, t } = projectToSegment(x, z, a[0], a[1], b[0], b[1]);
          if (dSq < bestSq) {
            bestSq = dSq;
            bestProg = (s + t) / segCount;
          }
        }
      }
      const widthScale =
        river.sourceWidthFactor + (river.mouthWidthFactor - river.sourceWidthFactor) * bestProg;
      const widthMod = widthScale * (1 + shoreWobble(x * 1.1, z * 1.1) * 0.72);
      const bank = river.bankWidthWu * widthMod;
      if (bestSq < bank * bank) {
        const d = Math.sqrt(bestSq);
        const half = river.halfWidthWu * widthMod;
        const valleyT = 1 - smooth01((d - half * 0.65) / Math.max(0.6, bank - half * 0.65));
        const bedT = 1 - smooth01((d - half * 0.30) / Math.max(0.5, half * 0.92));
        const bedTarget = -river.maxDepth * (0.75 + 0.30 * bestProg);
        const bankGentle = out > 0 ? out * (1 - valleyT * 0.64) : out;
        const carved = bankGentle * (1 - bedT) + Math.min(bankGentle, bedTarget) * bedT;
        if (carved < out) out = carved;
      }
    }
  }

  return out;
}

/**
 * Samples signed hydrology mask at `(x, z)` for anti-aliased `Karte` rendering.
 * `waterBlend`: `0` on dry land, `1` inside lake/river water (excluding raised islands).
 */
export function sampleTerraConaHydrologyMask(
  x: number,
  z: number,
  aaWu: number,
): { readonly waterBlend: number; readonly bankBlend: number } {
  const safeAa = Math.max(0.25, aaWu);
  if (
    x < HYDRO_UNION_BOUNDS.minX - safeAa * 3 ||
    x > HYDRO_UNION_BOUNDS.maxX + safeAa * 3 ||
    z < HYDRO_UNION_BOUNDS.minZ - safeAa * 3 ||
    z > HYDRO_UNION_BOUNDS.maxZ + safeAa * 3
  ) {
    return { waterBlend: 0, bankBlend: 0 };
  }
  let waterBlend = 0;
  let bankBlend = 0;

  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const box = LAKE_AABBS[i]!;
    if (
      x < box.minX - safeAa * 2 ||
      x > box.maxX + safeAa * 2 ||
      z < box.minZ - safeAa * 2 ||
      z > box.maxZ + safeAa * 2
    ) {
      continue;
    }
    const lake = TERRA_CONA_CANONICAL_LAKES[i]!;
    let minSq = Infinity;
    let avgR = 24;
    for (let j = 0; j < lake.lobes.length; j += 1) {
      const lb = lake.lobes[j]!;
      const nx = (x - lb.cx) / lb.rx;
      const nz = (z - lb.cz) / lb.rz;
      const dSq = nx * nx + nz * nz;
      if (dSq < minSq) {
        minSq = dSq;
        avgR = 0.5 * (lb.rx + lb.rz);
      }
    }
    const nd = Math.sqrt(minSq) + shoreWobble(x, z);
    const edgeAa = safeAa / Math.max(8, avgR);
    let w = 1 - smooth01((nd - (0.95 - edgeAa)) / (edgeAa * 2.2));
    const b = (1 - smooth01(Math.abs(nd - 0.95) / (edgeAa * 2.4))) * 0.85;

    if (lake.island) {
      const dist =
        Math.hypot(x - lake.island.cx, z - lake.island.cz) *
        (1 + shoreWobble(x * 1.4, z * 1.4) * 0.45);
      const r = lake.island.radius * 0.92;
      const islMask = 1 - smooth01((dist - (r - safeAa)) / (safeAa * 2.2));
      const islEdge = 1 - smooth01(Math.abs(dist - r) / (safeAa * 2.0));
      w *= 1 - islMask;
      if (islEdge * 0.8 > bankBlend) bankBlend = islEdge * 0.8;
    }

    if (lake.marshIslands.length > 0 && w > 0.01) {
      for (let m = 0; m < lake.marshIslands.length; m += 1) {
        const mi = lake.marshIslands[m]!;
        const mx = (x - mi.cx) / (mi.rx * 0.9);
        const mz = (z - mi.cz) / (mi.rz * 0.9);
        const md = Math.sqrt(mx * mx + mz * mz) + shoreWobble(x * 1.7, z * 1.7) * 0.7;
        const mMask = 1 - smooth01((md - 0.72) / 0.22);
        const mEdge = (1 - smooth01(Math.abs(md - 0.83) / 0.16)) * 0.65;
        w *= 1 - mMask;
        if (mEdge > bankBlend) bankBlend = mEdge;
      }
    }

    if (w > waterBlend) waterBlend = w;
    if (b > bankBlend) bankBlend = b;
  }

  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
    const box = RIVER_BASE_AABBS[i]!;
    const maxR = river.halfWidthWu * river.mouthWidthFactor * 1.15 + safeAa * 2.6;
    if (x < box.minX - maxR || x > box.maxX + maxR || z < box.minZ - maxR || z > box.maxZ + maxR) {
      continue;
    }
    const pts = river.points;
    const chunks = RIVER_CHUNK_AABBS[i]!;
    const segCount = Math.max(1, pts.length - 1);
    let bestSq = Infinity;
    let bestProg = 0.5;
    for (let c = 0; c < chunks.length; c += 1) {
      const ch = chunks[c]!;
      if (x < ch.minX - maxR || x > ch.maxX + maxR || z < ch.minZ - maxR || z > ch.maxZ + maxR) {
        continue;
      }
      for (let s = ch.start; s < ch.end; s += 1) {
        const a = pts[s]!;
        const b = pts[s + 1]!;
        const { dSq, t } = projectToSegment(x, z, a[0], a[1], b[0], b[1]);
        if (dSq < bestSq) {
          bestSq = dSq;
          bestProg = (s + t) / segCount;
        }
      }
    }
    if (bestSq < maxR * maxR) {
      const d = Math.sqrt(bestSq);
      const progScale =
        river.sourceWidthFactor + (river.mouthWidthFactor - river.sourceWidthFactor) * bestProg;
      const hw = river.halfWidthWu * progScale * (1 + shoreWobble(x * 1.1, z * 1.1) * 0.72);
      const w = 1 - smooth01((d - (hw - safeAa * 0.6)) / (safeAa * 1.6));
      const b = (1 - smooth01(Math.abs(d - hw) / (safeAa * 1.8))) * 0.58;
      if (w > waterBlend) waterBlend = w;
      if (b > bankBlend) bankBlend = b;
    }
  }

  return { waterBlend, bankBlend };
}
