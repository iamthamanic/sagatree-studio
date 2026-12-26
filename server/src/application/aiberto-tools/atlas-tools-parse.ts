/**
 * Argument parsing and canonical hashing for Atlas write tools.
 * Location: server/src/application/aiberto-tools/atlas-tools-parse.ts
 */
import { randomUUID } from 'node:crypto';
import { canonicalizeArgs, computeArgsHash } from './write-proposals.ts';
import {
  ALLOWED_MAP_KINDS,
  ALLOWED_TOOL_KEYS,
  MAX_ASSET_ID_LEN,
  MAX_BUILDING_XZ,
  MAX_CATEGORY_LEN,
  MAX_COORD_ABS,
  MAX_CUSTOM_NAME_LEN,
  MAX_DESCRIPTION_LEN,
  MAX_FLOOR_LEVEL,
  MAX_FOG_EXTENT,
  MAX_FOG_RADIUS,
  MAX_FOG_ZONES,
  MAX_NAME_LEN,
  MAX_POLYGON_POINTS,
  MAX_SCALE,
  MAX_SORT_ORDER,
  MAX_TITLE_LEN,
  MIN_FLOOR_LEVEL,
  MIN_SCALE,
  TERRA_CONA_ASSET_ID_RE,
  TERRA_CONA_BUILDING_ID_RE,
  cleanStringId,
  hasControlChars,
  hasForbiddenKeyRecursive,
  isFiniteNum,
  isRecord,
  parseOptionalBoolean,
  type AtlasWriteToolId,
  type FogZone,
  type ParseResult,
  type ParsedAtlasWriteArgs,
} from './atlas-tools-shared.ts';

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
