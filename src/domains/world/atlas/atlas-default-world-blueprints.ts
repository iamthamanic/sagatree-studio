/**
 * atlas-default-world-blueprints — Place, country & continent blueprints for Donalu.
 * Location: src/domains/world/atlas/atlas-default-world-blueprints.ts
 *
 * Pure domain — no React / Three.js / Host / Node built-ins.
 */
import type { ParentSpatialAnchor } from './map-frame';
import type {
  UnifiedCanvasDoc,
  UnifiedCanvasRoom,
  UnifiedCanvasStroke,
  UnifiedCanvasMaterial,
  UnifiedCanvasObject,
} from './unified-canvas-doc';
import {
  ANCHOR_AURELIA,
  ANCHOR_DORNHAIN,
  ANCHOR_EISENGRAT,
  ANCHOR_FELSWACHT,
  ANCHOR_KORNFELD,
  ANCHOR_MOORBRUECK,
  ANCHOR_NORDREICH,
  ANCHOR_SALZKLIPPE,
  ANCHOR_SCHMIEDENTAL,
  ANCHOR_SILBERFURT,
  ANCHOR_SONNENKUESTE,
  ANCHOR_STURMPASS,
  ANCHOR_SUEDMARK,
  ANCHOR_WEIDENHAFEN,
  baseOutdoorDoc,
  buildDefaultDornhainCanvas,
  mustPoly,
  rectRoom,
  stamp,
  stroke,
} from './atlas-default-world-helpers';

type PlaceBlueprint = {
  readonly seedKey: string;
  readonly placeSeedKey: string;
  readonly title: string;
  readonly description: string;
  readonly countrySeedKey: string;
  readonly countryPlaceSeedKey: string;
  readonly anchor: ParentSpatialAnchor & { readonly metersPerUnit: number };
  readonly groundMaterial: UnifiedCanvasMaterial;
  readonly riverPoints?: readonly (readonly [number, number])[];
  readonly roadPoints: readonly (readonly [number, number])[];
  readonly primaryStamp: UnifiedCanvasObject['type'];
  readonly sortOrder: number;
  readonly customBuild?: () => UnifiedCanvasDoc;
};

