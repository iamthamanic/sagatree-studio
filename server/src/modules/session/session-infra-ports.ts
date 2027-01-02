/**
 * Flat session infra ports for MIG-311 dual-path (#810).
 * Location: server/src/modules/session/session-infra-ports.ts
 *
 * Bridges nested session module ports to the FE HostSessionPorts shape without
 * importing the Vite package. No HTTP activation.
 */
import { randomUUID } from 'node:crypto';
import type { Actor } from '../identity/index.ts';
import type { PermissionsPorts } from '../permissions/index.ts';
import {
  projectSessionSnapshot,
  type ProjectionActor,
  type ProjectionRole,
} from '../../projections/index.ts';
import type {
  InviteResolveFail,
  InviteResolveOk,
} from './internal/session-access-store.ts';
import type { ApplyCommandInput, ApplyCommandResult } from './internal/session-runtime-store.ts';
import { projectRollDataForRole } from './internal/session-roll-resolver.ts';
import { projectCombatDataForRole } from './internal/session-combat-resolver.ts';
import { projectSheetDataForRole } from './internal/session-sheet-resolver.ts';
import { projectBoardDataForRole } from './internal/session-board-resolver.ts';

export const SESSION_INFRA_PORTS_PUBLIC_ACTIVATION_AUTHORIZED = true as const;

export type SessionInfraResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

type NestedOk<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

type InviteResolveResult =
  | InviteResolveOk
  | InviteResolveFail
  | { readonly ok: false; readonly error: string };

/** Minimal nested surface required by the flat bridge. */
export type SessionInfraPortsOptions = {
  /** Authoritative Policy Service for role-based snapshot projection (MP-A01 / #1352). */
  readonly permissions?: PermissionsPorts | null;
  /**
   * Negative-canary hook ONLY (tests that without the filter, secret markers leak).
   * Always `true` in production; never controllable from HTTP requests.
   */
  readonly filterEnabled?: boolean;
};

/**
 * Filter a flat runtime snapshot through MIG-024 role projections (`projectSessionSnapshot`).
 * GM sees all fields unchanged; player and spectator lose gmOnly / gm_only / secret / gmNotes / hiddenFromPlayers.
 */
