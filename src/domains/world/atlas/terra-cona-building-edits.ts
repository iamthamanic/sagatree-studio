/**
 * terra-cona-building-edits — Persistent GM overrides, tombstones, and custom-placed buildings
 * across all 54 Meshopt Terra Cona assets on the World Atlas.
 * Location: src/domains/world/atlas/terra-cona-building-edits.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 * - `overrides`: keyed map of edits/tombstones on procedural buildings (capitals, secondary towns, POIs).
 * - `customBuildings`: GM-placed instances using any of the 54 modular Meshopt assets.
 * - `gmNote`: strictly GM-only; stripped by FE & Host `party-map-projection.ts` for players!
 */

export const TERRA_CONA_EDITS_MAX_OVERRIDES = 2000 as const;
export const TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS = 500 as const;
export const TERRA_CONA_EDITS_COORD_SCALE_VERSION = 3 as const;
export const TERRA_CONA_EDITS_LEGACY_COORD_SCALE = 1.55 as const;
export const TERRA_CONA_EDITS_MAP_Z_OFFSET = 170 as const;
export const TERRA_CONA_EDITS_MAP_Z_SCALE = 1.21 as const;
export const TERRA_CONA_EDITS_MAX_COORD = 1550 as const;
export const TERRA_CONA_EDITS_DEFAULT_CENTER = 775 as const;

type CoordTransform = {
  readonly scaleX: number;
  readonly scaleZ: number;
  readonly offsetZ: number;
};

const IDENTITY_COORD_TRANSFORM: CoordTransform = { scaleX: 1, scaleZ: 1, offsetZ: 0 };
const V1_TO_V3_COORD_TRANSFORM: CoordTransform = {
  scaleX: TERRA_CONA_EDITS_LEGACY_COORD_SCALE,
  scaleZ: TERRA_CONA_EDITS_MAP_Z_SCALE,
  offsetZ: TERRA_CONA_EDITS_MAP_Z_OFFSET,
};
const V2_TO_V3_COORD_TRANSFORM: CoordTransform = {
  scaleX: 1,
  scaleZ: TERRA_CONA_EDITS_MAP_Z_SCALE / TERRA_CONA_EDITS_LEGACY_COORD_SCALE,
  offsetZ: TERRA_CONA_EDITS_MAP_Z_OFFSET,
};

function resolveCoordTransform(raw: number | CoordTransform): CoordTransform {
  return typeof raw === 'number' ? { scaleX: raw, scaleZ: raw, offsetZ: 0 } : raw;
}
export const TERRA_CONA_BUILDING_ID_RE = /^(?=.{1,96}$)[a-zA-Z0-9:_-]+(?: [a-zA-Z0-9:_-]+)*$/;
export const TERRA_CONA_ASSET_ID_RE = /^[a-z0-9-]+$/;

/**
 * Legacy compatibility map for the removed PR #1514 procedural regional-kit (`rk-*`) IDs.
 * Persisted GM overrides and custom buildings transparently resolve to real textured Meshy GLBs
 * so existing placements, notes, and interior settings are preserved across upgrade.
 */
export const LEGACY_REGIONAL_KIT_ASSET_REMAP: Readonly<Record<string, string>> = {
  'rk-alpine-gable-chalet': 'euro-karree-straight-v1',
  'rk-colonial-balcony-house': 'p4-la-colonial-house-ochre',
  'rk-desert-bazaar-hall': 'p5-af-market-terrace',
  'rk-desert-courtyard-house': 'p5-af-compound-wide',
  'rk-desert-windtower-row': 'desert-windtower-house-v1',
  'rk-elven-garden-villa': 'euro-karree-haussmann-v1',
  'rk-elven-spire-house': 'p7-lm-elven-spire',
  'rk-euro-berlin-block': 'euro-karree-haussmann-v1',
  'rk-euro-berlin-corner': 'euro-karree-corner-chamfer',
  'rk-euro-canal-gable': 'euro-canal-brick-v1',
  'rk-euro-harbor-warehouse': 'euro-canal-brick-v2',
  'rk-fachwerk-corner-tavern': 'euro-karree-corner-90',
  'rk-fachwerk-townhouse': 'euro-karree-straight-v1',
  'rk-jp-machiya-corner': 'p2-jp-machiya-corner',
  'rk-jp-machiya-row': 'p2-jp-machiya-narrow',
  'rk-med-colonnade-corner': 'euro-karree-corner-chamfer',
  'rk-med-terracotta-villa': 'p4-la-colonial-house-terracotta',
  'rk-nordic-timber-hall': 'euro-karree-straight-v2',
  'rk-ork-basalt-longhouse': 'p7-ork-warhall-grand',
  'rk-steppe-izba-block': 'p3-st-izba-two-story',
};

