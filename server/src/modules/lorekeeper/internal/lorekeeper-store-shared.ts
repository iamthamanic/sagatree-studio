/**
 * Shared types, visibility checks, token parsing, and row mappers for the Lorekeeper store.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-store-shared.ts
 */

export type LoreAccess = {
  readonly isGm: boolean;
  readonly isMember: boolean;
  readonly actorIds: readonly string[];
};

export type LoreExternalMentionCandidate = {
  readonly kind: 'world_place';
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function parseStringArrayJson(raw: unknown): string[] {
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

export const ALLOWED_EXTERNAL_ENDPOINT_KINDS = new Set([
  'character',
  'npc',
  'creature',
  'item',
  'session',
]);

export const BASIC_VISIBILITY_DB_SET = new Set(['party', 'gm', 'private']);
export const ARTICLE_VISIBILITY_SET = new Set([
  'party',
  'gm',
  'gm_only',
  'selected_players',
  'private',
  'public_candidate',
]);

export function normalizeBasicVisibility(
  raw: string | undefined,
  fallback: 'party' | 'gm' | 'private',
): 'party' | 'gm' | 'private' {
  const v = (raw ?? fallback).trim();
  if (v === 'gm_only' || v === 'gm') return 'gm';
  if (v === 'private') return 'private';
  if (v === 'party') return 'party';
  // Fail closed to GM-only on unknown values.
  return 'gm';
}

export function effectiveVisibility(row: Record<string, unknown>): string {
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

export function canSee(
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

export function normalizeVisibilityForDb(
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
export function parseMentionTokensLocal(markdown: string): string[] {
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

export const DEFAULT_CATEGORIES = [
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

export function mapCategory(row: Record<string, unknown>) {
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

export function mapEntityType(row: Record<string, unknown>) {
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

export function mapArticle(row: Record<string, unknown>, access?: LoreAccess) {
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

export function mapRelationship(row: Record<string, unknown>, access?: LoreAccess) {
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

export function mapCalendar(row: Record<string, unknown>) {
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

export function mapAge(row: Record<string, unknown>) {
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

export function mapEvent(row: Record<string, unknown>) {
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

export function mapNote(row: Record<string, unknown>) {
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

export function mapBoard(row: Record<string, unknown>) {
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

export function mapNode(row: Record<string, unknown>) {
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

export function mapEdge(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    fromNodeId: String(row.from_node_id),
    toNodeId: String(row.to_node_id),
    label: String(row.label ?? ''),
    createdAt: String(row.created_at),
  };
}

export function mapQuest(row: Record<string, unknown>, access?: LoreAccess) {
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
