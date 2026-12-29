/**
 * terra-cona-blueprint-asset-mapper — Culture-strict mapping from CityBlueprintV1 prototype GLB/role/zone
 * entries to the 74 real assets (54 Meshy + 20 CC0-1.0 Blender regional kit) in `TERRA_CONA_ASSET_CATALOG`.
 * Location: src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / Math.random / Date.now.
 */

import type { CityBlueprintLandmark, CityBlueprintLot } from '../city-blueprint';
import {
  TERRA_CONA_ASSET_BY_ID,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import type { TerraConaTreeKind } from './terra-cona-metropolis';

export type BlueprintWallStyle = 'stone' | 'basalt' | 'kremlin' | 'sandstone';

export type BlueprintInfraAssets = {
  readonly bridgeAssetId: string;
  readonly quayAssetId: string;
  readonly gateAssetId: string;
  readonly wallStyle: BlueprintWallStyle;
};

const REALM_EXTRA_ALLOWED: Readonly<Record<string, readonly string[]>> = {
  Dornell: ['euro-cathedral-dome-v1', 'euro-triumph-gate-v1', 'euro-karree-corner-90', 'euro-karree-corner-chamfer', 'p7-lm-dornell-gate'],
  Palier: ['euro-cathedral-gothic-v1', 'euro-cathedral-dome-v1', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1'],
  Deburis: ['euro-cathedral-gothic-v1', 'euro-karree-straight-v2', 'euro-karree-corner-chamfer', 'euro-canal-brick-v1', 'infra-quay-wall-stone'],
  Margheritano: ['p7-lm-marble-duomo', 'euro-rathaus-bavaria-v1', 'infra-city-bridge-arch', 'medit-amphitheater-v1', 'euro-karree-straight-v1'],
  Uson: ['euro-karree-corner-90', 'euro-rathaus-bavaria-v1', 'infra-city-bridge-arch', 'infra-quay-wall-stone'],
  Adakan: ['medit-amphitheater-v1', 'medit-aqueduct-segment', 'infra-city-bridge-arch'],
  Portabell: ['euro-rathaus-bavaria-v1', 'euro-karree-haussmann-v1', 'euro-triumph-gate-v1'],
  Durgai: ['euro-triumph-gate-v1', 'euro-cathedral-gothic-v1', 'euro-canal-brick-v1', 'infra-quay-wall-stone'],
  Misani: ['euro-rathaus-bavaria-v1', 'euro-cathedral-dome-v1', 'infra-city-bridge-arch', 'infra-quay-wall-stone'],
  Nurgond: ['euro-triumph-gate-v1', 'euro-karree-haussmann-v1', 'infra-city-bridge-arch', 'infra-quay-wall-stone'],
  Walhaven: ['euro-rathaus-bavaria-v1', 'euro-canal-brick-v1', 'infra-quay-wall-stone'],
  Chesterbury: ['euro-rathaus-bavaria-v1', 'euro-karree-corner-90', 'infra-city-bridge-arch'],
  Trapolis: ['euro-cathedral-dome-v1', 'euro-karree-haussmann-v1', 'euro-karree-corner-90'],
  Lanthir: ['euro-cathedral-dome-v1', 'euro-triumph-gate-v1', 'euro-karree-haussmann-v1', 'euro-karree-straight-v2'],
  'Al-Dakar': ['p5-af-tower-house-a'],
  Qasab: ['p5-af-market-terrace', 'p5-af-tropical-pier'],
  Kuputh: ['desert-windtower-house-v1'],
  Fis: ['desert-windtower-house-v1'],
  Shulkrag: ['infra-city-bridge-arch', 'infra-quay-wall-stone'],
  'Biton Axa': ['infra-city-bridge-arch'],
  Kapontano: ['p4-la-hill-citadel', 'p4-la-hillside-house-b', 'infra-quay-wall-stone'],
  'Ad Burgum': ['p4-la-colonial-house-terracotta', 'p4-la-lagoon-causeway', 'p4-la-stepped-pyramid'],
};

const STYLE_PACK_INFRA: Readonly<Record<TerraConaStylePackId, BlueprintInfraAssets>> = {
  'euro-civic': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'euro-triumph-gate-v1', wallStyle: 'stone' },
  'euro-canal': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'p7-lm-dornell-gate', wallStyle: 'stone' },
  'elven-paris': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'euro-triumph-gate-v1', wallStyle: 'stone' },
  'nordic-lakes': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'euro-rathaus-bavaria-v1', wallStyle: 'stone' },
  'port-harbor': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'euro-triumph-gate-v1', wallStyle: 'stone' },
  mediterranean: { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'euro-triumph-gate-v1', wallStyle: 'sandstone' },
  'desert-gulf': { bridgeAssetId: 'p5-af-tropical-pier', quayAssetId: 'p5-af-tropical-pier', gateAssetId: 'p5-af-adobe-palace', wallStyle: 'sandstone' },
  'west-africa': { bridgeAssetId: 'p5-af-tropical-pier', quayAssetId: 'p5-af-tropical-pier', gateAssetId: 'p5-af-adobe-palace', wallStyle: 'sandstone' },
  'japan-harbor': { bridgeAssetId: 'p2-jp-harbor-pier', quayAssetId: 'p2-jp-harbor-pier', gateAssetId: 'p2-jp-torii-grand', wallStyle: 'stone' },
  'steppe-slavic': { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'p3-st-fortress-gate', wallStyle: 'kremlin' },
  'latam-colonial': { bridgeAssetId: 'p4-la-lagoon-causeway', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'p4-la-hill-citadel', wallStyle: 'sandstone' },
  orkland: { bridgeAssetId: 'infra-city-bridge-arch', quayAssetId: 'infra-quay-wall-stone', gateAssetId: 'p7-ork-spiked-gate', wallStyle: 'basalt' },
};

