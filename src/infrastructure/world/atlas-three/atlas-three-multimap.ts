/**
 * atlas-three-multimap — SWS-04 + Phase 1/2: Shared Chunked World Terrain & Continuous-LOD Crossfade.
 * Location: src/infrastructure/world/atlas-three/atlas-three-multimap.ts
 *
 * Consumes domain `AtlasWorldScenePlan` (SWS-03) and manages:
 *  - ONE shared chunked world terrain (`AtlasThreeWorldTerrain`, Phase 1.3) — zero per-map landmass islands.
 *  - One `THREE.Group` per active map placed at its exact `worldTransform` (derived via SWS-01),
 *    rendering overlays (political borders, roads, rivers, plazas, buildings, interiors, props) on that ONE ground.
 *  - Per-group cloned materials driven continuously by `entry.detailWeight` with smooth time-damped
 *    fade-in / fade-out (Phase 2.1, RC-1 & RC-3) — zero hard 0→100% single-frame pops, zero geometry rebuilds.
 *  - Replacement-Refinement overlay cutout clipping (Liang-Barsky for `freeland` strokes) without punching
 *    terrain holes or dropping keep-coarse terrain chunks.
 *  - Clean GPU disposal of every geometry and cloned material on exit/teardown.
 */
import * as THREE from 'three';
import {
  atlasGeometryLodRank,
  computeHeightfieldDirtyWorldBounds,
  type AtlasGeometryLodTier,
  type AtlasHeightfield,
  type AtlasStreamingPresetBudget,
  type AtlasWorldCameraState,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldScenePlan,
  type AtlasWorldTerrainBounds,
} from '../../../domains/world/atlas';
import { ATLAS_THREE_SURFACES, type AtlasThreeSurfaceKey } from './atlas-three-scene';
import type { AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import { AtlasThreeWorldTerrain } from './atlas-three-world-terrain';
import {
  OPACITY_EXIT_EPSILON,
  applyMaterialOpacity,
  type AtlasThreeGroupOpacitySnapshot,
  type AtlasThreeMapGroupNode,
  type AtlasThreeMultiMapStats,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap-helpers';
import {
  syncSharedWorldTerrainSource,
  wrapTerraConaSourceWithActiveCityCarver,
} from './atlas-three-multimap-terrain-source';
import { getActiveCityWorldCarverRevision } from './atlas-three-city-world-carver-state';
import {
  syncMultiMapGroups,
  type AtlasThreeMultiMapSyncInput,
} from './atlas-three-multimap-sync';

export {
  applyLocalCutoutFilter,
  applyWorldTransformToGroup,
  computeMacroOverlayTargetOpacity,
  computeMacroWaterTargetOpacity,
  multiMapDepthLiftY,
  type AtlasThreeGroupOpacitySnapshot,
  type AtlasThreeMapGroupNode,
  type AtlasThreeMultiMapStats,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap-helpers';

export class AtlasThreeMultiMapGraph {
  readonly rootGroup = new THREE.Group();
  readonly worldTerrain: AtlasThreeWorldTerrain;
  private readonly groups = new Map<string, AtlasThreeMapGroupNode>();
  private activeEditorMapId: string | null = null;
  private lodTier: AtlasGeometryLodTier = 'mid';
  private clearRootCount = 0;
  private incrementalSyncCount = 0;
  private lastTerrainSourceKey = '';
  private terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null = null;
  private lastTerraConaUserHf: AtlasHeightfield | null = null;

  setTerraConaHeightfieldOverride(
    source: AtlasWorldHeightfieldSource | null,
    userHf?: AtlasHeightfield | null,
  ): void {
    const nextUserHf = userHf ?? null;
    if (this.terraConaHeightfieldOverride?.revisionKey === source?.revisionKey) return;
    const stayedInTerraCona = Boolean(this.terraConaHeightfieldOverride && source);
    const prevUserHf = this.lastTerraConaUserHf;
    this.terraConaHeightfieldOverride = source;
    this.lastTerraConaUserHf = source ? nextUserHf : null;
    if (!source) {
      this.lastTerrainSourceKey = '';
      this.lastSiblingSignature = '';
      this.lastRootId = null;
      this.lastHeightfieldsByMapId.clear();
      this.lastOverlayMetaByMapId.clear();
      this.worldTerrain.invalidateMaterial();
      this.worldTerrain.setSource(null);
      return;
    }
    if (stayedInTerraCona && prevUserHf !== nextUserHf) {
      const dirtyBounds =
        prevUserHf && nextUserHf
          ? computeHeightfieldDirtyWorldBounds(prevUserHf, nextUserHf)
          : null;
      const carverRev = getActiveCityWorldCarverRevision();
      this.lastTerrainSourceKey = `tc:${source.revisionKey}:cv${carverRev}`;
      // Live 60 FPS sculpt/biome update: preserve active city carver & skip shader recompile.
      this.worldTerrain.setSource(
        wrapTerraConaSourceWithActiveCityCarver(source, carverRev),
        dirtyBounds,
        { preserveCache: false },
      );
      return;
    }
    this.lastTerrainSourceKey = '';
  }

  /** In-place GPU sculpt during active drag without disposing chunks or rebaking SDF/AO. */
  applyLiveTerrainSculptInPlace(
    source: AtlasWorldHeightfieldSource,
    dirtyBounds: AtlasWorldTerrainBounds,
  ): number {
    return this.worldTerrain.applyLiveSculptInPlace(source, dirtyBounds);
  }

  setTerrainContourLines(enabled: boolean): void {
    this.worldTerrain.setContourLinesEnabled(enabled);
  }
  private lastSiblingSignature = '';
  private lastRootId: string | null = null;
  private authScopeKey = 'w=default|r=gm|s=none';
  private scopePurgeCount = 0;
  private excludedUnlocatedIds: readonly string[] = [];
  private readonly lastHeightfieldsByMapId = new Map<string, AtlasHeightfield>();
  private readonly lastOverlayMetaByMapId = new Map<
    string,
    { readonly placementKey: string; readonly worldBounds: AtlasWorldTerrainBounds }
  >();

  constructor(
    private readonly getMaterial: (
      key: AtlasThreeSurfaceKey,
      seedOverride?: string,
    ) => THREE.Material,
    private readonly waterMaterial: THREE.Material,
    private readonly aoMaterial?: THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:multimap-root';
    this.worldTerrain = new AtlasThreeWorldTerrain(
      () => this.getMaterial('terrain', this.lastRootId ?? 'shared-world-terrain'),
      cloneRegistry,
    );
    this.rootGroup.add(this.worldTerrain.rootGroup);
  }

  /** Enforce AuthZ isolation across role/view/saga/owner switches: dispose ALL mounted groups & tiles immediately. */
  setAuthScope(nextAuthScopeKey: string, forcePurge = false): void {
    if (!forcePurge && nextAuthScopeKey === this.authScopeKey) return;
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
    this.scopePurgeCount += 1;
    this.authScopeKey = nextAuthScopeKey;
    this.worldTerrain.setAuthScope(nextAuthScopeKey, forcePurge, true);
  }

  /**
   * Synchronize the shared chunked world terrain source from the root map's heightfield
   * plus any localized fine heightfield overlays (e.g. Dornhain hills) projected into World Space.
   */
  private ensureSharedWorldTerrainSource(
    scenePlan: AtlasWorldScenePlan,
    sources: ReadonlyMap<string, AtlasThreeWorldMapSource>,
  ): void {
    const state = {
      lastTerrainSourceKey: this.lastTerrainSourceKey,
      lastSiblingSignature: this.lastSiblingSignature,
      lastRootId: this.lastRootId,
      terraConaHeightfieldOverride: this.terraConaHeightfieldOverride,
      worldTerrain: this.worldTerrain,
      lastHeightfieldsByMapId: this.lastHeightfieldsByMapId,
      lastOverlayMetaByMapId: this.lastOverlayMetaByMapId,
    };
    syncSharedWorldTerrainSource(state, scenePlan, sources);
    this.lastTerrainSourceKey = state.lastTerrainSourceKey;
    this.lastSiblingSignature = state.lastSiblingSignature;
    this.lastRootId = state.lastRootId;
  }

  /**
   * Synchronize mounted scene groups with a domain `AtlasWorldScenePlan`.
   */
  sync(input: AtlasThreeMultiMapSyncInput): void {
    if (input.authScopeKey !== undefined) {
      this.setAuthScope(input.authScopeKey);
    }
    this.excludedUnlocatedIds = (input.scenePlan.excluded ?? [])
      .filter((e) => e.reason === 'unlocated')
      .map((e) => e.mapId);
    this.incrementalSyncCount += 1;
    this.activeEditorMapId = input.scenePlan.activeEditorMapId;
    if (input.lodTier && input.lodTier !== this.lodTier) {
      this.lodTier = input.lodTier;
      for (const existing of this.groups.values()) {
        this.applyOpacityToNode(existing);
      }
    }

    // 0) Sync the ONE shared chunked world terrain (Phase 1.3)
    this.ensureSharedWorldTerrainSource(input.scenePlan, input.sources);
    const hasSharedTerrain = Boolean(this.worldTerrain.getSource());

    syncMultiMapGroups(
      {
        rootGroup: this.rootGroup,
        worldTerrain: this.worldTerrain,
        groups: this.groups,
        getMaterial: this.getMaterial,
        waterMaterial: this.waterMaterial,
        aoMaterial: this.aoMaterial,
        cloneRegistry: this.cloneRegistry,
        authScopeKey: this.authScopeKey,
        lastRootId: this.lastRootId,
        lastTerrainSourceKey: this.lastTerrainSourceKey,
        terraConaHeightfieldOverride: this.terraConaHeightfieldOverride,
        lodTier: this.lodTier,
        applyOpacityToNode: (node) => this.applyOpacityToNode(node),
        disposeGroupNode: (node) => this.disposeGroupNode(node),
      },
      input,
      hasSharedTerrain,
    );
  }

  /** Release mounted multi-map child groups while preserving the shared world terrain. */
  releaseGroupsOnly(): void {
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastSiblingSignature = '';
    if (!this.terraConaHeightfieldOverride) {
      this.lastRootId = null;
    }
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
  }

  /**
   * Synchronize the shared chunked world terrain WITHOUT requiring multi-map groups
   * (e.g. Terra Cona child-map edit mode where `worldSceneGraph` is null).
   */
  syncStandaloneWorldTerrain(input: {
    readonly camera: AtlasWorldCameraState;
    readonly viewportPx: { readonly width: number; readonly height: number };
    readonly authScopeKey?: string;
    readonly streamingBudget?: AtlasStreamingPresetBudget;
    readonly suspendWorldTerrain?: boolean;
  }): void {
    const scopeChanged =
      input.authScopeKey !== undefined && input.authScopeKey !== this.authScopeKey;
    if (scopeChanged) {
      this.setAuthScope(input.authScopeKey!);
    }
    if (this.groups.size > 0) {
      this.releaseGroupsOnly();
    }
    // Wait for caller to re-apply override after a scope purge instead of using a cleared override.
    const override = this.terraConaHeightfieldOverride;
    if (override) {
      const carverRev = getActiveCityWorldCarverRevision();
      const key = `tc:${override.revisionKey}:cv${carverRev}`;
      if (this.lastTerrainSourceKey !== key || !this.worldTerrain.getSource()) {
        if (!this.worldTerrain.getSource()) this.lastTerrainSourceKey = '';
        this.ensureSharedWorldTerrainSource(
          {
            rootMapId: 'terra-cona-root',
            activeEditorMapId: null,
            entries: [],
            excluded: [],
            budget: { maxActiveMaps: 0, activeCount: 0, candidateCount: 0 },
          },
          new Map(),
        );
      }
    }
    const hasSharedTerrain = Boolean(this.worldTerrain.getSource());
    const suspendTerrain = Boolean(input.suspendWorldTerrain);
    this.worldTerrain.rootGroup.visible = hasSharedTerrain && !suspendTerrain;
    if (hasSharedTerrain && !suspendTerrain) {
      this.worldTerrain.sync({
        camera: input.camera,
        viewportPx: input.viewportPx,
        authScopeKey: this.authScopeKey,
        streamingBudget: input.streamingBudget,
      });
    }
  }

  getGroupCount(): number {
    return this.groups.size;
  }

  /** Propagate lighting/style roughness & normalScale updates to cloned per-group materials. */
  applyStyleMode(styleMode: 'pbr' | 'illustrated' | 'cel'): void {
    for (const node of this.groups.values()) {
      for (const entry of node.materials) {
        if (entry.surfaceKey === 'water' || entry.surfaceKey === 'ao') continue;
        if (!(entry.material instanceof THREE.MeshStandardMaterial)) continue;
        const spec = ATLAS_THREE_SURFACES[entry.surfaceKey];
        if (!spec) continue;
        if (styleMode === 'cel') {
          entry.material.roughness = Math.min(1, spec.roughness + 0.08);
          entry.material.normalScale.set(spec.normalScale * 0.35, spec.normalScale * 0.35);
        } else if (styleMode === 'illustrated') {
          entry.material.roughness = Math.min(1, spec.roughness + 0.03);
          entry.material.normalScale.set(spec.normalScale * 0.72, spec.normalScale * 0.72);
        } else {
          entry.material.roughness = spec.roughness;
          entry.material.normalScale.set(spec.normalScale, spec.normalScale);
        }
      }
    }
  }

  /** Propagate animated water shader uniforms to cloned per-group river/water materials. */
  syncWaterUniforms(sourceWater: THREE.ShaderMaterial): void {
    for (const node of this.groups.values()) {
      for (const entry of node.materials) {
        if (entry.surfaceKey !== 'water' || !(entry.material instanceof THREE.ShaderMaterial)) continue;
        const dst = entry.material.uniforms;
        const src = sourceWater.uniforms;
        if (dst.uTime && src.uTime) dst.uTime.value = src.uTime.value;
        if (dst.uDeep && src.uDeep) dst.uDeep.value.copy(src.uDeep.value);
        if (dst.uShallow && src.uShallow) dst.uShallow.value.copy(src.uShallow.value);
        if (dst.uSky && src.uSky) dst.uSky.value.copy(src.uSky.value);
        if (dst.uSunDir && src.uSunDir) dst.uSunDir.value.copy(src.uSunDir.value);
        if (dst.uFogColor && src.uFogColor) dst.uFogColor.value.copy(src.uFogColor.value);
        if (dst.uFocus && src.uFocus) dst.uFocus.value.copy(src.uFocus.value);
        if (dst.uSpan && src.uSpan) dst.uSpan.value = src.uSpan.value;
        if (dst.uTopDown && src.uTopDown) dst.uTopDown.value = src.uTopDown.value;
        if (dst.uWorldHeightTex && src.uWorldHeightTex) dst.uWorldHeightTex.value = src.uWorldHeightTex.value;
        if (dst.uHasWorldHeight && src.uHasWorldHeight) dst.uHasWorldHeight.value = src.uHasWorldHeight.value;
        if (dst.uWorldMin && src.uWorldMin) dst.uWorldMin.value.copy(src.uWorldMin.value);
        if (dst.uWorldExtent && src.uWorldExtent) dst.uWorldExtent.value.copy(src.uWorldExtent.value);
        if (dst.uHeightMin && src.uHeightMin) dst.uHeightMin.value = src.uHeightMin.value;
        if (dst.uHeightMax && src.uHeightMax) dst.uHeightMax.value = src.uHeightMax.value;
        if (dst.uWaterLevel && src.uWaterLevel) dst.uWaterLevel.value = src.uWaterLevel.value;
      }
    }
  }

  private applyOpacityToNode(node: AtlasThreeMapGroupNode): void {
    const op = Math.max(0, Math.min(1, node.currentOpacity));
    const waterOp = Math.max(0, Math.min(1, node.currentWaterOpacity));
    const showOverlay = op > 0.005;
    const showWater = waterOp > 0.005;
    for (const m of node.materials) {
      applyMaterialOpacity(m, m.surfaceKey === 'water' ? waterOp : op);
    }
    for (const mesh of node.overlayMeshes) {
      const exactTier = mesh.userData.exactLodTier as AtlasGeometryLodTier | undefined;
      const minTier = mesh.userData.minLodTier as AtlasGeometryLodTier | undefined;
      const tierVisible = exactTier
        ? this.lodTier === exactTier
        : !minTier || atlasGeometryLodRank(this.lodTier) >= atlasGeometryLodRank(minTier);
      mesh.visible = showOverlay && tierVisible;
    }
    for (const mesh of node.waterMeshes) {
      mesh.visible = showWater;
    }
    node.pivot.visible = showOverlay || showWater;
  }

  setLodTier(lodTier: AtlasGeometryLodTier): void {
    if (this.lodTier === lodTier) return;
    this.lodTier = lodTier;
    for (const node of this.groups.values()) {
      this.applyOpacityToNode(node);
    }
  }

  getGroup(mapId: string): AtlasThreeMapGroupNode | undefined {
    return this.groups.get(mapId);
  }

  getAllPickables(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const g of this.groups.values()) {
      // Keep-coarse / fade-in groups stay visible for context but must not steal raycasts.
      if (!g.pivot.visible || g.exiting || g.currentOpacity < 0.25) continue;
      for (const p of g.pickables) {
        if (p.visible) out.push(p);
      }
    }
    return out;
  }

  getActiveEditorElevationY(focusX?: number, focusZ?: number): number {
    const activeGroup = this.activeEditorMapId ? this.groups.get(this.activeEditorMapId) : undefined;
    if (activeGroup && activeGroup.pivot.position.y > 0.5) {
      return activeGroup.pivot.position.y;
    }
    const terrainSource = this.worldTerrain.getSource();
    if (terrainSource && focusX !== undefined && focusZ !== undefined) {
      return Math.max(terrainSource.waterLevel, this.worldTerrain.sampleElevation(focusX, focusZ));
    }
    return activeGroup ? activeGroup.pivot.position.y : 0;
  }

  getRenderedIds(): string[] {
    // Only ids from pickable groups. Hidden / exiting / keep-coarse groups must not
    // report geometry as "live" — bridge waits and VS-08 key off these ids, matching
    // getAllPickables (opacity < 0.25 excluded so fade-in neighbors cannot false-ready).
    const out = new Set<string>();
    for (const g of this.groups.values()) {
      if (!g.pivot.visible || g.exiting || g.currentOpacity < 0.25) continue;
      for (const id of g.scenePlan.ids) out.add(id);
    }
    return [...out].sort();
  }

  getScatterCount(): number {
    let total = 0;
    for (const g of this.groups.values()) {
      if (!g.pivot.visible || g.exiting) continue;
      for (const b of g.scenePlan.scatterBatches) {
        total += b.matrices.length;
      }
    }
    return total;
  }

  getStats(): AtlasThreeMultiMapStats {
    const terrain = this.worldTerrain.getStats();
    let liveGeometryCount = terrain.liveGeometryCount;
    let ownPerMapTerrainCount = 0;
    const groupOpacities: Record<string, AtlasThreeGroupOpacitySnapshot> = {};
    for (const g of this.groups.values()) {
      liveGeometryCount += g.geometries.length;
      if (g.hasOwnTerrain) ownPerMapTerrainCount += 1;
      groupOpacities[g.mapId] = {
        detailWeight: Math.round(g.detailWeight * 1000) / 1000,
        opacity: Math.round(g.currentOpacity * 1000) / 1000,
        waterOpacity: Math.round(g.currentWaterOpacity * 1000) / 1000,
        depth: g.depth,
        lodState: g.lodState,
        exiting: g.exiting,
      };
    }
    return {
      activeMapIds: [...this.groups.keys()],
      activeEditorMapId: this.activeEditorMapId,
      groupCount: this.groups.size,
      liveGeometryCount,
      clearRootCount: this.clearRootCount,
      incrementalSyncCount: this.incrementalSyncCount,
      ownPerMapTerrainCount,
      terrain,
      groupOpacities,
      authScopeKey: this.authScopeKey,
      scopePurgeCount: this.scopePurgeCount,
      excludedUnlocatedIds: this.excludedUnlocatedIds,
    };
  }

  /** True while any group is still smoothly fading opacity in or out (keeps 60fps during transitions). */
  hasPendingOpacityTransition(): boolean {
    for (const node of this.groups.values()) {
      if (
        node.exiting ||
        Math.abs(node.currentOpacity - node.targetOpacity) > OPACITY_EXIT_EPSILON ||
        Math.abs(node.currentWaterOpacity - node.targetWaterOpacity) > OPACITY_EXIT_EPSILON
      ) {
        return true;
      }
    }
    return false;
  }

  /** Teardown all groups + shared terrain chunks and release 100% of GPU geometries & cloned materials. */
  releaseSceneResources(): void {
    this.worldTerrain.releaseSceneResources();
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
  }

  dispose(): void {
    this.worldTerrain.dispose();
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
  }

  private disposeGroupNode(node: AtlasThreeMapGroupNode): void {
    node.fogOverlayHandle?.dispose();
    node.pivot.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
    });
    this.rootGroup.remove(node.pivot);
    for (const geo of node.geometries) {
      geo.dispose();
    }
    for (const entry of node.materials) {
      if (entry.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(entry.material);
      }
      entry.material.dispose();
    }
    node.geometries.length = 0;
    node.materials.length = 0;
    node.pickables.length = 0;
    node.overlayMeshes.length = 0;
    node.waterMeshes.length = 0;
  }
}
