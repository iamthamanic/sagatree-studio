/**
 * unifiedAtlasPointerOps — Pointer down/move/up handlers for the 2D Unified Atlas
 * editor (pan, marquee, locate, paint, heightfield, polygon area, stamp, door, erase,
 * rooms/walls, and drag-move/resize gestures).
 */
import type { Dispatch, MutableRefObject, PointerEvent, SetStateAction } from 'react';
import {
  applyMapEdit,
  canHitFeature,
  featuresInRect,
  moveAtlasRoadControlPoint,
  pickDoorAt,
  pickObjectAt,
  pickRoomAt,
  pickRoomVertexAt,
  pickStrokeAt,
  pickWallAt,
  pickWallEndpoint,
  roomFromValidatedPolygon,
  sampleHeightfield,
  snapPointToCandidates,
  snapPointToGrid,
  snapStructurePoint,
  wallParamAt,
  type UnifiedCanvasDoc,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasStampType,
} from '../../../../domains/world/atlas';
import { atlasPanBy, type AtlasCamera } from '../../../../domains/world/map';
import type { DragState } from './unifiedAtlasTypes';
import { uid } from './unifiedAtlasTypes';
import { build2dSplineRoadPreview, commit2dSplineRoad, erase2dStrokeSmart } from './unifiedAtlasRoadSplineOps';

export type UnifiedAtlasPointerCtx = {
  readonly stageRef: MutableRefObject<HTMLDivElement | null>;
  readonly animRef: MutableRefObject<number | null>;
  readonly dragRef: MutableRefObject<DragState>;
  readonly camRef: MutableRefObject<AtlasCamera>;
  readonly pinArmedRef: MutableRefObject<boolean>;
  readonly marqueeArmedRef: MutableRefObject<boolean>;
  readonly areaDraftRef: MutableRefObject<readonly (readonly [number, number])[]>;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly activeFloorWorkingDoc: UnifiedCanvasDoc;
  readonly activeFloorLevel: number | null;
  readonly canEdit: boolean;
  readonly locateSession: { readonly childTitle: string } | null;
  readonly tool: string;
  readonly stamp: UnifiedCanvasStampType;
  readonly material: UnifiedCanvasMaterial;
  readonly worldFromEvent: (e: { clientX: number; clientY: number }) => {
    readonly x: number;
    readonly y: number;
    readonly px: number;
    readonly py: number;
  };
  readonly brushWidth: () => number;
  readonly stampSizeNow: () => number;
  readonly canEditFeatureKind: (
    doc: UnifiedCanvasDoc,
    kind: 'object' | 'door' | 'wall' | 'room' | 'stroke',
  ) => boolean;
  readonly commit: (next: UnifiedCanvasDoc, push?: boolean) => void;
  readonly onDocChange: (next: UnifiedCanvasDoc) => void;
  readonly startEditBatch: () => void;
  readonly endEditBatch: () => void;
  readonly selectFeature: (id: string, additive: boolean) => void;
  readonly setSelectedIds: Dispatch<SetStateAction<string[]>>;
  readonly setCoords: Dispatch<SetStateAction<string>>;
  readonly setMarqueeLive: Dispatch<
    SetStateAction<{ x: number; y: number; w: number; h: number } | null>
  >;
  readonly setPlacePin: Dispatch<SetStateAction<{ x: number; y: number } | null>>;
  readonly setPinArmed: Dispatch<SetStateAction<boolean>>;
  readonly setMarqueeArmed: Dispatch<SetStateAction<boolean>>;
  readonly setPlaceError: Dispatch<SetStateAction<string | null>>;
  readonly setAreaDraft: Dispatch<SetStateAction<readonly (readonly [number, number])[]>>;
  readonly setAreaHint: Dispatch<SetStateAction<string | null>>;
  readonly roadDraftRef?: MutableRefObject<readonly (readonly [number, number])[]>;
  readonly setRoadDraft?: Dispatch<SetStateAction<readonly (readonly [number, number])[]>>;
  readonly setRoadCursor?: Dispatch<SetStateAction<readonly [number, number] | null>>;
  readonly onLocateCommit?: (rect: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  }) => void;
  readonly refresh: () => void;
};

