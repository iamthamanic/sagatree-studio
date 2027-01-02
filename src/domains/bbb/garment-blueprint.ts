/**
 * GarmentBlueprintV1 — Pillar C pattern-kit schema over the CC-11 55-bone master rig (#1569).
 * Location: src/domains/bbb/garment-blueprint.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import type { BbbBlueprintProvenanceV1 } from './building-blueprint';

export const BBB_GARMENT_SCHEMA_VERSION = 'GarmentBlueprintV1' as const;
export const BBB_CANONICAL_RIG_CONTRACT = 'SagaTreeMasterVrm55V1' as const;

export type BbbBodyVariant = 'feminine' | 'masculine' | 'neutral';

export type BbbGarmentSlot =
  | 'head'
  | 'hair'
  | 'top'
  | 'outerwear'
  | 'bottom'
  | 'boots'
  | 'gloves'
  | 'belt'
  | 'cape'
  | 'accessory';

export type BbbHideRegion = 'torso' | 'arms' | 'legs' | 'feet' | 'hands' | 'head';

export type BbbTuckKey = 'sd_tuck_boots' | 'sd_tuck_outerwear' | 'sd_tuck_gloves';

export type BbbPatternZone =
  | 'torso_base'
  | 'bodice'
  | 'tunic'
  | 'sleeves'
  | 'collar'
  | 'hem_skirt'
  | 'coat_tails'
  | 'belt_trim'
  | 'fasteners'
  | 'footwear';

export type BbbFabricPreset =
  | 'linen'
  | 'wool'
  | 'silk_matte'
  | 'leather'
  | 'suede'
  | 'metal_trim'
  | 'padded_cloth';

export type BbbFabricZoneSpecV1 = {
  readonly zoneId: string;
  readonly fabricPreset: BbbFabricPreset;
  readonly hexColor: string;
  readonly roughnessRange: readonly [number, number];
  readonly metallicMax: number;
  readonly patternScale?: number;
};

export type BbbGarmentPatternPieceV1 = {
  readonly pieceInstanceId: string;
  readonly pieceId: string;
  readonly patternZone: BbbPatternZone;
  readonly fabricZone: string;
  readonly clearanceMm: number;
  readonly doubleSided: boolean;
  readonly rimCap: boolean;
  readonly hideRegions?: readonly BbbHideRegion[];
  readonly tuckKey?: BbbTuckKey;
  readonly attachToSeam?: {
    readonly parentPieceInstanceId: string;
    readonly socketId: string;
  };
};

export type GarmentBlueprintV1 = {
  readonly schemaVersion: typeof BBB_GARMENT_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly slot: BbbGarmentSlot;
  readonly rigContract: typeof BBB_CANONICAL_RIG_CONTRACT;
  readonly bodyVariants: readonly BbbBodyVariant[];
  readonly styleKitId: string;
  readonly patternPieces: readonly BbbGarmentPatternPieceV1[];
  readonly fabricZones: readonly BbbFabricZoneSpecV1[];
  readonly tuckKeys: readonly BbbTuckKey[];
  readonly referenceCc11PieceId?: string;
  readonly provenance: BbbBlueprintProvenanceV1;
};
