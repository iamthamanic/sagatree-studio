/**
 * Atlas Tool-Pack handlers — Read + reversible Proposal/Confirm Write tools.
 * Location: server/src/application/aiberto-tools/atlas-tools.ts
 *
 * Security & correctness invariants:
 * - Uses ONLY public `WorldPorts` (`server/src/modules/world/index.ts`); zero internal imports.
 * - Read tools pass straight through `WorldAtlasStore`/`WorldPlacesStore` party projection:
 *   `partyOnly = !canEdit || playerView === true`, so players never leak GM secrets even with `playerView: false`.
 * - Missing, cross-world, and unauthorized `mapId` return identical non-disclosing 403 FORBIDDEN.
 * - `upsertWorldAtlasMap` OVERWRITES (does NOT merge) kind/title/layers/bounds/generatorMeta/parentMapId;
 *   every write builder preserves ALL existing fields from `currentMap` and pins `expectedRevision`.
 * - Reserved prototype-pollution keys are rejected anywhere in args.
 * - Write tools are strictly world-owner only and reversible (soft `deleted` flag only, never destructive delete).
 */
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../modules/identity/index.ts';
import { actorIdsForGovernance } from '../../modules/permissions/index.ts';
import type {
  UpsertWorldAtlasMapInput,
  WorldAtlasMapVm,
  WorldPorts,
} from '../../modules/world/index.ts';
import type { AibertoToolId } from './registry.ts';
import {
  canonicalizeArgs,
  computeArgsHash,
  type AibertoWriteProposalStore,
} from './write-proposals.ts';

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

