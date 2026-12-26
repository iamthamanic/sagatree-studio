/**
 * terra-cona-world-pois — Deterministic, topologically placed 3D blueprints for every realm's
 * `secondaryTowns` and `dungeonsPois` defined in `terra-cona-canonical-world.ts`.
 * Location: src/domains/world/auenwelt/terra-cona-world-pois.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs, NO Math.random / Date.now.
 * Every town and dungeon/POI is anchored according to its topology (lake sanctuary islands
 * intentionally sit on raised dry islands surrounded by canonical lake water; river, coastal,
 * mountain/volcano, and inland sites anchor on verified dry land clear of all 23 capitals
 * and sibling sites) with style-pack-matched Meshopt landmark assets, clickable IDs, and
 * enterable on-demand interiors/dungeons!
 */

import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_GEOGRAPHY,
  TERRA_CONA_REALMS,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import {
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_CANONICAL_RIVERS,
  distanceToTerraConaRiver,
  findTerraConaLakeById,
  type TerraConaCanonicalRiver,
} from './terra-cona-hydrology';
import {
  terraConaCityWorldRadius,
  type TerraConaBuildingInstance,
  type TerraConaCityPlaza,
  type TerraConaRoadSegment,
  type TerraConaTreeInstance,
  type TerraConaTreeKind,
} from './terra-cona-metropolis';
import {
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_SCALE,
  findNearestTerraConaDryLand,
  isTerraConaLand,
  sampleTerraConaReliefElevation,
} from './terra-cona-v8-relief';

export type TerraConaWorldSiteKind = 'secondary_town' | 'dungeon_poi';
export type TerraConaPoiTopologyClass =
  | 'lake_island'
  | 'river'
  | 'mountain_volcano'
  | 'coastal'
  | 'inland';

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
      return 'pine';
    case 'orkland':
      return 'volcanic';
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

export function isValidPoiLandmarkAsset(assetId: string): boolean {
  const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
  return def !== undefined && def.role === 'landmark';
}

export function classifyTerraConaPoiTopology(name: string): TerraConaPoiTopologyClass {
  const lower = name.toLowerCase();
  if (/insel.*(see|edal)|seegeist/.test(lower)) return 'lake_island';
  if (/astrom|glastar|silvesse|elvenach|zinn|katamas|delta/.test(lower)) return 'river';
  if (/alpal|kulria|tomarak|dunkelkamm|fusai|nordgrat|zwerg|gletscher|krater|vulkan|lava|gipfel|pass/.test(lower)) {
    return 'mountain_volcano';
  }
  if (/leuchtturm|bucht|klippen|riff|piratengrotte|polder|deich|versunkene.*(stadt|kapelle)|fjord/.test(lower)) {
    return 'coastal';
  }
  return 'inland';
}

function findMatchingRiver(name: string): TerraConaCanonicalRiver | null {
  const lower = name.toLowerCase();
  if (lower.includes('astrom')) return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-astrom') ?? null;
  if (lower.includes('glastar')) return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-glastar') ?? null;
  if (lower.includes('silvesse')) return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-silvesse') ?? null;
  if (lower.includes('elvenach')) return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-elvenach') ?? null;
  if (lower.includes('zinn')) return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-zinn') ?? null;
  if (lower.includes('katamas') || lower.includes('delta')) {
    return TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === 'geo-katamas') ?? null;
  }
  return null;
}

function findMatchingMountainFeature(realm: TerraConaRealm, name: string): { readonly x: number; readonly z: number } | null {
  const lower = name.toLowerCase();
  const findGeo = (id: string) => {
    const f = TERRA_CONA_GEOGRAPHY.find((g) => g.id === id);
    return f ? { x: f.x, z: f.y } : null;
  };
  if (lower.includes('alpal')) return findGeo('geo-alpalan');
  if (lower.includes('kulria')) return findGeo('geo-kulria');
  if (lower.includes('tomarak')) return findGeo('geo-tomarak');
  if (lower.includes('dunkelkamm')) return findGeo('geo-dunkelkamm');
  if (lower.includes('fusai')) return findGeo('geo-fusai');
  if (lower.includes('nordgrat')) return findGeo('geo-nordgrat');
  if (realm.name === 'Raudanor' || realm.name === 'Beonis') return findGeo('geo-alpalan');
  if (realm.name === 'Warnock') return findGeo('geo-tomarak');
  if (realm.name === 'Marosan') return findGeo('geo-fusai');
  return null;
}

