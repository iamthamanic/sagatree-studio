/**
 * SagaTree Avatar Morph Contract v1 — pure domain (no Three / React).
 * Location: src/domains/character/avatar/morph-contract.ts
 *
 * Single source of body/face morph keys, ranges, defaults, DE UI metadata,
 * validation, preset merge, and legacy CharacterAvatarDto migration.
 * Capabilities are derived — never accepted from client claims.
 */

import type { CharacterAvatarDto } from '../domain/character.entity';
import {
  AGE_YEARS_DEFAULT,
  AGE_YEARS_MAX,
  AGE_YEARS_MIN,
  AVATAR_MORPH_BODY_KEYS,
  AVATAR_MORPH_FACE_KEYS,
  BODY_LABELS_DE,
  FACE_LABELS_DE,
  ageYearsToMorphWeight,
  clampAgeYears,
  clampHeightMeters,
  heightMetersToBodyHeightMorph,
  morphWeightToAgeYears,
  type AvatarMorphBodyKey,
  type AvatarMorphFaceKey,
  type AvatarMorphParamKey,
} from './morph-sculptor-catalog';

export { AVATAR_MORPH_BODY_KEYS, AVATAR_MORPH_FACE_KEYS };
export type { AvatarMorphBodyKey, AvatarMorphFaceKey, AvatarMorphParamKey };

export const MORPH_CONTRACT_VERSION = 'SagaTreeAvatarMorphV1' as const;

export type AvatarMorphCapabilityFlag = 'morph-body-v1' | 'morph-face-v1';

export type AvatarMorphParamGroup = 'body' | 'face';

/** Machine-readable field metadata for #215 body/face editors. */
export interface AvatarMorphParamMeta {
  key: AvatarMorphParamKey;
  group: AvatarMorphParamGroup;
  labelDe: string;
  min: -1;
  max: 1;
  default: 0;
  step: number;
}

export type AvatarMorphBodyValues = Readonly<Record<AvatarMorphBodyKey, number>>;
export type AvatarMorphFaceValues = Readonly<Record<AvatarMorphFaceKey, number>>;

export interface AvatarMorphColorsV1 {
  skin: string;
  eyes: string;
  hair: string;
}

/** Trait-ID slots (catalog IDs from #4) — not free-form strings from untrusted UI. */
export interface AvatarMorphTraitSlotsV1 {
  markings: readonly string[];
  scars: readonly string[];
  cybernetics: readonly string[];
}

export interface SagaTreeAvatarMorphStateV1 {
  contractVersion: typeof MORPH_CONTRACT_VERSION;
  body: AvatarMorphBodyValues;
  face: AvatarMorphFaceValues;
  colors: AvatarMorphColorsV1;
  traits: AvatarMorphTraitSlotsV1;
  /** Optional CC-01 age morph (`0..1`, default `0`). Drives `sd_age` when present. */
  age?: number;
  /** Real-world age in years (`0..1000`, default `28`). Synced with `age` (`0..1`). */
  ageYears?: number;
  /** Real-world stature in meters (`0.45..5.00`, default `1.75`). Synced with `body.height` & D&D size bands. */
  heightMeters?: number;
}

export interface AvatarMorphCapabilities {
  flags: readonly AvatarMorphCapabilityFlag[];
}

export interface AvatarMorphValidationResult {
  ok: boolean;
  state: SagaTreeAvatarMorphStateV1;
  /** Unknown keys that were ignored (fail-safe). */
  ignoredKeys: readonly string[];
  /** Human-readable DE reasons when values were clamped/rejected. */
  warnings: readonly string[];
}

const DEFAULT_SKIN = '#F5E6D3';
const DEFAULT_EYES = '#3A2F28';
const DEFAULT_HAIR = '#000000';
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const MAX_TRAIT_IDS = 16;
const TRAIT_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function buildParamMeta(
  keys: readonly AvatarMorphParamKey[],
  group: AvatarMorphParamGroup,
  labels: Readonly<Record<string, string>>,
): readonly AvatarMorphParamMeta[] {
  return keys.map((key) => ({
    key,
    group,
    labelDe: labels[key] ?? key,
    min: -1 as const,
    max: 1 as const,
    default: 0,
    step: 0.05,
  }));
}

