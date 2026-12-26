/**
 * quality — Unified Solavis Engine quality tiers (`Hoch` / `Ausgewogen` / `Sparsam`),
 * software WebGL (SwiftShader / llvmpipe) detection, and reduced-motion guards.
 * Location: src/infrastructure/solavis-engine/quality.ts
 */
import type * as THREE from 'three';

export type SolavisQualityTier = 'high' | 'balanced' | 'lite';

export interface SolavisQualityProfile {
  readonly tier: SolavisQualityTier;
  readonly labelDe: string;
  readonly maxPixelRatio: number;
  readonly antialias: boolean;
  readonly shadowMapSize: number;
  readonly enablePostFx: boolean;
  readonly enableNearGtao: boolean;
  readonly enableSecondaryMotion: boolean;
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
    enablePostFx: true,
    enableNearGtao: true,
    enableSecondaryMotion: true,
  },
  balanced: {
    tier: 'balanced',
    labelDe: 'Ausgewogen',
    maxPixelRatio: 1.5,
    antialias: true,
    shadowMapSize: 1024,
    enablePostFx: true,
    enableNearGtao: false,
    enableSecondaryMotion: true,
  },
  lite: {
    tier: 'lite',
    labelDe: 'Sparsam',
    maxPixelRatio: 1,
    antialias: false,
    shadowMapSize: 1024,
    enablePostFx: false,
    enableNearGtao: false,
    enableSecondaryMotion: false,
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

export function resolveSolavisQualityTier(input: {
  readonly requested?: SolavisQualityTier;
  readonly isSoftwareWebGl?: boolean;
  readonly maxTouchPoints?: number;
  readonly prefersReducedMotion?: boolean;
}): SolavisQualityTier {
  const requested = input.requested ?? 'high';
  if (input.isSoftwareWebGl) return 'lite';
  if (requested === 'lite') return 'lite';
  if ((input.maxTouchPoints ?? 0) > 0 || input.prefersReducedMotion) {
    return 'balanced';
  }
  return requested;
}

export function getSolavisQualityProfile(tier: SolavisQualityTier): SolavisQualityProfile {
  return SOLAVIS_QUALITY_PROFILES[tier];
}
