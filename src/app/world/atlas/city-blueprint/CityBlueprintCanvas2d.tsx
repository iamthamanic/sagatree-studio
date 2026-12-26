/**
 * CityBlueprintCanvas2d — Interactive Retina Canvas2D viewport for CityBlueprintV1
 * (pan, wheel zoom up to 800%, hit-testing & +Haus / +Pin click placement).
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintCanvas2d.tsx
 */
import { useCallback, useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  projectCityBlueprintForViewer,
  type CityBlueprintLandmark,
  type CityBlueprintLot,
  type CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import { drawCityBlueprintFrame, type ParkTree } from './city-blueprint-canvas-draw';
import type {
  CityBlueprintEditMode,
  CityBlueprintLayerFlags,
  CityBlueprintMapTheme,
} from './city-blueprint-palette';

export type CityBlueprintSelectionHit =
  | { readonly kind: 'landmark'; readonly item: CityBlueprintLandmark }
  | { readonly kind: 'lot'; readonly item: CityBlueprintLot };

export function CityBlueprintCanvas2d(props: {
  readonly blueprint: CityBlueprintV1;
  readonly theme: CityBlueprintMapTheme;
  readonly isPlayerView: boolean;
  readonly canEdit: boolean;
  readonly mode: CityBlueprintEditMode;
  readonly layers: CityBlueprintLayerFlags;
  readonly selectedId: string | null;
  readonly resetSignal: number;
  readonly focusPoint?: { readonly x: number; readonly y: number; readonly seq: number } | null;
  readonly onSelect: (hit: CityBlueprintSelectionHit | null) => void;
  readonly onPlaceAt?: (wx: number, wy: number) => void;
  readonly onHoverCoord?: (wx: number, wy: number) => void;
  readonly onZoomChange?: (zoomPct: number) => void;
}) {
  const {
    blueprint,
    theme,
    isPlayerView,
    canEdit,
    mode,
    layers,
    selectedId,
    resetSignal,
    focusPoint,
    onSelect,
    onPlaceAt,
    onHoverCoord,
    onZoomChange,
  } = props;

  // Fail-closed Zero-Spoiler projection before ANY Canvas2D drawing or hit-testing.
  const projected = useMemo(
    () => projectCityBlueprintForViewer(blueprint, { isPlayerView }),
    [blueprint, isPlayerView],
  );
  const worldSize = projected.bounds.width || 1000;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ cx: worldSize * 0.5, cy: worldSize * 0.5, span: worldSize });
  const dragRef = useRef<{ sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(null);
  const rafRef = useRef<number>(0);
  const parkTreesCacheRef = useRef<Map<string, ParkTree[]>>(new Map());
  const stateRef = useRef({ projected, theme, layers, selectedId, onZoomChange });
  stateRef.current = { projected, theme, layers, selectedId, onZoomChange };

  const getTransform = useCallback(() => {
    const canvas = canvasRef.current;
    const w = canvas?.clientWidth || 500;
    const h = canvas?.clientHeight || 500;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const v = viewRef.current;
    const pxPerUnit = Math.min(w, h) / Math.max(1, v.span);
    return {
      dpr,
      w,
      h,
      pxPerUnit,
      ox: w * 0.5 - v.cx * pxPerUnit,
      oy: h * 0.5 - v.cy * pxPerUnit,
    };
  }, []);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { projected: bp, theme: tMode, layers: lyr, selectedId: selId, onZoomChange: notifyZoom } = stateRef.current;
    const { dpr, w, h, pxPerUnit, ox, oy } = getTransform();
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    drawCityBlueprintFrame({
      ctx,
      bp,
      theme: tMode,
      layers: lyr,
      selectedId: selId,
      dpr,
      w,
      h,
      pxPerUnit,
      ox,
      oy,
      parkTreesCache: parkTreesCacheRef.current,
    });
    const zoomPct = Math.round(((bp.bounds.width || 1000) / viewRef.current.span) * 100);
    canvas.dataset.cityBlueprintZoomPct = String(zoomPct);
    notifyZoom?.(zoomPct);
  }, [getTransform]);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      drawFrame();
    });
  }, [drawFrame]);

  useEffect(() => {
    viewRef.current = { cx: worldSize * 0.5, cy: worldSize * 0.5, span: worldSize };
    scheduleDraw();
  }, [projected.slug, worldSize, resetSignal, scheduleDraw]);

  useEffect(() => {
    if (!focusPoint) return;
    viewRef.current = {
      cx: focusPoint.x,
      cy: focusPoint.y,
      span: Math.min(viewRef.current.span, worldSize * 0.55),
    };
    scheduleDraw();
  }, [focusPoint, worldSize, scheduleDraw]);

  useEffect(() => {
    scheduleDraw();
  }, [projected, theme, layers, selectedId, scheduleDraw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => scheduleDraw()) : null;
    ro?.observe(canvas);
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const { pxPerUnit, ox, oy } = getTransform();
      const wx = (ev.clientX - rect.left - ox) / pxPerUnit;
      const wy = (ev.clientY - rect.top - oy) / pxPerUnit;
      const nextSpan = Math.max(worldSize / 8, Math.min(worldSize * 1.35, viewRef.current.span * (ev.deltaY > 0 ? 1.14 : 0.87)));
      const ratio = nextSpan / viewRef.current.span;
      viewRef.current = {
        cx: wx + (viewRef.current.cx - wx) * ratio,
        cy: wy + (viewRef.current.cy - wy) * ratio,
        span: nextSpan,
      };
      scheduleDraw();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro?.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [getTransform, scheduleDraw, worldSize]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const { pxPerUnit, ox, oy } = getTransform();
    return { x: (clientX - rect.left - ox) / pxPerUnit, y: (clientY - rect.top - oy) / pxPerUnit };
  };

  const hitTest = (wx: number, wy: number): CityBlueprintSelectionHit | null => {
    const { pxPerUnit } = getTransform();
    const pinTol = 14 / Math.max(0.01, pxPerUnit);
    for (let i = projected.landmarks.length - 1; i >= 0; i -= 1) {
      const lm = projected.landmarks[i]!;
      if (Math.hypot(wx - lm.x, wy - lm.y) <= Math.max(pinTol, Math.max(lm.w, lm.d) * 0.5)) {
        return { kind: 'landmark', item: lm };
      }
    }
    for (let i = projected.lots.length - 1; i >= 0; i -= 1) {
      const lot = projected.lots[i]!;
      const r = Math.max(lot.w, lot.d) * 0.58;
      if (Math.abs(wx - lot.x) <= r && Math.abs(wy - lot.y) <= r) {
        return { kind: 'lot', item: lot };
      }
    }
    return null;
  };

  const isBuildMode = canEdit && !isPlayerView && mode !== 'inspect';

  const handlePointerDown = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (ev.button !== 0) return;
    if (isBuildMode && onPlaceAt) {
      const p = toWorld(ev.clientX, ev.clientY);
      onPlaceAt(p.x, p.y);
      return;
    }
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dragRef.current = {
      sx: ev.clientX,
      sy: ev.clientY,
      cx: viewRef.current.cx,
      cy: viewRef.current.cy,
      moved: false,
    };
  };

  const handlePointerMove = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (onHoverCoord) {
      const p = toWorld(ev.clientX, ev.clientY);
      onHoverCoord(p.x, p.y);
    }
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ev.clientX - drag.sx;
    const dy = ev.clientY - drag.sy;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    const { pxPerUnit } = getTransform();
    viewRef.current = {
      ...viewRef.current,
      cx: drag.cx - dx / pxPerUnit,
      cy: drag.cy - dy / pxPerUnit,
    };
    scheduleDraw();
  };

  const handlePointerUp = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved) {
      const p = toWorld(ev.clientX, ev.clientY);
      onSelect(hitTest(p.x, p.y));
    }
  };

  return (
    <canvas
      ref={canvasRef}
      data-city-blueprint-canvas
      data-city-blueprint-slug={projected.slug}
      data-city-blueprint-lots={projected.lots.length}
      data-city-blueprint-landmarks={projected.landmarks.length}
      data-city-blueprint-player-view={isPlayerView ? 'true' : 'false'}
      aria-label={`${projected.name} 2D Stadtplan`}
      className={`block h-full w-full touch-none select-none ${isBuildMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
    />
  );
}
