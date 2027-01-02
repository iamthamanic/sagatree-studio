/**
 * Shared types, auth resolution, DTO projection, and status helpers for session HTTP routes.
 * Location: server/src/api/session-routes-helpers.ts
 */
import { z } from 'zod';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { PermissionsPorts } from '../modules/permissions/index.ts';
import { normalizeSagaRole } from '../modules/permissions/saga-roles.ts';
import {
  projectRuntimeSnapshotForRole,
  type SessionInfraPorts,
} from '../modules/session/index.ts';
import {
  DEFAULT_RULESET_KEY,
  OFFICIAL_RULESET_DISPLAY_NAMES,
} from '../modules/rulesets/kernel.ts';
import type { ProjectionRole } from '../projections/index.ts';
import type { SessionRecapGenerateUseCases } from '../application/session-recap/index.ts';
import type { SessionMediaTokenUseCases } from '../application/session-media-token/index.ts';
import type { LobbyReadyHub } from '../realtime/lobby-ready.ts';
import type { RealtimeSessionRooms, RuntimeStreamHub } from '../realtime/index.ts';
import { readBoundedRequestText } from '../http/request-security.ts';
import { authDenyStatus } from './errors.ts';

const MAX_SESSION_BODY_BYTES = 512 * 1024;

export const SESSION_JOIN_RATE_LIMIT_PER_MINUTE = 20;
export const SESSION_JOIN_RATE_WINDOW_SECONDS = 60;

export type SessionHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly ops?: import('../modules/ops/index.ts').OpsPorts | null;
  readonly sessionInfra?: SessionInfraPorts | null;
  /** Policy Service for defense-in-depth role projection on runtime routes (MP-A01 / #1352). */
  readonly permissions?: PermissionsPorts | null;
  /** Optional Look ownership checks for session Look PATCH (FE-HOST-12). */
  readonly look?: import('../modules/look/index.ts').LookProfilePorts | null;
  /** CUT-03 — clear temporary NPC controllers on session end. */
  readonly npcCreature?: import('../modules/npc-creature/index.ts').NpcCreaturePorts | null;
  /** MP-U04 (#1363) — role-projected character sheets for session playtable. */
  readonly character?: import('../modules/character/index.ts').CharacterPorts | null;
  /** CUT-05 — session outcome promote via saga-infra ports. */
  readonly sagaInfra?: import('../application/saga-infra/index.ts').SagaInfraPorts | null;
  /** CUT-14 — AI session-recap generate (optional until activation). */
  readonly sessionRecapGenerate?: SessionRecapGenerateUseCases | null;
  /** CUT-19 — LiveKit session media token. */
  readonly sessionMediaToken?: SessionMediaTokenUseCases | null;
  /** CUT-04b — ephemeral lobby ready fan-out (host realtime). */
  readonly lobbyReady?: LobbyReadyHub | null;
  /** MIG-021 / MP-A02 — authorized realtime session rooms for post-commit fan-out. */
  readonly realtime?: RealtimeSessionRooms | null;
  /** MP-A02 (#1355) — role-filtered runtime SSE stream hub. */
  readonly runtimeStream?: RuntimeStreamHub | null;
};

export function contentTypeIsJson(c: {
  req: { header: (name: string) => string | undefined };
}): boolean {
  const raw = c.req.header('content-type') ?? '';
  return raw.toLowerCase().includes('application/json');
}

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

function requestHostName(headers: Headers): string | null {
  const host = headers.get('host');
  if (!host) return null;
  try {
    return normalizeHostname(new URL(`http://${host}`).hostname);
  } catch {
    return null;
  }
}

function soloLoopbackAllowed(headers: Headers): boolean {
  if (!isLoopbackHost(requestHostName(headers))) return false;
  const origin = headers.get('origin');
  if (!origin) return true;
  try {
    return isLoopbackHost(normalizeHostname(new URL(origin).hostname));
  } catch {
    return false;
  }
}