const ALLOWED_MAP_KINDS = new Set([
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
const TERRA_CONA_BUILDING_ID_RE = /^(?=.{1,96}$)[a-zA-Z0-9:_-]+(?: [a-zA-Z0-9:_-]+)*$/;
const TERRA_CONA_ASSET_ID_RE = /^[a-z0-9-]{1,64}$/;
const TERRA_CONA_EDITS_MAX_OVERRIDES = 2000;
const MAX_LAYERS_BYTES = 1_500_000;

const MAX_FOG_ZONES = 200;
const MAX_POLYGON_POINTS = 64;
const MAX_FOG_RADIUS = 20_000;
const MAX_FOG_EXTENT = 40_000;
const MAX_COORD_ABS = 1_000_000;
const MIN_FLOOR_LEVEL = -5;
const MAX_FLOOR_LEVEL = 10;
const MAX_TITLE_LEN = 120;
const MAX_NAME_LEN = 120;
const MAX_CUSTOM_NAME_LEN = 80;
const MAX_ID_LEN = 120;
const MAX_CATEGORY_LEN = 60;
const MAX_DESCRIPTION_LEN = 500;
const MAX_ASSET_ID_LEN = 64;
const MAX_SORT_ORDER = 10_000;
const MIN_SCALE = 0.35;
const MAX_SCALE = 3.5;
const MAX_BUILDING_XZ = 1_000;

const ALLOWED_TOOL_KEYS: Readonly<Record<AtlasWriteToolId, ReadonlySet<string>>> = {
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
const NON_DISCLOSING_WORLD_FORBIDDEN_MSG = 'Atlas nicht gefunden oder kein Zugriff.';

export function isAtlasWriteToolId(id: string): id is AtlasWriteToolId {
  return (ATLAS_WRITE_TOOL_IDS as readonly string[]).includes(id);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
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

function hasControlChars(value: string): boolean {
  return CONTROL_CHAR_RE.test(value);
}

function cleanStringId(value: unknown, maxLen = MAX_ID_LEN): string | null {
  if (typeof value !== 'string') return null;
  if (hasControlChars(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || FORBIDDEN_OBJECT_KEYS.has(trimmed)) return null;
  return trimmed;
}

function parseOptionalBoolean(
  value: unknown,
  fieldName: string,
): { readonly ok: true; readonly value: boolean | undefined } | { readonly ok: false; readonly message: string } {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value !== 'boolean') {
    return { ok: false, message: `${fieldName} muss ein Boolean sein.` };
  }
  return { ok: true, value };
}

function parseOptionalSagaPublicId(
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

export type AtlasReadDispatchResult =
  | { readonly status: 'ok'; readonly toolId: AtlasReadToolId; readonly data: unknown }
  | {
      readonly status: 'error';
      readonly code: 'INVALID_ARGS' | 'FORBIDDEN' | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId: AtlasReadToolId;
    };

function mapWorldReadError(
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

export function dispatchAtlasReadTool(
  world: WorldPorts,
  toolId: AtlasReadToolId,
  actor: Actor,
  args: Record<string, unknown>,
): AtlasReadDispatchResult {
  if (hasForbiddenKeyRecursive(args)) {
    return {
      status: 'error',
      code: 'INVALID_ARGS',
      message: 'Ungültige reservierte Schlüssel in den Argumenten.',
      httpStatus: 400,
      toolId,
    };
  }

  const pv = parseOptionalBoolean(args.playerView, 'playerView');
  if (!pv.ok) {
    return { status: 'error', code: 'INVALID_ARGS', message: pv.message, httpStatus: 400, toolId };
  }
  const saga = parseOptionalSagaPublicId(args.sagaPublicId);
  if (!saga.ok) {
    return { status: 'error', code: 'INVALID_ARGS', message: saga.message, httpStatus: 400, toolId };
  }
  const playerView = pv.value ?? false;

  switch (toolId) {
    case 'atlas.list_maps': {
      const worldProfileId = cleanStringId(args.worldProfileId);
      if (!worldProfileId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.list_maps erfordert worldProfileId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.listWorldAtlasMaps(actor, worldProfileId, playerView, saga.value);
      if (!res.ok) {
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_WORLD_FORBIDDEN_MSG);
      }
      return { status: 'ok', toolId, data: { worldProfileId, maps: res.value } };
    }
    case 'atlas.get_map': {
      const mapId = cleanStringId(args.mapId);
      if (!mapId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.get_map erfordert mapId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.getWorldAtlasMap(actor, mapId, playerView, saga.value);
      if (!res.ok) {
        // Normalize BOTH P0002 (missing/unrevealed) and 42501 (unauthorized) to identical 403.
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_MAP_FORBIDDEN_MSG);
      }
      return { status: 'ok', toolId, data: { map: res.value } };
    }
    case 'atlas.list_places': {
      const worldProfileId = cleanStringId(args.worldProfileId);
      if (!worldProfileId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.list_places erfordert worldProfileId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.listWorldPlaces(actor, worldProfileId, playerView, saga.value);
      if (!res.ok) {
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_WORLD_FORBIDDEN_MSG);
      }
      // Defense-in-depth: WorldPlacesStore filters status <> 'archived', so enforce canonical-only on party view here.
      const partyOnly = playerView || !world.canEditWorld(actorIdsForGovernance(actor), worldProfileId);
      const places = partyOnly ? res.value.filter((p) => p.status === 'canonical') : res.value;
      return { status: 'ok', toolId, data: { worldProfileId, places } };
    }
  }
}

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

type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

function parseFogZone(raw: unknown, index: number): ParseResult<FogZone> {
  if (!isRecord(raw)) {
    return { ok: false, message: `revealedZones[${index}] muss ein Objekt sein.` };
  }
  const id = cleanStringId(raw.id, 100);
  if (!id) {
    return { ok: false, message: `revealedZones[${index}].id fehlt oder ist ungültig.` };
  }
  if (!isFiniteNum(raw.x) || !isFiniteNum(raw.y) || Math.abs(raw.x) > MAX_COORD_ABS || Math.abs(raw.y) > MAX_COORD_ABS) {
    return {
      ok: false,
      message: `revealedZones[${index}] erfordert endliche Zahlen für x und y (Betrag <= ${MAX_COORD_ABS}).`,
    };
  }
  let floorLevel: number | undefined;
  if (raw.floorLevel !== undefined && raw.floorLevel !== null) {
    if (
      !isFiniteNum(raw.floorLevel) ||
      !Number.isInteger(raw.floorLevel) ||
      raw.floorLevel < MIN_FLOOR_LEVEL ||
      raw.floorLevel > MAX_FLOOR_LEVEL
    ) {
      return {
        ok: false,
        message: `revealedZones[${index}].floorLevel muss eine ganze Zahl zwischen ${MIN_FLOOR_LEVEL} und ${MAX_FLOOR_LEVEL} sein.`,
      };
    }
    floorLevel = raw.floorLevel;
  }
  const floorPart = floorLevel !== undefined ? { floorLevel } : {};
  if (raw.shape === 'circle') {
    for (const k of Object.keys(raw)) {
      if (k !== 'id' && k !== 'shape' && k !== 'x' && k !== 'y' && k !== 'radius' && k !== 'floorLevel') {
        return { ok: false, message: `revealedZones[${index}] (circle) enthält unbekanntes Feld '${k}'.` };
      }
    }
    if (!isFiniteNum(raw.radius) || raw.radius <= 0 || raw.radius > MAX_FOG_RADIUS) {
      return {
        ok: false,
        message: `revealedZones[${index}] (circle) erfordert 0 < radius <= ${MAX_FOG_RADIUS}.`,
      };
    }
    return { ok: true, value: { id, shape: 'circle', x: raw.x, y: raw.y, radius: raw.radius, ...floorPart } };
  }
  if (raw.shape === 'rect') {
    for (const k of Object.keys(raw)) {
      if (k !== 'id' && k !== 'shape' && k !== 'x' && k !== 'y' && k !== 'w' && k !== 'h' && k !== 'floorLevel') {
        return { ok: false, message: `revealedZones[${index}] (rect) enthält unbekanntes Feld '${k}'.` };
      }
    }
    if (
      !isFiniteNum(raw.w) ||
      raw.w <= 0 ||
      raw.w > MAX_FOG_EXTENT ||
      !isFiniteNum(raw.h) ||
      raw.h <= 0 ||
      raw.h > MAX_FOG_EXTENT
    ) {
      return {
        ok: false,
        message: `revealedZones[${index}] (rect) erfordert 0 < w, h <= ${MAX_FOG_EXTENT}.`,
      };
    }
    return { ok: true, value: { id, shape: 'rect', x: raw.x, y: raw.y, w: raw.w, h: raw.h, ...floorPart } };
  }
  if (raw.shape === 'polygon') {
    for (const k of Object.keys(raw)) {
      if (k !== 'id' && k !== 'shape' && k !== 'x' && k !== 'y' && k !== 'points' && k !== 'floorLevel') {
        return { ok: false, message: `revealedZones[${index}] (polygon) enthält unbekanntes Feld '${k}'.` };
      }
    }
    if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length > MAX_POLYGON_POINTS) {
      return {
        ok: false,
        message: `revealedZones[${index}] (polygon) erfordert 3–${MAX_POLYGON_POINTS} Punkte.`,
      };
    }
    const points: [number, number][] = [];
    const distinct = new Set<string>();
    for (let i = 0; i < raw.points.length; i++) {
      const pt = raw.points[i];
      if (
        !Array.isArray(pt) ||
        pt.length !== 2 ||
        !isFiniteNum(pt[0]) ||
        !isFiniteNum(pt[1]) ||
        Math.abs(pt[0]) > MAX_COORD_ABS ||
        Math.abs(pt[1]) > MAX_COORD_ABS
      ) {
        return {
          ok: false,
          message: `revealedZones[${index}].points[${i}] muss [x, y] mit Betrag <= ${MAX_COORD_ABS} sein.`,
        };
      }
      distinct.add(`${pt[0]},${pt[1]}`);
      points.push([pt[0], pt[1]]);
    }
    if (distinct.size < 3) {
      return {
        ok: false,
        message: `revealedZones[${index}] (polygon) erfordert mindestens 3 verschiedene Punkte.`,
      };
    }
    return { ok: true, value: { id, shape: 'polygon', x: raw.x, y: raw.y, points, ...floorPart } };
  }
  return {
    ok: false,
    message: `revealedZones[${index}].shape muss 'circle', 'rect' oder 'polygon' sein.`,
  };
}

export function parseAtlasWriteArgs(
  toolId: AtlasWriteToolId,
  args: Record<string, unknown>,
  options?: { readonly generatePinId?: boolean },
): ParseResult<ParsedAtlasWriteArgs> {
  if (hasForbiddenKeyRecursive(args)) {
    return { ok: false, message: 'Ungültige reservierte Schlüssel in den Argumenten.' };
  }
  const allowedKeys = ALLOWED_TOOL_KEYS[toolId];
  for (const key of Object.keys(args)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, message: `Unbekanntes Argument '${key}' für ${toolId}.` };
    }
  }
  const worldProfileId = cleanStringId(args.worldProfileId);
  const mapId = cleanStringId(args.mapId);
  if (!worldProfileId || !mapId) {
    return { ok: false, message: `${toolId} erfordert worldProfileId und mapId.` };
  }

  switch (toolId) {
    case 'atlas.upsert_map_metadata': {
      let title: string | undefined;
      if (args.title !== undefined && args.title !== null) {
        if (typeof args.title !== 'string' || hasControlChars(args.title)) {
          return { ok: false, message: 'title muss ein gültiger Text sein.' };
        }
        const trimmed = args.title.trim();
        if (!trimmed || trimmed.length > MAX_TITLE_LEN) {
          return { ok: false, message: `title muss 1–${MAX_TITLE_LEN} Zeichen lang sein.` };
        }
        title = trimmed;
      }
      let kind: string | undefined;
      if (args.kind !== undefined && args.kind !== null) {
        if (typeof args.kind !== 'string' || !ALLOWED_MAP_KINDS.has(args.kind.trim())) {
          return {
            ok: false,
            message: 'kind muss world, region, settlement, scene oder legacy_tiles sein.',
          };
        }
        kind = args.kind.trim();
      }
      let sortOrder: number | undefined;
      if (args.sortOrder !== undefined && args.sortOrder !== null) {
        if (
          !isFiniteNum(args.sortOrder) ||
          !Number.isInteger(args.sortOrder) ||
          args.sortOrder < -MAX_SORT_ORDER ||
          args.sortOrder > MAX_SORT_ORDER
        ) {
          return {
            ok: false,
            message: `sortOrder muss eine ganze Zahl zwischen -${MAX_SORT_ORDER} und ${MAX_SORT_ORDER} sein.`,
          };
        }
        sortOrder = args.sortOrder;
      }
      if (title === undefined && kind === undefined && sortOrder === undefined) {
        return {
          ok: false,
          message: 'Mindestens eines von title, kind oder sortOrder ist erforderlich.',
        };
      }
      return {
        ok: true,
        value: {
          kindTag: toolId,
          worldProfileId,
          mapId,
          ...(title !== undefined ? { title } : {}),
          ...(kind !== undefined ? { kind } : {}),
          ...(sortOrder !== undefined ? { sortOrder } : {}),
        },
      };
    }

    case 'atlas.update_fog_of_war': {
      if (typeof args.enabled !== 'boolean') {
        return { ok: false, message: 'enabled muss ein Boolean sein.' };
      }
      const dh = parseOptionalBoolean(args.defaultHidden, 'defaultHidden');
      if (!dh.ok) return dh;
      let revealedZones: FogZone[] | undefined;
      if (args.revealedZones !== undefined && args.revealedZones !== null) {
        if (!Array.isArray(args.revealedZones)) {
          return { ok: false, message: 'revealedZones muss ein Array sein.' };
        }
        if (args.revealedZones.length > MAX_FOG_ZONES) {
          return { ok: false, message: `Maximal ${MAX_FOG_ZONES} Fog-of-War-Zonen erlaubt.` };
        }
        revealedZones = [];
        const seenIds = new Set<string>();
        for (let i = 0; i < args.revealedZones.length; i++) {
          const zRes = parseFogZone(args.revealedZones[i], i);
          if (!zRes.ok) return zRes;
          if (seenIds.has(zRes.value.id)) {
            return {
              ok: false,
              message: `Doppelte Fog-of-War-Zone-ID '${zRes.value.id}'.`,
            };
          }
          seenIds.add(zRes.value.id);
          revealedZones.push(zRes.value);
        }
      }
      return {
        ok: true,
        value: {
          kindTag: toolId,
          worldProfileId,
          mapId,
          enabled: args.enabled,
          ...(dh.value !== undefined ? { defaultHidden: dh.value } : {}),
          ...(revealedZones !== undefined ? { revealedZones } : {}),
        },
      };
    }

    case 'atlas.upsert_building_override': {
      const buildingId = cleanStringId(args.buildingId, 96);
      if (
        !buildingId ||
        !TERRA_CONA_BUILDING_ID_RE.test(buildingId) ||
        buildingId.startsWith('cust:')
      ) {
        return {
          ok: false,
          message:
            'buildingId fehlt oder ist ungültig (erlaubt: Buchstaben/Ziffern/:_- und einzelne innere Leerzeichen, 1–96 Zeichen, nicht cust:*).',
        };
      }
      const del = parseOptionalBoolean(args.deleted, 'deleted');
      if (!del.ok) return del;
      const patch: {
        deleted?: boolean;
        x?: number;
        z?: number;
        rotationRad?: number;
        scale?: number;
        assetId?: string;
        customName?: string;
      } = {};
      if (del.value !== undefined) patch.deleted = del.value;
      for (const xzKey of ['x', 'z'] as const) {
        const val = args[xzKey];
        if (val !== undefined && val !== null) {
          if (!isFiniteNum(val) || val < 0 || val > MAX_BUILDING_XZ) {
            return {
              ok: false,
              message: `${xzKey} muss eine endliche Zahl zwischen 0 und ${MAX_BUILDING_XZ} sein.`,
            };
          }
          patch[xzKey] = val;
        }
      }
      if (args.rotationRad !== undefined && args.rotationRad !== null) {
        if (!isFiniteNum(args.rotationRad) || Math.abs(args.rotationRad) > Math.PI * 100) {
          return { ok: false, message: 'rotationRad muss eine endliche Zahl sein.' };
        }
        patch.rotationRad = args.rotationRad;
      }
      if (args.scale !== undefined && args.scale !== null) {
        if (!isFiniteNum(args.scale) || args.scale < MIN_SCALE || args.scale > MAX_SCALE) {
          return {
            ok: false,
            message: `scale muss eine Zahl zwischen ${MIN_SCALE} und ${MAX_SCALE} sein.`,
          };
        }
        patch.scale = args.scale;
      }
      if (args.assetId !== undefined && args.assetId !== null) {
        if (typeof args.assetId !== 'string' || hasControlChars(args.assetId)) {
          return { ok: false, message: 'assetId muss ein gültiger Text sein.' };
        }
        const trimmed = args.assetId.trim();
        if (!trimmed || trimmed.length > MAX_ASSET_ID_LEN || !TERRA_CONA_ASSET_ID_RE.test(trimmed)) {
          return {
            ok: false,
            message: `assetId muss dem Muster ^[a-z0-9-]{1,${MAX_ASSET_ID_LEN}}$ entsprechen.`,
          };
        }
        patch.assetId = trimmed;
      }
      if (args.customName !== undefined && args.customName !== null) {
        if (typeof args.customName !== 'string' || hasControlChars(args.customName)) {
          return { ok: false, message: 'customName muss ein gültiger Text sein.' };
        }
        const trimmed = args.customName.trim();
        if (!trimmed || trimmed.length > MAX_CUSTOM_NAME_LEN) {
          return { ok: false, message: `customName muss 1–${MAX_CUSTOM_NAME_LEN} Zeichen lang sein.` };
        }
        patch.customName = trimmed;
      }
      if (Object.keys(patch).length === 0) {
        return {
          ok: false,
          message: 'Mindestens ein Override-Feld (deleted, x, z, rotationRad, scale, assetId, customName) ist erforderlich.',
        };
      }
      return {
        ok: true,
        value: { kindTag: toolId, worldProfileId, mapId, buildingId, ...patch },
      };
    }

    case 'atlas.add_pin_or_poi': {
      if (typeof args.name !== 'string' || hasControlChars(args.name)) {
        return { ok: false, message: 'name muss ein gültiger Text sein.' };
      }
      const name = args.name.trim();
      if (!name || name.length > MAX_NAME_LEN) {
        return { ok: false, message: `name muss 1–${MAX_NAME_LEN} Zeichen lang sein.` };
      }
      if (
        !isFiniteNum(args.x) ||
        !isFiniteNum(args.y) ||
        Math.abs(args.x) > MAX_COORD_ABS ||
        Math.abs(args.y) > MAX_COORD_ABS
      ) {
        return {
          ok: false,
          message: `x und y müssen endliche Zahlen sein (Betrag <= ${MAX_COORD_ABS}).`,
        };
      }
      let pinId: string;
      if (args.pinId !== undefined && args.pinId !== null && args.pinId !== '') {
        const cleaned = cleanStringId(args.pinId, 100);
        if (!cleaned) return { ok: false, message: 'pinId ist ungültig.' };
        pinId = cleaned;
      } else if (options?.generatePinId) {
        pinId = `pin-${randomUUID()}`;
      } else {
        return { ok: false, message: 'pinId fehlt im gespeicherten Vorschlag.' };
      }
      let category = 'poi';
      if (args.category !== undefined && args.category !== null) {
        if (typeof args.category !== 'string' || hasControlChars(args.category)) {
          return { ok: false, message: 'category muss ein gültiger Text sein.' };
        }
        const trimmed = args.category.trim();
        if (!trimmed || trimmed.length > MAX_CATEGORY_LEN) {
          return { ok: false, message: `category muss 1–${MAX_CATEGORY_LEN} Zeichen lang sein.` };
        }
        category = trimmed;
      }
      let description: string | undefined;
      if (args.description !== undefined && args.description !== null) {
        if (typeof args.description !== 'string' || hasControlChars(args.description)) {
          return { ok: false, message: 'description muss ein gültiger Text sein.' };
        }
        const trimmed = args.description.trim();
        if (trimmed.length > MAX_DESCRIPTION_LEN) {
          return { ok: false, message: `description darf höchstens ${MAX_DESCRIPTION_LEN} Zeichen lang sein.` };
        }
        if (trimmed) description = trimmed;
      }
      const discovered = parseOptionalBoolean(args.discovered, 'discovered');
      if (!discovered.ok) return discovered;
      const secret = parseOptionalBoolean(args.secret, 'secret');
      if (!secret.ok) return secret;
      return {
        ok: true,
        value: {
          kindTag: toolId,
          worldProfileId,
          mapId,
          pinId,
          name,
          x: args.x,
          y: args.y,
          category,
          ...(description !== undefined ? { description } : {}),
          discovered: discovered.value ?? true,
          secret: secret.value ?? false,
        },
      };
    }
  }
}

export function buildAtlasWriteArgsHash(parsed: ParsedAtlasWriteArgs): {
  readonly argsJson: string;
  readonly argsHash: string;
} {
  const { kindTag, ...serializable } = parsed;
  const argsJson = canonicalizeArgs(serializable);
  return { argsJson, argsHash: computeArgsHash(kindTag, argsJson) };
}

function buildBaseUpsertInput(currentMap: WorldAtlasMapVm): UpsertWorldAtlasMapInput {
  return {
    worldProfileId: currentMap.worldProfileId,
    mapId: currentMap.id,
    parentMapId: currentMap.parentMapId,
    kind: currentMap.kind,
    title: currentMap.title,
    sortOrder: currentMap.sortOrder,
    bounds: structuredClone(currentMap.bounds),
    layers: structuredClone(currentMap.layers),
    basemapStoragePath: currentMap.basemapStoragePath,
    azgaarMapStoragePath: currentMap.azgaarMapStoragePath,
    generatorMeta: structuredClone(currentMap.generatorMeta),
    expectedRevision: currentMap.revision,
  };
}

function featureHasPinId(feat: unknown, pinId: string): boolean {
  if (!isRecord(feat)) return false;
  if (feat.id === pinId) return true;
  if (isRecord(feat.properties) && feat.properties.id === pinId) return true;
  return false;
}

export function buildAtlasUpsertPayload(
  currentMap: WorldAtlasMapVm,
  parsed: ParsedAtlasWriteArgs,
): { readonly ok: true; readonly input: UpsertWorldAtlasMapInput; readonly resultMeta: Record<string, unknown> }
  | { readonly ok: false; readonly code: 'INVALID_ARGS'; readonly message: string; readonly httpStatus: number } {
  const base = buildBaseUpsertInput(currentMap);

  switch (parsed.kindTag) {
    case 'atlas.upsert_map_metadata': {
      return {
        ok: true,
        input: {
          ...base,
          title: parsed.title ?? currentMap.title,
          kind: parsed.kind ?? currentMap.kind,
          sortOrder: parsed.sortOrder ?? currentMap.sortOrder,
        },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          updatedTitle: parsed.title ?? currentMap.title,
          updatedKind: parsed.kind ?? currentMap.kind,
          updatedSortOrder: parsed.sortOrder ?? currentMap.sortOrder,
        },
      };
    }

    case 'atlas.update_fog_of_war': {
      const nextMeta = base.generatorMeta ?? {};
      if (nextMeta.unifiedCanvas !== undefined && !isRecord(nextMeta.unifiedCanvas)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende unifiedCanvas-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingCanvas = isRecord(nextMeta.unifiedCanvas) ? structuredClone(nextMeta.unifiedCanvas) : {};
      if (existingCanvas.fogOfWar !== undefined && !isRecord(existingCanvas.fogOfWar)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende fogOfWar-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const safeExistingFog: Record<string, unknown> = {};
      if (isRecord(existingCanvas.fogOfWar)) {
        for (const [k, v] of Object.entries(existingCanvas.fogOfWar)) {
          if (!FORBIDDEN_OBJECT_KEYS.has(k)) safeExistingFog[k] = structuredClone(v);
        }
      }
      if (safeExistingFog.revealedZones !== undefined && !Array.isArray(safeExistingFog.revealedZones)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende revealedZones-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const defaultHidden =
        parsed.defaultHidden !== undefined
          ? parsed.defaultHidden
          : typeof safeExistingFog.defaultHidden === 'boolean'
            ? safeExistingFog.defaultHidden
            : true;
      const revealedZones =
        parsed.revealedZones !== undefined
          ? structuredClone(parsed.revealedZones)
          : Array.isArray(safeExistingFog.revealedZones)
            ? structuredClone(safeExistingFog.revealedZones)
            : [];
      existingCanvas.fogOfWar = {
        ...safeExistingFog,
        enabled: parsed.enabled,
        defaultHidden,
        revealedZones,
      };
      nextMeta.unifiedCanvas = existingCanvas;
      return {
        ok: true,
        input: { ...base, generatorMeta: nextMeta },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          fogEnabled: parsed.enabled,
          defaultHidden,
          revealedZoneCount: revealedZones.length,
        },
      };
    }

    case 'atlas.upsert_building_override': {
      const nextMeta = base.generatorMeta ?? {};
      if (nextMeta.unifiedCanvas !== undefined && !isRecord(nextMeta.unifiedCanvas)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende unifiedCanvas-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingCanvas = isRecord(nextMeta.unifiedCanvas) ? structuredClone(nextMeta.unifiedCanvas) : {};
      if (existingCanvas.terraConaEdits !== undefined && !isRecord(existingCanvas.terraConaEdits)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende terraConaEdits-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingTc = isRecord(existingCanvas.terraConaEdits) ? structuredClone(existingCanvas.terraConaEdits) : {};
      if (
        Array.isArray(existingTc.customBuildings) &&
        existingTc.customBuildings.some((cb) => isRecord(cb) && cb.id === parsed.buildingId)
      ) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `buildingId '${parsed.buildingId}' gehört zu customBuildings und kann nicht als Override überschrieben werden.`,
          httpStatus: 400,
        };
      }
      if (existingTc.overrides !== undefined && !isRecord(existingTc.overrides)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende terraConaEdits.overrides-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const rawOverrides = isRecord(existingTc.overrides) ? existingTc.overrides : {};
      const safeOverrides: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const [k, v] of Object.entries(rawOverrides)) {
        if (!FORBIDDEN_OBJECT_KEYS.has(k)) safeOverrides[k] = structuredClone(v);
      }
      const isNewOverride = !(parsed.buildingId in safeOverrides);
      if (isNewOverride && Object.keys(safeOverrides).length >= TERRA_CONA_EDITS_MAX_OVERRIDES) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `Maximale Anzahl von ${TERRA_CONA_EDITS_MAX_OVERRIDES} Gebäude-Overrides erreicht.`,
          httpStatus: 409,
        };
      }
      const existingEntryRaw = safeOverrides[parsed.buildingId];
      const prevEntry: Record<string, unknown> = isRecord(existingEntryRaw)
        ? { ...existingEntryRaw }
        : {};
      const nextEntry: Record<string, unknown> = {
        ...prevEntry,
        id: parsed.buildingId,
        ...(parsed.deleted !== undefined ? { deleted: parsed.deleted } : {}),
        ...(parsed.x !== undefined ? { x: parsed.x } : {}),
        ...(parsed.z !== undefined ? { z: parsed.z } : {}),
        ...(parsed.rotationRad !== undefined ? { rotationRad: parsed.rotationRad } : {}),
        ...(parsed.scale !== undefined ? { scale: parsed.scale } : {}),
        ...(parsed.assetId !== undefined ? { assetId: parsed.assetId } : {}),
        ...(parsed.customName !== undefined ? { customName: parsed.customName } : {}),
      };
      safeOverrides[parsed.buildingId] = nextEntry;
      existingTc.overrides = safeOverrides;
      existingCanvas.terraConaEdits = existingTc;
      nextMeta.unifiedCanvas = existingCanvas;
      return {
        ok: true,
        input: { ...base, generatorMeta: nextMeta },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          buildingId: parsed.buildingId,
          deleted: nextEntry.deleted === true,
        },
      };
    }

    case 'atlas.add_pin_or_poi': {
      const nextLayers = base.layers ?? { type: 'FeatureCollection', features: [] };
      if (nextLayers.type !== 'FeatureCollection' || (nextLayers.features !== undefined && !Array.isArray(nextLayers.features))) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Aktuelle Karten-Layer sind keine gültige FeatureCollection.',
          httpStatus: 409,
        };
      }
      const features = Array.isArray(nextLayers.features) ? [...nextLayers.features] : [];
      if (features.some((f) => featureHasPinId(f, parsed.pinId))) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `Pin-ID '${parsed.pinId}' existiert bereits auf dieser Karte.`,
          httpStatus: 409,
        };
      }
      features.push({
        type: 'Feature',
        id: parsed.pinId,
        geometry: {
          type: 'Point',
          coordinates: [parsed.x, parsed.y],
        },
        properties: {
          id: parsed.pinId,
          name: parsed.name,
          label: parsed.name,
          category: parsed.category,
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
          discovered: parsed.discovered,
          secret: parsed.secret,
        },
      });
      nextLayers.type = 'FeatureCollection';
      nextLayers.features = features;
      if (Buffer.byteLength(JSON.stringify(nextLayers), 'utf8') > MAX_LAYERS_BYTES) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Karten-Layer überschreiten die Maximalgröße (1,5 MB).',
          httpStatus: 409,
        };
      }
      return {
        ok: true,
        input: { ...base, layers: nextLayers },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          pinId: parsed.pinId,
          name: parsed.name,
          secret: parsed.secret,
          discovered: parsed.discovered,
          featureCount: features.length,
        },
      };
    }
  }
}

