/**
 * atlas-three-postfx — Selective Emissive Bloom post-processing pipeline (#1429 #11).
 * Location: src/infrastructure/world/atlas-three/atlas-three-postfx.ts
 *
 * Uses Three.js EffectComposer + RenderPass + UnrealBloomPass + OutputPass on `high`
 * and `balanced` quality tiers; completely bypassed on `lite` (`Sparsam`) so low-end
 * GPUs render straight through `renderer.render(scene, camera)` with zero overhead.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export function isPostFxEnabledForPreset(presetId: AtlasGraphicsPresetId): boolean {
  return presetId === 'high' || presetId === 'balanced';
}

export class AtlasThreePostFx {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 0;
  private enabled = false;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
  ) {}

  isEnabled(): boolean {
    return this.enabled && !this.disposed && this.composer !== null;
  }

  private ensureComposer(camera: THREE.Camera, w: number, h: number): void {
    if (this.disposed) return;
    const safeW = Math.max(8, Math.floor(w));
    const safeH = Math.max(8, Math.floor(h));
    const dpr = Math.min(Math.max(0.5, this.renderer.getPixelRatio()), 2);
    const bloomW = Math.max(8, Math.floor(safeW * dpr * 0.5));
    const bloomH = Math.max(8, Math.floor(safeH * dpr * 0.5));
    if (!this.composer) {
      try {
        const rt = new THREE.WebGLRenderTarget(
          Math.max(8, Math.floor(safeW * dpr)),
          Math.max(8, Math.floor(safeH * dpr)),
          { type: THREE.HalfFloatType, samples: 0 },
        );
        this.composer = new EffectComposer(this.renderer, rt);
        this.composer.setPixelRatio(dpr);
        this.composer.setSize(safeW, safeH);
        this.renderPass = new RenderPass(this.scene, camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(bloomW, bloomH),
          0.24,
          0.42,
          0.94,
        );
        this.outputPass = new OutputPass();
        this.composer.addPass(this.renderPass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(this.outputPass);
        this.width = safeW;
        this.height = safeH;
        this.pixelRatio = dpr;
      } catch {
        this.disposeComposer();
      }
      return;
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
    const shouldEnable =
      isPostFxEnabledForPreset(params.presetId) && !params.political && !this.disposed;
    this.enabled = shouldEnable;
    if (!shouldEnable) return;
    this.ensureComposer(params.camera, params.width, params.height);
    if (!this.bloomPass) {
      this.enabled = false;
      return;
    }
    if (params.indoor) {
      this.bloomPass.strength = 0.28;
      this.bloomPass.threshold = 0.90;
    } else if (params.lightingMode === 'night') {
      this.bloomPass.strength = 0.56;
      this.bloomPass.threshold = 0.86;
    } else if (params.lightingMode === 'evening') {
      this.bloomPass.strength = 0.38;
      this.bloomPass.threshold = 0.90;
    } else {
      this.bloomPass.strength = params.presetId === 'high' ? 0.20 : 0.14;
      this.bloomPass.threshold = 0.96;
    }
  }

  render(): boolean {
    if (!this.enabled || this.disposed || !this.composer) return false;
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
    this.pixelRatio = 0;
  }

  handleContextLost(): void {
    this.disposeComposer();
  }

  dispose(): void {
    this.disposed = true;
    this.enabled = false;
    this.disposeComposer();
  }
}
