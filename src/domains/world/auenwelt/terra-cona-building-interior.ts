/**
 * terra-cona-building-interior — On-demand deterministic multi-floor + cellar/dungeon generator
 * for every building instance in all 23 Terra Cona capitals.
 * Location: src/domains/world/auenwelt/terra-cona-building-interior.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / Math.random / Date.now.
 * Reuses the canonical Atlas building floor helpers and Dungeon Forge generator/rasterizer
 * on a single UnifiedCanvasDoc (zero second world store, zero SQLite pre-seeding).
 */

import {
  dungeonCommitPayloadFromResults,
} from '../atlas/dungeon-forge-workflow';
import {
  generateDungeon,
  type DungeonThemeKey,
} from '../atlas/dungeon-generator';
import {
  rasterizeDungeonGenerateResult,
} from '../atlas/dungeon-grid';
import {
  emptyUnifiedCanvasDoc,
  pruneOrphanDoors,
  type UnifiedCanvasDoc,
  type UnifiedCanvasDoor,
  type UnifiedCanvasFloorDef,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasObject,
  type UnifiedCanvasRoom,
  type UnifiedCanvasStampType,
  type UnifiedCanvasWall,
} from '../atlas/unified-canvas-doc';
import {
  TERRA_CONA_INTERIOR_DUNGEON_THEMES,
  TERRA_CONA_INTERIOR_MAX_SEED_OFFSET,
  TERRA_CONA_INTERIOR_MAX_UPPER_FLOORS,
  TERRA_CONA_INTERIOR_MIN_UPPER_FLOORS,
} from '../atlas/terra-cona-building-edits';
import {
  deriveUpperFloorsFromPhysicalMeta,
  getTerraConaAssetPhysicalMeta,
  type TerraConaBuildingArchetype,
  type TerraConaRoofStyle,
} from './terra-cona-asset-metadata';
import {
  terraConaRealmByCapital,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import { buildTypedBuildingFloors } from './terra-cona-interior-archetypes';

export const TERRA_CONA_BUILDING_KEY_PREFIX = 'tc-bldg:' as const;
export const TERRA_CONA_BUILDING_KEY_MAX_LENGTH = 120 as const;
export const TERRA_CONA_BUILDING_KEY_RE = /^tc-bldg:[a-z0-9-]+:[a-z0-9-]+$/;

export type TerraConaBuildingKind =
  | 'capital_building'
  | 'secondary_town'
  | 'dungeon_poi'
  | 'custom_building';

export type TerraConaBuildingInteriorOptions = {
  readonly interiorUpperFloors?: number;
  readonly interiorHasCellar?: boolean;
  readonly interiorHasSecretDungeon?: boolean;
  readonly interiorDungeonTheme?: DungeonThemeKey;
  readonly interiorSeedOffset?: number;
  readonly interiorSecretForPlayers?: boolean;
};

export type TerraConaBuildingRef = {
  readonly capital: string;
  readonly buildingId: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly customName?: string;
  readonly kind?: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly scale?: number;
} & TerraConaBuildingInteriorOptions;

export type TerraConaBuildingInteriorPreviewMeta = {
  readonly key: string;
  readonly title: string;
  readonly realmName: string;
  readonly stylePack: TerraConaStylePackId;
  readonly dungeonTheme: DungeonThemeKey;
  readonly seed: number;
  readonly upperFloors: number;
  readonly hasCellar: boolean;
  readonly hasSecretDungeon: boolean;
  readonly secretForPlayers: boolean;
  readonly publicFloorCount: number;
  readonly totalFloorCount: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: TerraConaBuildingArchetype;
  readonly roofStyle: TerraConaRoofStyle;
  readonly defaultBasement: boolean;
};

export type TerraConaBuildingInteriorSpec = {
  readonly key: string;
  readonly ref: TerraConaBuildingRef;
  readonly title: string;
  readonly realmName: string;
  readonly stylePack: TerraConaStylePackId;
  readonly dungeonTheme: DungeonThemeKey;
  readonly seed: number;
  readonly upperFloors: number;
  readonly hasCellar: boolean;
  readonly publicFloorCount: number;
  readonly totalFloorCount: number;
  readonly hasSecretDungeon: boolean;
  readonly secretForPlayers: boolean;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: TerraConaBuildingArchetype;
  readonly roofStyle: TerraConaRoofStyle;
  readonly defaultBasement: boolean;
  readonly doc: UnifiedCanvasDoc;
};

type StyleInteriorProfile = {
  readonly egMaterial: UnifiedCanvasMaterial;
  readonly upperMaterial: UnifiedCanvasMaterial;
  readonly cellarMaterial: UnifiedCanvasMaterial;
  readonly dungeonTheme: DungeonThemeKey;
  readonly fabricNouns: readonly string[];
  readonly landmarkNouns: readonly string[];
  readonly egProps: readonly UnifiedCanvasStampType[];
};

const STYLE_INTERIOR_PROFILES: Readonly<Record<TerraConaStylePackId, StyleInteriorProfile>> = {
  'euro-civic': {
    egMaterial: 'pflaster',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'ancient',
    fabricNouns: ['Bürgerhaus', 'Kontor', 'Gildenhaus', 'Wohnhaus'],
    landmarkNouns: ['Rathaus', 'Domhalle', 'Stadtkammer'],
    egProps: ['tisch', 'stuhl', 'teppich', 'lampe', 'kiste'],
  },
  'euro-canal': {
    egMaterial: 'holz',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'grim',
    fabricNouns: ['Grachtenhaus', 'Lagerhaus', 'Tuchkontor', 'Kauffahrerhaus'],
    landmarkNouns: ['Zunfthalle', 'Kanalwache', 'Gildendom'],
    egProps: ['fass', 'kiste', 'tisch', 'stuhl', 'lampe'],
  },
  mediterranean: {
    egMaterial: 'pflaster',
    upperMaterial: 'stein',
    cellarMaterial: 'stein',
    dungeonTheme: 'ancient',
    fabricNouns: ['Villenhaus', 'Hofhaus', 'Marmorladen', 'Atrium'],
    landmarkNouns: ['Basilika', 'Stadttheater', 'Archivhalle'],
    egProps: ['teppich', 'tisch', 'stuhl', 'lampe', 'fass'],
  },
  'desert-gulf': {
    egMaterial: 'sand',
    upperMaterial: 'sand',
    cellarMaterial: 'stein',
    dungeonTheme: 'molten',
    fabricNouns: ['Windturmhaus', 'Karawanserei', 'Gewürzhaus', 'Lehmhof'],
    landmarkNouns: ['Palastkuppel', 'Sternwarte', 'Schatzhaus'],
    egProps: ['teppich', 'tisch', 'kiste', 'lampe', 'fass'],
  },
  'japan-harbor': {
    egMaterial: 'holz',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'verdant',
    fabricNouns: ['Machiya', 'Teehaus', 'Hafenspeicher', 'Handwerkerhaus'],
    landmarkNouns: ['Burgturm', 'Pagode', 'Schreinhalle'],
    egProps: ['teppich', 'tisch', 'lampe', 'kiste', 'stuhl'],
  },
  'steppe-slavic': {
    egMaterial: 'holz',
    upperMaterial: 'holz',
    cellarMaterial: 'erde',
    dungeonTheme: 'frost',
    fabricNouns: ['Izba', 'Bojarenhaus', 'Karawanenpavillon', 'Pelzlager'],
    landmarkNouns: ['Zitadelle', 'Kuppelfeste', 'Torhalle'],
    egProps: ['tisch', 'stuhl', 'fass', 'kiste', 'lampe'],
  },
  'latam-colonial': {
    egMaterial: 'pflaster',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'verdant',
    fabricNouns: ['Hacienda', 'Patiohaus', 'Kolonialkontor', 'Markthaus'],
    landmarkNouns: ['Kathedrale', 'Gouverneurshaus', 'Münzhalle'],
    egProps: ['teppich', 'tisch', 'stuhl', 'fass', 'lampe'],
  },
  'west-africa': {
    egMaterial: 'erde',
    upperMaterial: 'sand',
    cellarMaterial: 'stein',
    dungeonTheme: 'molten',
    fabricNouns: ['Lehmresidenz', 'Markthalle', 'Salzkontor', 'Weberhof'],
    landmarkNouns: ['Lehmburg', 'Gelehrtenhalle', 'Sonnenturm'],
    egProps: ['teppich', 'kiste', 'tisch', 'fass', 'lampe'],
  },
  orkland: {
    egMaterial: 'stein',
    upperMaterial: 'holz',
    cellarMaterial: 'erde',
    dungeonTheme: 'grim',
    fabricNouns: ['Langhalle', 'Schmiede', 'Kriegerquartier', 'Rüstkammer'],
    landmarkNouns: ['Festungsturm', 'Kriegsratshalle', 'Blutschmiede'],
    egProps: ['fass', 'kiste', 'tisch', 'stuhl', 'lampe'],
  },
  'elven-paris': {
    egMaterial: 'pflaster',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'verdant',
    fabricNouns: ['Arkadenhaus', 'Salon', 'Atelier', 'Bürgerpalais'],
    landmarkNouns: ['Hainhalle', 'Triumphbau', 'Sternenarchiv'],
    egProps: ['teppich', 'tisch', 'stuhl', 'lampe', 'kiste'],
  },
  'nordic-lakes': {
    egMaterial: 'holz',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'frost',
    fabricNouns: ['Blockhaus', 'Fjordkontor', 'Brauhaus', 'Skaldenhalle'],
    landmarkNouns: ['Langhaus', 'Felswacht', 'Thinghalle'],
    egProps: ['fass', 'tisch', 'stuhl', 'kiste', 'lampe'],
  },
  'port-harbor': {
    egMaterial: 'holz',
    upperMaterial: 'holz',
    cellarMaterial: 'stein',
    dungeonTheme: 'grim',
    fabricNouns: ['Hafenhaus', 'Speicher', 'Seemannskaschemme', 'Zollkontor'],
    landmarkNouns: ['Admiralität', 'Leuchtturm', 'Gildenspeicher'],
    egProps: ['fass', 'kiste', 'tisch', 'stuhl', 'lampe'],
  },
};

// Physical height & archetype replace legacy regex heuristic (Slice 2).

function fnv1a32(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function slugPart(raw: string): string {
  const lowered = raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return lowered || 'node';
}

export function terraConaBuildingKey(ref: Pick<TerraConaBuildingRef, 'capital' | 'buildingId'>): string {
  const cap = slugPart(ref.capital);
  const bldg = slugPart(ref.buildingId);
  const raw = `${TERRA_CONA_BUILDING_KEY_PREFIX}${cap}:${bldg}`;
  if (raw.length <= TERRA_CONA_BUILDING_KEY_MAX_LENGTH && TERRA_CONA_BUILDING_KEY_RE.test(raw)) {
    return raw;
  }
  const suffix = fnv1a32(`${ref.capital}\0${ref.buildingId}`).toString(16).padStart(8, '0');
  const maxBldgLen = Math.max(8, TERRA_CONA_BUILDING_KEY_MAX_LENGTH - TERRA_CONA_BUILDING_KEY_PREFIX.length - Math.min(cap.length, 32) - 10);
  const safeCap = cap.slice(0, 32).replace(/-+$/g, '') || 'cap';
  const safeBldg = bldg.slice(0, maxBldgLen).replace(/-+$/g, '') || 'bldg';
  return `${TERRA_CONA_BUILDING_KEY_PREFIX}${safeCap}:${safeBldg}-${suffix}`;
}

export function isValidTerraConaBuildingKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= TERRA_CONA_BUILDING_KEY_MAX_LENGTH &&
    TERRA_CONA_BUILDING_KEY_RE.test(value)
  );
}

