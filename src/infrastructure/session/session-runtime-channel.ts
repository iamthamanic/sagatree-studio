/**
 * session-runtime-channel — Multiplexed role-filtered SSE adapter with polling fallback (CUT-20 / MP-A02 #1355 / MP-U02 #1361).
 * Location: src/infrastructure/session/session-runtime-channel.ts
 *
 * Maintains AT MOST ONE `/runtime/stream` SSE connection per `sessionId` per browser tab,
 * preventing HTTP/1.1 6-connection origin exhaustion across multi-hook LiveScreens.
 */
import type { SessionRuntimeState } from '../../domains/session/contracts/session-runtime';
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { fetchHostSessionRuntime, isHostLibraryEnabled } from '../host/host-session-http';
import { mapSnapshotJson } from './session-runtime-service';
import {
  getSessionClockOffsetMs,
  recordSessionServerClockSample,
} from './session-clock-offset';

export { getSessionClockOffsetMs };

async function getSnapshotWithClock(sessionId: string): Promise<SessionRuntimeState> {
  assertHost();
  const startedAt = Date.now();
  const data = (await fetchHostSessionRuntime(sessionId)) as Record<string, unknown>;
  recordSessionServerClockSample(sessionId, data.serverNowMs, Date.now(), Date.now() - startedAt);
  return mapSnapshotJson(data);
}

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
  readonly serverNowMs: number | null;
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
      const serverNowMs =
        typeof record.serverNowMs === 'number' && Number.isFinite(record.serverNowMs)
          ? record.serverNowMs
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
        serverNowMs,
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

type SessionRuntimeHub = {
  readonly sessionId: string;
  readonly listeners: Set<SessionRuntimeListener>;
  readonly abort: AbortController;
  current: SessionRuntimeState | null;
  lastEventId: string | null;
  pollTimer: ReturnType<typeof setInterval> | null;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  disposed: boolean;
  initPromise: Promise<SessionRuntimeState>;
  applyState: (next: SessionRuntimeState) => void;
  refresh: () => Promise<SessionRuntimeState>;
  dispose: () => Promise<void>;
};

const activeHubs = new Map<string, SessionRuntimeHub>();

