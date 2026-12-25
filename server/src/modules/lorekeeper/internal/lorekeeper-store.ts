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

export type LoreExternalMentionCandidate = {
  readonly kind: 'world_place';
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
};

function parseStringArrayJson(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim()) seen.add(item.trim());
    }
    return [...seen];
  } catch {
    return [];
  }
}

const ALLOWED_EXTERNAL_ENDPOINT_KINDS = new Set([
  'character',
  'npc',
  'creature',
  'item',
  'session',
]);

const BASIC_VISIBILITY_DB_SET = new Set(['party', 'gm', 'private']);
const ARTICLE_VISIBILITY_SET = new Set([
  'party',
  'gm',
  'gm_only',
  'selected_players',
  'private',
  'public_candidate',
]);

function normalizeBasicVisibility(raw: string | undefined, fallback: 'party' | 'gm' | 'private'): 'party' | 'gm' | 'private' {
  const v = (raw ?? fallback).trim();
  if (v === 'gm_only' || v === 'gm') return 'gm';
  if (v === 'private') return 'private';
  if (v === 'party') return 'party';
  // Fail closed to GM-only on unknown values.
  return 'gm';
}

function effectiveVisibility(row: Record<string, unknown>): string {
  const baseVis = typeof row.visibility === 'string' ? row.visibility.trim() : '';
  const scope = typeof row.reveal_scope === 'string' ? row.reveal_scope.trim() : '';
  if (scope === 'gm_only') return 'gm_only';
  if (scope === 'selected_players' && baseVis === 'gm') return 'selected_players';
  if (scope === 'party' && (baseVis === 'party' || baseVis === 'public_candidate')) {
    return baseVis === 'public_candidate' ? 'public_candidate' : 'party';
  }
  // Fail closed when visibility is missing/unknown.
  if (baseVis === 'party' || baseVis === 'public_candidate' || baseVis === 'gm' || baseVis === 'private') {
    return baseVis;
  }
  return 'gm_only';
}

function canSee(
  visibility: string,
  ownerUserId: string,
  access: LoreAccess,
  visibleToUserIds: readonly string[] = [],
  gmOnly = false,
): boolean {
  if (gmOnly) return access.isGm;
  const isOwner = access.actorIds.includes(ownerUserId);
  if (visibility === 'private') return isOwner || access.isGm;
  if (visibility === 'gm' || visibility === 'gm_only') return access.isGm;
  if (visibility === 'selected_players') {
    if (access.isGm || isOwner) return true;
    return access.actorIds.some((id) => Boolean(id) && visibleToUserIds.includes(id));
  }
  if (visibility === 'party' || visibility === 'public_candidate') {
    return access.isMember || access.isGm || isOwner;
  }
  // Unknown visibility fails closed (matches domains/lorekeeper lore-visibility).
  return false;
}

function normalizeVisibilityForDb(
  inputVisibility: string | undefined,
  inputVisibleToUserIds: readonly string[] | undefined,
  gmOnlyFlag?: boolean,
): {
  dbVisibility: 'party' | 'gm' | 'private' | 'public_candidate';
  revealScope: 'gm_only' | 'selected_players' | 'party' | null;
  visibleToUserIds: string[];
  gmOnly: boolean;
} {
  const dedupedIds = Array.isArray(inputVisibleToUserIds)
    ? [...new Set(inputVisibleToUserIds.map((id) => String(id).trim()).filter(Boolean))]
    : [];
  const vis = (inputVisibility ?? 'party').trim();
  if (gmOnlyFlag === true || vis === 'gm_only') {
    return { dbVisibility: 'gm', revealScope: 'gm_only', visibleToUserIds: [], gmOnly: true };
  }
  if (vis === 'gm') {
    return { dbVisibility: 'gm', revealScope: null, visibleToUserIds: [], gmOnly: true };
  }
  if (vis === 'selected_players') {
    return {
      dbVisibility: 'gm',
      revealScope: 'selected_players',
      visibleToUserIds: dedupedIds,
      gmOnly: false,
    };
  }
  if (vis === 'private') {
    return { dbVisibility: 'private', revealScope: null, visibleToUserIds: [], gmOnly: false };
  }
  if (vis === 'public_candidate') {
    return {
      dbVisibility: 'public_candidate',
      revealScope: 'party',
      visibleToUserIds: [],
      gmOnly: false,
    };
  }
  if (vis === 'party') {
    return { dbVisibility: 'party', revealScope: 'party', visibleToUserIds: [], gmOnly: false };
  }
  // Fail closed on unknown visibility values.
  return { dbVisibility: 'gm', revealScope: 'gm_only', visibleToUserIds: [], gmOnly: true };
}

