/**
 * ops-lan-routes — Opt-in local LAN QR join endpoints (Issue #1552).
 * Location: server/src/api/ops-lan-routes.ts
 *
 * Strictly GM-only via Policy Service + sessionInfra.
 * Zero direct fs imports; bounded JSON bodies; ignores client-supplied role/owner claims.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
} from '../modules/ai/index.ts';
import type { OpsPorts } from '../modules/ops/index.ts';
import {
  infraStatus,
  readJsonSafe,
  resolveSessionActor,
  type SessionHttpDeps,
} from './session-routes-helpers.ts';

const LAN_OPEN_BODY_SCHEMA = z
  .object({
    preferredIp: z.string().trim().min(7).max(45).nullable().optional(),
    frontendPort: z.number().int().min(1).max(65535).nullable().optional(),
    frontendProtocol: z.enum(['http', 'https']).nullable().optional(),
    ttlMinutes: z.number().int().min(5).max(60).nullable().optional(),
  })
  .passthrough();

const LAN_MUTATION_RATE_LIMIT_PER_MINUTE = 20;
const LAN_MUTATION_RATE_WINDOW_SECONDS = 60;

export type OpsLanHttpDeps = SessionHttpDeps & {
  readonly ops: OpsPorts;
};

function parseFrontendPortQuery(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) return null;
  return parsed;
}

async function authorizeSessionGm(
  deps: OpsLanHttpDeps,
  headers: Headers,
  sessionId: string,
  allowSameOriginRead: boolean,
  body?: unknown,
): Promise<
  | {
      readonly ok: true;
      readonly actorId: string;
      readonly canonicalJoinCode: string;
      readonly status: string;
    }
  | { readonly ok: false; readonly status: number; readonly error: string }
> {
  const actorResult = await resolveSessionActor(deps, headers, allowSameOriginRead, body);
  if (!actorResult.ok) {
    return { ok: false, status: actorResult.status, error: actorResult.error };
  }
  if (!deps.sessionInfra) {
    return { ok: false, status: 503, error: 'SESSION_INFRA_UNAVAILABLE' };
  }
  const got = deps.sessionInfra.getPlaySession(actorResult.actor, sessionId);
  if (!got.ok) {
    return { ok: false, status: infraStatus(got.error), error: got.error };
  }
  const row = got.value;
  const projectId =
    typeof row.projectId === 'string'
      ? row.projectId
      : typeof row.project_id === 'string'
        ? row.project_id
        : '';
  if (!projectId) {
    return { ok: false, status: 404, error: 'NOT_FOUND' };
  }
  if (deps.permissions?.authorize) {
    const decision = deps.permissions.authorize('session.gm', actorResult.actor, {
      projectId,
      sessionId,
    });
    if (!decision.allow) {
      return { ok: false, status: 403, error: 'FORBIDDEN' };
    }
  }
  const joinCode =
    typeof row.joinCode === 'string'
      ? row.joinCode
      : typeof row.join_code === 'string'
        ? row.join_code
        : '';
  if (!joinCode.trim()) {
    // getPlaySession strips joinCode for non-GMs as a second defense-in-depth layer.
    return { ok: false, status: 403, error: 'FORBIDDEN' };
  }
  const sessionStatus = typeof row.status === 'string' ? row.status : '';
  return {
    ok: true,
    actorId: actorResult.actor.actorId,
    canonicalJoinCode: joinCode.trim().toUpperCase(),
    status: sessionStatus,
  };
}

export function mountOpsLanHttpRoutes(app: Hono, deps: OpsLanHttpDeps): void {
  const rateStore = createAibertoRateLimitStore();

  app.get('/api/v1/ops/lan-join/:sessionId', async (c) => {
    const sessionId = c.req.param('sessionId');
    const auth = await authorizeSessionGm(deps, c.req.raw.headers, sessionId, true);
    if (!auth.ok) {
      return c.json({ error: auth.error }, auth.status);
    }
    const frontendPort = parseFrontendPortQuery(c.req.query('port'));
    return c.json(
      deps.ops.lanAccess.getStatus(sessionId, { frontendPort }),
      200,
    );
  });

  app.post('/api/v1/ops/lan-join/:sessionId/open', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) {
      return c.json(
        { error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' },
        parsed.status,
      );
    }
    const auth = await authorizeSessionGm(deps, c.req.raw.headers, sessionId, false, parsed.body);
    if (!auth.ok) {
      return c.json({ error: auth.error }, auth.status);
    }
    const limited = consumeAibertoAskRateLimit(
      rateStore,
      `ops-lan:${auth.actorId}`,
      LAN_MUTATION_RATE_LIMIT_PER_MINUTE,
      LAN_MUTATION_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return c.json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }
    if (auth.status === 'completed' || auth.status === 'ended') {
      return c.json({ error: 'SESSION_COMPLETED' }, 409);
    }
    const bodyResult = LAN_OPEN_BODY_SCHEMA.safeParse(parsed.body ?? {});
    if (!bodyResult.success) {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const opened = deps.ops.lanAccess.open(sessionId, {
      canonicalJoinCode: auth.canonicalJoinCode,
      preferredIp: bodyResult.data.preferredIp ?? null,
      frontendPort: bodyResult.data.frontendPort ?? null,
      frontendProtocol: bodyResult.data.frontendProtocol ?? null,
      ttlMinutes: bodyResult.data.ttlMinutes ?? null,
    });
    if (!opened.ok) {
      const status =
        opened.error === 'LAN_LISTENER_LOCAL_ONLY'
        || opened.error === 'LAN_IP_UNAVAILABLE'
        || opened.error === 'LAN_ORIGIN_NOT_TRUSTED'
          ? 409
          : 422;
      return c.json({ error: opened.error }, status);
    }
    return c.json(opened.status, 200);
  });

  app.post('/api/v1/ops/lan-join/:sessionId/close', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) {
      return c.json(
        { error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' },
        parsed.status,
      );
    }
    const auth = await authorizeSessionGm(deps, c.req.raw.headers, sessionId, false, parsed.body);
    if (!auth.ok) {
      return c.json({ error: auth.error }, auth.status);
    }
    const limited = consumeAibertoAskRateLimit(
      rateStore,
      `ops-lan:${auth.actorId}`,
      LAN_MUTATION_RATE_LIMIT_PER_MINUTE,
      LAN_MUTATION_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return c.json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }
    const bodyRecord =
      parsed.body && typeof parsed.body === 'object' && !Array.isArray(parsed.body)
        ? (parsed.body as Record<string, unknown>)
        : {};
    const frontendPort =
      typeof bodyRecord.frontendPort === 'number' &&
      Number.isInteger(bodyRecord.frontendPort) &&
      bodyRecord.frontendPort >= 1 &&
      bodyRecord.frontendPort <= 65535
        ? bodyRecord.frontendPort
        : null;
    return c.json(deps.ops.lanAccess.close(sessionId, { frontendPort }), 200);
  });
}
