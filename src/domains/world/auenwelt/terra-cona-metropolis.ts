/**
 * terra-cona-metropolis — Dense, organic, per-capital 3D metropolis blueprints + zoom LOD.
 * Location: src/domains/world/auenwelt/terra-cona-metropolis.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Grounded in `terra-cona-staedte-details-pm.md` & `capitals-manifest.json`:
 *  - Exactly 23 capitals with bespoke morphology profiles (size tier, walls, canals, harbor, apron)
 *  - `planned-grid` ONLY for `Margheritano` (Eixample chamfer) & `Al-Dakar` (Gulf/oasis axes)
 *  - All other 21 capitals grow organically & asymmetrically along terrain, rings & curving avenues
 *  - O(1) 4.0 wu 2D spatial hash grid enables ~2,000–3,500 non-overlapping dry-land buildings in <15ms
 *  - Strict `isTerraConaLand` checks on anchors, roads, walls, canals, buildings & trees
 */

import type { AtlasGraphicsPresetId } from '../atlas/atlas-renderer-target';
import {
  TERRA_CONA_REALMS,
  terraConaRealmByCapital,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import { TERRA_CONA_CANONICAL_LAKES } from './terra-cona-hydrology';
import { findNearestTerraConaDryLand, isTerraConaLand } from './terra-cona-v8-relief';

function isOnLakeSanctuaryIsland(wx: number, wz: number, extraPad = 0): boolean {
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const isl = TERRA_CONA_CANONICAL_LAKES[i]!.island;
    if (!isl) continue;
    const dx = wx - isl.cx;
    const dz = wz - isl.cz;
    const limit = isl.radius + 3.0 + extraPad;
    if (dx * dx + dz * dz < limit * limit) return true;
  }
  return false;
}

export type TerraConaLodBand = 'hidden' | 'lod1' | 'game';

export type TerraConaTreeKind = 'broadleaf' | 'autumn' | 'pine' | 'palm' | 'cherry' | 'cypress';

export type TerraConaCitySizeTier = 'small' | 'medium' | 'large';

export type TerraConaCityLayoutMode = 'organic-asymmetric' | 'planned-grid';

export type TerraConaCityWallStyle = 'none' | 'stone' | 'kremlin' | 'basalt';

export type TerraConaCityApronStyle = 'cobble' | 'sandstone' | 'slate' | 'terracotta' | 'earth';

export type TerraConaCityMorphologyProfile = {
  readonly capital: string;
  readonly layoutMode: TerraConaCityLayoutMode;
  readonly sizeTier: TerraConaCitySizeTier;
  readonly avenueCount: number;
  readonly ringCount: 1 | 2;
  readonly wallStyle: TerraConaCityWallStyle;
  readonly hasRingWall: boolean;
  readonly canalCount: number;
  readonly harborQuay: boolean;
  readonly suburbSprawl: number;
  readonly blockDensity: number;
  readonly elongation: number;
  readonly apronStyle: TerraConaCityApronStyle;
  readonly treeKinds?: readonly TerraConaTreeKind[];
};

export type TerraConaRoadPoint = {
  readonly x: number;
  readonly z: number;
};

export type TerraConaRoadSegment = {
  readonly id: string;
  readonly width: number;
  readonly kind: 'avenue' | 'ring' | 'alley' | 'grid';
  readonly points: readonly TerraConaRoadPoint[];
};

export type TerraConaWallSegment = {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly style: Exclude<TerraConaCityWallStyle, 'none'>;
  readonly points: readonly TerraConaRoadPoint[];
};

export type TerraConaWallTower = {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  readonly style: Exclude<TerraConaCityWallStyle, 'none'>;
};

export type TerraConaCityWall = {
  readonly style: Exclude<TerraConaCityWallStyle, 'none'>;
  readonly segments: readonly TerraConaWallSegment[];
  readonly towers: readonly TerraConaWallTower[];
};

export type TerraConaCanalSegment = {
  readonly id: string;
  readonly width: number;
  readonly points: readonly TerraConaRoadPoint[];
};

export type TerraConaCityPlaza = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
};

export type TerraConaTreeInstance = {
  readonly id: string;
  readonly kind: TerraConaTreeKind;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
};

export type TerraConaBuildingInstance = {
  readonly id: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly footprintRadius: number;
};

export type TerraConaCityBlueprint = {
  readonly capital: string;
  readonly realm: string;
  readonly seed: number;
  readonly radius: number;
  /** World-space anchor guaranteed to sit on dry land near `(realm.capitalX, realm.capitalY)`. */
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly morphology: TerraConaCityMorphologyProfile;
  readonly apronRadius: number;
  readonly plaza: TerraConaCityPlaza;
  readonly roads: readonly TerraConaRoadSegment[];
  readonly ringWall: TerraConaCityWall | null;
  readonly canals: readonly TerraConaCanalSegment[];
  readonly instances: readonly TerraConaBuildingInstance[];
  readonly trees: readonly TerraConaTreeInstance[];
};

export const TERRA_CONA_CITY_LOD = {
  /** World-span below which nearby capitals start drawing lod1 fabric + streets. */
  worldRevealSpan: 280,
  /** World-span below which hybrid inner game-glb / outer lod1-glb activates. */
  worldGameSpan: 110,
  /** Settlement maps always draw the capital; game-glb inner core under this span. */
  settlementGameSpan: 160,
} as const;

const SPATIAL_CELL_SIZE = 4.0;

const WATERFRONT_INFRA_ASSET_IDS = new Set([
  'infra-city-bridge-arch',
  'infra-quay-wall-stone',
  'p2-jp-harbor-pier',
  'p4-la-lagoon-causeway',
  'p5-af-tropical-pier',
]);

/**
 * Bespoke morphology profiles for all 23 Terra Cona capitals.
 * ONLY `Margheritano` (Barcelona Eixample) and `Al-Dakar` (Gulf/oasis plan) use `planned-grid`.
 * `Dornell` follows Berlin neoclassical boulevards + compact Amsterdam canal quarter.
 * `Osmokan / Shulkrag` is `large` with red-brick kremlin walls.
 * `Portabell` is a major harbor city.
 */
