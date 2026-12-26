/**
 * Types, constants, and pure row mappers for world_places + world_place_map_links.
 * Private — import only from world public API.
 * Location: server/src/modules/world/internal/world-places-types.ts
 */
import {
  parseNamingStyleTagsJson,
  type WorldNamingStyleTag,
} from './world-settings.ts';

export type WorldPlaceKind =
  | 'continent'
  | 'realm'
  | 'region'
  | 'settlement'
  | 'district'
  | 'site'
  | 'building'
  | 'interior'
  | 'dungeon'
  | 'area'
  | 'country'
  | 'place'
  | 'room';

export type WorldPlaceStatus = 'placeholder' | 'draft' | 'canonical' | 'archived';

export type WorldPlaceMapUsage =
  | 'overview'
  | 'footprint'
  | 'entrance'
  | 'interior'
  | 'dungeon'
  | 'battlemap'
  | 'primary';

export type WorldPlaceVm = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly parentPlaceId: string | null;
  readonly kind: WorldPlaceKind;
  readonly name: string;
  readonly description: string | null;
  readonly status: WorldPlaceStatus;
  readonly seedKey: string | null;
  readonly sortOrder: number;
  readonly revision: number;
  readonly namingStyleTags?: readonly WorldNamingStyleTag[];
  readonly bindingReveal?: string;
  readonly bindingAssetId?: string;
};

export type WorldPlaceMapLinkVm = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
  readonly usage: WorldPlaceMapUsage;
  readonly featureId: string | null;
  readonly anchor: Record<string, unknown>;
};

export type UpsertWorldPlaceInput = {
  readonly worldProfileId: string;
  readonly placeId: string | null;
  readonly parentPlaceId: string | null;
  readonly kind: string;
  readonly name: string;
  readonly description: string | null;
  readonly status: string | null;
  readonly seedKey: string | null;
  readonly sortOrder: number | null;
  readonly namingStyleTags?: readonly string[] | null;
};

export type UpsertWorldPlaceMapLinkInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
  readonly usage: string;
  readonly featureId: string | null;
  readonly anchor: Record<string, unknown> | null;
};

export type CreateWorldNodeInput = {
  readonly worldProfileId: string;
  readonly kind: string;
  readonly name: string;
  readonly idempotencyKey: string;
  readonly subtype?: string | null;
  readonly parentPlaceId?: string | null;
  readonly description?: string | null;
};

export type CreateWorldNodeCreatedEntry = {
  readonly placeId: string;
  readonly kind: string;
  readonly name: string;
  readonly status: string;
  readonly mapId: string;
  readonly role: 'ancestor_placeholder' | 'target';
};

export type CreateWorldNodeResult = {
  readonly worldProfileId: string;
  readonly worldRootMapId: string;
  readonly targetPlaceId: string;
  readonly targetMapId: string;
  readonly created: readonly CreateWorldNodeCreatedEntry[];
  readonly idempotencyKey: string;
};

export type RenameWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly name: string;
};

export type ReparentWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly newParentPlaceId: string | null;
  readonly confirmRelocate: boolean;
};

export type ReparentWorldNodeResult = {
  readonly place: WorldPlaceVm;
  readonly primaryMapId: string | null;
  readonly parentMapId: string;
  readonly relocated: true;
};

export type DuplicateWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly deep: boolean;
};

export type DuplicateWorldNodeCreatedEntry = {
  readonly placeId: string;
  readonly mapId: string;
  readonly sourcePlaceId: string;
  readonly role: 'root' | 'deep_copy';
};

export type DuplicateWorldNodeResult = {
  readonly rootPlaceId: string;
  readonly rootMapId: string;
  readonly deep: boolean;
  readonly created: readonly DuplicateWorldNodeCreatedEntry[];
};

export type PreviewWorldNodeConsequencesInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
};

export type PreviewWorldNodeConsequencesResult = {
  readonly placeId: string;
  readonly childCount: number;
  readonly sagaBindingCount: number;
  readonly requiresConfirm: boolean;
  readonly descendantIds: readonly string[];
};

export type ArchiveWorldNodeSubtreeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly confirm: boolean;
};

