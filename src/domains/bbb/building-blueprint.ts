/**
 * BuildingBlueprintV1 — Pillar A schema for modular grid buildings and interiors (#1569, #1521).
 * Location: src/domains/bbb/building-blueprint.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import type { BbbGridContract, BbbVec3 } from './grid-and-sockets';

export const BBB_BUILDING_SCHEMA_VERSION = 'BuildingBlueprintV1' as const;

export type BbbBuildingArchetype =
  | 'tavern'
  | 'smithy'
  | 'temple_cathedral'
  | 'townhouse'
  | 'canal_house'
  | 'warehouse'
  | 'market_hall'
  | 'palace_civic'
  | 'fortress_gate'
  | 'cottage'
  | 'tower'
  | 'manor'
  | 'academy_guild'
  | 'harbor_infra';

export type BbbRoofStyle =
  | 'gable'
  | 'hip'
  | 'dome'
  | 'spire'
  | 'flat_terrace'
  | 'pagoda'
  | 'thatch_felt'
  | 'stepped'
  | 'open_infra';

export type BbbRoomKind =
  | 'hall'
  | 'tavern_common'
  | 'shop'
  | 'warehouse_bay'
  | 'nave'
  | 'chamber'
  | 'stairwell'
  | 'gallery'
  | 'cellar'
  | 'gate_passage'
  | 'courtyard'
  | 'workshop'
  | 'office'
  | 'sanctum'
  | 'deck';

export type BbbPoint2D = readonly [number, number];

export type BbbRoomV1 = {
  readonly id: string;
  readonly label: string;
  readonly kind: BbbRoomKind;
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly d: number;
  readonly polygon?: readonly BbbPoint2D[];
  readonly connectedRoomIds: readonly string[];
  readonly tags?: readonly string[];
};

export type BbbSocketBindingV1 = {
  readonly sourceSocketId: string;
  readonly targetInstanceId: string;
  readonly targetSocketId: string;
};

export type BbbPlacedPieceV1 = {
  readonly instanceId: string;
  readonly pieceId: string;
  readonly position: BbbVec3;
  readonly rotationYDeg: number;
  readonly scale?: BbbVec3;
  readonly zoneColors?: Readonly<Record<string, string>>;
  readonly socketBindings?: readonly BbbSocketBindingV1[];
};

export type BbbStoryFloorPlan2dV1 = {
  readonly boundsM: readonly [number, number];
  readonly wallThicknessM: number;
  readonly walkableAreaM2: number;
  readonly doors: readonly {
    readonly id: string;
    readonly position: BbbPoint2D;
    readonly rotationDeg: number;
    readonly widthM: number;
  }[];
};

export type BbbBuildingStoryV1 = {
  readonly level: number;
  readonly label: string;
  readonly heightM: number;
  readonly cutawayGroupId: string;
  readonly rooms: readonly BbbRoomV1[];
  readonly pieces: readonly BbbPlacedPieceV1[];
  readonly floorPlan2d: BbbStoryFloorPlan2dV1;
};

export type BbbBuildingRoofV1 = {
  readonly style: BbbRoofStyle;
  readonly ridgeAxis: 'x' | 'z' | 'none';
  readonly eaveHeightM: number;
  readonly peakHeightM: number;
  readonly pieces: readonly BbbPlacedPieceV1[];
};

export type BbbBuildingNavigationV1 = {
  readonly walkable: boolean;
  readonly hasBasement: boolean;
  readonly entryPoints: readonly {
    readonly id: string;
    readonly storyLevel: number;
    readonly position: BbbVec3;
    readonly label: string;
  }[];
  readonly stairLinks: readonly {
    readonly fromLevel: number;
    readonly toLevel: number;
    readonly pieceInstanceId: string;
  }[];
};

export type BbbBlueprintProvenanceV1 = {
  readonly source: 'hand-authored' | 'procedural-grammar' | 'ai-generated' | 'meshy-rebuild' | 'mod-import';
  readonly createdBy?: string;
  readonly seed?: string;
  readonly notes?: string;
};

export type BbbCityLotRefV1 = {
  readonly cityId: string;
  readonly lotId: string;
  readonly parcelRotationDeg?: number;
};

export type BuildingBlueprintV1 = {
  readonly schemaVersion: typeof BBB_BUILDING_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly styleKitId: string;
  readonly archetype: BbbBuildingArchetype;
  readonly referenceMeshyAssetId?: string;
  readonly cityLotRef?: BbbCityLotRefV1;
  readonly grid: BbbGridContract;
  readonly footprint: {
    readonly widthCells: number;
    readonly depthCells: number;
    readonly chamferedCorners?: readonly ('nw' | 'ne' | 'sw' | 'se')[];
  };
  readonly paletteOverrides?: Readonly<Record<string, string>>;
  readonly stories: readonly BbbBuildingStoryV1[];
  readonly roof: BbbBuildingRoofV1;
  readonly navigation: BbbBuildingNavigationV1;
  readonly provenance: BbbBlueprintProvenanceV1;
};
