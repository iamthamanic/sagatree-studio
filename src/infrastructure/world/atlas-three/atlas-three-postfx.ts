/**
 * atlas-three-postfx — Selective Emissive Bloom post-processing adapter (#1429 #11).
 * Location: src/infrastructure/world/atlas-three/atlas-three-postfx.ts
 *
 * Delegates EffectComposer + RenderPass + UnrealBloomPass + OutputPass to
 * Solavis Engine (`SolavisPostFxPipeline`) with `preserveRendererInfo: true`.
 */
import type * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import { SolavisPostFxPipeline, type SolavisBloomParams } from '../../solavis-engine';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export function isPostFxEnabledForPreset(presetId: AtlasGraphicsPresetId): boolean {
  return presetId === 'high' || presetId === 'balanced';
}

function resolveAtlasBloomParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly indoor: boolean;
}): SolavisBloomParams {
  if (params.indoor) {
    return { strength: 0.28, radius: 0.42, threshold: 0.90 };
  }
  if (params.lightingMode === 'night') {
    return { strength: 0.56, radius: 0.42, threshold: 0.86 };
  }
  if (params.lightingMode === 'evening') {
    return { strength: 0.38, radius: 0.42, threshold: 0.90 };
  }
  return {
    strength: params.presetId === 'high' ? 0.20 : 0.14,
    radius: 0.42,
    threshold: 0.96,
  };
}

export class AtlasThreePostFx {
  private readonly pipeline: SolavisPostFxPipeline;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.pipeline = new SolavisPostFxPipeline(renderer, scene, {
      preserveRendererInfo: true,
      defaultBloom: { strength: 0.24, radius: 0.42, threshold: 0.94 },
    });
  }

  isEnabled(): boolean {
    return this.pipeline.isActive();
  }

  sync(params: {
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly indoor: boolean;
    readonly political: boolean;
    readonly camera: THREE.Camera;
    readonly width: number;
    readonly height: number;
  }): void {
    const enabled = isPostFxEnabledForPreset(params.presetId) && !params.political;
    this.pipeline.sync({
      enabled,
      camera: params.camera,
      width: params.width,
      height: params.height,
      bloom: resolveAtlasBloomParams(params),
    });
  }

  render(): boolean {
    return this.pipeline.render();
  }

  handleContextLost(): void {
    this.pipeline.handleContextLost();
  }

  handleContextRestored(): void {
    this.pipeline.handleContextRestored();
  }

  dispose(): void {
    this.pipeline.dispose();
  }
}
