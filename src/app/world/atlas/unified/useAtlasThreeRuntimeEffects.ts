/**
 * useAtlasThreeRuntimeEffects — Three.js runtime synchronization effects
 * extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/useAtlasThreeRuntimeEffects.ts
 */
import { useEffect, type MutableRefObject } from 'react';
import {
  switchWorldCameraProjection,
  type AtlasAtmosphereState,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasWorldCameraState,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { TerraConaMapStyle } from '../../../../domains/world/terra-cona';
import {
  autoAtlasThreePitchForSpan,
  type AtlasThreeCameraMode,
  type AtlasThreeRuntime,
  type AtlasThreeStyleMode,
  type TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
type AtlasThreeWorldSceneGraph = Parameters<AtlasThreeRuntime['setWorldSceneGraph']>[0];
import {
  defaultSpanForScale,
  type AtlasThreeToolId,
} from './atlasThreeWorkstationTypes';

export function useAtlasThreeRuntimeEffects(deps: {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly graphicsPresetId: 'high' | 'balanced' | 'lite' | undefined;
  readonly worldSceneGraph: AtlasThreeWorldSceneGraph | null;
  readonly restoreWorldFocus: {
    readonly camera: AtlasWorldCameraState;
    readonly focusedMapId: string | null;
    readonly focusedPlaceId: string | null;
  } | null;
  readonly restoreWorldFocusRef: MutableRefObject<{
    readonly camera: AtlasWorldCameraState;
    readonly focusedMapId: string | null;
    readonly focusedPlaceId: string | null;
  } | null>;
  readonly onRestoreWorldFocusConsumedRef: MutableRefObject<(() => void) | undefined>;
  readonly isChildDocumentEditModeRef: MutableRefObject<boolean>;
  readonly worldSceneGraphActiveRef: MutableRefObject<boolean>;
  readonly forcedTopDown: boolean;
  readonly prevTopDownRef: MutableRefObject<boolean>;
  readonly pendingArrivalDirRef: MutableRefObject<'in' | 'out' | null>;
  readonly setCameraMode: (mode: AtlasThreeCameraMode) => void;
  readonly setSelectedId: (id: string | null) => void;
  readonly worldId: string;
  readonly resolvedOwnerId: string | null;
  readonly sagaPublicId: string | null;
  readonly isPlayerView: boolean;
  readonly doc: UnifiedCanvasDoc;
  readonly mapScale: AtlasMapScale;
  readonly look: 'outdoor' | 'indoor';
  readonly mapKey: string;
  readonly hideRoofs: boolean;
  readonly activeFloorLevel: number | null;
  readonly activeTool: AtlasThreeToolId;
  readonly canEdit: boolean;
  readonly effectiveAtmosphere: AtlasAtmosphereState;
  readonly styleMode: AtlasThreeStyleMode;
  readonly showGrid: boolean;
  readonly mapPins: readonly AtlasMapPin[] | null | undefined;
  readonly selectedId: string | null;
  readonly terraConaEnabled: boolean;
  readonly terraConaSettlementCapital: string | null;
  readonly terraConaMapStyleRef: MutableRefObject<TerraConaMapStyle>;
  readonly selectedTerraConaBuilding: TerraConaBuildingPickHit | null;
  readonly referenceImageUrl: string | null;
  readonly navRestoreView: {
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode?: string | null;
    readonly forceRestore?: boolean;
  } | null;
  readonly sharedWorldCamera: AtlasWorldCameraState | null;
}) {
  const { runtimeRef } = deps;

  useEffect(() => {
    runtimeRef.current?.applyQualityProfile(deps.graphicsPresetId);
  }, [deps.graphicsPresetId, runtimeRef]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (deps.worldSceneGraph && deps.worldSceneGraph.maps.length > 0) {
      rt.setWorldSceneGraph(deps.worldSceneGraph);
      const savedRestore = deps.restoreWorldFocusRef.current;
      if (savedRestore && !deps.isChildDocumentEditModeRef.current) {
        deps.setCameraMode(savedRestore.camera.projection);
        rt.setFocusTargetMapId(savedRestore.focusedMapId);
        rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
        deps.onRestoreWorldFocusConsumedRef.current?.();
      }
    } else {
      rt.setWorldSceneGraph({ maps: [], sources: [] });
    }
  }, [deps.worldSceneGraph, deps.restoreWorldFocus, runtimeRef]);

  useEffect(() => {
    if (deps.prevTopDownRef.current === deps.forcedTopDown) return;
    deps.prevTopDownRef.current = deps.forcedTopDown;
    const rt = runtimeRef.current;
    if (!rt) return;
    const nextMode: AtlasThreeCameraMode = deps.forcedTopDown ? 'ortho-topdown' : 'diorama-oblique';
    const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), nextMode, {
      pitchRad: deps.forcedTopDown
        ? Math.PI / 2
        : autoAtlasThreePitchForSpan('diorama-oblique', rt.getTargetView().span),
    });
    deps.setCameraMode(nextMode);
    rt.setWorldCameraState(nextCam, true);
  }, [deps.forcedTopDown, runtimeRef]);

  useEffect(() => {
    runtimeRef.current?.setStreamingAuthScope({
      worldId: deps.worldId,
      ownerId: deps.resolvedOwnerId,
      sagaPublicId: deps.sagaPublicId,
      isPlayerView: deps.isPlayerView,
    });
    runtimeRef.current?.setSceneState({
      doc: deps.doc,
      mapScale: deps.mapScale,
      look: deps.look,
      seed: deps.mapKey,
      hideRoofs: deps.hideRoofs,
      activeFloorLevel: deps.activeFloorLevel,
      hideRoads: deps.activeTool === 'hand' || !deps.canEdit,
      lightingMode: deps.effectiveAtmosphere.timeOfDay,
      atmosphere: deps.effectiveAtmosphere,
      styleMode: deps.styleMode,
      showGrid: deps.showGrid,
      pins: deps.mapPins,
      selectedId: deps.selectedId,
      isPlayerView: deps.isPlayerView,
      gizmoVisible:
        deps.canEdit &&
        !deps.isPlayerView &&
        ((Boolean(deps.selectedId) &&
          (deps.activeTool === 'select' ||
            deps.activeTool === 'move' ||
            deps.activeTool === 'rotate' ||
            deps.activeTool === 'scale')) ||
          (!deps.selectedId &&
            deps.terraConaEnabled &&
            Boolean(deps.selectedTerraConaBuilding) &&
            (deps.activeTool === 'select' || deps.activeTool === 'move'))),
    });
    runtimeRef.current?.setTerraConaPresentation({
      enabled: deps.terraConaEnabled,
      settlementCapital: deps.terraConaSettlementCapital,
      buildingEdits: deps.doc.terraConaEdits ?? null,
    });
    if (deps.terraConaEnabled) {
      runtimeRef.current?.setTerraConaMapStyle(deps.terraConaMapStyleRef.current);
    }
    runtimeRef.current?.setReferenceImagePresentation({
      layer: deps.doc.referenceImage,
      resolvedUrl: deps.referenceImageUrl ?? null,
    });
  }, [
    deps.doc,
    deps.mapScale,
    deps.look,
    deps.mapKey,
    deps.hideRoofs,
    deps.activeFloorLevel,
    deps.effectiveAtmosphere,
    deps.styleMode,
    deps.showGrid,
    deps.mapPins,
    deps.selectedId,
    deps.isPlayerView,
    deps.referenceImageUrl,
    deps.worldId,
    deps.resolvedOwnerId,
    deps.sagaPublicId,
    deps.canEdit,
    deps.activeTool,
    deps.terraConaEnabled,
    deps.terraConaSettlementCapital,
    deps.selectedTerraConaBuilding,
    runtimeRef,
  ]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    deps.setSelectedId(null);
    const arrivalDir = deps.pendingArrivalDirRef.current;
    deps.pendingArrivalDirRef.current = null;

    const savedRestore = deps.restoreWorldFocusRef.current;
    if (savedRestore && !deps.isChildDocumentEditModeRef.current) {
      deps.setCameraMode(savedRestore.camera.projection);
      rt.setFocusTargetMapId(savedRestore.focusedMapId);
      rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
      if (deps.worldSceneGraphActiveRef.current) {
        deps.onRestoreWorldFocusConsumedRef.current?.();
      }
      return;
    }

    if (deps.forcedTopDown) {
      deps.setCameraMode('ortho-topdown');
      rt.setView({ mode: 'ortho-topdown', pitchRad: Math.PI / 2 }, false);
      rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
      return;
    }

    const navRestoreView = deps.navRestoreView;
    const isDefaultUnseenNavView =
      navRestoreView !== null &&
      navRestoreView.centerX === 500 &&
      navRestoreView.centerY === 500 &&
      navRestoreView.span === 530 &&
      navRestoreView.mode === 'ortho-topdown';
    if (
      (!deps.isChildDocumentEditModeRef.current || navRestoreView?.forceRestore === true) &&
      navRestoreView &&
      !isDefaultUnseenNavView &&
      Number.isFinite(navRestoreView.centerX) &&
      Number.isFinite(navRestoreView.centerY) &&
      navRestoreView.span >= 0.08 &&
      navRestoreView.span <= 3600 &&
      !arrivalDir &&
      deps.mapScale !== 'interior'
    ) {
      const targetMode: AtlasThreeCameraMode =
        navRestoreView.mode === 'perspective'
          ? 'perspective'
          : navRestoreView.mode === 'ortho-topdown'
            ? 'ortho-topdown'
            : 'diorama-oblique';
      deps.setCameraMode(targetMode);
      const clampedSpan =
        navRestoreView.forceRestore === true
          ? Math.max(0.08, Math.min(navRestoreView.span, 3600))
          : Math.min(navRestoreView.span, defaultSpanForScale(deps.mapScale) * 1.35);
      rt.setView(
        {
          mode: targetMode,
          x: navRestoreView.centerX,
          z: navRestoreView.centerY,
          span: clampedSpan,
          yawRad: deps.sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
          pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
        },
        false,
      );
      return;
    }

    deps.setCameraMode('diorama-oblique');
    rt.setView({ mode: 'diorama-oblique' }, false);
    rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
  }, [deps.mapKey, deps.mapScale]);

  useEffect(() => {
    const rt = runtimeRef.current;
    const navRestoreView = deps.navRestoreView;
    if (!rt || !navRestoreView || navRestoreView.forceRestore !== true || deps.mapScale === 'interior') {
      return;
    }
    if (
      !Number.isFinite(navRestoreView.centerX) ||
      !Number.isFinite(navRestoreView.centerY) ||
      !Number.isFinite(navRestoreView.span) ||
      navRestoreView.span < 0.08 ||
      navRestoreView.span >= 1200
    ) {
      return;
    }
    const targetMode: AtlasThreeCameraMode =
      navRestoreView.mode === 'perspective'
        ? 'perspective'
        : navRestoreView.mode === 'ortho-topdown'
          ? 'ortho-topdown'
          : 'diorama-oblique';
    const clampedSpan = Math.max(0.08, Math.min(navRestoreView.span, 1200));
    deps.setCameraMode(targetMode);
    rt.setView(
      {
        mode: targetMode,
        x: navRestoreView.centerX,
        z: navRestoreView.centerY,
        span: clampedSpan,
        yawRad: deps.sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
        pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
      },
      false,
    );
  }, [deps.navRestoreView, deps.mapScale, deps.sharedWorldCamera?.yawRad, runtimeRef]);
}