function createRuntimeHub(sessionId: string): SessionRuntimeHub {
  const listeners = new Set<SessionRuntimeListener>();
  const abort = new AbortController();

  const hub: SessionRuntimeHub = {
    sessionId,
    listeners,
    abort,
    current: null,
    lastEventId: null,
    pollTimer: null,
    reader: null,
    disposed: false,
    initPromise: Promise.resolve(null as unknown as SessionRuntimeState),
    applyState(next: SessionRuntimeState) {
      if (hub.disposed) return;
      if (hub.current && next.revision < hub.current.revision) return;
      hub.current = next;
      hub.lastEventId = String(next.revision);
      for (const listener of [...hub.listeners]) {
        try {
          listener(next);
        } catch {
          /* isolate individual subscriber errors */
        }
      }
    },
    async refresh() {
      const next = await getSnapshotWithClock(sessionId);
      hub.applyState(next);
      return next;
    },
    async dispose() {
      if (hub.disposed) return;
      hub.disposed = true;
      if (activeHubs.get(sessionId) === hub) {
        activeHubs.delete(sessionId);
      }
      if (hub.pollTimer !== null) {
        clearInterval(hub.pollTimer);
        hub.pollTimer = null;
      }
      hub.abort.abort();
      try {
        await hub.reader?.cancel();
      } catch {
        /* ignore */
      }
      hub.reader = null;
    },
  };

  const stopPollingFallback = () => {
    if (hub.pollTimer !== null) {
      clearInterval(hub.pollTimer);
      hub.pollTimer = null;
    }
  };

  const startPollingFallback = () => {
    if (hub.disposed || hub.pollTimer !== null) return;
    hub.pollTimer = setInterval(() => {
      void getSnapshotWithClock(sessionId)
        .then((next) => {
          hub.applyState(next);
        })
        .catch(() => {
          /* keep last good snapshot */
        });
    }, HOST_RUNTIME_POLL_MS);
  };

  const startTransport = () => {
    if (hub.disposed || hub.abort.signal.aborted) return;
    const base = getHostAuthBaseUrl();
    if (base === null || typeof fetch !== 'function' || typeof ReadableStream === 'undefined') {
      startPollingFallback();
      return;
    }
    const streamUrl = `${base}/api/v1/sessions/${encodeURIComponent(sessionId)}/runtime/stream`;

    const pump = async () => {
      let delayMs = SSE_RECONNECT_INITIAL_MS;
      while (!hub.disposed && !hub.abort.signal.aborted) {
        try {
          const response = await openRuntimeStream(streamUrl, hub.lastEventId, hub.abort.signal);
          stopPollingFallback();
          hub.reader = response.body!.getReader();
          const decoder = new TextDecoder();
          let pending = '';
          delayMs = SSE_RECONNECT_INITIAL_MS;

          while (!hub.disposed) {
            const { done, value } = await hub.reader.read();
            if (done) break;
            pending += decoder.decode(value, { stream: true });
            pending = parseSseRuntimeChunk(pending, (frame) => {
              if (hub.disposed) return;
              if (frame.serverNowMs !== null) {
                recordSessionServerClockSample(sessionId, frame.serverNowMs, Date.now(), 0, {
                  isPushSample: true,
                });
              }
              if (frame.id !== null) {
                hub.lastEventId = frame.id;
              }
              if (frame.snapshot) {
                hub.applyState(frame.snapshot);
              }
            });
          }
        } catch (err) {
          if (hub.disposed || hub.abort.signal.aborted) return;
          if (err instanceof RuntimeStreamAuthError) {
            stopPollingFallback();
            return;
          }
          startPollingFallback();
        } finally {
          try {
            await hub.reader?.cancel();
          } catch {
            /* ignore */
          }
          hub.reader = null;
        }

        if (hub.disposed || hub.abort.signal.aborted) return;
        startPollingFallback();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delayMs);
          hub.abort.signal.addEventListener(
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
  };

  hub.initPromise = getSnapshotWithClock(sessionId)
    .then((initial) => {
      hub.applyState(initial);
      startTransport();
      return initial;
    })
    .catch((err) => {
      if (activeHubs.get(sessionId) === hub) {
        activeHubs.delete(sessionId);
      }
      hub.disposed = true;
      throw err;
    });

  activeHubs.set(sessionId, hub);
  return hub;
}

/**
 * Push a freshly committed command snapshot into the shared hub so all local hooks
 * advance `revision` immediately without waiting for the next SSE frame.
 */
export function publishLocalRuntimeSnapshot(sessionId: string, next: SessionRuntimeState): void {
  const hub = activeHubs.get(sessionId);
  if (!hub || hub.disposed) return;
  hub.applyState(next);
}

/**
 * Load authoritative snapshot, then subscribe to the shared per-session host SSE stream
 * with automatic Last-Event-ID resync and HTTP polling fallback on stream errors.
 */
export async function subscribeSessionRuntime(
  sessionId: string,
  onChange: SessionRuntimeListener,
): Promise<SessionRuntimeSubscription> {
  assertHost();
  let hub = activeHubs.get(sessionId);
  if (!hub || hub.disposed) {
    hub = createRuntimeHub(sessionId);
  }

  hub.listeners.add(onChange);
  try {
    if (hub.current !== null) {
      onChange(hub.current);
    } else {
      const initial = await hub.initPromise;
      if (!hub.disposed && hub.listeners.has(onChange)) {
        onChange(hub.current ?? initial);
      }
    }
  } catch (err) {
    hub.listeners.delete(onChange);
    throw err;
  }

  const boundHub = hub;
  return {
    getState: () => boundHub.current,
    resync: () => boundHub.refresh(),
    unsubscribe: async () => {
      boundHub.listeners.delete(onChange);
      if (boundHub.listeners.size === 0) {
        await boundHub.dispose();
      }
    },
  };
}
