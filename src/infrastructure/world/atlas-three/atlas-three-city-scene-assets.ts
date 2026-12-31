/**
 * atlas-three-city-scene-assets — Isolated Meshopt GLB loader & real-asset mounter
 * for compiled CityBlueprintV1 3D city scenes. Places ALL water-spanning bridges,
 * ALL named landmarks (zero grey fallback boxes), instanced parcel buildings
 * (`game` inner / `lod1` outer), stone foundation plinths, and foliage-card park trees.
 *
 * Zero React, zero city hardcodes, zero BoxGeometry replacement buildings.
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-scene-assets.ts
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type {
  CompiledCity3dBridge,
  CompiledCity3dLandmark,
  CompiledCity3dLot,
  CompiledCity3dScene,
} from '../../../domains/world/city-blueprint';
import {
  TERRA_CONA_ASSET_BY_ID,
  makeCityBlueprintBuildingId,
  resolveBlueprintInstanceTintHex,
  resolveBlueprintParkTreeKind,
  resolveCompiledCityAssetSet,
  type TerraConaTreeKind,
} from '../../../domains/world/terra-cona';
import {
  normalizeSolavisImportedMaterials,
} from '../../solavis-engine';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import {
  createChamferedPlinthGeometry,
  resolveCityPlinthColorHex,
} from './atlas-three-city-ground-streets';
import {
  buildBranchedTreeTrunk,
  buildFoliageCardCrown,
  createBarkMaterial,
  createFoliageMaterial,
} from './atlas-three-nature-kit';
import {
  dequantizeGeometryToFloat32,
  disposeMaterialList,
  disposeRawGltfScene,
  mergeRawParts,
  type RawPart,
  type TerraConaBuildingPickHit,
} from './atlas-three-terra-cona-types';

type UnitAssetPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
};

type UnitAsset = {
  readonly assetId: string;
  readonly parts: readonly UnitAssetPart[];
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  readonly horizMax: number;
};

export type City3dHitRecord = {
  readonly kind: 'landmark' | 'lot' | 'bridge';
  readonly hit: TerraConaBuildingPickHit;
};

export type MountedCity3dAssets = {
  readonly group: THREE.Group;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly bridgesPlaced: number;
  readonly landmarksPlaced: number;
  readonly lotsPlaced: number;
  readonly treesPlaced: number;
  readonly missingAssets: readonly string[];
  readonly dispose: () => void;
};

const TREE_TINTS: Readonly<Record<TerraConaTreeKind, number>> = {
  broadleaf: 0x8fb076,
  autumn: 0xcfa06e,
  pine: 0x6f9468,
  cypress: 0x7c9c64,
  palm: 0x99b86c,
  cherry: 0xe6b8c8,
  volcanic: 0x8e867c,
};

function createConfiguredLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

async function loadUnitAsset(
  loader: GLTFLoader,
  assetId: string,
  tier: 'game' | 'lod1',
): Promise<UnitAsset | null> {
  const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
  if (!def) return null;
  const url = tier === 'lod1' ? def.lod1Url : def.gameUrl;
  await MeshoptDecoder.ready;

  const gltf = await new Promise<{ scene: THREE.Group } | null>((resolve) => {
    loader.load(
      url,
      (res) => resolve(res),
      undefined,
      () => resolve(null),
    );
  });
  if (!gltf) return null;

  normalizeSolavisImportedMaterials(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  const rawParts: RawPart[] = [];
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const g = obj.geometry.clone();
    dequantizeGeometryToFloat32(g);
    g.applyMatrix4(obj.matrixWorld);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const c = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
    }
    const sourceMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (sourceMat) {
      rawParts.push({ geometry: g, sourceMat });
    } else {
      g.dispose();
    }
  });
  const merged = mergeRawParts(rawParts);
  // Dispose raw geometries & raw materials ONLY AFTER mergeRawParts clones them; keep transferred textures alive.
  const rawGeos: THREE.BufferGeometry[] = [];
  const rawMats: THREE.Material[] = [];
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    rawGeos.push(obj.geometry);
    if (Array.isArray(obj.material)) rawMats.push(...obj.material);
    else if (obj.material) rawMats.push(obj.material);
  });
  for (const g of rawGeos) g.dispose();
  disposeMaterialList(rawMats, false);
  if (merged.length === 0) {
    disposeRawGltfScene(gltf.scene);
    return null;
  }
  const box = new THREE.Box3();
  for (const part of merged) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const horizMax = Math.max(size.x, size.z, 0.001);
  const invScale = 1 / horizMax;
  for (const part of merged) {
    part.geometry.translate(-center.x, -box.min.y, -center.z);
    part.geometry.scale(invScale, invScale, invScale);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return {
    assetId,
    parts: merged,
    sizeX: Math.max(0.05, size.x * invScale),
    sizeY: Math.max(0.05, size.y * invScale),
    sizeZ: Math.max(0.05, size.z * invScale),
    horizMax: 1,
  };
}

function disposeUnitAsset(asset: UnitAsset): void {
  const matSet = new Set<THREE.Material>();
  for (const part of asset.parts) {
    part.geometry.dispose();
    matSet.add(part.material);
  }
  disposeMaterialList([...matSet], true);
}

export class City3dAssetCache {
  private readonly loader = createConfiguredLoader();
  private readonly cache = new Map<string, UnitAsset>();
  private readonly inflight = new Map<string, Promise<UnitAsset | null>>();
  private disposed = false;

  get(assetId: string, tier: 'game' | 'lod1'): Promise<UnitAsset | null> {
    if (this.disposed) return Promise.resolve(null);
    const key = `${tier}:${assetId}`;
    const existing = this.cache.get(key);
    if (existing) return Promise.resolve(existing);
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const p = loadUnitAsset(this.loader, assetId, tier)
      .then((asset) => {
        this.inflight.delete(key);
        if (!asset) return null;
        if (this.disposed) {
          disposeUnitAsset(asset);
          return null;
        }
        this.cache.set(key, asset);
        return asset;
      })
      .catch(() => {
        this.inflight.delete(key);
        return null;
      });
    this.inflight.set(key, p);
    return p;
  }

  dispose(): void {
    this.disposed = true;
    for (const asset of this.cache.values()) disposeUnitAsset(asset);
    this.cache.clear();
    this.inflight.clear();
  }
}

function buildHitRecord(
  compiled: CompiledCity3dScene,
  realmName: string,
  assetId: string,
  lm: CompiledCity3dLandmark,
): TerraConaBuildingPickHit {
  const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
  const isSecret = lm.gmOnly || lm.role === 'secret';
  return {
    capital: compiled.name,
    realm: realmName,
    buildingId: makeCityBlueprintBuildingId(compiled.slug, lm.id),
    assetId,
    landmark: true,
    kind: compiled.isCapital ? 'capital_building' : 'secondary_town',
    siteName: lm.name,
    gmNote: isSecret ? lm.note : undefined,
    rotationRad: lm.rotY,
    scale: 1,
    isCustom: false,
    hasOverride: false,
    worldX: lm.wx,
    worldY: lm.groundY,
    worldZ: lm.wz,
    radiusWu: Math.max(lm.wM, lm.dM) * 0.55,
    widthM: Math.round(lm.wM),
    depthM: Math.round(lm.dM),
    heightM: def?.heightM ?? 20,
    archetype: def?.archetype,
    roofStyle: def?.roofStyle,
    defaultBasement: def?.defaultBasement ?? true,
    ...(isSecret ? { interiorSecretForPlayers: true } : {}),
  };
}

function buildLotHitRecord(
  compiled: CompiledCity3dScene,
  realmName: string,
  assetId: string,
  lot: CompiledCity3dLot,
): TerraConaBuildingPickHit {
  const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
  return {
    capital: compiled.name,
    realm: realmName,
    buildingId: makeCityBlueprintBuildingId(compiled.slug, lot.id),
    assetId,
    landmark: false,
    kind: compiled.isCapital ? 'capital_building' : 'secondary_town',
    siteName: `${lot.district} · ${lot.role}`,
    rotationRad: lot.rotY,
    scale: 1,
    isCustom: false,
    hasOverride: false,
    worldX: lot.wx,
    worldY: lot.groundY,
    worldZ: lot.wz,
    radiusWu: Math.max(lot.wM, lot.dM) * 0.55,
    widthM: Math.round(lot.wM),
    depthM: Math.round(lot.dM),
    heightM: Math.max(4, lot.floors * 3.8),
    archetype: def?.archetype,
    roofStyle: def?.roofStyle,
    defaultBasement: def?.defaultBasement ?? false,
  };
}

export async function mountCompiledCityAssets(args: {
  readonly compiled: CompiledCity3dScene;
  readonly assetCache: City3dAssetCache;
  readonly pbrMapCache: AtlasThreePbrMapCache;
  readonly maxLots: number;
  readonly lodGameInnerRadiusM: number;
  readonly isCancelled: () => boolean;
}): Promise<MountedCity3dAssets> {
  const { compiled, assetCache, pbrMapCache, maxLots, lodGameInnerRadiusM, isCancelled } = args;
  const assetSet = resolveCompiledCityAssetSet(compiled);
  const group = new THREE.Group();
  group.name = `city3d:assets:${compiled.slug}`;
  const pickableMeshes: THREE.InstancedMesh[] = [];
  const missingAssets = new Set<string>();
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Resolve asset IDs deterministically
  const lmItems = compiled.landmarks.map((lm, i) => ({
    lm,
    assetId: assetSet.resolveLandmarkAssetId(lm, i),
  }));
  const activeLots = [...compiled.lots]
    .sort((a, b) => a.distFromCenter - b.distFromCenter)
    .slice(0, maxLots);
  const lotItems = activeLots.map((lot, i) => ({
    lot,
    assetId: assetSet.resolveLotAssetId(lot, i),
    tier: (lot.distFromCenter <= lodGameInnerRadiusM ? 'game' : 'lod1') as 'game' | 'lod1',
  }));

  // Batch load unique assets in parallel
  const needed = new Map<string, { assetId: string; tier: 'game' | 'lod1' }>();
  if (compiled.bridges.length > 0) {
    needed.set(`game:${assetSet.bridgeAssetId}`, { assetId: assetSet.bridgeAssetId, tier: 'game' });
  }
  for (const item of lmItems) {
    needed.set(`game:${item.assetId}`, { assetId: item.assetId, tier: 'game' });
  }
  for (const item of lotItems) {
    needed.set(`${item.tier}:${item.assetId}`, { assetId: item.assetId, tier: item.tier });
  }

  const loaded = new Map<string, UnitAsset>();
  await Promise.all(
    [...needed.entries()].map(async ([key, req]) => {
      const asset = await assetCache.get(req.assetId, req.tier);
      if (asset) loaded.set(key, asset);
      else missingAssets.add(req.assetId);
    }),
  );

  if (isCancelled()) {
    return {
      group,
      pickableMeshes: [],
      bridgesPlaced: 0,
      landmarksPlaced: 0,
      lotsPlaced: 0,
      treesPlaced: 0,
      missingAssets: [...missingAssets],
      dispose: () => {},
    };
  }

  const plinthGeo = createChamferedPlinthGeometry();
  const cobble = pbrMapCache.loadSet('cobble');
  const plinthMat = new THREE.MeshStandardMaterial({
    color: resolveCityPlinthColorHex(assetSet.realm.stylePack),
    map: cobble?.diff ?? undefined,
    roughness: 0.92,
    metalness: 0.04,
  });

  // 1) Bridges — ALL compiled water-spanning bridges with solid dry abutments
  let bridgesPlaced = 0;
  const bridgeAsset = loaded.get(`game:${assetSet.bridgeAssetId}`);
  const abutmentPlacements: Array<{ x: number; y: number; z: number; rotY: number; w: number; d: number }> = [];
  if (bridgeAsset && compiled.bridges.length > 0) {
    const orientYaw = bridgeAsset.sizeX >= bridgeAsset.sizeZ ? 0 : Math.PI * 0.5;
    const longDim = Math.max(bridgeAsset.sizeX, bridgeAsset.sizeZ);
    const shortDim = Math.max(0.15, Math.min(bridgeAsset.sizeX, bridgeAsset.sizeZ));
    const bridgeYDim = Math.max(0.15, bridgeAsset.sizeY);
    for (const part of bridgeAsset.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, compiled.bridges.length);
      mesh.name = `city3d:bridges:${assetSet.bridgeAssetId}`;
      mesh.userData.isSharedAssetGeo = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      compiled.bridges.forEach((b: CompiledCity3dBridge, i: number) => {
        const spanS = (b.lenM * 1.12) / longDim;
        const widthS = (b.widthM * 1.15) / shortDim;
        const heightS = Math.min(18, Math.max(8, b.lenM * 0.11)) / bridgeYDim;
        dummy.position.set(b.wx, compiled.heightfield.waterLevel - 0.6, b.wz);
        dummy.rotation.set(0, b.rotY + orientYaw, 0);
        if (orientYaw === 0) dummy.scale.set(spanS, heightS, widthS);
        else dummy.scale.set(widthS, heightS, spanS);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    for (const b of compiled.bridges) {
      const hx = Math.cos(b.rotY) * (b.lenM * 0.54);
      const hz = -Math.sin(b.rotY) * (b.lenM * 0.54);
      abutmentPlacements.push(
        { x: b.wx + hx, y: b.deckY, z: b.wz + hz, rotY: b.rotY, w: b.widthM * 0.72, d: 6.5 },
        { x: b.wx - hx, y: b.deckY, z: b.wz - hz, rotY: b.rotY, w: b.widthM * 0.72, d: 6.5 },
      );
    }
    bridgesPlaced = compiled.bridges.length;
  }

  // 2) Landmarks — ALL visible landmarks using real textured Meshy GLBs
  const lmByAsset = new Map<string, Array<{ lm: CompiledCity3dLandmark; assetId: string }>>();
  for (const item of lmItems) {
    if (!loaded.has(`game:${item.assetId}`)) continue;
    const list = lmByAsset.get(item.assetId) ?? [];
    list.push(item);
    lmByAsset.set(item.assetId, list);
  }
  const plinthEntries: Array<{ x: number; y: number; z: number; rotY: number; sx: number; sz: number; d: number }> = [];
  let landmarksPlaced = 0;
  for (const [assetId, list] of lmByAsset.entries()) {
    const asset = loaded.get(`game:${assetId}`)!;
    const hits = list.map((entry) => buildHitRecord(compiled, assetSet.realm.name, assetId, entry.lm));
    asset.parts.forEach((part, pIdx) => {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      mesh.name = `city3d:landmarks:${assetId}:${pIdx}`;
      mesh.userData.isSharedAssetGeo = true;
      mesh.userData.city3dHits = hits;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      list.forEach((entry, i) => {
        const lm = entry.lm;
        const safeX = Math.max(0.25, asset.sizeX);
        const safeZ = Math.max(0.25, asset.sizeZ);
        const safeY = Math.max(0.15, asset.sizeY);
        const targetW = lm.wM * 1.08;
        const targetD = lm.dM * 1.08;
        const sx = targetW / safeX;
        const sz = targetD / safeZ;
        const avgSpan = (targetW + targetD) * 0.5;
        const clampedWorldH = Math.max(16, Math.min(62, avgSpan * asset.sizeY * 1.05));
        const sy = clampedWorldH / safeY;
        dummy.position.set(lm.wx, lm.groundY - 0.35, lm.wz);
        dummy.rotation.set(0, lm.rotY, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      pickableMeshes.push(mesh);
    });
    for (const entry of list) {
      const lm = entry.lm;
      plinthEntries.push({
        x: lm.wx, y: lm.groundY, z: lm.wz, rotY: lm.rotY,
        sx: Math.max(lm.wM, lm.dM) * 0.78, sz: Math.max(lm.wM, lm.dM) * 0.78, d: 4.5,
      });
      landmarksPlaced += 1;
    }
  }

  // 3) Lots — Instanced real Meshy GLBs with `game` inner / `lod1` outer
  const lotGroups = new Map<string, Array<{ lot: CompiledCity3dLot; assetId: string; tier: 'game' | 'lod1' }>>();
  for (const item of lotItems) {
    const key = `${item.tier}:${item.assetId}`;
    if (!loaded.has(key)) continue;
    const list = lotGroups.get(key) ?? [];
    list.push(item);
    lotGroups.set(key, list);
  }
  let lotsPlaced = 0;
  for (const [key, list] of lotGroups.entries()) {
    const asset = loaded.get(key)!;
    const hits = list.map((entry) => buildLotHitRecord(compiled, assetSet.realm.name, entry.assetId, entry.lot));
    asset.parts.forEach((part, pIdx) => {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      mesh.name = `city3d:lots:${key}:${pIdx}`;
      mesh.userData.isSharedAssetGeo = true;
      mesh.userData.city3dHits = hits;
      mesh.castShadow = list[0]!.tier === 'game';
      mesh.receiveShadow = true;
      list.forEach((entry, i) => {
        const lot = entry.lot;
        const safeX = Math.max(0.25, asset.sizeX);
        const safeZ = Math.max(0.25, asset.sizeZ);
        const safeY = Math.max(0.25, asset.sizeY);
        const baseScale = Math.min((lot.wM * 0.94) / safeX, (lot.dM * 0.94) / safeZ);
        const maxRatio = 1.45;
        const sx = Math.min(baseScale * maxRatio, (lot.wM * 0.94) / safeX);
        const sz = Math.min(baseScale * maxRatio, (lot.dM * 0.94) / safeZ);
        const targetH = Math.max(7.5, lot.floors * 4.0);
        const footMean = (sx * safeX + sz * safeZ) * 0.5;
        const sy = Math.max(footMean * 0.72, Math.min(footMean * 1.45, targetH / safeY));
        dummy.position.set(lot.wx, lot.groundY - 0.35, lot.wz);
        dummy.rotation.set(0, lot.rotY, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        colorTmp.setHex(
          resolveBlueprintInstanceTintHex(assetSet.realm, lot.role, lot.styleZone, false, lot.id),
        );
        mesh.setColorAt(i, colorTmp);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      pickableMeshes.push(mesh);
    });
    for (const entry of list) {
      const lot = entry.lot;
      plinthEntries.push({
        x: lot.wx, y: lot.groundY, z: lot.wz, rotY: lot.rotY,
        sx: lot.wM * 0.7, sz: lot.dM * 0.7, d: 3.2,
      });
      lotsPlaced += 1;
    }
  }

  // Unified foundation plinths + bridge abutment pads
  const totalPlinths = plinthEntries.length + abutmentPlacements.length;
  if (totalPlinths > 0) {
    const pMesh = new THREE.InstancedMesh(plinthGeo, plinthMat, totalPlinths);
    pMesh.name = 'city3d:plinths';
    pMesh.receiveShadow = true;
    let idx = 0;
    for (const p of plinthEntries) {
      dummy.position.set(p.x, p.y - 0.05, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.d, p.sz);
      dummy.updateMatrix();
      pMesh.setMatrixAt(idx++, dummy.matrix);
    }
    for (const a of abutmentPlacements) {
      dummy.position.set(a.x, a.y + 0.25, a.z);
      dummy.rotation.set(0, a.rotY, 0);
      // Local X runs along the bridge span; Z spans the bridge width.
      dummy.scale.set(a.d, 6.2, a.w);
      dummy.updateMatrix();
      pMesh.setMatrixAt(idx++, dummy.matrix);
    }
    pMesh.instanceMatrix.needsUpdate = true;
    pMesh.computeBoundingSphere();
    group.add(pMesh);
  }

  // 4) Real foliage-card park & island trees
  let treesPlaced = 0;
  let trunkGeo: THREE.BufferGeometry | null = null;
  let barkMat: THREE.MeshStandardMaterial | null = null;
  let crownGeo: THREE.BufferGeometry | null = null;
  let crownMat: THREE.MeshStandardMaterial | null = null;
  if (compiled.trees.length > 0) {
    const treeKind = resolveBlueprintParkTreeKind(assetSet.realm, 0);
    trunkGeo = buildBranchedTreeTrunk(treeKind);
    barkMat = createBarkMaterial(pbrMapCache);
    crownGeo = buildFoliageCardCrown(treeKind);
    crownMat = createFoliageMaterial(treeKind, TREE_TINTS[treeKind]);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, barkMat, compiled.trees.length);
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, compiled.trees.length);
    trunkMesh.name = 'city3d:trees-trunk';
    crownMesh.name = 'city3d:trees-crown';
    trunkMesh.castShadow = true;
    crownMesh.castShadow = true;
    crownMesh.receiveShadow = true;
    compiled.trees.forEach((t, i) => {
      const s = t.scale * 4.8;
      dummy.position.set(t.wx, t.groundY - 0.2, t.wz);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setMatrixAt(i, dummy.matrix);
    });
    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    crownMesh.computeBoundingSphere();
    group.add(trunkMesh, crownMesh);
    treesPlaced = compiled.trees.length;
  }

  return {
    group,
    pickableMeshes,
    bridgesPlaced,
    landmarksPlaced,
    lotsPlaced,
    treesPlaced,
    missingAssets: [...missingAssets],
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      // Dispose owned geometries/materials ONLY; NEVER dispose textures owned by pbrMapCache or foliageTexCache.
      plinthGeo.dispose();
      plinthMat.dispose();
      trunkGeo?.dispose();
      barkMat?.dispose();
      crownGeo?.dispose();
      crownMat?.dispose();
      group.clear();
    },
  };
}
