/**
 * SQLite SessionRuntime store — atomic state/revision/event/idempotency (ADR-ST-08).
 * Location: server/src/modules/session/internal/session-runtime-store.ts
 *
 * Persists the shared domain `SessionRuntimeState` contract (status/roster/gameplay).
 * Commands use domain `SessionEventKind` + payload (same shape as the legacy RPC port).
 * expectedRevision is concurrency metadata only — not part of the operation fingerprint.
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { isSqliteBusyError } from '../../../persistence/open-database.ts';
import {
  assertPlaySessionStatusTransition,
  assertSessionEventKind,
  emptyGameplayState,
  normalizePlaySessionStatus,
  type PlaySessionStatus,
  type SessionEventKind,
  type SessionGameplayState,
  type SessionPresenceEntry,
  type SessionRuntimeState,
} from './session-runtime-domain.ts';
import { canonicalJson, digest } from './canonical.ts';
import type { RngFunction, RulesetRegistry } from '../../rulesets/kernel.ts';
import {
  resolveRollCommand,
  validatePresenceCharacterBinding,
} from './session-roll-resolver.ts';
import { resolveCombatCommand } from './session-combat-resolver.ts';
import { isSheetGameplayAction, resolveSheetCommand } from './session-sheet-resolver.ts';
import { isBoardSceneAction, resolveBoardCommand } from './session-board-resolver.ts';
import { isTurnTimerAction, resolveTurnTimerCommand } from './session-turn-timer-resolver.ts';
import { hasDirectorStageAccess, isSolavisStageCuePayload, normalizeActorIdList, resolveSolavisStageCueCommand } from './session-solavis-stage-resolver.ts';

export type { SessionRuntimeState };

export type SessionCommandOp = {
  readonly kind: SessionEventKind | string;
  readonly payload?: Record<string, unknown>;
};

export type ApplyCommandInput = {
  readonly sessionId: string;
  readonly expectedRevision: number;
  readonly idempotencyKey: string;
  readonly op: SessionCommandOp;
};

export type ApplyCommandSuccess = {
  readonly ok: true;
  readonly committed: boolean;
  readonly snapshot: SessionRuntimeState;
  readonly projectId?: string;
};

export type ApplyCommandFailure = {
  readonly ok: false;
  readonly error:
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'INVALID_COMMAND'
    | 'INVALID_IDEMPOTENCY_KEY'
    | 'INVALID_REVISION'
    | 'INVALID_OPERATION'
    | 'STALE_REVISION'
    | 'IDEMPOTENCY_MISMATCH'
    | 'DATABASE_BUSY'
    | 'SESSION_NOT_FOUND'
    | 'CHARACTER_NOT_FOUND'
    | 'NPC_NOT_FOUND'
    | 'RULESET_MISMATCH'
    | 'UNSUPPORTED_RULESET'
    | 'NO_DRIVE';
  readonly expected?: number;
  readonly actual?: number;
};

export type ApplyCommandResult = ApplyCommandSuccess | ApplyCommandFailure;

/** Durable event notice — fired only after COMMIT (ADR-ST-08 §8). Never on replay/deny. */
export type SessionCommittedPublication = {
  readonly sessionId: string;
  readonly revision: number;
  readonly eventSequence: number;
  readonly actorUserId: string;
  readonly idempotencyKey: string;
  readonly kind: SessionEventKind;
  readonly payload: Record<string, unknown>;
  readonly snapshot: SessionRuntimeState;
};

export type SessionCommittedPublisher = (event: SessionCommittedPublication) => void;

export type SessionRuntimeStore = {
  readonly seedSession: (input: {
    readonly sessionId: string;
    readonly projectId: string;
    readonly writers: readonly string[];
    readonly readers?: readonly string[];
    readonly initial?: Partial<Pick<SessionRuntimeState, 'status' | 'roster' | 'gameplay'>>;
  }) => void;
  readonly applyCommand: (
    actorUserId: string,
    command: ApplyCommandInput,
    actorIds?: readonly string[],
  ) => ApplyCommandResult;
  readonly readSnapshot: (
    actorUserId: string,
    sessionId: string,
    actorIds?: readonly string[],
  ) =>
    | { ok: true; snapshot: SessionRuntimeState; projectId: string }
    | { ok: false; error: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'SESSION_NOT_FOUND' };
  /** Durable events with revision > afterRevision (for realtime resync, capped at 200). */
  readonly listEventsSince: (
    actorUserId: string,
    sessionId: string,
    afterRevision: number,
    actorIds?: readonly string[],
  ) =>
    | {
        ok: true;
        events: readonly {
          readonly revision: number;
          readonly eventSequence: number;
          readonly actorUserId: string;
          readonly kind: string;
          readonly payload: Record<string, unknown>;
        }[];
        readonly truncated?: boolean;
      }
    | { ok: false; error: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'SESSION_NOT_FOUND' };
  /** Membership mutation for tests / revoke paths — never a client-elevated join. */
  readonly revokeMembership: (sessionId: string, actorUserId: string) => void;
  /** Demote/promote write access without removing membership (fan-out recheck paths). */
  readonly setMembershipCanWrite: (
    sessionId: string,
    actorUserId: string,
    canWrite: boolean,
  ) => void;
  /** Authoritative membership for projections — never trust client-claimed roles. */
  readonly resolveMembership: (
    actorUserId: string,
    sessionId: string,
    actorIds?: readonly string[],
  ) =>
    | { ok: true; canWrite: boolean; role?: 'gm' | 'player' | 'spectator' }
    | { ok: false; error: 'UNAUTHENTICATED' | 'FORBIDDEN' };
};

