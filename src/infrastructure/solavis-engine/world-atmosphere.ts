/**
 * world-atmosphere — Oblique-angle aerial perspective & depth fog modulation.
 * Strictly returns zero modulation in top-down, political, or indoor views so
 * cartographic maps stay razor-sharp.
 * Location: src/infrastructure/solavis-engine/world-atmosphere.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**`, zero `src/domains/**`, zero Atlas imports.
 */
import type { SolavisTimeOfDay } from './ibl';

export type SolavisAerialPerspectiveInput = {
  readonly pitchRad: number;
  readonly span: number;
  readonly timeOfDay: SolavisTimeOfDay;
  readonly isPoliticalOrTopDown: boolean;
  readonly indoor: boolean;
};

export type SolavisAerialPerspectiveResult = {
  readonly fogDensityBoost: number;
  readonly horizonBlend: number;
  readonly aerialStrength: number;
  readonly tintHex: string;
};

const AERIAL_TINTS: Readonly<Record<SolavisTimeOfDay, string>> = {
  day: '#a8c2d6',
  evening: '#c99f8c',
  night: '#283952',
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes oblique-angle aerial perspective density boost & horizon tinting.
 * Returns strictly zero numeric outputs when `isPoliticalOrTopDown || indoor`.
 */
export function computeSolavisWorldAerialPerspective(
  input: SolavisAerialPerspectiveInput,
): SolavisAerialPerspectiveResult {
  const tintHex = AERIAL_TINTS[input.timeOfDay];
  if (input.isPoliticalOrTopDown || input.indoor) {
    return {
      fogDensityBoost: 0,
      horizonBlend: 0,
      aerialStrength: 0,
      tintHex,
    };
  }

  const pitch = Number.isFinite(input.pitchRad) ? input.pitchRad : 0.95;
  const span = Number.isFinite(input.span) ? Math.max(10, input.span) : 300;
  // Stronger aerial depth at lower oblique viewing angles (< 0.95 rad)
  const obliqueness = 1 - smoothstep(0.32, 1.02, pitch);
  // Subtle rise across regional -> continental spans, capped so peaks remain legible
  const spanFactor = smoothstep(55, 420, span) * (1 - 0.35 * smoothstep(780, 1450, span));
  const timeScale = input.timeOfDay === 'night' ? 0.85 : input.timeOfDay === 'evening' ? 1.08 : 1.0;
  const aerialStrength = clamp01(obliqueness * spanFactor * timeScale);

  return {
    fogDensityBoost: aerialStrength * 0.00055,
    horizonBlend: aerialStrength * 0.24,
    aerialStrength,
    tintHex,
  };
}
