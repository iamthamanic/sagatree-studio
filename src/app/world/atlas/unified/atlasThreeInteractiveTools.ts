/**
 * atlasThreeInteractiveTools — Zero-flicker in-place continuous terrain sculpting (rAF ticker,
 * live 3D brush + cursor elevation badge, commit once on pointerup), direct 3D building
 * drag-and-drop (6px activation, terrain sampleY, Shift street-snap), and R/Q/E rotation.
 * Location: src/app/world/atlas/unified/atlasThreeInteractiveTools.ts
 */
import type { MutableRefObject } from 'react';
import {
  applyAtlasTerrainSculptDab,
  sampleHeightfield,
  type AtlasHeightfield,
  type AtlasTerrainSculptMode,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  emptyTerraConaDeltaHeightfield,
  isLegacyTerraConaHeightfield,
  migrateLegacyTerraConaHeightfield,
  sampleTerraConaBaseElevation,
} from '../../../../domains/world/terra-cona';
import type {
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { TerraConaBuildingEditPatch } from '../TerraConaBuildingInspector';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';
import type { DragSession } from './atlasThreeWorkstationTypes';

const DRAG_ACTIVATION_PX = 6;
const SCULPT_TICK_MS = 32;
const DEG2RAD = Math.PI / 180;

export type HeightDragSession = Extract<DragSession, { kind: 'height' }>;
export type TerraConaMoveDragSession = Extract<DragSession, { kind: 'move-terra-cona-building' }>;

export function formatAtlasHudCoordsWithHeight(
  x: number,
  z: number,
  elevation: number,
  waterLevel?: number | null,
): string {
  const rel = Math.round(elevation - (waterLevel ?? 0));
  const hLabel = rel >= 0 ? `+${rel} m` : `${rel} m`;
  return `X ${x.toFixed(1)} · Z ${z.toFixed(1)} · H ${hLabel}`;
}

export function resolveSculptGroundPoint(
  rt: AtlasThreeRuntime,
  px: number,
  py: number,
  anchorY: number,
): { readonly x: number; readonly z: number } | null {
  const picked = rt.pickWorldPointAtScreen(px, py);
  if (picked && picked.hitKind === 'terrain') return { x: picked.x, z: picked.z };
  return rt.screenToGround(px, py, anchorY);
}

export function makeTerrainBrushElevationSampler(
  isTerraConaWorld: boolean,
  docRef: MutableRefObject<UnifiedCanvasDoc>,
  overrideHeightfield?: AtlasHeightfield | null,
): (wx: number, wz: number) => number {
  const userHf =
    overrideHeightfield !== undefined ? overrideHeightfield : docRef.current.heightfield;
  if (isTerraConaWorld) {
    if (!userHf || userHf.biomeOnly) return (wx, wz) => sampleTerraConaBaseElevation(wx, wz);
    const eff = isLegacyTerraConaHeightfield(userHf)
      ? (migrateLegacyTerraConaHeightfield(userHf, emptyTerraConaDeltaHeightfield()) ?? userHf)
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
  readonly overrideHeightfield?: AtlasHeightfield | null;
}): void {
  const effectiveRadius = args.isTerraConaWorld ? args.radius : Math.min(180, args.radius);
  args.rt.setTerrainBrushPreview({
    x: args.x,
    z: args.z,
    radius: effectiveRadius,
    strength: args.strength,
    mode: args.mode,
    active: args.active,
    sampleY: makeTerrainBrushElevationSampler(
      args.isTerraConaWorld,
      args.docRef,
      args.overrideHeightfield,
    ),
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
  readonly canvas: HTMLCanvasElement | null;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly isTerraConaWorld: boolean;
  readonly onCommitDocRef: MutableRefObject<((next: UnifiedCanvasDoc, recordHistory?: boolean) => void) | undefined>;
  readonly onCancelEditBatchRef?: MutableRefObject<(() => void) | undefined>;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly sculptRadius: number;
  readonly sculptStrength: number;
  readonly flattenPlateauRatio: number;
  readonly setHudCoords?: (coords: string) => void;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
};

function updateSculptReadouts(
  ctx: ContinuousSculptCtx,
  drag: HeightDragSession,
  x: number,
  z: number,
  px: number,
  py: number,
  op: AtlasTerrainSculptMode,
): void {
  const sampler = makeTerrainBrushElevationSampler(
    ctx.isTerraConaWorld,
    ctx.docRef,
    drag.workingHeightfield ?? null,
  );
  const waterLevel = ctx.rt.getTerrainWaterLevel() ?? 0;
  const elev = sampler(x, z);
  drag.anchorElevation = elev;
  ctx.setHudCoords?.(formatAtlasHudCoordsWithHeight(x, z, elev, waterLevel));
  ctx.setSculptCursorBadge?.({
    px,
    py,
    stageW: ctx.canvas?.clientWidth || 640,
    stageH: ctx.canvas?.clientHeight || 480,
    heightM: elev - waterLevel,
    deltaM: elev - drag.startElevation,
    mode: op,
    targetHeightM: drag.targetHeight !== undefined ? drag.targetHeight - waterLevel : null,
    active: true,
  });
}

export function applySingleHeightDabInPlace(
  ctx: ContinuousSculptCtx,
  drag: HeightDragSession,
  x: number,
  z: number,
  op: AtlasTerrainSculptMode,
  strengthScale: number,
  skipReadout = false,
): void {
  const effectiveRadius = ctx.isTerraConaWorld ? ctx.sculptRadius : Math.min(180, ctx.sculptRadius);
  const strength = Math.max(
    0.2,
    Math.min(48, ctx.sculptStrength * Math.max(0.35, strengthScale)),
  );
  const curDoc = ctx.docRef.current;
  const curHf = drag.workingHeightfield;
  const baseDoc: UnifiedCanvasDoc = {
    ...curDoc,
    heightfield:
      ctx.isTerraConaWorld && isLegacyTerraConaHeightfield(curHf)
        ? (migrateLegacyTerraConaHeightfield(curHf, emptyTerraConaDeltaHeightfield()) ?? undefined)
        : curHf,
  };
  const next = applyAtlasTerrainSculptDab(baseDoc, {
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
      ? { targetHeight: drag.targetHeight, plateauRatio: ctx.flattenPlateauRatio }
      : {}),
  });
  drag.workingHeightfield = next.heightfield;
  const mergedNext: UnifiedCanvasDoc = {
    ...ctx.docRef.current,
    heightfield: next.heightfield,
    demoSeed: false,
  };
  ctx.docRef.current = mergedNext;
  const dirtyBounds = {
    minX: x - effectiveRadius,
    maxX: x + effectiveRadius,
    minZ: z - effectiveRadius,
    maxZ: z + effectiveRadius,
  };
  drag.dirtyMinX = Math.min(drag.dirtyMinX, dirtyBounds.minX);
  drag.dirtyMaxX = Math.max(drag.dirtyMaxX, dirtyBounds.maxX);
  drag.dirtyMinZ = Math.min(drag.dirtyMinZ, dirtyBounds.minZ);
  drag.dirtyMaxZ = Math.max(drag.dirtyMaxZ, dirtyBounds.maxZ);
  const updated = next.heightfield ? ctx.rt.applyLiveTerrainSculpt(next.heightfield, dirtyBounds) : 0;
  // Never trigger React full-doc remesh mid-drag on Terra Cona chunked terrain.
  if (updated === 0 && !ctx.isTerraConaWorld) {
    ctx.onCommitDocRef.current?.(mergedNext, false);
  }
  if (!skipReadout) {
    updateSculptReadouts(ctx, drag, x, z, drag.lastPx, drag.lastPy, op);
  }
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
      cancelHeightSculptDrag({
        drag,
        rt: ctx.rt,
        docRef: ctx.docRef,
        onCancelEditBatchRef: ctx.onCancelEditBatchRef ?? { current: undefined },
        setSculptCursorBadge: ctx.setSculptCursorBadge,
      });
      ctx.dragRef.current = null;
      return;
    }
    drag.rafId = window.requestAnimationFrame(tick);
    const dt = now - drag.lastDabAt;
    if (dt < SCULPT_TICK_MS) return;
    // Hold steady at the anchored (x, z) on stationary hold so rising mountain slopes
    // never crawl or shift the raycast point toward the camera.
    const groundX = drag.lastGroundX;
    const groundZ = drag.lastGroundZ;
    drag.lastDabAt = now;
    const op: AtlasTerrainSculptMode = drag.shiftKey ? 'lower' : ctx.sculptMode;
    const dtScale = Math.max(0.45, Math.min(1.6, dt / 48));
    applySingleHeightDabInPlace(ctx, drag, groundX, groundZ, op, dtScale);
    showLiveTerrainBrush({
      rt: ctx.rt,
      isTerraConaWorld: ctx.isTerraConaWorld,
      docRef: ctx.docRef,
      x: groundX,
      z: groundZ,
      radius: ctx.sculptRadius,
      strength: ctx.sculptStrength,
      mode: op,
      active: true,
      overrideHeightfield: drag.workingHeightfield ?? null,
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
  if (!ctx.canEditRef.current || ctx.isPlayerViewRef.current) {
    cancelHeightSculptDrag({
      drag,
      rt: ctx.rt,
      docRef: ctx.docRef,
      onCancelEditBatchRef: ctx.onCancelEditBatchRef ?? { current: undefined },
      setSculptCursorBadge: ctx.setSculptCursorBadge,
    });
    ctx.dragRef.current = null;
    return;
  }
  drag.lastPx = px;
  drag.lastPy = py;
  drag.shiftKey = shiftKey;
  const pt = ground ?? resolveSculptGroundPoint(ctx.rt, px, py, drag.anchorElevation);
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
      applySingleHeightDabInPlace(
        ctx,
        drag,
        drag.lastGroundX + dx * f,
        drag.lastGroundZ + dz * f,
        op,
        1.0,
        true,
      );
    }
    drag.lastGroundX = pt.x;
    drag.lastGroundZ = pt.z;
    drag.lastDabAt = performance.now();
  }
  updateSculptReadouts(ctx, drag, pt.x, pt.z, px, py, op);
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
    overrideHeightfield: drag.workingHeightfield ?? null,
  });
}

