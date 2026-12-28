/**
 * terra-cona-hydrology — Canonical Terra Cona lakes, lake sanctuary islands & rivers.
 * Location: src/domains/world/auenwelt/terra-cona-hydrology.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs.
 * Single Source of Truth shared by:
 *   1. `terra-cona-v8-relief.ts` (3D heightfield carving + raised lake islands)
 *   2. `terra-cona-political-map.ts` (smooth anti-aliased `Karte` rendering)
 *   3. `terra-cona-world-pois.ts` (topologically valid lake-island & river POIs)
 */

export type TerraConaLakeIsland = {
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
  readonly peakHeight: number;
  readonly ownerRealmId: number;
};

export type TerraConaCanonicalLake = {
  readonly id: string;
  readonly name: string;
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
  readonly maxDepth: number;
  readonly island: TerraConaLakeIsland | null;
};

export type TerraConaCanonicalRiver = {
  readonly id: string;
  readonly name: string;
  readonly halfWidthWu: number;
  readonly bankWidthWu: number;
  readonly maxDepth: number;
  readonly points: readonly (readonly [number, number])[];
};

/** Canonical linear world expansion factor (`1.55² = 2.4025×` continent area). */
export const TERRA_CONA_WORLD_SCALE = 1.55 as const;
const S = TERRA_CONA_WORLD_SCALE;
const scCoord = (v: number): number => Math.round(v * S * 100) / 100;
const scRiverW = (v: number): number => Math.round(v * 1.25 * 100) / 100;

/** 3 canonical inland lakes (Edal See & Sinobellen Seenplatte include central sanctuary islands). */
const RAW_TERRA_CONA_CANONICAL_LAKES: readonly TerraConaCanonicalLake[] = [
  {
    id: 'geo-edal-see',
    name: 'Der Edal See',
    cx: 400,
    cz: 175,
    rx: 18,
    rz: 12,
    maxDepth: 3.8,
    island: { cx: 400, cz: 175, radius: 4.4, peakHeight: 4.2, ownerRealmId: 16 }, // Valyr
  },
  {
    id: 'geo-sinobellen',
    name: 'Die Sinobellen Seenplatte',
    cx: 340,
    cz: 400,
    rx: 22,
    rz: 13.5,
    maxDepth: 4.0,
    island: { cx: 340, cz: 400, radius: 4.6, peakHeight: 4.5, ownerRealmId: 11 }, // Sinor
  },
  {
    id: 'geo-mora-see',
    name: 'Der Mora See',
    cx: 400,
    cz: 640,
    rx: 19,
    rz: 13,
    maxDepth: 3.2,
    island: null,
  },
];

export const TERRA_CONA_CANONICAL_LAKES: readonly TerraConaCanonicalLake[] =
  RAW_TERRA_CONA_CANONICAL_LAKES.map((l) => ({
    ...l,
    cx: scCoord(l.cx),
    cz: scCoord(l.cz),
    rx: scCoord(l.rx),
    rz: scCoord(l.rz),
    island: l.island
      ? {
          ...l.island,
          cx: scCoord(l.island.cx),
          cz: scCoord(l.island.cz),
          radius: scCoord(l.island.radius),
        }
      : null,
  }));

