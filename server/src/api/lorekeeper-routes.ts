/**
 * Lorekeeper HTTP adapters — saga-scoped wiki / graph / chronicle / notes / canvas / quests.
 * Location: server/src/api/lorekeeper-routes.ts
 */
import type { Hono } from 'hono';
import { createLorekeeperArticleHandlers } from './lorekeeper-routes-articles.ts';
import { createLorekeeperCanvasHandlers } from './lorekeeper-routes-canvas.ts';
import { createLorekeeperExtraHandlers } from './lorekeeper-routes-extras.ts';
import {
  LORE_RELATION_TYPES,
  asRecord,
  readJsonSafe,
  resolveActor,
  statusFor,
  type LorekeeperHttpDeps,
} from './lorekeeper-routes-helpers.ts';

export type { LorekeeperHttpDeps } from './lorekeeper-routes-helpers.ts';

export function mountLorekeeperHttpRoutes(app: Hono, deps: LorekeeperHttpDeps): void {
  const ports = deps.lorekeeper;
  if (!ports?.publicActivationAuthorized) return;

  const base = '/api/v1/sagas/:sagaPublicId/lorekeeper';
  const articles = createLorekeeperArticleHandlers(deps, ports);
  const canvas = createLorekeeperCanvasHandlers(deps, ports);
  const extras = createLorekeeperExtraHandlers(deps, ports);

  app.get(`${base}/bootstrap`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const sagaPublicId = c.req.param('sagaPublicId');
    const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const { projectId, worldId, access, ownerUserId } = resolved.value;
    const categories = ports.store.listCategories(projectId, access, ownerUserId);
    const entityTypes = ports.store.listEntityTypes(projectId);
    const worldSettings = ports.getWorldSettings(auth.actor, worldId);
    // Only GMs receive active member IDs for selected_players spoiler grants.
    const members = access.isGm ? ports.listActiveMembers(projectId) : [];
    return c.json({
      categories,
      entityTypes,
      relationTypes: LORE_RELATION_TYPES,
      worldSettings,
      members,
      access: { isGm: access.isGm, isMember: access.isMember },
    });
  });

  app.patch(`${base}/world-settings`, async (c) => {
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
    if (!resolved.value.worldId) return c.json({ error: 'missing-world' }, 404);
    const body = asRecord(json.body);
    const updated = ports.updateWorldSettings(auth.actor, resolved.value.worldId, {
      title: typeof body.title === 'string' ? body.title : undefined,
      settingGenre: typeof body.settingGenre === 'string' ? body.settingGenre : undefined,
      currencyLabel: typeof body.currencyLabel === 'string' ? body.currencyLabel : undefined,
      namingStyleTags: Array.isArray(body.namingStyleTags)
        ? body.namingStyleTags.filter((t): t is string => typeof t === 'string')
        : undefined,
    });
    if (!updated.ok) {
      return c.json({ error: updated.error }, statusFor(updated.error) as 403);
    }
    return c.json({ worldSettings: updated.value });
  });

  app.get(`${base}/mentions/candidates`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const sagaPublicId = c.req.param('sagaPublicId');
    const resolved = ports.resolveAccess(auth.actor, sagaPublicId);
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const q = c.req.query('q') ?? undefined;
    const placeCandidates = ports.listWorldPlaceCandidates(
      auth.actor,
      resolved.value.worldId,
      resolved.value.access.isGm,
      sagaPublicId,
    );
    const items = ports.store.listMentionCandidates(
      resolved.value.projectId,
      resolved.value.access,
      q,
      placeCandidates,
    );
    return c.json({ items });
  });

  app.get(`${base}/search`, async (c) => {
    const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
    if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
    const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
    if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
    const q = c.req.query('q') ?? '';
    return c.json(ports.store.search(resolved.value.projectId, resolved.value.access, q));
  });

  // Categories, entity types, wiki articles, and relationships
  app.get(`${base}/categories`, articles.listCategories);
  app.post(`${base}/categories`, articles.createCategory);
  app.patch(`${base}/categories/:id`, articles.updateCategory);
  app.get(`${base}/entity-types`, articles.listEntityTypes);
  app.post(`${base}/entity-types`, articles.createEntityType);
  app.patch(`${base}/entity-types/:id`, articles.updateEntityType);
  app.get(`${base}/articles`, articles.listArticles);
  app.get(`${base}/articles/:id`, articles.getArticle);
  app.post(`${base}/articles`, articles.createArticle);
  app.patch(`${base}/articles/:id`, articles.updateArticle);
  app.post(`${base}/articles/:id/reveal`, articles.revealArticle);
  app.get(`${base}/articles/:id/export.md`, articles.exportArticleMarkdown);
  app.get(`${base}/relationships`, articles.listRelationships);
  app.post(`${base}/relationships`, articles.createRelationship);
  app.patch(`${base}/relationships/:id`, articles.updateRelationship);
  app.post(`${base}/relationships/:id/reveal`, articles.revealRelationship);
  app.delete(`${base}/relationships/:id`, articles.deleteRelationship);

  // Calendars, ages, events, notes, canvas, quests, import, proposals, and publish preview
  app.get(`${base}/calendars`, extras.listCalendars);
  app.post(`${base}/calendars`, extras.createCalendar);
  app.post(`${base}/ages`, extras.createAge);
  app.post(`${base}/events`, extras.createEvent);
  app.patch(`${base}/events/:id`, extras.updateEvent);
  app.delete(`${base}/events/:id`, extras.deleteEvent);
  app.get(`${base}/notes`, extras.listNotes);
  app.post(`${base}/notes`, extras.createNote);
  app.patch(`${base}/notes/:id`, extras.updateNote);
  app.get(`${base}/canvas`, canvas.listBoards);
  app.post(`${base}/canvas`, canvas.createBoard);
  app.patch(`${base}/canvas/:boardId`, canvas.updateBoard);
  app.get(`${base}/canvas/:boardId`, canvas.getBoardBundle);
  app.post(`${base}/canvas/:boardId/nodes`, canvas.upsertCanvasNode);
  app.delete(`${base}/canvas/:boardId/nodes/:nodeId`, canvas.deleteCanvasNode);
  app.post(`${base}/canvas/:boardId/edges`, canvas.createCanvasEdge);
  app.delete(`${base}/canvas/:boardId/edges/:edgeId`, canvas.deleteCanvasEdge);
  app.get(`${base}/quests`, extras.listQuests);
  app.get(`${base}/quests/:id`, extras.getQuest);
  app.post(`${base}/quests`, extras.createQuest);
  app.patch(`${base}/quests/:id`, extras.updateQuest);
  app.post(`${base}/import/markdown`, extras.importMarkdown);
  app.get(`${base}/proposals`, extras.listProposals);
  app.post(`${base}/proposals`, extras.createProposal);
  app.post(`${base}/proposals/:id/confirm`, extras.confirmProposal);
  app.post(`${base}/proposals/:id/dismiss`, extras.dismissProposal);
  app.get(`${base}/publish-preview`, extras.publishPreview);
}
