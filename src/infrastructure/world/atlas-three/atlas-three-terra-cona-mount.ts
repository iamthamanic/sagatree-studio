/**
 * atlas-three-terra-cona-mount — Instanced GLB mounting, trees, world sites, custom buildings & regional forests.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts
 */
import * as THREE from 'three';
import type { TerraConaBuildingOverride } from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  TERRA_CONA_WORLD_SCALE,
  findNearestTerraConaDryLand,
  getTerraConaCityMorphology,
  listTerraConaWorldSites,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaReliefElevation,
  terraConaCityWorldRadius,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaBuildingInstance,
  type TerraConaBuildingKind,
  type TerraConaCityBlueprint,
  type TerraConaLodBand,
  type TerraConaMapStyle,
  type TerraConaSiteBlueprint,
  type TerraConaTreeInstance,
  type TerraConaTreeKind,
  type TerraConaWorldSite,
} from '../../../domains/world/terra-cona';
import { buildRegionalRocksGroup } from './atlas-three-nature-kit';
import {
  buildTerrainConformingPlaza,
  buildTerrainConformingRoadMesh,
} from './atlas-three-terra-cona-meshes';
import {
  boundsOverlapCircle,
  type AtlasThreeTerraConaSyncInput,
  type LoadedAsset,
  type ResolvedRenderItem,
} from './atlas-three-terra-cona-types';

export type TerraConaMountContext = {
  readonly group: THREE.Group;
  readonly cityGroups: Map<string, THREE.Group>;
  readonly siteGroups: Map<string, THREE.Group>;
  readonly cityAnchors: Map<string, { x: number; z: number; radius: number }>;
  readonly cache: Map<string, LoadedAsset>;
  readonly pbrMapCache?: import('./atlas-three-pbr-maps').AtlasThreePbrMapCache;
  readonly disposed: boolean;
  readonly pendingSync: AtlasThreeTerraConaSyncInput | null;
  readonly activeSettlementTransform: {
    readonly capital: string;
    readonly worldAnchorX: number;
    readonly worldAnchorZ: number;
    readonly canvasAnchorX: number;
    readonly canvasAnchorZ: number;
    readonly cityScale: number;
  } | null;
  readonly loadAsset: (assetId: string, lod: 'game' | 'lod1') => Promise<LoadedAsset | null>;
  readonly resolveRenderAssetId: (item: ResolvedRenderItem) => string;
  readonly ensureTreeResources: (kind: TerraConaTreeKind) => {
    readonly trunkGeo: THREE.BufferGeometry;
    readonly trunkMat: THREE.MeshStandardMaterial;
    readonly shadowGeo: THREE.BufferGeometry;
    readonly shadowMat: THREE.MeshBasicMaterial;
    readonly crownGeo: THREE.BufferGeometry;
    readonly crownMat: THREE.MeshStandardMaterial;
  };
  readonly ensureRoadMaterial: () => THREE.MeshStandardMaterial;
  readonly resolveOverrideItems: (
    baseItems: readonly TerraConaBuildingInstance[],
    meta: { readonly capital: string; readonly realm: string; readonly kind: TerraConaBuildingKind; readonly siteName?: string },
    canvasAnchorX: number,
    canvasAnchorZ: number,
    worldAnchorX: number,
    worldAnchorZ: number,
    cityScale: number,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
  ) => ResolvedRenderItem[];
  readonly mountBuildingContactShadows: (
    city: THREE.Group,
    items: readonly ResolvedRenderItem[],
    towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    sampleY: (wx: number, wz: number) => number,
    tag: string,
  ) => void;
  readonly disposeSite: (siteId: string, group: THREE.Group) => void;
  readonly disposeForests: () => void;
  readonly canvasPointToWorld: (canvasX: number, canvasZ: number) => { readonly x: number; readonly z: number };
  customGroup: THREE.Group | null;
  forestGroup: THREE.Group | null;
  lastForestKey: string;
  lastCustomBuildingCount: number;
  cachedCityExclusions: readonly { x: number; z: number; rSq: number }[] | null;
};