/** Subdivides sparse river waypoints into an organic Catmull-Rom spline polyline. */
function subdivideRiverCatmullRom(
  rawPts: readonly (readonly [number, number])[],
  stepsPerSpan = 5,
): readonly (readonly [number, number])[] {
  if (rawPts.length < 3 || stepsPerSpan <= 1) return rawPts;
  const out: Array<readonly [number, number]> = [];
  const last = rawPts.length - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = rawPts[Math.max(0, i - 1)]!;
    const p1 = rawPts[i]!;
    const p2 = rawPts[i + 1]!;
    const p3 = rawPts[Math.min(last, i + 2)]!;
    for (let s = 0; s < stepsPerSpan; s += 1) {
      const t = s / stepsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push(rawPts[last]!);
  return out;
}

/** 6 canonical rivers with natural S-meanders routed cleanly around all 23 capitals. */
const RAW_TERRA_CONA_CANONICAL_RIVERS: readonly TerraConaCanonicalRiver[] = [
  {
    id: 'geo-astrom',
    name: 'Der Astrom',
    halfWidthWu: 3.1,
    bankWidthWu: 9.6,
    maxDepth: 2.5,
    // Gentle valley bends through Warnock / Osmokan north of Das Kulria Gebirge & Al-Dakar.
    points: [
      [718, 686],
      [734, 650],
      [764, 616],
      [774, 578],
      [802, 540],
      [800, 502],
      [826, 466],
      [838, 434],
      [852, 408],
    ],
  },
  {
    id: 'geo-glastar',
    name: 'Der Glastar',
    halfWidthWu: 2.9,
    bankWidthWu: 9.2,
    maxDepth: 2.3,
    points: [
      [416, 174],
      [448, 171],
      [482, 152],
      [524, 156],
      [562, 134],
      [602, 120],
      [626, 76],
    ],
  },
  {
    id: 'geo-silvesse',
    name: 'Die Silvesse',
    halfWidthWu: 3.2,
    bankWidthWu: 9.8,
    maxDepth: 2.5,
    // Natural meandering curve east of Durgai so both capitals stay solidly dry.
    points: [
      [400, 186],
      [412, 224],
      [392, 266],
      [414, 314],
      [398, 358],
      [382, 396],
      [390, 440],
      [356, 486],
    ],
  },
  {
    id: 'geo-elvenach',
    name: 'Die Elvenach',
    halfWidthWu: 2.9,
    bankWidthWu: 9.4,
    maxDepth: 2.4,
    points: [
      [320, 404],
      [290, 428],
      [262, 462],
      [226, 502],
      [208, 548],
      [188, 594],
      [194, 628],
      [184, 654],
    ],
  },
  {
    id: 'geo-zinn',
    name: 'Der Zinn',
    halfWidthWu: 2.8,
    bankWidthWu: 9.0,
    maxDepth: 2.2,
    points: [
      [662, 558],
      [636, 536],
      [614, 510],
      [576, 502],
      [552, 482],
      [524, 470],
    ],
  },
  {
    id: 'geo-katamas',
    name: 'Der Katamas',
    halfWidthWu: 3.0,
    bankWidthWu: 9.4,
    maxDepth: 2.4,
    points: [
      [726, 738],
      [748, 760],
      [738, 792],
      [766, 822],
      [776, 862],
    ],
  },
];

export const TERRA_CONA_CANONICAL_RIVERS: readonly TerraConaCanonicalRiver[] =
  RAW_TERRA_CONA_CANONICAL_RIVERS.map((rv) => ({
    ...rv,
    halfWidthWu: scRiverW(rv.halfWidthWu),
    bankWidthWu: scRiverW(rv.bankWidthWu),
    points: subdivideRiverCatmullRom(rv.points, 5).map(
      ([px, pz]) => [scCoord(px), scCoord(pz)] as const,
    ),
  }));

// Generous AABBs (factor 1.50 covers max shoreWobble ±0.14 with nd < 1.32).
const LAKE_AABBS = TERRA_CONA_CANONICAL_LAKES.map((l) => ({
  minX: l.cx - l.rx * 1.5,
  maxX: l.cx + l.rx * 1.5,
  minZ: l.cz - l.rz * 1.5,
  maxZ: l.cz + l.rz * 1.5,
}));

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

type RiverSegmentChunk = {
  readonly start: number;
  readonly end: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

const RIVER_CHUNK_SIZE = 5;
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

function smooth01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Squared distance from point `(px, pz)` to segment `AB`. */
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

/** Shortest world-unit distance from `(x, z)` to a canonical river polyline (or Infinity if unknown). */
export function distanceToTerraConaRiver(riverId: string, x: number, z: number): number {
  const river = TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === riverId);
  if (!river) return Infinity;
  let bestSq = Infinity;
  const pts = river.points;
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dSq = pointToSegmentDistanceSq(x, z, a[0], a[1], b[0], b[1]);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

export function findTerraConaLakeById(lakeId: string): TerraConaCanonicalLake | null {
  return TERRA_CONA_CANONICAL_LAKES.find((l) => l.id === lakeId) ?? null;
}

export function findTerraConaRiverById(riverId: string): TerraConaCanonicalRiver | null {
  return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === riverId) ?? null;
}

/**
 * Returns the owning realm id if `(x, z)` lies on a canonical lake sanctuary island.
 */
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
  const sx = x / S;
  const sz = z / S;
  return Math.sin(sx * 0.17 + sz * 0.11) * 0.08 + Math.cos(sx * 0.09 - sz * 0.19) * 0.06;
}

/**
 * Applies canonical Terra Cona lakes, raised central sanctuary islands, and carved rivers
 * onto a base land elevation. Zero heap allocations so it is fast enough for 1024x1024 builds.
 */
