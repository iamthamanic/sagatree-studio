/**
 * postfx — Single EffectComposer / Selective Emissive Bloom owner for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/postfx.ts
 *
 * Uses Three.js EffectComposer + RenderPass + UnrealBloomPass + OutputPass:
 * - Single ACES Filmic tone mapping + sRGB conversion in OutputPass (zero double-gamma).
 * - Rounded integer physical dimensions (`setPixelRatio(1)` on composer) to avoid
 *   unclamped-DPR double-resize bursts and fractional multisampled renderbuffers.
 * - WebGL2 MSAA (`min(4, MAX_SAMPLES, RGBA16F supported)`) for `high`/`balanced`,
 *   `0` on `lite`, WebGL1, software WebGL, missing `EXT_color_buffer_float`, or
 *   `OculusBrowser` (`invalidateFramebuffer` wipes MSAA readBuffer before bloom).
 * - Runtime MSAA fallback checks `gl.getError()` and runs before disabling GTAO.
 * - Preserves whole-frame `renderer.info` stats when `preserveRendererInfo` is enabled.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  SolavisEmissiveBloomBuffer,
  createSolavisAdditiveBloomPass,
  hasActiveHdrEmissive,
} from './postfx-emissive-bloom';
import {
  createSolavisColorGradingPass,
  createSolavisFxaaPass,
  disposeSolavisShaderPass,
  updateSolavisColorGradingPass,
  updateSolavisFxaaResolution,
  type SolavisColorGradingParams,
} from './postfx-grading';
import { detectSoftwareWebGlRenderer, type SolavisQualityTier } from './quality';

interface WebGL2SamplesContext {
  readonly MAX_SAMPLES?: number;
  readonly RENDERBUFFER?: number;
  readonly RGBA16F?: number;
  readonly SAMPLES?: number;
  readonly NO_ERROR?: number;
  getParameter?: (pname: number) => unknown;
  getExtension?: (name: string) => unknown;
  getInternalformatParameter?: (target: number, internalformat: number, pname: number) => unknown;
  getError?: () => number;
}

export interface SolavisBloomParams {
  readonly strength: number;
  readonly radius: number;
  readonly threshold: number;
}

export interface SolavisContactAoParams {
  readonly enabled: boolean;
  readonly blendIntensity: number;
  readonly radius: number;
  readonly halfRes?: boolean;
}

export interface SolavisPostFxOptions {
  readonly preserveRendererInfo?: boolean;
  readonly defaultBloom?: SolavisBloomParams;
  readonly qualityTier?: SolavisQualityTier;
  /** When true, only active HDR emissive (>1.0) materials bloom; specular hair/skin/metal never blooms. */
  readonly selectiveEmissiveOnly?: boolean;
}

const DEFAULT_BLOOM: SolavisBloomParams = {
  strength: 0.22,
  radius: 0.36,
  threshold: 0.94,
};

const MAX_POSTFX_MSAA_SAMPLES = 4;

function isOculusBrowser(): boolean {
  return typeof navigator !== 'undefined' && /OculusBrowser/i.test(navigator.userAgent);
}

/**
 * Resolve safe multisample count for the PostFX `HalfFloatType` render target.
 * Uses `min(4, MAX_SAMPLES)` on WebGL2 with `EXT_color_buffer_float` (and clamps
 * to `getInternalformatParameter(RGBA16F, SAMPLES)` when supported) for `high`/`balanced`.
 * Returns `0` for `lite`, WebGL1, software WebGL, `OculusBrowser`, or missing/lost contexts.
 */
