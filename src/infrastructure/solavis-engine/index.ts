/**
 * solavis-engine — Public barrel for the shared SagaTree Web 3D engine core (`#1461`).
 * Location: src/infrastructure/solavis-engine/index.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 * External callers must consume Solavis Engine exclusively through this barrel.
 */
export {
  SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY,
  SOLAVIS_QUALITY_PROFILES,
  detectMobileDeviceSignals,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  getSolavisQualityProfile,
  isMobileOrLowMemoryDevice,
  readSolavisQualityPreference,
  resolveSolavisQualityTier,
  writeSolavisQualityPreference,
  type MobileDeviceSignals,
  type SolavisQualityPreference,
  type SolavisQualityProfile,
  type SolavisQualityTier,
} from './quality';

export {
  SolavisEngine,
  createSolavisRenderer,
  stepSolavisClampedDelta,
  type SolavisEngineConfig,
} from './engine';

export {
  SolavisSceneIblCache,
  computeSolavisGroundBounceColor,
  createSolavisEquirectangularEnvMap,
  createSolavisEquirectangularEnvTarget,
  createSolavisGroundBounceEnvMap,
  createSolavisGroundBounceEnvTarget,
  createSolavisHdriIblController,
  createSolavisNeutralStudioIbl,
  type SolavisGroundBounceOptions,
  type SolavisHdriIblController,
  type SolavisNeutralStudioIblHandle,
  type SolavisTimeOfDay,
} from './ibl';

export {
  SolavisPostFxPipeline,
  resolveSolavisPostFxSamples,
  type SolavisBloomParams,
  type SolavisContactAoParams,
  type SolavisPostFxOptions,
} from './postfx';

export {
  DEFAULT_SOLAVIS_COLOR_GRADING,
  SOLAVIS_COLOR_GRADING_SHADER,
  createSolavisColorGradingPass,
  createSolavisFxaaPass,
  disposeSolavisShaderPass,
  updateSolavisColorGradingPass,
  updateSolavisFxaaResolution,
  type SolavisColorGradingParams,
} from './postfx-grading';

export {
  SolavisDynamicResolutionController,
  type SolavisDynamicResolutionOptions,
  type SolavisDynamicResolutionSnapshot,
} from './dynamic-resolution';

export {
  SOLAVIS_SHADOW_PRESETS,
  SolavisCsmController,
  applySolavisSoftShadowPreset,
  updateSolavisFollowShadowFrustum,
  type SolavisCsmMode,
  type SolavisCsmOptions,
  type SolavisSoftShadowPreset,
} from './shadows';

export {
  SolavisCloudShadowController,
  createSolavisCloudShadowTexture,
  type SolavisCloudShadowParams,
  type SolavisCloudShadowTextureOptions,
  type SolavisCloudShadowUniforms,
} from './cloud-shadows';

export {
  SolavisOctahedralImpostorBuilder,
  computeSolavisOctahedralGridDirections,
  createSolavisImpostorInstancedMesh,
  createSolavisImpostorMaterial,
  decodeSolavisHemiOctahedron,
  encodeSolavisHemiOctahedron,
  updateSolavisImpostorMaterial,
  type SolavisImpostorInstancedResult,
  type SolavisImpostorMaterialOptions,
  type SolavisOctahedralImpostorAtlas,
  type SolavisOctahedralImpostorBakeOptions,
} from './impostor';

export {
  createSolavisHairMaterial,
  disposeSolavisHairMaterial,
  getSolavisHairMaterialHandle,
  updateSolavisHairMaterial,
  upgradeObject3DHairMaterials,
  type SolavisHairAlphaMode,
  type SolavisHairMaterialHandle,
  type SolavisHairMaterialParams,
  type SolavisHairRootPolarity,
  type SolavisHairShaderUniforms,
  type SolavisHairSlot,
  type SolavisHairSoftToonOptions,
  type SolavisHairSourceMaps,
} from './hair-material';

export {
  SOLAVIS_SOFT_TOON_CACHE_KEY,
  SOLAVIS_SOFT_TOON_MOOD_PRESETS,
  SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS,
  applySolavisSoftToonShading,
  disposeSolavisSoftToonShading,
  getSolavisSoftToonHandle,
  updateSolavisSoftToonShading,
  type SolavisSoftToonHandle,
  type SolavisSoftToonLightingMood,
  type SolavisSoftToonMode,
  type SolavisSoftToonMoodPreset,
  type SolavisSoftToonOptions,
  type SolavisSoftToonSurfaceDefaults,
  type SolavisSoftToonSurfaceKind,
  type SolavisSoftToonUniforms,
  type SolavisSoftToonUpdatePatch,
} from './soft-toon';

