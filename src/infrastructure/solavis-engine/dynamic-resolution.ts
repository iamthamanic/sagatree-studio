/**
 * dynamic-resolution — Hysteresis-gated dynamic pixel-ratio scaler (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/dynamic-resolution.ts
 *
 * Design:
 * - Monitors frame times in a pre-allocated `Float64Array` ring buffer (zero GC churn).
 * - Scales `renderer.setPixelRatio(...)` between `maxPixelRatio * minScale` (default `minScale = 0.72`,
 *   clamped to `>= 0.5`) and the quality profile's `maxPixelRatio`.
 * - Gates adjustments on true consecutive slow/fast frames + cooldown hysteresis to prevent flicker.
 * - Completely inactive on software WebGL (SwiftShader/llvmpipe), when disabled, or disposed.
 * - Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import type * as THREE from 'three';
import {
  detectSoftwareWebGlRenderer,
  getSolavisQualityProfile,
  type SolavisQualityTier,
} from './quality';

export interface SolavisDynamicResolutionOptions {
  readonly qualityTier?: SolavisQualityTier;
  /** Minimum fraction of `maxPixelRatio` (default `0.72`, floor `0.5` DPR). */
  readonly minScale?: number;
  readonly maxPixelRatio?: number;
  readonly devicePixelRatio?: number;
  readonly targetFrameTimeMs?: number;
  readonly downscaleThresholdMs?: number;
  readonly upscaleThresholdMs?: number;
  readonly stepDown?: number;
  readonly stepUp?: number;
  readonly cooldownMs?: number;
  readonly windowSize?: number;
  readonly consecutiveFramesRequired?: number;
  readonly enabled?: boolean;
  readonly isSoftwareWebGl?: boolean;
}

export interface SolavisDynamicResolutionSnapshot {
  readonly currentPixelRatio: number;
  readonly minPixelRatio: number;
  readonly maxPixelRatio: number;
  readonly avgFrameTimeMs: number;
  readonly sampleCount: number;
  readonly active: boolean;
  readonly isSoftwareWebGl: boolean;
  readonly adjustmentCount: number;
}