export function projectRuntimeSnapshotForRole(
  snapshot: Record<string, unknown>,
  actor: ProjectionActor,
  options?: { readonly filterEnabled?: boolean },
): Record<string, unknown> {
  const revision = typeof snapshot.revision === 'number' ? snapshot.revision : 0;
  const filterEnabled = options?.filterEnabled !== false;
  const shouldProtectIds = actor.role !== 'gm' && filterEnabled;
  const idMarker = `__runtimeSnapshotId_${randomUUID()}`;

  // projectSessionSnapshot applies object-reveal visibility checks to any nested
  // object carrying a string `id`. For flat runtime snapshots (e.g. encounter
  // participants, shared clocks/consequences), mask string `id` keys during
  // projection so only GM-only containers and secret keys are stripped, then
  // restore surviving ids.
  const wrapIds = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(wrapIds);
    if (value === null || typeof value !== 'object') return value;
    const record = value as Record<string, unknown>;
    const hasVisibility =
      'visibility' in record && record.visibility !== undefined && record.visibility !== null;
    // Only mask string `id` on neutral structural records (no `visibility`) or
    // `visibility: 'shared'` for players. Records with `visibility` (`public`,
    // `party`, `gm_only`, and `shared` for spectators) keep their `id` so
    // `objectVisible()` in `projectSessionSnapshot` enforces visibility strictly.
    const shouldMaskId =
      !hasVisibility || (actor.role === 'player' && record.visibility === 'shared');
    const wrapped: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(record)) {
      if (shouldMaskId && key === 'id' && typeof child === 'string') {
        wrapped[idMarker] = child;
      } else {
        wrapped[key] = wrapIds(child);
      }
    }
    return wrapped;
  };

  const unwrapIds = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(unwrapIds);
    if (value === null || typeof value !== 'object') return value;
    const unwrapped: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === idMarker && typeof child === 'string') {
        unwrapped.id = child;
      } else {
        unwrapped[key] = unwrapIds(child);
      }
    }
    return unwrapped;
  };

  // Collect fact ids explicitly revealed to players/everyone for player role projection.
  const knowledgeRevealedIds = new Set<string>(
    actor.revealedObjectIds
      ? actor.revealedObjectIds instanceof Set
        ? actor.revealedObjectIds
        : actor.revealedObjectIds
      : [],
  );
  if (actor.role === 'player' && snapshot && typeof snapshot === 'object') {
    const gameplay = (snapshot as Record<string, unknown>).gameplay;
    const shared =
      gameplay && typeof gameplay === 'object' && !Array.isArray(gameplay)
        ? (gameplay as Record<string, unknown>).shared
        : null;
    const knowledge =
      shared && typeof shared === 'object' && !Array.isArray(shared)
        ? (shared as Record<string, unknown>).knowledge
        : null;
    const reveals =
      knowledge && typeof knowledge === 'object' && !Array.isArray(knowledge)
        ? (knowledge as Record<string, unknown>).reveals
        : null;
    if (Array.isArray(reveals)) {
      for (const r of reveals) {
        if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
        const rec = r as Record<string, unknown>;
        const fid = typeof rec.factId === 'string' ? rec.factId.trim() : '';
        const target =
          rec.target && typeof rec.target === 'object' && !Array.isArray(rec.target)
            ? (rec.target as Record<string, unknown>)
            : null;
        if (fid && target && (target.kind === 'players' || target.kind === 'everyone')) {
          knowledgeRevealedIds.add(fid);
        }
      }
    }
  }
  const effectiveActor: ProjectionActor =
    actor.role === 'player' && knowledgeRevealedIds.size > 0
      ? { ...actor, revealedObjectIds: knowledgeRevealedIds }
      : actor;

  const preProjected =
    filterEnabled && snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
      ? projectBoardDataForRole(projectCombatDataForRole(snapshot, actor.role), actor.role)
      : snapshot;
  const projected = projectSessionSnapshot(
    {
      revision,
      objects: [],
      shared: shouldProtectIds ? (wrapIds(preProjected) as Record<string, unknown>) : preProjected,
      events: [],
    },
    effectiveActor,
    options,
  );
  const rawResult = shouldProtectIds ? unwrapIds(projected.shared) : projected.shared;
  if (!rawResult || typeof rawResult !== 'object' || Array.isArray(rawResult)) {
    return {};
  }
  const normalized = rawResult as Record<string, unknown>;
  if (!filterEnabled) return normalized;
  const roleFiltered = projectBoardDataForRole(
    projectSheetDataForRole(
      projectCombatDataForRole(projectRollDataForRole(normalized, actor.role), actor.role),
      actor.role,
    ),
    actor.role,
  );
  // Fail-closed cleanup of knowledge reveals/discoveries for non-GM roles so
  // unrevealed/gm_only/character-specific fact IDs and targets never leak on the wire.
  if (actor.role !== 'gm') {
    const gameplay = roleFiltered.gameplay;
    if (gameplay && typeof gameplay === 'object' && !Array.isArray(gameplay)) {
      const gp = gameplay as Record<string, unknown>;
      const shared = gp.shared;
      if (shared && typeof shared === 'object' && !Array.isArray(shared)) {
        const sh = shared as Record<string, unknown>;
        const knowledge = sh.knowledge;
        if (knowledge && typeof knowledge === 'object' && !Array.isArray(knowledge)) {
          const kn = knowledge as Record<string, unknown>;
          const facts = Array.isArray(kn.facts) ? (kn.facts as Record<string, unknown>[]) : [];
          const visibleFactIds = new Set(
            facts
              .map((f) => (f && typeof f.id === 'string' ? f.id : ''))
              .filter(Boolean),
          );
          const reveals = Array.isArray(kn.reveals)
            ? (kn.reveals as Record<string, unknown>[]).filter((r) => {
                if (!r || typeof r.factId !== 'string' || !visibleFactIds.has(r.factId)) {
                  return false;
                }
                const target =
                  r.target && typeof r.target === 'object' && !Array.isArray(r.target)
                    ? (r.target as Record<string, unknown>)
                    : null;
                if (!target) return false;
                if (actor.role === 'spectator') return target.kind === 'everyone';
                return target.kind === 'everyone' || target.kind === 'players';
              })
            : [];
          const discoveries = Array.isArray(kn.discoveries)
            ? (kn.discoveries as Record<string, unknown>[]).filter(
                (d) => d && typeof d.factId === 'string' && visibleFactIds.has(d.factId),
              )
            : [];
          return {
            ...roleFiltered,
            gameplay: {
              ...gp,
              shared: {
                ...sh,
                knowledge: {
                  ...kn,
                  facts,
                  reveals,
                  discoveries,
                },
              },
            },
          };
        }
      }
    }
  }
  return roleFiltered;
}

