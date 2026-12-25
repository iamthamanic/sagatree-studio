/**
 * Session product HTTP — FE-HOST-02 dual-path adapters over sessionInfra ports.
 * Location: server/src/api/session-routes.ts
 *
 * Actor from cookie session / solo AUTH_NOT_CONFIGURED loopback only.
 * MIG-020 transport canary on /snapshot + /commands stays separate.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { PermissionsPorts } from '../modules/permissions/index.ts';
import {
  projectRuntimeSnapshotForRole,
  sanitizeCharacterSheetForPlayer,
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
import {
  SESSION_RECAP_MAX_REQUEST_BYTES,
  checkSessionRecapBodySize,
} from '../modules/session/session-recap-generate.ts';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
} from '../modules/ai/index.ts';
import { authDenyStatus } from './errors.ts';

const SESSION_JOIN_RATE_LIMIT_PER_MINUTE = 20;
const SESSION_JOIN_RATE_WINDOW_SECONDS = 60;

export type SessionHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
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

function contentTypeIsJson(c: {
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

async function resolveSessionActor(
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

async function readJsonSafe(c: {
  req: { json: () => Promise<unknown>; text: () => Promise<string> };
}): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    const text = await c.req.text();
    if (!text || text.trim().length === 0) return { ok: true, body: {} };
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function infraStatus(error: string): number {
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

function asRecord(body: unknown): Record<string, unknown> {
  if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return {};
}

/** Strip GM-only fields from list/detail unless includeJoinCode (create/join). */
function formatStructuredError(error: string): { readonly error: string; readonly message?: string } {
  for (const code of ['RULESET_MISMATCH', 'INVALID_RULESET_KEY', 'UNKNOWN_RULESET'] as const) {
    if (error === code) return { error: code };
    if (error.startsWith(`${code}:`)) {
      return { error: code, message: error.slice(code.length + 1) };
    }
  }
  return { error };
}

function lookupOfficialRulesetDisplayName(rulesetKey: string): string | undefined {
  if (!Object.hasOwn(OFFICIAL_RULESET_DISPLAY_NAMES, rulesetKey)) return undefined;
  return OFFICIAL_RULESET_DISPLAY_NAMES[rulesetKey as keyof typeof OFFICIAL_RULESET_DISPLAY_NAMES];
}

const CreatePlaySessionBodySchema = z.object({
  projectId: z.string().min(1),
  name: z.string().nullish(),
  rulesetKey: z.string().nullish(),
  ruleset_key: z.string().nullish(),
});
type CreatePlaySessionBody = z.infer<typeof CreatePlaySessionBodySchema>;

function publicSessionDto(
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
  if (Array.isArray(raw.players)) {
    dto.players = raw.players
      .filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry))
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

/**
 * Mount product session lifecycle / runtime / invite routes for browser cutover.
 */
