/**
 * atlas-three-runtime-scene-sync — Multi-map/single-doc scene builds, lighting sync, camera sync & pin projection.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts
 */
import * as THREE from 'three';
import {
  buildAtlasWorldScenePlan,
  resolveAtlasGeometryLodTier,
  resolveAtlasStreamingBudget,
  type AtlasAtmosphereState,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasReferenceImageLayer,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type AtlasWorldScenePlan,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import { sampleTerraConaReliefElevation, type TerraConaMapStyle } from '../../../domains/world/terra-cona';
import { buildAtlasThreeCameraRig, type AtlasThreeCameraView } from './atlas-three-camera';
import { projectAtlasThreePins } from './atlas-three-camera-ops';
import type { AtlasThreeRainSystem } from './atlas-three-atmosphere';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import {
  syncAtlasThreeLightingAndSurfaces,
  type LightingSyncCache,
} from './atlas-three-lighting-sync';
import type { AtlasThreeMultiMapGraph, AtlasThreeWorldMapSource } from './atlas-three-multimap';
import type { AtlasThreeFogOverlayHandle } from './atlas-three-play-objects';
import type { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import {
  buildAtlasThreeScenePlan,
  type AtlasThreeLook,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
} from './atlas-three-scene';
import {
  mountAtlasThreeSingleDocScene,
  type AtlasThreeScatterTierMesh,
  type AtlasThreeSmokePuff,
  type AtlasThreeTorchLight,
} from './atlas-three-single-scene-builder';
import {
  buildCommittedSplineRoadExtrasGroup,
  disposeCommittedSplineRoadExtrasGroup,
} from './atlas-three-road-spline-preview';
import {
  buildCommittedStreetPropsGroup,
  disposeCommittedStreetPropsGroup,
} from './atlas-three-zone-prop-preview';
import { sampleHeightfield } from '../../../domains/world/atlas';
import { sampleTerraConaBaseElevation } from '../../../domains/world/terra-cona';
import type { AtlasThreeTerraConaLayer } from './atlas-three-terra-cona';
import type { AtlasThreeThirdPersonController } from './atlas-three-third-person';
import type {
  AtlasThreeLightingMode,
  AtlasThreeProjectedPin,
  AtlasThreeRuntimeConfig,
  AtlasThreeStyleMode,
} from './atlas-three-runtime-shaders';

export type RuntimeSceneSyncContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly root: THREE.Group;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly thirdPerson: AtlasThreeThirdPersonController;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly lightingCache: LightingSyncCache;
  readonly groundPlane: THREE.Plane;
  readonly tmpHorizon: THREE.Color;
  readonly tmpMist: THREE.Color;
  readonly sceneBg: THREE.Color;
  readonly sceneFog: THREE.FogExp2;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly worldSources: Map<string, AtlasThreeWorldMapSource>;
  readonly focusTargetMapId: string | null;
  readonly doc: UnifiedCanvasDoc | null;
  readonly docRevision: number;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly hideRoofs: boolean;
  readonly hideRoads: boolean;
  readonly activeFloorLevel: number | null;
  readonly isPlayerView: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly styleMode: AtlasThreeStyleMode;
  readonly showGrid: boolean;
  readonly pins: readonly AtlasMapPin[];
  readonly selectedId: string | null;
  readonly selectedTerraConaBuildingId: string | null;
  readonly gizmoVisible: boolean;
  readonly streamingAuthScopeKey: string;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly referenceImageState: AtlasReferenceImageLayer | null;
  readonly referenceImageUrl: string | null;
  readonly view: AtlasThreeCameraView;
  readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  readonly getMaterial: (key: AtlasThreeSurfaceKey, seedOverride?: string) => THREE.Material;
  readonly getWorldCameraState: () => AtlasWorldCameraState;
  readonly computeEffectiveLodSpan: () => { readonly span: number; readonly scale: AtlasMapScale };
  readonly applyLodTierVisibility: () => void;
  readonly applyScaleQualityHints: (forceIndoor?: boolean) => void;
  readonly applyStyleToMaterials: (applyToMultiMap?: boolean) => void;
  readonly applyTerraConaWorldOverride: () => void;
  readonly updateSelectionGizmo: () => void;
  readonly syncActiveCamera: (w: number, h: number) => { readonly rig: ReturnType<typeof buildAtlasThreeCameraRig> };
  zoomAnchor: import('./atlas-three-camera-ops').AtlasThreeZoomAnchor | null;
  renderDirty: boolean;
  readonly clearRoot: () => void;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
  plan: AtlasThreeScenePlan | null;
  worldScenePlan: AtlasWorldScenePlan | null;
  lastReportedEditorMapId: string | null | undefined;
  deepIndoorFocus: boolean;
  needReapplyTerraConaOverride: boolean;
  clearRootCount: number;
  lodTier: AtlasGeometryLodTier;
  scatterInstanceCount: number;
  singleDocMaxElevation: number;
  sceneKey: string;
  lastPinEmitKey: string;
  pickables: THREE.Mesh[];
  scatterTierMeshes: AtlasThreeScatterTierMesh[];
  smokePuffs: AtlasThreeSmokePuff[];
  torchLights: AtlasThreeTorchLight[];
};

export function clearRuntimeRoot(ctx: RuntimeSceneSyncContext): void {
    if (ctx.fogOverlayHandle) {
      ctx.fogOverlayHandle.dispose();
      ctx.fogOverlayHandle = null;
    }
    if (ctx.root.children.length > 0) {
      ctx.clearRootCount += 1;
    }
    const disposeGroupChildren = (group: THREE.Group): void => {
      for (const child of [...group.children]) {
        group.remove(child);
        if (child instanceof THREE.Group) {
          if (child.name === 'atlas3:committed-spline-road-extras') {
            disposeCommittedSplineRoadExtrasGroup(child);
          }
          disposeGroupChildren(child);
          continue;
        }
        if (child instanceof THREE.InstancedMesh) {
          if (child.userData.ownsGeometry) child.geometry.dispose();
          if (child.userData.ownsMaterial) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) m.dispose();
          }
          child.dispose();
          continue;
        }
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (child.userData.ownsMaterial) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) m.dispose();
          }
        }
        if (child instanceof THREE.PointLight) child.dispose();
      }
    };
    disposeGroupChildren(ctx.root);
    ctx.smokePuffs.length = 0;
    ctx.torchLights.length = 0;
    ctx.pickables.length = 0;
    ctx.scatterTierMeshes.length = 0;
    ctx.scatterInstanceCount = 0;
    ctx.plan = null;
  }

