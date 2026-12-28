/**
 * terra-cona-hydrology — Canonical Terra Cona lakes, lake sanctuary islands & rivers.
 * Location: src/domains/world/terra-cona/terra-cona-hydrology.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs.
 * Projects the 16:9 Original Terra Cona canvas (`0..1000 × 0..1000`) into the `1550×1550`
 * world with true landscape aspect (`1550 × 1210 wu`, `170 wu` deep ocean N & S -> 1.28:1
 * top-down / ~16:9 at 45° diorama pitch, ZERO vertical squashing).
 *
 * Single Source of Truth shared by:
 *   1. `terra-cona-v8-relief.ts` (3D heightfield carving + raised lake & marsh islands)
 *   2. `terra-cona-political-map.ts` (smooth anti-aliased `Karte` rendering)
 *   3. `terra-cona-world-pois.ts` (topologically valid lake-island & river POIs)
 *   4. World-rules ecology & road engines (strict zero-tree-in-water & bridge crossings)
 */

/** Canonical linear world expansion factor (`1.55² = 2.4025×` continent area). */
export const TERRA_CONA_WORLD_SCALE = 1.55 as const;
/** Vertical offset placing the 16:9 map cleanly centered in `0..1550` with ocean margins. */
export const TERRA_CONA_MAP_Z_OFFSET_WU = 170 as const;
/** Vertical world span of the painted Terra Cona map (`1550 / 1210 = 1.281`, ~16:9 in diorama). */
export const TERRA_CONA_MAP_Z_SPAN_WU = 1210 as const;

const SX = TERRA_CONA_WORLD_SCALE;
const SZ = TERRA_CONA_MAP_Z_SPAN_WU / 1000;

export function terraConaMapX(normX1000: number): number {
  return Math.round(normX1000 * SX * 100) / 100;
}

export function terraConaMapZ(normY1000: number): number {
  return Math.round((TERRA_CONA_MAP_Z_OFFSET_WU + normY1000 * SZ) * 100) / 100;
}

const scRadiusX = (v: number): number => Math.round(v * SX * 100) / 100;
const scRadiusZ = (v: number): number => Math.round(v * SZ * 100) / 100;
const scRiverW = (v: number): number => Math.round(v * 1.18 * 100) / 100;

export type TerraConaLakeLobe = {
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
};

export type TerraConaMarshIsland = {
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
  readonly peakHeight: number;
};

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
  readonly isMarshLagoon?: boolean;
  readonly lobes: readonly TerraConaLakeLobe[];
  readonly marshIslands: readonly TerraConaMarshIsland[];
  readonly island: TerraConaLakeIsland | null;
};

export type TerraConaCanonicalRiver = {
  readonly id: string;
  readonly name: string;
  readonly halfWidthWu: number;
  readonly bankWidthWu: number;
  readonly maxDepth: number;
  readonly sourceWidthFactor: number;
  readonly mouthWidthFactor: number;
  readonly points: readonly (readonly [number, number])[];
};

