/**
 * atlas-three-city-blueprint-meshy — Unified Meshy GLB planner & InstancedMesh mounter for
 * CityBlueprintV1 capitals, infrastructure (bridges, gates, quays), park trees & secondary settlements.
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts
 */

import * as THREE from 'three';
import type { AtlasGraphicsPresetId, TerraConaBuildingOverride } from '../../../domains/world/atlas';
import {
  TERRA_CONA_REALMS,
  TERRA_CONA_RELIEF_WATER_LEVEL,
  getTerraConaAssetPhysicalMeta,
  listTerraConaBlueprintPlaces,
  makeCityBlueprintBuildingId,
  resolveBlueprintInfraAssets,
  resolveBlueprintInstanceTintHex,
  resolveBlueprintLandmarkAssetId,
  resolveBlueprintLotAssetId,
  resolveBlueprintParkTreeKind,
  resolveSettlementClusterAssets,
  sampleTerraConaReliefElevation,
  type TerraConaBlueprintPlace,
  type TerraConaRealm,
  type TerraConaTreeKind,
} from '../../../domains/world/terra-cona';
import {
  CITY_MAX_FOOTPRINT_SLOPE,
  CITY_STREET_CLEARANCE_WU,
  CITY_WATER_MARGIN_WU,
  buildCityPlacementExclusionIndex,
  findDryLandmarkSpot,
  footprintsOverlapOBB,
  placeAndAlignResidentialLot,
  validateBridgeOverRenderedWater,
  type CityBlueprintPoint2D,
  type CityBlueprintV1,
  type OrientedFootprint2D,
} from '../../../domains/world/city-blueprint';
import type { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import { mountCityFoundationPlinths, type PlinthPlacement } from './atlas-three-city-ground-streets';
import type { LoadedAsset, ResolvedRenderItem } from './atlas-three-terra-cona-types';

const DEG2RAD = Math.PI / 180;
const MAX_PARK_TREES_MESHY = 1100;
const OPEN_ARCH_NO_PLINTH = new Set([
  'p2-jp-torii-grand', 'p7-lm-dornell-gate', 'euro-triumph-gate-v1', 'p3-st-fortress-gate',
  'p7-ork-spiked-gate', 'p2-jp-harbor-pier', 'p5-af-tropical-pier', 'p4-la-lagoon-causeway',
  'medit-aqueduct-segment', 'infra-city-bridge-arch', 'infra-quay-wall-stone',
]);
const DRY_LAND_MIN_Y = TERRA_CONA_RELIEF_WATER_LEVEL + 0.14;
const REALM_BY_NAME_STYLE = new Map(TERRA_CONA_REALMS.map((r) => [r.name, r.stylePack]));

export type CityBlueprintTreeResources = {
  readonly trunkGeo: THREE.BufferGeometry;
  readonly trunkMat: THREE.MeshStandardMaterial;
  readonly shadowGeo: THREE.BufferGeometry;
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly crownGeo: THREE.BufferGeometry;
  readonly crownMat: THREE.MeshStandardMaterial;
};

export type CityBlueprintGlbProvider = {
  readonly loadAsset: (assetId: string, lod: 'game' | 'lod1') => Promise<LoadedAsset | null>;
  readonly getCachedAsset: (assetId: string, lod: 'game' | 'lod1') => LoadedAsset | null;
  readonly ensureTreeResources: (kind: TerraConaTreeKind) => CityBlueprintTreeResources;
};

export type PlannedBlueprintAssetPair = {
  readonly assetId: string;
  readonly lod: 'game' | 'lod1';
};

type RenderEntry = {
  readonly item: ResolvedRenderItem;
  readonly lod: 'game' | 'lod1';
  readonly tintHex: number;
  readonly castShadow: boolean;
  readonly targetScale: number;
  readonly baseCustomName?: string;
  readonly baseGmNote?: string;
  readonly baseSecretForPlayers?: boolean;
};

export type CityBlueprintMeshyPlan = {
  readonly realm: TerraConaRealm;
  readonly allItems: ResolvedRenderItem[];
  readonly visibleLotCount: number;
  readonly visibleLandmarkCount: number;
  readonly mountedLandmarks: RenderEntry[];
  readonly mountedLots: RenderEntry[];
  readonly bridges: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number; deckY?: number }>;
  readonly gates: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number }>;
  readonly quays: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number }>;
  readonly preloadPairs: PlannedBlueprintAssetPair[];
};

function toWorld(
  bx: number,
  by: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): { readonly wx: number; readonly wz: number } {
  const w = Math.max(1, bp.bounds.width);
  const h = Math.max(1, bp.bounds.height);
  return {
    wx: anchorX + (bx / w - 0.5) * worldDiameter,
    wz: anchorZ + (by / h - 0.5) * worldDiameter,
  };
}

