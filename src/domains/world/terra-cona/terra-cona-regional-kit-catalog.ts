/**
 * terra-cona-regional-kit-catalog — 20 procedural CC0-1.0 Blender 5.0.1 regional
 * building modules (5 regional families × 4), zero Meshy credits, zero external deps.
 * Location: src/domains/world/terra-cona/terra-cona-regional-kit-catalog.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / circular imports.
 */

export const TERRA_CONA_REGIONAL_KIT_ROOT = '/assets/atlas/regional-kit' as const;

type RegionalKitStyleGroup =
  | 'europa'
  | 'mittelmeer'
  | 'japan'
  | 'steppe'
  | 'latam'
  | 'afrika'
  | 'orkland';

type RegionalKitArchetype =
  | 'tavern'
  | 'smithy'
  | 'temple_cathedral'
  | 'townhouse'
  | 'canal_house'
  | 'warehouse'
  | 'market_hall'
  | 'palace_civic'
  | 'fortress_gate'
  | 'cottage'
  | 'tower'
  | 'manor'
  | 'academy_guild'
  | 'harbor_infra';

type RegionalKitRoofStyle =
  | 'gable'
  | 'hip'
  | 'dome'
  | 'spire'
  | 'flat_terrace'
  | 'pagoda'
  | 'thatch_felt'
  | 'stepped'
  | 'open_infra';

type RegionalKitMetaEntry = {
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: RegionalKitArchetype;
  readonly roofStyle: RegionalKitRoofStyle;
  readonly defaultBasement: boolean;
};

export type RegionalKitAssetEntry = {
  readonly id: string;
  readonly pack: 'regional-kit-cc0';
  readonly role: 'fabric';
  readonly styleGroup: RegionalKitStyleGroup;
  readonly labelDe: string;
  readonly thumbnailUrl: string;
  readonly gameUrl: string;
  readonly lod1Url: string;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: RegionalKitArchetype;
  readonly roofStyle: RegionalKitRoofStyle;
  readonly defaultBasement: boolean;
};

type Spec = readonly [
  id: string,
  styleGroup: RegionalKitStyleGroup,
  labelDe: string,
  widthM: number,
  depthM: number,
  heightM: number,
  archetype: RegionalKitArchetype,
  roofStyle: RegionalKitRoofStyle,
  defaultBasement: boolean,
];

/**
 * Physical dimensions (`widthM`/`depthM`/`heightM`) represent primary wall-core footprints
 * and main ridge heights for interior floorplan generation; overhanging eaves, verandas,
 * awnings, and chimneys extend slightly beyond the core box.
 */
