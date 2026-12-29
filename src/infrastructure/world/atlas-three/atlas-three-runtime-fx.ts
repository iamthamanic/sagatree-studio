/**
 * atlas-three-runtime-fx — Coordinates HDRI IBL, Selective Emissive Bloom, Nahzoom GTAO,
 * Storm Cloud Dome, Local Particles, Animated Banners, HDR Landmark Seams, Mist & Night Lights.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  SolavisAudio,
  SolavisStage,
  createSolavisGroundBounceEnvTarget,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  type SolavisAcousticPresetId,
  type SolavisAudioSnapshot,
  type SolavisQualityTier,
  type SolavisStageSnapshot,
} from '../../solavis-engine';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import { createAtlasThreeIblController, type AtlasThreeIblController } from './atlas-three-ibl';
import { AtlasThreeLandmarkFx } from './atlas-three-landmark-fx';
import { AtlasThreeMistLayer } from './atlas-three-mist-layer';
import { AtlasThreeNahzoomFx } from './atlas-three-nahzoom-fx';
import { AtlasThreeNightLightsLayer } from './atlas-three-night-lights';
import { AtlasThreePostFx } from './atlas-three-postfx';
import {
  OUTDOOR_LIGHTING,
  type AtlasThreeLightingMode,
} from './atlas-three-runtime-shaders';
import {
  AtlasThreeTerraConaWorldFoliage,
  resolveTerraConaGroundBounceTint,
  type MountedForestBubbleState,
} from './atlas-three-terra-cona-world-foliage';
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
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly viewSpan?: number;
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
  readonly audio = new SolavisAudio({ muted: true, muteOnHidden: true });
  readonly stage = new SolavisStage({ audio: this.audio });
  private lastAudioIndoor = false;
  private lastAudioWeather: 'clear' | 'rain' | 'storm' = 'clear';
  private lastAudioSignature = '';
  private lastLightingMode: AtlasThreeLightingMode = 'day';
  private lastFocusX = 820;
  private lastFocusZ = 620;
  private readonly softwareWebGl: boolean;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly envRig: AtlasThreeEnvironmentRig,
    onReady: () => void,
  ) {
    this.softwareWebGl = detectSoftwareWebGlRenderer(renderer);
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
    this.worldFoliage = new AtlasThreeTerraConaWorldFoliage();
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
    this.ibl.syncLightingMode(this.scene, params.lightingMode, params.indoor);
    this.mistLayer.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      topDown: params.topDown,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
    });
    this.nightLights.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
    });
    const viewSpan = params.viewSpan ?? 1200;
    const focusX = params.focusX ?? 0;
    const focusZ = params.focusZ ?? 0;
    const weather = params.weather ?? 'clear';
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
      reducedMotion: detectPrefersReducedMotion(),
    });
    this.lastLightingMode = params.lightingMode;
    this.lastFocusX = focusX;
    this.lastFocusZ = focusZ;
    this.worldFoliage.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      qualityTier: mapAtlasPresetToSolavisTier(params.presetId),
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
      terrainRevKey: params.terrainRevKey,
      sampleGroundY: params.sampleGroundY,
      mountedForestBubble: params.mountedForestBubble,
    });
    this.postFx.sync({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown,
      viewSpan,
      camera: params.camera,
      width: params.width,
      height: params.height,
    });
    const usePostFx = this.postFx.isEnabled();
    this.setPostFxShaderFlag(usePostFx);
    if (usePostFx && this.postFx.render()) {
      return;
    }
    this.setPostFxShaderFlag(false);
    this.renderer.render(this.scene, params.camera);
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
    return !this.disposed && !this.softwareWebGl && this.worldFoliage.hasActiveWindAnimation();
  }

  handleContextLost(): void {
    this.postFx.handleContextLost();
    this.nahzoomFx.handleContextLost();
    this.worldFoliage.handleContextLost();
  }

  handleContextRestored(onReady: () => void): void {
    if (this.disposed) return;
    this.postFx.handleContextRestored();
    this.worldFoliage.handleContextRestored();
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
    this.postFx.dispose();
    this.scene.remove(
      this.mistLayer.group,
      this.nightLights.group,
      this.nahzoomFx.group,
      this.landmarkFx.group,
      this.fusaiVolcano.group,
    );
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