const MAX_LIST_EVENTS_SINCE = 200;

function resolveSessionProjectRole(
  db: HostDatabase,
  sessionId: string,
  actorIds: readonly string[],
  canWrite: boolean,
): 'gm' | 'player' | 'spectator' {
  if (canWrite) return 'gm';
  if (actorIds.length === 0) return 'spectator';
  const playSession = db.prepare('SELECT project_id FROM play_sessions WHERE session_id = ?').get(sessionId) as { project_id: string | null } | undefined;
  if (!playSession) return 'player';
  const ph = actorIds.map(() => '?').join(', ');
  const rows = db.prepare(`SELECT role FROM project_members WHERE project_id = ? AND user_id IN (${ph}) AND active = 1`).all(playSession.project_id ?? '', ...actorIds) as Array<{ role: string }>;
  // Never elevate a demoted writer (can_write=0) back to 'gm' projection role.
  if (rows.some((r) => r.role === 'player' || r.role === 'gm' || r.role === 'co_gm')) return 'player';
  if (rows.some((r) => r.role === 'spectator')) return 'spectator';
  return 'spectator';
}

function failure(
  error: ApplyCommandFailure['error'],
  extra: { expected?: number; actual?: number } = {},
): ApplyCommandFailure {
  return { ok: false, error, ...extra };
}

function memberCanWrite(db: HostDatabase, sessionId: string, actorIds: readonly string[]): boolean | null {
  if (actorIds.length === 0) return null;
  const ph = actorIds.map(() => '?').join(', ');
  const row = db.prepare(`SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id IN (${ph}) ORDER BY can_write DESC LIMIT 1`).get(sessionId, ...actorIds) as { can_write: number } | undefined;
  if (!row) return null;
  if (row.can_write !== 1) return false;
  const playSession = db.prepare('SELECT project_id FROM play_sessions WHERE session_id = ?').get(sessionId) as { project_id: string | null } | undefined;
  if (playSession?.project_id) {
    const roles = db.prepare(`SELECT role FROM project_members WHERE project_id = ? AND user_id IN (${ph}) AND active = 1`).all(playSession.project_id, ...actorIds) as Array<{ role: string }>;
    if (roles.length > 0 && !roles.some((r) => r.role === 'gm' || r.role === 'co_gm')) return false;
  }
  return true;
}

function memberExists(db: HostDatabase, sessionId: string, actorIds: readonly string[]): boolean {
  if (actorIds.length === 0) return false;
  const ph = actorIds.map(() => '?').join(', ');
  return Boolean(db.prepare(`SELECT 1 AS ok FROM session_members WHERE session_id = ? AND actor_user_id IN (${ph}) LIMIT 1`).get(sessionId, ...actorIds));
}

function emptySnapshot(sessionId: string): SessionRuntimeState {
  return {
    sessionId,
    revision: 0,
    status: 'waiting',
    roster: [],
    gameplay: emptyGameplayState(),
    updatedAt: new Date(0).toISOString(),
  };
}

function mergePresence(
  roster: readonly SessionPresenceEntry[],
  entry: SessionPresenceEntry,
): SessionPresenceEntry[] {
  const without = roster.filter((row) => row.userId !== entry.userId);
  return [...without, entry];
}

const VALID_KNOWLEDGE_VISIBILITIES = new Set([
  'public',
  'gm_only',
  'discovered',
  'character_specific',
  'program',
]);

function parseRevealTargetPayload(
  raw: unknown,
):
  | { readonly kind: 'everyone' | 'players' | 'program' }
  | { readonly kind: 'character'; readonly characterId: string }
  | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'everyone' || obj.kind === 'players' || obj.kind === 'program') {
    return { kind: obj.kind };
  }
  if (obj.kind === 'character') {
    const characterId =
      typeof obj.characterId === 'string' ? obj.characterId.trim().slice(0, 128) : '';
    if (!characterId) return null;
    return { kind: 'character', characterId };
  }
  return null;
}

