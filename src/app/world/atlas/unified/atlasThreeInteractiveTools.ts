/**
 * atlasThreeInteractiveTools — Continuous hold/drag terrain sculpting (rAF ticker + live 3D brush
 * preview), direct 3D building drag-and-drop (6px activation, terrain sampleY, Shift street-snap),
 * and R/Q/E building rotation helpers.
 * Location: src/app/world/atlas/unified/atlasThreeInteractiveTools.ts
 */
import type { MutableRefObject } from 'react';
import {
  applyAtlasTerrainSculptDab,
  sampleHeightfield,
  type AtlasTerrainSculptMode,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  emptyTerraConaDeltaHeightfield,
  isLegacyTerraConaHeightfield,
  migrateLegacyTerraConaHeightfield,
  sampleTerraConaBaseElevation,
} from '../../../../domains/world/auenwelt';
import type {
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { TerraConaBuildingEditPatch } from '../TerraConaBuildingInspector';
import type { DragSession } from './atlasThreeWorkstationTypes';

const DRAG_ACTIVATION_PX = 6;
const SCULPT_TICK_MS = 42;
const DEG2RAD = Math.PI / 180;

export type HeightDragSession = Extract<DragSession, { kind: 'height' }>;
export type TerraConaMoveDragSession = Extract<DragSession, { kind: 'move-terra-cona-building' }>;

export function makeTerrainBrushElevationSampler(
  isTerraConaWorld: boolean,
  docRef: MutableRefObject<UnifiedCanvasDoc>,
): (wx: number, wz: number) => number {
  const userHf = docRef.current.heightfield;
  if (isTerraConaWorld) {
    if (!userHf || userHf.biomeOnly) return (wx, wz) => sampleTerraConaBaseElevation(wx, wz);
    const eff = isLegacyTerraConaHeightfield(userHf)
      ? (migrateLegacyTerraConaHeightfield(
          userHf,
          userHf.deltaMode ? userHf : emptyTerraConaDeltaHeightfield(),
        ) ?? userHf)
      : userHf;
    return eff.deltaMode
      ? (wx, wz) => sampleTerraConaBaseElevation(wx, wz) + sampleHeightfield(eff, wx, wz)
      : (wx, wz) => sampleHeightfield(eff, wx, wz);
  }
  return userHf ? (wx, wz) => sampleHeightfield(userHf, wx, wz) : () => 0;
}

export function showLiveTerrainBrush(args: {
  readonly rt: AtlasThreeRuntime;
  readonly isTerraConaWorld: boolean;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly strength: number;
  readonly mode: AtlasTerrainSculptMode;
  readonly active: boolean;
}): void {
  const effectiveRadius = args.isTerraConaWorld ? args.radius : Math.min(180, args.radius);
  args.rt.setTerrainBrushPreview({
    x: args.x,
    z: args.z,
    radius: effectiveRadius,
    strength: args.strength,
    mode: args.mode,
    active: args.active,
    sampleY: makeTerrainBrushElevationSampler(args.isTerraConaWorld, args.docRef),
  });
}

export function stopContinuousHeightSculpt(drag: DragSession | null): void {
  if (drag?.kind === 'height' && drag.rafId !== null) {
    window.cancelAnimationFrame(drag.rafId);
    drag.rafId = null;
  }
}

export type ContinuousSculptCtx = {
  readonly rt: AtlasThreeRuntime;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly isTerraConaWorld: boolean;
  readonly onCommitDocRef: MutableRefObject<(next: UnifiedCanvasDoc, recordHistory?: boolean) => void>;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly sculptRadius: number;
  readonly sculptStrength: number;
  readonly flattenPlateauRatio: number;
};

function applySingleHeightDab(
  ctx: ContinuousSculptCtx,
  x: number,
  z: number,
  op: AtlasTerrainSculptMode,
  strengthScale: number,
  targetHeight: number | undefined,
): void {
  const effectiveRadius = ctx.isTerraConaWorld ? ctx.sculptRadius : Math.min(180, ctx.sculptRadius);
  // UI slider `sculptStrength` spans 0.5..10.0 (matching applyAtlasTerrainSculptDab).
  const strength =
    op === 'flatten'
      ? Math.max(0.2, Math.min(10, ctx.sculptStrength * Math.max(0.35, strengthScale)))
      : Math.max(0.1, Math.min(10, ctx.sculptStrength * 0.45 * strengthScale));
  const next = applyAtlasTerrainSculptDab(ctx.docRef.current, {
    x,
    y: z,
    radius: effectiveRadius,
    strength,
    op,
    ...(ctx.isTerraConaWorld
      ? {
          defaultHeightfield: emptyTerraConaDeltaHeightfield(),
          baseElevationSampler: sampleTerraConaBaseElevation,
        }
      : {}),
    ...(op === 'flatten'
      ? { targetHeight, plateauRatio: ctx.flattenPlateauRatio }
      : {}),
  });
  ctx.docRef.current = next;
  ctx.onCommitDocRef.current(next, false);
}

export function startContinuousHeightSculpt(
  drag: HeightDragSession,
  ctx: ContinuousSculptCtx,
): void {
  stopContinuousHeightSculpt(drag);
  const tick = (now: number): void => {
    const cur = ctx.dragRef.current;
    if (cur !== drag || cur.kind !== 'height') return;
    if (!ctx.canEditRef.current || ctx.isPlayerViewRef.current) {
      stopContinuousHeightSculpt(drag);
      ctx.rt.setTerrainBrushPreview(null);
      return;
    }
    drag.rafId = window.requestAnimationFrame(tick);
    const dt = now - drag.lastDabAt;
    if (dt < SCULPT_TICK_MS) return;
    const ground =
      ctx.rt.screenToGround(drag.lastPx, drag.lastPy) ??
      (ctx.isTerraConaWorld ? ctx.rt.screenToGround(drag.lastPx, drag.lastPy, 0) : null);
    if (!ground) return;
    drag.lastDabAt = now;
    drag.lastGroundX = ground.x;
    drag.lastGroundZ = ground.z;
    const op: AtlasTerrainSculptMode = drag.shiftKey ? 'lower' : ctx.sculptMode;
    const dtScale = Math.max(0.35, Math.min(1.4, dt / 60));
    applySingleHeightDab(ctx, ground.x, ground.z, op, dtScale * 0.72, drag.targetHeight);
    showLiveTerrainBrush({
      rt: ctx.rt,
      isTerraConaWorld: ctx.isTerraConaWorld,
      docRef: ctx.docRef,
      x: ground.x,
      z: ground.z,
      radius: ctx.sculptRadius,
      strength: ctx.sculptStrength,
      mode: op,
      active: true,
    });
  };
  drag.rafId = window.requestAnimationFrame(tick);
}

export function stepHeightSculptMove(
  drag: HeightDragSession,
  px: number,
  py: number,
  shiftKey: boolean,
  ground: { readonly x: number; readonly z: number } | null,
  ctx: ContinuousSculptCtx,
): void {
  drag.lastPx = px;
  drag.lastPy = py;
  drag.shiftKey = shiftKey;
  const pt = ground ?? (ctx.isTerraConaWorld ? ctx.rt.screenToGround(px, py, 0) : null);
  if (!pt) return;
  const effectiveRadius = ctx.isTerraConaWorld ? ctx.sculptRadius : Math.min(180, ctx.sculptRadius);
  const op: AtlasTerrainSculptMode = shiftKey ? 'lower' : ctx.sculptMode;
  const dx = pt.x - drag.lastGroundX;
  const dz = pt.z - drag.lastGroundZ;
  const dist = Math.hypot(dx, dz);
  const stepDist = Math.max(2, effectiveRadius * 0.16);
  if (dist >= stepDist) {
    const steps = Math.min(8, Math.floor(dist / stepDist));
    for (let i = 1; i <= steps; i += 1) {
      const f = i / steps;
      applySingleHeightDab(ctx, drag.lastGroundX + dx * f, drag.lastGroundZ + dz * f, op, 0.85, drag.targetHeight);
    }
    drag.lastGroundX = pt.x;
    drag.lastGroundZ = pt.z;
    drag.lastDabAt = performance.now();
  }
  showLiveTerrainBrush({
    rt: ctx.rt,
    isTerraConaWorld: ctx.isTerraConaWorld,
    docRef: ctx.docRef,
    x: pt.x,
    z: pt.z,
    radius: ctx.sculptRadius,
    strength: ctx.sculptStrength,
    mode: op,
    active: true,
  });
}

export function stepTerraConaBuildingDrag(args: {
  readonly rt: AtlasThreeRuntime;
  readonly drag: TerraConaMoveDragSession;
  readonly px: number;
  readonly py: number;
  readonly shiftKey: boolean;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly setSelectedId: (id: string | null) => void;
  readonly setSelectedTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly onBeginEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
    (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch, recordHistory?: boolean) => void
  >;
}): void {
  const { drag, rt, px, py, shiftKey } = args;
  if (!drag.dragActivated) {
    if (Math.hypot(px - drag.startPx, py - drag.startPy) < DRAG_ACTIVATION_PX) return;
    drag.dragActivated = true;
    args.onBeginEditBatchRef.current?.();
    args.setSelectedId(null);
    args.setSelectedTerraConaBuilding(drag.hit);
    rt.setTerraConaBuildingHighlight('selected', drag.hit);
  }
  // Keep axis-locked gizmo drags on the exact same projection plane recorded on pointerDown.
  const curPt =
    drag.axisLock !== null
      ? rt.screenToGround(px, py, drag.planeY)
      : (rt.pickWorldPointAtScreen(px, py) ?? rt.screenToGround(px, py, drag.planeY));
  if (!curPt) return;
  const startW = rt.terraConaCanvasPointToWorld(drag.startCanvasX, drag.startCanvasZ);
  const curW = rt.terraConaCanvasPointToWorld(curPt.x, curPt.z);
  const dx = drag.axisLock === 'z' ? 0 : curW.x - startW.x;
  const dz = drag.axisLock === 'x' ? 0 : curW.z - startW.z;
  let nextX = drag.origWorldX + dx;
  let nextZ = drag.origWorldZ + dz;
  let nextRot = drag.curRotationRad;
  let snapped = false;
  if (shiftKey && drag.axisLock === null) {
    const snap = rt.snapTerraConaWorldPointToStreet(nextX, nextZ);
    if (snap?.snapped) {
      nextX = snap.x;
      nextZ = snap.z;
      nextRot = snap.rotationRad;
      snapped = true;
    }
  }
  drag.curWorldX = nextX;
  drag.curWorldZ = nextZ;
  drag.curRotationRad = nextRot;
  drag.streetSnapped = snapped;
  const selectedHit = args.selectedTerraConaBuildingRef.current;
  const curHit =
    selectedHit && selectedHit.buildingId === drag.buildingId ? selectedHit : drag.hit;
  args.handleUpdateTerraConaBuildingRef.current(
    curHit,
    {
      x: nextX,
      z: nextZ,
      ...(snapped || nextRot !== drag.origRotationRad ? { rotationRad: nextRot } : {}),
    },
    false,
  );
}

export function rotateTerraConaBuildingStep(args: {
  readonly deltaDeg: number;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
    (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch, recordHistory?: boolean) => void
  >;
}): boolean {
  const drag = args.dragRef.current;
  const activeHit = args.selectedTerraConaBuildingRef.current;
  if (drag?.kind === 'move-terra-cona-building') {
    drag.curRotationRad += args.deltaDeg * DEG2RAD;
    if (drag.dragActivated) {
      const targetHit =
        activeHit && activeHit.buildingId === drag.buildingId ? activeHit : drag.hit;
      args.handleUpdateTerraConaBuildingRef.current(
        targetHit,
        { x: drag.curWorldX, z: drag.curWorldZ, rotationRad: drag.curRotationRad },
        false,
      );
    } else if (activeHit) {
      args.handleUpdateTerraConaBuildingRef.current(
        activeHit,
        { rotationRad: activeHit.rotationRad + args.deltaDeg * DEG2RAD },
        true,
      );
    }
    return true;
  }
  if (!activeHit) return false;
  args.handleUpdateTerraConaBuildingRef.current(
    activeHit,
    { rotationRad: activeHit.rotationRad + args.deltaDeg * DEG2RAD },
    true,
  );
  return true;
}
