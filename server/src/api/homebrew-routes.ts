/**
 * Homebrew HTTP API routes (HB-01 / HB-03).
 * Location: server/src/api/homebrew-routes.ts
 *
 * Security invariants:
 *   - Actor resolved solely from Better Auth cookie session (or solo loopback AUTH_NOT_CONFIGURED).
 *   - Client-supplied role / ownerUserId / creatorUserId / isOfficial are strictly ignored.
 *   - Bounded body read (HOMEBREW_MAX_PAYLOAD_BYTES), strict JSON Content-Type, per-actor write rate limit.
 */
import type { Hono } from 'hono';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { RulesetPorts } from '../modules/rulesets/index.ts';
import type { HomebrewPortError } from '../modules/rulesets/index.ts';
import { isJsonMediaType, readBoundedRequestText } from '../http/request-security.ts';
import { authDenyStatus } from './errors.ts';
import {
  HOMEBREW_MAX_PAYLOAD_BYTES,
  type HomebrewEntry,
  type HomebrewPackManifest,
  type HomebrewSagaReleaseStatus,
  type HomebrewTestCharacter,
  type HomebrewTestWorldProfile,
} from '../../../src/domains/homebrew/index.ts';

export type HomebrewHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly rulesets?: RulesetPorts | null;
};

const WRITE_RATE_LIMIT_MAX = 60;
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

async function resolveHomebrewActor(
  deps: HomebrewHttpDeps,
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

async function readBoundedJson(c: {
  req: {
    readonly header: (name: string) => string | undefined;
    readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
  };
}): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: 400 | 413 | 415; error: string }> {
  const contentType = c.req.header('content-type');
  if (contentType && !isJsonMediaType(contentType)) {
    return { ok: false, status: 415, error: 'unsupported-media-type' };
  }
  const bounded = await readBoundedRequestText(
    c.req,
    HOMEBREW_MAX_PAYLOAD_BYTES,
    'payload-too-large',
  );
  if (!bounded.ok) {
    return { ok: false, status: bounded.status, error: bounded.status === 413 ? 'payload-too-large' : 'invalid-json' };
  }
  if (!bounded.text.trim()) {
    return { ok: true, body: {} };
  }
  try {
    const parsed = JSON.parse(bounded.text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'invalid-payload' };
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'invalid-json' };
  }
}

