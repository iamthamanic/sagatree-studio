/**
 * session-sheet-resolver — Server-authoritative character-sheet resources, rest,
 * GM secret notes & scene visibility commands + role projection (MP-U04 / #1363).
 * Location: server/src/modules/session/internal/session-sheet-resolver.ts
 *
 * Security invariants:
 * - GM-only (`writeAccess === true`): `setGmNote`, `setSceneVisible`.
 * - Player (`memberRole === 'player'`): own assigned session PC ONLY for
 *   `shortRest`, `longRest`, `resetResources`, `setTempHp`, `setDrive`.
 * - `longRest` / `resetResources` cannot be used by players during active combat to self-revive.
 * - Spectator: `403 FORBIDDEN` on ALL sheet actions.
 * - `driveByCharacter` and `resourcesByCharacter[id].drive` are kept strictly in sync.
 * - `gmNotesByCharacter` and GM-only containers are recursively stripped for all non-GM roles.
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { isGmOnlyContainer, isSecretKey } from '../../../projections/index.ts';

export const SHEET_COMMAND_ACTIONS = new Set([
  'shortRest',
  'longRest',
  'resetResources',
  'setTempHp',
  'setDrive',
  'setGmNote',
  'setSceneVisible',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_TEMP_HP = 999;
const MAX_DRIVE = 5;
const MAX_GM_NOTE_LEN = 4000;
const MAX_CHAR_ID_LEN = 128;

export const GM_SECRET_SHEET_KEYS = new Set([
  'gmNotes',
  'gm_notes',
  'gmNote',
  'gm_note',
  'gmOnly',
  'gm_only',
  'secret',
  'secretNotes',
  'secret_notes',
  'privateNotes',
  'dmNotes',
  'hiddenNotes',
  'hidden_notes',
  'hidden_note',
  'gmNotesByCharacter',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isSheetGameplayAction(payload: Record<string, unknown>): boolean {
  return typeof payload.sheetAction === 'string' && SHEET_COMMAND_ACTIONS.has(payload.sheetAction);
}

function isHiddenSheetKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key) || GM_SECRET_SHEET_KEYS.has(key) || isSecretKey(key);
}

/** Recursively strip GM-only secret keys, forbidden prototype keys, and gmOnly containers. */
export function sanitizeCharacterSheetForPlayer(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((entry) => !isGmOnlyContainer(entry))
      .map(sanitizeCharacterSheetForPlayer);
  }
  if (!isPlainRecord(value)) return value;
  if (isGmOnlyContainer(value)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (isHiddenSheetKey(key)) continue;
    if (isPlainRecord(child) && isGmOnlyContainer(child)) continue;
    out[key] = sanitizeCharacterSheetForPlayer(child);
  }
  return out;
}

