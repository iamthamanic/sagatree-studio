/**
 * Lorekeeper SQLite store — wiki, relationships, chronicle, notes, canvas, quests.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';

export type LoreAccess = {
  readonly isGm: boolean;
  readonly isMember: boolean;
  readonly actorIds: readonly string[];
};

function nowIso(): string {
  return new Date().toISOString();
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function canSee(
  visibility: string,
  ownerUserId: string,
  access: LoreAccess,
): boolean {
  const isOwner = access.actorIds.includes(ownerUserId);
  if (visibility === 'private') return isOwner || access.isGm;
  if (visibility === 'gm') return access.isGm;
  if (visibility === 'party' || visibility === 'public_candidate') {
    return access.isMember || access.isGm || isOwner;
  }
  // Unknown visibility fails closed (matches domains/lorekeeper lore-visibility).
  return false;
}

const DEFAULT_CATEGORIES = [
  ['geography', 'Geographie', 'Orte, Landschaften und geografische Besonderheiten', 'globe'],
  ['politics', 'Politik', 'Regierungssysteme, Machtstrukturen und Gesetze', 'scales'],
  ['society', 'Gesellschaft', 'Soziale Strukturen, Klassen und Hierarchien', 'users'],
  ['culture', 'Kultur', 'Traditionen, Kunst, Bräuche und Feste', 'palette'],
  ['history', 'Geschichte', 'Ereignisse, Epochen und Legenden', 'clock'],
  ['tech-magic', 'Technologie & Magie', 'Erfindungen, Magiesysteme und Wissenschaft', 'sparkle'],
  ['economy', 'Wirtschaft', 'Handel, Währungen, Ressourcen und Berufe', 'coins'],
  ['religion', 'Religion & Mythologie', 'Götter, Glaubenssysteme und Rituale', 'church'],
  ['languages', 'Sprachen', 'Dialekte, Schriften und Kommunikation', 'chat'],
  ['flora-fauna', 'Flora & Fauna', 'Tiere, Pflanzen und Kreaturen', 'leaf'],
] as const;

export function createLorekeeperStore(db: HostDatabase) {
  function ensureDefaultCategories(
    projectId: string,
    ownerUserId: string,
  ): void {
    const count = db
      .prepare(
        `SELECT COUNT(*) AS c FROM lore_categories WHERE project_id = ? AND archived = 0`,
      )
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

  function mapCategory(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      slug: String(row.slug),
      name: String(row.name),
      description: String(row.description ?? ''),
      icon: String(row.icon ?? 'book'),
      sortOrder: Number(row.sort_order ?? 0),
      archived: Number(row.archived) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapEntityType(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      categoryId: (row.category_id as string | null) ?? null,
      name: String(row.name),
      description: String(row.description ?? ''),
      icon: String(row.icon ?? 'cube'),
      fields: parseJson(String(row.fields_json ?? '[]'), [] as unknown[]),
      archived: Number(row.archived) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapArticle(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      categoryId: (row.category_id as string | null) ?? null,
      entityTypeId: (row.entity_type_id as string | null) ?? null,
      title: String(row.title),
      summary: String(row.summary ?? ''),
      bodyMarkdown: String(row.body_markdown ?? ''),
      coverAssetId: (row.cover_asset_id as string | null) ?? null,
      properties: parseJson(String(row.properties_json ?? '{}'), {} as Record<string, unknown>),
      tags: parseJson(String(row.tags_json ?? '[]'), [] as string[]),
      visibility: String(row.visibility ?? 'party'),
      status: String(row.status ?? 'draft'),
      publishStatus: String(row.publish_status ?? 'unpublished'),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapRelationship(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      sourceKind: String(row.source_kind),
      sourceId: String(row.source_id),
      targetKind: String(row.target_kind),
      targetId: String(row.target_id),
      relationType: String(row.relation_type),
      symmetric: Number(row.symmetric) === 1,
      description: String(row.description ?? ''),
      visibility: String(row.visibility ?? 'party'),
      validFromJson: (row.valid_from_json as string | null) ?? null,
      validToJson: (row.valid_to_json as string | null) ?? null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapCalendar(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      name: String(row.name),
      epochLabel: String(row.epoch_label ?? ''),
      months: parseJson(String(row.months_json ?? '[]'), [] as unknown[]),
      weekdays: parseJson(String(row.weekdays_json ?? '[]'), [] as string[]),
      leapRules: parseJson(String(row.leap_rules_json ?? '{}'), {} as Record<string, unknown>),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapAge(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      calendarId: String(row.calendar_id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      name: String(row.name),
      description: String(row.description ?? ''),
      startSortKey: String(row.start_sort_key),
      endSortKey: (row.end_sort_key as string | null) ?? null,
      colorToken: String(row.color_token ?? 'primary'),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapEvent(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      calendarId: (row.calendar_id as string | null) ?? null,
      ageId: (row.age_id as string | null) ?? null,
      title: String(row.title),
      description: String(row.description ?? ''),
      transcriptMarkdown: String(row.transcript_markdown ?? ''),
      storyChunks: parseJson(String(row.story_chunks_json ?? '[]'), [] as unknown[]),
      storyRoster: parseJson(String(row.story_roster_json ?? '[]'), [] as unknown[]),
      eventType: String(row.event_type ?? 'history'),
      startSortKey: String(row.start_sort_key),
      endSortKey: (row.end_sort_key as string | null) ?? null,
      startDisplay: String(row.start_display ?? ''),
      endDisplay: (row.end_display as string | null) ?? null,
      fuzzy: Number(row.fuzzy) === 1,
      participants: parseJson(String(row.participants_json ?? '[]'), [] as unknown[]),
      tags: parseJson(String(row.tags_json ?? '[]'), [] as string[]),
      visibility: String(row.visibility ?? 'party'),
      sourceSessionId: (row.source_session_id as string | null) ?? null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapNote(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      title: String(row.title),
      bodyMarkdown: String(row.body_markdown ?? ''),
      tags: parseJson(String(row.tags_json ?? '[]'), [] as string[]),
      pinned: Number(row.pinned) === 1,
      visibility: String(row.visibility ?? 'private'),
      links: parseJson(String(row.links_json ?? '[]'), [] as unknown[]),
      archived: Number(row.archived) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapBoard(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      worldId: (row.world_id as string | null) ?? null,
      projectId: (row.project_id as string | null) ?? null,
      scope: String(row.scope),
      ownerUserId: String(row.owner_user_id),
      title: String(row.title),
      visibility: String(row.visibility ?? 'private'),
      viewport: parseJson(String(row.viewport_json ?? '{}'), { x: 0, y: 0, zoom: 1 }),
      archived: Number(row.archived) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapNode(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      boardId: String(row.board_id),
      kind: String(row.kind),
      refId: (row.ref_id as string | null) ?? null,
      title: String(row.title ?? ''),
      body: String(row.body ?? ''),
      x: Number(row.x ?? 0),
      y: Number(row.y ?? 0),
      width: Number(row.width ?? 220),
      height: Number(row.height ?? 120),
      meta: parseJson(String(row.meta_json ?? '{}'), {} as Record<string, unknown>),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapEdge(row: Record<string, unknown>) {
    return {
      id: String(row.id),
      boardId: String(row.board_id),
      fromNodeId: String(row.from_node_id),
      toNodeId: String(row.to_node_id),
      label: String(row.label ?? ''),
      createdAt: String(row.created_at),
    };
  }

  function mapQuest(row: Record<string, unknown>, access?: LoreAccess) {
    const gmNotes = String(row.gm_notes ?? '');
    // Server-side redaction: party/shared responses never leak gmNotes to non-GMs.
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      ownerUserId: String(row.owner_user_id),
      title: String(row.title),
      description: String(row.description ?? ''),
      questType: String(row.quest_type ?? 'side'),
      status: String(row.status ?? 'draft'),
      giverKind: (row.giver_kind as string | null) ?? null,
      giverId: (row.giver_id as string | null) ?? null,
      prerequisites: parseJson(String(row.prerequisites_json ?? '[]'), [] as string[]),
      objectives: parseJson(String(row.objectives_json ?? '[]'), [] as unknown[]),
      rewardsDescription: String(row.rewards_description ?? ''),
      gmNotes: access?.isGm === true ? gmNotes : '',
      visibility: String(row.visibility ?? 'gm'),
      links: parseJson(String(row.links_json ?? '[]'), [] as unknown[]),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  /** Category/entity-type FKs must belong to the authorized saga (not merely exist). */
  function assertScopedArticleRefs(
    projectId: string,
    categoryId: string | null | undefined,
    entityTypeId: string | null | undefined,
  ): boolean {
    if (categoryId) {
      const cat = db
        .prepare(`SELECT id FROM lore_categories WHERE id = ? AND project_id = ?`)
        .get(categoryId, projectId);
      if (!cat) return false;
    }
    if (entityTypeId) {
      const typ = db
        .prepare(`SELECT id FROM lore_entity_types WHERE id = ? AND project_id = ?`)
        .get(entityTypeId, projectId);
      if (!typ) return false;
    }
    return true;
  }

  return {
    ensureDefaultCategories,

    listCategories(projectId: string, access: LoreAccess, ownerUserId: string) {
      ensureDefaultCategories(projectId, ownerUserId);
      const rows = db
        .prepare(
          `SELECT * FROM lore_categories WHERE project_id = ? ORDER BY sort_order ASC, name ASC`,
        )
        .all(projectId) as Record<string, unknown>[];
      return rows
        .map(mapCategory)
        .filter((c) => !c.archived || access.isGm || access.actorIds.includes(c.ownerUserId));
    },

    createCategory(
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
    },

    updateCategory(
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
    },

    listEntityTypes(projectId: string) {
      const rows = db
        .prepare(
          `SELECT * FROM lore_entity_types WHERE project_id = ? AND archived = 0 ORDER BY name ASC`,
        )
        .all(projectId) as Record<string, unknown>[];
      return rows.map(mapEntityType);
    },

    createEntityType(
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
    },

    updateEntityType(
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
    },

    listArticles(
      projectId: string,
      access: LoreAccess,
      filters?: {
        categoryId?: string;
        entityTypeId?: string;
        q?: string;
        status?: string;
        tag?: string;
      },
    ) {
      const rows = db
        .prepare(
          `SELECT * FROM lore_articles WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500`,
        )
        .all(projectId) as Record<string, unknown>[];
      let articles = rows.map(mapArticle).filter((a) => canSee(a.visibility, a.ownerUserId, access));
      if (filters?.categoryId) {
        articles = articles.filter((a) => a.categoryId === filters.categoryId);
      }
      if (filters?.entityTypeId) {
        articles = articles.filter((a) => a.entityTypeId === filters.entityTypeId);
      }
      if (filters?.status) {
        articles = articles.filter((a) => a.status === filters.status);
      }
      if (filters?.tag) {
        const tag = filters.tag.toLowerCase();
        articles = articles.filter((a) => a.tags.some((t) => t.toLowerCase() === tag));
      }
      if (filters?.q) {
        const q = filters.q.toLowerCase();
        articles = articles.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.summary.toLowerCase().includes(q) ||
            a.bodyMarkdown.toLowerCase().includes(q) ||
            a.tags.some((t) => t.toLowerCase().includes(q)),
        );
      }
      return articles;
    },

    getArticle(id: string, projectId: string, access: LoreAccess) {
      const row = db
        .prepare(`SELECT * FROM lore_articles WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!row) return null;
      const article = mapArticle(row);
      if (!canSee(article.visibility, article.ownerUserId, access)) return null;
      return article;
    },

    createArticle(
      projectId: string,
      ownerUserId: string,
      input: {
        title: string;
        summary?: string;
        bodyMarkdown?: string;
        categoryId?: string | null;
        entityTypeId?: string | null;
        coverAssetId?: string | null;
        properties?: Record<string, unknown>;
        tags?: string[];
        visibility?: string;
        status?: string;
        scope?: string;
      },
    ) {
      if (!assertScopedArticleRefs(projectId, input.categoryId, input.entityTypeId)) {
        return null;
      }
      const ts = nowIso();
      const id = `lk-art-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_articles
          (id, world_id, project_id, scope, owner_user_id, category_id, entity_type_id, title, summary,
           body_markdown, cover_asset_id, properties_json, tags_json, visibility, status, publish_status, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpublished', ?, ?)`,
      ).run(
        id,
        projectId,
        input.scope === 'personal' || input.scope === 'world' ? input.scope : 'saga',
        ownerUserId,
        input.categoryId ?? null,
        input.entityTypeId ?? null,
        input.title.trim(),
        input.summary?.trim() ?? '',
        input.bodyMarkdown ?? '',
        input.coverAssetId ?? null,
        JSON.stringify(input.properties ?? {}),
        JSON.stringify(input.tags ?? []),
        input.visibility ?? 'party',
        input.status ?? 'draft',
        ts,
        ts,
      );
      this.syncArticleLinks(id, projectId, input.bodyMarkdown ?? '');
      return mapArticle(
        db.prepare(`SELECT * FROM lore_articles WHERE id = ?`).get(id) as Record<string, unknown>,
      );
    },

    updateArticle(
      id: string,
      projectId: string,
      access: LoreAccess,
      patch: Partial<{
        title: string;
        summary: string;
        bodyMarkdown: string;
        categoryId: string | null;
        entityTypeId: string | null;
        coverAssetId: string | null;
        properties: Record<string, unknown>;
        tags: string[];
        visibility: string;
        status: string;
        publishStatus: string;
      }>,
    ) {
      const existing = this.getArticle(id, projectId, access);
      if (!existing) return null;
      const isOwner = access.actorIds.includes(existing.ownerUserId);
      if (!access.isGm && !isOwner) return null;
      const nextCategoryId =
        patch.categoryId === undefined ? existing.categoryId : patch.categoryId;
      const nextEntityTypeId =
        patch.entityTypeId === undefined ? existing.entityTypeId : patch.entityTypeId;
      if (!assertScopedArticleRefs(projectId, nextCategoryId, nextEntityTypeId)) {
        return null;
      }
      const nextPublish =
        patch.publishStatus === undefined
          ? existing.publishStatus
          : access.isGm
            ? patch.publishStatus
            : patch.publishStatus === 'approved'
              ? existing.publishStatus
              : patch.publishStatus;
      const nextVisibility = patch.visibility ?? existing.visibility;
      if (
        !access.isGm &&
        nextVisibility === 'public_candidate' &&
        existing.visibility !== 'public_candidate'
      ) {
        return null;
      }
      const ts = nowIso();
      const body = patch.bodyMarkdown ?? existing.bodyMarkdown;
      db.prepare(
        `UPDATE lore_articles SET
          title = ?, summary = ?, body_markdown = ?, category_id = ?, entity_type_id = ?,
          cover_asset_id = ?, properties_json = ?, tags_json = ?, visibility = ?, status = ?,
          publish_status = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        patch.title?.trim() ?? existing.title,
        patch.summary ?? existing.summary,
        body,
        nextCategoryId,
        nextEntityTypeId,
        patch.coverAssetId === undefined ? existing.coverAssetId : patch.coverAssetId,
        JSON.stringify(patch.properties ?? existing.properties),
        JSON.stringify(patch.tags ?? existing.tags),
        nextVisibility,
        patch.status ?? existing.status,
        nextPublish,
        ts,
        id,
      );
      if (patch.bodyMarkdown !== undefined) {
        this.syncArticleLinks(id, projectId, body);
      }
      return this.getArticle(id, projectId, access);
    },

    syncArticleLinks(sourceArticleId: string, projectId: string, bodyMarkdown: string) {
      db.prepare(`DELETE FROM lore_links WHERE source_article_id = ?`).run(sourceArticleId);
      const titles = new Set<string>();
      const re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(bodyMarkdown)) !== null) {
        const title = match[1]?.trim();
        if (title) titles.add(title);
      }
      const insert = db.prepare(
        `INSERT INTO lore_links
          (id, project_id, world_id, source_article_id, target_kind, target_id, label, created_at)
         VALUES (?, ?, NULL, ?, 'lore_article', ?, ?, ?)`,
      );
      const ts = nowIso();
      for (const title of titles) {
        const target = db
          .prepare(
            `SELECT id FROM lore_articles WHERE project_id = ? AND lower(title) = lower(?) LIMIT 1`,
          )
          .get(projectId, title) as { id: string } | undefined;
        if (!target || target.id === sourceArticleId) continue;
        insert.run(`lk-link-${randomUUID()}`, projectId, sourceArticleId, target.id, title, ts);
      }
    },

    listBacklinks(articleId: string, projectId: string, access: LoreAccess) {
      const rows = db
        .prepare(
          `SELECT l.*, a.title AS source_title, a.visibility AS source_visibility, a.owner_user_id AS source_owner
           FROM lore_links l
           JOIN lore_articles a ON a.id = l.source_article_id
           WHERE l.target_kind = 'lore_article' AND l.target_id = ? AND l.project_id = ?`,
        )
        .all(articleId, projectId) as Record<string, unknown>[];
      return rows
        .filter((r) =>
          canSee(String(r.source_visibility), String(r.source_owner), access),
        )
        .map((r) => ({
          id: String(r.id),
          sourceArticleId: String(r.source_article_id),
          sourceTitle: String(r.source_title),
          label: String(r.label ?? ''),
          createdAt: String(r.created_at),
        }));
    },

    listRelationships(projectId: string, access: LoreAccess, focus?: { kind: string; id: string }) {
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
          .prepare(
            `SELECT * FROM lore_relationships WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500`,
          )
          .all(projectId) as Record<string, unknown>[];
      }
      return rows
        .map(mapRelationship)
        .filter((r) => canSee(r.visibility, r.ownerUserId, access));
    },

    createRelationship(
      projectId: string,
      ownerUserId: string,
      input: {
        sourceKind: string;
        sourceId: string;
        targetKind: string;
        targetId: string;
        relationType: string;
        symmetric?: boolean;
        description?: string;
        visibility?: string;
        scope?: string;
      },
    ) {
      const ts = nowIso();
      const id = `lk-rel-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_relationships
          (id, world_id, project_id, scope, owner_user_id, source_kind, source_id, target_kind, target_id,
           relation_type, symmetric, description, visibility, valid_from_json, valid_to_json, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      ).run(
        id,
        projectId,
        input.scope === 'personal' || input.scope === 'world' ? input.scope : 'saga',
        ownerUserId,
        input.sourceKind,
        input.sourceId,
        input.targetKind,
        input.targetId,
        input.relationType,
        input.symmetric ? 1 : 0,
        input.description?.trim() ?? '',
        input.visibility ?? 'party',
        ts,
        ts,
      );
      return mapRelationship(
        db.prepare(`SELECT * FROM lore_relationships WHERE id = ?`).get(id) as Record<
          string,
          unknown
        >,
      );
    },

    updateRelationship(
      id: string,
      projectId: string,
      access: LoreAccess,
      patch: Partial<{
        relationType: string;
        description: string;
        symmetric: boolean;
        visibility: string;
      }>,
    ) {
      const existing = db
        .prepare(`SELECT * FROM lore_relationships WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!existing) return null;
      const mapped = mapRelationship(existing);
      if (!canSee(mapped.visibility, mapped.ownerUserId, access)) return null;
      if (!access.isGm && !access.actorIds.includes(mapped.ownerUserId)) return null;
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_relationships SET
          relation_type = ?, description = ?, symmetric = ?, visibility = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        patch.relationType ?? mapped.relationType,
        patch.description ?? mapped.description,
        patch.symmetric === undefined ? (mapped.symmetric ? 1 : 0) : patch.symmetric ? 1 : 0,
        patch.visibility ?? mapped.visibility,
        ts,
        id,
      );
      return mapRelationship(
        db.prepare(`SELECT * FROM lore_relationships WHERE id = ?`).get(id) as Record<
          string,
          unknown
        >,
      );
    },

    deleteRelationship(id: string, projectId: string, access: LoreAccess) {
      const existing = db
        .prepare(`SELECT * FROM lore_relationships WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!existing) return false;
      const mapped = mapRelationship(existing);
      if (!access.isGm && !access.actorIds.includes(mapped.ownerUserId)) return false;
      db.prepare(`DELETE FROM lore_relationships WHERE id = ?`).run(id);
      return true;
    },

    listCalendars(projectId: string) {
      return (
        db
          .prepare(`SELECT * FROM lore_calendars WHERE project_id = ? ORDER BY name ASC`)
          .all(projectId) as Record<string, unknown>[]
      ).map(mapCalendar);
    },

    createCalendar(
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
    },

    listAges(projectId: string) {
      return (
        db
          .prepare(`SELECT * FROM lore_ages WHERE project_id = ? ORDER BY start_sort_key ASC`)
          .all(projectId) as Record<string, unknown>[]
      ).map(mapAge);
    },

    createAge(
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
    },

    listEvents(projectId: string, access: LoreAccess) {
      return (
        db
          .prepare(
            `SELECT * FROM lore_events WHERE project_id = ? ORDER BY start_sort_key ASC LIMIT 1000`,
          )
          .all(projectId) as Record<string, unknown>[]
      )
        .map(mapEvent)
        .filter((e) => canSee(e.visibility, e.ownerUserId, access));
    },

    createEvent(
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
        transcriptMarkdown?: string;
        storyChunks?: unknown[];
        storyRoster?: unknown[];
      },
    ) {
      if (input.sourceSessionId) {
        const dup = db
          .prepare(
            `SELECT id FROM lore_events WHERE project_id = ? AND source_session_id = ? LIMIT 1`,
          )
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
           visibility, source_session_id, transcript_markdown, story_chunks_json, story_roster_json,
           created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        input.visibility ?? 'party',
        input.sourceSessionId ?? null,
        input.transcriptMarkdown?.trim() ?? '',
        JSON.stringify(input.storyChunks ?? []),
        JSON.stringify(input.storyRoster ?? []),
        ts,
        ts,
      );
      return mapEvent(
        db.prepare(`SELECT * FROM lore_events WHERE id = ?`).get(id) as Record<string, unknown>,
      );
    },

    updateEvent(
      id: string,
      projectId: string,
      access: LoreAccess,
      patch: {
        title?: string;
        description?: string;
        transcriptMarkdown?: string;
        storyChunks?: unknown[];
        storyRoster?: unknown[];
        startDisplay?: string;
        tags?: string[];
        visibility?: string;
      },
    ) {
      const existing = db
        .prepare(`SELECT * FROM lore_events WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!existing) return null;
      const mapped = mapEvent(existing);
      if (!canSee(mapped.visibility, mapped.ownerUserId, access) || !access.isGm) return null;
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_events SET
          title = ?, description = ?, transcript_markdown = ?,
          story_chunks_json = ?, story_roster_json = ?, start_display = ?,
          tags_json = ?, visibility = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        patch.title?.trim() ?? mapped.title,
        patch.description !== undefined ? patch.description : mapped.description,
        patch.transcriptMarkdown !== undefined
          ? patch.transcriptMarkdown
          : mapped.transcriptMarkdown,
        JSON.stringify(
          patch.storyChunks !== undefined ? patch.storyChunks : mapped.storyChunks,
        ),
        JSON.stringify(
          patch.storyRoster !== undefined ? patch.storyRoster : mapped.storyRoster,
        ),
        patch.startDisplay ?? mapped.startDisplay,
        JSON.stringify(patch.tags ?? mapped.tags),
        patch.visibility ?? mapped.visibility,
        ts,
        id,
      );
      return mapEvent(
        db.prepare(`SELECT * FROM lore_events WHERE id = ?`).get(id) as Record<string, unknown>,
      );
    },

    listNotes(projectId: string, access: LoreAccess) {
      return (
        db
          .prepare(
            `SELECT * FROM lore_notes WHERE project_id = ? AND archived = 0 ORDER BY pinned DESC, updated_at DESC LIMIT 500`,
          )
          .all(projectId) as Record<string, unknown>[]
      )
        .map(mapNote)
        .filter((n) => canSee(n.visibility, n.ownerUserId, access));
    },

    createNote(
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
        input.visibility ?? 'private',
        JSON.stringify(input.links ?? []),
        ts,
        ts,
      );
      return mapNote(db.prepare(`SELECT * FROM lore_notes WHERE id = ?`).get(id) as Record<string, unknown>);
    },

    updateNote(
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
        patch.visibility ?? existing.visibility,
        JSON.stringify(patch.links ?? existing.links),
        patch.archived === undefined ? (existing.archived ? 1 : 0) : patch.archived ? 1 : 0,
        ts,
        id,
      );
      return mapNote(db.prepare(`SELECT * FROM lore_notes WHERE id = ?`).get(id) as Record<string, unknown>);
    },

    listBoards(projectId: string, access: LoreAccess) {
      return (
        db
          .prepare(
            `SELECT * FROM lore_canvas_boards WHERE project_id = ? AND archived = 0 ORDER BY updated_at DESC`,
          )
          .all(projectId) as Record<string, unknown>[]
      )
        .map(mapBoard)
        .filter((b) => canSee(b.visibility, b.ownerUserId, access));
    },

    createBoard(
      projectId: string,
      ownerUserId: string,
      input: { title: string; visibility?: string; scope?: string },
    ) {
      const ts = nowIso();
      const id = `lk-board-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_canvas_boards
          (id, world_id, project_id, scope, owner_user_id, title, visibility, viewport_json, archived, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, '{"x":0,"y":0,"zoom":1,"background":"#FFFFFF"}', 0, ?, ?)`,
      ).run(
        id,
        projectId,
        input.scope === 'saga' || input.scope === 'world' ? input.scope : 'personal',
        ownerUserId,
        input.title.trim(),
        input.visibility ?? 'private',
        ts,
        ts,
      );
      return mapBoard(
        db.prepare(`SELECT * FROM lore_canvas_boards WHERE id = ?`).get(id) as Record<string, unknown>,
      );
    },

    updateBoard(
      boardId: string,
      projectId: string,
      access: LoreAccess,
      patch: { background?: string; title?: string },
    ) {
      const bundle = this.getBoardBundle(boardId, projectId, access);
      if (!bundle) return null;
      if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
      const title = patch.title?.trim();
      if (patch.title !== undefined && !title) return null;
      if (patch.background !== undefined && !/^#[0-9A-Fa-f]{6}$/.test(patch.background)) return null;
      const viewport = {
        ...bundle.board.viewport,
        ...(patch.background ? { background: patch.background.toUpperCase() } : {}),
      };
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_canvas_boards SET title = ?, viewport_json = ?, updated_at = ? WHERE id = ?`,
      ).run(title || bundle.board.title, JSON.stringify(viewport), ts, boardId);
      return mapBoard(
        db.prepare(`SELECT * FROM lore_canvas_boards WHERE id = ?`).get(boardId) as Record<string, unknown>,
      );
    },

    getBoardBundle(boardId: string, projectId: string, access: LoreAccess) {
      const boardRow = db
        .prepare(`SELECT * FROM lore_canvas_boards WHERE id = ? AND project_id = ?`)
        .get(boardId, projectId) as Record<string, unknown> | undefined;
      if (!boardRow) return null;
      const board = mapBoard(boardRow);
      if (!canSee(board.visibility, board.ownerUserId, access)) return null;
      const nodes = (
        db
          .prepare(`SELECT * FROM lore_canvas_nodes WHERE board_id = ?`)
          .all(boardId) as Record<string, unknown>[]
      ).map(mapNode);
      const edges = (
        db
          .prepare(`SELECT * FROM lore_canvas_edges WHERE board_id = ?`)
          .all(boardId) as Record<string, unknown>[]
      ).map(mapEdge);
      return { board, nodes, edges };
    },

    upsertCanvasNode(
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
      const bundle = this.getBoardBundle(boardId, projectId, access);
      if (!bundle) return null;
      if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
      const ts = nowIso();
      const id = input.id?.trim() || `lk-node-${randomUUID()}`;
      const existing = db
        .prepare(`SELECT id FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
        .get(id, boardId);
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
    },

    createCanvasEdge(
      boardId: string,
      projectId: string,
      access: LoreAccess,
      input: { fromNodeId: string; toNodeId: string; label?: string },
    ) {
      const bundle = this.getBoardBundle(boardId, projectId, access);
      if (!bundle) return null;
      if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return null;
      const ts = nowIso();
      const id = `lk-edge-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_canvas_edges (id, board_id, from_node_id, to_node_id, label, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(id, boardId, input.fromNodeId, input.toNodeId, input.label ?? '', ts);
      return mapEdge(
        db.prepare(`SELECT * FROM lore_canvas_edges WHERE id = ?`).get(id) as Record<string, unknown>,
      );
    },

    deleteCanvasNode(boardId: string, projectId: string, access: LoreAccess, nodeId: string) {
      const bundle = this.getBoardBundle(boardId, projectId, access);
      if (!bundle) return false;
      if (!access.isGm && !access.actorIds.includes(bundle.board.ownerUserId)) return false;
      const node = db
        .prepare(`SELECT id FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`)
        .get(nodeId, boardId);
      if (!node) return false;
      db.prepare(
        `DELETE FROM lore_canvas_edges WHERE board_id = ? AND (from_node_id = ? OR to_node_id = ?)`,
      ).run(boardId, nodeId, nodeId);
      db.prepare(`DELETE FROM lore_canvas_nodes WHERE id = ? AND board_id = ?`).run(nodeId, boardId);
      db.prepare(`UPDATE lore_canvas_boards SET updated_at = ? WHERE id = ?`).run(nowIso(), boardId);
      return true;
    },

    listQuests(projectId: string, access: LoreAccess) {
      return (
        db
          .prepare(
            `SELECT * FROM lore_quests WHERE project_id = ? AND status != 'archived' ORDER BY updated_at DESC LIMIT 500`,
          )
          .all(projectId) as Record<string, unknown>[]
      )
        .map((row) => mapQuest(row, access))
        .filter((q) => canSee(q.visibility, q.ownerUserId, access));
    },

    getQuest(id: string, projectId: string, access: LoreAccess) {
      const row = db
        .prepare(`SELECT * FROM lore_quests WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!row) return null;
      const quest = mapQuest(row, access);
      if (!canSee(quest.visibility, quest.ownerUserId, access)) return null;
      return quest;
    },

    createQuest(
      projectId: string,
      ownerUserId: string,
      input: {
        title: string;
        description?: string;
        questType?: string;
        status?: string;
        giverKind?: string | null;
        giverId?: string | null;
        prerequisites?: string[];
        objectives?: unknown[];
        rewardsDescription?: string;
        gmNotes?: string;
        visibility?: string;
        links?: unknown[];
      },
    ) {
      const ts = nowIso();
      const id = `lk-quest-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_quests
          (id, project_id, owner_user_id, title, description, quest_type, status, giver_kind, giver_id,
           prerequisites_json, objectives_json, rewards_description, gm_notes, visibility, links_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        projectId,
        ownerUserId,
        input.title.trim(),
        input.description?.trim() ?? '',
        input.questType ?? 'side',
        input.status ?? 'draft',
        input.giverKind ?? null,
        input.giverId ?? null,
        JSON.stringify(input.prerequisites ?? []),
        JSON.stringify(input.objectives ?? []),
        input.rewardsDescription?.trim() ?? '',
        input.gmNotes?.trim() ?? '',
        input.visibility ?? 'gm',
        JSON.stringify(input.links ?? []),
        ts,
        ts,
      );
      // createQuest is GM-gated at HTTP; include gmNotes in response.
      return mapQuest(
        db.prepare(`SELECT * FROM lore_quests WHERE id = ?`).get(id) as Record<string, unknown>,
        { isGm: true, isMember: true, actorIds: [ownerUserId] },
      );
    },

    updateQuest(
      id: string,
      projectId: string,
      access: LoreAccess,
      patch: Partial<{
        title: string;
        description: string;
        questType: string;
        status: string;
        giverKind: string | null;
        giverId: string | null;
        prerequisites: string[];
        objectives: unknown[];
        rewardsDescription: string;
        gmNotes: string;
        visibility: string;
        links: unknown[];
      }>,
    ) {
      const existing = this.getQuest(id, projectId, access);
      if (!existing) return null;
      if (!access.isGm && !access.actorIds.includes(existing.ownerUserId)) return null;
      const persistedGmNotes = access.isGm
        ? (patch.gmNotes ?? existing.gmNotes)
        : String(
            (
              db.prepare(`SELECT gm_notes FROM lore_quests WHERE id = ?`).get(id) as
                | Record<string, unknown>
                | undefined
            )?.gm_notes ?? '',
          );
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_quests SET
          title = ?, description = ?, quest_type = ?, status = ?, giver_kind = ?, giver_id = ?,
          prerequisites_json = ?, objectives_json = ?, rewards_description = ?, gm_notes = ?,
          visibility = ?, links_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        patch.title?.trim() ?? existing.title,
        patch.description ?? existing.description,
        patch.questType ?? existing.questType,
        patch.status ?? existing.status,
        patch.giverKind === undefined ? existing.giverKind : patch.giverKind,
        patch.giverId === undefined ? existing.giverId : patch.giverId,
        JSON.stringify(patch.prerequisites ?? existing.prerequisites),
        JSON.stringify(patch.objectives ?? existing.objectives),
        patch.rewardsDescription ?? existing.rewardsDescription,
        persistedGmNotes,
        patch.visibility ?? existing.visibility,
        JSON.stringify(patch.links ?? existing.links),
        ts,
        id,
      );
      return this.getQuest(id, projectId, access);
    },

    search(projectId: string, access: LoreAccess, q: string) {
      const query = q.trim().toLowerCase();
      if (!query) return { articles: [], notes: [], events: [], quests: [] };
      const articles = this.listArticles(projectId, access, { q: query }).slice(0, 25);
      const notes = this.listNotes(projectId, access)
        .filter(
          (n) =>
            n.title.toLowerCase().includes(query) ||
            n.bodyMarkdown.toLowerCase().includes(query) ||
            n.tags.some((t) => t.toLowerCase().includes(query)),
        )
        .slice(0, 25);
      const events = this.listEvents(projectId, access)
        .filter(
          (e) =>
            e.title.toLowerCase().includes(query) ||
            e.description.toLowerCase().includes(query),
        )
        .slice(0, 25);
      const quests = this.listQuests(projectId, access)
        .filter(
          (quest) =>
            quest.title.toLowerCase().includes(query) ||
            quest.description.toLowerCase().includes(query),
        )
        .slice(0, 25);
      return { articles, notes, events, quests };
    },

    exportArticleMarkdown(article: ReturnType<typeof mapArticle>) {
      const tags = article.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ');
      return `---
id: ${article.id}
title: "${article.title.replace(/"/g, '\\"')}"
status: ${article.status}
visibility: ${article.visibility}
tags: [${tags}]
category_id: ${article.categoryId ?? ''}
entity_type_id: ${article.entityTypeId ?? ''}
updated_at: ${article.updatedAt}
---

# ${article.title}

${article.summary ? `> ${article.summary}\n\n` : ''}${article.bodyMarkdown}
`;
    },

    createProposal(
      projectId: string,
      ownerUserId: string,
      input: {
        kind: string;
        targetId?: string | null;
        before?: unknown;
        after: unknown;
        sources?: unknown[];
      },
    ) {
      const ts = nowIso();
      const id = `lk-prop-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_ai_proposals
          (id, project_id, owner_user_id, kind, target_id, before_json, after_json, sources_json, status, revision, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)`,
      ).run(
        id,
        projectId,
        ownerUserId,
        input.kind,
        input.targetId ?? null,
        input.before === undefined ? null : JSON.stringify(input.before),
        JSON.stringify(input.after ?? {}),
        JSON.stringify(input.sources ?? []),
        ts,
        ts,
      );
      return this.getProposal(id, projectId);
    },

    getProposal(id: string, projectId: string) {
      const row = db
        .prepare(`SELECT * FROM lore_ai_proposals WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!row) return null;
      return {
        id: String(row.id),
        projectId: String(row.project_id),
        ownerUserId: String(row.owner_user_id),
        kind: String(row.kind),
        targetId: (row.target_id as string | null) ?? null,
        before: row.before_json ? parseJson(String(row.before_json), null) : null,
        after: parseJson(String(row.after_json), {} as Record<string, unknown>),
        sources: parseJson(String(row.sources_json ?? '[]'), [] as unknown[]),
        status: String(row.status),
        revision: Number(row.revision ?? 1),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      };
    },

    listProposals(projectId: string, status = 'pending') {
      return (
        db
          .prepare(
            `SELECT * FROM lore_ai_proposals WHERE project_id = ? AND status = ? ORDER BY created_at DESC LIMIT 100`,
          )
          .all(projectId, status) as Record<string, unknown>[]
      ).map((row) => this.getProposal(String(row.id), projectId)!);
    },

    dismissProposal(id: string, projectId: string, access: LoreAccess) {
      const proposal = this.getProposal(id, projectId);
      if (!proposal || proposal.status !== 'pending') return null;
      if (!access.isGm && !access.actorIds.includes(proposal.ownerUserId)) return null;
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_ai_proposals SET status = 'dismissed', updated_at = ? WHERE id = ?`,
      ).run(ts, id);
      return this.getProposal(id, projectId);
    },

    confirmProposal(
      id: string,
      projectId: string,
      access: LoreAccess,
      ownerUserId: string,
      expectedRevision: number,
    ) {
      const proposal = this.getProposal(id, projectId);
      if (!proposal) return { ok: false as const, error: 'not-found' };
      if (proposal.status !== 'pending') return { ok: false as const, error: 'stale' };
      if (proposal.revision !== expectedRevision) return { ok: false as const, error: 'stale' };
      // Confirm applies GM-gated kinds (relationships/events); only GMs may confirm.
      if (!access.isGm) {
        return { ok: false as const, error: 'not-authorized' };
      }
      const after = proposal.after as Record<string, unknown>;
      let applied: unknown = null;
      if (proposal.kind === 'create_article') {
        applied = this.createArticle(projectId, ownerUserId, {
          title: String(after.title ?? 'Vorschlag'),
          summary: typeof after.summary === 'string' ? after.summary : undefined,
          bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
          categoryId: typeof after.categoryId === 'string' ? after.categoryId : null,
          tags: Array.isArray(after.tags) ? after.tags.map(String) : undefined,
          visibility: typeof after.visibility === 'string' ? after.visibility : 'party',
          status: 'draft',
        });
      } else if (proposal.kind === 'update_article' && proposal.targetId) {
        const current = this.getArticle(proposal.targetId, projectId, access);
        if (!current) return { ok: false as const, error: 'not-found' };
        const before =
          proposal.before && typeof proposal.before === 'object' && !Array.isArray(proposal.before)
            ? (proposal.before as Record<string, unknown>)
            : null;
        if (!before) return { ok: false as const, error: 'stale' };
        const beforeUpdatedAt =
          typeof before.updatedAt === 'string' ? before.updatedAt : null;
        if (beforeUpdatedAt) {
          if (beforeUpdatedAt !== current.updatedAt) {
            return { ok: false as const, error: 'stale' };
          }
        } else {
          const beforeTitle = typeof before.title === 'string' ? before.title : null;
          const beforeBody =
            typeof before.bodyMarkdown === 'string' ? before.bodyMarkdown : null;
          if (
            (beforeTitle !== null && beforeTitle !== current.title) ||
            (beforeBody !== null && beforeBody !== current.bodyMarkdown)
          ) {
            return { ok: false as const, error: 'stale' };
          }
        }
        applied = this.updateArticle(proposal.targetId, projectId, access, {
          title: typeof after.title === 'string' ? after.title : undefined,
          summary: typeof after.summary === 'string' ? after.summary : undefined,
          bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
          tags: Array.isArray(after.tags) ? after.tags.map(String) : undefined,
        });
        if (!applied) return { ok: false as const, error: 'not-found' };
      } else if (proposal.kind === 'create_relationship') {
        applied = this.createRelationship(projectId, ownerUserId, {
          sourceKind: String(after.sourceKind ?? 'lore_article'),
          sourceId: String(after.sourceId ?? ''),
          targetKind: String(after.targetKind ?? 'lore_article'),
          targetId: String(after.targetId ?? ''),
          relationType: String(after.relationType ?? 'mentions'),
          description: typeof after.description === 'string' ? after.description : undefined,
        });
      } else if (proposal.kind === 'create_event') {
        applied = this.createEvent(projectId, ownerUserId, {
          title: String(after.title ?? 'Ereignis'),
          startSortKey: String(after.startSortKey ?? '00000000-001-001'),
          description: typeof after.description === 'string' ? after.description : undefined,
          startDisplay: typeof after.startDisplay === 'string' ? after.startDisplay : undefined,
        });
      } else if (proposal.kind === 'create_note') {
        applied = this.createNote(projectId, ownerUserId, {
          title: String(after.title ?? 'Notiz'),
          bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
          visibility: typeof after.visibility === 'string' ? after.visibility : 'private',
        });
      } else {
        return { ok: false as const, error: 'invalid-kind' };
      }
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_ai_proposals SET status = 'applied', updated_at = ? WHERE id = ?`,
      ).run(ts, id);
      return { ok: true as const, proposal: this.getProposal(id, projectId), applied };
    },
  };
}

export type LorekeeperStore = ReturnType<typeof createLorekeeperStore>;
