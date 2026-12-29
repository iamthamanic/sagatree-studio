/**
 * atlas-three-view-curves — Continuous zoom- & view-mode curves for Fantasy-Diorama
 * atmosphere, shadows, color grading, diorama tilt-shift & parchment/3D readability (#1498 Slice 3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-view-curves.ts
 *
 * Pure deterministic math (zero Three.js allocations, zero React).
 */
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import type { SolavisColorGradingParams } from '../../solavis-engine';

export type AtlasViewCurvesInput = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly indoor: boolean;
  readonly reducedMotion?: boolean;
};

export type AtlasViewCurvesOutput = {
  /** 0 = pure parchment/political map, 1 = full 3D lit world. */
  readonly worldLitWeight: number;
  /** Continuous shadow strength factor (fades smoothly out at wide overview zoom). */
  readonly shadowFade: number;
  /** Continuous aerial haze multiplier (0 in political/top-down/indoor). */
  readonly hazeFade: number;
  /** Continuous cloud-shadow zoom fade (0 in political/top-down/indoor/lite). */
  readonly cloudShadowFade: number;
  /** Continuous color-grading strength multiplier (0 in political/indoor/lite). */
  readonly gradingBlend: number;
  /** Subtle top/bottom diorama tilt-shift strength (strictly diorama-oblique high/balanced). */
  readonly tiltShiftStrength: number;
  /** Continuous impostor-to-3D handoff opacity weight (1 = full distant forests). */
  readonly impostorOpacity: number;
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate continuous diorama/pen-&-paper readability curves for the current camera & preset.
 */
export function evaluateAtlasViewCurves(input: AtlasViewCurvesInput): AtlasViewCurvesOutput {
  if (input.indoor || !Number.isFinite(input.viewSpan)) {
    return {
      worldLitWeight: input.indoor ? 1 : 0,
      shadowFade: input.indoor && Number.isFinite(input.viewSpan) ? 1 : 0,
      hazeFade: 0,
      cloudShadowFade: 0,
      gradingBlend: 0,
      tiltShiftStrength: 0,
      impostorOpacity: 0,
    };
  }

  const span = Math.max(10, input.viewSpan);
  const worldLitWeight = input.political ? 0 : 1;

  // Pitch factor: 0 near straight top-down (pi/2), 1 at oblique diorama angles (<= 0.95 rad)
  const pitchRad = Number.isFinite(input.pitchRad) ? (input.pitchRad as number) : 0.65;
  const obliqueFactor = input.topDown
    ? 0
    : 1 - smoothstep(0.95, 1.48, pitchRad);

  // Smooth zoom-out fades (no hard pops between near / mid / strategic overview!)
  const shadowFade = worldLitWeight * (1 - smoothstep(520, 1250, span));
  const hazeFade = worldLitWeight * obliqueFactor * (0.28 + 0.72 * smoothstep(95, 680, span)) * (1 - smoothstep(980, 1850, span));
  const cloudShadowFade =
    input.presetId === 'lite' || input.political || input.topDown
      ? 0
      : (1 - smoothstep(580, 1220, span)) * (0.35 + 0.65 * obliqueFactor);

  // Gentle grading blend: full diorama warmth in 3D oblique, dialed back at wide top-down readability
  const gradingBlend =
    input.presetId === 'lite' || input.political
      ? 0
      : 0.45 + 0.55 * (1 - smoothstep(420, 1280, span) * 0.65) * (0.55 + 0.45 * obliqueFactor);

  // Subtle top/bottom diorama tilt-shift ONLY in diorama-oblique on high/balanced (0 in reducedMotion/top-down/political/lite)
  const allowTiltShift =
    input.presetId !== 'lite' &&
    !input.political &&
    !input.topDown &&
    !input.reducedMotion;
  const tiltMax = input.presetId === 'high' ? 0.30 : 0.20;
  const tiltSpanCurve = 1 - smoothstep(140, 480, span);
  const tiltShiftStrength = allowTiltShift
    ? Math.round(tiltMax * tiltSpanCurve * obliqueFactor * 1000) / 1000
    : 0;

  // Impostors fade smoothly in wide strategic overview so borders/labels dominate readability
  const impostorOpacity = worldLitWeight * (1 - smoothstep(920, 1680, span) * 0.65);

  return {
    worldLitWeight,
    shadowFade,
    hazeFade,
    cloudShadowFade,
    gradingBlend,
    tiltShiftStrength,
    impostorOpacity,
  };
}

/**
 * Blend a base fantasy-diorama color-grading preset with neutral linear values using `curves`.
 */
export function applyViewCurvesToColorGrading(
  base: SolavisColorGradingParams,
  curves: AtlasViewCurvesOutput,
): SolavisColorGradingParams {
  if (!base.enabled || curves.gradingBlend <= 0.001) {
    return {
      enabled: false,
      contrast: 1,
      saturation: 1,
      warmth: 0,
      exposureBias: 0,
      shadowLift: 0,
      tiltShiftStrength: 0,
    };
  }
  const b = clamp01(curves.gradingBlend);
  return {
    enabled: true,
    contrast: 1 + ((base.contrast ?? 1) - 1) * b,
    saturation: 1 + ((base.saturation ?? 1) - 1) * b,
    warmth: (base.warmth ?? 0) * b,
    exposureBias: (base.exposureBias ?? 0) * b,
    shadowLift: (base.shadowLift ?? 0) * b,
    tiltShiftStrength: clamp01(curves.tiltShiftStrength),
  };
}
