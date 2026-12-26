/**
 * Lorekeeper calendars, ages, events, notes, and canvas boards store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-chronicle-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  canSee,
  effectiveVisibility,
  mapAge,
  mapBoard,
  mapCalendar,
  mapEdge,
  mapEvent,
  mapNode,
  mapNote,
  normalizeBasicVisibility,
  nowIso,
  parseStringArrayJson,
  type LoreAccess,
} from './lorekeeper-store-shared.ts';

export function createLorekeeperChronicleStore(db: HostDatabase) {
  function listCalendars(projectId: string) {
    return (
      db
        .prepare(`SELECT * FROM lore_calendars WHERE project_id = ? ORDER BY name ASC`)
        .all(projectId) as Record<string, unknown>[]
    ).map(mapCalendar);
  }

  function createCalendar(
    projectId: string,
    ownerUserId: string,
    input: {
      name: string;
      epochLabel?: string;
      months?: unknown[];
      weekdays?: string[];
      leapRules?: Record<string, unknown>;
    },
  ) {
    const ts = nowIso();
    const id = `lk-cal-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_calendars
        (id, world_id, project_id, scope, owner_user_id, name, epoch_label, months_json, weekdays_json, leap_rules_json, created_at, updated_at)
       VALUES (?, NULL, ?, 'saga', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      projectId,
      ownerUserId,
      input.name.trim(),
      input.epochLabel?.trim() ?? '',
      JSON.stringify(
        input.months ?? [
          { name: 'Erster Mond', days: 30 },
          { name: 'Zweiter Mond', days: 30 },
          { name: 'Dritter Mond', days: 30 },
          { name: 'Vierter Mond', days: 30 },
        ],
      ),
      JSON.stringify(input.weekdays ?? ['Tag 1', 'Tag 2', 'Tag 3', 'Tag 4', 'Tag 5', 'Tag 6', 'Tag 7']),
      JSON.stringify(input.leapRules ?? {}),
      ts,
      ts,
    );
    return mapCalendar(
      db.prepare(`SELECT * FROM lore_calendars WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function listAges(projectId: string) {
    return (
      db
        .prepare(`SELECT * FROM lore_ages WHERE project_id = ? ORDER BY start_sort_key ASC`)
        .all(projectId) as Record<string, unknown>[]
    ).map(mapAge);
  }

  function createAge(
    projectId: string,
    input: {
      calendarId: string;
      name: string;
      description?: string;
      startSortKey: string;
      endSortKey?: string | null;
      colorToken?: string;
    },
  ) {
    const cal = db
      .prepare(`SELECT 1 FROM lore_calendars WHERE id = ? AND project_id = ? LIMIT 1`)
      .get(input.calendarId, projectId);
    if (!cal) return null;
    const ts = nowIso();
    const id = `lk-age-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_ages
        (id, calendar_id, world_id, project_id, name, description, start_sort_key, end_sort_key, color_token, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.calendarId,
      projectId,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.startSortKey,
      input.endSortKey ?? null,
      input.colorToken ?? 'primary',
      ts,
      ts,
    );
    return mapAge(db.prepare(`SELECT * FROM lore_ages WHERE id = ?`).get(id) as Record<string, unknown>);
  }

  function listEvents(projectId: string, access: LoreAccess) {
    return (
      db
        .prepare(`SELECT * FROM lore_events WHERE project_id = ? ORDER BY start_sort_key ASC LIMIT 1000`)
        .all(projectId) as Record<string, unknown>[]
    )
      .map(mapEvent)
      .filter((e) => canSee(e.visibility, e.ownerUserId, access));
  }

  function createEvent(
    projectId: string,
    ownerUserId: string,
    input: {
      title: string;
      description?: string;
      eventType?: string;
      calendarId?: string | null;
      ageId?: string | null;
      startSortKey: string;
      endSortKey?: string | null;
      startDisplay?: string;
      endDisplay?: string | null;
      fuzzy?: boolean;
      participants?: unknown[];
      tags?: string[];
      visibility?: string;
      sourceSessionId?: string | null;
      scope?: string;
    },
  ) {
    const calendarId = input.calendarId?.trim() || null;
    const ageId = input.ageId?.trim() || null;
    if (calendarId) {
      const cal = db
        .prepare(`SELECT 1 FROM lore_calendars WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(calendarId, projectId);
      if (!cal) return null;
    }
    if (ageId) {
      const age = db
        .prepare(`SELECT 1 FROM lore_ages WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(ageId, projectId);
      if (!age) return null;
    }
    if (input.sourceSessionId) {
      const dup = db
        .prepare(`SELECT id FROM lore_events WHERE project_id = ? AND source_session_id = ? LIMIT 1`)
        .get(projectId, input.sourceSessionId) as { id: string } | undefined;
      if (dup) {
        return mapEvent(
          db.prepare(`SELECT * FROM lore_events WHERE id = ?`).get(dup.id) as Record<
            string,
            unknown
          >,
        );
      }
    }
    const ts = nowIso();
    const id = `lk-evt-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_events
        (id, world_id, project_id, scope, owner_user_id, calendar_id, age_id, title, description, event_type,
         start_sort_key, end_sort_key, start_display, end_display, fuzzy, participants_json, tags_json,
         visibility, source_session_id, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      projectId,
      input.scope === 'personal' || input.scope === 'world' ? input.scope : 'saga',
      ownerUserId,
      calendarId,
      ageId,
      input.title.trim(),
      input.description?.trim() ?? '',
      input.eventType ?? 'history',
      input.startSortKey,
      input.endSortKey ?? null,
      input.startDisplay ?? input.startSortKey,
      input.endDisplay ?? null,
      input.fuzzy ? 1 : 0,
      JSON.stringify(input.participants ?? []),
      JSON.stringify(input.tags ?? []),
      normalizeBasicVisibility(input.visibility, 'party'),
      input.sourceSessionId ?? null,
      ts,
      ts,
    );
    return mapEvent(
      db.prepare(`SELECT * FROM lore_events WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function updateEvent(
    id: string,
    projectId: string,
    access: LoreAccess,
    patch: Partial<{
      title: string;
      description: string;
      eventType: string;
      calendarId: string | null;
      ageId: string | null;
      startSortKey: string;
      endSortKey: string | null;
      startDisplay: string;
      endDisplay: string | null;
      fuzzy: boolean;
      tags: string[];
      visibility: string;
    }>,
  ) {
    if (!access.isGm) return null;
    const row = db
      .prepare(`SELECT * FROM lore_events WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const existing = mapEvent(row);
    const rawCal = patch.calendarId === undefined ? existing.calendarId : patch.calendarId;
    const nextCalendarId = rawCal?.trim() || null;
    if (nextCalendarId) {
      const cal = db
        .prepare(`SELECT 1 FROM lore_calendars WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(nextCalendarId, projectId);
      if (!cal) return null;
    }
    const rawAge = patch.ageId === undefined ? existing.ageId : patch.ageId;
    const nextAgeId = rawAge?.trim() || null;
    if (nextAgeId) {
      const age = db
        .prepare(`SELECT 1 FROM lore_ages WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(nextAgeId, projectId);
      if (!age) return null;
    }
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) return null;
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_events SET
        calendar_id = ?, age_id = ?, title = ?, description = ?, event_type = ?,
        start_sort_key = ?, end_sort_key = ?, start_display = ?, end_display = ?,
        fuzzy = ?, tags_json = ?, visibility = ?, updated_at = ?
       WHERE id = ? AND project_id = ?`,
    ).run(
      nextCalendarId ?? null,
      nextAgeId ?? null,
      nextTitle,
      patch.description !== undefined ? patch.description.trim() : existing.description,
      patch.eventType ?? existing.eventType,
      patch.startSortKey ?? existing.startSortKey,
      patch.endSortKey === undefined ? existing.endSortKey : patch.endSortKey,
      patch.startDisplay ?? existing.startDisplay,
      patch.endDisplay === undefined ? existing.endDisplay : patch.endDisplay,
      patch.fuzzy === undefined ? (existing.fuzzy ? 1 : 0) : patch.fuzzy ? 1 : 0,
      JSON.stringify(patch.tags ?? existing.tags),
      patch.visibility === undefined
        ? existing.visibility
        : normalizeBasicVisibility(patch.visibility, 'party'),
      ts,
      id,
      projectId,
    );
    return mapEvent(
      db.prepare(`SELECT * FROM lore_events WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function deleteEvent(id: string, projectId: string, access: LoreAccess): boolean {
    if (!access.isGm) return false;
    const res = db
      .prepare(`DELETE FROM lore_events WHERE id = ? AND project_id = ?`)
      .run(id, projectId) as { changes?: number };
    return Number(res.changes ?? 0) > 0;
  }

  function listNotes(projectId: string, access: LoreAccess) {
    return (
      db
        .prepare(
          `SELECT * FROM lore_notes WHERE project_id = ? AND archived = 0 ORDER BY pinned DESC, updated_at DESC LIMIT 500`,
        )
        .all(projectId) as Record<string, unknown>[]
    )
      .map(mapNote)
      .filter((n) => canSee(n.visibility, n.ownerUserId, access));
  }

  function createNote(
    projectId: string,
    ownerUserId: string,
    input: {
      title: string;
      bodyMarkdown?: string;
      tags?: string[];
      visibility?: string;
      pinned?: boolean;
      links?: unknown[];
      scope?: string;
    },
  ) {
    const ts = nowIso();
    const id = `lk-note-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_notes
        (id, world_id, project_id, scope, owner_user_id, title, body_markdown, tags_json, pinned, visibility, links_json, archived, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      projectId,
      input.scope === 'saga' || input.scope === 'world' ? input.scope : 'personal',
      ownerUserId,
      input.title.trim(),
      input.bodyMarkdown ?? '',
      JSON.stringify(input.tags ?? []),
      input.pinned ? 1 : 0,
      normalizeBasicVisibility(input.visibility, 'private'),
      JSON.stringify(input.links ?? []),
      ts,
      ts,
    );
    return mapNote(db.prepare(`SELECT * FROM lore_notes WHERE id = ?`).get(id) as Record<string, unknown>);
  }

  function updateNote(
    id: string,
    projectId: string,
    access: LoreAccess,
    patch: Partial<{
      title: string;
      bodyMarkdown: string;
      tags: string[];
      visibility: string;
      pinned: boolean;
      links: unknown[];
      archived: boolean;
    }>,
  ) {
    const row = db
      .prepare(`SELECT * FROM lore_notes WHERE id = ? AND project_id = ? AND archived = 0`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const existing = mapNote(row);
    if (!canSee(existing.visibility, existing.ownerUserId, access)) return null;
    if (!access.isGm && !access.actorIds.includes(existing.ownerUserId)) return null;
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) return null;
    const nextVisibility =
      patch.visibility === undefined
        ? existing.visibility
        : normalizeBasicVisibility(patch.visibility, 'private');
    if (!access.isGm && nextVisibility === 'gm' && existing.visibility !== 'gm') {
      return null;
    }
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_notes SET
        title = ?, body_markdown = ?, tags_json = ?, pinned = ?, visibility = ?, links_json = ?, archived = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND archived = 0`,
    ).run(
      nextTitle,
      patch.bodyMarkdown ?? existing.bodyMarkdown,
      JSON.stringify(patch.tags ?? existing.tags),
      patch.pinned === undefined ? (existing.pinned ? 1 : 0) : patch.pinned ? 1 : 0,
      nextVisibility,
      JSON.stringify(patch.links ?? existing.links),
      patch.archived === undefined ? (existing.archived ? 1 : 0) : patch.archived ? 1 : 0,
      ts,
      id,
      projectId,
    );
    return mapNote(
      db.prepare(`SELECT * FROM lore_notes WHERE id = ? AND project_id = ?`).get(id, projectId) as Record<
        string,
        unknown
      >,
    );
  }

  function listBoards(projectId: string, access: LoreAccess) {
    return (
      db
        .prepare(
          `SELECT * FROM lore_canvas_boards WHERE project_id = ? AND archived = 0 ORDER BY updated_at DESC LIMIT 200`,
        )
        .all(projectId) as Record<string, unknown>[]
    )
      .map(mapBoard)
      .filter((b) => canSee(b.visibility, b.ownerUserId, access));
  }

  function createBoard(
    projectId: string,
    ownerUserId: string,
    input: { title: string; visibility?: string; scope?: string },
    access?: LoreAccess,
  ) {
    const ts = nowIso();
    const id = `lk-board-${randomUUID()}`;
    const safeScope =
      access?.isGm && (input.scope === 'saga' || input.scope === 'world')
        ? input.scope
        : input.scope === 'saga'
          ? 'saga'
          : 'personal';
    db.prepare(
      `INSERT INTO lore_canvas_boards
        (id, world_id, project_id, scope, owner_user_id, title, visibility, viewport_json, archived, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, '{"x":0,"y":0,"zoom":1}', 0, ?, ?)`,
    ).run(
      id,
      projectId,
      safeScope,
      ownerUserId,
      input.title.trim(),
      normalizeBasicVisibility(input.visibility, 'private'),
      ts,
      ts,
    );
    return mapBoard(
      db.prepare(`SELECT * FROM lore_canvas_boards WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function updateBoard(
    boardId: string,
    projectId: string,
    access: LoreAccess,
    patch: Partial<{
      title: string;
      visibility: string;
      viewport: { x: number; y: number; zoom: number };
      archived: boolean;
    }>,
  ) {
    const row = db
      .prepare(`SELECT * FROM lore_canvas_boards WHERE id = ? AND project_id = ? AND archived = 0`)
      .get(boardId, projectId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const existing = mapBoard(row);
    if (!canSee(existing.visibility, existing.ownerUserId, access)) return null;
    if (!access.isGm && !access.actorIds.includes(existing.ownerUserId)) return null;
    const nextVisibility =
      patch.visibility === undefined
        ? existing.visibility
        : normalizeBasicVisibility(patch.visibility, 'private');
    if (!access.isGm && nextVisibility === 'gm' && existing.visibility !== 'gm') {
      return null;
    }
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) return null;
    const nextViewport = patch.viewport ?? existing.viewport;
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_canvas_boards SET
        title = ?, visibility = ?, viewport_json = ?, archived = ?, updated_at = ?
       WHERE id = ? AND project_id = ?`,
    ).run(
      nextTitle,
      nextVisibility,
      JSON.stringify(nextViewport),
      patch.archived === undefined ? (existing.archived ? 1 : 0) : patch.archived ? 1 : 0,
      ts,
      boardId,
      projectId,
    );
    return mapBoard(
      db.prepare(`SELECT * FROM lore_canvas_boards WHERE id = ?`).get(boardId) as Record<
        string,
        unknown
      >,
    );
  }

  function deleteCanvasNode(
    boardId: string,
    nodeId: string,
    projectId: string,
    access: LoreAccess,
  ): boolean {
    const bundle = getBoardBundle(boardId, projectId, access);
    if (!bundle) return false;
    if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return false;
    const exists = db
      .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? AND board_id = ? LIMIT 1`)
      .get(nodeId, boardId);
    if (!exists) return false;
    db.exec('SAVEPOINT lore_delete_node');
    try {
      db.prepare(
        `DELETE FROM lore_canvas_edges WHERE board_id = ? AND (from_node_id = ? OR to_node_id = ?)`,
      ).run(boardId, nodeId, nodeId);
      const res = db
        .prepare(`DELETE FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
        .run(nodeId, boardId) as { changes?: number };
      const deleted = Number(res.changes ?? 0) > 0;
      if (deleted) {
        db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ? AND project_id = ?`).run(
          nowIso(),
          boardId,
          projectId,
        );
      }
      db.exec('RELEASE SAVEPOINT lore_delete_node');
      return deleted;
    } catch (err) {
      try {
        db.exec('ROLLBACK TO SAVEPOINT lore_delete_node');
        db.exec('RELEASE SAVEPOINT lore_delete_node');
      } catch {
        /* ignore rollback failure */
      }
      throw err;
    }
  }

  function deleteCanvasEdge(
    boardId: string,
    edgeId: string,
    projectId: string,
    access: LoreAccess,
  ): boolean {
    const bundle = getBoardBundle(boardId, projectId, access);
    if (!bundle) return false;
    if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return false;
    const res = db
      .prepare(`DELETE FROM lore_canvas_edges WHERE id = ? AND board_id = ?`)
      .run(edgeId, boardId) as { changes?: number };
    const deleted = Number(res.changes ?? 0) > 0;
    if (deleted) {
      db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ?`).run(
        nowIso(),
        boardId,
      );
    }
    return deleted;
  }

  function checkArticleAccess(refId: string, projectId: string, access: LoreAccess) {
    const row = db
      .prepare(`SELECT visibility, reveal_scope, visible_to_user_ids_json, owner_user_id FROM lore_articles WHERE id = ? AND project_id = ? LIMIT 1`)
      .get(refId, projectId) as Record<string, unknown> | undefined;
    if (!row) return { visible: false, vis: 'gm_only' };
    const vis = effectiveVisibility(row);
    const visible = canSee(vis, String(row.owner_user_id ?? ''), access, parseStringArrayJson(row.visible_to_user_ids_json));
    return { visible, vis };
  }

  function getBoardBundle(boardId: string, projectId: string, access: LoreAccess) {
    const boardRow = db
      .prepare(`SELECT * FROM lore_canvas_boards WHERE id = ? AND project_id = ? AND archived = 0`)
      .get(boardId, projectId) as Record<string, unknown> | undefined;
    if (!boardRow) return null;
    const board = mapBoard(boardRow);
    if (!canSee(board.visibility, board.ownerUserId, access)) return null;
    const nodes = (
      db
        .prepare(`SELECT * FROM lore_canvas_nodes WHERE board_id = ? LIMIT 500`)
        .all(boardId) as Record<string, unknown>[]
    ).map((row) => {
      const node = mapNode(row);
      if (access.isGm || !node.refId) return node;
      // Zero-Spoilers redaction for linked articles/quests whose visibility restricts this actor.
      if (node.kind === 'lore_article') {
        if (!checkArticleAccess(node.refId, projectId, access).visible) {
          return { ...node, refId: null, title: '🔒', body: '' };
        }
      } else if (node.kind === 'quest') {
        const q = db
          .prepare(`SELECT visibility, owner_user_id FROM lore_quests WHERE id = ? AND project_id = ? LIMIT 1`)
          .get(node.refId, projectId) as Record<string, unknown> | undefined;
        if (!q || !canSee(String(q.visibility ?? 'gm'), String(q.owner_user_id ?? ''), access)) {
          return { ...node, refId: null, title: '🔒', body: '' };
        }
      }
      return node;
    });
    const edges = (
      db
        .prepare(`SELECT * FROM lore_canvas_edges WHERE board_id = ? LIMIT 1000`)
        .all(boardId) as Record<string, unknown>[]
    ).map(mapEdge);
    return { board, nodes, edges };
  }

  function upsertCanvasNode(
    boardId: string,
    projectId: string,
    access: LoreAccess,
    input: {
      id?: string;
      kind: string;
      refId?: string | null;
      title?: string;
      body?: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
      meta?: Record<string, unknown>;
    },
  ) {
    const bundle = getBoardBundle(boardId, projectId, access);
    if (!bundle) return null;
    if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
    // Validate project-scoped refId ownership and block linking hidden entities onto party boards.
    const cleanRefId = input.refId?.trim() || null;
    if (cleanRefId) {
      if (input.kind === 'lore_article') {
        const art = checkArticleAccess(cleanRefId, projectId, access);
        if (!art.visible) return null;
        if (bundle.board.visibility === 'party' && art.vis !== 'party' && art.vis !== 'public_candidate') return null;
      } else if (input.kind === 'quest') {
        const q = db
          .prepare(`SELECT visibility, owner_user_id FROM lore_quests WHERE id = ? AND project_id = ? LIMIT 1`)
          .get(cleanRefId, projectId) as Record<string, unknown> | undefined;
        if (!q || !canSee(String(q.visibility ?? 'gm'), String(q.owner_user_id ?? ''), access)) {
          return null;
        }
        if (bundle.board.visibility === 'party' && String(q.visibility ?? 'gm') !== 'party') {
          return null;
        }
      }
    }
    const ts = nowIso();
    const requestedId = input.id?.trim();
    if (requestedId && !/^lk-node-[a-zA-Z0-9_-]{1,64}$/.test(requestedId)) {
      return null;
    }
    const id = requestedId || `lk-node-${randomUUID()}`;
    const existing = db
      .prepare(`SELECT id, board_id FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
      .get(id, boardId) as { id: string; board_id: string } | undefined;
    if (existing) {
      db.prepare(
        `UPDATE lore_canvas_nodes SET
          kind = ?, ref_id = ?, title = ?, body = ?, x = ?, y = ?, width = ?, height = ?, meta_json = ?, updated_at = ?
         WHERE id = ? AND board_id = ?`,
      ).run(
        input.kind,
        cleanRefId,
        input.title ?? '',
        input.body ?? '',
        input.x,
        input.y,
        input.width ?? 220,
        input.height ?? 120,
        JSON.stringify(input.meta ?? {}),
        ts,
        id,
        boardId,
      );
    } else {
      if (bundle.nodes.length >= 500) return null;
      const foreign = db
        .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? LIMIT 1`)
        .get(id);
      const insertId = foreign ? `lk-node-${randomUUID()}` : id;
      db.prepare(
        `INSERT INTO lore_canvas_nodes
          (id, board_id, kind, ref_id, title, body, x, y, width, height, meta_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        insertId,
        boardId,
        input.kind,
        cleanRefId,
        input.title ?? '',
        input.body ?? '',
        input.x,
        input.y,
        input.width ?? 220,
        input.height ?? 120,
        JSON.stringify(input.meta ?? {}),
        ts,
        ts,
      );
      db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ? AND project_id = ?`).run(
        ts,
        boardId,
        projectId,
      );
      return mapNode(
        db
          .prepare(`SELECT * FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
          .get(insertId, boardId) as Record<string, unknown>,
      );
    }
    db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ? AND project_id = ?`).run(
      ts,
      boardId,
      projectId,
    );
    return mapNode(
      db
        .prepare(`SELECT * FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
        .get(id, boardId) as Record<string, unknown>,
    );
  }

  function createCanvasEdge(
    boardId: string,
    projectId: string,
    access: LoreAccess,
    input: { id?: string; fromNodeId: string; toNodeId: string; label?: string },
  ) {
    if (input.fromNodeId === input.toNodeId) return null;
    const bundle = getBoardBundle(boardId, projectId, access);
    if (!bundle) return null;
    if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
    if (bundle.edges.length >= 1000) return null;
    const fromExists = db
      .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? AND board_id = ? LIMIT 1`)
      .get(input.fromNodeId, boardId);
    const toExists = db
      .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? AND board_id = ? LIMIT 1`)
      .get(input.toNodeId, boardId);
    if (!fromExists || !toExists) return null;
    const dup = db
      .prepare(
        `SELECT * FROM lore_canvas_edges WHERE board_id = ? AND from_node_id = ? AND to_node_id = ? LIMIT 1`,
      )
      .get(boardId, input.fromNodeId, input.toNodeId) as Record<string, unknown> | undefined;
    if (dup) return mapEdge(dup);
    const requestedId = input.id?.trim();
    if (requestedId && !/^lk-edge-[a-zA-Z0-9_-]{1,64}$/.test(requestedId)) {
      return null;
    }
    const foreign = requestedId
      ? db.prepare(`SELECT 1 FROM lore_canvas_edges WHERE id = ? LIMIT 1`).get(requestedId)
      : undefined;
    const ts = nowIso();
    const id = requestedId && !foreign ? requestedId : `lk-edge-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_canvas_edges (id, board_id, from_node_id, to_node_id, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, boardId, input.fromNodeId, input.toNodeId, input.label ?? '', ts);
    db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ? AND project_id = ?`).run(
      ts,
      boardId,
      projectId,
    );
    return mapEdge(
      db
        .prepare(`SELECT * FROM lore_canvas_edges WHERE id = ? AND board_id = ?`)
        .get(id, boardId) as Record<string, unknown>,
    );
  }

  return {
    listCalendars,
    createCalendar,
    listAges,
    createAge,
    listEvents,
    createEvent,
    updateEvent,
    deleteEvent,
    listNotes,
    createNote,
    updateNote,
    listBoards,
    createBoard,
    updateBoard,
    getBoardBundle,
    upsertCanvasNode,
    deleteCanvasNode,
    createCanvasEdge,
    deleteCanvasEdge,
  };
}