export const AVATAR_MORPH_BODY_META: readonly AvatarMorphParamMeta[] = buildParamMeta(
  AVATAR_MORPH_BODY_KEYS,
  'body',
  BODY_LABELS_DE,
);

export const AVATAR_MORPH_FACE_META: readonly AvatarMorphParamMeta[] = buildParamMeta(
  AVATAR_MORPH_FACE_KEYS,
  'face',
  FACE_LABELS_DE,
);

export const AVATAR_MORPH_PARAM_META: readonly AvatarMorphParamMeta[] = [
  ...AVATAR_MORPH_BODY_META,
  ...AVATAR_MORPH_FACE_META,
];

function zeroBody(): AvatarMorphBodyValues {
  const out = {} as Record<AvatarMorphBodyKey, number>;
  for (const key of AVATAR_MORPH_BODY_KEYS) out[key] = 0;
  return out;
}

function zeroFace(): AvatarMorphFaceValues {
  const out = {} as Record<AvatarMorphFaceKey, number>;
  for (const key of AVATAR_MORPH_FACE_KEYS) out[key] = 0;
  return out;
}

export function createDefaultAvatarMorphState(): SagaTreeAvatarMorphStateV1 {
  return {
    contractVersion: MORPH_CONTRACT_VERSION,
    body: zeroBody(),
    face: zeroFace(),
    colors: { skin: DEFAULT_SKIN, eyes: DEFAULT_EYES, hair: DEFAULT_HAIR },
    traits: { markings: [], scars: [], cybernetics: [] },
    age: 0,
    ageYears: AGE_YEARS_DEFAULT,
  };
}

export function isAvatarMorphBodyKey(value: string): value is AvatarMorphBodyKey {
  return (AVATAR_MORPH_BODY_KEYS as readonly string[]).includes(value);
}

export function isAvatarMorphFaceKey(value: string): value is AvatarMorphFaceKey {
  return (AVATAR_MORPH_FACE_KEYS as readonly string[]).includes(value);
}

export function isAvatarMorphParamKey(value: string): value is AvatarMorphParamKey {
  return isAvatarMorphBodyKey(value) || isAvatarMorphFaceKey(value);
}

export function getAvatarMorphParamMeta(key: AvatarMorphParamKey): AvatarMorphParamMeta {
  const found = AVATAR_MORPH_PARAM_META.find((entry) => entry.key === key);
  if (!found) {
    throw new Error(`Unknown morph param: ${key}`);
  }
  return found;
}

function clampUnitValue(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampMorphValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < -1) return -1;
  if (value > 1) return 1;
  return value;
}

/** Map legacy 0–100 slider to morph [-1,1] with 50 → 0. */
export function legacySliderToMorph(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return clampMorphValue((value - 50) / 50);
}

export function morphToLegacySlider(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round((clampMorphValue(value) + 1) * 50)));
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  return trimmed.toUpperCase();
}

function sanitizeTraitIds(value: unknown, warnings: string[], slot: string): readonly string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    warnings.push(`${slot}: ungültige Trait-Liste ignoriert`);
    return [];
  }
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') {
      warnings.push(`${slot}: ungültige Trait-ID ignoriert`);
      continue;
    }
    const id = entry.trim().toLowerCase();
    if (!TRAIT_ID_RE.test(id)) {
      warnings.push(`${slot}: ungültige Trait-ID ignoriert`);
      continue;
    }
    if (out.includes(id)) continue;
    if (out.length >= MAX_TRAIT_IDS) {
      warnings.push(`${slot}: maximale Anzahl Trait-IDs erreicht`);
      break;
    }
    out.push(id);
  }
  return out;
}

function applyBodyPartial(
  base: AvatarMorphBodyValues,
  partial: Record<string, unknown> | undefined,
  ignored: string[],
  warnings: string[],
): AvatarMorphBodyValues {
  const next = { ...base };
  if (!partial || typeof partial !== 'object') return next;
  for (const [key, raw] of Object.entries(partial)) {
    if (!isAvatarMorphBodyKey(key)) {
      ignored.push(`body.${key}`);
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      warnings.push(`Körperparameter ${BODY_LABELS_DE[key]} ungültig — Default 0`);
      next[key] = 0;
      continue;
    }
    const clamped = clampMorphValue(raw);
    if (clamped !== raw) {
      warnings.push(`Körperparameter ${BODY_LABELS_DE[key]} auf gültigen Bereich begrenzt`);
    }
    next[key] = clamped;
  }
  return next;
}