function pointInPoly(x: number, y: number, poly: readonly CityBlueprintPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function realmForPlace(place: TerraConaBlueprintPlace): TerraConaRealm {
  return TERRA_CONA_REALMS.find((r) => r.id === place.realmId) ?? TERRA_CONA_REALMS[0]!;
}

function buildItemWithMeta(base: Omit<ResolvedRenderItem, 'widthM' | 'depthM' | 'heightM' | 'archetype' | 'roofStyle' | 'defaultBasement'>): ResolvedRenderItem {
  const meta = getTerraConaAssetPhysicalMeta(base.assetId);
  return {
    ...base,
    widthM: meta.widthM,
    depthM: meta.depthM,
    heightM: meta.heightM,
    archetype: meta.archetype,
    roofStyle: meta.roofStyle,
    defaultBasement: meta.defaultBasement,
  };
}

export type BlueprintSettlementTransform = {
  readonly worldAnchorX: number;
  readonly worldAnchorZ: number;
  readonly canvasAnchorX: number;
  readonly canvasAnchorZ: number;
  readonly cityScale: number;
};

function resolveOverrideCoords(
  canvasPt: { readonly wx: number; readonly wz: number },
  ov: TerraConaBuildingOverride | undefined,
  tr: BlueprintSettlementTransform | null | undefined,
): { readonly wx: number; readonly wz: number; readonly cx: number; readonly cz: number } {
  const defaultWorldX = tr ? tr.worldAnchorX + (canvasPt.wx - tr.canvasAnchorX) / tr.cityScale : canvasPt.wx;
  const defaultWorldZ = tr ? tr.worldAnchorZ + (canvasPt.wz - tr.canvasAnchorZ) / tr.cityScale : canvasPt.wz;
  const wx = ov?.x !== undefined ? ov.x : defaultWorldX;
  const wz = ov?.z !== undefined ? ov.z : defaultWorldZ;
  const cx =
    ov?.x !== undefined && tr
      ? tr.canvasAnchorX + (ov.x - tr.worldAnchorX) * tr.cityScale
      : ov?.x !== undefined
        ? ov.x
        : canvasPt.wx;
  const cz =
    ov?.z !== undefined && tr
      ? tr.canvasAnchorZ + (ov.z - tr.worldAnchorZ) * tr.cityScale
      : ov?.z !== undefined
        ? ov.z
        : canvasPt.wz;
  return { wx, wz, cx, cz };
}

export function planCityBlueprintMeshyAssets(args: {
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly isPlayerView: boolean;
  readonly settlementTransform?: BlueprintSettlementTransform | null;
  readonly sampleY?: (wx: number, wz: number) => number;
}): CityBlueprintMeshyPlan {
  const { bp, place, anchorX, anchorZ, worldDiameter: rawWorldDiameter, presetId, overrides, isPlayerView, settlementTransform } = args;
  const worldDiameter = Number.isFinite(rawWorldDiameter) && rawWorldDiameter > 0 ? rawWorldDiameter : 62;
  const sampleY = args.sampleY ?? sampleTerraConaReliefElevation;
  const realm = realmForPlace(place); const infra = resolveBlueprintInfraAssets(realm);
  const tr = settlementTransform ?? null;
  const evalAnchorX = tr ? tr.worldAnchorX : anchorX; const evalAnchorZ = tr ? tr.worldAnchorZ : anchorZ;
  const evalDiam = tr ? worldDiameter / tr.cityScale : worldDiameter;
  const evalUnitPerCu = evalDiam / Math.max(1, bp.bounds.width);
  const toCanvas = (ewx: number, ewz: number): readonly [number, number] =>
    tr ? [tr.canvasAnchorX + (ewx - tr.worldAnchorX) * tr.cityScale, tr.canvasAnchorZ + (ewz - tr.worldAnchorZ) * tr.cityScale] : [ewx, ewz];
  const exclusionIndex = buildCityPlacementExclusionIndex({ bp, anchorX: evalAnchorX, anchorZ: evalAnchorZ, worldDiameter: evalDiam });
  const cityHouseScale = Math.max(0.86, Math.min(1.08, evalDiam / 62));

  const allItems: ResolvedRenderItem[] = [];
  const mountedLandmarks: RenderEntry[] = [];
  const mountedLots: RenderEntry[] = [];
  const pairSet = new Set<string>();
  const preloadPairs: PlannedBlueprintAssetPair[] = [];
  const addPair = (assetId: string, lod: 'game' | 'lod1'): void => {
    const key = `${assetId}:${lod}`;
    if (pairSet.has(key)) return;
    pairSet.add(key);
    preloadPairs.push({ assetId, lod });
  };

  // Landmarks (Zero-Spoiler double guard; legacyId uses raw unfiltered index so Player View never shifts)
  let visibleLandmarkCount = 0;
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  bp.landmarks.forEach((lm, rawIdx) => {
    if (isPlayerView && (lm.gmOnly === true || lm.role === 'secret')) return;
    visibleLandmarkCount += 1;
    const bpId = makeCityBlueprintBuildingId(place.slug, lm.id);
    const legacyId = place.tier === 'capital' ? `${place.capitalName}:${rawIdx}` : null;
    const hasLegacyOv = Boolean(legacyId && overrides && Object.hasOwn(overrides, legacyId));
    const hasBpOv = Boolean(overrides && Object.hasOwn(overrides, bpId));
    const id = hasLegacyOv && !hasBpOv ? legacyId! : bpId;
    const ov = hasBpOv ? overrides![bpId] : hasLegacyOv ? overrides![legacyId!] : undefined;
    if (ov?.deleted === true) return;
    const p = toWorld(lm.x, lm.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
    const hasExplicitPos = ov?.x !== undefined || ov?.z !== undefined;
    const { wx, wz } = resolveOverrideCoords(p, ov, null);
    const assetId = ov?.assetId ?? resolveBlueprintLandmarkAssetId(realm, lm, rawIdx);
    const lw = Math.max(0.45, lm.w * evalUnitPerCu); const ld = Math.max(0.45, lm.d * evalUnitPerCu);
    const rotRad = ov?.rotationRad !== undefined ? ov.rotationRad : -lm.rot * DEG2RAD;
    const scale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
    const targetScale = Math.max(1.15, Math.min(3.1, Math.max(lw, ld) * 0.62)) * scale;
    const dryLm = hasExplicitPos ? { wx, wz } : findDryLandmarkSpot({
      index: exclusionIndex, rawX: wx, rawZ: wz, rotRad, halfW: lw * 0.42, halfD: ld * 0.42,
      sampleY, dryMinY: DRY_LAND_MIN_Y, waterMarginWu: CITY_WATER_MARGIN_WU * 0.85,
      streetClearanceWu: 0.08, maxSlope: CITY_MAX_FOOTPRINT_SLOPE + 0.12,
    });
    const mwx = dryLm ? dryLm.wx : wx; const mwz = dryLm ? dryLm.wz : wz;
    const [mcx, mcz] = toCanvas(mwx, mwz);
    const item = buildItemWithMeta({
      id, assetId, landmark: true, kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
      ...(place.tier === 'capital' ? {} : { siteName: place.name }),
      customName: ov?.customName ?? lm.name,
      ...(isPlayerView ? {} : { gmNote: ov?.gmNote ?? lm.note }),
      worldX: mwx, worldZ: mwz, localX: mcx - anchorX, localZ: mcz - anchorZ,
      rotationRad: rotRad, scale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}), footprintRadius: Math.max(lw, ld) * 0.55,
      isCustom: lm.manual === true, hasOverride: Boolean(ov), capital: place.capitalName, realm: place.realmName,
      ...(isPlayerView ? {} : lm.gmOnly ? { interiorSecretForPlayers: true } : {}),
      ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
      ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
      ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
      ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
      ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
      ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
    });
    allItems.push(item);
    if (dryLm) {
      mountedLandmarks.push({
        item, lod: 'game', tintHex: resolveBlueprintInstanceTintHex(realm, lm.role, undefined, true, id),
        castShadow: true, targetScale, baseCustomName: lm.name,
        ...(isPlayerView ? {} : { baseGmNote: lm.note }),
        ...(!isPlayerView && lm.gmOnly ? { baseSecretForPlayers: true } : {}),
      });
      addPair(assetId, 'game');
      occupied.push({ x: mwx, z: mwz, r: Math.max(1.5, targetScale * 1.08) });
    }
  });

  // Lots: strict water/canal/lake/slope/street/plaza exclusion + street-parallel dense wall-to-wall OBB packing
  const lotCap = presetId === 'high' ? 540 : presetId === 'lite' ? 140 : 340;
  const gameLotCap = presetId === 'high' ? 128 : presetId === 'lite' ? 24 : 72;
  const placedOBBs: OrientedFootprint2D[] = [];
  const canPlaceOBB = (x: number, z: number, obb: OrientedFootprint2D): boolean => {
    for (const o of occupied) {
      const dx = x - o.x; const dz = z - o.z;
      if (dx * dx + dz * dz < o.r * o.r) return false;
    }
    for (const p of placedOBBs) {
      if (footprintsOverlapOBB(obb, p, 0.72, 0.80)) return false;
    }
    return true;
  };

  let visibleLotCount = 0;
  const candidateLots: Array<{ item: ResolvedRenderItem; distSq: number; idx: number; styleZone?: string; role: string; targetScale: number; baseCustomName?: string; baseGmNote?: string; baseSecretForPlayers?: boolean; obb: OrientedFootprint2D | null; edgeKind: 'street' | 'canal' | 'free'; edgeDist: number; forcePos: boolean }> = [];
  bp.lots.forEach((lot, idx) => {
    if (isPlayerView && lot.gmOnly === true) return;
    const id = makeCityBlueprintBuildingId(place.slug, lot.id);
    const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
    if (ov?.deleted === true) return;
    visibleLotCount += 1;
    const p = toWorld(lot.x, lot.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
    const hasExplicitPos = ov?.x !== undefined || ov?.z !== undefined;
    const hasExplicitRot = ov?.rotationRad !== undefined;
    const { wx, wz } = resolveOverrideCoords(p, ov, null);
    const assetId = ov?.assetId ?? resolveBlueprintLotAssetId(realm, lot, idx);
    const scale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
    const rawFloors = Number.isFinite(lot.floors) ? (lot.floors as number) : 2;
    const floorFactor = 0.92 + (Math.max(1, Math.min(5, rawFloors)) - 2) * 0.045;
    const targetScale = Math.max(0.80, Math.min(1.18, cityHouseScale * floorFactor)) * scale;
    const halfW = Math.max(0.45, targetScale * 0.95); const halfD = Math.max(0.45, targetScale * 0.82);
    const fallbackRot = hasExplicitRot ? ov!.rotationRad! : -lot.rot * DEG2RAD;
    const placed = hasExplicitPos ? { wx, wz, rotRad: fallbackRot, edgeKind: 'free' as const, edgeKey: 'ov', distAlongEdge: 0, edgeDist: 0 }
      : placeAndAlignResidentialLot({
          index: exclusionIndex, rawX: wx, rawZ: wz, fallbackRotRad: fallbackRot, halfW, halfD,
          sampleY, dryMinY: DRY_LAND_MIN_Y, waterMarginWu: CITY_WATER_MARGIN_WU,
          streetClearanceWu: CITY_STREET_CLEARANCE_WU, maxSlope: CITY_MAX_FOOTPRINT_SLOPE,
        });
    const mwx = placed ? placed.wx : wx; const mwz = placed ? placed.wz : wz;
    const rotRad = hasExplicitRot ? ov!.rotationRad! : (placed ? placed.rotRad : fallbackRot);
    const [mcx, mcz] = toCanvas(mwx, mwz);
    const lx = mcx - anchorX; const lz = mcz - anchorZ;
    const item = buildItemWithMeta({
      id, assetId, landmark: false, kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
      ...(place.tier === 'capital' ? {} : { siteName: place.name }),
      customName: ov?.customName ?? lot.name ?? `${lot.district} · ${lot.id}`,
      ...(isPlayerView ? {} : ov?.gmNote || lot.note ? { gmNote: ov?.gmNote ?? lot.note } : {}),
      worldX: mwx, worldZ: mwz, localX: lx, localZ: lz, rotationRad: rotRad, scale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
      footprintRadius: Math.max(halfW, halfD),
      isCustom: lot.manual === true, hasOverride: Boolean(ov), capital: place.capitalName, realm: place.realmName,
      ...(isPlayerView ? {} : lot.gmOnly ? { interiorSecretForPlayers: true } : {}),
      ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
      ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
      ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
      ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
      ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
      ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
    });
    allItems.push(item);
    candidateLots.push({
      item, distSq: lx * lx + lz * lz, idx, styleZone: lot.styleZone, role: lot.role, targetScale,
      baseCustomName: lot.name ?? `${lot.district} · ${lot.id}`,
      ...(isPlayerView || !lot.note ? {} : { baseGmNote: lot.note }),
      ...(!isPlayerView && lot.gmOnly ? { baseSecretForPlayers: true } : {}),
      obb: placed ? { wx: mwx, wz: mwz, rotRad, halfW, halfD } : null,
      edgeKind: placed ? placed.edgeKind : 'free',
      edgeDist: placed ? placed.edgeDist : Infinity,
      forcePos: hasExplicitPos || lot.manual === true,
    });
  });

  // Pack street-/canal-front lots tightly wall-to-wall from city core outward (explicit position/manual always first).
  const forcedLots = candidateLots.filter((c) => c.forcePos);
  const restLots = candidateLots
    .filter((c) => !c.forcePos && c.obb !== null)
    .sort((a, b) => {
      const aFront = a.edgeKind !== 'free' ? 0 : 1;
      const bFront = b.edgeKind !== 'free' ? 0 : 1;
      if (aFront !== bFront) return aFront - bFront;
      return a.distSq - b.distSq;
    });
  const chosenLots: Array<{ c: typeof candidateLots[number]; forced: boolean }> = [];
  for (const c of forcedLots) {
    if (c.obb) placedOBBs.push(c.obb);
    chosenLots.push({ c, forced: true });
  }
  for (const c of restLots) {
    if (chosenLots.length >= lotCap) break;
    if (!c.obb || !canPlaceOBB(c.obb.wx, c.obb.wz, c.obb)) continue;
    placedOBBs.push(c.obb);
    chosenLots.push({ c, forced: false });
  }
  const gamePickSet = new Set(
    chosenLots.filter((x) => !x.forced).sort((a, b) => a.c.distSq - b.c.distSq).slice(0, gameLotCap).map((x) => x.c.item.id),
  );
  for (const { c, forced } of chosenLots) {
    const useGame = forced || gamePickSet.has(c.item.id);
    const lod: 'game' | 'lod1' = useGame ? 'game' : 'lod1';
    mountedLots.push({
      item: c.item, lod,
      tintHex: resolveBlueprintInstanceTintHex(realm, c.role, c.styleZone, false, c.item.id),
      castShadow: false, targetScale: c.targetScale,
      baseCustomName: c.baseCustomName, baseGmNote: c.baseGmNote, baseSecretForPlayers: c.baseSecretForPlayers,
    });
    addPair(c.item.assetId, lod);
  }

  // Bridges strictly over rendered water (wet midpoint + dry abutments), dry gates & dry canal quays
  const bridges: CityBlueprintMeshyPlan['bridges'] = [];
  for (const br of bp.bridges.slice(0, 18)) {
    const valid = validateBridgeOverRenderedWater({
      bridge: br, bp, anchorX: evalAnchorX, anchorZ: evalAnchorZ, worldDiameter: evalDiam, index: exclusionIndex,
      sampleY, waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    });
    if (!valid) continue;
    const [bwx, bwz] = toCanvas(valid.wx, valid.wz);
    addPair(infra.bridgeAssetId, 'lod1');
    bridges.push({
      assetId: infra.bridgeAssetId, wx: bwx, wz: bwz, rotRad: valid.rotRad,
      scale: Math.max(0.55, Math.min(1.45, valid.spanWu * 0.34)), deckY: valid.deckY,
    });
  }

  const gates: CityBlueprintMeshyPlan['gates'] = [];
  for (const wall of bp.walls) {
    for (const gt of wall.gates ?? []) {
      const p = toWorld(gt.x, gt.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
      const gy = sampleY(p.wx, p.wz);
      if (!(Number.isFinite(gy) && gy > DRY_LAND_MIN_Y)) continue;
      if (mountedLandmarks.some((lm) => lm.item.assetId === infra.gateAssetId && Math.hypot(lm.item.worldX - p.wx, lm.item.worldZ - p.wz) < 4.8)) continue;
      const [gwx, gwz] = toCanvas(p.wx, p.wz);
      addPair(infra.gateAssetId, 'game');
      gates.push({ assetId: infra.gateAssetId, wx: gwx, wz: gwz, rotRad: -((gt.rot ?? 0) * DEG2RAD), scale: 0.92 });
    }
  }

  const quays: CityBlueprintMeshyPlan['quays'] = [];
  for (const canal of bp.water.canals.slice(0, 3)) {
    const step = Math.max(1, Math.floor(canal.points.length / 4));
    for (let i = 0; i < canal.points.length - 1 && quays.length < 14; i += step) {
      const a = toWorld(canal.points[i]![0], canal.points[i]![1], bp, evalAnchorX, evalAnchorZ, evalDiam);
      const b = toWorld(canal.points[i + 1]![0], canal.points[i + 1]![1], bp, evalAnchorX, evalAnchorZ, evalDiam);
      const tx = b.wx - a.wx; const tz = b.wz - a.wz;
      const len = Math.hypot(tx, tz) || 1;
      const offset = Math.max(0.8, canal.width * evalUnitPerCu * 0.62);
      const qx = a.wx + (-tz / len) * offset; const qz = a.wz + (tx / len) * offset;
      const qy = sampleY(qx, qz);
      if (!(Number.isFinite(qy) && qy > DRY_LAND_MIN_Y)) continue;
      const [qwx, qwz] = toCanvas(qx, qz);
      addPair(infra.quayAssetId, 'lod1');
      quays.push({ assetId: infra.quayAssetId, wx: qwx, wz: qwz, rotRad: Math.atan2(-tz, tx), scale: 0.62 });
    }
  }

  return {
    realm,
    allItems,
    visibleLotCount,
    visibleLandmarkCount,
    mountedLandmarks,
    mountedLots,
    bridges,
    gates,
    quays,
    preloadPairs,
  };
}

function groundBuildingY(wx: number, wz: number, radius: number, sampleY: (x: number, z: number) => number): number {
  const rawC = sampleY(wx, wz);
  const centerY = Number.isFinite(rawC) ? rawC : 0;
  const r = Math.max(0.4, radius * 0.52);
  let maxCorner = centerY;
  for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) {
    const sy = sampleY(wx + ox, wz + oz);
    if (Number.isFinite(sy) && sy > maxCorner) maxCorner = sy;
  }
  return centerY + (maxCorner - centerY) * 0.42 + 0.03;
}

export function mountCityBlueprintMeshyDetail(args: {
  readonly group: THREE.Group;
  readonly plan: CityBlueprintMeshyPlan;
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly glbProvider: CityBlueprintGlbProvider;
}): { readonly pickableMeshes: THREE.InstancedMesh[]; readonly mountedInstances: number; readonly treeCount: number } {
  const { group, plan, bp, place, anchorX, anchorZ, worldDiameter, sampleY, materials, glbProvider } = args;
  const pickableMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D(); const color = new THREE.Color();
  const shadowMatrices: THREE.Matrix4[] = []; const plinths: PlinthPlacement[] = [];
  let mountedInstances = 0;

  const mountEntries = (entries: readonly RenderEntry[], tag: string): void => {
    const dryEntries = entries.filter((e) => {
      if (e.item.hasOverride || e.item.isCustom) return true;
      const sy = sampleY(anchorX + e.item.localX, anchorZ + e.item.localZ);
      return Number.isFinite(sy) && sy > DRY_LAND_MIN_Y;
    });
    const grouped = new Map<string, RenderEntry[]>();
    for (const e of dryEntries) {
      const k = `${e.item.assetId}:${e.lod}:${e.castShadow ? 's' : 'n'}`;
      const list = grouped.get(k) ?? [];
      list.push(e);
      grouped.set(k, list);
    }
    for (const [, list] of grouped) {
      const first = list[0]!;
      const loaded = glbProvider.getCachedAsset(first.item.assetId, first.lod);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = first.castShadow;
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        inst.name = `atlas3:city-bp-meshy:${place.slug}:${tag}:${first.lod}:${first.item.assetId}`; if (tag === 'lot' && first.lod === 'game' && !first.castShadow) inst.userData.atlasShadowRole = 'city-fabric';
        inst.userData.terraConaAssetId = first.item.assetId;
        inst.userData.terraConaCacheKey = `${first.item.assetId}:${first.lod}`;
        inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
        inst.userData.terraConaInstances = list.map((e) => e.item);
        inst.userData.terraConaBaseDefaults = list.map((e) => ({
          customName: e.baseCustomName,
          gmNote: e.baseGmNote,
          secretForPlayers: e.baseSecretForPlayers,
        }));
        list.forEach((entry, idx) => {
          const lx = entry.item.localX;
          const lz = entry.item.localZ;
          const sx = entry.item.scaleX ?? 1; const sz = entry.item.scaleZ ?? 1;
          const gy = groundBuildingY(anchorX + lx, anchorZ + lz, entry.item.footprintRadius * Math.max(sx, sz), sampleY);
          dummy.position.set(lx, gy, lz);
          dummy.rotation.set(0, entry.item.rotationRad, 0);
          dummy.scale.set(entry.targetScale * sx, entry.targetScale, entry.targetScale * sz);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          color.setHex(entry.tintHex);
          inst.setColorAt(idx, color);
          if (part === loaded.parts[0]) {
            const sr = Math.max(1.2, loaded.maxHorizRadius * entry.targetScale * 2.1);
            dummy.position.set(lx, gy + 0.04, lz); dummy.rotation.set(0, entry.item.rotationRad, 0); dummy.scale.set(sr * sx, 1, sr * sz); dummy.updateMatrix();
            shadowMatrices.push(dummy.matrix.clone());
            if (!OPEN_ARCH_NO_PLINTH.has(entry.item.assetId)) {
              plinths.push({ x: lx, y: gy, z: lz, rotationRad: entry.item.rotationRad, radiusWu: Math.max(0.45, loaded.maxHorizRadius * entry.targetScale * 0.86), depthWu: entry.item.landmark ? 2.4 : 2.0, scaleX: sx, scaleZ: sz });
            }
          }
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
        pickableMeshes.push(inst);
      }
      mountedInstances += list.length;
    }
  };

  mountEntries(plan.mountedLandmarks, 'lm');
  mountEntries(plan.mountedLots, 'lot');

  // Infra GLBs (bridges, gates, quays)
  const mountInfra = (items: ReadonlyArray<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number; deckY?: number }>, lod: 'game' | 'lod1', tag: string): void => {
    const byAsset = new Map<string, typeof items[number][]>();
    for (const it of items) {
      const l = byAsset.get(it.assetId) ?? [];
      l.push(it);
      byAsset.set(it.assetId, l);
    }
    for (const [assetId, list] of byAsset) {
      const loaded = glbProvider.getCachedAsset(assetId, lod);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = tag === 'gate';
        inst.receiveShadow = true;
        inst.name = `atlas3:city-bp-infra:${place.slug}:${tag}:${assetId}`;
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaCacheKey = `${assetId}:${lod}`;
        list.forEach((it, idx) => {
          const gy = tag === 'bridge' && typeof it.deckY === 'number' ? it.deckY : sampleY(it.wx, it.wz) + (tag === 'bridge' ? 0.08 : 0.02);
          dummy.position.set(it.wx - anchorX, gy, it.wz - anchorZ);
          dummy.rotation.set(0, it.rotRad, 0);
          dummy.scale.setScalar(it.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      }
      mountedInstances += list.length;
    }
  };

  mountInfra(plan.bridges, 'lod1', 'bridge');
  mountInfra(plan.gates, 'game', 'gate');
  mountInfra(plan.quays, 'lod1', 'quay');

  // Soft instanced contact shadows (#1429 #4)
  if (shadowMatrices.length > 0) {
    const shadows = new THREE.InstancedMesh(materials.contactShadowGeo, materials.contactShadowMat, shadowMatrices.length);
    shadows.userData.isBlueprintSharedGeo = true; shadows.renderOrder = 1;
    shadows.name = `atlas3:city-bp-contact-shadows:${place.slug}`; shadows.userData.atlasShadowRole = 'building-shadow-blob';
    shadowMatrices.forEach((mat, i) => shadows.setMatrixAt(i, mat));
    shadows.instanceMatrix.needsUpdate = true; shadows.computeBoundingSphere(); group.add(shadows);
  }
  mountCityFoundationPlinths({ group, name: `atlas3:city-bp-plinths:${place.slug}`, plinthGeo: materials.unitPlinthGeo, plinthMat: materials.getPlinthMaterial(plan.realm.stylePack, plan.realm.capital), placements: plinths });

  // Biome-matched alpha-foliage park trees (cherry in Shima Bay, autumn+pine in Dornell, palms in Al-Dakar, etc.)
  const treesByKind = new Map<TerraConaTreeKind, Array<{ x: number; y: number; z: number; s: number; rot: number }>>();
  let treeCount = 0;
  for (const park of bp.parks) {
    if (treeCount >= MAX_PARK_TREES_MESHY || park.points.length < 3) break;
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const [px, py] of park.points) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    const step = Math.max(20, (maxX - minX) * 0.14);
    for (let gx = minX; gx <= maxX && treeCount < MAX_PARK_TREES_MESHY; gx += step) {
      for (let gy = minY; gy <= maxY && treeCount < MAX_PARK_TREES_MESHY; gy += step) {
        if (!pointInPoly(gx, gy, park.points)) continue;
        const p = toWorld(gx, gy, bp, anchorX, anchorZ, worldDiameter);
        const py = sampleY(p.wx, p.wz);
        if (py <= DRY_LAND_MIN_Y) continue;
        const kind = resolveBlueprintParkTreeKind(plan.realm, treeCount);
        const list = treesByKind.get(kind) ?? [];
        list.push({ x: p.wx - anchorX, y: py, z: p.wz - anchorZ, s: 0.78 + ((Math.round(gx + gy) % 5) * 0.1), rot: (gx * 0.37 + gy * 0.19) % (Math.PI * 2) });
        treesByKind.set(kind, list);
        treeCount += 1;
      }
    }
  }
  for (const [kind, list] of treesByKind) {
    const res = glbProvider.ensureTreeResources(kind);
    const trunks = new THREE.InstancedMesh(res.trunkGeo, res.trunkMat, list.length);
    const crowns = new THREE.InstancedMesh(res.crownGeo, res.crownMat, list.length);
    const blobs = new THREE.InstancedMesh(res.shadowGeo, res.shadowMat, list.length);
    trunks.userData.isBlueprintSharedGeo = crowns.userData.isBlueprintSharedGeo = blobs.userData.isBlueprintSharedGeo = true;
    trunks.receiveShadow = crowns.receiveShadow = true; blobs.renderOrder = 1;
    trunks.name = `atlas3:city-bp-trunks:${place.slug}:${kind}`; trunks.userData.atlasShadowRole = 'tree';
    crowns.name = `atlas3:city-bp-crowns:${place.slug}:${kind}`; crowns.userData.atlasShadowRole = 'tree';
    blobs.name = `atlas3:city-bp-tree-shadows:${place.slug}:${kind}`; blobs.userData.atlasShadowRole = 'tree-shadow-blob';
    list.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y - 0.06, tr.z); dummy.rotation.set(0, tr.rot, 0); dummy.scale.setScalar(tr.s); dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix); crowns.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x, Math.max(0.08, tr.y + 0.06), tr.z); dummy.scale.setScalar(tr.s * 0.85); dummy.updateMatrix();
      blobs.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = blobs.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere(); crowns.computeBoundingSphere(); blobs.computeBoundingSphere();
    group.add(trunks, crowns, blobs);
  }

  return { pickableMeshes, mountedInstances, treeCount };
}

