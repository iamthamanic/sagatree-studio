/**
 * terra-cona-blueprint-asset-mapper — Culture-strict mapping from CityBlueprintV1 prototype GLB/role/zone
 * entries to the 54 real Meshy GLBs in `TERRA_CONA_ASSET_CATALOG` (zero cross-culture leaks).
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
  'Biton Axa': ['p3-st-izba-two-story', 'p3-st-fortress-gate', 'infra-city-bridge-arch'],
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

/** Maps every prototype CityBlueprintV1 GLB name to ordered real Meshy catalog candidates. */
const PROTO_GLB_CANDIDATES: Readonly<Record<string, readonly string[]>> = {
  'berlin-limestone-block': ['euro-karree-haussmann-v1', 'euro-karree-straight-v2'],
  'desert-bazaar-hall-v1': ['p5-af-market-terrace', 'p5-af-compound-wide'],
  'desert-caravanserai-v1': ['p5-af-compound-wide', 'p5-af-adobe-palace'],
  'desert-courtyard-hall-v1': ['p5-af-compound-wide', 'p5-af-adobe-palace'],
  'desert-dome-palace-v1': ['p5-af-adobe-palace'],
  'desert-mudbrick-row-v1': ['desert-windtower-house-v1', 'p5-af-tower-house-b'],
  'desert-observatory-v1': ['p5-af-tower-house-a', 'p5-af-adobe-palace'],
  'desert-spire-tower-v1': ['p5-af-tower-house-a', 'p5-af-adobe-palace'],
  'desert-windtower-house-v1': ['desert-windtower-house-v1', 'p5-af-tower-house-a'],
  'dungeon-crypt-hatch': ['p7-ork-spiked-gate', 'p3-st-fortress-gate', 'p4-la-stepped-pyramid', 'p2-jp-torii-grand', 'p5-af-tower-house-a', 'euro-canal-brick-v2'],
  'dwarf-forge-hall-v1': ['p7-ork-foundry-forge', 'euro-rathaus-bavaria-v1', 'euro-canal-brick-v2'],
  'elven-palace-hall-v1': ['p7-lm-elven-spire', 'euro-cathedral-gothic-v1'],
  'elven-spire-house-v1': ['p7-lm-elven-spire', 'euro-karree-haussmann-v1'],
  'elven-villa-garden-v1': ['euro-karree-haussmann-v1', 'euro-karree-straight-v2'],
  'euro-boulevard-block-v1': ['euro-karree-haussmann-v1', 'euro-karree-corner-chamfer'],
  'euro-brick-townhouse': ['euro-canal-brick-v1', 'euro-karree-straight-v1'],
  'euro-canal-gable-ochre': ['euro-canal-brick-v1', 'euro-karree-straight-v1'],
  'euro-canal-gable-red': ['euro-canal-brick-v2', 'euro-canal-brick-v1'],
  'euro-canal-house-v1': ['euro-canal-brick-v1', 'euro-canal-brick-v2'],
  'euro-canal-merchant-v1': ['euro-canal-brick-v2', 'euro-canal-brick-v1'],
  'euro-cathedral-dome-v1': ['euro-cathedral-dome-v1', 'p7-lm-marble-duomo', 'p7-lm-gaudi-cathedral'],
  'euro-cathedral-gothic-v1': ['euro-cathedral-gothic-v1', 'p7-lm-marble-duomo', 'euro-rathaus-bavaria-v1'],
  'euro-civic-townhouse': ['euro-karree-straight-v2', 'euro-karree-haussmann-v1'],
  'euro-gable-alpine-v1': ['euro-karree-straight-v1', 'euro-rathaus-bavaria-v1'],
  'euro-gable-slate-v1': ['euro-canal-brick-v2', 'euro-karree-corner-90'],
  'euro-gothic-townhouse-v1': ['euro-karree-straight-v1', 'euro-cathedral-gothic-v1'],
  'euro-guild-hall-v1': ['euro-rathaus-bavaria-v1', 'euro-karree-haussmann-v1'],
  'euro-palace-civic-v1': ['euro-rathaus-bavaria-v1', 'euro-cathedral-dome-v1', 'p7-lm-elven-spire'],
  'euro-rathaus-bavaria-v1': ['euro-rathaus-bavaria-v1', 'euro-cathedral-dome-v1'],
  'euro-stone-townhouse-v1': ['euro-karree-straight-v1', 'euro-karree-corner-90'],
  'euro-timber-house-v1': ['euro-karree-straight-v1', 'euro-canal-brick-v1'],
  'euro-townhouse-timber-v1': ['euro-karree-straight-v1', 'euro-karree-straight-v2'],
  'euro-triumph-gate-v1': ['p7-lm-dornell-gate', 'euro-triumph-gate-v1'],
  'infra-city-bridge-arch': ['infra-city-bridge-arch', 'p4-la-lagoon-causeway', 'p2-jp-harbor-pier', 'p5-af-tropical-pier'],
  'infra-quay-wall-stone': ['infra-quay-wall-stone', 'p2-jp-harbor-pier', 'p5-af-tropical-pier'],
  'jp-castle-keep-v1': ['p2-jp-castle-keep'],
  'jp-harbor-house-v1': ['p2-jp-harbor-pier', 'p2-jp-machiya-narrow'],
  'jp-machiya-house-v1': ['p2-jp-machiya-narrow', 'p2-jp-machiya-corner'],
  'jp-onsen-hall-v1': ['p2-jp-teahouse-courtyard', 'p2-jp-pagoda-tall'],
  'jp-shrine-gate-v1': ['p2-jp-torii-grand'],
  'jp-wooden-hall-v1': ['p2-jp-teahouse-courtyard', 'p2-jp-pagoda-tall'],
  'med-amphitheater-v1': ['medit-amphitheater-v1', 'euro-cathedral-dome-v1'],
  'med-colonnade-house-v1': ['euro-karree-haussmann-v1', 'p4-la-colonial-house-ochre'],
  'med-courtyard-villa-v1': ['euro-karree-straight-v2', 'p4-la-hillside-house-b'],
  'med-forum-palace-v1': ['p7-lm-gaudi-cathedral', 'euro-cathedral-dome-v1', 'p4-la-hill-citadel'],
  'med-terracotta-villa-v1': ['euro-karree-corner-chamfer', 'p4-la-colonial-house-terracotta'],
  'med-townhouse-ochre-v1': ['p4-la-colonial-house-ochre', 'euro-karree-haussmann-v1'],
  'nordic-market-hall-v1': ['euro-rathaus-bavaria-v1', 'euro-canal-brick-v1'],
  'nordic-timber-house-v1': ['euro-canal-brick-v2', 'euro-karree-straight-v1'],
  'orc-basalt-citadel-v1': ['p7-ork-basalt-citadel'],
  'orc-basalt-hall-v1': ['p7-ork-warhall-grand', 'p7-ork-foundry-forge'],
  'orc-war-barracks-v1': ['p7-ork-warhall-grand', 'p7-ork-spiked-gate'],
  'p5-af-adobe-palace': ['p5-af-adobe-palace'],
  'p7-lm-elven-spire': ['p7-lm-elven-spire'],
  'p7-lm-portabell-harbor-crane': ['p7-lm-portabell-harbor-crane'],
  'p7-ork-foundry-forge': ['p7-ork-foundry-forge'],
  'port-warehouse-v1': ['p7-lm-portabell-harbor-crane', 'euro-canal-brick-v2', 'p5-af-tropical-pier'],
  'slavic-gate-tower-v1': ['p3-st-fortress-gate'],
  'slavic-kremlin-palace-v1': ['p3-st-citadel-domes', 'p3-st-boyar-manor'],
  'slavic-market-square-v1': ['p3-st-caravan-pavilion', 'p3-st-boyar-manor'],
  'slavic-onion-cathedral-v1': ['p3-st-citadel-domes'],
  'slavic-onion-house-v1': ['p3-st-boyar-manor', 'p3-st-izba-two-story'],
  'slavic-timber-block-v1': ['p3-st-izba-two-story', 'p3-st-izba-small'],
  'steppe-arena-v1': ['p3-st-steppe-yurt-grand', 'p3-st-caravan-pavilion'],
  'steppe-yurt-hall-v1': ['p3-st-steppe-yurt-grand'],
};