export function terraConaBuildingShortLabel(
  ref: TerraConaBuildingRef,
): string {
  const custom = typeof ref.customName === 'string' ? ref.customName.trim() : '';
  if (custom) return custom;
  if (ref.kind === 'dungeon_poi' && ref.siteName) {
    return ref.siteName;
  }
  const realm = terraConaRealmByCapital(ref.capital);
  const stylePack: TerraConaStylePackId = realm?.stylePack ?? 'euro-civic';
  const profile = STYLE_INTERIOR_PROFILES[stylePack];
  const seed = fnv1a32(`tc-bldg-v1:${ref.capital}:${ref.buildingId}:${ref.assetId}:${ref.landmark ? 'L' : 'F'}`);
  const nouns = ref.landmark ? profile.landmarkNouns : profile.fabricNouns;
  const noun = nouns[seed % nouns.length]!;
  if (ref.kind === 'secondary_town' && ref.siteName) {
    const numPart = ref.buildingId.includes(':')
      ? ref.buildingId.slice(ref.buildingId.lastIndexOf(':') + 1)
      : '';
    return `${ref.siteName} · ${noun}${numPart ? ` #${numPart}` : ''}`;
  }
  if (ref.kind === 'custom_building') {
    return `${noun} (Platziert)`;
  }
  const numPart = ref.buildingId.includes(':')
    ? ref.buildingId.slice(ref.buildingId.lastIndexOf(':') + 1)
    : ref.buildingId;
  const suffix = numPart ? ` #${numPart}` : '';
  return `${noun}${suffix}`;
}

