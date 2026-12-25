/**
 * Library HTTP routes: npc-creatures & npc-instances.
 * Location: server/src/api/library/npcs-routes.ts
 */
import type { Hono } from 'hono';
import { expandPortraitDisplayUrl, normalizePortraitStoragePath } from '../asset-routes.ts';
import { libraryActorIds, npcControllerErrorStatus, resolveLibraryActor, type LibraryHttpDeps } from './shared.ts';

export function mountLibraryNpcRoutes(app: Hono, deps: LibraryHttpDeps): void {
  app.get('/api/v1/library/npc-creatures', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.listDefinitions) {
      return c.json({ definitions: [] }, 200);
    }
    const scopeRaw = c.req.query('scope')?.trim() ?? '';
    const scope =
      scopeRaw === 'personal' ||
      scopeRaw === 'world' ||
      scopeRaw === 'core' ||
      scopeRaw === 'builtin'
        ? scopeRaw
        : undefined;
    const worldProfileIdRaw = c.req.query('worldProfileId');
    const worldProfileId =
      worldProfileIdRaw === undefined || worldProfileIdRaw === ''
        ? undefined
        : worldProfileIdRaw;
    const includeArchived = c.req.query('includeArchived') === '1';
    const listed = deps.npcCreature.listDefinitions(actorResult.actor, {
      ...(scope ? { scope } : {}),
      ...(worldProfileId !== undefined ? { worldProfileId } : {}),
      includeArchived,
    });
    if (!listed.ok) {
      return c.json({ error: listed.error }, 503);
    }
    return c.json({ definitions: listed.value }, 200);
  });

  /** CUT-03 — list adventure/session instances for a project. */
  app.get('/api/v1/library/npc-instances', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.listInstances) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const projectId = c.req.query('projectId')?.trim() ?? '';
    if (!projectId) return c.json({ error: 'P0001:missing project' }, 422);
    const listed = deps.npcCreature.listInstances(actorResult.actor, projectId);
    if (!listed.ok) {
      return c.json({ error: listed.error }, npcControllerErrorStatus(listed.error));
    }
    return c.json({ instances: listed.value }, 200);
  });

  /**
   * CUT-03 — spawn instance. Body mirrors planned domain spawn payload
   * (snapshot/runtime/displayName/sequenceNumber); actor is session-only.
   */
  app.post('/api/v1/library/npc-instances', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.spawnInstance) {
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
    const projectId = typeof record.projectId === 'string' ? record.projectId.trim() : '';
    const definitionId =
      typeof record.definitionId === 'string' ? record.definitionId.trim() : '';
    const instanceKind =
      typeof record.instanceKind === 'string' ? record.instanceKind.trim() : '';
    const displayName =
      typeof record.displayName === 'string' ? record.displayName : '';
    const sequenceNumber =
      typeof record.sequenceNumber === 'number' ? record.sequenceNumber : NaN;
    let sessionId: string | null = null;
    if (Object.prototype.hasOwnProperty.call(record, 'sessionId')) {
      if (record.sessionId === null) {
        sessionId = null;
      } else if (typeof record.sessionId === 'string') {
        sessionId = record.sessionId;
      } else {
        return c.json({ error: 'P0001:session does not belong to project' }, 422);
      }
    }
    if (!projectId || !definitionId) {
      return c.json({ error: 'P0001:missing project' }, 422);
    }
    const spawned = deps.npcCreature.spawnInstance(actorResult.actor, {
      projectId,
      definitionId,
      instanceKind,
      snapshot: record.snapshot,
      runtime: record.runtime,
      displayName,
      sequenceNumber,
      sessionId,
    });
    if (!spawned.ok) {
      return c.json({ error: spawned.error }, npcControllerErrorStatus(spawned.error));
    }
    return c.json({ instance: spawned.value }, 201);
  });

  /** CUT-03 — update instance runtime only (snapshot frozen). */
  app.patch('/api/v1/library/npc-instances/:instanceId/runtime', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.updateRuntime) {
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
    const updated = deps.npcCreature.updateRuntime(
      actorResult.actor,
      c.req.param('instanceId'),
      record.runtime,
    );
    if (!updated.ok) {
      return c.json({ error: updated.error }, npcControllerErrorStatus(updated.error));
    }
    return c.json({ instance: updated.value }, 200);
  });

  /** CUT-03 — remove instance (definition untouched). */
  app.delete('/api/v1/library/npc-instances/:instanceId', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.removeInstance) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const removed = deps.npcCreature.removeInstance(
      actorResult.actor,
      c.req.param('instanceId'),
    );
    if (!removed.ok) {
      return c.json({ error: removed.error }, npcControllerErrorStatus(removed.error));
    }
    return c.json({ ok: true, id: removed.value.id }, 200);
  });

  /** Single definition by id (includes archived when readable) — CUT-03 spawn resolve. */
  app.get('/api/v1/library/npc-creatures/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.getDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const loaded = deps.npcCreature.getDefinition(actorResult.actor, c.req.param('id'));
    if (!loaded.ok) {
      return c.json(
        { error: loaded.error },
        loaded.error === 'not-authorized' ? 403 : npcControllerErrorStatus(loaded.error),
      );
    }
    if (!loaded.value) {
      return c.json({ error: 'not-found' }, 404);
    }
    return c.json({ definition: loaded.value }, 200);
  });

  app.post('/api/v1/library/npc-creatures', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.createDefinition) {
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
    const scope = record.scope === 'world' ? 'world' : record.scope === 'personal' ? 'personal' : null;
    if (!scope) return c.json({ error: '22023' }, 422);
    const worldProfileId =
      typeof record.worldProfileId === 'string' ? record.worldProfileId : null;
    const draft = 'draft' in record ? record.draft : record;
    const created = deps.npcCreature.createDefinition(actorResult.actor, {
      scope,
      worldProfileId,
      draft,
    });
    if (!created.ok) {
      const status =
        created.error === 'not-authorized'
          ? 403
          : created.error === 'missing-world-profile' || created.error === '22023'
            ? 422
            : 400;
      return c.json({ error: created.error }, status);
    }
    return c.json({ definition: created.value }, 201);
  });

  app.patch('/api/v1/library/npc-creatures/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.updateDefinition) {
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
    const draft = 'draft' in record ? record.draft : record;
    const updated = deps.npcCreature.updateDefinition(
      actorResult.actor,
      c.req.param('id'),
      draft,
    );
    if (!updated.ok) {
      return c.json(
        { error: updated.error },
        updated.error === 'not-authorized'
          ? 403
          : updated.error === 'not-found'
            ? 404
            : 400,
      );
    }
    return c.json({ definition: updated.value }, 200);
  });

  app.post('/api/v1/library/npc-creatures/:id/archive', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.archiveDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const archived = deps.npcCreature.archiveDefinition(
      actorResult.actor,
      c.req.param('id'),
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
    return c.json({ definition: archived.value }, 200);
  });

  /** CUT-02b — restore archived definition (owner / world-edit ACL). */
  app.post('/api/v1/library/npc-creatures/:id/restore', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.restoreDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const restored = deps.npcCreature.restoreDefinition(
      actorResult.actor,
      c.req.param('id'),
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
    return c.json({ definition: restored.value }, 200);
  });

  /**
   * CUT-02b — duplicate readable definition into a new personal row.
   * Core/builtin packs without a DB row stay FE create-path; this route is for persisted defs.
   */
  app.post('/api/v1/library/npc-creatures/:id/duplicate', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.duplicateDefinition) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const duplicated = deps.npcCreature.duplicateDefinition(
      actorResult.actor,
      c.req.param('id'),
    );
    if (!duplicated.ok) {
      return c.json(
        { error: duplicated.error },
        duplicated.error === 'not-authorized'
          ? 403
          : duplicated.error === 'not-found'
            ? 404
            : duplicated.error === 'P0001:invalid definition id'
              ? 422
              : 400,
      );
    }
    return c.json({ definition: duplicated.value }, 201);
  });

  /** CUT-02 — load controller assignment for a campaign + definition. */
  app.get('/api/v1/library/npc-creatures/:id/controller', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.getControllerAssignment) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const projectId = c.req.query('projectId')?.trim() ?? '';
    if (!projectId) return c.json({ error: 'P0001:missing project' }, 422);
    const loaded = deps.npcCreature.getControllerAssignment(
      actorResult.actor,
      projectId,
      c.req.param('id'),
    );
    if (!loaded.ok) {
      return c.json({ error: loaded.error }, npcControllerErrorStatus(loaded.error));
    }
    return c.json({ assignment: loaded.value }, 200);
  });

  /**
   * CUT-02 — assign or clear controller (nullable controllerUserId = clear).
   * Body: { projectId, controllerUserId: string | null }. Actor is session-only.
   */
  app.post('/api/v1/library/npc-creatures/:id/controller', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.npcCreature?.assignController) {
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
    const projectId = typeof record.projectId === 'string' ? record.projectId.trim() : '';
    if (!projectId) return c.json({ error: 'P0001:missing project' }, 422);
    const hasControllerKey = Object.prototype.hasOwnProperty.call(record, 'controllerUserId');
    if (!hasControllerKey) {
      return c.json({ error: 'P0001:invalid controller id' }, 422);
    }
    const rawController = record.controllerUserId;
    let controllerUserId: string | null;
    if (rawController === null) {
      controllerUserId = null;
    } else if (typeof rawController === 'string') {
      controllerUserId = rawController;
    } else {
      return c.json({ error: 'P0001:invalid controller id' }, 422);
    }
    const assigned = deps.npcCreature.assignController(
      actorResult.actor,
      projectId,
      c.req.param('id'),
      controllerUserId,
    );
    if (!assigned.ok) {
      return c.json({ error: assigned.error }, npcControllerErrorStatus(assigned.error));
    }
    return c.json({ assignment: assigned.value }, 200);
  });

}