/**
 * Mounts nearby secondary settlements (69 medium + 115 small) as authentic miniature Meshy GLB
 * clusters with soft contact shadows — zero cubes, zero floating yellow rings.
 */
export async function buildWorldMeshySettlementsGroup(args: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly glbProvider: CityBlueprintGlbProvider;
  readonly excludeSlug?: string | null;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly isPlayerView?: boolean;
}): Promise<{
  readonly group: THREE.Group;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly instanceCount: number;
  readonly hadMissingAsset: boolean;
}> {
  const { cameraX, cameraZ, span, sampleY, materials, glbProvider, excludeSlug, overrides, isPlayerView = true } = args;
  const reach = Math.max(125, span * 1.45);
  const reachSq = reach * reach;
  const visible = listTerraConaBlueprintPlaces().filter((p) => {
    if (p.slug === excludeSlug) return false;
    const dx = p.x - cameraX;
    const dz = p.z - cameraZ;
    return dx * dx + dz * dz <= reachSq;
  });

  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-settlements';
  if (visible.length === 0) return { group, pickableMeshes: [], instanceCount: 0, hadMissingAsset: false };

  type ClusterEntry = { item: ResolvedRenderItem; scale: number; tintHex: number; baseCustomName: string };
  const byAsset = new Map<string, ClusterEntry[]>();
  const neededAssets = new Set<string>();
  const shadowMatrices: THREE.Matrix4[] = []; const plinths: PlinthPlacement[] = [];
  const dummy = new THREE.Object3D();

  for (const place of visible) {
    const realm = realmForPlace(place);
    const isCap = place.tier === 'capital';
    const assets = isCap
      ? [...realm.landmarkIds.slice(0, 1), ...resolveSettlementClusterAssets(realm, 'medium')]
      : resolveSettlementClusterAssets(realm, place.tier as 'medium' | 'small');
    const count = isCap ? 7 : place.tier === 'medium' ? 4 : 2;
    for (let i = 0; i < count; i += 1) {
      const id = makeCityBlueprintBuildingId(place.slug, `lm-${i + 1}`);
      const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId ?? assets[i % assets.length]!;
      neededAssets.add(assetId);
      const angle = (i / count) * Math.PI * 2 + (place.realmId * 0.45);
      const dist = i === 0 ? 0 : isCap ? 5.2 + (i % 2) * 2.8 : place.tier === 'medium' ? 2.4 : 1.7;
      const rawWx = place.x + Math.cos(angle) * dist;
      const rawWz = place.z + Math.sin(angle) * dist;
      const dryOffset = sampleY(rawWx, rawWz) > DRY_LAND_MIN_Y;
      const baseWx = dryOffset ? rawWx : place.x;
      const baseWz = dryOffset ? rawWz : place.z;
      const wx = ov?.x !== undefined ? ov.x : baseWx;
      const wz = ov?.z !== undefined ? ov.z : baseWz;
      const ovScale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
      const baseScale = i === 0 && isCap ? 1.55 : isCap ? 0.92 : i === 0 && place.tier === 'medium' ? 0.85 : 0.62;
      const scale = baseScale * ovScale;
      const rotRad = typeof ov?.rotationRad === 'number' && Number.isFinite(ov.rotationRad) ? ov.rotationRad : angle + Math.PI * 0.5;
      const baseCustomName =
        i === 0 ? `${place.name} (${isCap ? 'Hauptstadt' : place.tier === 'medium' ? 'Mittelstadt' : 'Dorf'})` : `${place.name} · Haus #${i}`;
      const item = buildItemWithMeta({
        id,
        assetId,
        landmark: i === 0 && (isCap || place.tier === 'medium'),
        kind: isCap ? 'capital_building' : 'secondary_town',
        siteName: place.name,
        customName: ov?.customName ?? baseCustomName,
        ...(isPlayerView ? {} : ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        worldX: wx,
        worldZ: wz,
        localX: wx,
        localZ: wz,
        rotationRad: rotRad,
        scale: ovScale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
        footprintRadius: 1.8 * scale,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: place.capitalName,
        realm: place.realmName,
        ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
        ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
        ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
        ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
        ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
        ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
      });
      const list = byAsset.get(assetId) ?? [];
      list.push({ item, scale, tintHex: resolveBlueprintInstanceTintHex(realm, 'residential', undefined, i === 0, item.id), baseCustomName });
      byAsset.set(assetId, list);
    }
  }

  const loadedResults = await Promise.all([...neededAssets].map((id) => glbProvider.loadAsset(id, 'lod1')));
  const hadMissingAsset = loadedResults.some((res) => res === null);

  const pickableMeshes: THREE.InstancedMesh[] = [];
  const color = new THREE.Color();
  let instanceCount = 0;
  for (const [assetId, list] of byAsset) {
    const loaded = glbProvider.getCachedAsset(assetId, 'lod1');
    if (!loaded) continue;
    for (const part of loaded.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.name = `atlas3:city-bp-settlement-meshy:${assetId}`;
      inst.userData.terraConaAssetId = assetId;
      inst.userData.terraConaCacheKey = `${assetId}:lod1`;
      inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
      inst.userData.terraConaInstances = list.map((e) => e.item);
      inst.userData.terraConaBaseDefaults = list.map((e) => ({
        customName: e.baseCustomName,
        gmNote: undefined,
      }));
      list.forEach((e, idx) => {
        const gy = groundBuildingY(e.item.worldX, e.item.worldZ, e.item.footprintRadius, sampleY);
        dummy.position.set(e.item.worldX, gy, e.item.worldZ);
        dummy.rotation.set(0, e.item.rotationRad, 0);
        const sx = e.item.scaleX ?? 1; const sz = e.item.scaleZ ?? 1;
        dummy.scale.set(e.scale * sx, e.scale, e.scale * sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        color.setHex(e.tintHex);
        inst.setColorAt(idx, color);
        if (part === loaded.parts[0]) {
          const sr = Math.max(1.1, loaded.maxHorizRadius * e.scale * 2.1);
          dummy.position.set(e.item.worldX, gy + 0.04, e.item.worldZ); dummy.scale.set(sr * sx, 1, sr * sz); dummy.updateMatrix();
          shadowMatrices.push(dummy.matrix.clone());
          plinths.push({ x: e.item.worldX, y: gy, z: e.item.worldZ, rotationRad: e.item.rotationRad, radiusWu: Math.max(0.55, loaded.maxHorizRadius * e.scale * 1.1), depthWu: 1.9, scaleX: sx, scaleZ: sz, stylePack: REALM_BY_NAME_STYLE.get(e.item.realm) ?? 'euro-civic' });
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
      pickableMeshes.push(inst);
    }
    instanceCount += list.length;
  }

  if (shadowMatrices.length > 0) {
    const shadows = new THREE.InstancedMesh(materials.contactShadowGeo, materials.contactShadowMat, shadowMatrices.length);
    shadows.userData.isBlueprintSharedGeo = true; shadows.renderOrder = 1; shadows.name = 'atlas3:city-bp-settlement-shadows';
    shadowMatrices.forEach((m, i) => shadows.setMatrixAt(i, m));
    shadows.instanceMatrix.needsUpdate = true; shadows.computeBoundingSphere(); group.add(shadows);
  }
  const plinthsByStyle = new Map<string, PlinthPlacement[]>();
  for (const p of plinths) { const sp = p.stylePack ?? 'euro-civic'; const l = plinthsByStyle.get(sp) ?? []; l.push(p); plinthsByStyle.set(sp, l); }
  for (const [sp, list] of plinthsByStyle) {
    mountCityFoundationPlinths({ group, name: `atlas3:city-bp-settlement-plinths:${sp}`, plinthGeo: materials.unitPlinthGeo, plinthMat: materials.getPlinthMaterial(sp), placements: list });
  }

  group.updateMatrixWorld(true);
  return { group, pickableMeshes, instanceCount, hadMissingAsset };
}
