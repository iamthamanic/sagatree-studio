/**
 * Lorekeeper HTTP handlers for calendars, ages, events, notes, canvas, quests, import, proposals, and publish.
 * Location: server/src/api/lorekeeper-routes-extras.ts
 */
import type { Context } from 'hono';
import {
  BASIC_VISIBILITY_ALLOWLIST,
  asRecord,
  normalizeBasicVisForStore,
  readJsonSafe,
  resolveActor,
  statusFor,
  type ActiveLorekeeperPorts,
  type LorekeeperHttpDeps,
} from './lorekeeper-routes-helpers.ts';

export function createLorekeeperExtraHandlers(
  deps: LorekeeperHttpDeps,
  ports: ActiveLorekeeperPorts,
) {
  return {
    async listCalendars(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      return c.json({
        calendars: ports.store.listCalendars(resolved.value.projectId),
        ages: ports.store.listAges(resolved.value.projectId),
        events: ports.store.listEvents(resolved.value.projectId, resolved.value.access),
      });
    },

    async createCalendar(c: Context) {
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
    },

    async createAge(c: Context) {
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
      if (!item) return c.json({ error: 'invalid-age-refs' }, 400);
      return c.json({ item }, 201);
    },

    async createEvent(c: Context) {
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
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const startSortKey = typeof body.startSortKey === 'string' ? body.startSortKey : '';
      if (!title || !startSortKey) return c.json({ error: 'invalid-event' }, 400);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      const item = ports.store.createEvent(resolved.value.projectId, resolved.value.ownerUserId, {
        title,
        description: typeof body.description === 'string' ? body.description : undefined,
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
        visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
        sourceSessionId: typeof body.sourceSessionId === 'string' ? body.sourceSessionId : null,
      });
      if (!item) return c.json({ error: 'invalid-event-refs' }, 400);
      return c.json({ item }, 201);
    },

    async listNotes(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      return c.json({ items: ports.store.listNotes(resolved.value.projectId, resolved.value.access) });
    },

    async createNote(c: Context) {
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
      const body = asRecord(json.body);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return c.json({ error: 'invalid-title' }, 400);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      if (!resolved.value.access.isGm && (requestedVis === 'gm' || requestedVis === 'gm_only')) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const item = ports.store.createNote(resolved.value.projectId, resolved.value.ownerUserId, {
        title,
        bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
        visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
        pinned: body.pinned === true,
        links: Array.isArray(body.links) ? body.links : undefined,
        scope: typeof body.scope === 'string' ? body.scope : undefined,
      });
      return c.json({ item }, 201);
    },

    async updateNote(c: Context) {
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
      const body = asRecord(json.body);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      if (!resolved.value.access.isGm && (requestedVis === 'gm' || requestedVis === 'gm_only')) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const item = ports.store.updateNote(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
        {
          title: typeof body.title === 'string' ? body.title : undefined,
          bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : undefined,
          tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
          visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
          pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
          links: Array.isArray(body.links) ? body.links : undefined,
          archived: typeof body.archived === 'boolean' ? body.archived : undefined,
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
    },

    async listBoards(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      return c.json({ items: ports.store.listBoards(resolved.value.projectId, resolved.value.access) });
    },

    async createBoard(c: Context) {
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
      const body = asRecord(json.body);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return c.json({ error: 'invalid-title' }, 400);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      if (!resolved.value.access.isGm && (requestedVis === 'gm' || requestedVis === 'gm_only')) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const item = ports.store.createBoard(resolved.value.projectId, resolved.value.ownerUserId, {
        title,
        visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
        scope: typeof body.scope === 'string' ? body.scope : undefined,
      });
      return c.json({ item }, 201);
    },

    async getBoardBundle(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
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
    },

    async upsertCanvasNode(c: Context) {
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
    },

    async createCanvasEdge(c: Context) {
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
    },

    async listQuests(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      return c.json({
        items: ports.store.listQuests(resolved.value.projectId, resolved.value.access),
      });
    },

    async getQuest(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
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
    },

    async createQuest(c: Context) {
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
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return c.json({ error: 'invalid-title' }, 400);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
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
        visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
        links: Array.isArray(body.links) ? body.links : undefined,
      });
      return c.json({ item }, 201);
    },

    async updateQuest(c: Context) {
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
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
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
          visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
          links: Array.isArray(body.links) ? body.links : undefined,
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
    },

    async importMarkdown(c: Context) {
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
      if (!item) return c.json({ error: 'invalid-article-refs' }, 400);
      return c.json({ item }, 201);
    },

    async listProposals(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      if (!resolved.value.access.isGm) return c.json({ error: 'not-authorized' }, 403);
      return c.json({ items: ports.store.listProposals(resolved.value.projectId) });
    },

    async createProposal(c: Context) {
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
    },

    async confirmProposal(c: Context) {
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
      const revision = typeof body.revision === 'number' ? body.revision : 1;
      const placeCandidates = ports.listWorldPlaceCandidates(
        auth.actor,
        resolved.value.worldId,
        true,
        sagaPublicId,
      );
      const allowedWorldPlaceIds = new Set(placeCandidates.map((p) => p.id));
      const result = ports.store.confirmProposal(
        c.req.param('id'),
        resolved.value.projectId,
        resolved.value.access,
        resolved.value.ownerUserId,
        revision,
        allowedWorldPlaceIds,
      );
      if (!result.ok) return c.json({ error: result.error }, statusFor(result.error) as 409);
      return c.json(result);
    },

    async dismissProposal(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false });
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
    },

    async publishPreview(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: true });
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
    },
  };
}
