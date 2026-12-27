/**
 * Realtime session rooms — authorized join, durable snapshot, revision resync (MIG-021).
 * Location: server/src/realtime/index.ts
 *
 * Colyseus / WS adapters call into this use-case (GATE-03). Membership is re-checked on
 * every join/resync; a cached room id never elevates a revoked actor. Projection role and
 * reveal grants come from authoritative membership — never from client join payloads.
 * Outbound payloads pass through MIG-024 projections before fan-out.
 */
import type { Actor } from '../modules/identity/index.ts';
import {
  projectRuntimeSnapshotForRole,
  type SessionCommittedPublication,
  type SessionPorts,
  type SessionRuntimeState,
} from '../modules/session/index.ts';
import {
  projectSessionSnapshot,
  type ProjectionActor,
  type ProjectionRole,
  type SessionProjection,
} from '../projections/index.ts';

export {
  createLobbyReadyHub,
  type LobbyReadyEvent,
  type LobbyReadyHub,
  type LobbyReadyListener,
} from './lobby-ready.ts';
export {
  createRuntimeStreamHub,
  type RuntimeStreamDelivery,
  type RuntimeStreamHub,
  type RuntimeStreamListener,
} from './runtime-stream.ts';

export type RealtimeJoinInput = {
  readonly sessionId: string;
  readonly roomId?: string;
  /** Client's last applied revision (0 = full snapshot). */
  readonly clientRevision?: number;
  /**
   * Client-claimed role / reveals are ignored for authorization and projection.
   * Kept optional only for transport DTO compatibility; server derives privileges.
   */
  readonly claimedRole?: string;
  readonly claimedRevealedObjectIds?: readonly string[];
};

export type RealtimeSyncPayload = {
  readonly sessionId: string;
  readonly roomId: string;
  readonly revision: number;
  readonly role: ProjectionRole;
  readonly snapshot: SessionProjection;
  readonly events: readonly Record<string, unknown>[];
  /** True when payload was rebuilt from durable store (e.g. after host restart). */
  readonly reconstructed: boolean;
};

export type RealtimeFanoutMessage = {
  readonly sessionId: string;
  readonly roomId: string;
  readonly actorId: string;
  readonly revision: number;
  readonly kind: string;
  readonly projection: SessionProjection;
  /** Commit author & raw payload/snapshot for role-projected SSE delivery (MP-A02 / #1355). */
  readonly actorUserId?: string;
  readonly payload?: Record<string, unknown>;
  readonly snapshot?: SessionRuntimeState;
};

export type RealtimeResult =
  | { readonly ok: true; readonly sync: RealtimeSyncPayload }
  | {
      readonly ok: false;
      readonly error: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'SESSION_NOT_FOUND' | 'INVALID_PAYLOAD';
    };

export type RealtimeSessionRooms = {
  readonly join: (actor: Actor, input: RealtimeJoinInput) => RealtimeResult;
  readonly resync: (actor: Actor, input: RealtimeJoinInput) => RealtimeResult;
  readonly leave: (
    actor: Actor,
    sessionId: string,
  ) => { readonly ok: true } | { readonly ok: false; readonly error: 'UNAUTHENTICATED' };
  /** Fan-out after durable commit — never called for denied/replayed commands. */
  readonly onCommitted: (event: SessionCommittedPublication) => void;
  readonly occupants: (sessionId: string) => readonly string[];
  readonly roomIdFor: (sessionId: string) => string | null;
};

type Occupant = {
  readonly actorId: string;
  readonly role: ProjectionRole;
  readonly linkedSoloActorIds?: readonly string[];
};

function roomIdForSession(sessionId: string): string {
  return `session:${sessionId}`;
}