function reduceRevealKnowledge(
  previousShared: Record<string, unknown>,
  payload: Record<string, unknown>,
  actorUserId: string,
  updatedAt: string,
): { readonly nextShared: Record<string, unknown>; readonly eventPayload: Record<string, unknown> } | null {
  const factId = typeof payload.factId === 'string' ? payload.factId.trim().slice(0, 128) : '';
  const target = parseRevealTargetPayload(payload.target);
  if (!factId || !target) return null;

  const rawKnowledge = previousShared.knowledge;
  const existing =
    rawKnowledge &&
    typeof rawKnowledge === 'object' &&
    !Array.isArray(rawKnowledge) &&
    (rawKnowledge as Record<string, unknown>).authoritative === true &&
    (rawKnowledge as Record<string, unknown>).schemaVersion === 1
      ? (rawKnowledge as Record<string, unknown>)
      : null;

  const prevFacts = Array.isArray(existing?.facts) ? [...(existing.facts as Record<string, unknown>[])] : [];
  const prevDiscoveries = Array.isArray(existing?.discoveries)
    ? [...(existing.discoveries as Record<string, unknown>[])]
    : [];
  const prevReveals = Array.isArray(existing?.reveals)
    ? [...(existing.reveals as Record<string, unknown>[])]
    : [];

  const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 160) : '';
  const rawVis = typeof payload.visibility === 'string' ? payload.visibility.trim() : '';
  const visibility = VALID_KNOWLEDGE_VISIBILITIES.has(rawVis) ? rawVis : 'discovered';
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 4000) : null;
  const characterId =
    typeof payload.characterId === 'string' && payload.characterId.trim()
      ? payload.characterId.trim().slice(0, 128)
      : null;

  let nextFacts = prevFacts;
  if (title) {
    const factRecord: Record<string, unknown> = {
      id: factId,
      title,
      visibility,
      body,
      handoutRef: null,
      characterId,
    };
    const filtered = prevFacts.filter((f) => f && f.id !== factId);
    nextFacts = [...filtered, factRecord].slice(-200);
  }

  const revealId = `rev-${randomUUID()}`;
  const revealRecord: Record<string, unknown> = {
    id: revealId,
    factId,
    target,
    revealedAt: updatedAt,
    byUserId: actorUserId,
  };
  const nextReveals = [...prevReveals, revealRecord].slice(-400);

  let nextDiscoveries = prevDiscoveries;
  if (target.kind === 'everyone' || target.kind === 'players' || target.kind === 'character') {
    if (!prevDiscoveries.some((d) => d && d.factId === factId)) {
      nextDiscoveries = [
        ...prevDiscoveries,
        { factId, discoveredAt: updatedAt, byUserId: actorUserId },
      ].slice(-400);
    }
  }

  const nextKnowledge: Record<string, unknown> = {
    schemaVersion: 1,
    authoritative: true,
    facts: nextFacts,
    discoveries: nextDiscoveries,
    reveals: nextReveals,
    updatedAt,
  };

  return {
    nextShared: {
      ...previousShared,
      knowledge: nextKnowledge,
    },
    eventPayload: {
      id: factId,
      factId,
      revealId,
      target,
      visibility,
      ...(title ? { title } : {}),
    },
  };
}

