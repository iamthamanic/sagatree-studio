/**
 * atlas-three-runtime-fx — Coordinates HDRI IBL, Selective Emissive Bloom, Ground Mist & Night Lights.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import { createAtlasThreeIblController, type AtlasThreeIblController } from './atlas-three-ibl';
import { AtlasThreeMistLayer } from './atlas-three-mist-layer';
import { AtlasThreeNightLightsLayer } from './atlas-three-night-lights';
import { AtlasThreePostFx } from './atlas-three-postfx';
import {
  createProceduralWarmEnvMap,
  type AtlasThreeLightingMode,
} from './atlas-three-runtime-shaders';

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
};

export class AtlasThreeRuntimeFx {
  private ibl: AtlasThreeIblController;
  private readonly postFx: AtlasThreePostFx;
  private readonly mistLayer: AtlasThreeMistLayer;
  private readonly nightLights: AtlasThreeNightLightsLayer;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly envRig: AtlasThreeEnvironmentRig,
    onReady: () => void,
  ) {
    const fallback = createProceduralWarmEnvMap(renderer);
    scene.environment = fallback;
    scene.environmentIntensity = 1.05;
    this.ibl = createAtlasThreeIblController(fallback);
    this.ibl.loadHdri(renderer, scene, onReady);

    this.postFx = new AtlasThreePostFx(renderer, scene);
    this.mistLayer = new AtlasThreeMistLayer();
    this.nightLights = new AtlasThreeNightLightsLayer();
    this.mistLayer.group.visible = false;
    this.nightLights.group.visible = false;
    scene.add(this.mistLayer.group, this.nightLights.group);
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
    this.postFx.sync({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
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

  handleContextLost(): void {
    this.postFx.handleContextLost();
  }

  handleContextRestored(onReady: () => void): void {
    if (this.disposed) return;
    this.postFx.handleContextRestored();
    this.ibl.dispose(this.scene);
    const fallback = createProceduralWarmEnvMap(this.renderer);
    this.scene.environment = fallback;
    this.ibl = createAtlasThreeIblController(fallback);
    this.ibl.loadHdri(this.renderer, this.scene, onReady);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.postFx.dispose();
    this.scene.remove(this.mistLayer.group, this.nightLights.group);
    this.mistLayer.dispose();
    this.nightLights.dispose();
    this.ibl.dispose(this.scene);
  }
}