export async function resolveSessionActor(
  deps: SessionHttpDeps,
  headers: Headers,
  allowSameOriginRead: boolean,
  body?: unknown,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead,
    body,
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
    readonly header: (name: string) => string | undefined;
    readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
  };
}): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 | 422 }> {
  const bounded = await readBoundedRequestText(
    c.req,
    MAX_SESSION_BODY_BYTES,
    'Request-Body überschreitet das Limit (512 KB).',
  );
  if (!bounded.ok) {
    return { ok: false, status: bounded.status };
  }
  try {
    if (!bounded.text || bounded.text.trim().length === 0) return { ok: true, body: {} };
    return { ok: true, body: JSON.parse(bounded.text) as unknown };
  } catch {
    return { ok: false, status: 422 };
  }
}

export function infraStatus(error: string): number {
  if (error === 'STALE_REVISION' || error === 'INVALID_REVISION') return 409;
  if (
    error === 'INVALID_COMMAND' ||
    error === 'INVALID_PAYLOAD' ||
    error === 'INVALID_OPERATION' ||
    error === 'INVALID_IDEMPOTENCY_KEY' ||
    error === 'RULESET_MISMATCH' ||
    error.startsWith('RULESET_MISMATCH:') ||
    error === 'UNSUPPORTED_RULESET' ||
    error === 'NO_DRIVE' ||
    error === 'CHARACTER_NOT_FOUND' ||
    error === 'NPC_NOT_FOUND' ||
    error === 'INVALID_RULESET_KEY' ||
    error.startsWith('INVALID_RULESET_KEY:') ||
    error === 'UNKNOWN_RULESET' ||
    error.startsWith('UNKNOWN_RULESET:') ||
    error === '22023' ||
    error.startsWith('22023:')
  ) {
    return 422;
  }
  if (
    error === 'UNAUTHENTICATED' ||
    error === 'FORBIDDEN' ||
    error === 'not-authorized' ||
    error.startsWith('42501') ||
    /forbidden|not[_-]?authorized/i.test(error)
  ) {
    return 403;
  }
  if (
    error === 'SESSION_NOT_FOUND' ||
    error === 'P0002' ||
    error.startsWith('P0002:') ||
    /not[_-]?found/i.test(error)
  ) {
    return 404;
  }
  if (error === 'store-unavailable' || error === 'DATABASE_BUSY') return 503;
  return 400;
}

export function asRecord(body: unknown): Record<string, unknown> {
  if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return {};
}

/** Strip GM-only fields from list/detail unless includeJoinCode (create/join). */
export function formatStructuredError(
  error: string,
): { readonly error: string; readonly message?: string } {
  for (const code of ['RULESET_MISMATCH', 'INVALID_RULESET_KEY', 'UNKNOWN_RULESET'] as const) {
    if (error === code) return { error: code };
    if (error.startsWith(`${code}:`)) {
      return { error: code, message: error.slice(code.length + 1) };
    }
  }
  return { error };
}

export function lookupOfficialRulesetDisplayName(rulesetKey: string): string | undefined {
  if (!Object.hasOwn(OFFICIAL_RULESET_DISPLAY_NAMES, rulesetKey)) return undefined;
  return OFFICIAL_RULESET_DISPLAY_NAMES[rulesetKey as keyof typeof OFFICIAL_RULESET_DISPLAY_NAMES];
}

export const CreatePlaySessionBodySchema = z.object({
  projectId: z.string().min(1),
  name: z.string().nullish(),
  rulesetKey: z.string().nullish(),
  ruleset_key: z.string().nullish(),
});
export type CreatePlaySessionBody = z.infer<typeof CreatePlaySessionBodySchema>;