const DEFAULT_MIN_SCALE = 0.72;
const DEFAULT_TARGET_MS = 16.67;
const DEFAULT_DOWNSCALE_MS = 21.0;
const DEFAULT_UPSCALE_MS = 14.5;
const DEFAULT_STEP_DOWN = 0.08;
const DEFAULT_STEP_UP = 0.04;
const DEFAULT_COOLDOWN_MS = 600;
const DEFAULT_WINDOW_SIZE = 16;
const DEFAULT_CONSECUTIVE_FRAMES = 8;

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export class SolavisDynamicResolutionController {
  private readonly samples: Float64Array;
  private readonly windowSize: number;
  private readonly minScale: number;
  private readonly maxPixelRatioOverride: number | undefined;
  private readonly devicePixelRatioOverride: number | undefined;
  private readonly downscaleThresholdMs: number;
  private readonly upscaleThresholdMs: number;
  private readonly stepDown: number;
  private readonly stepUp: number;
  private readonly cooldownMs: number;
  private readonly consecutiveFramesRequired: number;
  private readonly softwareWebGl: boolean;

  private qualityTier: SolavisQualityTier;
  private minPixelRatio = 1;
  private maxPixelRatio = 1;
  private currentPixelRatio = 1;
  private enabled: boolean;
  private disposed = false;

  private writeIndex = 0;
  private sampleCount = 0;
  private runningSum = 0;
  private consecutiveSlow = 0;
  private consecutiveFast = 0;
  private lastAdjustMs = -Infinity;
  private adjustmentCount = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    options: SolavisDynamicResolutionOptions = {},
  ) {
    this.qualityTier = options.qualityTier ?? 'high';
    this.minScale = clamp(options.minScale ?? DEFAULT_MIN_SCALE, 0.5, 1.0, DEFAULT_MIN_SCALE);
    this.maxPixelRatioOverride = options.maxPixelRatio;
    this.devicePixelRatioOverride = options.devicePixelRatio;
    const targetMs = clamp(options.targetFrameTimeMs ?? DEFAULT_TARGET_MS, 4, 100, DEFAULT_TARGET_MS);
    this.downscaleThresholdMs = clamp(
      options.downscaleThresholdMs ?? Math.max(DEFAULT_DOWNSCALE_MS, targetMs * 1.25),
      4,
      200,
      DEFAULT_DOWNSCALE_MS,
    );
    this.upscaleThresholdMs = Math.min(
      this.downscaleThresholdMs - 0.5,
      clamp(options.upscaleThresholdMs ?? Math.min(DEFAULT_UPSCALE_MS, targetMs * 0.87), 2, 199, DEFAULT_UPSCALE_MS),
    );
    this.stepDown = clamp(options.stepDown ?? DEFAULT_STEP_DOWN, 0.01, 0.5, DEFAULT_STEP_DOWN);
    this.stepUp = clamp(options.stepUp ?? DEFAULT_STEP_UP, 0.01, 0.5, DEFAULT_STEP_UP);
    this.cooldownMs = clamp(options.cooldownMs ?? DEFAULT_COOLDOWN_MS, 0, 10000, DEFAULT_COOLDOWN_MS);
    const rawWin = options.windowSize ?? DEFAULT_WINDOW_SIZE;
    this.windowSize = Number.isFinite(rawWin) ? Math.max(4, Math.min(120, Math.floor(rawWin))) : DEFAULT_WINDOW_SIZE;
    const rawConsec = options.consecutiveFramesRequired ?? DEFAULT_CONSECUTIVE_FRAMES;
    this.consecutiveFramesRequired = Number.isFinite(rawConsec)
      ? Math.max(1, Math.min(this.windowSize, Math.floor(rawConsec)))
      : Math.min(this.windowSize, DEFAULT_CONSECUTIVE_FRAMES);

    this.samples = new Float64Array(this.windowSize);
    this.softwareWebGl =
      typeof options.isSoftwareWebGl === 'boolean'
        ? options.isSoftwareWebGl
        : detectSoftwareWebGlRenderer(renderer);
    this.enabled = options.enabled ?? true;
    this.recomputeBounds();
    const initialRaw = renderer.getPixelRatio();
    const clampedInit = clamp(initialRaw, this.minPixelRatio, this.maxPixelRatio, this.maxPixelRatio);
    this.currentPixelRatio = clampedInit;
    if (this.enabled && !this.softwareWebGl && Math.abs(clampedInit - initialRaw) > 1e-3) {
      renderer.setPixelRatio(clampedInit);
    }
  }

  private recomputeBounds(): void {
    const profileMax = getSolavisQualityProfile(this.qualityTier).maxPixelRatio;
    const requestedMax =
      typeof this.maxPixelRatioOverride === 'number' && Number.isFinite(this.maxPixelRatioOverride)
        ? Math.max(0.5, this.maxPixelRatioOverride)
        : profileMax;
    const hostDpr =
      typeof this.devicePixelRatioOverride === 'number' && Number.isFinite(this.devicePixelRatioOverride)
        ? Math.max(0.5, this.devicePixelRatioOverride)
        : typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
          ? window.devicePixelRatio
          : requestedMax;
    this.maxPixelRatio = Math.max(0.5, Math.min(hostDpr, requestedMax));
    this.minPixelRatio = Math.min(this.maxPixelRatio, Math.max(0.5, this.maxPixelRatio * this.minScale));
  }

  private applyPixelRatio(next: number): boolean {
    const clamped = clamp(next, this.minPixelRatio, this.maxPixelRatio, this.currentPixelRatio);
    if (Math.abs(clamped - this.currentPixelRatio) <= 1e-3) return false;
    this.currentPixelRatio = clamped;
    this.adjustmentCount += 1;
    this.renderer.setPixelRatio(clamped);
    return true;
  }

  private getAverageMs(): number {
    return this.sampleCount > 0 ? this.runningSum / this.sampleCount : 0;
  }

  recordFrame(frameTimeMs: number, nowMs = performance.now()): boolean {
    if (this.disposed || !this.enabled || this.softwareWebGl) return false;
    if (!Number.isFinite(frameTimeMs) || frameTimeMs <= 0 || !Number.isFinite(nowMs)) return false;

    const clampedFrame = Math.min(frameTimeMs, 250);
    if (this.sampleCount === this.windowSize) {
      this.runningSum -= this.samples[this.writeIndex];
    } else {
      this.sampleCount += 1;
    }
    this.samples[this.writeIndex] = clampedFrame;
    this.runningSum += clampedFrame;
    this.writeIndex = (this.writeIndex + 1) % this.windowSize;

    if (clampedFrame > this.downscaleThresholdMs) {
      this.consecutiveSlow += 1;
      this.consecutiveFast = 0;
    } else if (clampedFrame < this.upscaleThresholdMs) {
      this.consecutiveFast += 1;
      this.consecutiveSlow = 0;
    } else {
      this.consecutiveSlow = 0;
      this.consecutiveFast = 0;
    }

    if (Number.isFinite(this.lastAdjustMs) && nowMs - this.lastAdjustMs < this.cooldownMs) {
      return false;
    }

    const avgMs = this.getAverageMs();
    if (this.consecutiveSlow >= this.consecutiveFramesRequired && avgMs > this.downscaleThresholdMs) {
      const changed = this.applyPixelRatio(this.currentPixelRatio - this.stepDown);
      if (changed) {
        this.lastAdjustMs = nowMs;
        this.clearSamples();
      }
      return changed;
    }
    if (this.consecutiveFast >= this.consecutiveFramesRequired && avgMs < this.upscaleThresholdMs) {
      const changed = this.applyPixelRatio(this.currentPixelRatio + this.stepUp);
      if (changed) {
        this.lastAdjustMs = nowMs;
        this.clearSamples();
      }
      return changed;
    }
    return false;
  }

  setQualityTier(tier: SolavisQualityTier): void {
    if (this.disposed) return;
    this.qualityTier = tier;
    this.recomputeBounds();
    if (!this.softwareWebGl && this.enabled) {
      this.applyPixelRatio(this.currentPixelRatio);
    } else {
      this.currentPixelRatio = clamp(this.currentPixelRatio, this.minPixelRatio, this.maxPixelRatio, this.maxPixelRatio);
    }
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.enabled = enabled;
    if (enabled && !this.softwareWebGl) {
      const actual = this.renderer.getPixelRatio();
      const clamped = clamp(actual, this.minPixelRatio, this.maxPixelRatio, this.maxPixelRatio);
      this.currentPixelRatio = clamped;
      if (Math.abs(clamped - actual) > 1e-3) {
        this.adjustmentCount += 1;
        this.renderer.setPixelRatio(clamped);
      }
    }
  }

  private clearSamples(): void {
    this.samples.fill(0);
    this.writeIndex = 0;
    this.sampleCount = 0;
    this.runningSum = 0;
    this.consecutiveSlow = 0;
    this.consecutiveFast = 0;
  }

  reset(): void {
    this.clearSamples();
    this.lastAdjustMs = -Infinity;
    if (!this.disposed && !this.softwareWebGl && this.enabled) {
      this.applyPixelRatio(this.maxPixelRatio);
    }
  }

  getSnapshot(): SolavisDynamicResolutionSnapshot {
    return {
      currentPixelRatio: this.currentPixelRatio,
      minPixelRatio: this.minPixelRatio,
      maxPixelRatio: this.maxPixelRatio,
      avgFrameTimeMs: this.getAverageMs(),
      sampleCount: this.sampleCount,
      active: this.enabled && !this.softwareWebGl && !this.disposed,
      isSoftwareWebGl: this.softwareWebGl,
      adjustmentCount: this.adjustmentCount,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.clearSamples();
  }
}
