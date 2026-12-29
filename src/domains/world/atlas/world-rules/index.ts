/**
 * world-rules — Public barrel for world-agnostic overland roads, bridges, farmland,
 * sightlines, and strict-exclusion ecology scatter.
 * Location: src/domains/world/atlas/world-rules/index.ts
 */
export {
  buildWorldRoadNetwork,
  distanceToNearestWorldRoad,
  queryNearestWorldRoad,
} from './road-network';
export {
  buildWorldEcologyScatter,
  sampleForestCanopyDensity,
} from './ecology-scatter';
export type {
  WorldBoulderScatterItem,
  WorldBoulderVariant,
  WorldBridgePlacement,
  WorldEcologyScatterInput,
  WorldEcologyScatterResult,
  WorldEcologyZone,
  WorldExclusionCircle,
  WorldFarmlandPatch,
  WorldFarmlandStyle,
  WorldRiverPolyline,
  WorldRoadNetwork,
  WorldRoadNetworkInput,
  WorldRoadQueryHit,
  WorldRoadSegment,
  WorldRoadTier,
  WorldSettlementNode,
  WorldSettlementTier,
  WorldShrubScatterItem,
  WorldShrubVariant,
  WorldSightlineKind,
  WorldSightlineLandmark,
  WorldTreeScatterItem,
} from './types';