export function mountTerraConaResolvedInstances(
  ctx: TerraConaMountContext,
    targetGroup: THREE.Group,
    items: readonly ResolvedRenderItem[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    assetLod: 'game' | 'lod1',
    sampleY: (wx: number, wz: number) => number,
    tag: string,
    castShadows = false,
  ): number {
    const byAsset = new Map<string, ResolvedRenderItem[]>();
    for (const inst of items) {
      const renderAssetId = ctx.resolveRenderAssetId(inst);
      const list = byAsset.get(renderAssetId) ?? [];
      list.push(inst);
      byAsset.set(renderAssetId, list);
    }
    const dummy = new THREE.Object3D();
    let mountedMeshCount = 0;
    for (const [assetId, list] of byAsset) {
      const loaded = ctx.cache.get(`${assetId}:${assetLod}`);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = castShadows;
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        inst.name = `atlas3:terra-cona-inst:${tag}:${assetLod}:${assetId}`;
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaCacheKey = `${assetId}:${assetLod}`;
        inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
        inst.userData.terraConaInstances = list;
        list.forEach((item, index) => {
          const lx = item.localX;
          const lz = item.localZ;
          const wx = anchorX + lx;
          const wz = anchorZ + lz;
          const r = item.footprintRadius * 0.55 * cityScale;
          const centerY = sampleY(wx, wz);
          const maxCornerY = Math.max(
            centerY,
            sampleY(wx + r, wz),
            sampleY(wx - r, wz),
            sampleY(wx, wz + r),
            sampleY(wx, wz - r),
          );
          const groundY = centerY + (maxCornerY - centerY) * 0.45 + 0.04 * cityScale;
          dummy.position.set(lx, groundY, lz);
          dummy.rotation.set(0, item.rotationRad, 0);
          dummy.scale.setScalar(item.scale * cityScale);
          dummy.updateMatrix();
          inst.setMatrixAt(index, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        targetGroup.add(inst);
        mountedMeshCount += 1;
      }
    }
    return mountedMeshCount;
  }

export function mountTerraConaTrees(
  ctx: TerraConaMountContext,
    target: THREE.Group,
    trees: readonly TerraConaTreeInstance[],
    tag: string,
    anchorX: number,
    anchorZ: number,
    scale: number,
    sampleY: (wx: number, wz: number) => number,
  ): void {
    if (trees.length === 0) return;
    const dummy = new THREE.Object3D();
    const byKind = new Map<TerraConaTreeKind, TerraConaTreeInstance[]>();
    for (const tree of trees) {
      const list = byKind.get(tree.kind) ?? [];
      list.push(tree);
      byKind.set(tree.kind, list);
    }
    for (const [kind, list] of byKind) {
      const res = ctx.ensureTreeResources(kind);
      const trunks = new THREE.InstancedMesh(res.trunkGeo, res.trunkMat, list.length);
      const crowns = new THREE.InstancedMesh(res.crownGeo, res.crownMat, list.length);
      const shadows = new THREE.InstancedMesh(res.shadowGeo, res.shadowMat, list.length);
      trunks.castShadow = false;
      trunks.receiveShadow = true;
      crowns.castShadow = false;
      crowns.receiveShadow = true;
      shadows.castShadow = false;
      shadows.receiveShadow = false;
      shadows.renderOrder = 1;
      trunks.frustumCulled = true;
      crowns.frustumCulled = true;
      shadows.frustumCulled = true;
      trunks.name = `atlas3:terra-cona-trunks:${tag}:${kind}`;
      crowns.name = `atlas3:terra-cona-crowns:${tag}:${kind}`;
      shadows.name = `atlas3:terra-cona-tree-shadows:${tag}:${kind}`;
      const autumnTints = [0xffffff, 0xf2b574, 0xd9734e, 0xf7d882];
      const cherryTints = [0xffffff, 0xfbc7d9, 0xffe8f0];
      const pineTints = [0xffffff, 0xe8f2e5, 0xf2f7ef, 0xdbe8d8];
      const broadleafTints = [0xffffff, 0xeef5e4, 0xf7f3de, 0xe0ecd2];
      const cypressTints = [0xffffff, 0xe6eee2, 0xf0f4ec];
      const palmTints = [0xffffff, 0xf0f5df, 0xf8f3d8];
      const volcanicTints = [0xffffff, 0x8f8276, 0x6f645c];
      const tintColor = new THREE.Color();
      const shadowDummy = new THREE.Object3D();
      const slopeNormal = new THREE.Vector3();
      const upVec = new THREE.Vector3(0, 1, 0);
      const hashTreeId = (id: string): number => {
        let h = 2166136261;
        for (let i = 0; i < id.length; i += 1) {
          h ^= id.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return h >>> 0;
      };
      list.forEach((tree, index) => {
        const lx = tree.x * scale;
        const lz = tree.z * scale;
        const wx = anchorX + lx;
        const wz = anchorZ + lz;
        const groundY = sampleY(wx, wz);
        const wy = groundY - 0.08 * scale;
        const h = hashTreeId(tree.id);
        const sVar = tree.scale * scale;
        dummy.position.set(lx, wy, lz);
        dummy.rotation.set(0, ((h % 3600) / 3600) * Math.PI * 2, 0);
        dummy.scale.set(sVar * (0.92 + (h % 17) * 0.01), sVar * (0.90 + ((h >>> 5) % 21) * 0.01), sVar * (0.92 + ((h >>> 9) % 17) * 0.01));
        dummy.updateMatrix();
        trunks.setMatrixAt(index, dummy.matrix);
        crowns.setMatrixAt(index, dummy.matrix);
        const eps = 1.2 * scale;
        const sx = (sampleY(wx + eps, wz) - sampleY(wx - eps, wz)) / (2 * eps);
        const sz = (sampleY(wx, wz + eps) - sampleY(wx, wz - eps)) / (2 * eps);
        slopeNormal.set(-sx, 1, -sz).normalize();
        shadowDummy.position.set(lx, Math.max(0.10, groundY + 0.085 * scale), lz);
        shadowDummy.quaternion.setFromUnitVectors(upVec, slopeNormal);
        shadowDummy.scale.setScalar(sVar * (kind === 'cypress' ? 0.62 : 0.90));
        shadowDummy.updateMatrix();
        shadows.setMatrixAt(index, shadowDummy.matrix);
        if (kind === 'autumn') tintColor.setHex(autumnTints[h % autumnTints.length]!);
        else if (kind === 'cherry') tintColor.setHex(cherryTints[h % cherryTints.length]!);
        else if (kind === 'pine') tintColor.setHex(pineTints[h % pineTints.length]!);
        else if (kind === 'cypress') tintColor.setHex(cypressTints[h % cypressTints.length]!);
        else if (kind === 'palm') tintColor.setHex(palmTints[h % palmTints.length]!);
        else if (kind === 'volcanic') tintColor.setHex(volcanicTints[h % volcanicTints.length]!);
        else tintColor.setHex(broadleafTints[h % broadleafTints.length]!);
        crowns.setColorAt(index, tintColor);
      });
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      shadows.computeBoundingSphere();
      target.add(shadows);
      target.add(trunks);
      target.add(crowns);
    }
  }

export async function ensureTerraConaWorldSite(
  ctx: TerraConaMountContext,
    site: TerraConaWorldSite,
    blueprint: TerraConaSiteBlueprint,
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
  ): Promise<number | null> {
    const resolvedItems = ctx.resolveOverrideItems(
      blueprint.instances,
      {
        capital: site.capital,
        realm: site.realm,
        kind: site.kind,
        siteName: site.name,
      },
      site.x,
      site.z,
      site.x,
      site.z,
      1.0,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const baseKey = `${site.id}:${lod}:${mapStyle}:${editsFp}:${resolvedItems.length}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = ctx.siteGroups.get(site.id);
    if (existing) {
      if (existing.userData.terraKey === key) return resolvedItems.length;
      const dirty = input.terrainDirtyBounds;
      const movedOverrideHit =
        dirty !== null &&
        dirty !== undefined &&
        resolvedItems.some(
          (item) =>
            item.hasOverride &&
            boundsOverlapCircle(dirty, item.worldX, item.worldZ, item.footprintRadius + 4),
        );
      if (
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, site.x, site.z, site.radiusWu + 12)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // If every building at a site was tombstoned/deleted, remove its plaza/road/trees too.
    if (resolvedItems.length === 0) {
      if (existing) ctx.disposeSite(site.id, existing);
      return 0;
    }

    const distToCam = Math.hypot(site.x - input.cameraX, site.z - input.cameraZ);
    const assetLod = lod === 'game' && input.span <= 65 && distToCam <= 55 ? 'game' : 'lod1';
    const assetIds = [...new Set(resolvedItems.map((inst) => ctx.resolveRenderAssetId(inst)))];
    await Promise.all(assetIds.map((id) => ctx.loadAsset(id, assetLod)));
    if (ctx.disposed || ctx.pendingSync !== null) return resolvedItems.length;

    if (existing) ctx.disposeSite(site.id, existing);
    const sampleY = input.sampleGroundY ?? (() => 1);
    const group = new THREE.Group();
    group.name = `atlas3:terra-cona-site:${site.id}`;
    group.userData.terraKey = key;
    group.userData.terraBaseKey = baseKey;
    group.userData.terraRevKey = revKey;
    group.position.set(site.x, 0, site.z);

    if (blueprint.plaza) {
      const roadMat = ctx.ensureRoadMaterial();
      const fakeBp: TerraConaCityBlueprint = {
        capital: site.id,
        realm: site.realm,
        seed: 0,
        radius: site.radiusWu,
        anchorX: site.x,
        anchorZ: site.z,
        morphology: getTerraConaCityMorphology(site.capital),
        apronRadius: 0,
        plaza: blueprint.plaza,
        roads: blueprint.roads,
        ringWall: null,
        canals: [],
        instances: blueprint.instances,
        trees: blueprint.trees,
      };
      group.add(buildTerrainConformingPlaza(fakeBp, site.x, site.z, 1.0, sampleY, roadMat));
      for (const road of blueprint.roads) {
        const mesh = buildTerrainConformingRoadMesh(road, site.x, site.z, 1.0, sampleY, roadMat);
        if (mesh) group.add(mesh);
      }
    }

    const mountedMeshCount = mountTerraConaResolvedInstances(ctx, 
      group,
      resolvedItems,
      site.x,
      site.z,
      1.0,
      assetLod,
      sampleY,
      site.id,
    );
    if (mountedMeshCount === 0 && resolvedItems.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }
    if (input.mapStyle !== 'political') {
      mountTerraConaTrees(ctx, group, blueprint.trees, site.id, site.x, site.z, 1.0, sampleY);
    }
    ctx.siteGroups.set(site.id, group);
    ctx.group.add(group);
    ctx.group.updateMatrixWorld(true);
    return resolvedItems.length;
  }

export async function ensureTerraConaCustomBuildings(
  ctx: TerraConaMountContext,
    customList: readonly NonNullable<AtlasThreeTerraConaSyncInput['buildingEdits']>['customBuildings'][number][],
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    editsFp: string,
  ): Promise<number | null> {
    const settlementKey = input.mapScale === 'settlement' ? (input.settlementCapital ?? '') : '';
    const key = `custom:${lod}:${input.mapScale}:${settlementKey}:${input.terrainRevisionKey ?? ''}:${editsFp}`;
    if (ctx.customGroup && ctx.customGroup.userData.terraKey === key) {
      return customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId)).length;
    }

    const disposeCustomGroup = (): void => {
      if (!ctx.customGroup) return;
      ctx.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      ctx.group.remove(ctx.customGroup);
      ctx.customGroup = null;
    };

    const validList = customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId));
    if (validList.length === 0) {
      disposeCustomGroup();
      return 0;
    }

    // Preload BEFORE disposing existing customGroup so buildings never flicker or vanish on pendingSync/failure!
    // Custom buildings (`isCustom: true`) always render their exact chosen asset (never substituted).
    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(validList.map((b) => b.assetId))];
    await Promise.all(assetIds.map((id) => ctx.loadAsset(id, assetLod)));
    if (ctx.disposed || ctx.pendingSync !== null) return validList.length;

    const anyLoaded = assetIds.some((id) => ctx.cache.has(`${id}:${assetLod}`));
    if (!anyLoaded && validList.length > 0) {
      return null;
    }

    disposeCustomGroup();

    const tr = ctx.activeSettlementTransform;
    const isSettlement = input.mapScale === 'settlement' && tr !== null;
    const cityScale = isSettlement ? tr.cityScale : 1.0;
    const anchorX = isSettlement ? tr.canvasAnchorX : 0;
    const anchorZ = isSettlement ? tr.canvasAnchorZ : 0;
    const sampleY = input.sampleGroundY ?? (() => 1);
    const items: ResolvedRenderItem[] = validList.map((b) => {
      const localX = isSettlement ? (b.x - tr.worldAnchorX) * tr.cityScale : b.x;
      const localZ = isSettlement ? (b.z - tr.worldAnchorZ) * tr.cityScale : b.z;
      return {
        id: b.id,
        assetId: b.assetId,
        landmark: b.landmark,
        kind: 'custom_building' as const,
        ...(b.customName ? { customName: b.customName } : {}),
        ...(b.gmNote ? { gmNote: b.gmNote } : {}),
        ...(b.interiorUpperFloors !== undefined ? { interiorUpperFloors: b.interiorUpperFloors } : {}),
        ...(b.interiorHasCellar !== undefined ? { interiorHasCellar: b.interiorHasCellar } : {}),
        ...(b.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: b.interiorHasSecretDungeon } : {}),
        ...(b.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: b.interiorDungeonTheme } : {}),
        ...(b.interiorSeedOffset !== undefined ? { interiorSeedOffset: b.interiorSeedOffset } : {}),
        ...(b.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: b.interiorSecretForPlayers } : {}),
        worldX: b.x,
        worldZ: b.z,
        localX,
        localZ,
        rotationRad: b.rotationRad,
        scale: b.scale,
        footprintRadius: b.landmark ? 2.2 : 1.5,
        isCustom: true,
        hasOverride: false,
        capital: b.capital,
        realm: b.realm,
      };
    });
    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-custom-buildings';
    group.userData.terraKey = key;
    group.position.set(anchorX, 0, anchorZ);
    const mountedMeshCount = mountTerraConaResolvedInstances(ctx, 
      group,
      items,
      anchorX,
      anchorZ,
      cityScale,
      assetLod,
      sampleY,
      'custom',
      true,
    );
    if (mountedMeshCount === 0 && items.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      return null;
    }
    ctx.customGroup = group;
    ctx.group.add(group);
    ctx.group.updateMatrixWorld(true);
    return items.length;
  }

const CACHED_SITE_EXCLUSIONS: readonly { x: number; z: number; rSq: number }[] =
  listTerraConaWorldSites().map((s) => ({
    x: s.x,
    z: s.z,
    rSq: Math.pow(s.radiusWu + 3.0, 2),
  }));

export function syncTerraConaRegionalForests(
  ctx: TerraConaMountContext,
    input: AtlasThreeTerraConaSyncInput,
    mapStyle: TerraConaMapStyle,
    terrainRev: string,
  ): number {
    if (input.mapScale !== 'world' || mapStyle === 'political' || input.span >= 420 * TERRA_CONA_WORLD_SCALE) {
      ctx.disposeForests();
      return 0;
    }
    const maxTrees =
      input.presetId === 'high' ? 1850 : input.presetId === 'balanced' ? 1050 : 280;
    const reach = Math.min(280, Math.max(105, input.span * 0.96));
    const cellSize = 15;
    const cxCell = Math.round(input.cameraX / cellSize);
    const czCell = Math.round(input.cameraZ / cellSize);
    const forestKey = `${input.presetId}:${terrainRev}:${Math.round(reach / 45)}:${cxCell}:${czCell}`;
    if (forestKey === ctx.lastForestKey) {
      let existing = 0;
      ctx.forestGroup?.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.name.includes('-crowns:')) existing += o.count;
      });
      return existing;
    }

    ctx.disposeForests();
    const minCellX = Math.floor((input.cameraX - reach) / cellSize);
    const maxCellX = Math.ceil((input.cameraX + reach) / cellSize);
    const minCellZ = Math.floor((input.cameraZ - reach) / cellSize);
    const maxCellZ = Math.ceil((input.cameraZ + reach) / cellSize);

    if (!ctx.cachedCityExclusions) {
      ctx.cachedCityExclusions = TERRA_CONA_REALMS.map((r) => {
        const dry = findNearestTerraConaDryLand(r.capitalX, r.capitalY);
        const ax = dry ? dry.x : r.capitalX;
        const az = dry ? dry.z : r.capitalY;
        return {
          x: ax,
          z: az,
          rSq: Math.pow(terraConaCityWorldRadius(r) + 4.5, 2),
        };
      });
    }
    const cityExclusions = ctx.cachedCityExclusions;
    const siteExclusions = CACHED_SITE_EXCLUSIONS;

    const hash2 = (ix: number, iz: number, salt: number): number => {
      let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

    // Sort candidate cells radially around camera so maxTrees never biases to NW corner
    const candidateCells: { gx: number; gz: number; baseX: number; baseZ: number; dSq: number }[] = [];
    const reachSq = reach * reach;
    for (let gz = minCellZ; gz <= maxCellZ; gz += 1) {
      for (let gx = minCellX; gx <= maxCellX; gx += 1) {
        const baseX = (gx + 0.5) * cellSize;
        const baseZ = (gz + 0.5) * cellSize;
        const dSq = (baseX - input.cameraX) ** 2 + (baseZ - input.cameraZ) ** 2;
        if (dSq <= reachSq) candidateCells.push({ gx, gz, baseX, baseZ, dSq });
      }
    }
    candidateCells.sort((a, b) => a.dSq - b.dSq);

    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const trees: TerraConaTreeInstance[] = [];
    const slopeEps = 2.0;
    for (let c = 0; c < candidateCells.length && trees.length < maxTrees; c += 1) {
      const { gx, gz, baseX, baseZ } = candidateCells[c]!;
      const biome = sampleTerraConaCanonicalBiomeCode(baseX, baseZ);
      const clusterCount =
        biome === 2
          ? 5 + Math.floor(hash2(gx, gz, 1) * 4)
          : biome === 1 && hash2(gx, gz, 2) > 0.52
            ? 2 + Math.floor(hash2(gx, gz, 3) * 3)
            : 0;
      if (clusterCount === 0) continue;

      const groveX = (hash2(gx, gz, 4) - 0.5) * cellSize * 0.35;
      const groveZ = (hash2(gx, gz, 5) - 0.5) * cellSize * 0.35;
      for (let k = 0; k < clusterCount && trees.length < maxTrees; k += 1) {
        const subX = k % 2 === 0 ? groveX : -groveX * 0.65;
        const subZ = k % 2 === 0 ? groveZ : -groveZ * 0.65;
        const ox = subX + (hash2(gx, gz, 10 + k * 3) - 0.5) * cellSize * 0.62;
        const oz = subZ + (hash2(gx, gz, 11 + k * 3) - 0.5) * cellSize * 0.62;
        const wx = baseX + ox;
        const wz = baseZ + oz;
        const wy = sampleY(wx, wz);
        if (wy < 0.65 || wy > 18.5) continue;
        // Skip vertical cliffs via local finite-difference slope check
        const dx = (sampleY(wx + slopeEps, wz) - sampleY(wx - slopeEps, wz)) / (2 * slopeEps);
        const dz = (sampleY(wx, wz + slopeEps) - sampleY(wx, wz - slopeEps)) / (2 * slopeEps);
        if (Math.hypot(dx, dz) > 0.34) continue;

        let blocked = false;
        for (let i = 0; i < cityExclusions.length; i += 1) {
          const ex = cityExclusions[i]!;
          if ((wx - ex.x) ** 2 + (wz - ex.z) ** 2 < ex.rSq) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (let i = 0; i < siteExclusions.length; i += 1) {
          const ex = siteExclusions[i]!;
          if ((wx - ex.x) ** 2 + (wz - ex.z) ** 2 < ex.rSq) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const pick = hash2(gx, gz, 12 + k * 3);
        const s = TERRA_CONA_WORLD_SCALE;
        const distTomarak = Math.hypot(wx - terraConaMapX(670), wz - terraConaMapZ(362));
        const distMarosan = Math.hypot(wx - terraConaMapX(920), wz - terraConaMapZ(420));
        let kind: TerraConaTreeKind;
        if (distTomarak < 120 * s) {
          kind = pick > 0.3 ? 'volcanic' : 'pine';
        } else if (distMarosan < 95 * s) {
          kind = pick > 0.42 ? 'cherry' : pick > 0.16 ? 'pine' : 'broadleaf';
        } else if (wz > terraConaMapZ(660) && wx > terraConaMapX(610)) {
          kind = pick > 0.35 ? 'palm' : 'cypress';
        } else if (wz > terraConaMapZ(680) && wx > terraConaMapX(340)) {
          kind = pick > 0.36 ? 'cypress' : 'broadleaf';
        } else if (wz < terraConaMapZ(260)) {
          kind = pick > 0.25 ? 'pine' : 'broadleaf';
        } else {
          kind = pick > 0.56 ? 'pine' : pick > 0.16 ? 'broadleaf' : 'autumn';
        }
        trees.push({
          id: `reg:${gx}:${gz}:${k}`,
          x: wx,
          z: wz,
          kind,
          scale: 0.95 + hash2(gx, gz, 40 + k) * 0.85,
        });
      }
    }

    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-regional-forests';
    if (trees.length > 0) {
      mountTerraConaTrees(ctx, group, trees, 'regional', 0, 0, 1.0, sampleY);
    }
    const rockShadowRes = ctx.ensureTreeResources('broadleaf');
    const maxRocks = input.presetId === 'high' ? 340 : input.presetId === 'balanced' ? 190 : 80;
    const rocks = buildRegionalRocksGroup({
      cameraX: input.cameraX,
      cameraZ: input.cameraZ,
      span: input.span,
      maxRocks,
      sampleY,
      cityExclusions,
      siteExclusions,
      shadowGeo: rockShadowRes.shadowGeo,
      shadowMat: rockShadowRes.shadowMat,
      pbrMapCache: ctx.pbrMapCache,
    });
    if (rocks) {
      group.add(rocks.group);
    }
    if (group.children.length === 0) {
      ctx.lastForestKey = forestKey;
      return 0;
    }
    ctx.group.add(group);
    ctx.forestGroup = group;
    ctx.lastForestKey = forestKey;
    return trees.length;
  }
