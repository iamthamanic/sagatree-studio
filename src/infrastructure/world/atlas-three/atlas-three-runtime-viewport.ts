/**
 * atlas-three-runtime-viewport — Camera panning, orbiting, zoom, framing, projection & placement preview.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts
 */
import * as THREE from 'three';
import { TERRA_CONA_WORLD_CENTER, sampleTerraConaReliefElevation } from '../../../domains/world/terra-cona';
import type { AtlasMapScale, AtlasWorldSceneMapInput } from '../../../domains/world/atlas';
import {
  autoAtlasThreePitchForSpan,
  clampAtlasThreePitch,
  type AtlasThreeCameraMode,
  type AtlasThreeCameraView,
} from './atlas-three-camera';
import {
  pickAtlasThreeWorldPointAtScreen,
  solveAtlasThreeZoomByFactor,
  type AtlasThreeZoomAnchor,
} from './atlas-three-camera-ops';
import type { AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import type { AtlasThreeMultiMapGraph } from './atlas-three-multimap';
import { hasRuntimeSharedWorldTerrain } from './atlas-three-runtime-scene-sync';
import type { AtlasThreeScenePlan } from './atlas-three-scene';
import type { AtlasThreeRuntimeConfig } from './atlas-three-runtime-shaders';
import type { AtlasThreeTerrainBrushSpec } from './atlas-three-terrain-brush';
import type { AtlasThreeRoadSplinePreviewSpec } from './atlas-three-road-spline-preview';
import type { AtlasThreeZonePropPreviewSpec } from './atlas-three-zone-prop-preview';

export type RuntimeFlight = {
  readonly from: AtlasThreeCameraView;
  readonly to: AtlasThreeCameraView;
  readonly startMs: number;
  readonly durationMs: number;
};

export type RuntimeViewportContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly scene: THREE.Scene;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly raycaster: THREE.Raycaster;
  readonly groundPlane: THREE.Plane;
  readonly editPlane: THREE.Plane;
  readonly editPlaneNormal: THREE.Vector3;
  readonly scratchProjVec: THREE.Vector3;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly mapScale: AtlasMapScale;
  readonly look?: 'outdoor' | 'indoor';
  readonly deepIndoorFocus?: boolean;
  readonly terraConaEnabled: boolean;
  readonly plan: AtlasThreeScenePlan | null;
  readonly disposed: boolean;
  readonly contextLost: boolean;
  focusTargetMapId: string | null;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly getActivePickables: () => THREE.Object3D[];
  readonly ensureScene: (dtSec?: number) => void;
  readonly syncActiveCamera: (w: number, h: number) => { readonly rig: ReturnType<typeof import('./atlas-three-camera').buildAtlasThreeCameraRig> };
  readonly setView: (
    next: Partial<AtlasThreeCameraView>,
    animate?: boolean,
    opts?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number },
  ) => void;
  readonly pickWorldPointAtScreen: (
    px: number,
    py: number,
  ) => { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly zoomByFactorAtScreen: (factor: number, px: number, py: number) => AtlasThreeCameraView;
  view: AtlasThreeCameraView;
  targetView: AtlasThreeCameraView;
  zoomAnchor: AtlasThreeZoomAnchor | null;
  flight: RuntimeFlight | null;
  manualPitchOverride: boolean;
  renderDirty: boolean;
};

function hasSharedTerrainForViewport(ctx: Pick<
  RuntimeViewportContext,
  'worldMaps' | 'terraConaEnabled' | 'mapScale' | 'look' | 'deepIndoorFocus'
>): boolean {
  return hasRuntimeSharedWorldTerrain({
    worldMaps: ctx.worldMaps,
    terraConaEnabled: ctx.terraConaEnabled,
    mapScale: ctx.mapScale,
    look: ctx.look ?? 'outdoor',
    deepIndoorFocus: ctx.deepIndoorFocus,
  });
}

export function projectRuntimeWorldPoints(
  ctx: RuntimeViewportContext,
    points: readonly { readonly id: string; readonly x: number; readonly z: number }[],
  ): Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> {
    if (ctx.disposed) return [];
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const pad = 48;
    const out: Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> = [];
    ctx.camera.updateMatrixWorld();
    const v = ctx.scratchProjVec;
    const isWorld = ctx.mapScale === 'world' && hasSharedTerrainForViewport(ctx);
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
      const rawElev = isWorld
        ? ctx.multiMap.worldTerrain.sampleElevation(pt.x, pt.z)
        : ctx.mapScale === 'world'
          ? sampleTerraConaReliefElevation(pt.x, pt.z)
          : 0;
      const y = Number.isFinite(rawElev) ? Math.max(0.6, rawElev + 1.2) : 1.0;
      v.set(pt.x, y, pt.z).project(ctx.camera);
      const left = ((v.x + 1) * 0.5) * w;
      const top = ((1 - v.y) * 0.5) * h;
      const visible =
        v.z >= -1 && v.z <= 1 && left >= -pad && left <= w + pad && top >= -pad && top <= h + pad;
      out.push({ id: pt.id, left, top, visible });
    }
    return out;
  }

