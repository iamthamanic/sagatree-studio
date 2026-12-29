/**
 * terra-cona-canonical-world — Final Terra Cona realms, capitals, geography, and style packs.
 * Location: src/domains/world/terra-cona/terra-cona-canonical-world.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Canvas coordinates are 0…1000 on the product world rect, calibrated to the ★ pins
 * on `terra-cona-world-map-final-labeled.jpg` (same UV as the unlabeled v8 surface).
 */

import {
  getTerraConaAssetPhysicalMeta,
  type TerraConaBuildingArchetype,
  type TerraConaRoofStyle,
} from './terra-cona-asset-metadata';
import {
  TERRA_CONA_WORLD_SCALE,
  terraConaMapX,
  terraConaMapZ,
} from './terra-cona-hydrology';
import { TERRA_CONA_REGIONAL_KIT_ASSETS } from './terra-cona-regional-kit-catalog';

export const TERRA_CONA_BASEMAP_URL = '/terra-cona/terra-cona-world-map-v8-unlabeled.jpg' as const;
export const TERRA_CONA_WORLD_CENTER = Math.round(500 * TERRA_CONA_WORLD_SCALE);
const scCityR = (v: number): number => Math.round(v * 1.18 * 10) / 10;
export const TERRA_CONA_BASEMAP_FALLBACK_URL = '/terra-cona/terra-cona-basemap.png' as const;
export const TERRA_CONA_LABELED_MAP_URL = '/terra-cona/terra-cona-world-map-final-labeled.jpg' as const;
export const TERRA_CONA_GAME_GLB_ROOT = '/terra-cona/terra-cona-3d/game' as const;
export const TERRA_CONA_LOD1_GLB_ROOT = '/terra-cona/terra-cona-3d/lod1' as const;
export const TERRA_CONA_THUMBS_ROOT = '/terra-cona/terra-cona-thumbs' as const;

export type TerraConaGeoType = 'festland' | 'insel' | 'halbinsel' | 'halbinsel / fjord' | 'insel wie tasmanien';

export type TerraConaStylePackId =
  | 'euro-civic'
  | 'euro-canal'
  | 'mediterranean'
  | 'desert-gulf'
  | 'japan-harbor'
  | 'steppe-slavic'
  | 'latam-colonial'
  | 'west-africa'
  | 'orkland'
  | 'elven-paris'
  | 'nordic-lakes'
  | 'port-harbor';

export type TerraConaRealm = {
  readonly id: number;
  readonly name: string;
  readonly capital: string;
  readonly size: string;
  readonly geoType: string;
  readonly refCountry: string;
  readonly refCity: string;
  readonly biome: string;
  readonly peoples: string;
  readonly architecture: string;
  readonly secondaryTowns: string;
  readonly dungeonsPois: string;
  readonly hooks: string;
  readonly nature: string;
  readonly stylePack: TerraConaStylePackId;
  readonly styleNote: string;
  readonly capitalX: number;
  readonly capitalY: number;
  readonly realmX: number;
  readonly realmY: number;
  readonly cityRadiusWu: number;
  readonly landmarkIds: readonly string[];
  readonly fabricIds: readonly string[];
};

export type TerraConaGeographyKind = 'See' | 'Fluss' | 'Gebirge' | 'Vulkan / Gebirge' | 'Vulkan';

export type TerraConaGeographyFeature = {
  readonly id: string;
  readonly name: string;
  readonly kind: TerraConaGeographyKind;
  readonly region: string;
  readonly description: string;
  readonly x: number;
  readonly y: number;
};

export type TerraConaAssetStyleGroup =
  | 'europa'
  | 'mittelmeer'
  | 'japan'
  | 'steppe'
  | 'latam'
  | 'afrika'
  | 'orkland';

export type TerraConaAssetDef = {
  readonly id: string;
  readonly pack: string;
  readonly role: 'fabric' | 'landmark' | 'infra';
  readonly styleGroup: TerraConaAssetStyleGroup;
  readonly labelDe: string;
  readonly thumbnailUrl: string;
  readonly gameUrl: string;
  readonly lod1Url: string;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: TerraConaBuildingArchetype;
  readonly roofStyle: TerraConaRoofStyle;
  readonly defaultBasement: boolean;
};

function asset(
  pack: string,
  id: string,
  role: TerraConaAssetDef['role'],
  styleGroup: TerraConaAssetStyleGroup,
  labelDe: string,
): TerraConaAssetDef {
  const meta = getTerraConaAssetPhysicalMeta(id);
  return {
    id,
    pack,
    role,
    styleGroup,
    labelDe,
    thumbnailUrl: `${TERRA_CONA_THUMBS_ROOT}/${id}.webp`,
    gameUrl: `${TERRA_CONA_GAME_GLB_ROOT}/${pack}/${id}.glb`,
    lod1Url: `${TERRA_CONA_LOD1_GLB_ROOT}/${pack}/${id}.glb`,
    widthM: meta.widthM,
    depthM: meta.depthM,
    heightM: meta.heightM,
    archetype: meta.archetype,
    roofStyle: meta.roofStyle,
    defaultBasement: meta.defaultBasement,
  };
}

