/**
 * director — Live-Director camera presets, auto-framing throttle (<= 1 cut / 4 s),
 * speech protection, and reduced-motion instant cuts for Solavis Stage (`#1464`, IV-08/IV-12).
 * Location: src/infrastructure/solavis-engine/director.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */

export const SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS = 4000;
export const SOLAVIS_DIRECTOR_MAX_TRANSITION_MS = 900;

export type SolavisCameraPresetId =
  | 'establishing'
  | 'speaker_closeup'
  | 'over_the_shoulder'
  | 'reveal_zoom'
  | 'overview';

export type SolavisDirectorDecisionReason =
  | 'ok'
  | 'auto_throttled'
  | 'speech_in_progress'
  | 'auto_mode_off';

export interface SolavisCameraPreset {
  readonly id: SolavisCameraPresetId;
  readonly labelDe: string;
  readonly shortLabelDe: string;
  readonly distanceMeters: number;
  readonly elevationMeters: number;
  readonly azimuthDeg: number;
  readonly fovDeg: number;
  readonly targetOffsetY: number;
  readonly transitionMs: number;
}

export interface SolavisDirectorPose {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly fovDeg: number;
}

export interface SolavisDirectorShot {
  readonly presetId: SolavisCameraPresetId;
  readonly targetId: string | null;
  readonly manual: boolean;
  readonly appliedAtMs: number;
  readonly transitionDurationMs: number;
  readonly pose: SolavisDirectorPose;
}

export interface SolavisDirectorRequest {
  readonly presetId: SolavisCameraPresetId;
  readonly targetId?: string | null;
  readonly manual: boolean;
  readonly nowMs?: number;
  readonly activeSpeech?: boolean;
  readonly prefersReducedMotion?: boolean;
  readonly transitionMs?: number;
}

export interface SolavisDirectorDecision {
  readonly applied: boolean;
  readonly reason: SolavisDirectorDecisionReason;
  readonly shot: SolavisDirectorShot;
  readonly nextAutoAllowedAtMs: number;
}

export const SOLAVIS_CAMERA_PRESET_IDS: readonly SolavisCameraPresetId[] = [
  'establishing',
  'speaker_closeup',
  'over_the_shoulder',
  'reveal_zoom',
  'overview',
] as const;

export const SOLAVIS_CAMERA_PRESETS: Readonly<
  Record<SolavisCameraPresetId, SolavisCameraPreset>
> = {
  establishing: {
    id: 'establishing',
    labelDe: 'Establishing',
    shortLabelDe: 'Totale',
    distanceMeters: 12,
    elevationMeters: 4.5,
    azimuthDeg: -22,
    fovDeg: 46,
    targetOffsetY: 1.4,
    transitionMs: 850,
  },
  speaker_closeup: {
    id: 'speaker_closeup',
    labelDe: 'Sprecher-Close-up',
    shortLabelDe: 'Sprecher',
    distanceMeters: 2.2,
    elevationMeters: 1.62,
    azimuthDeg: 10,
    fovDeg: 34,
    targetOffsetY: 1.56,
    transitionMs: 520,
  },
  over_the_shoulder: {
    id: 'over_the_shoulder',
    labelDe: 'Over-the-Shoulder',
    shortLabelDe: 'OTS',
    distanceMeters: 3.4,
    elevationMeters: 1.9,
    azimuthDeg: -38,
    fovDeg: 40,
    targetOffsetY: 1.48,
    transitionMs: 600,
  },
  reveal_zoom: {
    id: 'reveal_zoom',
    labelDe: 'Reveal-Zoom',
    shortLabelDe: 'Reveal',
    distanceMeters: 4.8,
    elevationMeters: 2.1,
    azimuthDeg: 4,
    fovDeg: 36,
    targetOffsetY: 1.5,
    transitionMs: 820,
  },
  overview: {
    id: 'overview',
    labelDe: 'Übersicht',
    shortLabelDe: 'Übersicht',
    distanceMeters: 18,
    elevationMeters: 14,
    azimuthDeg: 0,
    fovDeg: 50,
    targetOffsetY: 0,
    transitionMs: 780,
  },
};

export function isSolavisCameraPresetId(value: unknown): value is SolavisCameraPresetId {
  return (
    typeof value === 'string' &&
    (SOLAVIS_CAMERA_PRESET_IDS as readonly string[]).includes(value)
  );
}

