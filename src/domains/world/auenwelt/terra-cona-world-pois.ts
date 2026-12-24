/**
 * terra-cona-world-pois — Deterministic dry-land 3D blueprints for every realm's
 * `secondaryTowns` and `dungeonsPois` defined in `terra-cona-canonical-world.ts`.
 * Location: src/domains/world/auenwelt/terra-cona-world-pois.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs, NO Math.random / Date.now.
 * Every town and dungeon/POI is anchored on verified dry land near its realm
 * (separated from all 23 capitals and all sibling sites) with style-pack-matched
 * Meshopt assets, clickable IDs, and enterable on-demand interiors/dungeons!
 */

import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import {
  terraConaCityWorldRadius,
  type TerraConaBuildingInstance,
  type TerraConaCityPlaza,
  type TerraConaRoadSegment,
  type TerraConaTreeInstance,
  type TerraConaTreeKind,
} from './terra-cona-metropolis';
import { findNearestTerraConaDryLand, isTerraConaLand } from './terra-cona-v8-relief';

export type TerraConaWorldSiteKind = 'secondary_town' | 'dungeon_poi';

export type TerraConaWorldSite = {
  readonly id: string;
  readonly kind: TerraConaWorldSiteKind;
  readonly name: string;
  readonly roleHint: string;
  readonly realm: string;
  readonly capital: string;
  readonly stylePack: TerraConaStylePackId;
  readonly x: number;
  readonly z: number;
  readonly radiusWu: number;
  readonly primaryAssetId: string;
};

export type TerraConaSiteBlueprint = {
  readonly site: TerraConaWorldSite;
  readonly plaza: TerraConaCityPlaza | null;
  readonly roads: readonly TerraConaRoadSegment[];
  readonly instances: readonly TerraConaBuildingInstance[];
  readonly trees: readonly TerraConaTreeInstance[];
};

const WATERFRONT_INFRA_ASSET_IDS = new Set([
  'infra-city-bridge-arch',
  'infra-quay-wall-stone',
  'p2-jp-harbor-pier',
  'p4-la-lagoon-causeway',
  'p5-af-tropical-pier',
]);

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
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
  const s = raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'site';
}

function treeKindForStyle(stylePack: TerraConaStylePackId): TerraConaTreeKind {
  switch (stylePack) {
    case 'desert-gulf':
    case 'west-africa':
    case 'latam-colonial':
      return 'palm';
    case 'mediterranean':
      return 'cypress';
    case 'nordic-lakes':
    case 'steppe-slavic':
    case 'orkland':
      return 'pine';
    default:
      return 'broadleaf';
  }
}

export function parseSecondaryTownEntries(
  raw: string,
): Array<{ readonly name: string; readonly roleHint: string }> {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(/^([^(]+?)(?:\s*\(([^)]*)\))?$/);
      if (!m) return { name: entry, roleHint: 'Siedlung' };
      return {
        name: (m[1] ?? entry).trim(),
        roleHint: (m[2] ?? 'Siedlung').trim() || 'Siedlung',
      };
    })
    .filter((entry) => entry.name.length > 0);
}