/** Maps every prototype CityBlueprintV1 GLB name to ordered real Meshy/CC0 regional catalog candidates. */
const PROTO_GLB_CANDIDATES: Readonly<Record<string, readonly string[]>> = {
  'berlin-limestone-block': ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'euro-karree-haussmann-v1'],
  'desert-bazaar-hall-v1': ['rk-desert-bazaar-hall', 'p5-af-market-terrace'],
  'desert-caravanserai-v1': ['rk-desert-courtyard-house', 'rk-desert-bazaar-hall', 'p5-af-compound-wide'],
  'desert-courtyard-hall-v1': ['rk-desert-courtyard-house', 'p5-af-compound-wide'],
  'desert-dome-palace-v1': ['p5-af-adobe-palace'],
  'desert-mudbrick-row-v1': ['rk-desert-windtower-row', 'rk-desert-courtyard-house', 'desert-windtower-house-v1'],
  'desert-observatory-v1': ['p5-af-tower-house-a', 'p5-af-adobe-palace'],
  'desert-spire-tower-v1': ['p5-af-tower-house-a', 'p5-af-adobe-palace'],
  'desert-windtower-house-v1': ['rk-desert-windtower-row', 'desert-windtower-house-v1'],
  'dungeon-crypt-hatch': ['p7-ork-spiked-gate', 'p3-st-fortress-gate', 'p4-la-stepped-pyramid', 'p2-jp-torii-grand', 'p5-af-tower-house-a', 'rk-euro-harbor-warehouse'],
  'dwarf-forge-hall-v1': ['p7-ork-foundry-forge', 'rk-ork-basalt-longhouse', 'euro-rathaus-bavaria-v1'],
  'elven-palace-hall-v1': ['p7-lm-elven-spire', 'rk-elven-spire-house'],
  'elven-spire-house-v1': ['rk-elven-spire-house', 'rk-elven-garden-villa', 'euro-karree-haussmann-v1', 'p7-lm-elven-spire'],
  'elven-villa-garden-v1': ['rk-elven-garden-villa', 'rk-elven-spire-house', 'euro-karree-haussmann-v1'],
  'euro-boulevard-block-v1': ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'euro-karree-haussmann-v1', 'rk-elven-garden-villa', 'rk-elven-spire-house'],
  'euro-brick-townhouse': ['rk-euro-canal-gable', 'euro-canal-brick-v1', 'euro-canal-brick-v2', 'rk-fachwerk-townhouse'],
  'euro-canal-gable-ochre': ['rk-euro-canal-gable', 'rk-euro-berlin-block', 'euro-canal-brick-v1'],
  'euro-canal-gable-red': ['rk-euro-canal-gable', 'rk-euro-harbor-warehouse', 'euro-canal-brick-v1', 'euro-canal-brick-v2'],
  'euro-canal-house-v1': ['rk-euro-canal-gable', 'euro-canal-brick-v1', 'euro-canal-brick-v2'],
  'euro-canal-merchant-v1': ['rk-euro-harbor-warehouse', 'rk-euro-canal-gable', 'euro-canal-brick-v2'],
  'euro-cathedral-dome-v1': ['euro-cathedral-dome-v1', 'p7-lm-marble-duomo', 'p7-lm-gaudi-cathedral'],
  'euro-cathedral-gothic-v1': ['euro-cathedral-gothic-v1', 'p7-lm-marble-duomo', 'euro-rathaus-bavaria-v1'],
  'euro-civic-townhouse': ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'rk-fachwerk-townhouse', 'euro-karree-straight-v1', 'euro-karree-straight-v2'],
  'euro-gable-alpine-v1': ['rk-alpine-gable-chalet', 'rk-fachwerk-townhouse', 'rk-nordic-timber-hall', 'euro-karree-straight-v1'],
  'euro-gable-slate-v1': ['rk-fachwerk-corner-tavern', 'rk-euro-canal-gable', 'rk-nordic-timber-hall', 'euro-karree-corner-90'],
  'euro-gothic-townhouse-v1': ['rk-fachwerk-townhouse', 'rk-euro-canal-gable', 'euro-karree-straight-v1', 'euro-karree-straight-v2'],
  'euro-guild-hall-v1': ['euro-rathaus-bavaria-v1', 'rk-euro-berlin-corner', 'rk-fachwerk-corner-tavern', 'euro-karree-corner-90'],
  'euro-palace-civic-v1': ['euro-rathaus-bavaria-v1', 'euro-cathedral-dome-v1', 'p7-lm-elven-spire'],
  'euro-rathaus-bavaria-v1': ['euro-rathaus-bavaria-v1', 'euro-cathedral-dome-v1'],
  'euro-stone-townhouse-v1': ['rk-euro-berlin-block', 'rk-med-colonnade-corner', 'rk-med-terracotta-villa', 'rk-fachwerk-townhouse', 'euro-karree-straight-v1', 'euro-karree-corner-chamfer'],
  'euro-timber-house-v1': ['rk-fachwerk-townhouse', 'rk-fachwerk-corner-tavern', 'rk-alpine-gable-chalet', 'euro-karree-straight-v1'],
  'euro-townhouse-timber-v1': ['rk-fachwerk-townhouse', 'rk-alpine-gable-chalet', 'rk-nordic-timber-hall'],
  'euro-triumph-gate-v1': ['p7-lm-dornell-gate', 'euro-triumph-gate-v1'],
  'infra-city-bridge-arch': ['infra-city-bridge-arch', 'p4-la-lagoon-causeway', 'p2-jp-harbor-pier', 'p5-af-tropical-pier'],
  'infra-quay-wall-stone': ['infra-quay-wall-stone', 'p2-jp-harbor-pier', 'p5-af-tropical-pier'],
  'jp-castle-keep-v1': ['p2-jp-castle-keep'],
  'jp-harbor-house-v1': ['rk-jp-machiya-corner', 'rk-jp-machiya-row', 'p2-jp-machiya-corner'],
  'jp-machiya-house-v1': ['rk-jp-machiya-row', 'rk-jp-machiya-corner', 'p2-jp-machiya-narrow', 'p2-jp-machiya-corner'],
  'jp-onsen-hall-v1': ['p2-jp-teahouse-courtyard', 'p2-jp-pagoda-tall'],
  'jp-shrine-gate-v1': ['p2-jp-torii-grand'],
  'jp-wooden-hall-v1': ['p2-jp-teahouse-courtyard', 'rk-jp-machiya-corner', 'p2-jp-machiya-corner'],
  'med-amphitheater-v1': ['medit-amphitheater-v1', 'euro-cathedral-dome-v1'],
  'med-colonnade-house-v1': ['rk-med-colonnade-corner', 'rk-med-terracotta-villa', 'rk-colonial-balcony-house', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1'],
  'med-courtyard-villa-v1': ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'p4-la-hillside-house-a', 'p4-la-hillside-house-b'],
  'med-forum-palace-v1': ['p7-lm-gaudi-cathedral', 'euro-cathedral-dome-v1', 'p4-la-hill-citadel'],
  'med-terracotta-villa-v1': ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'p4-la-colonial-house-terracotta', 'euro-karree-straight-v2'],
  'med-townhouse-ochre-v1': ['rk-med-colonnade-corner', 'rk-med-terracotta-villa', 'rk-colonial-balcony-house', 'p4-la-colonial-house-ochre', 'p4-la-colonial-house-teal'],
  'nordic-market-hall-v1': ['rk-nordic-timber-hall', 'rk-fachwerk-corner-tavern', 'euro-rathaus-bavaria-v1'],
  'nordic-timber-house-v1': ['rk-nordic-timber-hall', 'rk-alpine-gable-chalet', 'rk-fachwerk-townhouse'],
  'orc-basalt-citadel-v1': ['p7-ork-basalt-citadel'],
  'orc-basalt-hall-v1': ['p7-ork-warhall-grand', 'rk-ork-basalt-longhouse'],
  'orc-war-barracks-v1': ['rk-ork-basalt-longhouse', 'p7-ork-warhall-grand'],
  'p5-af-adobe-palace': ['p5-af-adobe-palace'],
  'p7-lm-elven-spire': ['p7-lm-elven-spire'],
  'p7-lm-portabell-harbor-crane': ['p7-lm-portabell-harbor-crane'],
  'p7-ork-foundry-forge': ['p7-ork-foundry-forge'],
  'port-warehouse-v1': ['rk-euro-harbor-warehouse', 'rk-euro-canal-gable', 'rk-desert-bazaar-hall', 'p5-af-market-terrace', 'p5-af-compound-wide', 'p7-lm-portabell-harbor-crane'],
  'slavic-gate-tower-v1': ['p3-st-fortress-gate'],
  'slavic-kremlin-palace-v1': ['p3-st-citadel-domes', 'p3-st-boyar-manor'],
  'slavic-market-square-v1': ['p3-st-caravan-pavilion', 'rk-steppe-izba-block'],
  'slavic-onion-cathedral-v1': ['p3-st-citadel-domes'],
  'slavic-onion-house-v1': ['rk-steppe-izba-block', 'p3-st-izba-two-story'],
  'slavic-timber-block-v1': ['rk-steppe-izba-block', 'p3-st-izba-two-story', 'p3-st-izba-small'],
  'steppe-arena-v1': ['p3-st-steppe-yurt-grand', 'p3-st-caravan-pavilion'],
  'steppe-yurt-hall-v1': ['p3-st-steppe-yurt-grand'],
};

