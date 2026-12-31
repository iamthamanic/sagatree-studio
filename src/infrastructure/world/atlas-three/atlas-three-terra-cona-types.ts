/**
 * atlas-three-terra-cona-types — Shared types, texture/material disposal & raw GLB merge helpers.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  AtlasGraphicsPresetId,
  TerraConaBuildingEditsState,
  TerraConaBuildingOverride,
  TerraConaInteriorOptionsFields,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_REALMS,
  listTerraConaBlueprintPlaces,
  terraConaCityWorldRadius,
  type TerraConaBuildingArchetype,
  type TerraConaBuildingKind,
  type TerraConaCityApronStyle,
  type TerraConaRealm,
  type TerraConaRoofStyle,
  TerraConaCityWallStyle,
  TerraConaLodBand,
  TerraConaMapStyle,
  TerraConaStylePackId,
  TerraConaTreeKind,
} from '../../../domains/world/terra-cona';
import { resolveCityGroundTintHex } from './atlas-three-city-ground-palettes';

type LoadedAssetPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
};

type LoadedAsset = {
  readonly parts: readonly LoadedAssetPart[];
  readonly maxHorizRadius: number;
  readonly extentX?: number;
  readonly extentY?: number;
  readonly extentZ?: number;
};

export type TerraConaCityHubInfo = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly active: boolean;
  readonly tintHex: number;
};

export type TerraConaBuildingPickHit = {
  readonly capital: string;
  readonly realm: string;
  readonly buildingId: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly kind: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly customName?: string;
  readonly gmNote?: string;
  readonly rotationRad: number;
  readonly scale: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly isCustom: boolean;
  readonly hasOverride: boolean;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly radiusWu: number;
  readonly widthM?: number;
  readonly depthM?: number;
  readonly heightM?: number;
  readonly archetype?: TerraConaBuildingArchetype;
  readonly roofStyle?: TerraConaRoofStyle;
  readonly defaultBasement?: boolean;
} & TerraConaInteriorOptionsFields;

type ResolvedRenderItem = {
  readonly id: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly kind: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly customName?: string;
  readonly gmNote?: string;
  readonly worldX: number;
  readonly worldZ: number;
  readonly localX: number;
  readonly localZ: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly footprintRadius: number;
  readonly isCustom: boolean;
  readonly hasOverride: boolean;
  readonly capital: string;
  readonly realm: string;
  readonly widthM?: number;
  readonly depthM?: number;
  readonly heightM?: number;
  readonly archetype?: TerraConaBuildingArchetype;
  readonly roofStyle?: TerraConaRoofStyle;
  readonly defaultBasement?: boolean;
} & TerraConaInteriorOptionsFields;

export type AtlasThreeTerraConaStats = {
  readonly enabled: boolean;
  readonly lod: TerraConaLodBand;
  readonly visibleCities: number;
  readonly visibleSites: number;
  readonly customBuildingCount: number;
  readonly instanceCount: number;
  readonly roadCount: number;
  readonly treeCount: number;
  readonly loadedAssets: number;
  readonly mapReady: boolean;
  readonly highlightDisposedCount: number;
  readonly cityBlueprint?: {
    readonly activeSlug: string | null;
    readonly activePlaceName: string | null;
    readonly activeTier: 'capital' | 'medium' | 'small' | null;
    readonly loadedLots: number;
    readonly loadedLandmarks: number;
    readonly worldSettlementNodes: number;
    readonly disposedCount: number;
    readonly isPlayerView: boolean;
  };
};

export type AtlasThreeTerraConaDirtyBounds = {
  readonly prevRevisionKey: string;
  readonly revisionKey: string;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
};

export type AtlasThreeTerraConaSyncInput = {
  readonly enabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly span: number;
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly settlementCapital: string | null;
  readonly buildingEdits?: TerraConaBuildingEditsState | null;
  readonly terrainRevisionKey?: string;
  readonly terrainDirtyBounds?: AtlasThreeTerraConaDirtyBounds | null;
  readonly mapReady?: boolean;
  readonly mapStyle?: TerraConaMapStyle;
  readonly sampleGroundY?: (x: number, z: number) => number;
  readonly isPlayerView?: boolean;
  readonly activeBlueprintSlug?: string | null;
};

function addTex(val: unknown, out: Set<THREE.Texture>): void {
  if (val instanceof THREE.Texture) out.add(val);
}

function collectTextures(material: THREE.Material, out: Set<THREE.Texture>): void {
  if (material instanceof THREE.MeshStandardMaterial) {
    addTex(material.map, out);
    addTex(material.normalMap, out);
    addTex(material.roughnessMap, out);
    addTex(material.metalnessMap, out);
    addTex(material.emissiveMap, out);
    addTex(material.aoMap, out);
    addTex(material.alphaMap, out);
    addTex(material.bumpMap, out);
    addTex(material.lightMap, out);
    addTex(material.envMap, out);
    addTex(material.displacementMap, out);
  }
  if (material instanceof THREE.MeshPhysicalMaterial) {
    addTex(material.clearcoatMap, out);
    addTex(material.clearcoatRoughnessMap, out);
    addTex(material.clearcoatNormalMap, out);
    addTex(material.sheenColorMap, out);
    addTex(material.sheenRoughnessMap, out);
    addTex(material.specularIntensityMap, out);
    addTex(material.specularColorMap, out);
    addTex(material.transmissionMap, out);
    addTex(material.thicknessMap, out);
    addTex(material.iridescenceMap, out);
    addTex(material.iridescenceThicknessMap, out);
  }
}

function disposeMaterialList(materials: readonly THREE.Material[], disposeTextures: boolean): void {
  const textures = new Set<THREE.Texture>();
  for (const mat of materials) {
    if (disposeTextures) collectTextures(mat, textures);
    mat.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
  }
}

function createCobblestoneTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#5c5346';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  let seed = 13862026;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let r = 0; r < rows; r += 1) {
    const shift = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const x = c * cw + shift + 2;
      const y = r * rh + 2;
      const w = cw - 4;
      const h = rh - 4;
      const shade = 108 + Math.floor((rand() - 0.5) * 34);
      const warm = Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + Math.floor(warm * 0.5)}, ${shade - 10})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function tuneStandardMaterial(raw: THREE.Material): THREE.Material {
  const mat = raw.clone();
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.roughness = Math.max(0.62, Math.min(0.96, mat.roughness));
    mat.metalness = Math.max(0.0, Math.min(0.28, mat.metalness));
    // Ensure crisp shading on single-walled GLBs without hiding roofs or doorways
    mat.side = THREE.DoubleSide;
    mat.envMapIntensity = 0.65;
  }
  return mat;
}

type RawPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly sourceMat: THREE.Material;
};

function mergeRawParts(parts: readonly RawPart[]): LoadedAssetPart[] {
  const byMatUuid = new Map<string, RawPart[]>();
  for (const part of parts) {
    const key = part.sourceMat.uuid;
    const list = byMatUuid.get(key) ?? [];
    list.push(part);
    byMatUuid.set(key, list);
  }
  const merged: LoadedAssetPart[] = [];
  for (const group of byMatUuid.values()) {
    const clonedMat = tuneStandardMaterial(group[0]!.sourceMat);
    if (group.length === 1) {
      merged.push({ geometry: group[0]!.geometry, material: clonedMat });
      continue;
    }
    const geos = group.map((p) => p.geometry);
    const combined = mergeGeometries(geos, false);
    if (!combined) {
      for (const p of group) {
        merged.push({ geometry: p.geometry, material: p === group[0] ? clonedMat : clonedMat.clone() });
      }
      continue;
    }
    for (const geo of geos) geo.dispose();
    merged.push({ geometry: combined, material: clonedMat });
  }
  return merged;
}

function boundsOverlapCircle(
  bounds: AtlasThreeTerraConaDirtyBounds,
  cx: number,
  cz: number,
  radius: number,
): boolean {
  const closestX = Math.max(bounds.minX, Math.min(cx, bounds.maxX));
  const closestZ = Math.max(bounds.minZ, Math.min(cz, bounds.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz <= radius * radius;
}

const HEAVY_FABRIC_ASSET_IDS = new Set([
  'p2-jp-machiya-corner',
  'p2-jp-teahouse-courtyard',
]);

export {
  type LoadedAssetPart,
  type LoadedAsset,
  type ResolvedRenderItem,
  type RawPart,
  addTex,
  collectTextures,
  disposeMaterialList,
  createCobblestoneTexture,
  tuneStandardMaterial,
  mergeRawParts,
  boundsOverlapCircle,
  HEAVY_FABRIC_ASSET_IDS,
};

const REALM_BY_CAPITAL = new Map(TERRA_CONA_REALMS.map((r) => [r.capital, r]));
const REALM_BY_ID = new Map(TERRA_CONA_REALMS.map((r) => [r.id, r]));

type PrecomputedSettlementHub = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly activateRSq: number;
  readonly tintHex: number;
};

let cachedSettlementHubs: readonly PrecomputedSettlementHub[] | null = null;
function getSettlementHubs(): readonly PrecomputedSettlementHub[] {
  if (cachedSettlementHubs) return cachedSettlementHubs;
  const out: PrecomputedSettlementHub[] = [];
  for (const place of listTerraConaBlueprintPlaces()) {
    if (place.tier === 'capital') continue;
    const activateR = Math.max(24, place.worldRadiusWu * 3.2);
    const realm = REALM_BY_ID.get(place.realmId);
    out.push({
      x: place.x,
      z: place.z,
      radius: Math.max(10, place.worldRadiusWu * 1.15),
      activateRSq: activateR * activateR,
      tintHex: resolveCityGroundTintHex(realm?.stylePack ?? 'euro-civic', realm?.capital),
    });
  }
  cachedSettlementHubs = out;
  return out;
}

export function findNearestTerraConaCityHub(
  cameraX: number,
  cameraZ: number,
  hubScratch: { x: number; z: number; radius: number; active: boolean; tintHex: number },
  enabled: boolean,
  cityAnchors: ReadonlyMap<string, { x: number; z: number; radius: number }>,
): TerraConaCityHubInfo {
  if (!enabled) {
    hubScratch.x = 0;
    hubScratch.z = 0;
    hubScratch.radius = 0;
    hubScratch.active = false;
    hubScratch.tintHex = 0x9c9484;
    return hubScratch;
  }
  let bestDistSq = Infinity;
  let bestX = 0;
  let bestZ = 0;
  let bestR = 0;
  let bestTint = 0x9c9484;
  let found = false;

  for (const [capital, anchor] of cityAnchors) {
    const activateCapR = Math.max(95, anchor.radius * 3.4);
    const dx = anchor.x - cameraX;
    const dz = anchor.z - cameraZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= activateCapR * activateCapR && dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = anchor.x;
      bestZ = anchor.z;
      bestR = anchor.radius;
      const realm = REALM_BY_CAPITAL.get(capital);
      bestTint = resolveCityGroundTintHex(realm?.stylePack ?? 'euro-civic', capital);
      found = true;
    }
  }

  // Also cover all 184 visited/nearby secondary settlements (precomputed, zero per-frame Map lookups).
  const settlements = getSettlementHubs();
  for (let i = 0; i < settlements.length; i += 1) {
    const s = settlements[i]!;
    const dx = s.x - cameraX;
    const dz = s.z - cameraZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= s.activateRSq && dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = s.x;
      bestZ = s.z;
      bestR = s.radius;
      bestTint = s.tintHex;
      found = true;
    }
  }

  if (!found) {
    hubScratch.x = 0;
    hubScratch.z = 0;
    hubScratch.radius = 0;
    hubScratch.active = false;
    hubScratch.tintHex = 0x9c9484;
    return hubScratch;
  }
  hubScratch.x = bestX;
  hubScratch.z = bestZ;
  hubScratch.radius = bestR;
  hubScratch.active = true;
  hubScratch.tintHex = bestTint;
  return hubScratch;
}

export function dequantizeGeometryToFloat32(geometry: THREE.BufferGeometry): void {
  for (const key of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(key);
    if (!attr || !('array' in attr) || (attr.array instanceof Float32Array && !attr.normalized)) continue;
    const { count, itemSize } = attr;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i += 1) {
      if (itemSize >= 1) out[i * itemSize] = attr.getX(i);
      if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
      if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
      if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
    }
    geometry.setAttribute(key, new THREE.BufferAttribute(out, itemSize, false));
  }
}

export function disposeRawGltfScene(scene: THREE.Object3D): void {
  const rawGeosToDispose: THREE.BufferGeometry[] = [];
  const rawMatsToDispose: THREE.Material[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    rawGeosToDispose.push(obj.geometry);
    const m = obj.material;
    if (Array.isArray(m)) rawMatsToDispose.push(...m);
    else if (m) rawMatsToDispose.push(m);
  });
  for (const g of rawGeosToDispose) g.dispose();
  disposeMaterialList(rawMatsToDispose, true);
}

export function normalizeMergedAssetPartsWithExtents(
  merged: readonly LoadedAssetPart[],
  role: string,
): {
  readonly maxHorizRadius: number;
  readonly extentX: number;
  readonly extentY: number;
  readonly extentZ: number;
} {
  const box = new THREE.Box3();
  for (const part of merged) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  const horizMax = Math.max(size.x, size.z, 0.001);
  const maxDim = Math.max(horizMax, size.y, 0.001);
  const targetExtent = role === 'landmark' ? 4.8 : 3.4;
  const scale = targetExtent / maxDim;
  const center = new THREE.Vector3();
  box.getCenter(center);
  for (const part of merged) {
    part.geometry.translate(-center.x, -box.min.y, -center.z);
    part.geometry.scale(scale, scale, scale);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return {
    maxHorizRadius: Math.hypot(size.x, size.z) * 0.5 * scale,
    extentX: size.x * scale,
    extentY: size.y * scale,
    extentZ: size.z * scale,
  };
}

export function normalizeMergedAssetParts(
  merged: readonly LoadedAssetPart[],
  role: string,
): number {
  return normalizeMergedAssetPartsWithExtents(merged, role).maxHorizRadius;
}

export function resolveVisibleTerraConaRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
  if (input.mapScale === 'settlement' && input.settlementCapital) {
    const found = TERRA_CONA_REALMS.find((r) => r.capital === input.settlementCapital);
    return found ? [found] : [];
  }
  const reach = Math.max(95, input.span * 1.45);
  return TERRA_CONA_REALMS.filter((realm) => {
    const d = Math.hypot(input.cameraX - realm.capitalX, input.cameraZ - realm.capitalY);
    return d <= reach;
  });
}

export function evictUnusedTerraConaAssets(
  cache: Map<string, LoadedAsset>,
  cityGroups: ReadonlyMap<string, THREE.Group>,
  siteGroups: ReadonlyMap<string, THREE.Group>,
  customGroup: THREE.Group | null,
  maxCachedAssets: number,
  extraGroup?: THREE.Group | null,
): void {
    if (cache.size <= maxCachedAssets) return;
    const inUse = new Set<string>();
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && typeof obj.userData.terraConaCacheKey === 'string') {
          inUse.add(obj.userData.terraConaCacheKey);
        }
      });
    };
    for (const city of cityGroups.values()) collect(city);
    for (const site of siteGroups.values()) collect(site);
    if (customGroup) collect(customGroup);
    if (extraGroup) collect(extraGroup);

    const keys = [...cache.keys()];
    for (const cacheKey of keys) {
      if (cache.size <= maxCachedAssets) break;
      if (inUse.has(cacheKey)) continue;
      const asset = cache.get(cacheKey);
      if (!asset) continue;
      const mats: THREE.Material[] = [];
      for (const part of asset.parts) {
        part.geometry.dispose();
        mats.push(part.material);
      }
      disposeMaterialList(mats, true);
      cache.delete(cacheKey);
    }
  }