function projectRuntimeSnapshot(
  snapshot: SessionRuntimeState,
  actor: ProjectionActor,
  events: readonly Record<string, unknown>[],
): SessionProjection {
  const shared = projectRuntimeSnapshotForRole(
    {
      sessionId: snapshot.sessionId,
      status: snapshot.status,
      roster: snapshot.roster,
      gameplay: snapshot.gameplay,
      updatedAt: snapshot.updatedAt,
      gmNotes: (snapshot.gameplay as { gmNotes?: string } | undefined)?.gmNotes,
    },
    actor,
  );
  const correlationKey = `__rtEvtKey_${Math.random().toString(36).slice(2)}_${Date.now()}`;
  const eventByKey = new Map<string, Record<string, unknown>>();
  const rawEvents = events.map((ev, index) => {
    const key = typeof ev.id === 'string' && ev.id ? `${ev.id}#${index}` : `#${index}`;
    eventByKey.set(key, ev);
    return { ...ev, payload: undefined, [correlationKey]: key };
  });
  const projected = projectSessionSnapshot(
    {
      revision: snapshot.revision,
      objects: [],
      shared: {},
      events: rawEvents,
    },
    actor,
  );
  const projectedEvents = projected.events.map((ev) => {
    const key = ev[correlationKey];
    const cleanEv: Record<string, unknown> = { ...ev };
    delete cleanEv[correlationKey];
    const source = typeof key === 'string' ? eventByKey.get(key) : undefined;
    const rawPayload = source?.payload;
    if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
      return {
        ...cleanEv,
        payload: projectRuntimeSnapshotForRole(rawPayload as Record<string, unknown>, actor),
      };
    }
    return cleanEv;
  });
  return {
    ...projected,
    shared,
    events: projectedEvents,
  };
}

/**
 * In-process authorized room registry. Mount via host bootstrap (HTTP/WS adapters).
 * Business logic stays here — never trust client-claimed GM/reveal fields.
 */