export function handleUnifiedAtlasPointerDown(
  e: PointerEvent,
  ctx: UnifiedAtlasPointerCtx,
): void {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).closest('[data-unified-chrome]')) return;
  const p = ctx.worldFromEvent(e);
  ctx.setCoords(`X ${p.x.toFixed(1)} · Y ${p.y.toFixed(1)}`);
  if (ctx.animRef.current != null) {
    cancelAnimationFrame(ctx.animRef.current);
    ctx.animRef.current = null;
  }
  ctx.stageRef.current?.setPointerCapture(e.pointerId);

  if (ctx.locateSession) {
    ctx.dragRef.current = { mode: 'locate', start: { x: p.x, y: p.y } };
    ctx.setMarqueeLive({ x: p.x, y: p.y, w: 0, h: 0 });
    return;
  }
  if (ctx.pinArmedRef.current) {
    ctx.setPlacePin({ x: p.x, y: p.y });
    ctx.setPinArmed(false);
    ctx.setMarqueeArmed(false);
    ctx.setMarqueeLive(null);
    ctx.setPlaceError(null);
    ctx.refresh();
    return;
  }
  if (ctx.marqueeArmedRef.current) {
    ctx.dragRef.current = { mode: 'marquee', start: { x: p.x, y: p.y } };
    ctx.setMarqueeLive({ x: p.x, y: p.y, w: 0, h: 0 });
    return;
  }
  if (!ctx.canEdit || ctx.tool === 'hand') {
    ctx.dragRef.current = { mode: 'pan', px: p.px, py: p.py, cam: ctx.camRef.current };
    return;
  }

  const { workingDoc, activeFloorWorkingDoc, activeFloorLevel, material } = ctx;
  if (ctx.tool === 'stamp') {
    if (!ctx.canEditFeatureKind(workingDoc, 'object')) return;
    ctx.commit(
      applyMapEdit(workingDoc, {
        op: 'add_object',
        object: {
          id: uid(),
          type: ctx.stamp,
          x: p.x,
          y: p.y,
          size: ctx.stampSizeNow(),
          angle: 0,
          ...(activeFloorLevel !== null && activeFloorLevel !== 0
            ? { floorLevel: activeFloorLevel }
            : {}),
        },
      }),
      true,
    );
    ctx.refresh();
    return;
  }

  if (ctx.tool === 'door') {
    if (!ctx.canEditFeatureKind(workingDoc, 'door')) return;
    const wall = pickWallAt(activeFloorWorkingDoc, p.x, p.y, 14 / ctx.camRef.current.pixelsPerUnit);
    if (wall) {
      const t = wallParamAt(wall, p.x, p.y);
      const doorFloor =
        typeof wall.floorLevel === 'number' && Number.isFinite(wall.floorLevel)
          ? Math.round(wall.floorLevel)
          : (activeFloorLevel ?? 0);
      ctx.commit(
        applyMapEdit(workingDoc, {
          op: 'add_door',
          door: {
            id: uid(),
            wallId: wall.id,
            t,
            width: Math.max(ctx.brushWidth() * 0.35, 0.6),
            ...(doorFloor !== 0 ? { floorLevel: doorFloor } : {}),
          },
        }),
        true,
      );
    }
    return;
  }

  if (ctx.tool === 'erase') {
    const hit = pickObjectAt(activeFloorWorkingDoc, p.x, p.y);
    if (hit) {
      if (!ctx.canEditFeatureKind(workingDoc, 'object')) return;
      ctx.commit(applyMapEdit(workingDoc, { op: 'remove_object', id: hit.id }), true);
      return;
    }
    const doorHit = pickDoorAt(activeFloorWorkingDoc, p.x, p.y, 12 / ctx.camRef.current.pixelsPerUnit);
    if (doorHit) {
      if (!ctx.canEditFeatureKind(workingDoc, 'door')) return;
      ctx.commit(applyMapEdit(workingDoc, { op: 'remove_door', id: doorHit.id }), true);
      return;
    }
    const strokeHit = pickStrokeAt(activeFloorWorkingDoc, p.x, p.y, 15 / ctx.camRef.current.pixelsPerUnit);
    if (strokeHit) {
      if (!ctx.canEditFeatureKind(workingDoc, 'stroke')) return;
      ctx.commit(strokeHit.roadMeta ? erase2dStrokeSmart(workingDoc, strokeHit.id) : applyMapEdit(workingDoc, { op: 'remove_stroke', id: strokeHit.id }), true);
      return;
    }
    const wallHit = pickWallAt(activeFloorWorkingDoc, p.x, p.y, 12 / ctx.camRef.current.pixelsPerUnit);
    if (wallHit) {
      if (!ctx.canEditFeatureKind(workingDoc, 'wall')) return;
      ctx.commit(applyMapEdit(workingDoc, { op: 'remove_wall', id: wallHit.id }), true);
      return;
    }
    const roomHit = pickRoomAt(activeFloorWorkingDoc, p.x, p.y);
    if (roomHit && roomHit.id !== 'w.ocean') {
      if (!ctx.canEditFeatureKind(workingDoc, 'room')) return;
      ctx.commit(applyMapEdit(workingDoc, { op: 'remove_room', id: roomHit.id }), true);
      return;
    }
    if (workingDoc.heightfield?.heights.some((h) => Math.abs(h) > 1e-3)) {
      ctx.commit(applyMapEdit(workingDoc, { op: 'clear_heightfield' }), true);
    }
    return;
  }

  if (ctx.tool === 'height') {
    const mode = e.altKey ? 'smooth' : e.shiftKey ? 'lower' : e.metaKey || e.ctrlKey ? 'flatten' : 'raise';
    const flattenTargetHeight =
      mode === 'flatten'
        ? (workingDoc.heightfield ? sampleHeightfield(workingDoc.heightfield, p.x, p.y) : 0)
        : undefined;
    ctx.startEditBatch();
    ctx.commit(
      applyMapEdit(workingDoc, {
        op: 'paint_heightfield',
        stroke: {
          mode,
          x: p.x,
          z: p.y,
          radius: Math.max(8, ctx.brushWidth() * 1.2),
          strength: mode === 'smooth' ? 0.55 : 1.4,
          ...(flattenTargetHeight !== undefined ? { targetHeight: flattenTargetHeight } : {}),
        },
      }),
      true,
    );
    ctx.dragRef.current = { mode: 'height', heightMode: mode, flattenTargetHeight };
    return;
  }

  if (ctx.tool === 'area') {
    if (!ctx.canEditFeatureKind(workingDoc, 'room')) return;
    if (e.detail >= 2) {
      const draft = ctx.areaDraftRef.current;
      if (draft.length >= 3) {
        const built = roomFromValidatedPolygon(uid(), material, draft);
        if (built.ok === false) {
          ctx.setAreaHint(
            built.reason === 'self_intersecting'
              ? 'Fläche ungültig — selbstschneidende Polygone sind nicht erlaubt.'
              : 'Fläche ungültig — mindestens 3 Punkte mit Fläche nötig.',
          );
        } else {
          const roomNext =
            activeFloorLevel !== null && activeFloorLevel !== 0
              ? { ...built.room, floorLevel: activeFloorLevel }
              : built.room;
          ctx.commit(applyMapEdit(workingDoc, { op: 'add_room', room: roomNext }), true);
          ctx.setAreaDraft([]);
          ctx.setAreaHint(null);
        }
      } else {
        ctx.setAreaHint('Noch mindestens 3 Punkte setzen, dann Doppelklick zum Schließen.');
      }
      return;
    }
    const snapThreshold = 12 / ctx.camRef.current.pixelsPerUnit;
    const candidates = [
      ...ctx.areaDraftRef.current,
      ...workingDoc.rooms.flatMap((r) => (r.points ? [...r.points] : [])),
    ];
    const snapped = snapPointToCandidates(
      snapPointToGrid([p.x, p.y], Math.max(snapThreshold * 0.25, 0.5)),
      candidates,
      snapThreshold,
    );
    ctx.setAreaDraft((prev) => [...prev, snapped]);
    ctx.setAreaHint('Weiter klicken · Doppelklick / Enter schließt · Escape bricht ab');
    ctx.refresh();
    return;
  }

  if (ctx.tool === 'select') {
    const additive = e.shiftKey;
    const thr = 12 / ctx.camRef.current.pixelsPerUnit;
    const layers = workingDoc.layers;
    const hitProbe =
      (canHitFeature(layers, null, 'object') && pickObjectAt(activeFloorWorkingDoc, p.x, p.y)) ||
      (canHitFeature(layers, null, 'door') && pickDoorAt(activeFloorWorkingDoc, p.x, p.y, thr)) ||
      (canHitFeature(layers, null, 'wall') && pickWallAt(activeFloorWorkingDoc, p.x, p.y, thr)) ||
      (canHitFeature(layers, null, 'stroke') && pickStrokeAt(activeFloorWorkingDoc, p.x, p.y, thr)) ||
      (canHitFeature(layers, null, 'room') && pickRoomAt(activeFloorWorkingDoc, p.x, p.y));
    if (!hitProbe) {
      ctx.dragRef.current = { mode: 'marquee', start: { x: p.x, y: p.y } };
      ctx.setMarqueeLive({ x: p.x, y: p.y, w: 0, h: 0 });
      if (!additive) ctx.setSelectedIds([]);
      return;
    }
    const hit = pickObjectAt(activeFloorWorkingDoc, p.x, p.y);
    if (hit) {
      if (!canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'object', { forEdit: true })) return;
      ctx.selectFeature(hit.id, additive);
      if (!additive) {
        ctx.startEditBatch();
        ctx.dragRef.current = { mode: 'move_object', id: hit.id, ox: hit.x, oy: hit.y, sx: p.x, sy: p.y };
      }
      return;
    }
    const vtxThreshold = 14 / ctx.camRef.current.pixelsPerUnit;
    for (let ri = activeFloorWorkingDoc.rooms.length - 1; ri >= 0; ri -= 1) {
      const room = activeFloorWorkingDoc.rooms[ri];
      if (room.id === 'w.ocean') continue;
      if (!canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'room', { forEdit: true })) break;
      const vtx = pickRoomVertexAt(room, p.x, p.y, vtxThreshold);
      if (vtx >= 0) {
        ctx.selectFeature(room.id, additive);
        if (!additive) {
          ctx.startEditBatch();
          ctx.dragRef.current = { mode: 'move_room_vertex', id: room.id, index: vtx };
        }
        return;
      }
    }
    const strokeHit = pickStrokeAt(activeFloorWorkingDoc, p.x, p.y, thr);
    if (strokeHit && canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'stroke', { forEdit: true })) {
      const pts = strokeHit.roadMeta ? strokeHit.roadMeta.controlPoints : strokeHit.points;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pts.length; i += 1) {
        const d = Math.hypot(pts[i][0] - p.x, pts[i][1] - p.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      ctx.selectFeature(strokeHit.id, additive);
      if (!additive) {
        ctx.startEditBatch();
        ctx.dragRef.current = { mode: 'move_stroke_point', id: strokeHit.id, index: bestIdx };
      }
      return;
    }
    const doorHit = pickDoorAt(activeFloorWorkingDoc, p.x, p.y, thr);
    if (doorHit && canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'door', { forEdit: true })) {
      ctx.selectFeature(doorHit.id, additive);
      return;
    }
    const wallHit = pickWallAt(activeFloorWorkingDoc, p.x, p.y, thr);
    if (wallHit && canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'wall', { forEdit: true })) {
      const ep = pickWallEndpoint(wallHit, p.x, p.y, 14 / ctx.camRef.current.pixelsPerUnit);
      ctx.selectFeature(wallHit.id, additive);
      if (!additive && (ep === 1 || ep === 2)) {
        ctx.startEditBatch();
        ctx.dragRef.current = { mode: 'move_wall_endpoint', id: wallHit.id, endpoint: ep };
      }
      return;
    }
    const roomHit = pickRoomAt(activeFloorWorkingDoc, p.x, p.y);
    if (roomHit && roomHit.id !== 'w.ocean' && canHitFeature(workingDoc.layers, workingDoc.layerLocks, 'room', { forEdit: true })) {
      ctx.selectFeature(roomHit.id, additive);
      if (additive) return;
      if (!roomHit.points) {
        const cornerDist = Math.hypot(roomHit.x + roomHit.w - p.x, roomHit.y + roomHit.h - p.y);
        if (cornerDist <= 14 / ctx.camRef.current.pixelsPerUnit) {
          ctx.startEditBatch();
          ctx.dragRef.current = { mode: 'resize_room', id: roomHit.id, ox: roomHit.x, oy: roomHit.y, ow: roomHit.w, oh: roomHit.h, sx: p.x, sy: p.y };
          return;
        }
      }
      ctx.startEditBatch();
      ctx.dragRef.current = { mode: 'move_room', id: roomHit.id, ox: roomHit.x, oy: roomHit.y, sx: p.x, sy: p.y };
      return;
    }
    ctx.setSelectedIds([]);
    ctx.dragRef.current = { mode: 'pan', px: p.px, py: p.py, cam: ctx.camRef.current };
    return;
  }

  if (ctx.tool === 'road' && material !== 'wasser' && ctx.roadDraftRef && ctx.setRoadDraft && ctx.setRoadCursor) {
    if (!ctx.canEditFeatureKind(workingDoc, 'stroke')) return;
    if (e.detail >= 2) {
      const pts = ctx.roadDraftRef.current;
      if (pts.length >= 2) {
        ctx.roadDraftRef.current = [];
        ctx.commit(commit2dSplineRoad(workingDoc, uid(), pts, ctx.brushWidth(), activeFloorLevel), true);
        ctx.setRoadDraft([]);
        ctx.setRoadCursor(null);
      }
      return;
    }
    const built = build2dSplineRoadPreview(workingDoc, ctx.roadDraftRef.current, [p.x, p.y], ctx.brushWidth(), !e.shiftKey);
    ctx.roadDraftRef.current = built.effectiveControlPoints;
    ctx.setRoadDraft(built.effectiveControlPoints);
    ctx.setRoadCursor(built.snappedCursor);
    ctx.refresh();
    return;
  }

  if (ctx.tool === 'brush' || ctx.tool === 'road') {
    if (!ctx.canEditFeatureKind(workingDoc, 'stroke')) return;
    const id = uid();
    const strokeMaterial = ctx.tool === 'road' ? (material === 'wasser' ? 'wasser' : 'pflaster') : material;
    const stroke = {
      id,
      material: strokeMaterial as UnifiedCanvasMaterial,
      width: ctx.tool === 'road' ? ctx.brushWidth() * 0.62 : ctx.brushWidth(),
      points: [[p.x, p.y] as const],
      ...(activeFloorLevel !== null && activeFloorLevel !== 0 ? { floorLevel: activeFloorLevel } : {}),
    };
    ctx.startEditBatch();
    ctx.commit(applyMapEdit(workingDoc, { op: 'add_stroke', stroke }), true);
    ctx.dragRef.current = { mode: 'paint', strokeId: id };
    return;
  }

  if (ctx.tool === 'room' || ctx.tool === 'wall') {
    if (!ctx.canEditFeatureKind(workingDoc, ctx.tool === 'room' ? 'room' : 'wall')) return;
    const start = snapStructurePoint(activeFloorWorkingDoc, [p.x, p.y], 12 / ctx.camRef.current.pixelsPerUnit);
    ctx.dragRef.current = {
      mode: 'shape',
      start: { x: start[0], y: start[1] },
      kind: ctx.tool === 'room' ? 'room' : 'wall',
    };
  }
}