export function remapLegacyTerraConaAssetId(assetId: string): string {
  return Object.hasOwn(LEGACY_REGIONAL_KIT_ASSET_REMAP, assetId)
    ? LEGACY_REGIONAL_KIT_ASSET_REMAP[assetId]!
    : assetId;
}

const RESERVED_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

const CUSTOM_NAME_MAX_LEN = 80;
const GM_NOTE_MAX_LEN = 240;
const REALM_OR_CAPITAL_MAX_LEN = 64;

export const TERRA_CONA_INTERIOR_DUNGEON_THEMES = [
  'ancient',
  'grim',
  'molten',
  'verdant',
  'frost',
] as const;

export type TerraConaInteriorDungeonTheme = (typeof TERRA_CONA_INTERIOR_DUNGEON_THEMES)[number];

const INTERIOR_DUNGEON_THEME_SET: ReadonlySet<string> = new Set(TERRA_CONA_INTERIOR_DUNGEON_THEMES);

export const TERRA_CONA_INTERIOR_MIN_UPPER_FLOORS = 0 as const;
export const TERRA_CONA_INTERIOR_MAX_UPPER_FLOORS = 4 as const;
export const TERRA_CONA_INTERIOR_MAX_SEED_OFFSET = 999999 as const;

export type TerraConaInteriorOptionsFields = {
  readonly interiorUpperFloors?: number;
  readonly interiorHasCellar?: boolean;
  readonly interiorHasSecretDungeon?: boolean;
  readonly interiorDungeonTheme?: TerraConaInteriorDungeonTheme;
  readonly interiorSeedOffset?: number;
  readonly interiorSecretForPlayers?: boolean;
};

export const TERRA_CONA_BUILDING_STRETCH_MIN = 0.55 as const;
export const TERRA_CONA_BUILDING_STRETCH_MAX = 2.2 as const;

export type TerraConaBuildingOverride = {
  readonly id: string;
  readonly deleted?: boolean;
  readonly x?: number;
  readonly z?: number;
  readonly rotationRad?: number;
  readonly scale?: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly assetId?: string;
  readonly customName?: string;
  readonly gmNote?: string;
} & TerraConaInteriorOptionsFields;

export type TerraConaCustomBuilding = {
  readonly id: string;
  readonly assetId: string;
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly capital: string;
  readonly realm: string;
  readonly landmark: boolean;
  readonly customName?: string;
  readonly gmNote?: string;
} & TerraConaInteriorOptionsFields;

