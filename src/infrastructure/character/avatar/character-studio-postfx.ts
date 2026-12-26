/**
 * character-studio-postfx — Selective HDR Emissive Bloom post-processing (#1429 #11).
 * Location: src/infrastructure/character/avatar/character-studio-postfx.ts
 *
 * Uses Three.js EffectComposer + RenderPass + UnrealBloomPass + OutputPass (PR #1457 pattern):
 * single ACES Filmic tone mapping + sRGB conversion in OutputPass (zero double-gamma).
 * Automatically bypassed on software WebGL renderers (SwiftShader/llvmpipe),
 * `prefers-reduced-motion`, explicit disable, tiny viewports, or composer errors.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import type { LookPostFxApplyOutcome, LookPostFxController } from '../../look/look-runtime-types';

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|lavapipe|softpipe|mesa offscreen|software|microsoft basic render/i;

const BLOOM_TUNING: Record<
  AvatarLightingModeId,
  { strength: number; radius: number; threshold: number }
> = {
  cyberpunk_neon: { strength: 0.42, radius: 0.36, threshold: 0.94 },
  tavern: { strength: 0.28, radius: 0.34, threshold: 0.98 },
  daylight: { strength: 0.18, radius: 0.30, threshold: 1.02 },
};

export function detectSoftwareWebGlRenderer(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const unmasked = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
      if (SOFTWARE_RENDERER_RE.test(unmasked)) return true;
    }
    const raw = String(gl.getParameter(gl.RENDERER) ?? '');
    return SOFTWARE_RENDERER_RE.test(raw);
  } catch {
    return true;
  }
}

export class CharacterStudioPostFx implements LookPostFxController {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;
  private readonly softwareRenderer: boolean;
  private explicitEnabled = true;
  private prefersReducedMotion = false;
  private contextLost = false;
  private active = false;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    softwareOverride?: boolean,
  ) {
    this.softwareRenderer =
      typeof softwareOverride === 'boolean'
        ? softwareOverride
        : detectSoftwareWebGlRenderer(renderer);
  }

  isSoftwareBypassed(): boolean {
    return this.softwareRenderer;
  }

  isEnabled(): boolean {
    return this.active && !this.contextLost && !this.disposed && this.composer !== null;
  }

  setEnabled(enabled: boolean): LookPostFxApplyOutcome {
    return this.setExplicitEnabled(enabled);
  }

  setExplicitEnabled(enabled: boolean): LookPostFxApplyOutcome {
    this.explicitEnabled = enabled;
    if (!enabled) {
      this.active = false;
      return { status: 'applied', noticeDe: null };
    }
    if (this.disposed) {
      this.active = false;
      return { status: 'partial', noticeDe: 'PostFX-Pipeline bereits freigegeben.' };
    }
    if (this.contextLost) {
      this.active = false;
      return { status: 'partial', noticeDe: 'PostFX wartet auf WebGL-Kontextwiederherstellung.' };
    }
    if (this.softwareRenderer) {
      this.active = false;
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom auf Software-WebGL (SwiftShader/Low-Perf) umgangen.',
      };
    }
    if (this.prefersReducedMotion) {
      this.active = false;
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom wegen reduzierter Bewegung deaktiviert.',
      };
    }
    return { status: 'applied', noticeDe: null };
  }

  private ensureComposer(camera: THREE.Camera, w: number, h: number): boolean {
    if (this.disposed || this.contextLost) return false;
    const safeW = Math.floor(w);
    const safeH = Math.floor(h);
    if (safeW < 8 || safeH < 8) return false;
    const dpr = Math.min(Math.max(1, this.renderer.getPixelRatio()), 2);
    if (!this.composer) {
      try {
        // Logical dimensions here; composer.setPixelRatio(dpr) scales RT + passes once (no double-DPR).
        const rt = new THREE.WebGLRenderTarget(safeW, safeH, {
          type: THREE.HalfFloatType,
          samples: 0,
        });
        this.composer = new EffectComposer(this.renderer, rt);
        this.renderPass = new RenderPass(this.scene, camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(Math.max(8, Math.floor(safeW * 0.5)), Math.max(8, Math.floor(safeH * 0.5))),
          BLOOM_TUNING.daylight.strength,
          BLOOM_TUNING.daylight.radius,
          BLOOM_TUNING.daylight.threshold,
        );
        this.outputPass = new OutputPass();
        this.composer.addPass(this.renderPass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(this.outputPass);
        this.composer.setPixelRatio(dpr);
        this.width = safeW;
        this.height = safeH;
        this.pixelRatio = dpr;
        return true;
      } catch {
        this.disposeComposer();
        return false;
      }
    }
    if (this.renderPass) this.renderPass.camera = camera;
    if (this.width !== safeW || this.height !== safeH || this.pixelRatio !== dpr) {
      this.width = safeW;
      this.height = safeH;
      this.pixelRatio = dpr;
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(safeW, safeH);
    }
    return true;
  }

  sync(params: {
    readonly camera: THREE.Camera;
    readonly mode: AvatarLightingModeId;
    readonly prefersReducedMotion: boolean;
    readonly width: number;
    readonly height: number;
  }): void {
    this.prefersReducedMotion = params.prefersReducedMotion;
    const shouldEnable =
      !this.disposed &&
      !this.contextLost &&
      !this.softwareRenderer &&
      !params.prefersReducedMotion &&
      this.explicitEnabled;
    if (!shouldEnable) {
      this.active = false;
      return;
    }
    if (!this.ensureComposer(params.camera, params.width, params.height) || !this.bloomPass) {
      this.active = false;
      return;
    }
    const tuning = BLOOM_TUNING[params.mode];
    this.bloomPass.strength = tuning.strength;
    this.bloomPass.radius = tuning.radius;
    this.bloomPass.threshold = tuning.threshold;
    this.active = true;
  }

  render(): boolean {
    if (!this.active || this.contextLost || this.disposed || !this.composer) return false;
    this.composer.render();
    return true;
  }

  private disposeComposer(): void {
    if (this.bloomPass) {
      (this.bloomPass as UnrealBloomPass & { materialHighPassFilter?: THREE.Material })
        .materialHighPassFilter?.dispose();
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.outputPass) {
      this.outputPass.dispose();
      this.outputPass = null;
    }
    if (this.renderPass) {
      this.renderPass.dispose?.();
      this.renderPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.width = 0;
    this.height = 0;
    this.pixelRatio = 1;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.active = false;
    this.disposeComposer();
  }

  handleContextRestored(): void {
    this.contextLost = false;
  }

  dispose(): void {
    this.disposed = true;
    this.active = false;
    this.disposeComposer();
  }
}
