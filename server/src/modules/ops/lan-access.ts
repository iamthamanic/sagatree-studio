/**
 * lan-access — Opt-in local LAN IP detection & short-lived session join codes (Issue #1552).
 * Location: server/src/modules/ops/lan-access.ts
 *
 * Security invariants:
 * - Strictly RFC-1918 private IPv4 addresses only (10/8, 172.16/12, 192.168/16).
 * - Never selects loopback (127.*), link-local (169.254.*), unspecified (0.0.0.0), IPv6, or public IPs.
 * - Default per-session state is always `local-only`; opening LAN access requires explicit GM opt-in.
 * - Short-lived codes expire automatically and can be revoked immediately with 1 click.
 */
import { randomBytes } from 'node:crypto';
import os from 'node:os';

export type LanJoinStatus = 'local-only' | 'lan-open';

export type LanInterfaceCandidate = {
  readonly interfaceName: string;
  readonly address: string;
  readonly virtual: boolean;
};

export type LanUnavailableReason = 'LISTENER_LOOPBACK_ONLY' | 'NO_PRIVATE_LAN_IP';

export type LanJoinStatusDto = {
  readonly status: LanJoinStatus;
  readonly sessionId: string;
  readonly joinCode: string | null;
  readonly joinUrl: string | null;
  readonly localUrl: string | null;
  readonly lanIp: string | null;
  readonly availableIps: readonly LanInterfaceCandidate[];
  readonly port: number;
  readonly expiresAt: string | null;
  readonly ttlSecondsRemaining: number | null;
  readonly lanReachable: boolean;
  readonly bindHost: string;
  readonly unavailableReason: LanUnavailableReason | null;
};

export type LanFrontendProtocol = 'http' | 'https';

export type LanOpenOptions = {
  readonly canonicalJoinCode: string;
  readonly preferredIp?: string | null;
  readonly frontendPort?: number | null;
  readonly frontendProtocol?: LanFrontendProtocol | null;
  readonly ttlMinutes?: number | null;
};

export type LanOpenResult =
  | { readonly ok: true; readonly status: LanJoinStatusDto }
  | {
      readonly ok: false;
      readonly error:
        | 'INVALID_PREFERRED_IP'
        | 'INVALID_PORT'
        | 'LAN_LISTENER_LOCAL_ONLY'
        | 'LAN_IP_UNAVAILABLE'
        | 'LAN_ORIGIN_NOT_TRUSTED';
    };

export type LanResolveCodeResult =
  | { readonly kind: 'active'; readonly sessionId: string; readonly code: string; readonly canonicalJoinCode: string }
  | { readonly kind: 'expired'; readonly sessionId: string }
  | { readonly kind: 'revoked'; readonly sessionId: string }
  | { readonly kind: 'unknown' };

export type LanAccessPorts = {
  readonly getStatus: (
    sessionId: string,
    opts?: { readonly frontendPort?: number | null; readonly frontendProtocol?: LanFrontendProtocol | null },
  ) => LanJoinStatusDto;
  readonly open: (sessionId: string, opts: LanOpenOptions) => LanOpenResult;
  readonly close: (
    sessionId: string,
    opts?: { readonly frontendPort?: number | null; readonly frontendProtocol?: LanFrontendProtocol | null },
  ) => LanJoinStatusDto;
  readonly resolveCode: (rawCode: string) => LanResolveCodeResult;
  readonly listInterfaces: () => readonly LanInterfaceCandidate[];
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_LAN_TTL_MINUTES = 15;
const MIN_LAN_TTL_MINUTES = 5;
const MAX_LAN_TTL_MINUTES = 60;
const VIRTUAL_IFACE_RE = /^(?:docker|veth|br-|utun|awdl|llw|bridge|vmnet|vboxnet|virbr|tun|tap|lo)/i;

type ActiveGrant = {
  readonly sessionId: string;
  readonly code: string;
  readonly canonicalJoinCode: string;
  readonly lanIp: string | null;
  readonly port: number;
  readonly protocol: LanFrontendProtocol;
  readonly expiresAtMs: number;
  revokedAtMs: number | null;
};

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const trimmed = ip.trim();
  const match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])] as const;
  for (const octet of parts) {
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

/**
 * Accepts ONLY RFC-1918 private IPv4 addresses (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16).
 */
export function isPrivateRfc1918Ipv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function ipPriorityScore(candidate: LanInterfaceCandidate): number {
  const virtualPenalty = candidate.virtual ? 10 : 0;
  if (candidate.address.startsWith('192.168.')) return virtualPenalty + 1;
  if (candidate.address.startsWith('10.')) return virtualPenalty + 2;
  return virtualPenalty + 3;
}

export function selectPrivateLanIpv4Addresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): readonly LanInterfaceCandidate[] {
  const seen = new Set<string>();
  const candidates: LanInterfaceCandidate[] = [];

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      const family = String(entry.family);
      if (family !== 'IPv4' && family !== '4') continue;
      if (entry.internal) continue;
      if (!isPrivateRfc1918Ipv4(entry.address)) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      candidates.push({
        interfaceName,
        address: entry.address,
        virtual: VIRTUAL_IFACE_RE.test(interfaceName),
      });
    }
  }

  candidates.sort((a, b) => {
    const scoreDiff = ipPriorityScore(a) - ipPriorityScore(b);
    if (scoreDiff !== 0) return scoreDiff;
    return a.interfaceName.localeCompare(b.interfaceName);
  });

  return candidates;
}

