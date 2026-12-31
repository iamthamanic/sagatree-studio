/**
 * auenwelt — Public domain barrel for Auenwelt test-saga contracts (Phase B).
 * Location: src/domains/world/terra-cona/index.ts
 */

export {
  AUENWELT_DATA_VERSION,
  AUENWELT_FIXTURE_ORIGIN,
  AUENWELT_JOURNEY,
  AUENWELT_PACKAGE_ID,
  AUENWELT_PROJECT_TITLE,
  AUENWELT_SAGA_SLUG,
  AUENWELT_SAGA_TITLE,
  AUENWELT_SEED_KEYS,
  AUENWELT_SOURCE_IDS,
  AUENWELT_WORLD_TITLE,
} from './constants';

export type {
  AuenweltCapabilityReportRow,
  AuenweltCapabilityStatus,
  AuenweltCrosswalkEntry,
  AuenweltDryRunReport,
  AuenweltEntityKind,
  AuenweltProvisionCounts,
  AuenweltProvisionResult,
} from './types';

export {
  auenweltVerticalSliceMapPlans,
  auenweltVerticalSlicePlacePlans,
  type AuenweltMapPlan,
  type AuenweltPlacePlan,
} from './hierarchy-plan';

export {
  auenweltRolePlacementPlan,
  type AuenweltRolePlacement,
} from './role-placement';

export {
  DEFAULT_TERRA_CONA_TILE_LAYER,
  TERRA_CONA_TILE_CACHE_MAX,
  TERRA_CONA_TILE_COL_COUNT,
  TERRA_CONA_TILE_FULL_OPACITY_SCREEN_PX,
  TERRA_CONA_TILE_MAX_INFLIGHT,
  TERRA_CONA_TILE_MIN_SCREEN_PX,
  TERRA_CONA_TILE_PREFETCH_SCREEN_PX,
  TERRA_CONA_TILE_PRELOAD_PAD_TILES,
  TERRA_CONA_TILE_ROW_COUNT,
  TERRA_CONA_TILE_ROWS,
  listVisibleTerraConaTiles,
  parseTerraConaTileLayer,
  shouldLoadTerraConaTiles,
  shouldPrefetchTerraConaTiles,
  terraConaTileDrawOpacity,
  terraConaTileId,
  terraConaTileScreenPx,
  terraConaTileUrl,
  type TerraConaTileLayerSpec,
  type TerraConaTileRect,
} from './terra-cona-tiles';