function applyFacePartial(
  base: AvatarMorphFaceValues,
  partial: Record<string, unknown> | undefined,
  ignored: string[],
  warnings: string[],
): AvatarMorphFaceValues {
  const next = { ...base };
  if (!partial || typeof partial !== 'object') return next;
  for (const [key, raw] of Object.entries(partial)) {
    if (!isAvatarMorphFaceKey(key)) {
      ignored.push(`face.${key}`);
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      warnings.push(`Gesichtsparameter ${FACE_LABELS_DE[key]} ungültig — Default 0`);
      next[key] = 0;
      continue;
    }
    const clamped = clampMorphValue(raw);
    if (clamped !== raw) {
      warnings.push(`Gesichtsparameter ${FACE_LABELS_DE[key]} auf gültigen Bereich begrenzt`);
    }
    next[key] = clamped;
  }
  return next;
}

/**
 * Validate/normalize untrusted morph input. Unknown keys are ignored (fail-safe).
 * Client-supplied capability flags are never accepted.
 */
export function validateAvatarMorphInput(input: unknown): AvatarMorphValidationResult {
  const warnings: string[] = [];
  const ignoredKeys: string[] = [];
  const base = createDefaultAvatarMorphState();

  if (input == null || typeof input !== 'object') {
    return { ok: true, state: base, ignoredKeys, warnings: ['Kein Morph-Zustand — Defaults'] };
  }

  const record = input as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (
      key === 'contractVersion' ||
      key === 'body' ||
      key === 'face' ||
      key === 'colors' ||
      key === 'traits' ||
      key === 'age' ||
      key === 'ageYears' ||
      key === 'heightMeters'
    ) {
      continue;
    }
    // Capabilities must never come from client — ignore silently as security boundary.
    if (key === 'capabilities' || key === 'flags' || key === 'morphCapabilities') {
      ignoredKeys.push(key);
      continue;
    }
    ignoredKeys.push(key);
  }

  if (
    record.contractVersion != null &&
    record.contractVersion !== MORPH_CONTRACT_VERSION
  ) {
    warnings.push('Unbekannte Morph-Vertragsversion — Defaults für fehlende Felder');
  }

  let body = applyBodyPartial(
    base.body,
    record.body as Record<string, unknown> | undefined,
    ignoredKeys,
    warnings,
  );
  const face = applyFacePartial(
    base.face,
    record.face as Record<string, unknown> | undefined,
    ignoredKeys,
    warnings,
  );

  const colorsRaw =
    record.colors && typeof record.colors === 'object'
      ? (record.colors as Record<string, unknown>)
      : {};
  const colors: AvatarMorphColorsV1 = {
    skin: normalizeHexColor(colorsRaw.skin, DEFAULT_SKIN),
    eyes: normalizeHexColor(colorsRaw.eyes, DEFAULT_EYES),
    hair: normalizeHexColor(colorsRaw.hair, DEFAULT_HAIR),
  };

  const traitsRaw =
    record.traits && typeof record.traits === 'object'
      ? (record.traits as Record<string, unknown>)
      : {};
  const traits: AvatarMorphTraitSlotsV1 = {
    markings: sanitizeTraitIds(traitsRaw.markings, warnings, 'Markierungen'),
    scars: sanitizeTraitIds(traitsRaw.scars, warnings, 'Narben'),
    cybernetics: sanitizeTraitIds(traitsRaw.cybernetics, warnings, 'Cybernetics'),
  };

  let age = 0;
  let ageYears = AGE_YEARS_DEFAULT;
  const hasAgeYears = record.ageYears !== undefined;
  const hasAge = record.age !== undefined;
  const validAge =
    hasAge && typeof record.age === 'number' && Number.isFinite(record.age)
      ? clampUnitValue(record.age)
      : undefined;
  if (hasAgeYears) {
    if (typeof record.ageYears !== 'number' || !Number.isFinite(record.ageYears)) {
      warnings.push('Alter (Jahre) ungültig — Fallback auf Alter/Default');
      if (validAge !== undefined) {
        age = validAge;
        ageYears = morphWeightToAgeYears(age);
      }
    } else {
      ageYears = clampAgeYears(record.ageYears);
      if (record.ageYears < AGE_YEARS_MIN || record.ageYears > AGE_YEARS_MAX) {
        warnings.push('Alter (Jahre) auf gültigen Bereich (0–1000) begrenzt');
      }
      age = ageYearsToMorphWeight(ageYears);
    }
  } else if (hasAge) {
    if (validAge === undefined) {
      warnings.push('Alter ungültig — Default 0');
    } else {
      age = validAge;
      if (age !== record.age) {
        warnings.push('Alter auf gültigen Bereich (0–1) begrenzt');
      }
      ageYears = morphWeightToAgeYears(age);
    }
  }

  let heightMeters: number | undefined;
  const rawBodyObj =
    record.body && typeof record.body === 'object' ? (record.body as Record<string, unknown>) : undefined;
  const hasBodyHeight = Boolean(
    rawBodyObj &&
      Object.prototype.hasOwnProperty.call(rawBodyObj, 'height') &&
      rawBodyObj.height !== undefined &&
      typeof rawBodyObj.height === 'number' &&
      Number.isFinite(rawBodyObj.height),
  );
  if (record.heightMeters !== undefined) {
    if (typeof record.heightMeters !== 'number' || !Number.isFinite(record.heightMeters)) {
      warnings.push('Körpergröße (m) ungültig — ignoriert');
    } else {
      heightMeters = clampHeightMeters(record.heightMeters);
      if (Math.abs(heightMeters - record.heightMeters) > 0.005) {
        warnings.push('Körpergröße auf gültigen Bereich (0,45–5,00 m) begrenzt');
      }
      if (!hasBodyHeight) {
        body = { ...body, height: heightMetersToBodyHeightMorph(heightMeters) };
      }
    }
  }

  return {
    ok: true,
    state: {
      contractVersion: MORPH_CONTRACT_VERSION,
      body,
      face,
      colors,
      traits,
      age,
      ageYears,
      ...(heightMeters !== undefined ? { heightMeters } : {}),
    },
    ignoredKeys,
    warnings,
  };
}

