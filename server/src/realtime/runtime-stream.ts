/**
 * Ephemeral session-runtime SSE fan-out hub (MP-A02 / #1355).
 * Location: server/src/realtime/runtime-stream.ts
 *
 * Bridges durable post-commit fan-out (ADR-ST-08) to active SSE subscribers per sessionId.
 * Membership & role projection are enforced fail-closed at the HTTP/realtime boundary;
 * revoked actors are disconnected immediately without receiving further events.
 */

export type RuntimeStreamDelivery = {
  readonly sessionId: string;
  readonly actorId: string;
  readonly revision: number;
  readonly kind: string;
  readonly actorUserId: string;
  readonly payload: Record<string, unknown>;
  readonly snapshot: Record<string, unknown>;
};

export type RuntimeStreamListener = {
  readonly actorId: string;
  readonly onDelivery: (delivery: RuntimeStreamDelivery) => void;
  readonly onRevoked: () => void;
};

export type RuntimeStreamHub = {
  readonly subscribe: (sessionId: string, listener: RuntimeStreamListener) => () => void;
  readonly publish: (delivery: RuntimeStreamDelivery) => void;
  readonly revokeActor: (sessionId: string, actorId: string) => void;
  readonly closeAll: () => void;
  readonly subscriberCount: (sessionId: string) => number;
  readonly actorSubscriberCount: (sessionId: string, actorId: string) => number;
};

export function createRuntimeStreamHub(): RuntimeStreamHub {
  const rooms = new Map<string, Set<RuntimeStreamListener>>();

  function ensureRoom(sessionId: string): Set<RuntimeStreamListener> {
    let listeners = rooms.get(sessionId);
    if (!listeners) {
      listeners = new Set();
      rooms.set(sessionId, listeners);
    }
    return listeners;
  }

  return {
    subscribe(sessionId, listener) {
      if (!sessionId || typeof sessionId !== 'string' || !listener.actorId) {
        return () => undefined;
      }
      const listeners = ensureRoom(sessionId);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          rooms.delete(sessionId);
        }
      };
    },

    publish(delivery) {
      if (!delivery.sessionId || !delivery.actorId) return;
      const listeners = rooms.get(delivery.sessionId);
      if (!listeners || listeners.size === 0) return;
      for (const listener of [...listeners]) {
        if (listener.actorId !== delivery.actorId) continue;
        try {
          listener.onDelivery(delivery);
        } catch {
          /* one bad subscriber must not break fan-out */
        }
      }
    },

    revokeActor(sessionId, actorId) {
      if (!sessionId || !actorId) return;
      const listeners = rooms.get(sessionId);
      if (!listeners || listeners.size === 0) return;
      for (const listener of [...listeners]) {
        if (listener.actorId !== actorId) continue;
        listeners.delete(listener);
        try {
          listener.onRevoked();
        } catch {
          /* ignore close error */
        }
      }
      if (listeners.size === 0) {
        rooms.delete(sessionId);
      }
    },

    closeAll() {
      const allListeners: RuntimeStreamListener[] = [];
      for (const listeners of rooms.values()) {
        for (const listener of listeners) {
          allListeners.push(listener);
        }
      }
      rooms.clear();
      for (const listener of allListeners) {
        try {
          listener.onRevoked();
        } catch {
          /* ignore close error */
        }
      }
    },

    subscriberCount(sessionId) {
      return rooms.get(sessionId)?.size ?? 0;
    },

    actorSubscriberCount(sessionId, actorId) {
      const listeners = rooms.get(sessionId);
      if (!listeners) return 0;
      let count = 0;
      for (const listener of listeners) {
        if (listener.actorId === actorId) count += 1;
      }
      return count;
    },
  };
}