function hashSplineRoadsSignature(strokes: readonly import('../../../domains/world/atlas').UnifiedCanvasStroke[]): string {
  let h = 2166136261;
  const mix = (n: number): void => {
    h ^= Math.trunc(n) & 0xffffffff;
    h = Math.imul(h, 16777619) >>> 0;
  };
  const mixStr = (s: string): void => {
    for (let i = 0; i < s.length; i += 1) mix(s.charCodeAt(i));
  };
  for (const s of strokes) {
    mixStr(s.id);
    mix(Math.round(s.width * 100));
    mixStr(s.roadMeta?.verge ?? 'n');
    mix(s.points.length);
    for (const p of s.points) {
      mix(Math.round(p[0] * 100));
      mix(Math.round(p[1] * 100));
    }
    const cps = s.roadMeta?.controlPoints ?? [];
    mix(cps.length);
    for (const cp of cps) {
      mix(Math.round(cp[0] * 100));
      mix(Math.round(cp[1] * 100));
    }
    const bs = s.roadMeta?.bridgeSpans ?? [];
    mix(bs.length);
    for (const b of bs) {
      mix(Math.round(b.startX * 100)); mix(Math.round(b.startZ * 100));
      mix(Math.round(b.midX * 100)); mix(Math.round(b.midZ * 100));
      mix(Math.round(b.endX * 100)); mix(Math.round(b.endZ * 100));
      mix(Math.round(b.spanWu * 100)); mix(Math.round(b.deckY * 100));
    }
  }
  return h.toString(16);
}