export function createRealtimeSessionRooms(deps: {
  readonly session: SessionPorts;
  /** Optional transport sink for projected commit fan-out (SSE/WS/Colyseus). */
  readonly onFanout?: (message: RealtimeFanoutMessage) => void;
  /** Optional hook fired when an occupant's membership is found revoked during fan-out. */
  readonly onRevoked?: (sessionId: string, actorId: string) => void;
}): RealtimeSessionRooms {
  const rooms = new Map<string, { roomId: string; occupants: Map<string, Occupant> }>();

  function requireActor(actor: Actor | null | undefined): actor is Actor {
    return Boolean(actor?.actorId);
  }

  function ensureRoom(sessionId: string) {
    let room = rooms.get(sessionId);
    if (!room) {
      room = { roomId: roomIdForSession(sessionId), occupants: new Map() };
      rooms.set(sessionId, room);
    }
    return room;
  }

  function actorIdsForRealtime(actor: Actor): readonly string[] {
    if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
      return [actor.actorId, ...actor.linkedSoloActorIds.filter((id) => typeof id === 'string' && id.length > 0)];
    }
    return [actor.actorId];
  }

  function authoritativeRole(actor: Actor, sessionId: string): ProjectionRole | null {
    const membership = deps.session.store.resolveMembership(actor.actorId, sessionId, actorIdsForRealtime(actor));
    if (!membership.ok) return null;
    if ('role' in membership && membership.role) {
      return membership.role;
    }
    // Fallback for stores that only return canWrite.
    return membership.canWrite ? 'gm' : 'player';
  }

  function buildSync(
    actor: Actor,
    input: RealtimeJoinInput,
    options: { readonly reconstructed: boolean },
  ): RealtimeResult {
    if (!requireActor(actor)) return { ok: false, error: 'UNAUTHENTICATED' };
    if (!input.sessionId || typeof input.sessionId !== 'string') {
      return { ok: false, error: 'INVALID_PAYLOAD' };
    }
    // Room id is a cache key only — membership is authoritative.
    if (input.roomId && input.roomId !== roomIdForSession(input.sessionId)) {
      return { ok: false, error: 'FORBIDDEN' };
    }

    const role = authoritativeRole(actor, input.sessionId);
    if (!role) return { ok: false, error: 'FORBIDDEN' };

    const snap = deps.session.queries.getSnapshot(actor, input.sessionId);
    if (!snap.ok) {
      return {
        ok: false,
        error: snap.error === 'SESSION_NOT_FOUND' ? 'SESSION_NOT_FOUND' : 'FORBIDDEN',
      };
    }

    const clientRevision =
      typeof input.clientRevision === 'number' && Number.isFinite(input.clientRevision)
        ? Math.max(0, Math.floor(input.clientRevision))
        : 0;

    // Membership / session existence for catch-up path (same ACL as snapshot).
    const since = deps.session.store.listEventsSince(
      actor.actorId,
      input.sessionId,
      clientRevision,
      actorIdsForRealtime(actor),
    );
    if (!since.ok) {
      return {
        ok: false,
        error: since.error === 'SESSION_NOT_FOUND' ? 'SESSION_NOT_FOUND' : 'FORBIDDEN',
      };
    }

    // Reveals are server-owned; clients cannot self-grant party visibility via join payload.
    const projectionActor: ProjectionActor = {
      actorId: actor.actorId,
      role,
      revealedObjectIds: [],
    };
    // Tip snapshot already includes all committed mutations through `revision`.
    // Never attach those same deltas again — clients replace from snapshot (no double-apply).
    const tipRevision = snap.snapshot.revision;
    const trailing = since.truncated
      ? []
      : since.events
      .filter((event) => event.revision > tipRevision)
      .map((event) => ({
        id: `EV-${event.revision}-${event.eventSequence}`,
        revision: event.revision,
        eventSequence: event.eventSequence,
        kind: event.kind,
        actorUserId: event.actorUserId,
        payload: event.payload,
      }));
    const projected = projectRuntimeSnapshot(snap.snapshot, projectionActor, trailing);

    const room = ensureRoom(input.sessionId);
    const linkedSoloActorIds =
      actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)
        ? actor.linkedSoloActorIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
        : undefined;
    room.occupants.set(actor.actorId, {
      actorId: actor.actorId,
      role,
      ...(linkedSoloActorIds && linkedSoloActorIds.length > 0 ? { linkedSoloActorIds } : {}),
    });

    return {
      ok: true,
      sync: {
        sessionId: input.sessionId,
        roomId: room.roomId,
        revision: tipRevision,
        role,
        snapshot: projected,
        events: projected.events,
        reconstructed: options.reconstructed,
      },
    };
  }

  return {
    join(actor, input) {
      return buildSync(actor, input, { reconstructed: false });
    },

    resync(actor, input) {
      return buildSync(actor, input, { reconstructed: true });
    },

    leave(actor, sessionId) {
      if (!requireActor(actor)) return { ok: false, error: 'UNAUTHENTICATED' };
      const room = rooms.get(sessionId);
      room?.occupants.delete(actor.actorId);
      if (room && room.occupants.size === 0) rooms.delete(sessionId);
      return { ok: true };
    },

    onCommitted(event) {
      const room = rooms.get(event.sessionId);
      if (!room || room.occupants.size === 0) return;
      // Re-resolve membership on every fan-out — cached join role must not outlive revoke/demote.
      for (const occupant of [...room.occupants.values()]) {
        const role = authoritativeRole(
          {
            actorId: occupant.actorId,
            kind: 'remote-account',
            ...(occupant.linkedSoloActorIds ? { linkedSoloActorIds: occupant.linkedSoloActorIds } : {}),
          },
          event.sessionId,
        );
        if (!role) {
          room.occupants.delete(occupant.actorId);
          deps.onRevoked?.(event.sessionId, occupant.actorId);
          continue;
        }
        if (occupant.role !== role) {
          room.occupants.set(occupant.actorId, { ...occupant, role });
        }
        try {
          const projectionActor: ProjectionActor = {
            actorId: occupant.actorId,
            role,
            revealedObjectIds: [],
          };
          const projected = projectRuntimeSnapshot(event.snapshot, projectionActor, [
            {
              id: `EV-${event.revision}-${event.eventSequence}`,
              revision: event.revision,
              eventSequence: event.eventSequence,
              kind: event.kind,
              actorUserId: event.actorUserId,
              payload: event.payload,
            },
          ]);
          deps.onFanout?.({
            sessionId: event.sessionId,
            roomId: room.roomId,
            actorId: occupant.actorId,
            revision: event.revision,
            kind: event.kind,
            projection: projected,
            actorUserId: event.actorUserId,
            payload: event.payload,
            snapshot: event.snapshot,
          });
        } catch {
          // Isolate per-occupant fan-out errors so remaining occupants still receive updates.
        }
      }
      if (room.occupants.size === 0) rooms.delete(event.sessionId);
    },

    occupants(sessionId) {
      const room = rooms.get(sessionId);
      return room ? [...room.occupants.keys()] : [];
    },

    roomIdFor(sessionId) {
      return rooms.get(sessionId)?.roomId ?? null;
    },
  };
}