export function normalizeLanJoinCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export function formatLanJoinCode(raw: string): string {
  const normalized = normalizeLanJoinCode(raw);
  if (normalized.length === 8) {
    return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

function generateLanCode(): string {
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    const byte = bytes[i] ?? 0;
    out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  }
  return out;
}

function validPort(value: number | null | undefined, fallback: number): number | null {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || value < 1 || value > 65535) return null;
  return value;
}

function clampTtlMinutes(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_LAN_TTL_MINUTES;
  return Math.min(MAX_LAN_TTL_MINUTES, Math.max(MIN_LAN_TTL_MINUTES, Math.round(value)));
}

function normalizeProtocol(value: LanFrontendProtocol | null | undefined): LanFrontendProtocol {
  return value === 'https' ? 'https' : 'http';
}

function formatOrigin(protocol: LanFrontendProtocol, host: string, port: number): string {
  const isDefaultPort = (protocol === 'https' && port === 443) || (protocol === 'http' && port === 80);
  return isDefaultPort ? `${protocol}://${host}` : `${protocol}://${host}:${port}`;
}

function buildLanJoinUrl(
  lanIp: string | null,
  port: number,
  code: string,
  protocol: LanFrontendProtocol = 'http',
): string | null {
  if (!lanIp) return null;
  return `${formatOrigin(protocol, lanIp, port)}/join/${code}`;
}

function buildLocalJoinUrl(
  port: number,
  code: string,
  protocol: LanFrontendProtocol = 'http',
): string {
  return `${formatOrigin(protocol, 'localhost', port)}/join/${code}`;
}

const MAX_GRANTS_BEFORE_PRUNE = 500;
const GRANT_RETENTION_MS = 86_400_000;

function pruneStaleGrants(grantsByCode: Map<string, ActiveGrant>, currentMs: number): void {
  if (grantsByCode.size <= MAX_GRANTS_BEFORE_PRUNE) return;
  for (const [code, grant] of grantsByCode.entries()) {
    const staleRevoked =
      grant.revokedAtMs !== null && currentMs - grant.revokedAtMs > GRANT_RETENTION_MS;
    const staleExpired = currentMs - grant.expiresAtMs > GRANT_RETENTION_MS;
    if (staleRevoked || staleExpired) {
      grantsByCode.delete(code);
    }
  }
}

function resolveLanReachability(
  bindHost: string,
  availableIps: readonly LanInterfaceCandidate[],
): {
  readonly lanReachable: boolean;
  readonly unavailableReason: LanUnavailableReason | null;
  readonly usableIps: readonly LanInterfaceCandidate[];
} {
  const normalized = bindHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '0.0.0.0' || normalized === '::') {
    if (availableIps.length === 0) {
      return {
        lanReachable: false,
        unavailableReason: 'NO_PRIVATE_LAN_IP',
        usableIps: [],
      };
    }
    return { lanReachable: true, unavailableReason: null, usableIps: availableIps };
  }
  if (isPrivateRfc1918Ipv4(normalized)) {
    const matched = availableIps.find((c) => c.address === normalized);
    return {
      lanReachable: true,
      unavailableReason: null,
      usableIps: [matched ?? { interfaceName: 'bound', address: normalized, virtual: false }],
    };
  }
  return {
    lanReachable: false,
    unavailableReason: 'LISTENER_LOOPBACK_ONLY',
    usableIps: [],
  };
}

