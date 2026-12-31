/**
 * terra-cona-city-blueprint-places — Deterministic dry-land world placement and lookup helpers
 * for all 207 Terra Cona CityBlueprintV1 places (23 capitals + 69 medium + 115 small).
 * Location: src/domains/world/terra-cona/terra-cona-city-blueprint-places.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP, NO Math.random().
 */

import {
  TERRA_CONA_BUILDING_ID_RE,
} from '../atlas/terra-cona-building-edits';
import {
  TERRA_CONA_REALMS,
  type TerraConaRealm,
} from './terra-cona-canonical-world';
import {
  TERRA_CONA_BLUEPRINT_CAPITALS,
  TERRA_CONA_BLUEPRINT_SETTLEMENTS,
} from './terra-cona-city-blueprint-places-data';
import {
  TERRA_CONA_CANONICAL_LAKES,
  findTerraConaLakeIslandOwner,
} from './terra-cona-hydrology';
import {
  TERRA_CONA_RELIEF_WATER_LEVEL,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_SCALE,
  isTerraConaLand,
  sampleTerraConaReliefElevation,
} from './terra-cona-v8-relief';
import { listTerraConaWorldSites } from './terra-cona-world-pois';

export type TerraConaBlueprintPlaceTier = 'capital' | 'medium' | 'small';

export type TerraConaBlueprintPlace = {
  readonly slug: string;
  readonly realmId: number;
  readonly realmName: string;
  readonly realmSlug: string;
  readonly capitalName: string;
  readonly name: string;
  readonly tier: TerraConaBlueprintPlaceTier;
  readonly blueprintFile: string;
  readonly x: number;
  readonly z: number;
  readonly worldRadiusWu: number;
  readonly lotCount: number;
  readonly roleNote: string;
  readonly inspirationShort: string;
};

const WORLD_MARGIN = 18 * TERRA_CONA_WORLD_SCALE;
const WORLD_MAX = TERRA_CONA_RELIEF_WORLD_EXTENT - WORLD_MARGIN;

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isClearOfLakes(x: number, z: number, margin: number): boolean {
  if (findTerraConaLakeIslandOwner(x, z) !== null) return false;
  for (const lake of TERRA_CONA_CANONICAL_LAKES) {
    for (const lb of lake.lobes) {
      const dx = (x - lb.cx) / (lb.rx + margin);
      const dz = (z - lb.cz) / (lb.rz + margin);
      if (dx * dx + dz * dz < 1) return false;
    }
    if (lake.island) {
      const distIsl = Math.hypot(x - lake.island.cx, z - lake.island.cz);
      if (distIsl < lake.island.radius + margin + 2) return false;
    }
  }
  return true;
}

function isNearestRealm(x: number, z: number, realmId: number): boolean {
  let bestId = -1;
  let bestSq = Number.POSITIVE_INFINITY;
  for (const r of TERRA_CONA_REALMS) {
    const dCap = (x - r.capitalX) * (x - r.capitalX) + (z - r.capitalY) * (z - r.capitalY);
    const dMid = (x - r.realmX) * (x - r.realmX) + (z - r.realmY) * (z - r.realmY);
    const score = Math.min(dCap, dMid);
    if (score < bestSq) {
      bestSq = score;
      bestId = r.id;
    }
  }
  return bestId === realmId;
}

function isValidDryLand(x: number, z: number, lakeMargin: number): boolean {
  if (x < WORLD_MARGIN || x > WORLD_MAX || z < WORLD_MARGIN || z > WORLD_MAX) return false;
  if (!isTerraConaLand(x, z)) return false;
  if (sampleTerraConaReliefElevation(x, z) <= TERRA_CONA_RELIEF_WATER_LEVEL + 0.15) return false;
  if (!isClearOfLakes(x, z, lakeMargin)) return false;
  // Require a tiny dry-land halo so settlement rings do not spill into sea/lake pixels.
  const halo = 2.0;
  if (
    !isTerraConaLand(x + halo, z) ||
    !isTerraConaLand(x - halo, z) ||
    !isTerraConaLand(x, z + halo) ||
    !isTerraConaLand(x, z - halo)
  ) {
    return false;
  }
  return true;
}