export type TerraConaBuildingEditsState = {
  readonly coordScaleVersion?: 2 | 3;
  readonly overrides: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly customBuildings: readonly TerraConaCustomBuilding[];
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

export function clampBuildingStretchScale(raw: unknown): number {
  if (!isFiniteNum(raw)) return 1;
  return round3(clamp(raw, TERRA_CONA_BUILDING_STRETCH_MIN, TERRA_CONA_BUILDING_STRETCH_MAX));
}

export function computeBuildingPlinthFootprint(
  baseWidthWu: number,
  baseDepthWu: number,
  scale: number,
  scaleX = 1,
  scaleZ = 1,
): { readonly widthWu: number; readonly depthWu: number } {
  const bw = isFiniteNum(baseWidthWu) ? Math.max(0.5, baseWidthWu) : 3;
  const bd = isFiniteNum(baseDepthWu) ? Math.max(0.5, baseDepthWu) : 3;
  const s = isFiniteNum(scale) ? Math.max(0.1, scale) : 1;
  const sx = clampBuildingStretchScale(scaleX);
  const sz = clampBuildingStretchScale(scaleZ);
  return {
    widthWu: round3(bw * s * sx),
    depthWu: round3(bd * s * sz),
  };
}

export type BuildingStretchValidationResult = {
  readonly valid: boolean;
  readonly reason?: 'water' | 'road';
  readonly widthWu: number;
  readonly depthWu: number;
};

/** Reject building stretches whose rotated footprint (center + 4 corners + 4 mid-edges + OBB-road distance) clips water or road corridors. */
export function validateBuildingStretchPlacement(input: {
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly baseWidthWu: number;
  readonly baseDepthWu: number;
  readonly scale: number;
  readonly scaleX: number;
  readonly scaleZ: number;
  readonly waterLevel?: number;
  readonly sampleY?: (wx: number, wz: number) => number;
  readonly roadSegments?: readonly {
    readonly ax: number;
    readonly az: number;
    readonly bx: number;
    readonly bz: number;
    readonly halfWidthWu: number;
  }[];
}): BuildingStretchValidationResult {
  const fp = computeBuildingPlinthFootprint(
    input.baseWidthWu,
    input.baseDepthWu,
    input.scale,
    input.scaleX,
    input.scaleZ,
  );
  if (!isFiniteNum(input.x) || !isFiniteNum(input.z) || !isFiniteNum(input.rotationRad)) {
    return { valid: false, reason: 'water', widthWu: fp.widthWu, depthWu: fp.depthWu };
  }
  const hw = fp.widthWu * 0.5;
  const hd = fp.depthWu * 0.5;
  const cos = Math.cos(input.rotationRad);
  const sin = Math.sin(input.rotationRad);
  const toWorld = (lx: number, lz: number): readonly [number, number] => [
    input.x + lx * cos + lz * sin,
    input.z - lx * sin + lz * cos,
  ];
  const samples: Array<readonly [number, number]> = [
    [input.x, input.z],
    toWorld(-hw, -hd), toWorld(hw, -hd), toWorld(hw, hd), toWorld(-hw, hd),
    toWorld(0, -hd), toWorld(0, hd), toWorld(-hw, 0), toWorld(hw, 0),
  ];
  const wl = isFiniteNum(input.waterLevel) ? input.waterLevel : 0;
  if (input.sampleY) {
    for (const [sx, sz] of samples) {
      const y = input.sampleY(sx, sz);
      if (!isFiniteNum(y) || y < wl + 0.14) {
        return { valid: false, reason: 'water', widthWu: fp.widthWu, depthWu: fp.depthWu };
      }
    }
  }
  if (input.roadSegments && input.roadSegments.length > 0) {
    for (const seg of input.roadSegments) {
      if (!isFiniteNum(seg.ax) || !isFiniteNum(seg.az) || !isFiniteNum(seg.bx) || !isFiniteNum(seg.bz) || !isFiniteNum(seg.halfWidthWu)) {
        return { valid: false, reason: 'road', widthWu: fp.widthWu, depthWu: fp.depthWu };
      }
      const roadPad = Math.max(1.2, seg.halfWidthWu) + 0.35;
      // Check road segment against OBB in building-local space so wide buildings cannot straddle narrow alleys.
      const toLocal = (wx: number, wz: number): readonly [number, number] => {
        const rx = wx - input.x;
        const rz = wz - input.z;
        return [rx * cos - rz * sin, rx * sin + rz * cos];
      };
      const [lax, laz] = toLocal(seg.ax, seg.az);
      const [lbx, lbz] = toLocal(seg.bx, seg.bz);
      const ldx = lbx - lax;
      const ldz = lbz - laz;
      const steps = Math.max(2, Math.ceil(Math.hypot(ldx, ldz) / 1.5));
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const px = lax + ldx * t;
        const pz = laz + ldz * t;
        const cx = clamp(px, -hw, hw);
        const cz = clamp(pz, -hd, hd);
        if (Math.hypot(px - cx, pz - cz) < roadPad) {
          return { valid: false, reason: 'road', widthWu: fp.widthWu, depthWu: fp.depthWu };
        }
      }
    }
  }
  return { valid: true, widthWu: fp.widthWu, depthWu: fp.depthWu };
}