export function handleUnifiedAtlasPointerMove(
  e: PointerEvent,
  ctx: UnifiedAtlasPointerCtx,
): void {
  const p = ctx.worldFromEvent(e);
  ctx.setCoords(`X ${p.x.toFixed(1)} · Y ${p.y.toFixed(1)}`);
  if (ctx.tool === 'road' && ctx.material !== 'wasser' && ctx.setRoadCursor) {
    ctx.setRoadCursor([p.x, p.y]);
    ctx.refresh();
  }
  const drag = ctx.dragRef.current;
  if (!drag) return;
  const { workingDoc, activeFloorWorkingDoc } = ctx;
  if (drag.mode === 'pan') {
    ctx.camRef.current = atlasPanBy(drag.cam, { x: p.px - drag.px, y: p.py - drag.py });
    ctx.refresh();
    return;
  }
  if (drag.mode === 'move_object') {
    ctx.onDocChange(applyMapEdit(workingDoc, { op: 'move_object', id: drag.id, x: drag.ox + (p.x - drag.sx), y: drag.oy + (p.y - drag.sy) }));
    ctx.refresh();
    return;
  }
  if (drag.mode === 'move_room') {
    ctx.onDocChange(applyMapEdit(workingDoc, { op: 'move_room', id: drag.id, x: drag.ox + (p.x - drag.sx), y: drag.oy + (p.y - drag.sy) }));
    ctx.refresh();
    return;
  }
  if (drag.mode === 'move_room_vertex') {
    ctx.onDocChange(applyMapEdit(workingDoc, { op: 'move_room_vertex', id: drag.id, index: drag.index, x: p.x, y: p.y }));
    ctx.refresh();
    return;
  }
  if (drag.mode === 'move_stroke_point') {
    const target = workingDoc.strokes.find((s) => s.id === drag.id);
    if (target?.roadMeta) {
      const hf = workingDoc.heightfield && !workingDoc.heightfield.biomeOnly ? workingDoc.heightfield : null;
      ctx.onDocChange(moveAtlasRoadControlPoint(workingDoc, drag.id, drag.index, p.x, p.y, {
        sampleY: (wx, wz) => (hf ? sampleHeightfield(hf, wx, wz) : 0),
        waterLevel: hf?.waterLevel ?? 0,
      }));
    } else {
      ctx.onDocChange(applyMapEdit(workingDoc, { op: 'move_stroke_point', id: drag.id, index: drag.index, x: p.x, y: p.y }));
    }
    ctx.refresh();
    return;
  }
  if (drag.mode === 'move_wall_endpoint') {
    const wall = activeFloorWorkingDoc.walls.find((w) => w.id === drag.id);
    if (!wall) return;
    const snapped = snapStructurePoint(activeFloorWorkingDoc, [p.x, p.y], 12 / ctx.camRef.current.pixelsPerUnit);
    ctx.onDocChange(
      applyMapEdit(workingDoc, {
        op: 'move_wall',
        id: drag.id,
        x1: drag.endpoint === 1 ? snapped[0] : wall.x1,
        y1: drag.endpoint === 1 ? snapped[1] : wall.y1,
        x2: drag.endpoint === 2 ? snapped[0] : wall.x2,
        y2: drag.endpoint === 2 ? snapped[1] : wall.y2,
      }),
    );
    ctx.refresh();
    return;
  }
  if (drag.mode === 'resize_room') {
    ctx.onDocChange(applyMapEdit(workingDoc, { op: 'resize_room', id: drag.id, w: Math.max(0.5, drag.ow + (p.x - drag.sx)), h: Math.max(0.5, drag.oh + (p.y - drag.sy)) }));
    ctx.refresh();
    return;
  }
  if (drag.mode === 'paint') {
    const stroke = workingDoc.strokes.find((s) => s.id === drag.strokeId);
    const last = stroke?.points[stroke.points.length - 1];
    if (last && (p.x - last[0]) ** 2 + (p.y - last[1]) ** 2 < (2 / ctx.camRef.current.pixelsPerUnit) ** 2) return;
    ctx.onDocChange(applyMapEdit(workingDoc, { op: 'append_stroke_point', id: drag.strokeId, x: p.x, y: p.y }));
    ctx.refresh();
    return;
  }
  if (drag.mode === 'height') {
    ctx.onDocChange(
      applyMapEdit(workingDoc, {
        op: 'paint_heightfield',
        stroke: {
          mode: drag.heightMode,
          x: p.x,
          z: p.y,
          radius: Math.max(8, ctx.brushWidth() * 1.2),
          strength: drag.heightMode === 'smooth' ? 0.55 : 1.4,
          ...(drag.heightMode === 'flatten' ? { targetHeight: drag.flattenTargetHeight ?? 0 } : {}),
        },
      }),
    );
    ctx.refresh();
    return;
  }
  if (drag.mode === 'shape') {
    ctx.refresh();
    return;
  }
  if (drag.mode === 'locate' || drag.mode === 'marquee') {
    ctx.setMarqueeLive({ x: Math.min(drag.start.x, p.x), y: Math.min(drag.start.y, p.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) });
    ctx.refresh();
  }
}

