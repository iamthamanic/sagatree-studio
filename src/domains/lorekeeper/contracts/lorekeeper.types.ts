/**
 * Lorekeeper domain contracts — wiki, relationships, chronicle, notes, canvas, quests.
 * Location: src/domains/lorekeeper/contracts/lorekeeper.types.ts
 */

import type {
  WorldNamingStyleTag,
  WorldSettingGenre,
} from '../../world/setting-presets';

export type LoreScope = 'world' | 'saga' | 'personal';
export type LoreVisibility =
  | 'party'
  | 'gm'
  | 'gm_only'
  | 'selected_players'
  | 'private'
  | 'public_candidate';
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
  readonly visibleToUserIds?: readonly string[];
  readonly status: LoreArticleStatus;
  readonly publishStatus: LorePublishStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LoreResolvedMention = {
  readonly id: string;
  readonly raw: string;
  readonly targetKind: string;
  readonly targetId: string;
  readonly label: string;
  readonly resolvedTitle: string;
};

export type LoreMentionCandidate = {
  readonly kind: 'lore_article' | 'world_place' | 'lore_quest';
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
  readonly visibility?: string;
};

export type LoreWorldSettings = {
  readonly worldId: string;
  readonly title: string;
  readonly settingGenre: WorldSettingGenre;
  readonly currencyLabel: string;
  readonly namingStyleTags: readonly WorldNamingStyleTag[];
  readonly canEdit: boolean;
};

export type LoreSagaMember = {
  readonly userId: string;
  readonly role: string;
};

export type LoreRefKind =
  | 'lore_article'
  | 'world_place'
  | 'character'
  | 'npc'
  | 'creature'
  | 'item'
  | 'quest'
  | 'lore_quest'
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
  readonly label?: string;
  readonly gmOnly?: boolean;
  readonly symmetric: boolean;
  readonly description: string;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly visibleToUserIds?: readonly string[];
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

export type LoreCanvasBoard = {
  readonly id: string;
  readonly worldId: string | null;
  readonly projectId: string | null;
  readonly scope: LoreScope;
  readonly ownerUserId: string;
  readonly title: string;
  readonly visibility: Exclude<LoreVisibility, 'public_candidate'>;
  readonly viewport: { x: number; y: number; zoom: number };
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

export type LorekeeperPaneId =
  | 'wiki'
  | 'relationships'
  | 'chronicle'
  | 'canvas'
  | 'notes';

export const LOREKEEPER_PANES: readonly LorekeeperPaneId[] = [
  'wiki',
  'relationships',
  'chronicle',
  'canvas',
  'notes',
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

export const LORE_CORE_RELATION_TYPES = [
  'ally',
  'rival',
  'member_of',
  'located_in',
  'owns',
  'secret_link',
] as const;

export const DEFAULT_RELATION_TYPES: readonly string[] = [
  ...LORE_CORE_RELATION_TYPES,
  'parent_of',
  'child_of',
  'sibling_of',
  'spouse_of',
  'friend_of',
  'enemy_of',
  'ally_of',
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
