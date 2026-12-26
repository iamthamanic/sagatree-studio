/**
 * atlas-default-world-helpers — Constants, types, anchors, primitives & core canvases for Donalu.
 * Location: src/domains/world/atlas/atlas-default-world-helpers.ts
 *
 * Pure domain — no React / Three.js / Host / Node built-ins.
 */
import type { WorldPlaceKind } from '../places/world-place.types';
import {
  deriveCalibratedChildMetersPerUnit,
  deriveCoarseObjectFromChild,
  deriveCoarseRoomFromChild,
} from './atlas-geometry-ownership';
import type { ParentSpatialAnchor } from './map-frame';
import {
  ATLAS_HEIGHTFIELD_FORMAT,
  ATLAS_HEIGHTFIELD_VERSION,
  type AtlasHeightfield,
} from './atlas-heightfield';
import {
  commitDungeonFeaturesToDoc,
  dungeonCommitPayloadFromResults,
} from './dungeon-forge-workflow';
import {
  buildDungeonGeneratorMeta,
  generateDungeon,
  type DungeonGenerateParams,
  type DungeonGeneratorMeta,
} from './dungeon-generator';
import { rasterizeDungeonGenerateResult } from './dungeon-grid';
import {
  emptyUnifiedCanvasDoc,
  roomFromPolygon,
  type UnifiedCanvasDoc,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasObject,
  type UnifiedCanvasRoom,
  type UnifiedCanvasStroke,
} from './unified-canvas-doc';
import { DEFAULT_ATLAS_BOUNDS, type WorldAtlasMapKind } from './world-atlas.types';

export const ATLAS_DEFAULT_WORLD_ROOT_SEED = 'dornhain.unified.v4' as const;
export const ATLAS_DEFAULT_WORLD_ROOT_METERS_PER_UNIT = 250 as const;

export type DefaultWorldMapSpec = {
  readonly seedKey: string;
  readonly placeSeedKey: string;
  readonly title: string;
  readonly kind: WorldAtlasMapKind;
  /** Parent map seed; null = world root (`dornhain.unified.v4`). */
  readonly parentMapSeedKey: string | null;
  readonly parentAnchor: {
    readonly centerX: number;
    readonly centerY: number;
    readonly extentX: number;
    readonly extentY: number;
    readonly rotationRad: number;
    readonly metersPerUnit: number;
  };
  readonly buildCanvas: () => UnifiedCanvasDoc;
  readonly buildDungeonMeta?: () => DungeonGeneratorMeta;
};

export type DefaultWorldPlaceSpec = {
  readonly seedKey: string;
  readonly name: string;
  readonly kind: WorldPlaceKind;
  readonly description: string;
  readonly sortOrder: number;
  readonly parentSeedKey: string | null;
  readonly anchor: { readonly x: number; readonly y: number } | null;
};

// ─── Primitives ──────────────────────────────────────────────────────────────

function rectRoom(
  id: string,
  material: UnifiedCanvasMaterial,
  x: number,
  y: number,
  w: number,
  h: number,
  secret = false,
): UnifiedCanvasRoom {
  return secret ? { id, material, x, y, w, h, secret: true } : { id, material, x, y, w, h };
}

function mustPoly(
  id: string,
  material: UnifiedCanvasMaterial,
  points: readonly (readonly [number, number])[],
  secret = false,
): UnifiedCanvasRoom {
  const room = roomFromPolygon(id, material, points);
  if (!room) throw new Error(`Default world polygon invalid: ${id}`);
  return secret ? { ...room, secret: true } : room;
}

function stroke(
  id: string,
  material: UnifiedCanvasMaterial,
  width: number,
  points: readonly (readonly [number, number])[],
): UnifiedCanvasStroke {
  return { id, material, width, points };
}

function stamp(
  id: string,
  type: UnifiedCanvasObject['type'],
  x: number,
  y: number,
  size: number,
  extra?: { readonly height?: number; readonly secret?: boolean },
): UnifiedCanvasObject {
  return {
    id,
    type,
    x,
    y,
    size,
    ...(extra?.height !== undefined ? { height: extra.height } : {}),
    ...(extra?.secret ? { secret: true } : {}),
  };
}

