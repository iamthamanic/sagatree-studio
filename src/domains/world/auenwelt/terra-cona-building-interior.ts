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
  addFloorToDoc,
} from '../atlas/atlas-building-interior';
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

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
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

const UPPER_FLOOR_LABELS: readonly string[] = [
  '1. Obergeschoss', '2. Obergeschoss', '3. Obergeschoss', '4. Obergeschoss',
];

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
 * Build a complete deterministic multi-floor + cellar + secret-dungeon UnifiedCanvasDoc
 * for a single Terra Cona building instance. Pure & side-effect free (zero DB writes).
 */
export function buildTerraConaBuildingInteriorDoc(
  ref: TerraConaBuildingRef,
): TerraConaBuildingInteriorSpec {
  const cfg = resolveInteriorConfig(ref);
  const { profile, key, title, seed, dungeonTheme, upperFloors, hasCellar, hasSecretDungeon, secretForPlayers } = cfg;
  const rng = mulberry32(seed);

  const baseW = ref.landmark ? 360 + Math.round(rng() * 80) : 250 + Math.round(rng() * 70);
  const baseH = ref.landmark ? 280 + Math.round(rng() * 60) : 200 + Math.round(rng() * 60);
  const minX = Math.round(500 - baseW * 0.5);
  const minY = Math.round(500 - baseH * 0.5);
  const maxX = minX + baseW;
  const maxY = minY + baseH;

  const egRooms: UnifiedCanvasRoom[] = [
    {
      id: 'eg-room-main',
      x: minX,
      y: minY,
      w: baseW,
      h: baseH,
      material: profile.egMaterial,
      floorLevel: 0,
    },
  ];
  const egWalls: UnifiedCanvasWall[] = [
    { id: 'eg-wall-n', x1: minX, y1: minY, x2: maxX, y2: minY, width: 7, floorLevel: 0 },
    { id: 'eg-wall-e', x1: maxX, y1: minY, x2: maxX, y2: maxY, width: 7, floorLevel: 0 },
    { id: 'eg-wall-s', x1: maxX, y1: maxY, x2: minX, y2: maxY, width: 7, floorLevel: 0 },
    { id: 'eg-wall-w', x1: minX, y1: maxY, x2: minX, y2: minY, width: 7, floorLevel: 0 },
  ];
  const egDoors: UnifiedCanvasDoor[] = [
    { id: 'eg-door-entry', wallId: 'eg-wall-s', t: 0.5, width: 38, floorLevel: 0, openingKind: 'door' },
    { id: 'eg-win-n', wallId: 'eg-wall-n', t: 0.35, width: 32, floorLevel: 0, openingKind: 'window' },
    { id: 'eg-win-e', wallId: 'eg-wall-e', t: 0.5, width: 32, floorLevel: 0, openingKind: 'window' },
  ];

  // Optional interior partition on larger / landmark ground floors
  if (ref.landmark || rng() > 0.4) {
    const splitX = Math.round(minX + baseW * (0.44 + rng() * 0.14));
    egWalls.push({ id: 'eg-wall-part', x1: splitX, y1: minY, x2: splitX, y2: maxY, width: 5, floorLevel: 0 });
    egDoors.push({
      id: 'eg-door-part',
      wallId: 'eg-wall-part',
      t: 0.52,
      width: 34,
      floorLevel: 0,
      openingKind: ref.landmark ? 'arch' : 'door',
    });
  }

  const egObjects: UnifiedCanvasObject[] = [];
  const propCount = ref.landmark ? 5 : 4;
  for (let i = 0; i < propCount; i += 1) {
    const propType = profile.egProps[i % profile.egProps.length]!;
    const px = Math.round(minX + 42 + ((i + 0.5) / propCount) * Math.max(60, baseW - 110));
    const py = Math.round(minY + 46 + (i % 2 === 0 ? 0.25 : 0.68) * Math.max(60, baseH - 92));
    egObjects.push({
      id: `eg-obj-${i}`,
      type: propType,
      x: px,
      y: py,
      size: propType === 'teppich' ? 1.45 : 0.95,
      angle: propType === 'stuhl' ? Math.round(rng() * 3) * 90 : 0,
      floorLevel: 0,
    });
  }

  const stairX = Math.round(maxX - 42);
  const stairY = Math.round(minY + 44);

  let doc: UnifiedCanvasDoc = {
    ...emptyUnifiedCanvasDoc(false),
    demoSeed: false,
    floors: [{ level: 0, label: 'Erdgeschoss (EG)', height: 34 }],
    rooms: egRooms,
    walls: egWalls,
    doors: egDoors,
    objects: egObjects,
  };

  for (let lvl = 1; lvl <= upperFloors; lvl += 1) {
    const baseLabel = UPPER_FLOOR_LABELS[lvl - 1] ?? `${lvl}. Obergeschoss`;
    const roomHint =
      lvl === 1
        ? ref.landmark
          ? 'Saal'
          : 'Kammern'
        : lvl === 2
          ? ref.landmark
            ? 'Galerie'
            : 'Dachkammer'
          : 'Turmzimmer';
    doc = addFloorToDoc(doc, {
      level: lvl,
      label: `${baseLabel} (${roomHint})`,
      clonePerimeterFromLevel: lvl - 1,
      addStairFromLevel: lvl - 1,
      stairAt: { x: stairX, y: stairY },
    });
    const extras: UnifiedCanvasObject[] =
      lvl === 1
        ? [
            { id: 'og1-bed-1', type: 'bett', x: minX + 48, y: minY + 54, size: 0.95, angle: 0, floorLevel: 1 },
            { id: 'og1-table-1', type: 'tisch', x: Math.round(minX + baseW * 0.48), y: Math.round(minY + baseH * 0.65), size: 0.95, angle: 0, floorLevel: 1 },
            { id: 'og1-lamp-1', type: 'lampe', x: Math.round(minX + baseW * 0.5), y: Math.round(minY + baseH * 0.35), size: 0.9, angle: 0, floorLevel: 1 },
          ]
        : [
            { id: `og${lvl}-chest-1`, type: 'kiste', x: minX + 52, y: minY + 54, size: 0.95, angle: 0, floorLevel: lvl },
            { id: `og${lvl}-lamp-1`, type: 'lampe', x: Math.round(minX + baseW * 0.5), y: Math.round(minY + baseH * 0.5), size: 0.95, angle: 0, floorLevel: lvl },
          ];
    doc = { ...doc, objects: [...doc.objects, ...extras] };
  }

  // Optional Public Cellar (UG, level -1) powered by Dungeon Forge
  const cellar = hasCellar
    ? buildDungeonLevelEntities({
        prefix: 'ug1',
        floorLevel: -1,
        secret: false,
        seed: (seed ^ 0x2c1b3c6d) >>> 0,
        roomCount: ref.landmark ? 6 : 4,
        loopChance: 0.25,
        themeKey: dungeonTheme,
        fallbackMaterial: profile.cellarMaterial,
        originX: 500,
        originY: 500,
      })
    : null;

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
    cellarStairObjects.push(
      { id: 'ug1-stair-from-eg', type: 'treppe', x: minX + 42, y: maxY - 42, size: 1.0, angle: 0, floorLevel: 0 },
      { id: 'ug1-stair-top', type: 'treppe', x: cellar.entryX, y: cellar.entryY, size: 1.0, angle: 0, floorLevel: -1 },
    );
  }
  if (secretDungeon) {
    if (cellar) {
      cellarStairObjects.push(
        { id: 'ug2-stair-base', type: 'treppe', x: clampCanvasCoord(cellar.entryX + 28), y: clampCanvasCoord(cellar.entryY + 18), size: 0.9, angle: 0, floorLevel: -1, secret: true },
      );
    } else {
      cellarStairObjects.push(
        { id: 'ug2-stair-base', type: 'treppe', x: clampCanvasCoord(minX + 42), y: clampCanvasCoord(maxY - 42), size: 0.9, angle: 0, floorLevel: 0, secret: true },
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
      label: ref.kind === 'dungeon_poi' ? 'Dungeon-Ebene (UG)' : 'Keller (UG)',
      height: 34,
    });
  }

  const rawFloors: UnifiedCanvasFloorDef[] = [...extraFloors, ...(doc.floors ?? [])].sort(
    (a, b) => a.level - b.level,
  );
  const floors = secretForPlayers
    ? rawFloors.map((f) => ({ ...f, secret: true as const }))
    : rawFloors;
  const markSecret = <T extends { readonly secret?: boolean }>(item: T): T =>
    secretForPlayers ? { ...item, secret: true } : item;

  doc = pruneOrphanDoors({
    ...doc,
    floors,
    rooms: [
      ...doc.rooms.map(markSecret),
      ...(cellar ? cellar.rooms.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.rooms : []),
    ],
    walls: [
      ...doc.walls.map(markSecret),
      ...(cellar ? cellar.walls.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.walls : []),
    ],
    doors: [
      ...(doc.doors ?? []).map(markSecret),
      ...(cellar ? cellar.doors.map(markSecret) : []),
      ...(secretDungeon ? secretDungeon.doors : []),
    ],
    objects: [
      ...doc.objects.map(markSecret),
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
