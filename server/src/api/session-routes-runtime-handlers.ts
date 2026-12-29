/**
 * Extracted stream, playtable character-sheet, media-token, and recap-generate handlers.
 * Location: server/src/api/session-routes-runtime-handlers.ts
 */
import type { Context } from 'hono';
import {
  projectRuntimeSnapshotForRole,
  sanitizeCharacterSheetForPlayer,
  type SessionInfraPorts,
} from '../modules/session/index.ts';
import {
  SESSION_RECAP_MAX_REQUEST_BYTES,
  checkSessionRecapBodySize,
} from '../modules/session/session-recap-generate.ts';
import { readBoundedRequestText } from '../http/request-security.ts';
import {
  asRecord,
  contentTypeIsJson,
  createSessionRouteProjectionHelpers,
  infraStatus,
  parseLastEventIdRevision,
  resolveSessionActor,
  type SessionHttpDeps,
} from './session-routes-helpers.ts';

const MAX_MEDIA_TOKEN_BODY_BYTES = 512 * 1024;

type ProjectionHelpers = ReturnType<typeof createSessionRouteProjectionHelpers>;

export async function handleLobbyReadyStream(
  c: Context,
  deps: SessionHttpDeps,
  infra: SessionInfraPorts,
): Promise<Response> {
  if (!deps.lobbyReady) {
    return c.json({ error: 'lobby-ready-unavailable' }, 503);
  }
  const sessionId = c.req.param('sessionId');
  const actorResult = await resolveSessionActor(deps, c.req.raw.headers, true);
  if (!actorResult.ok) {
    return c.json({ error: actorResult.error }, actorResult.status);
  }
  const access = infra.getPlaySession(actorResult.actor, sessionId);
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
}

export async function handleRuntimeStream(
  c: Context,
  deps: SessionHttpDeps,
  infra: SessionInfraPorts,
  projection: ProjectionHelpers,
): Promise<Response> {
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
  let eventsTruncated = false;
  if (lastEventId !== null) {
    const since = infra.listSessionRuntimeEventsSince(actor, sessionId, lastEventId);
    if (!since.ok) {
      return c.json({ error: since.error }, infraStatus(since.error));
    }
    // On truncated event logs (>200 missed events), rely on authoritative tip snapshot replay.
    eventsTruncated = since.value.truncated === true;
    missedEvents = eventsTruncated ? [] : since.value.events;
  }

  const joined = deps.realtime.join(actor, { sessionId });
  if (!joined.ok) {
    return c.json({ error: joined.error }, infraStatus(joined.error));
  }

  const projectedInitialSnapshot = projection.projectRouteRuntimeSnapshot(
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

      const emitDelivery = (delivery: import('../realtime/index.ts').RuntimeStreamDelivery) => {
        if (closed) return;
        if (delivery.revision <= lastSentRevision) return;
        if (!projection.hasActiveStreamMembership(actor, sessionId, projectId)) {
          closeStream();
          return;
        }
        const role = projection.resolveRouteProjectionRole(actor, sessionId, projectId);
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
            serverNowMs: Date.now(),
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
            const projectedPayload = projection.projectRouteRuntimeSnapshot(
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
                serverNowMs: Date.now(),
              })}\n\n`,
            );
          }
        } else if (eventsTruncated || tipRevision !== lastEventId) {
          // Covers both tipRevision > lastEventId (pruned/jumped) and lastEventId > tipRevision (stale cursor / reset).
          lastSentRevision = tipRevision;
          write(
            `id: ${tipRevision}\ndata: ${JSON.stringify({
              type: 'snapshot',
              sessionId,
              revision: tipRevision,
              snapshot: projectedInitialSnapshot,
              serverNowMs: Date.now(),
            })}\n\n`,
          );
        } else {
          lastSentRevision = tipRevision;
          write(
            `id: ${tipRevision}\ndata: ${JSON.stringify({
              type: 'sync',
              sessionId,
              revision: tipRevision,
              serverNowMs: Date.now(),
            })}\n\n`,
          );
        }
      } else {
        lastSentRevision = tipRevision;
        write(
          `id: ${tipRevision}\ndata: ${JSON.stringify({
            type: 'snapshot',
            sessionId,
            revision: tipRevision,
            snapshot: projectedInitialSnapshot,
            serverNowMs: Date.now(),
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
          if (!projection.hasActiveStreamMembership(actor, sessionId, projectId)) {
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
}

export async function handleGetCharacterSheets(
  c: Context,
  deps: SessionHttpDeps,
  infra: SessionInfraPorts,
  projection: ProjectionHelpers,
): Promise<Response> {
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
  const role = projection.resolveRouteProjectionRole(actorResult.actor, sessionId, projectId);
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
    const assignedCharId =
      ownEntry && typeof ownEntry.characterId === 'string'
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
          tempHp:
            typeof res.tempHp === 'number' && Number.isFinite(res.tempHp)
              ? Math.max(0, Math.min(999, Math.floor(res.tempHp)))
              : 0,
          drive:
            typeof liveDrive === 'number' && Number.isFinite(liveDrive)
              ? Math.max(0, Math.min(5, Math.floor(liveDrive)))
              : null,
          driveMax:
            typeof res.driveMax === 'number' && Number.isFinite(res.driveMax)
              ? Math.max(1, Math.min(5, Math.floor(res.driveMax)))
              : 3,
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
    const sessionNote =
      Object.hasOwn(notesMap, rec.id) && typeof notesMap[rec.id] === 'string'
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
        tempHp:
          typeof res.tempHp === 'number' && Number.isFinite(res.tempHp)
            ? Math.max(0, Math.min(999, Math.floor(res.tempHp)))
            : 0,
        drive:
          typeof liveDrive === 'number' && Number.isFinite(liveDrive)
            ? Math.max(0, Math.min(5, Math.floor(liveDrive)))
            : null,
        driveMax:
          typeof res.driveMax === 'number' && Number.isFinite(res.driveMax)
            ? Math.max(1, Math.min(5, Math.floor(res.driveMax)))
            : 3,
        lastRest: typeof res.lastRest === 'string' ? res.lastRest : null,
      },
    };
  });
  return c.json({ role: 'gm', sheets }, 200);
}

export async function handleMediaToken(c: Context, deps: SessionHttpDeps): Promise<Response> {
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
  const bounded = await readBoundedRequestText(
    c.req,
    MAX_MEDIA_TOKEN_BODY_BYTES,
    'Request-Body überschreitet das Limit (512 KB).',
  );
  if (!bounded.ok) {
    return c.json(
      {
        ok: false,
        degraded: true,
        reason: bounded.status === 413 ? 'payload_too_large' : 'bad_request',
        message: bounded.message,
      },
      bounded.status,
    );
  }
  try {
    if (bounded.text && bounded.text.trim().length > 0) {
      body = JSON.parse(bounded.text) as unknown;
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
  const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, requestBody);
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
}

export async function handleRecapGenerate(c: Context, deps: SessionHttpDeps): Promise<Response> {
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
    return c.json({ status: 'error', message: headerSize.message }, headerSize.status);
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
            return c.json({ status: 'error', message: 'Request body too large' }, 413);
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
    return c.json({ status: 'error', message: decodedSize.message }, decodedSize.status);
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

  const actorResult = await resolveSessionActor(deps, c.req.raw.headers, false, requestBody);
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
  return c.json({ status: 'error' as const, message: result.message }, result.httpStatus);
}