function findSettlementPosition(
  realm: TerraConaRealm,
  slug: string,
  tier: 'medium' | 'small',
  placed: readonly TerraConaBlueprintPlace[],
  worldSites: readonly { readonly x: number; readonly z: number }[],
): { x: number; z: number } {
  const s = TERRA_CONA_WORLD_SCALE;
  const capMargin = (tier === 'medium' ? 14 : 11) * s;
  const siblingMinDist = (tier === 'medium' ? 7.5 : 5.5) * s;
  const siteMinDist = 6.0 * s;
  const lakeMargin = 3.5 * s;

  const anchorX = (realm.realmX + realm.capitalX) * 0.5;
  const anchorZ = (realm.realmY + realm.capitalY) * 0.5;
  const angleOffset = ((hashString(slug) % 360) * Math.PI) / 180;

  const passesCheck = (
    x: number,
    z: number,
    reqNearestRealm: boolean,
    reqHalo: boolean,
    minSibDist: number,
    minSiteDist: number,
    minCapPad: number,
  ): boolean => {
    if (x < WORLD_MARGIN || x > WORLD_MAX || z < WORLD_MARGIN || z > WORLD_MAX) return false;
    if (reqHalo) {
      if (!isValidDryLand(x, z, lakeMargin)) return false;
    } else {
      if (!isTerraConaLand(x, z)) return false;
      if (sampleTerraConaReliefElevation(x, z) <= TERRA_CONA_RELIEF_WATER_LEVEL + 0.08) return false;
      if (!isClearOfLakes(x, z, Math.max(1.5, lakeMargin - 1.5))) return false;
    }
    if (reqNearestRealm && !isNearestRealm(x, z, realm.id)) return false;

    for (const r of TERRA_CONA_REALMS) {
      const minD = Math.max(12, r.cityRadiusWu + minCapPad);
      if (Math.hypot(x - r.capitalX, z - r.capitalY) < minD) return false;
    }
    for (const site of worldSites) {
      if (Math.hypot(x - site.x, z - site.z) < minSiteDist) return false;
    }
    for (const other of placed) {
      if (other.tier === 'capital') continue;
      const reqD = Math.max(minSibDist, other.tier === 'medium' ? minSibDist : 4.2);
      if (Math.hypot(x - other.x, z - other.z) < reqD) return false;
    }
    return true;
  };

  // Pass 1: strict realm ownership + dry-land halo + full clearances
  const passes = [
    { maxR: 135 * s, stepR: 3.5 * s, reqNearest: true, reqHalo: true, sib: siblingMinDist, site: siteMinDist, capPad: capMargin },
    // Pass 2: coastal/island relaxation (still dry land & lake-safe & clear of capitals/siblings)
    { maxR: 110 * s, stepR: 2.5 * s, reqNearest: true, reqHalo: false, sib: 5.0 * s, site: 4.5 * s, capPad: Math.max(5 * s, capMargin - 5 * s) },
    // Pass 3: wider realm-border relaxation if tiny island realm is crowded
    { maxR: 165 * s, stepR: 3.0 * s, reqNearest: false, reqHalo: false, sib: 4.4 * s, site: 4.0 * s, capPad: 4 * s },
  ];

  const centers: ReadonlyArray<readonly [number, number]> = [
    [anchorX, anchorZ],
    [realm.realmX, realm.realmY],
    [realm.capitalX, realm.capitalY],
  ];

  for (const pass of passes) {
    for (const [cx, cz] of centers) {
      for (let r = pass.stepR * 2; r <= pass.maxR; r += pass.stepR) {
        const steps = Math.max(12, Math.round((2 * Math.PI * r) / (6 * s)));
        for (let i = 0; i < steps; i += 1) {
          const theta = angleOffset + (i / steps) * Math.PI * 2;
          const x = cx + Math.cos(theta) * r;
          const z = cz + Math.sin(theta) * r;
          if (passesCheck(x, z, pass.reqNearest, pass.reqHalo, pass.sib, pass.site, pass.capPad)) {
            return { x: round2(x), z: round2(z) };
          }
        }
      }
    }
  }

  // Last-resort guaranteed dry-land fallback clear of capitals and siblings >= 4.0 * s wu
  for (let r = 4 * s; r <= 320 * s; r += 2.5 * s) {
    const steps = Math.max(16, Math.round((2 * Math.PI * r) / (5 * s)));
    for (let i = 0; i < steps; i += 1) {
      const theta = angleOffset + (i / steps) * Math.PI * 2;
      const x = realm.capitalX + Math.cos(theta) * r;
      const z = realm.capitalY + Math.sin(theta) * r;
      if (passesCheck(x, z, false, false, 4.1 * s, 3.0 * s, 2.0 * s)) {
        return { x: round2(x), z: round2(z) };
      }
    }
  }

  return { x: round2(realm.capitalX), z: round2(realm.capitalY) };
}

let cachedPlaces: readonly TerraConaBlueprintPlace[] | null = null;
let cachedBySlug: Map<string, TerraConaBlueprintPlace> | null = null;
let cachedByCapital: Map<string, TerraConaBlueprintPlace> | null = null;

