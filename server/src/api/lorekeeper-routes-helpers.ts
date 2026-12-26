/**
 * Shared auth, bounded JSON parsing, status mapping, and visibility allowlists for Lorekeeper HTTP.
 * Location: server/src/api/lorekeeper-routes-helpers.ts
 */
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { LorekeeperPorts } from '../modules/lorekeeper/index.ts';
import { authDenyStatus } from './errors.ts';
import { readBoundedRequestText } from '../http/request-security.ts';

export type LorekeeperHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly lorekeeper?: LorekeeperPorts | null;
};

export type ActiveLorekeeperPorts = NonNullable<LorekeeperHttpDeps['lorekeeper']>;

function normalizeHostname(hostname: string): string {
  const raw = hostname.trim().toLowerCase();
  if (raw.startsWith('[') && raw.endsWith(']')) return raw.slice(1, -1);
  return raw;
}

function isLoopbackHost(hostname: string | null): boolean {
  if (!hostname) return false;
  const host = normalizeHostname(hostname);
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function soloLoopbackAllowed(headers: Headers): boolean {
  const hostRaw = headers.get('host');
  if (!hostRaw) return false;
  let hostUrl: URL;
  try {
    hostUrl = new URL(`http://${hostRaw.trim()}`);
  } catch {
    return false;
  }
  if (!isLoopbackHost(normalizeHostname(hostUrl.hostname))) return false;
  const origin = headers.get('origin');
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!isLoopbackHost(normalizeHostname(parsed.hostname))) return false;
    if (hostUrl.port && parsed.port && hostUrl.port !== parsed.port) return false;
    return true;
  } catch {
    return false;
  }
}

const MAX_LOREKEEPER_JSON_BYTES = 512 * 1024;

export async function resolveActor(
  deps: LorekeeperHttpDeps,
  headers: Headers,
  options: { readonly allowSameOriginRead: boolean; readonly body?: unknown },
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead: options.allowSameOriginRead,
    body: options.body,
  });
  if (remote.ok) return { ok: true, actor: remote.actor };
  if (
    deps.hostMode === 'solo' &&
    remote.code === 'AUTH_NOT_CONFIGURED' &&
    soloLoopbackAllowed(headers)
  ) {
    return { ok: true, actor: deps.identity.resolveSoloActor() };
  }
  return { ok: false, status: authDenyStatus(remote.code), error: remote.code };
}

export async function readJsonSafe(c: {
  req: {
    header: (name: string) => string | undefined;
    raw: { body: ReadableStream<Uint8Array> | null };
  };
}): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 }> {
  const bounded = await readBoundedRequestText(
    c.req,
    MAX_LOREKEEPER_JSON_BYTES,
    'payload-too-large',
  );
  if (!bounded.ok) {
    return { ok: false, status: bounded.status };
  }
  try {
    if (!bounded.text || bounded.text.trim().length === 0) return { ok: true, body: {} };
    return { ok: true, body: JSON.parse(bounded.text) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}

export function statusFor(error: string): number {
  if (error === 'missing-actor' || error === 'UNAUTHENTICATED') return 401;
  if (error === 'not-authorized' || error === 'ORIGIN_DENIED' || error === 'HOST_DENIED') {
    return 403;
  }
  if (error === 'not-found' || error === 'world-not-found' || error === 'missing-world') return 404;
  if (error === 'db-unavailable') return 503;
  return 400;
}

export const ARTICLE_VISIBILITY_ALLOWLIST = new Set([
  'party',
  'gm',
  'gm_only',
  'selected_players',
  'private',
  'public_candidate',
]);

export const BASIC_VISIBILITY_ALLOWLIST = new Set(['party', 'gm', 'gm_only', 'private']);

export const RELATIONSHIP_VISIBILITY_ALLOWLIST = new Set([
  'party',
  'gm',
  'gm_only',
  'selected_players',
  'private',
]);

export function normalizeBasicVisForStore(raw: string): 'party' | 'gm' | 'private' {
  return raw === 'gm_only' || raw === 'gm' ? 'gm' : raw === 'private' ? 'private' : 'party';
}

export function asRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

export function validateVisibleToUserIds(
  raw: unknown,
  activeMemberIds: ReadonlySet<string>,
): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    if (activeMemberIds.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export const LORE_RELATION_TYPES = [
  'ally',
  'rival',
  'member_of',
  'located_in',
  'owns',
  'secret_link',
  'parent_of',
  'child_of',
  'sibling_of',
  'spouse_of',
  'friend_of',
  'enemy_of',
  'ally_of',
  'leads',
  'reports_to',
  'belongs_to',
  'created_by',
  'owned_by',
  'involved_in',
  'supports',
  'opposes',
  'mentions',
] as const;