export function mountSessionHttpRoutes(app: Hono, deps: SessionHttpDeps): void {
  if (!deps.sessionInfra) return;
  const infra = deps.sessionInfra;
  const joinRateStore = createAibertoRateLimitStore();

  app.get('/api/v1/sessions', async (c) => {
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const listed = infra.listAccessiblePlaySessions(actorResult.actor.actorId);
    if (!listed.ok) {
      return c.json({ error: listed.error }, infraStatus(listed.error));
    }
    return c.json(
      {
        sessions: listed.value.map((row) =>
          publicSessionDto(row as Record<string, unknown>, { includeJoinCode: false }),
        ),
      },
      200,
    );
  });

  app.post('/api/v1/sessions', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const parsedBody = CreatePlaySessionBodySchema.safeParse(parsed.body);
    if (!parsedBody.success) {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const data: CreatePlaySessionBody = parsedBody.data;
    const projectId = data.projectId;
    const name = typeof data.name === 'string' ? data.name : null;
    const rulesetKey = data.rulesetKey ?? data.ruleset_key ?? null;
    const created = infra.createPlaySession(
      actorResult.actor.actorId,
      projectId,
      name,
      rulesetKey,
    );
    if (!created.ok) {
      return c.json(formatStructuredError(created.error), infraStatus(created.error));
    }
    return c.json(
      {
        session: publicSessionDto(
          { ...created.value, gmUserId: actorResult.actor.actorId },
          { includeJoinCode: true },
        ),
      },
      201,
    );
  });

  app.get('/api/v1/sessions/:sessionId', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const got = infra.getPlaySession(actorResult.actor, sessionId);
    if (!got.ok) {
      return c.json({ error: got.error }, infraStatus(got.error));
    }
    return c.json(
      {
        session: publicSessionDto(got.value as Record<string, unknown>, {
          includeJoinCode: false,
        }),
      },
      200,
    );
  });

  app.post('/api/v1/sessions/join', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const limited = consumeAibertoAskRateLimit(
      joinRateStore,
      `session-join:${actorResult.actor.actorId}`,
      SESSION_JOIN_RATE_LIMIT_PER_MINUTE,
      SESSION_JOIN_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return c.json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }
    const code = typeof body.code === 'string' ? body.code : '';
    const rawCharacterId = body.characterId;
    if (rawCharacterId !== undefined && rawCharacterId !== null && typeof rawCharacterId !== 'string') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const characterId =
      typeof rawCharacterId === 'string' && rawCharacterId.trim() !== ''
        ? rawCharacterId.trim()
        : null;
    if (!code.trim()) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const joined = infra.joinSessionByCode(actorResult.actor.actorId, code, characterId);
    if (!joined.ok) {
      return c.json(formatStructuredError(joined.error), infraStatus(joined.error));
    }
    return c.json(
      {
        session: publicSessionDto(joined.value as Record<string, unknown>, {
          includeJoinCode: true,
        }),
      },
      200,
    );
  });

  app.post('/api/v1/sessions/:sessionId/status', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const status = typeof body.status === 'string' ? body.status : '';
    if (!status) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const updated = infra.setSessionStatus(actorResult.actor.actorId, sessionId, status);
    if (!updated.ok) {
      return c.json({ error: updated.error }, infraStatus(updated.error));
    }
    return c.json(
      {
        session: publicSessionDto(updated.value as Record<string, unknown>, {
          includeJoinCode: false,
        }),
      },
      200,
    );
  });

  app.patch('/api/v1/sessions/:sessionId/look', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!('lookProfileId' in body) && !('look_profile_id' in body)) {
      return c.json({ error: '22023' }, 422);
    }
    const raw =
      'lookProfileId' in body ? body.lookProfileId : body.look_profile_id;
    if (raw !== null && raw !== undefined && typeof raw !== 'string') {
      return c.json({ error: '22023' }, 422);
    }
    const lookProfileId =
      raw === null || raw === undefined ? null : String(raw).trim() || null;
    if (lookProfileId && deps.look) {
      const owned = deps.look.getProfileById(actorResult.actor, lookProfileId);
      if (!owned.ok) {
        return c.json({ error: owned.error }, infraStatus(owned.error));
      }
      if (!owned.value) {
        return c.json({ error: '42501' }, 403);
      }
      if (owned.value.status !== 'active') {
        return c.json({ error: '42501' }, 403);
      }
    } else if (lookProfileId && !deps.look) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const updated = infra.setSessionLookProfile(
      actorResult.actor,
      sessionId,
      lookProfileId,
    );
    if (!updated.ok) {
      return c.json({ error: updated.error }, infraStatus(updated.error));
    }
    const value = updated.value as Record<string, unknown>;
    const lookRulesetKey =
      typeof value.rulesetKey === 'string' && value.rulesetKey.trim() !== ''
        ? value.rulesetKey.trim()
        : DEFAULT_RULESET_KEY;
    const lookRulesetDisplayName =
      typeof value.rulesetDisplayName === 'string' && value.rulesetDisplayName.trim() !== ''
        ? value.rulesetDisplayName.trim()
        : lookupOfficialRulesetDisplayName(lookRulesetKey) ?? lookRulesetKey;
    return c.json(
      {
        session: {
          id:
            typeof value.sessionId === 'string'
              ? value.sessionId
              : typeof value.id === 'string'
                ? value.id
                : sessionId,
          projectId:
            typeof value.projectId === 'string'
              ? value.projectId
              : typeof value.project_id === 'string'
                ? value.project_id
                : '',
          lookProfileId:
            typeof value.lookProfileId === 'string'
              ? value.lookProfileId
              : value.lookProfileId === null
                ? null
                : lookProfileId,
          publicId: typeof value.publicId === 'string' ? value.publicId : '',
          status: typeof value.status === 'string' ? value.status : '',
          sessionNumber:
            typeof value.sessionNumber === 'number' ? value.sessionNumber : null,
          name: typeof value.name === 'string' ? value.name : null,
          rulesetKey: lookRulesetKey,
          rulesetDisplayName: lookRulesetDisplayName,
        },
      },
      200,
    );
  });

  /**
   * CUT-04 — GM deletes play session (cascade dependents).
   * NPC instance session_id detach via owning npc-creature port first.
   */
  app.delete('/api/v1/sessions/:sessionId', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!infra?.deletePlaySession) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    if (deps.npcCreature?.detachInstancesFromSession) {
      const detached = deps.npcCreature.detachInstancesFromSession(
        actorResult.actor,
        sessionId,
      );
      if (!detached.ok) {
        const err = detached.error;
        // Missing session here is OK — deletePlaySession returns P0002 next.
        if (err !== 'P0001:session not found') {
          const status =
            err === 'P0001:only gm may detach session instances' ||
            err === 'P0001:actor is not an active project member'
              ? 403
              : err === 'P0001:not authenticated' || err === 'missing-actor'
                ? 401
                : 400;
          return c.json({ error: err }, status);
        }
      }
    }
    const deleted = infra.deletePlaySession(actorResult.actor, sessionId);
    if (!deleted.ok) {
      return c.json({ error: deleted.error }, infraStatus(deleted.error));
    }
    return c.json({ ok: true, sessionId: deleted.value.sessionId }, 200);
  });

  app.post('/api/v1/sessions/:sessionId/leave', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const left = infra.leavePlaySession(actorResult.actor.actorId, sessionId);
    if (!left.ok) {
      return c.json({ error: left.error }, infraStatus(left.error));
    }
    deps.runtimeStream?.revokeActor(sessionId, actorResult.actor.actorId);
    deps.realtime?.leave(actorResult.actor, sessionId);
    return c.json(left.value, 200);
  });

  /**
   * CUT-04b — subscribe to ephemeral lobby ready (SSE). Membership via getPlaySession.
   * Client-claimed userId is never trusted; events stamp the publishing actor.
   */
  app.get('/api/v1/sessions/:sessionId/lobby/ready/stream', async (c) => {
    if (!deps.lobbyReady) {
      return c.json({ error: 'lobby-ready-unavailable' }, 503);
    }
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const access = infra.getPlaySession(actorResult.actor.actorId, sessionId);
    if (!access.ok) {
      return c.json({ error: access.error }, infraStatus(access.error));
    }

    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const write = (chunk: string) => {
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            /* closed */
          }
        };
        write(': connected\n\n');
        // Replay current readiness so late joiners see peers already ready.
        for (const event of deps.lobbyReady!.snapshot(sessionId)) {
          write(
            `data: ${JSON.stringify({
              type: 'ready',
              userId: event.userId,
              ready: event.ready,
            })}\n\n`,
          );
        }
        unsubscribe = deps.lobbyReady!.subscribe(sessionId, (event) => {
          write(
            `data: ${JSON.stringify({
              type: 'ready',
              userId: event.userId,
              ready: event.ready,
            })}\n\n`,
          );
        });
        ping = setInterval(() => write(': ping\n\n'), 15_000);
        const abort = () => {
          if (ping) clearInterval(ping);
          ping = null;
          unsubscribe?.();
          unsubscribe = null;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };
        c.req.raw.signal.addEventListener('abort', abort, { once: true });
      },
      cancel() {
        if (ping) clearInterval(ping);
        ping = null;
        unsubscribe?.();
        unsubscribe = null;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  });

  /**
   * CUT-04b — publish lobby ready. Actor identity stamped server-side (ignore body.userId).
   */
  app.post('/api/v1/sessions/:sessionId/lobby/ready', async (c) => {
    if (!deps.lobbyReady) {
      return c.json({ error: 'lobby-ready-unavailable' }, 503);
    }
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const access = infra.getPlaySession(actorResult.actor.actorId, sessionId);
    if (!access.ok) {
      return c.json({ error: access.error }, infraStatus(access.error));
    }
    if (!('ready' in body) || typeof body.ready !== 'boolean') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const event = deps.lobbyReady.publish(
      sessionId,
      actorResult.actor.actorId,
      body.ready === true,
    );
    return c.json({ ok: true, userId: event.userId, ready: event.ready }, 200);
  });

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

  function parseLastEventIdRevision(raw: string | undefined): number | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  /**
   * MP-A02 (#1355) — Role-filtered SSE stream for SessionRuntimeState.
   * Better-Auth cookie auth, fail-closed membership & PolicyService role projection,
   * Last-Event-ID revision resync via listEventsSince, immediate disconnect on revoke.
   */
  app.get('/api/v1/sessions/:sessionId/runtime/stream', async (c) => {
    if (!deps.runtimeStream || !deps.realtime) {
      return c.json({ error: 'runtime-stream-unavailable' }, 503);
    }
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const actor = actorResult.actor;

    const snap = infra.getSessionRuntimeSnapshot(actor, sessionId);
    if (!snap.ok) {
      return c.json({ error: snap.error }, infraStatus(snap.error));
    }
    const projectId =
      typeof snap.value.projectId === 'string' && snap.value.projectId.trim()
        ? snap.value.projectId.trim()
        : undefined;
    if (
      deps.permissions &&
      projectId &&
      !deps.permissions.authorize('player.project.read', actor, { projectId, sessionId }).allow
    ) {
      return c.json({ error: 'FORBIDDEN' }, 403);
    }

    const lastEventId = parseLastEventIdRevision(
      c.req.header('last-event-id') ?? c.req.query('lastEventId'),
    );
    let missedEvents: readonly {
      readonly revision: number;
      readonly eventSequence: number;
      readonly actorUserId: string;
      readonly kind: string;
      readonly payload: Record<string, unknown>;
    }[] = [];
    if (lastEventId !== null) {
      const since = infra.listSessionRuntimeEventsSince(actor, sessionId, lastEventId);
      if (!since.ok) {
        return c.json({ error: since.error }, infraStatus(since.error));
      }
      missedEvents = since.value.events;
    }

    const joined = deps.realtime.join(actor, { sessionId });
    if (!joined.ok) {
      return c.json({ error: joined.error }, infraStatus(joined.error));
    }

    const projectedInitialSnapshot = projectRouteRuntimeSnapshot(
      actor,
      sessionId,
      snap.value,
      projectId,
    );
    const tipRevision =
      typeof projectedInitialSnapshot.revision === 'number'
        ? projectedInitialSnapshot.revision
        : 0;

    const runtimeStream = deps.runtimeStream;
    const realtime = deps.realtime;
    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;
    let closed = false;
    let onAbort: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let initialized = false;
        let lastSentRevision = -1;
        const buffered: Array<import('../realtime/index.ts').RuntimeStreamDelivery> = [];

        const closeStream = () => {
          if (closed) return;
          closed = true;
          c.req.raw.signal.removeEventListener('abort', closeStream);
          if (ping) clearInterval(ping);
          ping = null;
          unsubscribe?.();
          unsubscribe = null;
          if (runtimeStream.actorSubscriberCount(sessionId, actor.actorId) === 0) {
            realtime.leave(actor, sessionId);
          }
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };

        const write = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closeStream();
          }
        };

        const emitDelivery = (
          delivery: import('../realtime/index.ts').RuntimeStreamDelivery,
        ) => {
          if (closed) return;
          if (delivery.revision <= lastSentRevision) return;
          if (!hasActiveStreamMembership(actor, sessionId, projectId)) {
            closeStream();
            return;
          }
          const role = resolveRouteProjectionRole(actor, sessionId, projectId);
          const projectedPayload = projectRuntimeSnapshotForRole(delivery.payload, {
            actorId: actor.actorId,
            role,
          });
          const projectedSnapshot = projectRuntimeSnapshotForRole(
            {
              ...delivery.snapshot,
              ...(projectId ? { projectId } : {}),
            },
            {
              actorId: actor.actorId,
              role,
            },
          );
          lastSentRevision = delivery.revision;
          write(
            `id: ${delivery.revision}\ndata: ${JSON.stringify({
              type: 'event',
              sessionId,
              revision: delivery.revision,
              kind: delivery.kind,
              actorUserId: delivery.actorUserId,
              payload: projectedPayload,
              snapshot: projectedSnapshot,
            })}\n\n`,
          );
        };

        // Subscribe before initial replay so no commit between snapshot & subscribe is missed.
        unsubscribe = runtimeStream.subscribe(sessionId, {
          actorId: actor.actorId,
          onDelivery(delivery) {
            if (!initialized) {
              buffered.push(delivery);
              return;
            }
            emitDelivery(delivery);
          },
          onRevoked() {
            closeStream();
          },
        });

        write(': connected\n\n');

        if (lastEventId !== null) {
          if (missedEvents.length > 0) {
            for (let i = 0; i < missedEvents.length; i += 1) {
              const ev = missedEvents[i];
              const isLast = i === missedEvents.length - 1;
              const projectedPayload = projectRouteRuntimeSnapshot(
                actor,
                sessionId,
                ev.payload,
                projectId,
              );
              lastSentRevision = Math.max(lastSentRevision, ev.revision);
              write(
                `id: ${ev.revision}\ndata: ${JSON.stringify({
                  type: 'event',
                  sessionId,
                  revision: ev.revision,
                  kind: ev.kind,
                  actorUserId: ev.actorUserId,
                  payload: projectedPayload,
                  ...(isLast ? { snapshot: projectedInitialSnapshot } : {}),
                })}\n\n`,
              );
            }
          } else if (tipRevision !== lastEventId) {
            // Covers both tipRevision > lastEventId (pruned/jumped) and lastEventId > tipRevision (stale cursor / reset).
            lastSentRevision = tipRevision;
            write(
              `id: ${tipRevision}\ndata: ${JSON.stringify({
                type: 'snapshot',
                sessionId,
                revision: tipRevision,
                snapshot: projectedInitialSnapshot,
              })}\n\n`,
            );
          } else {
            lastSentRevision = tipRevision;
          }
        } else {
          lastSentRevision = tipRevision;
          write(
            `id: ${tipRevision}\ndata: ${JSON.stringify({
              type: 'snapshot',
              sessionId,
              revision: tipRevision,
              snapshot: projectedInitialSnapshot,
            })}\n\n`,
          );
        }

        initialized = true;
        for (const delivery of buffered) {
          emitDelivery(delivery);
        }
        buffered.length = 0;

        ping = setInterval(() => {
          try {
            if (!hasActiveStreamMembership(actor, sessionId, projectId)) {
              closeStream();
              return;
            }
            write(': ping\n\n');
          } catch {
            closeStream();
          }
        }, 15_000);
        ping.unref?.();

        onAbort = closeStream;
        c.req.raw.signal.addEventListener('abort', closeStream, { once: true });
      },
      cancel() {
        if (closed) return;
        closed = true;
        if (onAbort) {
          c.req.raw.signal.removeEventListener('abort', onAbort);
          onAbort = null;
        }
        if (ping) clearInterval(ping);
        ping = null;
        unsubscribe?.();
        unsubscribe = null;
        if (runtimeStream.actorSubscriberCount(sessionId, actor.actorId) === 0) {
          realtime.leave(actor, sessionId);
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  app.get('/api/v1/sessions/:sessionId/runtime', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const snap = infra.getSessionRuntimeSnapshot(actorResult.actor, sessionId);
    if (!snap.ok) {
      return c.json({ error: snap.error }, infraStatus(snap.error));
    }
    return c.json(
      projectRouteRuntimeSnapshot(actorResult.actor, sessionId, snap.value),
      200,
    );
  });

  /**
   * MP-U04 (#1363) — Role-projected in-game character sheets for Playtable.
   * - Spectator: 200 `{ role: 'spectator', sheets: [] }` (never receives PC sheets or notes).
   * - Player: ONLY own assigned session PC, recursively stripped of GM-only secret keys.
   * - GM: all session PCs (optional `?characterId=` filter) WITH session `gmNotes`.
   */
  app.get('/api/v1/sessions/:sessionId/character-sheets', async (c) => {
    c.header('Cache-Control', 'no-store');
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const snap = infra.getSessionRuntimeSnapshot(actorResult.actor, sessionId);
    if (!snap.ok) {
      return c.json({ error: snap.error }, infraStatus(snap.error));
    }
    const rawSnap = snap.value;
    const projectId =
      typeof rawSnap.projectId === 'string' && rawSnap.projectId.trim()
        ? rawSnap.projectId.trim()
        : undefined;
    const role = resolveRouteProjectionRole(actorResult.actor, sessionId, projectId);
    if (role === 'spectator') {
      return c.json({ role: 'spectator', sheets: [] }, 200);
    }
    if (!deps.character?.getCharactersByIds) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const roster = Array.isArray(rawSnap.roster)
      ? (rawSnap.roster as Array<{ userId?: unknown; characterId?: unknown }>)
      : [];
    const requestedCharId = c.req.query('characterId')?.trim() || null;

    const actorIdSet = new Set([
      actorResult.actor.actorId,
      ...(actorResult.actor.linkedSoloActorIds ?? []),
    ]);

    if (role === 'player') {
      const ownEntry = roster.find(
        (r) =>
          typeof r.userId === 'string' &&
          actorIdSet.has(r.userId) &&
          typeof r.characterId === 'string' &&
          r.characterId.trim().length > 0,
      );
      const assignedCharId = ownEntry && typeof ownEntry.characterId === 'string'
        ? ownEntry.characterId.trim()
        : null;
      // Non-GM session member without an assigned PC is a spectator (no character sheets).
      if (!assignedCharId) {
        if (requestedCharId) {
          return c.json({ error: 'FORBIDDEN' }, 403);
        }
        return c.json({ role: 'spectator', sheets: [] }, 200);
      }
      if (requestedCharId && requestedCharId !== assignedCharId) {
        return c.json({ error: 'FORBIDDEN' }, 403);
      }
      const loaded = deps.character.getCharactersByIds([assignedCharId]);
      if (!loaded.ok) return c.json({ error: loaded.error }, 503);
      const gameplay = asRecord(rawSnap.gameplay);
      const shared = asRecord(gameplay.shared);
      const resMap = asRecord(shared.resourcesByCharacter);
      const driveMap = asRecord(shared.driveByCharacter);
      const sheets = loaded.value.map((rec) => {
        const res = Object.hasOwn(resMap, rec.id) ? asRecord(resMap[rec.id]) : {};
        const liveDrive = Object.hasOwn(driveMap, rec.id) ? driveMap[rec.id] : res.drive;
        return {
          id: rec.id,
          publicId: rec.publicId,
          name: rec.name,
          description: rec.description,
          level: rec.level,
          sheetStatus: rec.sheetStatus,
          sheet: sanitizeCharacterSheetForPlayer(rec.sheet),
          resources: {
            tempHp: typeof res.tempHp === 'number' && Number.isFinite(res.tempHp) ? Math.max(0, Math.min(999, Math.floor(res.tempHp))) : 0,
            drive: typeof liveDrive === 'number' && Number.isFinite(liveDrive) ? Math.max(0, Math.min(5, Math.floor(liveDrive))) : null,
            driveMax: typeof res.driveMax === 'number' && Number.isFinite(res.driveMax) ? Math.max(1, Math.min(5, Math.floor(res.driveMax))) : 3,
            lastRest: typeof res.lastRest === 'string' ? res.lastRest : null,
          },
        };
      });
      return c.json({ role: 'player', sheets }, 200);
    }

    // GM role: all PCs in session roster (or filtered to a single session PC).
    const sessionCharIds = [
      ...new Set(
        roster
          .map((r) => (typeof r.characterId === 'string' ? r.characterId.trim() : ''))
          .filter(Boolean),
      ),
    ];
    if (requestedCharId && !sessionCharIds.includes(requestedCharId)) {
      return c.json({ error: 'NOT_FOUND' }, 404);
    }
    const targetIds = requestedCharId ? [requestedCharId] : sessionCharIds;
    const loaded = deps.character.getCharactersByIds(targetIds);
    if (!loaded.ok) return c.json({ error: loaded.error }, 503);
    if (requestedCharId && loaded.value.length === 0) {
      return c.json({ error: 'NOT_FOUND' }, 404);
    }
    const gameplay = asRecord(rawSnap.gameplay);
    const shared = asRecord(gameplay.shared);
    const notesMap = asRecord(shared.gmNotesByCharacter);
    const resMap = asRecord(shared.resourcesByCharacter);
    const driveMap = asRecord(shared.driveByCharacter);
    const sheets = loaded.value.map((rec) => {
      const res = Object.hasOwn(resMap, rec.id) ? asRecord(resMap[rec.id]) : {};
      const liveDrive = Object.hasOwn(driveMap, rec.id) ? driveMap[rec.id] : res.drive;
      const sessionNote = Object.hasOwn(notesMap, rec.id) && typeof notesMap[rec.id] === 'string'
        ? notesMap[rec.id]
        : '';
      return {
        id: rec.id,
        publicId: rec.publicId,
        name: rec.name,
        description: rec.description,
        level: rec.level,
        sheetStatus: rec.sheetStatus,
        sheet: rec.sheet,
        gmNotes: sessionNote,
        resources: {
          tempHp: typeof res.tempHp === 'number' && Number.isFinite(res.tempHp) ? Math.max(0, Math.min(999, Math.floor(res.tempHp))) : 0,
          drive: typeof liveDrive === 'number' && Number.isFinite(liveDrive) ? Math.max(0, Math.min(5, Math.floor(liveDrive))) : null,
          driveMax: typeof res.driveMax === 'number' && Number.isFinite(res.driveMax) ? Math.max(1, Math.min(5, Math.floor(res.driveMax))) : 3,
          lastRest: typeof res.lastRest === 'string' ? res.lastRest : null,
        },
      };
    });
    return c.json({ role: 'gm', sheets }, 200);
  });

  app.post('/api/v1/sessions/:sessionId/runtime/commands', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const expectedRevision =
      typeof body.expectedRevision === 'number' ? body.expectedRevision : Number.NaN;
    const kind = typeof body.kind === 'string' ? body.kind : '';
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim()
        : `fe-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const payload =
      body.payload !== null && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {};
    if (!Number.isFinite(expectedRevision) || !kind) {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    try {
      const applied = infra.applySessionRuntimeCommand(actorResult.actor, {
        sessionId,
        expectedRevision,
        idempotencyKey,
        op: { kind, payload },
      });
      if (!applied.ok) {
        return c.json({ error: applied.error }, infraStatus(applied.error));
      }
      const rawSnapshot = applied.value.snapshot;
      const projectIdHint =
        typeof applied.value.projectId === 'string' ? applied.value.projectId : undefined;
      const out =
        rawSnapshot && typeof rawSnapshot === 'object' && !Array.isArray(rawSnapshot)
          ? projectRouteRuntimeSnapshot(
              actorResult.actor,
              sessionId,
              rawSnapshot as Record<string, unknown>,
              projectIdHint,
            )
          : applied.value;
      return c.json(out, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'INVALID_OPERATION';
      return c.json({ error: message }, infraStatus(message));
    }
  });

  app.post('/api/v1/sessions/:sessionId/runtime/presence', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const expectedRevision =
      typeof body.expectedRevision === 'number' ? body.expectedRevision : 0;
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim()
        : `presence-${Date.now()}`;
    const isOnline = body.isOnline === true;
    const applied = infra.setSessionPlayerPresence(
      actorResult.actor,
      sessionId,
      expectedRevision,
      idempotencyKey,
      { isOnline },
    );
    if (!applied.ok) {
      return c.json({ error: applied.error }, infraStatus(applied.error));
    }
    const rawSnapshot = applied.value.snapshot;
    const projectIdHint =
      typeof applied.value.projectId === 'string' ? applied.value.projectId : undefined;
    const out =
      rawSnapshot && typeof rawSnapshot === 'object' && !Array.isArray(rawSnapshot)
        ? projectRouteRuntimeSnapshot(
            actorResult.actor,
            sessionId,
            rawSnapshot as Record<string, unknown>,
            projectIdHint,
          )
        : applied.value;
    return c.json(out, 200);
  });

  app.post('/api/v1/sessions/:sessionId/invites', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const created = infra.createSessionInvite(actorResult.actor.actorId, sessionId);
    if (!created.ok) {
      return c.json({ error: created.error }, infraStatus(created.error));
    }
    return c.json({ invite: created.value }, 201);
  });

  app.post('/api/v1/sessions/invites/resolve', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const limited = consumeAibertoAskRateLimit(
      joinRateStore,
      `session-invite-resolve:${actorResult.actor.actorId}`,
      SESSION_JOIN_RATE_LIMIT_PER_MINUTE,
      SESSION_JOIN_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return c.json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }
    const token = typeof body.token === 'string' ? body.token : '';
    if (!token.trim()) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const resolved = infra.resolveSessionInvite(actorResult.actor.actorId, token);
    if (!resolved.ok) {
      return c.json({ error: resolved.error }, infraStatus(resolved.error));
    }
    return c.json({ invite: resolved.value }, 200);
  });

  app.post('/api/v1/sessions/invites/revoke', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const limited = consumeAibertoAskRateLimit(
      joinRateStore,
      `session-invite-revoke:${actorResult.actor.actorId}`,
      SESSION_JOIN_RATE_LIMIT_PER_MINUTE,
      SESSION_JOIN_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return c.json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }
    const token = typeof body.token === 'string' ? body.token : '';
    if (!token.trim()) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const revoked = infra.revokeSessionInvite(actorResult.actor.actorId, token);
    if (!revoked.ok) {
      return c.json({ error: revoked.error }, infraStatus(revoked.error));
    }
    return c.json(revoked.value, 200);
  });

  app.get('/api/v1/sessions/:sessionId/recap', async (c) => {
    const sessionId = c.req.param('sessionId');
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const recap = infra.getSessionRecap(actorResult.actor.actorId, sessionId);
    if (!recap.ok) {
      return c.json({ error: recap.error }, infraStatus(recap.error));
    }
    return c.json({ recap: recap.value }, 200);
  });

  /** FE-HOST-14: manual recap save (no Edge AI required). */
  app.put('/api/v1/sessions/:sessionId/recap', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const summaryText =
      typeof body.summaryText === 'string'
        ? body.summaryText
        : typeof body.summary_text === 'string'
          ? body.summary_text
          : '';
    const statusRaw =
      typeof body.status === 'string'
        ? body.status
        : typeof body.summaryStatus === 'string'
          ? body.summaryStatus
          : 'draft';
    const status = statusRaw === 'approved' ? 'approved' : 'draft';
    const saved = infra.saveSessionRecapSummary(
      actorResult.actor,
      sessionId,
      summaryText,
      status,
    );
    if (!saved.ok) {
      return c.json({ error: saved.error }, infraStatus(saved.error));
    }
    return c.json({ recap: saved.value }, 200);
  });

  // CUT-19: LiveKit media token (Edge `session-media-token` parity).
  if (deps.sessionMediaToken?.publicActivationAuthorized) {
    app.post('/api/v1/sessions/:sessionId/media-token', async (c) => {
      const uc = deps.sessionMediaToken;
      if (!uc) {
        return c.json(
          {
            ok: false,
            degraded: true,
            reason: 'media_service_unavailable',
            message:
              'Media-Token ist vorübergehend nicht verfügbar. Bitte versuche es später erneut.',
          },
          503,
        );
      }
      if (!contentTypeIsJson(c)) {
        return c.json(
          {
            ok: false,
            degraded: true,
            reason: 'bad_request',
            message: 'Content-Type application/json erforderlich.',
          },
          415,
        );
      }
      let body: unknown = {};
      try {
        const text = await c.req.text();
        if (text && text.trim().length > 0) {
          body = JSON.parse(text) as unknown;
        }
      } catch {
        return c.json(
          {
            ok: false,
            degraded: true,
            reason: 'bad_request',
            message: 'Ungültiger JSON-Body.',
          },
          400,
        );
      }
      const pathSessionId = c.req.param('sessionId');
      const bodyRecord =
        typeof body === 'object' && body !== null && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : {};
      const requestBody = { ...bodyRecord, sessionId: pathSessionId };
      const actorResult = await resolveSessionActor(
        deps,
        c.req.raw.headers,
        false,
        requestBody,
      );
      if (!actorResult.ok) {
        return c.json(
          {
            ok: false,
            degraded: true,
            reason: 'unauthorized',
            message: 'Nicht angemeldet.',
            code: actorResult.error,
          },
          actorResult.status,
        );
      }
      const result = await uc.issue(actorResult.actor, {
        method: 'POST',
        body: requestBody,
        pathSessionId,
        clientRole: bodyRecord.role,
        clientCapabilities: bodyRecord.capabilities,
        clientRoom: bodyRecord.room,
      });
      if (result.ok) {
        return c.json(
          {
            ok: true,
            token: result.token,
            url: result.url,
            roomId: result.roomId,
            expiresAt: result.expiresAt,
            ttlSeconds: result.ttlSeconds,
            grant: result.grant,
          },
          200,
        );
      }
      return c.json(
        {
          ok: false,
          degraded: true,
          reason: result.reason,
          message: result.message,
          ...(result.methodNotAllowed ? { methodNotAllowed: true } : {}),
        },
        result.httpStatus,
      );
    });
  }

  // CUT-14: AI generate draft (Edge `session-recap` parity). Path param wins over body.
  if (deps.sessionRecapGenerate?.publicActivationAuthorized) {
    app.post('/api/v1/sessions/:sessionId/recap/generate', async (c) => {
      const generate = deps.sessionRecapGenerate;
      if (!generate) {
        return c.json(
          {
            status: 'error',
            message:
              'Session-Recap ist vorübergehend nicht verfügbar. Bitte versuche es später erneut.',
          },
          503,
        );
      }
      if (!contentTypeIsJson(c)) {
        return c.json(
          { status: 'error', message: 'Content-Type application/json erforderlich.' },
          415,
        );
      }
      const pathSessionId = c.req.param('sessionId');
      const contentLengthHeader = c.req.header('content-length') ?? null;
      const headerSize = checkSessionRecapBodySize(contentLengthHeader);
      if (!headerSize.ok) {
        return c.json(
          { status: 'error', message: headerSize.message },
          headerSize.status,
        );
      }

      let rawText = '';
      try {
        const stream = c.req.raw.body;
        if (!stream) {
          rawText = '';
        } else {
          const reader = stream.getReader();
          const chunks: Uint8Array[] = [];
          let total = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              total += value.byteLength;
              if (total > SESSION_RECAP_MAX_REQUEST_BYTES) {
                await reader.cancel().catch(() => undefined);
                return c.json(
                  { status: 'error', message: 'Request body too large' },
                  413,
                );
              }
              chunks.push(value);
            }
          }
          rawText = Buffer.concat(chunks.map((u) => Buffer.from(u))).toString('utf8');
        }
      } catch {
        return c.json({ status: 'error', message: 'Ungültiger Request-Body.' }, 400);
      }
      const rawBodyUtf8Bytes = Buffer.byteLength(rawText, 'utf8');
      const decodedSize = checkSessionRecapBodySize(null, rawBodyUtf8Bytes);
      if (!decodedSize.ok) {
        return c.json(
          { status: 'error', message: decodedSize.message },
          decodedSize.status,
        );
      }
      let body: unknown = {};
      if (rawText.trim().length > 0) {
        try {
          body = JSON.parse(rawText) as unknown;
        } catch {
          return c.json({ status: 'error', message: 'Ungültiger Request-Body.' }, 400);
        }
      }
      // Path sessionId is authoritative — reject mismatched body.sessionId.
      const bodyRecord =
        typeof body === 'object' && body !== null && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : {};
      if (
        typeof bodyRecord.sessionId === 'string' &&
        bodyRecord.sessionId.trim() &&
        bodyRecord.sessionId.trim() !== pathSessionId
      ) {
        return c.json(
          { status: 'error', message: 'Session-ID in Pfad und Body stimmen nicht überein.' },
          400,
        );
      }
      const requestBody = { ...bodyRecord, sessionId: pathSessionId };

      const actorResult = await resolveSessionActor(
        deps,
        c.req.raw.headers,
        false,
        requestBody,
      );
      if (!actorResult.ok) {
        return c.json(
          { status: 'error', message: 'Nicht angemeldet.', code: actorResult.error },
          actorResult.status,
        );
      }
      const result = await generate.generate(actorResult.actor, {
        method: 'POST',
        contentLengthHeader,
        rawBodyUtf8Bytes,
        body: requestBody,
      });
      if (result.status === 'ok') {
        return c.json(
          {
            status: 'ok' as const,
            summaryText: result.summaryText,
            summaryStatus: result.summaryStatus,
            provider: result.provider,
            model: result.model,
            promptVersion: result.promptVersion,
            eventCount: result.eventCount,
          },
          200,
        );
      }
      if (result.status === 'not-configured') {
        return c.json(
          { status: 'not-configured' as const, message: result.message },
          result.httpStatus,
        );
      }
      return c.json(
        { status: 'error' as const, message: result.message },
        result.httpStatus,
      );
    });
  }

  /**
   * CUT-03 — clear temporary NPC controllers for session-scoped instances.
   * Does not touch campaign controller assignments.
   */
  app.post('/api/v1/sessions/:sessionId/npc-temp-controllers/clear', async (c) => {
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.clearTempControllersForSession) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const cleared = deps.npcCreature.clearTempControllersForSession(
      actorResult.actor,
      c.req.param('sessionId'),
    );
    if (!cleared.ok) {
      const err = cleared.error;
      const status =
        err === 'P0001:only gm may clear temp controllers' ||
        err === 'P0001:actor is not an active project member'
          ? 403
          : err === 'P0001:session not found'
            ? 404
            : err === 'P0001:not authenticated' || err === 'missing-actor'
              ? 401
              : 400;
      return c.json({ error: err }, status);
    }
    return c.json({ cleared: cleared.value.cleared }, 200);
  });

  /**
   * CUT-05 — promote accepted session consequence into saga definition.
   * Reuses SagaInfraPorts.promoteSessionOutcomeToSaga (no Postgres RPC).
   */
  app.post(
    '/api/v1/sessions/:sessionId/outcomes/:consequenceId/promote/saga',
    async (c) => {
      const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      if (!deps.sagaInfra?.promoteSessionOutcomeToSaga) {
        return c.json({ error: 'store-unavailable' }, 503);
      }
      const promoted = deps.sagaInfra.promoteSessionOutcomeToSaga(
        actorResult.actor,
        c.req.param('sessionId'),
        c.req.param('consequenceId'),
      );
      if (!promoted.ok) {
        return c.json({ error: promoted.error }, infraStatus(promoted.error));
      }
      return c.json(promoted.value, 200);
    },
  );

  /**
   * CUT-05 — promote accepted session consequence into world lore.
   * Reuses SagaInfraPorts.promoteSessionOutcomeToWorld (no Postgres RPC).
   */
  app.post(
    '/api/v1/sessions/:sessionId/outcomes/:consequenceId/promote/world',
    async (c) => {
      const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      if (!deps.sagaInfra?.promoteSessionOutcomeToWorld) {
        return c.json({ error: 'store-unavailable' }, 503);
      }
      const promoted = deps.sagaInfra.promoteSessionOutcomeToWorld(
        actorResult.actor,
        c.req.param('sessionId'),
        c.req.param('consequenceId'),
      );
      if (!promoted.ok) {
        return c.json({ error: promoted.error }, infraStatus(promoted.error));
      }
      return c.json(promoted.value, 200);
    },
  );
}