const CAPITAL_MORPHOLOGY_TABLE: Readonly<Record<string, TerraConaCityMorphologyProfile>> = {
  'Al-Dakar': {
    capital: 'Al-Dakar',
    layoutMode: 'planned-grid',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 1,
    harborQuay: true,
    suburbSprawl: 0.68,
    blockDensity: 0.88,
    elongation: 1.15,
    apronStyle: 'sandstone',
    treeKinds: ['palm', 'broadleaf'],
  },
  Nurgond: {
    capital: 'Nurgond',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.78,
    blockDensity: 0.9,
    elongation: 1.08,
    apronStyle: 'cobble',
    treeKinds: ['pine', 'broadleaf'],
  },
  Shulkrag: {
    capital: 'Shulkrag',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 7,
    ringCount: 2,
    wallStyle: 'kremlin',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.92,
    blockDensity: 0.86,
    elongation: 1.06,
    apronStyle: 'earth',
    treeKinds: ['pine', 'broadleaf'],
  },
  Uson: {
    capital: 'Uson',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 7,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.82,
    blockDensity: 0.94,
    elongation: 1.1,
    apronStyle: 'terracotta',
    treeKinds: ['cypress', 'broadleaf'],
  },
  Walhaven: {
    capital: 'Walhaven',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: true,
    suburbSprawl: 0.76,
    blockDensity: 0.9,
    elongation: 1.14,
    apronStyle: 'slate',
    treeKinds: ['broadleaf', 'palm'],
  },
  Chesterbury: {
    capital: 'Chesterbury',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 5,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.7,
    blockDensity: 0.86,
    elongation: 1.05,
    apronStyle: 'cobble',
    treeKinds: ['broadleaf', 'pine'],
  },
  Qasab: {
    capital: 'Qasab',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 1,
    harborQuay: true,
    suburbSprawl: 0.74,
    blockDensity: 0.92,
    elongation: 1.12,
    apronStyle: 'sandstone',
    treeKinds: ['palm', 'broadleaf'],
  },
  Palier: {
    capital: 'Palier',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.72,
    blockDensity: 0.88,
    elongation: 1.08,
    apronStyle: 'cobble',
    treeKinds: ['broadleaf', 'autumn'],
  },
  Portabell: {
    capital: 'Portabell',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: true,
    suburbSprawl: 0.8,
    blockDensity: 0.91,
    elongation: 1.18,
    apronStyle: 'terracotta',
    treeKinds: ['cypress', 'broadleaf'],
  },
  'Shima Bay': {
    capital: 'Shima Bay',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'small',
    avenueCount: 5,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 1,
    harborQuay: true,
    suburbSprawl: 0.74,
    blockDensity: 0.94,
    elongation: 1.38,
    apronStyle: 'slate',
    treeKinds: ['cherry', 'pine'],
  },
  Trapolis: {
    capital: 'Trapolis',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.74,
    blockDensity: 0.86,
    elongation: 1.12,
    apronStyle: 'cobble',
    treeKinds: ['pine', 'broadleaf'],
  },
  Durgai: {
    capital: 'Durgai',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.76,
    blockDensity: 0.88,
    elongation: 1.14,
    apronStyle: 'terracotta',
    treeKinds: ['broadleaf', 'pine'],
  },
  Adakan: {
    capital: 'Adakan',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 5,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: true,
    suburbSprawl: 0.68,
    blockDensity: 0.9,
    elongation: 1.16,
    apronStyle: 'terracotta',
    treeKinds: ['cypress', 'pine'],
  },
  Deburis: {
    capital: 'Deburis',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'small',
    avenueCount: 5,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.72,
    blockDensity: 0.89,
    elongation: 1.08,
    apronStyle: 'cobble',
    treeKinds: ['broadleaf', 'pine'],
  },
  Kuputh: {
    capital: 'Kuputh',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 2,
    harborQuay: true,
    suburbSprawl: 0.74,
    blockDensity: 0.88,
    elongation: 1.15,
    apronStyle: 'earth',
    treeKinds: ['palm', 'broadleaf'],
  },
  Dornell: {
    capital: 'Dornell',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 7,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 2,
    harborQuay: false,
    suburbSprawl: 0.86,
    blockDensity: 0.94,
    elongation: 1.12,
    apronStyle: 'cobble',
    treeKinds: ['autumn', 'pine', 'broadleaf'],
  },
  Misani: {
    capital: 'Misani',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'large',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.8,
    blockDensity: 0.92,
    elongation: 1.06,
    apronStyle: 'cobble',
    treeKinds: ['broadleaf', 'autumn'],
  },
  Kapontano: {
    capital: 'Kapontano',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 2,
    harborQuay: false,
    suburbSprawl: 0.7,
    blockDensity: 0.88,
    elongation: 1.12,
    apronStyle: 'terracotta',
    treeKinds: ['palm', 'broadleaf'],
  },
  'Biton Axa': {
    capital: 'Biton Axa',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'basalt',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.88,
    blockDensity: 0.87,
    elongation: 1.14,
    apronStyle: 'slate',
    treeKinds: ['pine'],
  },
  Fis: {
    capital: 'Fis',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'small',
    avenueCount: 5,
    ringCount: 1,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: true,
    suburbSprawl: 0.64,
    blockDensity: 0.86,
    elongation: 1.12,
    apronStyle: 'sandstone',
    treeKinds: ['palm', 'broadleaf'],
  },
  'Ad Burgum': {
    capital: 'Ad Burgum',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'small',
    avenueCount: 5,
    ringCount: 1,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.62,
    blockDensity: 0.88,
    elongation: 1.18,
    apronStyle: 'earth',
    treeKinds: ['broadleaf', 'palm'],
  },
  Lanthir: {
    capital: 'Lanthir',
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 3,
    harborQuay: false,
    suburbSprawl: 0.68,
    blockDensity: 0.92,
    elongation: 1.06,
    apronStyle: 'cobble',
    treeKinds: ['broadleaf', 'autumn'],
  },
  Margheritano: {
    capital: 'Margheritano',
    layoutMode: 'planned-grid',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'none',
    hasRingWall: false,
    canalCount: 0,
    harborQuay: true,
    suburbSprawl: 0.66,
    blockDensity: 0.94,
    elongation: 1.16,
    apronStyle: 'terracotta',
    treeKinds: ['cypress', 'broadleaf'],
  },
};