export function getSolavisCameraPreset(id: SolavisCameraPresetId): SolavisCameraPreset {
  return SOLAVIS_CAMERA_PRESETS[id];
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function computeSolavisCameraPose(
  preset: SolavisCameraPreset,
  targetOrigin: readonly [number, number, number] = [0, 0, 0],
): SolavisDirectorPose {
  const rad = (preset.azimuthDeg * Math.PI) / 180;
  const tx = targetOrigin[0];
  const ty = targetOrigin[1] + preset.targetOffsetY;
  const tz = targetOrigin[2];
  return {
    position: [
      tx + Math.sin(rad) * preset.distanceMeters,
      targetOrigin[1] + preset.elevationMeters,
      tz + Math.cos(rad) * preset.distanceMeters,
    ],
    lookAt: [tx, ty, tz],
    fovDeg: preset.fovDeg,
  };
}

function interpolatePose(
  from: SolavisDirectorPose,
  to: SolavisDirectorPose,
  rawT: number,
): SolavisDirectorPose {
  const progress = clamp(rawT, 0, 1);
  const t = progress * progress * (3 - 2 * progress);
  return {
    position: [
      lerp(from.position[0], to.position[0], t),
      lerp(from.position[1], to.position[1], t),
      lerp(from.position[2], to.position[2], t),
    ],
    lookAt: [
      lerp(from.lookAt[0], to.lookAt[0], t),
      lerp(from.lookAt[1], to.lookAt[1], t),
      lerp(from.lookAt[2], to.lookAt[2], t),
    ],
    fovDeg: lerp(from.fovDeg, to.fovDeg, t),
  };
}

/**
 * Deterministic mapping from existing Session Director `CueTriggerKind` to Solavis camera preset.
 */
export function mapDirectorCueToCameraPreset(trigger: string): SolavisCameraPresetId {
  switch (trigger) {
    case 'combat_start':
      return 'over_the_shoulder';
    case 'combat_end':
      return 'overview';
    case 'roll':
    case 'downed':
    case 'dead':
      return 'speaker_closeup';
    case 'reveal':
      return 'reveal_zoom';
    case 'scene':
    case 'program':
    case 'manual':
    default:
      return 'establishing';
  }
}

export class SolavisDirector {
  private automaticMode: boolean;
  private lastAutoReframeAtMs: number | null = null;
  private fromPose: SolavisDirectorPose;
  private targetShot: SolavisDirectorShot;
  private elapsedMs = 0;
  private durationMs = 0;

  constructor(options?: {
    readonly initialPresetId?: SolavisCameraPresetId;
    readonly automaticMode?: boolean;
  }) {
    const preset = SOLAVIS_CAMERA_PRESETS[options?.initialPresetId ?? 'establishing'];
    const pose = computeSolavisCameraPose(preset);
    this.automaticMode = options?.automaticMode ?? true;
    this.fromPose = pose;
    this.targetShot = {
      presetId: preset.id,
      targetId: null,
      manual: true,
      appliedAtMs: 0,
      transitionDurationMs: 0,
      pose,
    };
  }

  setAutomaticMode(enabled: boolean): void {
    this.automaticMode = enabled;
  }

  isAutomaticModeEnabled(): boolean {
    return this.automaticMode;
  }

  getNextAutoAllowedAtMs(): number {
    if (this.lastAutoReframeAtMs === null) return 0;
    return this.lastAutoReframeAtMs + SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS;
  }

  getCurrentShot(): SolavisDirectorShot {
    return this.targetShot;
  }

  getCurrentPose(): SolavisDirectorPose {
    const rawT = this.durationMs <= 0 ? 1 : this.elapsedMs / this.durationMs;
    return interpolatePose(this.fromPose, this.targetShot.pose, rawT);
  }

  requestShot(request: SolavisDirectorRequest): SolavisDirectorDecision {
    const nowMs =
      typeof request.nowMs === 'number' && Number.isFinite(request.nowMs)
        ? request.nowMs
        : Date.now();
    const nextAutoAllowedAtMs = this.getNextAutoAllowedAtMs();

    // Human director always wins (IV-08); automatic cuts obey mode, speech lock, and 4s throttle.
    if (!request.manual) {
      if (!this.automaticMode) {
        return {
          applied: false,
          reason: 'auto_mode_off',
          shot: this.targetShot,
          nextAutoAllowedAtMs,
        };
      }
      if (request.activeSpeech) {
        return {
          applied: false,
          reason: 'speech_in_progress',
          shot: this.targetShot,
          nextAutoAllowedAtMs,
        };
      }
      if (
        this.lastAutoReframeAtMs !== null &&
        nowMs - this.lastAutoReframeAtMs < SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS
      ) {
        return {
          applied: false,
          reason: 'auto_throttled',
          shot: this.targetShot,
          nextAutoAllowedAtMs,
        };
      }
      this.lastAutoReframeAtMs = nowMs;
    }

    const preset = SOLAVIS_CAMERA_PRESETS[request.presetId];
    const requestedMs = request.transitionMs ?? preset.transitionMs;
    const transitionDurationMs = request.prefersReducedMotion
      ? 0
      : clamp(requestedMs, 0, SOLAVIS_DIRECTOR_MAX_TRANSITION_MS);

    this.fromPose = this.getCurrentPose();
    const targetPose = computeSolavisCameraPose(preset);
    this.durationMs = transitionDurationMs;
    this.elapsedMs = transitionDurationMs === 0 ? 1 : 0;
    this.targetShot = {
      presetId: preset.id,
      targetId:
        typeof request.targetId === 'string' && request.targetId.trim()
          ? request.targetId.trim().slice(0, 128)
          : null,
      manual: request.manual,
      appliedAtMs: nowMs,
      transitionDurationMs,
      pose: targetPose,
    };

    return {
      applied: true,
      reason: 'ok',
      shot: this.targetShot,
      nextAutoAllowedAtMs: this.getNextAutoAllowedAtMs(),
    };
  }

  step(dtSec: number): SolavisDirectorPose {
    if (this.durationMs > 0 && this.elapsedMs < this.durationMs) {
      const clampedDt = clamp(dtSec, 0, 0.25);
      this.elapsedMs = Math.min(this.durationMs, this.elapsedMs + clampedDt * 1000);
    }
    return this.getCurrentPose();
  }
}
