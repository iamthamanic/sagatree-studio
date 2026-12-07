/**
 * atlas-prefab-core — #1312 Parametric Prefab Catalog, Variants & Instance Contracts.
 * Location: src/domains/world/atlas/atlas-prefab-core.ts
 *
 * Pure domain — no React, no Three.js, no Host/DB SDKs.
 * Stores stable versioned prefab definitions (`ATLAS_PREFAB_CATALOG`), search/filter
 * helpers, strict parse/serialize validation for `UnifiedCanvasObject.prefab`, and
 * deterministic parameter resolution for Three.js & 2D projections.
 */

import type {
  UnifiedCanvasObject,
  UnifiedCanvasStampType,
} from './unified-canvas-doc';

export const ATLAS_PREFAB_CATALOG_VERSION = 1 as const;

export type AtlasPrefabCategory =
  | 'gebaeude'
  | 'mauern'
  | 'natur'
  | 'steine'
  | 'moebel'
  | 'dungeon';

export type AtlasPrefabRoofStyle = 'red' | 'slate' | 'thatch';

export type AtlasPrefabMaterialStyle = 'timber' | 'stone' | 'moss' | 'dark-wood';

export type AtlasPrefabPreviewKind =
  | 'house'
  | 'tower'
  | 'wall'
  | 'gate'
  | 'tree'
  | 'pine'
  | 'rock'
  | 'pillar'
  | 'table'
  | 'chair'
  | 'barrel'
  | 'bed'
  | 'chest'
  | 'lamp'
  | 'rug'
  | 'stairs'
  | 'altar';

export type AtlasPrefabOverrides = {
  readonly heightScale?: number;
  readonly widthScale?: number;
  readonly roofStyle?: AtlasPrefabRoofStyle;
  readonly materialStyle?: AtlasPrefabMaterialStyle;
  readonly stories?: number;
};

export type AtlasPrefabInstanceRef = {
  readonly prefabId: string;
  readonly prefabVersion: number;
  readonly variantId?: string;
  readonly seed: number;
  readonly overrides?: AtlasPrefabOverrides;
};

export type AtlasPrefabVariant = {
  readonly id: string;
  readonly labelDe: string;
  readonly overrides: AtlasPrefabOverrides;
  readonly previewAccentHex: string;
};

export type AtlasPrefabBudget = {
  readonly liteTris: number;
  readonly balancedTris: number;
  readonly highTris: number;
};

export type AtlasPrefabDefinition = {
  readonly id: string;
  readonly version: number;
  readonly category: AtlasPrefabCategory;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly tags: readonly string[];
  readonly baseStamp: UnifiedCanvasStampType;
  readonly defaultSize: number;
  readonly defaultHeight?: number;
  readonly defaultSeed: number;
  readonly defaultRoofStyle: AtlasPrefabRoofStyle;
  readonly defaultMaterialStyle: AtlasPrefabMaterialStyle;
  readonly previewKind: AtlasPrefabPreviewKind;
  readonly previewPrimaryHex: string;
  readonly previewAccentHex: string;
  readonly variants: readonly AtlasPrefabVariant[];
  readonly budget: AtlasPrefabBudget;
};

export type AtlasPrefabResolvedParams = {
  readonly def: AtlasPrefabDefinition;
  readonly variant: AtlasPrefabVariant | null;
  readonly seed: number;
  readonly heightScale: number;
  readonly widthScale: number;
  readonly roofStyle: AtlasPrefabRoofStyle;
  readonly materialStyle: AtlasPrefabMaterialStyle;
  readonly stories: number;
};

export const ATLAS_PREFAB_CATEGORIES: readonly {
  readonly id: AtlasPrefabCategory;
  readonly labelDe: string;
}[] = [
  { id: 'gebaeude', labelDe: 'Gebäude' },
  { id: 'mauern', labelDe: 'Mauern & Tore' },
  { id: 'natur', labelDe: 'Natur & Bäume' },
  { id: 'steine', labelDe: 'Steine & Felsen' },
  { id: 'moebel', labelDe: 'Möbel & Requisiten' },
  { id: 'dungeon', labelDe: 'Dungeon-Bauteile' },
];

const VALID_ROOF_STYLES = new Set<AtlasPrefabRoofStyle>(['red', 'slate', 'thatch']);
const VALID_MATERIAL_STYLES = new Set<AtlasPrefabMaterialStyle>([
  'timber',
  'stone',
  'moss',
  'dark-wood',
]);

