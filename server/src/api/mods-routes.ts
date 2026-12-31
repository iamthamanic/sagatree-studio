/**
 * HTTP API routes for `.stmod` package management & saga activations (Issue #1550 Phase 1).
 * Location: server/src/api/mods-routes.ts
 *
 * Security invariants:
 *   - Actor resolved solely from Better Auth session (or solo loopback AUTH_NOT_CONFIGURED).
 *   - Bounded streaming body reads (STMOD_MAX_ARCHIVE_BYTES binary / STMOD_MAX_HTTP_JSON_BYTES JSON).
 *   - Per-actor write rate limit; fail-closed 422 on invalid manifest / extension / path traversal.
 */
import type { Hono } from 'hono';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { ModsPortError, ModsPorts } from '../modules/mods/index.ts';
import {
  isJsonMediaType,
  readBoundedRequestBytes,
  readBoundedRequestText,
} from '../http/request-security.ts';
import { authDenyStatus } from './errors.ts';
import {
  STMOD_MAX_ARCHIVE_BYTES,
  STMOD_MAX_HTTP_JSON_BYTES,
} from '../../../src/domains/mods/index.ts';

export type ModsHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly mods?: ModsPorts | null;
};

const WRITE_RATE_LIMIT_MAX = 30;
const WRITE_RATE_LIMIT_WINDOW_MS = 60_000;
const writeBuckets = new Map<string, number[]>();

function checkWriteRateLimit(actorId: string): boolean {
  const now = Date.now();
  const cutoff = now - WRITE_RATE_LIMIT_WINDOW_MS;
  const timestamps = (writeBuckets.get(actorId) ?? []).filter((ts) => ts > cutoff);
  if (timestamps.length >= WRITE_RATE_LIMIT_MAX) {
    writeBuckets.set(actorId, timestamps);
    return false;
  }
  timestamps.push(now);
  writeBuckets.set(actorId, timestamps);
  if (writeBuckets.size > 2048) {
    for (const [key, list] of writeBuckets.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) writeBuckets.delete(key);
      else writeBuckets.set(key, pruned);
    }
  }
  return true;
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

async function resolveModsActor(
  deps: ModsHttpDeps,
  headers: Headers,
  allowSameOriginRead: boolean,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead,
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

function statusForModsError(error: ModsPortError): 400 | 401 | 403 | 404 | 422 | 503 {
  if (error === 'missing-actor') return 401;
  if (error === 'not-authorized') return 403;
  if (error === 'not-found') return 404;
  if (error === 'validation-failed') return 422;
  if (error === 'store-unavailable') return 503;
  return 400;
}

function isBinaryModMediaType(raw: string | undefined): boolean {
  if (!raw) return false;
  const mt = raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return (
    mt === 'application/octet-stream' ||
    mt === 'application/zip' ||
    mt === 'application/x-zip-compressed'
  );
}

async function readModPackageBytes(req: {
  readonly header: (name: string) => string | undefined;
  readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
}): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: 400 | 413 | 415; error: string }> {
  const contentType = req.header('content-type');
  if (isBinaryModMediaType(contentType)) {
    const bounded = await readBoundedRequestBytes(req, STMOD_MAX_ARCHIVE_BYTES, 'archive-too-large');
    if (!bounded.ok) return { ok: false, status: bounded.status, error: bounded.message };
    return { ok: true, bytes: bounded.bytes };
  }
  if (!contentType || isJsonMediaType(contentType)) {
    const bounded = await readBoundedRequestText(req, STMOD_MAX_HTTP_JSON_BYTES, 'payload-too-large');
    if (!bounded.ok) return { ok: false, status: bounded.status, error: bounded.message };
    return { ok: true, bytes: Buffer.from(bounded.text, 'utf8') };
  }
  return { ok: false, status: 415, error: 'unsupported-media-type' };
}