export type ArchiveWorldNodeSubtreeResult = {
  readonly archivedCount: number;
  readonly placeIds: readonly string[];
  readonly consequences: PreviewWorldNodeConsequencesResult;
};

export type DeleteWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly confirm: boolean;
};

export type DeleteWorldNodeResult = {
  readonly deletedCount: number;
  readonly placeIds: readonly string[];
  readonly consequences: PreviewWorldNodeConsequencesResult;
  /** Maps deleted (exclusive to subtree). Shared maps are preserved (RPC-DATA-SHARED-MAP-DELETE fix). */
  readonly deletedMapIds: readonly string[];
  readonly preservedSharedMapIds: readonly string[];
};

export const DEFAULT_MAP_BOUNDS = '{"minX":0,"minY":0,"maxX":1000,"maxY":1000}';
export const EMPTY_LAYERS = '{"type":"FeatureCollection","features":[]}';

const ALLOWED_KINDS: ReadonlySet<string> = new Set<WorldPlaceKind>([
  'continent',
  'realm',
  'region',
  'settlement',
  'district',
  'site',
  'building',
  'interior',
  'dungeon',
  'area',
  'country',
  'place',
  'room',
]);

const ALLOWED_STATUSES: ReadonlySet<string> = new Set<WorldPlaceStatus>([
  'placeholder',
  'draft',
  'canonical',
  'archived',
]);

const ALLOWED_USAGES: ReadonlySet<string> = new Set<WorldPlaceMapUsage>([
  'overview',
  'footprint',
  'entrance',
  'interior',
  'dungeon',
  'battlemap',
  'primary',
]);

export type PlaceRow = {
  id: string;
  world_profile_id: string;
  parent_place_id: string | null;
  kind: string;
  name: string;
  description: string | null;
  status: string;
  seed_key: string | null;
  sort_order: number;
  revision: number;
  naming_style_tags_json?: string | null;
};

export type LinkRow = {
  id: string;
  world_profile_id: string;
  place_id: string;
  map_id: string;
  usage: string;
  feature_id: string | null;
  anchor: string;
};

export type PartyPlaceRow = PlaceRow & {
  binding_reveal: string;
  binding_asset_id: string;
};

export function isKind(v: string): v is WorldPlaceKind {
  return ALLOWED_KINDS.has(v);
}

export function isStatus(v: string): v is WorldPlaceStatus {
  return ALLOWED_STATUSES.has(v);
}

export function isUsage(v: string): v is WorldPlaceMapUsage {
  return ALLOWED_USAGES.has(v);
}

export function mapConstraintError(err: unknown): '23505' | '23514' | 'P0001' {
  const msg = err instanceof Error ? err.message : String(err);
  // CHECK/FOREIGN messages also contain the word "constraint" — test them first.
  if (/CHECK|FOREIGN/i.test(msg)) return '23514';
  if (/UNIQUE/i.test(msg)) return '23505';
  if (/constraint/i.test(msg)) return '23505';
  return 'P0001';
}

function parseAnchor(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    /* fall through */
  }
  return {};
}

export function toPlaceVm(
  row: PlaceRow,
  binding?: { reveal: string; assetId: string },
): WorldPlaceVm {
  const base: WorldPlaceVm = {
    id: row.id,
    worldProfileId: row.world_profile_id,
    parentPlaceId: row.parent_place_id,
    kind: isKind(row.kind) ? row.kind : 'site',
    name: row.name,
    description: row.description,
    status: isStatus(row.status) ? row.status : 'draft',
    seedKey: row.seed_key,
    sortOrder: row.sort_order,
    revision: row.revision,
    namingStyleTags: parseNamingStyleTagsJson(row.naming_style_tags_json),
  };
  if (binding) {
    return { ...base, bindingReveal: binding.reveal, bindingAssetId: binding.assetId };
  }
  return base;
}

export function toLinkVm(row: LinkRow): WorldPlaceMapLinkVm {
  return {
    id: row.id,
    worldProfileId: row.world_profile_id,
    placeId: row.place_id,
    mapId: row.map_id,
    usage: isUsage(row.usage) ? row.usage : 'overview',
    featureId: row.feature_id,
    anchor: parseAnchor(row.anchor),
  };
}