function applyOp(
  previous: SessionRuntimeState,
  kind: SessionEventKind,
  payload: Record<string, unknown>,
  updatedAt: string,
): SessionRuntimeState {
  if (kind === 'status') {
    const nextStatus = normalizePlaySessionStatus(String(payload.status ?? ''));
    assertPlaySessionStatusTransition(previous.status, nextStatus);
    return { ...previous, status: nextStatus, updatedAt };
  }
  if (kind === 'presence') {
    const rawUserId = typeof payload.userId === 'string' ? payload.userId.trim() : '';
    if (!rawUserId) throw new Error('INVALID_OPERATION');
    const prior = previous.roster.find((row) => row.userId === rawUserId);
    const hasCharacterId = Object.prototype.hasOwnProperty.call(payload, 'characterId');
    let characterId: string | null = prior?.characterId ?? null;
    if (hasCharacterId) {
      if (payload.characterId === null || payload.characterId === undefined) {
        characterId = null;
      } else if (typeof payload.characterId === 'string') {
        characterId = payload.characterId.trim() || null;
      } else {
        throw new Error('INVALID_OPERATION');
      }
    }
    const entry: SessionPresenceEntry = {
      userId: rawUserId,
      characterId,
      isOnline: payload.isOnline === true,
      joinedAt:
        typeof payload.joinedAt === 'string' && payload.joinedAt
          ? payload.joinedAt
          : updatedAt,
    };
    return { ...previous, roster: mergePresence(previous.roster, entry), updatedAt };
  }
  if (kind === 'gameplay' || kind === 'scene') {
    const incomingShared =
      payload.shared && typeof payload.shared === 'object' && !Array.isArray(payload.shared)
        ? { ...(payload.shared as Record<string, unknown>) }
        : null;
    if (incomingShared) {
      // Combat, roll, knowledge, adventure, board & sheet authoritative state must never be blind-merged via scene/gameplay.
      delete incomingShared.encounter;
      delete incomingShared.hpByCharacter;
      delete incomingShared.conditionsByCharacter;
      delete incomingShared.gmNotesByCharacter;
      delete incomingShared.resourcesByCharacter;
      delete incomingShared.driveByCharacter;
      delete incomingShared.sceneVisible;
      delete incomingShared.board;
      delete incomingShared.turnTimer;
      delete incomingShared.rollFeed;
      delete incomingShared.groupCheck;
      delete incomingShared.knowledge;
      delete incomingShared.adventure;
      delete incomingShared.__proto__;
      delete incomingShared.constructor;
      delete incomingShared.prototype;
    }
    const gameplay: SessionGameplayState = {
      sceneId:
        typeof payload.sceneId === 'string'
          ? payload.sceneId
          : previous.gameplay.sceneId,
      combatActive: previous.gameplay.combatActive,
      shared: incomingShared
        ? { ...previous.gameplay.shared, ...incomingShared }
        : previous.gameplay.shared,
    };
    return { ...previous, gameplay, updatedAt };
  }
  // Other event kinds append as no-op state mutation (audit via session_events) for CAS proof.
  return { ...previous, updatedAt };
}

