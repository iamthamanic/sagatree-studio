/**
 * engine — Single WebGLRenderer owner for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/engine.ts
 *
 * Centralizes color space, ACES Filmic tone mapping, shadow setup, DPR capping,
 * WebGL context-loss recovery, and idempotent GPU disposal across Atlas,
 * Character Studio, and 3D Item Previews. This is the single future switch point
 * when migrating from `THREE.WebGLRenderer` to `THREE.WebGPURenderer`.
 */
import * as THREE from 'three';
import {
  detectMobileDeviceSignals,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  getSolavisQualityProfile,
  readSolavisQualityPreference,
  resolveSolavisQualityTier,
  type SolavisQualityProfile,
  type SolavisQualityTier,
} from './quality';

export interface SolavisEngineConfig {
  readonly canvas?: HTMLCanvasElement;
  readonly qualityTier?: SolavisQualityTier;
  /** When true, bypass saved user graphics preference & mobile auto-detection (software WebGL guard still applies). */
  readonly forceQualityTier?: boolean;
  readonly antialias?: boolean;
  readonly alpha?: boolean;
  readonly preserveDrawingBuffer?: boolean;
  readonly powerPreference?: WebGLPowerPreference;
  readonly shadowMapEnabled?: boolean;
  readonly shadowMapType?: THREE.ShadowMapType;
  readonly toneMappingExposure?: number;
  readonly maxPixelRatio?: number;
  readonly onContextLost?: (event: Event) => void;
  readonly onContextRestored?: (event: Event) => void;
}

