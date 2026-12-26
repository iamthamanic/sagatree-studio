/**
 * Shared constants, types, and pure validation guards for Atlas Aiberto tools.
 * Location: server/src/application/aiberto-tools/atlas-tools-shared.ts
 */
export const ATLAS_READ_TOOL_IDS = [
  'atlas.list_maps',
  'atlas.get_map',
  'atlas.list_places',
] as const;

export const ATLAS_WRITE_TOOL_IDS = [
  'atlas.upsert_map_metadata',
  'atlas.update_fog_of_war',
  'atlas.upsert_building_override',
  'atlas.add_pin_or_poi',
] as const;

export type AtlasReadToolId = (typeof ATLAS_READ_TOOL_IDS)[number];
export type AtlasWriteToolId = (typeof ATLAS_WRITE_TOOL_IDS)[number];

export const ALLOWED_MAP_KINDS = new Set([
  'world',
  'region',
  'settlement',
  'scene',
  'legacy_tiles',
]);

export const FORBIDDEN_OBJECT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
export const TERRA_CONA_BUILDING_ID_RE = /^(?=.{1,96}$)[a-zA-Z0-9:_-]+(?: [a-zA-Z0-9:_-]+)*$/;
export const TERRA_CONA_ASSET_ID_RE = /^[a-z0-9-]{1,64}$/;
export const TERRA_CONA_EDITS_MAX_OVERRIDES = 2000;
export const MAX_LAYERS_BYTES = 1_500_000;

export const MAX_FOG_ZONES = 200;
export const MAX_POLYGON_POINTS = 64;
export const MAX_FOG_RADIUS = 20_000;
export const MAX_FOG_EXTENT = 40_000;
export const MAX_COORD_ABS = 1_000_000;
export const MIN_FLOOR_LEVEL = -5;
export const MAX_FLOOR_LEVEL = 10;
export const MAX_TITLE_LEN = 120;
export const MAX_NAME_LEN = 120;
export const MAX_CUSTOM_NAME_LEN = 80;
export const MAX_ID_LEN = 120;
export const MAX_CATEGORY_LEN = 60;
export const MAX_DESCRIPTION_LEN = 500;
export const MAX_ASSET_ID_LEN = 64;
export const MAX_SORT_ORDER = 10_000;
export const MIN_SCALE = 0.35;
export const MAX_SCALE = 3.5;
export const MAX_BUILDING_XZ = 1_000;

export const ALLOWED_TOOL_KEYS: Readonly<Record<AtlasWriteToolId, ReadonlySet<string>>> = {
  'atlas.upsert_map_metadata': new Set(['worldProfileId', 'mapId', 'title', 'kind', 'sortOrder']),
  'atlas.update_fog_of_war': new Set(['worldProfileId', 'mapId', 'enabled', 'defaultHidden', 'revealedZones']),
  'atlas.upsert_building_override': new Set([
    'worldProfileId',
    'mapId',
    'buildingId',
    'deleted',
    'x',
    'z',
    'rotationRad',
    'scale',
    'assetId',
    'customName',
  ]),
  'atlas.add_pin_or_poi': new Set([
    'worldProfileId',
    'mapId',
    'name',
    'x',
    'y',
    'category',
    'description',
    'pinId',
    'discovered',
    'secret',
  ]),
};

export const NON_DISCLOSING_MAP_FORBIDDEN_MSG = 'Atlas-Karte nicht gefunden oder kein Zugriff.';
export const NON_DISCLOSING_WORLD_FORBIDDEN_MSG = 'Atlas nicht gefunden oder kein Zugriff.';

export type AtlasReadDispatchResult =
  | { readonly status: 'ok'; readonly toolId: AtlasReadToolId; readonly data: unknown }
  | {
      readonly status: 'error';
      readonly code: 'INVALID_ARGS' | 'FORBIDDEN' | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId: AtlasReadToolId;
    };

