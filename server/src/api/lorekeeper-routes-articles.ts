/**
 * Lorekeeper HTTP handlers for categories, entity types, wiki articles, and relationships.
 * Location: server/src/api/lorekeeper-routes-articles.ts
 */
import type { Context } from 'hono';
import {
  ARTICLE_VISIBILITY_ALLOWLIST,
  RELATIONSHIP_VISIBILITY_ALLOWLIST,
  asRecord,
  readJsonSafe,
  resolveActor,
  statusFor,
  validateVisibleToUserIds,
  type ActiveLorekeeperPorts,
  type LorekeeperHttpDeps,
} from './lorekeeper-routes-helpers.ts';

export function createLorekeeperArticleHandlers(
  deps: LorekeeperHttpDeps,
  ports: ActiveLorekeeperPorts,
) {
  return {
    async listCategories(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const { projectId, access, ownerUserId } = resolved.value;
      return c.json({ items: ports.store.listCategories(projectId, access, ownerUserId) });
    },

    async createCategory(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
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
    },

    async updateCategory(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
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
    },

    async listEntityTypes(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      return c.json({ items: ports.store.listEntityTypes(resolved.value.projectId) });
    },

    async createEntityType(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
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
      if (!item) return c.json({ error: 'invalid-refs' }, 400);
      return c.json({ item }, 201);
    },

    async updateEntityType(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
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
    },

    async listArticles(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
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
    },

    async getArticle(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const sagaPublicId = c.req.param('sagaPublicId');
      const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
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
      const placeCandidates = ports.listWorldPlaceCandidates(
        auth.actor,
        resolved.value.worldId,
        resolved.value.access.isGm,
        sagaPublicId,
      );
      const externalLabelByKey = new Map<string, string>();
      for (const p of placeCandidates) {
        externalLabelByKey.set(`${p.kind}:${p.id}`, p.label);
      }
      const mentions = ports.store.listArticleMentions(
        item.id,
        resolved.value.projectId,
        resolved.value.access,
        externalLabelByKey,
      );
      return c.json({ item, backlinks, mentions });
    },

    async createArticle(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const sagaPublicId = c.req.param('sagaPublicId');
      const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const body = asRecord(json.body);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return c.json({ error: 'invalid-title' }, 400);
      const requestedVisibility =
        typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVisibility !== undefined && !ARTICLE_VISIBILITY_ALLOWLIST.has(requestedVisibility)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      if (
        !resolved.value.access.isGm &&
        (requestedVisibility === 'gm' ||
          requestedVisibility === 'gm_only' ||
          requestedVisibility === 'selected_players' ||
          requestedVisibility === 'public_candidate')
      ) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const visibility = requestedVisibility;
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        resolved.value.access.isGm && visibility === 'selected_players'
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : [];
      const placeCandidates = ports.listWorldPlaceCandidates(
        auth.actor,
        resolved.value.worldId,
        resolved.value.access.isGm,
        sagaPublicId,
      );
      const item = ports.store.createArticle(
        resolved.value.projectId,
        resolved.value.ownerUserId,
        {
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
          visibleToUserIds,
          status: typeof body.status === 'string' ? body.status : undefined,
          scope: typeof body.scope === 'string' ? body.scope : undefined,
          worldId: resolved.value.worldId,
          externalMentionCandidates: placeCandidates,
        },
        resolved.value.access,
      );
      if (!item) return c.json({ error: 'invalid-article-refs' }, 400);
      return c.json({ item }, 201);
    },

    async updateArticle(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const sagaPublicId = c.req.param('sagaPublicId');
      const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const body = asRecord(json.body);
      const requestedVisibility =
        typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVisibility !== undefined && !ARTICLE_VISIBILITY_ALLOWLIST.has(requestedVisibility)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const currentArticle = ports.store.getArticle(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
      );
      if (!currentArticle) return c.json({ error: 'not-found' }, 404);
      if (
        !resolved.value.access.isGm &&
        !resolved.value.access.actorIds.includes(currentArticle.ownerUserId)
      ) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      if (
        !resolved.value.access.isGm &&
        requestedVisibility !== undefined &&
        requestedVisibility !== currentArticle.visibility &&
        (requestedVisibility === 'gm' ||
          requestedVisibility === 'gm_only' ||
          requestedVisibility === 'selected_players' ||
          requestedVisibility === 'public_candidate' ||
          currentArticle.visibility === 'selected_players')
      ) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        resolved.value.access.isGm && body.visibleToUserIds !== undefined
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : undefined;
      const placeCandidates = ports.listWorldPlaceCandidates(
        auth.actor,
        resolved.value.worldId,
        resolved.value.access.isGm,
        sagaPublicId,
      );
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
          visibility: requestedVisibility,
          visibleToUserIds,
          status: typeof body.status === 'string' ? body.status : undefined,
          publishStatus: typeof body.publishStatus === 'string' ? body.publishStatus : undefined,
          worldId: resolved.value.worldId,
          externalMentionCandidates: placeCandidates,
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
    },

    async revealArticle(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
      const body = asRecord(json.body);
      const visibility = typeof body.visibility === 'string' ? body.visibility : 'party';
      if (visibility !== 'party' && visibility !== 'selected_players' && visibility !== 'gm_only') {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        visibility === 'selected_players'
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : [];
      const item = ports.store.revealArticle(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
        { visibility, visibleToUserIds },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
    },

    async exportArticleMarkdown(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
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
      const safeFilename = item.id.replace(/[^a-zA-Z0-9._-]/g, '_');
      return c.body(md, 200, {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': `attachment; filename="${safeFilename}.md"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
    },

    async listRelationships(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const sagaPublicId = c.req.param('sagaPublicId');
      const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const kind = c.req.query('kind');
      const id = c.req.query('id');
      const focus = kind && id ? { kind, id } : undefined;
      const placeCandidates = resolved.value.access.isGm
        ? []
        : ports.listWorldPlaceCandidates(auth.actor, resolved.value.worldId, false, sagaPublicId);
      const externalVisibleKeys = new Set(placeCandidates.map((p) => `${p.kind}:${p.id}`));
      return c.json({
        items: ports.store.listRelationships(
          resolved.value.projectId,
          resolved.value.access,
          focus,
          externalVisibleKeys,
        ),
      });
    },

    async createRelationship(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const sagaPublicId = c.req.param('sagaPublicId');
      const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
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
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !RELATIONSHIP_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const placeCandidates =
        sourceKind === 'world_place' || targetKind === 'world_place'
          ? ports.listWorldPlaceCandidates(auth.actor, resolved.value.worldId, true, sagaPublicId)
          : [];
      const allowedPlaceIds = new Set(placeCandidates.map((p) => p.id));
      if (
        !ports.store.validateScopedEndpoint(resolved.value.projectId, sourceKind, sourceId, allowedPlaceIds) ||
        !ports.store.validateScopedEndpoint(resolved.value.projectId, targetKind, targetId, allowedPlaceIds)
      ) {
        return c.json({ error: 'invalid-relationship-endpoint' }, 400);
      }
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        body.visibleToUserIds !== undefined
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : undefined;
      const item = ports.store.createRelationship(
        resolved.value.projectId,
        resolved.value.ownerUserId,
        {
          sourceKind,
          sourceId,
          targetKind,
          targetId,
          relationType,
          label: typeof body.label === 'string' ? body.label : undefined,
          gmOnly: typeof body.gmOnly === 'boolean' ? body.gmOnly : undefined,
          symmetric: body.symmetric === true,
          description: typeof body.description === 'string' ? body.description : undefined,
          visibility: requestedVis,
          visibleToUserIds,
          worldId: resolved.value.worldId,
        },
        resolved.value.access,
      );
      return c.json({ item }, 201);
    },

    async updateRelationship(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
      const body = asRecord(json.body);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !RELATIONSHIP_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        body.visibleToUserIds !== undefined
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : undefined;
      const item = ports.store.updateRelationship(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
        {
          relationType: typeof body.relationType === 'string' ? body.relationType : undefined,
          label: typeof body.label === 'string' ? body.label : undefined,
          gmOnly: typeof body.gmOnly === 'boolean' ? body.gmOnly : undefined,
          description: typeof body.description === 'string' ? body.description : undefined,
          symmetric: typeof body.symmetric === 'boolean' ? body.symmetric : undefined,
          visibility: requestedVis,
          visibleToUserIds,
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
    },

    async revealRelationship(c: Context) {
      const json = await readJsonSafe(c);
      if (!json.ok) {
        return c.json(
          { error: json.status === 413 ? 'payload-too-large' : 'invalid-json' },
          json.status,
        );
      }
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false, body: json.body });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
      const body = asRecord(json.body);
      const visibility = typeof body.visibility === 'string' ? body.visibility : 'party';
      if (visibility !== 'party' && visibility !== 'selected_players' && visibility !== 'gm_only') {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const activeMemberIds = new Set(
        ports.listActiveMembers(resolved.value.projectId).map((m) => m.userId),
      );
      const visibleToUserIds =
        visibility === 'selected_players'
          ? validateVisibleToUserIds(body.visibleToUserIds, activeMemberIds)
          : [];
      const item = ports.store.revealRelationship(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
        { visibility, visibleToUserIds },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
    },

    async deleteRelationship(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
      const ok = ports.store.deleteRelationship(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
      );
      if (!ok) return c.json({ error: 'not-found' }, 404);
      return c.json({ ok: true });
    },
  };
}