export function nextTerraConaInteriorSeedOffset(current?: number): number {
  const base =
    typeof current === 'number' && Number.isFinite(current) && current >= 0
      ? Math.floor(current)
      : 0;
  return (base % TERRA_CONA_INTERIOR_MAX_SEED_OFFSET) + 1;
}

function normalizeAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  const wrapped = ((((rad + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return round3(clamp(wrapped, -Math.PI, Math.PI));
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replaceAll(/[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .slice(0, maxLen);
}

export function isValidTerraConaBuildingId(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    TERRA_CONA_BUILDING_ID_RE.test(raw) &&
    !RESERVED_KEYS.has(raw)
  );
}

export function isValidTerraConaAssetId(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 1 && raw.length <= 64 && TERRA_CONA_ASSET_ID_RE.test(raw);
}

export function emptyTerraConaBuildingEdits(): TerraConaBuildingEditsState {
  return { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: {}, customBuildings: [] };
}

export function isTerraConaBuildingEditsEmpty(
  state: TerraConaBuildingEditsState | null | undefined,
): boolean {
  if (!state) return true;
  return Object.keys(state.overrides).length === 0 && state.customBuildings.length === 0;
}

function parseInteriorOptions(r: Record<string, unknown>): {
  interiorUpperFloors?: number;
  interiorHasCellar?: boolean;
  interiorHasSecretDungeon?: boolean;
  interiorDungeonTheme?: TerraConaInteriorDungeonTheme;
  interiorSeedOffset?: number;
  interiorSecretForPlayers?: boolean;
} {
  const opts: {
    interiorUpperFloors?: number;
    interiorHasCellar?: boolean;
    interiorHasSecretDungeon?: boolean;
    interiorDungeonTheme?: TerraConaInteriorDungeonTheme;
    interiorSeedOffset?: number;
    interiorSecretForPlayers?: boolean;
  } = {};
  if (isFiniteNum(r.interiorUpperFloors)) {
    const val = Math.round(
      clamp(
        r.interiorUpperFloors,
        TERRA_CONA_INTERIOR_MIN_UPPER_FLOORS,
        TERRA_CONA_INTERIOR_MAX_UPPER_FLOORS,
      ),
    );
    opts.interiorUpperFloors = val === 0 ? 0 : val;
  }
  if (typeof r.interiorHasCellar === 'boolean') {
    opts.interiorHasCellar = r.interiorHasCellar;
  }
  if (typeof r.interiorHasSecretDungeon === 'boolean') {
    opts.interiorHasSecretDungeon = r.interiorHasSecretDungeon;
  }
  if (
    typeof r.interiorDungeonTheme === 'string' &&
    INTERIOR_DUNGEON_THEME_SET.has(r.interiorDungeonTheme)
  ) {
    opts.interiorDungeonTheme = r.interiorDungeonTheme as TerraConaInteriorDungeonTheme;
  }
  if (isFiniteNum(r.interiorSeedOffset)) {
    const val = Math.round(
      clamp(r.interiorSeedOffset, 0, TERRA_CONA_INTERIOR_MAX_SEED_OFFSET),
    );
    opts.interiorSeedOffset = val === 0 ? 0 : val;
  }
  if (typeof r.interiorSecretForPlayers === 'boolean') {
    opts.interiorSecretForPlayers = r.interiorSecretForPlayers;
  }
  return opts;
}

export function parseTerraConaBuildingOverride(
  rawId: string,
  raw: unknown,
  legacyCoordScale: number | CoordTransform = 1,
): TerraConaBuildingOverride | null {
  if (!isValidTerraConaBuildingId(rawId)) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && isValidTerraConaBuildingId(r.id) ? r.id : rawId;
  if (id !== rawId) return null;
  const tx = resolveCoordTransform(legacyCoordScale);

  const out: {
    id: string;
    deleted?: boolean;
    x?: number;
    z?: number;
    rotationRad?: number;
    scale?: number;
    scaleX?: number;
    scaleZ?: number;
    assetId?: string;
    customName?: string;
    gmNote?: string;
    interiorUpperFloors?: number;
    interiorHasCellar?: boolean;
    interiorHasSecretDungeon?: boolean;
    interiorDungeonTheme?: TerraConaInteriorDungeonTheme;
    interiorSeedOffset?: number;
    interiorSecretForPlayers?: boolean;
  } = { id, ...parseInteriorOptions(r) };

  if (r.deleted === true) out.deleted = true;
  if (isFiniteNum(r.x)) out.x = round3(clamp(r.x * tx.scaleX, 0, TERRA_CONA_EDITS_MAX_COORD));
  if (isFiniteNum(r.z)) out.z = round3(clamp(r.z * tx.scaleZ + tx.offsetZ, 0, TERRA_CONA_EDITS_MAX_COORD));
  if (isFiniteNum(r.rotationRad)) out.rotationRad = normalizeAngleRad(r.rotationRad);
  if (isFiniteNum(r.scale)) out.scale = round3(clamp(r.scale, 0.35, 3.5));
  if (isFiniteNum(r.scaleX)) out.scaleX = clampBuildingStretchScale(r.scaleX);
  if (isFiniteNum(r.scaleZ)) out.scaleZ = clampBuildingStretchScale(r.scaleZ);
  if (isValidTerraConaAssetId(r.assetId)) out.assetId = remapLegacyTerraConaAssetId(r.assetId);
  const customName = cleanText(r.customName, CUSTOM_NAME_MAX_LEN);
  if (customName) out.customName = customName;
  const gmNote = cleanText(r.gmNote, GM_NOTE_MAX_LEN);
  if (gmNote) out.gmNote = gmNote;

  // Drop empty no-op overrides
  if (
    out.deleted !== true &&
    out.x === undefined &&
    out.z === undefined &&
    out.rotationRad === undefined &&
    out.scale === undefined &&
    out.scaleX === undefined &&
    out.scaleZ === undefined &&
    out.assetId === undefined &&
    out.customName === undefined &&
    out.gmNote === undefined &&
    out.interiorUpperFloors === undefined &&
    out.interiorHasCellar === undefined &&
    out.interiorHasSecretDungeon === undefined &&
    out.interiorDungeonTheme === undefined &&
    out.interiorSeedOffset === undefined &&
    out.interiorSecretForPlayers === undefined
  ) {
    return null;
  }
  return out;
}

export function parseTerraConaCustomBuilding(
  raw: unknown,
  legacyCoordScale: number | CoordTransform = 1,
): TerraConaCustomBuilding | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidTerraConaBuildingId(r.id)) return null;
  if (!isValidTerraConaAssetId(r.assetId)) return null;
  if (!isFiniteNum(r.x) || !isFiniteNum(r.z)) return null;
  const tx = resolveCoordTransform(legacyCoordScale);

  const capital = cleanText(r.capital, REALM_OR_CAPITAL_MAX_LEN) || 'Terra Cona';
  const realm = cleanText(r.realm, REALM_OR_CAPITAL_MAX_LEN) || capital;
  const customName = cleanText(r.customName, CUSTOM_NAME_MAX_LEN);
  const gmNote = cleanText(r.gmNote, GM_NOTE_MAX_LEN);
  const interior = parseInteriorOptions(r);
  const scaleX = isFiniteNum(r.scaleX) ? clampBuildingStretchScale(r.scaleX) : undefined;
  const scaleZ = isFiniteNum(r.scaleZ) ? clampBuildingStretchScale(r.scaleZ) : undefined;

  return {
    id: r.id,
    assetId: remapLegacyTerraConaAssetId(r.assetId),
    x: round3(clamp(r.x * tx.scaleX, 0, TERRA_CONA_EDITS_MAX_COORD)),
    z: round3(clamp(r.z * tx.scaleZ + tx.offsetZ, 0, TERRA_CONA_EDITS_MAX_COORD)),
    rotationRad: isFiniteNum(r.rotationRad) ? normalizeAngleRad(r.rotationRad) : 0,
    scale: isFiniteNum(r.scale) ? round3(clamp(r.scale, 0.35, 3.5)) : 1,
    ...(scaleX !== undefined && scaleX !== 1 ? { scaleX } : {}),
    ...(scaleZ !== undefined && scaleZ !== 1 ? { scaleZ } : {}),
    capital,
    realm,
    landmark: r.landmark === true,
    ...(customName ? { customName } : {}),
    ...(gmNote ? { gmNote } : {}),
    ...interior,
  };
}

export function parseTerraConaBuildingEdits(raw: unknown): TerraConaBuildingEditsState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const coordTransform: CoordTransform =
    r.coordScaleVersion === TERRA_CONA_EDITS_COORD_SCALE_VERSION
      ? IDENTITY_COORD_TRANSFORM
      : r.coordScaleVersion === 2
        ? V2_TO_V3_COORD_TRANSFORM
        : V1_TO_V3_COORD_TRANSFORM;
  const overrides: Record<string, TerraConaBuildingOverride> = {};
  if (r.overrides && typeof r.overrides === 'object' && !Array.isArray(r.overrides)) {
    const entries = Object.entries(r.overrides as Record<string, unknown>);
    let count = 0;
    for (const [key, val] of entries) {
      if (count >= TERRA_CONA_EDITS_MAX_OVERRIDES) break;
      if (RESERVED_KEYS.has(key)) continue;
      const parsed = parseTerraConaBuildingOverride(key, val, coordTransform);
      if (parsed && !Object.hasOwn(overrides, parsed.id)) {
        overrides[parsed.id] = parsed;
        count += 1;
      }
    }
  }
  const customBuildings: TerraConaCustomBuilding[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(r.customBuildings)) {
    for (const entry of r.customBuildings) {
      if (customBuildings.length >= TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS) break;
      const parsed = parseTerraConaCustomBuilding(entry, coordTransform);
      if (parsed && !seenIds.has(parsed.id)) {
        seenIds.add(parsed.id);
        customBuildings.push(parsed);
      }
    }
  }
  if (Object.keys(overrides).length === 0 && customBuildings.length === 0) {
    return null;
  }
  return { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides, customBuildings };
}

export function serializeTerraConaBuildingEdits(
  state: TerraConaBuildingEditsState | null | undefined,
): TerraConaBuildingEditsState | undefined {
  if (!state) return undefined;
  const parsed = parseTerraConaBuildingEdits(state);
  return parsed ?? undefined;
}

export function upsertTerraConaBuildingOverride(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
  patch: Partial<Omit<TerraConaBuildingOverride, 'id'>>,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id) || id.startsWith('cust:')) return base;
  if (base.customBuildings.some((b) => b.id === id)) return base;
  const prev = Object.hasOwn(base.overrides, id) ? base.overrides[id] : undefined;
  const merged = {
    ...(prev ?? { id }),
    ...patch,
    id,
  };
  const nextOverride = parseTerraConaBuildingOverride(id, merged);
  const nextOverrides: Record<string, TerraConaBuildingOverride> = { ...base.overrides };
  if (!nextOverride) {
    delete nextOverrides[id];
  } else if (
    prev ||
    Object.keys(nextOverrides).length < TERRA_CONA_EDITS_MAX_OVERRIDES
  ) {
    nextOverrides[id] = nextOverride;
  }
  return { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: nextOverrides, customBuildings: base.customBuildings };
}

