/**
 * atlas-three-terra-cona — Terrain-grounded Terra Cona capital cities (plazas, streets,
 * Meshopt GLB buildings, biome trees).
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { fingerprintTerraConaBuildingEdits, fingerprintTerraConaGeometryEdits, type AtlasGraphicsPresetId, type TerraConaBuildingEditsState, type TerraConaBuildingOverride } from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID, TERRA_CONA_REALMS, buildTerraConaCityBlueprint, buildTerraConaSiteBlueprint,
  getTerraConaCityMorphology, listTerraConaWorldSites, resolveTerraConaCityLod,
  sampleTerraConaReliefElevation, terraConaCityInstanceBudget, terraConaCityWorldRadius,
  terraConaRealmByCapital, type TerraConaCityApronStyle, type TerraConaCityBlueprint, type TerraConaMapStyle, type TerraConaCityWallStyle,
  type TerraConaLodBand, type TerraConaRealm, type TerraConaTreeInstance,
  type TerraConaTreeKind, type TerraConaWorldSite,
} from '../../../domains/world/terra-cona';
import {
  HEAVY_FABRIC_ASSET_IDS, boundsOverlapCircle, collectTextures, dequantizeGeometryToFloat32, disposeMaterialList, evictUnusedTerraConaAssets, disposeRawGltfScene, findNearestTerraConaCityHub,
  mergeRawParts, normalizeMergedAssetPartsWithExtents, resolveVisibleTerraConaRealms, tuneStandardMaterial,
  type AtlasThreeTerraConaDirtyBounds, type AtlasThreeTerraConaStats, type AtlasThreeTerraConaSyncInput,
  type LoadedAsset, type RawPart, type ResolvedRenderItem,
  type TerraConaBuildingPickHit, type TerraConaCityHubInfo,
} from './atlas-three-terra-cona-types';
import { AtlasThreeCityBlueprintLayer } from './atlas-three-city-blueprint-layer';
import {
  buildTerrainConformingApron, buildTerrainConformingCanalMesh, buildTerrainConformingPlaza,
  buildTerrainConformingRingGeometry, buildTerrainConformingRoadMesh, buildTerrainConformingWallMesh,
} from './atlas-three-terra-cona-meshes';
import {
  disposeTerraConaMaterials, ensureTerraConaApronMaterial, ensureTerraConaCanalMaterial,
  ensureTerraConaContactShadowResources, ensureTerraConaRoadMaterial, ensureTerraConaTowerGeometry,
  ensureTerraConaTreeResources, ensureTerraConaWallMaterial, mountTerraConaBuildingContactShadows,
} from './atlas-three-terra-cona-materials';
import {
  disposeTerraConaHighlightRings, ensureTerraConaHighlightRings, getTerraConaBuildingCanvasTransform,
  getTerraConaBuildingHitById, listTerraConaRenderedBuildings, pickTerraConaBuildingWithDistance,
  rebuildTerraConaPickableMeshes, refreshTerraConaHoveredRing, refreshTerraConaSelectedRing,
  resolveTerraConaOverrideItems, setTerraConaHoveredBuilding, setTerraConaSelectedBuilding,
  syncTerraConaPickMetadata, terraConaCanvasPointToWorld,
  type TerraConaSettlementTransform,
} from './atlas-three-terra-cona-picking';
import {
  ensureTerraConaCustomBuildings, ensureTerraConaWorldSite, mountTerraConaResolvedInstances,
  mountTerraConaTrees, syncTerraConaRegionalForests,
} from './atlas-three-terra-cona-mount';
import { disposeTerraConaForestGroup } from './atlas-three-world-roads';

export type {
  AtlasThreeTerraConaDirtyBounds, AtlasThreeTerraConaStats, AtlasThreeTerraConaSyncInput,
  TerraConaBuildingPickHit, TerraConaCityHubInfo,
} from './atlas-three-terra-cona-types';

const HEAVY_FABRIC_SUBSTITUTE_ASSET = 'p2-jp-machiya-narrow';
function resolveRenderAssetId(item: ResolvedRenderItem): string {
  return !item.hasOverride && !item.isCustom && item.assetId.startsWith('p2-jp-') && HEAVY_FABRIC_ASSET_IDS.has(item.assetId)
    ? HEAVY_FABRIC_SUBSTITUTE_ASSET : item.assetId;
}
const TERRA_CONA_APRON_ALPHA_ATTR = 'aApronAlpha';

export class AtlasThreeTerraConaLayer {
  private static readonly MAX_CACHED_ASSETS = 28;
  readonly group = new THREE.Group();
  private readonly cityBlueprint: AtlasThreeCityBlueprintLayer;
  private loader: GLTFLoader | null = null;
  private loaderLoad: Promise<GLTFLoader> | null = null;
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly inflight = new Map<string, Promise<LoadedAsset | null>>();
  private readonly cityGroups = new Map<string, THREE.Group>();
  private readonly siteGroups = new Map<string, THREE.Group>();
  private customGroup: THREE.Group | null = null;
  private forestGroup: THREE.Group | null = null;
  private lastForestKey = '';
  private readonly cityAnchors = new Map<string, { x: number; z: number; radius: number }>();
  private readonly pickableMeshes: THREE.InstancedMesh[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private hoverRing: THREE.Mesh | null = null; private selectedRing: THREE.Mesh | null = null;
  private hoverRingGeo: THREE.BufferGeometry | null = null; private selectedRingGeo: THREE.BufferGeometry | null = null;
  private hoverRingMat: THREE.MeshBasicMaterial | null = null; private selectedRingMat: THREE.MeshBasicMaterial | null = null;
  private hoveredCapital: string | null = null; private hoveredBuildingId: string | null = null;
  private selectedCapital: string | null = null; private selectedBuildingId: string | null = null;
  private activeSettlementTransform: TerraConaSettlementTransform | null = null;
  private highlightDisposedCount = 0;
  private cobbleTexture: THREE.CanvasTexture | null = null;
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private buildingShadowGeo: THREE.BufferGeometry | null = null;
  private buildingShadowMat: THREE.MeshBasicMaterial | null = null;
  private roadMaterial: THREE.MeshStandardMaterial | null = null;
  private apronMaterials = new Map<TerraConaCityApronStyle, THREE.MeshStandardMaterial>();
  private wallMaterials = new Map<Exclude<TerraConaCityWallStyle, 'none'>, THREE.MeshStandardMaterial>();
  private canalMaterial: THREE.MeshStandardMaterial | null = null;
  private towerGeo: THREE.BufferGeometry | null = null;
  private trunkGeo: THREE.BufferGeometry | null = null;
  private palmTrunkGeo: THREE.BufferGeometry | null = null;
  private trunkMat: THREE.MeshStandardMaterial | null = null;
  private treeShadowGeo: THREE.BufferGeometry | null = null;
  private treeShadowMat: THREE.MeshBasicMaterial | null = null;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
  private crownGeos = new Map<TerraConaTreeKind, THREE.BufferGeometry>();
  private crownMats = new Map<TerraConaTreeKind, THREE.MeshStandardMaterial>();
  private enabled = false;
  private lastLod: TerraConaLodBand = 'hidden';
  private lastInstanceCount = 0; private lastRoadCount = 0; private lastTreeCount = 0;
  private lastVisibleCities = 0; private lastVisibleSites = 0; private lastCustomBuildingCount = 0;
  private lastMapReady = false;
  private lastSyncKey = '';
  private lastMetadataFp = '';
  private cachedCityExclusions: readonly { x: number; z: number; rSq: number }[] | null = null;
  private disposed = false;
  private syncing = false;
  private pendingSync: AtlasThreeTerraConaSyncInput | null = null;
  private readonly hubScratch: { x: number; z: number; radius: number; active: boolean; tintHex: number } = { x: 0, z: 0, radius: 0, active: false, tintHex: 0x9c9484 };
  constructor() {
    this.group.name = 'atlas3:terra-cona';
    this.cityBlueprint = new AtlasThreeCityBlueprintLayer(undefined, {
      loadAsset: (id, lod) => this.loadAsset(id, lod), getCachedAsset: (id, lod) => this.cache.get(`${id}:${lod}`) ?? null, ensureTreeResources: (k) => this.ensureTreeResources(k),
    }, this.pbrMapCache);
    this.group.add(this.cityBlueprint.group);
  }


  private pickingCtx() {
    const s = this;
    return {
      group: s.group, cityGroups: s.cityGroups, siteGroups: s.siteGroups, customGroup: s.customGroup, cityBlueprintGroup: s.cityBlueprint.group, enabled: s.enabled,
      pickableMeshes: s.pickableMeshes, tmpMat: s.tmpMat, tmpPos: s.tmpPos, tmpScale: s.tmpScale,
      tmpQuat: s.tmpQuat, disposed: s.disposed,
      get hoverRing() { return s.hoverRing; }, set hoverRing(v) { s.hoverRing = v; }, get selectedRing() { return s.selectedRing; }, set selectedRing(v) { s.selectedRing = v; }, get hoverRingGeo() { return s.hoverRingGeo; }, set hoverRingGeo(v) { s.hoverRingGeo = v; },
      get selectedRingGeo() { return s.selectedRingGeo; }, set selectedRingGeo(v) { s.selectedRingGeo = v; }, get hoverRingMat() { return s.hoverRingMat; }, set hoverRingMat(v) { s.hoverRingMat = v; }, get selectedRingMat() { return s.selectedRingMat; }, set selectedRingMat(v) { s.selectedRingMat = v; },
      get hoveredCapital() { return s.hoveredCapital; }, set hoveredCapital(v) { s.hoveredCapital = v; }, get hoveredBuildingId() { return s.hoveredBuildingId; }, set hoveredBuildingId(v) { s.hoveredBuildingId = v; }, get selectedCapital() { return s.selectedCapital; }, set selectedCapital(v) { s.selectedCapital = v; },
      get selectedBuildingId() { return s.selectedBuildingId; }, set selectedBuildingId(v) { s.selectedBuildingId = v; }, get activeSettlementTransform() { return s.activeSettlementTransform; }, set activeSettlementTransform(v) { s.activeSettlementTransform = v; }, get highlightDisposedCount() { return s.highlightDisposedCount; }, set highlightDisposedCount(v) { s.highlightDisposedCount = v; },
      get lastSampleGroundY() { return s.lastSampleGroundY; }, set lastSampleGroundY(v) { s.lastSampleGroundY = v; }, get lastMetadataFp() { return s.lastMetadataFp; }, set lastMetadataFp(v) { s.lastMetadataFp = v; },
    };
  }

  private materialsCtx() {
    const s = this;
    return {
      pbrMapCache: s.pbrMapCache, apronMaterials: s.apronMaterials, wallMaterials: s.wallMaterials,
      crownGeos: s.crownGeos, crownMats: s.crownMats,
      get cobbleTexture() { return s.cobbleTexture; }, set cobbleTexture(v) { s.cobbleTexture = v; }, get contactShadowTex() { return s.contactShadowTex; }, set contactShadowTex(v) { s.contactShadowTex = v; }, get buildingShadowGeo() { return s.buildingShadowGeo; }, set buildingShadowGeo(v) { s.buildingShadowGeo = v; },
      get buildingShadowMat() { return s.buildingShadowMat; }, set buildingShadowMat(v) { s.buildingShadowMat = v; }, get roadMaterial() { return s.roadMaterial; }, set roadMaterial(v) { s.roadMaterial = v; }, get canalMaterial() { return s.canalMaterial; }, set canalMaterial(v) { s.canalMaterial = v; },
      get towerGeo() { return s.towerGeo; }, set towerGeo(v) { s.towerGeo = v; }, get trunkGeo() { return s.trunkGeo; }, set trunkGeo(v) { s.trunkGeo = v; }, get palmTrunkGeo() { return s.palmTrunkGeo; }, set palmTrunkGeo(v) { s.palmTrunkGeo = v; },
      get trunkMat() { return s.trunkMat; }, set trunkMat(v) { s.trunkMat = v; }, get treeShadowGeo() { return s.treeShadowGeo; }, set treeShadowGeo(v) { s.treeShadowGeo = v; }, get treeShadowMat() { return s.treeShadowMat; }, set treeShadowMat(v) { s.treeShadowMat = v; },
    };
  }

  private mountCtx() {
    const s = this;
    return {
      group: s.group, cityGroups: s.cityGroups, siteGroups: s.siteGroups, cityAnchors: s.cityAnchors, cache: s.cache, pbrMapCache: s.pbrMapCache, get disposed() { return s.disposed; }, get pendingSync() { return s.pendingSync; }, get activeSettlementTransform() { return s.activeSettlementTransform; },
      loadAsset: (a: string, l: 'game' | 'lod1') => s.loadAsset(a, l),
      resolveRenderAssetId: (item: ResolvedRenderItem) => resolveRenderAssetId(item),
      ensureTreeResources: (k: TerraConaTreeKind) => s.ensureTreeResources(k),
      ensureRoadMaterial: () => s.ensureRoadMaterial(),
      mountBuildingContactShadows: (city: THREE.Group, items: readonly ResolvedRenderItem[], towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[], ax: number, az: number, sc: number, sy: (wx: number, wz: number) => number, tag: string) => s.mountBuildingContactShadows(city, items, towers, ax, az, sc, sy, tag),
      disposeSite: (id: string, g: THREE.Group) => s.disposeSite(id, g),
      disposeForests: () => s.disposeForests(),
      canvasPointToWorld: (cx: number, cz: number) => s.canvasPointToWorld(cx, cz),
      get customGroup() { return s.customGroup; }, set customGroup(v) { s.customGroup = v; }, get forestGroup() { return s.forestGroup; }, set forestGroup(v) { s.forestGroup = v; }, get lastForestKey() { return s.lastForestKey; }, set lastForestKey(v) { s.lastForestKey = v; },
      resolveOverrideItems: (bi: readonly import('../../../domains/world/terra-cona').TerraConaBuildingInstance[], meta: { readonly capital: string; readonly realm: string; readonly kind: import('../../../domains/world/terra-cona').TerraConaBuildingKind; readonly siteName?: string }, cx: number, cz: number, wx: number, wz: number, sc: number, ov: Readonly<Record<string, TerraConaBuildingOverride>>) => s.resolveOverrideItems(bi, meta, cx, cz, wx, wz, sc, ov),
      get lastCustomBuildingCount() { return s.lastCustomBuildingCount; }, set lastCustomBuildingCount(v) { s.lastCustomBuildingCount = v; }, get cachedCityExclusions() { return s.cachedCityExclusions; }, set cachedCityExclusions(v) { s.cachedCityExclusions = v; },
    };
  }

  private ensureHighlightRings(): void { ensureTerraConaHighlightRings(this.pickingCtx()); }
  private disposeHighlightRings(): void { disposeTerraConaHighlightRings(this.pickingCtx()); }
  setHoveredBuilding(hit: TerraConaBuildingPickHit | null): void { setTerraConaHoveredBuilding(this.pickingCtx(), hit); }
  getSettlementTransform(): TerraConaSettlementTransform | null { return this.activeSettlementTransform; }
  canvasPointToWorld(canvasX: number, canvasZ: number) { return terraConaCanvasPointToWorld(this.pickingCtx(), canvasX, canvasZ); }
  snapWorldPointToActiveStreet(worldX: number, worldZ: number) { return this.cityBlueprint.snapWorldPointToActiveStreet(worldX, worldZ); }
  setSelectedBuilding(hit: TerraConaBuildingPickHit | null): void { setTerraConaSelectedBuilding(this.pickingCtx(), hit); }
  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    const bp = this.cityBlueprint.pickBuildingWithDistance(raycaster);
    const tc = pickTerraConaBuildingWithDistance(this.pickingCtx(), raycaster);
    if (bp && tc) return bp.distance <= tc.distance ? bp.hit : tc.hit;
    return bp?.hit ?? tc?.hit ?? null;
  }
  listRenderedBuildings(capital?: string): TerraConaBuildingPickHit[] {
    const seen = new Set<string>();
    return [...this.cityBlueprint.listRenderedBuildings(capital), ...listTerraConaRenderedBuildings(this.pickingCtx(), capital)].filter((h) => (seen.has(h.buildingId) ? false : (seen.add(h.buildingId), true)));
  }
  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    const direct = this.cityBlueprint.getBuildingHitById(buildingId) ?? getTerraConaBuildingHitById(this.pickingCtx(), buildingId);
    if (direct) return direct;
    const match = /^(.+):(\d+)$/.exec(buildingId);
    if (!match) return null;
    const idx = Number(match[2]!);
    const landmarks = this.cityBlueprint.listRenderedBuildings(match[1]!).filter((h) => h.landmark);
    return Number.isInteger(idx) && idx >= 0 && idx < landmarks.length ? landmarks[idx]! : null;
  }
  getBuildingCanvasTransform(buildingId: string) { return getTerraConaBuildingCanvasTransform(this.pickingCtx(), buildingId); }
  private syncPickMetadata(edits: TerraConaBuildingEditsState | null | undefined): void { syncTerraConaPickMetadata(this.pickingCtx(), edits); }
  private rebuildPickableMeshes(): void { rebuildTerraConaPickableMeshes(this.pickingCtx()); }
  private resolveOverrideItems(baseItems: readonly import('../../../domains/world/terra-cona').TerraConaBuildingInstance[], meta: { readonly capital: string; readonly realm: string; readonly kind: import('../../../domains/world/terra-cona').TerraConaBuildingKind; readonly siteName?: string }, canvasAnchorX: number, canvasAnchorZ: number, worldAnchorX: number, worldAnchorZ: number, cityScale: number, overrides: Readonly<Record<string, TerraConaBuildingOverride>>): ResolvedRenderItem[] {
    return resolveTerraConaOverrideItems(this.pickingCtx(), baseItems, meta, canvasAnchorX, canvasAnchorZ, worldAnchorX, worldAnchorZ, cityScale, overrides);
  }
  private refreshSelectedRing(): void { refreshTerraConaSelectedRing(this.pickingCtx()); }
  private refreshHoveredRing(): void { refreshTerraConaHoveredRing(this.pickingCtx()); }

  private ensureRoadMaterial(): THREE.MeshStandardMaterial {
    if (!this.roadMaterial) this.pbrMapCache.loadSet('cobble');
    return ensureTerraConaRoadMaterial(this.materialsCtx());
  }
  private ensureApronMaterial(style: TerraConaCityApronStyle): THREE.MeshStandardMaterial {
    if (TERRA_CONA_APRON_ALPHA_ATTR && !this.apronMaterials.has(style)) this.pbrMapCache.loadSet('cobble');
    return ensureTerraConaApronMaterial(this.materialsCtx(), style);
  }
  private ensureWallMaterial(style: Exclude<TerraConaCityWallStyle, 'none'>): THREE.MeshStandardMaterial {
    if (!this.wallMaterials.has(style)) this.pbrMapCache.loadSet('rock');
    return ensureTerraConaWallMaterial(this.materialsCtx(), style);
  }
  private mountBuildingContactShadows(city: THREE.Group, items: readonly ResolvedRenderItem[], towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[], anchorX: number, anchorZ: number, cityScale: number, sampleY: (wx: number, wz: number) => number, tag: string, shadowRole?: 'building-shadow-blob'): void {
    mountTerraConaBuildingContactShadows(this.materialsCtx(), city, items, towers, anchorX, anchorZ, cityScale, sampleY, tag, shadowRole);
  }
  private ensureCanalMaterial(): THREE.MeshStandardMaterial { return ensureTerraConaCanalMaterial(this.materialsCtx()); }
  private ensureTowerGeometry(): THREE.BufferGeometry { return ensureTerraConaTowerGeometry(this.materialsCtx()); }
  private ensureTreeResources(kind: TerraConaTreeKind) { return ensureTerraConaTreeResources(this.materialsCtx(), kind); }
  protected buildSelectionRingGeometry = buildTerrainConformingRingGeometry;

  private ensureLoader(): Promise<GLTFLoader> {
    if (this.loader) return Promise.resolve(this.loader);
    if (!this.loaderLoad) {
      this.loaderLoad = Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]).then(([gltf, meshopt]) => {
        if (this.disposed) {
          throw new Error('TerraConaLayer disposed before GLTFLoader ready');
        }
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
      enabled: this.enabled, lod: this.lastLod, visibleCities: this.lastVisibleCities, visibleSites: this.lastVisibleSites,
      customBuildingCount: this.lastCustomBuildingCount, instanceCount: this.lastInstanceCount, roadCount: this.lastRoadCount,
      treeCount: this.lastTreeCount, loadedAssets: this.cache.size, mapReady: this.lastMapReady,
      highlightDisposedCount: this.highlightDisposedCount, cityBlueprint: this.cityBlueprint.getStats(),
    };
  }


  getNearestCityHub(cameraX: number, cameraZ: number): TerraConaCityHubInfo {
    return findNearestTerraConaCityHub(cameraX, cameraZ, this.hubScratch, this.enabled, this.cityAnchors);
  }

  handleContextRestored(): void {
    this.cityBlueprint.handleContextRestored();
    if (this.cobbleTexture) this.cobbleTexture.needsUpdate = true;
    const seen = new Set<THREE.Texture>();
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        collectTextures(part.material, seen);
      }
    }
    for (const tex of seen) {
      tex.needsUpdate = true;
    }
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    if (this.syncing) {
      this.pendingSync = input;
      return false;
    }
    this.syncing = true;
    let changed = false;
    let current: AtlasThreeTerraConaSyncInput | null = input;
    try {
      while (current && !this.disposed) {
        const subChanged = await this.syncNow(current);
        changed = changed || subChanged;
        current = this.pendingSync;
        this.pendingSync = null;
      }
    } finally {
      this.syncing = false;
    }
    return changed;
  }

  private async syncNow(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    this.lastSampleGroundY = input.sampleGroundY ?? null;
    if (typeof input.mapReady === 'boolean') {
      this.lastMapReady = input.mapReady;
    }
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const hiddenForPolitical =
      mapStyle === 'political' && input.mapScale === 'world' && input.span >= 140;
    const lod =
      input.enabled && !hiddenForPolitical
        ? resolveTerraConaCityLod({ span: input.span, mapScale: input.mapScale })
        : 'hidden';
    const terrainRev = input.terrainRevisionKey ?? '';
    const geomFp = fingerprintTerraConaGeometryEdits(input.buildingEdits);
    const metaFp = fingerprintTerraConaBuildingEdits(input.buildingEdits);
    const spanBucket = Math.round(input.span / 20);
    const syncKey = input.enabled
      ? `${input.mapScale}:${mapStyle}:${lod}:${input.presetId}:${input.settlementCapital ?? ''}:${input.activeBlueprintSlug ?? ''}:${input.isPlayerView === false ? 'gm' : 'pl'}:${terrainRev}:${geomFp}:${this.cityBlueprint.getEditOverrideRevision()}:${spanBucket}:${Math.round(input.cameraX / 12)}:${Math.round(input.cameraZ / 12)}`
      : 'disabled';
    if (syncKey === this.lastSyncKey && this.enabled === input.enabled && this.lastLod === lod) {
      if (metaFp !== this.lastMetadataFp) {
        this.syncPickMetadata(input.buildingEdits);
        this.lastMetadataFp = metaFp;
      }
      return false;
    }
    this.enabled = input.enabled;
    this.group.visible = input.enabled;
    const bpChanged = await this.cityBlueprint.sync(input);
    if (this.disposed) return true;
    if (!input.enabled || lod === 'hidden') {
      const hadAny =
        bpChanged ||
        this.cityGroups.size > 0 ||
        this.siteGroups.size > 0 ||
        this.customGroup !== null ||
        this.forestGroup !== null;
      this.clearCities(Boolean(input.enabled && !hiddenForPolitical));
      this.lastSyncKey = syncKey;
      this.lastLod = lod;
      this.lastInstanceCount = 0;
      this.lastRoadCount = 0;
      this.lastTreeCount = 0;
      this.lastVisibleCities = 0;
      this.lastVisibleSites = 0;
      this.lastCustomBuildingCount = 0;
      return hadAny;
    }

    const overrides = input.buildingEdits?.overrides ?? {};
    const activeBpCapital = this.cityBlueprint.getActiveCapitalName();
    const cities = this.resolveVisibleRealms(input);
    const needed = new Set<string>();
    const neededSites = new Set<string>();
    let instanceCount = this.cityBlueprint.getMountedInstanceCount();
    let roadCount = this.cityBlueprint.getMountedRoadCount();
    let treeCount = this.cityBlueprint.getMountedTreeCount();
    let anyFailed = false;
    this.activeSettlementTransform = null;

    const finalizeSyncState = (): void => {
      this.rebuildPickableMeshes();
      this.refreshSelectedRing();
      this.refreshHoveredRing();
    };

    // Determine single nearest focused capital so peripheral cities stay fast (landmarks + capped lod1 fabric).
    let focusedCapital: string | null = input.settlementCapital;
    if (input.mapScale !== 'settlement' && cities.length > 0) {
      let bestDistSq = Infinity;
      for (const r of cities) {
        const dx = r.capitalX - input.cameraX;
        const dz = r.capitalY - input.cameraZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          focusedCapital = r.capital;
        }
      }
    }

    for (const realm of cities) {
      if (input.mapScale === 'world' || realm.capital === activeBpCapital) {
        const stale = this.cityGroups.get(realm.capital);
        if (stale) this.disposeCity(realm.capital, stale, false);
        const bpAnchor = realm.capital === activeBpCapital ? this.cityBlueprint.getActiveAnchor() : null;
        if (input.mapScale === 'settlement') {
          const bpTr = realm.capital === activeBpCapital ? this.cityBlueprint.getActiveSettlementTransform() : null;
          if (bpTr) this.activeSettlementTransform = bpTr;
          else { const refBp = buildTerraConaCityBlueprint({ capital: realm.capital, radius: terraConaCityWorldRadius(realm), maxInstances: 16 }); this.activeSettlementTransform = { capital: realm.capital, worldAnchorX: refBp?.anchorX ?? realm.capitalX, worldAnchorZ: refBp?.anchorZ ?? realm.capitalY, canvasAnchorX: 500, canvasAnchorZ: 500, cityScale: 4.5 }; }
        }
        if (bpAnchor) this.cityAnchors.set(realm.capital, { x: bpAnchor.x, z: bpAnchor.z, radius: bpAnchor.radius });
        else if (input.mapScale === 'world') this.cityAnchors.set(realm.capital, { x: realm.capitalX, z: realm.capitalY, radius: terraConaCityWorldRadius(realm) });
        continue;
      }
      needed.add(realm.capital);
      const isFocused = realm.capital === focusedCapital;
      const isSettlement = input.mapScale === 'settlement';
      const morph = getTerraConaCityMorphology(realm.capital);
      const budget = terraConaCityInstanceBudget(input.presetId, morph.sizeTier);
      const worldRadius = terraConaCityWorldRadius(realm);
      const radius = isSettlement ? 64 : worldRadius;
      const blueprint = buildTerraConaCityBlueprint({
        capital: realm.capital,
        radius,
        maxInstances: budget,
        skipWorldLandCheck: isSettlement,
      });
      if (!blueprint) continue;
      let worldAnchorX = blueprint.anchorX;
      let worldAnchorZ = blueprint.anchorZ;
      if (isSettlement) {
        const worldRefBp = buildTerraConaCityBlueprint({
          capital: realm.capital,
          radius: worldRadius,
          maxInstances: 16,
        });
        if (worldRefBp) {
          worldAnchorX = worldRefBp.anchorX;
          worldAnchorZ = worldRefBp.anchorZ;
        }
        this.activeSettlementTransform = {
          capital: realm.capital,
          worldAnchorX,
          worldAnchorZ,
          canvasAnchorX: 500,
          canvasAnchorZ: 500,
          cityScale: 4.5,
        };
      }
      const mountedCount = await this.ensureCity(
        realm,
        blueprint,
        lod,
        isFocused,
        input,
        overrides,
        geomFp,
        worldAnchorX,
        worldAnchorZ,
      );
      if (this.disposed) return true;
      if (this.pendingSync !== null) {
        this.lastSyncKey = '';
        finalizeSyncState();
        return true;
      }
      if (mountedCount === null) {
        anyFailed = true;
      } else if (this.cityGroups.has(realm.capital)) {
        instanceCount += mountedCount;
        roadCount += blueprint.roads.length;
        treeCount += mapStyle === 'political' ? 0 : blueprint.trees.length;
      }
    }

    // 2) Secondary towns & Dungeon/POI landmarks from terra-cona-canonical-world.ts (world scale)
    if (input.mapScale === 'world') {
      const reach = Math.max(105, input.span * 1.45);
      const reachSq = reach * reach;
      const visibleSites = listTerraConaWorldSites().filter((site) => {
        if (site.kind === 'secondary_town') return false; // Unified via CityBlueprintV1 Meshy settlements
        const dx = site.x - input.cameraX;
        const dz = site.z - input.cameraZ;
        return dx * dx + dz * dz <= reachSq;
      });
      for (const site of visibleSites) {
        neededSites.add(site.id);
        const bp = buildTerraConaSiteBlueprint(site.id);
        if (!bp) continue;
        const mountedSiteCount = await this.ensureWorldSite(site, bp, lod, input, overrides, geomFp);
        if (this.disposed) return true;
        if (this.pendingSync !== null) {
          this.lastSyncKey = '';
          finalizeSyncState();
          return true;
        }
        if (mountedSiteCount === null) {
          anyFailed = true;
        } else if (this.siteGroups.has(site.id)) {
          instanceCount += mountedSiteCount;
          roadCount += bp.roads.length;
          treeCount += mapStyle === 'political' ? 0 : bp.trees.length;
        }
      }
    }

    // 3) Custom GM-placed buildings using any of the 54 Meshopt assets
    const customList = (input.buildingEdits?.customBuildings ?? []).filter((b) =>
      input.mapScale === 'world' ? true : b.capital === input.settlementCapital,
    );
    const mountedCustomCount = await this.ensureCustomBuildings(customList, lod, input, geomFp);
    if (this.disposed) return true;
    if (this.pendingSync !== null) {
      this.lastSyncKey = '';
      finalizeSyncState();
      return true;
    }
    if (mountedCustomCount === null) {
      anyFailed = true;
    } else {
      instanceCount += mountedCustomCount;
    }

    // 4) Lush regional 3D forest clusters on forested biomes near the camera (span < 420, satellite mode)
    const regionalTreeCount = this.syncRegionalForests(input, mapStyle, terrainRev);
    treeCount += regionalTreeCount;

    for (const [capital, group] of [...this.cityGroups.entries()]) {
      if (!needed.has(capital)) {
        this.disposeCity(capital, group, false);
      }
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      if (!neededSites.has(siteId)) {
        this.disposeSite(siteId, group);
      }
    }
    this.evictUnusedCachedAssets();
    finalizeSyncState();
    this.lastMetadataFp = metaFp;
    this.lastLod = lod;
    // Do NOT latch syncKey if any city/site/custom group failed to mount (allows automatic retry).
    this.lastSyncKey = anyFailed ? '' : syncKey;
    this.lastVisibleCities = this.cityGroups.size + (activeBpCapital ? 1 : 0);
    this.lastVisibleSites = this.siteGroups.size;
    this.lastCustomBuildingCount = mountedCustomCount ?? 0;
    this.lastInstanceCount = instanceCount;
    this.lastRoadCount = roadCount;
    this.lastTreeCount = treeCount;
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.clearCities();
    this.cityBlueprint.dispose();
    this.disposeHighlightRings();
    this.inflight.clear();
    this.pendingSync = null;
    this.loader = null;
    this.loaderLoad = null;
    const allMats: THREE.Material[] = [];
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        part.geometry.dispose();
        allMats.push(part.material);
      }
    }
    disposeMaterialList(allMats, true);
    this.cache.clear();
    this.lastSampleGroundY = null;
    disposeTerraConaMaterials(this.materialsCtx());
    this.group.clear();
  }

  private resolveVisibleRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
    return resolveVisibleTerraConaRealms(input);
  }

  // Mounted meshes carry `userData.terraConaInstances` metadata for raycast picking.
  private mountResolvedInstances(targetGroup: THREE.Group, items: readonly ResolvedRenderItem[], anchorX: number, anchorZ: number, cityScale: number, assetLod: 'game' | 'lod1', sampleY: (wx: number, wz: number) => number, tag: string, castShadows = false): number {
    return mountTerraConaResolvedInstances(this.mountCtx(), targetGroup, items, anchorX, anchorZ, cityScale, assetLod, sampleY, tag, castShadows);
  }

  private async ensureCity(
    realm: TerraConaRealm,
    blueprint: TerraConaCityBlueprint,
    lod: TerraConaLodBand,
    isFocused: boolean,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
    worldAnchorX: number,
    worldAnchorZ: number,
  ): Promise<number | null> {
    const isSettlement = input.mapScale === 'settlement';
    const cityScale = isSettlement ? 4.5 : 1.0;
    const anchorX = isSettlement ? 500 : blueprint.anchorX;
    const anchorZ = isSettlement ? 500 : blueprint.anchorZ;
    const resolvedItems = this.resolveOverrideItems(
      blueprint.instances,
      { capital: realm.capital, realm: realm.name, kind: 'capital_building' },
      anchorX,
      anchorZ,
      worldAnchorX,
      worldAnchorZ,
      cityScale,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const focusTag = isFocused ? 'focus' : 'bg';
    const baseKey = `${realm.capital}:${lod}:${focusTag}:${input.presetId}:${mapStyle}:${input.mapScale}:${editsFp}:${resolvedItems.length}:${Math.round(anchorX)}:${Math.round(anchorZ)}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = this.cityGroups.get(realm.capital);
    if (existing) {
      if (existing.userData.terraKey === key) {
        return resolvedItems.length;
      }
      // Skip remounting distant cities ONLY when `dirty` chains strictly from the city's last terrain revision,
      // misses the full outer-tree radius, and misses every GM-moved overridden building!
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
        !isSettlement &&
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, anchorX, anchorZ, blueprint.radius * 1.2 + 4)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // 2-Tier 100%-Textured Meshy LOD (ZERO untextured placeholder boxes — S6!):
    //  - Tier 1 (`game-glb`, castShadow on hero/custom/override): landmarks + GM-edited overrides + tight inner core on focused capital
    //  - Tier 2 (`lod1-glb`, castShadow=false): dense radial city blocks (heavy fabric substituted with lightweight textured GLB)
    const gameItems: ResolvedRenderItem[] = [];
    const lod1Items: ResolvedRenderItem[] = [];

    const fabricCandidates: Array<{ item: ResolvedRenderItem; distSq: number }> = [];
    const focusRefX = isSettlement ? 0 : (input.cameraX - anchorX);
    const focusRefZ = isSettlement ? 0 : (input.cameraZ - anchorZ);
    const maxGameFabric = input.presetId === 'high' ? 36 : input.presetId === 'lite' ? 12 : 22;
    const maxLod1FocusedGame = input.presetId === 'high' ? 180 : input.presetId === 'lite' ? 56 : 110;
    const maxLod1FocusedLod1 = input.presetId === 'high' ? 140 : input.presetId === 'lite' ? 44 : 88;
    const maxLod1Unfocused = input.presetId === 'high' ? 72 : input.presetId === 'lite' ? 20 : 44;

    for (const item of resolvedItems) {
      if (item.hasOverride) {
        gameItems.push(item);
      } else if (item.landmark) {
        if (lod === 'game' && isFocused) gameItems.push(item);
        else lod1Items.push(item);
      } else {
        const dx = item.localX - focusRefX;
        const dz = item.localZ - focusRefZ;
        const plazaDistSq = item.localX * item.localX + item.localZ * item.localZ;
        fabricCandidates.push({ item, distSq: Math.min(dx * dx + dz * dz, plazaDistSq) });
      }
    }
    fabricCandidates.sort((a, b) => a.distSq - b.distSq);

    if (lod === 'game' && isFocused) {
      let gameFabricUsed = 0;
      let lod1FabricUsed = 0;
      for (let i = 0; i < fabricCandidates.length; i += 1) {
        const candidate = fabricCandidates[i]!.item;
        if (gameFabricUsed < maxGameFabric && !HEAVY_FABRIC_ASSET_IDS.has(candidate.assetId)) {
          gameItems.push(candidate);
          gameFabricUsed += 1;
        } else if (lod1FabricUsed < maxLod1FocusedGame) {
          lod1Items.push(candidate);
          lod1FabricUsed += 1;
        }
      }
    } else if (lod === 'lod1' && isFocused) {
      const cap = Math.min(fabricCandidates.length, maxLod1FocusedLod1);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    } else {
      const cap = Math.min(fabricCandidates.length, maxLod1Unfocused);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    }

    const gameAssetIds = [...new Set(gameItems.map((inst) => resolveRenderAssetId(inst)))];
    const lod1AssetIds = [...new Set(lod1Items.map((inst) => resolveRenderAssetId(inst)))];
    await Promise.all([
      ...gameAssetIds.map((id) => this.loadAsset(id, 'game')),
      ...lod1AssetIds.map((id) => this.loadAsset(id, 'lod1')),
    ]);
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeCity(realm.capital, existing, false);

    const sampleY = input.sampleGroundY ?? (() => 1);
    const city = new THREE.Group();
    city.name = `atlas3:terra-cona-city:${realm.capital}`;
    city.userData.terraKey = key;
    city.userData.terraBaseKey = baseKey;
    city.userData.terraRevKey = revKey;
    city.position.set(anchorX, 0, anchorZ);

    // 1) Grounding urban apron + central Market Plaza + radial/ring/grid cobblestone streets
    const apronMat = this.ensureApronMaterial(blueprint.morphology.apronStyle);
    const apronMesh = buildTerrainConformingApron(blueprint, anchorX, anchorZ, cityScale, sampleY, apronMat);
    if (apronMesh) city.add(apronMesh);

    const roadMat = this.ensureRoadMaterial();
    city.add(buildTerrainConformingPlaza(blueprint, anchorX, anchorZ, cityScale, sampleY, roadMat));
    for (const road of blueprint.roads) {
      const mesh = buildTerrainConformingRoadMesh(road, anchorX, anchorZ, cityScale, sampleY, roadMat);
      if (mesh) city.add(mesh);
    }

    // 2) Urban canals (Dornell compact Amsterdam quarter, Lanthir, Kuputh, Kapontano, Shima Bay, Qasab)
    if (blueprint.canals.length > 0 && input.mapStyle !== 'political') {
      const canalMat = this.ensureCanalMaterial();
      for (const canal of blueprint.canals) {
        const mesh = buildTerrainConformingCanalMesh(canal, anchorX, anchorZ, cityScale, sampleY, canalMat);
        if (mesh) city.add(mesh);
      }
    }

    // 3) Fortified ring walls & bastion watchtowers (kremlin / basalt / stone)
    if (blueprint.ringWall && input.mapStyle !== 'political') {
      const wallMat = this.ensureWallMaterial(blueprint.ringWall.style);
      const wallMesh = buildTerrainConformingWallMesh(
        realm.capital,
        blueprint.ringWall,
        anchorX,
        anchorZ,
        cityScale,
        sampleY,
        wallMat,
      );
      if (wallMesh) city.add(wallMesh);
      if (blueprint.ringWall.towers.length > 0) {
        const towerGeo = this.ensureTowerGeometry();
        const towers = new THREE.InstancedMesh(towerGeo, wallMat, blueprint.ringWall.towers.length);
        towers.name = `atlas3:terra-cona-wall-towers:${realm.capital}`;
        towers.castShadow = false;
        towers.receiveShadow = true;
        const dummy = new THREE.Object3D();
        blueprint.ringWall.towers.forEach((t, idx) => {
          const lx = t.x * cityScale;
          const lz = t.z * cityScale;
          const wy = sampleY(anchorX + lx, anchorZ + lz) - 0.3 * cityScale;
          dummy.position.set(lx, wy, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(t.radius * cityScale, t.height * cityScale, t.radius * cityScale);
          dummy.updateMatrix();
          towers.setMatrixAt(idx, dummy.matrix);
        });
        towers.instanceMatrix.needsUpdate = true;
        towers.computeBoundingSphere();
        city.add(towers);
      }
    }

    // 4) 2-tier 100%-textured Meshy InstancedMesh buildings (ALL mounted tiers pickable/editable/enterable!)
    // Only landmarks & GM-edited overrides cast shadows; fabric buildings receiveShadow only (~95% fewer shadow tris!).
    const heroGameItems = gameItems.filter((item) => item.landmark || item.hasOverride || item.isCustom);
    const fabricGameItems = gameItems.filter((item) => !item.landmark && !item.hasOverride && !item.isCustom);
    const mountedGameHeroCount =
      heroGameItems.length > 0
        ? this.mountResolvedInstances(city, heroGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, true)
        : 0;
    const mountedGameFabricCount =
      fabricGameItems.length > 0
        ? this.mountResolvedInstances(city, fabricGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, false)
        : 0;
    const mountedLod1Count =
      lod1Items.length > 0
        ? this.mountResolvedInstances(city, lod1Items, anchorX, anchorZ, cityScale, 'lod1', sampleY, realm.capital, false)
        : 0;

    if (mountedGameHeroCount + mountedGameFabricCount + mountedLod1Count === 0 && resolvedItems.length > 0) {
      city.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          (obj.name.includes('-plaza:') ||
            obj.name.includes('-road:') ||
            obj.name.includes('-apron:') ||
            obj.name.includes('-canal:') ||
            obj.name.includes('-wall:'))
        ) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }

    // 5) Split contact shadows (#1429 #4): game-tier blobs toggle with real shadows; lod1/tower blobs stay on
    if (input.mapStyle !== 'political') {
      this.mountBuildingContactShadows(city, [...heroGameItems, ...fabricGameItems], [], anchorX, anchorZ, cityScale, sampleY, `${realm.capital}:game`, 'building-shadow-blob');
      this.mountBuildingContactShadows(city, lod1Items, blueprint.ringWall?.towers ?? [], anchorX, anchorZ, cityScale, sampleY, `${realm.capital}:lod1`);
      this.mountTrees(city, blueprint.trees, realm.capital, anchorX, anchorZ, cityScale, sampleY);
    }

    this.cityGroups.set(realm.capital, city);
    this.cityAnchors.set(realm.capital, {
      x: anchorX,
      z: anchorZ,
      radius: blueprint.radius * cityScale,
    });
    this.group.add(city);
    this.group.updateMatrixWorld(true);
    return gameItems.length + lod1Items.length;
  }

  private mountTrees(target: THREE.Group, trees: readonly TerraConaTreeInstance[], tag: string, anchorX: number, anchorZ: number, scale: number, sampleY: (wx: number, wz: number) => number): void {
    mountTerraConaTrees(this.mountCtx(), target, trees, tag, anchorX, anchorZ, scale, sampleY);
  }
  private ensureWorldSite(site: TerraConaWorldSite, blueprint: import('../../../domains/world/terra-cona').TerraConaSiteBlueprint, lod: TerraConaLodBand, input: AtlasThreeTerraConaSyncInput, overrides: Readonly<Record<string, TerraConaBuildingOverride>>, editsFp: string): Promise<number | null> {
    return ensureTerraConaWorldSite(this.mountCtx(), site, blueprint, lod, input, overrides, editsFp);
  }
  private ensureCustomBuildings(customList: readonly NonNullable<AtlasThreeTerraConaSyncInput['buildingEdits']>['customBuildings'][number][], lod: TerraConaLodBand, input: AtlasThreeTerraConaSyncInput, editsFp: string): Promise<number | null> {
    return ensureTerraConaCustomBuildings(this.mountCtx(), customList, lod, input, editsFp);
  }

  private disposeSite(siteId: string, group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      } else if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
        obj.geometry.dispose();
      }
    });
    this.group.remove(group);
    this.siteGroups.delete(siteId);
  }

  private evictUnusedCachedAssets(): void {
    evictUnusedTerraConaAssets(this.cache, this.cityGroups, this.siteGroups, this.customGroup, AtlasThreeTerraConaLayer.MAX_CACHED_ASSETS, this.cityBlueprint.group);
  }

  private async loadAsset(assetId: string, lod: 'game' | 'lod1'): Promise<LoadedAsset | null> {
    if (this.disposed) return null;
    const cacheKey = `${assetId}:${lod}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      // Touch entry to maintain true LRU order in Map iteration.
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }
    const pending = this.inflight.get(cacheKey);
    if (pending) return pending;
    const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
    if (!def) return null;
    const url = lod === 'game' ? def.gameUrl : def.lod1Url;
    const task = this.ensureLoader()
      .then((loader) => loader.loadAsync(url))
      .then((gltf) => {
        const rawGeosToDispose: THREE.BufferGeometry[] = [];
        const rawMatsToDispose: THREE.Material[] = [];
        if (this.disposed) {
          disposeRawGltfScene(gltf.scene);
          return null;
        }
        const rawParts: RawPart[] = [];
        gltf.scene.updateWorldMatrix(true, true);
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const geometry = obj.geometry.clone();
          dequantizeGeometryToFloat32(geometry);
          geometry.applyMatrix4(obj.matrixWorld);
          if (!geometry.getAttribute('normal')) {
            geometry.computeVertexNormals();
          }
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          rawGeosToDispose.push(obj.geometry);
          if (Array.isArray(obj.material)) {
            if (obj.material[0]) rawMatsToDispose.push(obj.material[0]);
            // Avoid disposing textures shared with slot 0; dispose material wrapper only.
            const unused = obj.material.slice(1).filter(Boolean);
            if (unused.length > 0) disposeMaterialList(unused, false);
          } else if (obj.material) {
            rawMatsToDispose.push(obj.material);
          }
          if (!mat) {
            geometry.dispose();
            return;
          }
          rawParts.push({ geometry, sourceMat: mat });
        });
        const merged = mergeRawParts(rawParts);
        // Dispose original GLTF scene geometries & raw materials (textures stay referenced by tuned clones).
        for (const g of rawGeosToDispose) g.dispose();
        disposeMaterialList(rawMatsToDispose, false);
        if (merged.length === 0) return null;

        const ext = normalizeMergedAssetPartsWithExtents(merged, def.role);
        const asset: LoadedAsset = { parts: merged, maxHorizRadius: ext.maxHorizRadius, extentX: ext.extentX, extentY: ext.extentY, extentZ: ext.extentZ };
        this.cache.set(cacheKey, asset);
        return asset;
      })
      .catch((err: unknown) => {
        if (!this.disposed) {
          console.error('[atlas] Terra Cona GLB load failed', url, err);
        }
        return null;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });
    this.inflight.set(cacheKey, task);
    return task;
  }

  private disposeCity(capital: string, group: THREE.Group, rebuild = true): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      else if (obj instanceof THREE.Mesh && /-(plaza|road|apron|canal|wall):/.test(obj.name)) obj.geometry.dispose();
    });
    this.group.remove(group);
    this.cityGroups.delete(capital);
    this.cityAnchors.delete(capital);
    if (rebuild) { this.rebuildPickableMeshes(); this.refreshHoveredRing(); this.refreshSelectedRing(); }
  }

  private disposeForests(): void {
    if (this.forestGroup) { disposeTerraConaForestGroup(this.forestGroup); this.group.remove(this.forestGroup); this.forestGroup = null; }
    this.lastForestKey = '';
  }

    private syncRegionalForests(input: AtlasThreeTerraConaSyncInput, mapStyle: TerraConaMapStyle, terrainRev: string): number {
    return syncTerraConaRegionalForests(this.mountCtx(), input, mapStyle, terrainRev);
  }

  getActiveCityCollisionData() { return this.cityBlueprint.getActiveCityCollisionData(); }

  private clearCities(keepCityBlueprint = false): void {
    this.disposeForests();
    if (!keepCityBlueprint) this.cityBlueprint.clear();
    this.lastSampleGroundY = null;
    for (const [capital, group] of [...this.cityGroups.entries()]) {
      this.disposeCity(capital, group, false);
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      this.disposeSite(siteId, group);
    }
    if (this.customGroup) {
      this.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      this.group.remove(this.customGroup);
      this.customGroup = null;
    }
    this.cityAnchors.clear();
    this.pickableMeshes.length = 0;
    this.hoveredCapital = null;
    this.hoveredBuildingId = null;
    this.selectedCapital = null;
    this.selectedBuildingId = null;
    this.activeSettlementTransform = null;
    if (this.hoverRing) this.hoverRing.visible = false;
    if (this.selectedRing) this.selectedRing.visible = false;
  }
}