export {
  SolavisSilhouetteOutlineController,
  isSolavisOutlineExcludedMesh,
  type SolavisOutlineOptions,
  type SolavisOutlineStats,
} from './outline';

export {
  SolavisTextureCache,
  applySolavisTextureBudget,
  captureSolavisMaterialSnapshots,
  disposeSolavisObject3DGpuResources,
  enforceSolavisTextureMaxSize,
  estimateSolavisTextureBytes,
  normalizeSolavisImportedMaterials,
  restoreSolavisMaterialSnapshots,
  type SolavisMaterialSnapshot,
  type SolavisTextureBudgetReport,
  type SolavisTextureCacheOptions,
  type SolavisTextureDownscaler,
  type SolavisTextureImageLike,
} from './pbr';

export {
  SOLAVIS_ACOUSTIC_PRESETS,
  SOLAVIS_AUDIO_LAYER_BUDGET,
  dbToLinearGain,
  generateSolavisImpulseResponse,
  generateSolavisProceduralBuffer,
  resolveSolavisDuckingGain,
  resolveSolavisOcclusionCutoffHz,
  type SolavisAcousticPreset,
  type SolavisAcousticPresetId,
  type SolavisAudioBufferFactory,
  type SolavisAudioBufferLike,
  type SolavisProceduralSoundId,
} from './audio-presets';

export {
  SolavisAudio,
  type SolavisAudioConfig,
  type SolavisAudioContextLike,
  type SolavisAudioLayerRole,
  type SolavisAudioLayerSpec,
  type SolavisAudioNodeLike,
  type SolavisAudioParamLike,
  type SolavisAudioSnapshot,
  type SolavisBufferSourceNodeLike,
  type SolavisConvolverNodeLike,
  type SolavisFilterNodeLike,
  type SolavisGainNodeLike,
  type SolavisPannerNodeLike,
} from './audio';

export {
  SOLAVIS_MOOD_DEFAULT_CROSSFADE_MS,
  SOLAVIS_MOOD_IDS,
  SOLAVIS_MOOD_MAX_CROSSFADE_MS,
  SOLAVIS_MOOD_PRESETS,
  SolavisMoodController,
  getSolavisMoodPreset,
  interpolateSolavisMoodPresets,
  isSolavisMoodId,
  lerpSolavisHexColor,
  type SolavisMoodAudioTarget,
  type SolavisMoodFogTarget,
  type SolavisMoodFrame,
  type SolavisMoodIblTarget,
  type SolavisMoodId,
  type SolavisMoodLightingTarget,
  type SolavisMoodPostFxTarget,
  type SolavisMoodPreset,
  type SolavisMoodThreeTargets,
} from './moods';

export {
  SOLAVIS_CAMERA_PRESET_IDS,
  SOLAVIS_CAMERA_PRESETS,
  SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS,
  SOLAVIS_DIRECTOR_MAX_TRANSITION_MS,
  SolavisDirector,
  computeSolavisCameraPose,
  getSolavisCameraPreset,
  isSolavisCameraPresetId,
  mapDirectorCueToCameraPreset,
  type SolavisCameraPreset,
  type SolavisCameraPresetId,
  type SolavisDirectorDecision,
  type SolavisDirectorDecisionReason,
  type SolavisDirectorPose,
  type SolavisDirectorRequest,
  type SolavisDirectorShot,
} from './director';

export {
  SOLAVIS_REVEAL_LEVEL_LABELS_DE,
  SOLAVIS_STAGE_MAX_PRIMARY_FOCUS,
  SOLAVIS_STAGE_MAX_REVEAL_MS,
  SOLAVIS_STAGE_MAX_SECONDARY_FOCUS,
  SOLAVIS_STAGE_SCHEMA_VERSION,
  SolavisStage,
  normalizeFocusBudget,
  normalizeSolavisRevealDurationMs,
  normalizeSolavisRevealLevel,
  projectSolavisStageForAudience,
  readSolavisProgramState,
  resolveSolavisFogOpacity,
  serializeSolavisProgramState,
  type SolavisFocusBudget,
  type SolavisRevealLevel,
  type SolavisStageAudience,
  type SolavisStageEntity,
  type SolavisStageInput,
  type SolavisStageSnapshot,
  type SolavisStageVisibility,
} from './stage';

