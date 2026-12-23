/**
 * atlas-three-terra-cona — Terra Cona world-map drape + Meshopt capital cities.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts
 *
 * Loads the unlabeled v8 surface, Meshopt-decodes game/lod1 GLBs, and draws each
 * nearby capital as InstancedMesh fabric from a deterministic organic blueprint.
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_BASEMAP_URL,
  TERRA_CONA_REALMS,
  terraConaRealmByCapital,
  type TerraConaRealm,
} from '../../../domains/world/auenwelt/terra-cona-canonical-world';
import {
  buildTerraConaCityBlueprint,
  resolveTerraConaCityLod,
  terraConaCityInstanceBudget,
  type TerraConaCityBlueprint,
  type TerraConaLodBand,
} from '../../../domains/world/auenwelt/terra-cona-metropolis';

type LoadedAssetPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
};

type LoadedAsset = {
  readonly parts: readonly LoadedAssetPart[];
};

export type AtlasThreeTerraConaStats = {
  readonly enabled: boolean;
  readonly lod: TerraConaLodBand;
  readonly visibleCities: number;
  readonly instanceCount: number;
  readonly loadedAssets: number;
  readonly mapReady: boolean;
};

export type AtlasThreeTerraConaSyncInput = {
  readonly enabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly span: number;
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly settlementCapital: string | null;
  readonly sampleGroundY?: (x: number, z: number) => number;
};

function bakeMesh(mesh: THREE.Mesh): LoadedAssetPart | null {
  const geometry = mesh.geometry.clone();
  mesh.updateWorldMatrix(true, false);
  geometry.applyMatrix4(mesh.matrixWorld);
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!material) {
    geometry.dispose();
    return null;
  }
  return { geometry, material: material.clone() };
}

function mergeParts(parts: readonly LoadedAssetPart[]): LoadedAssetPart[] {
  const byMaterial = new Map<string, LoadedAssetPart[]>();
  for (const part of parts) {
    const key = part.material.uuid;
    const list = byMaterial.get(key) ?? [];
    list.push(part);
    byMaterial.set(key, list);
  }
  const merged: LoadedAssetPart[] = [];
  for (const group of byMaterial.values()) {
    if (group.length === 1) {
      merged.push(group[0]!);
      continue;
    }
    const geos = group.map((p) => p.geometry);
    const combined = mergeGeometries(geos, false);
    if (!combined) {
      merged.push(...group);
      continue;
    }
    for (const geo of geos) geo.dispose();
    merged.push({ geometry: combined, material: group[0]!.material });
  }
  return merged;
}

export class AtlasThreeTerraConaLayer {
  readonly group = new THREE.Group();
  private loader: GLTFLoader | null = null;
  private loaderLoad: Promise<GLTFLoader> | null = null;
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly inflight = new Map<string, Promise<LoadedAsset | null>>();
  private readonly cityGroups = new Map<string, THREE.Group>();
  private mapMesh: THREE.Mesh | null = null;
  private mapReady = false;
  private enabled = false;
  private lastLod: TerraConaLodBand = 'hidden';
  private lastInstanceCount = 0;
  private lastVisibleCities = 0;
  private disposed = false;
  private syncing = false;
  private pendingSync: AtlasThreeTerraConaSyncInput | null = null;

  constructor() {
    this.group.name = 'atlas3:terra-cona';
  }

  private ensureLoader(): Promise<GLTFLoader> {
    if (this.loader) return Promise.resolve(this.loader);
    if (!this.loaderLoad) {
      this.loaderLoad = Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]).then(([gltf, meshopt]) => {
        const loader = new gltf.GLTFLoader();
        loader.setMeshoptDecoder(meshopt.MeshoptDecoder);
        loader.crossOrigin = 'anonymous';
        this.loader = loader;
        return loader;
      });
    }
    return this.loaderLoad;
  }

  getStats(): AtlasThreeTerraConaStats {
    return {
      enabled: this.enabled,
      lod: this.lastLod,
      visibleCities: this.lastVisibleCities,
      instanceCount: this.lastInstanceCount,
      loadedAssets: this.cache.size,
      mapReady: this.mapReady,
    };
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<void> {
    if (this.disposed) return;
    if (this.syncing) {
      this.pendingSync = input;
      return;
    }
    this.syncing = true;
    try {
      await this.syncNow(input);
    } finally {
      this.syncing = false;
      const pending = this.pendingSync;
      this.pendingSync = null;
      if (pending && !this.disposed) await this.sync(pending);
    }
  }

  private async syncNow(input: AtlasThreeTerraConaSyncInput): Promise<void> {
    if (this.disposed) return;
    this.enabled = input.enabled;
    this.group.visible = input.enabled;
    if (!input.enabled) {
      this.clearCities();
      if (this.mapMesh) this.mapMesh.visible = false;
      this.lastLod = 'hidden';
      this.lastInstanceCount = 0;
      this.lastVisibleCities = 0;
      return;
    }

    if (input.mapScale === 'world') {
      await this.ensureMap();
      if (this.mapMesh) this.mapMesh.visible = true;
    } else if (this.mapMesh) {
      this.mapMesh.visible = false;
    }

    const lod = resolveTerraConaCityLod({ span: input.span, mapScale: input.mapScale });
    this.lastLod = lod;
    if (lod === 'hidden') {
      this.clearCities();
      this.lastInstanceCount = 0;
      this.lastVisibleCities = 0;
      return;
    }

    const cities = this.resolveVisibleRealms(input);
    const budget = terraConaCityInstanceBudget(input.presetId);
    const needed = new Set<string>();
    let instanceCount = 0;
    for (const realm of cities) {
      needed.add(realm.capital);
      const radius =
        input.mapScale === 'settlement' ? 280 : Math.max(18, realm.cityRadiusWu);
      const blueprint = buildTerraConaCityBlueprint({
        capital: realm.capital,
        radius,
        maxInstances: budget,
      });
      if (!blueprint) continue;
      await this.ensureCity(realm, blueprint, lod, input);
      instanceCount += blueprint.instances.length;
    }
    if (this.disposed) return;
    for (const [capital, group] of this.cityGroups) {
      if (!needed.has(capital)) {
        this.disposeCity(capital, group);
      }
    }
    this.lastVisibleCities = needed.size;
    this.lastInstanceCount = instanceCount;
  }

  dispose(): void {
    this.disposed = true;
    this.clearCities();
    if (this.mapMesh) {
      this.mapMesh.geometry.dispose();
      const mat = this.mapMesh.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.map?.dispose();
        mat.dispose();
      }
      this.group.remove(this.mapMesh);
      this.mapMesh = null;
    }
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        part.geometry.dispose();
        part.material.dispose();
      }
    }
    this.cache.clear();
  }

  private resolveVisibleRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
    if (input.mapScale === 'settlement') {
      const realm = input.settlementCapital
        ? terraConaRealmByCapital(input.settlementCapital)
        : null;
      return realm ? [realm] : [];
    }
    const reach = Math.max(80, input.span * 1.35);
    return TERRA_CONA_REALMS.filter((realm) => {
      const dx = realm.capitalX - input.cameraX;
      const dy = realm.capitalY - input.cameraZ;
      return dx * dx + dy * dy <= reach * reach;
    });
  }

  private async ensureMap(): Promise<void> {
    if (this.mapMesh || this.disposed) return;
    const texture = await this.textureLoader.loadAsync(TERRA_CONA_BASEMAP_URL);
    if (this.disposed) {
      texture.dispose();
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    const geometry = new THREE.PlaneGeometry(1000, 1000, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.92,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(500, 12, 500);
    mesh.receiveShadow = true;
    mesh.name = 'atlas3:terra-cona-basemap';
    mesh.renderOrder = 1;
    this.mapMesh = mesh;
    this.group.add(mesh);
    this.mapReady = true;
  }

  private async ensureCity(
    realm: TerraConaRealm,
    blueprint: TerraConaCityBlueprint,
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
  ): Promise<void> {
    const key = `${realm.capital}:${lod}:${blueprint.instances.length}`;
    const existing = this.cityGroups.get(realm.capital);
    if (existing && existing.userData.terraKey === key) {
      this.placeCity(existing, realm, input);
      return;
    }
    if (existing) this.disposeCity(realm.capital, existing);

    const assetIds = [...new Set(blueprint.instances.map((inst) => inst.assetId))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, lod === 'game' ? 'game' : 'lod1')));
    if (this.disposed) return;

    const city = new THREE.Group();
    city.name = `atlas3:terra-cona-city:${realm.capital}`;
    city.userData.terraKey = key;
    const byAsset = new Map<string, Array<(typeof blueprint.instances)[number]>>();
    for (const inst of blueprint.instances) {
      const list = byAsset.get(inst.assetId) ?? [];
      list.push(inst);
      byAsset.set(inst.assetId, list);
    }
    const dummy = new THREE.Object3D();
    for (const [assetId, list] of byAsset) {
      const loaded = this.cache.get(`${assetId}:${lod === 'game' ? 'game' : 'lod1'}`);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        inst.name = `atlas3:terra-cona-inst:${assetId}`;
        list.forEach((item, index) => {
          dummy.position.set(item.x, 0, item.z);
          dummy.rotation.set(0, item.rotationRad, 0);
          dummy.scale.setScalar(item.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(index, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        city.add(inst);
      }
    }
    this.placeCity(city, realm, input);
    this.cityGroups.set(realm.capital, city);
    this.group.add(city);
  }

  private placeCity(
    city: THREE.Group,
    realm: TerraConaRealm,
    input: AtlasThreeTerraConaSyncInput,
  ): void {
    if (input.mapScale === 'settlement') {
      const y = input.sampleGroundY?.(500, 500) ?? 0;
      city.position.set(500, y, 500);
      city.scale.setScalar(8.5);
      return;
    }
    city.position.set(realm.capitalX, 12.6, realm.capitalY);
    city.scale.setScalar(1.35);
  }

  private async loadAsset(assetId: string, lod: 'game' | 'lod1'): Promise<LoadedAsset | null> {
    const cacheKey = `${assetId}:${lod}`;
    const hit = this.cache.get(cacheKey);
    if (hit) return hit;
    const pending = this.inflight.get(cacheKey);
    if (pending) return pending;
    const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
    if (!def) return null;
    const url = lod === 'game' ? def.gameUrl : def.lod1Url;
    const task = this.ensureLoader()
      .then((loader) => loader.loadAsync(url))
      .then((gltf) => {
        const parts: LoadedAssetPart[] = [];
        gltf.scene.updateWorldMatrix(true, true);
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const baked = bakeMesh(obj);
          if (baked) parts.push(baked);
        });
        const merged = mergeParts(parts);
        // Normalize so modular kits sit on y=0 and share a readable city scale.
        const box = new THREE.Box3();
        for (const part of merged) {
          part.geometry.computeBoundingBox();
          if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
        }
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const target = 6.2;
        const scale = Math.max(0.35, target / maxDim);
        const center = new THREE.Vector3();
        box.getCenter(center);
        for (const part of merged) {
          part.geometry.translate(-center.x, -box.min.y, -center.z);
          part.geometry.scale(scale, scale, scale);
        }
        const asset = { parts: merged };
        this.cache.set(cacheKey, asset);
        return asset;
      })
      .catch((err: unknown) => {
        console.error('[atlas] Terra Cona GLB load failed', url, err);
        return null;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });
    this.inflight.set(cacheKey, task);
    return task;
  }

  private disposeCity(capital: string, group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
    });
    this.group.remove(group);
    this.cityGroups.delete(capital);
  }

  private clearCities(): void {
    for (const [capital, group] of this.cityGroups) {
      this.disposeCity(capital, group);
    }
  }
}