/**
 * Deterministic preset merge: base state, then overlay known keys only.
 * Overlay unknown keys ignored; never invents alternate destinations.
 */
export function mergeAvatarMorphPresets(
  baseInput: unknown,
  overlayInput: unknown,
): SagaTreeAvatarMorphStateV1 {
  const base = validateAvatarMorphInput(baseInput).state;
  const overlayResult = validateAvatarMorphInput(overlayInput);
  const overlay = overlayResult.state;

  const body = { ...base.body };
  const face = { ...base.face };

  // Overlay only keys that were explicitly present in the raw overlay object.
  const overlayRecord =
    overlayInput && typeof overlayInput === 'object'
      ? (overlayInput as Record<string, unknown>)
      : {};
  const overlayBody =
    overlayRecord.body && typeof overlayRecord.body === 'object'
      ? (overlayRecord.body as Record<string, unknown>)
      : {};
  const overlayFace =
    overlayRecord.face && typeof overlayRecord.face === 'object'
      ? (overlayRecord.face as Record<string, unknown>)
      : {};

  for (const key of AVATAR_MORPH_BODY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(overlayBody, key)) {
      body[key] = overlay.body[key];
    }
  }
  for (const key of AVATAR_MORPH_FACE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(overlayFace, key)) {
      face[key] = overlay.face[key];
    }
  }

  const colorsRaw =
    overlayRecord.colors && typeof overlayRecord.colors === 'object'
      ? (overlayRecord.colors as Record<string, unknown>)
      : null;
  const colors: AvatarMorphColorsV1 = {
    skin: colorsRaw && 'skin' in colorsRaw ? overlay.colors.skin : base.colors.skin,
    eyes: colorsRaw && 'eyes' in colorsRaw ? overlay.colors.eyes : base.colors.eyes,
    hair: colorsRaw && 'hair' in colorsRaw ? overlay.colors.hair : base.colors.hair,
  };

  const traitsRaw =
    overlayRecord.traits && typeof overlayRecord.traits === 'object'
      ? (overlayRecord.traits as Record<string, unknown>)
      : null;
  const traits: AvatarMorphTraitSlotsV1 = {
    markings:
      traitsRaw && 'markings' in traitsRaw ? overlay.traits.markings : base.traits.markings,
    scars: traitsRaw && 'scars' in traitsRaw ? overlay.traits.scars : base.traits.scars,
    cybernetics:
      traitsRaw && 'cybernetics' in traitsRaw
        ? overlay.traits.cybernetics
        : base.traits.cybernetics,
  };

  const hasOverlayAgeYears =
    Object.prototype.hasOwnProperty.call(overlayRecord, 'ageYears') &&
    overlayRecord.ageYears !== undefined;
  const hasOverlayAge =
    Object.prototype.hasOwnProperty.call(overlayRecord, 'age') &&
    overlayRecord.age !== undefined;
  const ageYears = hasOverlayAgeYears
    ? (overlay.ageYears ?? AGE_YEARS_DEFAULT)
    : hasOverlayAge
      ? morphWeightToAgeYears(overlay.age ?? 0)
      : (base.ageYears ?? AGE_YEARS_DEFAULT);
  const age = hasOverlayAgeYears
    ? ageYearsToMorphWeight(ageYears)
    : hasOverlayAge
      ? (overlay.age ?? 0)
      : (base.age ?? 0);

  const hasOverlayHeightMeters =
    Object.prototype.hasOwnProperty.call(overlayRecord, 'heightMeters') &&
    overlayRecord.heightMeters !== undefined;
  const hasOverlayBodyHeight =
    Object.prototype.hasOwnProperty.call(overlayBody, 'height') &&
    overlayBody.height !== undefined;
  const heightMeters = hasOverlayHeightMeters
    ? overlay.heightMeters
    : hasOverlayBodyHeight
      ? undefined
      : base.heightMeters;

  return {
    contractVersion: MORPH_CONTRACT_VERSION,
    body,
    face,
    colors,
    traits,
    age,
    ageYears,
    ...(heightMeters !== undefined ? { heightMeters } : {}),
  };
}