export function getTerraConaCityMorphology(capital: string): TerraConaCityMorphologyProfile {
  const hit = CAPITAL_MORPHOLOGY_TABLE[capital];
  if (hit) return hit;
  return {
    capital,
    layoutMode: 'organic-asymmetric',
    sizeTier: 'medium',
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'stone',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.72,
    blockDensity: 0.88,
    elongation: 1.08,
    apronStyle: 'cobble',
  };
}

export function terraConaCityWorldRadius(realm: TerraConaRealm): number {
  const morph = getTerraConaCityMorphology(realm.capital);
  if (morph.sizeTier === 'large') {
    return Math.max(34, realm.cityRadiusWu * 1.12);
  }
  if (morph.sizeTier === 'small') {
    return Math.max(25, realm.cityRadiusWu * 1.02);
  }
  return Math.max(29, realm.cityRadiusWu * 1.08);
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length) % list.length]!;
}

function treePaletteForStyle(
  stylePack: TerraConaStylePackId,
  morph: TerraConaCityMorphologyProfile,
): readonly TerraConaTreeKind[] {
  if (morph.treeKinds && morph.treeKinds.length > 0) return morph.treeKinds;
  switch (stylePack) {
    case 'desert-gulf':
    case 'west-africa':
    case 'latam-colonial':
      return ['palm', 'broadleaf'];
    case 'mediterranean':
      return ['cypress', 'broadleaf'];
    case 'euro-canal':
      return ['autumn', 'pine', 'broadleaf'];
    case 'japan-harbor':
      return ['cherry', 'pine'];
    case 'elven-paris':
      return ['broadleaf', 'autumn'];
    case 'nordic-lakes':
    case 'steppe-slavic':
      return ['pine', 'broadleaf'];
    case 'orkland':
      return ['pine'];
    default:
      return ['broadleaf', 'pine'];
  }
}

export function resolveTerraConaCityLod(input: {
  readonly span: number;
  readonly mapScale: 'world' | 'settlement' | 'interior';
}): TerraConaLodBand {
  const span = Number.isFinite(input.span) ? input.span : 1200;
  if (input.mapScale === 'interior') return 'hidden';
  if (input.mapScale === 'settlement') {
    return span <= TERRA_CONA_CITY_LOD.settlementGameSpan ? 'game' : 'lod1';
  }
  if (span > TERRA_CONA_CITY_LOD.worldRevealSpan) return 'hidden';
  if (span > TERRA_CONA_CITY_LOD.worldGameSpan) return 'lod1';
  return 'game';
}

export function terraConaCityInstanceBudget(
  presetId: AtlasGraphicsPresetId,
  sizeTier?: TerraConaCitySizeTier,
): number {
  const tierFactor = sizeTier === 'small' ? 0.65 : sizeTier === 'medium' ? 0.84 : 1.0;
  if (presetId === 'lite') {
    return Math.round((sizeTier ? 420 : 360) * tierFactor);
  }
  if (presetId === 'high') {
    return Math.round((sizeTier ? 3400 : 2800) * tierFactor);
  }
  return Math.round((sizeTier ? 1380 : 1150) * tierFactor);
}

/** O(1) 2D spatial hash grid for fast non-overlap checks across 3,500+ buildings. */
class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<number, TerraConaBuildingInstance[]>();
  private maxRadius = 0;

  constructor(cellSize = SPATIAL_CELL_SIZE) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): number {
    const safeX = Number.isFinite(cx) ? Math.max(-32767, Math.min(32767, cx)) : 0;
    const safeZ = Number.isFinite(cz) ? Math.max(-32767, Math.min(32767, cz)) : 0;
    return (safeX + 32768) * 65536 + (safeZ + 32768);
  }

  insert(item: TerraConaBuildingInstance): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cz = Math.floor(item.z / this.cellSize);
    const k = this.key(cx, cz);
    const bucket = this.cells.get(k);
    if (bucket) bucket.push(item);
    else this.cells.set(k, [item]);
    if (item.footprintRadius > this.maxRadius) this.maxRadius = item.footprintRadius;
  }

  overlaps(x: number, z: number, fp: number, pad: number): boolean {
    const searchR = fp + this.maxRadius + pad;
    const minCx = Math.floor((x - searchR) / this.cellSize);
    const maxCx = Math.floor((x + searchR) / this.cellSize);
    const minCz = Math.floor((z - searchR) / this.cellSize);
    const maxCz = Math.floor((z + searchR) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const existing = bucket[i]!;
          const minD = fp + existing.footprintRadius + pad;
          const dx = x - existing.x;
          const dz = z - existing.z;
          if (dx * dx + dz * dz < minD * minD) return true;
        }
      }
    }
    return false;
  }
}

