/**
 * atlas-three-city-blueprint-layer — Lazy-loading 3D Atlas layer for all 207 CityBlueprintV1 places.
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts
 *
 * - World level: lightweight dry-land settlement clusters (184 settlements) + 23 capital 60% silhouettes.
 * - Detail level: lazy-loads full CityBlueprintV1 JSON (2,500–3,200 lots for capitals, 660–880 medium,
 *   180–300 small) with styleZone PBR materials, walls, bridges, canals, parks/trees & landmarks.
 * - Zero-Spoiler: redacts `gmOnly` before mounting meshes or pickable metadata.
 * - Deterministic, abort-safe disposal on city change, zoom-out, and screen unmount.
 */

import * as THREE from 'three';
import {
  fingerprintTerraConaBuildingEdits,
  fingerprintTerraConaGeometryEdits,
  type TerraConaBuildingOverride,
} from '../../../domains/world/atlas';
import {
  listTerraConaBlueprintPlaces,
  terraConaBlueprintPlaceBySlug,
  terraConaCapitalBlueprintByCapitalName,
  type TerraConaBlueprintPlace,
  type TerraConaBlueprintPlaceTier,
} from '../../../domains/world/auenwelt';
import {
  cityBlueprintLoader,
  type CityBlueprintLoader,
} from '../city-blueprint';
import { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import {
  buildCityBlueprintDetailGroup,
  buildWorldBlueprintNodesGroup,
  disposeBlueprintObjectGroup,
} from './atlas-three-city-blueprint-meshes';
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

function toPickHit(item: ResolvedRenderItem, y: number): TerraConaBuildingPickHit {
  return {
    capital: item.capital,
    realm: item.realm,
    buildingId: item.id,
    assetId: item.assetId,
    landmark: item.landmark,
    kind: item.kind,
    ...(item.siteName ? { siteName: item.siteName } : {}),
    ...(item.customName ? { customName: item.customName } : {}),
    ...(item.gmNote ? { gmNote: item.gmNote } : {}),
    rotationRad: item.rotationRad,
    scale: item.scale,
    isCustom: item.isCustom,
    hasOverride: item.hasOverride,
    worldX: item.worldX,
    worldY: y,
    worldZ: item.worldZ,
    radiusWu: item.footprintRadius,
    ...(item.interiorUpperFloors !== undefined ? { interiorUpperFloors: item.interiorUpperFloors } : {}),
    ...(item.interiorHasCellar !== undefined ? { interiorHasCellar: item.interiorHasCellar } : {}),
    ...(item.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: item.interiorHasSecretDungeon } : {}),
    ...(item.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: item.interiorDungeonTheme } : {}),
    ...(item.interiorSeedOffset !== undefined ? { interiorSeedOffset: item.interiorSeedOffset } : {}),
    ...(item.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: item.interiorSecretForPlayers } : {}),
  };
}

export class AtlasThreeCityBlueprintLayer {
  readonly group = new THREE.Group();
  private readonly materials = new AtlasThreeCityBlueprintMaterialKit();
  private readonly loader: CityBlueprintLoader;
  private worldNodesGroup: THREE.Group | null = null;
  private worldPickMeshes: THREE.InstancedMesh[] = [];
  private activeDetailGroup: THREE.Group | null = null;
  private detailPickMeshes: THREE.InstancedMesh[] = [];
  private activeSlug: string | null = null;
  private activePlace: TerraConaBlueprintPlace | null = null;
  private activeLoadKey: string | null = null;
  private activeLoadController: AbortController | null = null;
  private activeLoadToken = 0;
  private loadedLots = 0;
  private loadedLandmarks = 0;
  private worldSettlementNodes = 0;
  private disposedCount = 0;
  private lastPlayerView = true;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
  private disposed = false;

  constructor(loader?: CityBlueprintLoader) {
    this.loader = loader ?? cityBlueprintLoader;
    this.group.name = 'atlas3:city-blueprint-layer';
  }