const RAW_TERRA_CONA_CANONICAL_LAKES: readonly TerraConaCanonicalLake[] = [
  {
    id: 'geo-edal-see',
    name: 'Der Edal See',
    cx: 382,
    cz: 162,
    rx: 38,
    rz: 52,
    maxDepth: 3.8,
    lobes: [
      { cx: 380, cz: 146, rx: 28, rz: 28 }, // wide north basin (holds sanctuary island)
      { cx: 368, cz: 184, rx: 20, rz: 22 }, // west-south bay
      { cx: 392, cz: 196, rx: 20, rz: 18 }, // south outlet bay into Silvesse/Glastar
    ],
    marshIslands: [],
    island: { cx: 380, cz: 146, radius: 4.5, peakHeight: 4.4, ownerRealmId: 16 }, // Valyr
  },
  {
    id: 'geo-sinobellen',
    name: 'Die Sinobellen Seenplatte',
    cx: 355,
    cz: 462,
    rx: 56,
    rz: 48,
    maxDepth: 3.9,
    lobes: [
      { cx: 322, cz: 476, rx: 24, rz: 22 }, // main western forest lake (holds sanctuary island)
      { cx: 326, cz: 444, rx: 14, rz: 14 }, // NW forest tarn
      { cx: 338, cz: 416, rx: 11, rz: 11 }, // northern forest tarn
      { cx: 352, cz: 462, rx: 14, rz: 11 }, // connecting strait
      { cx: 396, cz: 478, rx: 16, rz: 16 }, // eastern forest lake
    ],
    marshIslands: [],
    island: { cx: 322, cz: 476, radius: 4.3, peakHeight: 4.5, ownerRealmId: 11 }, // Sinor
  },
  {
    id: 'geo-mora-see',
    name: 'Der Mora See',
    cx: 372,
    cz: 676,
    rx: 46,
    rz: 84,
    maxDepth: 2.2,
    isMarshLagoon: true,
    lobes: [
      { cx: 360, cz: 626, rx: 22, rz: 18 }, // northern marsh lagoon (keeps Kapontano strictly dry!)
      { cx: 365, cz: 662, rx: 30, rz: 28 }, // wide emerald central basin
      { cx: 344, cz: 696, rx: 22, rz: 24 }, // western wetland arm
      { cx: 390, cz: 726, rx: 26, rz: 24 }, // southern emerald basin
    ],
    marshIslands: [
      { cx: 360, cz: 632, rx: 8.5, rz: 5.5, peakHeight: 1.05 },
      { cx: 376, cz: 662, rx: 11, rz: 7.0, peakHeight: 1.15 },
      { cx: 350, cz: 682, rx: 9.0, rz: 5.8, peakHeight: 0.95 },
      { cx: 382, cz: 710, rx: 10.0, rz: 6.2, peakHeight: 1.0 },
      { cx: 394, cz: 734, rx: 6.5, rz: 5.2, peakHeight: 0.85 },
    ],
    island: null,
  },
];