export function handleUnifiedAtlasPointerUp(
  e: PointerEvent,
  ctx: UnifiedAtlasPointerCtx,
): void {
  const drag = ctx.dragRef.current;
  const p = ctx.worldFromEvent(e);
  if (drag?.mode === 'locate') {
    const minX = Math.min(drag.start.x, p.x);
    const minY = Math.min(drag.start.y, p.y);
    const maxX = Math.max(drag.start.x, p.x);
    const maxY = Math.max(drag.start.y, p.y);
    const min = 4 / ctx.camRef.current.pixelsPerUnit;
    ctx.dragRef.current = null;
    ctx.setMarqueeLive(null);
    if (maxX - minX > min && maxY - minY > min) ctx.onLocateCommit?.({ minX, minY, maxX, maxY });
    ctx.refresh();
    return;
  }
  if (drag?.mode === 'marquee') {
    const x = Math.min(drag.start.x, p.x);
    const y = Math.min(drag.start.y, p.y);
    const w = Math.abs(p.x - drag.start.x);
    const h = Math.abs(p.y - drag.start.y);
    const min = 4 / ctx.camRef.current.pixelsPerUnit;
    if (ctx.tool === 'select' && !ctx.marqueeArmedRef.current) {
      if (w > min && h > min) {
        const hits = featuresInRect(ctx.activeFloorWorkingDoc, { x, y, w, h }, ctx.activeFloorWorkingDoc.layers);
        ctx.setSelectedIds(hits.map((f) => f.id));
      }
      ctx.setMarqueeLive(null);
      ctx.dragRef.current = null;
      try {
        ctx.stageRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      ctx.refresh();
      return;
    }
    if (w > min && h > min) {
      ctx.setPlacePin({ x: x + w / 2, y: y + h / 2 });
      ctx.setMarqueeLive({ x, y, w, h });
    } else {
      ctx.setPlacePin({ x: p.x, y: p.y });
      ctx.setMarqueeLive(null);
    }
    ctx.setMarqueeArmed(false);
    ctx.setPinArmed(false);
    ctx.setPlaceError(null);
    ctx.dragRef.current = null;
    try {
      ctx.stageRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    ctx.refresh();
    return;
  }
  if (drag?.mode === 'shape') {
    const min = 9 / ctx.camRef.current.pixelsPerUnit;
    const snapT = 12 / ctx.camRef.current.pixelsPerUnit;
    const { workingDoc, activeFloorWorkingDoc, activeFloorLevel, material } = ctx;
    if (drag.kind === 'room') {
      if (ctx.canEditFeatureKind(workingDoc, 'room')) {
        const x = Math.min(drag.start.x, p.x);
        const y = Math.min(drag.start.y, p.y);
        const w = Math.abs(p.x - drag.start.x);
        const h = Math.abs(p.y - drag.start.y);
        if (w > min && h > min) {
          ctx.commit(
            applyMapEdit(workingDoc, {
              op: 'add_room',
              room: { id: uid(), x, y, w, h, material, ...(activeFloorLevel !== null && activeFloorLevel !== 0 ? { floorLevel: activeFloorLevel } : {}) },
            }),
            true,
          );
        }
      }
    } else if (ctx.canEditFeatureKind(workingDoc, 'wall') && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > min) {
      const a = snapStructurePoint(activeFloorWorkingDoc, [drag.start.x, drag.start.y], snapT);
      const b = snapStructurePoint(activeFloorWorkingDoc, [p.x, p.y], snapT);
      ctx.commit(
        applyMapEdit(workingDoc, {
          op: 'add_wall',
          wall: { id: uid(), x1: a[0], y1: a[1], x2: b[0], y2: b[1], width: ctx.brushWidth() * 0.18, ...(activeFloorLevel !== null && activeFloorLevel !== 0 ? { floorLevel: activeFloorLevel } : {}) },
        }),
        true,
      );
    }
  }
  ctx.endEditBatch();
  ctx.dragRef.current = null;
  try {
    ctx.stageRef.current?.releasePointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  ctx.refresh();
}

export function handleUnifiedAtlasDoubleClick(params: {
  readonly px: number;
  readonly py: number;
  readonly x: number;
  readonly y: number;
  readonly isDemo: boolean;
  readonly tool: string;
  readonly camPixelsPerUnit: number;
  readonly placeNav: readonly {
    readonly located: boolean;
    readonly focusRect: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
  }[];
  readonly mapWorldRect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly zoomInAt: (px: number, py: number, nextPpu: number) => void;
  readonly goToRect: (rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }) => void;
  readonly demoFallbackRect: (x: number, y: number) => {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}): void {
  if (!params.isDemo) {
    if (params.tool !== 'hand' && params.tool !== 'select') return;
    params.zoomInAt(params.px, params.py, params.camPixelsPerUnit * 2);
    return;
  }
  if (params.placeNav.length > 0) {
    const hits = params.placeNav
      .filter(
        (n) =>
          n.located &&
          params.x >= n.focusRect.x &&
          params.x <= n.focusRect.x + n.focusRect.width &&
          params.y >= n.focusRect.y &&
          params.y <= n.focusRect.y + n.focusRect.height,
      )
      .sort((a, b) => a.focusRect.width - b.focusRect.width);
    if (hits[0]) {
      params.goToRect(hits[0].focusRect);
      return;
    }
    params.goToRect(params.mapWorldRect);
    return;
  }
  params.goToRect(params.demoFallbackRect(params.x, params.y));
}