/** All 74 unique modular assets (54 Meshopt Meshy + 20 procedural CC0-1.0 Blender regional kit). */
export const TERRA_CONA_ASSET_CATALOG: readonly TerraConaAssetDef[] = [
  asset('wave-1', 'desert-windtower-house-v1', 'fabric', 'afrika', 'Windturm-Kaufmannshaus (Wüste)'),
  asset('wave-1', 'euro-canal-brick-v1', 'fabric', 'europa', 'Grachten-Kontor (Roter Backstein)'),
  asset('wave-1', 'euro-canal-brick-v2', 'fabric', 'europa', 'Speicherstadt-Giebelhaus (Dunkel)'),
  asset('wave-1', 'euro-cathedral-dome-v1', 'landmark', 'europa', 'Kuppelkathedrale (Klassizistisch)'),
  asset('wave-1', 'euro-cathedral-gothic-v1', 'landmark', 'europa', 'Gotische Kathedrale (Doppelturm)'),
  asset('wave-1', 'euro-karree-corner-90', 'fabric', 'europa', 'Gründerzeit-Eckhaus (90°-Ecke)'),
  asset('wave-1', 'euro-karree-corner-chamfer', 'fabric', 'europa', 'Eixample-Eckblock (Abgeschrägt)'),
  asset('wave-1', 'euro-karree-haussmann-v1', 'fabric', 'europa', 'Haussmann-Stadthaus (Kalkstein)'),
  asset('wave-1', 'euro-karree-straight-v1', 'fabric', 'europa', 'Gründerzeit-Altbau (Sandstein)'),
  asset('wave-1', 'euro-karree-straight-v2', 'fabric', 'europa', 'Altbau-Bürgerhaus (Balkone)'),
  asset('wave-1', 'euro-rathaus-bavaria-v1', 'landmark', 'europa', 'Historisches Rathaus (Arkaden)'),
  asset('wave-1', 'euro-triumph-gate-v1', 'landmark', 'europa', 'Triumphbogen-Stadttor (Säulen)'),
  asset('wave-1', 'infra-city-bridge-arch', 'infra', 'europa', 'Dreibogen-Steinbrücke (Fluss)'),
  asset('wave-1', 'infra-quay-wall-stone', 'infra', 'europa', 'Kaimauer-Segment (Werkstein)'),
  asset('wave-1', 'medit-amphitheater-v1', 'landmark', 'mittelmeer', 'Römisches Amphitheater (Arena)'),
  asset('wave-1', 'medit-aqueduct-segment', 'infra', 'mittelmeer', 'Zweigeschoss-Aquädukt (Bögen)'),
  asset('wave-2a-japan-steppe', 'p2-jp-castle-keep', 'landmark', 'japan', 'Burg-Bergfried Tenshu (4 Stufen)'),
  asset('wave-2a-japan-steppe', 'p2-jp-harbor-pier', 'infra', 'japan', 'Holz-Hafensteg (Laternen)'),
  asset('wave-2a-japan-steppe', 'p2-jp-machiya-corner', 'fabric', 'japan', 'Machiya-Eckhaus (Shoji-Fenster)'),
  asset('wave-2a-japan-steppe', 'p2-jp-machiya-narrow', 'fabric', 'japan', 'Machiya-Reihenhaus (Holzgitter)'),
  asset('wave-2a-japan-steppe', 'p2-jp-pagoda-tall', 'landmark', 'japan', 'Fünfstöckige Pagode (Zinnober)'),
  asset('wave-2a-japan-steppe', 'p2-jp-teahouse-courtyard', 'fabric', 'japan', 'Teehaus-Gasthof (Innenhof)'),
  asset('wave-2a-japan-steppe', 'p2-jp-torii-grand', 'landmark', 'japan', 'Großes Torii-Schreintor'),
  asset('wave-2a-japan-steppe', 'p3-st-boyar-manor', 'fabric', 'steppe', 'Bojaren-Herrenhaus (Buntgiebel)'),
  asset('wave-2a-japan-steppe', 'p3-st-caravan-pavilion', 'fabric', 'steppe', 'Karawanen-Basarpavillon (Zelt)'),
  asset('wave-2a-japan-steppe', 'p3-st-citadel-domes', 'landmark', 'steppe', 'Zwiebelturm-Zitadelle (Kreml)'),
  asset('wave-2a-japan-steppe', 'p3-st-fortress-gate', 'landmark', 'steppe', 'Kreml-Festungstor (Backstein)'),
  asset('wave-2a-japan-steppe', 'p3-st-izba-small', 'fabric', 'steppe', 'Kleines Blockhaus Izba (Holz)'),
  asset('wave-2a-japan-steppe', 'p3-st-izba-two-story', 'fabric', 'steppe', 'Zweistöckige Kaufmanns-Izba'),
  asset('wave-2a-japan-steppe', 'p3-st-steppe-yurt-grand', 'fabric', 'steppe', 'Große Häuptlings-Jurte (Filz)'),
  asset('wave-2b-latam-tropics', 'p4-la-colonial-house-ochre', 'fabric', 'latam', 'Kolonialhaus (Ocker-Stuck)'),
  asset('wave-2b-latam-tropics', 'p4-la-colonial-house-teal', 'fabric', 'latam', 'Kolonial-Eckhaus (Türkis)'),
  asset('wave-2b-latam-tropics', 'p4-la-colonial-house-terracotta', 'fabric', 'latam', 'Barock-Kolonialhaus (Terrakotta)'),
  asset('wave-2b-latam-tropics', 'p4-la-hill-citadel', 'landmark', 'latam', 'Anden-Höhenzitadelle (Bastion)'),
  asset('wave-2b-latam-tropics', 'p4-la-hillside-house-a', 'fabric', 'latam', 'Hanghaus Pfirsich (Terrasse)'),
  asset('wave-2b-latam-tropics', 'p4-la-hillside-house-b', 'fabric', 'latam', 'Hangresidenz Veranda (Doppelt)'),
  asset('wave-2b-latam-tropics', 'p4-la-lagoon-causeway', 'infra', 'latam', 'Lagunen-Dammbrücke (Sandstein)'),
  asset('wave-2b-latam-tropics', 'p4-la-plaza-church', 'landmark', 'latam', 'Kolonial-Kapelle (Glockengiebel)'),
  asset('wave-2b-latam-tropics', 'p4-la-stepped-pyramid', 'landmark', 'latam', 'Sonnen-Stufenpyramide (5 Stufen)'),
  asset('wave-2b-latam-tropics', 'p5-af-adobe-palace', 'landmark', 'afrika', 'Sahel-Lehmpalast (Adobe)'),
  asset('wave-2b-latam-tropics', 'p5-af-compound-wide', 'fabric', 'afrika', 'Handels-Gehöft (L-Form, Lehm)'),
  asset('wave-2b-latam-tropics', 'p5-af-market-terrace', 'fabric', 'afrika', 'Markt-Terrasse (Sonnensegel)'),
  asset('wave-2b-latam-tropics', 'p5-af-tower-house-a', 'fabric', 'afrika', 'Lehmturmhaus (Schlank, Ocker)'),
  asset('wave-2b-latam-tropics', 'p5-af-tower-house-b', 'fabric', 'afrika', 'Hofhaus (Dachterrasse & Tuch)'),
  asset('wave-2b-latam-tropics', 'p5-af-tropical-pier', 'infra', 'afrika', 'Tropen-Hafenpier (Marktdach)'),
  asset('wave-2c-orkland-landmarks', 'p7-lm-dornell-gate', 'landmark', 'europa', 'Dorneller Tor (Neoklassisch)'),
  asset('wave-2c-orkland-landmarks', 'p7-lm-elven-spire', 'landmark', 'europa', 'Elfen-Palastturm (Elfenbein)'),
  asset('wave-2c-orkland-landmarks', 'p7-lm-gaudi-cathedral', 'landmark', 'mittelmeer', 'Mosaik-Kathedrale (Katalanisch)'),
  asset('wave-2c-orkland-landmarks', 'p7-lm-marble-duomo', 'landmark', 'europa', 'Marmor-Dom (Fialen-Gotik)'),
  asset('wave-2c-orkland-landmarks', 'p7-lm-portabell-harbor-crane', 'landmark', 'mittelmeer', 'Hafenkran-Turm (Portabell)'),
  asset('wave-2c-orkland-landmarks', 'p7-ork-basalt-citadel', 'landmark', 'orkland', 'Ork-Basaltzitadelle (Eisenspitzen)'),
  asset('wave-2c-orkland-landmarks', 'p7-ork-foundry-forge', 'landmark', 'orkland', 'Vulkaneisen-Schmiede (Esse)'),
  asset('wave-2c-orkland-landmarks', 'p7-ork-spiked-gate', 'landmark', 'orkland', 'Stachel-Festungstor (Palisade)'),
  asset('wave-2c-orkland-landmarks', 'p7-ork-warhall-grand', 'landmark', 'orkland', 'Große Kriegshalle (Basalt & Holz)'),
  ...TERRA_CONA_REGIONAL_KIT_ASSETS,
];