/** Strip GM-only sheet fields (`gmNotesByCharacter`) from top-level, `shared`, `gameplay.shared` & `events`. */
export function projectSheetDataForRole(
  snapshot: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  if (role === 'gm') return snapshot;
  let changed = false;
  const next: Record<string, unknown> = { ...snapshot };
  if (Object.prototype.hasOwnProperty.call(next, 'gmNotesByCharacter')) {
    delete next.gmNotesByCharacter;
    changed = true;
  }
  if (isPlainRecord(next.shared) && Object.prototype.hasOwnProperty.call(next.shared, 'gmNotesByCharacter')) {
    const shared = { ...next.shared };
    delete shared.gmNotesByCharacter;
    next.shared = shared;
    changed = true;
  }
  if (isPlainRecord(next.gameplay)) {
    const gameplay = { ...next.gameplay };
    if (isPlainRecord(gameplay.shared) && Object.prototype.hasOwnProperty.call(gameplay.shared, 'gmNotesByCharacter')) {
      const shared = { ...gameplay.shared };
      delete shared.gmNotesByCharacter;
      gameplay.shared = shared;
      next.gameplay = gameplay;
      changed = true;
    }
  }
  if (Array.isArray(next.events)) {
    let eventsChanged = false;
    const cleanedEvents = next.events.map((ev) => {
      if (!isPlainRecord(ev)) return ev;
      let evChanged = false;
      const cleaned: Record<string, unknown> = { ...ev };
      for (const secretField of ['gmOnlyDetails', 'gmNotes', 'gmNotesByCharacter', 'hiddenNotes', 'hidden_notes'] as const) {
        if (Object.prototype.hasOwnProperty.call(cleaned, secretField)) {
          delete cleaned[secretField];
          evChanged = true;
        }
      }
      if (isPlainRecord(cleaned.payload)) {
        const pl = { ...cleaned.payload };
        let plChanged = false;
        for (const secretField of ['gmOnlyDetails', 'gmNotes', 'gmNotesByCharacter', 'hiddenNotes', 'hidden_notes'] as const) {
          if (Object.prototype.hasOwnProperty.call(pl, secretField)) {
            delete pl[secretField];
            plChanged = true;
          }
        }
        if (plChanged) {
          cleaned.payload = pl;
          evChanged = true;
        }
      }
      if (evChanged) {
        eventsChanged = true;
        return cleaned;
      }
      return ev;
    });
    if (eventsChanged) {
      next.events = cleanedEvents;
      changed = true;
    }
  }
  return changed ? next : snapshot;
}

function resolveAssignedCharacterId(
  db: HostDatabase,
  sessionId: string,
  actorIds: readonly string[],
  roster: readonly { userId: string; characterId: string | null }[],
): string | null {
  if (actorIds.length > 0) {
    const placeholders = actorIds.map(() => '?').join(',');
    try {
      const dbRow = db
        .prepare(
          `SELECT character_id FROM session_players
            WHERE session_id = ? AND user_id IN (${placeholders}) AND left_at IS NULL
            LIMIT 1`,
        )
        .get(sessionId, ...actorIds) as { character_id: string | null } | undefined;
      if (dbRow) {
        return dbRow.character_id?.trim() || null;
      }
    } catch {
      /* fallback to roster when isolated test DB omits session_players */
    }
  }
  for (const row of roster) {
    if (row.characterId && actorIds.includes(row.userId)) {
      return row.characterId.trim();
    }
  }
  return null;
}

function readCharacterDriveMax(
  existingEntry: Record<string, unknown>,
): number {
  if (typeof existingEntry.driveMax === 'number' && Number.isFinite(existingEntry.driveMax)) {
    return Math.max(1, Math.min(MAX_DRIVE, Math.floor(existingEntry.driveMax)));
  }
  return 3;
}

export type SheetCommandOutcome =
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly eventPayload: Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: string };

