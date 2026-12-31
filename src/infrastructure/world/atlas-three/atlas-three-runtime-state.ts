/**
 * atlas-three-runtime-state — Scene state mutation, quality/style hints, Terra Cona overrides, auth scope & materials.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts
 */
import * as THREE from 'three';
import {
  atlasGeometryLodRank,
  buildAtlasStreamingAuthScopeKey,
  resolveAtlasStreamingBudget,
  type AtlasAtmosphereState,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasHeightfield,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasWorldSceneMapInput,
  type AtlasWorldScenePlan,
  type AtlasWorldTerrainBounds,
  type TerraConaBuildingEditsState,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import { buildTerraConaWorldHeightfieldSource } from '../../../domains/world/terra-cona';
import type { AtlasThreeRainSystem } from './atlas-three-atmosphere';
import type { AtlasThreeCameraView } from './atlas-three-camera';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import { applyAtlasThreeStyleToMaterialKit } from './atlas-three-lighting-sync';
import type { AtlasThreeMaterialKit } from './atlas-three-material-kit';
import type { AtlasThreeMultiMapGraph, AtlasThreeWorldMapSource } from './atlas-three-multimap';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { ATLAS_THREE_SURFACES, type AtlasThreeLook, type AtlasThreeSurfaceKey } from './atlas-three-scene';
import type { AtlasThreeScatterTierMesh } from './atlas-three-single-scene-builder';
import type { AtlasThreeTerraConaLayer } from './atlas-three-terra-cona';
import {
  SURFACE_SPEC_BY_KEY,
  type AtlasThreeLightingMode,
  type AtlasThreeStyleMode,
} from './atlas-three-runtime-shaders';

export type RuntimeStateSceneInput = {
  readonly doc: UnifiedCanvasDoc;
  mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly seed: string;
  readonly hideRoofs: boolean;
  readonly hideRoads?: boolean;
  readonly activeFloorLevel?: number | null;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphere?: AtlasAtmosphereState | null;
  readonly styleMode: AtlasThreeStyleMode;
  readonly showGrid: boolean;
  readonly pins: readonly AtlasMapPin[];
  readonly selectedId: string | null;
  readonly gizmoVisible: boolean;
  readonly isPlayerView?: boolean;
  readonly worldId?: string;
  readonly ownerId?: string | null;
  readonly sagaPublicId?: string | null;
  readonly docRevision?: number;
};

export type RuntimeStateContext = {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly sun: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly lightingCache: import('./atlas-three-lighting-sync').LightingSyncCache;
  singleDocMaxElevation: number;
  readonly materialKit: AtlasThreeMaterialKit;
  readonly interiorPbrCache: AtlasThreePbrMapCache;
  readonly interiorPbrMaterials: Map<AtlasThreeSurfaceKey, THREE.MeshStandardMaterial>;
  worldSources: Map<string, AtlasThreeWorldMapSource>;
  readonly scatterTierMeshes: AtlasThreeScatterTierMesh[];
  readonly presetId: AtlasGraphicsPresetId;
  readonly disposed: boolean;
  readonly setActiveGizmoAxis: (axis: 'x' | 'z' | null) => void;
  readonly clearRoot: () => void;
  selectedTerraConaBuildingId: string | null;
  readonly view: AtlasThreeCameraView;
  mapScale: AtlasMapScale;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  terraConaMapStyle: import('../../../domains/world/terra-cona').TerraConaMapStyle;
  readonly updateStreamingAuthScopeKey: () => void;
  readonly applyScaleQualityHints: (forceIndoor?: boolean) => void;
  readonly applyStyleToMaterials: (applyToMultiMap?: boolean) => void;
  readonly applyTerraConaWorldOverride: () => void;
  readonly ensureTerraConaLayer: () => void;
  readonly ensureScene: (dtSec?: number) => void;
  readonly setWorldCameraState: (
    next: import('../../../domains/world/atlas').AtlasWorldCameraState,
    animate?: boolean,
    opts?: { readonly preserveMinSpan?: boolean },
  ) => void;
  readonly updateSelectionGizmo: () => void;
  doc: UnifiedCanvasDoc | null;
  docRevision: number;
  deepIndoorFocus: boolean;
  look: AtlasThreeLook;
  seed: string;
  hideRoofs: boolean;
  hideRoads: boolean;
  activeFloorLevel: number | null;
  lightingMode: AtlasThreeLightingMode;
  atmosphereState: AtlasAtmosphereState | null;
  styleMode: AtlasThreeStyleMode;
  showGrid: boolean;
  pins: readonly AtlasMapPin[];
  selectedId: string | null;
  gizmoVisible: boolean;
  isPlayerView: boolean;
  worldId: string;
  ownerId: string | null;
  sagaPublicId: string | null;
  streamingAuthScopeKey: string;
  lastAppliedStyleMode: AtlasThreeStyleMode | null;
  lastAppliedStyleLook: AtlasThreeLook | null;
  lastAppliedMaterialCount: number;
  lastAppliedMaterialMutationVersion: number;
  lastAppliedMultiMapGroupCount: number;
  lastPinEmitKey: string;
  renderDirty: boolean;
  worldMaps: readonly AtlasWorldSceneMapInput[];
  worldMapsTopologySig: string;
  worldScenePlan: AtlasWorldScenePlan | null;
  focusTargetMapId: string | null;
  lastReportedEditorMapId: string | null | undefined;
  sceneKey: string;
  lodTier: AtlasGeometryLodTier;
  terraConaEnabled: boolean;
  terraConaBuildingEdits: TerraConaBuildingEditsState | null;
  terraConaSettlementCapital: string | null;
  terraConaSyncAt: number;
  needReapplyTerraConaOverride: boolean;
};

export function applyRuntimeScaleQualityHints(
  ctx: RuntimeStateContext,forceIndoor = false): void {
    const indoor =
      forceIndoor ||
      ctx.deepIndoorFocus ||
      ctx.look === 'indoor' ||
      ctx.mapScale === 'interior';
    const presetId = ctx.presetId;
    const maxDpr = indoor
      ? presetId === 'high'
        ? 1.5
        : presetId === 'balanced'
          ? 1.25
          : 1
      : presetId === 'high'
        ? 2
        : presetId === 'balanced'
          ? 1.5
          : 1;
    const targetDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (targetDpr !== ctx.renderer.getPixelRatio()) {
      ctx.renderer.setPixelRatio(targetDpr);
    }
  }

export function applyRuntimeSceneState(
  ctx: RuntimeStateContext,input: {
    readonly doc: UnifiedCanvasDoc;
    readonly mapScale: AtlasMapScale;
    readonly look: AtlasThreeLook;
    readonly seed: string;
    readonly hideRoofs: boolean;
    /** Explore/play (Hand tool): hide path/border wire ribbons. */
    readonly hideRoads?: boolean;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly atmosphere?: AtlasAtmosphereState | null;
    readonly styleMode?: AtlasThreeStyleMode;
    readonly showGrid?: boolean;
    readonly pins: readonly AtlasMapPin[];
    readonly selectedId: string | null;
    readonly gizmoVisible: boolean;
    readonly activeFloorLevel?: number | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (ctx.disposed) return;
    const docChanged = ctx.doc !== input.doc;
    const scaleChanged = ctx.mapScale !== input.mapScale;
    const lookChanged = ctx.look !== input.look;
    const seedChanged = ctx.seed !== input.seed;
    const roofChanged = ctx.hideRoofs !== input.hideRoofs;
    const nextHideRoads = Boolean(input.hideRoads);
    const roadsChanged = ctx.hideRoads !== nextHideRoads;
    const nextFloorLevel = input.activeFloorLevel === undefined ? ctx.activeFloorLevel : input.activeFloorLevel;
    const floorChanged = ctx.activeFloorLevel !== nextFloorLevel;
    const nextLightingMode: AtlasThreeLightingMode = input.atmosphere?.timeOfDay ?? input.doc.atmosphere?.timeOfDay ?? input.lightingMode;
    const lightChanged = ctx.lightingMode !== nextLightingMode;
    const nextStyle = input.styleMode ?? ctx.styleMode;
    const styleChanged = ctx.styleMode !== nextStyle;
    const nextPlayerView =
      input.isPlayerView !== undefined ? Boolean(input.isPlayerView) : ctx.isPlayerView;
    const playerViewChanged = ctx.isPlayerView !== nextPlayerView;
    const prevHf = ctx.doc?.heightfield;
    ctx.doc = input.doc;
    const hf = input.doc?.heightfield;
    if (hf !== prevHf) {
      let maxElev = 0;
      if (hf && !hf.biomeOnly) {
        for (const hv of hf.heights) {
          if (Number.isFinite(hv) && hv > maxElev) maxElev = hv;
        }
      }
      ctx.singleDocMaxElevation = maxElev;
    }
    ctx.mapScale = input.mapScale;
    ctx.look = input.look;
    ctx.seed = input.seed;
    ctx.hideRoofs = input.hideRoofs;
    ctx.hideRoads = nextHideRoads;
    ctx.activeFloorLevel = nextFloorLevel;
    ctx.lightingMode = nextLightingMode;
    ctx.atmosphereState = input.atmosphere ?? input.doc.atmosphere ?? null;
    ctx.lightingCache.lastAtmosphereKey = '';
    ctx.styleMode = nextStyle;
    ctx.isPlayerView = nextPlayerView;
    ctx.materialKit.setSeed(input.seed);
    ctx.updateStreamingAuthScopeKey();
    ctx.showGrid = Boolean(input.showGrid);
    ctx.envRig.gridMesh.visible = ctx.showGrid;
    ctx.pins = input.pins;
    ctx.selectedId = input.selectedId;
    ctx.gizmoVisible = input.gizmoVisible;
    if (scaleChanged || lookChanged) {
      ctx.applyScaleQualityHints();
    }
    if (scaleChanged || hf !== prevHf) {
      ctx.applyTerraConaWorldOverride();
    }
    if (styleChanged) {
      ctx.applyStyleToMaterials();
    }
    ctx.renderDirty = true;
    if (
      docChanged ||
      scaleChanged ||
      lookChanged ||
      seedChanged ||
      roofChanged ||
      roadsChanged ||
      floorChanged ||
      lightChanged ||
      playerViewChanged
    ) {
      ctx.docRevision += 1;
      ctx.sceneKey = '';
    }
    ctx.updateSelectionGizmo();
  }

export function applyRuntimeStyleToMaterials(
  ctx: RuntimeStateContext,applyToMultiMap = false): void {
    const matCount = ctx.materialKit.getLiveMaterialCount();
    const mutationVersion = ctx.materialKit.getMutationVersion();
    const multiMapGroups = applyToMultiMap ? ctx.multiMap.getGroupCount() : 0;
    if (
      ctx.lastAppliedStyleMode === ctx.styleMode &&
      ctx.lastAppliedStyleLook === ctx.look &&
      ctx.lastAppliedMaterialCount === matCount &&
      ctx.lastAppliedMaterialMutationVersion === mutationVersion &&
      ctx.lastAppliedMultiMapGroupCount === multiMapGroups
    ) {
      return;
    }
    ctx.lastAppliedStyleMode = ctx.styleMode;
    ctx.lastAppliedStyleLook = ctx.look;
    ctx.lastAppliedMaterialCount = matCount;
    ctx.lastAppliedMaterialMutationVersion = mutationVersion;
    ctx.lastAppliedMultiMapGroupCount = multiMapGroups;
    applyAtlasThreeStyleToMaterialKit({
      materialKit: ctx.materialKit,
      surfaceSpecByKey: SURFACE_SPEC_BY_KEY,
      styleMode: ctx.styleMode,
      applyToMultiMap,
      multiMap: ctx.multiMap,
    });
  }

export function applyRuntimeTerraConaWorldOverride(ctx: RuntimeStateContext): void {
    if (ctx.disposed) return;
    const worldOverride =
      ctx.terraConaEnabled &&
      ctx.mapScale === 'world' &&
      ctx.look === 'outdoor';
    const userHf = worldOverride ? (ctx.doc?.heightfield ?? null) : null;
    ctx.multiMap.setTerraConaHeightfieldOverride(
      worldOverride ? buildTerraConaWorldHeightfieldSource(userHf) : null,
      userHf,
    );
    ctx.multiMap.worldTerrain.setTerraConaEnabled(worldOverride, () => {
      ctx.renderDirty = true;
    });
    if (worldOverride) {
      ctx.multiMap.worldTerrain.setTerraConaMapStyle(ctx.terraConaMapStyle);
    }
  }

export function applyRuntimeLiveTerrainSculpt(
  ctx: RuntimeStateContext,
  nextHf: AtlasHeightfield,
  dirtyBounds: AtlasWorldTerrainBounds,
): number {
  if (ctx.disposed) return 0;
  const worldOverride =
    ctx.terraConaEnabled && ctx.mapScale === 'world' && ctx.look === 'outdoor';
  let liveSource = worldOverride ? buildTerraConaWorldHeightfieldSource(nextHf) : null;
  if (!liveSource) {
    const existing = ctx.multiMap.worldTerrain.getSource();
    if (!existing) return 0;
    liveSource = {
      ...existing,
      rootHeightfield: nextHf,
      revisionKey: `${existing.revisionKey}:live`,
    };
  }
  const updated = ctx.multiMap.applyLiveTerrainSculptInPlace(liveSource, dirtyBounds);
  if (updated > 0) ctx.renderDirty = true;
  return updated;
}

export function applyRuntimeTerraConaPresentation(
  ctx: RuntimeStateContext,input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    if (ctx.disposed) return;
    ctx.terraConaEnabled = Boolean(input.enabled);
    ctx.terraConaSettlementCapital = input.settlementCapital ?? null;
    if (input.buildingEdits !== undefined) {
      ctx.terraConaBuildingEdits = input.buildingEdits;
      ctx.terraConaSyncAt = 0;
    }
    ctx.applyTerraConaWorldOverride();
    if (ctx.terraConaEnabled) ctx.ensureTerraConaLayer();
    else {
      ctx.selectedTerraConaBuildingId = null;
      ctx.setActiveGizmoAxis(null);
      ctx.updateSelectionGizmo();
    }
    ctx.renderDirty = true;
  }

export function applyRuntimeWorldSceneGraph(
  ctx: RuntimeStateContext,input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    if (ctx.disposed) return;
    const nextTopologySig = input.maps
      .map((m) => {
        const a = m.parentAnchor;
        const aKey = a
          ? `${a.parentMapId}:${a.centerX},${a.centerY},${a.extentX},${a.extentY},${a.rotationRad}`
          : 'root';
        return `${m.id}:${m.status ?? ''}:${aKey}`;
      })
      .join('|');
    ctx.worldMaps = input.maps;
    ctx.worldSources = new Map(input.sources.map((s) => [s.mapId, s] as const));
    ctx.renderDirty = true;
    // Leaving the world graph (standalone map) must clear indoor SWS latch so outdoor
    // ocean/meadow + quality profile restore without remounting the runtime.
    if (input.maps.length === 0 && ctx.deepIndoorFocus) {
      ctx.deepIndoorFocus = false;
      ctx.applyScaleQualityHints(false);
    }
    if (nextTopologySig !== ctx.worldMapsTopologySig) {
      ctx.worldMapsTopologySig = nextTopologySig;
      ctx.worldScenePlan = null;
      ctx.lastReportedEditorMapId = undefined;
    }
  }

export function updateRuntimeStreamingAuthScopeKey(ctx: RuntimeStateContext): void {
    const nextKey = buildAtlasStreamingAuthScopeKey({
      worldId: ctx.worldId,
      isPlayerView: ctx.isPlayerView,
      sagaPublicId: ctx.sagaPublicId,
    });
    const materialPurged = ctx.materialKit.setAuthScope({
      worldId: ctx.worldId,
      ownerId: ctx.ownerId,
      visibility: ctx.isPlayerView ? 'player' : 'gm',
      sagaPublicId: ctx.sagaPublicId,
    });
    if (nextKey === ctx.streamingAuthScopeKey && !materialPurged) return;
    ctx.streamingAuthScopeKey = nextKey;
    ctx.multiMap.setAuthScope(nextKey, materialPurged);
    // Defer re-applying the Terra Cona override until setSceneState / ensureRuntimeScene
    // supplies the fresh doc for the new auth scope (prevents cross-world heightfield bleed).
    ctx.needReapplyTerraConaOverride = true;
    ctx.lastAppliedStyleMode = null;
    ctx.sceneKey = '';
    ctx.clearRoot();
    ctx.renderDirty = true;
  }

  /** Enforce AuthZ isolation across world/role/saga switches (#1301/#1319). */
export function applyRuntimeStreamingAuthScope(
  ctx: RuntimeStateContext,
  input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (ctx.disposed) return;
    if (input.worldId !== undefined) {
      ctx.worldId = input.worldId.trim() || 'default';
    }
    if (input.ownerId !== undefined) {
      ctx.ownerId = input.ownerId;
    }
    if (input.sagaPublicId !== undefined) {
      ctx.sagaPublicId = input.sagaPublicId;
    }
    if (input.isPlayerView !== undefined) {
      ctx.isPlayerView = input.isPlayerView;
    }
    ctx.updateStreamingAuthScopeKey();
  }

export function resolveRuntimeMaterial(
  ctx: RuntimeStateContext,
    key: AtlasThreeSurfaceKey,
    seedOverride?: string,
  ): THREE.MeshStandardMaterial {
    if (ctx.presetId !== 'lite') {
      const cc0Kind =
        key === 'floor-wood'
          ? 'wood'
          : key === 'floor-stone' ||
              key === 'floor-cobble' ||
              key === 'floor-dungeon-moss' ||
              key === 'floor-dungeon-basalt' ||
              key === 'floor-dungeon-frost'
            ? 'cobble'
            : null;
      if (cc0Kind) {
        const cached = ctx.interiorPbrMaterials.get(key);
        if (cached) return cached;
        const maps = ctx.interiorPbrCache.loadSet(cc0Kind, () => {
          ctx.renderDirty = true;
        });
        if (maps) {
          const spec = ATLAS_THREE_SURFACES[key];
          const mat = new THREE.MeshStandardMaterial({
            map: maps.diff,
            normalMap: maps.nor,
            roughnessMap: maps.rough,
            normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
            color: key === 'floor-wood' ? '#d8b48c' : spec.color,
            roughness: spec.roughness,
            metalness: 0.0,
          });
          ctx.interiorPbrMaterials.set(key, mat);
          return mat;
        }
      }
    }
    return ctx.materialKit.getSurfaceMaterial(key, ATLAS_THREE_SURFACES[key], {
      seed: seedOverride ?? ctx.seed,
    });
  }

export function computeRuntimeEffectiveLodSpan(ctx: RuntimeStateContext): { readonly span: number; readonly scale: AtlasMapScale } {
    if (ctx.worldMaps.length > 0 && ctx.worldScenePlan?.activeEditorMapId) {
      const activeId = ctx.worldScenePlan.activeEditorMapId;
      const activeSrc = ctx.worldSources.get(activeId);
      const activeEntry = ctx.worldScenePlan.entries.find((e) => e.mapId === activeId);
      if (activeSrc) {
        const scaleX = activeEntry?.worldTransform.scaleX;
        if (typeof scaleX === 'number' && Number.isFinite(scaleX) && scaleX > 1e-4) {
          return { span: Math.max(24, ctx.view.span / scaleX), scale: activeSrc.mapScale };
        }
        const b = activeSrc.bounds;
        const extent = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) : 1000;
        const localSpan =
          extent > 0 && extent < 999 ? ctx.view.span * (1000 / extent) : ctx.view.span;
        return { span: localSpan, scale: activeSrc.mapScale };
      }
    }
    return { span: ctx.view.span, scale: ctx.mapScale };
  }

export function applyRuntimeLodTierVisibility(ctx: RuntimeStateContext): void {
    const rank = atlasGeometryLodRank(ctx.lodTier);
    const showMid = rank >= 1;
    const showNear = rank >= 2;
    ctx.midDetailGroup.visible = showMid;
    ctx.nearDetailGroup.visible = showNear;
    for (const child of ctx.midDetailGroup.children) child.visible = showMid;
    for (const child of ctx.nearDetailGroup.children) child.visible = showNear;
    for (const item of ctx.scatterTierMeshes) {
      item.mesh.visible = item.exactLodTier
        ? ctx.lodTier === item.exactLodTier
        : rank >= atlasGeometryLodRank(item.minLodTier);
    }
    if (ctx.worldMaps.length > 0) {
      ctx.multiMap.setLodTier(ctx.lodTier);
    }
  }