export const TERRA_CONA_ASSET_BY_ID: ReadonlyMap<string, TerraConaAssetDef> = new Map(
  TERRA_CONA_ASSET_CATALOG.map((entry) => [entry.id, entry]),
);

/**
 * Resolves a human-readable German label for any Terra Cona asset ID.
 * Returns the deduplicated catalog `labelDe` for known assets and a consistent
 * readable fallback (preserving `-vN` variant suffixes) for unknown IDs.
 */
export function resolveTerraConaAssetLabel(assetId: string): string {
  const trimmed = assetId.trim();
  if (!trimmed) return 'Unbekanntes Gebäude';
  const catalogMatch = TERRA_CONA_ASSET_BY_ID.get(trimmed);
  if (catalogMatch?.labelDe) return catalogMatch.labelDe;
  const formatted = trimmed
    .replace(/^p\d+-[a-z]+-/i, '')
    .split('-')
    .filter(Boolean)
    .map((part) => (/^v\d+$/i.test(part) ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1)))
    .join(' ');
  return formatted || 'Unbekanntes Gebäude';
}

const RAW_TERRA_CONA_REALMS: readonly TerraConaRealm[] = [
  {
    id: 1, name: 'Turia', capital: 'Al-Dakar', size: 'mittel', geoType: 'festland',
    refCountry: 'Saudi-Arabien', refCity: 'Dubai',
    biome: 'Heiße Sandwüste & Oasen, Dünenmeer, Küstenlagunen; trocken-heiß',
    peoples: 'Menschen der Wüstenemirate, Sandläufer-Nomaden, Dschinn-beschworene Kaufmannsgilden; Fraktion: Der Goldene Diwan',
    architecture: 'Glänzende Kuppeln, schlanke Türme, Wasser-Gärten; organisch gewachsene Basar-Gassen um den Emirpalast',
    secondaryTowns: 'Qamar (Oasenstadt), Sahil (Hafenstadt), Ras Turi (Karawanenposten)',
    dungeonsPois: 'Die Versunkene Karawanserei; Glasdünen von Ifrat; Wachtturm am Katamas',
    hooks: 'Wasserrechte am Katamas – Turia und Rhim streiten um Dämme.',
    nature: 'Der Katamas; Das Kulria Gebirge',
    stylePack: 'desert-gulf', styleNote: 'Wüsten- & Golf-Metropole',
    capitalX: 781.0, capitalY: 728.6, realmX: 800, realmY: 700, cityRadiusWu: 34,
    landmarkIds: ['p5-af-adobe-palace', 'p5-af-tropical-pier'],
    fabricIds: ['rk-desert-courtyard-house', 'rk-desert-windtower-row', 'rk-desert-bazaar-hall', 'desert-windtower-house-v1'],
  },
  {
    id: 2, name: 'Raudanor', capital: 'Nurgond', size: 'groß', geoType: 'festland',
    refCountry: 'Norwegen', refCity: 'München',
    biome: 'Raue Fjordküste, Nadelwälder, Hochalmen & Gletscher; kühl-gemäßigt',
    peoples: 'Nordmenschen der Theokratie, Bergzwerge im Alpalan, Runenpriester; Fraktion: Der Orden des Weißen Gipfels',
    architecture: 'Giebelhäuser, Kirchtürme, Bierhallen, Stein & Fachwerk; organisch um Domhügel',
    secondaryTowns: 'Hjelmvik (Fischerhafen), Graustein (Bergbausiedlung), Eisfurt (Grenzfestung), Tannmark (Holzfällerdorf)',
    dungeonsPois: 'Die Zwergenbinge Khaz-Alpal; Gletscherschrein der Sieben Glocken; Ruine Wolfshall',
    hooks: 'Ketzer-Runenmagier fliehen über das Alpalan nach Beonis.',
    nature: 'Das Alpalan Gebirge; Die Silvesse',
    stylePack: 'euro-civic', styleNote: 'Fjord- & Alpen-Metropole',
    capitalX: 243.9, capitalY: 173.5, realmX: 230, realmY: 150, cityRadiusWu: 38,
    landmarkIds: ['euro-rathaus-bavaria-v1', 'euro-cathedral-gothic-v1'],
    fabricIds: ['rk-nordic-timber-hall', 'rk-alpine-gable-chalet', 'rk-fachwerk-townhouse', 'euro-karree-straight-v1'],
  },
  {
    id: 3, name: 'Osmokan', capital: 'Shulkrag', size: 'groß', geoType: 'festland',
    refCountry: 'Mongolei', refCity: 'Moskau',
    biome: 'Weite Grassteppe, kalte Hochebenen, Jurtenlager; kontinental-kalt',
    peoples: 'Steppenreiter-Horden, Kentauren-Stämme, Adlerschamanen; Fraktion: Der Große Khanat-Rat',
    architecture: 'Zwiebeltürme, Kremlmauer, bunte Kuppeln, Jurten-Vorstädte; organisch radial',
    secondaryTowns: 'Ulantor (Pferdemarkt), Kharak (Grenzfestung am Astrom), Tengri-Ail (Jurtendorf), Bayan (Salzsiedlung)',
    dungeonsPois: 'Grabhügel der Ersten Khane; Adlerfelsen; Wachtfort am Astrom',
    hooks: 'Ork-Raubzüge aus Warnock über den Astrom.',
    nature: 'Der Astrom',
    stylePack: 'steppe-slavic', styleNote: 'Slawisch/Steppe — Shulkrag',
    capitalX: 839.5, capitalY: 572.7, realmX: 860, realmY: 560, cityRadiusWu: 38,
    landmarkIds: ['p3-st-citadel-domes', 'p3-st-fortress-gate'],
    fabricIds: ['rk-steppe-izba-block', 'p3-st-izba-two-story', 'p3-st-izba-small', 'p3-st-steppe-yurt-grand', 'p3-st-boyar-manor', 'p3-st-caravan-pavilion'],
  },
  {
    id: 4, name: 'Romika', capital: 'Uson', size: 'mittel bis groß', geoType: 'festland',
    refCountry: 'Portugal', refCity: 'Rom',
    biome: 'Sonnige Mittelmeerküste, Weinberge, Olivenhaine & Zypressen; warm-trocken',
    peoples: 'Menschen eines Fürstenstaats, Halblinge in den Weinbergen, Handelshäuser; Fraktion: Die Senatsfamilien von Uson',
    architecture: 'Sonniges Italien/Rom: Terrakotta-Dächer, Säulenforen, Aquädukte, Piazzas; organisch auf Hügeln',
    secondaryTowns: 'Portus Vecchio (Hafenstadt), Vinara (Weinbaudorf), Castel Romo (Grenzfestung)',
    dungeonsPois: 'Katakomben von Uson; Verfallenes Amphitheater der Gladiatoren; Leuchtturm-Ruine Pharos',
    hooks: 'Senatsintrige – ein Gift-Kult in den Katakomben.',
    nature: 'Küstengebiet & Buchten, sanfte Hügel',
    stylePack: 'mediterranean', styleNote: 'Uson = sonniges Italien/Rom',
    capitalX: 517.4, capitalY: 728.8, realmX: 515, realmY: 745, cityRadiusWu: 40,
    landmarkIds: ['medit-amphitheater-v1', 'euro-cathedral-dome-v1', 'p7-lm-marble-duomo', 'medit-aqueduct-segment'],
    fabricIds: ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1'],
  },
  {
    id: 5, name: 'Shadia', capital: 'Walhaven', size: 'groß', geoType: 'insel',
    refCountry: 'Madagaskar', refCity: 'Prag',
    biome: 'Große tropische Insel: Regenwald, Baobab-Savanne, rote Erde; heiß-feucht',
    peoples: 'Inselmenschen, Lemurenvolk, Schattenpriester; Fraktion: Die Schatten-Theokratie des Dunkelkamms',
    architecture: 'Türme, Steinbrücken, gotische Giebel, Walknochen-Bögen am Hafen; organisch am Hang',
    secondaryTowns: 'Walkap (Walfängerhafen), Baobra (Savannendorf), Nachtfels (Bergkloster), Rotsand (Handelsstadt)',
    dungeonsPois: 'Tempelgrotten im Dunkelkamm; Walfriedhof; Baobab-Orakel',
    hooks: 'Kult will den Dunkelkamm-Gott erwecken.',
    nature: 'Der Dunkelkamm',
    stylePack: 'euro-civic', styleNote: 'Tropische Insel-Gotik',
    capitalX: 107.2, capitalY: 781.1, realmX: 90, realmY: 760, cityRadiusWu: 34,
    landmarkIds: ['euro-cathedral-gothic-v1', 'infra-city-bridge-arch'],
    fabricIds: ['rk-euro-canal-gable', 'rk-euro-harbor-warehouse', 'rk-fachwerk-townhouse', 'rk-euro-berlin-corner', 'euro-canal-brick-v2'],
  },
  {
    id: 6, name: 'Leowin', capital: 'Chesterbury', size: 'mittel', geoType: 'insel',
    refCountry: 'Großbritannien', refCity: 'Canterbury',
    biome: 'Grüne Hügel, Hecken, Kreideklippen, Moore; mild-regnerisch',
    peoples: 'Menschen-Herzogtum, Halblinge, Feen der Moore; Fraktion: Die Ritter der Rose',
    architecture: 'Kathedrale, Fachwerk, Steinmauern; organisch um Burg',
    secondaryTowns: 'Dovermere (Hafenstadt), Ashby (Marktstadt), Fenwick (Moordorf)',
    dungeonsPois: 'Steinkreis von Avalyn; Spukabtei Blackmoor; Schmugglerhöhlen der Klippen',
    hooks: 'Feen fordern alten Pakt ein.',
    nature: 'Kreideklippen & Küstengebiet, Moorland',
    stylePack: 'euro-civic', styleNote: 'Insel-Kathedralenstadt',
    capitalX: 92.7, capitalY: 173.4, realmX: 80, realmY: 160, cityRadiusWu: 30,
    landmarkIds: ['euro-cathedral-gothic-v1', 'infra-quay-wall-stone'],
    fabricIds: ['rk-fachwerk-townhouse', 'rk-fachwerk-corner-tavern', 'euro-karree-corner-90', 'euro-karree-straight-v1'],
  },
  {
    id: 7, name: 'Damakul', capital: 'Qasab', size: 'groß', geoType: 'festland',
    refCountry: 'Libyen', refCity: 'Abu Dhabi',
    biome: 'Felswüste, Wadis, Gebirgsoasen; trocken',
    peoples: 'Wüstenmenschen-Königreich, Gnolle in den Wadis, Feuer-Tieflinge; Fraktion: Das Haus Al-Dardar',
    architecture: 'Weiße Kuppeln, Mosaik, Windtürme; organisch um Königsoase',
    secondaryTowns: 'Wadi Sur (Karawanenstadt), Kulra (Bergbausiedlung), Jalu (Oasendorf), Bir Astra (Quellfestung)',
    dungeonsPois: 'Astrom-Quellheiligtum; Die Sandgruben der Gnolle; Verbotene Nekropole von Kulria',
    hooks: 'Wer die Astrom-Quelle kontrolliert, beherrscht den Norden.',
    nature: 'Das Kulria Gebirge; Der Astrom; Der Katamas',
    stylePack: 'desert-gulf', styleNote: 'Wüstenküsten-Festung',
    capitalX: 683.4, capitalY: 580.8, realmX: 690, realmY: 585, cityRadiusWu: 34,
    landmarkIds: ['p5-af-adobe-palace'],
    fabricIds: ['rk-desert-courtyard-house', 'rk-desert-windtower-row', 'rk-desert-bazaar-hall', 'desert-windtower-house-v1'],
  },
  {
    id: 8, name: 'Elvion', capital: 'Palier', size: 'mittel', geoType: 'halbinsel / fjord',
    refCountry: 'Neuseeland', refCity: 'Paris',
    biome: 'Smaragdgrüne Hügel, nebelige Fjorde & Täler; mild-feucht',
    peoples: 'Hochelfen & Waldläufer, Baumhirten, wenige Menschen; Fraktion: Der Silberne Hain',
    architecture: 'Palier = Elfen Neuseeland/HdR + Paris: elegante Bögen, Brücken, Baumpaläste',
    secondaryTowns: 'Nebelfurt (Fjordhafen), Lindar (Waldläuferposten), Elvenmoor (Taldorf)',
    dungeonsPois: 'Der Ewige Hain; Ruine Amon Elva; Nebelfjord-Grotten',
    hooks: 'Schatten im Elvenach-Tal – der Hain welkt.',
    nature: 'Die Elvenach',
    stylePack: 'elven-paris', styleNote: 'Palier = Elfen Neuseeland/LotR + Paris',
    capitalX: 214.7, capitalY: 659.3, realmX: 200, realmY: 680, cityRadiusWu: 36,
    landmarkIds: ['p7-lm-elven-spire', 'euro-triumph-gate-v1', 'infra-city-bridge-arch'],
    fabricIds: ['rk-elven-spire-house', 'rk-elven-garden-villa', 'euro-karree-haussmann-v1'],
  },
  {
    id: 9, name: 'Beonis', capital: 'Portabell', size: 'mittel', geoType: 'festland',
    refCountry: 'Chile', refCity: 'Madrid',
    biome: 'Lange Küste, Gebirge, Weinbau & Hochwüste; vielfältig',
    peoples: 'Hafenmenschen der Diözese, Zwerge der Pässe, Kondor-Reiter; Fraktion: Die Bischofskurie & Hafengilde',
    architecture: 'Portabell = große Hafenstadt: Plazas, Kathedrale, Hafenviertel; organisch',
    secondaryTowns: 'Alpenpass (Grenzfestung), Valcondor (Bergdorf), Puerto Sal (Fischerdorf)',
    dungeonsPois: 'Kondornest-Gipfel; Versunkene Kapelle in der Bucht; Silbermine von Alpal',
    hooks: 'Piraten blockieren die Hafenbucht.',
    nature: 'Das Alpalan Gebirge',
    stylePack: 'port-harbor', styleNote: 'Portabell = große Hafenstadt',
    capitalX: 219.6, capitalY: 288.0, realmX: 200, realmY: 280, cityRadiusWu: 38,
    landmarkIds: ['p7-lm-portabell-harbor-crane', 'euro-cathedral-dome-v1', 'infra-quay-wall-stone', 'infra-city-bridge-arch'],
    fabricIds: ['rk-euro-harbor-warehouse', 'rk-euro-canal-gable', 'rk-euro-berlin-block', 'rk-euro-berlin-corner'],
  },
  {
    id: 10, name: 'Marosan', capital: 'Shima Bay', size: 'klein', geoType: 'insel',
    refCountry: 'Japan', refCity: 'Osaka',
    biome: 'Langgezogene Vulkaninsel: Kirschblüten, Bambus, heiße Quellen; gemäßigt',
    peoples: 'Inselmenschen-Samurai-Clans, Kitsune & Tengu; Fraktion: Das Shogunat der Bucht',
    architecture: 'Shima Bay = Japan-Hafen: Pagodenburg, Holzhäuser, Torii; organisch an der Bucht',
    secondaryTowns: 'Fusamura (Onsen-Dorf), Kawaminato (Hafenstadt)',
    dungeonsPois: 'Fusai-Kraterschrein; Tausend-Torii-Pfad; Geisterwald Aokami',
    hooks: 'Fusai erwacht, Kitsune warnen.',
    nature: 'Der Fusai Vulkan',
    stylePack: 'japan-harbor', styleNote: 'Shima Bay = Japan harbor',
    capitalX: 932.5, capitalY: 434.1, realmX: 930, realmY: 400, cityRadiusWu: 32,
    landmarkIds: ['p2-jp-castle-keep', 'p2-jp-pagoda-tall', 'p2-jp-torii-grand', 'p2-jp-harbor-pier'],
    fabricIds: ['rk-jp-machiya-row', 'rk-jp-machiya-corner', 'p2-jp-machiya-narrow', 'p2-jp-machiya-corner', 'p2-jp-teahouse-courtyard'],
  },
  {
    id: 11, name: 'Sinor', capital: 'Trapolis', size: 'groß', geoType: 'festland',
    refCountry: 'Finnland', refCity: 'Valencia',
    biome: 'Nordische Seen & Kiefernwälder, Birken, Polarlicht; kalt',
    peoples: 'Nordmenschen, Waldelfen-Grenzvolk, Bärvolk; Fraktion: Der Großherzogliche Seenrat',
    architecture: 'Trapolis = nordische Seen: helle Fassaden, Holzbauten, Seeuferpromenaden',
    secondaryTowns: 'Kuusi (Holzfällerdorf), Järvi (Fischerdorf), Saunamark (Handelsstadt), Revontul (Nordfestung)',
    dungeonsPois: 'Insel des Seegeistes; Bärenhöhlen; Ruine Elvenach-Quelle',
    hooks: 'Seegeist fordert Opfer.',
    nature: 'Die Sinobellen Seenplatte; Die Elvenach',
    stylePack: 'nordic-lakes', styleNote: 'Trapolis = Nordic lakes',
    capitalX: 363.1, capitalY: 437.2, realmX: 360, realmY: 452, cityRadiusWu: 34,
    landmarkIds: ['euro-rathaus-bavaria-v1', 'infra-quay-wall-stone', 'infra-city-bridge-arch'],
    fabricIds: ['rk-nordic-timber-hall', 'rk-alpine-gable-chalet', 'rk-fachwerk-townhouse', 'rk-euro-canal-gable'],
  },
  {
    id: 12, name: 'Porasiam', capital: 'Durgai', size: 'mittel', geoType: 'festland',
    refCountry: 'Polen', refCity: 'Bagdad',
    biome: 'Ebenen, Getreidefelder, Mischwälder an der Landenge; kontinental',
    peoples: 'Menschen-Königreich, Flügelhusaren-Ritter, Zwerge-Händler; Fraktion: Die Königliche Szlachta',
    architecture: 'Kuppelpaläste, Märkte, Mosaike an der Silvesse; organisch',
    secondaryTowns: 'Silvamünd (Hafenstadt), Grodno (Grenzfestung), Kornfeld (Bauerndorf)',
    dungeonsPois: 'Salzmine Wieliko; Brückenfort der Silvesse; Hexenwald',
    hooks: 'Zölle an der Landenge.',
    nature: 'Die Silvesse',
    stylePack: 'euro-civic', styleNote: 'Kluft- & Fluss-Metropole',
    capitalX: 385.5, capitalY: 320.7, realmX: 392, realmY: 315, cityRadiusWu: 32,
    landmarkIds: ['euro-cathedral-dome-v1', 'infra-city-bridge-arch', 'euro-rathaus-bavaria-v1'],
    fabricIds: ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'rk-euro-canal-gable', 'rk-fachwerk-townhouse'],
  },
  {
    id: 13, name: 'Rossa', capital: 'Adakan', size: 'mittel', geoType: 'halbinsel',
    refCountry: 'Türkei', refCity: 'Antalya',
    biome: 'Sonnige Halbinsel: Felsküsten, Pinien, Steppenplateau; mediterran',
    peoples: 'Menschen, Pferdevolk-Reiter, Minotauren-Söldner; Fraktion: Das Königshaus der Rosse',
    architecture: 'Altstadt, Basare, Hafenmauern; organisch',
    secondaryTowns: 'Kapadok (Höhlenstadt), Ölüdenz (Fischerdorf), Kalekap (Grenzfestung)',
    dungeonsPois: 'Labyrinth der Minotauren; Feenkamine; Versunkene Stadt',
    hooks: 'Minotauren-Labyrinth geöffnet.',
    nature: 'Küstengebiet & Buchten, Kalksinterterrassen',
    stylePack: 'mediterranean', styleNote: 'Klippen-Hafenmetropole',
    capitalX: 726.9, capitalY: 868.5, realmX: 740, realmY: 880, cityRadiusWu: 32,
    landmarkIds: ['euro-cathedral-dome-v1', 'infra-quay-wall-stone', 'euro-triumph-gate-v1'],
    fabricIds: ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1'],
  },
  {
    id: 14, name: 'Ledir', capital: 'Deburis', size: 'klein', geoType: 'festland',
    refCountry: 'Lettland', refCity: 'Sao Paulo',
    biome: 'Üppig grüne Wald- & Hügellandschaft, Flussauen; gemäßigt',
    peoples: 'Menschen-Republik, Halblinge, Druiden; Fraktion: Die Ratsrepublik',
    architecture: 'Dichte Stadt im Grünen, Märkte; organisch',
    secondaryTowns: 'Zinnfurt (Grenzfestung), Grünau (Dorf)',
    dungeonsPois: 'Druidenhain; Fort am Zinn; Waldruine',
    hooks: 'Ork-Druck aus Warnock über den Zinn.',
    nature: 'Der Zinn',
    stylePack: 'euro-civic', styleNote: 'Grüne Waldtal-Metropole',
    capitalX: 546.6, capitalY: 489.5, realmX: 540, realmY: 500, cityRadiusWu: 30,
    landmarkIds: ['euro-rathaus-bavaria-v1', 'infra-city-bridge-arch'],
    fabricIds: ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'rk-fachwerk-townhouse', 'rk-euro-canal-gable', 'euro-karree-straight-v2'],
  },
  {
    id: 15, name: 'Rhim', capital: 'Kuputh', size: 'mittel', geoType: 'festland',
    refCountry: 'Nigeria', refCity: 'Hamburg',
    biome: 'Savanne, Regenwaldränder, Flussdelta; tropisch',
    peoples: 'Menschen-Stadtstaaten, Löwenvolk, Trommel-Schamanen; Fraktion: Der Großherzogliche Hof',
    architecture: 'Speicherstadt, Kanäle, Backstein im Delta; organisch',
    secondaryTowns: 'Katamündung (Hafenstadt), Ogun (Bergbausiedlung), Savanah (Dorf)',
    dungeonsPois: 'Löwenthron-Ruine; Kulria-Minen; Deltaschrein',
    hooks: 'Wasserstreit mit Turia.',
    nature: 'Der Katamas; Das Kulria Gebirge',
    stylePack: 'west-africa', styleNote: 'Delta- & Savannenstadt',
    capitalX: 683.4, capitalY: 737.0, realmX: 676, realmY: 752, cityRadiusWu: 32,
    landmarkIds: ['p5-af-adobe-palace', 'p5-af-tropical-pier'],
    fabricIds: ['p5-af-compound-wide', 'p5-af-tower-house-a', 'p5-af-tower-house-b', 'p5-af-market-terrace', 'rk-desert-courtyard-house'],
  },
  {
    id: 16, name: 'Valyr', capital: 'Dornell', size: 'groß', geoType: 'festland',
    refCountry: 'Kanada', refCity: 'Berlin / Amsterdam',
    biome: 'Weite Wälder, Seen, Nordgebirge; kühl',
    peoples: 'Menschen-Fürstentum, Elchvolk, Zwerge im Nordgrat; Fraktion: Das Fürstenhaus Valyr',
    architecture: 'Dornell = Berlin + etwas Amsterdam: Grachten, Backstein, breite Boulevards; organisch am Edal See',
    secondaryTowns: 'Edalhafen (Seehafen), Nordwacht (Grenzfestung), Glastquell (Handelsstadt), Ahornfeld (Dorf)',
    dungeonsPois: 'Nordgrat-Zwergenhalle; Insel im Edal See; Ruine Vlonvhel',
    hooks: 'Ursprung der Flüsse – Glastard will Kontrolle.',
    nature: 'Der Edal See; Der Glastar; Die Silvesse; Der Nordgrat',
    stylePack: 'euro-canal', styleNote: 'Dornell = Berlin + kleiner Amsterdam-Anteil',
    capitalX: 421.7, capitalY: 152.3, realmX: 430, realmY: 140, cityRadiusWu: 42,
    landmarkIds: ['p7-lm-dornell-gate', 'euro-rathaus-bavaria-v1', 'infra-city-bridge-arch', 'infra-quay-wall-stone'],
    fabricIds: ['rk-euro-canal-gable', 'rk-euro-berlin-block', 'rk-euro-berlin-corner', 'euro-canal-brick-v1', 'euro-canal-brick-v2'],
  },
  {
    id: 17, name: 'Glastard', capital: 'Misani', size: 'groß', geoType: 'festland',
    refCountry: 'Frankreich', refCity: 'Mailand',
    biome: 'Dichte Wälder & Flussland, Weinberge; gemäßigt',
    peoples: 'Menschen-Kaiserreich, Waldelfen, Ritterorden; Fraktion: Das Glastardh-Kaiserhaus',
    architecture: 'Dom, Galerien, Paläste; organisch am Glastar',
    secondaryTowns: 'Glastarmund (Hafenstadt), Forêtine (Waldsiedlung), Mithwacht (Grenzfestung), Vignes (Weindorf)',
    dungeonsPois: 'Ruine Caras Mith; Waldschrein; Nordgrat-Pass',
    hooks: 'Imperiale Expansion gegen Valyr.',
    nature: 'Der Glastar; Der Nordgrat',
    stylePack: 'euro-civic', styleNote: 'Kaiserliche Dom-Metropole',
    capitalX: 561.3, capitalY: 107.8, realmX: 580, realmY: 100, cityRadiusWu: 38,
    landmarkIds: ['p7-lm-marble-duomo', 'euro-cathedral-gothic-v1', 'euro-triumph-gate-v1'],
    fabricIds: ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'rk-fachwerk-townhouse', 'euro-karree-haussmann-v1'],
  },
  {
    id: 18, name: 'Fontana', capital: 'Kapontano', size: 'mittel', geoType: 'festland',
    refCountry: 'USA', refCity: 'Mexico City',
    biome: 'Sumpf, Feuchtgebiet, Lagunen; schwül',
    peoples: 'Menschen-Theokratie, Echsenvolk, Sumpfhexen; Fraktion: Die Theokratie',
    architecture: 'Kapontano = Sumpf-/Lagunenbecken: Pfahl-/Kanalstadt, Pyramiden; organisch',
    secondaryTowns: 'Moraport (Lagunenhafen), Sumpfdorf, Tempelinsel',
    dungeonsPois: 'Versunkene Pyramide; Hexenhütte; Moraschrein',
    hooks: 'Echsenvolk-Aufstand.',
    nature: 'Der Mora See',
    stylePack: 'latam-colonial', styleNote: 'Kapontano = swamp/lagoon basin',
    capitalX: 390.4, capitalY: 598.1, realmX: 380, realmY: 610, cityRadiusWu: 34,
    landmarkIds: ['p4-la-stepped-pyramid', 'p4-la-plaza-church', 'p4-la-lagoon-causeway'],
    fabricIds: ['rk-colonial-balcony-house', 'p4-la-colonial-house-ochre', 'p4-la-colonial-house-terracotta', 'p4-la-colonial-house-teal', 'p4-la-hillside-house-a', 'p4-la-hillside-house-b'],
  },
  {
    id: 19, name: 'Warnock', capital: 'Biton Axa', size: 'mittel', geoType: 'festland',
    refCountry: 'Russland', refCity: 'Bratislava',
    biome: 'Karges vulkanisches Ork-Hochland/Steppe, Asche, schwarze Felsen',
    peoples: 'Orks & Kriegsclans, Goblins, Oger; Fraktion: Die Clans unter dem Kriegshäuptling',
    architecture: 'Biton Axa = Orkland-Festung: Palisaden, schwarze Steinwälle; organisch',
    secondaryTowns: 'Zinnklau (Grenzlager), Ascheforge (Schmiede), Krok (Clanlager)',
    dungeonsPois: 'Tomarak-Lavaschmiede; Schädelthron; Grenzlager am Astrom',
    hooks: 'Clans wollen über Astrom/Zinn expandieren.',
    nature: 'Tomarak Vulkangebirge; Der Astrom; Der Zinn',
    stylePack: 'orkland', styleNote: 'Biton Axa = Orkland fortress',
    capitalX: 605.6, capitalY: 402.6, realmX: 645, realmY: 388, cityRadiusWu: 34,
    landmarkIds: ['p7-ork-basalt-citadel', 'p7-ork-warhall-grand', 'p7-ork-spiked-gate', 'p7-ork-foundry-forge'],
    fabricIds: ['rk-ork-basalt-longhouse'],
  },
  {
    id: 20, name: 'Kostalan', capital: 'Fis', size: 'klein', geoType: 'insel',
    refCountry: 'Elfenbeinküste', refCity: 'Johannesburg',
    biome: 'Tropische Küsteninsel, Mangroven, Palmen',
    peoples: 'Inselmenschen, Meervolk, Fischer-Gilden; Fraktion: Das Fischerherzogtum',
    architecture: 'Fis = Westafrika: Hafen, bunte Häuser; organisch',
    secondaryTowns: 'Lagunendorf, Riffhafen',
    dungeonsPois: 'Unterwasser-Riff-Tempel; Leuchtturm',
    hooks: 'Meervolk-Konflikt.',
    nature: 'Küstengebiet, Mangroven',
    stylePack: 'west-africa', styleNote: 'Fis = West Africa',
    capitalX: 903.1, capitalY: 816.0, realmX: 900, realmY: 845, cityRadiusWu: 28,
    landmarkIds: ['p5-af-adobe-palace', 'p5-af-tropical-pier'],
    fabricIds: ['p5-af-tower-house-a', 'p5-af-tower-house-b', 'p5-af-market-terrace', 'rk-desert-courtyard-house', 'rk-desert-bazaar-hall'],
  },
  {
    id: 21, name: 'Terra Lutei', capital: 'Ad Burgum', size: 'klein', geoType: 'insel',
    refCountry: 'Brasilien', refCity: 'Bogota',
    biome: 'Dschungel-Insel, Wasserfälle, Regenwald',
    peoples: 'Menschen, Papageienvolk, Dschungelstämme; Fraktion: Das Fürstentum Lutei',
    architecture: 'Hanglage, Kolonialstil; organisch',
    secondaryTowns: 'Wasserfalldorf, Küstenhafen',
    dungeonsPois: 'Goldene Ruinenstadt; Wasserfallschrein',
    hooks: 'Schatzjäger plündern Ruinen.',
    nature: 'Insel-Hochland & Wasserfälle',
    stylePack: 'latam-colonial', styleNote: 'Dschungel-Hangstadt',
    capitalX: 68.1, capitalY: 442.0, realmX: 70, realmY: 430, cityRadiusWu: 28,
    landmarkIds: ['p4-la-hill-citadel', 'p4-la-plaza-church'],
    fabricIds: ['rk-colonial-balcony-house', 'p4-la-colonial-house-ochre', 'p4-la-colonial-house-terracotta', 'p4-la-colonial-house-teal', 'p4-la-hillside-house-a', 'p4-la-hillside-house-b'],
  },
  {
    id: 22, name: 'Nimfalas', capital: 'Lanthir', size: 'mittel', geoType: 'insel',
    refCountry: 'Niederlande', refCity: 'Wien',
    biome: 'Flache Insel, Polder, Deiche, Tulpen',
    peoples: 'Menschen, Nymphen der Deiche, Händlergilden; Fraktion: Das Herzogtum Nimfalas',
    architecture: 'Paläste, Kaffeehäuser, Ringstraße; organisch',
    secondaryTowns: 'Deichhafen (Hafenstadt), Windmühlendorf, Tulpenmark',
    dungeonsPois: 'Versunkener Polder; Nymphenquelle; Deichfort',
    hooks: 'Deichbruch-Sabotage.',
    nature: 'Ozean-Küste, Polder & Deiche',
    stylePack: 'euro-canal', styleNote: 'Polder- & Palaststadt',
    capitalX: 688.2, capitalY: 173.4, realmX: 700, realmY: 160, cityRadiusWu: 32,
    landmarkIds: ['euro-rathaus-bavaria-v1', 'infra-city-bridge-arch', 'infra-quay-wall-stone'],
    fabricIds: ['rk-euro-canal-gable', 'rk-euro-harbor-warehouse', 'rk-euro-berlin-block', 'rk-euro-berlin-corner', 'euro-canal-brick-v2'],
  },
  {
    id: 23, name: 'Servania', capital: 'Margheritano', size: 'mittel', geoType: 'halbinsel',
    refCountry: 'Sizilien', refCity: 'Barcelona',
    biome: 'Mediterrane Halbinsel, Zitronenhaine, Felsküsten',
    peoples: 'Menschen-Theokratie, Zentauren-Hirten, Mönchsorden; Fraktion: Die Servanische Kurie',
    architecture: 'Verspielte Fassaden, Basilika; organisch',
    secondaryTowns: 'Limonar (Dorf), Capo Serv (Hafen), Rocca (Festung)',
    dungeonsPois: 'Klosterkatakomben; Klippentempel; Piratengrotte',
    hooks: 'Kurie verfolgt Häretiker.',
    nature: 'Küstengebiet & Buchten, Felsklippen',
    stylePack: 'mediterranean', styleNote: 'Verspielte Basilika-Metropole',
    capitalX: 458.7, capitalY: 875.7, realmX: 465, realmY: 882, cityRadiusWu: 32,
    landmarkIds: ['p7-lm-gaudi-cathedral', 'euro-cathedral-dome-v1', 'infra-quay-wall-stone'],
    fabricIds: ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1', 'euro-karree-straight-v2'],
  },
];