function baseOutdoorDoc(
  rooms: readonly UnifiedCanvasRoom[],
  strokes: readonly UnifiedCanvasStroke[] = [],
  objects: readonly UnifiedCanvasObject[] = [],
  heightfield?: AtlasHeightfield,
): UnifiedCanvasDoc {
  const empty = emptyUnifiedCanvasDoc(false);
  return {
    ...empty,
    rooms: [rectRoom('g.ocean', 'wasser', 0, 0, 1000, 1000), ...rooms],
    strokes: [...strokes],
    objects: [...objects],
    ...(heightfield ? { heightfield } : {}),
  };
}

function makeAnchor(
  parentMapId: string,
  centerX: number,
  centerY: number,
  extent: number,
  parentMetersPerUnit: number,
): ParentSpatialAnchor & { readonly metersPerUnit: number } {
  const metersPerUnit = deriveCalibratedChildMetersPerUnit(parentMetersPerUnit, {
    extentX: extent,
    extentY: extent,
  });
  if (metersPerUnit == null) {
    throw new Error(`Invalid calibration for anchor on ${parentMapId}`);
  }
  return {
    parentMapId,
    centerX,
    centerY,
    extentX: extent,
    extentY: extent,
    rotationRad: 0,
    metersPerUnit,
  };
}

// ─── Reference Ort Dornhain Heightfield + Canonical Layout (V01 preserved) ──

export const DEFAULT_DORNHAIN_HILLS: readonly {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly peak: number;
}[] = [
  { id: 'hill.north', x: 360, z: 300, radius: 110, peak: 28 },
  { id: 'hill.north-east', x: 490, z: 285, radius: 90, peak: 22 },
  { id: 'hill.east', x: 650, z: 520, radius: 80, peak: 16 },
  { id: 'hill.south-west', x: 210, z: 650, radius: 80, peak: 12 },
];

const DORNHAIN_HF = {
  originX: 100,
  originZ: 180,
  cellSize: 20,
  cols: 41,
  rows: 33,
  base: -4,
  waterLevel: -3,
} as const;

export function buildDefaultDornhainHeightfield(): AtlasHeightfield {
  const f = DORNHAIN_HF;
  const heights: number[] = [];
  for (let row = 0; row < f.rows; row += 1) {
    for (let col = 0; col < f.cols; col += 1) {
      const x = f.originX + col * f.cellSize;
      const z = f.originZ + row * f.cellSize;
      let h: number = f.base;
      for (const hill of DEFAULT_DORNHAIN_HILLS) {
        const d2 = ((x - hill.x) ** 2 + (z - hill.z) ** 2) / hill.radius ** 2;
        const s = Math.max(0, 1 - d2);
        h = Math.max(h, f.base + (hill.peak - f.base) * s * s);
      }
      heights.push(Math.round(h * 10) / 10);
    }
  }
  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { kind: 'inline', version: ATLAS_HEIGHTFIELD_VERSION },
    originX: f.originX,
    originZ: f.originZ,
    cellSize: f.cellSize,
    cols: f.cols,
    rows: f.rows,
    heights,
    waterLevel: f.waterLevel,
  };
}

export const DEFAULT_KRYPTA_FORGE_PARAMS: DungeonGenerateParams = {
  seed: 1425,
  roomCount: 5,
  loopChance: 0.18,
  themeKey: 'ancient',
  originX: 464,
  originY: 545,
  unitScale: 18,
};