export function hasRuntimeSharedWorldTerrain(ctx: {
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly terraConaEnabled: boolean;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly deepIndoorFocus?: boolean;
}): boolean {
  return (
    ctx.worldMaps.length > 0 ||
    (ctx.terraConaEnabled &&
      ctx.mapScale === 'world' &&
      ctx.look === 'outdoor' &&
      !ctx.deepIndoorFocus)
  );
}

function syncRuntimeCommittedSplineRoads(ctx: RuntimeSceneSyncContext, fallbackWaterLevel: number): void {
  const host = ctx.envRig.committedSplineRoadsHost;
  const visible = Boolean(
    ctx.doc &&
      ctx.mapScale !== 'interior' &&
      ctx.doc.layers.roads !== false &&
      !ctx.hideRoads &&
      !ctx.deepIndoorFocus,
  );
  const splineStrokes = visible && ctx.doc ? ctx.doc.strokes.filter((s) => Boolean(s.roadMeta && s.points.length >= 2)) : [];
  const hasSharedTerrain = hasRuntimeSharedWorldTerrain(ctx);
  const terrainRev = hasSharedTerrain ? (ctx.multiMap.worldTerrain.getSource()?.revisionKey ?? '') : '';
  const sig = !visible || splineStrokes.length === 0
    ? 'empty'
    : `${ctx.presetId}|${ctx.activeFloorLevel ?? 'all'}|${terrainRev}|${ctx.doc?.heightfield?.assetRef.version ?? 0}|${hashSplineRoadsSignature(splineStrokes)}`;
  if (host.userData.sig === sig) return;
  for (const child of [...host.children]) {
    host.remove(child);
    if (child instanceof THREE.Group) disposeCommittedSplineRoadExtrasGroup(child);
  }
  host.userData.sig = sig;
  if (sig === 'empty' || !ctx.doc) return;
  const wtSource = hasSharedTerrain ? ctx.multiMap.worldTerrain.getSource() : null;
  const hf = ctx.doc.heightfield && !ctx.doc.heightfield.biomeOnly ? ctx.doc.heightfield : null;
  const isTcWorld = ctx.terraConaEnabled && ctx.mapScale === 'world';
  const roadSampleY = wtSource
    ? (wx: number, wz: number): number => ctx.multiMap.worldTerrain.sampleElevation(wx, wz)
    : isTcWorld
      ? (wx: number, wz: number): number => sampleTerraConaBaseElevation(wx, wz) + (hf?.deltaMode ? sampleHeightfield(hf, wx, wz) : 0)
      : (wx: number, wz: number): number => (hf ? sampleHeightfield(hf, wx, wz) : 0);
  const waterLevel = wtSource ? wtSource.waterLevel : fallbackWaterLevel;
  const roadExtras = buildCommittedSplineRoadExtrasGroup({
    doc: ctx.doc,
    sampleY: roadSampleY,
    presetId: ctx.presetId,
    waterLevel,
    activeFloorLevel: ctx.activeFloorLevel,
    hideRoads: ctx.hideRoads,
  });
  if (roadExtras) host.add(roadExtras);
}

function hashStreetPropsSignature(objects: readonly import('../../../domains/world/atlas').UnifiedCanvasObject[]): string {
  let h = 2166136261;
  const mix = (n: number): void => { h ^= Math.trunc(n) & 0xffffffff; h = Math.imul(h, 16777619) >>> 0; };
  const mixStr = (s: string): void => { for (let i = 0; i < s.length; i += 1) mix(s.charCodeAt(i)); };
  for (const o of objects) {
    mixStr(o.id); mixStr(o.streetPropKind ?? '');
    mix(Math.round(o.x * 100)); mix(Math.round(o.y * 100));
    mix(Math.round((o.angle ?? 0) * 100)); mix(Math.round(o.size * 100));
    mix(Math.round(o.floorLevel ?? 0)); mix(o.secret === true ? 1 : 0);
  }
  return h.toString(16);
}