function statusForHomebrewError(error: HomebrewPortError): 400 | 401 | 403 | 404 | 409 | 413 | 503 {
  switch (error) {
    case 'missing-actor':
      return 401;
    case 'not-authorized':
      return 403;
    case 'not-found':
      return 404;
    case 'conflict':
      return 409;
    case 'payload-too-large':
      return 413;
    case 'store-unavailable':
      return 503;
    case 'invalid-payload':
    case 'validation-failed':
    default:
      return 400;
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseStatus(raw: unknown): HomebrewSagaReleaseStatus | null {
  if (raw === 'proposed' || raw === 'approved' || raw === 'rejected' || raw === 'revoked') {
    return raw;
  }
  return null;
}

export function mountHomebrewHttpRoutes(app: Hono, deps: HomebrewHttpDeps): void {
  app.get('/api/v1/homebrew/catalog/core', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const result = deps.rulesets.homebrew.getCoreCatalog(actor.actor);
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ catalog: result.value }, 200);
  });

  app.get('/api/v1/homebrew/packs', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const result = deps.rulesets.homebrew.listPacks(actor.actor);
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ packs: result.value }, 200);
  });

  app.post('/api/v1/homebrew/packs', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const parsed = await readBoundedJson(c);
    if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, {
      allowSameOriginRead: false,
      body: parsed.body,
    });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    if (!checkWriteRateLimit(actor.actor.actorId)) {
      return c.json({ error: 'rate-limit-exceeded' }, 429);
    }

    const body = parsed.body;
    // Strip/ignore client-claimed role, ownerUserId, creatorUserId, isOfficial.
    const created = deps.rulesets.homebrew.createPack(actor.actor, {
      name: asString(body.name) ?? '',
      description: asString(body.description),
      rulesetKey: asString(body.rulesetKey),
      rulesetVersionRange: asString(body.rulesetVersionRange),
      author: asString(body.author),
      license: asString(body.license),
      attribution: asString(body.attribution),
      origin: body.origin && typeof body.origin === 'object' ? (body.origin as HomebrewPackManifest['origin']) : undefined,
      dependencies: Array.isArray(body.dependencies)
        ? (body.dependencies as HomebrewPackManifest['dependencies'])
        : undefined,
      entries: Array.isArray(body.entries) ? (body.entries as HomebrewEntry[]) : undefined,
    });
    if (!created.ok) {
      return c.json(
        { error: created.error, issues: created.issues, detail: created.detail },
        statusForHomebrewError(created.error),
      );
    }
    return c.json({ pack: created.value }, 201);
  });

  app.get('/api/v1/homebrew/packs/:packId', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const result = deps.rulesets.homebrew.getPack(actor.actor, c.req.param('packId'));
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ pack: result.value }, 200);
  });

  app.patch('/api/v1/homebrew/packs/:packId', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const parsed = await readBoundedJson(c);
    if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, {
      allowSameOriginRead: false,
      body: parsed.body,
    });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    if (!checkWriteRateLimit(actor.actor.actorId)) {
      return c.json({ error: 'rate-limit-exceeded' }, 429);
    }

    const body = parsed.body;
    const updated = deps.rulesets.homebrew.updateDraft(actor.actor, {
      packId: c.req.param('packId'),
      expectedDraftVersion: asNumber(body.expectedDraftVersion),
      name: asString(body.name),
      description: asString(body.description),
      rulesetKey: asString(body.rulesetKey),
      rulesetVersionRange: asString(body.rulesetVersionRange),
      author: asString(body.author),
      license: asString(body.license),
      attribution: asString(body.attribution),
      origin: body.origin && typeof body.origin === 'object' ? (body.origin as HomebrewPackManifest['origin']) : undefined,
      dependencies: Array.isArray(body.dependencies)
        ? (body.dependencies as HomebrewPackManifest['dependencies'])
        : undefined,
      entries: Array.isArray(body.entries) ? (body.entries as HomebrewEntry[]) : undefined,
    });
    if (!updated.ok) {
      return c.json(
        { error: updated.error, issues: updated.issues, detail: updated.detail },
        statusForHomebrewError(updated.error),
      );
    }
    return c.json({ pack: updated.value }, 200);
  });

  app.delete('/api/v1/homebrew/packs/:packId', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: false });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    if (!checkWriteRateLimit(actor.actor.actorId)) {
      return c.json({ error: 'rate-limit-exceeded' }, 429);
    }
    const deleted = deps.rulesets.homebrew.deletePack(actor.actor, c.req.param('packId'));
    if (!deleted.ok) return c.json({ error: deleted.error }, statusForHomebrewError(deleted.error));
    return c.json({ ok: true, deleted: deleted.value }, 200);
  });

  app.post('/api/v1/homebrew/packs/:packId/releases', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const parsed = await readBoundedJson(c);
    if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, {
      allowSameOriginRead: false,
      body: parsed.body,
    });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    if (!checkWriteRateLimit(actor.actor.actorId)) {
      return c.json({ error: 'rate-limit-exceeded' }, 429);
    }
    const created = deps.rulesets.homebrew.createRelease(actor.actor, {
      packId: c.req.param('packId'),
      releaseNotes: asString(parsed.body.releaseNotes),
    });
    if (!created.ok) {
      return c.json(
        { error: created.error, issues: created.issues, detail: created.detail },
        statusForHomebrewError(created.error),
      );
    }
    return c.json({ release: created.value }, 201);
  });

  app.get('/api/v1/homebrew/packs/:packId/releases', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const result = deps.rulesets.homebrew.listReleases(actor.actor, c.req.param('packId'));
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ releases: result.value }, 200);
  });

  app.get('/api/v1/homebrew/packs/:packId/releases/:version', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const version = Number.parseInt(c.req.param('version'), 10);
    if (!Number.isSafeInteger(version) || version < 1) {
      return c.json({ error: 'invalid-version' }, 400);
    }
    const result = deps.rulesets.homebrew.getRelease(actor.actor, c.req.param('packId'), version);
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ release: result.value }, 200);
  });

  app.post('/api/v1/homebrew/packs/:packId/preview-roll', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const parsed = await readBoundedJson(c);
    if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, {
      allowSameOriginRead: false,
      body: parsed.body,
    });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const body = parsed.body;
    const entryId = asString(body.entryId) ?? '';
    if (!entryId) return c.json({ error: 'invalid-payload' }, 400);

    const modeRaw = asString(body.mode);
    const mode: 'normal' | 'advantage' | 'disadvantage' | undefined =
      modeRaw === 'advantage' || modeRaw === 'disadvantage' || modeRaw === 'normal'
        ? modeRaw
        : undefined;

    const result = deps.rulesets.homebrew.evaluatePreviewRoll(actor.actor, {
      packId: c.req.param('packId'),
      entryId,
      characterId: asString(body.characterId),
      character:
        body.character && typeof body.character === 'object'
          ? (body.character as HomebrewTestCharacter)
          : undefined,
      worldProfileId: asString(body.worldProfileId),
      worldProfile:
        body.worldProfile && typeof body.worldProfile === 'object'
          ? (body.worldProfile as HomebrewTestWorldProfile)
          : undefined,
      targetResistance: asNumber(body.targetResistance),
      usedCount: asNumber(body.usedCount),
      d20Natural: asNumber(body.d20Natural),
      damageRolls: Array.isArray(body.damageRolls)
        ? body.damageRolls.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        : undefined,
      situationalConfirmed: body.situationalConfirmed === true,
      mode,
      learnedEntryIds: Array.isArray(body.learnedEntryIds)
        ? body.learnedEntryIds.filter((s): s is string => typeof s === 'string')
        : undefined,
    });
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ preview: result.value }, 200);
  });

  app.get('/api/v1/homebrew/sagas/:projectId/releases', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    const result = deps.rulesets.homebrew.listSagaReleases(actor.actor, c.req.param('projectId'));
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ sagaReleases: result.value }, 200);
  });

  app.post('/api/v1/homebrew/sagas/:projectId/releases', async (c) => {
    if (!deps.rulesets) return c.json({ error: 'not-configured' }, 503);
    const parsed = await readBoundedJson(c);
    if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
    const actor = await resolveHomebrewActor(deps, c.req.raw.headers, {
      allowSameOriginRead: false,
      body: parsed.body,
    });
    if (!actor.ok) return c.json({ error: actor.error }, actor.status);
    if (!checkWriteRateLimit(actor.actor.actorId)) {
      return c.json({ error: 'rate-limit-exceeded' }, 429);
    }

    const body = parsed.body;
    const packId = asString(body.packId) ?? '';
    const releaseVersion = asNumber(body.releaseVersion);
    const status = parseStatus(body.status);
    if (!packId || releaseVersion === undefined || !Number.isSafeInteger(releaseVersion) || releaseVersion < 1 || !status) {
      return c.json({ error: 'invalid-payload' }, 400);
    }
    const result = deps.rulesets.homebrew.setSagaRelease(actor.actor, {
      sagaProjectId: c.req.param('projectId'),
      packId,
      releaseVersion,
      status,
      decisionNote: asString(body.decisionNote),
    });
    if (!result.ok) return c.json({ error: result.error }, statusForHomebrewError(result.error));
    return c.json({ sagaRelease: result.value }, 200);
  });
}