async function readBoundedJson(req: {
  readonly header: (name: string) => string | undefined;
  readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
}): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: 400 | 413 | 415; error: string }> {
  const contentType = req.header('content-type');
  if (contentType && !isJsonMediaType(contentType)) {
    return { ok: false, status: 415, error: 'unsupported-media-type' };
  }
  const bounded = await readBoundedRequestText(req, 64 * 1024, 'payload-too-large');
  if (!bounded.ok) return { ok: false, status: bounded.status, error: bounded.message };
  if (!bounded.text.trim()) return { ok: true, body: {} };
  try {
    const parsed: unknown = JSON.parse(bounded.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'invalid-json-object' };
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'invalid-json' };
  }
}

export function mountModsHttpRoutes(app: Hono, deps: ModsHttpDeps): void {
  const mods = deps.mods;

  app.get('/api/v1/mods', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, true);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const result = mods.listMods(auth.actor);
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ mods: result.value });
  });

  app.post('/api/v1/mods/validate', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, false);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!checkWriteRateLimit(auth.actor.actorId)) return c.json({ error: 'rate-limited' }, 429);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const body = await readModPackageBytes(c.req);
    if (!body.ok) return c.json({ error: body.error }, body.status);
    const result = mods.validatePackage(auth.actor, body.bytes);
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ preview: result.value });
  });

  app.post('/api/v1/mods/import', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, false);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!checkWriteRateLimit(auth.actor.actorId)) return c.json({ error: 'rate-limited' }, 429);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const body = await readModPackageBytes(c.req);
    if (!body.ok) return c.json({ error: body.error }, body.status);
    const result = mods.importPackage(auth.actor, body.bytes);
    if (!result.ok) {
      return c.json(
        {
          error: result.error,
          ...(result.issues ? { issues: result.issues } : {}),
          ...(result.preview ? { preview: result.preview } : {}),
        },
        statusForModsError(result.error),
      );
    }
    return c.json({ mod: result.value }, 201);
  });

  app.patch('/api/v1/mods/:modId', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, false);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!checkWriteRateLimit(auth.actor.actorId)) return c.json({ error: 'rate-limited' }, 429);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const body = await readBoundedJson(c.req);
    if (!body.ok) return c.json({ error: body.error }, body.status);
    if (typeof body.body.enabled !== 'boolean') {
      return c.json({ error: 'invalid-payload' }, 400);
    }
    const result = mods.setModEnabled(auth.actor, c.req.param('modId'), body.body.enabled);
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ mod: result.value });
  });

  app.delete('/api/v1/mods/:modId', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, false);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!checkWriteRateLimit(auth.actor.actorId)) return c.json({ error: 'rate-limited' }, 429);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const result = mods.deleteMod(auth.actor, c.req.param('modId'));
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ deleted: true });
  });

  app.get('/api/v1/sagas/:sagaProjectId/mods', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, true);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const result = mods.listSagaActivations(auth.actor, c.req.param('sagaProjectId'));
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ activations: result.value });
  });

  app.put('/api/v1/sagas/:sagaProjectId/mods/:modId', async (c) => {
    const auth = await resolveModsActor(deps, c.req.raw.headers, false);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    if (!checkWriteRateLimit(auth.actor.actorId)) return c.json({ error: 'rate-limited' }, 429);
    if (!mods) return c.json({ error: 'store-unavailable' }, 503);
    const body = await readBoundedJson(c.req);
    if (!body.ok) return c.json({ error: body.error }, body.status);
    if (typeof body.body.enabled !== 'boolean') {
      return c.json({ error: 'invalid-payload' }, 400);
    }
    const result = mods.setSagaModActivation(
      auth.actor,
      c.req.param('sagaProjectId'),
      c.req.param('modId'),
      body.body.enabled,
    );
    if (!result.ok) return c.json({ error: result.error }, statusForModsError(result.error));
    return c.json({ activation: result.value });
  });
}
