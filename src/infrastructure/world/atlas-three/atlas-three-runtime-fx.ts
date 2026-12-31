/**
 * atlas-three-runtime-fx — Coordinates HDRI IBL, Selective Emissive Bloom, Nahzoom GTAO,
 * Storm Cloud Dome, Local Particles, Animated Banners, HDR Landmark Seams, Mist & Night Lights.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  SolavisAudio,
  SolavisDynamicResolutionController,
  SolavisStage,
  createSolavisGroundBounceEnvTarget,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  type SolavisAcousticPresetId,
  type SolavisAudioSnapshot,
  type SolavisDynamicResolutionSnapshot,
  type SolavisQualityTier,
  type SolavisStageSnapshot,
} from '../../solavis-engine';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import { AtlasThreeCsmAndCloudController } from './atlas-three-csm-clouds';
import { AtlasThreeGrassTufts } from './atlas-three-grass-tufts';
import { createAtlasThreeIblController, type AtlasThreeIblController } from './atlas-three-ibl';
import { AtlasThreeLandmarkFx } from './atlas-three-landmark-fx';
import { AtlasThreeMistLayer } from './atlas-three-mist-layer';
import { AtlasThreeNahzoomFx } from './atlas-three-nahzoom-fx';
import { AtlasThreeNightLightsLayer } from './atlas-three-night-lights';
import { AtlasThreeOctahedralForest } from './atlas-three-octahedral-forest';
import { AtlasThreePostFx } from './atlas-three-postfx';
import {
  INDOOR_LIGHTING,
  OUTDOOR_LIGHTING,
  type AtlasThreeLightingMode,
} from './atlas-three-runtime-shaders';
import {
  AtlasThreeTerraConaWorldFoliage,
  resolveTerraConaGroundBounceTint,
  type MountedForestBubbleState,
} from './atlas-three-terra-cona-world-foliage';
import { evaluateAtlasViewCurves } from './atlas-three-view-curves';
import { AtlasThreeVolcanoLandmark } from './atlas-three-volcano-landmark';

export type AtlasThreeRuntimeFxSyncParams = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly terraConaEnabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly camera: THREE.Camera;
  readonly width: number;
  readonly height: number;
  readonly elapsedSec: number;
  readonly dtSec?: number;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly fogPreset?: 'none' | 'mist' | 'dense';
  readonly viewSpan?: number;
  readonly pitchRad?: number;
  readonly shadowHalf?: number;
  readonly sun?: THREE.DirectionalLight;
  readonly focusX?: number;
  readonly focusZ?: number;
  readonly terrainRevKey?: string;
  readonly sampleGroundY?: (x: number, z: number) => number;
  readonly mountedForestBubble?: MountedForestBubbleState | null;
};

function mapAtlasPresetToSolavisTier(presetId: AtlasGraphicsPresetId): SolavisQualityTier {
  if (presetId === 'lite') return 'lite';
  if (presetId === 'balanced') return 'balanced';
  return 'high';
}

export class AtlasThreeRuntimeFx {
  private ibl: AtlasThreeIblController;
  private readonly postFx: AtlasThreePostFx;
  private readonly mistLayer: AtlasThreeMistLayer;
  private readonly nightLights: AtlasThreeNightLightsLayer;
  private readonly nahzoomFx: AtlasThreeNahzoomFx;
  private readonly landmarkFx: AtlasThreeLandmarkFx;
  private readonly fusaiVolcano: AtlasThreeVolcanoLandmark;
  private readonly worldFoliage: AtlasThreeTerraConaWorldFoliage;
  private readonly octahedralForest: AtlasThreeOctahedralForest;
  private readonly grassTufts: AtlasThreeGrassTufts;
  private readonly dynRes: SolavisDynamicResolutionController;
  private readonly csmClouds: AtlasThreeCsmAndCloudController;
  private readonly onReady: () => void;
  private readonly sunDirScratch = new THREE.Vector3();
  private readonly sunColorScratch = new THREE.Color();
  readonly audio = new SolavisAudio({ muted: true, muteOnHidden: true });
  readonly stage = new SolavisStage({ audio: this.audio });
  private lastAudioIndoor = false;
  private lastAudioWeather: 'clear' | 'rain' | 'storm' = 'clear';
  private lastAudioSignature = '';
  private lastLightingMode: AtlasThreeLightingMode = 'day';
  private lastFocusX = 820;
  private lastFocusZ = 620;
  private readonly softwareWebGlInitial: boolean;
  private softwareWebGl: boolean;
  private dynResWasEnabled = false;
  private prevFrameEligibleForDynRes = false;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly envRig: AtlasThreeEnvironmentRig,
    onReady: () => void,
  ) {
    this.softwareWebGl = detectSoftwareWebGlRenderer(renderer);
    this.softwareWebGlInitial = this.softwareWebGl;
    const daySpec = OUTDOOR_LIGHTING.day;
    const fallbackRT = createSolavisGroundBounceEnvTarget(renderer, {
      skyZenith: daySpec.skyZenith,
      skyHorizon: daySpec.skyHorizon,
      biomeTintHex: '#6e874a',
      timeOfDay: 'day',
      sunDirection: daySpec.sunDir,
    });
    scene.environment = fallbackRT.texture;
    scene.environmentIntensity = 0.76;
    this.ibl = createAtlasThreeIblController(fallbackRT.texture, fallbackRT);
    this.ibl.loadHdri(renderer, scene, onReady);

    this.postFx = new AtlasThreePostFx(renderer, scene);
    this.mistLayer = new AtlasThreeMistLayer();
    this.nightLights = new AtlasThreeNightLightsLayer();
    this.nahzoomFx = new AtlasThreeNahzoomFx();
    this.landmarkFx = new AtlasThreeLandmarkFx();
    this.fusaiVolcano = new AtlasThreeVolcanoLandmark();
    this.onReady = onReady;
    this.worldFoliage = new AtlasThreeTerraConaWorldFoliage();
    this.octahedralForest = new AtlasThreeOctahedralForest();
    this.grassTufts = new AtlasThreeGrassTufts();
    // Start disabled so constructor never overrides an initial `lite` or `indoor` DPR cap.
    this.dynRes = new SolavisDynamicResolutionController(renderer, {
      qualityTier: 'high',
      enabled: false,
      isSoftwareWebGl: this.softwareWebGlInitial,
    });
    this.csmClouds = new AtlasThreeCsmAndCloudController();
    this.mistLayer.group.visible = false;
    this.nightLights.group.visible = false;
    this.nahzoomFx.group.visible = false;
    this.landmarkFx.group.visible = false;
    this.fusaiVolcano.group.visible = false;
    scene.add(
      this.mistLayer.group,
      this.nightLights.group,
      this.nahzoomFx.group,
      this.landmarkFx.group,
      this.fusaiVolcano.group,
      this.octahedralForest.group,
      this.grassTufts.group,
    );
    this.worldFoliage.attachToScene(scene);
  }

  private setPostFxShaderFlag(active: boolean): void {
    const val = active ? 1.0 : 0.0;
    if (this.envRig.skyMat.uniforms.uPostFxActive) {
      this.envRig.skyMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.waterMat.uniforms.uPostFxActive) {
      this.envRig.waterMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.meadowMat.uniforms.uPostFxActive) {
      this.envRig.meadowMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.gridMat.uniforms.uPostFxActive) {
      this.envRig.gridMat.uniforms.uPostFxActive.value = val;
    }
    this.octahedralForest.setPostFxActive(active);
  }

  syncAndRender(params: AtlasThreeRuntimeFxSyncParams): void {
    if (this.disposed) return;
    const isWorldTc = params.terraConaEnabled && params.mapScale === 'world';
    this.lastAudioIndoor = params.indoor;
    this.lastAudioWeather = params.weather ?? 'clear';
    this.audio.setQualityTier(mapAtlasPresetToSolavisTier(params.presetId));
    this.audio.attachCamera(params.camera);
    this.audio.syncListenerFromCamera(params.camera);
    if (!this.audio.getState().muted) {
      this.syncAudioLayers();
    }
    const viewSpan = params.viewSpan ?? 1200;
    const focusX = params.focusX ?? 0;
    const focusZ = params.focusZ ?? 0;
    const weather = params.weather ?? 'clear';
    const reducedMotion = detectPrefersReducedMotion();
    const tier = mapAtlasPresetToSolavisTier(params.presetId);
    const curves = evaluateAtlasViewCurves({
      presetId: params.presetId,
      viewSpan,
      pitchRad: params.pitchRad,
      political: params.political,
      topDown: params.topDown,
      indoor: params.indoor,
      reducedMotion,
    });
    // Keep indoor DPR cap under `applyRuntimeScaleQualityHints` authority (disable dynRes indoors/lite/SW).
    const enableDynRes = params.presetId !== 'lite' && !params.indoor && !this.softwareWebGl;
    this.dynRes.setQualityTier(tier);
    this.dynRes.setEnabled(enableDynRes);
    if (enableDynRes && !this.dynResWasEnabled) {
      this.dynRes.reset();
    }
    this.dynResWasEnabled = enableDynRes;
    this.ibl.syncLightingMode(this.scene, params.lightingMode, params.indoor);
    this.mistLayer.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      topDown: params.topDown,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
      fogPreset: params.fogPreset,
      hazeFade: curves.hazeFade,
      reducedMotion,
    });
    this.nightLights.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
    });
    this.nahzoomFx.sync({
      enabled: isWorldTc && !params.indoor,
      presetId: params.presetId,
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      lightingMode: params.lightingMode,
      weather,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
    });
    this.landmarkFx.sync({
      enabled: isWorldTc && !params.indoor,
      presetId: params.presetId,
      political: params.political,
      indoor: params.indoor,
      lightingMode: params.lightingMode,
      weather,
      viewSpan,
      elapsedSec: params.elapsedSec,
    });
    this.fusaiVolcano.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      indoor: params.indoor,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
      reducedMotion,
    });
    this.lastLightingMode = params.lightingMode;
    this.lastFocusX = focusX;
    this.lastFocusZ = focusZ;
    // Sync grass tufts before worldFoliage so legacy Focus Rug never builds on the same frame.
    const grassTier: SolavisQualityTier = this.softwareWebGl && tier === 'high' ? 'balanced' : tier;
    const grassCount = this.grassTufts.sync({
      enabled: isWorldTc && !params.indoor && params.presetId !== 'lite',
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      qualityTier: grassTier,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
      terrainRevKey: params.terrainRevKey,
      sampleGroundY: params.sampleGroundY,
    });
    this.worldFoliage.setExternalGrassOverride(grassCount > 0);
    this.worldFoliage.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      qualityTier: tier,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
      terrainRevKey: params.terrainRevKey,
      sampleGroundY: params.sampleGroundY,
      mountedForestBubble: params.mountedForestBubble,
    });
    const spec = params.indoor
      ? INDOOR_LIGHTING
      : (OUTDOOR_LIGHTING[params.lightingMode] ?? OUTDOOR_LIGHTING.day);
    this.sunDirScratch.set(spec.sunDir[0], spec.sunDir[1], spec.sunDir[2]).normalize();
    if (params.sun) this.sunColorScratch.copy(params.sun.color);
    else this.sunColorScratch.set(spec.sunColor);
    const sunIntensity = params.sun && params.sun.intensity > 0 ? params.sun.intensity : spec.sunIntensity;
    const csmRes = this.csmClouds.sync({
      scene: this.scene,
      camera: params.camera,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      weather,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown,
      viewSpan,
      pitchRad: params.pitchRad,
      shadowHalf: params.shadowHalf ?? Math.max(80, viewSpan * 0.8),
      focusX,
      focusZ,
      sunDir: this.sunDirScratch,
      sunColor: this.sunColorScratch,
      sunIntensity,
      dtSec: params.dtSec ?? 0.016,
      reducedMotion,
      softwareWebGl: this.softwareWebGl,
      waterMat: this.envRig.waterMat,
    });
    if (params.sun) {
      // `visible = false` excludes legacy sun from WebGLLights without clobbering `sun.intensity`.
      params.sun.visible = !csmRes.ownsSunLight;
      params.sun.castShadow = !csmRes.ownsSunLight;
    }
    this.postFx.sync({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown,
      viewSpan,
      pitchRad: params.pitchRad,
      reducedMotion,
      weather,
      fog: params.fogPreset === 'mist' || params.fogPreset === 'dense' ? params.fogPreset : 'clear',
      camera: params.camera,
      width: params.width,
      height: params.height,
    });
    const usePostFx = this.postFx.isEnabled();
    this.setPostFxShaderFlag(usePostFx);
    const octActive = this.octahedralForest.sync({
      renderer: this.renderer,
      enabled: isWorldTc && !params.indoor && params.presetId !== 'lite',
      political: params.political,
      indoor: params.indoor,
      qualityTier: tier,
      samples: this.worldFoliage.getCachedImpostorSamples(),
      terrainRevKey: params.terrainRevKey ?? '',
      elapsedSec: params.elapsedSec,
      sunDirection: [this.sunDirScratch.x, this.sunDirScratch.y, this.sunDirScratch.z],
      sunColor: this.sunColorScratch,
      sunIntensity: Math.min(2.4, sunIntensity * 0.65),
      fogColor: spec.skyHorizon,
      fogDensity: curves.hazeFade * 0.00055,
      opacity: curves.impostorOpacity,
      postFxActive: usePostFx,
      bubble: params.mountedForestBubble ?? null,
      onReady: this.onReady,
    });
    this.worldFoliage.setExternalImpostorOverride(octActive);
    if (usePostFx) {
      this.renderPostFxWithSharpOverlays(params.camera, params.topDown);
      return;
    }
    this.setPostFxShaderFlag(false);
    this.renderer.render(this.scene, params.camera);
  }

  /**
   * Dedicated Post-PostFX overlay pass: keeps unoccluded gizmos/brushes and top-down tactical
   * grid unblurred & untinted while preserving depth occlusion in oblique 3D views.
   */
  private renderPostFxWithSharpOverlays(camera: THREE.Camera, topDown: boolean): void {
    const overlayNodes: THREE.Object3D[] = [];
    const addDepthFreeLeaves = (root: THREE.Object3D): void => {
      if (!root.visible) return;
      root.traverse((node) => {
        if (!node.visible) return;
        const mat = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        const isDepthFree = Array.isArray(mat)
          ? mat.every((m) => m.depthTest === false)
          : mat.depthTest === false;
        if (isDepthFree) overlayNodes.push(node);
      });
    };
    const gridInOverlayPass = topDown && this.envRig.gridMesh.visible;
    if (gridInOverlayPass) overlayNodes.push(this.envRig.gridMesh);
    addDepthFreeLeaves(this.envRig.terrainBrush.group);
    addDepthFreeLeaves(this.envRig.roadSplinePreview.group);
    addDepthFreeLeaves(this.envRig.zonePropPreview.group);
    addDepthFreeLeaves(this.envRig.gizmoGroup);
    for (const child of this.scene.children) {
      if (child.visible && child.userData?.atlasPostFxOverlay === true) {
        child.traverse((node) => overlayNodes.push(node));
      }
    }
    if (overlayNodes.length === 0) {
      if (!this.postFx.render()) {
        this.setPostFxShaderFlag(false);
        this.renderer.render(this.scene, camera);
      }
      return;
    }
    const savedMasks: Array<{ readonly obj: THREE.Object3D; readonly mask: number }> = [];
    const savedCamMask = camera.layers.mask;
    const savedAutoClear = this.renderer.autoClear;
    const savedInfoAutoReset = this.renderer.info.autoReset;
    const savedBackground = this.scene.background;
    const prevGridPostFx = this.envRig.gridMat.uniforms.uPostFxActive?.value ?? 0;
    try {
      for (const node of overlayNodes) {
        savedMasks.push({ obj: node, mask: node.layers.mask });
        node.layers.set(1);
      }
      camera.layers.set(0);
      const rendered = this.postFx.render();
      if (!rendered) {
        this.setPostFxShaderFlag(false);
        camera.layers.mask = savedCamMask;
        for (const e of savedMasks) e.obj.layers.mask = e.mask;
        this.renderer.render(this.scene, camera);
        return;
      }
      if (gridInOverlayPass && this.envRig.gridMat.uniforms.uPostFxActive) {
        this.envRig.gridMat.uniforms.uPostFxActive.value = 0.0;
      }
      this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;
      // Suppress color-background clearing during layer-1 overlay render so PostFX output stays intact.
      this.scene.background = null;
      this.renderer.clearDepth();
      camera.layers.set(1);
      this.renderer.render(this.scene, camera);
    } finally {
      this.scene.background = savedBackground;
      if (this.envRig.gridMat.uniforms.uPostFxActive) {
        this.envRig.gridMat.uniforms.uPostFxActive.value = prevGridPostFx;
      }
      for (const e of savedMasks) e.obj.layers.mask = e.mask;
      camera.layers.mask = savedCamMask;
      this.renderer.autoClear = savedAutoClear;
      this.renderer.info.autoReset = savedInfoAutoReset;
    }
  }

  noteNonFullRateFrame(): void {
    this.prevFrameEligibleForDynRes = false;
  }

  recordFrameTime(frameTimeMs: number, nowMs: number, eligible = true): boolean {
    if (this.disposed) return false;
    if (!eligible) {
      this.prevFrameEligibleForDynRes = false;
      return false;
    }
    const canSample = this.prevFrameEligibleForDynRes;
    this.prevFrameEligibleForDynRes = true;
    return canSample ? this.dynRes.recordFrame(frameTimeMs, nowMs) : false;
  }

  getDynamicResolutionSnapshot(): SolavisDynamicResolutionSnapshot {
    return this.dynRes.getSnapshot();
  }

  private syncAudioLayers(): void {
    if (this.disposed) return;
    const sig = `${this.lastAudioIndoor ? 'in' : 'out'}:${this.lastAudioWeather}`;
    if (sig === this.lastAudioSignature) return;
    this.lastAudioSignature = sig;
    const preset: SolavisAcousticPresetId = this.lastAudioIndoor ? 'wood_tavern' : 'open_sky';
    this.audio.setAcousticPreset(preset);
    this.audio.setBaseAmbience(
      this.lastAudioIndoor
        ? { id: 'atlas-base-hearth', sound: 'tavern_hearth', volume: 0.35 }
        : { id: 'atlas-base-wind', sound: 'wind', volume: 0.28 },
    );
    if (this.lastAudioWeather === 'rain') {
      this.audio.setEnvironmentalLayer({ id: 'atlas-rain', sound: 'rain', volume: 0.42 });
      this.audio.removeEnvironmentalLayer('atlas-storm-wind');
    } else if (this.lastAudioWeather === 'storm') {
      this.audio.setEnvironmentalLayer({ id: 'atlas-rain', sound: 'rain', volume: 0.65 });
      this.audio.setEnvironmentalLayer({ id: 'atlas-storm-wind', sound: 'wind', volume: 0.52 });
    } else {
      this.audio.removeEnvironmentalLayer('atlas-rain');
      this.audio.removeEnvironmentalLayer('atlas-storm-wind');
    }
  }

  setAudioMuted(muted: boolean): void {
    if (this.disposed) return;
    this.audio.setMuted(muted);
    if (!muted) {
      this.lastAudioSignature = '';
      this.syncAudioLayers();
    }
  }

  setAudioMasterVolume(volume: number): void {
    if (this.disposed) return;
    this.audio.setMasterVolume(volume);
  }

  getAudioState(): SolavisAudioSnapshot {
    return this.audio.getState();
  }

  applySolavisStage(stage: SolavisStageSnapshot, camera?: THREE.Camera | null): void {
    if (this.disposed) return;
    const prefersReducedMotion = detectPrefersReducedMotion();
    this.stage.setEntities(stage.entities);
    this.stage.setFocusSubjects(stage.focus);
    this.stage.setRevealLevel(stage.revealLevel, {
      durationMs: stage.revealTransitionMs,
      prefersReducedMotion,
    });
    this.stage.setMood(stage.moodId, {
      durationMs: 0,
      prefersReducedMotion: true,
      syncAudio: !this.audio.getState().muted,
    });
    const decision = this.stage.director.requestShot({
      presetId: stage.cameraPresetId,
      manual: true,
      prefersReducedMotion: true,
    });
    this.stage.takePreviewToProgram();
    this.stage.moods.applyToThreeScene({
      scene: this.scene,
      renderer: this.renderer,
    });
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = decision.shot.pose.fovDeg;
      camera.updateProjectionMatrix();
    }
  }

  hasActiveAnimatedFoliage(): boolean {
    return (
      !this.disposed &&
      !this.softwareWebGl &&
      (this.worldFoliage.hasActiveWindAnimation() ||
        this.octahedralForest.hasActiveWindAnimation() ||
        this.grassTufts.hasActiveWindAnimation())
    );
  }

  isSoftwareWebGl(): boolean {
    return this.softwareWebGl;
  }

  hasActiveAmbientAnimation(params: {
    readonly presetId: AtlasGraphicsPresetId;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly topDown?: boolean;
    readonly weather?: 'clear' | 'rain' | 'storm';
  }): boolean {
    if (this.disposed || this.softwareWebGl || params.presetId === 'lite') return false;
    if (params.political || detectPrefersReducedMotion()) return false;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    const hasWater = !params.indoor && !params.topDown && this.envRig.infiniteOcean.visible;
    const hasParticles = !params.indoor && (params.weather === 'rain' || params.weather === 'storm');
    return (
      hasWater ||
      hasParticles ||
      this.worldFoliage.hasActiveWindAnimation() ||
      this.octahedralForest.hasActiveWindAnimation() ||
      this.grassTufts.hasActiveWindAnimation() ||
      this.csmClouds.hasActiveCloudShadows()
    );
  }

  handleContextLost(): void {
    this.postFx.handleContextLost();
    this.nahzoomFx.handleContextLost();
    this.worldFoliage.handleContextLost();
    this.octahedralForest.handleContextLost();
    this.grassTufts.handleContextLost();
    this.csmClouds.handleContextLost();
    this.prevFrameEligibleForDynRes = false;
  }

  handleContextRestored(onReady: () => void): void {
    if (this.disposed) return;
    this.softwareWebGl = detectSoftwareWebGlRenderer(this.renderer);
    this.postFx.handleContextRestored();
    this.worldFoliage.handleContextRestored();
    this.octahedralForest.handleContextRestored();
    this.grassTufts.handleContextRestored();
    this.csmClouds.handleContextRestored();
    this.ibl.dispose(this.scene);
    try {
      const modeSpec = OUTDOOR_LIGHTING[this.lastLightingMode] ?? OUTDOOR_LIGHTING.day;
      const bounceTint = resolveTerraConaGroundBounceTint(this.lastFocusX, this.lastFocusZ);
      const fallbackRT = createSolavisGroundBounceEnvTarget(this.renderer, {
        skyZenith: modeSpec.skyZenith,
        skyHorizon: modeSpec.skyHorizon,
        biomeTintHex: bounceTint,
        timeOfDay: this.lastLightingMode,
        sunDirection: modeSpec.sunDir,
      });
      this.scene.environment = fallbackRT.texture;
      this.ibl = createAtlasThreeIblController(fallbackRT.texture, fallbackRT);
      this.ibl.loadHdri(this.renderer, this.scene, onReady);
    } catch {
      this.scene.environment = null;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.audio.dispose();
    this.dynRes.dispose();
    this.csmClouds.dispose();
    this.postFx.dispose();
    this.scene.remove(
      this.mistLayer.group,
      this.nightLights.group,
      this.nahzoomFx.group,
      this.landmarkFx.group,
      this.fusaiVolcano.group,
      this.octahedralForest.group,
      this.grassTufts.group,
    );
    this.octahedralForest.dispose();
    this.grassTufts.dispose();
    this.worldFoliage.detachFromScene(this.scene);
    this.worldFoliage.dispose();
    this.mistLayer.dispose();
    this.nightLights.dispose();
    this.nahzoomFx.dispose();
    this.landmarkFx.dispose();
    this.fusaiVolcano.dispose();
    this.ibl.dispose(this.scene);
  }
}