export const ATLAS_PREFAB_CATALOG: readonly AtlasPrefabDefinition[] = [
  // ── Gebäude ─────────────────────────────────────────────────────────────────
  {
    id: 'house-fachwerk',
    version: 1,
    category: 'gebaeude',
    labelDe: 'Fachwerkhaus',
    descriptionDe: 'Klassisches Dornhainer Wohnhaus mit Putzfassade, Balkenwerk und Giebeldach.',
    tags: ['haus', 'dorf', 'fachwerk', 'wohnhaus', 'siedlung'],
    baseStamp: 'haus',
    defaultSize: 0.72,
    defaultHeight: 1.0,
    defaultSeed: 4101,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'timber',
    previewKind: 'house',
    previewPrimaryHex: '#e6d7bd',
    previewAccentHex: '#b44835',
    variants: [
      {
        id: 'rot-giebel',
        labelDe: 'Ziegeldach (Standard)',
        overrides: { roofStyle: 'red', materialStyle: 'timber', stories: 1, widthScale: 1, heightScale: 1 },
        previewAccentHex: '#b44835',
      },
      {
        id: 'schiefer-hoch',
        labelDe: 'Zweistöckig Schiefer',
        overrides: { roofStyle: 'slate', materialStyle: 'timber', stories: 2, heightScale: 1.25 },
        previewAccentHex: '#4b5b6b',
      },
      {
        id: 'reet-bauernhaus',
        labelDe: 'Reetdach Langhaus',
        overrides: { roofStyle: 'thatch', materialStyle: 'timber', widthScale: 1.25, heightScale: 0.9 },
        previewAccentHex: '#a3894c',
      },
    ],
    budget: { liteTris: 34, balancedTris: 78, highTris: 146 },
  },
  {
    id: 'house-tavern',
    version: 1,
    category: 'gebaeude',
    labelDe: 'Gasthof & Taverne',
    descriptionDe: 'Breiter zweistöckiger Gasthof mit Anbau, Laterne und Rauchfang.',
    tags: ['taverne', 'wirtshaus', 'gasthaus', 'haus', 'herberge'],
    baseStamp: 'haus',
    defaultSize: 0.92,
    defaultHeight: 1.15,
    defaultSeed: 4102,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'timber',
    previewKind: 'house',
    previewPrimaryHex: '#dec8a6',
    previewAccentHex: '#506072',
    variants: [
      {
        id: 'fluestern',
        labelDe: 'Schiefer-Gasthof',
        overrides: { roofStyle: 'slate', materialStyle: 'timber', stories: 2, widthScale: 1.22, heightScale: 1.15 },
        previewAccentHex: '#506072',
      },
      {
        id: 'klinker',
        labelDe: 'Rote Schänke',
        overrides: { roofStyle: 'red', materialStyle: 'stone', stories: 2, widthScale: 1.18, heightScale: 1.1 },
        previewAccentHex: '#b44835',
      },
    ],
    budget: { liteTris: 44, balancedTris: 96, highTris: 174 },
  },
  {
    id: 'house-smithy',
    version: 1,
    category: 'gebaeude',
    labelDe: 'Dorfschmiede',
    descriptionDe: 'Werkstatt aus Bruchstein mit Vordach, Esse und breitem Schornstein.',
    tags: ['schmiede', 'werkstatt', 'handwerk', 'haus', 'ofen'],
    baseStamp: 'haus',
    defaultSize: 0.78,
    defaultHeight: 0.95,
    defaultSeed: 4103,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'house',
    previewPrimaryHex: '#9aa3ad',
    previewAccentHex: '#d97706',
    variants: [
      {
        id: 'stein-esse',
        labelDe: 'Bruchstein-Esse',
        overrides: { roofStyle: 'slate', materialStyle: 'stone', widthScale: 1.12, heightScale: 0.95 },
        previewAccentHex: '#d97706',
      },
      {
        id: 'kupfer-werk',
        labelDe: 'Fachwerk-Schmiede',
        overrides: { roofStyle: 'red', materialStyle: 'timber', widthScale: 1.05, heightScale: 1.0 },
        previewAccentHex: '#b44835',
      },
    ],
    budget: { liteTris: 36, balancedTris: 84, highTris: 150 },
  },
  {
    id: 'tower-watch',
    version: 1,
    category: 'gebaeude',
    labelDe: 'Wachturm',
    descriptionDe: 'Steinerner Rundturm mit Zinnenkranz, Wehrgang und Spitzhelm.',
    tags: ['turm', 'wache', 'burg', 'befestigung', 'spähturm'],
    baseStamp: 'turm',
    defaultSize: 0.6,
    defaultHeight: 1.05,
    defaultSeed: 4104,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'tower',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#475569',
    variants: [
      {
        id: 'spitzhelm',
        labelDe: 'Schiefer-Spitzhelm',
        overrides: { roofStyle: 'slate', materialStyle: 'stone', heightScale: 1.05, stories: 2 },
        previewAccentHex: '#475569',
      },
      {
        id: 'ziegel-turm',
        labelDe: 'Ziegel-Wehrspitze',
        overrides: { roofStyle: 'red', materialStyle: 'stone', heightScale: 1.15, stories: 2 },
        previewAccentHex: '#b44835',
      },
      {
        id: 'moos-ruine',
        labelDe: 'Bemooster Grenzturm',
        overrides: { roofStyle: 'slate', materialStyle: 'moss', heightScale: 0.85, stories: 1 },
        previewAccentHex: '#5c7c48',
      },
    ],
    budget: { liteTris: 40, balancedTris: 74, highTris: 120 },
  },

  // ── Mauern & Tore ───────────────────────────────────────────────────────────
  {
    id: 'wall-stone-segment',
    version: 1,
    category: 'mauern',
    labelDe: 'Steinmauer-Segment',
    descriptionDe: 'Befestigtes Mauerstück mit Zinnen, Sockel und Wehrgang.',
    tags: ['mauer', 'wall', 'steinmauer', 'burgmauer', 'zinnen', 'schutz'],
    baseStamp: 'fels',
    defaultSize: 0.82,
    defaultHeight: 1.0,
    defaultSeed: 4201,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'wall',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#64748b',
    variants: [
      {
        id: 'wehr-zinnen',
        labelDe: 'Wehrmauer mit Zinnen',
        overrides: { materialStyle: 'stone', widthScale: 1.35, heightScale: 1.0 },
        previewAccentHex: '#64748b',
      },
      {
        id: 'niedrig-brust',
        labelDe: 'Niedrige Hofmauer',
        overrides: { materialStyle: 'stone', widthScale: 1.45, heightScale: 0.6 },
        previewAccentHex: '#788492',
      },
      {
        id: 'moos-wall',
        labelDe: 'Alte Ruinenmauer',
        overrides: { materialStyle: 'moss', widthScale: 1.3, heightScale: 0.85 },
        previewAccentHex: '#5c7c48',
      },
    ],
    budget: { liteTris: 12, balancedTris: 48, highTris: 88 },
  },
  {
    id: 'wall-timber-palisade',
    version: 1,
    category: 'mauern',
    labelDe: 'Holzpalisade',
    descriptionDe: 'Angespitzte Eichenpfähle mit Querriegeln für Lager und Dörfer.',
    tags: ['palisade', 'holz', 'zaun', 'mauer', 'lager'],
    baseStamp: 'baum',
    defaultSize: 0.78,
    defaultHeight: 0.95,
    defaultSeed: 4202,
    defaultRoofStyle: 'thatch',
    defaultMaterialStyle: 'timber',
    previewKind: 'wall',
    previewPrimaryHex: '#8d6442',
    previewAccentHex: '#5c3c24',
    variants: [
      {
        id: 'eiche-spitz',
        labelDe: 'Spitzpfahl-Reihe',
        overrides: { materialStyle: 'timber', widthScale: 1.3, heightScale: 0.95 },
        previewAccentHex: '#5c3c24',
      },
      {
        id: 'dunkel-bollwerk',
        labelDe: 'Hohes Bollwerk',
        overrides: { materialStyle: 'dark-wood', widthScale: 1.25, heightScale: 1.25 },
        previewAccentHex: '#3f2818',
      },
    ],
    budget: { liteTris: 20, balancedTris: 60, highTris: 96 },
  },
  {
    id: 'wall-city-gate',
    version: 1,
    category: 'mauern',
    labelDe: 'Stadttor & Torbogen',
    descriptionDe: 'Doppeltürmiger Torbogen mit Durchfahrt und hölzernem Fallgatter.',
    tags: ['tor', 'stadttor', 'torbogen', 'mauer', 'eingang'],
    baseStamp: 'turm',
    defaultSize: 0.88,
    defaultHeight: 1.0,
    defaultSeed: 4203,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'gate',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#b44835',
    variants: [
      {
        id: 'bogen-schiefer',
        labelDe: 'Stein-Torbogen',
        overrides: { roofStyle: 'slate', materialStyle: 'stone', widthScale: 1.35, heightScale: 1.0 },
        previewAccentHex: '#475569',
      },
      {
        id: 'torhaus-ziegel',
        labelDe: 'Ziegel-Torhaus',
        overrides: { roofStyle: 'red', materialStyle: 'timber', widthScale: 1.35, heightScale: 1.12 },
        previewAccentHex: '#b44835',
      },
    ],
    budget: { liteTris: 36, balancedTris: 84, highTris: 132 },
  },

  // ── Natur & Bäume ───────────────────────────────────────────────────────────
  {
    id: 'tree-oak',
    version: 1,
    category: 'natur',
    labelDe: 'Alte Eiche',
    descriptionDe: 'Ausladende Laubbaum-Krone mit knorrigem Stamm für Wälder & Plätze.',
    tags: ['baum', 'eiche', 'wald', 'natur', 'laubbaum'],
    baseStamp: 'baum',
    defaultSize: 0.72,
    defaultSeed: 4301,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'moss',
    previewKind: 'tree',
    previewPrimaryHex: '#3d7244',
    previewAccentHex: '#5b3f2b',
    variants: [
      {
        id: 'sommer-krone',
        labelDe: 'Sattes Sommerlaub',
        overrides: { materialStyle: 'moss', heightScale: 1.0, widthScale: 1.0 },
        previewAccentHex: '#4c8652',
      },
      {
        id: 'jahrhundert',
        labelDe: 'Mächtige Alteiche',
        overrides: { materialStyle: 'moss', heightScale: 1.25, widthScale: 1.3 },
        previewAccentHex: '#2f5b35',
      },
    ],
    budget: { liteTris: 32, balancedTris: 68, highTris: 120 },
  },
  {
    id: 'tree-pine',
    version: 1,
    category: 'natur',
    labelDe: 'Nordische Tanne',
    descriptionDe: 'Gestufter Nadelbaum mit dichtem Nadelwerk für Gebirge & Nordwald.',
    tags: ['tanne', 'fichte', 'baum', 'nadelwald', 'berg'],
    baseStamp: 'tanne',
    defaultSize: 0.68,
    defaultSeed: 4302,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'moss',
    previewKind: 'pine',
    previewPrimaryHex: '#27533b',
    previewAccentHex: '#493120',
    variants: [
      {
        id: 'hochland',
        labelDe: 'Schlanke Bergtanne',
        overrides: { heightScale: 1.2, widthScale: 0.9 },
        previewAccentHex: '#27533b',
      },
      {
        id: 'urwald',
        labelDe: 'Breite Wald-Fichte',
        overrides: { heightScale: 1.0, widthScale: 1.2 },
        previewAccentHex: '#1e422e',
      },
    ],
    budget: { liteTris: 28, balancedTris: 54, highTris: 96 },
  },
  {
    id: 'tree-birch',
    version: 1,
    category: 'natur',
    labelDe: 'Silberbirke',
    descriptionDe: 'Schlanker Laubbaum mit heller Birkenrinde und lichter Krone.',
    tags: ['birke', 'baum', 'hain', 'natur', 'laubbaum'],
    baseStamp: 'baum',
    defaultSize: 0.62,
    defaultSeed: 4303,
    defaultRoofStyle: 'thatch',
    defaultMaterialStyle: 'timber',
    previewKind: 'tree',
    previewPrimaryHex: '#6ea35a',
    previewAccentHex: '#e2e8f0',
    variants: [
      {
        id: 'lichter-hain',
        labelDe: 'Einzelbirke',
        overrides: { materialStyle: 'timber', heightScale: 1.05, widthScale: 0.88 },
        previewAccentHex: '#cbd5e1',
      },
      {
        id: 'zwilling',
        labelDe: 'Doppelkrone',
        overrides: { materialStyle: 'timber', heightScale: 1.12, widthScale: 1.15 },
        previewAccentHex: '#86efac',
      },
    ],
    budget: { liteTris: 30, balancedTris: 62, highTris: 108 },
  },

  // ── Steine & Felsen ─────────────────────────────────────────────────────────
  {
    id: 'rock-boulder',
    version: 1,
    category: 'steine',
    labelDe: 'Moos-Findling',
    descriptionDe: 'Geschichteter Granitblock mit optionaler Mooshaube und Beifelsen.',
    tags: ['fels', 'stein', 'findling', 'geröll', 'natur'],
    baseStamp: 'fels',
    defaultSize: 0.72,
    defaultSeed: 4401,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'moss',
    previewKind: 'rock',
    previewPrimaryHex: '#7d8590',
    previewAccentHex: '#5c7c48',
    variants: [
      {
        id: 'moos-granit',
        labelDe: 'Bemooster Findling',
        overrides: { materialStyle: 'moss', widthScale: 1.15, heightScale: 0.85 },
        previewAccentHex: '#5c7c48',
      },
      {
        id: 'schroff-spitz',
        labelDe: 'Schroffer Felssporn',
        overrides: { materialStyle: 'stone', widthScale: 0.95, heightScale: 1.35 },
        previewAccentHex: '#94a3b8',
      },
    ],
    budget: { liteTris: 20, balancedTris: 46, highTris: 84 },
  },
  {
    id: 'rock-standing-stone',
    version: 1,
    category: 'steine',
    labelDe: 'Runenstein & Menhir',
    descriptionDe: 'Aufrechter Steinkreis-Monolith mit Sockel und goldenem Runenband.',
    tags: ['menhir', 'runenstein', 'obelisk', 'monolith', 'stein'],
    baseStamp: 'fels',
    defaultSize: 0.65,
    defaultSeed: 4402,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'pillar',
    previewPrimaryHex: '#64748b',
    previewAccentHex: '#eab308',
    variants: [
      {
        id: 'gold-rune',
        labelDe: 'Sonnenrune (Gold)',
        overrides: { materialStyle: 'stone', heightScale: 1.25, widthScale: 0.85 },
        previewAccentHex: '#eab308',
      },
      {
        id: 'uralt-moos',
        labelDe: 'Verwitterter Monolith',
        overrides: { materialStyle: 'moss', heightScale: 1.05, widthScale: 1.0 },
        previewAccentHex: '#65a30d',
      },
    ],
    budget: { liteTris: 18, balancedTris: 42, highTris: 72 },
  },
  {
    id: 'rock-ruin-arch',
    version: 1,
    category: 'steine',
    labelDe: 'Ruinenpfeiler',
    descriptionDe: 'Geborstene antike Steinsäulen mit Querträger und Trümmerfuß.',
    tags: ['ruine', 'pfeiler', 'tempel', 'stein', 'antik'],
    baseStamp: 'fels',
    defaultSize: 0.78,
    defaultSeed: 4403,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'pillar',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#5c7c48',
    variants: [
      {
        id: 'gebrochen',
        labelDe: 'Gebrochenes Joch',
        overrides: { materialStyle: 'stone', widthScale: 1.2, heightScale: 1.0 },
        previewAccentHex: '#64748b',
      },
      {
        id: 'ueberwuchert',
        labelDe: 'Überwucherte Säule',
        overrides: { materialStyle: 'moss', widthScale: 1.15, heightScale: 1.1 },
        previewAccentHex: '#65a30d',
      },
    ],
    budget: { liteTris: 24, balancedTris: 56, highTris: 92 },
  },

  // ── Möbel & Requisiten ──────────────────────────────────────────────────────
  {
    id: 'furniture-trestle-table',
    version: 1,
    category: 'moebel',
    labelDe: 'Tavernentisch',
    descriptionDe: 'Schwerer Eichen-Bocktisch mit Kerzenleuchter, Tellern und Humpen.',
    tags: ['tisch', 'möbel', 'taverne', 'holz', 'tafel'],
    baseStamp: 'tisch',
    defaultSize: 0.48,
    defaultSeed: 4501,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'timber',
    previewKind: 'table',
    previewPrimaryHex: '#a36b3c',
    previewAccentHex: '#f59e0b',
    variants: [
      {
        id: 'tafel-kerze',
        labelDe: 'Mit Kerze & Humpen',
        overrides: { materialStyle: 'timber', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#f59e0b',
      },
      {
        id: 'langtafel',
        labelDe: 'Lange Festtafel',
        overrides: { materialStyle: 'dark-wood', widthScale: 1.5, heightScale: 1.0 },
        previewAccentHex: '#d97706',
      },
    ],
    budget: { liteTris: 48, balancedTris: 84, highTris: 136 },
  },
  {
    id: 'furniture-chair',
    version: 1,
    category: 'moebel',
    labelDe: 'Lehnstuhl',
    descriptionDe: 'Gedrechselter Holzstuhl mit hoher Rückenlehne und Querstreben.',
    tags: ['stuhl', 'sitz', 'möbel', 'holz', 'taverne'],
    baseStamp: 'stuhl',
    defaultSize: 0.42,
    defaultSeed: 4502,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'timber',
    previewKind: 'chair',
    previewPrimaryHex: '#8d5b34',
    previewAccentHex: '#5c3c24',
    variants: [
      {
        id: 'eiche-einfach',
        labelDe: 'Schankstuhl',
        overrides: { materialStyle: 'timber', heightScale: 1.0 },
        previewAccentHex: '#8d5b34',
      },
      {
        id: 'hochlehne',
        labelDe: 'Thronlehne',
        overrides: { materialStyle: 'dark-wood', heightScale: 1.25 },
        previewAccentHex: '#b45309',
      },
    ],
    budget: { liteTris: 36, balancedTris: 60, highTris: 72 },
  },
  {
    id: 'furniture-barrels',
    version: 1,
    category: 'moebel',
    labelDe: 'Fassgruppe',
    descriptionDe: 'Eisenbereiftes Bierfass mit Zapfhahn und kleinem Beistellfässchen.',
    tags: ['fass', 'fässer', 'bier', 'lager', 'möbel', 'taverne'],
    baseStamp: 'fass',
    defaultSize: 0.44,
    defaultSeed: 4503,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'timber',
    previewKind: 'barrel',
    previewPrimaryHex: '#925e35',
    previewAccentHex: '#475569',
    variants: [
      {
        id: 'zapffass',
        labelDe: 'Bierfass + Fässchen',
        overrides: { materialStyle: 'timber', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#f59e0b',
      },
      {
        id: 'doppel-fass',
        labelDe: 'Dunkles Lagerfass',
        overrides: { materialStyle: 'dark-wood', widthScale: 1.18, heightScale: 1.15 },
        previewAccentHex: '#64748b',
      },
    ],
    budget: { liteTris: 40, balancedTris: 76, highTris: 112 },
  },
  {
    id: 'furniture-bed',
    version: 1,
    category: 'moebel',
    labelDe: 'Holzbett',
    descriptionDe: 'Gezimmertes Bettgestell mit roter Decke, Kopfteil und Kissen.',
    tags: ['bett', 'schlaf', 'herberge', 'möbel', 'zimmer'],
    baseStamp: 'bett',
    defaultSize: 0.54,
    defaultSeed: 4504,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'dark-wood',
    previewKind: 'bed',
    previewPrimaryHex: '#5c3c24',
    previewAccentHex: '#b91c1c',
    variants: [
      {
        id: 'kammerzelt',
        labelDe: 'Einzelbett Purpur',
        overrides: { materialStyle: 'dark-wood', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#b91c1c',
      },
      {
        id: 'doppelbett',
        labelDe: 'Breites Herrenbett',
        overrides: { materialStyle: 'timber', widthScale: 1.35, heightScale: 1.08 },
        previewAccentHex: '#991b1b',
      },
    ],
    budget: { liteTris: 32, balancedTris: 48, highTris: 64 },
  },
  {
    id: 'furniture-chest',
    version: 1,
    category: 'moebel',
    labelDe: 'Schatztruhe',
    descriptionDe: 'Beschlagene Holztruhe mit gewölbtem Deckel und Messingschloss.',
    tags: ['truhe', 'kiste', 'schatz', 'beute', 'möbel'],
    baseStamp: 'kiste',
    defaultSize: 0.42,
    defaultSeed: 4505,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'dark-wood',
    previewKind: 'chest',
    previewPrimaryHex: '#6b4226',
    previewAccentHex: '#eab308',
    variants: [
      {
        id: 'messing',
        labelDe: 'Schatztruhe (Gold)',
        overrides: { materialStyle: 'dark-wood', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#eab308',
      },
      {
        id: 'reisekiste',
        labelDe: 'Reisekiste (Eisen)',
        overrides: { materialStyle: 'timber', widthScale: 1.15, heightScale: 0.9 },
        previewAccentHex: '#64748b',
      },
    ],
    budget: { liteTris: 20, balancedTris: 44, highTris: 72 },
  },
  {
    id: 'furniture-carpet',
    version: 1,
    category: 'moebel',
    labelDe: 'Prunkteppich',
    descriptionDe: 'Gewebter Saalteppich mit Goldborte für Tavernen und Thronsäle.',
    tags: ['teppich', 'boden', 'saal', 'möbel', 'dekoration'],
    baseStamp: 'teppich',
    defaultSize: 0.65,
    defaultSeed: 4506,
    defaultRoofStyle: 'red',
    defaultMaterialStyle: 'dark-wood',
    previewKind: 'rug',
    previewPrimaryHex: '#991b1b',
    previewAccentHex: '#eab308',
    variants: [
      {
        id: 'purpur-borte',
        labelDe: 'Purpur mit Goldsaum',
        overrides: { widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#eab308',
      },
      {
        id: 'laeufer',
        labelDe: 'Langer Saalläufer',
        overrides: { widthScale: 1.65, heightScale: 1.0 },
        previewAccentHex: '#f59e0b',
      },
    ],
    budget: { liteTris: 12, balancedTris: 24, highTris: 36 },
  },

  // ── Dungeon-Bauteile ────────────────────────────────────────────────────────
  {
    id: 'dungeon-torch',
    version: 1,
    category: 'dungeon',
    labelDe: 'Fackelsäule',
    descriptionDe: 'Eisenschale auf Steinständer mit leuchtender Flamme und Lichtkegel.',
    tags: ['fackel', 'licht', 'lampe', 'feuer', 'dungeon'],
    baseStamp: 'lampe',
    defaultSize: 0.45,
    defaultSeed: 4601,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'lamp',
    previewPrimaryHex: '#475569',
    previewAccentHex: '#f97316',
    variants: [
      {
        id: 'kohlebecken',
        labelDe: 'Flammenschale',
        overrides: { materialStyle: 'stone', heightScale: 1.0 },
        previewAccentHex: '#f97316',
      },
      {
        id: 'hochleuchter',
        labelDe: 'Hoher Kandelaber',
        overrides: { materialStyle: 'dark-wood', heightScale: 1.35 },
        previewAccentHex: '#f59e0b',
      },
    ],
    budget: { liteTris: 20, balancedTris: 38, highTris: 56 },
  },
  {
    id: 'dungeon-pillar',
    version: 1,
    category: 'dungeon',
    labelDe: 'Steinsäule',
    descriptionDe: 'Tragende Gewölbesäule mit Basis, Schaft und Kapitell.',
    tags: ['säule', 'pfeiler', 'krypta', 'gewölbe', 'dungeon'],
    baseStamp: 'fels',
    defaultSize: 0.52,
    defaultSeed: 4602,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'pillar',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#475569',
    variants: [
      {
        id: 'granit-rund',
        labelDe: 'Krypta-Rundsäule',
        overrides: { materialStyle: 'stone', heightScale: 1.0, widthScale: 1.0 },
        previewAccentHex: '#475569',
      },
      {
        id: 'monolith-massiv',
        labelDe: 'Massive Hallenstütze',
        overrides: { materialStyle: 'stone', heightScale: 1.3, widthScale: 1.25 },
        previewAccentHex: '#64748b',
      },
    ],
    budget: { liteTris: 24, balancedTris: 44, highTris: 68 },
  },
  {
    id: 'dungeon-altar',
    version: 1,
    category: 'dungeon',
    labelDe: 'Krypta-Altar',
    descriptionDe: 'Stufenpodest mit behauenem Steintisch und geweihter Opferschale.',
    tags: ['altar', 'schrein', 'krypta', 'tempel', 'dungeon'],
    baseStamp: 'tisch',
    defaultSize: 0.58,
    defaultSeed: 4603,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'altar',
    previewPrimaryHex: '#64748b',
    previewAccentHex: '#f59e0b',
    variants: [
      {
        id: 'flammen-altar',
        labelDe: 'Altar mit Feuerschale',
        overrides: { materialStyle: 'stone', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#f59e0b',
      },
      {
        id: 'moos-schrein',
        labelDe: 'Vergessener Schrein',
        overrides: { materialStyle: 'moss', widthScale: 1.15, heightScale: 0.9 },
        previewAccentHex: '#65a30d',
      },
    ],
    budget: { liteTris: 28, balancedTris: 58, highTris: 96 },
  },
  {
    id: 'dungeon-stairs',
    version: 1,
    category: 'dungeon',
    labelDe: 'Steintreppe',
    descriptionDe: 'Achtstufiger Treppenaufgang mit Wangen für Stockwerke und Keller.',
    tags: ['treppe', 'stufen', 'aufgang', 'keller', 'dungeon'],
    baseStamp: 'treppe',
    defaultSize: 0.85,
    defaultSeed: 4604,
    defaultRoofStyle: 'slate',
    defaultMaterialStyle: 'stone',
    previewKind: 'stairs',
    previewPrimaryHex: '#94a3b8',
    previewAccentHex: '#5c3c24',
    variants: [
      {
        id: 'stein-stufen',
        labelDe: 'Steinstufen (Krypta)',
        overrides: { materialStyle: 'stone', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#64748b',
      },
      {
        id: 'eichen-treppe',
        labelDe: 'Eichentreppe (Haus)',
        overrides: { materialStyle: 'timber', widthScale: 1.0, heightScale: 1.0 },
        previewAccentHex: '#8d5b34',
      },
    ],
    budget: { liteTris: 48, balancedTris: 120, highTris: 140 },
  },
];

const BY_ID = new Map<string, AtlasPrefabDefinition>(
  ATLAS_PREFAB_CATALOG.map((def) => [def.id, def] as const),
);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clampScale(v: number): number {
  return Math.round(Math.min(2.5, Math.max(0.4, v)) * 1000) / 1000;
}

export function getAtlasPrefabById(id: string | null | undefined): AtlasPrefabDefinition | null {
  if (!id) return null;
  return BY_ID.get(id) ?? null;
}

export function searchAtlasPrefabs(
  query: string,
  category: AtlasPrefabCategory | 'all' = 'all',
): readonly AtlasPrefabDefinition[] {
  const q = query.trim().toLowerCase();
  return ATLAS_PREFAB_CATALOG.filter((def) => {
    if (category !== 'all' && def.category !== category) return false;
    if (!q) return true;
    if (def.labelDe.toLowerCase().includes(q)) return true;
    if (def.descriptionDe.toLowerCase().includes(q)) return true;
    if (def.id.toLowerCase().includes(q)) return true;
    if (def.tags.some((t) => t.toLowerCase().includes(q))) return true;
    return def.variants.some((v) => v.labelDe.toLowerCase().includes(q));
  });
}

export function parseAtlasPrefabOverrides(raw: unknown): AtlasPrefabOverrides | undefined {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: {
    heightScale?: number;
    widthScale?: number;
    roofStyle?: AtlasPrefabRoofStyle;
    materialStyle?: AtlasPrefabMaterialStyle;
    stories?: number;
  } = {};

  if (o.heightScale !== undefined) {
    if (!isFiniteNum(o.heightScale) || o.heightScale < 0.4 || o.heightScale > 2.5) return undefined;
    out.heightScale = Math.round(o.heightScale * 1000) / 1000;
  }
  if (o.widthScale !== undefined) {
    if (!isFiniteNum(o.widthScale) || o.widthScale < 0.4 || o.widthScale > 2.5) return undefined;
    out.widthScale = Math.round(o.widthScale * 1000) / 1000;
  }
  if (o.roofStyle !== undefined) {
    if (typeof o.roofStyle !== 'string' || !VALID_ROOF_STYLES.has(o.roofStyle as AtlasPrefabRoofStyle)) {
      return undefined;
    }
    out.roofStyle = o.roofStyle as AtlasPrefabRoofStyle;
  }
  if (o.materialStyle !== undefined) {
    if (
      typeof o.materialStyle !== 'string' ||
      !VALID_MATERIAL_STYLES.has(o.materialStyle as AtlasPrefabMaterialStyle)
    ) {
      return undefined;
    }
    out.materialStyle = o.materialStyle as AtlasPrefabMaterialStyle;
  }
  if (o.stories !== undefined) {
    if (!isFiniteNum(o.stories) || !Number.isInteger(o.stories) || o.stories < 1 || o.stories > 3) {
      return undefined;
    }
    out.stories = o.stories;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export type AtlasPrefabFootprintShape = 'rect' | 'circle' | 'pillar' | 'triangle' | 'stairs' | 'gate';

export interface AtlasPrefabFootprint2d {
  readonly width: number;
  readonly depth: number;
  readonly shape: AtlasPrefabFootprintShape;
}

export function resolveAtlasPrefabFootprint2d(
  ref: AtlasPrefabInstanceRef,
  size: number,
): AtlasPrefabFootprint2d | null {
  const resolved = resolveAtlasPrefabInstanceParams(ref);
  if (!resolved) return null;
  const u = Math.min(40, Math.max(0.01, size || resolved.def.defaultSize || 1));
  const wScale = resolved.widthScale;
  const stampBoost = u < 0.55 ? 1.35 : 1;

  switch (resolved.def.previewKind) {
    case 'house':
      return { width: 82 * u * stampBoost * wScale, depth: 62 * u * stampBoost, shape: 'rect' };
    case 'tower': {
      const bw = 44 * u * stampBoost * wScale;
      return { width: bw, depth: bw, shape: 'circle' };
    }
    case 'wall':
      return { width: 96 * u * wScale, depth: 18 * u, shape: 'rect' };
    case 'gate':
      return { width: 104 * u * wScale, depth: 25 * u * wScale, shape: 'gate' };
    case 'tree':
    case 'pine': {
      const bw = 60 * u * wScale;
      return { width: bw, depth: bw, shape: 'circle' };
    }
    case 'rock': {
      const bw = 48 * u * wScale;
      return { width: bw, depth: bw, shape: 'triangle' };
    }
    case 'pillar': {
      const bw = resolved.def.id === 'rock-ruin-arch' ? 42 * u * wScale : 32 * u * wScale;
      return { width: bw, depth: 32 * u * wScale, shape: 'pillar' };
    }
    case 'table':
      return { width: 86 * u * wScale, depth: 50 * u, shape: 'rect' };
    case 'chair':
      return { width: 42 * u * wScale, depth: 40 * u, shape: 'rect' };
    case 'barrel': {
      const bw = 48 * u * wScale;
      return { width: bw, depth: bw, shape: 'circle' };
    }
    case 'bed':
      return { width: 82 * u * wScale, depth: 62 * u, shape: 'rect' };
    case 'chest':
      return { width: 52 * u * wScale, depth: 34 * u, shape: 'rect' };
    case 'rug':
      return { width: 86 * u * wScale, depth: 54 * u, shape: 'rect' };
    case 'lamp': {
      const bw = 24 * u * wScale;
      return { width: bw, depth: bw, shape: 'circle' };
    }
    case 'stairs':
      return { width: 36 * u * wScale, depth: 68 * u, shape: 'stairs' };
    case 'altar':
      return { width: 84 * u * wScale, depth: 50 * u, shape: 'rect' };
  }
}

export function parseAtlasPrefabInstanceRef(raw: unknown): AtlasPrefabInstanceRef | undefined {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const prefabId = typeof r.prefabId === 'string' ? r.prefabId.trim() : '';
  if (prefabId.length === 0 || prefabId.length > 128) return undefined;
  if (!isFiniteNum(r.prefabVersion) || !Number.isInteger(r.prefabVersion) || r.prefabVersion < 1) {
    return undefined;
  }
  if (!isFiniteNum(r.seed) || !Number.isInteger(r.seed)) return undefined;
  const variantId =
    typeof r.variantId === 'string' && r.variantId.trim().length > 0
      ? r.variantId.trim()
      : undefined;
  if (variantId && variantId.length > 128) return undefined;

  let overrides: AtlasPrefabOverrides | undefined;
  if (r.overrides !== undefined) {
    if (r.overrides == null || typeof r.overrides !== 'object' || Array.isArray(r.overrides)) {
      return undefined;
    }
    const rawOverrides = r.overrides as Record<string, unknown>;
    const hasDefinedKeys = Object.values(rawOverrides).some((v) => v !== undefined);
    const parsedOverrides = parseAtlasPrefabOverrides(r.overrides);
    if (!parsedOverrides && hasDefinedKeys) {
      return undefined;
    }
    overrides = parsedOverrides;
  }

  return {
    prefabId,
    prefabVersion: r.prefabVersion,
    ...(variantId ? { variantId } : {}),
    seed: r.seed,
    ...(overrides ? { overrides } : {}),
  };
}

export function serializeAtlasPrefabInstanceRef(ref: AtlasPrefabInstanceRef): AtlasPrefabInstanceRef {
  const rawOv = ref.overrides;
  const normalizedOv: {
    heightScale?: number;
    widthScale?: number;
    roofStyle?: AtlasPrefabRoofStyle;
    materialStyle?: AtlasPrefabMaterialStyle;
    stories?: number;
  } = rawOv
    ? {
        ...(isFiniteNum(rawOv.heightScale) ? { heightScale: clampScale(rawOv.heightScale) } : {}),
        ...(isFiniteNum(rawOv.widthScale) ? { widthScale: clampScale(rawOv.widthScale) } : {}),
        ...(rawOv.roofStyle && VALID_ROOF_STYLES.has(rawOv.roofStyle)
          ? { roofStyle: rawOv.roofStyle }
          : {}),
        ...(rawOv.materialStyle && VALID_MATERIAL_STYLES.has(rawOv.materialStyle)
          ? { materialStyle: rawOv.materialStyle }
          : {}),
        ...(isFiniteNum(rawOv.stories)
          ? { stories: Math.max(1, Math.min(3, Math.round(rawOv.stories))) }
          : {}),
      }
    : {};

  return {
    prefabId: ref.prefabId,
    prefabVersion: Math.max(1, Math.round(ref.prefabVersion)),
    ...(ref.variantId ? { variantId: ref.variantId } : {}),
    seed: Math.round(ref.seed),
    ...(Object.keys(normalizedOv).length > 0 ? { overrides: normalizedOv } : {}),
  };
}

export function resolveAtlasPrefabInstanceParams(
  ref: AtlasPrefabInstanceRef,
): AtlasPrefabResolvedParams | null {
  const def = getAtlasPrefabById(ref.prefabId);
  if (!def) return null;
  const variant =
    (ref.variantId ? def.variants.find((v) => v.id === ref.variantId) : undefined) ??
    def.variants[0] ??
    null;
  const vo = variant?.overrides;
  const io = ref.overrides;
  return {
    def,
    variant,
    seed: Math.round(ref.seed),
    heightScale: clampScale(io?.heightScale ?? vo?.heightScale ?? 1),
    widthScale: clampScale(io?.widthScale ?? vo?.widthScale ?? 1),
    roofStyle: io?.roofStyle ?? vo?.roofStyle ?? def.defaultRoofStyle,
    materialStyle: io?.materialStyle ?? vo?.materialStyle ?? def.defaultMaterialStyle,
    stories: Math.max(1, Math.min(3, Math.round(io?.stories ?? vo?.stories ?? 1))),
  };
}

export function createAtlasPrefabObject(input: {
  readonly id: string;
  readonly prefabId: string;
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly size?: number;
  readonly angle?: number;
  readonly floorLevel?: number;
  readonly buildingId?: string;
  readonly variantId?: string;
  readonly seed?: number;
  readonly overrides?: AtlasPrefabOverrides;
  readonly secret?: boolean;
}): UnifiedCanvasObject | null {
  const def = getAtlasPrefabById(input.prefabId);
  if (!def) return null;
  if (!isFiniteNum(input.x) || !isFiniteNum(input.y)) return null;

  const chosenVariant =
    (input.variantId ? def.variants.find((v) => v.id === input.variantId) : undefined) ??
    def.variants[0];
  const seed = isFiniteNum(input.seed) ? Math.round(input.seed) : def.defaultSeed;
  let parsedOverrides: AtlasPrefabOverrides | undefined;
  if (input.overrides !== undefined) {
    const hasDefinedOv = Object.values(input.overrides as Record<string, unknown>).some(
      (v) => v !== undefined,
    );
    parsedOverrides = parseAtlasPrefabOverrides(input.overrides);
    if (hasDefinedOv && !parsedOverrides) return null;
  }

  const ref: AtlasPrefabInstanceRef = {
    prefabId: def.id,
    prefabVersion: def.version,
    ...(chosenVariant ? { variantId: chosenVariant.id } : {}),
    seed,
    ...(parsedOverrides ? { overrides: parsedOverrides } : {}),
  };

  return {
    id: input.id,
    type: def.baseStamp,
    x: input.x,
    y: input.y,
    ...(isFiniteNum(input.z) ? { z: input.z } : {}),
    size: isFiniteNum(input.size) && input.size > 0 ? input.size : def.defaultSize,
    angle: isFiniteNum(input.angle) ? input.angle : 0,
    ...(def.defaultHeight && def.defaultHeight > 0 ? { height: def.defaultHeight } : {}),
    ...(isFiniteNum(input.floorLevel) && Math.round(input.floorLevel) !== 0
      ? { floorLevel: Math.round(input.floorLevel) }
      : {}),
    ...(input.buildingId ? { buildingId: input.buildingId } : {}),
    ...(input.secret === true ? { secret: true } : {}),
    prefab: ref,
  };
}

export function atlasPrefabRefFingerprint(
  ref: AtlasPrefabInstanceRef | null | undefined,
): string {
  if (!ref) return '';
  const ov = ref.overrides;
  const ovStr = ov
    ? [
        ov.heightScale !== undefined ? `h=${ov.heightScale}` : '',
        ov.widthScale !== undefined ? `w=${ov.widthScale}` : '',
        ov.roofStyle ? `r=${ov.roofStyle}` : '',
        ov.materialStyle ? `m=${ov.materialStyle}` : '',
        ov.stories !== undefined ? `st=${ov.stories}` : '',
      ]
        .filter(Boolean)
        .join(',')
    : '';
  return `pf=${ref.prefabId}@v${ref.prefabVersion}:${ref.variantId ?? '-'}:${ref.seed}:${ovStr}`;
}
