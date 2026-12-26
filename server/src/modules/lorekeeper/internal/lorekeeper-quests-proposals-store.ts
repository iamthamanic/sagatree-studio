/**
 * Lorekeeper quests, search, mention candidates, and AI proposals store slice.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-quests-proposals-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  ARTICLE_VISIBILITY_SET,
  BASIC_VISIBILITY_DB_SET,
  canSee,
  mapQuest,
  normalizeBasicVisibility,
  nowIso,
  parseJson,
  type LoreAccess,
  type LoreExternalMentionCandidate,
} from './lorekeeper-store-shared.ts';
import type { createLorekeeperArticlesStore } from './lorekeeper-articles-store.ts';
import type { createLorekeeperRelationshipsStore } from './lorekeeper-relationships-store.ts';
import type { createLorekeeperChronicleStore } from './lorekeeper-chronicle-store.ts';

type LorekeeperQuestsProposalsDeps = {
  articles: ReturnType<typeof createLorekeeperArticlesStore>;
  relationships: ReturnType<typeof createLorekeeperRelationshipsStore>;
  chronicle: ReturnType<typeof createLorekeeperChronicleStore>;
};

export function createLorekeeperQuestsProposalsStore(
  db: HostDatabase,
  deps: LorekeeperQuestsProposalsDeps,
) {
  function listQuests(projectId: string, access: LoreAccess) {
    return (
      db
        .prepare(
          `SELECT * FROM lore_quests WHERE project_id = ? AND status != 'archived' ORDER BY updated_at DESC LIMIT 500`,
        )
        .all(projectId) as Record<string, unknown>[]
    )
      .map((row) => mapQuest(row, access))
      .filter((q) => canSee(q.visibility, q.ownerUserId, access));
  }

  function getQuest(id: string, projectId: string, access: LoreAccess) {
    const row = db
      .prepare(`SELECT * FROM lore_quests WHERE id = ? AND project_id = ?`)
      .get(id, projectId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const quest = mapQuest(row, access);
    if (!canSee(quest.visibility, quest.ownerUserId, access)) return null;
    return quest;
  }

  function createQuest(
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
  }

  function updateQuest(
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
    const existing = getQuest(id, projectId, access);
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
    return getQuest(id, projectId, access);
  }

  function listMentionCandidates(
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
      visibility?: string;
    }> = [];
    for (const a of deps.articles.listArticles(projectId, access)) {
      if (!needle || a.title.toLowerCase().includes(needle)) {
        out.push({
          kind: 'lore_article',
          id: a.id,
          label: a.title,
          subtitle: a.summary || undefined,
          visibility: a.visibility,
        });
      }
    }
    for (const qItem of listQuests(projectId, access)) {
      if (!needle || qItem.title.toLowerCase().includes(needle)) {
        out.push({
          kind: 'lore_quest',
          id: qItem.id,
          label: qItem.title,
          subtitle: qItem.questType,
          visibility: qItem.visibility,
        });
      }
    }
    for (const ext of externalCandidates ?? []) {
      if (!needle || ext.label.toLowerCase().includes(needle)) {
        out.push({ kind: ext.kind, id: ext.id, label: ext.label, subtitle: ext.subtitle });
      }
    }
    return out.slice(0, 60);
  }

  function search(projectId: string, access: LoreAccess, q: string) {
    const query = q.trim().toLowerCase();
    if (!query) return { articles: [], notes: [], events: [], quests: [] };
    const articles = deps.articles.listArticles(projectId, access, { q: query }).slice(0, 25);
    const notes = deps.chronicle
      .listNotes(projectId, access)
      .filter(
        (n) =>
          n.title.toLowerCase().includes(query) ||
          n.bodyMarkdown.toLowerCase().includes(query) ||
          n.tags.some((t) => t.toLowerCase().includes(query)),
      )
      .slice(0, 25);
    const events = deps.chronicle
      .listEvents(projectId, access)
      .filter(
        (e) =>
          e.title.toLowerCase().includes(query) || e.description.toLowerCase().includes(query),
      )
      .slice(0, 25);
    const quests = listQuests(projectId, access)
      .filter(
        (quest) =>
          quest.title.toLowerCase().includes(query) ||
          quest.description.toLowerCase().includes(query),
      )
      .slice(0, 25);
    return { articles, notes, events, quests };
  }

  function getProposal(id: string, projectId: string) {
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
  }

  function createProposal(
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
    return getProposal(id, projectId);
  }

  function listProposals(projectId: string, status = 'pending') {
    return (
      db
        .prepare(
          `SELECT * FROM lore_ai_proposals WHERE project_id = ? AND status = ? ORDER BY created_at DESC LIMIT 100`,
        )
        .all(projectId, status) as Record<string, unknown>[]
    ).map((row) => getProposal(String(row.id), projectId)!);
  }

  function dismissProposal(id: string, projectId: string, access: LoreAccess) {
    const proposal = getProposal(id, projectId);
    if (!proposal || proposal.status !== 'pending') return null;
    if (!access.isGm && !access.actorIds.includes(proposal.ownerUserId)) return null;
    const ts = nowIso();
    const info = db
      .prepare(
        `UPDATE lore_ai_proposals SET status = 'dismissed', updated_at = ? WHERE id = ? AND project_id = ? AND status = 'pending'`,
      )
      .run(ts, id, projectId);
    if (Number(info.changes) !== 1) return null;
    return getProposal(id, projectId);
  }

  function confirmProposal(
    id: string,
    projectId: string,
    access: LoreAccess,
    ownerUserId: string,
    expectedRevision: number,
    allowedWorldPlaceIds?: ReadonlySet<string>,
  ) {
    const proposal = getProposal(id, projectId);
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
        applied = deps.articles.createArticle(projectId, ownerUserId, {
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
        const current = deps.articles.getArticle(proposal.targetId, projectId, access);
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
        const beforeUpdatedAt = typeof before.updatedAt === 'string' ? before.updatedAt : null;
        if (beforeUpdatedAt) {
          if (beforeUpdatedAt !== current.updatedAt) {
            db.exec('ROLLBACK');
            return { ok: false as const, error: 'stale' };
          }
        } else {
          const beforeTitle = typeof before.title === 'string' ? before.title : null;
          const beforeBody = typeof before.bodyMarkdown === 'string' ? before.bodyMarkdown : null;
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
        applied = deps.articles.updateArticle(proposal.targetId, projectId, access, {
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
          !deps.relationships.validateScopedEndpoint(
            projectId,
            sourceKind,
            sourceId,
            allowedWorldPlaceIds,
          ) ||
          !deps.relationships.validateScopedEndpoint(
            projectId,
            targetKind,
            targetId,
            allowedWorldPlaceIds,
          )
        ) {
          db.exec('ROLLBACK');
          return { ok: false as const, error: 'invalid-relationship-endpoint' };
        }
        applied = deps.relationships.createRelationship(projectId, ownerUserId, {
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
        applied = deps.chronicle.createEvent(projectId, ownerUserId, {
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
        applied = deps.chronicle.createNote(projectId, ownerUserId, {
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
      return { ok: true as const, proposal: getProposal(id, projectId), applied };
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Already rolled back.
      }
      throw err;
    }
  }

  return {
    listQuests,
    getQuest,
    createQuest,
    updateQuest,
    listMentionCandidates,
    search,
    createProposal,
    getProposal,
    listProposals,
    dismissProposal,
    confirmProposal,
  };
}