const allowedCache = new WeakMap<TerraConaRealm, ReadonlySet<string>>();

export function getRealmAllowedMeshyAssetIds(realm: TerraConaRealm): ReadonlySet<string> {
  const cached = allowedCache.get(realm);
  if (cached) return cached;
  const infra = STYLE_PACK_INFRA[realm.stylePack];
  const extras = REALM_EXTRA_ALLOWED[realm.capital] ?? [];
  const out = new Set<string>();
  const addIfReal = (id: string | undefined): void => {
    if (id && TERRA_CONA_ASSET_BY_ID.has(id)) out.add(id);
  };
  for (const id of realm.landmarkIds) addIfReal(id);
  for (const id of realm.fabricIds) addIfReal(id);
  for (const id of extras) addIfReal(id);
  addIfReal(infra.bridgeAssetId);
  addIfReal(infra.quayAssetId);
  addIfReal(infra.gateAssetId);
  allowedCache.set(realm, out);
  return out;
}

export function resolveBlueprintInfraAssets(realm: TerraConaRealm): BlueprintInfraAssets {
  return STYLE_PACK_INFRA[realm.stylePack];
}

/**
 * Versioned deterministic mapping contract shared by 3D Atlas, 2D Stadtplan,
 * Building Inspector, Player View (Zero-Spoiler), and Interior generation.
 */
