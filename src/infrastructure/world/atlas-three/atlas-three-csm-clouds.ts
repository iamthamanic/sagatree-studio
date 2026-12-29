/**
 * atlas-three-csm-clouds — Solavis-07 CSM shadows, drifting cloud shadows, fantasy-diorama
 * color grading presets & dynamic shadow-casting policy for Atlas (#1498 Slice 1).
 * Location: src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts
 *
 * Imports exclusively from `../../solavis-engine` (Solavis-Only rule).
 * Chaining order: `cloudShadows.patchMaterial(mat)` -> `csm.setupMaterial(mat)`.
 * Note: Cloud shadows patch terrain chunks + `waterMat` only, keeping building/tree sampler counts low.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  SolavisCloudShadowController,
  SolavisCsmController,
  type SolavisColorGradingParams,
  type SolavisQualityTier,
} from '../../solavis-engine';
import {
  applyViewCurvesToColorGrading,
  evaluateAtlasViewCurves,
} from './atlas-three-view-curves';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export type AtlasFantasyLightingPresetId = 'day' | 'golden_hour' | 'morning_mist' | 'moonlight';

export type AtlasFantasyLightingPreset = {
  readonly id: AtlasFantasyLightingPresetId;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly grading: SolavisColorGradingParams;
};

export const ATLAS_FANTASY_LIGHTING_PRESETS: Readonly<
  Record<AtlasFantasyLightingPresetId, AtlasFantasyLightingPreset>
> = {
  day: { id: 'day', labelDe: 'Sonniger Tag', labelEn: 'Sunlit Day', grading: { enabled: true, contrast: 1.07, saturation: 1.12, warmth: 0.08, exposureBias: 0.02, shadowLift: 0.035, tiltShiftStrength: 0 } },
  golden_hour: { id: 'golden_hour', labelDe: 'Goldene Stunde', labelEn: 'Golden Hour', grading: { enabled: true, contrast: 1.08, saturation: 1.16, warmth: 0.18, exposureBias: 0.02, shadowLift: 0.042, tiltShiftStrength: 0 } },
  morning_mist: { id: 'morning_mist', labelDe: 'Morgennebel', labelEn: 'Morning Mist', grading: { enabled: true, contrast: 1.04, saturation: 1.06, warmth: 0.05, exposureBias: 0.03, shadowLift: 0.048, tiltShiftStrength: 0 } },
  moonlight: { id: 'moonlight', labelDe: 'Mondlicht', labelEn: 'Moonlight', grading: { enabled: true, contrast: 1.09, saturation: 1.06, warmth: -0.07, exposureBias: 0, shadowLift: 0.025, tiltShiftStrength: 0 } },
};

export function resolveAtlasColorGradingParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown?: boolean;
  readonly viewSpan?: number;
  readonly pitchRad?: number;
  readonly reducedMotion?: boolean;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly fog?: 'clear' | 'mist' | 'dense';
}): SolavisColorGradingParams {
  if (params.presetId === 'lite' || params.indoor || params.political) {
    return { enabled: false, contrast: 1, saturation: 1, warmth: 0, exposureBias: 0, shadowLift: 0, tiltShiftStrength: 0 };
  }
  let base = ATLAS_FANTASY_LIGHTING_PRESETS.day.grading;
  if (params.lightingMode === 'evening') base = ATLAS_FANTASY_LIGHTING_PRESETS.golden_hour.grading;
  else if (params.lightingMode === 'night') base = ATLAS_FANTASY_LIGHTING_PRESETS.moonlight.grading;
  else if (params.fog === 'mist' || params.fog === 'dense') base = ATLAS_FANTASY_LIGHTING_PRESETS.morning_mist.grading;
  else if (params.weather === 'rain' || params.weather === 'storm') {
    base = { enabled: true, contrast: 1.05, saturation: 0.96, warmth: -0.03, exposureBias: -0.02, shadowLift: 0.04, tiltShiftStrength: 0 };
  }
  if (params.viewSpan === undefined) return base;
  const curves = evaluateAtlasViewCurves({
    presetId: params.presetId,
    viewSpan: params.viewSpan,
    pitchRad: params.pitchRad,
    political: params.political,
    topDown: params.topDown ?? false,
    indoor: params.indoor,
    reducedMotion: params.reducedMotion,
  });
  return applyViewCurvesToColorGrading(base, curves);
}

export type AtlasCloudShadowResolved = {
  readonly enabled: boolean;
  readonly intensity: number;
  readonly zoomFade: number;
  readonly tintHex: string;
};

export function resolveAtlasCloudShadowParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather?: 'clear' | 'rain' | 'storm';
}): AtlasCloudShadowResolved {
  const tintHex =
    params.lightingMode === 'evening'
      ? '#8d7c8a'
      : params.lightingMode === 'night'
        ? '#3b4f6b'
        : '#b8cae0';
  if (
    params.presetId === 'lite' ||
    params.indoor ||
    params.political ||
    params.topDown ||
    !Number.isFinite(params.viewSpan)
  ) {
    return { enabled: false, intensity: 0, zoomFade: 0, tintHex };
  }
  const curves = evaluateAtlasViewCurves({
    presetId: params.presetId,
    viewSpan: params.viewSpan,
    pitchRad: params.pitchRad,
    political: params.political,
    topDown: params.topDown,
    indoor: params.indoor,
  });
  const zoomFade = curves.cloudShadowFade;
  if (zoomFade <= 0.001) {
    return { enabled: false, intensity: 0, zoomFade: 0, tintHex };
  }
  const isStormy = params.weather === 'rain' || params.weather === 'storm';
  let intensity = params.presetId === 'high' ? 0.28 : 0.22;
  if (params.lightingMode === 'night') {
    intensity = params.presetId === 'high' ? 0.18 : 0.14;
  } else if (isStormy) {
    intensity = params.presetId === 'high' ? 0.38 : 0.30;
  }
  return { enabled: true, intensity, zoomFade, tintHex };
}

export type AtlasDynamicShadowPolicy = {
  readonly treeCastShadow: boolean;
  readonly treeShadowBlobsVisible: boolean;
  readonly cityFabricCastShadow: boolean;
  readonly buildingShadowBlobsVisible: boolean;
};

export const ATLAS_TREE_SHADOW_BALANCED_MAX_SPAN = 260;
export const ATLAS_CITY_FABRIC_SHADOW_HIGH_MAX_SPAN = 140;
export const ATLAS_CITY_FABRIC_SHADOW_BALANCED_MAX_SPAN = 85;

export function resolveAtlasDynamicShadowPolicy(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly viewSpan: number;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly softwareWebGl: boolean;
}): AtlasDynamicShadowPolicy {
  const active =
    !params.political && !params.indoor && !params.softwareWebGl && Number.isFinite(params.viewSpan);
  const treeCastShadow =
    active &&
    (params.presetId === 'high' ||
      (params.presetId === 'balanced' && params.viewSpan <= ATLAS_TREE_SHADOW_BALANCED_MAX_SPAN));
  const cityFabricCastShadow =
    active &&
    ((params.presetId === 'high' && params.viewSpan <= ATLAS_CITY_FABRIC_SHADOW_HIGH_MAX_SPAN) ||
      (params.presetId === 'balanced' &&
        params.viewSpan <= ATLAS_CITY_FABRIC_SHADOW_BALANCED_MAX_SPAN));
  return {
    treeCastShadow,
    treeShadowBlobsVisible: !treeCastShadow,
    cityFabricCastShadow,
    buildingShadowBlobsVisible: !cityFabricCastShadow,
  };
}

function mapTier(presetId: AtlasGraphicsPresetId): SolavisQualityTier {
  if (presetId === 'lite') return 'lite';
  if (presetId === 'balanced') return 'balanced';
  return 'high';
}

export type AtlasThreeCsmCloudSyncParams = {
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly shadowHalf: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly sunDir: THREE.Vector3;
  readonly sunColor: THREE.Color;
  readonly sunIntensity: number;
  readonly dtSec: number;
  readonly reducedMotion: boolean;
  readonly softwareWebGl: boolean;
  readonly waterMat?: THREE.ShaderMaterial | null;
};

export class AtlasThreeCsmAndCloudController {
  private readonly cloudShadows: SolavisCloudShadowController;
  private csm: SolavisCsmController | null = null;
  private csmSig = '';
  private lastCameraRef: THREE.Camera | null = null;
  private lastFollowMaxFar = -1;
  private lastProjectionKey = '';
  private patchedCsmMats = new WeakSet<THREE.Material>();
  private patchedCloudMats = new WeakSet<THREE.Material>();
  private readonly followTarget = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private lastCloudActive = false;
  private disposed = false;

  constructor() {
    this.cloudShadows = new SolavisCloudShadowController(
      {
        scale: 0.0014,
        speed: 0.012,
        intensity: 0,
        zoomFade: 0,
        softness: 1.05,
        shadowTint: '#b8cae0',
      },
      { textureOptions: { size: 128, coverage: 0.52, octaves: 4, seed: 1498 } },
    );
  }

  hasActiveCloudShadows(): boolean {
    return !this.disposed && this.lastCloudActive;
  }

  getCsmMode(): 'csm' | 'follow-fallback' | 'none' {
    return this.csm ? this.csm.getMode() : 'none';
  }

  private setCsmLightsEnabled(enabled: boolean): void {
    if (!this.csm) return;
    for (const light of this.csm.getLights()) {
      light.visible = enabled;
      light.castShadow = enabled;
    }
  }

  private ensureCsm(params: AtlasThreeCsmCloudSyncParams): void {
    const tier = mapTier(params.presetId);
    const isPerspective = params.camera instanceof THREE.PerspectiveCamera;
    const cameraChanged = this.lastCameraRef !== params.camera;
    const nextSig = `${tier}:${isPerspective ? 'persp' : 'ortho'}:${params.softwareWebGl ? 'sw' : 'hw'}`;
    if (this.csm && this.csmSig === nextSig && !cameraChanged) return;
    if (this.csm) {
      this.csm.dispose();
      this.csm = null;
      this.patchedCsmMats = new WeakSet();
      this.lastFollowMaxFar = -1;
      this.lastProjectionKey = '';
    }
    this.csmSig = nextSig;
    this.lastCameraRef = params.camera;
    this.rayDir.copy(params.sunDir).negate().normalize();
    const isHigh = tier === 'high';
    const isBalanced = tier === 'balanced';
    // Explicit texel-scaled bias & normalBias prevent acne on far cascades and low evening sun.
    const bias = isHigh ? -0.00075 : isBalanced ? -0.0011 : -0.0010;
    const normalBias = isHigh ? 0.14 : isBalanced ? 0.22 : 0.20;
    const maxFar = isHigh ? 900 : isBalanced ? 650 : Math.max(88, params.shadowHalf * 2.2);
    this.lastFollowMaxFar = maxFar;
    this.csm = new SolavisCsmController({
      camera: params.camera,
      parent: params.scene,
      qualityTier: tier,
      isSoftwareWebGl: params.softwareWebGl,
      lightDirection: this.rayDir,
      lightColor: params.sunColor,
      lightIntensity: params.sunIntensity,
      cascades: isHigh ? 3 : isBalanced ? 2 : 1,
      maxFar,
      shadowMapSize: isHigh ? 2048 : 1024,
      radius: isHigh ? 3 : isBalanced ? 2 : 1.5,
      bias,
      normalBias,
      fade: true,
    });
  }

  sync(params: AtlasThreeCsmCloudSyncParams): {
    readonly ownsSunLight: boolean;
    readonly shadowPolicy: AtlasDynamicShadowPolicy;
  } {
    if (this.disposed) {
      return {
        ownsSunLight: false,
        shadowPolicy: {
          treeCastShadow: false,
          treeShadowBlobsVisible: true,
          cityFabricCastShadow: false,
          buildingShadowBlobsVisible: true,
        },
      };
    }

    // 1) Political mode uses the single legacy sun (0 wasted CSM shadow passes, 0 3x washout).
    if (params.political) {
      this.setCsmLightsEnabled(false);
      this.lastCloudActive = false;
      this.cloudShadows.update(0, { intensity: 0, zoomFade: 0 });
      if (params.waterMat) this.syncWaterCloudUniforms(params.waterMat);
      const shadowPolicy = resolveAtlasDynamicShadowPolicy({
        presetId: params.presetId,
        viewSpan: params.viewSpan,
        political: true,
        indoor: params.indoor,
        softwareWebGl: params.softwareWebGl,
      });
      this.applyDynamicShadowCasting(params.scene, shadowPolicy);
      return { ownsSunLight: false, shadowPolicy };
    }

    // 2) Update CSM / texel-aligned follow-shadow controller
    this.ensureCsm(params);
    const csm = this.csm;
    if (csm) {
      this.setCsmLightsEnabled(true);
      this.rayDir.copy(params.sunDir).negate().normalize();
      csm.setLightDirection(this.rayDir);
      csm.setLightColor(params.sunColor);
      csm.setLightIntensity(params.sunIntensity);
      if (csm.getMode() === 'follow-fallback') {
        const nextMaxFar = Math.max(88, params.shadowHalf * 2.2);
        if (Math.abs(nextMaxFar - this.lastFollowMaxFar) > 2) {
          this.lastFollowMaxFar = nextMaxFar;
          csm.setShadowPreset({ maxFar: nextMaxFar });
        }
      } else if (params.camera instanceof THREE.PerspectiveCamera) {
        const projKey = `${params.camera.aspect.toFixed(3)}:${params.camera.fov.toFixed(1)}:${params.camera.near.toFixed(2)}:${params.camera.far.toFixed(0)}`;
        if (projKey !== this.lastProjectionKey) {
          this.lastProjectionKey = projKey;
          csm.updateFrustums();
        }
      }
      this.followTarget.set(params.focusX, 0, params.focusZ);
      csm.update(this.followTarget);
    }

    // 3) Update animated drifting cloud shadows
    const clouds = resolveAtlasCloudShadowParams({
      presetId: params.presetId,
      indoor: params.indoor,
      political: false,
      topDown: params.topDown,
      viewSpan: params.viewSpan,
      pitchRad: params.pitchRad,
      lightingMode: params.lightingMode,
      weather: params.weather,
    });
    this.lastCloudActive = clouds.enabled && clouds.intensity > 0.001 && clouds.zoomFade > 0.001;
    this.cloudShadows.update(params.reducedMotion || !clouds.enabled ? 0 : params.dtSec, {
      intensity: clouds.intensity,
      zoomFade: clouds.zoomFade,
      shadowTint: clouds.tintHex,
    });
    if (params.waterMat) {
      this.syncWaterCloudUniforms(params.waterMat);
    }

    // 4) Chain cloud shadows -> CSM onto scene MeshStandardMaterials (once per material per generation)
    if (csm) {
      this.patchSceneMaterials(params.scene, csm, params.presetId !== 'lite' && !params.indoor);
    }

    // 5) Toggle real tree & near-zoom city-fabric shadow casting vs 2D contact blobs
    const shadowPolicy = resolveAtlasDynamicShadowPolicy({
      presetId: params.presetId,
      viewSpan: params.viewSpan,
      political: false,
      indoor: params.indoor,
      softwareWebGl: params.softwareWebGl,
    });
    this.applyDynamicShadowCasting(params.scene, shadowPolicy);

    return { ownsSunLight: csm !== null, shadowPolicy };
  }

  syncWaterCloudUniforms(waterMat: THREE.ShaderMaterial): void {
    const u = waterMat.uniforms;
    const cu = this.cloudShadows.uniforms;
    if (u.uCloudShadowMap) u.uCloudShadowMap.value = cu.uCloudShadowMap.value;
    if (u.uHasCloudShadowMap) u.uHasCloudShadowMap.value = cu.uCloudShadowMap.value ? 1.0 : 0.0;
    if (u.uCloudShadowOffset) u.uCloudShadowOffset.value = cu.uCloudShadowOffset.value;
    if (u.uCloudShadowScale) u.uCloudShadowScale.value = cu.uCloudShadowScale.value;
    if (u.uCloudShadowIntensity) u.uCloudShadowIntensity.value = cu.uCloudShadowIntensity.value;
    if (u.uCloudShadowZoomFade) u.uCloudShadowZoomFade.value = cu.uCloudShadowZoomFade.value;
    if (u.uCloudShadowSoftness) u.uCloudShadowSoftness.value = cu.uCloudShadowSoftness.value;
    if (u.uCloudShadowTint) u.uCloudShadowTint.value = cu.uCloudShadowTint.value;
  }

  private patchSingleMaterial(
    mat: THREE.Material,
    isTerrain: boolean,
    csm: SolavisCsmController,
    allowClouds: boolean,
  ): void {
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    if (allowClouds && isTerrain && !this.patchedCloudMats.has(mat)) {
      this.cloudShadows.patchMaterial(mat);
      this.patchedCloudMats.add(mat);
    }
    if (csm.getMode() === 'csm' && !this.patchedCsmMats.has(mat)) {
      csm.setupMaterial(mat);
      this.patchedCsmMats.add(mat);
    }
  }

  private patchSceneMaterials(
    scene: THREE.Scene,
    csm: SolavisCsmController,
    allowClouds: boolean,
  ): void {
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || (!obj.receiveShadow && !obj.castShadow)) return;
      const isTerrain = obj.name.startsWith('atlas3:terrain-chunk:');
      if (Array.isArray(obj.material)) {
        for (const mat of obj.material) this.patchSingleMaterial(mat, isTerrain, csm, allowClouds);
      } else {
        this.patchSingleMaterial(obj.material, isTerrain, csm, allowClouds);
      }
    });
  }

  private applyDynamicShadowCasting(scene: THREE.Scene, policy: AtlasDynamicShadowPolicy): void {
    scene.traverse((obj) => {
      const role = obj.userData?.atlasShadowRole;
      if (!role) return;
      if (role === 'tree' && obj.castShadow !== policy.treeCastShadow) {
        obj.castShadow = policy.treeCastShadow;
      } else if (role === 'tree-shadow-blob' && obj.visible !== policy.treeShadowBlobsVisible) {
        obj.visible = policy.treeShadowBlobsVisible;
      } else if (role === 'city-fabric' && obj.castShadow !== policy.cityFabricCastShadow) {
        obj.castShadow = policy.cityFabricCastShadow;
      } else if (
        role === 'building-shadow-blob' &&
        obj.visible !== policy.buildingShadowBlobsVisible
      ) {
        obj.visible = policy.buildingShadowBlobsVisible;
      }
    });
  }

  handleContextLost(): void {
    this.lastFollowMaxFar = -1;
    this.lastProjectionKey = '';
  }

  handleContextRestored(): void {
    this.cloudShadows.getTexture().needsUpdate = true;
    this.lastFollowMaxFar = -1;
    this.lastProjectionKey = '';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.csm?.dispose();
    this.csm = null;
    this.lastCameraRef = null;
    this.cloudShadows.dispose();
    this.patchedCsmMats = new WeakSet();
    this.patchedCloudMats = new WeakSet();
    this.lastCloudActive = false;
  }
}
