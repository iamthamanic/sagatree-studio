/**
 * session-solavis-stage-resolver — Capability-scoped server resolver for `kind: 'cue'`
 * `op: 'publish_solavis_stage'` commands (`#1464`, IV-06/IV-07/IV-12).
 * Location: server/src/modules/session/internal/session-solavis-stage-resolver.ts
 *
 * Allows GMs (`writeAccess === true`) AND server-verified `director`-capability members
 * to publish sanitized `audience: 'program'` stage snapshots without granting general
 * gameplay write access. Never trusts client-claimed roles or capabilities.
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';

const MOOD_IDS = new Set(['day', 'tavern', 'storm', 'crypt', 'combat_alarm']);
const CAMERA_IDS = new Set([
  'establishing',
  'speaker_closeup',
  'over_the_shoulder',
  'reveal_zoom',
  'overview',
]);
const FORBIDDEN_KEYS = new Set([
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

export function isSolavisStageCuePayload(payload: Record<string, unknown>): boolean {
  return (
    payload.op === 'publish_solavis_stage' &&
    Boolean(payload.solavisStage) &&
    typeof payload.solavisStage === 'object' &&
    !Array.isArray(payload.solavisStage)
  );
}

function tableHasColumn(db: HostDatabase, table: string, column: string): boolean {
  try {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
    return rows.some((r) => r.name === column);
  } catch {
    return false;
  }
}

function rawCapsIncludeDirector(raw: unknown): boolean {
  if (Array.isArray(raw)) {
    return raw.some((item) => typeof item === 'string' && item.trim().toLowerCase() === 'director');
  }
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return Array.isArray(parsed) && rawCapsIncludeDirector(parsed);
    } catch {
      return false;
    }
  }
  return trimmed
    .split(',')
    .some((part) => part.trim().toLowerCase() === 'director');
}

/** Normalize primary actor id + optional linked solo actor ids (deduped, non-empty). */
export function normalizeActorIdList(
  actorUserId: string,
  actorIdsArg?: readonly string[],
): readonly string[] {
  const out: string[] = [];
  const primary = typeof actorUserId === 'string' ? actorUserId.trim() : '';
  if (primary) out.push(primary);
  if (Array.isArray(actorIdsArg)) {
    for (const raw of actorIdsArg) {
      const id = typeof raw === 'string' ? raw.trim() : '';
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

/**
 * Authoritative server check: GM (`writeAccess`) OR active DB-backed `director` role/capability.
 */
export function hasDirectorStageAccess(
  db: HostDatabase,
  sessionId: string,
  actorUserId: string,
  writeAccess: boolean,
  actorIdsArg?: readonly string[],
): boolean {
  if (writeAccess) return true;
  const ids = normalizeActorIdList(actorUserId, actorIdsArg);
  if (ids.length === 0) return false;
  const placeholders = ids.map(() => '?').join(', ');
  try {
    const sessionRow = db
      .prepare('SELECT project_id FROM play_sessions WHERE session_id = ?')
      .get(sessionId) as { project_id?: string | null } | undefined;
    let hasActiveProjectMember = !sessionRow?.project_id;
    if (sessionRow?.project_id) {
      const pmHasCaps = tableHasColumn(db, 'project_members', 'capabilities');
      const pmSql = pmHasCaps
        ? `SELECT role, capabilities FROM project_members WHERE project_id = ? AND user_id IN (${placeholders}) AND active = 1`
        : `SELECT role FROM project_members WHERE project_id = ? AND user_id IN (${placeholders}) AND active = 1`;
      const pms = db.prepare(pmSql).all(sessionRow.project_id, ...ids) as Array<{
        role?: string | null;
        capabilities?: unknown;
      }>;
      hasActiveProjectMember = pms.length > 0;
      for (const pm of pms) {
        const role = typeof pm.role === 'string' ? pm.role.trim().toLowerCase() : '';
        if (role === 'director' || rawCapsIncludeDirector(pm.capabilities)) {
          return true;
        }
      }
    }
    if (hasActiveProjectMember && tableHasColumn(db, 'session_players', 'capabilities')) {
      const sps = db
        .prepare(
          `SELECT capabilities FROM session_players WHERE session_id = ? AND user_id IN (${placeholders}) AND left_at IS NULL`,
        )
        .all(sessionId, ...ids) as Array<{ capabilities?: unknown }>;
      for (const sp of sps) {
        if (rawCapsIncludeDirector(sp.capabilities)) {
          return true;
        }
      }
    }
  } catch {
    return false;
  }
  return false;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeSolavisStageServer(
  raw: Record<string, unknown>,
  previousShared: Record<string, unknown>,
  updatedAt: string,
): Record<string, unknown> {
  const moodId =
    typeof raw.moodId === 'string' && MOOD_IDS.has(raw.moodId) ? raw.moodId : 'day';
  const cameraPresetId =
    typeof raw.cameraPresetId === 'string' && CAMERA_IDS.has(raw.cameraPresetId)
      ? raw.cameraPresetId
      : 'establishing';
  const revealLevel =
    typeof raw.revealLevel === 'number' && Number.isFinite(raw.revealLevel)
      ? Math.round(clamp(raw.revealLevel, 0, 5))
      : 5;
  const revealTransitionMs =
    typeof raw.revealTransitionMs === 'number' && Number.isFinite(raw.revealTransitionMs)
      ? Math.round(clamp(raw.revealTransitionMs, 0, 900))
      : 600;

  const entities: Array<Record<string, unknown>> = [];
  if (Array.isArray(raw.entities)) {
    for (const item of raw.entities.slice(0, 48)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      if (row.visibility === 'gm_only' || row.visibility === 'character_specific') continue;
      const id = typeof row.id === 'string' ? row.id.trim().slice(0, 128) : '';
      const label = typeof row.label === 'string' ? row.label.trim().slice(0, 120) : '';
      if (!id || !label) continue;
      const entReveal =
        typeof row.revealLevel === 'number' && Number.isFinite(row.revealLevel)
          ? Math.round(clamp(row.revealLevel, 0, 5))
          : 5;
      entities.push({
        id,
        label: entReveal === 0 ? 'Unbekannte Präsenz' : label,
        visibility: 'public',
        revealLevel: entReveal,
      });
    }
  }

  const allowedIds =
    Array.isArray(raw.entities) && raw.entities.length > 0
      ? new Set(entities.map((e) => String(e.id)))
      : null;
  const rawFocus =
    raw.focus && typeof raw.focus === 'object' && !Array.isArray(raw.focus)
      ? (raw.focus as Record<string, unknown>)
      : {};
  const rawPrimary =
    typeof rawFocus.primary === 'string' ? rawFocus.primary.trim().slice(0, 128) : '';
  const primary =
    rawPrimary && (!allowedIds || allowedIds.has(rawPrimary)) ? rawPrimary : null;
  const secondary: string[] = [];
  if (Array.isArray(rawFocus.secondary)) {
    for (const entry of rawFocus.secondary) {
      if (secondary.length >= 2) break;
      if (typeof entry !== 'string') continue;
      const id = entry.trim().slice(0, 128);
      if (!id || id === primary || secondary.includes(id)) continue;
      if (allowedIds && !allowedIds.has(id)) continue;
      secondary.push(id);
    }
  }

  const prevStage =
    previousShared.solavisStage &&
    typeof previousShared.solavisStage === 'object' &&
    !Array.isArray(previousShared.solavisStage)
      ? (previousShared.solavisStage as Record<string, unknown>)
      : null;
  const prevRev =
    typeof prevStage?.programRevision === 'number' && Number.isFinite(prevStage.programRevision)
      ? Math.max(0, Math.floor(prevStage.programRevision))
      : 0;

  // Guard against any accidental forbidden key ever entering the output object.
  const out: Record<string, unknown> = {
    schemaVersion: 1,
    audience: 'program',
    moodId,
    cameraPresetId,
    revealLevel,
    revealTransitionMs,
    fogOpacity: Number(((5 - revealLevel) * 0.17).toFixed(2)),
    focus: { primary, secondary },
    entities,
    programRevision: prevRev + 1,
    autoReframeMinIntervalMs: 4000,
    updatedAt,
  };
  for (const key of Object.keys(out)) {
    if (
      FORBIDDEN_KEYS.has(key) ||
      key.startsWith('gm_only.') ||
      key.startsWith('character_specific.')
    ) {
      delete out[key];
    }
  }
  return out;
}

export function resolveSolavisStageCueCommand(input: {
  readonly db: HostDatabase;
  readonly sessionId: string;
  readonly actorUserId: string;
  readonly actorIds?: readonly string[];
  readonly writeAccess: boolean;
  readonly previousShared: Record<string, unknown>;
  readonly payload: Record<string, unknown>;
  readonly updatedAt: string;
}):
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly eventPayload: Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: 'FORBIDDEN' | 'INVALID_OPERATION' } {
  if (!hasDirectorStageAccess(input.db, input.sessionId, input.actorUserId, input.writeAccess, input.actorIds)) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  if (!isSolavisStageCuePayload(input.payload)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  const sanitized = sanitizeSolavisStageServer(
    input.payload.solavisStage as Record<string, unknown>,
    input.previousShared,
    input.updatedAt,
  );
  const prevDirector =
    input.previousShared.director &&
    typeof input.previousShared.director === 'object' &&
    !Array.isArray(input.previousShared.director)
      ? (input.previousShared.director as Record<string, unknown>)
      : {};
  const prevProgram =
    prevDirector.program &&
    typeof prevDirector.program === 'object' &&
    !Array.isArray(prevDirector.program)
      ? (prevDirector.program as Record<string, unknown>)
      : {};
  const nextDirector: Record<string, unknown> = {
    ...prevDirector,
    schemaVersion: 1,
    program: {
      ...prevProgram,
      revision: sanitized.programRevision,
    },
    updatedAt: input.updatedAt,
  };
  return {
    ok: true,
    nextShared: {
      ...input.previousShared,
      solavisStage: sanitized,
      director: nextDirector,
    },
    eventPayload: {
      op: 'publish_solavis_stage',
      programRevision: sanitized.programRevision,
      moodId: sanitized.moodId,
      cameraPresetId: sanitized.cameraPresetId,
      revealLevel: sanitized.revealLevel,
      authoritative: true,
    },
  };
}
