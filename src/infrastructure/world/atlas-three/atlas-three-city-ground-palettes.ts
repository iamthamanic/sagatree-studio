/**
 * atlas-three-city-ground-palettes — Reference-calibrated city ground & plinth palettes
 * for all 23 Terra Cona capitals / 12 stylePacks + deterministic urban-core terracing.
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts
 */

import type { AtlasWorldHeightfieldSource } from '../../../domains/world/atlas';
import { listTerraConaBlueprintPlaces } from '../../../domains/world/terra-cona';

/** Reference-calibrated city-ground tint hex for all 23 Terra Cona capitals. */
const CAPITAL_CITY_GROUND_TINT: Readonly<Record<string, number>> = {
  Dornell: 0x9c9484,
  Palier: 0xc6c2b6,
  Margheritano: 0xc4b292,
  Uson: 0xc2b194,
  Adakan: 0xbfb094,
  'Al-Dakar': 0xceb68b,
  Qasab: 0xcbb893,
  Kuputh: 0xa89274,
  Fis: 0xb5906c,
  'Shima Bay': 0x7e776c,
  Shulkrag: 0xa89572, // Steppe-Citadel packed golden-tan earth (03-shulkrag.jpg)
  'Biton Axa': 0x4d4640, // Orkland volcanic basalt/ash (19-biton-axa.jpg)
  Chesterbury: 0x8e887a,
  Nurgond: 0x918e86,
  Trapolis: 0xb6b2a6,
  Deburis: 0xa19684,
  Portabell: 0xbba786,
  Walhaven: 0x9b9180,
  Durgai: 0xa99a82,
  Misani: 0xb8b0a0,
  Lanthir: 0xaba08e,
  Kapontano: 0xa69882,
  'Ad Burgum': 0x9f9584,
};

const STYLE_PACK_GROUND_TINT: Readonly<Record<string, number>> = {
  'euro-civic': 0x9e9585,
  'euro-canal': 0x9c9484,
  'elven-paris': 0xc6c2b6,
  'nordic-lakes': 0xb2aea2,
  'port-harbor': 0xbba786,
  mediterranean: 0xc2b194,
  'desert-gulf': 0xceb68b,
  'west-africa': 0xaf9170,
  'japan-harbor': 0x7e776c,
  'steppe-slavic': 0xa89572,
  'latam-colonial': 0xa39782,
  orkland: 0x4d4640,
};

export function resolveCityGroundTintHex(stylePack: string, capital?: string): number {
  if (capital && Object.hasOwn(CAPITAL_CITY_GROUND_TINT, capital)) {
    return CAPITAL_CITY_GROUND_TINT[capital]!;
  }
  return STYLE_PACK_GROUND_TINT[stylePack] ?? 0x9c9484;
}

export function resolveCityPlinthColorHex(stylePack: string, capital?: string): number {
  const base = resolveCityGroundTintHex(stylePack, capital);
  const r = Math.max(0, Math.round(((base >> 16) & 0xff) * 0.82));
  const g = Math.max(0, Math.round(((base >> 8) & 0xff) * 0.81));
  const b = Math.max(0, Math.round((base & 0xff) * 0.79));
  return (r << 16) | (g << 8) | b;
}

type CapitalTerraceAnchor = {
  readonly x: number;
  readonly z: number;
  readonly rInner: number;
  readonly rOuter: number;
  readonly rOuterSq: number;
  readonly baseY: number;
};

type TerraceCache = {
  readonly waterLevel: number;
  readonly anchors: readonly CapitalTerraceAnchor[];
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

const terraceCacheByRelief = new WeakMap<object, TerraceCache>();

function getCapitalTerraceCache(source: AtlasWorldHeightfieldSource): TerraceCache | null {
  const relief = source.baseRelief;
  if (!relief) return null;
  const cached = terraceCacheByRelief.get(relief);
  if (cached && cached.waterLevel === source.waterLevel) return cached;

  const anchors: CapitalTerraceAnchor[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const place of listTerraConaBlueprintPlaces()) {
    if (place.tier !== 'capital') continue;
    const baseY = relief.sampleElevation(place.x, place.z);
    if (!Number.isFinite(baseY) || baseY <= source.waterLevel + 0.35) continue;
    const r = Math.max(18, place.worldRadiusWu);
    const rInner = r * 0.72;
    const rOuter = r * 1.05;
    anchors.push({ x: place.x, z: place.z, rInner, rOuter, rOuterSq: rOuter * rOuter, baseY });
    if (place.x - rOuter < minX) minX = place.x - rOuter;
    if (place.x + rOuter > maxX) maxX = place.x + rOuter;
    if (place.z - rOuter < minZ) minZ = place.z - rOuter;
    if (place.z + rOuter > maxZ) maxZ = place.z + rOuter;
  }

  const built: TerraceCache = { waterLevel: source.waterLevel, anchors, minX, maxX, minZ, maxZ };
  terraceCacheByRelief.set(relief, built);
  return built;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic pure-(wx, wz) urban-core terracing applied to base relief BEFORE
 * user heightfield deltas so chunk borders/LODs stay crack-free, coastal transitions
 * stay continuous (zero vertical cliffs), and live terraforming deltas pass through 1:1.
 */
export function applyUrbanCoreTerracing(
  source: AtlasWorldHeightfieldSource,
  wx: number,
  wz: number,
  rawHeight: number,
): number {
  const relief = source.baseRelief;
  if (!relief || !Number.isFinite(rawHeight)) return rawHeight;
  const wb = source.worldBounds;
  if (wb && (wx < wb.minX || wx > wb.maxX || wz < wb.minZ || wz > wb.maxZ)) return rawHeight;
  const cache = getCapitalTerraceCache(source);
  if (!cache || cache.anchors.length === 0) return rawHeight;
  if (wx < cache.minX || wx > cache.maxX || wz < cache.minZ || wz > cache.maxZ) return rawHeight;

  let wSum = 0;
  let ySum = 0;
  let maxW = 0;
  for (let i = 0; i < cache.anchors.length; i += 1) {
    const a = cache.anchors[i]!;
    const dx = wx - a.x;
    const dz = wz - a.z;
    const dSq = dx * dx + dz * dz;
    if (dSq >= a.rOuterSq) continue;
    const w = 1 - smoothstep01(a.rInner, a.rOuter, Math.sqrt(dSq));
    if (w > 0.0001) {
      wSum += w;
      ySum += w * a.baseY;
      if (w > maxW) maxW = w;
    }
  }
  if (wSum <= 0.0001) return rawHeight;

  const baseElev = relief.sampleElevation(wx, wz);
  if (!Number.isFinite(baseElev)) return rawHeight;
  const shoreFade = smoothstep01(source.waterLevel + 0.2, source.waterLevel + 2.6, baseElev);
  if (shoreFade <= 0.0001) return rawHeight;
  const targetY = ySum / wSum;
  const userDelta = rawHeight - baseElev;
  const blend = maxW * shoreFade * 0.56;
  const terracedBase = baseElev + (targetY - baseElev) * blend;
  return terracedBase + userDelta;
}
