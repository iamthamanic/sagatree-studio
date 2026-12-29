/**
 * atlas-zone-planner — Citystate-Metropolis road-snapped district zoning, all 12
 * `TerraConaStylePackId` packs (54 real textured Meshy GLBs), and fail-closed 100%
 * GM manual-edit protection on restyle / update / delete (#1500 / #1485 Slice 2).
 * Location: src/domains/world/atlas/atlas-zone-planner.ts
 *
 * Pure domain — zero React, Three.js, DOM, or HTTP imports.
 */
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  type TerraConaStylePackId,
} from '../terra-cona';
import { extractSettlementGeneratorMeta } from './settlement-forge-workflow';
import {
  TERRA_CONA_EDITS_COORD_SCALE_VERSION,
  TERRA_CONA_EDITS_MAX_COORD,
  TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS,
  emptyTerraConaBuildingEdits,
  isValidTerraConaBuildingId,
  parseTerraConaCustomBuilding,
  type TerraConaBuildingEditsState,
  type TerraConaCustomBuilding,
} from './terra-cona-building-edits';
import type { UnifiedCanvasDoc, UnifiedCanvasStroke } from './unified-canvas-doc';

export type AtlasDistrictZoneMode = 'road_strip' | 'polygon';
export type AtlasDistrictZoneDensity = 'sparse' | 'balanced' | 'dense';

export const ATLAS_DISTRICT_ZONE_MODES: readonly AtlasDistrictZoneMode[] = ['road_strip', 'polygon'];
export const ATLAS_DISTRICT_ZONE_DENSITIES: readonly AtlasDistrictZoneDensity[] = ['sparse', 'balanced', 'dense'];

export const ATLAS_STYLE_PACK_IDS: readonly TerraConaStylePackId[] = [
  'euro-civic',
  'euro-canal',
  'mediterranean',
  'desert-gulf',
  'japan-harbor',
  'steppe-slavic',
  'latam-colonial',
  'west-africa',
  'orkland',
  'elven-paris',
  'nordic-lakes',
  'port-harbor',
];

const STYLE_PACK_SET: ReadonlySet<string> = new Set(ATLAS_STYLE_PACK_IDS);
const ZONE_MODE_SET: ReadonlySet<string> = new Set(ATLAS_DISTRICT_ZONE_MODES);
const ZONE_DENSITY_SET: ReadonlySet<string> = new Set(ATLAS_DISTRICT_ZONE_DENSITIES);
const RESERVED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
export const MAX_ATLAS_DISTRICT_ZONES = 128;
const MAX_ZONE_POINTS = 64;
const MAX_ZONE_LOTS = 64;
const MAX_LOT_SCAN = MAX_ZONE_LOTS * 4;

const DENSITY_SPACING: Readonly<Record<AtlasDistrictZoneDensity, number>> = {
  sparse: 1.55,
  balanced: 1.15,
  dense: 0.92,
};

export type AtlasDistrictZone = {
  readonly id: string;
  readonly name?: string;
  readonly mode: AtlasDistrictZoneMode;
  readonly points: readonly (readonly [number, number])[];
  readonly snappedRoadId?: string;
  readonly stylePack: TerraConaStylePackId;
  readonly density: AtlasDistrictZoneDensity;
  readonly buildingIds: readonly string[];
  readonly protectedBaselines?: Readonly<Record<string, string>>;
  readonly secret?: boolean;
  readonly floorLevel?: number;
};

export type AtlasPlannedZoneLot = {
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly widthWu: number;
  readonly depthWu: number;
  readonly scale: number;
  readonly assetId: string;
  readonly valid: boolean;
  readonly rejectReason?: 'water' | 'road' | 'overlap' | 'bounds';
};

export type AtlasZonePreviewResult = {
  readonly lots: readonly AtlasPlannedZoneLot[];
  readonly validCount: number;
  readonly rejectedCount: number;
  readonly snappedRoadId: string | null;
};

