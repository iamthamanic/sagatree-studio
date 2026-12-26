/**
 * Lorekeeper HTTP handlers for canvas boards, nodes, and edges.
 * Location: server/src/api/lorekeeper-routes-canvas.ts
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

const CANVAS_NODE_KIND_ALLOWLIST = new Set([
  'text',
  'note',
  'lore_article',
  'character',
  'npc',
  'quest',
  'event',
  'image',
  'link',
  'group',
]);
const CANVAS_COLOR_ALLOWLIST = new Set(['gold', 'petrol', 'crimson', 'sage', 'slate']);
const CANVAS_META_TYPE_ALLOWLIST = new Set([
  'text',
  'sticky',
  'frame',
  'drawing',
  'entity',
  'lore_article',
  'world_place',
  'lore_quest',
  'npc',
  'character',
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_COORD = 100_000;
const MAX_DRAW_POINTS = 1000;

function isBoundedCoord(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
}

function sanitizeCanvasMeta(raw: unknown): Record<string, unknown> | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof src.nodeType === 'string' && CANVAS_META_TYPE_ALLOWLIST.has(src.nodeType)) {
    out.nodeType = src.nodeType;
  }
  if (typeof src.entityKind === 'string' && CANVAS_META_TYPE_ALLOWLIST.has(src.entityKind)) {
    out.entityKind = src.entityKind;
  }
  if (typeof src.color === 'string' && CANVAS_COLOR_ALLOWLIST.has(src.color)) {
    out.color = src.color;
  }
  if (typeof src.strokeColor === 'string' && HEX_COLOR_RE.test(src.strokeColor)) {
    out.strokeColor = src.strokeColor;
  }
  if (typeof src.strokeWidth === 'number' && Number.isFinite(src.strokeWidth)) {
    out.strokeWidth = Math.max(1, Math.min(24, src.strokeWidth));
  }
  if (Array.isArray(src.points)) {
    const pts: Array<{ x: number; y: number }> = [];
    for (const pt of src.points) {
      if (pts.length >= MAX_DRAW_POINTS) break;
      if (
        pt &&
        typeof pt === 'object' &&
        isBoundedCoord((pt as { x?: unknown }).x) &&
        isBoundedCoord((pt as { y?: unknown }).y)
      ) {
        pts.push({ x: (pt as { x: number }).x, y: (pt as { y: number }).y });
      }
    }
    out.points = pts;
  }
  return out;
}

export function createLorekeeperCanvasHandlers(
  deps: LorekeeperHttpDeps,
  ports: ActiveLorekeeperPorts,
) {
  return {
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
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
      if (!title) return c.json({ error: 'invalid-title' }, 400);
      const requestedVis = typeof body.visibility === 'string' ? body.visibility : undefined;
      if (requestedVis !== undefined && !BASIC_VISIBILITY_ALLOWLIST.has(requestedVis)) {
        return c.json({ error: 'invalid-visibility' }, 400);
      }
      if (!resolved.value.access.isGm && (requestedVis === 'gm' || requestedVis === 'gm_only')) {
        return c.json({ error: 'not-authorized' }, 403);
      }
      const item = ports.store.createBoard(
        resolved.value.projectId,
        resolved.value.ownerUserId,
        {
          title,
          visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
          scope: typeof body.scope === 'string' ? body.scope : undefined,
        },
        resolved.value.access,
      );
      return c.json({ item }, 201);
    },

    async updateBoard(c: Context) {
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
      if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim())) {
        return c.json({ error: 'invalid-title' }, 400);
      }
      let viewport: { x: number; y: number; zoom: number } | undefined;
      if (body.viewport !== undefined) {
        if (!body.viewport || typeof body.viewport !== 'object' || Array.isArray(body.viewport)) {
          return c.json({ error: 'invalid-viewport' }, 400);
        }
        const vp = body.viewport as Record<string, unknown>;
        if (
          !isBoundedCoord(vp.x) ||
          !isBoundedCoord(vp.y) ||
          typeof vp.zoom !== 'number' ||
          !Number.isFinite(vp.zoom) ||
          vp.zoom <= 0.1 ||
          vp.zoom > 5
        ) {
          return c.json({ error: 'invalid-viewport' }, 400);
        }
        viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
      }
      const item = ports.store.updateBoard(
        c.req.param('boardId'),
        resolved.value.projectId,
        resolved.value.access,
        {
          title: typeof body.title === 'string' ? body.title.trim().slice(0, 200) : undefined,
          visibility: requestedVis ? normalizeBasicVisForStore(requestedVis) : undefined,
          viewport,
          archived: typeof body.archived === 'boolean' ? body.archived : undefined,
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item });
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
      if (
        !kind ||
        !CANVAS_NODE_KIND_ALLOWLIST.has(kind) ||
        !isBoundedCoord(body.x) ||
        !isBoundedCoord(body.y)
      ) {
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
          title: typeof body.title === 'string' ? body.title.slice(0, 200) : undefined,
          body: typeof body.body === 'string' ? body.body.slice(0, 50_000) : undefined,
          x: body.x,
          y: body.y,
          width:
            typeof body.width === 'number' && Number.isFinite(body.width)
              ? Math.max(40, Math.min(2400, body.width))
              : undefined,
          height:
            typeof body.height === 'number' && Number.isFinite(body.height)
              ? Math.max(40, Math.min(2400, body.height))
              : undefined,
          meta: sanitizeCanvasMeta(body.meta),
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item }, 201);
    },

    async deleteCanvasNode(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const deleted = ports.store.deleteCanvasNode(
        c.req.param('boardId'),
        c.req.param('nodeId'),
        resolved.value.projectId,
        resolved.value.access,
      );
      if (!deleted) return c.json({ error: 'not-found' }, 404);
      return c.json({ ok: true });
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
      if (!fromNodeId || !toNodeId || fromNodeId === toNodeId) {
        return c.json({ error: 'invalid-edge' }, 400);
      }
      const item = ports.store.createCanvasEdge(
        c.req.param('boardId'),
        resolved.value.projectId,
        resolved.value.access,
        {
          id: typeof body.id === 'string' ? body.id : undefined,
          fromNodeId,
          toNodeId,
          label: typeof body.label === 'string' ? body.label.slice(0, 120) : undefined,
        },
      );
      if (!item) return c.json({ error: 'not-found' }, 404);
      return c.json({ item }, 201);
    },

    async deleteCanvasEdge(c: Context) {
      const auth = await resolveActor(deps, c.req.raw.headers, { allowSameOriginRead: false });
      if (!auth.ok) return c.json({ error: auth.error }, auth.status as 401);
      const resolved = ports.resolveAccess(auth.actor, c.req.param('sagaPublicId'));
      if (!resolved.ok) return c.json({ error: resolved.error }, statusFor(resolved.error) as 403);
      const deleted = ports.store.deleteCanvasEdge(
        c.req.param('boardId'),
        c.req.param('edgeId'),
        resolved.value.projectId,
        resolved.value.access,
      );
      if (!deleted) return c.json({ error: 'not-found' }, 404);
      return c.json({ ok: true });
    },
  };
}