function clampCanvasCoord(v: number): number {
  return Math.max(60, Math.min(940, Math.round(v)));
}

function buildDungeonLevelEntities(input: {
  readonly prefix: 'ug1' | 'ug2';
  readonly floorLevel: -1 | -2;
  readonly secret: boolean;
  readonly seed: number;
  readonly roomCount: number;
  readonly loopChance: number;
  readonly themeKey: DungeonThemeKey;
  readonly fallbackMaterial: UnifiedCanvasMaterial;
  readonly originX: number;
  readonly originY: number;
}): {
  readonly rooms: UnifiedCanvasRoom[];
  readonly walls: UnifiedCanvasWall[];
  readonly doors: UnifiedCanvasDoor[];
  readonly objects: UnifiedCanvasObject[];
  readonly entryX: number;
  readonly entryY: number;
} {
  const gen = generateDungeon({
    seed: input.seed,
    roomCount: input.roomCount,
    loopChance: input.loopChance,
    themeKey: input.themeKey,
    originX: input.originX,
    originY: input.originY,
    unitScale: 24,
  });
  const raster = rasterizeDungeonGenerateResult(gen);
  const payload = dungeonCommitPayloadFromResults(gen, raster);

  if (payload && payload.rooms.length > 0) {
    const wallIdMap = new Map<string, string>();
    const rooms: UnifiedCanvasRoom[] = payload.rooms.map((r, i) => ({
      ...r,
      id: `${input.prefix}-room-${i}-${r.id}`,
      floorLevel: input.floorLevel,
      ...(input.secret ? { secret: true } : {}),
    }));
    const walls: UnifiedCanvasWall[] = payload.walls.map((w, i) => {
      const nextId = `${input.prefix}-wall-${i}-${w.id}`;
      wallIdMap.set(w.id, nextId);
      return {
        ...w,
        id: nextId,
        floorLevel: input.floorLevel,
        ...(input.secret ? { secret: true } : {}),
      };
    });
    const doors: UnifiedCanvasDoor[] = [];
    payload.doors.forEach((d, i) => {
      const mappedWallId = wallIdMap.get(d.wallId);
      if (!mappedWallId) return;
      doors.push({
        ...d,
        id: `${input.prefix}-door-${i}-${d.id}`,
        wallId: mappedWallId,
        floorLevel: input.floorLevel,
        ...(input.secret ? { secret: true } : {}),
      });
    });
    const objects: UnifiedCanvasObject[] = payload.objects.map((o, i) => ({
      ...o,
      id: `${input.prefix}-obj-${i}-${o.id}`,
      floorLevel: input.floorLevel,
      ...(input.secret ? { secret: true } : {}),
    }));
    const firstRoom = rooms[0]!;
    return {
      rooms,
      walls,
      doors,
      objects,
      entryX: clampCanvasCoord(firstRoom.x + firstRoom.w * 0.5),
      entryY: clampCanvasCoord(firstRoom.y + firstRoom.h * 0.5),
    };
  }

  // Deterministic fallback cellar/vault so generation never fails for any seed.
  const x = clampCanvasCoord(input.originX - 110);
  const y = clampCanvasCoord(input.originY - 80);
  const w = 220;
  const h = 160;
  const pfx = input.prefix;
  const secretProp = input.secret ? { secret: true as const } : {};
  const rooms: UnifiedCanvasRoom[] = [
    { id: `${pfx}-room-main`, x, y, w, h, material: input.fallbackMaterial, floorLevel: input.floorLevel, ...secretProp },
  ];
  const walls: UnifiedCanvasWall[] = [
    { id: `${pfx}-wall-n`, x1: x, y1: y, x2: x + w, y2: y, width: 8, floorLevel: input.floorLevel, ...secretProp },
    { id: `${pfx}-wall-e`, x1: x + w, y1: y, x2: x + w, y2: y + h, width: 8, floorLevel: input.floorLevel, ...secretProp },
    { id: `${pfx}-wall-s`, x1: x + w, y1: y + h, x2: x, y2: y + h, width: 8, floorLevel: input.floorLevel, ...secretProp },
    { id: `${pfx}-wall-w`, x1: x, y1: y + h, x2: x, y2: y, width: 8, floorLevel: input.floorLevel, ...secretProp },
  ];
  const objects: UnifiedCanvasObject[] = [
    { id: `${pfx}-obj-lamp`, type: 'lampe', x: x + 48, y: y + 48, size: 0.9, angle: 0, floorLevel: input.floorLevel, ...secretProp },
    { id: `${pfx}-obj-chest`, type: 'kiste', x: x + w - 48, y: y + h - 48, size: 0.95, angle: 0, floorLevel: input.floorLevel, ...secretProp },
  ];
  return {
    rooms,
    walls,
    doors: [],
    objects,
    entryX: clampCanvasCoord(x + w * 0.5),
    entryY: clampCanvasCoord(y + h * 0.5),
  };
}

