/**
 * Lorekeeper categories, entity types, wiki articles, mentions, and backlinks store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-articles-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  canSee,
  effectiveVisibility,
  mapArticle,
  normalizeVisibilityForDb,
  nowIso,
  parseMentionTokensLocal,
  parseStringArrayJson,
  type LoreAccess,
  type LoreExternalMentionCandidate,
} from './lorekeeper-store-shared.ts';

export function createLorekeeperArticlesStore(db: HostDatabase) {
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

  function syncArticleLinks(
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
      .prepare(`SELECT id, title, visibility FROM lore_quests WHERE project_id = ? AND status != 'archived'`)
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
  }

  function listArticles(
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
      .prepare(`SELECT * FROM lore_articles WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500`)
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
  }

  function getArticle(id: string, projectId: string, access: LoreAccess) {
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
  }

  function createArticle(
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
    syncArticleLinks(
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
  }

  function updateArticle(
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
    const nextCategoryId = patch.categoryId === undefined ? existing.categoryId : patch.categoryId;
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
      syncArticleLinks(id, projectId, body, nextWorldId, patch.externalMentionCandidates);
    }
    return getArticle(id, projectId, access);
  }

  function revealArticle(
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
    return getArticle(id, projectId, access);
  }

  function listArticleMentions(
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
  }

  function listBacklinks(articleId: string, projectId: string, access: LoreAccess) {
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
  }

  function exportArticleMarkdown(article: ReturnType<typeof mapArticle>) {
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
  }

  return {
    listArticles,
    getArticle,
    createArticle,
    updateArticle,
    revealArticle,
    syncArticleLinks,
    listArticleMentions,
    listBacklinks,
    exportArticleMarkdown,
  };
}