export class SolavisEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private qualityTier: SolavisQualityTier;
  private readonly softwareWebGl: boolean;
  private contextLost = false;
  private disposed = false;
  private lastContinuousFrameMs = -Infinity;
  private immediateFrameRequested = true;
  private readonly onContextLostListener: (event: Event) => void;
  private readonly onContextRestoredListener: (event: Event) => void;

  constructor(config: SolavisEngineConfig = {}) {
    const requestedTier = config.qualityTier ?? 'high';
    const userOverride = readSolavisQualityPreference();
    const prefersReducedMotion = detectPrefersReducedMotion();
    const mobileDevice = detectMobileDeviceSignals();
    const preWebGlTier =
      config.forceQualityTier && config.qualityTier
        ? config.qualityTier
        : resolveSolavisQualityTier({
            requested: requestedTier,
            userOverride,
            prefersReducedMotion,
            mobileDevice,
          });
    const initialProfile = getSolavisQualityProfile(preWebGlTier);
    const antialias =
      typeof config.antialias === 'boolean' ? config.antialias : initialProfile.antialias;

    this.renderer = new THREE.WebGLRenderer({
      canvas: config.canvas,
      antialias,
      alpha: config.alpha ?? false,
      preserveDrawingBuffer: config.preserveDrawingBuffer ?? true,
      powerPreference: config.powerPreference ?? 'high-performance',
    });
    this.canvas = this.renderer.domElement;

    this.softwareWebGl = detectSoftwareWebGlRenderer(this.renderer);
    this.qualityTier =
      config.forceQualityTier && config.qualityTier && !this.softwareWebGl
        ? config.qualityTier
        : resolveSolavisQualityTier({
            requested: requestedTier,
            userOverride,
            isSoftwareWebGl: this.softwareWebGl,
            prefersReducedMotion,
            mobileDevice,
          });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = config.toneMappingExposure ?? 1.0;
    this.renderer.shadowMap.enabled =
      config.shadowMapEnabled !== undefined
        ? config.shadowMapEnabled
        : this.qualityTier !== 'lite';
    this.renderer.shadowMap.type = config.shadowMapType ?? THREE.PCFSoftShadowMap;

    const dprCap =
      typeof config.maxPixelRatio === 'number'
        ? config.maxPixelRatio
        : getSolavisQualityProfile(this.qualityTier).maxPixelRatio;
    this.applyPixelRatioCap(dprCap);

    this.onContextLostListener = (event: Event) => {
      event.preventDefault();
      this.contextLost = true;
      config.onContextLost?.(event);
    };
    this.onContextRestoredListener = (event: Event) => {
      if (this.disposed) return;
      this.contextLost = false;
      config.onContextRestored?.(event);
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLostListener);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredListener);
  }

  private applyPixelRatioCap(maxPixelRatio: number): void {
    const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.renderer.setPixelRatio(Math.min(Math.max(1, raw), Math.max(0.5, maxPixelRatio)));
  }

  isSoftwareWebGl(): boolean {
    return this.softwareWebGl;
  }

  isContextLost(): boolean {
    return this.contextLost;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  getQualityTier(): SolavisQualityTier {
    return this.qualityTier;
  }

  getQualityProfile(): SolavisQualityProfile {
    return getSolavisQualityProfile(this.qualityTier);
  }

  setQualityTier(tier: SolavisQualityTier, maxPixelRatioOverride?: number): void {
    if (this.disposed) return;
    this.qualityTier = tier;
    const profile = getSolavisQualityProfile(tier);
    this.applyPixelRatioCap(
      typeof maxPixelRatioOverride === 'number' ? maxPixelRatioOverride : profile.maxPixelRatio,
    );
  }

  /**
   * Lowers shadow filter cost and pixel ratio on CPU software WebGL (SwiftShader/llvmpipe)
   * without changing visual output on real hardware GPUs.
   */
  applySoftwareShadowGuard(keyLight?: THREE.DirectionalLight): boolean {
    if (!this.softwareWebGl || this.disposed) return false;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.setPixelRatio(1);
    if (keyLight && keyLight.shadow) {
      if (keyLight.shadow.mapSize.width > 512 || keyLight.shadow.mapSize.height > 512) {
        keyLight.shadow.mapSize.set(512, 512);
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
    }
    return true;
  }

  requestImmediateFrame(): void {
    this.immediateFrameRequested = true;
  }

  noteRenderedFrame(nowMs = performance.now()): void {
    this.lastContinuousFrameMs = nowMs;
    this.immediateFrameRequested = false;
  }

  /**
   * Uncapped on hardware GPUs. On CPU software WebGL (SwiftShader/llvmpipe), paces
   * idle continuous loop frames (~8 FPS) so UI clicks and screenshots stay responsive.
   */
  shouldRenderContinuousFrame(
    nowMs = performance.now(),
    minSoftwareIntervalMs = 120,
  ): boolean {
    if (!this.softwareWebGl) return true;
    if (
      this.immediateFrameRequested ||
      nowMs - this.lastContinuousFrameMs >= minSoftwareIntervalMs
    ) {
      this.lastContinuousFrameMs = nowMs;
      this.immediateFrameRequested = false;
      return true;
    }
    return false;
  }

  forceContextLoss(): void {
    this.renderer.forceContextLoss();
  }

  forceContextRestore(): void {
    this.renderer.forceContextRestore();
  }

  dispose(options: { readonly forceContextLoss?: boolean } = {}): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostListener);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredListener);
    this.renderer.dispose();
    if (options.forceContextLoss !== false) {
      this.renderer.forceContextLoss();
    }
  }
}

export function createSolavisRenderer(config: SolavisEngineConfig = {}): SolavisEngine {
  return new SolavisEngine(config);
}

/**
 * Advances simulation callbacks in bounded substeps while preserving total elapsed
 * real time (e.g. when software WebGL paces rendering at ~120 ms intervals).
 */
export function stepSolavisClampedDelta(
  rawDeltaSec: number,
  onStep: (dtSec: number) => void,
  maxSubstepSec = 0.1,
  maxTotalSec = 0.5,
): void {
  const total = Number.isFinite(rawDeltaSec)
    ? Math.min(maxTotalSec, Math.max(0, rawDeltaSec))
    : 0;
  if (total <= 0) {
    onStep(0);
    return;
  }
  const stepCap = Math.max(0.001, maxSubstepSec);
  let remaining = total;
  while (remaining > 1e-6) {
    const dt = Math.min(stepCap, remaining);
    remaining -= dt;
    onStep(dt);
  }
}
