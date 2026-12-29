/**
 * Server-authoritative combat / encounter / damage / condition resolver (MP-R04 / #1359).
 * Location: server/src/modules/session/internal/session-combat-resolver.ts
 *
 * Uses the shared Ruleset Kernel via `../../rulesets/kernel.ts`.
 * Always sources `rulesetKey` from persisted `play_sessions.ruleset_key`.
 * Never trusts client-supplied initiative, HP, round, currentTurnIndex, actions, status, or rulesetKey.
 * Projects visible NPC HP as qualitative `hpStage` and omits hidden enemies completely for non-GMs.
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  createCryptoRng,
  defaultRulesetRegistry,
  rollDiceFormula,
  type CombatActionSlot,
  type RngFunction,
  type RulesetKey,
  type RulesetRegistry,
} from '../../rulesets/kernel.ts';
import {
  DEFAULT_SESSION_RULESET_KEY,
  resolveCharacterRulesetKey,
} from './session-ruleset.ts';

export const ENCOUNTER_SCHEMA_VERSION = 1 as const;
export const MAX_ENCOUNTER_PARTICIPANTS = 24;
export const MAX_ENCOUNTER_CONDITIONS = 24;
export const MAX_DAMAGE_AMOUNT = 9999;

export const FORGED_ENCOUNTER_KEYS = Object.freeze([
  'initiative',
  'hpCurrent',
  'hpMax',
  'round',
  'currentTurnIndex',
  'authoritative',
  'natural',
  'actions',
  'status',
  'schemaVersion',
] as const);

const EXTRA_STRIP_KEYS = Object.freeze([
  'rulesetKey',
  'ruleset_key',
  'rng',
  'seed',
  'gmOnlyDetails',
  'hpStage',
  'hpRedacted',
  'isHidden',
  'hiddenTurn',
  'previousHp',
  'remainingHp',
  'appliedDamage',
  'mitigatedDamage',
  'ownerUserId',
] as const);

const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_HP_STAGES = new Set<string>([
  'Unverletzt',
  'Angeschlagen',
  'Schwer verletzt',
  'Kampfunfähig',
]);

const KNOWN_ACTION_SLOTS = new Set(['main', 'move', 'free', 'reaction']);

export type EncounterHpStage =
  | 'Unverletzt'
  | 'Angeschlagen'
  | 'Schwer verletzt'
  | 'Kampfunfähig';

export type CombatResolverErrorCode =
  | 'FORBIDDEN'
  | 'INVALID_OPERATION'
  | 'CHARACTER_NOT_FOUND'
  | 'NPC_NOT_FOUND'
  | 'RULESET_MISMATCH'
  | 'UNSUPPORTED_RULESET';

export type CombatResolverOutcome =
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly nextCombatActive: boolean;
      readonly eventPayload: Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: CombatResolverErrorCode };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripForgedKeys(payload: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  for (const key of FORGED_ENCOUNTER_KEYS) delete next[key];
  for (const key of EXTRA_STRIP_KEYS) delete next[key];
  return next;
}

export function resolveHpStage(hpCurrent: number, hpMax: number): EncounterHpStage {
  const safeMax = Number.isFinite(hpMax) && hpMax > 0 ? hpMax : 1;
  const safeCur = Number.isFinite(hpCurrent) ? hpCurrent : 0;
  if (safeCur <= 0) return 'Kampfunfähig';
  const ratio = safeCur / safeMax;
  if (ratio >= 1) return 'Unverletzt';
  if (ratio <= 0.25) return 'Schwer verletzt';
  return 'Angeschlagen';
}

function isHiddenParticipant(participant: Record<string, unknown>): boolean {
  return (
    participant.hidden === true ||
    participant.isHidden === true ||
    participant.gmOnly === true ||
    participant.secret === true ||
    participant.visibility === 'gm_only'
  );
}

function freshActionEconomy(slots: readonly CombatActionSlot[]): Record<string, number> {
  const byId = new Map<string, number>();
  for (const slot of slots) {
    byId.set(slot.id, Math.max(0, Math.floor(slot.perTurn)));
  }
  return {
    main: byId.get('main') ?? 0,
    move: byId.get('move') ?? 0,
    free: byId.get('free') ?? 0,
    reaction: byId.get('reaction') ?? 0,
  };
}

function readAttrFromSheet(sheet: Record<string, unknown>, aliases: readonly string[]): number {
  const attrs = isPlainRecord(sheet.attributes) ? sheet.attributes : null;
  if (!attrs) return 0;
  for (const key of aliases) {
    const val = attrs[key];
    if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  }
  return 0;
}

function readSkillRankFromSheet(sheet: Record<string, unknown>, skillKey: string): number {
  const skills = isPlainRecord(sheet.skills) ? sheet.skills : null;
  if (!skills) return 0;
  const val = skills[skillKey];
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.trunc(val)) : 0;
}

function readPcMaxHpFromSheet(sheet: Record<string, unknown>, endurance: number): number {
  const resources = isPlainRecord(sheet.resources) ? sheet.resources : null;
  const vitals = isPlainRecord(sheet.vitals) ? sheet.vitals : null;
  for (const candidate of [
    sheet.maxHp,
    sheet.maxHealth,
    sheet.hpMax,
    resources?.maxHp,
    resources?.hpMax,
    vitals?.maxHp,
    vitals?.hpMax,
  ]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 1) {
      return Math.min(9999, Math.floor(candidate));
    }
  }
  return Math.max(10, 10 + Math.max(0, endurance) * 2);
}

function readPcCurrentHpFromSheet(sheet: Record<string, unknown>, hpMax: number): number {
  const resources = isPlainRecord(sheet.resources) ? sheet.resources : null;
  const vitals = isPlainRecord(sheet.vitals) ? sheet.vitals : null;
  for (const candidate of [
    sheet.hp,
    sheet.hpCurrent,
    sheet.currentHp,
    resources?.hp,
    resources?.hpCurrent,
    vitals?.hp,
    vitals?.hpCurrent,
  ]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return Math.max(0, Math.min(hpMax, Math.floor(candidate)));
    }
  }
  return hpMax;
}

function readStringArray(raw: unknown, maxLen = MAX_ENCOUNTER_CONDITIONS): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().slice(0, 80);
    if (!trimmed || out.includes(trimmed)) continue;
    out.push(trimmed);
    if (out.length >= maxLen) break;
  }
  return out;
}

function resolveSessionContext(db: HostDatabase, sessionId: string): {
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

function isOwnerInSessionProject(
  db: HostDatabase,
  sessionId: string,
  projectId: string | null,
  ownerUserId: string,
  charId: string,
): boolean {
  if (!projectId) return true;
  const bound = db
    .prepare(
      `SELECT 1 AS ok FROM session_players
        WHERE session_id = ? AND character_id = ? AND left_at IS NULL`,
    )
    .get(sessionId, charId) as { ok: number } | undefined;
  if (bound) return true;
  const projOwner = db
    .prepare('SELECT 1 AS ok FROM projects WHERE id = ? AND gm_user_id = ?')
    .get(projectId, ownerUserId) as { ok: number } | undefined;
  if (projOwner) return true;
  const member = db
    .prepare(
      `SELECT 1 AS ok FROM project_members
        WHERE project_id = ? AND user_id = ? AND active = 1`,
    )
    .get(projectId, ownerUserId) as { ok: number } | undefined;
  return Boolean(member);
}

function parseJsonRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

type CharacterRow = {
  readonly id: string;
  readonly owner_user_id: string;
  readonly character_type: string;
  readonly sheet_status: string | null;
  readonly name: string | null;
  readonly level: number | null;
  readonly sheet_json: string | null;
};

type NpcInstanceRow = {
  readonly id: string;
  readonly project_id: string;
  readonly display_name: string | null;
  readonly snapshot: string | null;
  readonly runtime: string | null;
};

function readActiveEncounter(shared: Record<string, unknown>): Record<string, unknown> | null {
  return isPlainRecord(shared.encounter) ? shared.encounter : null;
}

function readEncounterParticipants(encounter: Record<string, unknown>): Record<string, unknown>[] {
  if (!Array.isArray(encounter.participants)) return [];
  return encounter.participants.filter((item): item is Record<string, unknown> => isPlainRecord(item));
}

function sortParticipants(participants: Record<string, unknown>[]): Record<string, unknown>[] {
  return [...participants].sort((a, b) => {
    const initA = typeof a.initiative === 'number' ? a.initiative : 0;
    const initB = typeof b.initiative === 'number' ? b.initiative : 0;
    if (initB !== initA) return initB - initA;
    const bonusA = typeof a.initiativeBonus === 'number' ? a.initiativeBonus : 0;
    const bonusB = typeof b.initiativeBonus === 'number' ? b.initiativeBonus : 0;
    if (bonusB !== bonusA) return bonusB - bonusA;
    if (a.kind !== b.kind) return a.kind === 'pc' ? -1 : 1;
    const nameA = typeof a.name === 'string' ? a.name : '';
    const nameB = typeof b.name === 'string' ? b.name : '';
    return nameA.localeCompare(nameB, 'de');
  });
}

function syncNpcInstance(
  db: HostDatabase,
  projectId: string | null,
  sessionId: string,
  refId: string,
  hpCurrent: number,
  conditions: readonly string[],
  updatedAt: string,
): void {
  const row = db
    .prepare('SELECT id, project_id, session_id, runtime FROM npc_creature_instances WHERE id = ?')
    .get(refId) as { id: string; project_id: string; session_id: string | null; runtime: string | null } | undefined;
  if (!row) return;
  if (!projectId || row.project_id !== projectId) return;
  if (row.session_id && row.session_id !== sessionId) return;
  const runtime = parseJsonRecord(row.runtime);
  const nextRuntime = {
    ...runtime,
    currentHp: hpCurrent,
    conditions: [...conditions],
  };
  db.prepare('UPDATE npc_creature_instances SET runtime = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(nextRuntime),
    updatedAt,
    row.id,
  );
}

function projectEncounterForRole(
  rawEncounter: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  const participants = readEncounterParticipants(rawEncounter);
  const rawTurnIndex =
    typeof rawEncounter.currentTurnIndex === 'number' && Number.isFinite(rawEncounter.currentTurnIndex)
      ? Math.trunc(rawEncounter.currentTurnIndex)
      : -1;
  const activeOriginal =
    rawTurnIndex >= 0 && rawTurnIndex < participants.length ? participants[rawTurnIndex] : null;
  const activeOriginalId =
    activeOriginal && typeof activeOriginal.id === 'string' ? activeOriginal.id : null;

  if (role === 'gm') {
    const gmParticipants = participants.map((p) => {
      const hpCurrent = typeof p.hpCurrent === 'number' && Number.isFinite(p.hpCurrent) ? p.hpCurrent : 0;
      const hpMax = typeof p.hpMax === 'number' && Number.isFinite(p.hpMax) && p.hpMax > 0 ? p.hpMax : 1;
      return {
        ...p,
        hidden: isHiddenParticipant(p),
        hpStage: resolveHpStage(hpCurrent, hpMax),
      };
    });
    return {
      ...rawEncounter,
      participants: gmParticipants,
    };
  }

  const visible: Record<string, unknown>[] = [];
  for (const p of participants) {
    if (isHiddenParticipant(p)) continue;
    // Explicit allowlist prevents leaking ownerUserId or any unexpected internal/numeric field.
    const baseAllowed: Record<string, unknown> = {
      id: p.id,
      kind: p.kind,
      refId: p.refId,
      name: p.name,
      initiative: p.initiative,
      conditions: Array.isArray(p.conditions) ? p.conditions : [],
      ...(isPlainRecord(p.actions) ? { actions: p.actions } : {}),
    };
    if (p.kind === 'npc') {
      // Double-projection safety: preserve existing hpStage when numeric HP was already stripped.
      const existingStage =
        p.hpRedacted === true && typeof p.hpStage === 'string' && VALID_HP_STAGES.has(p.hpStage)
          ? p.hpStage
          : null;
      const hasNumericHp =
        typeof p.hpCurrent === 'number' &&
        Number.isFinite(p.hpCurrent) &&
        typeof p.hpMax === 'number' &&
        Number.isFinite(p.hpMax) &&
        p.hpMax > 0;
      const hpStage = hasNumericHp
        ? resolveHpStage(p.hpCurrent as number, p.hpMax as number)
        : (existingStage ?? 'Unverletzt');
      visible.push({
        ...baseAllowed,
        hpStage,
        hpRedacted: true,
      });
    } else {
      visible.push({
        ...baseAllowed,
        ...(typeof p.hpCurrent === 'number' ? { hpCurrent: p.hpCurrent } : {}),
        ...(typeof p.hpMax === 'number' ? { hpMax: p.hpMax } : {}),
        ...(typeof p.hpStage === 'string' && VALID_HP_STAGES.has(p.hpStage)
          ? { hpStage: p.hpStage }
          : {}),
      });
    }
  }

  const nextTurnIndex =
    activeOriginalId !== null
      ? visible.findIndex((p) => p.id === activeOriginalId)
      : -1;

  return {
    ...rawEncounter,
    currentTurnIndex: nextTurnIndex,
    participants: visible,
  };
}

function projectSharedEncounterContainer(
  sharedInput: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  if (!isPlainRecord(sharedInput.encounter)) return sharedInput;
  return {
    ...sharedInput,
    encounter: projectEncounterForRole(sharedInput.encounter, role),
  };
}

/**
 * Role-aware projection for `encounter` snapshots and `combat` / `damage` / `condition` event payloads.
 * - GM: unwraps `gmOnlyDetails` on events, retains numeric HP & hidden enemies with `hpStage` and `hidden`.
 * - Non-GM: omits hidden enemies completely, remaps `currentTurnIndex` (using `-1` when active actor is hidden),
 *   replaces visible NPC numeric HP with `hpStage` + `hpRedacted: true`, and strips `gmOnlyDetails`.
 */