export const TERRA_CONA_CANONICAL_LAKES: readonly TerraConaCanonicalLake[] =
  RAW_TERRA_CONA_CANONICAL_LAKES.map((l) => ({
    ...l,
    cx: terraConaMapX(l.cx),
    cz: terraConaMapZ(l.cz),
    rx: scRadiusX(l.rx),
    rz: scRadiusZ(l.rz),
    lobes: l.lobes.map((lb) => ({
      cx: terraConaMapX(lb.cx),
      cz: terraConaMapZ(lb.cz),
      rx: scRadiusX(lb.rx),
      rz: scRadiusZ(lb.rz),
    })),
    marshIslands: l.marshIslands.map((mi) => ({
      cx: terraConaMapX(mi.cx),
      cz: terraConaMapZ(mi.cz),
      rx: scRadiusX(mi.rx),
      rz: scRadiusZ(mi.rz),
      peakHeight: mi.peakHeight,
    })),
    island: l.island
      ? {
          ...l.island,
          cx: terraConaMapX(l.island.cx),
          cz: terraConaMapZ(l.island.cz),
          radius: scRadiusX(l.island.radius),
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

/** 6 canonical rivers traced 1:1 from `terra-cona-world-map-final-labeled.jpg` (source -> mouth). */
const RAW_TERRA_CONA_CANONICAL_RIVERS: readonly TerraConaCanonicalRiver[] = [
  {
    id: 'geo-silvesse',
    name: 'Die Silvesse',
    halfWidthWu: 4.3,
    bankWidthWu: 12.6,
    maxDepth: 3.4,
    sourceWidthFactor: 0.78,
    mouthWidthFactor: 1.56,
    // Exits south Edal See, flows right alongside Durgai (385.5, 320.7) to central strait.
    points: [
      [372, 206],
      [378, 232],
      [388, 258],
      [380, 286],
      [370, 312],
      [366, 336],
      [374, 364],
    ],
  },
  {
    id: 'geo-glastar',
    name: 'Der Glastar',
    halfWidthWu: 3.9,
    bankWidthWu: 11.6,
    maxDepth: 3.2,
    sourceWidthFactor: 0.74,
    mouthWidthFactor: 1.48,
    // Leaves SE Edal See and winds northeast across Valyr / Glastard to the northern bay.
    points: [
      [412, 198],
      [432, 182],
      [446, 158],
      [464, 134],
      [496, 118],
      [524, 96],
      [548, 78],
    ],
  },
  {
    id: 'geo-elvenach',
    name: 'Die Elvenach',
    halfWidthWu: 4.1,
    bankWidthWu: 12.2,
    maxDepth: 3.3,
    sourceWidthFactor: 0.72,
    mouthWidthFactor: 1.52,
    // Flows north-south between Elvion (Palier) and Sinor/Fontana into the southern bay.
    points: [
      [246, 488],
      [252, 514],
      [242, 542],
      [248, 574],
      [262, 608],
      [270, 644],
      [268, 680],
      [264, 718],
      [276, 752],
      [294, 784],
    ],
  },
  {
    id: 'geo-zinn',
    name: 'Der Zinn',
    halfWidthWu: 3.9,
    bankWidthWu: 11.6,
    maxDepth: 3.2,
    sourceWidthFactor: 0.74,
    mouthWidthFactor: 1.48,
    // Flows from Tomarak western foothills past Deburis (546.6, 489.5) into the central sea.
    points: [
      [632, 542],
      [598, 524],
      [568, 514],
      [540, 504],
      [518, 488],
      [502, 468],
    ],
  },
  {
    id: 'geo-astrom',
    name: 'Der Astrom',
    halfWidthWu: 4.4,
    bankWidthWu: 12.8,
    maxDepth: 3.5,
    sourceWidthFactor: 0.72,
    mouthWidthFactor: 1.55,
    // Flows from Damakul basin northeast between Warnock & Osmokan out past Marosan strait.
    points: [
      [692, 542],
      [718, 518],
      [748, 494],
      [772, 470],
      [788, 442],
      [796, 406],
      [804, 368],
      [814, 334],
      [826, 296],
    ],
  },
  {
    id: 'geo-katamas',
    name: 'Der Katamas',
    halfWidthWu: 4.2,
    bankWidthWu: 12.4,
    maxDepth: 3.3,
    sourceWidthFactor: 0.74,
    mouthWidthFactor: 1.54,
    // Flows south of Das Kulria Gebirge between Rhim, Rossa & Turia into the Kostalan bay.
    points: [
      [626, 682],
      [656, 690],
      [688, 704],
      [718, 722],
      [746, 746],
      [756, 774],
      [764, 804],
    ],
  },
];

export const TERRA_CONA_CANONICAL_RIVERS: readonly TerraConaCanonicalRiver[] =
  RAW_TERRA_CONA_CANONICAL_RIVERS.map((rv) => ({
    ...rv,
    halfWidthWu: scRiverW(rv.halfWidthWu),
    bankWidthWu: scRiverW(rv.bankWidthWu),
    points: subdivideRiverCatmullRom(rv.points, 5).map(
      ([px, pz]) => [terraConaMapX(px), terraConaMapZ(pz)] as const,
    ),
  }));

// Generous AABBs covering max shoreWobble across all lobes.
export const LAKE_AABBS = TERRA_CONA_CANONICAL_LAKES.map((l) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const lb of l.lobes) {
    minX = Math.min(minX, lb.cx - lb.rx * 1.5);
    maxX = Math.max(maxX, lb.cx + lb.rx * 1.5);
    minZ = Math.min(minZ, lb.cz - lb.rz * 1.5);
    maxZ = Math.max(maxZ, lb.cz + lb.rz * 1.5);
  }
  return { minX, maxX, minZ, maxZ };
});