  private resolveTargetPlace(input: AtlasThreeTerraConaSyncInput): TerraConaBlueprintPlace | null {
    if (input.activeBlueprintSlug) {
      return terraConaBlueprintPlaceBySlug(input.activeBlueprintSlug) ?? null;
    }
    if (input.mapScale === 'settlement' && input.settlementCapital) {
      return terraConaCapitalBlueprintByCapitalName(input.settlementCapital) ?? null;
    }
    if (input.mapScale === 'world' && input.span < 120) {
      const places = listTerraConaBlueprintPlaces();
      let best: TerraConaBlueprintPlace | null = null;
      let bestDistSq = 42 * 42;
      for (const place of places) {
        const dx = place.x - input.cameraX;
        const dz = place.z - input.cameraZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = place;
        }
      }
      return best;
    }
    return null;
  }

  private clearDetail(): void {
    this.activeLoadController?.abort();
    this.activeLoadController = null;
    if (this.activeDetailGroup) {
      this.group.remove(this.activeDetailGroup);
      disposeBlueprintObjectGroup(this.activeDetailGroup);
      this.activeDetailGroup = null;
      this.disposedCount += 1;
    }
    this.detailPickMeshes = [];
    this.activeSlug = null;
    this.activePlace = null;
    this.activeLoadKey = null;
    this.loadedLots = 0;
    this.loadedLandmarks = 0;
  }

  private clearWorldNodes(): void {
    if (this.worldNodesGroup) {
      this.group.remove(this.worldNodesGroup);
      disposeBlueprintObjectGroup(this.worldNodesGroup);
      this.worldNodesGroup = null;
      this.disposedCount += 1;
    }
    this.worldPickMeshes = [];
    this.worldSettlementNodes = 0;
  }

  clear(): void {
    this.clearDetail();
    this.clearWorldNodes();
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    const isPlayerView = input.isPlayerView ?? true;
    const viewerChanged = isPlayerView !== this.lastPlayerView;
    const sampleY = input.sampleGroundY ?? (() => 1);
    this.lastSampleGroundY = sampleY;
    this.lastPlayerView = isPlayerView;

    if (!input.enabled || (input.mapStyle === 'political' && input.mapScale === 'world')) {
      const had = this.worldNodesGroup !== null || this.activeDetailGroup !== null;
      this.clear();
      return had;
    }

    let changed = false;

    // 1) World-level 207-place nodes (184 settlements + 23 capital 60%-silhouettes)
    if (input.mapScale === 'world' && !this.worldNodesGroup) {
      this.worldNodesGroup = buildWorldBlueprintNodesGroup(this.materials, sampleY);
      this.worldPickMeshes = [];
      this.worldNodesGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
          this.worldPickMeshes.push(obj);
        }
      });
      this.worldSettlementNodes = listTerraConaBlueprintPlaces().filter(
        (p) => p.tier !== 'capital',
      ).length;
      this.group.add(this.worldNodesGroup);
      changed = true;
    } else if (input.mapScale !== 'world' && this.worldNodesGroup) {
      this.clearWorldNodes();
      changed = true;
    }

    // 2) Lazy city-detail CityBlueprintV1 loading on zoom-in or explicit selection
    const editsFp = `${fingerprintTerraConaGeometryEdits(input.buildingEdits)}:${fingerprintTerraConaBuildingEdits(input.buildingEdits)}`;
    const resolvedTarget = this.resolveTargetPlace(input);
    const keepActive =
      !resolvedTarget &&
      input.mapScale === 'world' &&
      input.span < 150 &&
      this.activeDetailGroup !== null &&
      this.activePlace !== null &&
      !input.activeBlueprintSlug;
    const target = resolvedTarget ?? (keepActive ? this.activePlace : null);
    if (!target) {
      if (this.activeDetailGroup || viewerChanged) {
        this.clearDetail();
        changed = true;
      }
      return changed;
    }

    const loadKey = `${target.slug}:${input.mapScale}:${isPlayerView ? 'player' : 'gm'}:${editsFp}`;
    if (!viewerChanged && loadKey === this.activeLoadKey && this.activeDetailGroup) {
      return changed;
    }

    // Supersede previous load & dispose previous detail group cleanly
    this.clearDetail();
    const token = ++this.activeLoadToken;
    const controller = new AbortController();
    this.activeLoadController = controller;
    this.activeLoadKey = loadKey;

    try {
      const bp = await this.loader.loadBlueprintByFile(target.blueprintFile, {
        signal: controller.signal,
        isPlayerView,
      });
      if (this.disposed || token !== this.activeLoadToken || controller.signal.aborted) {
        return changed;
      }
      const isSettlementMode = input.mapScale === 'settlement';
      const anchorX = isSettlementMode ? 500 : target.x;
      const anchorZ = isSettlementMode ? 500 : target.z;
      const worldDiameter = isSettlementMode
        ? target.tier === 'capital'
          ? 240
          : 150
        : target.tier === 'capital'
          ? Math.max(46, target.worldRadiusWu * 1.9)
          : target.tier === 'medium'
            ? 24
            : 15;
      const overrides: Readonly<Record<string, TerraConaBuildingOverride>> | undefined =
        input.buildingEdits?.overrides;

      const built = buildCityBlueprintDetailGroup({
        bp,
        place: target,
        anchorX,
        anchorZ,
        worldDiameter,
        sampleY,
        materials: this.materials,
        isPlayerView,
        overrides,
      });
      this.activeDetailGroup = built.group;
      this.detailPickMeshes = built.pickableMeshes;
      this.activeSlug = target.slug;
      this.activePlace = target;
      this.loadedLots = built.lotCount;
      this.loadedLandmarks = built.landmarkCount;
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

  pickBuildingWithDistance(
    raycaster: THREE.Raycaster,
  ): { readonly hit: TerraConaBuildingPickHit; readonly distance: number } | null {
    if (this.disposed) return null;
    const meshes = [...this.detailPickMeshes, ...this.worldPickMeshes];
    if (meshes.length === 0) return null;
    const hits = raycaster.intersectObjects(meshes, false);
    for (const hit of hits) {
      const obj = hit.object;
      if (!(obj instanceof THREE.InstancedMesh) || hit.instanceId === undefined) continue;
      const meta = obj.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      const item = meta?.[hit.instanceId];
      if (!item) continue;
      const y = this.lastSampleGroundY ? this.lastSampleGroundY(item.worldX, item.worldZ) : hit.point.y;
      return { hit: toPickHit(item, y), distance: hit.distance };
    }
    return null;
  }

  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    return this.pickBuildingWithDistance(raycaster)?.hit ?? null;
  }

  listRenderedBuildings(capital?: string): readonly TerraConaBuildingPickHit[] {
    if (this.disposed) return [];
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of this.detailPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (capital && item.capital !== capital) continue;
        const y = this.lastSampleGroundY ? this.lastSampleGroundY(item.worldX, item.worldZ) : 1;
        out.push(toPickHit(item, y));
      }
    }
    return out;
  }

  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed) return null;
    const meshes = [...this.detailPickMeshes, ...this.worldPickMeshes];
    for (const mesh of meshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (item.id === buildingId) {
          const y = this.lastSampleGroundY ? this.lastSampleGroundY(item.worldX, item.worldZ) : 1;
          return toPickHit(item, y);
        }
      }
    }
    return null;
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
