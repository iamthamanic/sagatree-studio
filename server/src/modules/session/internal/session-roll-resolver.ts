/**
 * Server-authoritative roll & rollFeed resolver (MP-R03 / #1358).
 * Location: server/src/modules/session/internal/session-roll-resolver.ts
 *
 * Uses the shared Ruleset Kernel via `../../rulesets/kernel.ts`.
 * Always sources `rulesetKey` from persisted `play_sessions.ruleset_key`.
 * Never trusts client-supplied roll results, RNG seeds, targets (for non-GMs), or rulesetKey.
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  createCryptoRng,
  defaultRulesetRegistry,
  rollDiceFormula,
  type RngFunction,
  type RulesetKey,
  type RulesetProbeGrade,
  type RulesetProbeMode,
  type RulesetRegistry,
} from '../../rulesets/kernel.ts';
import {
  DEFAULT_SESSION_RULESET_KEY,
  resolveCharacterRulesetKey,
} from './session-ruleset.ts';

export const MAX_ROLL_FEED_ENTRIES = 50;

export const FORGED_ROLL_RESULT_KEYS = Object.freeze([
  'total',
  'grade',
  'natural',
  'naturals',
  'dice',
  'result',
  'outcome',
  'keptNatural',
  'flatBonus',
  'attributeValue',
  'skillRank',
  'experienceBonus',
  'specialization',
  'driveSpent',
  'driveRemaining',
  'authoritative',
  'critKind',
  'redacted',
  'isSecret',
  'rng',
  'seed',
  'rulesetKey',
  'ruleset_key',
  'gmOnlyDetails',
  'gmOnlyTarget',
] as const);

export type RollCommandMode = 'normal' | 'advantage' | 'disadvantage';

export type CritKind = 'nat20' | 'nat1' | null;

export type RollResolverErrorCode =
  | 'FORBIDDEN'
  | 'INVALID_OPERATION'
  | 'CHARACTER_NOT_FOUND'
  | 'RULESET_MISMATCH'
  | 'UNSUPPORTED_RULESET'
  | 'NO_DRIVE';

export type RollResolverOutcome =
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly eventPayload: Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: RollResolverErrorCode };

function stripForgedRollKeys(payload: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  for (const key of FORGED_ROLL_RESULT_KEYS) {
    delete next[key];
  }
  return next;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isRollMode(value: unknown): value is RollCommandMode {
  return value === 'normal' || value === 'advantage' || value === 'disadvantage';
}

function readNumber(record: Record<string, unknown> | null, key: string, fallback = 0): number {
  if (!record) return fallback;
  const val = record[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function readAttrFromSheet(sheet: Record<string, unknown>, attrKey: string): number {
  const attrs = isPlainRecord(sheet.attributes) ? sheet.attributes : null;
  if (!attrs) return 0;
  const aliases: Record<string, readonly string[]> = {
    strength: ['strength', 'str', 'koerper', 'kraft'],
    dexterity: ['dexterity', 'dex', 'gewandtheit', 'geschick'],
    endurance: ['endurance', 'con', 'constitution', 'konstitution', 'ausdauer'],
    mind: ['mind', 'int', 'intelligence', 'intelligenz', 'geist'],
    perception: ['perception', 'per', 'wis', 'wisdom', 'wahrnehmung'],
    charisma: ['charisma', 'cha', 'ausstrahlung'],
  };
  const keys = aliases[attrKey] ?? [attrKey];
  for (const k of keys) {
    const val = attrs[k];
    if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  }
  return 0;
}

function readSkillRankFromSheet(sheet: Record<string, unknown>, skillKey: string): number {
  const skills = isPlainRecord(sheet.skills) ? sheet.skills : null;
  if (!skills) return 0;
  const val = skills[skillKey];
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(0, Math.trunc(val));
  }
  return 0;
}

function readInitialDrive(sheet: Record<string, unknown>): number {
  for (const key of ['sagatreeProfile', 'sagaTreeProfile', 'sagatree_profile', 'sagadrive_profile', 'profile'] as const) {
    const prof = isPlainRecord(sheet[key]) ? sheet[key] : null;
    if (prof && typeof prof.drive === 'number' && Number.isFinite(prof.drive)) {
      return Math.max(0, Math.min(5, Math.floor(prof.drive)));
    }
  }
  if (typeof sheet.drive === 'number' && Number.isFinite(sheet.drive)) {
    return Math.max(0, Math.min(5, Math.floor(sheet.drive)));
  }
  return 3;
}

function readExperienceBonus(sheet: Record<string, unknown>, level: number): number {
  for (const key of ['sagatreeProfile', 'sagaTreeProfile', 'sagatree_profile', 'sagadrive_profile', 'profile'] as const) {
    const prof = isPlainRecord(sheet[key]) ? sheet[key] : null;
    if (
      prof &&
      typeof prof.experienceBonus === 'number' &&
      Number.isFinite(prof.experienceBonus)
    ) {
      return Math.max(0, Math.min(7, Math.trunc(prof.experienceBonus)));
    }
  }
  return Math.max(0, Math.floor((Math.max(1, level) - 1) / 3));
}

function computeCritKind(natural: number | null, sides = 20): CritKind {
  if (natural === null || sides !== 20) return null;
  if (natural === 20) return 'nat20';
  if (natural === 1) return 'nat1';
  return null;
}

function appendRollFeed(
  shared: Record<string, unknown>,
  entry: Record<string, unknown>,
): Record<string, unknown>[] {
  const existing = Array.isArray(shared.rollFeed)
    ? shared.rollFeed.filter((item): item is Record<string, unknown> => isPlainRecord(item))
    : [];
  const next = [...existing, entry];
  return next.length > MAX_ROLL_FEED_ENTRIES
    ? next.slice(next.length - MAX_ROLL_FEED_ENTRIES)
    : next;
}

type CharacterLookupRow = {
  readonly id: string;
  readonly public_id: string | null;
  readonly name: string | null;
  readonly owner_user_id: string;
  readonly character_type: string;
  readonly sheet_status: string | null;
  readonly level: number | null;
  readonly sheet_json: string | null;
};

const MAX_FOLLOW_UP_ROLL_ID_LEN = 128;
const MIN_ROLL_TARGET = -100;
const MAX_ROLL_TARGET = 100;
const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isFiniteTargetInBounds(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_ROLL_TARGET &&
    value <= MAX_ROLL_TARGET
  );
}

function isCharacterInSessionProject(
  db: HostDatabase,
  sessionId: string,
  projectId: string | null,
  charRow: CharacterLookupRow,
): boolean {
  if (!projectId) return true;
  const bound = db
    .prepare(
      `SELECT 1 AS ok FROM session_players
        WHERE session_id = ? AND character_id = ? AND left_at IS NULL`,
    )
    .get(sessionId, charRow.id) as { ok: number } | undefined;
  if (bound) return true;
  const projOwner = db
    .prepare('SELECT 1 AS ok FROM projects WHERE id = ? AND gm_user_id = ?')
    .get(projectId, charRow.owner_user_id) as { ok: number } | undefined;
  if (projOwner) return true;
  const member = db
    .prepare(
      `SELECT 1 AS ok FROM project_members
        WHERE project_id = ? AND user_id = ? AND active = 1`,
    )
    .get(projectId, charRow.owner_user_id) as { ok: number } | undefined;
  return Boolean(member);
}

function resolveSessionRulesetKey(db: HostDatabase, sessionId: string): {
  readonly hasPlaySession: boolean;
  readonly projectId: string | null;
  readonly rulesetKey: RulesetKey;
} {
  const row = db
    .prepare('SELECT project_id, ruleset_key FROM play_sessions WHERE session_id = ?')
    .get(sessionId) as { project_id: string | null; ruleset_key: string | null } | undefined;
  if (!row) {
    return { hasPlaySession: false, projectId: null, rulesetKey: DEFAULT_SESSION_RULESET_KEY };
  }
  const key =
    typeof row.ruleset_key === 'string' && row.ruleset_key.trim() !== ''
      ? row.ruleset_key.trim()
      : DEFAULT_SESSION_RULESET_KEY;
  return { hasPlaySession: true, projectId: row.project_id ?? null, rulesetKey: key };
}

function lookupCharacter(
  db: HostDatabase,
  sessionId: string,
  actorUserId: string,
  characterIdRaw: string | null,
  characterPublicIdRaw: string | null,
):
  | { readonly ok: true; readonly row: CharacterLookupRow | null }
  | { readonly ok: false; readonly error: RollResolverErrorCode } {
  if (characterIdRaw || characterPublicIdRaw) {
    const byId = characterIdRaw
      ? ((db
          .prepare(
            `SELECT id, public_id, name, owner_user_id, character_type, sheet_status, level, sheet_json
               FROM characters
              WHERE id = ? AND deleted_at IS NULL`,
          )
          .get(characterIdRaw) as CharacterLookupRow | undefined) ?? null)
      : null;
    const byPublicId = characterPublicIdRaw
      ? ((db
          .prepare(
            `SELECT id, public_id, name, owner_user_id, character_type, sheet_status, level, sheet_json
               FROM characters
              WHERE UPPER(public_id) = UPPER(?) AND deleted_at IS NULL`,
          )
          .get(characterPublicIdRaw) as CharacterLookupRow | undefined) ?? null)
      : null;
    if (characterIdRaw && characterPublicIdRaw) {
      if (!byId || !byPublicId || byId.id !== byPublicId.id) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      return { ok: true, row: byId };
    }
    return { ok: true, row: byId ?? byPublicId };
  }
  const sp = db
    .prepare(
      `SELECT character_id FROM session_players
        WHERE session_id = ? AND user_id = ? AND left_at IS NULL`,
    )
    .get(sessionId, actorUserId) as { character_id: string | null } | undefined;
  if (sp?.character_id) {
    const row = db
      .prepare(
        `SELECT id, public_id, name, owner_user_id, character_type, sheet_status, level, sheet_json
           FROM characters
          WHERE id = ? AND deleted_at IS NULL`,
      )
      .get(sp.character_id) as CharacterLookupRow | undefined;
    return { ok: true, row: row ?? null };
  }
  return { ok: true, row: null };
}

/**
 * Validate `kind: 'presence'` `characterId` binding when a `play_sessions` row exists.
 * Validates ownership against `targetUserIds` so even a GM cannot cross-bind a foreign PC
 * onto another player's `session_players` row.
 * Preserves isolated `seedSession` unit tests (no `play_sessions` row).
 */