const INTERIOR_THEME_SET: ReadonlySet<string> = new Set(TERRA_CONA_INTERIOR_DUNGEON_THEMES);

function resolveInteriorConfig(ref: TerraConaBuildingRef) {
  const realm = terraConaRealmByCapital(ref.capital);
  const stylePack: TerraConaStylePackId = realm?.stylePack ?? 'euro-civic';
  const profile = STYLE_INTERIOR_PROFILES[stylePack];
  const key = terraConaBuildingKey(ref);
  const seedOffset =
    typeof ref.interiorSeedOffset === 'number' && Number.isFinite(ref.interiorSeedOffset)
      ? Math.max(0, Math.min(TERRA_CONA_INTERIOR_MAX_SEED_OFFSET, Math.round(ref.interiorSeedOffset)))
      : 0;
  const seedInput =
    seedOffset > 0
      ? `tc-bldg-v1:${ref.capital}:${ref.buildingId}:${ref.assetId}:${ref.landmark ? 'L' : 'F'}:r${seedOffset}`
      : `tc-bldg-v1:${ref.capital}:${ref.buildingId}:${ref.assetId}:${ref.landmark ? 'L' : 'F'}`;
  const seed = fnv1a32(seedInput);
  const meta = getTerraConaAssetPhysicalMeta(ref.assetId);
  const defaultUpperFloors = deriveUpperFloorsFromPhysicalMeta(meta, ref.scale);
  const upperFloors =
    typeof ref.interiorUpperFloors === 'number' && Number.isFinite(ref.interiorUpperFloors)
      ? Math.max(
          TERRA_CONA_INTERIOR_MIN_UPPER_FLOORS,
          Math.min(TERRA_CONA_INTERIOR_MAX_UPPER_FLOORS, Math.round(ref.interiorUpperFloors)),
        )
      : defaultUpperFloors;
  const hasCellar = ref.interiorHasCellar !== undefined ? ref.interiorHasCellar : meta.defaultBasement;
  const hasSecretDungeon = ref.interiorHasSecretDungeon !== false;
  const secretForPlayers = ref.interiorSecretForPlayers === true;
  const dungeonTheme: DungeonThemeKey =
    typeof ref.interiorDungeonTheme === 'string' && INTERIOR_THEME_SET.has(ref.interiorDungeonTheme)
      ? ref.interiorDungeonTheme
      : profile.dungeonTheme;
  const shortLabel = terraConaBuildingShortLabel(ref);
  const title =
    ref.kind === 'dungeon_poi' && ref.siteName && !ref.customName
      ? `${ref.siteName} (${realm?.name ?? ref.capital})`
      : ref.kind === 'secondary_town' && ref.siteName && !ref.customName
        ? shortLabel
        : `${ref.capital} — ${shortLabel}`;
  return {
    realmName: realm?.name ?? ref.capital,
    stylePack, profile, key, title, seed, dungeonTheme, upperFloors, hasCellar, hasSecretDungeon, secretForPlayers,
    widthM: meta.widthM, depthM: meta.depthM, heightM: meta.heightM,
    archetype: meta.archetype, roofStyle: meta.roofStyle, defaultBasement: meta.defaultBasement,
  };
}

