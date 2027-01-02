/**
 * Session product HTTP — FE-HOST-02 dual-path adapters over sessionInfra ports.
 * Location: server/src/api/session-routes.ts
 *
 * Actor from cookie session / solo AUTH_NOT_CONFIGURED loopback only.
 * MIG-020 transport canary on /snapshot + /commands stays separate.
 */
import type { Hono } from 'hono';
import {
  DEFAULT_RULESET_KEY,
} from '../modules/rulesets/kernel.ts';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
} from '../modules/ai/index.ts';
import {
  CreatePlaySessionBodySchema,
  SESSION_JOIN_RATE_LIMIT_PER_MINUTE,
  SESSION_JOIN_RATE_WINDOW_SECONDS,
  asRecord,
  createSessionRouteProjectionHelpers,
  formatStructuredError,
  infraStatus,
  lookupOfficialRulesetDisplayName,
  publicSessionDto,
  readJsonSafe,
  resolveSessionActor,
  type CreatePlaySessionBody,
  type SessionHttpDeps,
} from './session-routes-helpers.ts';
import {
  handleGetCharacterSheets,
  handleLobbyReadyStream,
  handleMediaToken,
  handleRecapGenerate,
  handleRuntimeStream,
} from './session-routes-runtime-handlers.ts';

export type { SessionHttpDeps } from './session-routes-helpers.ts';

/**
 * Mount product session lifecycle / runtime / invite routes for browser cutover.
 */
