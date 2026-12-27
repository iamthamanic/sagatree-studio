/**
 * moods — 1-click synchronized Mood presets and crossfade controller for Solavis Stage (`#1464`).
 * Location: src/infrastructure/solavis-engine/moods.ts
 *
 * Crossfades lighting, IBL tint/intensity, fog, PostFX, and SolavisAudio (#1462)
 * together within <= 900 ms (instant snap when `prefersReducedMotion` is true).
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import type * as THREE from 'three';
import type { SolavisAudio } from './audio';
import type {
  SolavisAcousticPresetId,
  SolavisProceduralSoundId,
} from './audio-presets';

export const SOLAVIS_MOOD_MAX_CROSSFADE_MS = 900;
export const SOLAVIS_MOOD_DEFAULT_CROSSFADE_MS = 650;

export type SolavisMoodId = 'day' | 'tavern' | 'storm' | 'crypt' | 'combat_alarm';

export interface SolavisMoodLightingTarget {
  readonly keyColorHex: string;
  readonly keyIntensity: number;
  readonly ambientColorHex: string;
  readonly ambientIntensity: number;
  readonly hemisphereSkyHex: string;
  readonly hemisphereGroundHex: string;
}

export interface SolavisMoodIblTarget {
  readonly iblTintHex: string;
  readonly iblIntensity: number;
}

export interface SolavisMoodFogTarget {
  readonly fogColorHex: string;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly fogDensity: number;
}

export interface SolavisMoodPostFxTarget {
  readonly bloomStrength: number;
  readonly bloomThreshold: number;
  readonly exposure: number;
  readonly vignetteStrength: number;
}

export interface SolavisMoodAudioTarget {
  readonly acousticPreset: SolavisAcousticPresetId;
  readonly baseSound: SolavisProceduralSoundId;
  readonly envSounds: readonly SolavisProceduralSoundId[];
  readonly baseGain: number;
  readonly envGain: number;
}

export interface SolavisMoodPreset {
  readonly id: SolavisMoodId;
  readonly labelDe: string;
  readonly shortLabelDe: string;
  readonly lighting: SolavisMoodLightingTarget;
  readonly ibl: SolavisMoodIblTarget;
  readonly fog: SolavisMoodFogTarget;
  readonly postFx: SolavisMoodPostFxTarget;
  readonly audio: SolavisMoodAudioTarget;
  readonly accentHex: string;
  readonly surfaceTintHex: string;
}

export interface SolavisMoodFrame {
  readonly activeMoodId: SolavisMoodId;
  readonly targetMoodId: SolavisMoodId;
  readonly progress: number;
  readonly isTransitioning: boolean;
  readonly durationMs: number;
  readonly lighting: SolavisMoodLightingTarget;
  readonly ibl: SolavisMoodIblTarget;
  readonly fog: SolavisMoodFogTarget;
  readonly postFx: SolavisMoodPostFxTarget;
  readonly audio: SolavisMoodAudioTarget;
  readonly accentHex: string;
  readonly surfaceTintHex: string;
}

export const SOLAVIS_MOOD_IDS: readonly SolavisMoodId[] = [
  'day',
  'tavern',
  'storm',
  'crypt',
  'combat_alarm',
] as const;

export const SOLAVIS_MOOD_PRESETS: Readonly<Record<SolavisMoodId, SolavisMoodPreset>> = {
  day: {
    id: 'day',
    labelDe: 'Tag',
    shortLabelDe: 'Tag',
    lighting: {
      keyColorHex: '#FFF6E5',
      keyIntensity: 2.35,
      ambientColorHex: '#BFD7EA',
      ambientIntensity: 0.72,
      hemisphereSkyHex: '#8EC5E8',
      hemisphereGroundHex: '#5E5343',
    },
    ibl: {
      iblTintHex: '#FFFFFF',
      iblIntensity: 1.0,
    },
    fog: {
      fogColorHex: '#CBDCE8',
      fogNear: 28,
      fogFar: 180,
      fogDensity: 0.004,
    },
    postFx: {
      bloomStrength: 0.14,
      bloomThreshold: 0.92,
      exposure: 1.05,
      vignetteStrength: 0.08,
    },
    audio: {
      acousticPreset: 'open_sky',
      baseSound: 'wind',
      envSounds: [],
      baseGain: 0.24,
      envGain: 0,
    },
    accentHex: '#097D92',
    surfaceTintHex: '#102430',
  },
  tavern: {
    id: 'tavern',
    labelDe: 'Taverne',
    shortLabelDe: 'Taverne',
    lighting: {
      keyColorHex: '#FFC27A',
      keyIntensity: 1.85,
      ambientColorHex: '#4E3422',
      ambientIntensity: 0.48,
      hemisphereSkyHex: '#B87842',
      hemisphereGroundHex: '#2B1B12',
    },
    ibl: {
      iblTintHex: '#FFD19C',
      iblIntensity: 0.78,
    },
    fog: {
      fogColorHex: '#3A281C',
      fogNear: 8,
      fogFar: 46,
      fogDensity: 0.018,
    },
    postFx: {
      bloomStrength: 0.26,
      bloomThreshold: 0.78,
      exposure: 0.98,
      vignetteStrength: 0.22,
    },
    audio: {
      acousticPreset: 'wood_tavern',
      baseSound: 'tavern_hearth',
      envSounds: ['fire'],
      baseGain: 0.34,
      envGain: 0.28,
    },
    accentHex: '#DBA038',
    surfaceTintHex: '#23170E',
  },
  storm: {
    id: 'storm',
    labelDe: 'Gewitter',
    shortLabelDe: 'Gewitter',
    lighting: {
      keyColorHex: '#B7CEEA',
      keyIntensity: 1.35,
      ambientColorHex: '#263448',
      ambientIntensity: 0.38,
      hemisphereSkyHex: '#4A617D',
      hemisphereGroundHex: '#151B24',
    },
    ibl: {
      iblTintHex: '#8FB2D9',
      iblIntensity: 0.62,
    },
    fog: {
      fogColorHex: '#1D2938',
      fogNear: 10,
      fogFar: 64,
      fogDensity: 0.022,
    },
    postFx: {
      bloomStrength: 0.3,
      bloomThreshold: 0.76,
      exposure: 0.9,
      vignetteStrength: 0.3,
    },
    audio: {
      acousticPreset: 'open_sky',
      baseSound: 'rain',
      envSounds: ['wind', 'thunder_rumble'],
      baseGain: 0.42,
      envGain: 0.26,
    },
    accentHex: '#4A89B8',
    surfaceTintHex: '#0F1824',
  },
  crypt: {
    id: 'crypt',
    labelDe: 'Krypta',
    shortLabelDe: 'Krypta',
    lighting: {
      keyColorHex: '#8EB3A8',
      keyIntensity: 1.05,
      ambientColorHex: '#141D21',
      ambientIntensity: 0.28,
      hemisphereSkyHex: '#29403C',
      hemisphereGroundHex: '#090D10',
    },
    ibl: {
      iblTintHex: '#6F998F',
      iblIntensity: 0.42,
    },
    fog: {
      fogColorHex: '#111A1D',
      fogNear: 4,
      fogFar: 28,
      fogDensity: 0.036,
    },
    postFx: {
      bloomStrength: 0.24,
      bloomThreshold: 0.72,
      exposure: 0.84,
      vignetteStrength: 0.36,
    },
    audio: {
      acousticPreset: 'stone_crypt',
      baseSound: 'crypt_drone',
      envSounds: ['chains_distant'],
      baseGain: 0.38,
      envGain: 0.2,
    },
    accentHex: '#2A7A70',
    surfaceTintHex: '#091214',
  },
  combat_alarm: {
    id: 'combat_alarm',
    labelDe: 'Kampf / Alarm-Neon',
    shortLabelDe: 'Kampf',
    lighting: {
      keyColorHex: '#FF6B5E',
      keyIntensity: 2.1,
      ambientColorHex: '#2C1420',
      ambientIntensity: 0.36,
      hemisphereSkyHex: '#A6333F',
      hemisphereGroundHex: '#111824',
    },
    ibl: {
      iblTintHex: '#FF8478',
      iblIntensity: 0.72,
    },
    fog: {
      fogColorHex: '#1C1018',
      fogNear: 6,
      fogFar: 42,
      fogDensity: 0.024,
    },
    postFx: {
      bloomStrength: 0.44,
      bloomThreshold: 0.64,
      exposure: 1.02,
      vignetteStrength: 0.32,
    },
    audio: {
      acousticPreset: 'cyber_hall',
      baseSound: 'cyber_hum',
      envSounds: ['thunder_rumble'],
      baseGain: 0.4,
      envGain: 0.22,
    },
    accentHex: '#D44E4A',
    surfaceTintHex: '#210D10',
  },
};

export function isSolavisMoodId(value: unknown): value is SolavisMoodId {
  return (
    typeof value === 'string' &&
    (SOLAVIS_MOOD_IDS as readonly string[]).includes(value)
  );
}

export function getSolavisMoodPreset(id: SolavisMoodId): SolavisMoodPreset {
  return SOLAVIS_MOOD_PRESETS[id];
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return [0, 0, 0];
  return [
    Number.parseInt(cleaned.slice(0, 2), 16),
    Number.parseInt(cleaned.slice(2, 4), 16),
    Number.parseInt(cleaned.slice(4, 6), 16),
  ];
}

function toHexByte(n: number): string {
  return Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0').toUpperCase();
}

export function lerpSolavisHexColor(fromHex: string, toHex: string, t: number): string {
  const alpha = clamp(t, 0, 1);
  const a = parseHexRgb(fromHex);
  const b = parseHexRgb(toHex);
  return `#${toHexByte(lerp(a[0], b[0], alpha))}${toHexByte(lerp(a[1], b[1], alpha))}${toHexByte(lerp(a[2], b[2], alpha))}`;
}

export function interpolateSolavisMoodPresets(
  from: SolavisMoodPreset,
  to: SolavisMoodPreset,
  rawT: number,
  durationMs: number,
): SolavisMoodFrame {
  const progress = clamp(rawT, 0, 1);
  // Cubic smoothstep for bounded ease-in-out interpolation.
  const t = progress * progress * (3 - 2 * progress);
  return {
    activeMoodId: progress >= 1 ? to.id : from.id,
    targetMoodId: to.id,
    progress,
    isTransitioning: progress < 1,
    durationMs,
    lighting: {
      keyColorHex: lerpSolavisHexColor(from.lighting.keyColorHex, to.lighting.keyColorHex, t),
      keyIntensity: lerp(from.lighting.keyIntensity, to.lighting.keyIntensity, t),
      ambientColorHex: lerpSolavisHexColor(from.lighting.ambientColorHex, to.lighting.ambientColorHex, t),
      ambientIntensity: lerp(from.lighting.ambientIntensity, to.lighting.ambientIntensity, t),
      hemisphereSkyHex: lerpSolavisHexColor(from.lighting.hemisphereSkyHex, to.lighting.hemisphereSkyHex, t),
      hemisphereGroundHex: lerpSolavisHexColor(from.lighting.hemisphereGroundHex, to.lighting.hemisphereGroundHex, t),
    },
    ibl: {
      iblTintHex: lerpSolavisHexColor(from.ibl.iblTintHex, to.ibl.iblTintHex, t),
      iblIntensity: lerp(from.ibl.iblIntensity, to.ibl.iblIntensity, t),
    },
    fog: {
      fogColorHex: lerpSolavisHexColor(from.fog.fogColorHex, to.fog.fogColorHex, t),
      fogNear: lerp(from.fog.fogNear, to.fog.fogNear, t),
      fogFar: lerp(from.fog.fogFar, to.fog.fogFar, t),
      fogDensity: lerp(from.fog.fogDensity, to.fog.fogDensity, t),
    },
    postFx: {
      bloomStrength: lerp(from.postFx.bloomStrength, to.postFx.bloomStrength, t),
      bloomThreshold: lerp(from.postFx.bloomThreshold, to.postFx.bloomThreshold, t),
      exposure: lerp(from.postFx.exposure, to.postFx.exposure, t),
      vignetteStrength: lerp(from.postFx.vignetteStrength, to.postFx.vignetteStrength, t),
    },
    audio: to.audio,
    accentHex: lerpSolavisHexColor(from.accentHex, to.accentHex, t),
    surfaceTintHex: lerpSolavisHexColor(from.surfaceTintHex, to.surfaceTintHex, t),
  };
}

export interface SolavisMoodThreeTargets {
  readonly scene?: {
    fog?: (THREE.Fog | THREE.FogExp2 | null);
    environmentIntensity?: number;
  } | null;
  readonly keyLight?: {
    color?: { set(hex: string): unknown };
    intensity?: number;
  } | null;
  readonly ambientLight?: {
    color?: { set(hex: string): unknown };
    intensity?: number;
  } | null;
  readonly hemisphereLight?: {
    color?: { set(hex: string): unknown };
    groundColor?: { set(hex: string): unknown };
    intensity?: number;
  } | null;
  readonly postFx?: {
    setBloomParams?(params: { strength?: number; threshold?: number }): void;
  } | null;
  readonly renderer?: {
    toneMappingExposure?: number;
  } | null;
}

export class SolavisMoodController {
  private fromPreset: SolavisMoodPreset;
  private targetPreset: SolavisMoodPreset;
  private elapsedMs = 0;
  private durationMs = 0;
  private activeEnvIds = new Set<string>();

  constructor(initialMoodId: SolavisMoodId = 'day') {
    const preset = SOLAVIS_MOOD_PRESETS[initialMoodId];
    this.fromPreset = preset;
    this.targetPreset = preset;
  }

  getTargetMoodId(): SolavisMoodId {
    return this.targetPreset.id;
  }

  setMood(
    moodId: SolavisMoodId,
    options?: {
      readonly durationMs?: number;
      readonly prefersReducedMotion?: boolean;
      readonly audio?: SolavisAudio | null;
    },
  ): SolavisMoodFrame {
    const currentFrame = this.getFrame();
    const nextPreset = SOLAVIS_MOOD_PRESETS[moodId];
    const requestedMs = options?.durationMs ?? SOLAVIS_MOOD_DEFAULT_CROSSFADE_MS;
    const effectiveMs =
      options?.prefersReducedMotion || requestedMs <= 0
        ? 0
        : clamp(requestedMs, 0, SOLAVIS_MOOD_MAX_CROSSFADE_MS);

    this.fromPreset = {
      id: currentFrame.activeMoodId,
      labelDe: SOLAVIS_MOOD_PRESETS[currentFrame.activeMoodId].labelDe,
      shortLabelDe: SOLAVIS_MOOD_PRESETS[currentFrame.activeMoodId].shortLabelDe,
      lighting: currentFrame.lighting,
      ibl: currentFrame.ibl,
      fog: currentFrame.fog,
      postFx: currentFrame.postFx,
      audio: currentFrame.audio,
      accentHex: currentFrame.accentHex,
      surfaceTintHex: currentFrame.surfaceTintHex,
    };
    this.targetPreset = nextPreset;
    this.durationMs = effectiveMs;
    this.elapsedMs = effectiveMs === 0 ? 1 : 0;

    if (options?.audio) {
      this.syncAudio(options.audio, effectiveMs / 1000);
    }
    return this.getFrame();
  }

  step(dtSec: number): SolavisMoodFrame {
    if (this.durationMs > 0 && this.elapsedMs < this.durationMs) {
      const clampedDt = clamp(dtSec, 0, 0.25);
      this.elapsedMs = Math.min(this.durationMs, this.elapsedMs + clampedDt * 1000);
    }
    return this.getFrame();
  }

  getFrame(): SolavisMoodFrame {
    const rawT = this.durationMs <= 0 ? 1 : this.elapsedMs / this.durationMs;
    return interpolateSolavisMoodPresets(
      this.fromPreset,
      this.targetPreset,
      rawT,
      this.durationMs,
    );
  }

  syncAudio(audio: SolavisAudio | null, fadeSec = 0.4): void {
    if (!audio) return;
    const safeFade = clamp(fadeSec, 0, SOLAVIS_MOOD_MAX_CROSSFADE_MS / 1000);
    const { audio: target } = this.targetPreset;

    audio.setAcousticPreset(target.acousticPreset, safeFade);
    audio.setBaseAmbience({
      id: `mood-base-${this.targetPreset.id}`,
      sound: target.baseSound,
      volume: target.baseGain,
      loop: true,
      fadeSec: safeFade,
    });

    const nextIds = new Set<string>();
    for (const sound of target.envSounds.slice(0, 2)) {
      const layerId = `mood-env-${sound}`;
      nextIds.add(layerId);
      audio.setEnvironmentalLayer({
        id: layerId,
        sound,
        volume: target.envGain,
        loop: true,
        fadeSec: safeFade,
      });
    }
    for (const oldId of this.activeEnvIds) {
      if (!nextIds.has(oldId)) {
        audio.removeEnvironmentalLayer(oldId, safeFade);
      }
    }
    this.activeEnvIds = nextIds;
  }

  applyToThreeScene(targets: SolavisMoodThreeTargets): SolavisMoodFrame {
    const frame = this.getFrame();
    if (targets.keyLight) {
      targets.keyLight.color?.set(frame.lighting.keyColorHex);
      if (typeof targets.keyLight.intensity === 'number') {
        targets.keyLight.intensity = frame.lighting.keyIntensity;
      }
    }
    if (targets.ambientLight) {
      targets.ambientLight.color?.set(frame.lighting.ambientColorHex);
      if (typeof targets.ambientLight.intensity === 'number') {
        targets.ambientLight.intensity = frame.lighting.ambientIntensity;
      }
    }
    if (targets.hemisphereLight) {
      targets.hemisphereLight.color?.set(frame.lighting.hemisphereSkyHex);
      targets.hemisphereLight.groundColor?.set(frame.lighting.hemisphereGroundHex);
    }
    if (targets.scene) {
      if (typeof targets.scene.environmentIntensity === 'number') {
        targets.scene.environmentIntensity = frame.ibl.iblIntensity;
      }
      const fog = targets.scene.fog;
      if (fog) {
        fog.color.set(frame.fog.fogColorHex);
        if ('near' in fog && 'far' in fog) {
          fog.near = frame.fog.fogNear;
          fog.far = frame.fog.fogFar;
        } else if ('density' in fog) {
          fog.density = frame.fog.fogDensity;
        }
      }
    }
    if (targets.postFx?.setBloomParams) {
      targets.postFx.setBloomParams({
        strength: frame.postFx.bloomStrength,
        threshold: frame.postFx.bloomThreshold,
      });
    }
    if (targets.renderer && typeof targets.renderer.toneMappingExposure === 'number') {
      targets.renderer.toneMappingExposure = frame.postFx.exposure;
    }
    return frame;
  }
}
