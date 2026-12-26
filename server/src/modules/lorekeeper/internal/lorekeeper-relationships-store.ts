/**
 * Lorekeeper relationships store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-relationships-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  ALLOWED_EXTERNAL_ENDPOINT_KINDS,
  canSee,
  effectiveVisibility,
  mapRelationship,
  normalizeVisibilityForDb,
  nowIso,
  parseStringArrayJson,
  type LoreAccess,
} from './lorekeeper-store-shared.ts';

export function createLorekeeperRelationshipsStore(db: HostDatabase) {
  function listRelationships(
    projectId: string,
    access: LoreAccess,
    focus?: { kind: string; id: string },
    externalVisibleKeys?: ReadonlySet<string>,
  ) {
    let rows: Record<string, unknown>[];
    if (focus) {
      rows = db
        .prepare(
          `SELECT * FROM lore_relationships
           WHERE project_id = ?
             AND ((source_kind = ? AND source_id = ?) OR (target_kind = ? AND target_id = ?))
           ORDER BY updated_at DESC LIMIT 500`,
        )
        .all(projectId, focus.kind, focus.id, focus.kind, focus.id) as Record<string, unknown>[];
    } else {
      rows = db
        .prepare(`SELECT * FROM lore_relationships WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500`)
        .all(projectId) as Record<string, unknown>[];
    }
    // Anti-leakage: for non-GMs, fail closed on any endpoint belonging to hidden or foreign entities.
    const articleVisibilityById = new Map<string, boolean>();
    const questVisibilityById = new Map<string, boolean>();
    const noteVisibilityById = new Map<string, boolean>();
    const eventVisibilityById = new Map<string, boolean>();
    if (!access.isGm) {
      for (const a of db
        .prepare(
          `SELECT id, owner_user_id, visibility, reveal_scope, visible_to_user_ids_json FROM lore_articles WHERE project_id = ?`,
        )
        .all(projectId) as Record<string, unknown>[]) {
        articleVisibilityById.set(
          String(a.id),
          canSee(
            effectiveVisibility(a),
            String(a.owner_user_id),
            access,
            parseStringArrayJson(a.visible_to_user_ids_json),
          ),
        );
      }
      for (const q of db
        .prepare(`SELECT id, owner_user_id, visibility FROM lore_quests WHERE project_id = ? AND status != 'archived'`)
        .all(projectId) as Record<string, unknown>[]) {
        questVisibilityById.set(
          String(q.id),
          canSee(String(q.visibility), String(q.owner_user_id), access),
        );
      }
      for (const n of db
        .prepare(`SELECT id, owner_user_id, visibility FROM lore_notes WHERE project_id = ? AND archived = 0`)
        .all(projectId) as Record<string, unknown>[]) {
        noteVisibilityById.set(
          String(n.id),
          canSee(String(n.visibility), String(n.owner_user_id), access),
        );
      }
      for (const e of db
        .prepare(`SELECT id, owner_user_id, visibility FROM lore_events WHERE project_id = ?`)
        .all(projectId) as Record<string, unknown>[]) {
        eventVisibilityById.set(
          String(e.id),
          canSee(String(e.visibility), String(e.owner_user_id), access),
        );
      }
    }
    const isEndpointVisible = (kind: string, id: string): boolean => {
      if (access.isGm) return true;
      if (kind === 'lore_article') return articleVisibilityById.get(id) === true;
      if (kind === 'quest' || kind === 'lore_quest') return questVisibilityById.get(id) === true;
      if (kind === 'note') return noteVisibilityById.get(id) === true;
      if (kind === 'event') return eventVisibilityById.get(id) === true;
      if (kind === 'world_place') return externalVisibleKeys?.has(`world_place:${id}`) === true;
      // Fail closed on unknown endpoint kinds; keep explicitly known non-lore entities visible.
      return ALLOWED_EXTERNAL_ENDPOINT_KINDS.has(kind);
    };
    return rows
      .filter((row) => {
        const vis = effectiveVisibility(row);
        const rawVisibleIds = parseStringArrayJson(row.visible_to_user_ids_json);
        const gmOnly = Number(row.gm_only ?? 0) === 1;
        if (!canSee(vis, String(row.owner_user_id), access, rawVisibleIds, gmOnly)) {
          return false;
        }
        if (!access.isGm) {
          if (!isEndpointVisible(String(row.source_kind), String(row.source_id))) return false;
          if (!isEndpointVisible(String(row.target_kind), String(row.target_id))) return false;
        }
        return true;
      })
      .map((row) => mapRelationship(row, access));
  }

  function validateScopedEndpoint(
    projectId: string,
    kind: string,
    id: string,
    allowedWorldPlaceIds?: ReadonlySet<string>,
  ): boolean {
    if (kind === 'lore_article') {
      return Boolean(
        db.prepare(`SELECT 1 FROM lore_articles WHERE id = ? AND project_id = ? LIMIT 1`).get(id, projectId),
      );
    }
    if (kind === 'quest' || kind === 'lore_quest') {
      return Boolean(
        db.prepare(`SELECT 1 FROM lore_quests WHERE id = ? AND project_id = ? LIMIT 1`).get(id, projectId),
      );
    }
    if (kind === 'note') {
      return Boolean(
        db.prepare(`SELECT 1 FROM lore_notes WHERE id = ? AND project_id = ? LIMIT 1`).get(id, projectId),
      );
    }
    if (kind === 'event') {
      return Boolean(
        db.prepare(`SELECT 1 FROM lore_events WHERE id = ? AND project_id = ? LIMIT 1`).get(id, projectId),
      );
    }
    if (kind === 'world_place') {
      return allowedWorldPlaceIds?.has(id) === true;
    }
    return ALLOWED_EXTERNAL_ENDPOINT_KINDS.has(kind);
  }

  function createRelationship(
    projectId: string,
    ownerUserId: string,
    input: {
      sourceKind: string;
      sourceId: string;
      targetKind: string;
      targetId: string;
      relationType: string;
      label?: string;
      gmOnly?: boolean;
      symmetric?: boolean;
      description?: string;
      visibility?: string;
      visibleToUserIds?: readonly string[];
      scope?: string;
      worldId?: string | null;
    },
    creatorAccess?: LoreAccess,
  ) {
    const defaultGmOnly =
      input.gmOnly !== undefined
        ? input.gmOnly
        : input.relationType === 'secret_link' &&
          input.visibility !== 'party' &&
          input.visibility !== 'selected_players';
    const requestedVis =
      input.visibility !== undefined
        ? input.visibility
        : defaultGmOnly
          ? 'gm_only'
          : 'party';
    const vis = normalizeVisibilityForDb(requestedVis, input.visibleToUserIds, defaultGmOnly);
    const ts = nowIso();
    const id = `lk-rel-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_relationships
        (id, world_id, project_id, scope, owner_user_id, source_kind, source_id, target_kind, target_id,
         relation_type, label, gm_only, symmetric, description, visibility, reveal_scope,
         visible_to_user_ids_json, valid_from_json, valid_to_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
    ).run(
      id,
      input.worldId ?? null,
      projectId,
      input.scope === 'personal' || input.scope === 'world' ? input.scope : 'saga',
      ownerUserId,
      input.sourceKind,
      input.sourceId,
      input.targetKind,
      input.targetId,
      input.relationType,
      input.label?.trim().slice(0, 120) ?? '',
      vis.gmOnly ? 1 : 0,
      input.symmetric ? 1 : 0,
      input.description?.trim() ?? '',
      vis.dbVisibility,
      vis.revealScope,
      JSON.stringify(vis.visibleToUserIds),
      ts,
      ts,
    );
    return mapRelationship(
      db.prepare(`SELECT * FROM lore_relationships WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
      creatorAccess ?? { isGm: true, isMember: true, actorIds: [ownerUserId] },
    );
  }

  function updateRelationship(
    id: string,
    projectId: string,
    access: LoreAccess,
    patch: Partial<{
      relationType: string;
      label: string;
      gmOnly: boolean;
      description: string;
      symmetric: boolean;
      visibility: string;
      visibleToUserIds: readonly string[];
    }>,
  ) {
    const existing = db
      .prepare(`SELECT * FROM lore_relationships WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const rawVisible = parseStringArrayJson(existing.visible_to_user_ids_json);
    const existingVis = effectiveVisibility(existing);
    const existingGmOnly = Number(existing.gm_only ?? 0) === 1;
    if (!canSee(existingVis, String(existing.owner_user_id), access, rawVisible, existingGmOnly)) {
      return null;
    }
    if (!access.isGm && !access.actorIds.includes(String(existing.owner_user_id))) return null;
    const mapped = mapRelationship(existing, access);
    const resolvedRequestedVis =
      patch.visibility !== undefined
        ? patch.visibility
        : patch.gmOnly === false && (existingVis === 'gm' || existingVis === 'gm_only')
          ? 'party'
          : patch.gmOnly === true
            ? 'gm_only'
            : existingVis;
    const vis =
      patch.visibility !== undefined ||
      patch.visibleToUserIds !== undefined ||
      patch.gmOnly !== undefined
        ? normalizeVisibilityForDb(
            resolvedRequestedVis,
            patch.visibleToUserIds ?? (access.isGm ? rawVisible : []),
            patch.gmOnly,
          )
        : normalizeVisibilityForDb(existingVis, rawVisible, existingGmOnly);
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_relationships SET
        relation_type = ?, label = ?, gm_only = ?, description = ?, symmetric = ?,
        visibility = ?, reveal_scope = ?, visible_to_user_ids_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      patch.relationType ?? mapped.relationType,
      patch.label !== undefined ? patch.label.trim().slice(0, 120) : mapped.label,
      vis.gmOnly ? 1 : 0,
      patch.description ?? mapped.description,
      patch.symmetric === undefined ? (mapped.symmetric ? 1 : 0) : patch.symmetric ? 1 : 0,
      vis.dbVisibility,
      vis.revealScope,
      JSON.stringify(vis.visibleToUserIds),
      ts,
      id,
    );
    return mapRelationship(
      db.prepare(`SELECT * FROM lore_relationships WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
      access,
    );
  }

  function revealRelationship(
    id: string,
    projectId: string,
    access: LoreAccess,
    input: {
      visibility: 'party' | 'selected_players' | 'gm_only';
      visibleToUserIds?: readonly string[];
    },
  ) {
    if (!access.isGm) return null;
    const existing = db
      .prepare(`SELECT * FROM lore_relationships WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const vis = normalizeVisibilityForDb(input.visibility, input.visibleToUserIds);
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_relationships SET
        gm_only = ?, visibility = ?, reveal_scope = ?, visible_to_user_ids_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      vis.gmOnly ? 1 : 0,
      vis.dbVisibility,
      vis.revealScope,
      JSON.stringify(vis.visibleToUserIds),
      ts,
      id,
    );
    return mapRelationship(
      db.prepare(`SELECT * FROM lore_relationships WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
      access,
    );
  }

  function deleteRelationship(id: string, projectId: string, access: LoreAccess) {
    const existing = db
      .prepare(`SELECT * FROM lore_relationships WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!existing) return false;
    const rawVisible = parseStringArrayJson(existing.visible_to_user_ids_json);
    const gmOnly = Number(existing.gm_only ?? 0) === 1;
    if (!canSee(effectiveVisibility(existing), String(existing.owner_user_id), access, rawVisible, gmOnly)) {
      return false;
    }
    if (!access.isGm) return false;
    db.prepare(`DELETE FROM lore_relationships WHERE id = ? AND project_id = ?`).run(id, projectId);
    return true;
  }

  return {
    listRelationships,
    validateScopedEndpoint,
    createRelationship,
    updateRelationship,
    revealRelationship,
    deleteRelationship,
  };
}