export function buildAtlasProposalSummary(
  currentMap: WorldAtlasMapVm,
  parsed: ParsedAtlasWriteArgs,
): { readonly summaryDe: string; readonly preview: Record<string, unknown> } {
  switch (parsed.kindTag) {
    case 'atlas.upsert_map_metadata': {
      const changes: string[] = [];
      if (parsed.title !== undefined) changes.push(`Titel → „${parsed.title}“`);
      if (parsed.kind !== undefined) changes.push(`Typ → ${parsed.kind}`);
      if (parsed.sortOrder !== undefined) changes.push(`Sortierung → ${parsed.sortOrder}`);
      return {
        summaryDe: `Metadaten von „${currentMap.title}“ ändern (${changes.join(', ')})`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          currentTitle: currentMap.title,
          currentKind: currentMap.kind,
          currentSortOrder: currentMap.sortOrder,
          currentRevision: currentMap.revision,
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          ...(parsed.kind !== undefined ? { kind: parsed.kind } : {}),
          ...(parsed.sortOrder !== undefined ? { sortOrder: parsed.sortOrder } : {}),
        },
      };
    }
    case 'atlas.update_fog_of_war': {
      const stateLabel = parsed.enabled ? 'aktivieren' : 'deaktivieren';
      const zoneInfo =
        parsed.revealedZones !== undefined
          ? `, ${parsed.revealedZones.length} aufgedeckte Zone(n)`
          : ', bestehende Zonen beibehalten';
      return {
        summaryDe: `Fog-of-War auf „${currentMap.title}“ ${stateLabel}${zoneInfo}`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          enabled: parsed.enabled,
          ...(parsed.defaultHidden !== undefined ? { defaultHidden: parsed.defaultHidden } : {}),
          ...(parsed.revealedZones !== undefined
            ? { revealedZoneCount: parsed.revealedZones.length }
            : { preserveExistingZones: true }),
        },
      };
    }
    case 'atlas.upsert_building_override': {
      const softDeleteNote =
        parsed.deleted === true
          ? ' (weich ausblenden — reversibel, kein endgültiges Löschen)'
          : parsed.deleted === false
            ? ' (wieder einblenden)'
            : '';
      return {
        summaryDe: `Gebäude-Override „${parsed.buildingId}“ auf „${currentMap.title}“ setzen${softDeleteNote}`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          buildingId: parsed.buildingId,
          reversible: true,
          ...(parsed.deleted !== undefined ? { deleted: parsed.deleted } : {}),
          ...(parsed.x !== undefined ? { x: parsed.x } : {}),
          ...(parsed.z !== undefined ? { z: parsed.z } : {}),
          ...(parsed.rotationRad !== undefined ? { rotationRad: parsed.rotationRad } : {}),
          ...(parsed.scale !== undefined ? { scale: parsed.scale } : {}),
          ...(parsed.assetId !== undefined ? { assetId: parsed.assetId } : {}),
          ...(parsed.customName !== undefined ? { customName: parsed.customName } : {}),
        },
      };
    }
    case 'atlas.add_pin_or_poi': {
      const visLabel = parsed.secret ? ' (GM-geheim)' : parsed.discovered ? ' (sichtbar)' : ' (unentdeckt)';
      return {
        summaryDe: `Pin „${parsed.name}“${visLabel} auf „${currentMap.title}“ bei (${parsed.x}, ${parsed.y}) hinzufügen`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          pinId: parsed.pinId,
          name: parsed.name,
          x: parsed.x,
          y: parsed.y,
          category: parsed.category,
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
          discovered: parsed.discovered,
          secret: parsed.secret,
        },
      };
    }
  }
}

