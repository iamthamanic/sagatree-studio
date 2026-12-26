/**
 * Lorekeeper categories and entity types store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-taxonomy-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  DEFAULT_CATEGORIES,
  mapCategory,
  mapEntityType,
  nowIso,
  type LoreAccess,
} from './lorekeeper-store-shared.ts';

export function createLorekeeperTaxonomyStore(db: HostDatabase) {
  function ensureDefaultCategories(projectId: string, ownerUserId: string): void {
    const count = db
      .prepare(`SELECT COUNT(*) AS c FROM lore_categories WHERE project_id = ? AND archived = 0`)
      .get(projectId) as { c: number };
    if (count.c > 0) return;
    const ts = nowIso();
    const insert = db.prepare(
      `INSERT INTO lore_categories
        (id, world_id, project_id, scope, owner_user_id, slug, name, description, icon, sort_order, archived, created_at, updated_at)
       VALUES (?, NULL, ?, 'saga', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    );
    let i = 0;
    for (const [slug, name, description, icon] of DEFAULT_CATEGORIES) {
      insert.run(
        `lk-cat-${randomUUID()}`,
        projectId,
        ownerUserId,
        slug,
        name,
        description,
        icon,
        i,
        ts,
        ts,
      );
      i += 1;
    }
  }

  function listCategories(projectId: string, access: LoreAccess, ownerUserId: string) {
    ensureDefaultCategories(projectId, ownerUserId);
    const rows = db
      .prepare(`SELECT * FROM lore_categories WHERE project_id = ? ORDER BY sort_order ASC, name ASC`)
      .all(projectId) as Record<string, unknown>[];
    return rows
      .map(mapCategory)
      .filter((c) => !c.archived || access.isGm || access.actorIds.includes(c.ownerUserId));
  }

  function createCategory(
    projectId: string,
    ownerUserId: string,
    input: {
      name: string;
      description?: string;
      icon?: string;
      slug?: string;
      sortOrder?: number;
    },
  ) {
    const ts = nowIso();
    const id = `lk-cat-${randomUUID()}`;
    const slug =
      (input.slug?.trim() ||
        input.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9äöüß]+/gi, '-')
          .replace(/^-|-$/g, '')) || id;
    db.prepare(
      `INSERT INTO lore_categories
        (id, world_id, project_id, scope, owner_user_id, slug, name, description, icon, sort_order, archived, created_at, updated_at)
       VALUES (?, NULL, ?, 'saga', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      projectId,
      ownerUserId,
      slug,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.icon?.trim() || 'book',
      input.sortOrder ?? 100,
      ts,
      ts,
    );
    return mapCategory(
      db.prepare(`SELECT * FROM lore_categories WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function updateCategory(
    id: string,
    projectId: string,
    patch: Partial<{
      name: string;
      description: string;
      icon: string;
      sortOrder: number;
      archived: boolean;
    }>,
  ) {
    const existing = db
      .prepare(`SELECT * FROM lore_categories WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_categories SET
        name = ?, description = ?, icon = ?, sort_order = ?, archived = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      patch.name?.trim() ?? existing.name,
      patch.description ?? existing.description,
      patch.icon ?? existing.icon,
      patch.sortOrder ?? existing.sort_order,
      patch.archived === undefined ? existing.archived : patch.archived ? 1 : 0,
      ts,
      id,
    );
    return mapCategory(
      db.prepare(`SELECT * FROM lore_categories WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function listEntityTypes(projectId: string) {
    const rows = db
      .prepare(`SELECT * FROM lore_entity_types WHERE project_id = ? AND archived = 0 ORDER BY name ASC`)
      .all(projectId) as Record<string, unknown>[];
    return rows.map(mapEntityType);
  }

  function createEntityType(
    projectId: string,
    ownerUserId: string,
    input: {
      name: string;
      description?: string;
      icon?: string;
      categoryId?: string | null;
      fields?: unknown[];
    },
  ) {
    if (input.categoryId) {
      const cat = db
        .prepare(`SELECT 1 FROM lore_categories WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(input.categoryId, projectId);
      if (!cat) return null;
    }
    const ts = nowIso();
    const id = `lk-type-${randomUUID()}`;
    db.prepare(
      `INSERT INTO lore_entity_types
        (id, world_id, project_id, scope, owner_user_id, category_id, name, description, icon, fields_json, archived, created_at, updated_at)
       VALUES (?, NULL, ?, 'saga', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      projectId,
      ownerUserId,
      input.categoryId ?? null,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.icon?.trim() || 'cube',
      JSON.stringify(input.fields ?? []),
      ts,
      ts,
    );
    return mapEntityType(
      db.prepare(`SELECT * FROM lore_entity_types WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  function updateEntityType(
    id: string,
    projectId: string,
    patch: Partial<{
      name: string;
      description: string;
      icon: string;
      categoryId: string | null;
      fields: unknown[];
      archived: boolean;
    }>,
  ) {
    const existing = db
      .prepare(`SELECT * FROM lore_entity_types WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    if (patch.categoryId) {
      const cat = db
        .prepare(`SELECT 1 FROM lore_categories WHERE id = ? AND project_id = ? LIMIT 1`)
        .get(patch.categoryId, projectId);
      if (!cat) return null;
    }
    const ts = nowIso();
    db.prepare(
      `UPDATE lore_entity_types SET
        name = ?, description = ?, icon = ?, category_id = ?, fields_json = ?, archived = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      patch.name?.trim() ?? existing.name,
      patch.description ?? existing.description,
      patch.icon ?? existing.icon,
      patch.categoryId === undefined ? existing.category_id : patch.categoryId,
      patch.fields ? JSON.stringify(patch.fields) : existing.fields_json,
      patch.archived === undefined ? existing.archived : patch.archived ? 1 : 0,
      ts,
      id,
    );
    return mapEntityType(
      db.prepare(`SELECT * FROM lore_entity_types WHERE id = ?`).get(id) as Record<string, unknown>,
    );
  }

  return {
    ensureDefaultCategories,
    listCategories,
    createCategory,
    updateCategory,
    listEntityTypes,
    createEntityType,
    updateEntityType,
  };
}