function syncRuntimeCommittedStreetProps(ctx: RuntimeSceneSyncContext): void {
  const host = ctx.envRig.committedStreetPropsHost;
  const visible = Boolean(ctx.doc && ctx.mapScale !== 'interior' && ctx.doc.layers.objects !== false && !ctx.deepIndoorFocus);
  const propObjs = visible && ctx.doc ? ctx.doc.objects.filter((o) => Boolean(o.streetPropKind) && !(ctx.isPlayerView && o.secret === true)) : [];
  const hasSharedTerrain = hasRuntimeSharedWorldTerrain(ctx);
  const terrainRev = hasSharedTerrain ? (ctx.multiMap.worldTerrain.getSource()?.revisionKey ?? '') : '';
  const isNight = ctx.lightingMode === 'night' || ctx.atmosphereState?.timeOfDay === 'night';
  const sig = !visible || propObjs.length === 0
    ? 'empty'
    : `${ctx.presetId}|${isNight ? 'n' : 'd'}|${ctx.isPlayerView ? 'pl' : 'gm'}|${ctx.terraConaEnabled ? 'tc' : 'no'}|${ctx.mapScale}|${ctx.activeFloorLevel ?? 'all'}|${terrainRev}|${ctx.doc?.heightfield?.assetRef.version ?? 0}|${hashStreetPropsSignature(propObjs)}`;
  if (host.userData.sig === sig) return;
  for (const child of [...host.children]) {
    host.remove(child);
    if (child instanceof THREE.Group) disposeCommittedStreetPropsGroup(child);
  }
  host.userData.sig = sig;
  if (sig === 'empty' || !ctx.doc) return;
  const wtSource = hasSharedTerrain ? ctx.multiMap.worldTerrain.getSource() : null;
  const hf = ctx.doc.heightfield && !ctx.doc.heightfield.biomeOnly ? ctx.doc.heightfield : null;
  const isTcWorld = ctx.terraConaEnabled && ctx.mapScale === 'world';
  const propSampleY = wtSource
    ? (wx: number, wz: number): number => ctx.multiMap.worldTerrain.sampleElevation(wx, wz)
    : isTcWorld
      ? (wx: number, wz: number): number => sampleTerraConaBaseElevation(wx, wz) + (hf?.deltaMode ? sampleHeightfield(hf, wx, wz) : 0)
      : (wx: number, wz: number): number => (hf ? sampleHeightfield(hf, wx, wz) : 0);
  const built = buildCommittedStreetPropsGroup({
    doc: ctx.doc,
    sampleY: propSampleY,
    presetId: ctx.presetId,
    isNight,
    isPlayerView: ctx.isPlayerView,
    activeFloorLevel: ctx.activeFloorLevel,
  });
  if (built) host.add(built);
}