const PLACE_BLUEPRINTS: readonly PlaceBlueprint[] = [
  // Nordreich (3 Orte)
  {
    seedKey: 'dornhain.map.place.dornhain',
    placeSeedKey: 'place.dornhain',
    title: 'Dornhain',
    description: 'Stadt in Donalu — tiefer Referenz-Ort mit Taverne, Schankraum & Krypta.',
    countrySeedKey: 'dornhain.map.country.westmark',
    countryPlaceSeedKey: 'country.westmark',
    anchor: ANCHOR_DORNHAIN,
    groundMaterial: 'gras',
    roadPoints: [
      [240, 500],
      [360, 500],
      [480, 480],
    ],
    primaryStamp: 'haus',
    sortOrder: 10,
    customBuild: buildDefaultDornhainCanvas,
  },
  {
    seedKey: 'dornhain.map.place.felswacht',
    placeSeedKey: 'place.felswacht',
    title: 'Felswacht',
    description: 'Bergfestung im Norden Nordreichs über den Minen von Felswacht.',
    countrySeedKey: 'dornhain.map.country.westmark',
    countryPlaceSeedKey: 'country.westmark',
    anchor: ANCHOR_FELSWACHT,
    groundMaterial: 'stein',
    riverPoints: [
      [380, 120],
      [430, 440],
      [410, 860],
    ],
    roadPoints: [
      [220, 620],
      [480, 490],
      [740, 420],
    ],
    primaryStamp: 'turm',
    sortOrder: 50,
  },
  {
    seedKey: 'dornhain.map.place.silberfurt',
    placeSeedKey: 'place.silberfurt',
    title: 'Silberfurt',
    description: 'Flussübergang und Handelsfurt am Silberbach.',
    countrySeedKey: 'dornhain.map.country.westmark',
    countryPlaceSeedKey: 'country.westmark',
    anchor: ANCHOR_SILBERFURT,
    groundMaterial: 'gras',
    riverPoints: [
      [440, 100],
      [490, 500],
      [530, 900],
    ],
    roadPoints: [
      [180, 510],
      [500, 500],
      [820, 490],
    ],
    primaryStamp: 'haus',
    sortOrder: 60,
  },
  // Südmark (2 Orte)
  {
    seedKey: 'dornhain.map.place.weidenhafen',
    placeSeedKey: 'place.weidenhafen',
    title: 'Weidenhafen',
    description: 'Südlicher Küstenhafen der Südmark mit Werften und Lagerhäusern.',
    countrySeedKey: 'dornhain.map.country.suedmark',
    countryPlaceSeedKey: 'country.suedmark',
    anchor: ANCHOR_WEIDENHAFEN,
    groundMaterial: 'sand',
    riverPoints: [
      [540, 120],
      [480, 480],
      [360, 860],
    ],
    roadPoints: [
      [260, 460],
      [520, 470],
      [790, 440],
    ],
    primaryStamp: 'haus',
    sortOrder: 70,
  },
  {
    seedKey: 'dornhain.map.place.moorbrueck',
    placeSeedKey: 'place.moorbrueck',
    title: 'Moorbrück',
    description: 'Pfahlbausiedlung am Rand der nebligen Südmoore.',
    countrySeedKey: 'dornhain.map.country.suedmark',
    countryPlaceSeedKey: 'country.suedmark',
    anchor: ANCHOR_MOORBRUECK,
    groundMaterial: 'erde',
    riverPoints: [
      [460, 140],
      [510, 520],
      [470, 880],
    ],
    roadPoints: [
      [200, 500],
      [500, 510],
      [760, 540],
    ],
    primaryStamp: 'turm',
    sortOrder: 80,
  },
  // Sonnenküste (3 Orte)
  {
    seedKey: 'dornhain.map.place.aurelia',
    placeSeedKey: 'place.aurelia',
    title: 'Aurelia',
    description: 'Sonnige Hafen- und Handelsstadt an der Westbucht Ostmarks.',
    countrySeedKey: 'dornhain.map.country.sonnenkueste',
    countryPlaceSeedKey: 'country.sonnenkueste',
    anchor: ANCHOR_AURELIA,
    groundMaterial: 'sand',
    riverPoints: [
      [620, 160],
      [520, 500],
      [340, 820],
    ],
    roadPoints: [
      [280, 520],
      [520, 480],
      [810, 450],
    ],
    primaryStamp: 'haus',
    sortOrder: 90,
  },
  {
    seedKey: 'dornhain.map.place.salzklippe',
    placeSeedKey: 'place.salzklippe',
    title: 'Salzklippe',
    description: 'Steilküstenort der Salzsammler und Leuchtfeuerwärter.',
    countrySeedKey: 'dornhain.map.country.sonnenkueste',
    countryPlaceSeedKey: 'country.sonnenkueste',
    anchor: ANCHOR_SALZKLIPPE,
    groundMaterial: 'stein',
    roadPoints: [
      [220, 560],
      [500, 500],
      [760, 460],
    ],
    primaryStamp: 'turm',
    sortOrder: 100,
  },
  {
    seedKey: 'dornhain.map.place.kornfeld',
    placeSeedKey: 'place.kornfeld',
    title: 'Kornfeld',
    description: 'Fruchtbare Bauernsiedlung in den sanften Hügeln der Sonnenküste.',
    countrySeedKey: 'dornhain.map.country.sonnenkueste',
    countryPlaceSeedKey: 'country.sonnenkueste',
    anchor: ANCHOR_KORNFELD,
    groundMaterial: 'gras',
    riverPoints: [
      [480, 120],
      [500, 520],
      [540, 880],
    ],
    roadPoints: [
      [220, 480],
      [500, 500],
      [780, 520],
    ],
    primaryStamp: 'haus',
    sortOrder: 110,
  },
  // Eisengrat (2 Orte)
  {
    seedKey: 'dornhain.map.place.schmiedental',
    placeSeedKey: 'place.schmiedental',
    title: 'Schmiedental',
    description: 'Handwerks- und Schmiedestadt im Herzen des Eisengrats.',
    countrySeedKey: 'dornhain.map.country.eisengrat',
    countryPlaceSeedKey: 'country.eisengrat',
    anchor: ANCHOR_SCHMIEDENTAL,
    groundMaterial: 'stein',
    riverPoints: [
      [560, 100],
      [520, 480],
      [460, 880],
    ],
    roadPoints: [
      [200, 480],
      [500, 490],
      [800, 520],
    ],
    primaryStamp: 'haus',
    sortOrder: 120,
  },
  {
    seedKey: 'dornhain.map.place.sturmpass',
    placeSeedKey: 'place.sturmpass',
    title: 'Sturmpass',
    description: 'Hochgebirgspass mit Wachturm über der Alten Passfestung.',
    countrySeedKey: 'dornhain.map.country.eisengrat',
    countryPlaceSeedKey: 'country.eisengrat',
    anchor: ANCHOR_STURMPASS,
    groundMaterial: 'erde',
    roadPoints: [
      [210, 540],
      [500, 500],
      [790, 440],
    ],
    primaryStamp: 'turm',
    sortOrder: 130,
  },
];