export function panRuntimeByScreenDelta(
  ctx: RuntimeViewportContext,deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaPxX) || !Number.isFinite(deltaPxY)) {
      return { ...ctx.targetView };
    }
    ctx.flight = null;
    ctx.zoomAnchor = null;
    ctx.focusTargetMapId = null;
    const h = Math.max(1, ctx.config.canvas.clientHeight || 800);
    const worldPerPx = (ctx.targetView.span * 2) / h;
    const dx = deltaPxX * worldPerPx;
    const dy = deltaPxY * worldPerPx;
    const cos = Math.cos(ctx.targetView.yawRad);
    const sin = Math.sin(ctx.targetView.yawRad);
    ctx.targetView = {
      ...ctx.targetView,
      x: ctx.targetView.x + (dx * cos + dy * sin),
      z: ctx.targetView.z + (-dx * sin + dy * cos),
    };
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }


export function orbitRuntimeByDelta(
  ctx: RuntimeViewportContext,deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaYawRad) || !Number.isFinite(deltaPitchRad)) {
      return { ...ctx.targetView };
    }
    ctx.flight = null;
    ctx.zoomAnchor = null;
    const nextMode: AtlasThreeCameraMode =
      ctx.targetView.mode === 'ortho-topdown' ? 'diorama-oblique' : ctx.targetView.mode;
    ctx.manualPitchOverride = true;
    ctx.targetView = {
      ...ctx.targetView,
      mode: nextMode,
      yawRad: ctx.targetView.yawRad + deltaYawRad,
      pitchRad: clampAtlasThreePitch(nextMode, ctx.targetView.pitchRad + deltaPitchRad, ctx.targetView.span),
    };
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }

export function applyRuntimeView(
  ctx: RuntimeViewportContext,
    next: Partial<AtlasThreeCameraView>,
    animate = false,
    opts?: {
      readonly manualPitch?: boolean;
      readonly preserveMinSpan?: boolean;
      readonly durationMs?: number;
    },
  ): void {
    ctx.zoomAnchor = null;
    const targetMode: AtlasThreeCameraMode = next.mode ?? ctx.targetView.mode;
    const hasSharedTerrain = hasSharedTerrainForViewport(ctx);
    const minSpan = hasSharedTerrain || opts?.preserveMinSpan ? 0.08 : 6;
    const maxSpan = hasSharedTerrain ? 3600 : 2400;
    const rawSpan =
      next.span !== undefined && Number.isFinite(next.span) ? next.span : ctx.targetView.span;
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, rawSpan));
    if (opts?.manualPitch) {
      ctx.manualPitchOverride = true;
    } else if (next.mode) {
      ctx.manualPitchOverride = false;
    }
    const pitch =
      next.pitchRad !== undefined && Number.isFinite(next.pitchRad)
        ? clampAtlasThreePitch(targetMode, next.pitchRad, nextSpan)
        : next.mode || !ctx.manualPitchOverride
          ? autoAtlasThreePitchForSpan(targetMode, nextSpan)
          : ctx.targetView.pitchRad;
    const target: AtlasThreeCameraView = {
      mode: targetMode,
      x: next.x !== undefined && Number.isFinite(next.x) ? next.x : ctx.targetView.x,
      z: next.z !== undefined && Number.isFinite(next.z) ? next.z : ctx.targetView.z,
      y:
        next.y !== undefined && Number.isFinite(next.y)
          ? next.y
          : ctx.targetView.y,
      span: nextSpan,
      yawRad:
        next.yawRad !== undefined && Number.isFinite(next.yawRad)
          ? next.yawRad
          : ctx.targetView.yawRad,
      pitchRad: pitch,
    };
      if (animate) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      ctx.targetView = target;
      const durationMs = Math.max(120, Math.min(600, opts?.durationMs ?? 420));
      ctx.flight = reduced
        ? null
        : { from: { ...ctx.view }, to: target, startMs: performance.now(), durationMs };
      if (!ctx.flight) {
        ctx.view = target;
        ctx.syncActiveCamera(
          Math.max(1, ctx.config.canvas.clientWidth || 1),
          Math.max(1, ctx.config.canvas.clientHeight || 1),
        );
        ctx.onCameraChange?.(ctx.view);
      }
    } else {
      ctx.flight = null;
      ctx.targetView = target;
      ctx.view = target;
      ctx.syncActiveCamera(
        Math.max(1, ctx.config.canvas.clientWidth || 1),
        Math.max(1, ctx.config.canvas.clientHeight || 1),
      );
      ctx.onCameraChange?.(ctx.view);
    }
    ctx.renderDirty = true;
  }

  export function pickRuntimeWorldPointAtScreen(
  ctx: RuntimeViewportContext,
    px: number,
    py: number,
  ): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly hitKind: 'surface' | 'terrain' | 'plane';
  } | null {
    const hasSharedTerrain = hasSharedTerrainForViewport(ctx);
    return pickAtlasThreeWorldPointAtScreen({
      px,
      py,
      clientWidth: ctx.config.canvas.clientWidth,
      clientHeight: ctx.config.canvas.clientHeight,
      raycaster: ctx.raycaster,
      camera: ctx.camera,
      groundPlane: ctx.groundPlane,
      hasWorldMaps: ctx.worldMaps.length > 0,
      hasSharedTerrain,
      multiMap: ctx.multiMap,
      activePickables: ctx.getActivePickables(),
    });
  }

