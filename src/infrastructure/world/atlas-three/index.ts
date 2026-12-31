/**
 * atlas-three — Productive Three.js Atlas infrastructure barrel (ADR-ST-11).
 * Location: src/infrastructure/world/atlas-three/index.ts
 */
export {
  autoAtlasThreePitchForSpan,
  buildAtlasThreeCameraRig,
  buildAtlasThreeFogBand,
  clampAtlasThreePitch,
  computeVisibleGroundSpanWu,
  dampAtlasThreeView,
  defaultAtlasThreePitch,
  formatAtlasTruthfulScaleHud,
  interpolateAtlasThreeView,
  projectWorldPointWithRig,
  solveAnchoredCameraFocus,
  unprojectNdcToPlaneWithRig,
  type AtlasThreeCameraMode,
  type AtlasThreeCameraRig,
  type AtlasThreeCameraView,
  type AtlasThreeWorldPoint3,
} from './atlas-three-camera';

export {
  ATLAS_THREE_SURFACES,
  AtlasThreeGeoBuilder,
  atlasThreeFloorSurface,
  buildAtlasScatterGeometry,
  buildAtlasThreeScenePlan,
  scatterKindHasTierGeometry,
  type AtlasThreeAoDisc,
  type AtlasThreeLook,
  type AtlasThreeScatterBatch,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
  type AtlasThreeSurfaceSpec,
} from './atlas-three-scene';

export {
  createAtlasThreeFogOverlay,
  emitAtlasThreeDoorLeaf,
  emitAtlasThreeTokens,
  tokenSurfaceKeyForKind,
  type AtlasThreeFogOverlayHandle,
  type EmitAtlasThreeDoorLeafInput,
  type EmitAtlasThreeTokensOptions,
} from './atlas-three-play-objects';

export {
  emitAtlasPrefabGeometry,
  type EmitAtlasPrefabOptions,
} from './atlas-three-prefabs';

export {
  AtlasThreeMultiMapGraph,
  applyLocalCutoutFilter,
  applyWorldTransformToGroup,
  computeMacroOverlayTargetOpacity,
  computeMacroWaterTargetOpacity,
  type AtlasThreeGroupOpacitySnapshot,
  type AtlasThreeMapGroupNode,
  type AtlasThreeMultiMapStats,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap';

export {
  AtlasThreeWorldTerrain,
  buildTerrainChunkGeometry,
  type AtlasThreeWorldTerrainStats,
} from './atlas-three-world-terrain';

export {
  AtlasThreeTerrainTileCache,
  type AtlasThreeTileCacheEntryInput,
  type AtlasThreeTileCacheStats,
} from './atlas-three-tile-cache';

export {
  bindAtlasUnifiedInput,
  classifyUnifiedWheelGesture,
  normalizeWheelDelta,
  safariGestureScaleToZoomDelta,
  type AtlasUnifiedInputCallbacks,
  type NormalizedWheelInput,
  type SafariGestureEventLike,
  type UnifiedWheelAction,
} from './atlas-unified-input';

export {
  AtlasThreeRainSystem,
  type AtlasThreeRainStats,
} from './atlas-three-atmosphere';

export {
  ATLAS_CONTACT_AO_MAX_SPAN,
  AtlasThreePostFx,
  isPostFxEnabledForPreset,
  resolveAtlasContactAoParams,
} from './atlas-three-postfx';

export {
  ATLAS_NAHZ_PARTICLE_MAX_SPAN,
  AtlasThreeNahzoomFx,
  resolveNahzoomParticleBudget,
  resolveStormCloudVisibility,
  type AtlasThreeNahzoomFxSyncParams,
  type AtlasThreeNahzoomParticleKind,
} from './atlas-three-nahzoom-fx';

export {
  ATLAS_FLAG_MAX_SPAN,
  ATLAS_SEAM_MAX_SPAN,
  AtlasThreeLandmarkFx,
  resolveLandmarkFxState,
  type AtlasThreeLandmarkFxSyncParams,
} from './atlas-three-landmark-fx';

export {
  AtlasThreeTerrainBrushOverlay,
  type AtlasThreeTerrainBrushSpec,
} from './atlas-three-terrain-brush';

export {
  AtlasThreeRoadSplinePreview,
  buildCommittedSplineRoadExtrasGroup,
  disposeCommittedSplineRoadExtrasGroup,
  type AtlasThreeRoadSplinePreviewSpec,
} from './atlas-three-road-spline-preview';

export {
  AtlasThreeRuntime,
  type AtlasThreeLightingMode,
  type AtlasThreeProjectedPin,
  type AtlasThreeRuntimeConfig,
  type AtlasThreeStyleMode,
} from './atlas-three-runtime';

export {
  AtlasThreeTerraConaLayer,
  type AtlasThreeTerraConaStats,
  type TerraConaBuildingPickHit,
} from './atlas-three-terra-cona';

export {
  AtlasThreeCityBlueprintLayer,
  type AtlasThreeCityBlueprintStats,
} from './atlas-three-city-blueprint-layer';

export {
  buildCityBlueprintDetailGroup,
  disposeBlueprintObjectGroup,
} from './atlas-three-city-blueprint-meshes';

export {
  AtlasThreeCitySceneRuntime,
  type City3dCameraPreset,
  type City3dProjectedPin,
  type City3dRuntimeOptions,
  type City3dRuntimeStats,
} from './atlas-three-city-scene-runtime';

export {
  ATLAS_CC0_PBR_KINDS,
  AtlasThreePbrMapCache,
  type AtlasCc0PbrKind,
  type AtlasCc0PbrMaps,
} from './atlas-three-pbr-maps';

export {
  ATLAS_PBR_KINDS,
  AtlasPbrTextureLibrary,
  type AtlasPbrKind,
  type AtlasPbrTextureSet,
} from './pbr-textures';

export {
  AtlasThreeMaterialKit,
  type AtlasProceduralThreeTextureSet,
  type AtlasThreeCategoryVariantInput,
  type AtlasThreeMaterialCloneRegistry,
  type AtlasThreeMaterialKitOptions,
  type AtlasThreeMaterialKitStats,
  type AtlasThreeSurfaceDescriptor,
  type AtlasThreeSurfaceMaterialInput,
} from './atlas-three-material-kit';

export {
  AtlasThreeReferenceImageLayer,
  type AtlasThreeReferenceImageSyncInput,
} from './atlas-three-reference-image';