const EXTRA_DUNGEON_PARAMS = {
  felswachtMine: {
    seed: 2401,
    roomCount: 5,
    loopChance: 0.22,
    themeKey: 'frost',
    originX: 460,
    originY: 520,
    unitScale: 18,
  },
  moorbrueckVault: {
    seed: 3402,
    roomCount: 5,
    loopChance: 0.2,
    themeKey: 'verdant',
    originX: 470,
    originY: 530,
    unitScale: 18,
  },
  sturmpassFort: {
    seed: 4403,
    roomCount: 5,
    loopChance: 0.16,
    themeKey: 'grim',
    originX: 468,
    originY: 528,
    unitScale: 18,
  },
} as const satisfies Record<string, DungeonGenerateParams>;

function forgeDungeonCanvas(params: DungeonGenerateParams): {
  readonly doc: UnifiedCanvasDoc;
  readonly meta: DungeonGeneratorMeta;
} {
  const generate = generateDungeon(params);
  const raster = rasterizeDungeonGenerateResult(generate);
  const payload = dungeonCommitPayloadFromResults(generate, raster);
  if (!payload || generate.seed !== params.seed) {
    throw new Error(`Procedural dungeon forge failed for seed ${params.seed}`);
  }
  return {
    doc: commitDungeonFeaturesToDoc(emptyUnifiedCanvasDoc(false), payload, true),
    meta: buildDungeonGeneratorMeta(generate, true),
  };
}

// ─── Anchor Topology (Calibrated from Day 1, Zero Overlap, Zero Shear) ──────

const WORLD_MPU = ATLAS_DEFAULT_WORLD_ROOT_METERS_PER_UNIT; // 250 m/unit

const ANCHOR_WESTMARK = makeAnchor(ATLAS_DEFAULT_WORLD_ROOT_SEED, 270, 480, 200, WORLD_MPU); // 100 m/unit
const ANCHOR_OSTMARK = makeAnchor(ATLAS_DEFAULT_WORLD_ROOT_SEED, 730, 500, 200, WORLD_MPU); // 100 m/unit

const ANCHOR_NORDREICH = makeAnchor('dornhain.map.continent.westmark', 460, 320, 125, ANCHOR_WESTMARK.metersPerUnit); // 25 m/unit
const ANCHOR_SUEDMARK = makeAnchor('dornhain.map.continent.westmark', 500, 670, 125, ANCHOR_WESTMARK.metersPerUnit); // 25 m/unit
const ANCHOR_SONNENKUESTE = makeAnchor('dornhain.map.continent.ostmark', 340, 520, 125, ANCHOR_OSTMARK.metersPerUnit); // 25 m/unit
const ANCHOR_EISENGRAT = makeAnchor('dornhain.map.continent.ostmark', 680, 440, 125, ANCHOR_OSTMARK.metersPerUnit); // 25 m/unit

// 10 Places (1 m/unit = 1 km × 1 km)
const ANCHOR_DORNHAIN = makeAnchor('dornhain.map.country.westmark', 360, 510, 20, ANCHOR_NORDREICH.metersPerUnit);
const ANCHOR_FELSWACHT = makeAnchor('dornhain.map.country.westmark', 610, 310, 20, ANCHOR_NORDREICH.metersPerUnit);
const ANCHOR_SILBERFURT = makeAnchor('dornhain.map.country.westmark', 560, 620, 20, ANCHOR_NORDREICH.metersPerUnit);

const ANCHOR_WEIDENHAFEN = makeAnchor('dornhain.map.country.suedmark', 340, 560, 20, ANCHOR_SUEDMARK.metersPerUnit);
const ANCHOR_MOORBRUECK = makeAnchor('dornhain.map.country.suedmark', 620, 460, 20, ANCHOR_SUEDMARK.metersPerUnit);

const ANCHOR_AURELIA = makeAnchor('dornhain.map.country.sonnenkueste', 330, 480, 20, ANCHOR_SONNENKUESTE.metersPerUnit);
const ANCHOR_SALZKLIPPE = makeAnchor('dornhain.map.country.sonnenkueste', 590, 380, 20, ANCHOR_SONNENKUESTE.metersPerUnit);
const ANCHOR_KORNFELD = makeAnchor('dornhain.map.country.sonnenkueste', 520, 660, 20, ANCHOR_SONNENKUESTE.metersPerUnit);

