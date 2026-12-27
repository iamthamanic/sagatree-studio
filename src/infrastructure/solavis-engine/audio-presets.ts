/**
 * audio-presets — Room acoustics presets, deterministic procedural audio generators,
 * and pure mixer math for Solavis Audio (`#1462`, IV-16 / §13).
 * Location: src/infrastructure/solavis-engine/audio-presets.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 * 100% offline procedural Web Audio (0 KB external downloads / zero CDN fetches).
 */

export const SOLAVIS_AUDIO_LAYER_BUDGET = {
  base: 1,
  env: 2,
  focal: 1,
  maxTotal: 4,
} as const;

export type SolavisAcousticPresetId =
  | 'open_sky'
  | 'wood_tavern'
  | 'stone_crypt'
  | 'cyber_hall';

export type SolavisProceduralSoundId =
  | 'wind'
  | 'rain'
  | 'fire'
  | 'ocean'
  | 'crypt_drone'
  | 'tavern_hearth'
  | 'cyber_hum'
  | 'thunder_rumble'
  | 'chains_distant'
  | 'door_creak';

export interface SolavisAcousticPreset {
  readonly id: SolavisAcousticPresetId;
  readonly labelDe: string;
  readonly decaySec: number;
  readonly preDelaySec: number;
  readonly wetMix: number;
  readonly highCutHz: number;
  readonly earlyReflectionGain: number;
}

export const SOLAVIS_ACOUSTIC_PRESETS: Readonly<
  Record<SolavisAcousticPresetId, SolavisAcousticPreset>
> = {
  open_sky: {
    id: 'open_sky',
    labelDe: 'Offener Himmel',
    decaySec: 0.45,
    preDelaySec: 0.015,
    wetMix: 0.12,
    highCutHz: 5200,
    earlyReflectionGain: 0.08,
  },
  wood_tavern: {
    id: 'wood_tavern',
    labelDe: 'Holztaverne',
    decaySec: 1.05,
    preDelaySec: 0.018,
    wetMix: 0.28,
    highCutHz: 3400,
    earlyReflectionGain: 0.24,
  },
  stone_crypt: {
    id: 'stone_crypt',
    labelDe: 'Steinkrypta',
    decaySec: 2.6,
    preDelaySec: 0.032,
    wetMix: 0.46,
    highCutHz: 2600,
    earlyReflectionGain: 0.34,
  },
  cyber_hall: {
    id: 'cyber_hall',
    labelDe: 'Cyber-Halle',
    decaySec: 1.85,
    preDelaySec: 0.025,
    wetMix: 0.36,
    highCutHz: 6200,
    earlyReflectionGain: 0.28,
  },
};

