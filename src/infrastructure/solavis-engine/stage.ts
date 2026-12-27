/**
 * stage — Dual-Output (`preview` vs. `program`), Fog of Imagination, Progressive Reveals
 * (L0–L5, <= 900 ms), and IV-06/IV-07/IV-10/IV-12/IV-16 enforcement (`#1464`).
 * Location: src/infrastructure/solavis-engine/stage.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import type { SolavisAudio } from './audio';
import {
  isSolavisCameraPresetId,
  SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS,
  SolavisDirector,
  type SolavisCameraPresetId,
} from './director';
import {
  isSolavisMoodId,
  SolavisMoodController,
  type SolavisMoodId,
} from './moods';

export const SOLAVIS_STAGE_SCHEMA_VERSION = 1 as const;
export const SOLAVIS_STAGE_MAX_REVEAL_MS = 900;
export const SOLAVIS_STAGE_MAX_PRIMARY_FOCUS = 1;
export const SOLAVIS_STAGE_MAX_SECONDARY_FOCUS = 2;

export type SolavisRevealLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type SolavisStageAudience = 'preview' | 'program';
export type SolavisStageVisibility = 'public' | 'gm_only' | 'character_specific';

export const SOLAVIS_REVEAL_LEVEL_LABELS_DE: Readonly<Record<SolavisRevealLevel, string>> = {
  0: 'L0 · Nebel / Geräusch',
  1: 'L1 · Silhouette',
  2: 'L2 · Umriss',
  3: 'L3 · Teilenthüllt',
  4: 'L4 · Detail',
  5: 'L5 · Vollständig',
};

const FORBIDDEN_PROGRAM_KEYS = new Set([
  'gm_only',
  'gmNote',
  'gmNotes',
  'gmNotesByCharacter',
  'character_specific',
  'secret',
  'secrets',
  'hidden',
  'undiscovered',
]);

export interface SolavisStageEntity {
  readonly id: string;
  readonly label: string;
  readonly visibility: SolavisStageVisibility;
  readonly revealLevel: SolavisRevealLevel;
  readonly gmNote?: string;
  readonly gm_only?: Record<string, unknown>;
  readonly character_specific?: Record<string, unknown>;
}

export interface SolavisFocusBudget {
  readonly primary: string | null;
  readonly secondary: readonly string[];
}

export interface SolavisStageSnapshot {
  readonly schemaVersion: typeof SOLAVIS_STAGE_SCHEMA_VERSION;
  readonly audience: SolavisStageAudience;
  readonly moodId: SolavisMoodId;
  readonly cameraPresetId: SolavisCameraPresetId;
  readonly revealLevel: SolavisRevealLevel;
  readonly revealTransitionMs: number;
  readonly fogOpacity: number;
  readonly focus: SolavisFocusBudget;
  readonly entities: readonly SolavisStageEntity[];
  readonly programRevision: number;
  readonly autoReframeMinIntervalMs: number;
  readonly updatedAt: string | null;
}

export interface SolavisStageInput {
  readonly moodId?: unknown;
  readonly cameraPresetId?: unknown;
  readonly revealLevel?: unknown;
  readonly revealTransitionMs?: unknown;
  readonly focus?: {
    readonly primary?: unknown;
    readonly secondary?: unknown;
  } | null;
  readonly entities?: unknown;
  readonly programRevision?: unknown;
  readonly updatedAt?: unknown;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeSolavisRevealLevel(value: unknown): SolavisRevealLevel {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 5;
  return Math.round(clamp(value, 0, 5)) as SolavisRevealLevel;
}

export function normalizeSolavisRevealDurationMs(
  durationMs: unknown,
  prefersReducedMotion = false,
): number {
  if (prefersReducedMotion) return 0;
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return 600;
  return Math.round(clamp(durationMs, 0, SOLAVIS_STAGE_MAX_REVEAL_MS));
}

/** Fog of Imagination veil opacity derived deterministically from L0–L5 (IV-10). */
export function resolveSolavisFogOpacity(level: SolavisRevealLevel): number {
  const clamped = normalizeSolavisRevealLevel(level);
  return Number(((5 - clamped) * 0.17).toFixed(2));
}

/** Enforce IV-06 focus budget: max 1 primary + 2 secondary deduplicated IDs. */
export function normalizeFocusBudget(
  input: { readonly primary?: unknown; readonly secondary?: unknown } | null | undefined,
  allowedIds?: ReadonlySet<string>,
): SolavisFocusBudget {
  const rawPrimary =
    typeof input?.primary === 'string' && input.primary.trim()
      ? input.primary.trim().slice(0, 128)
      : null;
  const primary =
    rawPrimary && (!allowedIds || allowedIds.has(rawPrimary)) ? rawPrimary : null;

  const secondary: string[] = [];
  if (Array.isArray(input?.secondary)) {
    for (const candidate of input.secondary) {
      if (secondary.length >= SOLAVIS_STAGE_MAX_SECONDARY_FOCUS) break;
      if (typeof candidate !== 'string') continue;
      const id = candidate.trim().slice(0, 128);
      if (!id || id === primary || secondary.includes(id)) continue;
      if (allowedIds && !allowedIds.has(id)) continue;
      secondary.push(id);
    }
  }
  return { primary, secondary };
}

