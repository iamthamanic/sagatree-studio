/**
 * Lorekeeper domain contracts — wiki, relationships, chronicle, notes, canvas, quests.
 * Location: src/domains/lorekeeper/contracts/lorekeeper.types.ts
 */

export type LoreScope = 'world' | 'saga' | 'personal';
export type LoreVisibility = 'party' | 'gm' | 'private' | 'public_candidate';
export type LoreArticleStatus = 'draft' | 'canon' | 'archived';
export type LorePublishStatus = 'unpublished' | 'approved' | 'exported';

export type LoreFieldType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'boolean'
  | 'single_select'
  | 'multi_select'
  | 'fiction_date'
  | 'entity_ref'
  | 'entity_refs'
  | 'asset_ref'
  | 'url';

export type LoreFieldDef = {
  readonly id: string;
  readonly label: string;
  readonly type: LoreFieldType;
  readonly required?: boolean;
  readonly options?: readonly string[];
  readonly defaultValue?: unknown;
};

export type LoreCategory = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly sortOrder: number;
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreEntityType = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly categoryId: string | null;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly fields: readonly LoreFieldDef[];
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreArticle = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly categoryId: string | null;
  readonly entityTypeId: string | null;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly coverAssetId: string | null;
  readonly properties: Record<string, unknown>;
  readonly tags: readonly string[];
  readonly visibility: LoreVisibility;
  readonly status: LoreArticleStatus;
  readonly publishStatus: LorePublishStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreRefKind =
  | 'lore_article'
  | 'character'
  | 'npc'
  | 'creature'
  | 'item'
  | 'quest'
  | 'session'
  | 'event'
  | 'note'
  | 'external';

export type LoreLink = {
  readonly id: string;
  readonly projectId: string | null;
  readonly worldId: string | null;
  readonly sourceArticleId: string;
  readonly targetKind: LoreRefKind;
  readonly targetId: string;
  readonly label: string;
  readonly createdAt: string;
};

export type LoreRelationship = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly sourceKind: string;
  readonly sourceId: string;
  readonly targetKind: string;
  readonly targetId: string;
  readonly relationType: string;
  readonly symmetric: boolean;
  readonly description: string;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly validFromJson: string | null;
  readonly validToJson: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreCalendarMonth = {
  readonly name: string;
  readonly days: number;
};