export function ensureRuntimeMultiMapScene(ctx: RuntimeSceneSyncContext, dtSec?: number): void {
    if (ctx.worldMaps.length > 0) {
      // SWS-04 + Phase 1/2 Multi-Map Scene Graph: shared chunked world terrain +
      // smooth `detailWeight` crossfade with ZERO clearRoot() calls during zoom/navigation.
      ctx.root.visible = false;
      ctx.multiMap.rootGroup.visible = true;
      if (ctx.needReapplyTerraConaOverride) {
        ctx.needReapplyTerraConaOverride = false;
        ctx.applyTerraConaWorldOverride();
      }
      const w = Math.max(1, ctx.config.canvas.clientWidth || 1280);
      const h = Math.max(1, ctx.config.canvas.clientHeight || 800);
      const camState = ctx.getWorldCameraState();
      const streamingBudget = resolveAtlasStreamingBudget(ctx.presetId, ctx.worldMaps.length);
      const nextPlan = buildAtlasWorldScenePlan({
        maps: ctx.worldMaps,
        camera: camState,
        viewportPx: { width: w, height: h },
        previousPlan: ctx.worldScenePlan,
        focusTargetMapId: ctx.focusTargetMapId,
        config: {
          maxActiveMaps: streamingBudget.maxActiveMaps,
          sseRefinePx: streamingBudget.sseRefinePx,
          sseCoarsenPx: streamingBudget.sseCoarsenPx,
          sseReplaceParentPx: streamingBudget.sseReplaceParentPx,
        },
      });
      ctx.worldScenePlan = nextPlan;
      if (nextPlan.activeEditorMapId !== ctx.lastReportedEditorMapId) {
        ctx.lastReportedEditorMapId = nextPlan.activeEditorMapId;
        ctx.config.onActiveEditorMapChange?.(nextPlan.activeEditorMapId);
      }
      // Editor look/scale may stay outdoor/world while SWS focuses an indoor child map —
      // derive indoor from the active editor source (Gastraum path).
      const activeSrc = nextPlan.activeEditorMapId
        ? ctx.worldSources.get(nextPlan.activeEditorMapId)
        : undefined;
      const indoorFocus =
        activeSrc?.look === 'indoor' ||
        activeSrc?.mapScale === 'interior' ||
        ctx.look === 'indoor' ||
        ctx.mapScale === 'interior';
      if (ctx.deepIndoorFocus !== indoorFocus) {
        ctx.deepIndoorFocus = indoorFocus;
        ctx.applyScaleQualityHints(indoorFocus);
      } else if (indoorFocus) {
        ctx.deepIndoorFocus = true;
      }
      const lodCtx = ctx.computeEffectiveLodSpan();
      ctx.lodTier = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, ctx.presetId, ctx.lodTier);
      ctx.multiMap.sync({
        scenePlan: nextPlan,
        sources: ctx.worldSources,
        presetId: ctx.presetId,
        hideRoofs: ctx.hideRoofs,
        hideRoads: ctx.hideRoads,
        viewSpan: ctx.view.span,
        camera: camState,
        viewportPx: { width: w, height: h },
        dtSec,
        // Pause Visumaxx chunk rebuilds + hide landmass while fully indoors (FPS).
        suspendWorldTerrain: indoorFocus,
        activeFloorLevel: ctx.activeFloorLevel,
        lodTier: ctx.lodTier,
        isPlayerView: ctx.isPlayerView,
        authScopeKey: ctx.streamingAuthScopeKey,
        streamingBudget,
      });
      ctx.applyStyleToMaterials(true);
      syncRuntimeCommittedSplineRoads(ctx, ctx.multiMap.worldTerrain.getSource()?.waterLevel ?? 0);
      syncRuntimeCommittedStreetProps(ctx);
      ctx.updateSelectionGizmo();
      return;
    }

}