const isFin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (v: number): number => { const n = Math.round(v * 100) / 100; return n === 0 ? 0 : n; };
const r3 = (v: number): number => { const n = Math.round(v * 1000) / 1000; return n === 0 ? 0 : n; };

function wrapAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  const wrapped = ((((rad + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return r3(Math.max(-Math.PI, Math.min(Math.PI, wrapped)));
}

function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const STYLE_PACK_ASSET_CACHE = new Map<TerraConaStylePackId, readonly string[]>();

/** Resolve all 12 `TerraConaStylePackId` packs strictly to real textured Meshy fabric GLBs (zero `rk-*`). */
export function resolveStylePackMeshyAssets(stylePack: TerraConaStylePackId): readonly string[] {
  const cached = STYLE_PACK_ASSET_CACHE.get(stylePack);
  if (cached) return cached;
  const ids = new Set<string>();
  for (const realm of TERRA_CONA_REALMS) {
    if (realm.stylePack === stylePack) {
      for (const fid of realm.fabricIds) {
        if (!fid.startsWith('rk-') && TERRA_CONA_ASSET_BY_ID.has(fid)) ids.add(fid);
      }
    }
  }
  if (ids.size === 0) {
    for (const fallback of ['euro-karree-straight-v1', 'euro-karree-straight-v2', 'euro-karree-corner-90']) {
      if (TERRA_CONA_ASSET_BY_ID.has(fallback)) ids.add(fallback);
    }
  }
  const out = [...ids];
  STYLE_PACK_ASSET_CACHE.set(stylePack, out);
  return out;
}

export function isValidAtlasStylePackId(raw: unknown): raw is TerraConaStylePackId {
  return typeof raw === 'string' && STYLE_PACK_SET.has(raw);
}

export function parseAtlasDistrictZone(raw: unknown): AtlasDistrictZone | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 96 || RESERVED_KEYS.has(r.id)) return null;
  if (typeof r.mode !== 'string' || !ZONE_MODE_SET.has(r.mode)) return null;
  if (!isValidAtlasStylePackId(r.stylePack)) return null;
  if (typeof r.density !== 'string' || !ZONE_DENSITY_SET.has(r.density)) return null;
  if (!Array.isArray(r.points) || r.points.length < 2 || r.points.length > MAX_ZONE_POINTS) return null;
  const points: Array<readonly [number, number]> = [];
  for (const pt of r.points) {
    if (!Array.isArray(pt) || pt.length < 2 || !isFin(pt[0]) || !isFin(pt[1])) return null;
    if (Math.abs(pt[0]) > 50000 || Math.abs(pt[1]) > 50000) return null;
    points.push([r2(pt[0]), r2(pt[1])]);
  }
  const buildingIds = Array.isArray(r.buildingIds)
    ? r.buildingIds
        .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 96 && !RESERVED_KEYS.has(id))
        .slice(0, MAX_ZONE_LOTS * 2)
    : [];
  let protectedBaselines: Record<string, string> | undefined;
  if (r.protectedBaselines && typeof r.protectedBaselines === 'object' && !Array.isArray(r.protectedBaselines)) {
    const clean = Object.create(null) as Record<string, string>;
    let count = 0;
    for (const [k, v] of Object.entries(r.protectedBaselines as Record<string, unknown>)) {
      if (count >= MAX_ZONE_LOTS * 2) break;
      if (RESERVED_KEYS.has(k) || k.length === 0 || k.length > 96) continue;
      if (typeof v === 'string' && v.length <= 240) {
        clean[k] = v;
        count += 1;
      }
    }
    if (count > 0) protectedBaselines = { ...clean };
  }
  const name = typeof r.name === 'string' && r.name.trim().length > 0 ? r.name.trim().slice(0, 64) : undefined;
  const snappedRoadId =
    typeof r.snappedRoadId === 'string' &&
    r.snappedRoadId.length > 0 &&
    r.snappedRoadId.length <= 96 &&
    !RESERVED_KEYS.has(r.snappedRoadId)
      ? r.snappedRoadId
      : undefined;
  const floorLevel = isFin(r.floorLevel) ? Math.max(-5, Math.min(10, Math.round(r.floorLevel))) : undefined;
  return {
    id: r.id,
    ...(name ? { name } : {}),
    mode: r.mode as AtlasDistrictZoneMode,
    points,
    ...(snappedRoadId ? { snappedRoadId } : {}),
    stylePack: r.stylePack,
    density: r.density as AtlasDistrictZoneDensity,
    buildingIds,
    ...(protectedBaselines ? { protectedBaselines } : {}),
    ...(r.secret === true ? { secret: true } : {}),
    ...(floorLevel !== undefined && floorLevel !== 0 ? { floorLevel } : {}),
  };
}