export const CITY_BLUEPRINT_ASSET_MAPPING_VERSION = 3 as const;

/**
 * Pure FNV-1a 32-bit hash with Murmur3 avalanche finalizer so sequential lot IDs
 * (`lot-1`, `lot-2`, ...) have zero correlation with preset stride or pool length.
 */
export function hashBlueprintLotKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function resolveBlueprintLandmarkAssetId(
  realm: TerraConaRealm,
  landmark: Pick<CityBlueprintLandmark, 'glb' | 'role' | 'name'> & { readonly id?: string },
  index = 0,
): string {
  const allowed = getRealmAllowedMeshyAssetIds(realm);
  const raw = landmark.glb?.trim() ?? '';
  if (raw && allowed.has(raw)) return raw;

  const candidates = raw ? PROTO_GLB_CANDIDATES[raw] : undefined;
  if (candidates) {
    for (const c of candidates) {
      if (allowed.has(c)) return c;
    }
  }

  // Name-driven overrides kept strictly inside the realm allowlist
  const lower = landmark.name.toLowerCase();
  if (landmark.role === 'harbor' || lower.includes('hafen') || lower.includes('pier') || lower.includes('kran')) {
    if (allowed.has('p7-lm-portabell-harbor-crane')) return 'p7-lm-portabell-harbor-crane';
    if (allowed.has('p2-jp-harbor-pier')) return 'p2-jp-harbor-pier';
    if (allowed.has('p5-af-tropical-pier')) return 'p5-af-tropical-pier';
    if (allowed.has('infra-quay-wall-stone')) return 'infra-quay-wall-stone';
  }
  if (lower.includes('tor') || lower.includes('triumph') || lower.includes('gate')) {
    const gate = STYLE_PACK_INFRA[realm.stylePack].gateAssetId;
    if (allowed.has(gate)) return gate;
  }
  if (lower.includes('dom') || lower.includes('kathedrale') || lower.includes('basilika') || lower.includes('kirch')) {
    for (const c of ['p7-lm-gaudi-cathedral', 'p7-lm-marble-duomo', 'euro-cathedral-dome-v1', 'euro-cathedral-gothic-v1', 'p3-st-citadel-domes', 'p4-la-plaza-church']) {
      if (allowed.has(c)) return c;
    }
  }
  if (realm.landmarkIds.length > 0) {
    const h = hashBlueprintLotKey(
      landmark.id
        ? `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:lm:${landmark.id}`
        : `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:lm-idx:${Math.abs(index)}`,
    );
    return realm.landmarkIds[h % realm.landmarkIds.length]!;
  }
  return realm.fabricIds[0] ?? realm.landmarkIds[0] ?? 'rk-euro-berlin-block';
}

