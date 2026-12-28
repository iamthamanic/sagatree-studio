/**
 * terra-cona-metropolis-profiles — Types, LOD config & bespoke morphology profiles for 23 capitals.
 * Location: src/domains/world/terra-cona/terra-cona-metropolis-profiles.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 */

import type { AtlasGraphicsPresetId } from '../atlas/atlas-renderer-target';
import type {
  TerraConaRealm,
  TerraConaStylePackId,
} from './terra-cona-canonical-world';
import { TERRA_CONA_WORLD_SCALE } from './terra-cona-hydrology';

export type TerraConaLodBand = 'hidden' | 'lod1' | 'game';

export type TerraConaTreeKind =
  | 'broadleaf'
  | 'autumn'
  | 'pine'
  | 'palm'
  | 'cherry'
  | 'cypress'
  | 'volcanic';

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
  worldRevealSpan: Math.round(280 * TERRA_CONA_WORLD_SCALE),
  /** World-span below which hybrid inner game-glb / outer lod1-glb activates. */
  worldGameSpan: 135,
  /** Settlement maps always draw the capital; game-glb inner core under this span. */
  settlementGameSpan: 160,
} as const;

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
    avenueCount: 6,
    ringCount: 2,
    wallStyle: 'kremlin',
    hasRingWall: true,
    canalCount: 0,
    harborQuay: false,
    suburbSprawl: 0.92,
    blockDensity: 0.86,
    elongation: 1.16,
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
    treeKinds: ['volcanic', 'pine'],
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
      return ['volcanic', 'pine'];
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


export { WATERFRONT_INFRA_ASSET_IDS, treePaletteForStyle };