export {
  SolavisActorRigController,
  SolavisAudioLipSyncController,
  SolavisSocialGazeController,
  resolveSolavisSecondaryMotionEnabled,
  solveSolavisTwoBoneIk,
  type SolavisActorFrame,
  type SolavisActorKind,
  type SolavisActorTickInput,
  type SolavisEulerAngles,
  type SolavisGazeOutput,
  type SolavisGazeTarget,
  type SolavisTwoBoneIkInput,
  type SolavisTwoBoneIkOutput,
  type SolavisVec3,
  type SolavisVrmLike,
} from './actors';

export {
  SOLAVIS_CHARACTER_LOD_CONFIG,
  SOLAVIS_CHARACTER_LOD_POLICIES,
  SolavisCharacterLodManager,
  computeSolavisActorCameraMetrics,
  resolveSolavisCharacterLod,
  type SolavisActorCameraMetrics,
  type SolavisCameraLike,
  type SolavisCharacterLodAssignment,
  type SolavisCharacterLodActorInput,
  type SolavisCharacterLodCameraActorInput,
  type SolavisCharacterLodPolicy,
  type SolavisCharacterLodTier,
  type SolavisCharacterLodTierConfig,
} from './character-lod';

export {
  SolavisFrameTelemetry,
  type SolavisFrameTelemetrySnapshot,
  type SolavisRendererInfoLike,
} from './telemetry';

export {
  SOLAVIS_VFX_CAPACITY_BY_QUALITY,
  SOLAVIS_VFX_MAX_ACTIVE_EVENTS,
  SolavisVfxPool,
  mapSagaTreeCoreOutcomeToVfx,
  type SolavisCoreOutcomeEvent,
  type SolavisFractureHook,
  type SolavisFractureHookEvent,
  type SolavisVfxKind,
  type SolavisVfxPoolSnapshot,
  type SolavisVfxSpawnSpec,
} from './vfx-pool';

export {
  buildSolavisShrubsMesh,
  buildSolavisWorldRoadsGroup,
  disposeSolavisWorldRoadsGroup,
  type SolavisBridgePlacementInput,
  type SolavisFarmlandPatchInput,
  type SolavisFarmlandStyle,
  type SolavisRoadSegmentInput,
  type SolavisRoadTier,
  type SolavisShrubScatterInput,
  type SolavisShrubVariant,
  type SolavisWorldRoadsGroupInput,
} from './world-roads';

export {
  SOLAVIS_WORLD_IMPOSTOR_CAPS,
  SolavisWorldImpostorForest,
  type SolavisImpostorTreeSample,
  type SolavisImpostorUniforms,
  type SolavisWorldImpostorStats,
} from './world-impostor-forest';

export {
  SOLAVIS_FOCUS_RUG_CAPS,
  SOLAVIS_FOCUS_RUG_MAX_SPAN,
  SolavisWorldFocusRug,
  type SolavisFocusRugPointSample,
  type SolavisFocusRugStats,
  type SolavisFocusRugSyncInput,
} from './world-focus-rug';

export {
  computeSolavisWorldAerialPerspective,
  type SolavisAerialPerspectiveInput,
  type SolavisAerialPerspectiveResult,
} from './world-atmosphere';

export {
  DEFAULT_SOLAVIS_TERRAIN_SCREE_CONFIG,
  buildSolavisTerrainScreeGlsl,
  type SolavisTerrainScreeConfig,
} from './world-terrain-scree';

export {
  SolavisCanvasMaskCache,
  type SolavisMaskCompositeLayer,
} from './canvas-mask-compositor';

export {
  SOLAVIS_BODY_MASK_REGION_BITS,
  SolavisBodyHideMaskController,
  decodeSolavisBodyHideMaskBitset,
  parseSolavisBodyHideMask,
  type SolavisBodyHideMaskPayload,
  type SolavisBodyMaskRegion,
  type SolavisUnderwearHideZones,
} from './body-hide-mask';