export function resolveSolavisPostFxSamples(
  renderer: THREE.WebGLRenderer,
  qualityTier: SolavisQualityTier,
  isSoftwareWebGl?: boolean,
): number {
  const software =
    typeof isSoftwareWebGl === 'boolean' ? isSoftwareWebGl : detectSoftwareWebGlRenderer(renderer);
  if (qualityTier === 'lite' || software || isOculusBrowser()) return 0;
  try {
    const caps = renderer.capabilities as
      | { readonly isWebGL2?: boolean; readonly maxSamples?: number }
      | undefined;
    if (!caps?.isWebGL2) return 0;
    const gl = renderer.getContext() as WebGL2SamplesContext | null | undefined;
    if (!gl) return 0;

    // `RGBA16F` multisample renderbuffers require EXT_color_buffer_float in WebGL2.
    if (typeof gl.getExtension === 'function' && !gl.getExtension('EXT_color_buffer_float')) {
      return 0;
    }

    let maxSamples = 0;
    if (typeof gl.MAX_SAMPLES === 'number' && typeof gl.getParameter === 'function') {
      const raw = gl.getParameter(gl.MAX_SAMPLES);
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        maxSamples = Math.floor(raw);
      }
    }
    if (
      maxSamples <= 0 &&
      typeof caps.maxSamples === 'number' &&
      Number.isFinite(caps.maxSamples) &&
      caps.maxSamples > 0
    ) {
      maxSamples = Math.floor(caps.maxSamples);
    }
    if (maxSamples <= 0) return 0;

    const target = Math.min(MAX_POSTFX_MSAA_SAMPLES, maxSamples);

    if (
      typeof gl.getInternalformatParameter === 'function' &&
      typeof gl.RENDERBUFFER === 'number' &&
      typeof gl.RGBA16F === 'number' &&
      typeof gl.SAMPLES === 'number'
    ) {
      const supported = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
      if (supported && typeof (supported as ArrayLike<number>).length === 'number') {
        const list = supported as ArrayLike<number>;
        let best = 0;
        for (let i = 0; i < list.length; i += 1) {
          const s = list[i];
          if (typeof s === 'number' && Number.isFinite(s) && s <= target && s > best) {
            best = Math.floor(s);
          }
        }
        return best;
      }
    }
    return target;
  } catch {
    return 0;
  }
}