function isCatalogFabric(assetId: string): boolean {
  return TERRA_CONA_ASSET_BY_ID.get(assetId)?.role === 'fabric';
}

export function resolveBlueprintLotAssetId(
  realm: TerraConaRealm,
  lot: Pick<CityBlueprintLot, 'glb' | 'role' | 'styleZone'> & { readonly id?: string },
  index = 0,
): string {
  const allowed = getRealmAllowedMeshyAssetIds(realm);
  const raw = lot.glb?.trim() ?? '';
  if (raw && allowed.has(raw) && isCatalogFabric(raw)) return raw;

  const h = hashBlueprintLotKey(
    lot.id
      ? `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:${lot.id}`
      : `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:idx:${Math.abs(index)}`,
  );

  // Capital zone & role overrides run before generic prototype candidates so they stay effective.
  const zone = (lot.styleZone ?? '').toLowerCase();
  if (realm.capital === 'Dornell') {
    if (zone.includes('amsterdam') || zone.includes('canal')) {
      const canalPool = ['rk-euro-canal-gable', 'euro-canal-brick-v1', 'euro-canal-brick-v2'];
      return canalPool[h % canalPool.length]!;
    }
    const berlinPool = ['rk-euro-berlin-block', 'rk-euro-berlin-corner', 'rk-euro-canal-gable', 'euro-canal-brick-v1', 'euro-canal-brick-v2'];
    return berlinPool[h % berlinPool.length]!;
  }
  if (realm.capital === 'Biton Axa') {
    if (lot.role === 'civic') return 'p7-ork-warhall-grand';
    if (lot.role === 'market') return 'p7-ork-foundry-forge';
  }
  if (lot.role === 'market') {
    const marketPool = ['rk-desert-bazaar-hall', 'p5-af-market-terrace', 'p3-st-caravan-pavilion', 'p2-jp-teahouse-courtyard'].filter((id) => allowed.has(id));
    if (marketPool.length > 0) return marketPool[h % marketPool.length]!;
  }

  // Honor blueprint prototype GLB key strictly within realm allowlist, filtering out infra/landmarks
  // so piers and iconic towers never flood regular city building lots.
  if (raw) {
    const candidates = PROTO_GLB_CANDIDATES[raw];
    if (candidates) {
      const matchingFabric = candidates.filter((c) => allowed.has(c) && isCatalogFabric(c));
      if (matchingFabric.length > 0) return matchingFabric[h % matchingFabric.length]!;
    }
  }

  if (realm.capital === 'Palier') {
    const palierPool = ['rk-elven-spire-house', 'rk-elven-garden-villa', 'euro-karree-haussmann-v1'];
    return palierPool[h % palierPool.length]!;
  }
  if (realm.capital === 'Margheritano') {
    const marghPool = ['rk-med-terracotta-villa', 'rk-med-colonnade-corner', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1', 'euro-karree-straight-v2'];
    return marghPool[h % marghPool.length]!;
  }
  if (realm.capital === 'Biton Axa') {
    const orkPool = ['rk-ork-basalt-longhouse', 'p7-ork-warhall-grand', 'p7-ork-foundry-forge'];
    return orkPool[h % orkPool.length]!;
  }
  if (lot.role === 'civic' && realm.landmarkIds.length > 0) {
    const nonInfra = realm.landmarkIds.filter((id) => TERRA_CONA_ASSET_BY_ID.get(id)?.role === 'landmark');
    if (nonInfra.length > 0) {
      const h2 = hashBlueprintLotKey(`${h}:sub`);
      if (h2 % 20 === 0) return nonInfra[h2 % nonInfra.length]!;
    }
  }
  const pool = realm.fabricIds.length > 0 ? realm.fabricIds : realm.landmarkIds;
  return pool[h % pool.length] ?? 'rk-euro-berlin-block';
}

export function resolveBlueprintParkTreeKind(realm: TerraConaRealm, index: number): TerraConaTreeKind {
  if (realm.capital === 'Shima Bay' || realm.stylePack === 'japan-harbor') return index % 4 === 0 ? 'pine' : 'cherry';
  if (realm.capital === 'Dornell') return index % 3 === 0 ? 'pine' : 'autumn';
  if (realm.stylePack === 'orkland') return 'volcanic';
  if (realm.stylePack === 'desert-gulf' || realm.stylePack === 'west-africa') return 'palm';
  if (realm.stylePack === 'mediterranean') return index % 3 === 0 ? 'palm' : 'cypress';
  if (realm.stylePack === 'nordic-lakes' || realm.capital === 'Nurgond') return 'pine';
  if (realm.stylePack === 'latam-colonial') return index % 2 === 0 ? 'palm' : 'broadleaf';
  if (realm.stylePack === 'steppe-slavic') return index % 3 === 0 ? 'pine' : 'broadleaf';
  return index % 4 === 0 ? 'pine' : 'broadleaf';
}

const CAPITAL_PALETTES: Readonly<Record<string, readonly number[]>> = {
  Dornell: [0xebe1d0, 0xdecbb8, 0xe4d4c2, 0xd8c3b0],
  Palier: [0xf6f2ea, 0xeee9df, 0xf2eee6],
  Margheritano: [0xf5e3c6, 0xecd2b5, 0xf2d9bc],
  Uson: [0xf0dcc0, 0xe8cfb0, 0xf3e2c8],
  Adakan: [0xede0c8, 0xe5d3b6, 0xf1e5d0],
  'Al-Dakar': [0xf2dcb2, 0xe8cea0, 0xefd6a8],
  Qasab: [0xedd8b0, 0xe3ca9e, 0xf0ddb8],
  Kuputh: [0xdcc2a0, 0xcfb28e, 0xe2c9aa],
  Fis: [0xd9b38c, 0xcda47c, 0xe0bd96],
  'Shima Bay': [0xd8d3c9, 0xc5beb2, 0xe2ded6, 0xb8b0a4],
  Shulkrag: [0xd8c3a6, 0xc8a98a, 0xcfae8f, 0xdfcfb4],
  'Biton Axa': [0x8c847d, 0x998f86, 0x7a736c],
  Chesterbury: [0xe6dfd2, 0xdad0c0, 0xdfd4c6],
  Nurgond: [0xd8d6d0, 0xc9c6bf, 0xe0ddd7],
  Trapolis: [0xe8e4dc, 0xdcd7ce, 0xece8e0],
  Deburis: [0xe8d4c0, 0xefe2d4, 0xe2ccb6],
  Portabell: [0xe8d6bc, 0xdec8aa, 0xeddcc4],
  Walhaven: [0xe2d8c8, 0xd6cab8, 0xe7dfd2],
  Durgai: [0xe4d5be, 0xd8c8b0, 0xebdcca],
  Misani: [0xeee6d8, 0xe4dac8, 0xf2ece0],
  Lanthir: [0xeae0ce, 0xe0d4c0, 0xf0e7d8],
  Kapontano: [0xe0ceb4, 0xd5c0a4, 0xe6d6be],
  'Ad Burgum': [0xdfd2be, 0xd4c4ae, 0xe5d8c4],
};

const STYLE_PACK_PALETTES: Readonly<Record<string, readonly number[]>> = {
  'euro-civic': [0xe8dfd0, 0xddd2c2, 0xebe4d8],
  'euro-canal': [0xeadfd0, 0xdcc9b8, 0xe5d5c4],
  'elven-paris': [0xf5f1e8, 0xeee9de],
  'nordic-lakes': [0xe4e0d8, 0xd9d4ca],
  'port-harbor': [0xe8d6bc, 0xdecab0],
  mediterranean: [0xf2dfc2, 0xebd0b2],
  'desert-gulf': [0xf1d9ae, 0xe6cba0],
  'west-africa': [0xdac09c, 0xcfa884],
  'japan-harbor': [0xd8d3c9, 0xc4bcb0],
  'steppe-slavic': [0xd6c0a2, 0xc8a98a],
  'latam-colonial': [0xe0ceb4, 0xd4be9f],
  orkland: [0x5c534c, 0x6b5f56],
};

export function resolveBlueprintInstanceTintHex(
  realm: TerraConaRealm,
  role: string,
  styleZone: string | undefined,
  isLandmark: boolean,
  indexOrKey: number | string,
): number {
  const h =
    typeof indexOrKey === 'string'
      ? hashBlueprintLotKey(`v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:tint:${indexOrKey}`)
      : hashBlueprintLotKey(`v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:tint-idx:${Math.abs(indexOrKey)}`);
  const zone = (styleZone ?? '').toLowerCase();
  if (realm.capital === 'Biton Axa') {
    const p = CAPITAL_PALETTES['Biton Axa']!;
    return isLandmark ? 0xcfc8c2 : p[h % p.length]!;
  }
  if (isLandmark) {
    if (realm.stylePack === 'desert-gulf') return 0xfff3d6;
    if (realm.stylePack === 'steppe-slavic') return 0xf7eee0;
    return 0xffffff;
  }
  if (realm.capital === 'Dornell' && zone.includes('amsterdam')) {
    return h % 2 === 0 ? 0xe4c7b7 : 0xd9bca9;
  }
  const palette = CAPITAL_PALETTES[realm.capital] ?? STYLE_PACK_PALETTES[realm.stylePack];
  if (role === 'market' && realm.stylePack !== 'orkland' && realm.stylePack !== 'nordic-lakes') {
    return palette ? palette[0]! : 0xf0e6d4;
  }
  return palette ? palette[h % palette.length]! : 0xf0e8da;
}

export function resolveSettlementClusterAssets(
  realm: TerraConaRealm,
  tier: 'medium' | 'small',
): readonly string[] {
  const count = tier === 'medium' ? 4 : 2;
  const pool = [...new Set([...realm.fabricIds, ...(tier === 'medium' ? realm.landmarkIds.slice(0, 1) : [])])];
  const out: string[] = [];
  for (let i = 0; i < count && pool.length > 0; i += 1) {
    out.push(pool[i % pool.length]!);
  }
  return out;
}
