/**
 * useUnifiedAtlasBasemapAssets — basemap image, tile cache, and reference image
 * loading state extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/useUnifiedAtlasBasemapAssets.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shouldRenderReferenceImageLayer, type UnifiedCanvasDoc } from '../../../../domains/world/atlas';
import { parseTerraConaTileLayer } from '../../../../domains/world/terra-cona';

export function useUnifiedAtlasBasemapAssets({
  basemapUrl,
  basemapTileLayer,
  referenceImageUrl,
  referenceImageLayer,
  surfaceMode,
  playerView,
  refresh,
}: {
  readonly basemapUrl: string | null;
  readonly basemapTileLayer: unknown;
  readonly referenceImageUrl: string | null;
  readonly referenceImageLayer: UnifiedCanvasDoc['referenceImage'];
  readonly surfaceMode: '3d' | '2d';
  readonly playerView: boolean;
  readonly refresh: () => void;
}) {
  const basemapImageRef = useRef<HTMLImageElement | null>(null);
  const [basemapReady, setBasemapReady] = useState(false);
  const basemapTileSpec = useMemo(
    () => parseTerraConaTileLayer(basemapTileLayer),
    [basemapTileLayer],
  );
  const basemapTileCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const basemapTileFailedAtRef = useRef<Map<string, number>>(new Map());
  const basemapTileInflightRef = useRef<Set<string>>(new Set());
  const basemapTileRetryTimerRef = useRef<number | null>(null);
  const [basemapTileEpoch, setBasemapTileEpoch] = useState(0);

  const scheduleBasemapTileRetry = useCallback((delayMs: number) => {
    if (typeof window === 'undefined' || basemapTileRetryTimerRef.current !== null) return;
    basemapTileRetryTimerRef.current = window.setTimeout(() => {
      basemapTileRetryTimerRef.current = null;
      setBasemapTileEpoch((n) => n + 1);
    }, Math.max(50, delayMs));
  }, []);

  useEffect(() => {
    const url = typeof basemapUrl === 'string' ? basemapUrl.trim() : '';
    if (!url) {
      basemapImageRef.current = null;
      setBasemapReady(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      basemapImageRef.current = img;
      setBasemapReady(true);
      refresh();
    };
    img.onerror = () => {
      if (cancelled) return;
      basemapImageRef.current = null;
      setBasemapReady(false);
      refresh();
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [basemapUrl, refresh]);

  useEffect(() => {
    basemapTileCacheRef.current.clear();
    basemapTileFailedAtRef.current.clear();
    basemapTileInflightRef.current.clear();
    if (basemapTileRetryTimerRef.current !== null) {
      window.clearTimeout(basemapTileRetryTimerRef.current);
      basemapTileRetryTimerRef.current = null;
    }
    setBasemapTileEpoch((n) => n + 1);
    return () => {
      if (basemapTileRetryTimerRef.current !== null) {
        window.clearTimeout(basemapTileRetryTimerRef.current);
        basemapTileRetryTimerRef.current = null;
      }
    };
  }, [basemapTileSpec]);

  const refImgElRef = useRef<HTMLImageElement | null>(null);
  const [refImgEpoch, setRefImgEpoch] = useState(0);
  const refShouldFetch2d =
    surfaceMode !== '3d' &&
    Boolean(referenceImageUrl?.trim()) &&
    shouldRenderReferenceImageLayer({
      layer: referenceImageLayer,
      isPlayerView: playerView,
      isSatelliteTopDown: false,
    });
  useEffect(() => {
    const url = refShouldFetch2d ? referenceImageUrl?.trim() || null : null;
    refImgElRef.current = null;
    setRefImgEpoch((n) => n + 1);
    if (!url) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'use-credentials';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      refImgElRef.current = img;
      setRefImgEpoch((n) => n + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      refImgElRef.current = null;
      setRefImgEpoch((n) => n + 1);
    };
    img.src = url;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      refImgElRef.current = null;
    };
  }, [refShouldFetch2d, referenceImageUrl]);

  return {
    basemapImageRef,
    basemapReady,
    basemapTileSpec,
    basemapTileCacheRef,
    basemapTileFailedAtRef,
    basemapTileInflightRef,
    basemapTileEpoch,
    setBasemapTileEpoch,
    scheduleBasemapTileRetry,
    refImgElRef,
    refImgEpoch,
  };
}
