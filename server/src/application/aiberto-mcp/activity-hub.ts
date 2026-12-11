/**
 * aiberto-mcp activity-hub — in-process fan-out for MCP activity SSE.
 * Location: server/src/application/aiberto-mcp/activity-hub.ts
 *
 * Owner-scoped: subscribers only receive events for their user id.
 */
import type { AibertoMcpActivityEvent } from './types.ts';

type Listener = (event: AibertoMcpActivityEvent) => void;

export type AibertoMcpActivityHub = {
  readonly publish: (event: AibertoMcpActivityEvent) => void;
  readonly subscribe: (ownerUserId: string, listener: Listener) => () => void;
  /** Active run counts per owner (for mascot aggregation). */
  readonly activeRunCount: (ownerUserId: string) => number;
  readonly markRunActive: (ownerUserId: string, runId: string) => void;
  readonly markRunDone: (ownerUserId: string, runId: string) => void;
};

export function createAibertoMcpActivityHub(): AibertoMcpActivityHub {
  const byOwner = new Map<string, Set<Listener>>();
  const activeRuns = new Map<string, Set<string>>();

  return {
    publish(event) {
      const listeners = byOwner.get(event.ownerUserId);
      if (!listeners) return;
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          // Subscriber faults must not break tool execution.
        }
      }
    },
    subscribe(ownerUserId, listener) {
      let set = byOwner.get(ownerUserId);
      if (!set) {
        set = new Set();
        byOwner.set(ownerUserId, set);
      }
      set.add(listener);
      return () => {
        set!.delete(listener);
        if (set!.size === 0) byOwner.delete(ownerUserId);
      };
    },
    activeRunCount(ownerUserId) {
      return activeRuns.get(ownerUserId)?.size ?? 0;
    },
    markRunActive(ownerUserId, runId) {
      let set = activeRuns.get(ownerUserId);
      if (!set) {
        set = new Set();
        activeRuns.set(ownerUserId, set);
      }
      set.add(runId);
    },
    markRunDone(ownerUserId, runId) {
      const set = activeRuns.get(ownerUserId);
      if (!set) return;
      set.delete(runId);
      if (set.size === 0) activeRuns.delete(ownerUserId);
    },
  };
}
