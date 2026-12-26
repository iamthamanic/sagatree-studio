/**
 * Lorekeeper calendars, ages, events, notes, and canvas boards store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-chronicle-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  canSee,
  mapAge,
  mapBoard,
  mapCalendar,
  mapEdge,
  mapEvent,
  mapNode,
  mapNote,
  normalizeBasicVisibility,
  nowIso,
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
    if (input.calendarId) {
      const cal = db
        .prepare(`SELECT 1 FROM lore_calendars WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(input.calendarId, projectId);
      if (!cal) return null;
    }
    if (input.ageId) {
      const age = db
        .prepare(`SELECT 1 FROM lore_ages WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(input.ageId, projectId);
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
      input.calendarId ?? null,
      input.ageId ?? null,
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
      .prepare(`SELECT * FROM lore_notes WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const existing = mapNote(row);
    if (!canSee(existing.visibility, existing.ownerUserId, access)) return null;
    if (!access.isGm && !access.actorIds.includes(existing.ownerUserId)) return null;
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
       WHERE id = ?`,
    ).run(
      patch.title?.trim() ?? existing.title,
      patch.bodyMarkdown ?? existing.bodyMarkdown,
      JSON.stringify(patch.tags ?? existing.tags),
      patch.pinned === undefined ? (existing.pinned ? 1 : 0) : patch.pinned ? 1 : 0,
      nextVisibility,
      JSON.stringify(patch.links ?? existing.links),
      patch.archived === undefined ? (existing.archived ? 1 : 0) : patch.archived ? 1 : 0,
      ts,
      id,
    );
    return mapNote(db.prepare(`SELECT * FROM lore_notes WHERE id = ?`).get(id) as Record<string, unknown>);
  }

  function listBoards(projectId: string, access: LoreAccess) {
    return (
      db
        .prepare(
          `SELECT * FROM lore_canvas_boards WHERE project_id = ? AND archived = 0 ORDER BY updated_at DESC`,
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
  ) {
    const ts = nowIso();
    const id = `lk-board-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_canvas_boards
        (id, world_id, project_id, scope, owner_user_id, title, visibility, viewport_json, archived, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, '{"x":0,"y":0,"zoom":1}', 0, ?, ?)`,
    ).run(
      id,
      projectId,
      input.scope === 'saga' || input.scope === 'world' ? input.scope : 'personal',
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

  function getBoardBundle(boardId: string, projectId: string, access: LoreAccess) {
    const boardRow = db
      .prepare(`SELECT * FROM lore_canvas_boards WHERE id = ? AND project_id = ?`)
      .get(boardId, projectId) as Record<string, unknown> | undefined;
    if (!boardRow) return null;
    const board = mapBoard(boardRow);
    if (!canSee(board.visibility, board.ownerUserId, access)) return null;
    const nodes = (
      db.prepare(`SELECT * FROM lore_canvas_nodes WHERE board_id = ?`).all(boardId) as Record<
        string,
        unknown
      >[]
    ).map(mapNode);
    const edges = (
      db.prepare(`SELECT * FROM lore_canvas_edges WHERE board_id = ?`).all(boardId) as Record<
        string,
        unknown
      >[]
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
    const ts = nowIso();
    const id = input.id?.trim() || `lk-node-${randomUUID()}`;
    const existing = db
      .prepare(`SELECT id, board_id FROM lore_canvas_nodes WHERE id = ?`)
      .get(id) as { id: string; board_id: string } | undefined;
    if (existing && existing.board_id !== boardId) {
      return null;
    }
    if (existing) {
      db.prepare(
        `UPDATE lore_canvas_nodes SET
          kind = ?, ref_id = ?, title = ?, body = ?, x = ?, y = ?, width = ?, height = ?, meta_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        input.kind,
        input.refId ?? null,
        input.title ?? '',
        input.body ?? '',
        input.x,
        input.y,
        input.width ?? 220,
        input.height ?? 120,
        JSON.stringify(input.meta ?? {}),
        ts,
        id,
      );
    } else {
      db.prepare(
        `INSERT INTO lore_canvas_nodes
          (id, board_id, kind, ref_id, title, body, x, y, width, height, meta_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        boardId,
        input.kind,
        input.refId ?? null,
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
    }
    db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ?`).run(ts, boardId);
    return mapNode(
      db.prepare(`SELECT * FROM lore_canvas_nodes WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function createCanvasEdge(
    boardId: string,
    projectId: string,
    access: LoreAccess,
    input: { fromNodeId: string; toNodeId: string; label?: string },
  ) {
    const bundle = getBoardBundle(boardId, projectId, access);
    if (!bundle) return null;
    if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
    const fromExists = db
      .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? AND board_id = ? LIMIT 1`)
      .get(input.fromNodeId, boardId);
    const toExists = db
      .prepare(`SELECT 1 FROM lore_canvas_nodes WHERE id = ? AND board_id = ? LIMIT 1`)
      .get(input.toNodeId, boardId);
    if (!fromExists || !toExists) return null;
    const ts = nowIso();
    const id = `lk-edge-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_canvas_edges (id, board_id, from_node_id, to_node_id, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, boardId, input.fromNodeId, input.toNodeId, input.label ?? '', ts);
    return mapEdge(
      db.prepare(`SELECT * FROM lore_canvas_edges WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  return {
    listCalendars,
    createCalendar,
    listAges,
    createAge,
    listEvents,
    createEvent,
    listNotes,
    createNote,
    updateNote,
    listBoards,
    createBoard,
    getBoardBundle,
    upsertCanvasNode,
    createCanvasEdge,
  };
}