function isForbiddenProgramKey(key: string): boolean {
  return (
    FORBIDDEN_PROGRAM_KEYS.has(key) ||
    key.startsWith('gm_only.') ||
    key.startsWith('character_specific.')
  );
}

/** Deep-strips hidden/secret keys so no nested payload can leak into Program output (IV-07). */
function stripSecretKeysDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretKeysDeep(item)) as unknown as T;
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (isForbiddenProgramKey(key)) continue;
    out[key] = stripSecretKeysDeep(src[key]);
  }
  return out as T;
}

function parseEntity(
  raw: unknown,
  audience: SolavisStageAudience,
): SolavisStageEntity | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id.trim().slice(0, 128) : '';
  const label = typeof row.label === 'string' ? row.label.trim().slice(0, 120) : '';
  if (!id || !label) return null;

  const visRaw = row.visibility;
  const visibility: SolavisStageVisibility =
    visRaw === 'gm_only' || visRaw === 'character_specific' ? visRaw : 'public';

  if (audience === 'program' && visibility !== 'public') {
    return null;
  }
  const revealLevel = normalizeSolavisRevealLevel(row.revealLevel);
  if (audience === 'program') {
    // Strip all GM/secret/character-specific properties by construction (IV-07).
    const sanitized = stripSecretKeysDeep({
      id,
      label: revealLevel === 0 ? 'Unbekannte Präsenz' : label,
      visibility: 'public' as const,
      revealLevel,
    });
    return sanitized;
  }

  return {
    id,
    label,
    visibility,
    revealLevel,
    ...(typeof row.gmNote === 'string' ? { gmNote: row.gmNote.slice(0, 500) } : {}),
    ...(row.gm_only && typeof row.gm_only === 'object' && !Array.isArray(row.gm_only)
      ? { gm_only: row.gm_only as Record<string, unknown> }
      : {}),
    ...(row.character_specific &&
    typeof row.character_specific === 'object' &&
    !Array.isArray(row.character_specific)
      ? { character_specific: row.character_specific as Record<string, unknown> }
      : {}),
  };
}

/**
 * Pure fail-closed projection enforcing IV-06, IV-07, IV-10, and IV-12.
 * For `audience: 'program'`, every non-public entity and secret key is removed recursively.
 */
export function projectSolavisStageForAudience(
  raw: unknown,
  audience: SolavisStageAudience,
): SolavisStageSnapshot {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as SolavisStageInput)
      : {};
  const moodId: SolavisMoodId = isSolavisMoodId(obj.moodId) ? obj.moodId : 'day';
  const cameraPresetId: SolavisCameraPresetId = isSolavisCameraPresetId(obj.cameraPresetId)
    ? obj.cameraPresetId
    : 'establishing';
  const revealLevel = normalizeSolavisRevealLevel(obj.revealLevel);
  const revealTransitionMs = normalizeSolavisRevealDurationMs(obj.revealTransitionMs, false);

  const entities: SolavisStageEntity[] = [];
  if (Array.isArray(obj.entities)) {
    for (const item of obj.entities.slice(0, 48)) {
      const parsed = parseEntity(item, audience);
      if (parsed) entities.push(parsed);
    }
  }

  const allowedFocusIds =
    audience === 'program' && entities.length > 0
      ? new Set(entities.map((e) => e.id))
      : audience === 'program' && Array.isArray(obj.entities) && obj.entities.length > 0
        ? new Set<string>()
        : undefined;

  const focus = normalizeFocusBudget(obj.focus, allowedFocusIds);
  const programRevision =
    typeof obj.programRevision === 'number' && Number.isFinite(obj.programRevision)
      ? Math.max(0, Math.floor(obj.programRevision))
      : 0;
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : null;

  const snapshot: SolavisStageSnapshot = {
    schemaVersion: SOLAVIS_STAGE_SCHEMA_VERSION,
    audience,
    moodId,
    cameraPresetId,
    revealLevel,
    revealTransitionMs,
    fogOpacity: resolveSolavisFogOpacity(revealLevel),
    focus,
    entities,
    programRevision,
    autoReframeMinIntervalMs: SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS,
    updatedAt,
  };

  return audience === 'program' ? stripSecretKeysDeep(snapshot) : snapshot;
}

/**
 * Serializes a stage snapshot strictly as a sanitized `program` payload safe for `world_state.shared`.
 */
export function serializeSolavisProgramState(
  raw: SolavisStageSnapshot | SolavisStageInput,
): SolavisStageSnapshot {
  return projectSolavisStageForAudience(raw, 'program');
}

/**
 * Reads `world_state.shared.solavisStage` through fail-closed `program` sanitization (IV-07).
 */