function pointToSegmentDist(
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
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distanceToRoads(
  x: number,
  z: number,
  roads: readonly TerraConaRoadSegment[],
): number {
  let best = Infinity;
  for (let ri = 0; ri < roads.length; ri += 1) {
    const road = roads[ri]!;
    const pts = road.points;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) - road.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

function distanceToCanals(
  x: number,
  z: number,
  canals: readonly TerraConaCanalSegment[],
): number {
  let best = Infinity;
  for (let ci = 0; ci < canals.length; ci += 1) {
    const canal = canals[ci]!;
    const pts = canal.points;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) - canal.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Land-checked dense metropolis builder:
 *  - Dry-land plaza anchor
 *  - `planned-grid` (ONLY Margheritano & Al-Dakar) or organic radial/ring avenues + secondary alleys
 *  - Optional urban canals & fortified ring walls with gate openings along radial avenues
 *  - Landmarks framing the central plaza facing inward
 *  - Dense frontage houses + block-infill pass + organic tapering suburban ribbons
 *  - Biome-matched stylized 3D trees in plaza pockets, avenues & peri-urban greenbelt
 */
export function buildTerraConaCityBlueprint(input: {
  readonly capital: string;
  readonly radius: number;
  readonly maxInstances: number;
  /** World-space scale factor bypass for scaled standalone settlement maps. */
  readonly skipWorldLandCheck?: boolean;
}): TerraConaCityBlueprint | null {
  const realm = terraConaRealmByCapital(input.capital);
  if (!realm) return null;

  const morph = getTerraConaCityMorphology(realm.capital);
  const radius = Math.max(16, input.radius);
  const maxInstances = Math.max(16, Math.floor(input.maxInstances));
  const seed = hashSeed(`terra-cona-city-v3:${realm.capital}`);
  const rng = mulberry32(seed);
  const checkLand = !input.skipWorldLandCheck;

  const plazaRadius = Math.max(3.6, Math.min(7.2, radius * 0.145));
  const dryAnchor = checkLand
    ? findNearestTerraConaDryLand(realm.capitalX, realm.capitalY, 64, 0.35, plazaRadius)
    : { x: realm.capitalX, z: realm.capitalY, elevation: 2 };
  const anchorX = dryAnchor.x;
  const anchorZ = dryAnchor.z;

  const onDryLand = (lx: number, lz: number, fp: number): boolean => {
    if (!checkLand) return true;
    const wx = anchorX + lx;
    const wz = anchorZ + lz;
    if (isOnLakeSanctuaryIsland(wx, wz, fp)) return false;
    return isTerraConaLand(wx, wz, 0.28, fp);
  };

  // Slight organic axis elongation (e.g. Shima Bay elongated island harbor)
  const majorAxisAngle = (rng() - 0.5) * Math.PI;
  const cosMaj = Math.cos(majorAxisAngle);
  const sinMaj = Math.sin(majorAxisAngle);
  const elong = morph.elongation;
  const ellipseScaleAt = (ang: number): number => {
    const d = ang - majorAxisAngle;
    const c = Math.cos(d);
    const s = Math.sin(d);
    return 1 / Math.hypot(c / Math.sqrt(elong), s * Math.sqrt(elong));
  };

  const plaza: TerraConaCityPlaza = { x: 0, z: 0, radius: plazaRadius };
  const roads: TerraConaRoadSegment[] = [];
  const canals: TerraConaCanalSegment[] = [];
  let ringWall: TerraConaCityWall | null = null;

  const aveHeadings: number[] = [];
  const baseHeading = rng() * Math.PI * 2;
  const mainAveWidth = Math.max(1.8, Math.min(3.1, radius * 0.056));
  const ring1W = Math.max(1.3, Math.min(2.2, radius * 0.04));
  const ring2W = Math.max(1.1, Math.min(1.8, radius * 0.033));
  const alleyW = Math.max(0.85, Math.min(1.35, radius * 0.025));

  // 1) Street network: planned-grid (Margheritano / Al-Dakar) vs organic radial + ring
  if (morph.layoutMode === 'planned-grid') {
    const gridAngle = majorAxisAngle * 0.25 + (seed % 7) * 0.04;
    const gCos = Math.cos(gridAngle);
    const gSin = Math.sin(gridAngle);
    const toLocal = (u: number, v: number): TerraConaRoadPoint => ({
      x: u * gCos - v * gSin,
      z: u * gSin + v * gCos,
    });
    const spacing = Math.max(5.2, radius * 0.19);
    const halfCount = Math.max(2, Math.min(4, Math.floor((radius * 0.85) / spacing)));
    for (let k = -halfCount; k <= halfCount; k += 1) {
      const offset = k * spacing;
      const isAxis = k === 0;
      const w = isAxis ? mainAveWidth : k % 2 === 0 ? ring1W : alleyW;
      // Horizontal boulevard
      const ptsH: TerraConaRoadPoint[] = [];
      const steps = 14;
      for (let s = 0; s <= steps; s += 1) {
        const u = -radius * 0.92 + (s / steps) * (radius * 1.84);
        const p = toLocal(u, offset);
        if (Math.hypot(p.x, p.z) > radius * 0.95) continue;
        if (!onDryLand(p.x, p.z, w * 0.55)) {
          if (ptsH.length >= 3) {
            roads.push({
              id: `${realm.capital}:gridH:${k}:${s}`,
              width: w,
              kind: isAxis ? 'avenue' : 'grid',
              points: [...ptsH],
            });
          }
          ptsH.length = 0;
          continue;
        }
        ptsH.push(p);
      }
      if (ptsH.length >= 3) {
        roads.push({
          id: `${realm.capital}:gridH:${k}`,
          width: w,
          kind: isAxis ? 'avenue' : 'grid',
          points: ptsH,
        });
      }

      // Vertical boulevard
      const ptsV: TerraConaRoadPoint[] = [];
      for (let s = 0; s <= steps; s += 1) {
        const v = -radius * 0.92 + (s / steps) * (radius * 1.84);
        const p = toLocal(offset, v);
        if (Math.hypot(p.x, p.z) > radius * 0.95) continue;
        if (!onDryLand(p.x, p.z, w * 0.55)) {
          if (ptsV.length >= 3) {
            roads.push({
              id: `${realm.capital}:gridV:${k}:${s}`,
              width: w,
              kind: isAxis ? 'avenue' : 'grid',
              points: [...ptsV],
            });
          }
          ptsV.length = 0;
          continue;
        }
        ptsV.push(p);
      }
      if (ptsV.length >= 3) {
        roads.push({
          id: `${realm.capital}:gridV:${k}`,
          width: w,
          kind: isAxis ? 'avenue' : 'grid',
          points: ptsV,
        });
      }
    }
    for (let a = 0; a < 4; a += 1) {
      aveHeadings.push(gridAngle + a * Math.PI * 0.5);
    }
  } else {
    // Organic asymmetric radial avenues with gentle historic drift
    const aveCount = morph.avenueCount;
    for (let a = 0; a < aveCount; a += 1) {
      const jitter = (rng() - 0.5) * 0.42;
      const heading = baseHeading + (a / aveCount) * Math.PI * 2 + jitter;
      aveHeadings.push(heading);
      const curve = (rng() - 0.5) * 0.54;
      const width = a < 2 ? mainAveWidth : mainAveWidth * 0.78;
      const maxDist = radius * (0.9 + morph.suburbSprawl * 0.08) * Math.min(1.18, ellipseScaleAt(heading));
      const pts: TerraConaRoadPoint[] = [];
      const steps = 11;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const dist = plazaRadius * 0.7 + t * (maxDist - plazaRadius * 0.7);
        const ang = heading + curve * t * t;
        const px = Math.cos(ang) * dist;
        const pz = Math.sin(ang) * dist;
        if (s > 1 && !onDryLand(px, pz, width * 0.6)) break;
        pts.push({ x: px, z: pz });
      }
      if (pts.length >= 3) {
        roads.push({
          id: `${realm.capital}:ave:${a}`,
          width,
          kind: 'avenue',
          points: pts,
        });
      }
    }

    // Concentric organic ring roads
    const ringRadii =
      morph.ringCount === 2
        ? [plazaRadius + Math.max(4.6, radius * 0.24), plazaRadius + Math.max(10.5, radius * 0.52)]
        : [plazaRadius + Math.max(5.8, radius * 0.34)];
    ringRadii.forEach((baseRingR, ri) => {
      const w = ri === 0 ? ring1W : ring2W;
      const segPts: TerraConaRoadPoint[] = [];
      let flushIdx = 0;
      const flush = (): void => {
        if (segPts.length >= 3) {
          roads.push({
            id: `${realm.capital}:ring:${ri}:${flushIdx}`,
            width: w,
            kind: 'ring',
            points: [...segPts],
          });
          flushIdx += 1;
        }
        segPts.length = 0;
      };
      const ringSteps = 26 + ri * 6;
      for (let i = 0; i <= ringSteps; i += 1) {
        const a = (i / ringSteps) * Math.PI * 2;
        const wobble =
          1 +
          0.095 * Math.sin(a * 3 + seed * 0.001 + ri * 1.1) +
          0.055 * Math.cos(a * 2 - seed * 0.0007);
        const r = baseRingR * wobble * Math.min(1.14, ellipseScaleAt(a));
        const px = Math.cos(a) * r;
        const pz = Math.sin(a) * r;
        if (onDryLand(px, pz, w * 0.7)) {
          if (segPts.length > 0) {
            const prev = segPts[segPts.length - 1]!;
            if (!onDryLand((prev.x + px) * 0.5, (prev.z + pz) * 0.5, w * 0.5)) {
              flush();
            }
          }
          segPts.push({ x: px, z: pz });
        } else {
          flush();
        }
      }
      flush();
    });

    // Organic short neighborhood cross-alleys linking ring 1 & ring 2
    if (morph.ringCount === 2 && maxInstances >= 180) {
      const rIn = plazaRadius + Math.max(4.8, radius * 0.25);
      const rOut = plazaRadius + Math.max(10.2, radius * 0.5);
      for (let i = 0; i < aveHeadings.length; i += 1) {
        const h1 = aveHeadings[i]!;
        const midAng = h1 + (Math.PI / aveHeadings.length) * (0.9 + (rng() - 0.5) * 0.25);
        const pts: TerraConaRoadPoint[] = [];
        for (let s = 0; s <= 4; s += 1) {
          const t = s / 4;
          const r = rIn + t * (rOut - rIn);
          const ang = midAng + (rng() - 0.5) * 0.06;
          const px = Math.cos(ang) * r;
          const pz = Math.sin(ang) * r;
          if (!onDryLand(px, pz, alleyW * 0.6)) break;
          pts.push({ x: px, z: pz });
        }
        if (pts.length >= 3) {
          roads.push({
            id: `${realm.capital}:alley:${i}`,
            width: alleyW,
            kind: 'alley',
            points: pts,
          });
        }
      }
    }
  }

  // 2) Urban canals (Dornell compact Amsterdam quarter, Lanthir rings, Kuputh delta, Kapontano lagoon, Shima Bay)
  if (morph.canalCount > 0 && radius >= 22) {
    const canalBaseR = plazaRadius + radius * 0.34;
    const canalW = Math.max(2.0, Math.min(3.4, radius * 0.058));
    for (let ci = 0; ci < morph.canalCount; ci += 1) {
      const startAng =
        morph.capital === 'Dornell'
          ? baseHeading + 0.3 + ci * 0.55 // compact quarter on one flank of Berlin core
          : baseHeading + (ci / morph.canalCount) * Math.PI * 2 + 0.35;
      const arcSpan = morph.capital === 'Dornell' ? 0.95 : morph.capital === 'Lanthir' ? 1.8 : 1.35;
      const cr = canalBaseR + ci * (radius * 0.13);
      const pts: TerraConaRoadPoint[] = [];
      let segId = 0;
      const flushCanal = (): void => {
        if (pts.length >= 3) {
          canals.push({
            id: `${realm.capital}:canal:${ci}:${segId}`,
            width: canalW,
            points: [...pts],
          });
          segId += 1;
        }
        pts.length = 0;
      };
      const steps = 12;
      for (let s = 0; s <= steps; s += 1) {
        const a = startAng + (s / steps) * arcSpan;
        const wobble = 1 + 0.06 * Math.sin(a * 4 + ci);
        const px = Math.cos(a) * cr * wobble;
        const pz = Math.sin(a) * cr * wobble;
        if (onDryLand(px, pz, canalW * 0.7)) {
          if (pts.length > 0) {
            const prev = pts[pts.length - 1]!;
            if (!onDryLand((prev.x + px) * 0.5, (prev.z + pz) * 0.5, canalW * 0.5)) {
              flushCanal();
            }
          }
          pts.push({ x: px, z: pz });
        } else {
          flushCanal();
        }
      }
      flushCanal();
    }
  }

  // 3) Fortified ring walls with gate openings where avenues cross
  if (morph.hasRingWall && morph.wallStyle !== 'none' && radius >= 24) {
    const wallR = plazaRadius + Math.max(10.8, radius * 0.56);
    const minWallR = Math.max(plazaRadius + 5.2, wallR * 0.48);
    const wallW = morph.wallStyle === 'basalt' ? 1.15 : morph.wallStyle === 'kremlin' ? 1.05 : 0.92;
    const wallH = morph.wallStyle === 'basalt' ? 3.2 : morph.wallStyle === 'kremlin' ? 2.85 : 2.35;
    const wallSteps = 44;
    const gateHalfAng = Math.max(0.085, 2.2 / Math.max(12, wallR));
    const segments: TerraConaWallSegment[] = [];
    const towers: TerraConaWallTower[] = [];
    let currentPts: TerraConaRoadPoint[] = [];
    let segIdx = 0;

    // Ensure every wall point sits on peninsula land continuously connected to the city plaza
    // (never jumping across lakes/bays onto opposite shores or dangling off cliffs).
    const isConnectedDryLand = (lx: number, lz: number, margin: number): boolean => {
      if (!onDryLand(lx, lz, margin)) return false;
      const cliffPad = Math.max(margin, 1.35);
      if (
        !onDryLand(lx + cliffPad, lz, 0.2) ||
        !onDryLand(lx - cliffPad, lz, 0.2) ||
        !onDryLand(lx, lz + cliffPad, 0.2) ||
        !onDryLand(lx, lz - cliffPad, 0.2)
      ) {
        return false;
      }
      const raySamples = 6;
      for (let rs = 1; rs < raySamples; rs += 1) {
        const f = rs / raySamples;
        if (!onDryLand(lx * f, lz * f, 0.35)) return false;
      }
      return true;
    };

    const resolveConnectedWallPoint = (ang: number, targetR: number): TerraConaRoadPoint | null => {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      for (let step = 0; step <= 6; step += 1) {
        const candR = targetR - ((targetR - minWallR) * step) / 6;
        if (candR < minWallR - 1e-3) break;
        const cx = ca * candR;
        const cz = sa * candR;
        if (isConnectedDryLand(cx, cz, wallW * 1.1)) {
          return { x: cx, z: cz };
        }
      }
      return null;
    };

    const flushWall = (): void => {
      let arcLen = 0;
      for (let i = 1; i < currentPts.length; i += 1) {
        arcLen += Math.hypot(
          currentPts[i]!.x - currentPts[i - 1]!.x,
          currentPts[i]!.z - currentPts[i - 1]!.z,
        );
      }
      if (currentPts.length >= 3 && arcLen >= 4.0) {
        const start = currentPts[0]!;
        const end = currentPts[currentPts.length - 1]!;
        segments.push({
          id: `${realm.capital}:wall:${segIdx}`,
          width: wallW,
          height: wallH,
          style: morph.wallStyle as Exclude<TerraConaCityWallStyle, 'none'>,
          points: [...currentPts],
        });
        towers.push({
          id: `${realm.capital}:tower:${segIdx}:a`,
          x: start.x,
          z: start.z,
          radius: wallW * 1.12,
          height: wallH * 1.48,
          style: morph.wallStyle as Exclude<TerraConaCityWallStyle, 'none'>,
        });
        if (Math.hypot(end.x - start.x, end.z - start.z) > 2.2) {
          towers.push({
            id: `${realm.capital}:tower:${segIdx}:b`,
            x: end.x,
            z: end.z,
            radius: wallW * 1.12,
            height: wallH * 1.48,
            style: morph.wallStyle as Exclude<TerraConaCityWallStyle, 'none'>,
          });
        }
        segIdx += 1;
      }
      currentPts = [];
    };

    for (let i = 0; i <= wallSteps; i += 1) {
      const a = (i / wallSteps) * Math.PI * 2;
      const isGate = aveHeadings.some((h) => normalizeAngleDiff(a, h) < gateHalfAng);
      const wobble = 1 + 0.08 * Math.sin(a * 3 + seed * 0.001) + 0.04 * Math.cos(a * 5);
      const targetR = wallR * wobble * Math.min(1.12, ellipseScaleAt(a));
      const resolvedPt = isGate ? null : resolveConnectedWallPoint(a, targetR);
      if (resolvedPt) {
        if (currentPts.length > 0) {
          const prev = currentPts[currentPts.length - 1]!;
          const mx = (prev.x + resolvedPt.x) * 0.5;
          const mz = (prev.z + resolvedPt.z) * 0.5;
          if (!onDryLand(mx, mz, wallW * 0.65) || Math.hypot(resolvedPt.x - prev.x, resolvedPt.z - prev.z) > 9.5) {
            flushWall();
          }
        }
        currentPts.push(resolvedPt);
        if (currentPts.length > 1 && i % 7 === 0) {
          towers.push({
            id: `${realm.capital}:tower:mid:${i}`,
            x: resolvedPt.x,
            z: resolvedPt.z,
            radius: wallW * 0.96,
            height: wallH * 1.32,
            style: morph.wallStyle as Exclude<TerraConaCityWallStyle, 'none'>,
          });
        }
      } else {
        flushWall();
      }
    }
    flushWall();
    if (segments.length > 0) {
      ringWall = {
        style: morph.wallStyle,
        segments,
        towers,
      };
    }
  }

  const instances: TerraConaBuildingInstance[] = [];
  const trees: TerraConaTreeInstance[] = [];
  const spatialGrid = new SpatialHashGrid(SPATIAL_CELL_SIZE);
  const treePalette = treePaletteForStyle(realm.stylePack, morph);

  const pushBuilding = (b: TerraConaBuildingInstance): void => {
    instances.push(b);
    spatialGrid.insert(b);
  };

  const nearWall = (x: number, z: number, fp: number): boolean => {
    if (!ringWall) return false;
    for (let si = 0; si < ringWall.segments.length; si += 1) {
      const seg = ringWall.segments[si]!;
      const pts = seg.points;
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        if (pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) < fp + seg.width * 0.55 + 0.12) {
          return true;
        }
      }
    }
    return false;
  };

  // Scale fabric tight for true metropolis rooftop density while keeping footprints honest.
  const isLegacySmallBudget = maxInstances <= 120;
  const fabricScaleMin = isLegacySmallBudget ? 0.62 : 0.33;
  const fabricScaleSpan = isLegacySmallBudget ? 0.24 : 0.14;
  const fabricFpFactor = isLegacySmallBudget ? 1.42 : 1.28;
  const buildingPad = isLegacySmallBudget ? 0.36 : 0.08;
  const roadClearanceFactor = isLegacySmallBudget ? 0.56 : 0.34;

  const canPlaceBuilding = (
    x: number,
    z: number,
    fp: number,
    allowPlazaEdge = false,
  ): boolean => {
    const distPlaza = Math.hypot(x, z);
    if (distPlaza > radius * 0.98) return false;
    const minPlaza = allowPlazaEdge ? plaza.radius + fp * 0.62 : plaza.radius + fp + 0.18;
    if (distPlaza < minPlaza) return false;
    if (distanceToRoads(x, z, roads) < fp * roadClearanceFactor) return false;
    if (canals.length > 0 && distanceToCanals(x, z, canals) < fp * 0.5 + 0.12) return false;
    if (nearWall(x, z, fp)) return false;
    if (spatialGrid.overlaps(x, z, fp, buildingPad)) return false;
    if (!onDryLand(x, z, Math.max(0.28, fp * 0.85))) return false;
    return true;
  };

  // 4) Civic Landmarks framing the Market Plaza facing inward (exclude waterfront piers/bridges on dry land)
  const civicLandmarks = realm.landmarkIds.filter((id) => !WATERFRONT_INFRA_ASSET_IDS.has(id));
  const plazaLandmarks = civicLandmarks.length > 0 ? civicLandmarks : realm.landmarkIds;
  for (let i = 0; i < plazaLandmarks.length && instances.length < maxInstances; i += 1) {
    const assetId = plazaLandmarks[i]!;
    const scale = 1.12 + rng() * 0.26;
    const fp = 1.62 * scale;
    let placed = false;
    for (let attempt = 0; attempt < 28 && !placed; attempt += 1) {
      const baseAng = aveHeadings[i % Math.max(1, aveHeadings.length)] ?? 0;
      const angle = baseAng + (attempt === 0 ? 0.48 : (rng() - 0.5) * Math.PI * 2);
      const dist = plaza.radius + fp * 0.88 + 0.55 + (attempt > 8 ? attempt * 0.24 : 0);
      const lx = Math.cos(angle) * dist;
      const lz = Math.sin(angle) * dist;
      if (!canPlaceBuilding(lx, lz, fp, true)) continue;
      pushBuilding({
        id: `${realm.capital}:${instances.length}`,
        assetId,
        landmark: true,
        x: lx,
        z: lz,
        rotationRad: Math.atan2(-lx, -lz),
        scale,
        footprintRadius: fp,
      });
      placed = true;
    }
  }

  // 5) Dense frontage buildings neatly aligned along BOTH sides of every road
  const roadOrder = [
    ...roads.filter((r) => r.kind === 'avenue'),
    ...roads.filter((r) => r.kind === 'ring'),
    ...roads.filter((r) => r.kind === 'grid'),
    ...roads.filter((r) => r.kind === 'alley'),
  ];
  for (const road of roadOrder) {
    if (instances.length >= maxInstances) break;
    const pts = road.points;
    for (let i = 0; i + 1 < pts.length && instances.length < maxInstances; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.0) continue;
      const tx = dx / segLen;
      const tz = dz / segLen;
      const nx = -tz;
      const nz = tx;
      const roadAngle = Math.atan2(dx, dz);
      const stepSpacing = isLegacySmallBudget ? 2.65 : 1.18;
      const slots = Math.max(1, Math.floor(segLen / stepSpacing));
      for (let s = 0; s < slots && instances.length < maxInstances; s += 1) {
        const u = (s + 0.5) / slots;
        const bx = a.x + dx * u;
        const bz = a.z + dz * u;
        for (const side of [-1, 1] as const) {
          if (instances.length >= maxInstances) break;
          if (rng() > morph.blockDensity) continue;
          const scale = fabricScaleMin + rng() * fabricScaleSpan;
          const fp = fabricFpFactor * scale;
          const offset = road.width * 0.5 + fp + (isLegacySmallBudget ? 0.36 : 0.1) + rng() * 0.12;
          const lx = bx + nx * side * offset;
          const lz = bz + nz * side * offset;
          if (!canPlaceBuilding(lx, lz, fp)) continue;
          const facing = roadAngle + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          const jitterRot = morph.layoutMode === 'planned-grid' ? (rng() - 0.5) * 0.04 : (rng() - 0.5) * 0.16;
          pushBuilding({
            id: `${realm.capital}:${instances.length}`,
            assetId: pick(rng, realm.fabricIds),
            landmark: false,
            x: lx,
            z: lz,
            rotationRad: facing + jitterRot,
            scale,
            footprintRadius: fp,
          });
        }
      }
    }
  }

  // 6) Deterministic hex-jittered district infill behind street frontages (true metropolis rooftop sea!)
  if (instances.length < maxInstances && !isLegacySmallBudget) {
    const rotBase = morph.layoutMode === 'planned-grid' ? majorAxisAngle * 0.25 : baseHeading;
    // Different organic street orientation per city quarter (unterschiedlich gewinkelte Straßen je Viertel!)
    const quarterCount = Math.max(5, morph.avenueCount);
    const quarterAngles: number[] = [];
    for (let qi = 0; qi < quarterCount; qi += 1) {
      quarterAngles.push(baseHeading + qi * 0.62 + (rng() - 0.5) * 0.55);
    }
    const maxR = radius * 0.96;
    const stepX = 1.24;
    const stepZ = 1.12;
    const gridLimit = Math.ceil(maxR / Math.min(stepX, stepZ));
    // Collect candidate cells once in deterministic spiral-biased order
    const candidates: Array<{ x: number; z: number; dist: number; ang: number }> = [];
    for (let gz = -gridLimit; gz <= gridLimit; gz += 1) {
      const rowShift = (gz & 1) * (stepX * 0.5);
      for (let gx = -gridLimit; gx <= gridLimit; gx += 1) {
        const lx = gx * stepX + rowShift + (rng() - 0.5) * 0.26;
        const lz = gz * stepZ + (rng() - 0.5) * 0.24;
        const dist = Math.hypot(lx, lz);
        if (dist < plaza.radius + 0.9 || dist > maxR) continue;
        const ang = Math.atan2(lz, lx);
        if (dist > radius * 0.86 * Math.min(1.16, ellipseScaleAt(ang))) continue;
        candidates.push({ x: lx, z: lz, dist, ang });
      }
    }
    // Sort core-first so historic inner districts fill 100% solidly and outskirts fray organically
    candidates.sort((a, b) => a.dist - b.dist);
    for (let ci = 0; ci < candidates.length && instances.length < maxInstances; ci += 1) {
      const c = candidates[ci]!;
      const normDist = c.dist / radius;
      const isSuburb = normDist > 0.7;
      if (isSuburb) {
        // Organic fraying along avenues (suburbs taper gracefully instead of a hard circle)
        const nearAve = aveHeadings.some((h) => normalizeAngleDiff(c.ang, h) < 0.28);
        const keepProb = nearAve ? morph.suburbSprawl : morph.suburbSprawl * 0.36;
        if (rng() > keepProb) continue;
      } else if (rng() > Math.min(0.96, morph.blockDensity + 0.06)) {
        continue;
      }
      const scale = isSuburb
        ? 0.31 + rng() * 0.13
        : 0.33 + rng() * 0.15;
      const fp = fabricFpFactor * scale;
      if (!canPlaceBuilding(c.x, c.z, fp)) continue;
      let districtRot: number;
      if (morph.layoutMode === 'planned-grid') {
        districtRot = rotBase + Math.floor(rng() * 4) * (Math.PI * 0.5);
      } else {
        const qIdx = Math.floor(((c.ang + Math.PI) / (Math.PI * 2)) * quarterCount) % quarterCount;
        districtRot = quarterAngles[qIdx]! + Math.floor(rng() * 4) * (Math.PI * 0.5) + (rng() - 0.5) * 0.16;
      }
      pushBuilding({
        id: `${realm.capital}:${instances.length}`,
        assetId: pick(rng, realm.fabricIds),
        landmark: false,
        x: c.x,
        z: c.z,
        rotationRad: districtRot,
        scale,
        footprintRadius: fp,
      });
    }
  }

  // 7) Biome-matched stylized 3D trees in parks, avenues & peri-urban forest belt (zero overlap)
  const isSparseBiome = realm.stylePack === 'orkland' || realm.stylePack === 'desert-gulf';
  const targetTrees = isSparseBiome
    ? Math.min(90, Math.max(20, Math.floor(radius * 1.4)))
    : Math.min(260, Math.max(48, Math.floor(radius * 4.2)));
  const maxTreeAttempts = targetTrees * 7;
  for (let attempt = 0; attempt < maxTreeAttempts && trees.length < targetTrees; attempt += 1) {
    const isInnerPark = attempt < targetTrees * 2;
    const angle = rng() * Math.PI * 2;
    const dist = isInnerPark
      ? plaza.radius + 1.5 + rng() * (radius * 0.78)
      : radius * (0.68 + rng() * 0.52);
    const lx = Math.cos(angle) * dist;
    const lz = Math.sin(angle) * dist;
    if (Math.hypot(lx, lz) < plaza.radius + 0.9) continue;
    if (distanceToRoads(lx, lz, roads) < 0.75) continue;
    if (canals.length > 0 && distanceToCanals(lx, lz, canals) < 0.65) continue;
    if (spatialGrid.overlaps(lx, lz, 0.72, 0.22)) continue;
    if (nearWall(lx, lz, 0.75)) continue;
    if (!onDryLand(lx, lz, 0.75)) continue;
    const treeOverlap = trees.some((t) => {
      const dx = t.x - lx;
      const dz = t.z - lz;
      return dx * dx + dz * dz < 1.55 * 1.55;
    });
    if (treeOverlap) continue;
    trees.push({
      id: `${realm.capital}:tree:${trees.length}`,
      kind: pick(rng, treePalette),
      x: lx,
      z: lz,
      scale: 0.72 + rng() * 0.72,
    });
  }

  // Silence unused-axis warning when planned-grid uses cosMaj/sinMaj
  void cosMaj;
  void sinMaj;

  return {
    capital: realm.capital,
    realm: realm.name,
    seed,
    radius,
    anchorX,
    anchorZ,
    morphology: morph,
    apronRadius: Math.min(radius * 0.72, plazaRadius + radius * 0.54),
    plaza,
    roads,
    ringWall,
    canals,
    instances,
    trees,
  };
}

