/**
 * quality — Unified Solavis Engine quality tiers (`Hoch` / `Ausgewogen` / `Sparsam`),
 * software WebGL (SwiftShader / llvmpipe) detection, and reduced-motion guards.
 * Location: src/infrastructure/solavis-engine/quality.ts
 */
import type * as THREE from 'three';

export type SolavisQualityTier = 'high' | 'balanced' | 'lite';
export type SolavisQualityPreference = 'auto' | SolavisQualityTier;

export const SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY = 'sagatree:graphics-quality';

export interface MobileDeviceSignals {
  readonly viewportWidth?: number;
  readonly coarsePointer?: boolean;
  readonly maxTouchPoints?: number;
  readonly deviceMemoryGb?: number;
  readonly hardwareConcurrency?: number;
  readonly saveData?: boolean;
}

export interface SolavisQualityProfile {
  readonly tier: SolavisQualityTier;
  readonly labelDe: string;
  readonly maxPixelRatio: number;
  readonly antialias: boolean;
  readonly shadowMapSize: number;
  readonly enableShadowCascades: boolean;
  readonly enablePostFx: boolean;
  readonly enableNearGtao: boolean;
  readonly enableSecondaryMotion: boolean;
  readonly maxTextureSize: number;
  readonly vramBudgetMb: number;
}

export const SOLAVIS_QUALITY_PROFILES: Readonly<
  Record<SolavisQualityTier, SolavisQualityProfile>
> = {
  high: {
    tier: 'high',
    labelDe: 'Hoch',
    maxPixelRatio: 2,
    antialias: true,
    shadowMapSize: 2048,
    enableShadowCascades: true,
    enablePostFx: true,
    enableNearGtao: true,
    enableSecondaryMotion: true,
    maxTextureSize: 4096,
    vramBudgetMb: 1024,
  },
  balanced: {
    tier: 'balanced',
    labelDe: 'Ausgewogen',
    maxPixelRatio: 1.5,
    antialias: true,
    shadowMapSize: 1024,
    enableShadowCascades: false,
    enablePostFx: true,
    enableNearGtao: false,
    enableSecondaryMotion: true,
    maxTextureSize: 2048,
    vramBudgetMb: 512,
  },
  lite: {
    tier: 'lite',
    labelDe: 'Sparsam',
    maxPixelRatio: 1,
    antialias: false,
    shadowMapSize: 1024,
    enableShadowCascades: false,
    enablePostFx: false,
    enableNearGtao: false,
    enableSecondaryMotion: false,
    maxTextureSize: 1024,
    vramBudgetMb: 250,
  },
};

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|lavapipe|softpipe|mesa offscreen|software|microsoft basic render/i;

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

export function detectPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function detectMobileDeviceSignals(): MobileDeviceSignals {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {};
  }
  const nav = navigator as Navigator & {
    readonly deviceMemory?: number;
    readonly connection?: { readonly saveData?: boolean };
  };
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return {
    viewportWidth: window.innerWidth,
    coarsePointer,
    maxTouchPoints: typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    hardwareConcurrency:
      typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : undefined,
    saveData: nav.connection?.saveData === true,
  };
}

export function isMobileOrLowMemoryDevice(signals: MobileDeviceSignals): boolean {
  const width = signals.viewportWidth;
  const isNarrow = typeof width === 'number' && width > 0 && width <= 768;
  const isTabletOrNarrow = typeof width === 'number' && width > 0 && width <= 1024;
  const hasTouch = signals.coarsePointer === true || (signals.maxTouchPoints ?? 0) > 0;
  if (isNarrow && hasTouch) return true;
  if (typeof signals.deviceMemoryGb === 'number' && signals.deviceMemoryGb > 0 && signals.deviceMemoryGb <= 4) {
    return true;
  }
  if (
    typeof signals.hardwareConcurrency === 'number'
    && signals.hardwareConcurrency > 0
    && signals.hardwareConcurrency <= 4
    && (signals.coarsePointer === true || isTabletOrNarrow)
  ) {
    return true;
  }
  if (signals.saveData === true) return true;
  return false;
}

export function readSolavisQualityPreference(): SolavisQualityPreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY);
    if (raw === 'lite' || raw === 'balanced' || raw === 'high' || raw === 'auto') {
      return raw;
    }
  } catch {
    /* ignore storage errors */
  }
  return 'auto';
}

export function writeSolavisQualityPreference(pref: SolavisQualityPreference): void {
  if (typeof window === 'undefined') return;
  try {
    if (pref === 'auto') {
      window.localStorage.removeItem(SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY, pref);
    }
  } catch {
    /* ignore storage errors */
  }
}

export function resolveSolavisQualityTier(input: {
  readonly requested?: SolavisQualityTier;
  readonly userOverride?: SolavisQualityPreference;
  readonly isSoftwareWebGl?: boolean;
  readonly maxTouchPoints?: number;
  readonly prefersReducedMotion?: boolean;
  readonly mobileDevice?: MobileDeviceSignals;
}): SolavisQualityTier {
  if (input.isSoftwareWebGl) return 'lite';
  if (input.userOverride && input.userOverride !== 'auto') return input.userOverride;
  const requested = input.requested ?? 'high';
  if (requested === 'lite') return 'lite';
  if (input.mobileDevice && isMobileOrLowMemoryDevice(input.mobileDevice)) {
    return 'lite';
  }
  if ((input.maxTouchPoints ?? 0) > 0 || input.prefersReducedMotion) {
    return 'balanced';
  }
  return requested;
}

export function getSolavisQualityProfile(tier: SolavisQualityTier): SolavisQualityProfile {
  return SOLAVIS_QUALITY_PROFILES[tier];
}