export type LoreCalendar = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly name: string;
  readonly epochLabel: string;
  readonly months: readonly LoreCalendarMonth[];
  readonly weekdays: readonly string[];
  readonly leapRules: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreAge = {
  readonly id: string;
  readonly calendarId: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly name: string;
  readonly description: string;
  readonly startSortKey: string;
  readonly endSortKey: string | null;
  readonly colorToken: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** One ~15-minute Actual-Play chunk inside a Storygraph session. */
export type LoreStoryChunk = {
  readonly startMinute: number;
  readonly endMinute: number;
  readonly title: string;
  readonly summary: string;
};

/** Table roster: GM / players (with real character names) / featured NPCs. */
export type LoreStoryRosterEntry = {
  readonly role: 'gm' | 'player' | 'npc';
  /** Human player name (or "GM"). */
  readonly playerName: string;
  /** In-world character / NPC name. */
  readonly characterName: string;
  readonly characterId?: string | null;
  /** Optional player / GM face URL. */
  readonly playerAvatarUrl?: string | null;
  /** Optional character / NPC portrait URL. */
  readonly characterPortraitUrl?: string | null;
};

/** Dice / check payload inside a Live-Log line. */
export type LoreLiveLogDice = {
  readonly label: string;
  readonly target?: number | null;
  readonly roll?: number | null;
  readonly modifier?: number | null;
  readonly total?: number | null;
  readonly result?: 'success' | 'fail' | 'crit' | 'fumble' | 'mixed' | null;
};

/**
 * One Live-Log line (Actual-Play session log).
 * Stored as JSON array in `transcriptMarkdown` with prefix `lore-live-log-v1`.
 */
export type LoreLiveLogEntry = {
  /** Clock time inside the session, e.g. "12:04". */
  readonly t: string;
  /**
   * table = OOC banter · narration = GM world · speech = player IC/OOC mix ·
   * npc = GM voicing an NPC · dice = roll callout · action = declared table action
   */
  readonly kind: 'table' | 'narration' | 'speech' | 'npc' | 'dice' | 'action';
  readonly playerName?: string;
  readonly characterName?: string;
  /** Who is physically speaking at the table (NPCs are always GM). */
  readonly spokenBy?: 'gm' | 'player';
  readonly text: string;
  readonly dice?: LoreLiveLogDice | null;
  readonly action?: string | null;
};

export const LORE_LIVE_LOG_PREFIX = 'lore-live-log-v1';

export type LoreEvent = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly calendarId: string | null;
  readonly ageId: string | null;
  readonly title: string;
  readonly description: string;
  /** Full play transcript (Storygraph); empty for pure history events. */
  readonly transcriptMarkdown: string;
  /** 15-minute chunk summaries for Storygraph sessions. */
  readonly storyChunks: readonly LoreStoryChunk[];
  /** Who sat at the table for this session. */
  readonly storyRoster: readonly LoreStoryRosterEntry[];
  readonly eventType: string;
  readonly startSortKey: string;
  readonly endSortKey: string | null;
  readonly startDisplay: string;
  readonly endDisplay: string | null;
  readonly fuzzy: boolean;
  readonly participants: readonly { kind: string; id: string; label?: string }[];
  readonly tags: readonly string[];
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly sourceSessionId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreNote = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly title: string;
  readonly bodyMarkdown: string;
  readonly tags: readonly string[];
  readonly pinned: boolean;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly links: readonly { kind: string; id: string; label?: string }[];
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreCanvasViewport = {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly background?: string;
};

export type LoreCanvasBoard = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly title: string;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly viewport: LoreCanvasViewport;
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreCanvasNode = {
  readonly id: string;
  readonly boardId: string;
  readonly kind: string;
  readonly refId: string | null;
  readonly title: string;
  readonly body: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly meta: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreCanvasEdge = {
  readonly id: string;
  readonly boardId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly label: string;
  readonly createdAt: string;
};

export type LoreQuestStatus =
  | 'draft'
  | 'available'
  | 'active'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'archived';

export type LoreQuestObjective = {
  readonly id: string;
  readonly description: string;
  readonly completed: boolean;
  readonly parentId?: string;
};

export type LoreQuest = {
  readonly id: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly title: string;
  readonly description: string;
  readonly questType: 'main' | 'side' | 'personal';
  readonly status: LoreQuestStatus;
  readonly giverKind: string | null;
  readonly giverId: string | null;
  readonly prerequisites: readonly string[];
  readonly objectives: readonly LoreQuestObjective[];
  readonly rewardsDescription: string;
  readonly gmNotes: string;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly links: readonly { kind: string; id: string; label?: string }[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LorekeeperPaneId = 'wiki' | 'relationships' | 'chronicle' | 'canvas';

export const LOREKEEPER_PANES: readonly LorekeeperPaneId[] = [
  'wiki',
  'relationships',
  'chronicle',
  'canvas',
] as const;

export const DEFAULT_LORE_CATEGORIES: readonly {
  slug: string;
  name: string;
  description: string;
  icon: string;
}[] = [
  {
    slug: 'geography',
    name: 'Geographie',
    description: 'Orte, Landschaften und geografische Besonderheiten',
    icon: 'globe',
  },
  {
    slug: 'politics',
    name: 'Politik',
    description: 'Regierungssysteme, Machtstrukturen und Gesetze',
    icon: 'scales',
  },
  {
    slug: 'society',
    name: 'Gesellschaft',
    description: 'Soziale Strukturen, Klassen und Hierarchien',
    icon: 'users',
  },
  {
    slug: 'culture',
    name: 'Kultur',
    description: 'Traditionen, Kunst, Bräuche und Feste',
    icon: 'palette',
  },
  {
    slug: 'history',
    name: 'Geschichte',
    description: 'Ereignisse, Epochen und Legenden',
    icon: 'clock',
  },
  {
    slug: 'tech-magic',
    name: 'Technologie & Magie',
    description: 'Erfindungen, Magiesysteme und Wissenschaft',
    icon: 'sparkle',
  },
  {
    slug: 'economy',
    name: 'Wirtschaft',
    description: 'Handel, Währungen, Ressourcen und Berufe',
    icon: 'coins',
  },
  {
    slug: 'religion',
    name: 'Religion & Mythologie',
    description: 'Götter, Glaubenssysteme und Rituale',
    icon: 'church',
  },
  {
    slug: 'languages',
    name: 'Sprachen',
    description: 'Dialekte, Schriften und Kommunikation',
    icon: 'chat',
  },
  {
    slug: 'flora-fauna',
    name: 'Flora & Fauna',
    description: 'Tiere, Pflanzen und Kreaturen',
    icon: 'leaf',
  },
] as const;

export const DEFAULT_RELATION_TYPES: readonly string[] = [
  'parent_of',
  'child_of',
  'sibling_of',
  'spouse_of',
  'friend_of',
  'enemy_of',
  'ally_of',
  'member_of',
  'leads',
  'reports_to',
  'belongs_to',
  'created_by',
  'owned_by',
  'involved_in',
  'supports',
  'opposes',
  'mentions',
] as const;
