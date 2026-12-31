/**
 * lan-join-service — Host HTTP adapter for opt-in LAN QR session join (Issue #1552).
 * Location: src/infrastructure/ops/lan-join-service.ts
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';

export type LanJoinAccessStatus = 'local-only' | 'lan-open';
export type LanUnavailableReason = 'LISTENER_LOOPBACK_ONLY' | 'NO_PRIVATE_LAN_IP';

export interface LanInterfaceCandidateVm {
  readonly interfaceName: string;
  readonly address: string;
  readonly virtual: boolean;
}

export interface LanJoinStatusVm {
  readonly status: LanJoinAccessStatus;
  readonly sessionId: string;
  readonly joinCode: string | null;
  readonly joinUrl: string | null;
  readonly localUrl: string | null;
  readonly lanIp: string | null;
  readonly availableIps: readonly LanInterfaceCandidateVm[];
  readonly port: number;
  readonly expiresAt: string | null;
  readonly ttlSecondsRemaining: number | null;
  readonly lanReachable: boolean;
  readonly bindHost: string;
  readonly unavailableReason: LanUnavailableReason | null;
}

export interface OpenLanJoinInput {
  readonly preferredIp?: string | null;
  readonly frontendPort?: number | null;
  readonly frontendProtocol?: 'http' | 'https' | null;
  readonly ttlMinutes?: number | null;
}

function resolveFrontendProtocol(): 'http' | 'https' | null {
  if (typeof window === 'undefined' || !window.location) return null;
  if (window.location.protocol === 'https:') return 'https';
  if (window.location.protocol === 'http:') return 'http';
  return null;
}

function resolveFrontendPort(): number | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const raw = window.location.port;
  if (raw) {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) return parsed;
  }
  if (window.location.protocol === 'https:') return 443;
  if (window.location.protocol === 'http:') return 80;
  return null;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === 'string' && body.error.trim().length > 0) {
      return body.error;
    }
  } catch {
    /* ignore */
  }
  return `HTTP_${res.status}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getHostAuthBaseUrl() ?? '';
  const res = await fetch(`${base}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as T;
}

export const lanJoinService = {
  async getStatus(sessionId: string): Promise<LanJoinStatusVm> {
    const port = resolveFrontendPort();
    const qs = port !== null ? `?port=${port}` : '';
    return requestJson<LanJoinStatusVm>(
      `/api/v1/ops/lan-join/${encodeURIComponent(sessionId)}${qs}`,
    );
  },

  async open(sessionId: string, input: OpenLanJoinInput = {}): Promise<LanJoinStatusVm> {
    const frontendPort = input.frontendPort ?? resolveFrontendPort();
    const frontendProtocol = input.frontendProtocol ?? resolveFrontendProtocol();
    return requestJson<LanJoinStatusVm>(
      `/api/v1/ops/lan-join/${encodeURIComponent(sessionId)}/open`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...(input.preferredIp ? { preferredIp: input.preferredIp } : {}),
          ...(frontendPort !== null ? { frontendPort } : {}),
          ...(frontendProtocol ? { frontendProtocol } : {}),
          ...(typeof input.ttlMinutes === 'number' ? { ttlMinutes: input.ttlMinutes } : {}),
        }),
      },
    );
  },

  async close(sessionId: string): Promise<LanJoinStatusVm> {
    const frontendPort = resolveFrontendPort();
    return requestJson<LanJoinStatusVm>(
      `/api/v1/ops/lan-join/${encodeURIComponent(sessionId)}/close`,
      {
        method: 'POST',
        body: JSON.stringify(frontendPort !== null ? { frontendPort } : {}),
      },
    );
  },
};
