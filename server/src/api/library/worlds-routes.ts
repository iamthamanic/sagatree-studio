/**
 * Library HTTP routes: worlds.
 * Location: server/src/api/library/worlds-routes.ts
 */
import type { Hono } from 'hono';
import { resolveLibraryActor, type LibraryHttpDeps } from './shared.ts';

export function mountLibraryWorldRoutes(app: Hono, deps: LibraryHttpDeps): void {
  app.get('/api/v1/library/worlds', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.world?.read?.listOwnedWorlds) {
      return c.json({ worlds: [] }, 200);
    }
    const listed = deps.world.read.listOwnedWorlds(actorResult.actor);
    if (!listed.ok) {
      return c.json({ error: listed.error }, 503);
    }
    return c.json({ worlds: listed.value }, 200);
  });

  /** CUT-10 — authorized world profile by WO- public id. */
  app.get('/api/v1/library/worlds/by-public-id/:publicId', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.world?.read?.getWorldByPublicId) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const lookedUp = deps.world.read.getWorldByPublicId(
      actorResult.actor,
      c.req.param('publicId'),
    );
    if (!lookedUp.ok) {
      return c.json(
        { error: lookedUp.error },
        lookedUp.error === 'world-not-found' || lookedUp.error === 'missing-world'
          ? 404
          : lookedUp.error === 'not-authorized'
            ? 404
            : 400,
      );
    }
    return c.json({ world: lookedUp.value }, 200);
  });

  app.post('/api/v1/library/worlds', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.world?.createOwnedWorld) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
    const title = typeof record.name === 'string' ? record.name : typeof record.title === 'string' ? record.title : '';
    const settingsInput =
      record.settingGenre !== undefined ||
      record.currencyLabel !== undefined ||
      record.namingStyleTags !== undefined
        ? {
            settingGenre: typeof record.settingGenre === 'string' ? record.settingGenre : undefined,
            currencyLabel: typeof record.currencyLabel === 'string' ? record.currencyLabel : undefined,
            namingStyleTags: Array.isArray(record.namingStyleTags)
              ? record.namingStyleTags.filter((t): t is string => typeof t === 'string')
              : undefined,
          }
        : undefined;
    const created = deps.world.createOwnedWorld(actorResult.actor, title, settingsInput);
    if (!created.ok) {
      return c.json({ error: created.error }, 400);
    }
    return c.json({ world: created.value }, 201);
  });

  app.patch('/api/v1/library/worlds/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.world?.updateOwnedWorld) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
    const titleRaw =
      typeof record.name === 'string'
        ? record.name
        : typeof record.title === 'string'
          ? record.title
          : undefined;
    const hasSettingsPatch =
      record.settingGenre !== undefined ||
      record.currencyLabel !== undefined ||
      record.namingStyleTags !== undefined;
    const updated = deps.world.updateOwnedWorld(
      actorResult.actor,
      c.req.param('id'),
      hasSettingsPatch
        ? {
            title: titleRaw,
            settingGenre: typeof record.settingGenre === 'string' ? record.settingGenre : undefined,
            currencyLabel: typeof record.currencyLabel === 'string' ? record.currencyLabel : undefined,
            namingStyleTags: Array.isArray(record.namingStyleTags)
              ? record.namingStyleTags.filter((t): t is string => typeof t === 'string')
              : undefined,
          }
        : (titleRaw ?? ''),
    );
    if (!updated.ok) {
      return c.json(
        { error: updated.error },
        updated.error === 'not-authorized' ? 403 : updated.error === 'world-not-found' ? 404 : 400,
      );
    }
    return c.json({ world: updated.value }, 200);
  });

  app.delete('/api/v1/library/worlds/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.world?.deleteOwnedWorld) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const deleted = deps.world.deleteOwnedWorld(actorResult.actor, c.req.param('id'));
    if (!deleted.ok) {
      return c.json(
        { error: deleted.error },
        deleted.error === 'not-authorized' ? 403 : deleted.error === 'world-not-found' ? 404 : 400,
      );
    }
    return c.json({ ok: true }, 200);
  });

  /**
   * CUT-02b — list definitions with optional filters.
   * Query: scope, worldProfileId, includeArchived=1 (world catalog restore UI).
   */
}