export function serializeAtlasDistrictZone(zone: AtlasDistrictZone): Record<string, unknown> {
  const safeBaselines: Record<string, string> = {};
  if (zone.protectedBaselines) {
    for (const [k, v] of Object.entries(zone.protectedBaselines)) {
      if (!RESERVED_KEYS.has(k) && k.length > 0 && k.length <= 96 && typeof v === 'string') {
        safeBaselines[k] = v.slice(0, 240);
      }
    }
  }
  return {
    id: zone.id,
    ...(zone.name ? { name: zone.name.trim().slice(0, 64) } : {}),
    mode: zone.mode,
    points: zone.points.map(([x, z]) => [r2(x), r2(z)]),
    ...(zone.snappedRoadId && !RESERVED_KEYS.has(zone.snappedRoadId) ? { snappedRoadId: zone.snappedRoadId } : {}),
    stylePack: zone.stylePack,
    density: zone.density,
    buildingIds: [...zone.buildingIds].filter((id) => !RESERVED_KEYS.has(id)),
    ...(Object.keys(safeBaselines).length > 0 ? { protectedBaselines: safeBaselines } : {}),
    ...(zone.secret === true ? { secret: true } : {}),
    ...(isFin(zone.floorLevel) && Math.round(zone.floorLevel) !== 0 ? { floorLevel: Math.max(-5, Math.min(10, Math.round(zone.floorLevel))) } : {}),
  };
}

/**
 * Collision-resistant 64-bit FNV-1a signature over all 18 persisted custom-building fields
 * (never stores plaintext `gmNote`/`customName` inside `protectedBaselines`).
 */
export function customBuildingZoneSignature(b: TerraConaCustomBuilding): string {
  const raw = JSON.stringify([
    b.assetId,
    r3(b.x),
    r3(b.z),
    wrapAngleRad(b.rotationRad),
    r3(b.scale),
    r3(b.scaleX ?? 1),
    r3(b.scaleZ ?? 1),
    b.capital,
    b.realm,
    b.landmark === true,
    b.customName ?? '',
    b.gmNote ?? '',
    b.interiorUpperFloors ?? null,
    b.interiorHasCellar ?? null,
    b.interiorHasSecretDungeon ?? null,
    b.interiorDungeonTheme ?? null,
    b.interiorSeedOffset ?? null,
    b.interiorSecretForPlayers ?? null,
  ]);
  return `z:${fnv1a(raw).toString(36)}:${fnv1a(`\u0001${raw}\u0002`).toString(36)}`;
}

function pointToSegDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const len = Math.sqrt(len2) || 1;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return { dist: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), tx: dx / len, tz: dz / len, t };
}

function safeRoadHalfWidth(width: number): number {
  return isFin(width) ? Math.max(1.2, width * 0.5) : 4.0;
}

