/**
 * AssetBlueprintV1 — Pillar B socket-tree schema for furniture, props, and weapons (#1569, #1520).
 * Location: src/domains/bbb/asset-blueprint.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import type { BbbBlueprintProvenanceV1 } from './building-blueprint';
import type { BbbMaterialPresetId, BbbVec3 } from './grid-and-sockets';

export const BBB_ASSET_SCHEMA_VERSION = 'AssetBlueprintV1' as const;

export type BbbAssetClass =
  | 'furniture'
  | 'prop'
  | 'weapon'
  | 'shield'
  | 'container'
  | 'lighting'
  | 'street_prop';

export type BbbMaterialZoneOverrideV1 = {
  readonly zoneId: string;
  readonly preset: BbbMaterialPresetId;
  readonly hexColor: string;
  readonly roughnessBias?: number;
  readonly metallicOverride?: number;
};

export type BbbAssetPartAttachmentV1 = {
  readonly parentPartInstanceId: string;
  readonly parentSocketId: string;
  readonly selfSocketId: string;
  readonly offsetM?: BbbVec3;
  readonly rotationDeg?: BbbVec3;
};

export type BbbAssetPartPlacementV1 = {
  readonly partInstanceId: string;
  readonly pieceId: string;
  readonly role: string;
  readonly scale?: BbbVec3;
  readonly attachTo?: BbbAssetPartAttachmentV1;
  readonly zoneOverrides?: Readonly<Record<string, string>>;
};

export type AssetBlueprintV1 = {
  readonly schemaVersion: typeof BBB_ASSET_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly assetClass: BbbAssetClass;
  readonly styleKitId: string;
  readonly boundsM: BbbVec3;
  readonly rootPartId: string;
  readonly parts: readonly BbbAssetPartPlacementV1[];
  readonly materialZones: readonly BbbMaterialZoneOverrideV1[];
  readonly itemKind?: string;
  readonly equipmentSlot?: string;
  readonly anchorBone?: string;
  readonly interactionHints?: readonly string[];
  readonly provenance: BbbBlueprintProvenanceV1;
};