function actorIdsFromActor(actor: Actor): readonly string[] {
  if (!actor?.actorId) return [];
  if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
    return [actor.actorId, ...actor.linkedSoloActorIds.filter((id) => typeof id === 'string' && id.length > 0)];
  }
  return [actor.actorId];
}

export type SessionPortsForInfra = {
  readonly store?: {
    readonly resolveMembership?: (
      actorUserId: string,
      sessionId: string,
      actorIds?: readonly string[],
    ) =>
      | { readonly ok: true; readonly canWrite: boolean }
      | { readonly ok: false; readonly error: string };
    readonly listEventsSince?: (
      actorUserId: string,
      sessionId: string,
      afterRevision: number,
      actorIds?: readonly string[],
    ) =>
      | {
          readonly ok: true;
          readonly events: readonly {
            readonly revision: number;
            readonly eventSequence: number;
            readonly actorUserId: string;
            readonly kind: string;
            readonly payload: Record<string, unknown>;
          }[];
          readonly truncated?: boolean;
        }
      | { readonly ok: false; readonly error: string };
  };
  readonly commands: {
    readonly apply: (actor: Actor, command: ApplyCommandInput) => ApplyCommandResult;
  };
  readonly queries: {
    readonly getSnapshot: (
      actor: Actor,
      sessionId: string,
    ) =>
      | { readonly ok: true; readonly snapshot: unknown; readonly projectId: string }
      | { readonly ok: false; readonly error: string };
  };
  readonly lifecycle: {
    readonly createPlaySession: (
      actor: Actor,
      projectId: string,
      name?: string | null,
      rulesetKey?: string | null,
    ) => NestedOk<Record<string, unknown>>;
    readonly setSessionStatus: (
      actor: Actor,
      sessionId: string,
      status: string,
    ) => NestedOk<Record<string, unknown>>;
    readonly getPlaySession: (
      actor: Actor,
      sessionId: string,
    ) => NestedOk<Record<string, unknown>>;
    readonly listAccessiblePlaySessions: (
      actor: Actor,
    ) => NestedOk<readonly Record<string, unknown>[]>;
    readonly setSessionLookProfile: (
      actor: Actor,
      sessionId: string,
      lookProfileId: string | null,
    ) => NestedOk<Record<string, unknown>>;
    readonly deletePlaySession: (
      actor: Actor,
      sessionId: string,
    ) => NestedOk<{ readonly sessionId: string }>;
  };
  readonly access: {
    readonly createSessionInvite: (
      actor: Actor,
      sessionId: string,
      options?: { readonly role?: string },
    ) => NestedOk<Record<string, unknown>>;
    readonly joinSessionByCode: (
      actor: Actor,
      code: string,
      characterId?: string | null,
      options?: { readonly inviteToken?: string | null },
    ) => NestedOk<Record<string, unknown>>;
    readonly leavePlaySession: (actor: Actor, sessionId: string) => NestedOk<unknown>;
    readonly resolveSessionInvite: (actor: Actor, token: string) => InviteResolveResult;
    readonly revokeSessionInvite: (actor: Actor, token: string) => NestedOk<unknown>;
  };
  readonly recap: {
    readonly getSessionRecap: (actor: Actor, sessionId: string) => NestedOk<Record<string, unknown>>;
    readonly saveSessionRecapSummary: (
      actor: Actor,
      sessionId: string,
      summaryText: string,
      status: string,
    ) => NestedOk<Record<string, unknown>>;
  };
};

function asActor(actorId: string): Actor {
  return {
    kind: 'remote-account',
    actorId,
    sessionId: `auth-${actorId}`,
    email: null,
    linkedSoloActorIds: [],
  };
}

/**
 * Prefer the resolved Actor so linkedSoloActorIds survive the infra bridge
 * (asActor(id) alone drops linked solos and falsely 403s migrated owners).
 */
function resolveActor(actorOrId: Actor | string): Actor {
  return typeof actorOrId === 'string' ? asActor(actorOrId) : actorOrId;
}

/**
 * Wrap nested session module ports into the flat dual-path surface used by
 * `createHostSessionAdapter` / HostSessionPorts.
 */
