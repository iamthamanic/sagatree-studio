/**
 * postfx — Single EffectComposer / Selective Emissive Bloom owner for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/postfx.ts
 *
 * Uses Three.js EffectComposer + RenderPass + UnrealBloomPass + OutputPass:
 * - Single ACES Filmic tone mapping + sRGB conversion in OutputPass (zero double-gamma).
 * - Single-DPR scaling (`setPixelRatio(dpr)` once, no double-DPR).
 * - Preserves whole-frame `renderer.info` stats when `preserveRendererInfo` is enabled.
 * - Clean bypass when disabled, on software WebGL (optional), context-loss, or dispose.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export interface SolavisBloomParams {
  readonly strength: number;
  readonly radius: number;
  readonly threshold: number;
}

export interface SolavisPostFxOptions {
  readonly preserveRendererInfo?: boolean;
  readonly defaultBloom?: SolavisBloomParams;
}

const DEFAULT_BLOOM: SolavisBloomParams = {
  strength: 0.22,
  radius: 0.36,
  threshold: 0.94,
};

export class SolavisPostFxPipeline {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 0;
  private active = false;
  private contextLost = false;
  private disposed = false;
  private readonly preserveRendererInfo: boolean;
  private readonly defaultBloom: SolavisBloomParams;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    options: SolavisPostFxOptions = {},
  ) {
    this.preserveRendererInfo = options.preserveRendererInfo ?? false;
    this.defaultBloom = options.defaultBloom ?? DEFAULT_BLOOM;
  }

  isActive(): boolean {
    return this.active && !this.contextLost && !this.disposed && this.composer !== null;
  }

  disable(): void {
    this.active = false;
  }

  private ensureComposer(camera: THREE.Camera, w: number, h: number): boolean {
    if (this.disposed || this.contextLost) return false;
    const safeW = Math.floor(w);
    const safeH = Math.floor(h);
    if (safeW < 8 || safeH < 8) return false;
    const dpr = Math.min(Math.max(0.5, this.renderer.getPixelRatio()), 2);
    const bloomW = Math.max(8, Math.floor(safeW * 0.5));
    const bloomH = Math.max(8, Math.floor(safeH * 0.5));

    if (!this.composer) {
      try {
        // Logical dimensions here; setPixelRatio(dpr) scales RT + passes once (no double-DPR).
        const rt = new THREE.WebGLRenderTarget(safeW, safeH, {
          type: THREE.HalfFloatType,
          samples: 0,
        });
        this.composer = new EffectComposer(this.renderer, rt);
        this.renderPass = new RenderPass(this.scene, camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(bloomW, bloomH),
          this.defaultBloom.strength,
          this.defaultBloom.radius,
          this.defaultBloom.threshold,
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
      this.bloomPass?.resolution.set(bloomW, bloomH);
    }
    return true;
  }

  sync(params: {
    readonly enabled: boolean;
    readonly camera: THREE.Camera;
    readonly width: number;
    readonly height: number;
    readonly bloom: SolavisBloomParams;
  }): boolean {
    if (!params.enabled || this.disposed || this.contextLost) {
      this.active = false;
      return false;
    }
    if (!this.ensureComposer(params.camera, params.width, params.height) || !this.bloomPass) {
      this.active = false;
      return false;
    }
    this.bloomPass.strength = params.bloom.strength;
    this.bloomPass.radius = params.bloom.radius;
    this.bloomPass.threshold = params.bloom.threshold;
    this.active = true;
    return true;
  }

  render(): boolean {
    if (!this.active || this.contextLost || this.disposed || !this.composer) return false;
    if (!this.preserveRendererInfo) {
      this.composer.render();
      return true;
    }
    const prevAutoReset = this.renderer.info.autoReset;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    try {
      this.composer.render();
    } finally {
      this.renderer.info.autoReset = prevAutoReset;
    }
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
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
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