export function projectCombatDataForRole(
  value: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  if (!isPlainRecord(value)) return {};
  const out: Record<string, unknown> = { ...value };

  if (isPlainRecord(out.gmOnlyDetails)) {
    if (role === 'gm') {
      const details = out.gmOnlyDetails;
      delete out.gmOnlyDetails;
      Object.assign(out, details);
    } else {
      delete out.gmOnlyDetails;
    }
  }

  if (isPlainRecord(out.encounter)) {
    out.encounter = projectEncounterForRole(out.encounter, role);
  }
  if (isPlainRecord(out.shared)) {
    out.shared = projectSharedEncounterContainer(out.shared, role);
  }
  const gameplay = isPlainRecord(out.gameplay) ? out.gameplay : null;
  if (gameplay && isPlainRecord(gameplay.shared)) {
    out.gameplay = {
      ...gameplay,
      shared: projectSharedEncounterContainer(gameplay.shared, role),
    };
  }
  return out;
}

export function resolveCombatCommand(input: {
  readonly db: HostDatabase;
  readonly sessionId: string;
  readonly kind: 'combat' | 'damage' | 'condition';
  readonly actorUserId: string;
  readonly actorIds?: readonly string[];
  readonly writeAccess: boolean;
  readonly memberRole: 'gm' | 'player' | 'spectator';
  readonly revisionAfter: number;
  readonly updatedAt: string;
  readonly previousShared: Record<string, unknown>;
  readonly previousCombatActive: boolean;
  readonly rawPayload: Record<string, unknown>;
  readonly rng?: RngFunction;
  readonly registry?: RulesetRegistry;
}): CombatResolverOutcome {
  const {
    db,
    sessionId,
    kind,
    actorUserId,
    writeAccess,
    memberRole,
    updatedAt,
    previousShared,
    previousCombatActive,
    rawPayload,
  } = input;
  const actorIdList =
    Array.isArray(input.actorIds) && input.actorIds.length > 0 ? input.actorIds : [actorUserId];
  const registry = input.registry ?? defaultRulesetRegistry;
  const activeRng = input.rng ?? createCryptoRng();

  // Spectators can NEVER mutate combat state.
  if (memberRole === 'spectator') {
    return { ok: false, error: 'FORBIDDEN' };
  }

  const sanitized = stripForgedKeys(rawPayload);
  const { hasPlaySession, projectId, rulesetKey } = resolveSessionContext(db, sessionId);
  const ruleset = registry.find(rulesetKey);
  if (!ruleset) return { ok: false, error: 'UNSUPPORTED_RULESET' };

  // Normalize dual-shape: `generic-gm-actions.ts` sends `kind: 'combat'` with `action: 'damage'|'condition'`.
  const actionRaw =
    kind === 'damage'
      ? 'damage'
      : kind === 'condition'
        ? 'condition'
        : typeof sanitized.action === 'string'
          ? sanitized.action.trim()
          : '';

  if (
    actionRaw !== 'start' &&
    actionRaw !== 'end' &&
    actionRaw !== 'nextTurn' &&
    actionRaw !== 'spendAction' &&
    actionRaw !== 'damage' &&
    actionRaw !== 'condition' &&
    actionRaw !== 'setHidden'
  ) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  // Only `spendAction` may be initiated by a non-GM player (and strictly for own active PC).
  if (actionRaw !== 'spendAction' && !writeAccess) {
    return { ok: false, error: 'FORBIDDEN' };
  }

  // 1) START ENCOUNTER (GM only)
  if (actionRaw === 'start') {
    const existing = readActiveEncounter(previousShared);
    if (existing && existing.status === 'active') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const rawParticipants = Array.isArray(sanitized.participants) ? sanitized.participants : [];
    if (rawParticipants.length < 1 || rawParticipants.length > MAX_ENCOUNTER_PARTICIPANTS) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }

    const seenRefIds = new Set<string>();
    const participants: Record<string, unknown>[] = [];
    const hpByCharacter: Record<string, number> = Object.assign(
      Object.create(null) as Record<string, number>,
      isPlainRecord(previousShared.hpByCharacter) ? previousShared.hpByCharacter : {},
    );
    const conditionsByCharacter: Record<string, string[]> = Object.assign(
      Object.create(null) as Record<string, string[]>,
      isPlainRecord(previousShared.conditionsByCharacter) ? previousShared.conditionsByCharacter : {},
    );

    for (const rawSeed of rawParticipants) {
      if (!isPlainRecord(rawSeed)) return { ok: false, error: 'INVALID_OPERATION' };
      const pKind = rawSeed.kind === 'pc' || rawSeed.kind === 'npc' ? rawSeed.kind : null;
      const refId =
        typeof rawSeed.refId === 'string' && rawSeed.refId.trim()
          ? rawSeed.refId.trim()
          : typeof rawSeed.characterId === 'string' && rawSeed.characterId.trim()
            ? rawSeed.characterId.trim()
            : typeof rawSeed.instanceId === 'string' && rawSeed.instanceId.trim()
              ? rawSeed.instanceId.trim()
              : '';
      if (!pKind || !refId || FORBIDDEN_RECORD_KEYS.has(refId)) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      if (seenRefIds.has(refId)) return { ok: false, error: 'INVALID_OPERATION' };
      seenRefIds.add(refId);
      const id = `${pKind}:${refId}`;

      const fallbackName =
        typeof rawSeed.name === 'string' && rawSeed.name.trim()
          ? rawSeed.name.trim().slice(0, 120)
          : pKind === 'pc'
            ? 'Held'
            : 'Gegner';
      const seedHidden = isHiddenParticipant(rawSeed);

      let name = fallbackName;
      let ownerUserId: string | null = null;
      let hpMax = 20;
      let hpCurrent = 20;
      let initiativeBonus = 0;
      let conditions: string[] = [];
      let hidden = pKind === 'npc' && seedHidden;

      if (pKind === 'pc') {
        if (hasPlaySession) {
          if (!projectId) return { ok: false, error: 'FORBIDDEN' };
          const row = db
            .prepare(
              `SELECT id, owner_user_id, character_type, sheet_status, name, level, sheet_json
                 FROM characters
                WHERE id = ? AND deleted_at IS NULL`,
            )
            .get(refId) as CharacterRow | undefined;
          if (!row) return { ok: false, error: 'CHARACTER_NOT_FOUND' };
          if (row.character_type !== 'pc') return { ok: false, error: 'FORBIDDEN' };
          if (!isOwnerInSessionProject(db, sessionId, projectId, row.owner_user_id, row.id)) {
            return { ok: false, error: 'FORBIDDEN' };
          }
          if ((row.sheet_status || 'complete') !== 'complete') {
            return { ok: false, error: 'INVALID_OPERATION' };
          }
          if (resolveCharacterRulesetKey(row.sheet_json) !== rulesetKey) {
            return { ok: false, error: 'RULESET_MISMATCH' };
          }
          const sheet = parseJsonRecord(row.sheet_json);
          const perception = readAttrFromSheet(sheet, ['perception', 'per', 'wis', 'wisdom', 'wahrnehmung']);
          const endurance = readAttrFromSheet(sheet, ['endurance', 'con', 'constitution', 'konstitution', 'ausdauer']);
          const awarenessRank = readSkillRankFromSheet(sheet, 'awareness');
          const level = typeof row.level === 'number' && Number.isFinite(row.level) ? Math.max(1, Math.trunc(row.level)) : 1;
          name = row.name?.trim() || fallbackName;
          ownerUserId = row.owner_user_id;
          const derived = ruleset.character.derive({ ...sheet, level });
          const sheetHasExplicitMax =
            typeof sheet.maxHp === 'number' ||
            typeof sheet.maxHealth === 'number' ||
            typeof sheet.hpMax === 'number' ||
            (isPlainRecord(sheet.resources) && (typeof sheet.resources.maxHp === 'number' || typeof sheet.resources.hpMax === 'number')) ||
            (isPlainRecord(sheet.vitals) && (typeof sheet.vitals.maxHp === 'number' || typeof sheet.vitals.hpMax === 'number'));
          hpMax = sheetHasExplicitMax
            ? readPcMaxHpFromSheet(sheet, endurance)
            : Math.max(1, Math.min(9999, Math.floor(derived.maxHp || readPcMaxHpFromSheet(sheet, endurance))));
          hpCurrent =
            typeof hpByCharacter[refId] === 'number' && Number.isFinite(hpByCharacter[refId])
              ? Math.max(0, Math.min(hpMax, Math.floor(hpByCharacter[refId])))
              : readPcCurrentHpFromSheet(sheet, hpMax);
          conditions = Array.isArray(conditionsByCharacter[refId])
            ? readStringArray(conditionsByCharacter[refId])
            : readStringArray(sheet.conditions);
          initiativeBonus = ruleset.key === 'sagatree-core'
            ? ruleset.combat.resolvePcInitiativeBonus({ perception, awarenessRank, level })
            : ruleset.combat.initiativeBonus({ ...sheet, level });
          hpByCharacter[refId] = hpCurrent;
          conditionsByCharacter[refId] = conditions;
        }
      } else if (hasPlaySession) {
        if (!projectId) return { ok: false, error: 'FORBIDDEN' };
        const npcRow = db
          .prepare(
            'SELECT id, project_id, session_id, display_name, snapshot, runtime FROM npc_creature_instances WHERE id = ?',
          )
          .get(refId) as (NpcInstanceRow & { readonly session_id: string | null }) | undefined;
        if (npcRow) {
          // Uniform NPC_NOT_FOUND prevents cross-project/cross-session existence oracle.
          if (npcRow.project_id !== projectId || (npcRow.session_id && npcRow.session_id !== sessionId)) {
            return { ok: false, error: 'NPC_NOT_FOUND' };
          }
          const snap = parseJsonRecord(npcRow.snapshot);
          const rt = parseJsonRecord(npcRow.runtime);
          name = npcRow.display_name?.trim() || (typeof snap.name === 'string' && snap.name.trim() ? snap.name.trim() : fallbackName);
          hpMax =
            typeof snap.maxHealth === 'number' && Number.isFinite(snap.maxHealth) && snap.maxHealth >= 1
              ? Math.min(9999, Math.floor(snap.maxHealth))
              : 10;
          hpCurrent =
            typeof rt.currentHp === 'number' && Number.isFinite(rt.currentHp)
              ? Math.max(0, Math.min(hpMax, Math.floor(rt.currentHp)))
              : hpMax;
          conditions = readStringArray(rt.conditions);
          const rawBonus = snap.initiativeBonus;
          initiativeBonus =
            typeof rawBonus === 'number' && Number.isFinite(rawBonus)
              ? Math.max(0, Math.min(40, Math.trunc(rawBonus)))
              : 0;
          if (isHiddenParticipant(rt) || isHiddenParticipant(snap)) {
            hidden = true;
          }
        } else {
          const charNpc = db
            .prepare(
              `SELECT id, owner_user_id, character_type, sheet_status, name, level, sheet_json
                 FROM characters
                WHERE id = ? AND deleted_at IS NULL`,
            )
            .get(refId) as CharacterRow | undefined;
          if (!charNpc) return { ok: false, error: 'NPC_NOT_FOUND' };
          if (!isOwnerInSessionProject(db, sessionId, projectId, charNpc.owner_user_id, charNpc.id)) {
            return { ok: false, error: 'NPC_NOT_FOUND' };
          }
          if (charNpc.character_type !== 'npc') return { ok: false, error: 'FORBIDDEN' };
          if ((charNpc.sheet_status || 'complete') !== 'complete') {
            return { ok: false, error: 'INVALID_OPERATION' };
          }
          if (resolveCharacterRulesetKey(charNpc.sheet_json) !== rulesetKey) {
            return { ok: false, error: 'RULESET_MISMATCH' };
          }
          const sheet = parseJsonRecord(charNpc.sheet_json);
          const perception = readAttrFromSheet(sheet, ['perception', 'per', 'wis', 'wisdom', 'wahrnehmung']);
          const endurance = readAttrFromSheet(sheet, ['endurance', 'con', 'constitution', 'konstitution', 'ausdauer']);
          const awarenessRank = readSkillRankFromSheet(sheet, 'awareness');
          const level = typeof charNpc.level === 'number' && Number.isFinite(charNpc.level) ? Math.max(1, Math.trunc(charNpc.level)) : 1;
          name = charNpc.name?.trim() || fallbackName;
          hpMax = readPcMaxHpFromSheet(sheet, endurance);
          hpCurrent = readPcCurrentHpFromSheet(sheet, hpMax);
          conditions = readStringArray(sheet.conditions);
          initiativeBonus = ruleset.key === 'sagatree-core'
            ? ruleset.combat.resolvePcInitiativeBonus({ perception, awarenessRank, level })
            : ruleset.combat.initiativeBonus({ ...sheet, level });
          if (isHiddenParticipant(sheet)) {
            hidden = true;
          }
        }
      }

      const initRoll = rollDiceFormula('1d20', { rng: activeRng });
      const natural = initRoll.natural ?? 1;
      const initiative = ruleset.combat.resolveInitiativeTotal(natural, initiativeBonus);

      participants.push({
        id,
        kind: pKind,
        refId,
        name,
        ...(ownerUserId ? { ownerUserId } : {}),
        initiative,
        initiativeBonus,
        hpCurrent,
        hpMax,
        conditions,
        actions: freshActionEconomy(ruleset.combat.actionSlots),
        hidden,
      });
    }

    const sorted = sortParticipants(participants);
    const encounter: Record<string, unknown> = {
      schemaVersion: ENCOUNTER_SCHEMA_VERSION,
      status: 'active',
      round: 1,
      currentTurnIndex: 0,
      participants: sorted,
      authoritative: true,
    };
    const nextShared: Record<string, unknown> = {
      ...previousShared,
      encounter,
      hpByCharacter: { ...hpByCharacter },
      conditionsByCharacter: { ...conditionsByCharacter },
    };
    const visibleCount = sorted.filter((p) => !isHiddenParticipant(p)).length;
    return {
      ok: true,
      nextShared,
      nextCombatActive: true,
      eventPayload: {
        action: 'start',
        round: 1,
        participantCount: visibleCount,
        authoritative: true,
        gmOnlyDetails: {
          participantCount: sorted.length,
        },
      },
    };
  }

  // All remaining actions require an active encounter.
  const encounter = readActiveEncounter(previousShared);
  if (!encounter || encounter.status !== 'active') {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  const participants = readEncounterParticipants(encounter);
  if (participants.length === 0) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  // 2) END ENCOUNTER (GM only)
  if (actionRaw === 'end') {
    const nextEncounter: Record<string, unknown> = {
      ...encounter,
      status: 'ended',
      authoritative: true,
    };
    return {
      ok: true,
      nextShared: { ...previousShared, encounter: nextEncounter },
      nextCombatActive: false,
      eventPayload: {
        action: 'end',
        round: typeof encounter.round === 'number' ? encounter.round : 0,
        authoritative: true,
      },
    };
  }

  // 2b) SET HIDDEN ON NPC PARTICIPANT (GM only, MP-U04 / #1363)
  if (actionRaw === 'setHidden') {
    const participantId =
      typeof sanitized.participantId === 'string' ? sanitized.participantId.trim() : '';
    if (!participantId || typeof sanitized.hidden !== 'boolean') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const targetIdx = participants.findIndex((p) => p.id === participantId);
    if (targetIdx < 0) return { ok: false, error: 'INVALID_OPERATION' };
    const target = participants[targetIdx]!;
    if (target.kind !== 'npc') return { ok: false, error: 'INVALID_OPERATION' };
    const nextHidden = sanitized.hidden;
    const nextParticipants = participants.map((p, i) =>
      i === targetIdx ? { ...p, hidden: nextHidden } : p,
    );
    const nextEncounter: Record<string, unknown> = {
      ...encounter,
      participants: nextParticipants,
      authoritative: true,
    };
    return {
      ok: true,
      nextShared: { ...previousShared, encounter: nextEncounter },
      nextCombatActive: true,
      eventPayload: {
        action: 'setHidden',
        redacted: true,
        gmOnly: true,
        authoritative: true,
        gmOnlyDetails: { participantId: target.id, hidden: nextHidden },
      },
    };
  }

  // 3) NEXT TURN (GM only)
  if (actionRaw === 'nextTurn') {
    const curIdx =
      typeof encounter.currentTurnIndex === 'number' && Number.isFinite(encounter.currentTurnIndex)
        ? Math.max(0, Math.min(participants.length - 1, Math.trunc(encounter.currentTurnIndex)))
        : 0;
    const nextIndex = (curIdx + 1) % participants.length;
    const curRound =
      typeof encounter.round === 'number' && Number.isFinite(encounter.round)
        ? Math.max(1, Math.trunc(encounter.round))
        : 1;
    const nextRound = nextIndex === 0 ? curRound + 1 : curRound;
    const nextParticipants = participants.map((p, i) =>
      i === nextIndex
        ? { ...p, actions: freshActionEconomy(ruleset.combat.actionSlots) }
        : p,
    );
    const nextEncounter: Record<string, unknown> = {
      ...encounter,
      round: nextRound,
      currentTurnIndex: nextIndex,
      participants: nextParticipants,
      authoritative: true,
    };
    const activeNext = nextParticipants[nextIndex];
    const hiddenNext = isHiddenParticipant(activeNext);
    const visibleNextIndex = hiddenNext
      ? -1
      : nextParticipants
          .filter((p) => !isHiddenParticipant(p))
          .findIndex((p) => p.id === activeNext.id);
    const eventPayload: Record<string, unknown> = hiddenNext
      ? {
          action: 'nextTurn',
          round: nextRound,
          currentTurnIndex: -1,
          hiddenTurn: true,
          authoritative: true,
          gmOnlyDetails: {
            currentTurnIndex: nextIndex,
            currentParticipantId: activeNext.id,
            currentParticipantName: activeNext.name,
            hiddenTurn: false,
          },
        }
      : {
          action: 'nextTurn',
          round: nextRound,
          currentTurnIndex: visibleNextIndex,
          currentParticipantId: activeNext.id,
          authoritative: true,
          gmOnlyDetails: {
            currentTurnIndex: nextIndex,
          },
        };
    return {
      ok: true,
      nextShared: { ...previousShared, encounter: nextEncounter },
      nextCombatActive: true,
      eventPayload,
    };
  }

  // Locate target participant for spendAction / damage / condition
  const participantIdRaw =
    typeof sanitized.participantId === 'string' ? sanitized.participantId.trim() : '';
  if (!participantIdRaw) return { ok: false, error: 'INVALID_OPERATION' };
  const targetIdx = participants.findIndex((p) => p.id === participantIdRaw);
  if (targetIdx < 0) return { ok: false, error: 'INVALID_OPERATION' };
  const target = participants[targetIdx];

  // 4) SPEND ACTION (GM any; player ONLY own conscious PC; reaction allowed off-turn)
  if (actionRaw === 'spendAction') {
    if (!writeAccess) {
      // Uniform INVALID_OPERATION for hidden targets prevents hidden-enemy ID probing.
      if (isHiddenParticipant(target)) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      if (target.kind !== 'pc') return { ok: false, error: 'FORBIDDEN' };
      let ownerId = typeof target.ownerUserId === 'string' ? target.ownerUserId : null;
      if (!ownerId && hasPlaySession && typeof target.refId === 'string') {
        const ch = db
          .prepare('SELECT owner_user_id FROM characters WHERE id = ? AND deleted_at IS NULL')
          .get(target.refId) as { owner_user_id: string } | undefined;
        ownerId = ch?.owner_user_id ?? null;
      }
      if (!ownerId || !actorIdList.includes(ownerId)) {
        return { ok: false, error: 'FORBIDDEN' };
      }
    }

    const slotRaw = typeof sanitized.slot === 'string' ? sanitized.slot.trim() : '';
    const slotAllowed =
      KNOWN_ACTION_SLOTS.has(slotRaw) &&
      ruleset.combat.actionSlots.some((slot) => slot.id === slotRaw);
    if (!slotAllowed) return { ok: false, error: 'INVALID_OPERATION' };

    if (!writeAccess) {
      const targetHp = typeof target.hpCurrent === 'number' ? target.hpCurrent : 0;
      const targetConds = readStringArray(target.conditions).map((c) => c.trim().toLowerCase());
      if (
        targetHp <= 0 ||
        targetConds.includes('bewusstlos') ||
        targetConds.includes('unconscious') ||
        targetConds.includes('kampfunfähig') ||
        targetConds.includes('tot') ||
        targetConds.includes('dead')
      ) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      const curIdx =
        typeof encounter.currentTurnIndex === 'number' && Number.isFinite(encounter.currentTurnIndex)
          ? Math.trunc(encounter.currentTurnIndex)
          : -1;
      if (slotRaw !== 'reaction' && curIdx !== targetIdx) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
    }

    const actions = isPlainRecord(target.actions) ? { ...target.actions } : freshActionEconomy(ruleset.combat.actionSlots);
    const available = typeof actions[slotRaw] === 'number' ? actions[slotRaw] : 0;
    if (available < 1) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    actions[slotRaw] = available - 1;
    const nextParticipants = participants.map((p, i) =>
      i === targetIdx ? { ...p, actions } : p,
    );
    const nextEncounter: Record<string, unknown> = {
      ...encounter,
      participants: nextParticipants,
      authoritative: true,
    };
    const isHidden = isHiddenParticipant(target);
    const eventPayload: Record<string, unknown> = isHidden
      ? {
          action: 'spendAction',
          redacted: true,
          authoritative: true,
          gmOnlyDetails: {
            participantId: target.id,
            slot: slotRaw,
            remaining: actions[slotRaw],
            redacted: false,
          },
        }
      : {
          action: 'spendAction',
          participantId: target.id,
          slot: slotRaw,
          remaining: actions[slotRaw],
          authoritative: true,
        };
    return {
      ok: true,
      nextShared: { ...previousShared, encounter: nextEncounter },
      nextCombatActive: true,
      eventPayload,
    };
  }

  // 5) DAMAGE / HEAL (GM only)
  if (actionRaw === 'damage') {
    const modeInput = sanitized.mode === undefined ? 'damage' : sanitized.mode;
    if (modeInput !== 'damage' && modeInput !== 'heal') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const rawAmount = sanitized.amount;
    if (
      typeof rawAmount !== 'number' ||
      !Number.isFinite(rawAmount) ||
      !Number.isInteger(rawAmount) ||
      rawAmount < 0 ||
      rawAmount > MAX_DAMAGE_AMOUNT
    ) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const hpMax =
      typeof target.hpMax === 'number' && Number.isFinite(target.hpMax) && target.hpMax > 0
        ? Math.floor(target.hpMax)
        : 1;
    const prevHp =
      typeof target.hpCurrent === 'number' && Number.isFinite(target.hpCurrent)
        ? Math.max(0, Math.min(hpMax, Math.floor(target.hpCurrent)))
        : hpMax;
    let nextHp = prevHp;
    let nextConditions = readStringArray(target.conditions);

    if (modeInput === 'damage') {
      nextHp = Math.max(0, prevHp - rawAmount);
      const lowerConds = nextConditions.map((c) => c.trim().toLowerCase());
      if (
        prevHp > 0 &&
        nextHp === 0 &&
        !lowerConds.includes('bewusstlos') &&
        !lowerConds.includes('unconscious')
      ) {
        if (nextConditions.length >= MAX_ENCOUNTER_CONDITIONS) {
          nextConditions = [...nextConditions.slice(0, MAX_ENCOUNTER_CONDITIONS - 1), 'bewusstlos'];
        } else {
          nextConditions = [...nextConditions, 'bewusstlos'];
        }
      }
    } else {
      nextHp = Math.min(hpMax, prevHp + rawAmount);
      if (prevHp === 0 && nextHp > 0) {
        nextConditions = nextConditions.filter((c) => {
          const lower = c.trim().toLowerCase();
          return lower !== 'bewusstlos' && lower !== 'unconscious';
        });
      }
    }

    const updatedTarget: Record<string, unknown> = {
      ...target,
      hpCurrent: nextHp,
      conditions: nextConditions,
    };
    const nextParticipants = participants.map((p, i) =>
      i === targetIdx ? updatedTarget : p,
    );
    const nextShared: Record<string, unknown> = {
      ...previousShared,
      encounter: { ...encounter, participants: nextParticipants, authoritative: true },
    };

    const refId = typeof target.refId === 'string' ? target.refId : '';
    if (target.kind === 'pc' && refId && !FORBIDDEN_RECORD_KEYS.has(refId)) {
      const hpByCharacter = Object.assign(
        Object.create(null) as Record<string, number>,
        isPlainRecord(previousShared.hpByCharacter) ? previousShared.hpByCharacter : {},
      );
      const conditionsByCharacter = Object.assign(
        Object.create(null) as Record<string, string[]>,
        isPlainRecord(previousShared.conditionsByCharacter) ? previousShared.conditionsByCharacter : {},
      );
      hpByCharacter[refId] = nextHp;
      conditionsByCharacter[refId] = nextConditions;
      nextShared.hpByCharacter = { ...hpByCharacter };
      nextShared.conditionsByCharacter = { ...conditionsByCharacter };
    } else if (target.kind === 'npc' && refId) {
      syncNpcInstance(db, projectId, sessionId, refId, nextHp, nextConditions, updatedAt);
    }

    const isHidden = isHiddenParticipant(target);
    const hpStage = resolveHpStage(nextHp, hpMax);
    let eventPayload: Record<string, unknown>;
    if (isHidden) {
      eventPayload = {
        action: 'damage',
        redacted: true,
        authoritative: true,
        gmOnlyDetails: {
          participantId: target.id,
          mode: modeInput,
          amount: rawAmount,
          previousHp: prevHp,
          hpCurrent: nextHp,
          hpMax,
          hpStage,
          redacted: false,
        },
      };
    } else if (target.kind === 'npc') {
      eventPayload = {
        action: 'damage',
        participantId: target.id,
        mode: modeInput,
        hpStage,
        hpRedacted: true,
        authoritative: true,
        gmOnlyDetails: {
          amount: rawAmount,
          previousHp: prevHp,
          hpCurrent: nextHp,
          hpMax,
          hpRedacted: false,
        },
      };
    } else {
      eventPayload = {
        action: 'damage',
        participantId: target.id,
        mode: modeInput,
        amount: rawAmount,
        hpCurrent: nextHp,
        hpMax,
        hpStage,
        authoritative: true,
      };
    }

    return {
      ok: true,
      nextShared,
      nextCombatActive: true,
      eventPayload,
    };
  }

  // 6) CONDITION ADD / REMOVE (GM only)
  const opInput = sanitized.op === undefined ? 'add' : sanitized.op;
  if (opInput !== 'add' && opInput !== 'remove') {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  const conditionRaw = typeof sanitized.condition === 'string' ? sanitized.condition.trim().slice(0, 80) : '';
  if (!conditionRaw) return { ok: false, error: 'INVALID_OPERATION' };

  let nextConditions = readStringArray(target.conditions);
  if (opInput === 'add') {
    if (!nextConditions.includes(conditionRaw)) {
      if (nextConditions.length >= MAX_ENCOUNTER_CONDITIONS) {
        return { ok: false, error: 'INVALID_OPERATION' };
      }
      nextConditions = [...nextConditions, conditionRaw];
    }
  } else {
    nextConditions = nextConditions.filter((c) => c !== conditionRaw);
  }
  const nextParticipants = participants.map((p, i) =>
    i === targetIdx ? { ...p, conditions: nextConditions } : p,
  );
  const nextShared: Record<string, unknown> = {
    ...previousShared,
    encounter: { ...encounter, participants: nextParticipants, authoritative: true },
  };
  const refId = typeof target.refId === 'string' ? target.refId : '';
  if (target.kind === 'pc' && refId && !FORBIDDEN_RECORD_KEYS.has(refId)) {
    const conditionsByCharacter = Object.assign(
      Object.create(null) as Record<string, string[]>,
      isPlainRecord(previousShared.conditionsByCharacter) ? previousShared.conditionsByCharacter : {},
    );
    conditionsByCharacter[refId] = nextConditions;
    nextShared.conditionsByCharacter = { ...conditionsByCharacter };
  } else if (target.kind === 'npc' && refId) {
    const hpCurrent = typeof target.hpCurrent === 'number' && Number.isFinite(target.hpCurrent) ? Math.max(0, Math.floor(target.hpCurrent)) : 0;
    syncNpcInstance(db, projectId, sessionId, refId, hpCurrent, nextConditions, updatedAt);
  }

  const isHidden = isHiddenParticipant(target);
  const eventPayload: Record<string, unknown> = isHidden
    ? {
        action: 'condition',
        redacted: true,
        authoritative: true,
        gmOnlyDetails: {
          participantId: target.id,
          op: opInput,
          condition: conditionRaw,
          redacted: false,
        },
      }
    : {
        action: 'condition',
        participantId: target.id,
        op: opInput,
        condition: conditionRaw,
        authoritative: true,
      };

  return {
    ok: true,
    nextShared,
    nextCombatActive: true,
    eventPayload,
  };
}