/** Extract `@[Multi Word Name]` and `@SingleWord` tokens (ignores email addresses, NFC-normalized). */
function parseMentionTokensLocal(markdown: string): string[] {
  const normalized = markdown.normalize('NFC');
  const out: string[] = [];
  const seenLower = new Set<string>();
  const re =
    /(?:^|[\s([>"„*_`|/—–])@(?:\[([^\]\n]{1,120})\]|([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_'-]{1,79}))/gu;
  let match: RegExpExecArray | null;
  while ((match = re.exec(normalized)) !== null) {
    const isBracketed = match[1] !== undefined;
    const raw = isBracketed
      ? match[1].trim()
      : (match[2] ?? '').trim().replace(/[.,;:!?)'"]+$/, '');
    if (raw.length < 2) continue;
    const key = raw.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.add(key);
      out.push(raw);
    }
  }
  return out;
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

  function mapArticle(row: Record<string, unknown>, access?: LoreAccess) {
    const visibility = effectiveVisibility(row);
    const rawVisibleIds = parseStringArrayJson(row.visible_to_user_ids_json);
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
      visibility,
      // Server-side redaction: never leak who else has selected_players access to non-GMs.
      visibleToUserIds: access?.isGm === true ? rawVisibleIds : [],
      status: String(row.status ?? 'draft'),
      publishStatus: String(row.publish_status ?? 'unpublished'),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  function mapRelationship(row: Record<string, unknown>, access?: LoreAccess) {
    const visibility = effectiveVisibility(row);
    const rawVisibleIds = parseStringArrayJson(row.visible_to_user_ids_json);
    const gmOnly =
      Number(row.gm_only ?? 0) === 1 || visibility === 'gm' || visibility === 'gm_only';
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
      label: String(row.label ?? ''),
      gmOnly,
      symmetric: Number(row.symmetric) === 1,
      description: String(row.description ?? ''),
      visibility,
      visibleToUserIds: access?.isGm === true ? rawVisibleIds : [],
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
      let articles = rows
        .filter((row) =>
          canSee(
            effectiveVisibility(row),
            String(row.owner_user_id),
            access,
            parseStringArrayJson(row.visible_to_user_ids_json),
          ),
        )
        .map((row) => mapArticle(row, access));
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
      if (
        !canSee(
          effectiveVisibility(row),
          String(row.owner_user_id),
          access,
          parseStringArrayJson(row.visible_to_user_ids_json),
        )
      ) {
        return null;
      }
      return mapArticle(row, access);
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
        visibleToUserIds?: readonly string[];
        status?: string;
        scope?: string;
        worldId?: string | null;
        externalMentionCandidates?: readonly LoreExternalMentionCandidate[];
      },
      creatorAccess?: LoreAccess,
    ) {
      if (!assertScopedArticleRefs(projectId, input.categoryId, input.entityTypeId)) {
        return null;
      }
      const vis = normalizeVisibilityForDb(input.visibility, input.visibleToUserIds);
      const ts = nowIso();
      const id = `lk-art-${randomUUID()}`;
      db.prepare(
        `INSERT INTO lore_articles
          (id, world_id, project_id, scope, owner_user_id, category_id, entity_type_id, title, summary,
           body_markdown, cover_asset_id, properties_json, tags_json, visibility, reveal_scope,
           visible_to_user_ids_json, status, publish_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpublished', ?, ?)`,
      ).run(
        id,
        input.worldId ?? null,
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
        vis.dbVisibility,
        vis.revealScope,
        JSON.stringify(vis.visibleToUserIds),
        input.status ?? 'draft',
        ts,
        ts,
      );
      this.syncArticleLinks(
        id,
        projectId,
        input.bodyMarkdown ?? '',
        input.worldId ?? null,
        input.externalMentionCandidates,
      );
      return mapArticle(
        db.prepare(`SELECT * FROM lore_articles WHERE id = ?`).get(id) as Record<string, unknown>,
        creatorAccess ?? { isGm: true, isMember: true, actorIds: [ownerUserId] },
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
        visibleToUserIds: readonly string[];
        status: string;
        publishStatus: string;
        worldId: string | null;
        externalMentionCandidates: readonly LoreExternalMentionCandidate[];
      }>,
    ) {
      const existingRow = db
        .prepare(`SELECT * FROM lore_articles WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!existingRow) return null;
      const existingRawVisible = parseStringArrayJson(existingRow.visible_to_user_ids_json);
      const existingVis = effectiveVisibility(existingRow);
      if (!canSee(existingVis, String(existingRow.owner_user_id), access, existingRawVisible)) {
        return null;
      }
      const existing = mapArticle(existingRow, access);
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
            : patch.publishStatus === 'approved' || patch.publishStatus === 'exported'
              ? existing.publishStatus
              : patch.publishStatus;
      const requestedVisibility = patch.visibility ?? existingVis;
      if (
        !access.isGm &&
        patch.visibility !== undefined &&
        patch.visibility !== existingVis &&
        (requestedVisibility === 'public_candidate' ||
          requestedVisibility === 'gm' ||
          requestedVisibility === 'gm_only' ||
          requestedVisibility === 'selected_players' ||
          existingVis === 'selected_players')
      ) {
        return null;
      }
      const vis =
        patch.visibility !== undefined || patch.visibleToUserIds !== undefined
          ? normalizeVisibilityForDb(
              requestedVisibility,
              patch.visibleToUserIds ?? (access.isGm ? existingRawVisible : []),
            )
          : normalizeVisibilityForDb(existingVis, existingRawVisible);
      const ts = nowIso();
      const body = patch.bodyMarkdown ?? existing.bodyMarkdown;
      const nextWorldId = patch.worldId !== undefined ? patch.worldId : existing.worldId;
      db.prepare(
        `UPDATE lore_articles SET
          title = ?, summary = ?, body_markdown = ?, category_id = ?, entity_type_id = ?,
          cover_asset_id = ?, properties_json = ?, tags_json = ?, visibility = ?, reveal_scope = ?,
          visible_to_user_ids_json = ?, status = ?, publish_status = ?, world_id = ?, updated_at = ?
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
        vis.dbVisibility,
        vis.revealScope,
        JSON.stringify(vis.visibleToUserIds),
        patch.status ?? existing.status,
        nextPublish,
        nextWorldId,
        ts,
        id,
      );
      if (patch.bodyMarkdown !== undefined) {
        this.syncArticleLinks(
          id,
          projectId,
          body,
          nextWorldId,
          patch.externalMentionCandidates,
        );
      }
      return this.getArticle(id, projectId, access);
    },

    revealArticle(
      id: string,
      projectId: string,
      access: LoreAccess,
      input: {
        visibility: 'party' | 'selected_players' | 'gm_only';
        visibleToUserIds?: readonly string[];
      },
    ) {
      if (!access.isGm) return null;
      const existingRow = db
        .prepare(`SELECT * FROM lore_articles WHERE id = ? AND project_id = ?`)
        .get(id, projectId) as Record<string, unknown> | undefined;
      if (!existingRow) return null;
      const vis = normalizeVisibilityForDb(input.visibility, input.visibleToUserIds);
      const ts = nowIso();
      db.prepare(
        `UPDATE lore_articles SET
          visibility = ?, reveal_scope = ?, visible_to_user_ids_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(vis.dbVisibility, vis.revealScope, JSON.stringify(vis.visibleToUserIds), ts, id);
      return this.getArticle(id, projectId, access);
    },

    syncArticleLinks(
      sourceArticleId: string,
      projectId: string,
      bodyMarkdown: string,
      worldId?: string | null,
      externalCandidates?: readonly LoreExternalMentionCandidate[],
    ) {
      const tokens = new Set<string>();
      const normalizedBody = bodyMarkdown.normalize('NFC');
      const re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(normalizedBody)) !== null) {
        const title = match[1]?.trim();
        if (title) tokens.add(title);
      }
      for (const mention of parseMentionTokensLocal(normalizedBody)) {
        tokens.add(mention);
      }

      // Build Unicode-aware (NFC + JS toLowerCase) lookup maps so German umlauts match reliably.
      const articleByTitle = new Map<string, { id: string; isParty: boolean }>();
      const articleRows = db
        .prepare(
          `SELECT id, title, visibility, reveal_scope FROM lore_articles WHERE project_id = ? AND status != 'archived'`,
        )
        .all(projectId) as Record<string, unknown>[];
      for (const row of articleRows) {
        const key = String(row.title ?? '').normalize('NFC').trim().toLowerCase();
        if (!key) continue;
        const vis = effectiveVisibility(row);
        const isParty = vis === 'party' || vis === 'public_candidate';
        const prev = articleByTitle.get(key);
        if (!prev || (!prev.isParty && isParty)) {
          articleByTitle.set(key, { id: String(row.id), isParty });
        }
      }

      const questByTitle = new Map<string, { id: string; isParty: boolean }>();
      const questRows = db
        .prepare(
          `SELECT id, title, visibility FROM lore_quests WHERE project_id = ? AND status != 'archived'`,
        )
        .all(projectId) as Record<string, unknown>[];
      for (const row of questRows) {
        const key = String(row.title ?? '').normalize('NFC').trim().toLowerCase();
        if (!key) continue;
        const isParty = String(row.visibility) === 'party';
        const prev = questByTitle.get(key);
        if (!prev || (!prev.isParty && isParty)) {
          questByTitle.set(key, { id: String(row.id), isParty });
        }
      }

      const externalByLabel = new Map<string, LoreExternalMentionCandidate>();
      for (const c of externalCandidates ?? []) {
        const key = c.label.normalize('NFC').trim().toLowerCase();
        if (key && !externalByLabel.has(key)) externalByLabel.set(key, c);
      }

      const insert = db.prepare(
        `INSERT INTO lore_links
          (id, project_id, world_id, source_article_id, target_kind, target_id, label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insertedKeys = new Set<string>();
      const ts = nowIso();
      db.exec('SAVEPOINT lore_sync_links');
      try {
        db.prepare(`DELETE FROM lore_links WHERE source_article_id = ? AND project_id = ?`).run(
          sourceArticleId,
          projectId,
        );
        for (const token of tokens) {
          const normKey = token.normalize('NFC').trim().toLowerCase();
          const articleTarget = articleByTitle.get(normKey);
          const ext = externalByLabel.get(normKey);
          if (articleTarget && articleTarget.id === sourceArticleId) {
            continue;
          }
          // Avoid letting a hidden gm_only article shadow a party-visible world_place.
          if (articleTarget && (articleTarget.isParty || !ext)) {
            const dedupeKey = `lore_article:${articleTarget.id}`;
            if (!insertedKeys.has(dedupeKey)) {
              insertedKeys.add(dedupeKey);
              insert.run(
                `lk-link-${randomUUID()}`,
                projectId,
                worldId ?? null,
                sourceArticleId,
                'lore_article',
                articleTarget.id,
                token,
                ts,
              );
            }
            continue;
          }
          const questTarget = questByTitle.get(normKey);
          if (questTarget && (questTarget.isParty || !ext)) {
            const dedupeKey = `quest:${questTarget.id}`;
            if (!insertedKeys.has(dedupeKey)) {
              insertedKeys.add(dedupeKey);
              insert.run(
                `lk-link-${randomUUID()}`,
                projectId,
                worldId ?? null,
                sourceArticleId,
                'quest',
                questTarget.id,
                token,
                ts,
              );
            }
            continue;
          }
          if (ext) {
            // Encode world_place under 'external' to respect lore_links.target_kind CHECK constraint.
            const encodedId = `${ext.kind}:${ext.id}`;
            const dedupeKey = `external:${encodedId}`;
            if (!insertedKeys.has(dedupeKey)) {
              insertedKeys.add(dedupeKey);
              insert.run(
                `lk-link-${randomUUID()}`,
                projectId,
                worldId ?? null,
                sourceArticleId,
                'external',
                encodedId,
                token,
                ts,
              );
            }
          }
        }
        db.exec('RELEASE SAVEPOINT lore_sync_links');
      } catch (err) {
        db.exec('ROLLBACK TO SAVEPOINT lore_sync_links');
        db.exec('RELEASE SAVEPOINT lore_sync_links');
        throw err;
      }
    },

    listArticleMentions(
      articleId: string,
      projectId: string,
      access: LoreAccess,
      externalLabelByKey?: ReadonlyMap<string, string>,
    ) {
      const rows = db
        .prepare(
          `SELECT * FROM lore_links WHERE source_article_id = ? AND project_id = ? ORDER BY created_at ASC`,
        )
        .all(articleId, projectId) as Record<string, unknown>[];
      const out: Array<{
        id: string;
        raw: string;
        targetKind: string;
        targetId: string;
        label: string;
        resolvedTitle: string;
      }> = [];
      for (const r of rows) {
        const targetKind = String(r.target_kind);
        const targetId = String(r.target_id);
        const label = String(r.label ?? '');
        if (targetKind === 'lore_article') {
          const artRow = db
            .prepare(`SELECT * FROM lore_articles WHERE id = ? AND project_id = ?`)
            .get(targetId, projectId) as Record<string, unknown> | undefined;
          if (!artRow) continue;
          if (
            !canSee(
              effectiveVisibility(artRow),
              String(artRow.owner_user_id),
              access,
              parseStringArrayJson(artRow.visible_to_user_ids_json),
            )
          ) {
            continue;
          }
          out.push({
            id: String(r.id),
            raw: label,
            targetKind,
            targetId,
            label,
            resolvedTitle: String(artRow.title),
          });
        } else if (targetKind === 'quest' || targetKind === 'lore_quest') {
          const questRow = db
            .prepare(`SELECT * FROM lore_quests WHERE id = ? AND project_id = ? AND status != 'archived'`)
            .get(targetId, projectId) as Record<string, unknown> | undefined;
          if (!questRow) continue;
          if (!canSee(String(questRow.visibility), String(questRow.owner_user_id), access)) {
            continue;
          }
          out.push({
            id: String(r.id),
            raw: label,
            targetKind: 'lore_quest',
            targetId,
            label,
            resolvedTitle: String(questRow.title),
          });
        } else if (targetKind === 'external' && targetId.startsWith('world_place:')) {
          const rawPlaceId = targetId.slice('world_place:'.length);
          const title = externalLabelByKey?.get(`world_place:${rawPlaceId}`);
          if (!title) continue;
          out.push({
            id: String(r.id),
            raw: label,
            targetKind: 'world_place',
            targetId: rawPlaceId,
            label,
            resolvedTitle: title,
          });
        } else if (targetKind === 'world_place') {
          const key = `${targetKind}:${targetId}`;
          const title = externalLabelByKey?.get(key);
          if (!title) continue;
          out.push({
            id: String(r.id),
            raw: label,
            targetKind,
            targetId,
            label,
            resolvedTitle: title,
          });
        }
      }
      return out;
    },

    listBacklinks(articleId: string, projectId: string, access: LoreAccess) {
      const rows = db
        .prepare(
          `SELECT l.*, a.title AS source_title, a.visibility AS source_visibility,
                  a.reveal_scope AS source_reveal_scope,
                  a.visible_to_user_ids_json AS source_visible_to_user_ids_json,
                  a.owner_user_id AS source_owner
           FROM lore_links l
           JOIN lore_articles a ON a.id = l.source_article_id
           WHERE l.target_kind = 'lore_article' AND l.target_id = ? AND l.project_id = ?`,
        )
        .all(articleId, projectId) as Record<string, unknown>[];
      return rows
        .filter((r) =>
          canSee(
            effectiveVisibility({
              visibility: r.source_visibility,
              reveal_scope: r.source_reveal_scope,
            }),
            String(r.source_owner),
            access,
            parseStringArrayJson(r.source_visible_to_user_ids_json),
          ),
        )
        .map((r) => ({
          id: String(r.id),
          sourceArticleId: String(r.source_article_id),
          sourceTitle: String(r.source_title),
          label: String(r.label ?? ''),
          createdAt: String(r.created_at),
        }));
    },

    listRelationships(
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
          .prepare(
            `SELECT * FROM lore_relationships WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500`,
          )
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
    },

    validateScopedEndpoint(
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
    },

    updateRelationship(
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
      const nextGmOnly = patch.gmOnly !== undefined ? patch.gmOnly : existingGmOnly;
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
    },

    revealRelationship(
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
    },

    listMentionCandidates(
      projectId: string,
      access: LoreAccess,
      q?: string,
      externalCandidates?: readonly LoreExternalMentionCandidate[],
    ) {
      const needle = (q ?? '').trim().toLowerCase();
      const out: Array<{
        kind: 'lore_article' | 'world_place' | 'lore_quest';
        id: string;
        label: string;
        subtitle?: string;
      }> = [];
      for (const a of this.listArticles(projectId, access)) {
        if (!needle || a.title.toLowerCase().includes(needle)) {
          out.push({ kind: 'lore_article', id: a.id, label: a.title, subtitle: a.summary || undefined });
        }
      }
      for (const qItem of this.listQuests(projectId, access)) {
        if (!needle || qItem.title.toLowerCase().includes(needle)) {
          out.push({ kind: 'lore_quest', id: qItem.id, label: qItem.title, subtitle: qItem.questType });
        }
      }
      for (const ext of externalCandidates ?? []) {
        if (!needle || ext.label.toLowerCase().includes(needle)) {
          out.push({ kind: ext.kind, id: ext.id, label: ext.label, subtitle: ext.subtitle });
        }
      }
      return out.slice(0, 60);
    },

    deleteRelationship(id: string, projectId: string, access: LoreAccess) {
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
        normalizeBasicVisibility(input.visibility, 'private'),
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
        normalizeBasicVisibility(input.visibility, 'gm'),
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
        normalizeBasicVisibility(patch.visibility ?? existing.visibility, 'gm'),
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
      const info = db
        .prepare(
          `UPDATE lore_ai_proposals SET status = 'dismissed', updated_at = ? WHERE id = ? AND project_id = ? AND status = 'pending'`,
        )
        .run(ts, id, projectId);
      if (Number(info.changes) !== 1) return null;
      return this.getProposal(id, projectId);
    },

    confirmProposal(
      id: string,
      projectId: string,
      access: LoreAccess,
      ownerUserId: string,
      expectedRevision: number,
      allowedWorldPlaceIds?: ReadonlySet<string>,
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
      // Wrap apply + status transition in BEGIN IMMEDIATE to prevent TOCTOU double-apply.
      db.exec('BEGIN IMMEDIATE');
      try {
        let applied: unknown = null;
        if (proposal.kind === 'create_article') {
          if (after.visibility !== undefined && typeof after.visibility !== 'string') {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          const rawVis = typeof after.visibility === 'string' ? after.visibility.trim() : 'party';
          if (!ARTICLE_VISIBILITY_SET.has(rawVis)) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          applied = this.createArticle(projectId, ownerUserId, {
            title: String(after.title ?? 'Vorschlag'),
            summary: typeof after.summary === 'string' ? after.summary : undefined,
            bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
            categoryId: typeof after.categoryId === 'string' ? after.categoryId : null,
            tags: Array.isArray(after.tags) ? after.tags.map(String) : undefined,
            visibility: rawVis,
            status: 'draft',
          });
          if (!applied) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-article-refs' };
          }
        } else if (proposal.kind === 'update_article' && proposal.targetId) {
          const current = this.getArticle(proposal.targetId, projectId, access);
          if (!current) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'not-found' };
          }
          const before =
            proposal.before && typeof proposal.before === 'object' && !Array.isArray(proposal.before)
              ? (proposal.before as Record<string, unknown>)
              : null;
          if (!before) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'stale' };
          }
          const beforeUpdatedAt =
            typeof before.updatedAt === 'string' ? before.updatedAt : null;
          if (beforeUpdatedAt) {
            if (beforeUpdatedAt !== current.updatedAt) {
              db.exec('ROLLBACK');
              return { ok: false as const, error: 'stale' };
            }
          } else {
            const beforeTitle = typeof before.title === 'string' ? before.title : null;
            const beforeBody =
              typeof before.bodyMarkdown === 'string' ? before.bodyMarkdown : null;
            if (beforeTitle === null && beforeBody === null) {
              db.exec('ROLLBACK');
              return { ok: false as const, error: 'stale' };
            }
            if (
              (beforeTitle !== null && beforeTitle !== current.title) ||
              (beforeBody !== null && beforeBody !== current.bodyMarkdown)
            ) {
              db.exec('ROLLBACK');
              return { ok: false as const, error: 'stale' };
            }
          }
          applied = this.updateArticle(proposal.targetId, projectId, access, {
            title: typeof after.title === 'string' ? after.title : undefined,
            summary: typeof after.summary === 'string' ? after.summary : undefined,
            bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
            tags: Array.isArray(after.tags) ? after.tags.map(String) : undefined,
          });
          if (!applied) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'not-found' };
          }
        } else if (proposal.kind === 'create_relationship') {
          const sourceKind = String(after.sourceKind ?? 'lore_article');
          const sourceId = String(after.sourceId ?? '');
          const targetKind = String(after.targetKind ?? 'lore_article');
          const targetId = String(after.targetId ?? '');
          if (
            !sourceId ||
            !targetId ||
            !this.validateScopedEndpoint(projectId, sourceKind, sourceId, allowedWorldPlaceIds) ||
            !this.validateScopedEndpoint(projectId, targetKind, targetId, allowedWorldPlaceIds)
          ) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-relationship-endpoint' };
          }
          applied = this.createRelationship(projectId, ownerUserId, {
            sourceKind,
            sourceId,
            targetKind,
            targetId,
            relationType: String(after.relationType ?? 'mentions'),
            description: typeof after.description === 'string' ? after.description : undefined,
          });
        } else if (proposal.kind === 'create_event') {
          if (after.visibility !== undefined && typeof after.visibility !== 'string') {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          const rawVis = typeof after.visibility === 'string' ? after.visibility.trim() : 'party';
          if (rawVis !== 'gm_only' && !BASIC_VISIBILITY_DB_SET.has(rawVis)) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          applied = this.createEvent(projectId, ownerUserId, {
            title: String(after.title ?? 'Ereignis'),
            startSortKey: String(after.startSortKey ?? '00000000-001-001'),
            description: typeof after.description === 'string' ? after.description : undefined,
            startDisplay: typeof after.startDisplay === 'string' ? after.startDisplay : undefined,
            visibility: normalizeBasicVisibility(rawVis, 'party'),
          });
          if (!applied) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-event-refs' };
          }
        } else if (proposal.kind === 'create_note') {
          if (after.visibility !== undefined && typeof after.visibility !== 'string') {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          const rawVis = typeof after.visibility === 'string' ? after.visibility.trim() : 'private';
          if (rawVis !== 'gm_only' && !BASIC_VISIBILITY_DB_SET.has(rawVis)) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'invalid-visibility' };
          }
          applied = this.createNote(projectId, ownerUserId, {
            title: String(after.title ?? 'Notiz'),
            bodyMarkdown: typeof after.bodyMarkdown === 'string' ? after.bodyMarkdown : undefined,
            visibility: normalizeBasicVisibility(rawVis, 'private'),
          });
        } else {
          db.exec('ROLLBACK');
          return { ok: false as const, error: 'invalid-kind' };
        }
        const ts = nowIso();
        const info = db
          .prepare(
            `UPDATE lore_ai_proposals SET status = 'applied', updated_at = ? WHERE id = ? AND project_id = ? AND status = 'pending' AND revision = ?`,
          )
          .run(ts, id, projectId, expectedRevision);
        if (Number(info.changes) !== 1) {
          db.exec('ROLLBACK');
          return { ok: false as const, error: 'stale' };
        }
        db.exec('COMMIT');
        return { ok: true as const, proposal: this.getProposal(id, projectId), applied };
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Already rolled back.
        }
        throw err;
      }
    },
  };
}

export type LorekeeperStore = ReturnType<typeof createLorekeeperStore>;