const ANCHOR_SCHMIEDENTAL = makeAnchor('dornhain.map.country.eisengrat', 420, 460, 20, ANCHOR_EISENGRAT.metersPerUnit);
const ANCHOR_STURMPASS = makeAnchor('dornhain.map.country.eisengrat', 640, 560, 20, ANCHOR_EISENGRAT.metersPerUnit);

// Deep reference chain under Dornhain: Ort → Gebäude → Raum → Objekt
const ANCHOR_TAVERN = makeAnchor('dornhain.map.place.dornhain', 328, 528, 20, ANCHOR_DORNHAIN.metersPerUnit); // 0.04 m/unit
const ANCHOR_TAPROOM = makeAnchor('dornhain.map.loc.tavern', 400, 360, 250, ANCHOR_TAVERN.metersPerUnit); // 0.02 m/unit

// 4 Procedural Dungeons (top-down infill, 0.08 m/unit)
const ANCHOR_CRYPT = makeAnchor('dornhain.map.place.dornhain', 406, 462, 40, ANCHOR_DORNHAIN.metersPerUnit);
const ANCHOR_FELSWACHT_MINE = makeAnchor('dornhain.map.place.felswacht', 520, 420, 40, ANCHOR_FELSWACHT.metersPerUnit);
const ANCHOR_MOORBRUECK_VAULT = makeAnchor('dornhain.map.place.moorbrueck', 480, 540, 40, ANCHOR_MOORBRUECK.metersPerUnit);
const ANCHOR_STURMPASS_FORT = makeAnchor('dornhain.map.place.sturmpass', 500, 480, 40, ANCHOR_STURMPASS.metersPerUnit);

// ─── Level 6 & 5 (Finest Authoritative Interiors) ────────────────────────────

export function buildDefaultTaproomCanvas(): UnifiedCanvasDoc {
  const empty = emptyUnifiedCanvasDoc(false);
  return {
    ...empty,
    rooms: [
      rectRoom('g.room.taproom', 'holz', 140, 140, 720, 640),
      rectRoom('g.room.hearth', 'stein', 180, 180, 240, 140),
    ],
    walls: [
      { id: 'g.room.w1', x1: 140, y1: 140, x2: 860, y2: 140, width: 12 },
      { id: 'g.room.w2', x1: 140, y1: 140, x2: 140, y2: 780, width: 12 },
      { id: 'g.room.w3', x1: 860, y1: 140, x2: 860, y2: 780, width: 12 },
      { id: 'g.room.w4', x1: 140, y1: 780, x2: 860, y2: 780, width: 12 },
    ],
    doors: [{ id: 'g.room.d1', wallId: 'g.room.w4', t: 0.5, width: 72 }],
    objects: [
      stamp('g.tav.table', 'tisch', 480, 480, 0.72),
      stamp('g.tav.chair-a', 'stuhl', 410, 450, 0.42),
      stamp('g.tav.chair-b', 'stuhl', 550, 450, 0.42),
      stamp('g.tav.barrel', 'fass', 240, 320, 0.48),
      stamp('g.tav.lantern', 'lampe', 480, 360, 0.38),
      stamp('g.tav.rug', 'teppich', 480, 520, 0.9),
    ],
  };
}

export function buildDefaultTavernCanvas(): UnifiedCanvasDoc {
  const taproom = buildDefaultTaproomCanvas();
  const empty = emptyUnifiedCanvasDoc(false);
  const derivedRooms = taproom.rooms
    .map((r) => deriveCoarseRoomFromChild(ANCHOR_TAPROOM, r, `der.tav.${r.id}`))
    .filter((r): r is UnifiedCanvasRoom => r !== null);
  const derivedObjects = taproom.objects.map((o) =>
    deriveCoarseObjectFromChild(ANCHOR_TAPROOM, o, o.id),
  );
  return {
    ...empty,
    rooms: [
      rectRoom('g.tav.common', 'holz', 200, 200, 400, 320),
      rectRoom('g.tav.bar', 'stein', 220, 220, 140, 80),
      ...derivedRooms,
    ],
    walls: [
      { id: 'g.tav.w1', x1: 200, y1: 200, x2: 600, y2: 200, width: 8 },
      { id: 'g.tav.w2', x1: 200, y1: 200, x2: 200, y2: 520, width: 8 },
      { id: 'g.tav.w3', x1: 600, y1: 200, x2: 600, y2: 520, width: 8 },
      { id: 'g.tav.w4', x1: 200, y1: 520, x2: 600, y2: 520, width: 8 },
    ],
    objects: derivedObjects,
  };
}

