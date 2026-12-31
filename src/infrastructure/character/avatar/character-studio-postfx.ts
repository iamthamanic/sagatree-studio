/**
 * character-studio-postfx — Selective HDR Emissive Bloom adapter (#1429 #11).
 * Location: src/infrastructure/character/avatar/character-studio-postfx.ts
 *
 * Delegates EffectComposer + RenderPass + UnrealBloomPass + OutputPass and software
 * WebGL detection to Solavis Engine (`../../solavis-engine`).
 */
import type * as THREE from 'three';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import type { LookPostFxApplyOutcome, LookPostFxController } from '../../look/look-runtime-types';
import {
  SolavisPostFxPipeline,
  detectSoftwareWebGlRenderer,
  type SolavisBloomParams,
} from '../../solavis-engine';

export { detectSoftwareWebGlRenderer };

const BLOOM_TUNING: Record<AvatarLightingModeId, SolavisBloomParams> = {
  cyberpunk_neon: { strength: 0.34, radius: 0.34, threshold: 1.02 },
  tavern: { strength: 0.22, radius: 0.30, threshold: 1.05 },
  daylight: { strength: 0.16, radius: 0.26, threshold: 1.05 },
};

export class CharacterStudioPostFx implements LookPostFxController {
  private readonly pipeline: SolavisPostFxPipeline;
  private readonly softwareRenderer: boolean;
  private explicitEnabled = true;
  private prefersReducedMotion = false;
  private contextLost = false;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    softwareOverride?: boolean,
  ) {
    this.softwareRenderer =
      typeof softwareOverride === 'boolean'
        ? softwareOverride
        : detectSoftwareWebGlRenderer(renderer);
    this.pipeline = new SolavisPostFxPipeline(renderer, scene, {
      defaultBloom: BLOOM_TUNING.daylight,
      preserveRendererInfo: true,
      selectiveEmissiveOnly: true,
    });
  }

  getActiveSamples(): number {
    return this.pipeline.getActiveSamples();
  }

  isSoftwareBypassed(): boolean {
    return this.softwareRenderer;
  }

  isEnabled(): boolean {
    return this.pipeline.isActive();
  }

  setEnabled(enabled: boolean): LookPostFxApplyOutcome {
    return this.setExplicitEnabled(enabled);
  }

  setExplicitEnabled(enabled: boolean): LookPostFxApplyOutcome {
    this.explicitEnabled = enabled;
    if (!enabled) {
      this.pipeline.disable();
      return { status: 'applied', noticeDe: null };
    }
    if (this.disposed) {
      return { status: 'partial', noticeDe: 'PostFX-Pipeline bereits freigegeben.' };
    }
    if (this.contextLost) {
      return { status: 'partial', noticeDe: 'PostFX wartet auf WebGL-Kontextwiederherstellung.' };
    }
    if (this.softwareRenderer) {
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom auf Software-WebGL (SwiftShader/Low-Perf) umgangen.',
      };
    }
    if (this.prefersReducedMotion) {
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom wegen reduzierter Bewegung deaktiviert.',
      };
    }
    return { status: 'applied', noticeDe: null };
  }

  sync(params: {
    readonly camera: THREE.Camera;
    readonly mode: AvatarLightingModeId;
    readonly prefersReducedMotion: boolean;
    readonly qualityAllowsPostFx?: boolean;
    readonly width: number;
    readonly height: number;
  }): void {
    this.prefersReducedMotion = params.prefersReducedMotion;
    const enabled =
      !this.disposed &&
      !this.contextLost &&
      !this.softwareRenderer &&
      !params.prefersReducedMotion &&
      params.qualityAllowsPostFx !== false &&
      this.explicitEnabled;
    this.pipeline.sync({
      enabled,
      camera: params.camera,
      width: params.width,
      height: params.height,
      bloom: BLOOM_TUNING[params.mode],
    });
  }

  render(): boolean {
    return this.pipeline.render();
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.pipeline.handleContextLost();
  }

  handleContextRestored(): void {
    this.contextLost = false;
    this.pipeline.handleContextRestored();
  }

  dispose(): void {
    this.disposed = true;
    this.pipeline.dispose();
  }
}
