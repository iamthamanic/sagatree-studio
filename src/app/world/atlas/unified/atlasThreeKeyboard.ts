/**
 * atlasThreeKeyboard — Keyboard shortcut handler for AtlasThreeWorkstation
 * (W/E/T/Q, G=Grid, M=Snap, R=Rotate, Cmd/Ctrl+Z/Y, Escape, Delete/Backspace).
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
  applyMapEdit,
  snapAtlasAngleDeg,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { AtlasThreeRuntime, TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import type { TerraConaBuildingEditPatch } from '../TerraConaBuildingInspector';
import type { AtlasThreeToolId, DragSession } from './atlasThreeWorkstationTypes';
import { cancelHeightSculptDrag, rotateTerraConaBuildingStep, stopContinuousHeightSculpt } from './atlasThreeInteractiveTools';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';

export function isAtlasCityBlueprintSurfaceActive(targetEl: HTMLElement | null): boolean {
  return Boolean(
    targetEl?.closest?.('[role="dialog"], [data-city-blueprint-modal], [data-city-blueprint-panel], [data-city-blueprint-3d-panel]') ||
      (typeof document !== 'undefined' &&
        document.querySelector('[data-city-blueprint-modal], [data-atlas-city-blueprint-mode="true"], [data-atlas-city-3d-mode="true"]')),
  );
}

export function dispatchAtlasThreeKeydown(
  ev: KeyboardEvent,
  ctx: {
    readonly canEdit: boolean;
    readonly selectedId: string | null;
    readonly isPlayerViewRef: MutableRefObject<boolean>;
    readonly dragRef: MutableRefObject<DragSession | null>;
    readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
    readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
    readonly activeFloorLevelRef: MutableRefObject<number | null>;
    readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
    readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
      (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch, recordHistory?: boolean) => void
    >;
    readonly userSelectionSeqRef: MutableRefObject<number>;
    readonly onCommitDocRef: MutableRefObject<(next: UnifiedCanvasDoc, recordHistory: boolean) => void>;
    readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
    readonly onUndo: () => void;
    readonly onRedo: () => void;
    readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
    readonly setPlacingAssetId: Dispatch<SetStateAction<string | null>>;
    readonly setMovingBuildingId: Dispatch<SetStateAction<string | null>>;
    readonly setSelectedTerraConaBuilding: (hit: null) => void;
    readonly setTool: Dispatch<SetStateAction<AtlasThreeToolId>>;
    readonly setShowGrid: Dispatch<SetStateAction<boolean>>;
    readonly setSnapEnabled: Dispatch<SetStateAction<boolean>>;
    readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
  },
): void {
  const targetEl = ev.target as HTMLElement | null;
  const tag = targetEl?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) {
    return;
  }
  if (isAtlasCityBlueprintSurfaceActive(targetEl)) {
    return;
  }
  if (ctx.runtimeRef.current?.isThirdPersonActive()) {
    return;
  }
  const meta = ev.metaKey || ev.ctrlKey;
  const k = ev.key.toLowerCase();
  if (meta && k === 'z') {
    if (!ctx.canEdit || ctx.isPlayerViewRef.current) return;
    ev.preventDefault();
    if (ev.shiftKey) ctx.onRedo();
    else ctx.onUndo();
    return;
  }
  if (meta && k === 'y') {
    if (!ctx.canEdit || ctx.isPlayerViewRef.current) return;
    ev.preventDefault();
    ctx.onRedo();
    return;
  }
  if (ev.key === 'Escape') {
    const activeDrag = ctx.dragRef.current;
    if (activeDrag?.kind === 'height') {
      cancelHeightSculptDrag({
        drag: activeDrag,
        rt: ctx.runtimeRef.current,
        docRef: ctx.docRef,
        onCancelEditBatchRef: ctx.onCancelEditBatchRef,
        setSculptCursorBadge: ctx.setSculptCursorBadge,
      });
    } else {
      stopContinuousHeightSculpt(activeDrag);
      ctx.runtimeRef.current?.setTerrainBrushPreview(null);
      if (
        activeDrag &&
        (activeDrag.kind === 'move-terra-cona-building' ||
          activeDrag.kind === 'move-object' ||
          activeDrag.kind === 'move-token' ||
          activeDrag.kind === 'rotate-object' ||
          activeDrag.kind === 'scale-object' ||
          activeDrag.kind === 'biome')
      ) {
        ctx.onCancelEditBatchRef.current?.();
      }
    }
    ctx.dragRef.current = null;
    ctx.runtimeRef.current?.setActiveGizmoAxis(null);
    ctx.userSelectionSeqRef.current += 1;
    ctx.setSelectedId(null);
    ctx.setPlacingAssetId(null);
    ctx.setMovingBuildingId(null);
    ctx.setSelectedTerraConaBuilding(null);
    ctx.runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
    ctx.setTool('hand');
    return;
  }
  if (meta || ev.altKey) return;
  if (k === 'g') {
    ctx.setShowGrid((v) => !v);
    return;
  }
  if (k === 'm') {
    ctx.setSnapEnabled((v) => !v);
    return;
  }
  if (!ctx.canEdit || ctx.isPlayerViewRef.current) return;
  const tcRotating =
    !ctx.selectedId &&
    (ctx.dragRef.current?.kind === 'move-terra-cona-building' || Boolean(ctx.selectedTerraConaBuildingRef.current));
  if (tcRotating && (k === 'r' || k === 'q' || k === 'e')) {
    const deltaDeg = k === 'q' ? -15 : k === 'e' ? 15 : ev.shiftKey ? 15 : 45;
    if (
      rotateTerraConaBuildingStep({
        deltaDeg,
        dragRef: ctx.dragRef,
        selectedTerraConaBuildingRef: ctx.selectedTerraConaBuildingRef,
        handleUpdateTerraConaBuildingRef: ctx.handleUpdateTerraConaBuildingRef,
      })
    ) {
      ev.preventDefault();
      return;
    }
  }
  if (k === 'q') ctx.setTool('hand');
  else if (k === 'w') ctx.setTool('move');
  else if (k === 'e') ctx.setTool('rotate');
  else if (k === 't') ctx.setTool('scale');
  else if (k === 'r' && !ev.shiftKey && ctx.selectedId) {
    const current = ctx.docRef.current;
    const selTok = (current.tokens ?? []).find((tk) => tk.id === ctx.selectedId);
    if (selTok) {
      const nextAngle = snapAtlasAngleDeg(
        (selTok.angle ?? 0) + DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
        DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
        true,
      );
      ctx.onCommitDocRef.current(
        applyMapEdit(current, { op: 'update_token', id: selTok.id, patch: { angle: nextAngle } }),
        true,
      );
      return;
    }
    const selObj = current.objects.find((o) => o.id === ctx.selectedId);
    if (selObj) {
      const nextAngle = snapAtlasAngleDeg(
        (selObj.angle ?? 0) + DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
        DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
        true,
      );
      ctx.onCommitDocRef.current(
        applyMapEdit(current, { op: 'transform_object', id: selObj.id, patch: { angle: nextAngle } }),
        true,
      );
    }
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && ctx.selectedId) {
    const current = ctx.docRef.current;
    const cutoff = ctx.activeFloorLevelRef.current;
    const targetTok = (current.tokens ?? []).find((tk) => tk.id === ctx.selectedId);
    if (targetTok && (cutoff === null || (targetTok.floorLevel ?? 0) <= cutoff)) {
      ctx.onCommitDocRef.current(applyMapEdit(current, { op: 'remove_token', id: ctx.selectedId }), true);
      ctx.setSelectedId(null);
      return;
    }
    const targetDoor = (current.doors ?? []).find((dr) => dr.id === ctx.selectedId);
    if (targetDoor) {
      const parentWall = current.walls.find((w) => w.id === targetDoor.wallId);
      const doorFl = targetDoor.floorLevel ?? parentWall?.floorLevel ?? 0;
      if (cutoff === null || doorFl <= cutoff) {
        ctx.onCommitDocRef.current(applyMapEdit(current, { op: 'remove_door', id: ctx.selectedId }), true);
        ctx.setSelectedId(null);
        return;
      }
    }
    const target = current.objects.find((o) => o.id === ctx.selectedId);
    if (target && (cutoff === null || (target.floorLevel ?? 0) <= cutoff)) {
      ctx.onCommitDocRef.current(applyMapEdit(current, { op: 'remove_object', id: ctx.selectedId }), true);
      ctx.setSelectedId(null);
    }
  }
}
