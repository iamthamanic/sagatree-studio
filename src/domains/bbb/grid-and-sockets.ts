/**
 * BBB-Engine grid, pivot, PBR material preset, and glTF socket contracts.
 * Location: src/domains/bbb/grid-and-sockets.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

export const BBB_GLTF_PIECE_CONTRACT_VERSION = 'SagaTreeBbbKitPieceV1' as const;

export const BBB_GRID_CONTRACT_V1 = {
  wallWidthM: 2.0,
  storyHeightM: 3.0,
  wallThicknessM: 0.25,
  subGridSnapM: 0.5,
  toleranceMm: 1.0,
  maxCompileBudgetMs: 30,
} as const;

export type BbbGridContract = {
  readonly wallWidthM: number;
  readonly storyHeightM: number;
  readonly wallThicknessM: number;
  readonly subGridSnapM: number;
  readonly toleranceMm: number;
  readonly maxCompileBudgetMs: number;
};

export type BbbPillar = 'building' | 'asset' | 'garment';

export type BbbPivotRule =
  | 'bottom_center_front_flush'
  | 'bottom_center'
  | 'bottom_corner_min'
  | 'socket_origin';

export type BbbMaterialPresetId =
  | 'plaster_stone'
  | 'brick_masonry'
  | 'timber_wood'
  | 'roof_slate'
  | 'wrought_iron'
  | 'civic_mixed';

export type BbbMaterialPbrPreset = {
  readonly id: BbbMaterialPresetId;
  readonly minRoughness: number;
  readonly maxRoughness: number;
  readonly maxMetallic: number;
  readonly defaultRoughness: number;
  readonly defaultMetallic: number;
};

export const BBB_MATERIAL_PBR_PRESETS: Readonly<Record<BbbMaterialPresetId, BbbMaterialPbrPreset>> = {
  plaster_stone: {
    id: 'plaster_stone',
    minRoughness: 0.78,
    maxRoughness: 0.94,
    maxMetallic: 0.05,
    defaultRoughness: 0.86,
    defaultMetallic: 0.0,
  },
  brick_masonry: {
    id: 'brick_masonry',
    minRoughness: 0.76,
    maxRoughness: 0.94,
    maxMetallic: 0.05,
    defaultRoughness: 0.85,
    defaultMetallic: 0.0,
  },
  timber_wood: {
    id: 'timber_wood',
    minRoughness: 0.68,
    maxRoughness: 0.88,
    maxMetallic: 0.08,
    defaultRoughness: 0.78,
    defaultMetallic: 0.02,
  },
  roof_slate: {
    id: 'roof_slate',
    minRoughness: 0.62,
    maxRoughness: 0.84,
    maxMetallic: 0.12,
    defaultRoughness: 0.74,
    defaultMetallic: 0.05,
  },
  wrought_iron: {
    id: 'wrought_iron',
    minRoughness: 0.34,
    maxRoughness: 0.62,
    maxMetallic: 0.85,
    defaultRoughness: 0.46,
    defaultMetallic: 0.78,
  },
  civic_mixed: {
    id: 'civic_mixed',
    minRoughness: 0.65,
    maxRoughness: 0.92,
    maxMetallic: 0.25,
    defaultRoughness: 0.8,
    defaultMetallic: 0.08,
  },
};

export const BBB_SOCKET_KINDS = [
  'wall_left',
  'wall_right',
  'wall_top',
  'wall_bottom',
  'corner_outer',
  'corner_inner',
  'corner_chamfer',
  'roof_eave',
  'roof_ridge',
  'opening_frame',
  'floor_edge',
  'stair_connect',
  'prop_mount',
  'weapon_grip',
  'weapon_guard',
  'weapon_blade',
  'weapon_pommel',
  'furniture_seat',
  'furniture_leg',
  'furniture_back',
  'garment_seam',
] as const;

export type BbbSocketKind = (typeof BBB_SOCKET_KINDS)[number];

export type BbbVec3 = readonly [number, number, number];

export type BbbSocketDef = {
  readonly id: string;
  readonly kind: BbbSocketKind;
  readonly position: BbbVec3;
  readonly normal: BbbVec3;
  readonly up?: BbbVec3;
  readonly tags?: readonly string[];
};

export type BbbMaterialZoneDef = {
  readonly zoneId: string;
  readonly preset: BbbMaterialPresetId;
  readonly defaultHex?: string;
};

export type BbbPieceLodMetricsV1 = {
  readonly lod0Tris: number;
  readonly lod1Tris: number;
  readonly maxLod0Tris: number;
  readonly maxLod1Tris: number;
};

export type BbbGltfPieceExtrasV1 = {
  readonly contractVersion: typeof BBB_GLTF_PIECE_CONTRACT_VERSION;
  readonly pieceId: string;
  readonly kitId: string;
  readonly pillar: BbbPillar;
  readonly category: string;
  readonly footprintUnits: readonly [number, number, number];
  readonly nominalSizeM: BbbVec3;
  readonly pivotRule: BbbPivotRule;
  readonly snapToleranceMm: number;
  readonly measuredMaxErrorMm: number;
  readonly sockets: readonly BbbSocketDef[];
  readonly materialZones: readonly BbbMaterialZoneDef[];
  readonly lods: BbbPieceLodMetricsV1;
  readonly provenance: string;
};

export function snapMetersToGrid(
  meters: number,
  stepM: number = BBB_GRID_CONTRACT_V1.subGridSnapM,
): number {
  if (!Number.isFinite(meters) || !Number.isFinite(stepM) || stepM <= 0) {
    return 0;
  }
  const snapped = Math.round(meters / stepM) * stepM;
  return Object.is(snapped, -0) ? 0 : Number(snapped.toFixed(6));
}

export function measureGridDeviationMm(actualM: BbbVec3, nominalM: BbbVec3): number {
  const dx = Math.abs(actualM[0] - nominalM[0]);
  const dy = Math.abs(actualM[1] - nominalM[1]);
  const dz = Math.abs(actualM[2] - nominalM[2]);
  return Number((Math.max(dx, dy, dz) * 1000).toFixed(4));
}

export function isWithinGridTolerance(
  deviationMm: number,
  toleranceMm: number = BBB_GRID_CONTRACT_V1.toleranceMm,
): boolean {
  return (
    Number.isFinite(deviationMm) &&
    Number.isFinite(toleranceMm) &&
    toleranceMm > 0 &&
    deviationMm >= 0 &&
    deviationMm <= toleranceMm
  );
}

export function deriveBbbFootprintCells(
  widthM: number,
  depthM: number,
  wallWidthM: number = BBB_GRID_CONTRACT_V1.wallWidthM,
): { readonly widthCells: number; readonly depthCells: number } {
  const safeStep = Number.isFinite(wallWidthM) && wallWidthM > 0 ? wallWidthM : BBB_GRID_CONTRACT_V1.wallWidthM;
  return {
    widthCells: Math.max(1, Math.ceil(Math.max(0.1, widthM) / safeStep)),
    depthCells: Math.max(1, Math.ceil(Math.max(0.1, depthM) / safeStep)),
  };
}