export function distanceToRiverPolylineWu(river: TerraConaCanonicalRiver, x: number, z: number): number {
  return distanceToTerraConaRiver(river.id, x, z);
}

function isInlandHydrologyWater(x: number, z: number): boolean {
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const l = TERRA_CONA_CANONICAL_LAKES[i]!;
    const nx = (x - l.cx) / (l.rx * 1.35);
    const nz = (z - l.cz) / (l.rz * 1.35);
    if (nx * nx + nz * nz <= 1.0) return true;
  }
  for (let i = 0; i < TERRA_CONA_CANONICAL_RIVERS.length; i += 1) {
    const r = TERRA_CONA_CANONICAL_RIVERS[i]!;
    if (distanceToTerraConaRiver(r.id, x, z) <= r.bankWidthWu + 1.5) return true;
  }
  return false;
}

/** True when `(x, z)` lies within `maxDistWu` of open ocean water (excludes inland lakes & rivers). */
export function isNearCoastlineWu(x: number, z: number, maxDistWu = 15): boolean {
  const dirs = 12;
  for (let d = 3; d <= maxDistWu; d += 3) {
    for (let i = 0; i < dirs; i += 1) {
      const a = (i / dirs) * Math.PI * 2;
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      if (isInlandHydrologyWater(sx, sz)) continue;
      if (sampleTerraConaReliefElevation(sx, sz) < 0.0) {
        return true;
      }
    }
  }
  return false;
}