export function createSessionInfraPorts(
  session: SessionPortsForInfra,
  options: SessionInfraPortsOptions = {},
) {
  const filterEnabled = options.filterEnabled !== false;

  /**
   * Resolve projection role strictly from Policy Service / authoritative membership.
   * Never trusts client-claimed roles; fails closed to 'spectator' if unknown.
   */
  function resolveProjectionRole(
    actor: Actor,
    projectId: string | undefined,
    sessionId: string,
  ): ProjectionRole {
    if (options.permissions && projectId) {
      if (options.permissions.authorize('session.gm', actor, { projectId, sessionId }).allow) {
        return 'gm';
      }
      const memberRole = options.permissions.resolveProjectRole?.(actor, {
        projectId,
        sessionId,
      });
      if (memberRole === 'gm' || memberRole === 'co_gm') return 'gm';
      if (memberRole === 'player') return 'player';
      return 'spectator';
    }
    return 'spectator';
  }

  function projectSnapshot(
    actor: Actor,
    projectId: string | undefined,
    sessionId: string,
    snapshot: Record<string, unknown>,
  ): Record<string, unknown> {
    const role = resolveProjectionRole(actor, projectId, sessionId);
    return projectRuntimeSnapshotForRole(
      snapshot,
      { actorId: actor.actorId, role },
      { filterEnabled },
    );
  }

  return {
    moduleId: 'session-infra' as const,
    applySessionRuntimeCommand(
      actorOrId: Actor | string,
      command: ApplyCommandInput,
    ): SessionInfraResult<Record<string, unknown>> {
      const actor = resolveActor(actorOrId);
      const r = session.commands.apply(actor, command);
      if (!r.ok) return { ok: false, error: r.error };
      const projectId =
        r.projectId ??
        (() => {
          const q = session.queries.getSnapshot(actor, command.sessionId);
          return q.ok ? q.projectId : undefined;
        })();
      const rawSnap =
        r.snapshot && typeof r.snapshot === 'object'
          ? (r.snapshot as Record<string, unknown>)
          : {};
      const snapshot = projectSnapshot(actor, projectId, command.sessionId, rawSnap);
      return {
        ok: true,
        value: { committed: r.committed, snapshot, ...(projectId ? { projectId } : {}) },
      };
    },
    createPlaySession(
      actorOrId: Actor | string,
      projectId: string,
      name?: string | null,
      rulesetKey?: string | null,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.lifecycle.createPlaySession(
        resolveActor(actorOrId),
        projectId,
        name ?? null,
        rulesetKey,
      );
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    createSessionInvite(
      actorOrId: Actor | string,
      sessionId: string,
      options?: { readonly role?: string },
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.access.createSessionInvite(resolveActor(actorOrId), sessionId, options);
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    getSessionRecap(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.recap.getSessionRecap(resolveActor(actorOrId), sessionId);
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    getSessionRuntimeSnapshot(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<Record<string, unknown>> {
      const actor = resolveActor(actorOrId);
      const r = session.queries.getSnapshot(actor, sessionId);
      if (!r.ok) return { ok: false, error: r.error };
      // Flat RPC-shaped payload (revision/status/roster on value.*), plus projectId.
      const snap =
        r.snapshot && typeof r.snapshot === 'object'
          ? (r.snapshot as Record<string, unknown>)
          : {};
      const projected = projectSnapshot(actor, r.projectId, sessionId, {
        ...snap,
        projectId: r.projectId,
      });
      return { ok: true, value: projected };
    },
    checkSessionMembership(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<{ readonly canWrite: boolean }> {
      const actor = resolveActor(actorOrId);
      if (!session.store?.resolveMembership) {
        const snap = session.queries.getSnapshot(actor, sessionId);
        return snap.ok ? { ok: true, value: { canWrite: false } } : { ok: false, error: snap.error };
      }
      const res = session.store.resolveMembership(actor.actorId, sessionId, actorIdsFromActor(actor));
      return res.ok ? { ok: true, value: { canWrite: res.canWrite } } : { ok: false, error: res.error };
    },
    listSessionRuntimeEventsSince(
      actorOrId: Actor | string,
      sessionId: string,
      afterRevision: number,
    ): SessionInfraResult<{
      readonly projectId?: string;
      readonly truncated?: boolean;
      readonly events: readonly {
        readonly revision: number;
        readonly eventSequence: number;
        readonly actorUserId: string;
        readonly kind: string;
        readonly payload: Record<string, unknown>;
      }[];
    }> {
      const actor = resolveActor(actorOrId);
      if (!session.store?.listEventsSince) {
        return { ok: false, error: 'store-unavailable' };
      }
      const res = session.store.listEventsSince(actor.actorId, sessionId, afterRevision, actorIdsFromActor(actor));
      if (!res.ok) return { ok: false, error: res.error };
      const snap = session.queries.getSnapshot(actor, sessionId);
      const projectId = snap.ok ? snap.projectId : undefined;
      const projectedEvents = res.truncated
        ? []
        : res.events.map((ev) => ({
            revision: ev.revision,
            eventSequence: ev.eventSequence,
            actorUserId: ev.actorUserId,
            kind: ev.kind,
            payload: projectSnapshot(actor, projectId, sessionId, ev.payload),
          }));
      return {
        ok: true,
        value: {
          ...(projectId ? { projectId } : {}),
          ...(res.truncated ? { truncated: true } : {}),
          events: projectedEvents,
        },
      };
    },
    joinSessionByCode(
      actorOrId: Actor | string,
      code: string,
      characterId?: string | null,
      options?: { readonly inviteToken?: string | null },
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.access.joinSessionByCode(
        resolveActor(actorOrId),
        code,
        characterId ?? null,
        options,
      );
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    leavePlaySession(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<{ readonly sessionId: string }> {
      const r = session.access.leavePlaySession(resolveActor(actorOrId), sessionId);
      return r.ok
        ? { ok: true, value: { sessionId } }
        : { ok: false, error: r.error };
    },
    deletePlaySession(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<{ readonly sessionId: string }> {
      const r = session.lifecycle.deletePlaySession(resolveActor(actorOrId), sessionId);
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    resolveSessionInvite(
      actorOrId: Actor | string,
      token: string,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.access.resolveSessionInvite(resolveActor(actorOrId), token);
      if (r.ok) {
        const { ok: _ok, ...invite } = r;
        return { ok: true, value: invite };
      }
      if ('error' in r && typeof r.error === 'string') {
        return { ok: false, error: r.error };
      }
      return { ok: false, error: r.error_code };
    },
    revokeSessionInvite(
      actorOrId: Actor | string,
      token: string,
    ): SessionInfraResult<{ readonly token: string }> {
      const r = session.access.revokeSessionInvite(resolveActor(actorOrId), token);
      return r.ok
        ? { ok: true, value: { token } }
        : { ok: false, error: r.error };
    },
    saveSessionRecapSummary(
      actorOrId: Actor | string,
      sessionId: string,
      summaryText: string,
      status?: string | null,
    ): SessionInfraResult<Record<string, unknown>> {
      // Prefer resolved Actor so linkedSoloActorIds survive (asActor drops them → false 403).
      const actor = resolveActor(actorOrId);
      const r = session.recap.saveSessionRecapSummary(
        actor,
        sessionId,
        summaryText,
        status ?? 'draft',
      );
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    setSessionPlayerPresence(
      actorOrId: Actor | string,
      sessionId: string,
      expectedRevision: number,
      idempotencyKey: string,
      presence: Readonly<Record<string, unknown>>,
    ): SessionInfraResult<Record<string, unknown>> {
      const actor = resolveActor(actorOrId);
      const payload = {
        ...presence,
        userId:
          typeof presence.userId === 'string' && presence.userId.trim()
            ? presence.userId
            : actor.actorId,
      };
      const r = session.commands.apply(actor, {
        sessionId,
        expectedRevision,
        idempotencyKey,
        op: { kind: 'presence', payload },
      });
      if (!r.ok) return { ok: false, error: r.error };
      const projectId =
        r.projectId ??
        (() => {
          const q = session.queries.getSnapshot(actor, sessionId);
          return q.ok ? q.projectId : undefined;
        })();
      const rawSnap =
        r.snapshot && typeof r.snapshot === 'object'
          ? (r.snapshot as Record<string, unknown>)
          : {};
      const snapshot = projectSnapshot(actor, projectId, sessionId, rawSnap);
      return {
        ok: true,
        value: { committed: r.committed, snapshot, ...(projectId ? { projectId } : {}) },
      };
    },
    setSessionStatus(
      actorOrId: Actor | string,
      sessionId: string,
      status: string,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.lifecycle.setSessionStatus(resolveActor(actorOrId), sessionId, status);
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    getPlaySession(
      actorOrId: Actor | string,
      sessionId: string,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.lifecycle.getPlaySession(resolveActor(actorOrId), sessionId);
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    listAccessiblePlaySessions(
      actorOrId: Actor | string,
    ): SessionInfraResult<readonly Record<string, unknown>[]> {
      const r = session.lifecycle.listAccessiblePlaySessions(resolveActor(actorOrId));
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
    setSessionLookProfile(
      actorOrId: Actor | string,
      sessionId: string,
      lookProfileId: string | null,
    ): SessionInfraResult<Record<string, unknown>> {
      const r = session.lifecycle.setSessionLookProfile(
        resolveActor(actorOrId),
        sessionId,
        lookProfileId,
      );
      return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
    },
  };
}

export type SessionInfraPorts = ReturnType<typeof createSessionInfraPorts>;