// ─── Level 4: 10 Authoritative Places (Orte, 1 m/unit) ──────────────────────

export function buildDefaultDornhainCanvas(): UnifiedCanvasDoc {
  // Canonical Dornhain layout + heightfield preserved 1:1 for ATL3-V01 visual contract.
  return baseOutdoorDoc(
    [
      rectRoom('g.town.plaza', 'pflaster', 300, 420, 180, 140),
      rectRoom('g.town.block-a', 'stein', 220, 380, 90, 80),
      rectRoom('g.town.block-b', 'holz', 460, 400, 100, 90),
    ],
    [
      stroke('g.street', 'pflaster', 12, [
        [240, 500],
        [360, 500],
        [480, 480],
      ]),
    ],
    [
      stamp('g.tavern', 'haus', 328, 528, 0.6),
      stamp('g.market', 'haus', 378, 488, 0.5),
      stamp('g.watch', 'turm', 452, 430, 0.45),
      stamp('g.crypt', 'fels', 406, 462, 0.55),
      stamp('g.oak-a', 'baum', 280, 460, 0.55),
      stamp('g.oak-b', 'baum', 500, 520, 0.5),
      stamp('g.pine-a', 'tanne', 250, 540, 0.48),
      stamp('g.outcrop', 'fels', 430, 540, 0.4),
      stamp('g.plaza-barrel-a', 'fass', 316, 476, 0.35),
      stamp('g.plaza-crate-a', 'kiste', 332, 444, 0.36),
      stamp('g.plaza-lamp-a', 'lampe', 372, 526, 0.32),
      stamp('g.plaza-lamp-b', 'lampe', 428, 474, 0.32),
      stamp('g.market-table', 'tisch', 400, 532, 0.38),
      stamp('g.tavern-bench', 'stuhl', 366, 546, 0.3),
      stamp('g.block-b-barrel', 'fass', 496, 428, 0.34),
      stamp('g.watch-crate', 'kiste', 522, 444, 0.34),
    ],
    buildDefaultDornhainHeightfield(),
  );
}


export {
  rectRoom,
  mustPoly,
  stroke,
  stamp,
  baseOutdoorDoc,
  makeAnchor,
  DORNHAIN_HF,
  EXTRA_DUNGEON_PARAMS,
  forgeDungeonCanvas,
  WORLD_MPU,
  ANCHOR_WESTMARK,
  ANCHOR_OSTMARK,
  ANCHOR_NORDREICH,
  ANCHOR_SUEDMARK,
  ANCHOR_SONNENKUESTE,
  ANCHOR_EISENGRAT,
  ANCHOR_DORNHAIN,
  ANCHOR_FELSWACHT,
  ANCHOR_SILBERFURT,
  ANCHOR_WEIDENHAFEN,
  ANCHOR_MOORBRUECK,
  ANCHOR_AURELIA,
  ANCHOR_SALZKLIPPE,
  ANCHOR_KORNFELD,
  ANCHOR_SCHMIEDENTAL,
  ANCHOR_STURMPASS,
  ANCHOR_TAVERN,
  ANCHOR_TAPROOM,
  ANCHOR_CRYPT,
  ANCHOR_FELSWACHT_MINE,
  ANCHOR_MOORBRUECK_VAULT,
  ANCHOR_STURMPASS_FORT,
};