function pickPoiAssetId(realm: TerraConaRealm, name: string, rng: () => number): string {
  const lower = name.toLowerCase();
  const pickLandmark = (...ids: string[]): string => {
    for (const id of ids) {
      if (isValidPoiLandmarkAsset(id)) return id;
    }
    return 'euro-cathedral-gothic-v1';
  };

  if (/insel.*(see|edal)|seegeist/.test(lower)) {
    return pickLandmark('p7-lm-elven-spire', 'euro-cathedral-gothic-v1');
  }
  // Sacred/temple/dungeon interiors BEFORE harbor/reef keywords so e.g. `Unterwasser-Riff-Tempel` gets a temple, not a crane!
  if (/katakomb|abtei|kapelle|kloster|dom|nekropol|tempel|höhle|grotte|mine/.test(lower)) {
    if (realm.stylePack === 'latam-colonial') return pickLandmark('p4-la-stepped-pyramid', 'p4-la-plaza-church');
    if (realm.stylePack === 'japan-harbor') return pickLandmark('p2-jp-pagoda-tall', 'p2-jp-torii-grand');
    if (realm.stylePack === 'mediterranean') return pickLandmark('p7-lm-marble-duomo', 'euro-cathedral-dome-v1');
    if (realm.stylePack === 'desert-gulf') return pickLandmark('euro-cathedral-dome-v1', 'p3-st-fortress-gate');
    if (realm.stylePack === 'west-africa') return pickLandmark('p5-af-adobe-palace', 'euro-cathedral-gothic-v1');
    if (realm.stylePack === 'orkland') return pickLandmark('p7-ork-basalt-citadel', 'p7-ork-warhall-grand');
    return pickLandmark('euro-cathedral-gothic-v1', 'euro-cathedral-dome-v1');
  }
  if (/leuchtturm|kran|hafen|riff/.test(lower)) {
    if (realm.stylePack === 'japan-harbor') return pickLandmark('p2-jp-castle-keep', 'p2-jp-pagoda-tall');
    return pickLandmark('p7-lm-portabell-harbor-crane', 'euro-cathedral-dome-v1');
  }
  if (/schrein|torii|hain|orakel|steinkreis|quelle|elf/.test(lower)) {
    if (realm.stylePack === 'japan-harbor') return pickLandmark('p2-jp-torii-grand', 'p2-jp-pagoda-tall');
    if (realm.stylePack === 'elven-paris') return pickLandmark('p7-lm-elven-spire', 'euro-triumph-gate-v1');
    if (realm.stylePack === 'orkland') return pickLandmark('p7-ork-spiked-gate', 'p7-ork-basalt-citadel');
    if (realm.stylePack === 'west-africa') return pickLandmark('p5-af-adobe-palace', 'euro-cathedral-dome-v1');
    if (realm.stylePack === 'latam-colonial') return pickLandmark('p4-la-stepped-pyramid', 'p4-la-plaza-church');
    if (realm.stylePack === 'desert-gulf') return pickLandmark('euro-cathedral-dome-v1', 'p3-st-fortress-gate');
    return pickLandmark('p7-lm-elven-spire', 'euro-triumph-gate-v1');
  }
  if (/pyramide/.test(lower)) return pickLandmark('p4-la-stepped-pyramid', 'p4-la-hill-citadel');
  if (/schmiede|lava|krater|vulkan/.test(lower)) return pickLandmark('p7-ork-foundry-forge', 'p7-ork-basalt-citadel');
  if (/amphitheater|gladiator/.test(lower)) return pickLandmark('medit-amphitheater-v1', 'euro-cathedral-dome-v1');
  if (/fort|burg|wacht|festung|lager|turm|binge|halle|zwerg|ruine|pass|polder/.test(lower)) {
    if (realm.stylePack === 'orkland') return pickLandmark('p7-ork-basalt-citadel', 'p7-ork-warhall-grand');
    if (realm.stylePack === 'steppe-slavic') return pickLandmark('p3-st-fortress-gate', 'p3-st-citadel-domes');
    if (realm.stylePack === 'japan-harbor') return pickLandmark('p2-jp-castle-keep', 'p2-jp-pagoda-tall');
    if (realm.stylePack === 'desert-gulf') return pickLandmark('p3-st-fortress-gate', 'euro-cathedral-dome-v1');
    if (realm.stylePack === 'west-africa') return pickLandmark('p5-af-adobe-palace', 'euro-cathedral-gothic-v1');
    return pickLandmark('p7-lm-dornell-gate', 'euro-cathedral-gothic-v1');
  }
  if (/karawan|basar/.test(lower)) return pickLandmark('p3-st-fortress-gate', 'euro-cathedral-dome-v1');

  // Strictly role === 'landmark' only (ZERO residential fabric or town hall on dungeon POIs!)
  const poiLandmarks = realm.landmarkIds.filter(
    (id) => isValidPoiLandmarkAsset(id) && !WATERFRONT_INFRA_ASSET_IDS.has(id) && id !== 'euro-rathaus-bavaria-v1',
  );
  if (poiLandmarks.length > 0) {
    return poiLandmarks[Math.floor(rng() * poiLandmarks.length) % poiLandmarks.length]!;
  }
  const anyLandmarks = realm.landmarkIds.filter((id) => isValidPoiLandmarkAsset(id));
  return anyLandmarks[0] ?? 'euro-cathedral-gothic-v1';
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
    const s = TERRA_CONA_WORLD_SCALE;
    const min28 = 28 * s;
    const max972 = TERRA_CONA_RELIEF_WORLD_EXTENT - min28;
    const min22 = 22 * s;
    const max978 = TERRA_CONA_RELIEF_WORLD_EXTENT - min22;
    const min24 = 24 * s;
    const max976 = TERRA_CONA_RELIEF_WORLD_EXTENT - min24;
    const cx = realm.realmX;
    const cy = realm.realmY;
    const baseAngle = rng() * Math.PI * 2;
    const isIsland = /insel/i.test(realm.geoType);
    const maxDist = (isIsland ? 52 : 92) * s;
    const minDist = (isIsland ? 24 : 44) * s;

    // Pass 1: well-separated verified dry land around realm center/capital
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const ang = baseAngle + attempt * 2.39996;
      const ringT = attempt / 64;
      const dist = minDist + ringT * (maxDist - minDist);
      const originX = attempt % 2 === 0 ? realm.capitalX : cx;
      const originZ = attempt % 2 === 0 ? realm.capitalY : cy;
      const tx = Math.max(min28, Math.min(max972, originX + Math.cos(ang) * dist));
      const tz = Math.max(min28, Math.min(max972, originZ + Math.sin(ang) * dist));
      if (!isTerraConaLand(tx, tz, 0.3, siteRadius)) continue;
      if (!farEnough(tx, tz, minGap)) continue;
      return { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // Pass 2: wider regional search (still strictly dry land & separated from capitals!)
    for (let attempt = 0; attempt < 96; attempt += 1) {
      const ang = baseAngle + attempt * 1.9;
      const dist = (28 + (attempt / 96) * 86) * s;
      const tx = Math.max(min22, Math.min(max978, realm.capitalX + Math.cos(ang) * dist));
      const tz = Math.max(min22, Math.min(max978, realm.capitalY + Math.sin(ang) * dist));
      if (!isTerraConaLand(tx, tz, 0.25, Math.max(1.5, siteRadius * 0.5))) continue;
      if (!farEnough(tx, tz, Math.max(7.5, siteRadius + 1.5))) continue;
      return { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // Pass 3: slightly tighter site-site spacing still clear of ALL capitals
    for (let attempt = 0; attempt < 96; attempt += 1) {
      const ang = baseAngle + attempt * 2.39996;
      const dist = (34 + (attempt / 96) * 90) * s;
      const tx = Math.max(min22, Math.min(max978, realm.capitalX + Math.cos(ang) * dist));
      const tz = Math.max(min22, Math.min(max978, realm.capitalY + Math.sin(ang) * dist));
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
      Math.max(min24, Math.min(max976, realm.capitalX + Math.cos(baseAngle) * 20 * s)),
      Math.max(min24, Math.min(max976, realm.capitalY + Math.sin(baseAngle) * 20 * s)),
      60 * s,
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
      const topo = classifyTerraConaPoiTopology(poiName);
      let pos: { x: number; z: number } | null = null;
      let radiusWu = 6.5;

      // 1) Lake sanctuary islands — anchored directly on their real water-ringed lake island!
      if (topo === 'lake_island') {
        const lower = poiName.toLowerCase();
        const lake = lower.includes('edal')
          ? findTerraConaLakeById('geo-edal-see')
          : lower.includes('seegeist') || lower.includes('sinobellen')
            ? findTerraConaLakeById('geo-sinobellen')
            : null;
        if (lake?.island) {
          pos = { x: lake.island.cx, z: lake.island.cz };
          radiusWu = Math.min(3.6, lake.island.radius * 0.78);
        }
      }

      // 2) River / bridge / source / delta POIs — placed on a dry bank near the named canonical river
      if (!pos && topo === 'river') {
        const river = findMatchingRiver(poiName);
        if (river) {
          const isSource = /quell/i.test(poiName);
          const isDelta = /delta/i.test(poiName);
          const basePts = isSource
            ? [river.points[0]!]
            : isDelta
              ? [river.points[river.points.length - 1]!]
              : river.points;
          for (const checkR of [2.0, 1.6]) {
            for (const [bx, bz] of basePts) {
              for (const rad of [5.0, 7.0, 9.0, 11.0]) {
                for (let a = 0; a < 24; a += 1) {
                  const ang = (a / 24) * Math.PI * 2 + idx * 0.4;
                  const tx = bx + Math.cos(ang) * rad;
                  const tz = bz + Math.sin(ang) * rad;
                  if (!isTerraConaLand(tx, tz, 0.35, checkR)) continue;
                  if (distanceToTerraConaRiver(river.id, tx, tz) > 12) continue;
                  if (!farEnough(tx, tz, 5.0)) continue;
                  pos = { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
                  break;
                }
                if (pos) break;
              }
              if (pos) break;
            }
            if (pos) break;
          }
        }
      }

      // 3) Mountain / dwarf / volcano / mine / peak POIs — elevated dry ground near matching feature
      if (!pos && topo === 'mountain_volcano') {
        const feat = findMatchingMountainFeature(realm, poiName);
        if (feat) {
          let best: { x: number; z: number; e: number } | null = null;
          const m20 = 20 * TERRA_CONA_WORLD_SCALE;
          const mMax = TERRA_CONA_RELIEF_WORLD_EXTENT - m20;
          for (let rad = 4 * TERRA_CONA_WORLD_SCALE; rad <= 52 * TERRA_CONA_WORLD_SCALE; rad += 6 * TERRA_CONA_WORLD_SCALE) {
            for (let a = 0; a < 16; a += 1) {
              const ang = (a / 16) * Math.PI * 2 + idx * 0.3;
              const tx = Math.max(m20, Math.min(mMax, feat.x + Math.cos(ang) * rad));
              const tz = Math.max(m20, Math.min(mMax, feat.z + Math.sin(ang) * rad));
              if (!isTerraConaLand(tx, tz, 0.5, 1.2)) continue;
              if (!farEnough(tx, tz, 6.5)) continue;
              const e = sampleTerraConaReliefElevation(tx, tz);
              if (!best || e > best.e) {
                best = { x: tx, z: tz, e };
              }
            }
            if (best && best.e >= 14.0) break;
          }
          if (best) {
            pos = { x: Math.round(best.x * 10) / 10, z: Math.round(best.z * 10) / 10 };
          }
        }
      }

      // 4) Coastal / bay / reef / lighthouse / cliff / polder POIs — dry ocean shoreline near water
      if (!pos && topo === 'coastal') {
        const baseAngle = rng() * Math.PI * 2;
        const c20 = 20 * TERRA_CONA_WORLD_SCALE;
        const cMax = TERRA_CONA_RELIEF_WORLD_EXTENT - c20;
        for (const checkR of [2.0, 1.6]) {
          for (let attempt = 0; attempt < 128; attempt += 1) {
            const ang = baseAngle + attempt * 2.39996;
            const dist = (16 + (attempt / 128) * 90) * TERRA_CONA_WORLD_SCALE;
            const tx = Math.max(c20, Math.min(cMax, realm.capitalX + Math.cos(ang) * dist));
            const tz = Math.max(c20, Math.min(cMax, realm.capitalY + Math.sin(ang) * dist));
            if (!isTerraConaLand(tx, tz, 0.25, checkR)) continue;
            if (!isNearCoastlineWu(tx, tz, 15 * TERRA_CONA_WORLD_SCALE)) continue;
            if (!farEnough(tx, tz, 7.0)) continue;
            pos = { x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 };
            break;
          }
          if (pos) break;
        }
      }

      // 5) Fallback / inland dry spot
      if (!pos) {
        pos = pickRegionalDrySpot(realm, rng, 9.5, 4.0);
      }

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
        radiusWu,
        primaryAssetId,
      };
      list.push(site);
      byId.set(id, site);
      placedPoints.push({ x: pos.x, z: pos.z, minR: Math.max(4.5, radiusWu + 1.0) });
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
    const isIslandSite = site.radiusWu <= 4.0;
    const instances: TerraConaBuildingInstance[] = [
      {
        id: site.id,
        assetId: site.primaryAssetId,
        landmark: true,
        x: 0,
        z: 0,
        rotationRad: rng() * Math.PI * 2,
        scale: isIslandSite ? 1.05 : 1.15,
        footprintRadius: isIslandSite ? 1.8 : 2.3,
      },
    ];
    const trees: TerraConaTreeInstance[] = [];
    const treeCount = isIslandSite ? 2 : 3;
    for (let i = 0; i < treeCount; i += 1) {
      const a = (i / treeCount) * Math.PI * 2 + rng() * 0.7;
      const d = isIslandSite ? 2.8 + rng() * 0.7 : 3.8 + rng() * 1.4;
      const lx = Math.cos(a) * d;
      const lz = Math.sin(a) * d;
      if (!isTerraConaLand(site.x + lx, site.z + lz, 0.25, 0.55)) continue;
      trees.push({
        id: `${site.id}:t:${i}`,
        kind: treeKind,
        x: lx,
        z: lz,
        scale: isIslandSite ? 0.78 + rng() * 0.28 : 0.9 + rng() * 0.45,
      });
    }
    return {
      site,
      plaza: { x: 0, z: 0, radius: isIslandSite ? 1.9 : 2.6 },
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
