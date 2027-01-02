/**
 * Library HTTP routes: items & projects.
 * Location: server/src/api/library/items-projects-routes.ts
 */
import type { Hono } from 'hono';
import { libraryActorIds, resolveLibraryActor, type LibraryHttpDeps } from './shared.ts';

export function mountLibraryItemAndProjectRoutes(app: Hono, deps: LibraryHttpDeps): void {
  app.get('/api/v1/library/items', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.listCatalog) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const worldProfileIdRaw = c.req.query('worldProfileId');
    const worldProfileId =
      typeof worldProfileIdRaw === 'string' && worldProfileIdRaw.trim()
        ? worldProfileIdRaw.trim()
        : null;
    const queryRaw = c.req.query('query') ?? c.req.query('q');
    const query =
      typeof queryRaw === 'string' && queryRaw.trim() ? queryRaw.trim() : undefined;
    const includeArchived =
      c.req.query('includeArchived') === '1' ||
      c.req.query('includeArchived') === 'true';
    const originRaw = c.req.query('origin') ?? c.req.query('origins');
    const origins =
      typeof originRaw === 'string' && originRaw.trim()
        ? originRaw
            .split(',')
            .map((token) => token.trim())
            .filter(
              (token): token is 'standard' | 'personal' | 'world' =>
                token === 'standard' || token === 'personal' || token === 'world',
            )
        : undefined;
    const listed = deps.inventory.listCatalog(libraryActorIds(actorResult.actor), {
      worldProfileId,
      query,
      includeArchived: includeArchived || undefined,
      origins: origins && origins.length > 0 ? origins : undefined,
    });
    if (!listed.ok) {
      const status =
        listed.error === 'not-authorized'
          ? 403
          : listed.error === 'missing-actor'
            ? 401
            : 503;
      return c.json({ error: listed.error }, status);
    }
    return c.json({ items: listed.value }, 200);
  });

  app.post('/api/v1/library/items', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.createDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const draft = 'draft' in record && record.draft && typeof record.draft === 'object'
      ? (record.draft as Record<string, unknown>)
      : record;
    // Owner column is the session actor; linked solo ids are honored on list/read.
    const created = deps.inventory.createDefinition(actorResult.actor.actorId, {
      name: draft.name,
      origin: draft.origin,
      worldProfileId: draft.worldProfileId,
      payload: draft.payload,
    });
    if (!created.ok) {
      const status =
        created.error === 'not-authorized'
          ? 403
          : created.error === 'name-required' ||
              created.error === 'world-profile-required' ||
              created.error === 'origin-not-allowed'
            ? 422
            : 400;
      return c.json({ error: created.error }, status);
    }
    return c.json({ item: created.value }, 201);
  });

  /** CUT-06 — single item including archived (restore/workbench). */
  app.get('/api/v1/library/items/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.getDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const loaded = deps.inventory.getDefinition(
      libraryActorIds(actorResult.actor),
      c.req.param('id'),
    );
    if (!loaded.ok) {
      return c.json(
        { error: loaded.error },
        loaded.error === 'not-authorized' ? 403 : 400,
      );
    }
    if (!loaded.value) return c.json({ error: 'not-found' }, 404);
    return c.json({ item: loaded.value }, 200);
  });

  /** CUT-06 — update personal/world item definition (name/payload only). */
  app.patch('/api/v1/library/items/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.updateDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const draft =
      'draft' in record && record.draft && typeof record.draft === 'object'
        ? (record.draft as Record<string, unknown>)
        : record;
    const updated = deps.inventory.updateDefinition(
      libraryActorIds(actorResult.actor),
      c.req.param('id'),
      {
        name: draft.name,
        payload: draft.payload,
      },
    );
    if (!updated.ok) {
      const status =
        updated.error === 'not-authorized'
          ? 403
          : updated.error === 'not-found'
            ? 404
            : updated.error === 'name-required' || updated.error === 'invalid-payload'
              ? 422
              : 400;
      return c.json({ error: updated.error }, status);
    }
    return c.json({ item: updated.value }, 200);
  });

  app.post('/api/v1/library/items/:id/archive', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.setDefinitionStatus) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const archived = deps.inventory.setDefinitionStatus(
      libraryActorIds(actorResult.actor),
      c.req.param('id'),
      'archived',
    );
    if (!archived.ok) {
      return c.json(
        { error: archived.error },
        archived.error === 'not-authorized'
          ? 403
          : archived.error === 'not-found'
            ? 404
            : 400,
      );
    }
    return c.json({ item: archived.value }, 200);
  });

  app.post('/api/v1/library/items/:id/restore', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.setDefinitionStatus) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const restored = deps.inventory.setDefinitionStatus(
      libraryActorIds(actorResult.actor),
      c.req.param('id'),
      'active',
    );
    if (!restored.ok) {
      return c.json(
        { error: restored.error },
        restored.error === 'not-authorized'
          ? 403
          : restored.error === 'not-found'
            ? 404
            : 400,
      );
    }
    return c.json({ item: restored.value }, 200);
  });

  app.post('/api/v1/library/items/:id/fork', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.inventory?.forkDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const origin =
      record.origin === 'world' || record.scope === 'world'
        ? 'world'
        : record.origin === 'personal' || record.scope === 'personal'
          ? 'personal'
          : null;
    if (!origin) {
      return c.json({ error: 'origin-not-allowed' }, 422);
    }
    const worldProfileId =
      typeof record.worldProfileId === 'string' ? record.worldProfileId : null;
    const forked = deps.inventory.forkDefinition(
      libraryActorIds(actorResult.actor),
      c.req.param('id'),
      { origin, worldProfileId },
    );
    if (!forked.ok) {
      const status =
        forked.error === 'not-authorized'
          ? 403
          : forked.error === 'not-found'
            ? 404
            : forked.error === 'world-profile-required' ||
                forked.error === 'origin-not-allowed'
              ? 422
              : 400;
      return c.json({ error: forked.error }, status);
    }
    return c.json({ item: forked.value }, 201);
  });

  app.get('/api/v1/library/projects', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.project?.listOwnedProjects) {
      return c.json({ projects: [] }, 200);
    }
    const byId = new Map<
      string,
      {
        id: string;
        publicId: string | null;
        code: string;
        name: string;
        description: string | null;
        worldId: string;
        worldProfileId: string;
        defaultLookProfileId: string | null;
        allowPlayerCharacterLookOverride: boolean;
        sagaId: string | null;
        sagaVersionId: string | null;
        sagaTitle: string;
        sagaSlug: null;
        sagaOrigin: null;
        gmUserId: string;
        selfRole: string | null;
        isHost: boolean;
        hostOwnerUserId: string | null;
        status: string;
        memberCount: number;
        sessionCount: number;
        createdAt: string;
        updatedAt: string;
      }
    >();
    const actorIds = libraryActorIds(actorResult.actor);
    const isHost = deps.ops?.isHostOwnerActor(actorIds) ?? false;
    const hostOwnerUserId = deps.ops?.getHostMetadata()?.hostOwnerUserId ?? null;
    for (const ownerId of actorIds) {
      const listed = deps.project.listOwnedProjects(ownerId);
      if (!listed.ok) {
        return c.json({ error: listed.error }, 503);
      }
      for (const row of listed.value) {
        const selfRole = deps.project.getMemberRole(row.id, actorIds);
        byId.set(row.id, {
          id: row.id,
          publicId: row.publicId,
          code: row.code || '',
          name: row.title,
          description: row.description,
          worldId: row.worldId,
          worldProfileId: row.worldId,
          defaultLookProfileId: row.defaultLookProfileId,
          allowPlayerCharacterLookOverride: row.allowPlayerCharacterLookOverride,
          sagaId: row.sagaId || null,
          sagaVersionId: row.sagaVersionId || null,
          sagaTitle: row.title,
          sagaSlug: null,
          sagaOrigin: null,
          gmUserId: row.gmUserId,
          selfRole,
          isHost,
          hostOwnerUserId,
          status:
            row.status === 'paused' || row.status === 'completed' || row.status === 'archived'
              ? row.status
              : 'active',
          memberCount: 1,
          sessionCount: 0,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }
    }
    return c.json({ projects: [...byId.values()] }, 200);
  });
}