export function markTerraConaBuildingDeleted(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id)) return base;
  // If it's a custom-placed building, remove it directly (never write a ghost tombstone).
  if (base.customBuildings.some((b) => b.id === id)) {
    return {
      coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION,
      overrides: base.overrides,
      customBuildings: base.customBuildings.filter((b) => b.id !== id),
    };
  }
  if (id.startsWith('cust:')) return base;
  return upsertTerraConaBuildingOverride(base, id, { deleted: true });
}

export function restoreTerraConaBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id) || !Object.hasOwn(base.overrides, id)) return base;
  const nextOverrides = { ...base.overrides };
  delete nextOverrides[id];
  return { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: nextOverrides, customBuildings: base.customBuildings };
}

function nextMonotonicCustomId(
  base: TerraConaBuildingEditsState,
  clampedX: number,
  clampedZ: number,
  assetId: string,
): string {
  const usedIds = new Set<string>();
  let maxSeq = 0;
  const scan = (id: string): void => {
    usedIds.add(id);
    const m = /^cust:\d+_\d+_(\d+)_/.exec(id);
    if (m) {
      const n = Number.parseInt(m[1]!, 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  };
  for (const b of base.customBuildings) scan(b.id);
  for (const k of Object.keys(base.overrides)) scan(k);
  const bx = Math.floor(clampedX * 10);
  const bz = Math.floor(clampedZ * 10);
  const slug = assetId.slice(0, 12);
  let seq = maxSeq + 1;
  let candidate = `cust:${bx}_${bz}_${seq}_${slug}`;
  while (usedIds.has(candidate) || !isValidTerraConaBuildingId(candidate)) {
    seq += 1;
    candidate = `cust:${bx}_${bz}_${seq}_${slug}`;
  }
  return candidate;
}

export function addTerraConaCustomBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  input: Omit<TerraConaCustomBuilding, 'id'> & { readonly id?: string },
): { readonly state: TerraConaBuildingEditsState; readonly building: TerraConaCustomBuilding | null } {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (base.customBuildings.length >= TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS) {
    return { state: base, building: null };
  }
  const cx = isFiniteNum(input.x) ? round3(clamp(input.x, 0, TERRA_CONA_EDITS_MAX_COORD)) : TERRA_CONA_EDITS_DEFAULT_CENTER;
  const cz = isFiniteNum(input.z) ? round3(clamp(input.z, 0, TERRA_CONA_EDITS_MAX_COORD)) : TERRA_CONA_EDITS_DEFAULT_CENTER;
  const id =
    input.id && isValidTerraConaBuildingId(input.id)
      ? input.id
      : nextMonotonicCustomId(base, cx, cz, input.assetId);
  const parsed = parseTerraConaCustomBuilding({ ...input, x: cx, z: cz, id });
  if (!parsed) return { state: base, building: null };
  if (
    base.customBuildings.some((b) => b.id === parsed.id) ||
    Object.hasOwn(base.overrides, parsed.id)
  ) {
    return { state: base, building: null };
  }
  return {
    state: {
      coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION,
      overrides: base.overrides,
      customBuildings: [...base.customBuildings, parsed],
    },
    building: parsed,
  };
}

export function updateTerraConaCustomBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
  patch: Partial<Omit<TerraConaCustomBuilding, 'id'>>,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  const idx = base.customBuildings.findIndex((b) => b.id === id);
  if (idx < 0) return base;
  const current = base.customBuildings[idx]!;
  const parsed = parseTerraConaCustomBuilding({
    ...current,
    ...patch,
    id: current.id,
  });
  if (!parsed) return base;
  const next = [...base.customBuildings];
  next[idx] = parsed;
  return { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: base.overrides, customBuildings: next };
}