export function ensureRuntimeScene(ctx: RuntimeSceneSyncContext, dtSec?: number): void {
  if (ctx.worldMaps.length > 0) {
    ensureRuntimeMultiMapScene(ctx, dtSec);
    return;
  }
  ctx.root.visible = true;
  const useStandaloneTerraConaTerrain =
    ctx.terraConaEnabled && ctx.mapScale === 'world' && ctx.look === 'outdoor';
  if (useStandaloneTerraConaTerrain) {
    if (ctx.deepIndoorFocus) {
      ctx.deepIndoorFocus = false;
      ctx.applyScaleQualityHints(false);
    }
    ctx.multiMap.rootGroup.visible = true;
    if (ctx.needReapplyTerraConaOverride || !ctx.multiMap.worldTerrain.getSource()) {
      ctx.needReapplyTerraConaOverride = false;
      ctx.applyTerraConaWorldOverride();
    }
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1280);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 800);
    const streamingBudget = resolveAtlasStreamingBudget(ctx.presetId, 1);
    ctx.multiMap.syncStandaloneWorldTerrain({
      camera: ctx.getWorldCameraState(),
      viewportPx: { width: w, height: h },
      authScopeKey: ctx.streamingAuthScopeKey,
      streamingBudget,
      suspendWorldTerrain: false,
    });
  } else {
    ctx.multiMap.rootGroup.visible = false;
    const mmStats = ctx.multiMap.getStats();
    if (
      mmStats.groupCount > 0 ||
      mmStats.terrain.enabled ||
      mmStats.terrain.chunkCount > 0 ||
      mmStats.terrain.cache.cachedCount > 0
    ) {
      ctx.rainSystem.releaseGpuResources();
      ctx.multiMap.releaseSceneResources();
      ctx.needReapplyTerraConaOverride = true;
    }
    if (ctx.deepIndoorFocus) {
      ctx.deepIndoorFocus = false;
      ctx.applyScaleQualityHints(false);
    }
  }
  if (!ctx.doc) return;
  const autoCutaway = ctx.mapScale === 'settlement' && ctx.view.span < 58;
  const effectiveHideRoofs = ctx.hideRoofs || autoCutaway;
  const hasStandaloneSource =
    useStandaloneTerraConaTerrain && Boolean(ctx.multiMap.worldTerrain.getSource());
  const terrainTag = hasStandaloneSource
    ? `tcst:${ctx.multiMap.worldTerrain.getRevisionKey() ?? ''}`
    : useStandaloneTerraConaTerrain
      ? 'tcst-pending'
      : 'local';
  const key = `${ctx.docRevision}|${ctx.presetId}|${effectiveHideRoofs ? 'cut' : 'full'}|f${ctx.activeFloorLevel ?? 'all'}|p${ctx.isPlayerView ? 1 : 0}|${terrainTag}|${ctx.streamingAuthScopeKey}`;
  if (key === ctx.sceneKey && ctx.plan) return;
  ensureRuntimeSingleDocScene(ctx, key, effectiveHideRoofs, hasStandaloneSource);
}

export function ensureRuntimeSingleDocScene(
  ctx: RuntimeSceneSyncContext,
  key: string,
  effectiveHideRoofs: boolean,
  useSharedWorldTerrain = false,
): void {
    ctx.clearRoot();
    const warmWindows = true;
    const sharedSource = useSharedWorldTerrain ? ctx.multiMap.worldTerrain.getSource() : null;
    const plan = buildAtlasThreeScenePlan(ctx.doc, {
      mapScale: ctx.mapScale,
      look: ctx.look,
      span: ctx.view.span,
      presetId: ctx.presetId,
      seed: ctx.seed,
      hideRoofs: effectiveHideRoofs,
      hideRoads: ctx.hideRoads,
      warmWindows,
      activeFloorLevel: ctx.mapScale === 'interior' ? ctx.activeFloorLevel : null,
      isPlayerView: ctx.isPlayerView,
      sharedWorldTerrain: sharedSource
        ? {
            sampleElevationWorld: (wx, wz) => ctx.multiMap.worldTerrain.sampleElevation(wx, wz),
            mapToWorld: (lx, lz) => [lx, lz] as const,
            verticalScale: 1,
            depthLiftY: 0,
            waterLevel: sharedSource.waterLevel,
          }
        : undefined,
    });

    const mounted = mountAtlasThreeSingleDocScene({
      plan,
      root: ctx.root,
      midDetailGroup: ctx.midDetailGroup,
      nearDetailGroup: ctx.nearDetailGroup,
      pickables: ctx.pickables,
      scatterTierMeshes: ctx.scatterTierMeshes,
      smokePuffs: ctx.smokePuffs,
      torchLights: ctx.torchLights,
      getMaterial: (surfaceKey) => ctx.getMaterial(surfaceKey),
      waterMat: ctx.envRig.waterMat,
      aoMat: ctx.envRig.aoMat,
      mistMat: ctx.envRig.mistMat,
      haloMat: ctx.envRig.haloMat,
      presetId: ctx.presetId,
      deepIndoorFocus: ctx.deepIndoorFocus,
      look: ctx.look,
      lightingMode: ctx.lightingMode,
      isPlayerView: ctx.isPlayerView,
    });
    ctx.lodTier = resolveAtlasGeometryLodTier(ctx.view.span, ctx.mapScale, ctx.presetId, ctx.lodTier);
    ctx.scatterInstanceCount += mounted.scatterInstanceCount;
    syncRuntimeCommittedSplineRoads(ctx, plan.waterLevel);
    syncRuntimeCommittedStreetProps(ctx);
    ctx.applyLodTierVisibility();
    ctx.plan = plan;
    ctx.fogOverlayHandle = mounted.fogOverlayHandle;
    ctx.sceneKey = key;
    ctx.applyStyleToMaterials();
    ctx.updateSelectionGizmo();
  }

