/**
 * useAtlasThreePointerHandlers — pointer down/move/up/cancel callbacks
 * extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/useAtlasThreePointerHandlers.ts
 */
import {
  useCallback,
  useEffect,
  useRef,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type {
  AtlasBiomeBrushId,
  AtlasMapScale,
  AtlasTerrainBiomeId,
  AtlasTerrainSculptMode,
  AtlasTokenKind,
  AtlasWorldFocusIntent,
  SpatialBounds2D,
  SpatialEditIntent,
  UnifiedCanvasDoc,
  WorldOperationPlan,
} from '../../../../domains/world/atlas';
import type {
  AtlasThreeCameraMode,
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeToolId, DragSession } from './atlasThreeWorkstationTypes';
import { runAtlasThreePointerDown } from './atlasThreePointerDown';
import {
  runAtlasThreePointerCancel,
  runAtlasThreePointerMove,
  runAtlasThreePointerUp,
} from './atlasThreePointerMoveUp';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';
import {
  cancelHeightSculptDrag,
  showLiveTerrainBrush,
  stopContinuousHeightSculpt,
} from './atlasThreeInteractiveTools';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export type AtlasThreeToolStateSnapshot = {
  readonly snapEnabledRef: MutableRefObject<boolean>;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly sculptRadius: number;
  readonly sculptStrength: number;
  readonly showContourLines: boolean;
  readonly setSculptCursorBadge: (badge: AtlasSculptCursorBadgeState | null) => void;
  readonly flattenPlateauRatio: number;
  readonly biomeMode: 'mask' | 'stroke';
  readonly biomeMaskId: AtlasTerrainBiomeId;
  readonly biomeMaskRadius: number;
  readonly biomeMaskStrength: number;
  readonly biomeId: AtlasBiomeBrushId;
  readonly biomeWidth: number;
  readonly conformRoadOnPaint: boolean;
  readonly selectedPrefabId: string;
  readonly prefabVariantId: string;
  readonly prefabSeed: number;
  readonly prefabAngleDeg: number;
  readonly stampSize: number;
  readonly tokenLabel: string;
  readonly tokenKind: AtlasTokenKind;
  readonly tokenRadius: number;
  readonly tokenRefId: string;
  readonly tokenSecret: boolean;
  readonly fogRevealRadius: number;
};

export function useAtlasThreePointerHandlers(deps: {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEdit: boolean;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly activeTool: AtlasThreeToolId;
  readonly activeToolRef: MutableRefObject<AtlasThreeToolId>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly terraConaEnabledRef: MutableRefObject<boolean>;
  readonly mapScaleRef: MutableRefObject<AtlasMapScale>;
  readonly activeFloorLevelRef: MutableRefObject<number | null>;
  readonly hoveredBuildingIdRef: MutableRefObject<string | null>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly terraConaClickDownRef: MutableRefObject<{
    px: number;
    py: number;
    pointerId: number;
  } | null>;
  readonly placingAssetIdRef: MutableRefObject<string | null>;
  readonly movingBuildingIdRef: MutableRefObject<string | null>;
  readonly worldSceneGraphActiveRef: MutableRefObject<boolean>;
  readonly spatialContainmentRef: MutableRefObject<AtlasSpatialContainmentAdapter | null>;
  readonly dispatchSpatialIntentRef: MutableRefObject<
    (intent: SpatialEditIntent) => {
      readonly ok: boolean;
      readonly prompted: boolean;
      readonly reasonDe?: string;
      readonly plan?: WorldOperationPlan;
    }
  >;
  readonly focusSeqRef: MutableRefObject<number>;
  readonly focusIntentRef: MutableRefObject<AtlasWorldFocusIntent | null>;
  readonly onCommitDocRef: MutableRefObject<
    ((doc: UnifiedCanvasDoc, recordHistory: boolean) => void) | undefined
  >;
  readonly onBeginEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly onCommitEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly handlePlaceCustomTerraConaBuildingRef: MutableRefObject<
    (assetId: string, worldX: number, worldZ: number) => void
  >;
  readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
    Parameters<typeof runAtlasThreePointerUp>[1]['handleUpdateTerraConaBuildingRef']['current']
  >;
  readonly openToolsForBuildingInspectorRef: MutableRefObject<() => void>;
  readonly userSelectionSeqRef: MutableRefObject<number>;
  readonly findSpatialEntityForFeature: Parameters<
    typeof runAtlasThreePointerDown
  >[1]['findSpatialEntityForFeature'];
  readonly updateDragBreachIndicator: (
    entityId: string | null | undefined,
    nextBounds: SpatialBounds2D | null,
  ) => void;
  readonly sanitizeTerraConaHitForView: Parameters<
    typeof runAtlasThreePointerUp
  >[1]['sanitizeTerraConaHitForView'];
  readonly setSelectedId: (id: string | null) => void;
  readonly setMovingBuildingId: (id: string | null) => void;
  readonly selectedId: string | null;
  readonly setHudCoords: (s: string) => void;
  readonly setHoveredTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly setSelectedTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly setFocusIntent: (intent: AtlasWorldFocusIntent | null) => void;
  readonly setCameraMode: (mode: AtlasThreeCameraMode) => void;
  readonly cameraMode: AtlasThreeCameraMode;
  readonly setDragBoundaryBreach: (
    breach: { readonly entityLabelDe: string; readonly carrierLabelDe: string } | null,
  ) => void;
  readonly ts: AtlasThreeToolStateSnapshot;
}) {
  const { ts } = deps;
  const lastSculptHoverRef = useRef<{ x: number; z: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const rt = deps.runtimeRef.current;
    if (!rt) return;
    const heightActive = deps.activeTool === 'height' && deps.canEdit && !deps.isPlayerViewRef.current;
    rt.setTerrainContourLines(heightActive && ts.showContourLines);
    if (!heightActive) {
      const activeDrag = deps.dragRef.current;
      if (activeDrag?.kind === 'height') {
        cancelHeightSculptDrag({ drag: activeDrag, rt, docRef: deps.docRef, onCancelEditBatchRef: deps.onCancelEditBatchRef, setSculptCursorBadge: ts.setSculptCursorBadge });
        deps.dragRef.current = null;
      } else {
        rt.setTerrainBrushPreview(null);
        ts.setSculptCursorBadge(null);
      }
      lastSculptHoverRef.current = null;
      return;
    }
    const hover = lastSculptHoverRef.current;
    if (hover) {
      showLiveTerrainBrush({
        rt,
        isTerraConaWorld: deps.terraConaEnabledRef.current && deps.mapScaleRef.current === 'world',
        docRef: deps.docRef,
        x: hover.x,
        z: hover.z,
        radius: ts.sculptRadius,
        strength: ts.sculptStrength,
        mode: ts.sculptMode,
        active: deps.dragRef.current?.kind === 'height',
      });
    }
  }, [deps.activeTool, deps.canEdit, ts.sculptMode, ts.sculptRadius, ts.sculptStrength, ts.showContourLines, ts.setSculptCursorBadge]);

  useEffect(() => {
    return () => {
      const activeDrag = deps.dragRef.current;
      if (activeDrag?.kind === 'height') {
        cancelHeightSculptDrag({ drag: activeDrag, rt: deps.runtimeRef.current, docRef: deps.docRef, onCancelEditBatchRef: deps.onCancelEditBatchRef, setSculptCursorBadge: ts.setSculptCursorBadge });
        deps.dragRef.current = null;
      } else {
        stopContinuousHeightSculpt(activeDrag);
        deps.runtimeRef.current?.setTerrainBrushPreview(null);
      }
      deps.runtimeRef.current?.setTerrainContourLines(false);
    };
  }, []);

  const handlePointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerDown(ev, {
        runtimeRef: deps.runtimeRef,
        canvasRef: deps.canvasRef,
        dragRef: deps.dragRef,
        docRef: deps.docRef,
        canEdit: deps.canEdit,
        canEditRef: deps.canEditRef,
        activeTool: deps.activeTool,
        isPlayerViewRef: deps.isPlayerViewRef,
        terraConaEnabledRef: deps.terraConaEnabledRef,
        mapScaleRef: deps.mapScaleRef,
        activeFloorLevelRef: deps.activeFloorLevelRef,
        snapEnabledRef: ts.snapEnabledRef,
        selectedTerraConaBuildingRef: deps.selectedTerraConaBuildingRef,
        placingAssetIdRef: deps.placingAssetIdRef,
        movingBuildingIdRef: deps.movingBuildingIdRef,
        terraConaClickDownRef: deps.terraConaClickDownRef,
        lastSculptHoverRef,
        onBeginEditBatchRef: deps.onBeginEditBatchRef,
        onCancelEditBatchRef: deps.onCancelEditBatchRef,
        onCommitDocRef: deps.onCommitDocRef,
        setHudCoords: deps.setHudCoords,
        setSculptCursorBadge: ts.setSculptCursorBadge,
        findSpatialEntityForFeature: deps.findSpatialEntityForFeature,
        setSelectedId: deps.setSelectedId,
        setMovingBuildingId: deps.setMovingBuildingId,
        selectedId: deps.selectedId,
        sculptMode: ts.sculptMode,
        sculptRadius: ts.sculptRadius,
        sculptStrength: ts.sculptStrength,
        flattenPlateauRatio: ts.flattenPlateauRatio,
        biomeMode: ts.biomeMode,
        biomeMaskId: ts.biomeMaskId,
        biomeMaskRadius: ts.biomeMaskRadius,
        biomeMaskStrength: ts.biomeMaskStrength,
        biomeId: ts.biomeId,
        biomeWidth: ts.biomeWidth,
        selectedPrefabId: ts.selectedPrefabId,
        prefabVariantId: ts.prefabVariantId,
        prefabSeed: ts.prefabSeed,
        prefabAngleDeg: ts.prefabAngleDeg,
        stampSize: ts.stampSize,
        tokenLabel: ts.tokenLabel,
        tokenKind: ts.tokenKind,
        tokenRadius: ts.tokenRadius,
        tokenRefId: ts.tokenRefId,
        tokenSecret: ts.tokenSecret,
        fogRevealRadius: ts.fogRevealRadius,
      }),
    [
      deps.activeTool, deps.canEdit, deps.selectedId, deps.findSpatialEntityForFeature,
      ts.biomeId, ts.biomeMaskId, ts.biomeMaskRadius, ts.biomeMaskStrength, ts.biomeMode,
      ts.biomeWidth, ts.flattenPlateauRatio, ts.fogRevealRadius, ts.prefabAngleDeg,
      ts.prefabSeed, ts.prefabVariantId, ts.sculptMode, ts.sculptRadius, ts.sculptStrength,
      ts.selectedPrefabId, ts.stampSize, ts.tokenKind, ts.tokenLabel, ts.tokenRadius,
      ts.tokenRefId, ts.tokenSecret, deps.setHudCoords, ts.setSculptCursorBadge,
    ],
  );

  const handlePointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerMove(ev, {
        runtimeRef: deps.runtimeRef,
        canvasRef: deps.canvasRef,
        dragRef: deps.dragRef,
        docRef: deps.docRef,
        canEdit: deps.canEdit,
        canEditRef: deps.canEditRef,
        activeTool: deps.activeTool,
        activeToolRef: deps.activeToolRef,
        isPlayerViewRef: deps.isPlayerViewRef,
        terraConaEnabledRef: deps.terraConaEnabledRef,
        mapScaleRef: deps.mapScaleRef,
        activeFloorLevelRef: deps.activeFloorLevelRef,
        snapEnabledRef: ts.snapEnabledRef,
        hoveredBuildingIdRef: deps.hoveredBuildingIdRef,
        selectedTerraConaBuildingRef: deps.selectedTerraConaBuildingRef,
        worldSceneGraphActiveRef: deps.worldSceneGraphActiveRef,
        spatialContainmentRef: deps.spatialContainmentRef,
        focusSeqRef: deps.focusSeqRef,
        focusIntentRef: deps.focusIntentRef,
        onCommitDocRef: deps.onCommitDocRef,
        onBeginEditBatchRef: deps.onBeginEditBatchRef,
        onCancelEditBatchRef: deps.onCancelEditBatchRef,
        setSculptCursorBadge: ts.setSculptCursorBadge,
        lastSculptHoverRef,
        setSelectedId: deps.setSelectedId,
        setSelectedTerraConaBuilding: deps.setSelectedTerraConaBuilding,
        handleUpdateTerraConaBuildingRef: deps.handleUpdateTerraConaBuildingRef,
        updateDragBreachIndicator: deps.updateDragBreachIndicator,
        setHudCoords: deps.setHudCoords,
        setHoveredTerraConaBuilding: deps.setHoveredTerraConaBuilding,
        setFocusIntent: deps.setFocusIntent,
        setCameraMode: deps.setCameraMode,
        cameraMode: deps.cameraMode,
        sculptMode: ts.sculptMode,
        sculptRadius: ts.sculptRadius,
        sculptStrength: ts.sculptStrength,
        flattenPlateauRatio: ts.flattenPlateauRatio,
        biomeMaskId: ts.biomeMaskId,
        biomeMaskRadius: ts.biomeMaskRadius,
        biomeMaskStrength: ts.biomeMaskStrength,
        selectedPrefabId: ts.selectedPrefabId,
        prefabVariantId: ts.prefabVariantId,
        prefabSeed: ts.prefabSeed,
        prefabAngleDeg: ts.prefabAngleDeg,
        stampSize: ts.stampSize,
        tokenRadius: ts.tokenRadius,
        fogRevealRadius: ts.fogRevealRadius,
      }),
    [
      deps.activeTool, deps.cameraMode, deps.canEdit, deps.updateDragBreachIndicator,
      ts.biomeMaskId, ts.biomeMaskRadius, ts.biomeMaskStrength, ts.flattenPlateauRatio,
      ts.fogRevealRadius, ts.prefabAngleDeg, ts.prefabSeed, ts.prefabVariantId,
      ts.sculptMode, ts.sculptRadius, ts.sculptStrength, ts.selectedPrefabId,
      ts.stampSize, ts.tokenRadius, ts.setSculptCursorBadge,
    ],
  );

  const handlePointerUp = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerUp(ev, {
        runtimeRef: deps.runtimeRef,
        canvasRef: deps.canvasRef,
        dragRef: deps.dragRef,
        docRef: deps.docRef,
        canEditRef: deps.canEditRef,
        isPlayerViewRef: deps.isPlayerViewRef,
        terraConaEnabledRef: deps.terraConaEnabledRef,
        terraConaClickDownRef: deps.terraConaClickDownRef,
        placingAssetIdRef: deps.placingAssetIdRef,
        movingBuildingIdRef: deps.movingBuildingIdRef,
        selectedTerraConaBuildingRef: deps.selectedTerraConaBuildingRef,
        spatialContainmentRef: deps.spatialContainmentRef,
        dispatchSpatialIntentRef: deps.dispatchSpatialIntentRef,
        onCommitDocRef: deps.onCommitDocRef,
        onCommitEditBatchRef: deps.onCommitEditBatchRef,
        onCancelEditBatchRef: deps.onCancelEditBatchRef,
        setSculptCursorBadge: ts.setSculptCursorBadge,
        handlePlaceCustomTerraConaBuildingRef: deps.handlePlaceCustomTerraConaBuildingRef,
        handleUpdateTerraConaBuildingRef: deps.handleUpdateTerraConaBuildingRef,
        openToolsForBuildingInspectorRef: deps.openToolsForBuildingInspectorRef,
        userSelectionSeqRef: deps.userSelectionSeqRef,
        conformRoadOnPaint: ts.conformRoadOnPaint,
        sanitizeTerraConaHitForView: deps.sanitizeTerraConaHitForView,
        setDragBoundaryBreach: deps.setDragBoundaryBreach,
        setMovingBuildingId: deps.setMovingBuildingId,
        setSelectedId: deps.setSelectedId,
        setSelectedTerraConaBuilding: deps.setSelectedTerraConaBuilding,
      }),
    [ts.conformRoadOnPaint, deps.sanitizeTerraConaHitForView, ts.setSculptCursorBadge],
  );

  const handlePointerCancel = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerCancel(ev, {
        runtimeRef: deps.runtimeRef,
        canvasRef: deps.canvasRef,
        dragRef: deps.dragRef,
        docRef: deps.docRef,
        terraConaEnabledRef: deps.terraConaEnabledRef,
        terraConaClickDownRef: deps.terraConaClickDownRef,
        onCancelEditBatchRef: deps.onCancelEditBatchRef,
        setSculptCursorBadge: ts.setSculptCursorBadge,
        setDragBoundaryBreach: deps.setDragBoundaryBreach,
      }),
    [ts.setSculptCursorBadge],
  );

  return { handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel };
}