function isInsideRoadCorridor(px: number, pz: number, radius: number, strokes: readonly UnifiedCanvasStroke[]): boolean {
  for (const s of strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    const minDist = safeRoadHalfWidth(s.width) + radius + 0.5;
    for (let i = 1; i < s.points.length; i += 1) {
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
      if (pointToSegDist(px, pz, a[0], a[1], b[0], b[1]).dist < minDist) return true;
    }
  }
  return false;
}

function findNearestRoadEdge(px: number, pz: number, strokes: readonly UnifiedCanvasStroke[], maxDist: number) {
  let best: { strokeId: string; width: number; dist: number; tx: number; tz: number } | null = null;
  for (const s of strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    for (let i = 1; i < s.points.length; i += 1) {
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
      const hit = pointToSegDist(px, pz, a[0], a[1], b[0], b[1]);
      if (hit.dist <= maxDist && (!best || hit.dist < best.dist)) {
        best = { strokeId: s.id, width: safeRoadHalfWidth(s.width) * 2, dist: hit.dist, tx: hit.tx, tz: hit.tz };
      }
    }
  }
  return best;
}

function pointInPoly(x: number, z: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!;
    const [xj, zj] = poly[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Compute cumulative arc-length range `[minS, maxS]` of `inputPts` projected onto `line`
 * so `road_strip` populates only the drawn strip span instead of an entire long road.
 */
function projectStripRangeOnLine(
  line: readonly (readonly [number, number])[],
  inputPts: readonly (readonly [number, number])[],
): { readonly minS: number; readonly maxS: number } {
  let total = 0;
  const cum: number[] = [0];
  for (let i = 1; i < line.length; i += 1) {
    total += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
    cum.push(total);
  }
  let minS = Infinity;
  let maxS = -Infinity;
  for (const [px, pz] of inputPts) {
    let bestD = Infinity;
    let bestS = 0;
    for (let i = 1; i < line.length; i += 1) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const segLen = cum[i]! - cum[i - 1]!;
      const hit = pointToSegDist(px, pz, a[0], a[1], b[0], b[1]);
      if (hit.dist < bestD) { bestD = hit.dist; bestS = cum[i - 1]! + hit.t * segLen; }
    }
    if (bestS < minS) minS = bestS;
    if (bestS > maxS) maxS = bestS;
  }
  if (!Number.isFinite(minS) || !Number.isFinite(maxS) || maxS - minS < 6) {
    return { minS: 0, maxS: total };
  }
  return { minS: Math.max(0, minS - 4), maxS: Math.min(total, maxS + 4) };
}

/**
 * Plan parcel lots snapped along drawn road splines (`road_strip`) or filling a polygon
 * aligned to the nearest road tangent (`polygon`), excluding water, roads, overlaps & out-of-bounds.
 */
export function planZoneLotsAlongRoads(input: {
  readonly mode: AtlasDistrictZoneMode;
  readonly points: readonly (readonly [number, number])[];
  readonly strokes: readonly UnifiedCanvasStroke[];
  readonly stylePack: TerraConaStylePackId;
  readonly density: AtlasDistrictZoneDensity;
  readonly existingBuildings?: readonly { readonly x: number; readonly z: number; readonly radius?: number }[];
  readonly sampleY?: (wx: number, wz: number) => number;
  readonly waterLevel?: number;
  readonly seedKey?: string;
}): AtlasZonePreviewResult {
  const assets = resolveStylePackMeshyAssets(input.stylePack);
  const wl = isFin(input.waterLevel) ? input.waterLevel : 0;
  const sampleY = input.sampleY ?? (() => wl + 2);
  const spacingMult = DENSITY_SPACING[input.density];
  const parcelW = 9.5;
  const parcelD = 7.5;
  const step = parcelW * spacingMult;
  const existing = (input.existingBuildings ?? []).filter((b) => isFin(b.x) && isFin(b.z));
  const lots: AtlasPlannedZoneLot[] = [];
  let validSoFar = 0;
  let scanned = 0;
  let snappedRoadId: string | null = null;

  const tryPushLot = (x: number, z: number, rotRad: number, idx: number): void => {
    if (!isFin(x) || !isFin(z) || validSoFar >= MAX_ZONE_LOTS || scanned >= MAX_LOT_SCAN) return;
    scanned += 1;
    const halfR = Math.hypot(parcelW, parcelD) * 0.42;
    const y = sampleY(x, z);
    let rejectReason: AtlasPlannedZoneLot['rejectReason'];
    if (x < 0 || x > TERRA_CONA_EDITS_MAX_COORD || z < 0 || z > TERRA_CONA_EDITS_MAX_COORD) rejectReason = 'bounds';
    else if (!isFin(y) || y < wl + 0.14) rejectReason = 'water';
    else if (isInsideRoadCorridor(x, z, Math.max(parcelW, parcelD) * 0.4, input.strokes)) rejectReason = 'road';
    else if (
      existing.some((b) => Math.hypot(b.x - x, b.z - z) < halfR + (isFin(b.radius) ? Math.max(0.5, b.radius) : 4.2)) ||
      lots.some((l) => l.valid && Math.hypot(l.x - x, l.z - z) < parcelW * 0.78)
    ) {
      rejectReason = 'overlap';
    }
    if (rejectReason === undefined) validSoFar += 1;
    const assetId = assets[fnv1a(`${input.seedKey ?? input.stylePack}:${idx}:${Math.round(x)}:${Math.round(z)}`) % assets.length]!;
    lots.push({
      x: r2(x),
      z: r2(z),
      rotationRad: wrapAngleRad(rotRad),
      widthWu: parcelW,
      depthWu: parcelD,
      scale: 0.78,
      assetId,
      valid: rejectReason === undefined,
      ...(rejectReason ? { rejectReason } : {}),
    });
  };

  if (input.mode === 'road_strip' && input.points.length >= 2) {
    const start = input.points[0]!;
    const near = isFin(start[0]) && isFin(start[1]) ? findNearestRoadEdge(start[0], start[1], input.strokes, 48) : null;
    snappedRoadId = near?.strokeId ?? null;
    const matchedStroke = near ? input.strokes.find((s) => s.id === near.strokeId) : undefined;
    const line = matchedStroke && matchedStroke.points.length >= 2 ? matchedStroke.points : input.points;
    const range = matchedStroke ? projectStripRangeOnLine(line, input.points) : { minS: 0, maxS: Infinity };
    const roadHalfW = matchedStroke ? safeRoadHalfWidth(matchedStroke.width) : 4.0;
    const offset = roadHalfW + parcelD * 0.55 + 1.2;
    let acc = step * 0.45;
    let cumS = 0;
    let idx = 0;
    for (let i = 1; i < line.length && validSoFar < MAX_ZONE_LOTS && scanned < MAX_LOT_SCAN; i += 1) {
      const a = line[i - 1]!;
      const b = line[i]!;
      if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 0.5) continue;
      const tx = (b[0] - a[0]) / segLen;
      const tz = (b[1] - a[1]) / segLen;
      const nx = -tz;
      const nz = tx;
      // Local +X aligns with road tangent `(tx, tz)`, local +Z faces perpendicular to road.
      const rot = Math.atan2(-tz, tx);
      for (let d = acc; d <= segLen; d += step) {
        const sPos = cumS + d;
        if (sPos < range.minS || sPos > range.maxS) continue;
        const px = a[0] + tx * d;
        const pz = a[1] + tz * d;
        for (const side of [-1, 1]) {
          tryPushLot(px + nx * side * offset, pz + nz * side * offset, side === 1 ? rot : rot + Math.PI, idx++);
        }
      }
      cumS += segLen;
      acc = (step - ((segLen - acc) % step)) % step;
    }
  } else if (input.points.length >= 3) {
    let minX = Infinity; let minZ = Infinity; let maxX = -Infinity; let maxZ = -Infinity;
    for (const [px, pz] of input.points) {
      if (!isFin(px) || !isFin(pz)) continue;
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minZ) && Number.isFinite(maxZ)) {
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const refRoad = findNearestRoadEdge(cx, cz, input.strokes, 80);
      snappedRoadId = refRoad?.strokeId ?? null;
      const baseRot = refRoad ? Math.atan2(-refRoad.tz, refRoad.tx) : 0;
      let idx = 0;
      for (let z = minZ + parcelD * 0.6; z <= maxZ - parcelD * 0.6 && validSoFar < MAX_ZONE_LOTS && scanned < MAX_LOT_SCAN; z += step) {
        for (let x = minX + parcelW * 0.6; x <= maxX - parcelW * 0.6 && validSoFar < MAX_ZONE_LOTS && scanned < MAX_LOT_SCAN; x += step) {
          if (!pointInPoly(x, z, input.points)) continue;
          const near = findNearestRoadEdge(x, z, input.strokes, 28);
          tryPushLot(x, z, near ? Math.atan2(-near.tz, near.tx) : baseRot, idx++);
        }
      }
    }
  }

  return { lots, validCount: validSoFar, rejectedCount: lots.length - validSoFar, snappedRoadId };
}