export class SolavisPostFxPipeline {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradingPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private physWidth = 0;
  private physHeight = 0;
  private pixelRatio = 0;
  private activeSamples = 0;
  private msaaNeedsCheck = false;
  private msaaFailed = false;
  private qualityTier: SolavisQualityTier;
  private lastContactAo: SolavisContactAoParams | undefined;
  private lastColorGrading: SolavisColorGradingParams | undefined;
  private gtaoHalfRes = false;
  private active = false;
  private contextLost = false;
  private disposed = false;
  private gtaoFailed = false;
  private lastGtaoRadius = -1;
  private isSoftwareWebGl: boolean;
  private readonly preserveRendererInfo: boolean;
  private readonly defaultBloom: SolavisBloomParams;
  private readonly selectiveEmissiveOnly: boolean;
  private emissiveBuffer: SolavisEmissiveBloomBuffer | null = null;
  private additiveBloomPass: ShaderPass | null = null;
  private lastBloomParams: SolavisBloomParams = DEFAULT_BLOOM;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    options: SolavisPostFxOptions = {},
  ) {
    this.preserveRendererInfo = options.preserveRendererInfo ?? false;
    this.defaultBloom = options.defaultBloom ?? DEFAULT_BLOOM;
    this.lastBloomParams = this.defaultBloom;
    this.qualityTier = options.qualityTier ?? 'high';
    this.selectiveEmissiveOnly = options.selectiveEmissiveOnly ?? false;
    this.isSoftwareWebGl = detectSoftwareWebGlRenderer(renderer);
  }

  isActive(): boolean {
    return this.active && !this.contextLost && !this.disposed && this.composer !== null;
  }

  isContactAoActive(): boolean {
    return this.isActive() && this.gtaoPass !== null && this.gtaoPass.enabled && !this.gtaoFailed;
  }

  isContactAoHalfRes(): boolean {
    return this.isContactAoActive() && this.gtaoHalfRes;
  }

  isColorGradingActive(): boolean {
    return this.isActive() && this.gradingPass !== null && this.gradingPass.enabled;
  }

  isFxaaFallbackActive(): boolean {
    return this.isActive() && this.fxaaPass !== null && this.fxaaPass.enabled;
  }

  getActiveSamples(): number {
    return this.isActive() ? this.activeSamples : 0;
  }

  disable(): void {
    this.active = false;
    if (this.gtaoPass) this.gtaoPass.enabled = false;
    if (this.gradingPass) this.gradingPass.enabled = false;
    if (this.fxaaPass) this.fxaaPass.enabled = false;
    if (this.additiveBloomPass) this.additiveBloomPass.enabled = false;
  }

  private resolveGtaoDimensions(physW: number, physH: number, halfRes: boolean): [number, number] {
    if (!halfRes) return [physW, physH];
    return [Math.max(8, Math.round(physW * 0.5)), Math.max(8, Math.round(physH * 0.5))];
  }

  private ensureGtaoPass(camera: THREE.Camera, physW: number, physH: number, ao: SolavisContactAoParams): void {
    const canUseGtao =
      ao.enabled &&
      !this.isSoftwareWebGl &&
      !this.gtaoFailed &&
      Boolean((camera as THREE.PerspectiveCamera).isPerspectiveCamera) &&
      this.composer !== null;

    if (!canUseGtao) {
      if (this.gtaoPass) this.gtaoPass.enabled = false;
      return;
    }

    const halfRes = Boolean(ao.halfRes);
    const [gtaoW, gtaoH] = this.resolveGtaoDimensions(physW, physH, halfRes);

    if (!this.gtaoPass && this.composer) {
      let pass: GTAOPass | null = null;
      try {
        pass = new GTAOPass(this.scene, camera, gtaoW, gtaoH);
        pass.output = GTAOPass.OUTPUT.Default;
        pass.blendIntensity = ao.blendIntensity;
        pass.updateGtaoMaterial({
          radius: ao.radius,
          distanceExponent: 1.5,
          thickness: 1.2,
          distanceFallOff: 0.85,
          scale: 1.0,
          samples: 12,
        });
        pass.updatePdMaterial({
          lumaPhi: 8,
          depthPhi: 2,
          normalPhi: 3,
          radius: 3,
          radiusExponent: 2,
          rings: 2,
          samples: 12,
        });
        this.composer.passes.splice(1, 0, pass);
        this.gtaoPass = pass;
        this.gtaoHalfRes = halfRes;
        this.lastGtaoRadius = ao.radius;
      } catch {
        this.gtaoFailed = true;
        if (pass) this.disposeGtaoPassInstance(pass);
        return;
      }
    }

    if (this.gtaoPass) {
      this.gtaoPass.camera = camera;
      this.gtaoPass.blendIntensity = ao.blendIntensity;
      this.gtaoPass.enabled = true;
      if (this.gtaoHalfRes !== halfRes || this.gtaoPass.width !== gtaoW || this.gtaoPass.height !== gtaoH) {
        this.gtaoHalfRes = halfRes;
        this.gtaoPass.setSize(gtaoW, gtaoH);
      }
      if (Math.abs(ao.radius - this.lastGtaoRadius) > 0.05) {
        this.gtaoPass.updateGtaoMaterial({ radius: ao.radius });
        this.lastGtaoRadius = ao.radius;
      }
    }
  }

  private ensureGradingPass(physW: number, physH: number, grading?: SolavisColorGradingParams): void {
    if (!grading?.enabled) {
      if (this.gradingPass) this.gradingPass.enabled = false;
      return;
    }
    if (!this.composer) return;
    if (!this.gradingPass) {
      const pass = createSolavisColorGradingPass(grading, physW, physH);
      // Place strictly BEFORE OutputPass so grading runs in linear HDR (zero double-gamma).
      const outputIdx = this.outputPass ? this.composer.passes.indexOf(this.outputPass) : -1;
      if (outputIdx >= 0) {
        this.composer.insertPass(pass, outputIdx);
      } else {
        this.composer.addPass(pass);
      }
      this.gradingPass = pass;
    } else {
      updateSolavisColorGradingPass(this.gradingPass, grading, physW, physH);
    }
  }

  private ensureFxaaFallbackPass(physW: number, physH: number): void {
    const needFxaa =
      this.qualityTier !== 'lite' &&
      !this.isSoftwareWebGl &&
      this.activeSamples === 0 &&
      this.composer !== null;
    if (!needFxaa) {
      if (this.fxaaPass) this.fxaaPass.enabled = false;
      return;
    }
    if (!this.fxaaPass && this.composer) {
      const pass = createSolavisFxaaPass(physW, physH);
      // Place strictly AFTER OutputPass so FXAA evaluates tone-mapped sRGB luma.
      this.composer.addPass(pass);
      this.fxaaPass = pass;
    } else if (this.fxaaPass) {
      updateSolavisFxaaResolution(this.fxaaPass, physW, physH);
      this.fxaaPass.enabled = true;
    }
  }

  private disposeGtaoPassInstance(pass: GTAOPass): void {
    const ext = pass as GTAOPass & {
      gtaoMaterial?: THREE.Material;
      blendMaterial?: THREE.Material;
    };
    ext.gtaoMaterial?.dispose();
    ext.blendMaterial?.dispose();
    pass.dispose();
  }

  private ensureComposer(camera: THREE.Camera, w: number, h: number): boolean {
    if (this.disposed || this.contextLost) return false;
    const safeW = Math.floor(w);
    const safeH = Math.floor(h);
    if (safeW < 8 || safeH < 8) return false;
    const dpr = Math.min(Math.max(0.5, this.renderer.getPixelRatio()), 2);
    // Use integer physical dimensions and keep composer pixelRatio = 1 to avoid fractional
    // multisampled renderbuffers and double-resize bursts from unclamped renderer DPR.
    const physW = Math.max(8, Math.round(safeW * dpr));
    const physH = Math.max(8, Math.round(safeH * dpr));

    const targetSamples = this.msaaFailed
      ? 0
      : resolveSolavisPostFxSamples(this.renderer, this.qualityTier, this.isSoftwareWebGl);
    if (this.composer && this.activeSamples !== targetSamples) {
      this.disposeComposer();
    }

    if (!this.composer) {
      const createWithSamples = (samples: number): boolean => {
        let rt: THREE.WebGLRenderTarget | null = null;
        try {
          rt = new THREE.WebGLRenderTarget(physW, physH, {
            type: THREE.HalfFloatType,
            samples,
          });
          const composer = new EffectComposer(this.renderer, rt);
          rt = null; // Ownership transferred to EffectComposer.
          composer.setPixelRatio(1);
          this.composer = composer;
          this.renderPass = new RenderPass(this.scene, camera);
          this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(physW, physH),
            this.defaultBloom.strength,
            this.defaultBloom.radius,
            this.defaultBloom.threshold,
          );
          this.bloomPass.enabled = !this.selectiveEmissiveOnly;
          this.outputPass = new OutputPass();
          composer.addPass(this.renderPass);
          composer.addPass(this.bloomPass);
          if (this.selectiveEmissiveOnly) {
            this.additiveBloomPass = createSolavisAdditiveBloomPass();
            this.emissiveBuffer = new SolavisEmissiveBloomBuffer(this.renderer);
            composer.addPass(this.additiveBloomPass);
          }
          composer.addPass(this.outputPass);
          this.physWidth = physW;
          this.physHeight = physH;
          this.pixelRatio = dpr;
          this.activeSamples = samples;
          this.msaaNeedsCheck = samples > 0;
          if (samples > 0) this.drainGlErrors();
          return true;
        } catch (err) {
          rt?.dispose();
          throw err;
        }
      };
      try {
        return createWithSamples(targetSamples);
      } catch {
        this.disposeComposer();
        if (targetSamples > 0) {
          this.msaaFailed = true;
          try {
            return createWithSamples(0);
          } catch {
            this.disposeComposer();
            return false;
          }
        }
        return false;
      }
    }

    if (this.renderPass) this.renderPass.camera = camera;
    if (this.gtaoPass) this.gtaoPass.camera = camera;
    if (this.physWidth !== physW || this.physHeight !== physH || this.pixelRatio !== dpr) {
      this.physWidth = physW;
      this.physHeight = physH;
      this.pixelRatio = dpr;
      // Resize render targets and passes once; keep GTAO at half-res without full-res reallocation.
      this.composer.renderTarget1.setSize(physW, physH);
      this.composer.renderTarget2.setSize(physW, physH);
      for (const pass of this.composer.passes) {
        if (pass === this.gtaoPass) {
          const [gtaoW, gtaoH] = this.resolveGtaoDimensions(physW, physH, this.gtaoHalfRes);
          pass.setSize(gtaoW, gtaoH);
        } else {
          pass.setSize(physW, physH);
        }
      }
      if (this.gradingPass && this.lastColorGrading) {
        updateSolavisColorGradingPass(this.gradingPass, this.lastColorGrading, physW, physH);
      }
      if (this.fxaaPass) {
        updateSolavisFxaaResolution(this.fxaaPass, physW, physH);
      }
    }
    return true;
  }

  private rebuildWithoutMsaa(camera: THREE.Camera, physW: number, physH: number): boolean {
    const prevBloom = this.bloomPass
      ? {
          strength: this.bloomPass.strength,
          radius: this.bloomPass.radius,
          threshold: this.bloomPass.threshold,
        }
      : null;
    const prevAo = this.lastContactAo;
    const prevGrading = this.lastColorGrading;
    const logicalW = Math.round(physW / Math.max(0.5, this.pixelRatio || 1));
    const logicalH = Math.round(physH / Math.max(0.5, this.pixelRatio || 1));
    this.msaaFailed = true;
    this.disposeComposer();
    if (!this.ensureComposer(camera, logicalW, logicalH)) return false;
    if (prevBloom && this.bloomPass) {
      this.bloomPass.strength = prevBloom.strength;
      this.bloomPass.radius = prevBloom.radius;
      this.bloomPass.threshold = prevBloom.threshold;
    }
    if (prevAo) {
      this.ensureGtaoPass(camera, this.physWidth, this.physHeight, prevAo);
    }
    this.ensureGradingPass(this.physWidth, this.physHeight, prevGrading);
    this.ensureFxaaFallbackPass(this.physWidth, this.physHeight);
    return true;
  }

  private drainGlErrors(): void {
    try {
      const gl = this.renderer.getContext() as WebGL2SamplesContext | null | undefined;
      if (!gl || typeof gl.getError !== 'function') return;
      const noError = typeof gl.NO_ERROR === 'number' ? gl.NO_ERROR : 0;
      for (let i = 0; i < 8; i += 1) {
        if (gl.getError() === noError) return;
      }
    } catch {
      // Ignore context errors while draining stale queue.
    }
  }

  private hasPostRenderGlError(): boolean {
    try {
      const gl = this.renderer.getContext() as WebGL2SamplesContext | null | undefined;
      if (!gl || typeof gl.getError !== 'function') return false;
      const noError = typeof gl.NO_ERROR === 'number' ? gl.NO_ERROR : 0;
      const err = gl.getError();
      return err !== noError;
    } catch {
      return false;
    }
  }

  sync(params: {
    readonly enabled: boolean;
    readonly camera: THREE.Camera;
    readonly width: number;
    readonly height: number;
    readonly bloom: SolavisBloomParams;
    readonly contactAo?: SolavisContactAoParams;
    readonly colorGrading?: SolavisColorGradingParams;
    readonly qualityTier?: SolavisQualityTier;
  }): boolean {
    if (params.qualityTier !== undefined) {
      this.qualityTier = params.qualityTier;
    }
    this.lastContactAo = params.contactAo;
    this.lastColorGrading = params.colorGrading;
    if (!params.enabled || this.disposed || this.contextLost) {
      this.disable();
      return false;
    }
    if (!this.ensureComposer(params.camera, params.width, params.height) || !this.bloomPass) {
      this.disable();
      return false;
    }
    this.lastBloomParams = params.bloom;
    this.bloomPass.strength = params.bloom.strength;
    this.bloomPass.radius = params.bloom.radius;
    this.bloomPass.threshold = params.bloom.threshold;
    this.bloomPass.enabled = !this.selectiveEmissiveOnly;
    if (params.contactAo) {
      this.ensureGtaoPass(params.camera, this.physWidth, this.physHeight, params.contactAo);
    } else if (this.gtaoPass) {
      this.gtaoPass.enabled = false;
    }
    this.ensureGradingPass(this.physWidth, this.physHeight, params.colorGrading);
    this.ensureFxaaFallbackPass(this.physWidth, this.physHeight);
    this.active = true;
    return true;
  }

  render(): boolean {
    if (!this.active || this.contextLost || this.disposed || !this.composer) return false;
    const prepareSelectiveBloom = (): void => {
      if (!this.selectiveEmissiveOnly || !this.additiveBloomPass || !this.emissiveBuffer || !this.renderPass?.camera) {
        if (this.additiveBloomPass) this.additiveBloomPass.enabled = false;
        return;
      }
      if (!hasActiveHdrEmissive(this.scene)) {
        this.additiveBloomPass.enabled = false;
        return;
      }
      const tex = this.emissiveBuffer.ensure(
        this.scene,
        this.renderPass.camera,
        this.physWidth,
        this.physHeight,
        this.lastBloomParams.strength,
        this.lastBloomParams.radius,
        Math.max(1.0, this.lastBloomParams.threshold),
      );
      if (!tex) {
        this.additiveBloomPass.enabled = false;
        return;
      }
      const bloomResult = this.emissiveBuffer.render(this.scene);
      if (!bloomResult || this.lastBloomParams.strength <= 0) {
        this.additiveBloomPass.enabled = false;
        return;
      }
      this.additiveBloomPass.uniforms.tEmissiveBloom.value = bloomResult.bloomTexture;
      this.additiveBloomPass.uniforms.tEmissiveBase.value = bloomResult.baseTexture;
      this.additiveBloomPass.uniforms.uIntensity.value = 1.0;
      this.additiveBloomPass.enabled = true;
    };
    const exec = (): void => {
      try {
        prepareSelectiveBloom();
        this.composer?.render();
        if (this.msaaNeedsCheck) {
          this.msaaNeedsCheck = false;
          if (this.activeSamples > 0 && this.hasPostRenderGlError() && this.renderPass?.camera) {
            if (this.rebuildWithoutMsaa(this.renderPass.camera, this.physWidth, this.physHeight)) {
              if (this.preserveRendererInfo) this.renderer.info.reset();
              this.composer?.render();
            }
          }
        }
      } catch (err) {
        // Always try MSAA fallback BEFORE disabling GTAO permanently.
        if (this.activeSamples > 0 && this.renderPass?.camera) {
          if (this.rebuildWithoutMsaa(this.renderPass.camera, this.physWidth, this.physHeight)) {
            if (this.preserveRendererInfo) this.renderer.info.reset();
            try {
              this.composer?.render();
              return;
            } catch (retryErr) {
              if (this.gtaoPass?.enabled) {
                this.gtaoFailed = true;
                this.gtaoPass.enabled = false;
                if (this.preserveRendererInfo) this.renderer.info.reset();
                this.composer?.render();
                return;
              }
              throw retryErr;
            }
          }
        }
        if (this.gtaoPass?.enabled) {
          this.gtaoFailed = true;
          this.gtaoPass.enabled = false;
          if (this.preserveRendererInfo) this.renderer.info.reset();
          this.composer?.render();
          return;
        }
        throw err;
      }
    };
    if (!this.preserveRendererInfo) {
      exec();
      return true;
    }
    const prevAutoReset = this.renderer.info.autoReset;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    try {
      exec();
    } finally {
      this.renderer.info.autoReset = prevAutoReset;
    }
    return true;
  }

  private disposeComposer(): void {
    if (this.gtaoPass) {
      this.disposeGtaoPassInstance(this.gtaoPass);
      this.gtaoPass = null;
      this.gtaoHalfRes = false;
      this.lastGtaoRadius = -1;
    }
    if (this.gradingPass) {
      disposeSolavisShaderPass(this.gradingPass);
      this.gradingPass = null;
    }
    if (this.fxaaPass) {
      disposeSolavisShaderPass(this.fxaaPass);
      this.fxaaPass = null;
    }
    if (this.additiveBloomPass) {
      disposeSolavisShaderPass(this.additiveBloomPass);
      this.additiveBloomPass = null;
    }
    if (this.emissiveBuffer) {
      this.emissiveBuffer.dispose();
      this.emissiveBuffer = null;
    }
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
    this.physWidth = 0;
    this.physHeight = 0;
    this.pixelRatio = 0;
    this.activeSamples = 0;
    this.msaaNeedsCheck = false;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.active = false;
    this.disposeComposer();
  }

  handleContextRestored(): void {
    this.contextLost = false;
    this.msaaFailed = false;
    this.gtaoFailed = false;
    this.isSoftwareWebGl = detectSoftwareWebGlRenderer(this.renderer);
  }

  dispose(): void {
    this.disposed = true;
    this.active = false;
    this.disposeComposer();
  }
}
