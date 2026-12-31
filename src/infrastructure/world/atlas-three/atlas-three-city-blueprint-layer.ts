/**
 * atlas-three-city-blueprint-layer — Unified lazy-loading 3D Atlas layer for all 207 CityBlueprintV1
 * places using 100% real Meshy GLBs in the browser (zero cubes, zero overlapping city layers).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts
 */

import * as THREE from 'three';
import {
  fingerprintTerraConaBuildingEdits,
  fingerprintTerraConaGeometryEdits,
  type TerraConaBuildingOverride,
  type ThirdPersonBridgeDeck,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_RELIEF_WATER_LEVEL,
  listTerraConaBlueprintPlaces,
  resolveTerraConaCityUnderCamera,
  sampleTerraConaReliefElevation,
  terraConaBlueprintPlaceBySlug,
  terraConaCapitalBlueprintByCapitalName,
  type TerraConaBlueprintPlace,
  type TerraConaBlueprintPlaceTier,
} from '../../../domains/world/terra-cona';
import { blueprintItemToPickHit as toPickHit } from './atlas-three-city-blueprint-unified';
import {
  compileCityWorldCarver,
  snapBuildingToNearestStreet,
  type CityBlueprintV1,
  type OrientedBox2D,
} from '../../../domains/world/city-blueprint';
import {
  applyActiveCityCarverToElevation,
  getActiveCityWorldCarverRevision,
  setActiveCityWorldCarver,
} from './atlas-three-city-world-carver-state';
import { cityBlueprintLoader, type CityBlueprintLoader } from '../city-blueprint';
import { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import {
  buildCityBlueprintDetailGroup,
  buildWorldBlueprintNodesGroup,
  disposeBlueprintObjectGroup,
} from './atlas-three-city-blueprint-meshes';
import {
  buildWorldMeshySettlementsGroup,
  planCityBlueprintMeshyAssets,
  type CityBlueprintGlbProvider,
} from './atlas-three-city-blueprint-meshy';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import type {
  AtlasThreeTerraConaSyncInput,
  ResolvedRenderItem,
  TerraConaBuildingPickHit,
} from './atlas-three-terra-cona-types';

export type AtlasThreeCityBlueprintStats = {
  readonly activeSlug: string | null;
  readonly activePlaceName: string | null;
  readonly activeTier: TerraConaBlueprintPlaceTier | null;
  readonly loadedLots: number;
  readonly loadedLandmarks: number;
  readonly worldSettlementNodes: number;
  readonly disposedCount: number;
  readonly isPlayerView: boolean;
};

export class AtlasThreeCityBlueprintLayer {
  readonly group = new THREE.Group();
  private readonly materials: AtlasThreeCityBlueprintMaterialKit;
  private readonly loader: CityBlueprintLoader;
  private readonly glbProvider: CityBlueprintGlbProvider | null;
  private worldNodesGroup: THREE.Group | null = null;
  private worldPickMeshes: THREE.InstancedMesh[] = [];
  private worldNodesKey = '';
  private worldSettlementInstances = 0;
  private worldNodesToken = 0;
  private activeDetailGroup: THREE.Group | null = null;
  private detailPickMeshes: THREE.InstancedMesh[] = [];
  private allDetailItems: ResolvedRenderItem[] = [];
  private activeSlug: string | null = null;
  private activePlace: TerraConaBlueprintPlace | null = null;
  private activeAnchor: { x: number; z: number; radius: number } | null = null;
  private activeBlueprint: CityBlueprintV1 | null = null;
  private activeCanonicalDiameter = 0;
  private activeObstacleObbs: readonly OrientedBox2D[] = [];
  private activeBridgeDecks: readonly ThirdPersonBridgeDeck[] = [];
  private activeSettlementTransform: {
    readonly capital: string;
    readonly worldAnchorX: number;
    readonly worldAnchorZ: number;
    readonly canvasAnchorX: number;
    readonly canvasAnchorZ: number;
    readonly cityScale: number;
  } | null = null;
  private activeLoadKey: string | null = null;
  private activeLoadController: AbortController | null = null;
  private activeLoadToken = 0;
  private loadedLots = 0;
  private loadedLandmarks = 0;
  private mountedInstances = 0;
  private mountedRoadCount = 0;
  private mountedTreeCount = 0;
  private worldSettlementNodes = 0;
  private disposedCount = 0;
  private lastPlayerView = true;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
  private disposed = false;

  constructor(
    loader?: CityBlueprintLoader,
    glbProvider?: CityBlueprintGlbProvider,
    pbrMapCache?: AtlasThreePbrMapCache,
  ) {
    this.loader = loader ?? cityBlueprintLoader;
    this.glbProvider = glbProvider ?? null;
    this.materials = new AtlasThreeCityBlueprintMaterialKit(pbrMapCache);
    this.group.name = 'atlas3:city-blueprint-layer';
  }

  private resolveTargetPlace(input: AtlasThreeTerraConaSyncInput): TerraConaBlueprintPlace | null {
    if (input.activeBlueprintSlug) {
      return terraConaBlueprintPlaceBySlug(input.activeBlueprintSlug) ?? null;
    }
    if (input.mapScale === 'settlement' && input.settlementCapital) {
      return terraConaCapitalBlueprintByCapitalName(input.settlementCapital) ?? null;
    }
    if (input.mapScale === 'world') {
      // Unified proximity LOD: stream full 1:1 blueprint city seamlessly at `<= 180 WE` (hysteresis 210/135).
      return resolveTerraConaCityUnderCamera(input.cameraX, input.cameraZ, input.span, {
        maxCapitalSpan: this.activePlace?.tier === 'capital' ? 210 : 180,
        maxSecondarySpan: this.activePlace && this.activePlace.tier !== 'capital' ? 135 : 110,
      });
    }
    return null;
  }

  private clearDetail(clearCarver = true): void {
    this.activeLoadController?.abort();
    this.activeLoadController = null;
    if (this.activeDetailGroup) {
      this.group.remove(this.activeDetailGroup);
      disposeBlueprintObjectGroup(this.activeDetailGroup);
      this.activeDetailGroup = null;
      this.disposedCount += 1;
    }
    this.detailPickMeshes = [];
    this.allDetailItems = [];
    this.activeSlug = null;
    this.activePlace = null;
    this.activeAnchor = null;
    this.activeBlueprint = null;
    this.activeCanonicalDiameter = 0;
    this.activeObstacleObbs = [];
    this.activeBridgeDecks = [];
    this.activeSettlementTransform = null;
    if (clearCarver) {
      setActiveCityWorldCarver(null);
    }
    this.activeLoadKey = null;
    this.loadedLots = 0;
    this.loadedLandmarks = 0;
    this.mountedInstances = 0;
    this.mountedRoadCount = 0;
    this.mountedTreeCount = 0;
  }

  private clearWorldNodes(): void {
    this.worldNodesToken += 1;
    if (this.worldNodesGroup) {
      this.group.remove(this.worldNodesGroup);
      disposeBlueprintObjectGroup(this.worldNodesGroup);
      this.worldNodesGroup = null;
      this.disposedCount += 1;
    }
    this.worldPickMeshes = [];
    this.worldNodesKey = '';
    this.worldSettlementNodes = 0;
    this.worldSettlementInstances = 0;
  }

  clear(): void {
    this.clearDetail();
    this.clearWorldNodes();
  }

  getEditOverrideRevision(): number {
    return this.loader.getEditOverrideRevision();
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    const isPlayerView = input.isPlayerView ?? true;
    const viewerChanged = isPlayerView !== this.lastPlayerView;
    const sampleY = input.sampleGroundY ?? (() => 1);
    this.lastSampleGroundY = sampleY;
    this.lastPlayerView = isPlayerView;

    if (!input.enabled || (input.mapStyle === 'political' && input.mapScale === 'world' && input.span >= 140)) {
      const had = this.worldNodesGroup !== null || this.activeDetailGroup !== null;
      this.clear();
      return had;
    }

    let changed = false;

    // Strip self-emitted `:cv<N>` suffix so publishing a city carver never invalidates its own loadKey.
    const baseTerrainRevKey = (input.terrainRevisionKey ?? '').replace(/:cv\d+$/, '');
    // 1) Resolve active city detail target first so world settlement clusters can exclude it
    const editsFp = `${fingerprintTerraConaGeometryEdits(input.buildingEdits)}:${fingerprintTerraConaBuildingEdits(input.buildingEdits)}`;
    const resolvedTarget = this.resolveTargetPlace(input);
    const keepActive =
      !resolvedTarget &&
      input.mapScale === 'world' &&
      input.span < (this.activePlace?.tier === 'capital' ? 340 : 175) &&
      this.activeDetailGroup !== null &&
      this.activePlace !== null &&
      !input.activeBlueprintSlug;
    const target = resolvedTarget ?? (keepActive ? this.activePlace : null);

    // 2) World-level 184 secondary settlements (real Meshy clusters in browser; headless non-cube fallback in Node)
    if (input.mapScale === 'world') {
      const totalSecondary = listTerraConaBlueprintPlaces().filter((p) => p.tier !== 'capital').length;
      if (!this.glbProvider) {
        if (!this.worldNodesGroup) {
          this.worldNodesGroup = buildWorldBlueprintNodesGroup(this.materials, sampleY);
          this.worldPickMeshes = [];
          this.worldNodesGroup.traverse((obj) => {
            if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
              this.worldPickMeshes.push(obj);
            }
          });
          this.worldSettlementNodes = totalSecondary;
          this.group.add(this.worldNodesGroup);
          changed = true;
        }
      } else {
        const key = `${Math.round(input.cameraX / 36)}:${Math.round(input.cameraZ / 36)}:${Math.round(input.span / 32)}:${target?.slug ?? ''}:${isPlayerView ? 'pl' : 'gm'}:${editsFp}:${baseTerrainRevKey}`;
        if (key !== this.worldNodesKey) {
          const token = ++this.worldNodesToken;
          const built = await buildWorldMeshySettlementsGroup({
            cameraX: input.cameraX,
            cameraZ: input.cameraZ,
            span: input.span,
            sampleY,
            materials: this.materials,
            glbProvider: this.glbProvider,
            excludeSlug: target?.slug ?? null,
            overrides: input.buildingEdits?.overrides,
            isPlayerView,
          });
          if (!this.disposed && token === this.worldNodesToken) {
            if (this.worldNodesGroup) {
              this.group.remove(this.worldNodesGroup);
              disposeBlueprintObjectGroup(this.worldNodesGroup);
              this.disposedCount += 1;
            }
            this.worldNodesGroup = built.group;
            this.worldPickMeshes = built.pickableMeshes;
            this.worldSettlementInstances = built.instanceCount;
            this.worldSettlementNodes = totalSecondary;
            this.worldNodesKey = built.hadMissingAsset ? '' : key;
            this.group.add(built.group);
            changed = true;
          } else {
            disposeBlueprintObjectGroup(built.group);
          }
        }
      }
    } else if (this.worldNodesGroup) {
      this.clearWorldNodes();
      changed = true;
    }

    // 3) Lazy city-detail CityBlueprintV1 loading on zoom-in or explicit selection
    if (!target) {
      if (this.activeDetailGroup || viewerChanged) {
        this.clearDetail();
        changed = true;
      }
      return changed;
    }

    const loadKey = `${target.slug}:${input.mapScale}:${input.presetId}:${isPlayerView ? 'player' : 'gm'}:${editsFp}:${baseTerrainRevKey}:${this.loader.getEditOverrideRevision()}`;
    if (!viewerChanged && loadKey === this.activeLoadKey && this.activeDetailGroup) {
      return changed;
    }

    this.clearDetail(this.activePlace?.slug !== target.slug);
    const token = ++this.activeLoadToken;
    const controller = new AbortController();
    this.activeLoadController = controller;
    this.activeLoadKey = loadKey;

    try {
      const bp =
        this.loader.getEditedBlueprint(target.slug, { isPlayerView }) ??
        (await this.loader.loadBlueprintByFile(target.blueprintFile, {
          signal: controller.signal,
          isPlayerView,
        }));
      if (this.disposed || token !== this.activeLoadToken || controller.signal.aborted) {
        return changed;
      }
      const isSettlementMode = input.mapScale === 'settlement';
      const canonicalDiameter =
        target.tier === 'capital'
          ? Math.max(58, target.worldRadiusWu * 2.15)
          : target.tier === 'medium'
            ? 26
            : 16;
      const anchorX = isSettlementMode ? 500 : target.x;
      const anchorZ = isSettlementMode ? 500 : target.z;
      const worldDiameter = isSettlementMode
        ? target.tier === 'capital'
          ? 240
          : 150
        : canonicalDiameter;
      const overrides: Readonly<Record<string, TerraConaBuildingOverride>> | undefined =
        input.buildingEdits?.overrides;

      // Single canonical placement source across both world and settlement views.
      const settlementTransform = isSettlementMode
        ? {
            worldAnchorX: target.x,
            worldAnchorZ: target.z,
            canvasAnchorX: 500,
            canvasAnchorZ: 500,
            cityScale: worldDiameter / canonicalDiameter,
          }
        : null;

      // Compile local terrain carving using UNCARVED base elevation (zero double-blending!).
      if (!isSettlementMode) {
        const baseUrbanY = Math.max(
          TERRA_CONA_RELIEF_WATER_LEVEL + 1.0,
          sampleTerraConaReliefElevation(target.x, target.z),
        );
        setActiveCityWorldCarver(
          compileCityWorldCarver({
            bp,
            anchorX,
            anchorZ,
            worldDiameter,
            baseUrbanY,
            waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
            resolution: 256,
            sampleBaseElevation: sampleTerraConaReliefElevation,
          }),
        );
      }

      const terrainHasCarver = (input.terrainRevisionKey ?? '').endsWith(`:cv${getActiveCityWorldCarverRevision()}`);
      const carvedSampleY =
        !isSettlementMode && (!this.glbProvider || !terrainHasCarver)
          ? (wx: number, wz: number): number => applyActiveCityCarverToElevation(sampleY(wx, wz), wx, wz)
          : sampleY;

      const prebuiltPlan = planCityBlueprintMeshyAssets({
        bp,
        place: target,
        anchorX,
        anchorZ,
        worldDiameter,
        presetId: input.presetId,
        overrides,
        isPlayerView,
        settlementTransform,
        sampleY: carvedSampleY,
        getCachedAsset: this.glbProvider?.getCachedAsset,
      });

      let hadMissingAsset = false;
      if (this.glbProvider && prebuiltPlan.preloadPairs.length > 0) {
        const loadedResults = await Promise.all(
          prebuiltPlan.preloadPairs.map((pair) => this.glbProvider!.loadAsset(pair.assetId, pair.lod)),
        );
        if (this.disposed || token !== this.activeLoadToken || controller.signal.aborted) {
          return changed;
        }
        hadMissingAsset = loadedResults.some((res) => res === null);
      }

      const built = buildCityBlueprintDetailGroup({
        bp,
        place: target,
        anchorX,
        anchorZ,
        worldDiameter,
        sampleY: carvedSampleY,
        materials: this.materials,
        isPlayerView,
        overrides,
        presetId: input.presetId,
        glbProvider: this.glbProvider ?? undefined,
        prebuiltPlan,
      });
      this.activeDetailGroup = built.group;
      this.detailPickMeshes = built.pickableMeshes;
      this.allDetailItems = built.allItems;
      this.activeSlug = target.slug;
      this.activePlace = target;
      this.activeAnchor = { x: anchorX, z: anchorZ, radius: worldDiameter * 0.5 };
      this.activeBlueprint = bp;
      this.activeCanonicalDiameter = canonicalDiameter;
      this.activeObstacleObbs = prebuiltPlan.obstacleObbs;
      this.activeBridgeDecks = prebuiltPlan.bridgeDecks;
      this.activeSettlementTransform = settlementTransform
        ? { capital: target.capitalName, ...settlementTransform }
        : null;
      this.loadedLots = built.lotCount;
      this.loadedLandmarks = built.landmarkCount;
      this.mountedInstances = built.mountedInstances;
      this.mountedRoadCount = built.roadCount;
      this.mountedTreeCount = built.treeCount;
      // Keep incomplete detail loads retryable when a transient GLB request failed.
      if (hadMissingAsset && this.activeLoadKey === loadKey) this.activeLoadKey = null;
      this.group.add(built.group);
      this.group.updateMatrixWorld(true);
      return true;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return changed;
      if (this.activeLoadKey === loadKey) this.activeLoadKey = null;
      return changed;
    } finally {
      if (this.activeLoadController === controller) {
        this.activeLoadController = null;
      }
    }
  }

  handleContextRestored(): void {
    if (!this.disposed) this.materials.handleContextRestored();
  }

  private sampleItemGroundY(item: ResolvedRenderItem, isDetailItem: boolean, fallbackY: number): number {
    if (!this.lastSampleGroundY) return fallbackY;
    const sx = isDetailItem && this.activeAnchor ? this.activeAnchor.x + item.localX : item.worldX;
    const sz = isDetailItem && this.activeAnchor ? this.activeAnchor.z + item.localZ : item.worldZ;
    return this.lastSampleGroundY(sx, sz);
  }

  pickBuildingWithDistance(
    raycaster: THREE.Raycaster,
  ): { readonly hit: TerraConaBuildingPickHit; readonly distance: number } | null {
    if (this.disposed) return null;
    const detailSet = new Set<THREE.Object3D>(this.detailPickMeshes);
    const meshes = [...this.detailPickMeshes, ...this.worldPickMeshes];
    if (meshes.length === 0) return null;
    const hits = raycaster.intersectObjects(meshes, false);
    for (const hit of hits) {
      const obj = hit.object;
      if (!(obj instanceof THREE.InstancedMesh) || hit.instanceId === undefined) continue;
      const meta = obj.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      const item = meta?.[hit.instanceId];
      if (!item) continue;
      const y = this.sampleItemGroundY(item, detailSet.has(obj), hit.point.y);
      return { hit: toPickHit(item, y, this.lastPlayerView), distance: hit.distance };
    }
    return null;
  }

  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    return this.pickBuildingWithDistance(raycaster)?.hit ?? null;
  }

  listRenderedBuildings(capital?: string): readonly TerraConaBuildingPickHit[] {
    if (this.disposed) return [];
    const seen = new Set<string>();
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of this.detailPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (capital && item.capital !== capital) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const y = this.sampleItemGroundY(item, true, 1);
        out.push(toPickHit(item, y, this.lastPlayerView));
      }
    }
    return out;
  }

  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed) return null;
    // Check live mounted meshes FIRST so syncTerraConaPickMetadata() updates are reflected immediately.
    for (const mesh of this.detailPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (item.id === buildingId) {
          return toPickHit(item, this.sampleItemGroundY(item, true, 1), this.lastPlayerView);
        }
      }
    }
    for (const mesh of this.worldPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (item.id === buildingId) {
          return toPickHit(item, this.sampleItemGroundY(item, false, 1), this.lastPlayerView);
        }
      }
    }
    for (const item of this.allDetailItems) {
      if (item.id === buildingId) {
        return toPickHit(item, this.sampleItemGroundY(item, true, 1), this.lastPlayerView);
      }
    }
    return null;
  }

  getActiveCapitalName(): string | null {
    return this.activePlace?.tier === 'capital' ? this.activePlace.capitalName : null;
  }

  getActiveAnchor(): { readonly x: number; readonly z: number; readonly radius: number } | null {
    return this.activeAnchor;
  }

  getActiveSettlementTransform() {
    return this.activeSettlementTransform;
  }

  getActiveCityCollisionData(): {
    readonly obstacleObbs: readonly OrientedBox2D[];
    readonly bridgeDecks: readonly ThirdPersonBridgeDeck[];
    readonly waterLevel: number;
  } {
    return {
      obstacleObbs: this.activeObstacleObbs,
      bridgeDecks: this.activeBridgeDecks,
      waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    };
  }

  snapWorldPointToActiveStreet(worldX: number, worldZ: number): {
    readonly x: number;
    readonly z: number;
    readonly rotationRad: number;
    readonly snapped: boolean;
    readonly streetName: string;
  } | null {
    const bp = this.activeBlueprint;
    const place = this.activePlace;
    const diam = this.activeCanonicalDiameter;
    if (!bp || !place || diam <= 0) return null;
    const bw = Math.max(1, bp.bounds.width);
    const bh = Math.max(1, bp.bounds.height);
    const bx = ((worldX - place.x) / diam + 0.5) * bw;
    const by = ((worldZ - place.z) / diam + 0.5) * bh;
    const snap = snapBuildingToNearestStreet(bp, bx, by, { snapMaxDistance: 65 });
    const snapped = snap.streetId !== null && snap.distance <= 65;
    const sx = place.x + (snap.snappedX / bw - 0.5) * diam;
    const sz = place.z + (snap.snappedY / bh - 0.5) * diam;
    return {
      x: snapped ? sx : worldX,
      z: snapped ? sz : worldZ,
      rotationRad: (-snap.angleDeg * Math.PI) / 180,
      snapped,
      streetName: snap.streetName,
    };
  }

  getMountedInstanceCount(): number {
    return this.mountedInstances + this.worldSettlementInstances;
  }

  getMountedRoadCount(): number {
    return this.mountedRoadCount;
  }

  getMountedTreeCount(): number {
    return this.mountedTreeCount;
  }

  getStats(): AtlasThreeCityBlueprintStats {
    return {
      activeSlug: this.activeSlug,
      activePlaceName: this.activePlace?.name ?? null,
      activeTier: this.activePlace?.tier ?? null,
      loadedLots: this.loadedLots,
      loadedLandmarks: this.loadedLandmarks,
      worldSettlementNodes: this.worldSettlementNodes,
      disposedCount: this.disposedCount,
      isPlayerView: this.lastPlayerView,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.activeLoadToken += 1;
    this.clear();
    this.materials.dispose();
    this.lastSampleGroundY = null;
    this.group.clear();
  }
}