export function validatePresenceCharacterBinding(
  db: HostDatabase,
  sessionId: string,
  targetUserIds: readonly string[],
  characterId: string | null,
): { readonly ok: true } | { readonly ok: false; readonly error: RollResolverErrorCode } {
  if (!characterId) return { ok: true };
  const { hasPlaySession, rulesetKey } = resolveSessionRulesetKey(db, sessionId);
  if (!hasPlaySession) return { ok: true };

  const row = db
    .prepare(
      `SELECT id, owner_user_id, character_type, sheet_status, sheet_json
         FROM characters
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .get(characterId) as
    | {
        id: string;
        owner_user_id: string;
        character_type: string;
        sheet_status: string | null;
        sheet_json: string | null;
      }
    | undefined;
  if (!row) return { ok: false, error: 'CHARACTER_NOT_FOUND' };
  if (row.character_type !== 'pc') return { ok: false, error: 'FORBIDDEN' };
  if (!targetUserIds.includes(row.owner_user_id)) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  if ((row.sheet_status || 'complete') !== 'complete') {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  if (resolveCharacterRulesetKey(row.sheet_json) !== rulesetKey) {
    return { ok: false, error: 'RULESET_MISMATCH' };
  }
  return { ok: true };
}

function makeSecretHint(entry: Record<string, unknown>): Record<string, unknown> {
  return {
    id: typeof entry.id === 'string' ? entry.id : '',
    revision: typeof entry.revision === 'number' ? entry.revision : 0,
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : '',
    actorUserId: typeof entry.actorUserId === 'string' ? entry.actorUserId : null,
    kind: 'secret-hint',
    isSecret: true,
    redacted: true,
    label: 'Verdeckter Wurf der Spielleitung',
    authoritative: true,
  };
}

/**
 * Role-aware transformation for `rollFeed`, `groupCheck`, and `roll` event payloads.
 * - GM: unwraps `gmOnlyDetails` so full values are present on the entry directly.
 * - Non-GM: replaces secret entries with a minimal redacted hint (zero values/dice/totals/skill/formula)
 *   and ensures `gmOnlyTarget` (SG) is stripped before resolution.
 */
function projectSharedRollContainer(
  sharedInput: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  const shared: Record<string, unknown> = { ...sharedInput };
  if (Array.isArray(shared.rollFeed)) {
    shared.rollFeed = shared.rollFeed.map((item) =>
      isPlainRecord(item) ? projectRollDataForRole(item, role) : item,
    );
  }
  if (isPlainRecord(shared.groupCheck)) {
    const gc: Record<string, unknown> = { ...shared.groupCheck };
    if (role !== 'gm') {
      delete gc.gmOnlyTarget;
    } else if (typeof gc.gmOnlyTarget === 'number') {
      if (gc.target === undefined) gc.target = gc.gmOnlyTarget;
      delete gc.gmOnlyTarget;
    }
    shared.groupCheck = gc;
  }
  return shared;
}

export function projectRollDataForRole(
  value: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  if (!isPlainRecord(value)) return {};
  const isSecretEntry = value.isSecret === true || value.kind === 'secret-hint';
  if (isSecretEntry) {
    if (role === 'gm') {
      const details = isPlainRecord(value.gmOnlyDetails) ? value.gmOnlyDetails : null;
      if (!details) return { ...value, redacted: false };
      const next: Record<string, unknown> = { ...value, ...details, redacted: false };
      delete next.gmOnlyDetails;
      return next;
    }
    return makeSecretHint(value);
  }

  const out: Record<string, unknown> = { ...value };
  if (role !== 'gm') {
    delete out.gmOnlyTarget;
    delete out.gmOnlyDetails;
  } else if (typeof out.gmOnlyTarget === 'number') {
    if (out.target === undefined) out.target = out.gmOnlyTarget;
    delete out.gmOnlyTarget;
  }

  if (isPlainRecord(out.shared)) {
    out.shared = projectSharedRollContainer(out.shared, role);
  }
  const gameplay = isPlainRecord(out.gameplay) ? out.gameplay : null;
  if (gameplay && isPlainRecord(gameplay.shared)) {
    out.gameplay = {
      ...gameplay,
      shared: projectSharedRollContainer(gameplay.shared, role),
    };
  }
  return out;
}

export function resolveRollCommand(input: {
  readonly db: HostDatabase;
  readonly sessionId: string;
  readonly actorUserId: string;
  readonly actorIds?: readonly string[];
  readonly writeAccess: boolean;
  readonly revisionAfter: number;
  readonly updatedAt: string;
  readonly previousShared: Record<string, unknown>;
  readonly rawPayload: Record<string, unknown>;
  readonly rng?: RngFunction;
  readonly registry?: RulesetRegistry;
}): RollResolverOutcome {
  const {
    db,
    sessionId,
    actorUserId,
    writeAccess,
    revisionAfter,
    updatedAt,
    previousShared,
    rawPayload,
  } = input;
  const actorIdList =
    Array.isArray(input.actorIds) && input.actorIds.length > 0 ? input.actorIds : [actorUserId];
  const registry = input.registry ?? defaultRulesetRegistry;
  const activeRng = input.rng ?? createCryptoRng();

  // Read secret flag before stripping forged keys; strictly GM-only.
  const requestedSecret = rawPayload.gmOnly === true || rawPayload.secret === true;
  if (requestedSecret && !writeAccess) {
    return { ok: false, error: 'FORBIDDEN' };
  }

  const sanitized = stripForgedRollKeys(rawPayload);
  const { projectId, rulesetKey } = resolveSessionRulesetKey(db, sessionId);
  const ruleset = registry.find(rulesetKey);

  const actionRaw = typeof sanitized.action === 'string' ? sanitized.action.trim() : '';

  // 1) GM group check prompt / clear
  if (actionRaw === 'promptGroupCheck' || actionRaw === 'clearGroupCheck') {
    if (!writeAccess) return { ok: false, error: 'FORBIDDEN' };
    if (requestedSecret) return { ok: false, error: 'INVALID_OPERATION' };
    if (actionRaw === 'clearGroupCheck') {
      const nextShared: Record<string, unknown> = { ...previousShared };
      delete nextShared.groupCheck;
      return {
        ok: true,
        nextShared,
        eventPayload: {
          action: 'clearGroupCheck',
          authoritative: true,
        },
      };
    }
    if (!ruleset) return { ok: false, error: 'UNSUPPORTED_RULESET' };
    const skillRaw = typeof sanitized.skill === 'string' ? sanitized.skill.trim() : '';
    if (!skillRaw || !ruleset.character.isSkillKey(skillRaw)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const modeInput = sanitized.mode === undefined ? 'normal' : sanitized.mode;
    if (typeof modeInput !== 'string' || !isRollMode(modeInput)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const mode: RollCommandMode = modeInput;
    if (!isFiniteTargetInBounds(sanitized.target)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const target = Math.round(sanitized.target);
    const skillSpec = ruleset.character.getSkill(skillRaw);
    const note =
      typeof sanitized.note === 'string' && sanitized.note.trim()
        ? sanitized.note.trim().slice(0, 200)
        : null;
    const promptId = `prompt-${revisionAfter}-${randomUUID().slice(0, 8)}`;

    // Keep SG (target) ONLY inside `gmOnlyTarget` until resolution.
    const groupCheck: Record<string, unknown> = {
      id: promptId,
      skill: skillRaw,
      skillLabel: skillSpec?.label ?? skillRaw,
      rulesetKey,
      mode,
      note,
      gmOnlyTarget: target,
      createdAt: updatedAt,
      createdByUserId: actorUserId,
      responses: {},
    };
    const feedEntry: Record<string, unknown> = {
      id: `roll-${revisionAfter}-${randomUUID().slice(0, 8)}`,
      revision: revisionAfter,
      createdAt: updatedAt,
      actorUserId,
      kind: 'group-check-prompt',
      promptId,
      skill: skillRaw,
      skillLabel: skillSpec?.label ?? skillRaw,
      rulesetKey,
      mode,
      note,
      gmOnlyTarget: target,
      isSecret: false,
      redacted: false,
      authoritative: true,
    };
    const nextShared: Record<string, unknown> = {
      ...previousShared,
      groupCheck,
      rollFeed: appendRollFeed(previousShared, feedEntry),
    };
    return {
      ok: true,
      nextShared,
      eventPayload: feedEntry,
    };
  }

  // 2) Free dice formula roll (d4–d100, bounded parser)
  const intentRaw = typeof sanitized.intent === 'string' ? sanitized.intent.trim() : '';
  if (intentRaw === 'dice-formula' || typeof sanitized.formula === 'string') {
    const modeInput = sanitized.mode === undefined ? 'normal' : sanitized.mode;
    if (typeof modeInput !== 'string' || !isRollMode(modeInput)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const modeRaw: RollCommandMode = modeInput;
    const diceMode = modeRaw === 'advantage' ? 'adv' : modeRaw === 'disadvantage' ? 'dis' : 'normal';
    const rawFormula =
      typeof sanitized.formula === 'string' && sanitized.formula.trim()
        ? sanitized.formula.trim()
        : '';
    if (!rawFormula) return { ok: false, error: 'INVALID_OPERATION' };
    let rolled;
    try {
      rolled = rollDiceFormula(rawFormula, { rng: activeRng, mode: diceMode });
    } catch {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const critKind = computeCritKind(rolled.natural, rolled.sides);
    const label =
      typeof sanitized.label === 'string' && sanitized.label.trim()
        ? sanitized.label.trim().slice(0, 80)
        : null;
    let followUpToRollId: string | null = null;
    if (sanitized.followUpToRollId !== undefined && sanitized.followUpToRollId !== null) {
      if (typeof sanitized.followUpToRollId !== 'string') {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      const trimmedFollow = sanitized.followUpToRollId.trim();
      if (trimmedFollow.length > MAX_FOLLOW_UP_ROLL_ID_LEN) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      followUpToRollId = trimmedFollow || null;
    }
    const entryId = `roll-${revisionAfter}-${randomUUID().slice(0, 8)}`;

    const details: Record<string, unknown> = {
      kind: followUpToRollId ? 'damage' : 'dice',
      rulesetKey,
      formula: rolled.normalizedFormula,
      mode: modeRaw,
      label,
      followUpToRollId,
      natural: rolled.natural,
      naturals: [...rolled.rawRolls],
      keptRolls: [...rolled.keptRolls],
      flatBonus: rolled.modifier,
      total: rolled.total,
      critKind,
    };

    const feedEntry: Record<string, unknown> = requestedSecret
      ? {
          id: entryId,
          revision: revisionAfter,
          createdAt: updatedAt,
          actorUserId,
          kind: 'secret-hint',
          isSecret: true,
          redacted: false,
          label: 'Verdeckter Wurf der Spielleitung',
          authoritative: true,
          gmOnlyDetails: details,
        }
      : {
          id: entryId,
          revision: revisionAfter,
          createdAt: updatedAt,
          actorUserId,
          ...details,
          isSecret: false,
          redacted: false,
          authoritative: true,
        };

    const nextShared: Record<string, unknown> = {
      ...previousShared,
      rollFeed: appendRollFeed(previousShared, feedEntry),
    };
    return {
      ok: true,
      nextShared,
      eventPayload: feedEntry,
    };
  }

  // 3) Standard skill check (uses authoritative RulesetPackage from play_sessions.ruleset_key)
  if (!ruleset) return { ok: false, error: 'UNSUPPORTED_RULESET' };
  const skillRaw = typeof sanitized.skill === 'string' ? sanitized.skill.trim() : '';
  if (!skillRaw || !ruleset.character.isSkillKey(skillRaw)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  const modeInput = sanitized.mode === undefined ? 'normal' : sanitized.mode;
  if (typeof modeInput !== 'string' || !isRollMode(modeInput)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  let modeRaw: RollCommandMode = modeInput;
  const useDrive = sanitized.useDrive === true;
  if (requestedSecret && useDrive) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  const characterIdRaw =
    typeof sanitized.characterId === 'string' && sanitized.characterId.trim()
      ? sanitized.characterId.trim()
      : null;
  const characterPublicIdRaw =
    typeof sanitized.characterPublicId === 'string' && sanitized.characterPublicId.trim()
      ? sanitized.characterPublicId.trim()
      : null;

  const charLookup = lookupCharacter(
    db,
    sessionId,
    actorUserId,
    characterIdRaw,
    characterPublicIdRaw,
  );
  if (!charLookup.ok) {
    return { ok: false, error: charLookup.error };
  }
  const charRow = charLookup.row;
  if ((characterIdRaw || characterPublicIdRaw) && !charRow) {
    return { ok: false, error: 'CHARACTER_NOT_FOUND' };
  }
  if (charRow) {
    if (!isCharacterInSessionProject(db, sessionId, projectId, charRow)) {
      return { ok: false, error: 'FORBIDDEN' };
    }
    if (
      !writeAccess &&
      (!actorIdList.includes(charRow.owner_user_id) || charRow.character_type !== 'pc')
    ) {
      return { ok: false, error: 'FORBIDDEN' };
    }
    if ((charRow.sheet_status || 'complete') !== 'complete') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    if (resolveCharacterRulesetKey(charRow.sheet_json) !== rulesetKey) {
      return { ok: false, error: 'RULESET_MISMATCH' };
    }
  }
  if (useDrive && !charRow) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  let sheet: Record<string, unknown> = {};
  if (charRow?.sheet_json) {
    try {
      const parsed: unknown = JSON.parse(charRow.sheet_json);
      if (isPlainRecord(parsed)) sheet = parsed;
    } catch {
      sheet = {};
    }
  }
  const level =
    typeof charRow?.level === 'number' && Number.isFinite(charRow.level)
      ? Math.max(1, Math.trunc(charRow.level))
      : readNumber(sheet, 'level', 1);
  const skillSpec = ruleset.character.getSkill(skillRaw);
  const attributeKey = skillSpec?.attribute ?? 'mind';
  const attributeValue = readAttrFromSheet(sheet, attributeKey);
  const skillRank = readSkillRankFromSheet(sheet, skillRaw);
  const experienceBonus = readExperienceBonus(sheet, level);
  // Server authority: never grant +2 from client-supplied `specialization: true`.
  const specialization = 0;

  // Target (SG): GM may override target/resistance; players cannot override target.
  const activeGroupCheck = isPlainRecord(previousShared.groupCheck)
    ? previousShared.groupCheck
    : null;
  let promptIdRaw: string | null = null;
  if (sanitized.promptId !== undefined && sanitized.promptId !== null) {
    if (typeof sanitized.promptId !== 'string') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    promptIdRaw = sanitized.promptId.trim() || null;
  }
  let matchesGroupCheck = false;
  let groupCheckResponseKey: string | null = null;
  if (promptIdRaw !== null) {
    if (!activeGroupCheck || activeGroupCheck.id !== promptIdRaw) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    if (activeGroupCheck.skill !== skillRaw) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    if (typeof activeGroupCheck.mode === 'string' && isRollMode(activeGroupCheck.mode)) {
      modeRaw = activeGroupCheck.mode;
    }
    const existingResponses = isPlainRecord(activeGroupCheck.responses)
      ? activeGroupCheck.responses
      : null;
    groupCheckResponseKey = charRow?.public_id ?? charRow?.id ?? actorUserId;
    if (FORBIDDEN_RECORD_KEYS.has(groupCheckResponseKey)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    if (
      !requestedSecret &&
      existingResponses &&
      Object.prototype.hasOwnProperty.call(existingResponses, groupCheckResponseKey)
    ) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    matchesGroupCheck = true;
  }

  let target =
    typeof previousShared.checkTarget === 'number' && Number.isFinite(previousShared.checkTarget)
      ? Math.round(previousShared.checkTarget)
      : 15;
  const nextSharedBase: Record<string, unknown> = { ...previousShared };

  if (writeAccess) {
    if (sanitized.target !== undefined) {
      if (!isFiniteTargetInBounds(sanitized.target)) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      target = Math.round(sanitized.target);
      if (!requestedSecret) {
        nextSharedBase.checkTarget = target;
      }
    } else if (sanitized.resistance !== undefined) {
      if (!isFiniteTargetInBounds(sanitized.resistance)) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      target = Math.round(sanitized.resistance);
      if (!requestedSecret) {
        nextSharedBase.checkTarget = target;
      }
    } else if (
      matchesGroupCheck &&
      typeof activeGroupCheck?.gmOnlyTarget === 'number' &&
      Number.isFinite(activeGroupCheck.gmOnlyTarget)
    ) {
      target = Math.round(activeGroupCheck.gmOnlyTarget);
    }
  } else if (
    matchesGroupCheck &&
    typeof activeGroupCheck?.gmOnlyTarget === 'number' &&
    Number.isFinite(activeGroupCheck.gmOnlyTarget)
  ) {
    target = Math.round(activeGroupCheck.gmOnlyTarget);
  }

  // Drive pool
  const driveByCharacter: Record<string, number> = isPlainRecord(previousShared.driveByCharacter)
    ? { ...(previousShared.driveByCharacter as Record<string, number>) }
    : {};
  const charKey = charRow?.id ?? `actor:${actorUserId}`;
  const currentDrive =
    typeof driveByCharacter[charKey] === 'number' && Number.isFinite(driveByCharacter[charKey])
      ? Math.max(0, Math.floor(driveByCharacter[charKey]))
      : readInitialDrive(sheet);

  if (useDrive && currentDrive < 1) {
    return { ok: false, error: 'NO_DRIVE' };
  }

  const probeMode: RulesetProbeMode = modeRaw;
  let rollResult;
  try {
    rollResult = ruleset.dice.rollProbe(
      {
        profile: {
          attribute: attributeValue,
          skill: skillRank,
          experienceBonus,
          specialization,
        },
        target,
        mode: probeMode,
        useDrive,
        driveAvailable: currentDrive,
      },
      activeRng,
    );
  } catch {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  if (rollResult.driveSpent > 0 && typeof rollResult.driveRemaining === 'number') {
    driveByCharacter[charKey] = rollResult.driveRemaining;
    nextSharedBase.driveByCharacter = driveByCharacter;
  }

  const grade: RulesetProbeGrade = rollResult.outcome.grade;
  const critKind = computeCritKind(rollResult.outcome.natural, 20);
  const entryId = `roll-${revisionAfter}-${randomUUID().slice(0, 8)}`;

  const resolvedFields: Record<string, unknown> = {
    skill: skillRaw,
    skillLabel: skillSpec?.label ?? skillRaw,
    rulesetKey,
    mode: modeRaw,
    target,
    natural: rollResult.outcome.natural,
    naturals: [...rollResult.outcome.naturals],
    flatBonus: rollResult.outcome.flatBonus,
    total: rollResult.outcome.total,
    grade,
    critKind,
    useDrive,
    driveSpent: rollResult.driveSpent,
    characterPublicId: charRow?.public_id ?? null,
    characterName: charRow?.name ?? null,
    promptId: matchesGroupCheck && typeof activeGroupCheck?.id === 'string' ? activeGroupCheck.id : null,
    authoritative: true,
  };

  const feedEntry: Record<string, unknown> = requestedSecret
    ? {
        id: entryId,
        revision: revisionAfter,
        createdAt: updatedAt,
        actorUserId,
        kind: 'secret-hint',
        isSecret: true,
        redacted: false,
        label: 'Verdeckter Wurf der Spielleitung',
        authoritative: true,
        gmOnlyDetails: {
          kind: 'check',
          ...resolvedFields,
        },
      }
    : {
        id: entryId,
        revision: revisionAfter,
        createdAt: updatedAt,
        actorUserId,
        kind: 'check',
        ...resolvedFields,
        isSecret: false,
        redacted: false,
      };

  nextSharedBase.rollFeed = appendRollFeed(previousShared, feedEntry);
  // Secret GM rolls MUST NOT overwrite shared.lastRoll (prevents leak & overwrite signal).
  if (!requestedSecret) {
    nextSharedBase.lastRoll = {
      ...resolvedFields,
      actorUserId,
    };
  }

  if (!requestedSecret && matchesGroupCheck && activeGroupCheck && groupCheckResponseKey) {
    const responses: Record<string, unknown> = Object.assign(
      Object.create(null) as Record<string, unknown>,
      isPlainRecord(activeGroupCheck.responses) ? activeGroupCheck.responses : {},
    );
    responses[groupCheckResponseKey] = {
      rollId: entryId,
      total: rollResult.outcome.total,
      grade,
      characterName: charRow?.name ?? null,
    };
    nextSharedBase.groupCheck = { ...activeGroupCheck, responses: { ...responses } };
  }

  return {
    ok: true,
    nextShared: nextSharedBase,
    eventPayload: feedEntry,
  };
}
