/**
 * AibertoMcpActivityBridge — loads/subscribes MCP activity → store + mascot shield.
 * Location: src/app/ai-assistant/AibertoMcpActivityBridge.tsx
 *
 * Mount once near companion root. Does not invent chat turns.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  fetchAibertoMcpActivity,
  fetchAibertoMcpStatus,
  openAibertoMcpActivityStream,
  type AibertoMcpActivityDto,
} from '../../infrastructure/ai/aiberto-mcp-service';
import {
  getAibertoMcpActivityEvents,
  replaceAibertoMcpActivity,
  subscribeAibertoMcpActivity,
  upsertAibertoMcpActivityEvent,
} from './aiberto-mcp-activity-store';
import { syncAibertoMcpActivity } from './mascot/aiberto-runtime';
import { AibertoMcpExternalActivityCard } from './AibertoMcpExternalActivityCard';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Subscribe once (companion root). Updates activity store + mascot shield. */
export function AibertoMcpActivityBridge() {
  const [lastStatus, setLastStatus] = useState<'success' | 'error' | 'denied' | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [st, act] = await Promise.all([fetchAibertoMcpStatus(), fetchAibertoMcpActivity()]);
      if (cancelled) return;
      const configured = st.status === 'ok' && st.connectionCount > 0;
      if (act.status === 'ok') {
        replaceAibertoMcpActivity(act.events, act.activeExternalOps);
        syncAibertoMcpActivity({
          activeExternalOps: act.activeExternalOps,
          configured,
        });
      } else {
        syncAibertoMcpActivity({ activeExternalOps: 0, configured });
      }
    })();

    const stop = openAibertoMcpActivityStream((payload) => {
      if (!isRecord(payload)) return;
      if (payload.type === 'hello' && typeof payload.activeExternalOps === 'number') {
        syncAibertoMcpActivity({ activeExternalOps: payload.activeExternalOps });
        return;
      }
      if (payload.type === 'activity' && isRecord(payload.event)) {
        const event = payload.event as unknown as AibertoMcpActivityDto;
        upsertAibertoMcpActivityEvent(event);
        const terminal =
          event.status === 'success' || event.status === 'error' || event.status === 'denied'
            ? event.status
            : null;
        if (terminal) setLastStatus(terminal);
        syncAibertoMcpActivity({
          activeExternalOps: getAibertoMcpActivityEvents().filter(
            (e) => e.status === 'running' || e.status === 'awaiting_approval',
          ).length,
          lastStatus: terminal,
        });
      }
    });

    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  useEffect(() => {
    if (!lastStatus) return;
    const t = window.setTimeout(() => setLastStatus(null), 2000);
    return () => window.clearTimeout(t);
  }, [lastStatus]);

  return null;
}

/** External MCP cards — not Aiberto chat messages. */
export function AibertoMcpActivityFeed() {
  const events = useSyncExternalStore(
    subscribeAibertoMcpActivity,
    getAibertoMcpActivityEvents,
    getAibertoMcpActivityEvents,
  );
  const recent = events.slice(0, 8);
  if (recent.length === 0) return null;

  return (
    <div
      className="flex w-full flex-col items-stretch gap-2 px-2 pb-2"
      data-aiberto-mcp-activity-feed
      aria-label="Externe MCP-Aktivität"
    >
      {recent.map((event) => (
        <AibertoMcpExternalActivityCard key={event.eventId} event={event} />
      ))}
    </div>
  );
}