export function mountSessionHttpRoutes(app: Hono, deps: SessionHttpDeps): void {
  if (!deps.sessionInfra) return;
  const infra = deps.sessionInfra;
  const joinRateStore = createAibertoRateLimitStore();
  const projection = createSessionRouteProjectionHelpers(deps, infra);

  app.get('/api/v1/sessions', async (c) => {
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const listed = infra.listAccessiblePlaySessions(actorResult.actor);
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
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
      actorResult.actor,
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
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
    const rawInviteToken = body.inviteToken ?? body.token;
    if (rawInviteToken !== undefined && rawInviteToken !== null && typeof rawInviteToken !== 'string') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const inviteToken = typeof rawInviteToken === 'string' ? rawInviteToken.trim() : '';
    const rawCharacterId = body.characterId;
    if (rawCharacterId !== undefined && rawCharacterId !== null && typeof rawCharacterId !== 'string') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const characterId =
      typeof rawCharacterId === 'string' && rawCharacterId.trim() !== ''
        ? rawCharacterId.trim()
        : null;
    if (!code.trim() && !inviteToken) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    let effectiveJoinCode = code;
    let isLanJoin = false;
    if (code.trim()) {
      const lanResolved = deps.ops?.lanAccess?.resolveCode(code);
      if (lanResolved) {
        if (lanResolved.kind === 'revoked') {
          return c.json({ error: 'LAN_JOIN_REVOKED' }, 410);
        }
        if (lanResolved.kind === 'expired') {
          return c.json({ error: 'LAN_JOIN_EXPIRED' }, 410);
        }
        if (lanResolved.kind === 'active') {
          effectiveJoinCode = lanResolved.canonicalJoinCode;
          isLanJoin = true;
        }
      }
    }
    const joined = infra.joinSessionByCode(
      actorResult.actor,
      effectiveJoinCode,
      characterId,
      inviteToken ? { inviteToken } : undefined,
    );
    if (!joined.ok) {
      return c.json(formatStructuredError(joined.error), infraStatus(joined.error));
    }
    return c.json(
      {
        session: publicSessionDto(joined.value as Record<string, unknown>, {
          // Never expose the permanent canonical join code to LAN- or invite-token joins so revocation holds.
          includeJoinCode: !isLanJoin && !inviteToken,
        }),
      },
      200,
    );
  });

  app.post('/api/v1/sessions/:sessionId/status', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const status = typeof body.status === 'string' ? body.status : '';
    if (!status) return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    const updated = infra.setSessionStatus(actorResult.actor, sessionId, status);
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
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!('lookProfileId' in body) && !('look_profile_id' in body)) {
      return c.json({ error: '22023' }, 422);
    }
    const raw = 'lookProfileId' in body ? body.lookProfileId : body.look_profile_id;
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
      if (!owned.value || owned.value.status !== 'active') {
        return c.json({ error: '42501' }, 403);
      }
    } else if (lookProfileId && !deps.look) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const updated = infra.setSessionLookProfile(actorResult.actor, sessionId, lookProfileId);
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
          sessionNumber: typeof value.sessionNumber === 'number' ? value.sessionNumber : null,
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
      const detached = deps.npcCreature.detachInstancesFromSession(actorResult.actor, sessionId);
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
    const left = infra.leavePlaySession(actorResult.actor, sessionId);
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
  app.get('/api/v1/sessions/:sessionId/lobby/ready/stream', (c) =>
    handleLobbyReadyStream(c, deps, infra),
  );

  /**
   * CUT-04b — publish lobby ready. Actor identity stamped server-side (ignore body.userId).
   */
  app.post('/api/v1/sessions/:sessionId/lobby/ready', async (c) => {
    if (!deps.lobbyReady) {
      return c.json({ error: 'lobby-ready-unavailable' }, 503);
    }
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const access = infra.getPlaySession(actorResult.actor, sessionId);
    if (!access.ok) {
      return c.json({ error: access.error }, infraStatus(access.error));
    }
    if (!('ready' in body) || typeof body.ready !== 'boolean') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const event = deps.lobbyReady.publish(sessionId, actorResult.actor.actorId, body.ready === true);
    return c.json({ ok: true, userId: event.userId, ready: event.ready }, 200);
  });

  /**
   * MP-A02 (#1355) — Role-filtered SSE stream for SessionRuntimeState.
   * Better-Auth cookie auth, fail-closed membership & PolicyService role projection,
   * Last-Event-ID revision resync via listEventsSince, immediate disconnect on revoke.
   */
  app.get('/api/v1/sessions/:sessionId/runtime/stream', (c) =>
    handleRuntimeStream(c, deps, infra, projection),
  );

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
      {
        ...projection.projectRouteRuntimeSnapshot(actorResult.actor, sessionId, snap.value),
        serverNowMs: Date.now(),
      },
      200,
    );
  });

  /**
   * MP-U04 (#1363) — Role-projected in-game character sheets for Playtable.
   */
  app.get('/api/v1/sessions/:sessionId/character-sheets', (c) =>
    handleGetCharacterSheets(c, deps, infra, projection),
  );

  app.post('/api/v1/sessions/:sessionId/runtime/commands', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
          ? {
              ...projection.projectRouteRuntimeSnapshot(
                actorResult.actor,
                sessionId,
                rawSnapshot as Record<string, unknown>,
                projectIdHint,
              ),
              serverNowMs: Date.now(),
            }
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
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const expectedRevision = typeof body.expectedRevision === 'number' ? body.expectedRevision : 0;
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
        ? {
            ...projection.projectRouteRuntimeSnapshot(
              actorResult.actor,
              sessionId,
              rawSnapshot as Record<string, unknown>,
              projectIdHint,
            ),
            serverNowMs: Date.now(),
          }
        : applied.value;
    return c.json(out, 200);
  });

  app.post('/api/v1/sessions/:sessionId/invites', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) {
      return c.json(
        { error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' },
        parsed.status,
      );
    }
    const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const body = asRecord(parsed.body);
    const roleRaw = body.role;
    if (roleRaw !== undefined && roleRaw !== null && typeof roleRaw !== 'string') {
      return c.json({ error: '22023' }, 422);
    }
    const created = infra.createSessionInvite(
      actorResult.actor,
      sessionId,
      typeof roleRaw === 'string' ? { role: roleRaw } : undefined,
    );
    if (!created.ok) {
      return c.json({ error: created.error }, infraStatus(created.error));
    }
    return c.json({ invite: created.value }, 201);
  });

  app.post('/api/v1/sessions/invites/resolve', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
    const resolved = infra.resolveSessionInvite(actorResult.actor, token);
    if (!resolved.ok) {
      return c.json({ error: resolved.error }, infraStatus(resolved.error));
    }
    return c.json({ invite: resolved.value }, 200);
  });

  app.post('/api/v1/sessions/invites/revoke', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
    const revoked = infra.revokeSessionInvite(actorResult.actor, token);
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
    const recap = infra.getSessionRecap(actorResult.actor, sessionId);
    if (!recap.ok) {
      return c.json({ error: recap.error }, infraStatus(recap.error));
    }
    return c.json({ recap: recap.value }, 200);
  });

  /** FE-HOST-14: manual recap save (no Edge AI required). */
  app.put('/api/v1/sessions/:sessionId/recap', async (c) => {
    const sessionId = c.req.param('sessionId');
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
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
    const saved = infra.saveSessionRecapSummary(actorResult.actor, sessionId, summaryText, status);
    if (!saved.ok) {
      return c.json({ error: saved.error }, infraStatus(saved.error));
    }
    return c.json({ recap: saved.value }, 200);
  });

  // CUT-19: LiveKit media token (Edge `session-media-token` parity).
  if (deps.sessionMediaToken?.publicActivationAuthorized) {
    app.post('/api/v1/sessions/:sessionId/media-token', (c) => handleMediaToken(c, deps));
  }

  // CUT-14: AI generate draft (Edge `session-recap` parity). Path param wins over body.
  if (deps.sessionRecapGenerate?.publicActivationAuthorized) {
    app.post('/api/v1/sessions/:sessionId/recap/generate', (c) => handleRecapGenerate(c, deps));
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
  app.post('/api/v1/sessions/:sessionId/outcomes/:consequenceId/promote/saga', async (c) => {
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
  });

  /**
   * CUT-05 — promote accepted session consequence into world lore.
   * Reuses SagaInfraPorts.promoteSessionOutcomeToWorld (no Postgres RPC).
   */
  app.post('/api/v1/sessions/:sessionId/outcomes/:consequenceId/promote/world', async (c) => {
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
  });
}