function buildStandardPlaceCanvas(bp: PlaceBlueprint): UnifiedCanvasDoc {
  const slug = bp.placeSeedKey.replace(/^place\./, '');
  // Phase 1.2: Places are overlays ON the single shared chunked world terrain —
  // no per-place landmass island polygon (`p.*.ground` removed; keep paved plaza + roads/rivers + objects).
  const rooms: UnifiedCanvasRoom[] = [
    rectRoom(`p.${slug}.plaza`, 'pflaster', 410, 430, 180, 140),
  ];
  const strokes: UnifiedCanvasStroke[] = [
    stroke(`p.${slug}.road`, 'pflaster', 12, bp.roadPoints),
  ];
  if (bp.riverPoints) {
    strokes.push(stroke(`p.${slug}.river`, 'wasser', 14, bp.riverPoints));
  }
  const objects: UnifiedCanvasObject[] = [
    stamp(`p.${slug}.main`, bp.primaryStamp, 500, 500, 0.62, { height: 1.25 }),
    stamp(`p.${slug}.hall`, 'haus', 430, 530, 0.52),
    stamp(`p.${slug}.tree-a`, 'baum', 320, 430, 0.52),
    stamp(`p.${slug}.pine-a`, 'tanne', 670, 580, 0.5),
    stamp(`p.${slug}.rock-a`, 'fels', 610, 390, 0.44),
  ];
  return baseOutdoorDoc(rooms, strokes, objects);
}

// ─── Bottom-Up Assembly (Places → Countries → Continents → World) ───────────

type CountryBlueprint = {
  readonly seedKey: string;
  readonly placeSeedKey: string;
  readonly title: string;
  readonly description: string;
  readonly continentSeedKey: string;
  readonly continentPlaceSeedKey: string;
  readonly anchor: ParentSpatialAnchor & { readonly metersPerUnit: number };
  readonly terrainMaterial: UnifiedCanvasMaterial;
  readonly polygon: readonly (readonly [number, number])[];
  readonly sortOrder: number;
};

const COUNTRY_BLUEPRINTS: readonly CountryBlueprint[] = [
  {
    seedKey: 'dornhain.map.country.westmark',
    placeSeedKey: 'country.westmark',
    title: 'Nordreich',
    description: 'Land Nordreich auf dem Kontinent Westmark (Bottom-Up aus Dornhain, Felswacht, Silberfurt abgeleitet).',
    continentSeedKey: 'dornhain.map.continent.westmark',
    continentPlaceSeedKey: 'continent.westmark',
    anchor: ANCHOR_NORDREICH,
    terrainMaterial: 'gras',
    polygon: [
      [170, 210],
      [480, 160],
      [810, 220],
      [840, 520],
      [760, 790],
      [440, 820],
      [180, 720],
      [150, 440],
    ],
    sortOrder: 5,
  },
  {
    seedKey: 'dornhain.map.country.suedmark',
    placeSeedKey: 'country.suedmark',
    title: 'Südmark',
    description: 'Südliches Küsten- und Moorland auf Westmark (Bottom-Up aus Weidenhafen & Moorbrück abgeleitet).',
    continentSeedKey: 'dornhain.map.continent.westmark',
    continentPlaceSeedKey: 'continent.westmark',
    anchor: ANCHOR_SUEDMARK,
    terrainMaterial: 'erde',
    polygon: [
      [180, 240],
      [520, 190],
      [820, 260],
      [850, 560],
      [740, 810],
      [380, 830],
      [170, 680],
    ],
    sortOrder: 65,
  },
  {
    seedKey: 'dornhain.map.country.sonnenkueste',
    placeSeedKey: 'country.sonnenkueste',
    title: 'Sonnenküste',
    description: 'Fruchtbares Küstenland im Westen Ostmarks (Bottom-Up aus Aurelia, Salzklippe & Kornfeld abgeleitet).',
    continentSeedKey: 'dornhain.map.continent.ostmark',
    continentPlaceSeedKey: 'continent.ostmark',
    anchor: ANCHOR_SONNENKUESTE,
    terrainMaterial: 'sand',
    polygon: [
      [160, 220],
      [500, 170],
      [820, 250],
      [840, 580],
      [720, 830],
      [360, 820],
      [150, 610],
    ],
    sortOrder: 85,
  },
  {
    seedKey: 'dornhain.map.country.eisengrat',
    placeSeedKey: 'country.eisengrat',
    title: 'Eisengrat',
    description: 'Hochgebirgsreich im Osten Ostmarks (Bottom-Up aus Schmiedental & Sturmpass abgeleitet).',
    continentSeedKey: 'dornhain.map.continent.ostmark',
    continentPlaceSeedKey: 'continent.ostmark',
    anchor: ANCHOR_EISENGRAT,
    terrainMaterial: 'stein',
    polygon: [
      [190, 210],
      [540, 160],
      [830, 240],
      [860, 560],
      [750, 810],
      [410, 820],
      [180, 640],
    ],
    sortOrder: 115,
  },
];

type ContinentBlueprint = {
  readonly seedKey: string;
  readonly placeSeedKey: string;
  readonly title: string;
  readonly description: string;
  readonly anchor: ParentSpatialAnchor & { readonly metersPerUnit: number };
  readonly worldRoomId: string;
  readonly worldRiverId: string;
  readonly sortOrder: number;
};

export {
  type PlaceBlueprint,
  PLACE_BLUEPRINTS,
  buildStandardPlaceCanvas,
  type CountryBlueprint,
  COUNTRY_BLUEPRINTS,
  type ContinentBlueprint,
};
