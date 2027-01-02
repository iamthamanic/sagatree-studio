/**
 * Session join/leave + invite RPCs (#869). Private — session public API only.
 * Location: server/src/modules/session/internal/session-access-store.ts
 *
 * Legacy fixes: foreign leave is a no-op (no revision/event);
 * append_session_event stays private (RPC-SEC-ANON-EVENT-HELPER).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import type { ProjectPorts } from '../../project/index.ts';
import type { PlaySessionRow } from './session-lifecycle-store.ts';
import {
  DEFAULT_SESSION_RULESET_KEY,
  resolveCharacterRulesetKey,
  resolveRulesetDisplayName,
} from './session-ruleset.ts';
import type {
  SessionCommittedPublication,
  SessionCommittedPublisher,
  SessionRuntimeState,
} from './session-runtime-store.ts';
import type {
  PlaySessionStatus,
  SessionGameplayState,
  SessionPresenceEntry,
} from './session-runtime-domain.ts';
import { normalizeActorIdList } from './session-solavis-stage-resolver.ts';
import {
  isSagaGmRole,
  normalizeSagaRole,
  parseSagaInviteRole,
  type SagaInviteRole,
  type SagaRole,
} from '../../permissions/saga-roles.ts';

export type AccessError = { readonly ok: false; readonly error: string };
export type Ok<T> = { readonly ok: true; readonly value: T };

export type InviteCreateResult = {
  readonly id: string;
  readonly token: string;
  readonly session_id: string;
  readonly expires_at: string;
  readonly invited_role: SagaInviteRole;
};

export type InviteResolveOk = {
  readonly ok: true;
  readonly saga_public_id: string;
  readonly session_public_id: string;
  readonly project_id: string;
  readonly session_id: string;
  readonly session_status: string;
  readonly ruleset_key: string;
  readonly ruleset_display_name: string;
  readonly invited_role: SagaInviteRole;
  readonly self_role: SagaRole | null;
  readonly already_member: boolean;
  readonly is_project_gm: boolean;
  readonly character_public_id: string | null;
};

export type InviteResolveFail = {
  readonly ok: false;
  readonly error_code: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function generateToken(): string {
  return randomBytes(24).toString('hex');
}

export class SessionAccessStore {
  readonly #db: HostDatabase;
  readonly #project: ProjectPorts;
  readonly #onCommitted?: SessionCommittedPublisher;

  constructor(
    db: HostDatabase,
    project: ProjectPorts,
    options: { readonly onCommitted?: SessionCommittedPublisher } = {},
  ) {
    this.#db = db;
    this.#project = project;
    this.#onCommitted = options.onCommitted;
  }

  #withTx<T>(fn: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.#db.exec('COMMIT');
      return value;
    } catch (err) {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  #readSession(sessionId: string): PlaySessionRow | null {
    const row = this.#db
      .prepare(
        `SELECT ps.session_id AS sessionId, ps.project_id AS projectId, ps.public_id AS publicId,
                ps.join_code AS joinCode, ps.status AS status,
                ps.ruleset_key AS rulesetKey,
                rs.name AS rulesetCatalogName,
                ps.session_number AS sessionNumber, ps.name AS name, ps.notes AS notes,
                ps.runtime_revision AS runtimeRevision, ps.world_state AS worldState,
                ps.created_at AS createdAt, ps.started_at AS startedAt, ps.ended_at AS endedAt,
                p.gm_user_id AS gmUserId
         FROM play_sessions ps
         LEFT JOIN projects p ON p.id = ps.project_id
         LEFT JOIN rulesets rs ON rs.id = ps.ruleset_key
         WHERE ps.session_id = ?`,
      )
      .get(sessionId) as (Omit<PlaySessionRow, 'rulesetDisplayName'> & { rulesetCatalogName?: string | null }) | undefined;
    if (!row) return null;
    const rulesetKey = row.rulesetKey || DEFAULT_SESSION_RULESET_KEY;
    const { rulesetCatalogName, ...rest } = row;
    return {
      ...rest,
      rulesetKey,
      rulesetDisplayName: resolveRulesetDisplayName(rulesetKey, rulesetCatalogName),
    };
  }

  #isGm(projectId: string, actorIds: readonly string[]): boolean {
    return this.#project.isProjectGm(projectId, actorIds);
  }

  #ensureRuntime(sessionId: string, projectId: string, now: string): void {
    this.#db
      .prepare(
        `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
         VALUES (?, ?, 0, ?, ?)
         ON CONFLICT(session_id) DO NOTHING`,
      )
      .run(
        sessionId,
        projectId,
        JSON.stringify({
          status: 'waiting',
          roster: [],
          gameplay: { sceneId: null, combatActive: false, shared: {} },
        }),
        now,
      );
  }

  /** Rebuild authoritative roster array from session_players (array, not object). */
  #rosterFromPlayers(
    sessionId: string,
    priorRoster: Array<{ userId: string; joinedAt?: string }> | null,
  ): Array<{
    userId: string;
    characterId: string | null;
    isOnline: boolean;
    joinedAt: string;
  }> {
    const priorJoined = new Map<string, string>();
    for (const entry of priorRoster ?? []) {
      if (entry?.userId && typeof entry.joinedAt === 'string' && entry.joinedAt) {
        priorJoined.set(entry.userId, entry.joinedAt);
      }
    }
    const rows = this.#db
      .prepare(
        `SELECT user_id AS userId, character_id AS characterId, is_online AS isOnline
         FROM session_players WHERE session_id = ? AND left_at IS NULL`,
      )
      .all(sessionId) as Array<{
      userId: string;
      characterId: string | null;
      isOnline: number;
    }>;
    const fallbackJoined = nowIso();
    return rows.map((row) => ({
      userId: row.userId,
      characterId: row.characterId,
      isOnline: row.isOnline === 1,
      joinedAt: priorJoined.get(row.userId) ?? fallbackJoined,
    }));
  }

  /** Keep play_sessions + session_runtime revision/roster in lockstep. */
  #bumpRevision(
    sessionId: string,
    revision: number,
    now: string,
    status: string,
  ): SessionRuntimeState {
    this.#db
      .prepare(`UPDATE play_sessions SET runtime_revision = ? WHERE session_id = ?`)
      .run(revision, sessionId);
    const existing = this.#db
      .prepare(`SELECT state_json AS stateJson FROM session_runtime WHERE session_id = ?`)
      .get(sessionId) as { stateJson: string } | undefined;
    let state: Record<string, unknown> = {
      status,
      roster: [],
      gameplay: { sceneId: null, combatActive: false, shared: {} },
    };
    if (existing?.stateJson) {
      try {
        const parsed = JSON.parse(existing.stateJson) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          state = parsed;
        }
      } catch {
        /* keep default */
      }
    }
    state.status = status;
    const priorRoster = Array.isArray(state.roster)
      ? (state.roster as Array<{ userId: string; joinedAt?: string }>)
      : null;
    const roster = this.#rosterFromPlayers(sessionId, priorRoster);
    state.roster = roster;
    this.#db
      .prepare(
        `UPDATE session_runtime SET revision = ?, state_json = ?, updated_at = ? WHERE session_id = ?`,
      )
      .run(revision, JSON.stringify(state), now, sessionId);
    return {
      sessionId,
      revision,
      status: status as PlaySessionStatus,
      roster: roster as SessionPresenceEntry[],
      gameplay:
        state.gameplay && typeof state.gameplay === 'object'
          ? (state.gameplay as SessionGameplayState)
          : { sceneId: null, combatActive: false, shared: {} },
      updatedAt: now,
    };
  }

  #runtimeRevision(sessionId: string): number {
    const row = this.#db
      .prepare(`SELECT revision FROM session_runtime WHERE session_id = ?`)
      .get(sessionId) as { revision: number } | undefined;
    return Number(row?.revision ?? 0);
  }

  /** Private event writer — never exported (RPC-SEC-ANON-EVENT-HELPER). */
  #appendEvent(
    sessionId: string,
    actorId: string,
    kind: string,
    payload: unknown,
    revision: number,
  ): { eventSequence: number; idempotencyKey: string } {
    const seqRow = this.#db
      .prepare(
        `SELECT COALESCE(MAX(event_sequence), 0) AS m FROM session_events WHERE session_id = ?`,
      )
      .get(sessionId) as { m: number };
    const nextSeq = Number(seqRow.m) + 1;
    const idempotencyKey = `${kind}:${actorId}:${revision}:${nextSeq}`;
    this.#db
      .prepare(
        `INSERT INTO session_events (
           session_id, event_sequence, revision, actor_user_id, idempotency_key, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        nextSeq,
        revision,
        actorId,
        idempotencyKey,
        JSON.stringify({ kind, payload }),
      );
    return { eventSequence: nextSeq, idempotencyKey };
  }

  #ensureActiveProjectPlayer(
    projectId: string,
    userId: string,
    characterId: string | null,
    role: SagaInviteRole = 'player',
  ): void {
    const existing = this.#db
      .prepare(
        `SELECT active, role FROM project_members WHERE project_id = ? AND user_id = ?`,
      )
      .get(projectId, userId) as { active: number; role: string } | undefined;
    if (existing) {
      if (existing.active !== 1) {
        if (!isSagaGmRole(normalizeSagaRole(existing.role))) {
          this.#db
            .prepare(
              `UPDATE project_members
               SET role = ?, active = 1,
                   character_id = CASE WHEN ? = 'spectator' THEN NULL ELSE COALESCE(?, character_id) END
               WHERE project_id = ? AND user_id = ?`,
            )
            .run(role, role, characterId, projectId, userId);
        } else {
          this.#db
            .prepare(`UPDATE project_members SET active = 1 WHERE project_id = ? AND user_id = ?`)
            .run(projectId, userId);
        }
      } else if (characterId && role !== 'spectator') {
        this.#db
          .prepare(
            `UPDATE project_members SET character_id = COALESCE(?, character_id)
             WHERE project_id = ? AND user_id = ?`,
          )
          .run(characterId, projectId, userId);
      }
      return;
    }
    this.#db
      .prepare(
        `INSERT INTO project_members
           (project_id, user_id, role, active, joined_at, id, character_id)
         VALUES (?, ?, ?, 1, ?, ?, ?)`,
      )
      .run(projectId, userId, role, nowIso(), randomUUID(), role === 'spectator' ? null : characterId);
  }

  joinSessionByCode(
    actorIds: readonly string[],
    codeRaw: string,
    characterId: string | null,
    options?: { readonly inviteToken?: string | null },
  ): Ok<PlaySessionRow> | AccessError {
    if (!actorIds[0]) return { ok: false, error: '42501' };
    const inviteToken = typeof options?.inviteToken === 'string' ? options.inviteToken.trim() : '';
    const code = normalizeCode(codeRaw ?? '');
    if (!code && !inviteToken) {
      return { ok: false, error: '22023:Session code or invite token is required' };
    }
    let pendingCommit: SessionCommittedPublication | null = null;
    try {
      const result = this.#withTx<Ok<PlaySessionRow> | AccessError>(() => {
        let sessionId: string | null = null;
        let inviteId: string | null = null;
        let invitedRole: SagaInviteRole = 'player';
        if (inviteToken) {
          const invite = this.#db
            .prepare(
              `SELECT id, session_id AS sessionId, expires_at AS expiresAt, revoked_at AS revokedAt,
                      redeem_count AS redeemCount, max_redemptions AS maxRedemptions,
                      invited_role AS invitedRole
               FROM session_invites WHERE token = ?`,
            )
            .get(inviteToken) as
            | {
                id: string;
                sessionId: string;
                expiresAt: string;
                revokedAt: string | null;
                redeemCount: number;
                maxRedemptions: number | null;
                invitedRole?: string;
              }
            | undefined;
          if (!invite) return { ok: false, error: 'P0002:Invite not found' };
          if (invite.revokedAt) return { ok: false, error: '42501:Invite revoked' };
          if (Date.parse(invite.expiresAt) <= Date.now()) {
            return { ok: false, error: '42501:Invite expired' };
          }
          if (invite.maxRedemptions !== null && invite.redeemCount >= invite.maxRedemptions) {
            return { ok: false, error: '42501:Invite exhausted' };
          }
          sessionId = invite.sessionId;
          inviteId = invite.id;
          invitedRole = parseSagaInviteRole(invite.invitedRole) ?? 'player';
        } else {
          const session = this.#db
            .prepare(
              `SELECT session_id AS sessionId FROM play_sessions
               WHERE join_code IS NOT NULL AND join_code = ?`,
            )
            .get(code) as { sessionId: string } | undefined;
          sessionId = session?.sessionId ?? null;
        }
        if (!sessionId) return { ok: false, error: 'P0002:Session not found' };
        const current = this.#readSession(sessionId);
        if (!current) return { ok: false, error: 'P0002:Session not found' };
        if (inviteId && code && current.joinCode && normalizeCode(current.joinCode) !== code) {
          return { ok: false, error: '42501:Invite code mismatch' };
        }
        if (current.status === 'completed') {
          return { ok: false, error: '22023:Session is completed' };
        }

        const normalizedCharacterId =
          typeof characterId === 'string' && characterId.trim() !== ''
            ? characterId.trim()
            : null;
        let boundCharacter: string | null = null;
        if (normalizedCharacterId && invitedRole !== 'spectator') {
          const ch = this.#db
            .prepare(
              `SELECT id, owner_user_id AS ownerUserId, character_type AS characterType,
                      sheet_status AS sheetStatus, sheet_json AS sheetJson
               FROM characters WHERE id = ? AND deleted_at IS NULL`,
            )
            .get(normalizedCharacterId) as
            | {
                id: string;
                ownerUserId: string;
                characterType: string;
                sheetStatus: string;
                sheetJson?: string | null;
              }
            | undefined;
          if (
            !ch ||
            !actorIds.includes(ch.ownerUserId) ||
            ch.characterType !== 'pc'
          ) {
            return { ok: false, error: '42501:Character is not owned by the current user' };
          }
          if ((ch.sheetStatus || 'complete') !== 'complete') {
            return {
              ok: false,
              error: '22023:Unvollständige Charakterbögen können keiner Session beitreten',
            };
          }
          const sessionRulesetKey = current.rulesetKey || DEFAULT_SESSION_RULESET_KEY;
          const characterRulesetKey = resolveCharacterRulesetKey(ch.sheetJson);
          if (characterRulesetKey !== sessionRulesetKey) {
            return {
              ok: false,
              error: `RULESET_MISMATCH:Charakter-Regelwerk (${characterRulesetKey}) passt nicht zum Sitzungs-Regelwerk (${sessionRulesetKey})`,
            };
          }
          boundCharacter = ch.id;
        }

        if (inviteId) {
          const claim = this.#db
            .prepare(
              `UPDATE session_invites SET redeem_count = redeem_count + 1
               WHERE id = ? AND revoked_at IS NULL
                 AND (max_redemptions IS NULL OR redeem_count < max_redemptions)`,
            )
            .run(inviteId);
          if (claim.changes !== 1) return { ok: false, error: '42501:Invite exhausted' };
        }

        const now = nowIso();
        this.#ensureRuntime(current.sessionId, current.projectId, now);
        this.#ensureActiveProjectPlayer(current.projectId, actorIds[0], boundCharacter, invitedRole);

        if (invitedRole !== 'spectator') {
          const existingPlayer = this.#db
            .prepare(`SELECT user_id FROM session_players WHERE session_id = ? AND user_id = ?`)
            .get(current.sessionId, actorIds[0]);
          if (existingPlayer) {
            this.#db
              .prepare(
                `UPDATE session_players
                   SET character_id = COALESCE(?, character_id), is_online = 1, left_at = NULL
                 WHERE session_id = ? AND user_id = ?`,
              )
              .run(boundCharacter, current.sessionId, actorIds[0]);
          } else {
            this.#db
              .prepare(
                `INSERT INTO session_players (session_id, user_id, character_id, is_online, left_at)
                 VALUES (?, ?, ?, 1, NULL)`,
              )
              .run(current.sessionId, actorIds[0], boundCharacter);
          }
        }

        // Upsert runtime membership; GM/Co-GM retain or gain writer access.
        const isGmActor = this.#isGm(current.projectId, actorIds);
        this.#db.prepare(
          `INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, ?)
           ON CONFLICT(session_id, actor_user_id) DO UPDATE SET can_write = MAX(can_write, excluded.can_write)`,
        ).run(current.sessionId, actorIds[0], isGmActor ? 1 : 0);

        const revision = this.#runtimeRevision(current.sessionId) + 1;
        const snapshot = this.#bumpRevision(current.sessionId, revision, now, current.status);
        const payload = { characterId: boundCharacter };
        const { eventSequence, idempotencyKey } = this.#appendEvent(
          current.sessionId, actorIds[0], 'join', payload, revision,
        );

        const row = this.#readSession(current.sessionId);
        if (!row) return { ok: false, error: 'P0001' };
        pendingCommit = {
          sessionId: current.sessionId, revision, kind: 'join', actorUserId: actorIds[0],
          payload, snapshot, eventSequence, idempotencyKey,
        };
        return {
          ok: true,
          value: { ...row, selfRole: this.#project.getMemberRole(current.projectId, actorIds), isProjectGm: isGmActor, hasRuntimeMembership: true },
        };
      });
      if (result.ok && pendingCommit) {
        try {
          this.#onCommitted?.(pendingCommit);
        } catch {
          /* commit already durable */
        }
      }
      return result;
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  /**
   * Leave: delete own roster row. Foreign / non-participant → no-op
   * (no revision bump, no event) — RPC-SEC-LEAVE-FOREIGN fix.
   */
  leavePlaySession(
    actorIds: readonly string[],
    sessionId: string,
  ): Ok<{ readonly left: boolean; readonly runtimeRevision: number }> | AccessError {
    const ids = normalizeActorIdList('', actorIds);
    const primaryActorId = ids[0];
    if (!primaryActorId) return { ok: false, error: '42501' };
    if (!sessionId) return { ok: false, error: '22023' };
    const placeholders = ids.map(() => '?').join(', ');
    let pendingCommit: SessionCommittedPublication | null = null;
    try {
      const result = this.#withTx<
        Ok<{ readonly left: boolean; readonly runtimeRevision: number }> | AccessError
      >(() => {
        const current = this.#readSession(sessionId);
        if (!current) {
          this.#db
            .prepare(`DELETE FROM session_players WHERE session_id = ? AND user_id IN (${placeholders})`)
            .run(sessionId, ...ids);
          this.#db
            .prepare(`DELETE FROM session_members WHERE session_id = ? AND actor_user_id IN (${placeholders})`)
            .run(sessionId, ...ids);
          return { ok: true, value: { left: false, runtimeRevision: 0 } };
        }

        const del = this.#db
          .prepare(`DELETE FROM session_players WHERE session_id = ? AND user_id IN (${placeholders})`)
          .run(sessionId, ...ids);
        // Revoke runtime membership even without a player seat (spectators), leaving foreign calls as no-ops.
        const delRuntime = this.#db
          .prepare(`DELETE FROM session_members WHERE session_id = ? AND actor_user_id IN (${placeholders})`)
          .run(sessionId, ...ids);
        if (del.changes === 0) {
          return {
            ok: true,
            value: { left: delRuntime.changes > 0, runtimeRevision: current.runtimeRevision },
          };
        }

        const now = nowIso();
        this.#ensureRuntime(sessionId, current.projectId, now);
        const revision = this.#runtimeRevision(sessionId) + 1;
        const snapshot = this.#bumpRevision(sessionId, revision, now, current.status);
        const payload = {};
        const { eventSequence, idempotencyKey } = this.#appendEvent(
          sessionId,
          primaryActorId,
          'leave',
          payload,
          revision,
        );
        pendingCommit = {
          sessionId,
          revision,
          kind: 'leave',
          actorUserId: primaryActorId,
          payload,
          snapshot,
          eventSequence,
          idempotencyKey,
        };
        return { ok: true, value: { left: true, runtimeRevision: revision } };
      });
      if (result.ok && result.value.left && pendingCommit) {
        try {
          this.#onCommitted?.(pendingCommit);
        } catch {
          /* commit already durable */
        }
      }
      return result;
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  createSessionInvite(
    actorIds: readonly string[],
    sessionId: string,
    options?: { readonly role?: SagaInviteRole | string },
  ): Ok<InviteCreateResult> | AccessError {
    if (!actorIds[0]) return { ok: false, error: '42501' };
    if (!sessionId) return { ok: false, error: '22023:session_id required' };
    const invitedRole: SagaInviteRole | null =
      options?.role === undefined ? 'player' : parseSagaInviteRole(options.role);
    if (!invitedRole) {
      return { ok: false, error: '42501:invite role must be player or spectator' };
    }
    try {
      return this.#withTx(() => {
        const current = this.#readSession(sessionId);
        if (!current) return { ok: false, error: 'P0002:Session not found' };
        if (current.status === 'completed') {
          return { ok: false, error: '22023:Session is completed' };
        }
        if (!this.#isGm(current.projectId, actorIds)) {
          return { ok: false, error: '42501:forbidden' };
        }
        const now = nowIso();
        this.#db
          .prepare(
            `UPDATE session_invites SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL`,
          )
          .run(now, sessionId);
        const id = `inv_${randomBytes(12).toString('hex')}`;
        const token = generateToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        this.#db
          .prepare(
            `INSERT INTO session_invites
               (id, session_id, token, created_by, created_at, expires_at, revoked_at,
                last_resolved_at, redeem_count, max_redemptions, invited_role)
             VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 0, NULL, ?)`,
          )
          .run(id, sessionId, token, actorIds[0], now, expiresAt, invitedRole);
        return {
          ok: true,
          value: {
            id,
            token,
            session_id: sessionId,
            expires_at: expiresAt,
            invited_role: invitedRole,
          },
        };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  revokeSessionInvite(
    actorIds: readonly string[],
    tokenRaw: string,
  ): Ok<{ readonly ok: true; readonly id: string }> | AccessError {
    if (!actorIds[0]) return { ok: false, error: '42501' };
    const token = (tokenRaw ?? '').trim();
    if (!token) return { ok: false, error: '22023:token required' };
    try {
      return this.#withTx(() => {
        const invite = this.#db
          .prepare(
            `SELECT i.id AS id, i.session_id AS sessionId, i.revoked_at AS revokedAt,
                    p.project_id AS projectId
             FROM session_invites i
             JOIN play_sessions p ON p.session_id = i.session_id
             WHERE i.token = ?`,
          )
          .get(token) as
          | {
              id: string;
              sessionId: string;
              revokedAt: string | null;
              projectId: string;
            }
          | undefined;
        if (!invite) return { ok: false, error: 'P0002:Invite not found' };
        if (!this.#isGm(invite.projectId, actorIds)) {
          return { ok: false, error: '42501:forbidden' };
        }
        if (invite.revokedAt == null) {
          this.#db
            .prepare(`UPDATE session_invites SET revoked_at = ? WHERE id = ?`)
            .run(nowIso(), invite.id);
        }
        return { ok: true, value: { ok: true, id: invite.id } };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  resolveSessionInvite(
    actorIds: readonly string[],
    tokenRaw: string,
  ): InviteResolveOk | InviteResolveFail | AccessError {
    if (!actorIds[0]) return { ok: false, error: '42501' };
    const token = (tokenRaw ?? '').trim();
    if (!token) return { ok: false, error_code: 'missing_token' };
    try {
      return this.#withTx(() => {
        const invite = this.#db
          .prepare(
            `SELECT id, session_id AS sessionId, expires_at AS expiresAt, revoked_at AS revokedAt,
                    invited_role AS invitedRole
             FROM session_invites WHERE token = ?`,
          )
          .get(token) as
          | {
              id: string;
              sessionId: string;
              expiresAt: string;
              revokedAt: string | null;
              invitedRole?: string;
            }
          | undefined;
        if (!invite) return { ok: false, error_code: 'not_found' };
        if (invite.revokedAt) return { ok: false, error_code: 'revoked' };
        if (Date.parse(invite.expiresAt) <= Date.now()) {
          return { ok: false, error_code: 'expired' };
        }
        const invitedRole: SagaInviteRole = parseSagaInviteRole(invite.invitedRole) ?? 'player';
        const session = this.#readSession(invite.sessionId);
        if (!session) return { ok: false, error_code: 'session_missing' };
        if (session.status === 'completed') {
          return { ok: false, error_code: 'session_completed' };
        }
        const project = this.#db
          .prepare(`SELECT public_id AS publicId FROM projects WHERE id = ?`)
          .get(session.projectId) as { publicId: string | null } | undefined;
        const sagaPublicId = (project?.publicId ?? '').trim().toUpperCase();
        if (!sagaPublicId) return { ok: false, error_code: 'saga_missing' };

        this.#db
          .prepare(`UPDATE session_invites SET last_resolved_at = ? WHERE id = ?`)
          .run(nowIso(), invite.id);

        const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
        const placeholders = ids.map(() => '?').join(',');
        const roster = ids.length
          ? (this.#db
              .prepare(
                `SELECT character_id AS characterId FROM session_players
                 WHERE session_id = ? AND user_id IN (${placeholders}) AND left_at IS NULL
                 LIMIT 1`,
              )
              .get(session.sessionId, ...ids) as { characterId: string | null } | undefined)
          : undefined;
        const hasRuntimeSeat = ids.length > 0 && Boolean(
          this.#db.prepare(
            `SELECT 1 FROM session_members WHERE session_id = ? AND actor_user_id IN (${placeholders}) LIMIT 1`,
          ).get(session.sessionId, ...ids),
        );
        const selfMemberRole = this.#project.getMemberRole(session.projectId, actorIds);
        const alreadyMember = Boolean(roster) || (hasRuntimeSeat && selfMemberRole === 'spectator');
        const isGm = this.#isGm(session.projectId, actorIds);
        let characterPublicId: string | null = null;
        if (roster?.characterId) {
          const ch = this.#db.prepare(`SELECT public_id AS publicId FROM characters WHERE id = ?`).get(roster.characterId) as { publicId: string | null } | undefined;
          characterPublicId = (ch?.publicId ?? '').trim().toUpperCase() || null;
        }
        return {
          ok: true, saga_public_id: sagaPublicId, session_public_id: session.publicId.toUpperCase(),
          project_id: session.projectId, session_id: session.sessionId, session_status: session.status,
          ruleset_key: session.rulesetKey, ruleset_display_name: session.rulesetDisplayName,
          invited_role: invitedRole, self_role: selfMemberRole, already_member: alreadyMember, is_project_gm: isGm,
          character_public_id: characterPublicId,
        };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }
}