export function syncRuntimeActiveCamera(
  ctx: RuntimeSceneSyncContext,w: number, h: number): {
    readonly rig: ReturnType<typeof buildAtlasThreeCameraRig>;
  } {
    const aspect = w / Math.max(1, h);
    const hasSharedTerrain = hasRuntimeSharedWorldTerrain(ctx);
    const sampledY =
      hasSharedTerrain ? ctx.multiMap.getActiveEditorElevationY(ctx.view.x, ctx.view.z) : 0;
    if (ctx.thirdPerson.isActive()) {
      const tpCam =
        ctx.camera instanceof THREE.PerspectiveCamera
          ? ctx.camera
          : new THREE.PerspectiveCamera();
      tpCam.fov = 52;
      tpCam.aspect = aspect;
      tpCam.near = 0.2;
      tpCam.far = 4200;
      ctx.camera = tpCam;
      const sampleTpY = (x: number, z: number) =>
        hasSharedTerrain && ctx.multiMap.worldTerrain.getSource()
          ? ctx.multiMap.getActiveEditorElevationY(x, z)
          : sampleTerraConaReliefElevation(x, z);
      ctx.thirdPerson.applyChaseCamera(
        tpCam,
        sampleTpY,
        ctx.terraCona?.getActiveCityCollisionData().obstacleObbs ?? [],
      );
      tpCam.updateProjectionMatrix();
      tpCam.updateMatrixWorld(true);
      const tpState = ctx.thirdPerson.getState()!;
      ctx.groundPlane.constant = -tpState.y;
      return {
        rig: {
          eye: [tpCam.position.x, tpCam.position.y, tpCam.position.z],
          at: [tpState.x, tpState.y + 1.0, tpState.z],
          up: [0, 1, 0],
          distance: tpState.cameraDist,
          near: 0.2,
          far: 4200,
          perspective: true,
          fovYDeg: 52,
          halfHeight: 14,
          halfWidth: 14 * aspect,
        },
      };
    }
    const activeY =
      ctx.zoomAnchor && Number.isFinite(ctx.view.y) ? ctx.view.y! : sampledY;
    ctx.groundPlane.constant = -activeY;
    const rig = buildAtlasThreeCameraRig({ ...ctx.view, y: activeY }, aspect);
    if (rig.perspective) {
      const cam =
        ctx.camera instanceof THREE.PerspectiveCamera
          ? ctx.camera
          : new THREE.PerspectiveCamera();
      cam.fov = rig.fovYDeg;
      cam.aspect = aspect;
      cam.near = rig.near;
      cam.far = rig.far;
      ctx.camera = cam;
    } else {
      const cam =
        ctx.camera instanceof THREE.OrthographicCamera
          ? ctx.camera
          : new THREE.OrthographicCamera();
      cam.left = -rig.halfWidth;
      cam.right = rig.halfWidth;
      cam.top = rig.halfHeight;
      cam.bottom = -rig.halfHeight;
      cam.near = rig.near;
      cam.far = rig.far;
      ctx.camera = cam;
    }
    ctx.camera.position.set(rig.eye[0], rig.eye[1], rig.eye[2]);
    ctx.camera.up.set(rig.up[0], rig.up[1], rig.up[2]);
    ctx.camera.lookAt(rig.at[0], rig.at[1], rig.at[2]);
    ctx.camera.updateProjectionMatrix();
    ctx.camera.updateMatrixWorld(true);
    return { rig };
  }