export function readSolavisProgramState(
  shared: Record<string, unknown> | null | undefined,
): SolavisStageSnapshot {
  const raw = shared && typeof shared === 'object' ? shared.solavisStage : null;
  return projectSolavisStageForAudience(raw, 'program');
}

export class SolavisStage {
  readonly moods: SolavisMoodController;
  readonly director: SolavisDirector;
  private audio: SolavisAudio | null;
  private previewRevealLevel: SolavisRevealLevel;
  private previewRevealTransitionMs: number;
  private previewFocus: SolavisFocusBudget;
  private previewEntities: SolavisStageEntity[];
  private programSnapshot: SolavisStageSnapshot;
  private programRevision = 0;

  constructor(options?: {
    readonly moodId?: SolavisMoodId;
    readonly cameraPresetId?: SolavisCameraPresetId;
    readonly revealLevel?: SolavisRevealLevel;
    readonly audio?: SolavisAudio | null;
    readonly automaticDirectorMode?: boolean;
  }) {
    const moodId = options?.moodId ?? 'day';
    const cameraPresetId = options?.cameraPresetId ?? 'establishing';
    const revealLevel = normalizeSolavisRevealLevel(options?.revealLevel ?? 5);

    this.moods = new SolavisMoodController(moodId);
    this.director = new SolavisDirector({
      initialPresetId: cameraPresetId,
      automaticMode: options?.automaticDirectorMode ?? true,
    });
    this.audio = options?.audio ?? null;
    this.previewRevealLevel = revealLevel;
    this.previewRevealTransitionMs = 600;
    this.previewFocus = { primary: null, secondary: [] };
    this.previewEntities = [];
    this.programSnapshot = this.buildProgramSnapshot(null);
  }

  attachAudio(audio: SolavisAudio | null): void {
    this.audio = audio;
  }

  setMood(
    moodId: SolavisMoodId,
    options?: {
      readonly durationMs?: number;
      readonly prefersReducedMotion?: boolean;
      readonly syncAudio?: boolean;
    },
  ) {
    return this.moods.setMood(moodId, {
      durationMs: options?.durationMs,
      prefersReducedMotion: options?.prefersReducedMotion,
      audio: options?.syncAudio === false ? null : this.audio,
    });
  }

  setRevealLevel(
    level: SolavisRevealLevel,
    options?: { readonly durationMs?: number; readonly prefersReducedMotion?: boolean },
  ): { readonly revealLevel: SolavisRevealLevel; readonly transitionMs: number; readonly fogOpacity: number } {
    this.previewRevealLevel = normalizeSolavisRevealLevel(level);
    this.previewRevealTransitionMs = normalizeSolavisRevealDurationMs(
      options?.durationMs ?? 600,
      options?.prefersReducedMotion ?? false,
    );
    return {
      revealLevel: this.previewRevealLevel,
      transitionMs: this.previewRevealTransitionMs,
      fogOpacity: resolveSolavisFogOpacity(this.previewRevealLevel),
    };
  }

  setFocusSubjects(focus: { readonly primary?: string | null; readonly secondary?: readonly string[] }): SolavisFocusBudget {
    this.previewFocus = normalizeFocusBudget(focus);
    return this.previewFocus;
  }

  setEntities(entities: readonly SolavisStageEntity[]): void {
    const parsed: SolavisStageEntity[] = [];
    for (const raw of entities.slice(0, 48)) {
      const entity = parseEntity(raw, 'preview');
      if (entity) parsed.push(entity);
    }
    this.previewEntities = parsed;
  }

  getPreviewSnapshot(): SolavisStageSnapshot {
    return projectSolavisStageForAudience(
      {
        moodId: this.moods.getTargetMoodId(),
        cameraPresetId: this.director.getCurrentShot().presetId,
        revealLevel: this.previewRevealLevel,
        revealTransitionMs: this.previewRevealTransitionMs,
        focus: this.previewFocus,
        entities: this.previewEntities,
        programRevision: this.programRevision,
        updatedAt: null,
      },
      'preview',
    );
  }

  private buildProgramSnapshot(updatedAt: string | null): SolavisStageSnapshot {
    return projectSolavisStageForAudience(
      {
        moodId: this.moods.getTargetMoodId(),
        cameraPresetId: this.director.getCurrentShot().presetId,
        revealLevel: this.previewRevealLevel,
        revealTransitionMs: this.previewRevealTransitionMs,
        focus: this.previewFocus,
        entities: this.previewEntities,
        programRevision: this.programRevision,
        updatedAt,
      },
      'program',
    );
  }

  getProgramSnapshot(): SolavisStageSnapshot {
    return this.programSnapshot;
  }

  takePreviewToProgram(nowMs?: number): SolavisStageSnapshot {
    this.programRevision += 1;
    const updatedAt = new Date(
      typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now(),
    ).toISOString();
    this.programSnapshot = this.buildProgramSnapshot(updatedAt);
    return this.programSnapshot;
  }

  step(dtSec: number): void {
    this.moods.step(dtSec);
    this.director.step(dtSec);
  }
}
