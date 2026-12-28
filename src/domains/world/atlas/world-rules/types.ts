/**
 * world-rules/types — World-agnostic contracts for overland roads, river bridges,
 * farmland aprons, horizon sightlines, and strict-exclusion ecology scatter.
 * Location: src/domains/world/atlas/world-rules/types.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs, NO Terra-Cona hardcoding.
 */

export type WorldSettlementTier = 'capital' | 'medium' | 'small';

export type WorldSettlementNode = {
  readonly id: string;
  readonly name: string;
  readonly realmId: number;
  readonly tier: WorldSettlementTier;
  readonly x: number;
  readonly z: number;
  readonly radiusWu: number;
};

export type WorldRiverPolyline = {
  readonly id: string;
  readonly name: string;
  readonly halfWidthWu: number;
  readonly sourceWidthFactor: number;
  readonly mouthWidthFactor: number;
  readonly points: readonly (readonly [number, number])[];
};

export type WorldRoadTier = 'imperial_trade' | 'realm_road' | 'village_track';

export type WorldRoadSegment = {
  readonly id: string;
  readonly tier: WorldRoadTier;
  readonly fromId: string;
  readonly toId: string;
  readonly widthWu: number;
  readonly points: readonly (readonly [number, number])[];
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

export type WorldBridgePlacement = {
  readonly id: string;
  readonly roadId: string;
  readonly riverId: string;
  readonly riverName: string;
  readonly x: number;
  readonly z: number;
  readonly angleRad: number;
  readonly spanWu: number;
  readonly widthWu: number;
};

export type WorldFarmlandStyle = 'wheat' | 'pasture' | 'orchard' | 'terraced';

export type WorldFarmlandPatch = {
  readonly id: string;
  readonly settlementId: string;
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
  readonly angleRad: number;
  readonly style: WorldFarmlandStyle;
};

export type WorldSightlineKind = 'summit' | 'volcano' | 'citadel';

export type WorldSightlineLandmark = {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly elevation: number;
  readonly kind: WorldSightlineKind;
  readonly prominence: number;
};

export type WorldRoadNetwork = {
  readonly roads: readonly WorldRoadSegment[];
  readonly bridges: readonly WorldBridgePlacement[];
  readonly farmlands: readonly WorldFarmlandPatch[];
  readonly sightlines: readonly WorldSightlineLandmark[];
};

export type WorldRoadNetworkInput = {
  readonly settlements: readonly WorldSettlementNode[];
  readonly rivers: readonly WorldRiverPolyline[];
  /** Additional independently mounted world sites/POIs excluded from road routing & farmland. */
  readonly extraExclusions?: readonly WorldExclusionCircle[];
  readonly worldExtentWu: number;
  readonly sampleElevation: (x: number, z: number) => number;
  /** True when `(x, z)` lies inside a river/lake or its bank safety buffer. */
  readonly isWaterOrBuffer: (x: number, z: number, bufferWu?: number) => boolean;
  /** Optional lake-only predicate (so roads avoid lakes while still bridging rivers). */
  readonly isLakeWater?: (x: number, z: number, bufferWu?: number) => boolean;
  readonly maxSlope?: number;
  readonly maxOceanGapWu?: number;
  readonly maxInterRealmDistWu?: number;
};

export type WorldRoadQueryHit = {
  readonly road: WorldRoadSegment | null;
  readonly distance: number;
  readonly halfWidth: number;
  readonly tangentX: number;
  readonly tangentZ: number;
};

export type WorldEcologyZone = 'core' | 'edge' | 'roadside';

export type WorldTreeScatterItem<TKind extends string = string> = {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly kind: TKind;
  readonly scale: number;
  readonly zone: WorldEcologyZone;
};

export type WorldShrubVariant = 'fern' | 'bush' | 'heather' | 'reed';

export type WorldShrubScatterItem = {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly variant: WorldShrubVariant;
};

export type WorldBoulderVariant = 'mossy' | 'scree' | 'roadside';

export type WorldBoulderScatterItem = {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly variant: WorldBoulderVariant;
};

export type WorldExclusionCircle = {
  readonly x: number;
  readonly z: number;
  readonly radiusWu: number;
};

export type WorldEcologyScatterInput<TKind extends string = string> = {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly reachWu: number;
  readonly cellSizeWu?: number;
  readonly maxTrees: number;
  readonly maxShrubs?: number;
  readonly maxBoulders?: number;
  readonly roadNetwork: WorldRoadNetwork;
  readonly exclusions: readonly WorldExclusionCircle[];
  readonly sampleElevation: (x: number, z: number) => number;
  readonly sampleBiomeCode: (x: number, z: number) => number;
  readonly isWaterOrBuffer: (x: number, z: number, bufferWu?: number) => boolean;
  readonly resolveTreeKind: (x: number, z: number, pick: number, biomeCode: number) => TKind;
  readonly resolveCanopyDensity?: (x: number, z: number, biomeCode: number) => number;
  readonly minElevationWu?: number;
  readonly maxElevationWu?: number;
  readonly maxSlope?: number;
  readonly waterBufferWu?: number;
  readonly roadBufferWu?: number;
};

export type WorldEcologyScatterResult<TKind extends string = string> = {
  readonly trees: readonly WorldTreeScatterItem<TKind>[];
  readonly shrubs: readonly WorldShrubScatterItem[];
  readonly boulders: readonly WorldBoulderScatterItem[];
};