export type FogZone =
  | {
      readonly id: string;
      readonly shape: 'circle';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly floorLevel?: number;
    }
  | {
      readonly id: string;
      readonly shape: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly floorLevel?: number;
    }
  | {
      readonly id: string;
      readonly shape: 'polygon';
      readonly x: number;
      readonly y: number;
      readonly points: readonly (readonly [number, number])[];
      readonly floorLevel?: number;
    };

export type ParsedAtlasMetadataArgs = {
  readonly kindTag: 'atlas.upsert_map_metadata';
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly title?: string;
  readonly kind?: string;
  readonly sortOrder?: number;
};

export type ParsedAtlasFogArgs = {
  readonly kindTag: 'atlas.update_fog_of_war';
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly enabled: boolean;
  readonly defaultHidden?: boolean;
  readonly revealedZones?: readonly FogZone[];
};

export type ParsedAtlasBuildingOverrideArgs = {
  readonly kindTag: 'atlas.upsert_building_override';
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly buildingId: string;
  readonly deleted?: boolean;
  readonly x?: number;
  readonly z?: number;
  readonly rotationRad?: number;
  readonly scale?: number;
  readonly assetId?: string;
  readonly customName?: string;
};

export type ParsedAtlasPinArgs = {
  readonly kindTag: 'atlas.add_pin_or_poi';
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly pinId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly category: string;
  readonly description?: string;
  readonly discovered: boolean;
  readonly secret: boolean;
};

export type ParsedAtlasWriteArgs =
  | ParsedAtlasMetadataArgs
  | ParsedAtlasFogArgs
  | ParsedAtlasBuildingOverrideArgs
  | ParsedAtlasPinArgs;

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

export function isAtlasWriteToolId(id: string): id is AtlasWriteToolId {
  return (ATLAS_WRITE_TOOL_IDS as readonly string[]).includes(id);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function hasForbiddenKeyRecursive(value: unknown, depth = 0): boolean {
  if (depth > 16) return true;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeyRecursive(item, depth + 1));
  }
  if (!isRecord(value)) return false;
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) return true;
    if (hasForbiddenKeyRecursive(value[key], depth + 1)) return true;
  }
  return false;
}

export function hasControlChars(value: string): boolean {
  return CONTROL_CHAR_RE.test(value);
}

export function cleanStringId(value: unknown, maxLen = MAX_ID_LEN): string | null {
  if (typeof value !== 'string') return null;
  if (hasControlChars(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || FORBIDDEN_OBJECT_KEYS.has(trimmed)) return null;
  return trimmed;
}

export function parseOptionalBoolean(
  value: unknown,
  fieldName: string,
): { readonly ok: true; readonly value: boolean | undefined } | { readonly ok: false; readonly message: string } {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value !== 'boolean') {
    return { ok: false, message: `${fieldName} muss ein Boolean sein.` };
  }
  return { ok: true, value };
}

export function parseOptionalSagaPublicId(
  value: unknown,
): { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly message: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string' || hasControlChars(value)) {
    return { ok: false, message: 'sagaPublicId muss ein gültiger Text sein.' };
  }
  const trimmed = value.trim();
  if (trimmed.length > 64) {
    return { ok: false, message: 'sagaPublicId ist zu lang.' };
  }
  return { ok: true, value: trimmed || null };
}

export function mapWorldReadError(
  toolId: AtlasReadToolId,
  error: string,
  forbiddenMessage: string,
): AtlasReadDispatchResult {
  if (error === '22023') {
    return {
      status: 'error',
      code: 'INVALID_ARGS',
      message: 'Ungültige Atlas-Parameter.',
      httpStatus: 400,
      toolId,
    };
  }
  if (error === 'store-unavailable') {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Atlas-Speicher ist nicht verfügbar.',
      httpStatus: 503,
      toolId,
    };
  }
  return {
    status: 'error',
    code: 'FORBIDDEN',
    message: forbiddenMessage,
    httpStatus: 403,
    toolId,
  };
}
