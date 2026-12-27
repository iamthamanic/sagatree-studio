/**
 * solavis-engine — Public barrel for the shared SagaTree Web 3D engine core (`#1461`).
 * Location: src/infrastructure/solavis-engine/index.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 * External callers must consume Solavis Engine exclusively through this barrel.
 */
export {
  SOLAVIS_QUALITY_PROFILES,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  getSolavisQualityProfile,
  resolveSolavisQualityTier,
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
  createSolavisEquirectangularEnvMap,
  createSolavisHdriIblController,
  createSolavisNeutralStudioIbl,
  type SolavisHdriIblController,
  type SolavisNeutralStudioIblHandle,
} from './ibl';

export {
  SolavisPostFxPipeline,
  type SolavisBloomParams,
  type SolavisContactAoParams,
  type SolavisPostFxOptions,
} from './postfx';

export {
  SolavisTextureCache,
  captureSolavisMaterialSnapshots,
  disposeSolavisObject3DGpuResources,
  normalizeSolavisImportedMaterials,
  restoreSolavisMaterialSnapshots,
  type SolavisMaterialSnapshot,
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