export function createSessionRuntimeStore(
  db: HostDatabase,
  options: {
    readonly onCommitted?: SessionCommittedPublisher;
    readonly rng?: RngFunction;
    readonly registry?: RulesetRegistry;
  } = {},
): SessionRuntimeStore {
  return {
    seedSession(input) {
      const base = emptySnapshot(input.sessionId);
      const snapshot: SessionRuntimeState = {
        ...base,
        status: (input.initial?.status as PlaySessionStatus | undefined) ?? base.status,
        roster: input.initial?.roster ?? base.roster,
        gameplay: input.initial?.gameplay ?? base.gameplay,
      };
      const body = {
        status: snapshot.status,
        roster: snapshot.roster,
        gameplay: snapshot.gameplay,
      };
      const stateJson = canonicalJson(body);
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at) VALUES (?, ?, 0, ?, ?)',
        ).run(input.sessionId, input.projectId, stateJson, snapshot.updatedAt);
        for (const writer of input.writers) {
          db.prepare(
            'INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 1)',
          ).run(input.sessionId, writer);
        }
        for (const reader of input.readers ?? []) {
          db.prepare(
            'INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 0)',
          ).run(input.sessionId, reader);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    applyCommand(actorUserId, command, actorIdsArg): ApplyCommandResult {
      if (!actorUserId) return failure('UNAUTHENTICATED');
      const actorIdList = normalizeActorIdList(actorUserId, actorIdsArg);
      if (!command || typeof command.sessionId !== 'string' || !command.sessionId.trim()) {
        return failure('INVALID_COMMAND');
      }
      const sessionId = command.sessionId.trim();
      const idempotencyKey =
        typeof command.idempotencyKey === 'string' ? command.idempotencyKey.trim() : '';
      // Non-empty key required (ADR-ST-08). No product-wide byte cap (capacity deferred to MIG-700).
      if (!idempotencyKey) return failure('INVALID_IDEMPOTENCY_KEY');
      if (
        typeof command.expectedRevision !== 'number' ||
        !Number.isSafeInteger(command.expectedRevision) ||
        command.expectedRevision < 0
      ) {
        return failure('INVALID_REVISION');
      }

      let kind: SessionEventKind;
      try {
        kind = assertSessionEventKind(String(command.op?.kind ?? ''));
      } catch {
        return failure('INVALID_OPERATION');
      }
      const payload =
        command.op?.payload && typeof command.op.payload === 'object' && !Array.isArray(command.op.payload)
          ? command.op.payload
          : {};

      // expectedRevision excluded from fingerprint (ADR-ST-08).
      const payloadHash = digest({ version: 1, kind, payload });

      let inTransaction = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        inTransaction = true;

        const writeAccess = memberCanWrite(db, sessionId, actorIdList);
        // Presence & Roll: session members may update own presence; only GM and players
        // (never spectators) may submit roll commands. GM-only options are enforced inside resolveRollCommand.
        const presenceAllowed = kind === 'presence' && writeAccess !== null;
        const memberRole =
          writeAccess !== null
            ? resolveSessionProjectRole(db, sessionId, actorIdList, writeAccess)
            : null;
        const rollAllowed = kind === 'roll' && writeAccess !== null && memberRole !== 'spectator';
        const combatSpendAllowed =
          kind === 'combat' &&
          writeAccess !== null &&
          memberRole !== 'spectator' &&
          typeof payload.action === 'string' &&
          payload.action.trim() === 'spendAction';
        const sheetAllowed =
          kind === 'gameplay' &&
          writeAccess !== null &&
          memberRole === 'player' &&
          isSheetGameplayAction(payload);
        const boardMoveAllowed = kind === 'scene' && writeAccess !== null && memberRole === 'player' && isBoardSceneAction(payload) && payload.boardAction === 'moveToken';
        const cueStageAllowed = kind === 'cue' && writeAccess !== null && isSolavisStageCuePayload(payload) && hasDirectorStageAccess(db, sessionId, actorUserId, writeAccess, actorIdList);
        if (writeAccess === null || (!writeAccess && !presenceAllowed && !rollAllowed && !combatSpendAllowed && !sheetAllowed && !boardMoveAllowed && !cueStageAllowed)) {
          db.exec('ROLLBACK');
          inTransaction = false;
          return failure('FORBIDDEN');
        }
        // Normalize presence userId + characterId once so validation, applyOp, and session_players match.
        let presenceTargetUserId: string | null = null;
        let presenceHasCharId = false;
        let presenceCharId: string | null = null;
        if (kind === 'presence') {
          presenceTargetUserId =
            typeof payload.userId === 'string' ? payload.userId.trim() : '';
          if (!presenceTargetUserId) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          // Readers may only mutate their own roster entry — never forge another userId.
          if (writeAccess === false && presenceTargetUserId !== actorUserId) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('FORBIDDEN');
          }
          presenceHasCharId = Object.prototype.hasOwnProperty.call(payload, 'characterId');
          if (presenceHasCharId) {
            const rawChar = payload.characterId;
            if (rawChar === null || rawChar === undefined) {
              presenceCharId = null;
            } else if (typeof rawChar === 'string') {
              presenceCharId = rawChar.trim() || null;
            } else {
              db.exec('ROLLBACK');
              inTransaction = false;
              return failure('INVALID_OPERATION');
            }
          }
        }

        const existing = db
          .prepare(
            'SELECT actor_user_id, payload_hash, result_json FROM command_idempotency WHERE session_id = ? AND idempotency_key = ?',
          )
          .get(sessionId, idempotencyKey) as
          | { actor_user_id: string; payload_hash: string; result_json: string }
          | undefined;

        if (existing) {
          const projRow = db
            .prepare('SELECT project_id FROM session_runtime WHERE session_id = ?')
            .get(sessionId) as { project_id: string } | undefined;
          db.exec('ROLLBACK');
          inTransaction = false;
          if (existing.actor_user_id !== actorUserId || existing.payload_hash !== payloadHash) {
            return failure('IDEMPOTENCY_MISMATCH');
          }
          const prior = JSON.parse(existing.result_json) as SessionRuntimeState;
          return { ok: true, committed: false, snapshot: prior, projectId: projRow?.project_id };
        }

        // Pre-existing High security fix: validate presence characterId ownership/PC/sheet/ruleset
        // AFTER idempotency lookup so retries succeed even if character state later changed.
        if (kind === 'presence' && presenceHasCharId && presenceCharId && presenceTargetUserId) {
          const targetOwnerIds =
            presenceTargetUserId === actorUserId ? actorIdList : [presenceTargetUserId];
          const bindingCheck = validatePresenceCharacterBinding(
            db,
            sessionId,
            targetOwnerIds,
            presenceCharId,
          );
          if (!bindingCheck.ok) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure(bindingCheck.error);
          }
        }

        const current = db
          .prepare(
            'SELECT project_id, revision, state_json, updated_at FROM session_runtime WHERE session_id = ?',
          )
          .get(sessionId) as
          | { project_id: string; revision: number; state_json: string; updated_at: string }
          | undefined;
        if (!current) {
          db.exec('ROLLBACK');
          inTransaction = false;
          return failure('SESSION_NOT_FOUND');
        }
        if (current.revision !== command.expectedRevision) {
          db.exec('ROLLBACK');
          inTransaction = false;
          return failure('STALE_REVISION', {
            expected: command.expectedRevision,
            actual: current.revision,
          });
        }

        const body = JSON.parse(current.state_json) as {
          status: PlaySessionStatus;
          roster: SessionPresenceEntry[];
          gameplay: SessionGameplayState;
        };
        const previous: SessionRuntimeState = {
          sessionId,
          revision: current.revision,
          status: body.status,
          roster: body.roster,
          gameplay: body.gameplay,
          updatedAt: current.updated_at,
        };

        const updatedAt = new Date().toISOString();
        let next: SessionRuntimeState;
        let eventPayload: Record<string, unknown> = payload;

        if (kind === 'roll') {
          if (previous.status === 'completed') {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          const rollOutcome = resolveRollCommand({
            db,
            sessionId,
            actorUserId,
            actorIds: actorIdList,
            writeAccess: writeAccess === true,
            revisionAfter: current.revision + 1,
            updatedAt,
            previousShared: previous.gameplay.shared,
            rawPayload: payload,
            rng: options.rng,
            registry: options.registry,
          });
          if (!rollOutcome.ok) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure(rollOutcome.error);
          }
          next = {
            ...previous,
            revision: current.revision + 1,
            gameplay: {
              ...previous.gameplay,
              shared: rollOutcome.nextShared,
            },
            updatedAt,
          };
          eventPayload = rollOutcome.eventPayload;
        } else if (kind === 'combat' || kind === 'damage' || kind === 'condition') {
          if (previous.status === 'completed') {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          const combatOutcome = resolveCombatCommand({
            db,
            sessionId,
            kind,
            actorUserId,
            actorIds: actorIdList,
            writeAccess: writeAccess === true,
            memberRole: memberRole ?? (writeAccess ? 'gm' : 'spectator'),
            revisionAfter: current.revision + 1,
            updatedAt,
            previousShared: previous.gameplay.shared,
            previousCombatActive: previous.gameplay.combatActive,
            rawPayload: payload,
            rng: options.rng,
            registry: options.registry,
          });
          if (!combatOutcome.ok) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure(combatOutcome.error);
          }
          next = {
            ...previous,
            revision: current.revision + 1,
            gameplay: {
              ...previous.gameplay,
              combatActive: combatOutcome.nextCombatActive,
              shared: combatOutcome.nextShared,
            },
            updatedAt,
          };
          eventPayload = combatOutcome.eventPayload;
        } else if (kind === 'gameplay' && isSheetGameplayAction(payload)) {
          if (previous.status === 'completed') {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          const sheetOutcome = resolveSheetCommand({
            db,
            sessionId,
            actorIds: actorIdList,
            writeAccess: writeAccess === true,
            memberRole: memberRole ?? (writeAccess ? 'gm' : 'spectator'),
            roster: previous.roster,
            previousShared: previous.gameplay.shared,
            combatActive: previous.gameplay.combatActive,
            payload,
            updatedAt,
          });
          if (!sheetOutcome.ok) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure(sheetOutcome.error);
          }
          next = {
            ...previous,
            revision: current.revision + 1,
            gameplay: {
              ...previous.gameplay,
              shared: sheetOutcome.nextShared,
            },
            updatedAt,
          };
          eventPayload = sheetOutcome.eventPayload;
        } else if (kind === 'gameplay' && isTurnTimerAction(payload)) {
          if (previous.status === 'completed') { db.exec('ROLLBACK'); inTransaction = false; return failure('INVALID_OPERATION'); }
          const timerOut = resolveTurnTimerCommand({ writeAccess: writeAccess === true, previousShared: previous.gameplay.shared, payload, updatedAt });
          if (!timerOut.ok) { db.exec('ROLLBACK'); inTransaction = false; return failure(timerOut.error); }
          next = { ...previous, revision: current.revision + 1, gameplay: { ...previous.gameplay, shared: timerOut.nextShared }, updatedAt };
          eventPayload = timerOut.eventPayload;
        } else if (kind === 'cue' && isSolavisStageCuePayload(payload)) {
          if (previous.status === 'completed') { db.exec('ROLLBACK'); inTransaction = false; return failure('INVALID_OPERATION'); }
          const stageOut = resolveSolavisStageCueCommand({ db, sessionId, actorUserId, actorIds: actorIdList, writeAccess: writeAccess === true, previousShared: previous.gameplay.shared, payload, updatedAt });
          if (!stageOut.ok) { db.exec('ROLLBACK'); inTransaction = false; return failure(stageOut.error); }
          next = { ...previous, revision: current.revision + 1, gameplay: { ...previous.gameplay, shared: stageOut.nextShared }, updatedAt };
          eventPayload = stageOut.eventPayload;
        } else if (kind === 'scene' && isBoardSceneAction(payload)) {
          if (previous.status === 'completed') {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          const boardOutcome = resolveBoardCommand({
            db,
            sessionId,
            actorUserId,
            actorIds: actorIdList,
            writeAccess: writeAccess === true,
            memberRole: memberRole ?? (writeAccess ? 'gm' : 'spectator'),
            roster: previous.roster,
            previousShared: previous.gameplay.shared,
            payload,
            updatedAt,
          });
          if (!boardOutcome.ok) {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure(boardOutcome.error);
          }
          next = {
            ...previous,
            revision: current.revision + 1,
            gameplay: {
              ...previous.gameplay,
              shared: boardOutcome.nextShared,
            },
            updatedAt,
          };
          eventPayload = boardOutcome.eventPayload;
        } else if (kind === 'reveal') {
          if (previous.status === 'completed') {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          const revealOutcome = reduceRevealKnowledge(
            previous.gameplay.shared,
            payload,
            actorUserId,
            updatedAt,
          );
          if (revealOutcome) {
            next = {
              ...previous,
              revision: current.revision + 1,
              gameplay: {
                ...previous.gameplay,
                shared: revealOutcome.nextShared,
              },
              updatedAt,
            };
            eventPayload = revealOutcome.eventPayload;
          } else {
            try {
              next = applyOp(previous, kind, payload, updatedAt);
            } catch {
              db.exec('ROLLBACK');
              inTransaction = false;
              return failure('INVALID_OPERATION');
            }
            next = { ...next, revision: current.revision + 1, updatedAt };
          }
        } else {
          try {
            next = applyOp(previous, kind, payload, updatedAt);
          } catch {
            db.exec('ROLLBACK');
            inTransaction = false;
            return failure('INVALID_OPERATION');
          }
          next = { ...next, revision: current.revision + 1, updatedAt };
        }

        // Keep session_players in lockstep with roster so join/leave rebuilds
        // (#rosterFromPlayers) cannot resurrect a stale is_online / character_id.
        // Only UPDATE existing player rows (join/invite create them); skip if absent
        // so isolated runtime seeds without play_sessions FKs still work.
        if (kind === 'presence' && presenceTargetUserId) {
          const entry = next.roster.find((r) => r.userId === presenceTargetUserId);
          if (entry) {
            if (presenceHasCharId) {
              db.prepare(
                `UPDATE session_players
                    SET is_online = ?, character_id = ?,
                        left_at = CASE WHEN ? = 1 THEN NULL ELSE left_at END
                  WHERE session_id = ? AND user_id = ?`,
              ).run(
                entry.isOnline ? 1 : 0,
                entry.characterId,
                entry.isOnline ? 1 : 0,
                sessionId,
                presenceTargetUserId,
              );
            } else {
              db.prepare(
                `UPDATE session_players
                    SET is_online = ?,
                        left_at = CASE WHEN ? = 1 THEN NULL ELSE left_at END
                  WHERE session_id = ? AND user_id = ?`,
              ).run(
                entry.isOnline ? 1 : 0,
                entry.isOnline ? 1 : 0,
                sessionId,
                presenceTargetUserId,
              );
            }
          }
        }

        const stateJson = canonicalJson({
          status: next.status,
          roster: next.roster,
          gameplay: next.gameplay,
        });
        const resultJson = canonicalJson(next);
        // Monotonic event_sequence (independent of revision) so promote-audit rows
        // at the current revision cannot collide with the next apply (#876 / Codex P1).
        const seqRow = db
          .prepare(
            'SELECT COALESCE(MAX(event_sequence), 0) AS m FROM session_events WHERE session_id = ?',
          )
          .get(sessionId) as { m: number };
        const eventSequence = Number(seqRow.m) + 1;

        const update = db
          .prepare(
            'UPDATE session_runtime SET revision = ?, state_json = ?, updated_at = ? WHERE session_id = ? AND revision = ?',
          )
          .run(next.revision, stateJson, updatedAt, sessionId, command.expectedRevision);
        if (update.changes !== 1) {
          throw new Error('guarded UPDATE did not modify exactly one row');
        }

        db.prepare(
          'INSERT INTO session_events (session_id, event_sequence, revision, actor_user_id, idempotency_key, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(
          sessionId,
          eventSequence,
          next.revision,
          actorUserId,
          idempotencyKey,
          canonicalJson({ kind, payload: eventPayload, stateHash: digest(stateJson) }),
        );

        db.prepare(
          'INSERT INTO command_idempotency (session_id, idempotency_key, actor_user_id, payload_hash, result_json) VALUES (?, ?, ?, ?, ?)',
        ).run(sessionId, idempotencyKey, actorUserId, payloadHash, resultJson);

        db.exec('COMMIT');
        inTransaction = false;
        // ADR-ST-08: notifications fire only after commit (never inside the TX).
        // Publisher faults must not surface as apply failures or trigger client re-mutation.
        try {
          options.onCommitted?.({
            sessionId,
            revision: next.revision,
            eventSequence,
            actorUserId,
            idempotencyKey,
            kind,
            payload: eventPayload,
            snapshot: next,
          });
        } catch {
          /* commit already durable */
        }
        return { ok: true, committed: true, snapshot: next, projectId: current.project_id };
      } catch (err) {
        if (inTransaction) {
          try {
            db.exec('ROLLBACK');
          } catch {
            /* ignore */
          }
        }
        if (isSqliteBusyError(err)) return failure('DATABASE_BUSY');
        throw err;
      }
    },

    readSnapshot(actorUserId, sessionId, actorIdsArg) {
      if (!actorUserId) return { ok: false, error: 'UNAUTHENTICATED' };
      const ids = normalizeActorIdList(actorUserId, actorIdsArg);
      if (!memberExists(db, sessionId, ids)) {
        return { ok: false, error: 'FORBIDDEN' };
      }
      const row = db
        .prepare(
          'SELECT session_id, project_id, revision, state_json, updated_at FROM session_runtime WHERE session_id = ?',
        )
        .get(sessionId) as
        | {
            session_id: string;
            project_id: string;
            revision: number;
            state_json: string;
            updated_at: string;
          }
        | undefined;
      if (!row) return { ok: false, error: 'SESSION_NOT_FOUND' };
      const body = JSON.parse(row.state_json) as {
        status: PlaySessionStatus;
        roster: SessionPresenceEntry[];
        gameplay: SessionGameplayState;
      };
      return {
        ok: true,
        projectId: row.project_id,
        snapshot: {
          sessionId: row.session_id,
          revision: row.revision,
          status: body.status,
          roster: body.roster,
          gameplay: body.gameplay,
          updatedAt: row.updated_at,
        },
      };
    },

    listEventsSince(actorUserId, sessionId, afterRevision, actorIdsArg) {
      if (!actorUserId) return { ok: false, error: 'UNAUTHENTICATED' };
      const ids = normalizeActorIdList(actorUserId, actorIdsArg);
      if (!memberExists(db, sessionId, ids)) {
        return { ok: false, error: 'FORBIDDEN' };
      }
      const runtime = db
        .prepare('SELECT 1 AS ok FROM session_runtime WHERE session_id = ?')
        .get(sessionId) as { ok: number } | undefined;
      if (!runtime) return { ok: false, error: 'SESSION_NOT_FOUND' };
      const since = Number.isFinite(afterRevision) ? Math.max(0, Math.floor(afterRevision)) : 0;
      const rawRows = db
        .prepare(
          `SELECT revision, event_sequence, actor_user_id, payload_json
             FROM session_events
            WHERE session_id = ? AND revision > ?
            ORDER BY revision ASC, event_sequence ASC
            LIMIT ?`,
        )
        .all(sessionId, since, MAX_LIST_EVENTS_SINCE + 1) as Array<{
        revision: number;
        event_sequence: number;
        actor_user_id: string;
        payload_json: string;
      }>;
      const truncated = rawRows.length > MAX_LIST_EVENTS_SINCE;
      const rows = truncated ? rawRows.slice(0, MAX_LIST_EVENTS_SINCE) : rawRows;
      const events = rows.map((row) => {
        const parsed = JSON.parse(row.payload_json) as { kind?: string; payload?: Record<string, unknown> };
        return { revision: row.revision, eventSequence: row.event_sequence, actorUserId: row.actor_user_id, kind: typeof parsed.kind === 'string' ? parsed.kind : 'unknown', payload: parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {} };
      });
      return { ok: true, events, ...(truncated ? { truncated: true } : {}) };
    },

    revokeMembership(sessionId, actorUserId) {
      db.prepare('DELETE FROM session_members WHERE session_id = ? AND actor_user_id = ?').run(
        sessionId,
        actorUserId,
      );
    },

    setMembershipCanWrite(sessionId, actorUserId, canWrite) {
      db.prepare(
        'UPDATE session_members SET can_write = ? WHERE session_id = ? AND actor_user_id = ?',
      ).run(canWrite ? 1 : 0, sessionId, actorUserId);
    },

    resolveMembership(actorUserId, sessionId, actorIdsArg) {
      if (!actorUserId) return { ok: false, error: 'UNAUTHENTICATED' };
      const ids = normalizeActorIdList(actorUserId, actorIdsArg);
      const canWrite = memberCanWrite(db, sessionId, ids);
      if (canWrite === null) return { ok: false, error: 'FORBIDDEN' };
      return { ok: true, canWrite, role: resolveSessionProjectRole(db, sessionId, ids, canWrite) };
    },
  };
}