export function loadEditableAtlasMapForActor(
  world: WorldPorts,
  actor: Actor,
  worldProfileId: string,
  mapId: string,
): { readonly ok: true; readonly map: WorldAtlasMapVm } | { readonly ok: false; readonly code: 'FORBIDDEN' | 'INTERNAL'; readonly httpStatus: number } {
  const actorIds = actorIdsForGovernance(actor);
  if (!world.canEditWorld(actorIds, worldProfileId)) {
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  const mapRes = world.getWorldAtlasMap(actor, mapId, false, null);
  if (!mapRes.ok) {
    if (mapRes.error === 'store-unavailable') {
      return { ok: false, code: 'INTERNAL', httpStatus: 503 };
    }
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  if (mapRes.value.worldProfileId !== worldProfileId) {
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  return { ok: true, map: mapRes.value };
}

export function proposeAtlasWriteTool(deps: {
  readonly world: WorldPorts;
  readonly proposalStore: AibertoWriteProposalStore;
  readonly actor: Actor;
  readonly userId: string;
  readonly sessionId: string | null;
  readonly toolId: AtlasWriteToolId;
  readonly args: Record<string, unknown>;
  readonly nowMs: number;
}):
  | {
      readonly status: 'proposed';
      readonly proposal: {
        readonly proposalId: string;
        readonly toolId: AibertoToolId;
        readonly argsHash: string;
        readonly expectedRevision: string;
        readonly nonce: string;
        readonly summaryDe: string;
        readonly preview: Record<string, unknown>;
        readonly status: 'pending';
        readonly expiresAt: string;
        readonly createdAt: string;
      };
    }
  | {
      readonly status: 'error';
      readonly code: 'INVALID_ARGS' | 'FORBIDDEN' | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId: AtlasWriteToolId;
    } {
  const parsedRes = parseAtlasWriteArgs(deps.toolId, deps.args, { generatePinId: true });
  if (!parsedRes.ok) {
    return {
      status: 'error',
      code: 'INVALID_ARGS',
      message: parsedRes.message,
      httpStatus: 400,
      toolId: deps.toolId,
    };
  }
  const parsed = parsedRes.value;
  const { argsJson, argsHash } = buildAtlasWriteArgsHash(parsed);
  const editable = loadEditableAtlasMapForActor(
    deps.world,
    deps.actor,
    parsed.worldProfileId,
    parsed.mapId,
  );
  if (!editable.ok) {
    deps.proposalStore.recordAudit({
      proposalId: null,
      actorId: deps.userId,
      toolId: deps.toolId,
      action: editable.code === 'FORBIDDEN' ? 'denied' : 'failed',
      argsHash,
      targetResourceType: 'world_atlas_map',
      targetResourceId: parsed.mapId,
      outcomeCode: editable.code,
      nowMs: deps.nowMs,
    });
    return {
      status: 'error',
      code: editable.code,
      message:
        editable.code === 'FORBIDDEN'
          ? NON_DISCLOSING_MAP_FORBIDDEN_MSG
          : 'Atlas-Speicher ist nicht verfügbar.',
      httpStatus: editable.httpStatus,
      toolId: deps.toolId,
    };
  }

  // Dry-run payload validation at propose time (catches duplicate pinId / corrupt FeatureCollection early).
  const dryRun = buildAtlasUpsertPayload(editable.map, parsed);
  if (!dryRun.ok) {
    return {
      status: 'error',
      code: dryRun.code,
      message: dryRun.message,
      httpStatus: dryRun.httpStatus,
      toolId: deps.toolId,
    };
  }

  const { summaryDe, preview } = buildAtlasProposalSummary(editable.map, parsed);
  const expectedRevision = String(editable.map.revision);
  const created = deps.proposalStore.createProposal({
    actorId: deps.userId,
    sessionId: deps.sessionId,
    toolId: deps.toolId,
    argsJson,
    argsHash,
    expectedRevision,
    summaryDe,
    previewJson: JSON.stringify(preview),
    targetResourceType: 'world_atlas_map',
    targetResourceId: parsed.mapId,
    nowMs: deps.nowMs,
  });
  return {
    status: 'proposed',
    proposal: {
      proposalId: created.record.id,
      toolId: deps.toolId,
      argsHash: created.record.argsHash,
      expectedRevision: created.record.expectedRevision,
      nonce: created.plaintextNonce,
      summaryDe: created.record.summaryDe,
      preview,
      status: 'pending',
      expiresAt: created.record.expiresAt,
      createdAt: created.record.createdAt,
    },
  };
}