export {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_ASSET_CATALOG,
  TERRA_CONA_BASEMAP_FALLBACK_URL,
  TERRA_CONA_BASEMAP_URL,
  TERRA_CONA_CAPITAL_NAMES,
  TERRA_CONA_GAME_GLB_ROOT,
  TERRA_CONA_GEOGRAPHY,
  TERRA_CONA_LABELED_MAP_URL,
  TERRA_CONA_LOD1_GLB_ROOT,
  TERRA_CONA_REALMS,
  TERRA_CONA_REALM_NAMES,
  TERRA_CONA_THUMBS_ROOT,
  TERRA_CONA_WORLD_CENTER,
  buildTerraConaCanonicalAtlasLabels,
  isTerraConaBasemapUrl,
  resolveTerraConaAssetLabel,
  terraConaGeographyByName,
  terraConaRealmByCapital,
  terraConaRealmByName,
  terraConaRealmByPlaceLabel,
  type TerraConaAssetDef,
  type TerraConaAssetStyleGroup,
  type TerraConaAtlasLabel,
  type TerraConaGeographyFeature,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';

export {
  TERRA_CONA_CITY_LOD,
  buildAllTerraConaCityBlueprints,
  buildTerraConaCityBlueprint,
  getTerraConaCityMorphology,
  resolveTerraConaCityLod,
  terraConaBlueprintIsAsymmetric,
  terraConaCityInstanceBudget,
  terraConaCityWorldRadius,
  type TerraConaBuildingInstance,
  type TerraConaCanalSegment,
  type TerraConaCityApronStyle,
  type TerraConaCityBlueprint,
  type TerraConaCityLayoutMode,
  type TerraConaCityMorphologyProfile,
  type TerraConaCityPlaza,
  type TerraConaCitySizeTier,
  type TerraConaCityWall,
  type TerraConaCityWallStyle,
  type TerraConaLodBand,
  type TerraConaRoadPoint,
  type TerraConaRoadSegment,
  type TerraConaTreeInstance,
  type TerraConaTreeKind,
  type TerraConaWallSegment,
  type TerraConaWallTower,
} from './terra-cona-metropolis';

export {
  TERRA_CONA_CARTOGRAPHY_LOD,
  computeTerraConaLabelPresentation,
  computeTerraConaOverlayWeights,
  normalizeTerraConaLabelKind,
  parseAtlasGeneratorLabels,
  terraConaCartographyTier,
  type AtlasGeneratorLabel,
  type TerraConaCartographyTier,
  type TerraConaLabelKind,
  type TerraConaLabelPresentation,
  type TerraConaOverlayWeights,
} from './terra-cona-cartography-lod';

export {
  TERRA_CONA_BUILDING_KEY_MAX_LENGTH,
  TERRA_CONA_BUILDING_KEY_PREFIX,
  TERRA_CONA_BUILDING_KEY_RE,
  buildTerraConaBuildingInteriorDoc,
  isValidTerraConaBuildingKey,
  previewTerraConaBuildingInteriorMeta,
  terraConaBuildingKey,
  terraConaBuildingShortLabel,
  type TerraConaBuildingInteriorOptions,
  type TerraConaBuildingInteriorPreviewMeta,
  type TerraConaBuildingInteriorSpec,
  type TerraConaBuildingKind,
  type TerraConaBuildingRef,
} from './terra-cona-building-interior';

export {
  buildTerraConaSiteBlueprint,
  classifyTerraConaPoiTopology,
  distanceToRiverPolylineWu,
  isNearCoastlineWu,
  isValidPoiLandmarkAsset,
  listTerraConaWorldSites,
  parseDungeonPoiEntries,
  parseSecondaryTownEntries,
  terraConaWorldSiteById,
  type TerraConaSiteBlueprint,
  type TerraConaWorldSite,
  type TerraConaWorldSiteKind,
} from './terra-cona-world-pois';

export {
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_CANONICAL_RIVERS,
  TERRA_CONA_MAP_Z_OFFSET_WU,
  TERRA_CONA_MAP_Z_SPAN_WU,
  applyTerraConaHydrologyElevation,
  distanceToNearestTerraConaRiver,
  distanceToTerraConaRiver,
  findTerraConaLakeById,
  findTerraConaLakeIslandOwner,
  findTerraConaRiverById,
  isInTerraConaWaterOrBuffer,
  pointToSegmentDistanceSq,
  queryNearestTerraConaRiver,
  sampleLakeNormalizedDistance,
  sampleTerraConaHydrologyMask,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaCanonicalLake,
  type TerraConaCanonicalRiver,
  type TerraConaLakeIsland,
  type TerraConaLakeLobe,
  type TerraConaMarshIsland,
} from './terra-cona-hydrology';

export {
  TERRA_CONA_DEFAULT_OCEAN_ELEVATION,
  TERRA_CONA_RELIEF_CELL_SIZE,
  TERRA_CONA_RELIEF_GRID_SIZE,
  TERRA_CONA_RELIEF_REVISION_KEY,
  TERRA_CONA_RELIEF_WATER_BYTE,
  TERRA_CONA_RELIEF_WATER_LEVEL,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_BOUNDS,
  TERRA_CONA_WORLD_SCALE,
  TERRA_CONA_WORLD_SPAN_EXTENT,
  buildTerraConaWorldHeightfieldSource,
  emptyTerraConaDeltaHeightfield,
  findNearestTerraConaDryLand,
  isTerraConaLand,
  sampleTerraConaBaseElevation,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaCombinedElevation,
  sampleTerraConaReliefElevation,
  terraConaReliefHeights,
} from './terra-cona-v8-relief';

export {
  TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION,
  isLegacyTerraConaHeightfield,
  migrateLegacyTerraConaHeightfield,
} from './terra-cona-heightfield-migration';

export {
  TERRA_CONA_POLITICAL_MAP_SIZE,
  TERRA_CONA_REALM_PASTEL_COLORS,
  buildTerraConaPoliticalMapBuffer,
  getTerraConaRealmPastelColor,
  type TerraConaMapStyle,
  type TerraConaPoliticalMapBuffer,
} from './terra-cona-political-map';

export {
  TERRA_CONA_ZOOM_TIERS,
  buildTerraConaHierarchyTree,
  computeTerraConaZoomTier,
  filterVisibleTerraConaMapLabels,
  listTerraConaBlueprintMapLabels,
  listTerraConaCanonicalMapLabels,
  resolveTerraConaLabelVisibility,
  type TerraConaCanonicalMapLabel,
  type TerraConaHierarchyBlueprintSettlementNode,
  type TerraConaHierarchyBuildingNode,
  type TerraConaHierarchyGeoNode,
  type TerraConaHierarchyRealmNode,
  type TerraConaHierarchySiteNode,
  type TerraConaHierarchyTree,
  type TerraConaLabelVisibility,
  type TerraConaZoomTier,
} from './terra-cona-hierarchy-tree';

export {
  listTerraConaBlueprintPlaces,
  listTerraConaBlueprintPlacesByRealm,
  makeCityBlueprintBuildingId,
  resolveTerraConaCityUnderCamera,
  terraConaBlueprintPlaceBySlug,
  terraConaCapitalBlueprintByCapitalName,
  type TerraConaBlueprintPlace,
  type TerraConaBlueprintPlaceTier,
} from './terra-cona-city-blueprint-places';

export {
  TERRA_CONA_ASSET_PHYSICAL_META,
  deriveUpperFloorsFromPhysicalMeta,
  getTerraConaAssetPhysicalMeta,
  type TerraConaAssetPhysicalMeta,
  type TerraConaBuildingArchetype,
  type TerraConaRoofStyle,
} from './terra-cona-asset-metadata';

export {
  FUSAI_VOLCANO_CALDERA_DEPTH,
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  FUSAI_VOLCANO_OUTER_RADIUS,
  FUSAI_VOLCANO_RIM_HEIGHT,
  FUSAI_VOLCANO_RIM_RADIUS,
  applyTerraConaVolcanoRelief,
  sampleFusaiFluteOffset,
  sampleFusaiVolcanoTargetHeight,
} from './terra-cona-volcano-relief';

export {
  CITY_BLUEPRINT_ASSET_MAPPING_VERSION,
  getRealmAllowedMeshyAssetIds,
  hashBlueprintLotKey,
  resolveBlueprintInfraAssets,
  resolveBlueprintInstanceTintHex,
  resolveBlueprintLandmarkAssetId,
  resolveBlueprintLotAssetId,
  resolveBlueprintParkTreeKind,
  resolveSettlementClusterAssets,
  type BlueprintInfraAssets,
  type BlueprintWallStyle,
} from './terra-cona-blueprint-asset-mapper';

export {
  buildTypedBuildingFloors,
  type ArchetypeFloorInput,
  type ArchetypeFloorPlanResult,
} from './terra-cona-interior-archetypes';

export {
  footprintFromPhysicalMeta,
  type BuiltFloorGeometry,
  type InteriorFootprint,
} from './terra-cona-interior-rooms';

export {
  buildTerraConaEcologyScatter,
  getTerraConaEcologyExclusions,
  getTerraConaWorldRoadNetwork,
  resolveTerraConaTreeKind,
} from './terra-cona-world-rules';

export {
  resolveCompiledCityAssetSet,
  resolveTerraConaRealmForBlueprint,
  type City3dAssetResolverInput,
} from './terra-cona-city-3d-assets';

export {
  planCleanSettlementLayout,
  type CleanSettlementLayout,
  type SettlementBuildingSlot,
  type SettlementStreetSegment,
} from './terra-cona-settlement-layout';
