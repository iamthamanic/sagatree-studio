/**
 * aiberto-mcp-service — FE facade for Local-First MCP Connection Manager + activity.
 * Location: src/infrastructure/ai/aiberto-mcp-service.ts
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function apiUrl(env: EnvLike, path: string): string | null {
  const base = getHostAuthBaseUrl(env);
  if (base === null || !isHostLibraryEnabled(env)) return null;
  return base === '' ? path : `${base}${path}`;
}

export type AibertoMcpConnectionDto = {
  readonly id: string;
  readonly displayName: string;
  readonly claimedClientType: string;
  readonly verifiedIdentity: string | null;
  readonly transport: string;
  readonly permissions: { readonly mode: string; readonly projectIds: readonly string[] };
  readonly enabled: boolean;
  readonly revoked: boolean;
  readonly createdAt: string;
  readonly lastSeenAt: string | null;
  readonly lastVerifiedAt: string | null;
  readonly configPresent: boolean;
  readonly connectionLive: boolean;
};

export type AibertoMcpActivityDto = {
  readonly eventId: string;
  readonly runId: string;
  readonly connectionId: string;
  readonly claimedClientType: string;
  readonly displayName: string;
  readonly transport: string;
  readonly toolId: string;
  readonly status: string;
  readonly summary: string | null;
  readonly errorCode: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly durationMs: number | null;
};

export async function fetchAibertoMcpStatus(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; localHttpEnabled: boolean; activeExternalOps: number; connectionCount: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/status');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok') {
      return { status: 'error', message: 'MCP-Status nicht verfügbar.' };
    }
    return {
      status: 'ok',
      localHttpEnabled: json.localHttpEnabled === true,
      activeExternalOps: typeof json.activeExternalOps === 'number' ? json.activeExternalOps : 0,
      connectionCount: typeof json.connectionCount === 'number' ? json.connectionCount : 0,
    };
  } catch {
    return { status: 'error', message: 'MCP-Status konnte nicht geladen werden.' };
  }
}

export async function fetchAibertoMcpConnections(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; connections: AibertoMcpConnectionDto[] }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/connections');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || !Array.isArray(json.connections)) {
      return { status: 'error', message: 'Verbindungen nicht verfügbar.' };
    }
    return { status: 'ok', connections: json.connections as AibertoMcpConnectionDto[] };
  } catch {
    return { status: 'error', message: 'Verbindungen konnten nicht geladen werden.' };
  }
}

export async function createAibertoMcpConnection(
  input: {
    displayName?: string;
    claimedClientType?: string;
    transport?: string;
    mode?: string;
  },
  env: EnvLike = import.meta.env as EnvLike,
): Promise<
  | {
      status: 'ok';
      connection: AibertoMcpConnectionDto;
      token: string;
      manualConfig: unknown;
    }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/connections');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || typeof json.token !== 'string') {
      return { status: 'error', message: 'Verbindung konnte nicht angelegt werden.' };
    }
    return {
      status: 'ok',
      connection: json.connection as AibertoMcpConnectionDto,
      token: json.token,
      manualConfig: json.manualConfig,
    };
  } catch {
    return { status: 'error', message: 'Verbindung konnte nicht angelegt werden.' };
  }
}

export async function patchAibertoMcpConnection(
  id: string,
  patch: { enabled?: boolean; mode?: string },
  env: EnvLike = import.meta.env as EnvLike,
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { status: 'error', message: 'Aktualisierung fehlgeschlagen.' };
    return { status: 'ok' };
  } catch {
    return { status: 'error', message: 'Aktualisierung fehlgeschlagen.' };
  }
}

export async function revokeAibertoMcpConnection(
  id: string,
  env: EnvLike = import.meta.env as EnvLike,
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) return { status: 'error', message: 'Widerruf fehlgeschlagen.' };
    return { status: 'ok' };
  } catch {
    return { status: 'error', message: 'Widerruf fehlgeschlagen.' };
  }
}

export async function testAibertoMcpConnection(
  id: string,
  env: EnvLike = import.meta.env as EnvLike,
): Promise<
  | { status: 'ok'; verified: boolean; message: string; toolCount: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}/test`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'include' });
    const json: unknown = await res.json().catch(() => null);
    if (!isRecord(json)) return { status: 'error', message: 'Test fehlgeschlagen.' };
    return {
      status: json.status === 'ok' ? 'ok' : 'error',
      verified: json.verified === true,
      message: typeof json.message === 'string' ? json.message : 'Test abgeschlossen.',
      toolCount: typeof json.toolCount === 'number' ? json.toolCount : 0,
    };
  } catch {
    return { status: 'error', message: 'Test fehlgeschlagen.' };
  }
}

export async function fetchAibertoMcpActivity(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; events: AibertoMcpActivityDto[]; activeExternalOps: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/activity');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || !Array.isArray(json.events)) {
      return { status: 'error', message: 'Aktivität nicht verfügbar.' };
    }
    return {
      status: 'ok',
      events: json.events as AibertoMcpActivityDto[],
      activeExternalOps: typeof json.activeExternalOps === 'number' ? json.activeExternalOps : 0,
    };
  } catch {
    return { status: 'error', message: 'Aktivität konnte nicht geladen werden.' };
  }
}

export function openAibertoMcpActivityStream(
  onEvent: (payload: unknown) => void,
  env: EnvLike = import.meta.env as EnvLike,
): () => void {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/activity/stream');
  if (!url) return () => undefined;
  const abs =
    url.startsWith('http') || typeof window === 'undefined'
      ? url
      : `${window.location.origin}${url}`;
  const es = new EventSource(abs, { withCredentials: true } as EventSourceInit);
  es.onmessage = (ev) => {
    try {
      onEvent(JSON.parse(ev.data) as unknown);
    } catch {
      // ignore malformed frames
    }
  };
  return () => es.close();
}