/** Geometry/transform-only fingerprint for Three.js mesh rebuild gating (excludes customName/gmNote/interior*). */
export function fingerprintTerraConaGeometryEdits(
  state: TerraConaBuildingEditsState | null | undefined,
): string {
  if (!state || isTerraConaBuildingEditsEmpty(state)) return 'none';
  const ovKeys = Object.keys(state.overrides).sort();
  let h = 2166136261;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };
  feed(`ov\0${ovKeys.length}\n`);
  for (const k of ovKeys) {
    const o = state.overrides[k]!;
    if (
      o.deleted !== true &&
      o.x === undefined &&
      o.z === undefined &&
      o.rotationRad === undefined &&
      o.scale === undefined &&
      o.scaleX === undefined &&
      o.scaleZ === undefined &&
      o.assetId === undefined
    ) {
      continue;
    }
    feed(
      `${o.id}\0${o.deleted ? 'D' : ''}\0${o.x ?? ''}\0${o.z ?? ''}\0${o.rotationRad ?? ''}\0${o.scale ?? ''}\0${o.scaleX ?? ''}\0${o.scaleZ ?? ''}\0${o.assetId ?? ''}\n`,
    );
  }
  feed(`cu\0${state.customBuildings.length}\n`);
  for (const b of state.customBuildings) {
    feed(
      `${b.id}\0${b.assetId}\0${b.x}\0${b.z}\0${b.rotationRad}\0${b.scale}\0${b.scaleX ?? ''}\0${b.scaleZ ?? ''}\0${b.capital}\0${b.realm}\0${b.landmark ? 'L' : 'F'}\n`,
    );
  }
  return (h >>> 0).toString(36);
}