/** Lightweight metadata preview for the Werkzeuge inspector (zero dungeon rasterization). */
export function previewTerraConaBuildingInteriorMeta(
  ref: TerraConaBuildingRef,
): TerraConaBuildingInteriorPreviewMeta {
  const cfg = resolveInteriorConfig(ref);
  const totalFloorCount =
    1 + cfg.upperFloors + (cfg.hasCellar ? 1 : 0) + (cfg.hasSecretDungeon ? 1 : 0);
  const publicFloorCount = cfg.secretForPlayers ? 0 : 1 + cfg.upperFloors + (cfg.hasCellar ? 1 : 0);
  return {
    key: cfg.key, title: cfg.title, realmName: cfg.realmName, stylePack: cfg.stylePack,
    dungeonTheme: cfg.dungeonTheme, seed: cfg.seed, upperFloors: cfg.upperFloors,
    hasCellar: cfg.hasCellar, hasSecretDungeon: cfg.hasSecretDungeon, secretForPlayers: cfg.secretForPlayers,
    publicFloorCount, totalFloorCount,
    widthM: cfg.widthM, depthM: cfg.depthM, heightM: cfg.heightM,
    archetype: cfg.archetype, roofStyle: cfg.roofStyle, defaultBasement: cfg.defaultBasement,
  };
}