export function syncRuntimeCameraAndLighting(
  ctx: RuntimeSceneSyncContext,w: number, h: number, elapsedSec: number): void {
    const { rig } = ctx.syncActiveCamera(w, h);
    const lodCtx = ctx.computeEffectiveLodSpan();
    const nextLod = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, ctx.presetId, ctx.lodTier);
    if (nextLod !== ctx.lodTier) {
      ctx.lodTier = nextLod;
      ctx.applyLodTierVisibility();
      ctx.renderDirty = true;
    }
    const indoor = ctx.deepIndoorFocus || ctx.look === 'indoor' || ctx.mapScale === 'interior';
    const { rainDirty } = syncAtlasThreeLightingAndSurfaces({
      w,
      h,
      elapsedSec,
      rigAt: rig.at,
      rigEye: rig.eye,
      rigDistance: rig.distance,
      view: ctx.view,
      hasWorldMaps: hasRuntimeSharedWorldTerrain(ctx),
      doc: ctx.doc,
      singleDocMaxElevation: ctx.singleDocMaxElevation,
      multiMap: ctx.multiMap,
      plan: ctx.plan,
      indoor,
      look: ctx.look,
      mapScale: ctx.mapScale,
      showGrid: ctx.showGrid,
      lightingMode: ctx.lightingMode,
      styleMode: ctx.styleMode,
      presetId: ctx.presetId,
      seed: ctx.seed,
      atmosphereState: ctx.atmosphereState,
      referenceImageState: ctx.referenceImageState,
      referenceImageUrl: ctx.referenceImageUrl,
      isPlayerView: ctx.isPlayerView,
      terraConaEnabled: ctx.terraConaEnabled,
      terraConaMapStyle: ctx.terraConaMapStyle,
      scene: ctx.scene,
      renderer: ctx.renderer,
      sceneBg: ctx.sceneBg,
      sceneFog: ctx.sceneFog,
      tmpHorizon: ctx.tmpHorizon,
      tmpMist: ctx.tmpMist,
      skyDome: ctx.envRig.skyDome,
      skyMat: ctx.envRig.skyMat,
      infiniteOcean: ctx.envRig.infiniteOcean,
      infiniteMeadow: ctx.envRig.infiniteMeadow,
      meadowMat: ctx.envRig.meadowMat,
      gridMesh: ctx.envRig.gridMesh,
      gridMat: ctx.envRig.gridMat,
      waterMat: ctx.envRig.waterMat,
      hemi: ctx.hemi,
      sun: ctx.sun,
      fill: ctx.fill,
      rainSystem: ctx.rainSystem,
      referenceImageLayer: ctx.referenceImageLayer,
      smokePuffs: ctx.smokePuffs,
      torchLights: ctx.torchLights,
      cache: ctx.lightingCache,
    });
    if (rainDirty) ctx.renderDirty = true;
  }

export function emitRuntimeProjectedPins(
  ctx: RuntimeSceneSyncContext,w: number, h: number): void {
    if (!ctx.onProjectedPins) return;
    if (ctx.pins.length === 0) {
      if (ctx.lastPinEmitKey !== '') {
        ctx.lastPinEmitKey = '';
        ctx.onProjectedPins([]);
      }
      return;
    }
    const { projected, key } = projectAtlasThreePins({
      pins: ctx.pins,
      w,
      h,
      camera: ctx.camera,
      viewSpan: ctx.view.span,
      isWorldMode: hasRuntimeSharedWorldTerrain(ctx),
      multiMap: ctx.multiMap,
    });
    if (key !== ctx.lastPinEmitKey) {
      ctx.lastPinEmitKey = key;
      ctx.onProjectedPins(projected);
    }
  }