/** Fail-closed protection set: overrides, settlement-forge lockedIds, missing baselines & edited signatures. */
function getProtectedBuildingIds(
  doc: UnifiedCanvasDoc,
  zone: AtlasDistrictZone,
  generatorMeta?: Readonly<Record<string, unknown>> | null,
): Set<string> {
  const edits = doc.terraConaEdits ?? emptyTerraConaBuildingEdits();
  const protectedIds = new Set<string>(Object.keys(edits.overrides));
  const settleMeta = extractSettlementGeneratorMeta(generatorMeta);
  for (const lid of settleMeta?.lockedIds ?? []) protectedIds.add(lid);
  const byId = new Map(edits.customBuildings.map((b) => [b.id, b]));
  const baselines = zone.protectedBaselines ?? {};
  for (const id of zone.buildingIds) {
    if (RESERVED_KEYS.has(id) || !Object.hasOwn(baselines, id)) {
      protectedIds.add(id);
      continue;
    }
    const cur = byId.get(id);
    if (!cur || customBuildingZoneSignature(cur) !== baselines[id]) {
      protectedIds.add(id);
    }
  }
  return protectedIds;
}

export function commitDistrictZone(
  doc: UnifiedCanvasDoc,
  input: {
    readonly id: string;
    readonly name?: string;
    readonly mode: AtlasDistrictZoneMode;
    readonly points: readonly (readonly [number, number])[];
    readonly stylePack: TerraConaStylePackId;
    readonly density: AtlasDistrictZoneDensity;
    readonly capital?: string;
    readonly realm?: string;
    readonly secret?: boolean;
    readonly floorLevel?: number;
    readonly sampleY?: (wx: number, wz: number) => number;
    readonly waterLevel?: number;
    readonly canvasToWorld?: (cx: number, cz: number) => { readonly x: number; readonly z: number };
    readonly worldToCanvas?: (wx: number, wz: number) => { readonly x: number; readonly z: number };
    readonly lotScaleDivisor?: number;
  },
  generatorMeta?: Readonly<Record<string, unknown>> | null,
): { readonly doc: UnifiedCanvasDoc; readonly zone: AtlasDistrictZone; readonly placedCount: number } {
  // If re-committing an existing zone.id, remove its prior unedited buildings first.
  const priorZone = (doc.districtZones ?? []).find((z) => z.id === input.id);
  const baseDoc = priorZone ? deleteDistrictZone(doc, input.id, generatorMeta).doc : doc;
  const existingEdits: TerraConaBuildingEditsState = baseDoc.terraConaEdits ?? emptyTerraConaBuildingEdits();
  const remainingCapacity = Math.max(0, TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS - existingEdits.customBuildings.length);
  const scaleDiv = isFin(input.lotScaleDivisor) && input.lotScaleDivisor > 0 ? input.lotScaleDivisor : 1;
  const usedIds = new Set<string>([
    ...existingEdits.customBuildings.map((b) => b.id),
    ...Object.keys(existingEdits.overrides),
  ]);
  const preview = planZoneLotsAlongRoads({
    mode: input.mode,
    points: input.points,
    strokes: baseDoc.strokes,
    stylePack: input.stylePack,
    density: input.density,
    existingBuildings: existingEdits.customBuildings.map((b) => {
      const p = input.worldToCanvas ? input.worldToCanvas(b.x, b.z) : { x: b.x, z: b.z };
      return { x: p.x, z: p.z, radius: 4.5 * scaleDiv };
    }),
    sampleY: input.sampleY,
    waterLevel: input.waterLevel,
    seedKey: input.id,
  });
  const validLots = preview.lots.filter((l) => l.valid);
  const capital = input.capital ?? 'Terra Cona';
  const realm = input.realm ?? capital;
  const slug = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'z';
  const idHash = fnv1a(input.id).toString(36);
  const newBuildings: TerraConaCustomBuilding[] = [];
  const buildingIds: string[] = [];
  const protectedBaselines: Record<string, string> = {};
  for (let i = 0; i < validLots.length && newBuildings.length < remainingCapacity; i += 1) {
    const lot = validLots[i]!;
    const wp = input.canvasToWorld ? input.canvasToWorld(lot.x, lot.z) : { x: lot.x, z: lot.z };
    if (!isFin(wp.x) || !isFin(wp.z) || wp.x < 0 || wp.x > TERRA_CONA_EDITS_MAX_COORD || wp.z < 0 || wp.z > TERRA_CONA_EDITS_MAX_COORD) {
      continue;
    }
    const persistedScale = scaleDiv > 1 ? r3(Math.max(0.35, Math.min(3.5, lot.scale / scaleDiv))) : lot.scale;
    let seq = i;
    let bid = `zone-${slug}-${idHash}-${seq}`;
    while (usedIds.has(bid) || !isValidTerraConaBuildingId(bid)) {
      seq += 1;
      bid = `zone-${slug}-${idHash}-${seq}`;
    }
    const parsed = parseTerraConaCustomBuilding({
      id: bid,
      assetId: lot.assetId,
      x: wp.x,
      z: wp.z,
      rotationRad: lot.rotationRad,
      scale: persistedScale,
      capital,
      realm,
      landmark: false,
      ...(input.secret === true ? { interiorSecretForPlayers: true } : {}),
    });
    if (!parsed) continue;
    usedIds.add(parsed.id);
    newBuildings.push(parsed);
    buildingIds.push(parsed.id);
    protectedBaselines[parsed.id] = customBuildingZoneSignature(parsed);
  }
  const rawZone = {
    id: input.id,
    ...(input.name ? { name: input.name } : {}),
    mode: input.mode,
    points: input.points.slice(0, MAX_ZONE_POINTS),
    ...(preview.snappedRoadId ? { snappedRoadId: preview.snappedRoadId } : {}),
    stylePack: input.stylePack,
    density: input.density,
    buildingIds,
    protectedBaselines,
    ...(input.secret === true ? { secret: true } : {}),
    ...(isFin(input.floorLevel) ? { floorLevel: Math.round(input.floorLevel) } : {}),
  };
  const zone: AtlasDistrictZone = parseAtlasDistrictZone(rawZone) ?? (rawZone as AtlasDistrictZone);
  if (newBuildings.length === 0) {
    return { doc: baseDoc, zone, placedCount: 0 };
  }
  const nextZones = [...(baseDoc.districtZones ?? []).filter((z) => z.id !== zone.id), zone].slice(-MAX_ATLAS_DISTRICT_ZONES);
  return {
    doc: {
      ...baseDoc,
      districtZones: nextZones,
      terraConaEdits: {
        coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION,
        overrides: existingEdits.overrides,
        customBuildings: [...existingEdits.customBuildings, ...newBuildings],
      },
      demoSeed: false,
    },
    zone,
    placedCount: newBuildings.length,
  };
}