export function resolveSheetCommand(input: {
  readonly db: HostDatabase;
  readonly sessionId: string;
  readonly actorIds: readonly string[];
  readonly writeAccess: boolean;
  readonly memberRole: 'gm' | 'player' | 'spectator';
  readonly roster: readonly { userId: string; characterId: string | null }[];
  readonly previousShared: Record<string, unknown>;
  readonly combatActive?: boolean;
  readonly payload: Record<string, unknown>;
  readonly updatedAt: string;
}): SheetCommandOutcome {
  const action = typeof input.payload.sheetAction === 'string' ? input.payload.sheetAction : '';
  if (!SHEET_COMMAND_ACTIONS.has(action)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  // Spectator can never execute sheet commands.
  if (!input.writeAccess && input.memberRole !== 'player') {
    return { ok: false, error: 'FORBIDDEN' };
  }

  // GM-only scene visibility toggle.
  if (action === 'setSceneVisible') {
    if (!input.writeAccess) return { ok: false, error: 'FORBIDDEN' };
    if (typeof input.payload.visible !== 'boolean') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const visible = input.payload.visible;
    return {
      ok: true,
      nextShared: { ...input.previousShared, sceneVisible: visible },
      eventPayload: { sheetAction: 'setSceneVisible', visible, authoritative: true },
    };
  }

  const rawCharId =
    typeof input.payload.characterId === 'string' ? input.payload.characterId.trim() : '';
  if (!rawCharId || rawCharId.length > MAX_CHAR_ID_LEN || FORBIDDEN_KEYS.has(rawCharId)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  // GM-only secret note update.
  if (action === 'setGmNote') {
    if (!input.writeAccess) return { ok: false, error: 'FORBIDDEN' };
    if (typeof input.payload.note !== 'string') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    if (input.payload.note.length > MAX_GM_NOTE_LEN) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const note = input.payload.note.trim();
    const prevNotes = isPlainRecord(input.previousShared.gmNotesByCharacter)
      ? { ...input.previousShared.gmNotesByCharacter }
      : {};
    if (note.length === 0) {
      delete prevNotes[rawCharId];
    } else {
      prevNotes[rawCharId] = note;
    }
    return {
      ok: true,
      nextShared: { ...input.previousShared, gmNotesByCharacter: prevNotes },
      eventPayload: {
        sheetAction: 'setGmNote',
        redacted: true,
        gmOnly: true,
        authoritative: true,
        gmOnlyDetails: { characterId: rawCharId, noteLength: note.length },
      },
    };
  }

  // Non-GM players may ONLY mutate their own assigned session PC.
  if (!input.writeAccess) {
    const assigned = resolveAssignedCharacterId(
      input.db,
      input.sessionId,
      input.actorIds,
      input.roster,
    );
    if (!assigned || assigned !== rawCharId) {
      return { ok: false, error: 'FORBIDDEN' };
    }
  }

  const isCombatRunning =
    input.combatActive === true ||
    (isPlainRecord(input.previousShared.encounter) &&
      input.previousShared.encounter.status === 'active');

  // Players cannot unilaterally rest/reset HP during active combat (prevents self-revive exploit).
  if (
    !input.writeAccess &&
    isCombatRunning &&
    (action === 'longRest' || action === 'resetResources')
  ) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  const prevResMap = isPlainRecord(input.previousShared.resourcesByCharacter)
    ? { ...input.previousShared.resourcesByCharacter }
    : {};
  const existingEntry = isPlainRecord(prevResMap[rawCharId])
    ? { ...prevResMap[rawCharId] }
    : {};
  const prevDriveMap = isPlainRecord(input.previousShared.driveByCharacter)
    ? { ...input.previousShared.driveByCharacter }
    : {};
  const driveMax = readCharacterDriveMax(existingEntry);

  if (action === 'setTempHp') {
    const rawVal = input.payload.tempHp;
    if (
      typeof rawVal !== 'number' ||
      !Number.isFinite(rawVal) ||
      !Number.isInteger(rawVal) ||
      rawVal < 0 ||
      rawVal > MAX_TEMP_HP
    ) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    existingEntry.tempHp = rawVal;
    existingEntry.updatedAt = input.updatedAt;
    prevResMap[rawCharId] = existingEntry;
    return {
      ok: true,
      nextShared: { ...input.previousShared, resourcesByCharacter: prevResMap },
      eventPayload: {
        sheetAction: 'setTempHp',
        characterId: rawCharId,
        tempHp: rawVal,
        authoritative: true,
      },
    };
  }

  if (action === 'setDrive') {
    const rawVal = input.payload.drive;
    if (
      typeof rawVal !== 'number' ||
      !Number.isFinite(rawVal) ||
      !Number.isInteger(rawVal) ||
      rawVal < 0 ||
      rawVal > driveMax
    ) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    existingEntry.drive = rawVal;
    existingEntry.driveMax = driveMax;
    existingEntry.updatedAt = input.updatedAt;
    prevResMap[rawCharId] = existingEntry;
    prevDriveMap[rawCharId] = rawVal;
    return {
      ok: true,
      nextShared: {
        ...input.previousShared,
        resourcesByCharacter: prevResMap,
        driveByCharacter: prevDriveMap,
      },
      eventPayload: {
        sheetAction: 'setDrive',
        characterId: rawCharId,
        drive: rawVal,
        authoritative: true,
      },
    };
  }

  // shortRest / longRest / resetResources
  const liveDriveRaw = Object.prototype.hasOwnProperty.call(prevDriveMap, rawCharId)
    ? prevDriveMap[rawCharId]
    : existingEntry.drive;
  const currentDrive =
    typeof liveDriveRaw === 'number' && Number.isFinite(liveDriveRaw)
      ? Math.max(0, Math.min(driveMax, Math.floor(liveDriveRaw)))
      : driveMax;
  const nextDrive =
    action === 'shortRest' ? Math.min(driveMax, currentDrive + 1) : driveMax;

  const nextShared: Record<string, unknown> = { ...input.previousShared };
  existingEntry.drive = nextDrive;
  existingEntry.driveMax = driveMax;
  existingEntry.lastRest = action;
  existingEntry.updatedAt = input.updatedAt;
  if (action === 'longRest' || action === 'resetResources') {
    existingEntry.tempHp = 0;
  }
  prevResMap[rawCharId] = existingEntry;
  prevDriveMap[rawCharId] = nextDrive;
  nextShared.resourcesByCharacter = prevResMap;
  nextShared.driveByCharacter = prevDriveMap;

  // On long rest / reset, restore encounter HP AND hpByCharacter / conditionsByCharacter for this PC.
  if (action === 'longRest' || action === 'resetResources') {
    const prevHpMap = isPlainRecord(input.previousShared.hpByCharacter)
      ? { ...input.previousShared.hpByCharacter }
      : {};
    const prevCondMap = isPlainRecord(input.previousShared.conditionsByCharacter)
      ? { ...input.previousShared.conditionsByCharacter }
      : {};
    let restoredMax: number | null = null;
    if (
      isPlainRecord(input.previousShared.encounter) &&
      input.previousShared.encounter.status === 'active' &&
      Array.isArray(input.previousShared.encounter.participants)
    ) {
      const enc = input.previousShared.encounter;
      const nextParticipants = enc.participants.map((p) => {
        if (!isPlainRecord(p)) return p;
        if (p.kind !== 'pc' || p.refId !== rawCharId) return p;
        const hpMax = typeof p.hpMax === 'number' && p.hpMax > 0 ? Math.floor(p.hpMax) : 1;
        restoredMax = hpMax;
        const conds = Array.isArray(p.conditions)
          ? p.conditions.filter((c) => {
              if (typeof c !== 'string') return false;
              const lower = c.trim().toLowerCase();
              return lower !== 'bewusstlos' && lower !== 'unconscious';
            })
          : [];
        return { ...p, hpCurrent: hpMax, conditions: conds };
      });
      nextShared.encounter = { ...enc, participants: nextParticipants };
    }
    if (restoredMax !== null) {
      prevHpMap[rawCharId] = restoredMax;
      nextShared.hpByCharacter = prevHpMap;
    } else if (Object.prototype.hasOwnProperty.call(prevHpMap, rawCharId)) {
      delete prevHpMap[rawCharId];
      nextShared.hpByCharacter = prevHpMap;
    }
    if (Object.prototype.hasOwnProperty.call(prevCondMap, rawCharId)) {
      const existingConds = Array.isArray(prevCondMap[rawCharId])
        ? (prevCondMap[rawCharId] as unknown[]).filter((c) => {
            if (typeof c !== 'string') return false;
            const lower = c.trim().toLowerCase();
            return lower !== 'bewusstlos' && lower !== 'unconscious';
          })
        : [];
      prevCondMap[rawCharId] = existingConds;
      nextShared.conditionsByCharacter = prevCondMap;
    }
  }

  return {
    ok: true,
    nextShared,
    eventPayload: {
      sheetAction: action,
      characterId: rawCharId,
      drive: nextDrive,
      authoritative: true,
    },
  };
}