/** Stable deterministic fingerprint for Three.js `syncKey` invalidation (includes customName/gmNote/capital/realm and all 6 interior* fields). */
export function fingerprintTerraConaBuildingEdits(
  state: TerraConaBuildingEditsState | null | undefined,
): string {
  if (!state || isTerraConaBuildingEditsEmpty(state)) return 'none';
  const ovKeys = Object.keys(state.overrides).sort();
  let h = 2166136261;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };
  feed(`ov\0${ovKeys.length}\n`);
  for (const k of ovKeys) {
    const o = state.overrides[k]!;
    feed(
      `${o.id}\0${o.deleted ? 'D' : ''}\0${o.x ?? ''}\0${o.z ?? ''}\0${o.rotationRad ?? ''}\0${o.scale ?? ''}\0${o.scaleX ?? ''}\0${o.scaleZ ?? ''}\0${o.assetId ?? ''}\0${o.customName ?? ''}\0${o.gmNote ?? ''}\0${o.interiorUpperFloors ?? ''}\0${o.interiorHasCellar === undefined ? '' : o.interiorHasCellar ? '1' : '0'}\0${o.interiorHasSecretDungeon === undefined ? '' : o.interiorHasSecretDungeon ? '1' : '0'}\0${o.interiorDungeonTheme ?? ''}\0${o.interiorSeedOffset ?? ''}\0${o.interiorSecretForPlayers === undefined ? '' : o.interiorSecretForPlayers ? '1' : '0'}\n`,
    );
  }
  feed(`cu\0${state.customBuildings.length}\n`);
  for (const b of state.customBuildings) {
    feed(
      `${b.id}\0${b.assetId}\0${b.x}\0${b.z}\0${b.rotationRad}\0${b.scale}\0${b.scaleX ?? ''}\0${b.scaleZ ?? ''}\0${b.capital}\0${b.realm}\0${b.landmark ? 'L' : 'F'}\0${b.customName ?? ''}\0${b.gmNote ?? ''}\0${b.interiorUpperFloors ?? ''}\0${b.interiorHasCellar === undefined ? '' : b.interiorHasCellar ? '1' : '0'}\0${b.interiorHasSecretDungeon === undefined ? '' : b.interiorHasSecretDungeon ? '1' : '0'}\0${b.interiorDungeonTheme ?? ''}\0${b.interiorSeedOffset ?? ''}\0${b.interiorSecretForPlayers === undefined ? '' : b.interiorSecretForPlayers ? '1' : '0'}\n`,
    );
  }
  return (h >>> 0).toString(36);
}