/**
 * Switch a district zone's style pack across the 12 `TerraConaStylePackId` packs.
 * Fail-closed: 100% protects manually edited, overridden, missing-baseline, or `settlement-forge` locked buildings.
 */
export function restyleDistrictZone(
  doc: UnifiedCanvasDoc,
  zoneId: string,
  nextStylePack: TerraConaStylePackId,
  generatorMeta?: Readonly<Record<string, unknown>> | null,
): { readonly doc: UnifiedCanvasDoc; readonly restyledCount: number; readonly protectedCount: number } {
  const zones = doc.districtZones ?? [];
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone) return { doc, restyledCount: 0, protectedCount: 0 };
  const edits = doc.terraConaEdits ?? emptyTerraConaBuildingEdits();
  const protectedIds = getProtectedBuildingIds(doc, zone, generatorMeta);
  const owned = new Set(zone.buildingIds);
  const assets = resolveStylePackMeshyAssets(nextStylePack);
  const nextBaselines: Record<string, string> = { ...(zone.protectedBaselines ?? {}) };
  let restyledCount = 0;
  let protectedCount = 0;
  const nextCustom = edits.customBuildings.map((b) => {
    if (!owned.has(b.id)) return b;
    if (protectedIds.has(b.id)) {
      protectedCount += 1;
      return b;
    }
    const nextAssetId = assets[fnv1a(`${zoneId}:${nextStylePack}:${b.id}`) % assets.length]!;
    const updated: TerraConaCustomBuilding = { ...b, assetId: nextAssetId };
    nextBaselines[b.id] = customBuildingZoneSignature(updated);
    restyledCount += 1;
    return updated;
  });
  const nextZone: AtlasDistrictZone = { ...zone, stylePack: nextStylePack, protectedBaselines: nextBaselines };
  return {
    doc: {
      ...doc,
      districtZones: zones.map((z) => (z.id === zoneId ? nextZone : z)),
      terraConaEdits: { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: edits.overrides, customBuildings: nextCustom },
      demoSeed: false,
    },
    restyledCount,
    protectedCount,
  };
}