/**
 * Build a complete deterministic typed multi-floor + cellar + secret-dungeon UnifiedCanvasDoc
 * for a single Terra Cona building instance. Pure & side-effect free (zero DB writes).
 */
export function buildTerraConaBuildingInteriorDoc(
  ref: TerraConaBuildingRef,
): TerraConaBuildingInteriorSpec {
  const cfg = resolveInteriorConfig(ref);
  const { profile, key, title, seed, dungeonTheme, upperFloors, hasCellar, hasSecretDungeon, secretForPlayers } = cfg;

  const built = buildTypedBuildingFloors({
    archetype: cfg.archetype,
    widthM: cfg.widthM,
    depthM: cfg.depthM,
    scale: ref.scale,
    upperFloors,
    hasCellar,
    seed,
    egMaterial: profile.egMaterial,
    upperMaterial: profile.upperMaterial,
    cellarMaterial: profile.cellarMaterial,
  });
  const { stairX, stairY } = built;

  const aboveFloors: UnifiedCanvasFloorDef[] = built.floors.map((f) => ({
    level: f.level,
    label: f.label,
    height: f.height,
  }));
  const aboveRooms = built.floors.flatMap((f) => f.rooms);
  const aboveWalls = built.floors.flatMap((f) => f.walls);
  const aboveDoors = built.floors.flatMap((f) => f.doors);
  const aboveObjects = built.floors.flatMap((f) => f.objects);

  // Optional Public Cellar (UG, level -1) powered by Dungeon Forge, shifted to align stair core.
  const rawCellar = hasCellar
    ? buildDungeonLevelEntities({
        prefix: 'ug1',
        floorLevel: -1,
        secret: false,
        seed: (seed ^ 0x2c1b3c6d) >>> 0,
        roomCount: ref.landmark ? 6 : 4,
        loopChance: 0.25,
        themeKey: dungeonTheme,
        fallbackMaterial: profile.cellarMaterial,
        originX: stairX,
        originY: stairY,
      })
    : null;
  let cellar: typeof rawCellar = rawCellar;
  let cellarStairX = stairX;
  let cellarStairY = stairY;
  if (rawCellar) {
    // Compute uniform shift so cellar rooms, walls, doors & objects move together and stay in [60..940].
    let minCx = Infinity;
    let maxCx = -Infinity;
    let minCy = Infinity;
    let maxCy = -Infinity;
    for (const r of rawCellar.rooms) {
      if (r.x < minCx) minCx = r.x;
      if (r.x + r.w > maxCx) maxCx = r.x + r.w;
      if (r.y < minCy) minCy = r.y;
      if (r.y + r.h > maxCy) maxCy = r.y + r.h;
    }
    const desiredDx = stairX - rawCellar.entryX;
    const desiredDy = stairY - rawCellar.entryY;
    const dx = Number.isFinite(minCx)
      ? Math.max(60 - minCx, Math.min(940 - maxCx, desiredDx))
      : 0;
    const dy = Number.isFinite(minCy)
      ? Math.max(60 - minCy, Math.min(940 - maxCy, desiredDy))
      : 0;
    const shiftX = Math.round(dx);
    const shiftY = Math.round(dy);
    cellarStairX = clampCanvasCoord(rawCellar.entryX + shiftX);
    cellarStairY = clampCanvasCoord(rawCellar.entryY + shiftY);
    const shiftedRooms = rawCellar.rooms.map((r) => ({ ...r, x: r.x + shiftX, y: r.y + shiftY }));
    const shiftedWalls = rawCellar.walls.map((w) => ({
      ...w,
      x1: w.x1 + shiftX,
      y1: w.y1 + shiftY,
      x2: w.x2 + shiftX,
      y2: w.y2 + shiftY,
    }));
    const shiftedObjects = rawCellar.objects.map((o) => ({ ...o, x: o.x + shiftX, y: o.y + shiftY }));
    // Guarantee canonical stair core (stairX, stairY) sits on reachable cellar floor geometry.
    const stairInsideCellar = shiftedRooms.some(
      (r) => stairX >= r.x + 12 && stairX <= r.x + r.w - 12 && stairY >= r.y + 12 && stairY <= r.y + r.h - 12,
    );
    let carvedWalls = shiftedWalls;
    if (!stairInsideCellar) {
      const lx = Math.max(60, Math.min(872, Math.round(stairX - 34)));
      const ly = Math.max(60, Math.min(872, Math.round(stairY - 34)));
      const connRects: Array<{ x: number; y: number; w: number; h: number; id: string }> = [
        { id: 'ug1-room-stair-landing', x: lx, y: ly, w: 68, h: 68 },
      ];
      const hx1 = Math.min(stairX, cellarStairX);
      const hx2 = Math.max(stairX, cellarStairX);
      if (hx2 - hx1 > 8) {
        connRects.push({ id: 'ug1-room-stair-corr-h', x: hx1, y: Math.max(60, Math.min(900, Math.round(stairY - 20))), w: hx2 - hx1, h: 40 });
      }
      const vy1 = Math.min(stairY, cellarStairY);
      const vy2 = Math.max(stairY, cellarStairY);
      if (vy2 - vy1 > 8) {
        connRects.push({ id: 'ug1-room-stair-corr-v', x: Math.max(60, Math.min(900, Math.round(cellarStairX - 20))), y: vy1, w: 40, h: vy2 - vy1 });
      }
      for (const r of connRects) {
        shiftedRooms.push({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, material: profile.cellarMaterial, floorLevel: -1 });
      }
      // Include landing walls before carving so west/north corridors cleanly open through them.
      carvedWalls = [
        ...carvedWalls,
        { id: 'ug1-wall-land-n', x1: lx, y1: ly, x2: lx + 68, y2: ly, width: 6, floorLevel: -1 },
        { id: 'ug1-wall-land-w', x1: lx, y1: ly, x2: lx, y2: ly + 68, width: 6, floorLevel: -1 },
      ];
      // Carve cellar & landing wall segments crossed by the landing or connector corridors.
      for (const r of connRects) {
        const next: UnifiedCanvasWall[] = [];
        for (const w of carvedWalls) {
          const isH = Math.abs(w.y1 - w.y2) < 1;
          const isV = Math.abs(w.x1 - w.x2) < 1;
          if (isV && w.x1 > r.x + 1 && w.x1 < r.x + r.w - 1) {
            const wy1 = Math.min(w.y1, w.y2);
            const wy2 = Math.max(w.y1, w.y2);
            if (wy1 < r.y + r.h && wy2 > r.y) {
              if (r.y - wy1 >= 4) next.push({ ...w, id: `${w.id}-a`, y1: wy1, y2: r.y });
              if (wy2 - (r.y + r.h) >= 4) next.push({ ...w, id: `${w.id}-b`, y1: r.y + r.h, y2: wy2 });
              continue;
            }
          } else if (isH && w.y1 > r.y + 1 && w.y1 < r.y + r.h - 1) {
            const wx1 = Math.min(w.x1, w.x2);
            const wx2 = Math.max(w.x1, w.x2);
            if (wx1 < r.x + r.w && wx2 > r.x) {
              if (r.x - wx1 >= 4) next.push({ ...w, id: `${w.id}-a`, x1: wx1, x2: r.x });
              if (wx2 - (r.x + r.w) >= 4) next.push({ ...w, id: `${w.id}-b`, x1: r.x + r.w, x2: wx2 });
              continue;
            }
          }
          next.push(w);
        }
        carvedWalls = next;
      }
    }
    cellar = {
      rooms: shiftedRooms,
      walls: carvedWalls,
      doors: rawCellar.doors,
      objects: shiftedObjects,
      entryX: cellarStairX,
      entryY: cellarStairY,
    };
  }

  // Optional Secret Dungeon (2. UG, level -2) strictly redacted from playerView
  const secretDungeon = hasSecretDungeon
    ? buildDungeonLevelEntities({
        prefix: 'ug2',
        floorLevel: -2,
        secret: true,
        seed: (seed ^ 0x51f1e3a1) >>> 0,
        roomCount: ref.landmark ? 7 : 5,
        loopChance: 0.35,
        themeKey: dungeonTheme,
        fallbackMaterial: 'stein',
        originX: 500,
        originY: 500,
      })
    : null;

  const cellarStairObjects: UnifiedCanvasObject[] = [];
  if (cellar) {
    // Keep ug1-stair-top aligned with the exact building stair core coordinates.
    cellarStairObjects.push(
      { id: 'ug1-stair-top', type: 'treppe', x: stairX, y: stairY, size: 1.0, angle: 0, floorLevel: -1 },
    );
  }
  if (secretDungeon) {
    if (cellar) {
      cellarStairObjects.push(
        { id: 'ug2-stair-base', type: 'treppe', x: clampCanvasCoord(cellarStairX + 28), y: clampCanvasCoord(cellarStairY + 18), size: 0.9, angle: 0, floorLevel: -1, secret: true },
      );
    } else {
      cellarStairObjects.push(
        { id: 'ug2-stair-base', type: 'treppe', x: clampCanvasCoord(stairX), y: clampCanvasCoord(stairY), size: 0.9, angle: 0, floorLevel: 0, secret: true },
      );
    }
    cellarStairObjects.push(
      { id: 'ug2-stair-top', type: 'treppe', x: secretDungeon.entryX, y: secretDungeon.entryY, size: 1.0, angle: 0, floorLevel: -2, secret: true },
    );
  }

  const extraFloors: UnifiedCanvasFloorDef[] = [];
  if (secretDungeon) {
    extraFloors.push({
      level: -2,
      label: ref.kind === 'dungeon_poi' ? 'Geheimes Heiligtum (2. UG)' : 'Geheimer Dungeon (2. UG)',
      height: 36,
      secret: true,
    });
  }
  if (cellar) {
    extraFloors.push({
      level: -1,
      label: ref.kind === 'dungeon_poi'
        ? 'Dungeon-Ebene (UG)'
        : cfg.archetype === 'temple_cathedral'
          ? 'Krypta (UG)'
          : cfg.archetype === 'fortress_gate'
            ? 'Verlies (UG)'
            : cfg.archetype === 'tavern'
              ? 'Wein- & Fasskeller (UG)'
              : cfg.archetype === 'smithy'
                ? 'Kohle- & Erzkeller (UG)'
                : 'Keller (UG)',
      height: 34,
    });
  }

  const rawFloors: UnifiedCanvasFloorDef[] = [...extraFloors, ...aboveFloors].sort(
    (a, b) => a.level - b.level,
  );
  const floors = secretForPlayers
    ? rawFloors.map((f) => ({ ...f, secret: true as const }))
    : rawFloors;
  const markSecret = <T extends { readonly secret?: boolean }>(item: T): T =>
    secretForPlayers ? { ...item, secret: true } : item;

  const doc = pruneOrphanDoors({
    ...emptyUnifiedCanvasDoc(false),
    floors,
    rooms: [
      ...aboveRooms.map(markSecret),
      ...(cellar ? cellar.rooms.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.rooms : []),
    ],
    walls: [
      ...aboveWalls.map(markSecret),
      ...(cellar ? cellar.walls.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.walls : []),
    ],
    doors: [
      ...aboveDoors.map(markSecret),
      ...(cellar ? cellar.doors.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.doors : []),
    ],
    objects: [
      ...aboveObjects.map(markSecret),
      ...(cellar ? cellar.objects.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.objects : []),
      ...cellarStairObjects.map(markSecret),
    ],
    demoSeed: false,
  });

  const publicFloorCount = floors.filter((f) => f.secret !== true).length;

  return {
    key, ref, title, realmName: cfg.realmName, stylePack: cfg.stylePack, dungeonTheme, seed,
    upperFloors, hasCellar, publicFloorCount, totalFloorCount: floors.length,
    hasSecretDungeon, secretForPlayers,
    widthM: cfg.widthM, depthM: cfg.depthM, heightM: cfg.heightM,
    archetype: cfg.archetype, roofStyle: cfg.roofStyle, defaultBasement: cfg.defaultBasement,
    doc,
  };
}