const allowedCache = new Map<number, ReadonlySet<string>>();

export function getRealmAllowedMeshyAssetIds(realm: TerraConaRealm): ReadonlySet<string> {
  const cached = allowedCache.get(realm.id);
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
  allowedCache.set(realm.id, out);
  return out;
}

export function resolveBlueprintInfraAssets(realm: TerraConaRealm): BlueprintInfraAssets {
  return STYLE_PACK_INFRA[realm.stylePack];
}

/**
 * Versioned deterministic mapping contract shared by 3D Atlas, 2D Stadtplan,
 * Building Inspector, Player View (Zero-Spoiler), and Interior generation.
 */
export const CITY_BLUEPRINT_ASSET_MAPPING_VERSION = 2 as const;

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
  return realm.fabricIds[0]!;
}

export function resolveBlueprintLotAssetId(
  realm: TerraConaRealm,
  lot: Pick<CityBlueprintLot, 'glb' | 'role' | 'styleZone'> & { readonly id?: string },
  index = 0,
): string {
  const allowed = getRealmAllowedMeshyAssetIds(realm);
  if (lot.glb && allowed.has(lot.glb)) return lot.glb;

  const h = hashBlueprintLotKey(
    lot.id
      ? `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:${lot.id}`
      : `v${CITY_BLUEPRINT_ASSET_MAPPING_VERSION}:${realm.id}:idx:${Math.abs(index)}`,
  );

  const zone = (lot.styleZone ?? '').toLowerCase();
  if (realm.capital === 'Dornell') {
    if (zone.includes('amsterdam') || zone.includes('canal')) {
      return h % 2 === 0 ? 'euro-canal-brick-v1' : 'euro-canal-brick-v2';
    }
    const berlinPool = ['euro-karree-haussmann-v1', 'euro-karree-straight-v1', 'euro-karree-straight-v2', 'euro-karree-corner-chamfer'];
    return berlinPool[h % berlinPool.length]!;
  }
  if (realm.capital === 'Palier') {
    const palierPool = ['euro-karree-haussmann-v1', 'euro-karree-straight-v2', 'euro-karree-corner-chamfer', 'euro-karree-straight-v1'];
    return palierPool[h % palierPool.length]!;
  }
  if (realm.capital === 'Margheritano') {
    const marghPool = ['euro-karree-corner-chamfer', 'euro-karree-haussmann-v1', 'euro-karree-straight-v2', 'euro-karree-corner-90'];
    return marghPool[h % marghPool.length]!;
  }
  if (realm.capital === 'Biton Axa') {
    if (lot.role === 'civic') return 'p7-ork-warhall-grand';
    if (lot.role === 'market') return 'p7-ork-foundry-forge';
    const orkPool = ['p3-st-izba-small', 'p3-st-steppe-yurt-grand', 'p3-st-caravan-pavilion'];
    return orkPool[h % orkPool.length]!;
  }
  if (lot.role === 'market') {
    if (allowed.has('p5-af-market-terrace')) return 'p5-af-market-terrace';
    if (allowed.has('p3-st-caravan-pavilion')) return 'p3-st-caravan-pavilion';
    if (allowed.has('p2-jp-teahouse-courtyard')) return 'p2-jp-teahouse-courtyard';
  }
  if (lot.role === 'civic' && realm.landmarkIds.length > 0) {
    const nonInfra = realm.landmarkIds.filter((id) => !id.startsWith('infra-') && !id.includes('pier') && !id.includes('causeway'));
    if (nonInfra.length > 0) {
      const h2 = hashBlueprintLotKey(`${h}:sub`);
      if (h2 % 5 === 0) return nonInfra[h2 % nonInfra.length]!;
    }
  }
  const pool = realm.fabricIds.length > 0 ? realm.fabricIds : realm.landmarkIds;
  return pool[h % pool.length]!;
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
    if (isLandmark) return 0xcfc8c2;
    return h % 2 === 0 ? 0x5c534c : 0x6e6258;
  }
  if (realm.capital === 'Palier') return isLandmark ? 0xffffff : 0xf6f1e6;
  if (realm.capital === 'Margheritano') return isLandmark ? 0xffffff : h % 2 === 0 ? 0xf5e2c4 : 0xedcfb2;
  if (realm.capital === 'Al-Dakar' || realm.stylePack === 'desert-gulf') return isLandmark ? 0xfff3d6 : 0xf4d8a8;
  if (realm.capital === 'Dornell') {
    if (zone.includes('amsterdam')) return h % 2 === 0 ? 0xe7cfc2 : 0xdcc4b7;
    return isLandmark ? 0xffffff : 0xf2ece0;
  }
  if (realm.capital === 'Deburis') return h % 3 === 0 ? 0xe8d2be : 0xf2e4d4;
  if (role === 'market') return 0xfff0d8;
  return 0xffffff;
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