export function parseDungeonPoiEntries(raw: string): string[] {
  return raw
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function pickPoiAssetId(realm: TerraConaRealm, name: string, rng: () => number): string {
  const lower = name.toLowerCase();
  const pickIfExists = (id: string): string | null =>
    TERRA_CONA_ASSET_BY_ID.has(id) ? id : null;

  if (/leuchtturm|kran|hafen|riff/.test(lower)) {
    if (realm.stylePack === 'japan-harbor') return pickIfExists('p2-jp-castle-keep') ?? 'p2-jp-pagoda-tall';
    if (realm.stylePack === 'west-africa') return pickIfExists('p5-af-tower-house-a') ?? 'p5-af-adobe-palace';
    return pickIfExists('p7-lm-portabell-harbor-crane') ?? 'euro-rathaus-bavaria-v1';
  }
  if (/schrein|torii|hain|orakel|steinkreis|elf/.test(lower)) {
    if (realm.stylePack === 'japan-harbor') return pickIfExists('p2-jp-torii-grand') ?? 'p2-jp-pagoda-tall';
    if (realm.stylePack === 'elven-paris') return pickIfExists('p7-lm-elven-spire') ?? 'euro-triumph-gate-v1';
    if (realm.stylePack === 'orkland') return pickIfExists('p7-ork-spiked-gate') ?? 'p7-ork-basalt-citadel';
    if (realm.stylePack === 'west-africa') return pickIfExists('p5-af-adobe-palace') ?? 'p5-af-tower-house-b';
    if (realm.stylePack === 'latam-colonial') return pickIfExists('p4-la-stepped-pyramid') ?? 'p4-la-plaza-church';
    if (realm.stylePack === 'desert-gulf') return pickIfExists('desert-windtower-house-v1') ?? 'euro-cathedral-dome-v1';
    return pickIfExists('p7-lm-elven-spire') ?? 'euro-triumph-gate-v1';
  }
  if (/katakomb|abtei|kapelle|kloster|dom|nekropol|tempel/.test(lower)) {
    if (realm.stylePack === 'latam-colonial') return pickIfExists('p4-la-stepped-pyramid') ?? 'p4-la-plaza-church';
    if (realm.stylePack === 'japan-harbor') return pickIfExists('p2-jp-pagoda-tall') ?? 'p2-jp-torii-grand';
    if (realm.stylePack === 'mediterranean') return pickIfExists('p7-lm-marble-duomo') ?? 'euro-cathedral-dome-v1';
    if (realm.stylePack === 'desert-gulf') return pickIfExists('euro-cathedral-dome-v1') ?? 'desert-windtower-house-v1';
    if (realm.stylePack === 'west-africa') return pickIfExists('p5-af-adobe-palace') ?? 'p5-af-tower-house-a';
    return pickIfExists('euro-cathedral-gothic-v1') ?? 'euro-cathedral-dome-v1';
  }
  if (/pyramide/.test(lower)) return pickIfExists('p4-la-stepped-pyramid') ?? 'p4-la-hill-citadel';
  if (/schmiede|lava|krater|vulkan/.test(lower)) return pickIfExists('p7-ork-foundry-forge') ?? 'p7-ork-basalt-citadel';
  if (/amphitheater|gladiator/.test(lower)) return pickIfExists('medit-amphitheater-v1') ?? 'euro-cathedral-dome-v1';
  if (/fort|burg|wacht|festung|lager|turm|binge|halle|zwerg/.test(lower)) {
    if (realm.stylePack === 'orkland') return pickIfExists('p7-ork-basalt-citadel') ?? 'p7-ork-warhall-grand';
    if (realm.stylePack === 'steppe-slavic') return pickIfExists('p3-st-fortress-gate') ?? 'p3-st-citadel-domes';
    if (realm.stylePack === 'japan-harbor') return pickIfExists('p2-jp-castle-keep') ?? 'p2-jp-pagoda-tall';
    if (realm.stylePack === 'desert-gulf') return pickIfExists('p3-st-fortress-gate') ?? 'desert-windtower-house-v1';
    if (realm.stylePack === 'west-africa') return pickIfExists('p5-af-adobe-palace') ?? 'p5-af-tower-house-a';
    return pickIfExists('p7-lm-dornell-gate') ?? 'euro-rathaus-bavaria-v1';
  }
  if (/karawan|basar/.test(lower)) return pickIfExists('p3-st-caravan-pavilion') ?? 'desert-windtower-house-v1';

  const dryLandmarks = realm.landmarkIds.filter((id) => !WATERFRONT_INFRA_ASSET_IDS.has(id));
  const pool = dryLandmarks.length > 0 ? dryLandmarks : realm.landmarkIds;
  return pool[Math.floor(rng() * pool.length) % pool.length] ?? 'euro-cathedral-gothic-v1';
}

function buildAllSites(): {
  readonly list: readonly TerraConaWorldSite[];
  readonly byId: ReadonlyMap<string, TerraConaWorldSite>;
} {
  const capitalAnchors = new Map<string, { x: number; z: number }>();
  const placedPoints: Array<{ x: number; z: number; minR: number }> = TERRA_CONA_REALMS.map((r) => {
    const plazaR = Math.max(3.6, Math.min(7.2, terraConaCityWorldRadius(r) * 0.145));
    const dry = findNearestTerraConaDryLand(r.capitalX, r.capitalY, 64, 0.35, plazaR);
    capitalAnchors.set(r.capital, { x: dry.x, z: dry.z });
    return {
      x: dry.x,
      z: dry.z,
      minR: Math.max(38, terraConaCityWorldRadius(r) + 4),
    };
  });

  const farEnough = (x: number, z: number, minGap: number): boolean => {
    for (const p of placedPoints) {
      const need = p.minR + minGap;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < need * need) return false;
    }
    return true;
  };

  const pickRegionalDrySpot = (
    realm: TerraConaRealm,
    rng: () => number,
    minGap: number,
    siteRadius: number,
  ): { x: number; z: number } => {
    const cx = realm.realmX;
    const cy = realm.realmY;
    const baseAngle = rng() * Math.PI * 2;
    const isIsland = /insel/i.test(realm.geoType);
    const maxDist = isIsland ? 52 : 92;
    const minDist = isIsland ? 24 : 44;

    // Pass 1: well-separated verified dry land around realm center/capital
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const ang = baseAngle + attempt * 2.39996;
      const ringT = attempt / 64;
      const dist = minDist + ringT * (maxDist - minDist);
      const originX = attempt % 2 === 0 ? realm.capitalX : cx;
      const originZ = attempt % 2 === 0 ? realm.capitalY : cy;
      const tx = Math.max(28, Math.min(972, originX + Math.cos(ang) * dist));
      const tz = Math.max(28, Math.min(972, originZ + Math.sin(ang) * dist));
      if (!isTerraConaLand(tx, tz, 0.3, siteRadius)) continue;
      if (!farEnough(tx, tz, minGap)) continue;
      return { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // Pass 2: wider regional search (still strictly dry land & separated from capitals!)
    for (let attempt = 0; attempt < 96; attempt += 1) {
      const ang = baseAngle + attempt * 1.9;
      const dist = 28 + (attempt / 96) * 86;
      const tx = Math.max(22, Math.min(978, realm.capitalX + Math.cos(ang) * dist));
      const tz = Math.max(22, Math.min(978, realm.capitalY + Math.sin(ang) * dist));
      if (!isTerraConaLand(tx, tz, 0.25, Math.max(1.5, siteRadius * 0.5))) continue;
      if (!farEnough(tx, tz, Math.max(7.5, siteRadius + 1.5))) continue;
      return { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // Pass 3: slightly tighter site-site spacing still clear of ALL capitals
    for (let attempt = 0; attempt < 96; attempt += 1) {
      const ang = baseAngle + attempt * 2.39996;
      const dist = 34 + (attempt / 96) * 90;
      const tx = Math.max(22, Math.min(978, realm.capitalX + Math.cos(ang) * dist));
      const tz = Math.max(22, Math.min(978, realm.capitalY + Math.sin(ang) * dist));
      if (!isTerraConaLand(tx, tz, 0.22, Math.max(1.2, siteRadius * 0.35))) continue;
      if (!farEnough(tx, tz, Math.max(6.5, siteRadius + 1.0))) continue;
      let clearOfCapitals = true;
      for (const r of TERRA_CONA_REALMS) {
        const anchor = capitalAnchors.get(r.capital) ?? { x: r.capitalX, z: r.capitalY };
        const minC = terraConaCityWorldRadius(r) + siteRadius + 2;
        const dx = tx - anchor.x;
        const dz = tz - anchor.z;
        if (dx * dx + dz * dz < minC * minC) {
          clearOfCapitals = false;
          break;
        }
      }
      if (!clearOfCapitals) continue;
      return { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // Fallback: guaranteed nearest dry land pixel near realm capital
    const fallback = findNearestTerraConaDryLand(
      Math.max(24, Math.min(976, realm.capitalX + Math.cos(baseAngle) * 20)),
      Math.max(24, Math.min(976, realm.capitalY + Math.sin(baseAngle) * 20)),
      60,
      0.3,
      Math.max(1.5, siteRadius * 0.5),
    );
    return { x: Math.round(fallback.x * 10) / 10, z: Math.round(fallback.z * 10) / 10 };
  };

  const list: TerraConaWorldSite[] = [];
  const byId = new Map<string, TerraConaWorldSite>();

  for (const realm of TERRA_CONA_REALMS) {
    const realmSlug = slugPart(realm.name);
    const rng = mulberry32(hashSeed(`terra-cona-world-sites-v1:${realm.id}:${realm.name}`));

    const towns = parseSecondaryTownEntries(realm.secondaryTowns);
    towns.forEach((town, idx) => {
      const id = `sec:${realmSlug}:${idx}`;
      const pos = pickRegionalDrySpot(realm, rng, 11, 5.5);
      const dryFabric = realm.fabricIds.filter((a) => !WATERFRONT_INFRA_ASSET_IDS.has(a));
      const primaryAssetId =
        dryFabric[idx % Math.max(1, dryFabric.length)] ??
        realm.fabricIds[0] ??
        'euro-karree-straight-v1';
      const site: TerraConaWorldSite = {
        id,
        kind: 'secondary_town',
        name: town.name,
        roleHint: town.roleHint,
        realm: realm.name,
        capital: realm.capital,
        stylePack: realm.stylePack,
        x: pos.x,
        z: pos.z,
        radiusWu: 8.5,
        primaryAssetId,
      };
      list.push(site);
      byId.set(id, site);
      placedPoints.push({ x: pos.x, z: pos.z, minR: 9.5 });
    });

    const pois = parseDungeonPoiEntries(realm.dungeonsPois);
    pois.forEach((poiName, idx) => {
      const id = `poi:${realmSlug}:${idx}`;
      const pos = pickRegionalDrySpot(realm, rng, 9.5, 4.0);
      const primaryAssetId = pickPoiAssetId(realm, poiName, rng);
      const site: TerraConaWorldSite = {
        id,
        kind: 'dungeon_poi',
        name: poiName,
        roleHint: 'Dungeon / POI',
        realm: realm.name,
        capital: realm.capital,
        stylePack: realm.stylePack,
        x: pos.x,
        z: pos.z,
        radiusWu: 6.5,
        primaryAssetId,
      };
      list.push(site);
      byId.set(id, site);
      placedPoints.push({ x: pos.x, z: pos.z, minR: 7.5 });
    });
  }

  return { list, byId };
}

let cachedSites: {
  readonly list: readonly TerraConaWorldSite[];
  readonly byId: ReadonlyMap<string, TerraConaWorldSite>;
} | null = null;

function ensureSites() {
  if (!cachedSites) cachedSites = buildAllSites();
  return cachedSites;
}

export function listTerraConaWorldSites(): readonly TerraConaWorldSite[] {
  return ensureSites().list;
}

export function terraConaWorldSiteById(id: string): TerraConaWorldSite | null {
  return ensureSites().byId.get(id) ?? null;
}

export function buildTerraConaSiteBlueprint(siteId: string): TerraConaSiteBlueprint | null {
  const site = terraConaWorldSiteById(siteId);
  if (!site) return null;
  const realm = TERRA_CONA_REALMS.find((r) => r.name === site.realm);
  const rng = mulberry32(hashSeed(`tc-site-bp-v1:${site.id}`));
  const treeKind = treeKindForStyle(site.stylePack);

  if (site.kind === 'dungeon_poi') {
    const instances: TerraConaBuildingInstance[] = [
      {
        id: site.id,
        assetId: site.primaryAssetId,
        landmark: true,
        x: 0,
        z: 0,
        rotationRad: rng() * Math.PI * 2,
        scale: 1.15,
        footprintRadius: 2.3,
      },
    ];
    const trees: TerraConaTreeInstance[] = [];
    const treeCount = 3;
    for (let i = 0; i < treeCount; i += 1) {
      const a = (i / treeCount) * Math.PI * 2 + rng() * 0.7;
      const d = 3.8 + rng() * 1.4;
      const lx = Math.cos(a) * d;
      const lz = Math.sin(a) * d;
      if (!isTerraConaLand(site.x + lx, site.z + lz, 0.2, 0.8)) continue;
      trees.push({
        id: `${site.id}:t:${i}`,
        kind: treeKind,
        x: lx,
        z: lz,
        scale: 0.9 + rng() * 0.45,
      });
    }
    return {
      site,
      plaza: { x: 0, z: 0, radius: 2.6 },
      roads: [],
      instances,
      trees,
    };
  }

  // Secondary town: compact dry-land mini-plaza, 1 short cobblestone street, 3–5 Meshopt buildings + biome trees
  const plazaRadius = 2.6;
  const heading = rng() * Math.PI * 2;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const roadPts = [-6.2, -3.1, 0, 3.1, 6.2]
    .map((t) => ({ x: cos * t, z: sin * t }))
    .filter((p) => isTerraConaLand(site.x + p.x, site.z + p.z, 0.22, 1.0));
  const roads: TerraConaRoadSegment[] =
    roadPts.length >= 2
      ? [
          {
            id: `${site.id}:road:0`,
            width: 1.35,
            kind: 'avenue',
            points: roadPts,
          },
        ]
      : [];

  const dryFabric = (realm?.fabricIds ?? []).filter((a) => !WATERFRONT_INFRA_ASSET_IDS.has(a));
  const fabricPool = dryFabric.length > 0 ? dryFabric : [site.primaryAssetId];
  const instances: TerraConaBuildingInstance[] = [];
  const nx = -sin;
  const nz = cos;

  // Primary town building right at the plaza edge
  instances.push({
    id: `${site.id}:0`,
    assetId: site.primaryAssetId,
    landmark: true,
    x: nx * 3.1,
    z: nz * 3.1,
    rotationRad: Math.atan2(-nx, -nz),
    scale: 0.88,
    footprintRadius: 1.45,
  });

  // 3–4 flanking houses along the street (strictly dry-land & non-overlapping)
  const slots: Array<{ t: number; side: number }> = [
    { t: -3.2, side: 1 },
    { t: 3.2, side: 1 },
    { t: -2.4, side: -1 },
    { t: 2.6, side: -1 },
  ];
  for (const slot of slots) {
    const assetId = fabricPool[Math.floor(rng() * fabricPool.length) % fabricPool.length]!;
    const lx = cos * slot.t + nx * slot.side * 2.9;
    const lz = sin * slot.t + nz * slot.side * 2.9;
    if (!isTerraConaLand(site.x + lx, site.z + lz, 0.22, 1.1)) continue;
    const overlaps = instances.some((ex) => {
      const dx = lx - ex.x;
      const dz = lz - ex.z;
      return dx * dx + dz * dz < 2.8 * 2.8;
    });
    if (overlaps) continue;
    instances.push({
      id: `${site.id}:${instances.length}`,
      assetId,
      landmark: false,
      x: lx,
      z: lz,
      rotationRad: Math.atan2(-nx * slot.side, -nz * slot.side),
      scale: 0.72 + rng() * 0.16,
      footprintRadius: 1.15,
    });
  }

  const trees: TerraConaTreeInstance[] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.4 + rng() * 0.5;
    const d = 5.4 + rng() * 1.8;
    const lx = Math.cos(a) * d;
    const lz = Math.sin(a) * d;
    if (!isTerraConaLand(site.x + lx, site.z + lz, 0.2, 0.8)) continue;
    trees.push({
      id: `${site.id}:t:${i}`,
      kind: treeKind,
      x: lx,
      z: lz,
      scale: 0.85 + rng() * 0.4,
    });
  }

  return {
    site,
    plaza: { x: 0, z: 0, radius: plazaRadius },
    roads,
    instances,
    trees,
  };
}
