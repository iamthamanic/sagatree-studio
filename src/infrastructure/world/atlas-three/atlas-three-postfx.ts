/**
 * atlas-three-postfx — Selective Emissive Bloom & Nahzoom GTAO Contact-AO adapter (#1429 #4, #11).
 * Location: src/infrastructure/world/atlas-three/atlas-three-postfx.ts
 *
 * Delegates EffectComposer + RenderPass + optional High-tier Nahzoom GTAOPass +
 * UnrealBloomPass + OutputPass to Solavis Engine (`SolavisPostFxPipeline`) with
 * `preserveRendererInfo: true`.
 */
import type * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  SolavisPostFxPipeline,
  type SolavisBloomParams,
  type SolavisContactAoParams,
  type SolavisQualityTier,
} from '../../solavis-engine';
import { resolveAtlasColorGradingParams } from './atlas-three-csm-clouds';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export const ATLAS_CONTACT_AO_MAX_SPAN = 260;

export function isPostFxEnabledForPreset(presetId: AtlasGraphicsPresetId): boolean {
  return presetId === 'high' || presetId === 'balanced';
}

export function resolveAtlasContactAoParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
}): SolavisContactAoParams {
  if (
    params.presetId !== 'high' ||
    params.indoor ||
    params.political ||
    params.topDown ||
    !Number.isFinite(params.viewSpan) ||
    params.viewSpan > ATLAS_CONTACT_AO_MAX_SPAN
  ) {
    return { enabled: false, blendIntensity: 0, radius: 1.6 };
  }
  const t = Math.max(0, Math.min(1, (ATLAS_CONTACT_AO_MAX_SPAN - params.viewSpan) / 140));
  return {
    enabled: true,
    blendIntensity: 0.24 + t * 0.34,
    radius: 1.2 + (1 - t) * 1.4,
    halfRes: true,
  };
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
    return { strength: 0.52, radius: 0.42, threshold: 0.86 };
  }
  if (params.lightingMode === 'evening') {
    return { strength: 0.34, radius: 0.42, threshold: 0.91 };
  }
  return {
    strength: params.presetId === 'high' ? 0.14 : 0.10,
    radius: 0.40,
    threshold: 0.97,
  };
}

function mapQualityTier(presetId: AtlasGraphicsPresetId): SolavisQualityTier {
  if (presetId === 'lite') return 'lite';
  if (presetId === 'balanced') return 'balanced';
  return 'high';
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

  isContactAoEnabled(): boolean {
    return this.pipeline.isContactAoActive();
  }

  sync(params: {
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
    readonly camera: THREE.Camera;
    readonly width: number;
    readonly height: number;
  }): void {
    const enabled = isPostFxEnabledForPreset(params.presetId) && !params.political;
    const contactAo = resolveAtlasContactAoParams({
      presetId: params.presetId,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown ?? false,
      viewSpan: params.viewSpan ?? 1200,
    });
    const colorGrading = resolveAtlasColorGradingParams({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown ?? false,
      viewSpan: params.viewSpan,
      pitchRad: params.pitchRad,
      reducedMotion: params.reducedMotion,
      weather: params.weather,
      fog: params.fog,
    });
    this.pipeline.sync({
      enabled,
      camera: params.camera,
      width: params.width,
      height: params.height,
      bloom: resolveAtlasBloomParams(params),
      contactAo,
      colorGrading,
      qualityTier: mapQualityTier(params.presetId),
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