/**
 * Migrate legacy CharacterAvatarDto (0–100 body sliders, hair/skin only) into Morph V1.
 * Missing morph → defaults; height/size map into height/build.
 */
export function migrateCharacterAvatarDtoToMorph(
  avatar: CharacterAvatarDto | null | undefined,
): SagaTreeAvatarMorphStateV1 {
  const state = createDefaultAvatarMorphState();
  if (!avatar) return state;

  const height = legacySliderToMorph(avatar.body?.height ?? 50);
  const build = legacySliderToMorph(avatar.body?.size ?? 50);

  return {
    ...state,
    body: {
      ...state.body,
      height,
      build,
    },
    colors: {
      skin: normalizeHexColor(avatar.colors?.skin, DEFAULT_SKIN),
      eyes: DEFAULT_EYES,
      hair: normalizeHexColor(avatar.colors?.hair, DEFAULT_HAIR),
    },
  };
}

/**
 * Attach morph onto a CharacterAvatarDto without dropping legacy body/colors.
 * Morph capabilities are never written onto the DTO from the client.
 */
export function withAvatarMorphState(
  avatar: CharacterAvatarDto,
  morphInput: unknown,
): CharacterAvatarDto {
  const { state } = validateAvatarMorphInput(morphInput);
  return {
    ...avatar,
    colors: {
      hair: state.colors.hair,
      skin: state.colors.skin,
      eyes: state.colors.eyes,
    },
    body: {
      height: morphToLegacySlider(state.body.height),
      size: morphToLegacySlider(state.body.build),
    },
    morph_contract_version: MORPH_CONTRACT_VERSION,
    morph: state,
  };
}

/**
 * Resolve morph capabilities for SagaTree-owned avatars.
 * Import/Meshy may lack morph targets — callers pass evidence flags, not client claims.
 */
export function resolveAvatarMorphCapabilities(input: {
  hasBodyMorphTargets: boolean;
  hasFaceMorphTargets: boolean;
}): AvatarMorphCapabilities {
  const flags: AvatarMorphCapabilityFlag[] = [];
  if (input.hasBodyMorphTargets) flags.push('morph-body-v1');
  if (input.hasFaceMorphTargets) flags.push('morph-face-v1');
  return { flags };
}

export function morphCapabilityFlagLabel(flag: AvatarMorphCapabilityFlag): string {
  switch (flag) {
    case 'morph-body-v1':
      return 'Körper-Morphs';
    case 'morph-face-v1':
      return 'Gesichts-Morphs';
    default: {
      const _exhaustive: never = flag;
      return _exhaustive;
    }
  }
}