/** Delete a zone and its unedited generated buildings while retaining 100% of protected GM buildings. */
export function deleteDistrictZone(
  doc: UnifiedCanvasDoc,
  zoneId: string,
  generatorMeta?: Readonly<Record<string, unknown>> | null,
): { readonly doc: UnifiedCanvasDoc; readonly removedCount: number; readonly retainedCount: number } {
  const zones = doc.districtZones ?? [];
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone) return { doc, removedCount: 0, retainedCount: 0 };
  const edits = doc.terraConaEdits ?? emptyTerraConaBuildingEdits();
  const protectedIds = getProtectedBuildingIds(doc, zone, generatorMeta);
  const owned = new Set(zone.buildingIds);
  let removedCount = 0;
  let retainedCount = 0;
  const nextCustom = edits.customBuildings.filter((b) => {
    if (!owned.has(b.id)) return true;
    if (protectedIds.has(b.id)) { retainedCount += 1; return true; }
    removedCount += 1;
    return false;
  });
  return {
    doc: {
      ...doc,
      districtZones: zones.filter((z) => z.id !== zoneId),
      terraConaEdits: { coordScaleVersion: TERRA_CONA_EDITS_COORD_SCALE_VERSION, overrides: edits.overrides, customBuildings: nextCustom },
      demoSeed: false,
    },
    removedCount,
    retainedCount,
  };
}