export function zoomRuntimeByFactorAtScreen(
  ctx: RuntimeViewportContext,factor: number, px: number, py: number): AtlasThreeCameraView {
    ctx.flight = null;
    const hasSharedTerrain = hasSharedTerrainForViewport(ctx);
    const { nextTargetView, nextZoomAnchor } = solveAtlasThreeZoomByFactor({
      factor,
      px,
      py,
      clientWidth: ctx.config.canvas.clientWidth,
      clientHeight: ctx.config.canvas.clientHeight,
      targetView: ctx.targetView,
      currentZoomAnchor: ctx.zoomAnchor,
      hasWorldMaps: hasSharedTerrain,
      terraConaEnabled: ctx.terraConaEnabled,
      mapScale: ctx.mapScale,
      manualPitchOverride: ctx.manualPitchOverride,
      pickWorldPoint: (x, y) => ctx.pickWorldPointAtScreen(x, y),
      sampleFocusElevation:
        hasSharedTerrain
          ? (wx, wz) => ctx.multiMap.getActiveEditorElevationY(wx, wz)
          : undefined,
    });
    ctx.targetView = nextTargetView;
    ctx.zoomAnchor = nextZoomAnchor;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      ctx.view = { ...ctx.targetView };
      ctx.zoomAnchor = null;
      ctx.onCameraChange?.(ctx.view);
    }
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }

export function frameRuntimeContentBounds(
  ctx: RuntimeViewportContext,opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    ctx.ensureScene();
    const bounds =
      ctx.terraConaEnabled && ctx.mapScale === 'world'
        ? { centerX: TERRA_CONA_WORLD_CENTER, centerZ: TERRA_CONA_WORLD_CENTER, fitSpan: 868 }
        : (ctx.plan?.contentBounds ?? {
            centerX: ctx.mapScale === 'settlement' ? 370 : 500,
            centerZ: ctx.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              ctx.mapScale === 'world' ? 430 : ctx.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = ctx.targetView.mode;
    const targetSpan = bounds.fitSpan;
    // SWS-05 (E2): preserve current yaw orientation across mode/map framing.
    const targetYaw = ctx.targetView.yawRad;
    const targetPitch = autoAtlasThreePitchForSpan(mode, targetSpan);
    ctx.manualPitchOverride = false;

    if (opts?.animateFrom) {
      const startSpan =
        opts.animateFrom === 'in'
          ? Math.min(3600, targetSpan * 1.48)
          : Math.max(48, targetSpan * 0.68);
      ctx.view = {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: startSpan,
        yawRad: targetYaw,
        pitchRad: autoAtlasThreePitchForSpan(mode, startSpan),
      };
      ctx.targetView = { ...ctx.view };
      ctx.setView(
        {
          mode,
          x: bounds.centerX,
          z: bounds.centerZ,
          span: targetSpan,
          yawRad: targetYaw,
          pitchRad: targetPitch,
        },
        true,
      );
      return;
    }

    ctx.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: targetSpan,
        yawRad: targetYaw,
        pitchRad: targetPitch,
      },
      false,
    );
  }

export function resetRuntimeCamera(
  ctx: RuntimeViewportContext,): void {
    ctx.ensureScene();
    const bounds =
      ctx.terraConaEnabled && ctx.mapScale === 'world'
        ? { centerX: TERRA_CONA_WORLD_CENTER, centerZ: TERRA_CONA_WORLD_CENTER, fitSpan: 868 }
        : (ctx.plan?.contentBounds ?? {
            centerX: ctx.mapScale === 'settlement' ? 370 : 500,
            centerZ: ctx.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              ctx.mapScale === 'world' ? 430 : ctx.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = ctx.targetView.mode;
    ctx.manualPitchOverride = false;
    ctx.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: bounds.fitSpan,
        yawRad: mode === 'ortho-topdown' ? 0 : 0.42,
        pitchRad: autoAtlasThreePitchForSpan(mode, bounds.fitSpan),
      },
      true,
    );
  }


