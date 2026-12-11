/**
 * Lorekeeper HTTP adapters — saga-scoped wiki / graph / chronicle / notes / canvas / quests.
 * Location: server/src/api/lorekeeper-routes.ts
 */
import type { Hono } from 'hono';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { LorekeeperPorts } from '../modules/lorekeeper/index.ts';
import { authDenyStatus } from './errors.ts';

export type LorekeeperHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly lorekeeper?: LorekeeperPorts | null;
};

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

async function resolveActor(
  deps: LorekeeperHttpDeps,
  headers: Headers,
  body?: unknown,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    // Mutations pass a body → CSRF/Origin fail-closed like AI routes.
    allowSameOriginRead: body === undefined,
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

function statusFor(error: string): number {
  if (error === 'missing-actor' || error === 'UNAUTHENTICATED') return 401;
  if (error === 'not-authorized' || error === 'ORIGIN_DENIED' || error === 'HOST_DENIED') {
    return 403;
  }
  if (error === 'not-found') return 404;
  if (error === 'db-unavailable') return 503;
  return 400;
}

function asRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

export function mountLorekeeperHttpRoutes(app: Hono, deps: LorekeeperHttpDeps): void {
  const ports = deps.lorekeeper;
  if (!ports?.publicActivationAuthorized) return;

  const base = '/api/v1/sagas/:sagaPublicId/lorekeeper';

  app.get(`${base}/bootstrap`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const { projectId, access, ownerUserId } = resolved.value;
    const categories = ports.store.listCategories(projectId, access, ownerUserId);
    const entityTypes = ports.store.listEntityTypes(projectId);
    return c.json({
      categories,
      entityTypes,
      relationTypes: [
        'parent_of',
        'child_of',
        'sibling_of',
        'spouse_of',
        'friend_of',
        'enemy_of',
        'ally_of',
        'member_of',
        'leads',
        'reports_to',
        'belongs_to',
        'created_by',
        'owned_by',
        'involved_in',
        'supports',
        'opposes',
        'mentions',
      ],
      access: { isGm: access.isGm, isMember: access.isMember },
    });
  });

  app.get(`${base}/search`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const q = c.req.query('q') ?? '';
    return c.json(ports.store.search(resolved.value.projectId, resolved.value.access, q));
  });

  app.get(`${base}/categories`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const { projectId, access, ownerUserId } = resolved.value;
    return c.json({ items: ports.store.listCategories(projectId, access, ownerUserId) });
  });

  app.post(`${base}/categories`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return c.json({ error: 'invalid-name' }, 400);
    const item = ports.store.createCategory(resolved.value.projectId, resolved.value.ownerUserId, {
      name,
      description: typeof body.description === 'string' ? body.description : undefined,
      icon: typeof body.icon === 'string' ? body.icon : undefined,
      slug: typeof body.slug === 'string' ? body.slug : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/categories/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const item = ports.store.updateCategory(c.req.param('id'), resolved.value.projectId, {
      name: typeof body.name === 'string' ? body.name : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      icon: typeof body.icon === 'string' ? body.icon : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
      archived: typeof body.archived === 'boolean' ? body.archived : undefined,
    });
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.get(`${base}/entity-types`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    return c.json({ items: ports.store.listEntityTypes(resolved.value.projectId) });
  });

  app.post(`${base}/entity-types`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return c.json({ error: 'invalid-name' }, 400);
    const item = ports.store.createEntityType(resolved.value.projectId, resolved.value.ownerUserId, {
      name,
      description: typeof body.description === 'string' ? body.description : undefined,
      icon: typeof body.icon === 'string' ? body.icon : undefined,
      categoryId: typeof body.categoryId === 'string' ? body.categoryId : null,
      fields: Array.isArray(body.fields) ? body.fields : [],
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/entity-types/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const item = ports.store.updateEntityType(c.req.param('id'), resolved.value.projectId, {
      name: typeof body.name === 'string' ? body.name : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      icon: typeof body.icon === 'string' ? body.icon : undefined,
      categoryId:
        body.categoryId === null
          ? null
          : typeof body.categoryId === 'string'
            ? body.categoryId
            : undefined,
      fields: Array.isArray(body.fields) ? body.fields : undefined,
      archived: typeof body.archived === 'boolean' ? body.archived : undefined,
    });
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.get(`${base}/articles`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const items = ports.store.listArticles(resolved.value.projectId, resolved.value.access, {
      categoryId: c.req.query('categoryId') ?? undefined,
      entityTypeId: c.req.query('entityTypeId') ?? undefined,
      q: c.req.query('q') ?? undefined,
      status: c.req.query('status') ?? undefined,
      tag: c.req.query('tag') ?? undefined,
    });
    return c.json({ items });
  });

  app.get(`${base}/articles/:id`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const item = ports.store.getArticle(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    const backlinks = ports.store.listBacklinks(
      item.id,
      resolved.value.projectId,
      resolved.value.access,
    );
    return c.json({ item, backlinks });
  });

  app.post(`${base}/articles`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return c.json({ error: 'invalid-title' }, 400);
    const requestedVisibility =
      typeof body.visibility === 'string' ? body.visibility : undefined;
    const visibility =
      !resolved.value.access.isGm && requestedVisibility === 'public_candidate'
        ? 'party'
        : requestedVisibility;
    const item = ports.store.createArticle(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      summary: typeof body.summary === 'string' ? body.summary : undefined,
      bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
      categoryId: typeof body.categoryId === 'string' ? body.categoryId : null,
      entityTypeId: typeof body.entityTypeId === 'string' ? body.entityTypeId : null,
      coverAssetId: typeof body.coverAssetId === 'string' ? body.coverAssetId : null,
      properties:
        body.properties && typeof body.properties === 'object'
          ? (body.properties as Record<string, unknown>)
          : undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
      visibility,
      status: typeof body.status === 'string' ? body.status : undefined,
      scope: typeof body.scope === 'string' ? body.scope : undefined,
    });
    if (!item) return c.json({ error: 'invalid-article-refs' }, 400);
    return c.json({ item }, 201);
  });

  app.patch(`${base}/articles/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const item = ports.store.updateArticle(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      {
        title: typeof body.title === 'string' ? body.title : undefined,
        summary: typeof body.summary === 'string' ? body.summary : undefined,
        bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
        categoryId:
          body.categoryId === null
            ? null
            : typeof body.categoryId === 'string'
              ? body.categoryId
              : undefined,
        entityTypeId:
          body.entityTypeId === null
            ? null
            : typeof body.entityTypeId === 'string'
              ? body.entityTypeId
              : undefined,
        coverAssetId:
          body.coverAssetId === null
            ? null
            : typeof body.coverAssetId === 'string'
              ? body.coverAssetId
              : undefined,
        properties:
          body.properties && typeof body.properties === 'object'
            ? (body.properties as Record<string, unknown>)
            : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
        status: typeof body.status === 'string' ? body.status : undefined,
        publishStatus: typeof body.publishStatus === 'string' ? body.publishStatus : undefined,
      },
    );
    if (!item) {
      const existing = ports.store.getArticle(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
      );
      if (existing) return c.json({ error: 'invalid-article-refs' }, 400);
      return c.json({ error: 'not-found' }, 404);
    }
    return c.json({ item });
  });

  app.get(`${base}/articles/:id/export.md`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const item = ports.store.getArticle(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    const md = ports.store.exportArticleMarkdown(item);
    return c.body(md, 200, {
      'content-type': 'text/markdown; charset=utf-8',
      'content-disposition': `attachment; filename="${item.id}.md"`,
    });
  });

  app.get(`${base}/relationships`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const kind = c.req.query('kind');
    const id = c.req.query('id');
    const focus = kind && id ? { kind, id } : undefined;
    return c.json({
      items: ports.store.listRelationships(
        resolved.value.projectId,
        resolved.value.access,
        focus,
      ),
    });
  });

  app.post(`${base}/relationships`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const sourceKind = typeof body.sourceKind === 'string' ? body.sourceKind : '';
    const sourceId = typeof body.sourceId === 'string' ? body.sourceId : '';
    const targetKind = typeof body.targetKind === 'string' ? body.targetKind : '';
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const relationType = typeof body.relationType === 'string' ? body.relationType : '';
    if (!sourceKind || !sourceId || !targetKind || !targetId || !relationType) {
      return c.json({ error: 'invalid-relationship' }, 400);
    }
    const item = ports.store.createRelationship(
      resolved.value.projectId,
      resolved.value.ownerUserId,
      {
        sourceKind,
        sourceId,
        targetKind,
        targetId,
        relationType,
        symmetric: body.symmetric === true,
        description: typeof body.description === 'string' ? body.description : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      },
    );
    return c.json({ item }, 201);
  });

  app.patch(`${base}/relationships/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const item = ports.store.updateRelationship(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      {
        relationType: typeof body.relationType === 'string' ? body.relationType : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        symmetric: typeof body.symmetric === 'boolean' ? body.symmetric : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.delete(`${base}/relationships/:id`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const ok = ports.store.deleteRelationship(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!ok) return c.json({ error: 'not-found' }, 404);
    return c.json({ ok: true });
  });

  app.get(`${base}/calendars`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    return c.json({
      calendars: ports.store.listCalendars(resolved.value.projectId),
      ages: ports.store.listAges(resolved.value.projectId),
      events: ports.store.listEvents(resolved.value.projectId, resolved.value.access),
    });
  });

  app.post(`${base}/calendars`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return c.json({ error: 'invalid-name' }, 400);
    const item = ports.store.createCalendar(resolved.value.projectId, resolved.value.ownerUserId, {
      name,
      epochLabel: typeof body.epochLabel === 'string' ? body.epochLabel : undefined,
      months: Array.isArray(body.months) ? body.months : undefined,
      weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
      leapRules:
        body.leapRules && typeof body.leapRules === 'object'
          ? (body.leapRules as Record<string, unknown>)
          : undefined,
    });
    return c.json({ item }, 201);
  });

  app.post(`${base}/ages`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const calendarId = typeof body.calendarId === 'string' ? body.calendarId : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const startSortKey = typeof body.startSortKey === 'string' ? body.startSortKey : '';
    if (!calendarId || !name || !startSortKey) return c.json({ error: 'invalid-age' }, 400);
    const item = ports.store.createAge(resolved.value.projectId, {
      calendarId,
      name,
      description: typeof body.description === 'string' ? body.description : undefined,
      startSortKey,
      endSortKey: typeof body.endSortKey === 'string' ? body.endSortKey : null,
      colorToken: typeof body.colorToken === 'string' ? body.colorToken : undefined,
    });
    return c.json({ item }, 201);
  });

  app.post(`${base}/events`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const startSortKey = typeof body.startSortKey === 'string' ? body.startSortKey : '';
    if (!title || !startSortKey) return c.json({ error: 'invalid-event' }, 400);
    const item = ports.store.createEvent(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      description: typeof body.description === 'string' ? body.description : undefined,
      transcriptMarkdown:
        typeof body.transcriptMarkdown === 'string' ? body.transcriptMarkdown : undefined,
      storyChunks: Array.isArray(body.storyChunks) ? body.storyChunks : undefined,
      storyRoster: Array.isArray(body.storyRoster) ? body.storyRoster : undefined,
      eventType: typeof body.eventType === 'string' ? body.eventType : undefined,
      calendarId: typeof body.calendarId === 'string' ? body.calendarId : null,
      ageId: typeof body.ageId === 'string' ? body.ageId : null,
      startSortKey,
      endSortKey: typeof body.endSortKey === 'string' ? body.endSortKey : null,
      startDisplay: typeof body.startDisplay === 'string' ? body.startDisplay : undefined,
      endDisplay: typeof body.endDisplay === 'string' ? body.endDisplay : null,
      fuzzy: body.fuzzy === true,
      participants: Array.isArray(body.participants) ? body.participants : undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
      visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      sourceSessionId: typeof body.sourceSessionId === 'string' ? body.sourceSessionId : null,
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/events/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const item = ports.store.updateEvent(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      {
        title: typeof body.title === 'string' ? body.title : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        transcriptMarkdown:
          typeof body.transcriptMarkdown === 'string' ? body.transcriptMarkdown : undefined,
        storyChunks: Array.isArray(body.storyChunks) ? body.storyChunks : undefined,
        storyRoster: Array.isArray(body.storyRoster) ? body.storyRoster : undefined,
        startDisplay: typeof body.startDisplay === 'string' ? body.startDisplay : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.get(`${base}/notes`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    return c.json({ items: ports.store.listNotes(resolved.value.projectId, resolved.value.access) });
  });

  app.post(`${base}/notes`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return c.json({ error: 'invalid-title' }, 400);
    const item = ports.store.createNote(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
      visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      pinned: body.pinned === true,
      links: Array.isArray(body.links) ? body.links : undefined,
      scope: typeof body.scope === 'string' ? body.scope : undefined,
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/notes/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const item = ports.store.updateNote(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      {
        title: typeof body.title === 'string' ? body.title : undefined,
        bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
        pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
        links: Array.isArray(body.links) ? body.links : undefined,
        archived: typeof body.archived === 'boolean' ? body.archived : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.get(`${base}/canvas`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    return c.json({ items: ports.store.listBoards(resolved.value.projectId, resolved.value.access) });
  });

  app.post(`${base}/canvas`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return c.json({ error: 'invalid-title' }, 400);
    const item = ports.store.createBoard(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      scope: typeof body.scope === 'string' ? body.scope : undefined,
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/canvas/:boardId`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const item = ports.store.updateBoard(
      c.req.param('boardId'),
      resolved.value.projectId,
      resolved.value.access,
      {
        background: typeof body.background === 'string' ? body.background : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
      },
    );
    if (!item) return c.json({ error: 'invalid-background' }, 400);
    return c.json({ item });
  });

  app.get(`${base}/canvas/:boardId`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const bundle = ports.store.getBoardBundle(
      c.req.param('boardId'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!bundle) return c.json({ error: 'not-found' }, 404);
    return c.json(bundle);
  });

  app.post(`${base}/canvas/:boardId/nodes`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const kind = typeof body.kind === 'string' ? body.kind : '';
    if (!kind || typeof body.x !== 'number' || typeof body.y !== 'number') {
      return c.json({ error: 'invalid-node' }, 400);
    }
    const item = ports.store.upsertCanvasNode(
      c.req.param('boardId'),
      resolved.value.projectId,
      resolved.value.access,
      {
        id: typeof body.id === 'string' ? body.id : undefined,
        kind,
        refId: typeof body.refId === 'string' ? body.refId : null,
        title: typeof body.title === 'string' ? body.title : undefined,
        body: typeof body.body === 'string' ? body.body : undefined,
        x: body.x,
        y: body.y,
        width: typeof body.width === 'number' ? body.width : undefined,
        height: typeof body.height === 'number' ? body.height : undefined,
        meta:
          body.meta && typeof body.meta === 'object'
            ? (body.meta as Record<string, unknown>)
            : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item }, 201);
  });

  app.delete(`${base}/canvas/:boardId/nodes/:nodeId`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const removed = ports.store.deleteCanvasNode(
      c.req.param('boardId'),
      resolved.value.projectId,
      resolved.value.access,
      c.req.param('nodeId'),
    );
    if (!removed) return c.json({ error: 'not-found' }, 404);
    return c.json({ ok: true });
  });

  app.post(`${base}/canvas/:boardId/edges`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const fromNodeId = typeof body.fromNodeId === 'string' ? body.fromNodeId : '';
    const toNodeId = typeof body.toNodeId === 'string' ? body.toNodeId : '';
    if (!fromNodeId || !toNodeId) return c.json({ error: 'invalid-edge' }, 400);
    const item = ports.store.createCanvasEdge(
      c.req.param('boardId'),
      resolved.value.projectId,
      resolved.value.access,
      {
        fromNodeId,
        toNodeId,
        label: typeof body.label === 'string' ? body.label : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item }, 201);
  });

  app.get(`${base}/quests`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    return c.json({
      items: ports.store.listQuests(resolved.value.projectId, resolved.value.access),
    });
  });

  app.get(`${base}/quests/:id`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const item = ports.store.getQuest(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.post(`${base}/quests`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return c.json({ error: 'invalid-title' }, 400);
    const item = ports.store.createQuest(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      description: typeof body.description === 'string' ? body.description : undefined,
      questType: typeof body.questType === 'string' ? body.questType : undefined,
      status: typeof body.status === 'string' ? body.status : undefined,
      giverKind: typeof body.giverKind === 'string' ? body.giverKind : null,
      giverId: typeof body.giverId === 'string' ? body.giverId : null,
      prerequisites: Array.isArray(body.prerequisites) ? body.prerequisites.map(String) : undefined,
      objectives: Array.isArray(body.objectives) ? body.objectives : undefined,
      rewardsDescription:
        typeof body.rewardsDescription === 'string' ? body.rewardsDescription : undefined,
      gmNotes: typeof body.gmNotes === 'string' ? body.gmNotes : undefined,
      visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
      links: Array.isArray(body.links) ? body.links : undefined,
    });
    return c.json({ item }, 201);
  });

  app.patch(`${base}/quests/:id`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const item = ports.store.updateQuest(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      {
        title: typeof body.title === 'string' ? body.title : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        questType: typeof body.questType === 'string' ? body.questType : undefined,
        status: typeof body.status === 'string' ? body.status : undefined,
        giverKind:
          body.giverKind === null
            ? null
            : typeof body.giverKind === 'string'
              ? body.giverKind
              : undefined,
        giverId:
          body.giverId === null
            ? null
            : typeof body.giverId === 'string'
              ? body.giverId
              : undefined,
        prerequisites: Array.isArray(body.prerequisites)
          ? body.prerequisites.map(String)
          : undefined,
        objectives: Array.isArray(body.objectives) ? body.objectives : undefined,
        rewardsDescription:
          typeof body.rewardsDescription === 'string' ? body.rewardsDescription : undefined,
        gmNotes: typeof body.gmNotes === 'string' ? body.gmNotes : undefined,
        visibility: typeof body.visibility === 'string' ? body.visibility : undefined,
        links: Array.isArray(body.links) ? body.links : undefined,
      },
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.post(`${base}/import/markdown`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const markdown = typeof body.markdown === 'string' ? body.markdown : '';
    const dryRun = body.dryRun !== false;
    if (!markdown.trim()) return c.json({ error: 'invalid-markdown' }, 400);
    const titleMatch = markdown.match(/^title:\s*"?([^"\n]+)"?/m) || markdown.match(/^#\s+(.+)$/m);
    const title = titleMatch?.[1]?.trim() || 'Importierter Artikel';
    const existing = ports.store
      .listArticles(resolved.value.projectId, resolved.value.access)
      .find((a) => a.title.toLowerCase() === title.toLowerCase());
    if (dryRun) {
      return c.json({
        preview: {
          title,
          action: existing ? 'skip-conflict' : 'create',
          conflictId: existing?.id ?? null,
        },
      });
    }
    if (existing) {
      return c.json({ error: 'conflict', conflictId: existing.id }, 409);
    }
    const bodyStart = markdown.indexOf('\n---\n');
    const content =
      bodyStart >= 0
        ? markdown.slice(bodyStart + 5).replace(/^#\s+.+\n+/, '').trim()
        : markdown.replace(/^#\s+.+\n+/, '').trim();
    const item = ports.store.createArticle(resolved.value.projectId, resolved.value.ownerUserId, {
      title,
      bodyMarkdown: content,
      status: 'draft',
      visibility: 'party',
    });
    return c.json({ item }, 201);
  });

  app.get(`${base}/proposals`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    return c.json({ items: ports.store.listProposals(resolved.value.projectId) });
  });

  app.post(`${base}/proposals`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const body = asRecord(json.body);
    const kind = typeof body.kind === 'string' ? body.kind : '';
    if (!kind || body.after === undefined) return c.json({ error: 'invalid-proposal' }, 400);
    const item = ports.store.createProposal(
      resolved.value.projectId,
      resolved.value.ownerUserId,
      {
        kind,
        targetId: typeof body.targetId === 'string' ? body.targetId : null,
        before: body.before,
        after: body.after,
        sources: Array.isArray(body.sources) ? body.sources : [],
      },
    );
    return c.json({ item }, 201);
  });

  app.post(`${base}/proposals/:id/confirm`, async (c) => {
    const json = await readJsonSafe(c);
    if (!json.ok) return c.json({ error: 'invalid-json' }, 400);
    const auth = await resolveActor(deps, c.req.raw.headers, json.body);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const body = asRecord(json.body);
    const revision = typeof body.revision === 'number' ? body.revision : 1;
    const result = ports.store.confirmProposal(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
      resolved.value.ownerUserId,
      revision,
    );
    if (!result.ok) return c.json({ error: result.error }, statusFor(result.error) as 409);
    return c.json(result);
  });

  app.post(`${base}/proposals/:id/dismiss`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const item = ports.store.dismissProposal(
      c.req.param('id'),
      resolved.value.projectId,
      resolved.value.access,
    );
    if (!item) return c.json({ error: 'not-found' }, 404);
    return c.json({ item });
  });

  app.get(`${base}/publish-preview`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
    const items = ports.store
      .listArticles(resolved.value.projectId, resolved.value.access)
      .filter((a) => a.publishStatus === 'approved' || a.visibility === 'public_candidate');
    return c.json({
      items: items.map((a) => ({
        id: a.id,
        title: a.title,
        summary: a.summary,
        status: a.status,
        publishStatus: a.publishStatus,
        updatedAt: a.updatedAt,
      })),
      packageVersion: 1,
      generatedAt: new Date().toISOString(),
    });
  });
}