export interface SolavisAudioBufferLike {
  readonly sampleRate: number;
  readonly length: number;
  readonly numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

export interface SolavisAudioBufferFactory {
  readonly sampleRate: number;
  createBuffer(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): SolavisAudioBufferLike;
}

export function dbToLinearGain(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
}

/**
 * Resolves the ducking gain applied to ambience/environmental buses during active voice.
 * Clamps attenuation to the 4–6 dB range specified in `#1462` (default `-5 dB` ≈ `0.562`).
 */
export function resolveSolavisDuckingGain(
  voiceActiveOrLevel: boolean | number,
  duckDb = -5,
): number {
  const clampedDb = -Math.min(6, Math.max(4, Math.abs(Number.isFinite(duckDb) ? duckDb : 5)));
  const level =
    typeof voiceActiveOrLevel === 'boolean'
      ? voiceActiveOrLevel
        ? 1
        : 0
      : Number.isFinite(voiceActiveOrLevel)
        ? Math.min(1, Math.max(0, voiceActiveOrLevel))
        : 0;
  if (level <= 0) return 1;
  const target = dbToLinearGain(clampedDb);
  return 1 + (target - 1) * level;
}

/**
 * Deterministic lowpass cutoff for occluded sources (e.g. behind closed doors / Fog of War).
 */
export function resolveSolavisOcclusionCutoffHz(
  occluded: boolean,
  openHz = 20000,
  occludedHz = 550,
): number {
  const safeOpen = Math.max(200, Math.min(22050, Number.isFinite(openHz) ? openHz : 20000));
  const safeOccluded = Math.max(120, Math.min(safeOpen, Number.isFinite(occludedHz) ? occludedHz : 550));
  return occluded ? safeOccluded : safeOpen;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function presetSeed(presetId: SolavisAcousticPresetId): number {
  switch (presetId) {
    case 'open_sky':
      return 0x10a1;
    case 'wood_tavern':
      return 0x20b2;
    case 'stone_crypt':
      return 0x30c3;
    case 'cyber_hall':
      return 0x40d4;
  }
}

/**
 * Synthesizes a deterministic stereo impulse response for `ConvolverNode` (0 KB network load).
 */
export function generateSolavisImpulseResponse(
  ctx: SolavisAudioBufferFactory,
  presetId: SolavisAcousticPresetId,
): SolavisAudioBufferLike {
  const preset = SOLAVIS_ACOUSTIC_PRESETS[presetId];
  const sampleRate = Math.max(8000, Math.floor(ctx.sampleRate || 44100));
  const length = Math.max(128, Math.floor(sampleRate * preset.decaySec));
  const preDelaySamples = Math.min(length - 1, Math.floor(sampleRate * preset.preDelaySec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const rand = createSeededRandom(presetSeed(presetId));

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    const damp = presetId === 'cyber_hall' ? 0.58 : presetId === 'open_sky' ? 0.42 : 0.25;
    for (let i = preDelaySamples; i < length; i += 1) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const env = Math.pow(1 - t, presetId === 'open_sky' ? 3.2 : presetId === 'stone_crypt' ? 2.1 : 2.6);
      const noise = rand() * 2 - 1;
      lpState += damp * (noise - lpState);
      data[i] = lpState * env * 0.65;
    }
    const earlyIdx = Math.min(length - 1, preDelaySamples + Math.floor(sampleRate * (0.012 + ch * 0.007)));
    data[earlyIdx] += preset.earlyReflectionGain;
    const secondIdx = Math.min(length - 1, preDelaySamples + Math.floor(sampleRate * (0.029 + ch * 0.011)));
    data[secondIdx] += preset.earlyReflectionGain * 0.55;
  }
  return buffer;
}

function soundDurationSec(soundId: SolavisProceduralSoundId): number {
  switch (soundId) {
    case 'thunder_rumble':
      return 3.2;
    case 'chains_distant':
      return 1.8;
    case 'door_creak':
      return 1.1;
    default:
      return 2.5;
  }
}

/**
 * Generates deterministic seamless procedural loops and focal one-shots (0 KB external load).
 */
export function generateSolavisProceduralBuffer(
  ctx: SolavisAudioBufferFactory,
  soundId: SolavisProceduralSoundId,
): SolavisAudioBufferLike {
  const sampleRate = Math.max(8000, Math.floor(ctx.sampleRate || 44100));
  const duration = soundDurationSec(soundId);
  const length = Math.max(256, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);
  const seed = Array.from(soundId).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rand = createSeededRandom(seed);

  let brown = 0;
  let pink = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const u = i / length;
    const white = rand() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    pink = 0.92 * pink + 0.08 * white;
    let sample = 0;

    switch (soundId) {
      case 'wind': {
        const swell = 0.55 + 0.45 * Math.sin(2 * Math.PI * u * 2);
        sample = pink * swell * 0.55;
        break;
      }
      case 'rain': {
        const drop = rand() > 0.996 ? (rand() * 2 - 1) * 0.45 : 0;
        sample = (white * 0.14 + pink * 0.35 + drop) * 0.65;
        break;
      }
      case 'fire':
      case 'tavern_hearth': {
        const crackle = rand() > 0.9975 ? (rand() * 2 - 1) * 0.65 : 0;
        const warmth = Math.sin(2 * Math.PI * 52 * t) * 0.06;
        sample = brown * 0.8 + warmth + crackle;
        break;
      }
      case 'ocean': {
        const wave = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * u), 1.6);
        sample = (brown * 1.15 + pink * 0.2) * wave * 0.7;
        break;
      }
      case 'crypt_drone': {
        const hum =
          Math.sin(2 * Math.PI * 46 * t) * 0.22 +
          Math.sin(2 * Math.PI * 69 * t) * 0.12 +
          Math.sin(2 * Math.PI * 92.4 * t) * 0.06;
        sample = hum + brown * 0.35;
        break;
      }
      case 'cyber_hum': {
        const lfo = 0.8 + 0.2 * Math.sin(2 * Math.PI * u * 3);
        sample =
          (Math.sin(2 * Math.PI * 60 * t) * 0.18 +
            Math.sin(2 * Math.PI * 120 * t) * 0.09 +
            pink * 0.12) *
          lfo;
        break;
      }
      case 'thunder_rumble': {
        const env = Math.exp(-t * 1.35) * Math.min(1, t * 18);
        sample = (brown * 2.2 + white * 0.15) * env;
        break;
      }
      case 'chains_distant': {
        const burst = (Math.sin(2 * Math.PI * 4.5 * t) > 0.45 ? 1 : 0.15) * Math.exp(-t * 1.2);
        const metallic = Math.sin(2 * Math.PI * 1420 * t) * 0.18 + Math.sin(2 * Math.PI * 2130 * t) * 0.12;
        sample = (metallic + white * 0.14) * burst;
        break;
      }
      case 'door_creak': {
        const env = Math.sin(Math.PI * u);
        const freq = 190 + 95 * Math.sin(2 * Math.PI * u * 2.5);
        sample = (Math.sin(2 * Math.PI * freq * t) * 0.22 + white * 0.06) * env;
        break;
      }
    }

    // Apply tiny crossfade edge envelope on loops to prevent seam clicks.
    const isOneShot =
      soundId === 'thunder_rumble' || soundId === 'chains_distant' || soundId === 'door_creak';
    if (!isOneShot) {
      const fadeSamples = Math.min(Math.floor(sampleRate * 0.04), Math.floor(length * 0.1));
      if (i < fadeSamples) sample *= i / Math.max(1, fadeSamples);
      else if (i >= length - fadeSamples) sample *= (length - 1 - i) / Math.max(1, fadeSamples);
    }
    out[i] = Math.max(-1, Math.min(1, sample));
  }
  return buffer;
}