export function buildAllTerraConaCityBlueprints(
  presetId: AtlasGraphicsPresetId,
  radiusFor: (realm: TerraConaRealm) => number,
): readonly TerraConaCityBlueprint[] {
  return TERRA_CONA_REALMS.map((realm) => {
    const morph = getTerraConaCityMorphology(realm.capital);
    const budget = terraConaCityInstanceBudget(presetId, morph.sizeTier);
    return buildTerraConaCityBlueprint({
      capital: realm.capital,
      radius: radiusFor(realm),
      maxInstances: budget,
    });
  }).filter((bp): bp is TerraConaCityBlueprint => bp !== null);
}

/** True when the layout is organic/asymmetric (used by self-tests). */
export function terraConaBlueprintIsAsymmetric(blueprint: TerraConaCityBlueprint): boolean {
  if (blueprint.instances.length < 12) return false;
  let left = 0;
  let right = 0;
  let north = 0;
  let south = 0;
  let axisAligned = 0;
  for (const inst of blueprint.instances) {
    if (inst.x < 0) left += 1;
    else right += 1;
    if (inst.z < 0) north += 1;
    else south += 1;
    const deg = ((inst.rotationRad * 180) / Math.PI) % 90;
    const absDeg = Math.abs(deg);
    if (absDeg < 6 || absDeg > 84) axisAligned += 1;
  }
  const imbalance = Math.max(
    Math.abs(left - right) / blueprint.instances.length,
    Math.abs(north - south) / blueprint.instances.length,
  );
  const alignedRatio = axisAligned / blueprint.instances.length;
  return imbalance > 0.01 && alignedRatio < 0.65;
}