const SPECS: readonly Spec[] = [
  // Family 1: Amsterdam/Berlin canals & blockrand
  ['rk-euro-canal-gable', 'europa', 'Grachten-Treppengiebelhaus (Backstein)', 7.4, 11.6, 14.2, 'canal_house', 'gable', true],
  ['rk-euro-berlin-corner', 'europa', 'Blockrand-Eckhaus (Kalkstein & Eckerker)', 13.0, 12.6, 15.7, 'townhouse', 'hip', true],
  ['rk-euro-berlin-block', 'europa', 'Blockrand-Reihenhaus (Mansarddach)', 13.8, 10.0, 13.5, 'townhouse', 'hip', true],
  ['rk-euro-harbor-warehouse', 'europa', 'Speicher-Lagerhaus (Dunkelbackstein)', 11.4, 14.2, 16.0, 'warehouse', 'gable', true],
  // Family 2: Fachwerk & Alpine/Nordic timber
  ['rk-fachwerk-townhouse', 'europa', 'Fachwerk-Bürgerhaus (Überkragend)', 8.4, 10.2, 13.2, 'townhouse', 'gable', true],
  ['rk-fachwerk-corner-tavern', 'europa', 'Fachwerk-Ecktaverne (Schieferdach)', 11.2, 10.6, 12.8, 'tavern', 'hip', true],
  ['rk-alpine-gable-chalet', 'europa', 'Alpen-Holzchalet (Balkon & Schindeln)', 10.6, 12.0, 10.7, 'cottage', 'gable', true],
  ['rk-nordic-timber-hall', 'europa', 'Nordische Holzhalle (Torfdach)', 9.2, 14.4, 9.8, 'manor', 'gable', false],
  // Family 3: Mediterranean & Elven pointed-arch
  ['rk-med-terracotta-villa', 'mittelmeer', 'Mittelmeer-Terrakottavilla (Loggia)', 11.4, 10.6, 10.1, 'manor', 'hip', true],
  ['rk-med-colonnade-corner', 'mittelmeer', 'Arkaden-Eckhaus (Ocker & Terrakotta)', 12.2, 11.8, 12.3, 'townhouse', 'hip', true],
  ['rk-elven-spire-house', 'europa', 'Elfen-Spitzbogenhaus (Elfenbein-Turm)', 8.4, 9.6, 18.2, 'tower', 'spire', true],
  ['rk-elven-garden-villa', 'europa', 'Elfen-Gartenvilla (Säulenveranda)', 12.6, 9.8, 10.8, 'manor', 'hip', true],
  // Family 4: Desert/Adobe & Tropical/Colonial
  ['rk-desert-courtyard-house', 'afrika', 'Wüsten-Innenhofhaus (Lehm & Zinnen)', 13.0, 12.4, 7.0, 'manor', 'flat_terrace', false],
  ['rk-desert-windtower-row', 'afrika', 'Windturm-Reihenhaus (Badgir-Ocker)', 10.6, 11.4, 12.1, 'townhouse', 'flat_terrace', true],
  ['rk-desert-bazaar-hall', 'afrika', 'Basar-Kuppelhalle (Sonnensegel)', 15.0, 11.2, 8.4, 'market_hall', 'dome', false],
  ['rk-colonial-balcony-house', 'latam', 'Kolonial-Balkonhaus (Ocker & Veranda)', 11.6, 10.0, 10.9, 'townhouse', 'hip', false],
  // Family 5: Japan-Machiya, Steppe-Izba & Ork-Basalt
  ['rk-jp-machiya-row', 'japan', 'Machiya-Holzlattenhaus (Kirizuma)', 7.4, 12.6, 9.2, 'townhouse', 'gable', false],
  ['rk-jp-machiya-corner', 'japan', 'Machiya-Eckgeschäft (Laterne)', 10.6, 10.6, 10.1, 'tavern', 'hip', false],
  ['rk-steppe-izba-block', 'steppe', 'Steppen-Blockhaus Izba (Ziegelsockel)', 9.8, 11.4, 9.8, 'cottage', 'gable', true],
  ['rk-ork-basalt-longhouse', 'orkland', 'Ork-Basaltlanghaus (Eisen & Glut)', 10.6, 13.8, 12.6, 'townhouse', 'gable', true],
];

export const TERRA_CONA_REGIONAL_KIT_META: Readonly<Record<string, RegionalKitMetaEntry>> =
  Object.fromEntries(
    SPECS.map(([id, , , widthM, depthM, heightM, archetype, roofStyle, defaultBasement]) => [
      id,
      { widthM, depthM, heightM, archetype, roofStyle, defaultBasement },
    ]),
  );

export const TERRA_CONA_REGIONAL_KIT_ASSETS: readonly RegionalKitAssetEntry[] = SPECS.map(
  ([id, styleGroup, labelDe, widthM, depthM, heightM, archetype, roofStyle, defaultBasement]) => ({
    id,
    pack: 'regional-kit-cc0',
    role: 'fabric',
    styleGroup,
    labelDe,
    thumbnailUrl: `${TERRA_CONA_REGIONAL_KIT_ROOT}/thumbs/${id}.webp`,
    gameUrl: `${TERRA_CONA_REGIONAL_KIT_ROOT}/game/${id}.glb`,
    lod1Url: `${TERRA_CONA_REGIONAL_KIT_ROOT}/lod1/${id}.glb`,
    widthM,
    depthM,
    heightM,
    archetype,
    roofStyle,
    defaultBasement,
  }),
);