export const TERRA_CONA_REALMS: readonly TerraConaRealm[] = RAW_TERRA_CONA_REALMS.map((r) => ({
  ...r,
  capitalX: terraConaMapX(r.capitalX),
  capitalY: terraConaMapZ(r.capitalY),
  realmX: terraConaMapX(r.realmX),
  realmY: terraConaMapZ(r.realmY),
  cityRadiusWu: scCityR(r.cityRadiusWu),
}));

const RAW_TERRA_CONA_GEOGRAPHY: readonly TerraConaGeographyFeature[] = [
  { id: 'geo-edal-see', name: 'Der Edal See', kind: 'See', region: 'Valyr', description: 'Großer nördlicher Binnensee bei Dornell; speist Glastar und Silvesse.', x: 380, y: 152 },
  { id: 'geo-sinobellen', name: 'Die Sinobellen Seenplatte', kind: 'See', region: 'Sinor', description: 'Nordische Seenplatte im Nadelwald direkt südlich von Trapolis.', x: 352, y: 462 },
  { id: 'geo-mora-see', name: 'Der Mora See', kind: 'See', region: 'Fontana', description: 'Weitläufige smaragdgrüne Sumpf- und Insellandschaft südwestlich von Kapontano.', x: 370, y: 668 },
  { id: 'geo-astrom', name: 'Der Astrom', kind: 'Fluss', region: 'Damakul / Warnock / Osmokan', description: 'Langer Grenzfluss: entspringt im Tal nördlich von Damakul, trennt Warnock und Osmokan und mündet im Nordosten vor Marosan ins Meer.', x: 778, y: 456 },
  { id: 'geo-glastar', name: 'Der Glastar', kind: 'Fluss', region: 'Valyr / Glastard', description: 'Fluss vom Edal See nach Nordosten durch das bewaldete Glastard bis zur Nordküste.', x: 468, y: 134 },
  { id: 'geo-silvesse', name: 'Die Silvesse', kind: 'Fluss', region: 'Valyr / Porasiam', description: 'Fluss vom Edal See nach Süden durch die Landenge an Durgai vorbei in die zentrale Meerenge.', x: 378, y: 286 },
  { id: 'geo-elvenach', name: 'Die Elvenach', kind: 'Fluss', region: 'Sinor / Elvion', description: 'Nord-Süd-Fluss zwischen Elvion (Palier) und den Wäldern von Sinor und Fontana.', x: 262, y: 610 },
  { id: 'geo-zinn', name: 'Der Zinn', kind: 'Fluss', region: 'Warnock / Ledir', description: 'Küstenfluss vom Fuß des Tomarak an Deburis vorbei in die zentrale Meerenge.', x: 562, y: 510 },
  { id: 'geo-katamas', name: 'Der Katamas', kind: 'Fluss', region: 'Damakul / Rhim / Turia', description: 'Fluss südlich des Kulria Gebirges zwischen Rhim, Rossa und Turia bis zur Südbucht.', x: 714, y: 718 },
  { id: 'geo-alpalan', name: 'Das Alpalan Gebirge', kind: 'Gebirge', region: 'Raudanor / Beonis', description: 'Hohe graue Alpin- und Felsgebirgskette entlang der Nordwestküste von Raudanor bis zur Hafenbucht von Beonis (Portabell).', x: 195, y: 225 },
  { id: 'geo-kulria', name: 'Das Kulria Gebirge', kind: 'Gebirge', region: 'Damakul / Rhim / Turia', description: 'Geschwungene graue Felsgebirgskette zwischen Damakul im Norden und Rhim/Turia im Süden.', x: 692, y: 665 },
  { id: 'geo-tomarak', name: 'Tomarak Vulkangebirge', kind: 'Vulkan / Gebirge', region: 'Warnock', description: 'Dunkles, rauchendes Vulkangebirge im Herzen des Orklands bei Biton Axa.', x: 670, y: 362 },
  { id: 'geo-dunkelkamm', name: 'Der Dunkelkamm', kind: 'Gebirge', region: 'Shadia', description: 'Markanter, zerklüfteter Bergkamm längs über die große Insel Shadia.', x: 105, y: 735 },
  { id: 'geo-fusai', name: 'Der Fusai Vulkan', kind: 'Vulkan', region: 'Marosan', description: 'Vulkanischer Gipfel im Norden der langgezogenen Insel Marosan.', x: 914.5, y: 352.7 },
  { id: 'geo-nordgrat', name: 'Der Nordgrat', kind: 'Gebirge', region: 'Valyr / Glastard', description: 'Nördliches Küsten- und Hochlandgebirge entlang des Nordrands von Valyr und Glastard.', x: 420, y: 48 },
];