export function createLanAccessPorts(deps: {
  readonly defaultPort?: number;
  readonly bindHost?: string;
  readonly trustedOrigins?: readonly string[];
  readonly getNetworkInterfaces?: () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;
  readonly now?: () => number;
  readonly onLanModeChange?: (event: {
    readonly sessionId: string;
    readonly status: LanJoinStatus;
    readonly lanIp: string | null;
    readonly port: number;
  }) => void;
} = {}): LanAccessPorts {
  const defaultPort = deps.defaultPort && deps.defaultPort >= 1 && deps.defaultPort <= 65535
    ? deps.defaultPort
    : 3004;
  const bindHost = (deps.bindHost ?? '127.0.0.1').trim() || '127.0.0.1';
  const trustedOriginSet =
    deps.trustedOrigins && deps.trustedOrigins.length > 0
      ? new Set(deps.trustedOrigins.map((origin) => origin.trim().replace(/\/$/, '').toLowerCase()))
      : null;
  const getInterfaces = deps.getNetworkInterfaces ?? (() => os.networkInterfaces());
  const now = deps.now ?? (() => Date.now());

  const activeBySession = new Map<string, ActiveGrant>();
  const grantsByCode = new Map<string, ActiveGrant>();

  const listInterfaces = () => selectPrivateLanIpv4Addresses(getInterfaces());
  const getReachability = () => {
    const detected = listInterfaces();
    return resolveLanReachability(bindHost, detected);
  };

  const localOnlyDto = (
    sessionId: string,
    port: number,
    reach: ReturnType<typeof resolveLanReachability>,
  ): LanJoinStatusDto => ({
    status: 'local-only',
    sessionId,
    joinCode: null,
    joinUrl: null,
    localUrl: null,
    lanIp: reach.usableIps[0]?.address ?? null,
    availableIps: reach.usableIps,
    port,
    expiresAt: null,
    ttlSecondsRemaining: null,
    lanReachable: reach.lanReachable,
    bindHost,
    unavailableReason: reach.unavailableReason,
  });

  const pruneExpired = (sessionId: string, currentMs: number): ActiveGrant | null => {
    const grant = activeBySession.get(sessionId);
    if (!grant) return null;
    if (grant.revokedAtMs !== null || currentMs >= grant.expiresAtMs) {
      activeBySession.delete(sessionId);
      deps.onLanModeChange?.({
        sessionId,
        status: 'local-only',
        lanIp: null,
        port: grant.port,
      });
      return null;
    }
    return grant;
  };

  return {
    listInterfaces,

    getStatus(sessionId, opts = {}) {
      const reach = getReachability();
      const port = validPort(opts.frontendPort, defaultPort) ?? defaultPort;
      const currentMs = now();
      const grant = pruneExpired(sessionId, currentMs);
      if (!grant) {
        return localOnlyDto(sessionId, port, reach);
      }
      const ttlSecondsRemaining = Math.max(0, Math.ceil((grant.expiresAtMs - currentMs) / 1000));
      return {
        status: 'lan-open',
        sessionId,
        joinCode: formatLanJoinCode(grant.code),
        joinUrl: buildLanJoinUrl(grant.lanIp, grant.port, grant.code, grant.protocol),
        localUrl: buildLocalJoinUrl(grant.port, grant.code, grant.protocol),
        lanIp: grant.lanIp,
        availableIps: reach.usableIps,
        port: grant.port,
        expiresAt: new Date(grant.expiresAtMs).toISOString(),
        ttlSecondsRemaining,
        lanReachable: reach.lanReachable,
        bindHost,
        unavailableReason: reach.unavailableReason,
      };
    },

    open(sessionId, opts) {
      const port = validPort(opts.frontendPort, defaultPort);
      if (port === null) {
        return { ok: false, error: 'INVALID_PORT' };
      }

      const reach = getReachability();
      if (!reach.lanReachable) {
        return {
          ok: false,
          error:
            reach.unavailableReason === 'NO_PRIVATE_LAN_IP'
              ? 'LAN_IP_UNAVAILABLE'
              : 'LAN_LISTENER_LOCAL_ONLY',
        };
      }
      const availableIps = reach.usableIps;
      let selectedIp: string | null = availableIps[0]?.address ?? null;
      if (opts.preferredIp !== undefined && opts.preferredIp !== null && opts.preferredIp.trim() !== '') {
        const candidate = opts.preferredIp.trim();
        if (!isPrivateRfc1918Ipv4(candidate)) {
          return { ok: false, error: 'INVALID_PREFERRED_IP' };
        }
        const match = availableIps.find((entry) => entry.address === candidate);
        if (!match) {
          return { ok: false, error: 'INVALID_PREFERRED_IP' };
        }
        selectedIp = match.address;
      }

      const protocol = normalizeProtocol(opts.frontendProtocol);
      if (trustedOriginSet && selectedIp) {
        const candidateOrigin = formatOrigin(protocol, selectedIp, port).toLowerCase();
        if (!trustedOriginSet.has(candidateOrigin)) {
          return { ok: false, error: 'LAN_ORIGIN_NOT_TRUSTED' };
        }
      }

      const currentMs = now();
      pruneStaleGrants(grantsByCode, currentMs);
      const prior = activeBySession.get(sessionId);
      if (prior && prior.revokedAtMs === null) {
        prior.revokedAtMs = currentMs;
      }

      const code = generateLanCode();
      const ttlMinutes = clampTtlMinutes(opts.ttlMinutes);
      const grant: ActiveGrant = {
        sessionId,
        code,
        canonicalJoinCode: opts.canonicalJoinCode.trim().toUpperCase(),
        lanIp: selectedIp,
        port,
        protocol,
        expiresAtMs: currentMs + ttlMinutes * 60_000,
        revokedAtMs: null,
      };

      activeBySession.set(sessionId, grant);
      grantsByCode.set(code, grant);
      deps.onLanModeChange?.({
        sessionId,
        status: 'lan-open',
        lanIp: selectedIp,
        port,
      });

      return {
        ok: true,
        status: {
          status: 'lan-open',
          sessionId,
          joinCode: formatLanJoinCode(grant.code),
          joinUrl: buildLanJoinUrl(grant.lanIp, grant.port, grant.code, grant.protocol),
          localUrl: buildLocalJoinUrl(grant.port, grant.code, grant.protocol),
          lanIp: grant.lanIp,
          availableIps,
          port: grant.port,
          expiresAt: new Date(grant.expiresAtMs).toISOString(),
          ttlSecondsRemaining: ttlMinutes * 60,
          lanReachable: reach.lanReachable,
          bindHost,
          unavailableReason: reach.unavailableReason,
        },
      };
    },

    close(sessionId, opts = {}) {
      const reach = getReachability();
      const port = validPort(opts.frontendPort, defaultPort) ?? defaultPort;
      const currentMs = now();
      const grant = activeBySession.get(sessionId);
      if (grant) {
        grant.revokedAtMs = currentMs;
        activeBySession.delete(sessionId);
      }
      deps.onLanModeChange?.({
        sessionId,
        status: 'local-only',
        lanIp: null,
        port,
      });
      return localOnlyDto(sessionId, port, reach);
    },

    resolveCode(rawCode) {
      const normalized = normalizeLanJoinCode(rawCode);
      if (!normalized) return { kind: 'unknown' };
      const grant = grantsByCode.get(normalized);
      if (!grant) return { kind: 'unknown' };
      if (grant.revokedAtMs !== null) {
        return { kind: 'revoked', sessionId: grant.sessionId };
      }
      if (now() >= grant.expiresAtMs) {
        if (activeBySession.get(grant.sessionId) === grant) {
          activeBySession.delete(grant.sessionId);
        }
        return { kind: 'expired', sessionId: grant.sessionId };
      }
      return {
        kind: 'active',
        sessionId: grant.sessionId,
        code: grant.code,
        canonicalJoinCode: grant.canonicalJoinCode,
      };
    },
  };
}
