/**
 * session-runtime-channel — Role-filtered SSE adapter with polling fallback for SessionRuntimeState (CUT-20 / MP-A02 #1355).
 * Location: src/infrastructure/session/session-runtime-channel.ts
 */
import type { SessionRuntimeState } from '../../domains/session/contracts/session-runtime';
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-session-http';
import { mapSnapshotJson, sessionRuntimeService } from './session-runtime-service';

export type SessionRuntimeListener = (state: SessionRuntimeState) => void;

export interface SessionRuntimeSubscription {
  getState: () => SessionRuntimeState | null;
  resync: () => Promise<SessionRuntimeState>;
  unsubscribe: () => Promise<void>;
}

const HOST_RUNTIME_POLL_MS = 2_500;
const SSE_RECONNECT_INITIAL_MS = 500;
const SSE_RECONNECT_MAX_MS = 8_000;

function assertHost(): void {
  if (!isHostLibraryEnabled()) {
    throw new Error('Host-Anmeldung nicht konfiguriert (VITE_SAGATREE_HOST_AUTH_URL fehlt).');
  }
}

class RuntimeStreamAuthError extends Error {
  readonly status: number;

  constructor(status: number, detail?: string) {
    super(detail ? `Runtime-Stream: ${detail}` : `Runtime-Stream: HTTP ${status}`);
    this.name = 'RuntimeStreamAuthError';
    this.status = status;
  }
}

type ParsedSseFrame = {
  readonly id: string | null;
  readonly snapshot: SessionRuntimeState | null;
  readonly revision: number | null;
};

function parseSseRuntimeChunk(
  buffer: string,
  onFrame: (frame: ParsedSseFrame) => void,
): string {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const parts = normalized.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const block of parts) {
    let id: string | null = null;
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('id:')) {
        const candidate = line.slice(3).trim();
        if (candidate) id = candidate;
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    try {
      const parsed: unknown = JSON.parse(dataLines.join('\n'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const record = parsed as Record<string, unknown>;
      const revision =
        typeof record.revision === 'number' && Number.isFinite(record.revision)
          ? record.revision
          : null;
      const rawSnapshot =
        record.snapshot && typeof record.snapshot === 'object' && !Array.isArray(record.snapshot)
          ? (record.snapshot as Record<string, unknown>)
          : null;
      const snapshot = rawSnapshot ? mapSnapshotJson(rawSnapshot) : null;
      onFrame({
        id: id ?? (revision !== null ? String(revision) : null),
        snapshot,
        revision,
      });
    } catch {
      /* ignore malformed SSE frames */
    }
  }
  return rest;
}

async function openRuntimeStream(
  streamUrl: string,
  lastEventId: string | null,
  signal: AbortSignal,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (lastEventId !== null) {
    headers['Last-Event-ID'] = lastEventId;
  }
  const response = await fetch(streamUrl, {
    method: 'GET',
    credentials: 'include',
    headers,
    signal,
  });
  if (!response.ok || !response.body) {
    let detail = '';
    try {
      const body: unknown = await response.json();
      if (body && typeof body === 'object' && 'error' in body) {
        detail = String((body as { error: unknown }).error);
      }
    } catch {
      /* ignore */
    }
    if (response.status === 401 || response.status === 403) {
      throw new RuntimeStreamAuthError(response.status, detail);
    }
    throw new Error(
      detail ? `Runtime-Stream: ${detail}` : `Runtime-Stream: HTTP ${response.status}`,
    );
  }
  return response;
}

/**
 * Load authoritative snapshot, then subscribe to role-filtered host SSE stream
 * with automatic Last-Event-ID resync and HTTP polling fallback on stream errors.
 */
export async function subscribeSessionRuntime(
  sessionId: string,
  onChange: SessionRuntimeListener,
): Promise<SessionRuntimeSubscription> {
  assertHost();
  let current: SessionRuntimeState | null = await sessionRuntimeService.getSnapshot(sessionId);
  onChange(current);

  let disposed = false;
  let lastEventId: string | null = String(current.revision);
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  const abort = new AbortController();

  const applyState = (next: SessionRuntimeState) => {
    if (disposed) return;
    if (current && next.revision < current.revision) return;
    current = next;
    lastEventId = String(next.revision);
    onChange(next);
  };

  const stopPollingFallback = () => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPollingFallback = () => {
    if (disposed || pollTimer !== null) return;
    pollTimer = setInterval(() => {
      void sessionRuntimeService
        .getSnapshot(sessionId)
        .then((next) => {
          applyState(next);
        })
        .catch(() => {
          /* keep last good snapshot */
        });
    }, HOST_RUNTIME_POLL_MS);
  };

  const refresh = async (): Promise<SessionRuntimeState> => {
    const next = await sessionRuntimeService.getSnapshot(sessionId);
    applyState(next);
    return next;
  };

  const base = getHostAuthBaseUrl();
  if (base === null || typeof fetch !== 'function' || typeof ReadableStream === 'undefined') {
    startPollingFallback();
  } else {
    const streamUrl = `${base}/api/v1/sessions/${encodeURIComponent(sessionId)}/runtime/stream`;

    const pump = async () => {
      let delayMs = SSE_RECONNECT_INITIAL_MS;
      while (!disposed && !abort.signal.aborted) {
        try {
          const response = await openRuntimeStream(streamUrl, lastEventId, abort.signal);
          stopPollingFallback();
          reader = response.body!.getReader();
          const decoder = new TextDecoder();
          let pending = '';
          delayMs = SSE_RECONNECT_INITIAL_MS;

          while (!disposed) {
            const { done, value } = await reader.read();
            if (done) break;
            pending += decoder.decode(value, { stream: true });
            pending = parseSseRuntimeChunk(pending, (frame) => {
              if (disposed) return;
              if (frame.id !== null) {
                lastEventId = frame.id;
              }
              if (frame.snapshot) {
                applyState(frame.snapshot);
              }
            });
          }
        } catch (err) {
          if (disposed || abort.signal.aborted) return;
          if (err instanceof RuntimeStreamAuthError) {
            // Membership revoked (401/403): terminate stream and do not poll.
            stopPollingFallback();
            return;
          }
          startPollingFallback();
        } finally {
          try {
            await reader?.cancel();
          } catch {
            /* ignore */
          }
          reader = null;
        }

        if (disposed || abort.signal.aborted) return;
        startPollingFallback();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delayMs);
          abort.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        delayMs = Math.min(delayMs * 2, SSE_RECONNECT_MAX_MS);
      }
    };

    void pump();
  }

  return {
    getState: () => current,
    resync: refresh,
    unsubscribe: async () => {
      disposed = true;
      stopPollingFallback();
      abort.abort();
      try {
        await reader?.cancel();
      } catch {
        /* ignore */
      }
    },
  };
}