export const TERRA_CONA_GEOGRAPHY: readonly TerraConaGeographyFeature[] =
  RAW_TERRA_CONA_GEOGRAPHY.map((g) => ({
    ...g,
    x: terraConaMapX(g.x),
    y: terraConaMapZ(g.y),
  }));

export const TERRA_CONA_CAPITAL_NAMES: ReadonlySet<string> = new Set(
  TERRA_CONA_REALMS.map((realm) => realm.capital),
);

export const TERRA_CONA_REALM_NAMES: ReadonlySet<string> = new Set(
  TERRA_CONA_REALMS.map((realm) => realm.name),
);

export function terraConaRealmByName(name: string): TerraConaRealm | null {
  const needle = name.trim();
  return TERRA_CONA_REALMS.find((realm) => realm.name === needle) ?? null;
}

export function terraConaRealmByCapital(capital: string): TerraConaRealm | null {
  const needle = capital.trim();
  return TERRA_CONA_REALMS.find((realm) => realm.capital === needle) ?? null;
}

export function terraConaRealmByPlaceLabel(label: string): TerraConaRealm | null {
  return terraConaRealmByCapital(label) ?? terraConaRealmByName(label);
}

export function terraConaGeographyByName(name: string): TerraConaGeographyFeature | null {
  const needle = name.trim();
  return TERRA_CONA_GEOGRAPHY.find((feature) => feature.name === needle) ?? null;
}

export function isTerraConaBasemapUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  return url.includes('terra-cona');
}

export type TerraConaAtlasLabel = {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly kind: 'state' | 'capital' | 'geography';
  readonly rank: number;
};

export function buildTerraConaCanonicalAtlasLabels(): readonly TerraConaAtlasLabel[] {
  const labels: TerraConaAtlasLabel[] = [];
  for (const realm of TERRA_CONA_REALMS) {
    labels.push({
      id: `w.tc.label.state.${realm.id}`,
      text: realm.name,
      x: realm.realmX,
      y: realm.realmY,
      kind: 'state',
      rank: 800 - realm.id,
    });
    labels.push({
      id: `w.tc.label.capital.${realm.id}`,
      text: realm.capital,
      x: realm.capitalX,
      y: realm.capitalY,
      kind: 'capital',
      rank: 900 - realm.id,
    });
  }
  for (const feature of TERRA_CONA_GEOGRAPHY) {
    labels.push({
      id: `w.tc.label.${feature.id}`,
      text: feature.name,
      x: feature.x,
      y: feature.y,
      kind: 'geography',
      rank: 400,
    });
  }
  return labels;
}