export {
  SolavisHeroFaceController,
  parseSolavisHeroFaceDelta,
  type SolavisHeroFaceDeltaPayload,
} from './hero-face-transfer';

export {
  SolavisRoadSplinePreview,
  buildSolavisCommittedSplineRoadsGroup,
  disposeSolavisCommittedSplineRoadsGroup,
  type SolavisAlleyTreeAssets,
  type SolavisCommittedSplineRoadInput,
  type SolavisRoadBridgeSpan,
  type SolavisRoadGuideLine,
  type SolavisRoadSplinePreviewSpec,
  type SolavisRoadVergeKind,
} from './world-road-spline-preview';

export {
  SolavisZonePropPreview,
  buildSolavisCommittedStreetPropsGroup,
  disposeSolavisCommittedStreetPropsGroup,
  type SolavisCommittedStreetPropInput,
  type SolavisPropTreeAssets,
  type SolavisStreetPropKind,
  type SolavisZonePreviewLot,
  type SolavisZonePropPreviewSpec,
} from './world-zone-prop-preview';

export {
  DEFAULT_SOLAVIS_TERRAIN_CONTOUR_CONFIG,
  buildSolavisTerrainContourGlsl,
  type SolavisTerrainContourConfig,
} from './world-terrain-contours';

export {
  markSolavisTerrainGeometryUpdated,
  patchSolavisHeightTexRChannelInPlace,
  updateSolavisTerrainSkirtsInPlace,
  type SolavisTerrainBoundsXZ,
  type SolavisTerrainSkirtVertexMeta,
} from './world-terrain-live-sculpt';

export {
  applySolavisShowcaseMaterials,
  disposeSolavisShowcaseMaterialResources,
  restoreSolavisShowcaseMaterials,
  type SolavisShowcaseMaterialOptions,
  type SolavisShowcaseSurfaceKind,
} from './showcase-materials';

export {
  SOLAVIS_CITY_GROUND_FRAGMENT_DECL_GLSL,
  SOLAVIS_CITY_GROUND_VERTEX_ASSIGN_GLSL,
  SOLAVIS_CITY_GROUND_VERTEX_DECL_GLSL,
  buildSolavisCityGroundFragmentGlsl,
  buildSolavisCityWaterDepthGlsl,
} from './world-city-surface-shader';

export {
  SOLAVIS_THIRD_PERSON_AVATAR_URLS,
  SolavisThirdPersonActor,
  type SolavisThirdPersonAvatarId,
} from './world-third-person-actor';

export {
  SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS,
  SolavisClothCapsuleRig,
  computeCapsulePenetrationDepth,
  projectPointOutsideCapsule,
  type SolavisClothCapsule,
  type SolavisClothCapsuleId,
  type SolavisClothCapsuleRigOptions,
  type SolavisClothCapsuleSpec,
} from './cloth-capsule-colliders';

export {
  DEFAULT_SOLAVIS_CLOTH_CONFIG,
  SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE,
  SolavisHybridClothSolver,
  extractSolavisClothMaxDistanceMask,
  resolveSolavisClothTierMode,
  type SolavisClothConfig,
  type SolavisClothSimulationStats,
  type SolavisClothSolverOptions,
  type SolavisClothSpringBoneManagerLike,
  type SolavisClothStepInput,
  type SolavisClothTierMode,
} from './cloth-xpbd-solver';

export {
  SolavisLayeredGarmentHideMaskController,
  type SolavisGarmentLayerInput,
  type SolavisGarmentLayerSlot,
  type SolavisLayeredGarmentHideStats,
} from './layered-garment-hide-mask';

export {
  SOLAVIS_BBB_COMPILE_BUDGET_MS,
  compileSolavisBbbBuilding,
  disposeSolavisBbbBuilding,
  extractSolavisBbbPieceAsset,
  type SolavisBbbBuildingBlueprintLike,
  type SolavisBbbBuildingRoofLike,
  type SolavisBbbBuildingStoryLike,
  type SolavisBbbCompileOptions,
  type SolavisBbbCompileStats,
  type SolavisBbbCompiledBuilding,
  type SolavisBbbGroupingMode,
  type SolavisBbbPieceAsset,
  type SolavisBbbPieceSubmesh,
  type SolavisBbbPlacedPieceLike,
  type SolavisBbbVec3,
} from './bbb-building-compiler';