function ensureCatalog(): readonly TerraConaBlueprintPlace[] {
  if (cachedPlaces) return cachedPlaces;

  const realmById = new Map<number, TerraConaRealm>();
  for (const r of TERRA_CONA_REALMS) realmById.set(r.id, r);

  const worldSites = listTerraConaWorldSites();
  const placed: TerraConaBlueprintPlace[] = [];

  for (const [realmId, slug, name, realmName, file, lotCount, inspirationShort] of TERRA_CONA_BLUEPRINT_CAPITALS) {
    const realm = realmById.get(realmId);
    if (!realm) continue;
    placed.push({
      slug,
      realmId,
      realmName,
      realmSlug: slug,
      capitalName: realm.capital,
      name,
      tier: 'capital',
      blueprintFile: file,
      x: realm.capitalX,
      z: realm.capitalY,
      worldRadiusWu: realm.cityRadiusWu,
      lotCount,
      roleNote: realm.styleNote,
      inspirationShort,
    });
  }

  for (const [realmId, slug, realmSlug, name, tier, file, lotCount, inspirationShort, roleNote] of TERRA_CONA_BLUEPRINT_SETTLEMENTS) {
    const realm = realmById.get(realmId);
    if (!realm) continue;
    const pos = findSettlementPosition(realm, slug, tier, placed, worldSites);
    placed.push({
      slug,
      realmId,
      realmName: realm.name,
      realmSlug,
      capitalName: realm.capital,
      name,
      tier,
      blueprintFile: file,
      x: pos.x,
      z: pos.z,
      worldRadiusWu: tier === 'medium' ? 13 : 8.5,
      lotCount,
      roleNote,
      inspirationShort,
    });
  }

  cachedPlaces = placed;
  cachedBySlug = new Map(placed.map((p) => [p.slug, p]));
  cachedByCapital = new Map(
    placed
      .filter((p) => p.tier === 'capital')
      .map((p) => [p.capitalName.toLowerCase(), p]),
  );
  return cachedPlaces;
}

export function listTerraConaBlueprintPlaces(): readonly TerraConaBlueprintPlace[] {
  return ensureCatalog();
}

export function terraConaBlueprintPlaceBySlug(slug: string): TerraConaBlueprintPlace | undefined {
  ensureCatalog();
  return cachedBySlug?.get(slug);
}

export function terraConaCapitalBlueprintByCapitalName(
  capital: string,
): TerraConaBlueprintPlace | undefined {
  ensureCatalog();
  return cachedByCapital?.get(capital.trim().toLowerCase());
}

export function listTerraConaBlueprintPlacesByRealm(
  realmId: number,
): readonly TerraConaBlueprintPlace[] {
  return ensureCatalog().filter((p) => p.realmId === realmId);
}

/**
 * Single canonical camera-to-city resolver shared by proximity 3D streaming
 * and `Stadtplan` auto-detection (e.g. camera over Kapontano -> `18-kapontano`).
 */
export function resolveTerraConaCityUnderCamera(
  cameraX: number,
  cameraZ: number,
  span: number,
  options?: {
    readonly maxCapitalSpan?: number;
    readonly maxSecondarySpan?: number;
    readonly capitalReachWu?: number;
    readonly secondaryReachWu?: number;
  },
): TerraConaBlueprintPlace | null {
  const maxCapSpan = options?.maxCapitalSpan ?? 240;
  const maxSecSpan = options?.maxSecondarySpan ?? 145;
  if (span > Math.max(maxCapSpan, maxSecSpan)) return null;
  const capReach = options?.capitalReachWu ?? 88;
  const secReach = options?.secondaryReachWu ?? 42;
  const places = ensureCatalog();
  let best: TerraConaBlueprintPlace | null = null;
  let bestScore = Infinity;
  for (const place of places) {
    if (place.tier === 'capital' && span > maxCapSpan) continue;
    if (place.tier !== 'capital' && span > maxSecSpan) continue;
    const dist = Math.hypot(place.x - cameraX, place.z - cameraZ);
    const limit = place.tier === 'capital' ? Math.max(capReach, place.worldRadiusWu * 1.45) : secReach;
    if (dist > limit) continue;
    // Prefer capitals within their metropolitan radius so edge lots never flip to adjacent villages.
    const score =
      place.tier === 'capital' && dist <= Math.max(46, place.worldRadiusWu * 1.2)
        ? dist * 0.42
        : dist;
    if (score < bestScore) {
      bestScore = score;
      best = place;
    }
  }
  return best;
}

function sanitizeIdPart(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'item';
}

/**
 * Produces a strictly space-safe, immutable building ID valid against `TERRA_CONA_BUILDING_ID_RE`
 * and directly compatible with `terraConaBuildingKey()` / `buildTerraConaBuildingInteriorDoc()`.
 */
export function makeCityBlueprintBuildingId(placeSlug: string, elementId: string): string {
  const safePlace = sanitizeIdPart(placeSlug);
  const safeElement = sanitizeIdPart(elementId);
  const candidate = `cb:${safePlace}:${safeElement}`;
  if (candidate.length <= 96 && TERRA_CONA_BUILDING_ID_RE.test(candidate)) {
    return candidate;
  }
  const hash = hashString(`${placeSlug}\0${elementId}`).toString(16).padStart(8, '0');
  const maxPlace = Math.max(8, Math.min(safePlace.length, 32));
  const maxElem = Math.max(8, 96 - 3 - maxPlace - 1 - 9);
  const trimmed = `cb:${safePlace.slice(0, maxPlace)}:${safeElement.slice(0, maxElem)}-${hash}`;
  return trimmed.slice(0, 96);
}