export function finishHeightSculptDrag(args: {
  readonly drag: HeightDragSession;
  readonly rt: AtlasThreeRuntime | null;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly onCommitDocRef: MutableRefObject<((next: UnifiedCanvasDoc, recordHistory?: boolean) => void) | undefined>;
  readonly onCommitEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
}): void {
  stopContinuousHeightSculpt(args.drag);
  const committedDoc: UnifiedCanvasDoc = {
    ...args.docRef.current,
    heightfield: args.drag.workingHeightfield,
    demoSeed: false,
  };
  args.docRef.current = committedDoc;
  const hasBatch = Boolean(args.onCommitEditBatchRef.current);
  // Single commit on pointerup merges only heightfield so concurrent edits survive.
  args.onCommitDocRef.current?.(committedDoc, !hasBatch);
  args.onCommitEditBatchRef.current?.();
  args.setSculptCursorBadge?.(null);
}

export function cancelHeightSculptDrag(args: {
  readonly drag: HeightDragSession;
  readonly rt: AtlasThreeRuntime | null;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly isTerraConaWorld?: boolean;
  readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
}): void {
  stopContinuousHeightSculpt(args.drag);
  args.docRef.current = {
    ...args.docRef.current,
    heightfield: args.drag.initialHeightfield,
  };
  const revertHf =
    args.drag.initialHeightfield ??
    (args.drag.isTerraConaWorld ? emptyTerraConaDeltaHeightfield() : null);
  if (revertHf && args.rt) {
    args.rt.applyLiveTerrainSculpt(revertHf, {
      minX: args.drag.dirtyMinX,
      maxX: args.drag.dirtyMaxX,
      minZ: args.drag.dirtyMinZ,
      maxZ: args.drag.dirtyMaxZ,
    });
  }
  args.onCancelEditBatchRef.current?.();
  args.rt?.setTerrainBrushPreview(null);
  args.setSculptCursorBadge?.(null);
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
    const targetHit =
      activeHit && activeHit.buildingId === drag.buildingId ? activeHit : drag.hit;
    if (drag.dragActivated) {
      args.handleUpdateTerraConaBuildingRef.current(
        targetHit,
        { x: drag.curWorldX, z: drag.curWorldZ, rotationRad: drag.curRotationRad },
        false,
      );
    } else {
      args.handleUpdateTerraConaBuildingRef.current(
        targetHit,
        { rotationRad: drag.curRotationRad },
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