export function setRuntimePlacementPreview(
  ctx: RuntimeViewportContext,
    preview: {
      readonly x: number;
      readonly z: number;
      readonly y?: number;
      readonly radius: number;
      readonly angleDeg: number;
      readonly widthScale?: number;
      readonly width?: number;
      readonly depth?: number;
    } | null,
  ): void {
    if (!preview || !Number.isFinite(preview.x) || !Number.isFinite(preview.z)) {
      if (ctx.envRig.placementGhostGroup.visible) {
        ctx.envRig.placementGhostGroup.visible = false;
        ctx.renderDirty = true;
      }
      return;
    }
    const r = Math.max(4, preview.radius);
    const wScale = Math.max(0.4, Math.min(2.5, preview.widthScale ?? 1));
    const width =
      typeof preview.width === 'number' && Number.isFinite(preview.width) && preview.width > 0
        ? preview.width
        : r * 1.4 * wScale;
    const depth =
      typeof preview.depth === 'number' && Number.isFinite(preview.depth) && preview.depth > 0
        ? preview.depth
        : r * 1.4;
    const hasSharedTerrain = hasSharedTerrainForViewport(ctx);
    const groundY =
      typeof preview.y === 'number' && Number.isFinite(preview.y)
        ? preview.y
        : hasSharedTerrain
          ? ctx.multiMap.getActiveEditorElevationY(preview.x, preview.z)
          : 0;
    ctx.envRig.placementGhostGroup.position.set(preview.x, groundY + 0.35, preview.z);
    ctx.envRig.placementGhostGroup.rotation.set(0, (preview.angleDeg * Math.PI) / 180, 0);
    ctx.envRig.placementGhostRing.scale.set(width * 0.62, 1, depth * 0.62);
    ctx.envRig.placementGhostFootprint.scale.set(width, 1, depth);
    const arrowScale = Math.max(6, Math.min(28, Math.min(width, depth) * 0.45));
    ctx.envRig.placementGhostArrow.scale.set(arrowScale, arrowScale, arrowScale);
    ctx.envRig.placementGhostArrow.position.set(0, 0.28, depth * 0.5 + arrowScale * 0.45 + 2);
    ctx.envRig.placementGhostGroup.visible = true;
    ctx.renderDirty = true;
  }

export function screenToRuntimeGround(
  ctx: RuntimeViewportContext,px: number, py: number, elevationY?: number): { readonly x: number; readonly z: number } | null {
    const w = ctx.config.canvas.clientWidth || 1;
    const h = ctx.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    ctx.raycaster.setFromCamera(ndc, ctx.camera);
    const out = new THREE.Vector3();
    const plane =
      typeof elevationY === 'number' && Number.isFinite(elevationY)
        ? ctx.editPlane.set(ctx.editPlaneNormal, -elevationY)
        : ctx.groundPlane;
    if (!ctx.raycaster.ray.intersectPlane(plane, out)) return null;
    return { x: out.x, z: out.z };
  }

export function projectRuntimeWorldPointToScreen(
  ctx: RuntimeViewportContext,
    x: number,
    z: number,
    y?: number,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } {
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const hasSharedTerrain = hasSharedTerrainForViewport(ctx);
    const pyWorld = y ?? (hasSharedTerrain ? ctx.multiMap.getActiveEditorElevationY(x, z) : 0);
    const v = new THREE.Vector3(x, pyWorld, z).project(ctx.camera);
    const px = ((v.x + 1) * 0.5) * w;
    const py = ((1 - v.y) * 0.5) * h;
    return {
      px: Math.round(px * 100) / 100,
      py: Math.round(py * 100) / 100,
      visible: v.z >= -1 && v.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h,
    };
  }

export function setRuntimeTerrainBrushPreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeTerrainBrushSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.terrainBrush.group.visible) {
      ctx.envRig.terrainBrush.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (hasSharedTerrainForViewport(ctx)) {
        return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      }
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.terrainBrush.update(spec, sampleY);
  ctx.renderDirty = true;
}

export function setRuntimeRoadSplinePreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeRoadSplinePreviewSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.roadSplinePreview.group.visible) {
      ctx.envRig.roadSplinePreview.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (hasSharedTerrainForViewport(ctx)) {
        return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      }
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.roadSplinePreview.update(spec, sampleY);
  ctx.renderDirty = true;
}

export function setRuntimeZonePropPreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeZonePropPreviewSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.zonePropPreview.group.visible) {
      ctx.envRig.zonePropPreview.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (hasSharedTerrainForViewport(ctx)) {
        return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      }
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.zonePropPreview.update(spec, sampleY);
  ctx.renderDirty = true;
}
