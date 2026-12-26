/**
 * useUnifiedAtlas2dCamera — 2D camera fit, fly-to, ResizeObserver, nav view sync,
 * and wheel zoom logic extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/useUnifiedAtlas2dCamera.ts
 */
import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import {
  atlasSpanFromScale,
  wheelRequestsHierarchyBack,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  atlasFitCamera,
  atlasZoomAt,
  type AtlasCamera,
  type AtlasRect,
} from '../../../../domains/world/map';
import { PRODUCT_WORLD_RECT, easing } from './unifiedAtlasTypes';
import { WORLD_RECT } from './eldoria-scene';

export function useUnifiedAtlas2dCamera({
  stageRef,
  camRef,
  fitRef,
  animRef,
  docRef,
  workingDoc,
  basemapUrl,
  mapKey,
  surfaceMode,
  viewport,
  setViewport,
  navRestoreView,
  navPendingFocus,
  onNavPendingFocusConsumed,
  onNavViewChange,
  onHierarchyBack,
  refresh,
}: {
  readonly stageRef: RefObject<HTMLDivElement | null>;
  readonly camRef: MutableRefObject<AtlasCamera>;
  readonly fitRef: MutableRefObject<number>;
  readonly animRef: MutableRefObject<number | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly basemapUrl: string | null;
  readonly mapKey: string;
  readonly surfaceMode: '3d' | '2d';
  readonly viewport: { readonly width: number; readonly height: number };
  readonly setViewport: (v: { width: number; height: number }) => void;
  readonly navRestoreView: {
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
  } | null;
  readonly navPendingFocus: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly onNavPendingFocusConsumed?: () => void;
  readonly onNavViewChange?: (view: {
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode: 'ortho-topdown';
  }) => void;
  readonly onHierarchyBack?: () => void;
  readonly refresh: () => void;
}) {
  const minPixelsPerUnit = useCallback(() => {
    const fit = Math.max(0.05, fitRef.current);
    if (typeof basemapUrl === 'string' && basemapUrl.trim()) {
      const overview = viewport.height > 0 ? viewport.height / (2 * 1100) : fit * 0.45;
      return Math.min(fit * 0.55, Math.max(0.05, overview));
    }
    return fit * 0.7;
  }, [basemapUrl, fitRef, viewport.height]);

  const goToRect = useCallback(
    (rect: AtlasRect, duration = 650, onComplete?: () => void) => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
      const computed = Math.min(
        (viewport.width - 120) / Math.max(1, rect.width),
        (viewport.height - 115) / Math.max(1, rect.height),
      );
      const targetScale = Math.min(Math.max(computed, minPixelsPerUnit()), 320);
      const start = {
        x: camRef.current.center.x,
        y: camRef.current.center.y,
        s: camRef.current.pixelsPerUnit,
        t: performance.now(),
      };
      const dest = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const ms = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : duration;
      const frame = (now: number) => {
        const t = ms > 0 ? easing(Math.min(1, (now - start.t) / ms)) : 1;
        camRef.current = {
          center: {
            x: start.x + (dest.x - start.x) * t,
            y: start.y + (dest.y - start.y) * t,
          },
          pixelsPerUnit: Math.exp(
            Math.log(start.s) + (Math.log(targetScale) - Math.log(start.s)) * t,
          ),
        };
        refresh();
        if (t < 1) animRef.current = requestAnimationFrame(frame);
        else {
          animRef.current = null;
          onComplete?.();
        }
      };
      animRef.current = requestAnimationFrame(frame);
    },
    [animRef, camRef, minPixelsPerUnit, refresh, viewport.height, viewport.width],
  );

  const onNavViewChangeRef = useRef(onNavViewChange);
  onNavViewChangeRef.current = onNavViewChange;

  const reportNavView = useCallback(() => {
    if (surfaceMode === '3d') return;
    if (!onNavViewChangeRef.current || viewport.height <= 0) return;
    onNavViewChangeRef.current({
      centerX: camRef.current.center.x,
      centerY: camRef.current.center.y,
      span: atlasSpanFromScale(camRef.current.pixelsPerUnit, viewport.height),
      mode: 'ortho-topdown',
    });
  }, [camRef, surfaceMode, viewport.height]);

  useEffect(() => {
    if (!navRestoreView || viewport.height <= 0) return;
    const ppu = Math.max(
      minPixelsPerUnit(),
      Math.min(320, viewport.height / (2 * Math.max(0.5, navRestoreView.span))),
    );
    camRef.current = {
      center: { x: navRestoreView.centerX, y: navRestoreView.centerY },
      pixelsPerUnit: ppu,
    };
    refresh();
  }, [camRef, mapKey, minPixelsPerUnit, navRestoreView, refresh, viewport.height]);

  useEffect(() => {
    if (!navPendingFocus) return;
    goToRect(
      {
        x: navPendingFocus.x,
        y: navPendingFocus.y,
        width: navPendingFocus.width,
        height: navPendingFocus.height,
      },
      650,
      () => onNavPendingFocusConsumed?.(),
    );
  }, [goToRect, navPendingFocus, onNavPendingFocusConsumed]);

  useEffect(() => {
    reportNavView();
    return () => reportNavView();
  }, [mapKey, reportNavView]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const width = Math.max(220, r.width);
      const height = Math.max(220, r.height);
      setViewport({ width, height });
      const bounds = docRef.current.demoSeed !== false ? WORLD_RECT : PRODUCT_WORLD_RECT;
      const fit = atlasFitCamera(bounds, { width, height }, 48);
      const prevFit = fitRef.current;
      fitRef.current = fit.pixelsPerUnit;
      if (camRef.current.pixelsPerUnit <= 1.01 || prevFit <= 0) {
        camRef.current = fit;
      } else {
        camRef.current = {
          ...camRef.current,
          pixelsPerUnit: camRef.current.pixelsPerUnit * (fit.pixelsPerUnit / prevFit),
        };
      }
      refresh();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [camRef, docRef, fitRef, refresh, setViewport, stageRef, surfaceMode]);

  const productWorldFitDoneRef = useRef(false);
  useEffect(() => {
    productWorldFitDoneRef.current = false;
  }, [workingDoc.demoSeed, mapKey]);

  useEffect(() => {
    if (workingDoc.demoSeed !== false) return;
    if (productWorldFitDoneRef.current) return;
    if (viewport.width < 220 || viewport.height < 220) return;
    if (navRestoreView) {
      productWorldFitDoneRef.current = true;
      return;
    }
    const fit = atlasFitCamera(PRODUCT_WORLD_RECT, viewport, 48);
    fitRef.current = fit.pixelsPerUnit;
    if (typeof basemapUrl === 'string' && basemapUrl.trim() && viewport.height > 0) {
      const overviewPpu = Math.min(fit.pixelsPerUnit, viewport.height / (2 * 1000));
      camRef.current = {
        center: {
          x: PRODUCT_WORLD_RECT.x + PRODUCT_WORLD_RECT.width / 2,
          y: PRODUCT_WORLD_RECT.y + PRODUCT_WORLD_RECT.height / 2,
        },
        pixelsPerUnit: Math.max(0.05, overviewPpu),
      };
    } else {
      camRef.current = fit;
    }
    productWorldFitDoneRef.current = true;
    refresh();
  }, [basemapUrl, camRef, fitRef, navRestoreView, refresh, viewport.height, viewport.width, workingDoc.demoSeed]);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const minPpu = minPixelsPerUnit();
    const atMinSpan = camRef.current.pixelsPerUnit <= minPpu * 1.02;
    if (onHierarchyBack && wheelRequestsHierarchyBack({ deltaY: e.deltaY, atMinSpan })) {
      onHierarchyBack();
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    camRef.current = atlasZoomAt(
      camRef.current,
      { width: viewport.width, height: viewport.height },
      cursor,
      camRef.current.pixelsPerUnit * Math.exp(-e.deltaY * 0.0019),
      minPpu,
      320,
    );
    refresh();
  };

  return { minPixelsPerUnit, goToRect, onWheel };
}