export function applyTerraConaHydrologyElevation(
  baseElev: number,
  x: number,
  z: number,
): number {
  if (x < 160 * S || x > 875 * S || z < 65 * S || z > 880 * S) return baseElev;

  let out = baseElev;

  // 1) Lakes (with raised central islands inside Edal See & Sinobellen Seenplatte)
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const box = LAKE_AABBS[i]!;
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    const lake = TERRA_CONA_CANONICAL_LAKES[i]!;
    const nx = (x - lake.cx) / lake.rx;
    const nz = (z - lake.cz) / lake.rz;
    const nd = Math.sqrt(nx * nx + nz * nz) + shoreWobble(x, z);
    if (nd < 1.32) {
      // Smooth bowl bottoms out at nd <= 0.72 and blends gently back to baseElev by nd = 1.32.
      const carveT = 1 - smooth01((nd - 0.72) / 0.6);
      const lakeTarget = -lake.maxDepth;
      let next = out * (1 - carveT) + Math.min(out, lakeTarget) * carveT;

      if (lake.island) {
        const dx = x - lake.island.cx;
        const dz = z - lake.island.cz;
        const dist = Math.hypot(dx, dz) * (1 + shoreWobble(x * 1.4, z * 1.4) * 0.45);
        const r = lake.island.radius;
        if (dist < r * 1.38) {
          const islT = 1 - smooth01((dist - r * 0.55) / (r * 0.83));
          const islElev = -lake.maxDepth + (lake.island.peakHeight + lake.maxDepth) * islT;
          if (islElev > next) next = islElev;
        }
      }
      out = next;
    }
  }

  // 2) Rivers (two-stage valley + channel profile with subtle organic width wobble)
  if (out > -3.0) {
    for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
      const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
      const box = RIVER_BASE_AABBS[i]!;
      const pad = river.bankWidthWu * 1.18 + 1.0;
      if (x < box.minX - pad || x > box.maxX + pad || z < box.minZ - pad || z > box.maxZ + pad) {
        continue;
      }
      const pts = river.points;
      const chunks = RIVER_CHUNK_AABBS[i]!;
      let bestSq = Infinity;
      for (let c = 0; c < chunks.length; c += 1) {
        const ch = chunks[c]!;
        if (x < ch.minX - pad || x > ch.maxX + pad || z < ch.minZ - pad || z > ch.maxZ + pad) {
          continue;
        }
        for (let s = ch.start; s < ch.end; s += 1) {
          const a = pts[s]!;
          const b = pts[s + 1]!;
          const dSq = pointToSegmentDistanceSq(x, z, a[0], a[1], b[0], b[1]);
          if (dSq < bestSq) bestSq = dSq;
        }
      }
      const widthMod = 1 + shoreWobble(x * 1.1, z * 1.1) * 0.9;
      const bank = river.bankWidthWu * widthMod;
      if (bestSq < bank * bank) {
        const d = Math.sqrt(bestSq);
        const half = river.halfWidthWu * widthMod;
        const valleyT = 1 - smooth01((d - half * 0.6) / Math.max(0.5, bank - half * 0.6));
        const bedT = 1 - smooth01((d - half * 0.32) / Math.max(0.5, half * 0.95));
        const bedTarget = -river.maxDepth;
        const bankGentle = out > 0 ? out * (1 - valleyT * 0.58) : out;
        const carved = bankGentle * (1 - bedT) + Math.min(bankGentle, bedTarget) * bedT;
        if (carved < out) out = carved;
      }
    }
  }

  return out;
}

/**
 * Samples signed hydrology mask at `(x, z)` for anti-aliased `Karte` rendering.
 * `waterBlend`: `0` on dry land, `1` inside lake/river water (excluding raised lake islands).
 */
export function sampleTerraConaHydrologyMask(
  x: number,
  z: number,
  aaWu: number,
): { readonly waterBlend: number; readonly bankBlend: number } {
  if (x < 150 * S || x > 885 * S || z < 55 * S || z > 890 * S) {
    return { waterBlend: 0, bankBlend: 0 };
  }
  const safeAa = Math.max(0.25, aaWu);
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
    const nx = (x - lake.cx) / lake.rx;
    const nz = (z - lake.cz) / lake.rz;
    const nd = Math.sqrt(nx * nx + nz * nz) + shoreWobble(x, z);
    const avgR = 0.5 * (lake.rx + lake.rz);
    const edgeAa = safeAa / avgR;
    let w = 1 - smooth01((nd - (0.94 - edgeAa)) / (edgeAa * 2.2));
    const b = (1 - smooth01(Math.abs(nd - 0.94) / (edgeAa * 2.4))) * 0.85;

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
    if (w > waterBlend) waterBlend = w;
    if (b > bankBlend) bankBlend = b;
  }

  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const river = TERRA_CONA_CANONICAL_RIVERS[i]!;
    const box = RIVER_BASE_AABBS[i]!;
    const maxR = river.halfWidthWu + safeAa * 2.6;
    if (x < box.minX - maxR || x > box.maxX + maxR || z < box.minZ - maxR || z > box.maxZ + maxR) {
      continue;
    }
    const pts = river.points;
    const chunks = RIVER_CHUNK_AABBS[i]!;
    let bestSq = Infinity;
    for (let c = 0; c < chunks.length; c += 1) {
      const ch = chunks[c]!;
      if (x < ch.minX - maxR || x > ch.maxX + maxR || z < ch.minZ - maxR || z > ch.maxZ + maxR) {
        continue;
      }
      for (let s = ch.start; s < ch.end; s += 1) {
        const a = pts[s]!;
        const b = pts[s + 1]!;
        const dSq = pointToSegmentDistanceSq(x, z, a[0], a[1], b[0], b[1]);
        if (dSq < bestSq) bestSq = dSq;
      }
    }
    if (bestSq < maxR * maxR) {
      const d = Math.sqrt(bestSq);
      const hw = river.halfWidthWu * (0.92 + shoreWobble(x * 1.1, z * 1.1) * 0.55);
      const w = 1 - smooth01((d - (hw - safeAa * 0.6)) / (safeAa * 1.6));
      const b = (1 - smooth01(Math.abs(d - hw) / (safeAa * 1.8))) * 0.58;
      if (w > waterBlend) waterBlend = w;
      if (b > bankBlend) bankBlend = b;
    }
  }

  return { waterBlend, bankBlend };
}