export function publicSessionDto(
  raw: Record<string, unknown>,
  opts: { readonly includeJoinCode?: boolean } = {},
): Record<string, unknown> {
  const rulesetKey =
    typeof raw.rulesetKey === 'string' && raw.rulesetKey.trim() !== ''
      ? raw.rulesetKey.trim()
      : DEFAULT_RULESET_KEY;
  const fallbackDisplayName = lookupOfficialRulesetDisplayName(rulesetKey) ?? rulesetKey;
  const rulesetDisplayName =
    typeof raw.rulesetDisplayName === 'string' && raw.rulesetDisplayName.trim() !== ''
      ? raw.rulesetDisplayName.trim()
      : fallbackDisplayName;
  const dto: Record<string, unknown> = {
    sessionId: raw.sessionId,
    projectId: raw.projectId,
    publicId: raw.publicId,
    joinCode: opts.includeJoinCode === true ? (raw.joinCode ?? raw.code ?? null) : null,
    status: raw.status,
    rulesetKey,
    rulesetDisplayName,
    sessionNumber: raw.sessionNumber,
    name: raw.name,
    createdAt: raw.createdAt,
    startedAt: raw.startedAt,
    endedAt: raw.endedAt,
    gmUserId: typeof raw.gmUserId === 'string' ? raw.gmUserId : '',
  };
  if ('selfRole' in raw) {
    dto.selfRole = normalizeSagaRole(raw.selfRole);
  }
  if (typeof raw.isProjectGm === 'boolean') {
    dto.isProjectGm = raw.isProjectGm;
  }
  if (typeof raw.hasRuntimeMembership === 'boolean') {
    dto.hasRuntimeMembership = raw.hasRuntimeMembership;
  }
  if (Array.isArray(raw.players)) {
    dto.players = raw.players
      .filter(
        (entry): entry is Record<string, unknown> =>
          entry !== null && typeof entry === 'object' && !Array.isArray(entry),
      )
      .map((entry) => ({
        id:
          typeof entry.id === 'string'
            ? entry.id
            : `${String(raw.sessionId ?? '')}:${String(entry.userId ?? '')}`,
        sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : String(raw.sessionId ?? ''),
        userId: typeof entry.userId === 'string' ? entry.userId : '',
        characterId: typeof entry.characterId === 'string' ? entry.characterId : null,
        isOnline: entry.isOnline === true,
        joinedAt: typeof entry.joinedAt === 'string' ? entry.joinedAt : null,
      }))
      .filter((entry) => entry.userId.length > 0);
  }
  return dto;
}

export function parseLastEventIdRevision(raw: string | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function createSessionRouteProjectionHelpers(
  deps: SessionHttpDeps,
  infra: SessionInfraPorts,
) {
  function resolveRouteProjectionRole(
    actor: Actor,
    sessionId: string,
    projectId?: string,
  ): ProjectionRole {
    if (deps.permissions && projectId) {
      if (
        deps.permissions.authorize('session.gm', actor, {
          projectId,
          sessionId,
        }).allow
      ) {
        return 'gm';
      }
      return (
        deps.permissions.resolveProjectRole?.(actor, { projectId, sessionId }) ?? 'spectator'
      );
    }
    return 'spectator';
  }

  function projectRouteRuntimeSnapshot(
    actor: Actor,
    sessionId: string,
    snapshot: Record<string, unknown>,
    projectIdHint?: string,
  ): Record<string, unknown> {
    const projectId =
      projectIdHint ??
      (typeof snapshot.projectId === 'string' && snapshot.projectId.trim()
        ? snapshot.projectId.trim()
        : undefined);
    const role = resolveRouteProjectionRole(actor, sessionId, projectId);
    return projectRuntimeSnapshotForRole(snapshot, {
      actorId: actor.actorId,
      role,
    });
  }

  function hasActiveStreamMembership(
    actor: Actor,
    sessionId: string,
    projectId?: string,
  ): boolean {
    const member = infra.checkSessionMembership(actor, sessionId);
    if (!member.ok) return false;
    if (deps.permissions && projectId) {
      const canRead = deps.permissions.authorize('player.project.read', actor, {
        projectId,
        sessionId,
      }).allow;
      if (!canRead) return false;
    }
    return true;
  }

  return {
    resolveRouteProjectionRole,
    projectRouteRuntimeSnapshot,
    hasActiveStreamMembership,
  };
}
