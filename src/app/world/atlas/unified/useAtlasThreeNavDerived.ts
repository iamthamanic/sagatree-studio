import { useEffect, useMemo, type MutableRefObject } from 'react';
import {
  deriveZoomLayerHierarchyState,
  resolveWorldCalibrationMetersPerUnit,
  type AtlasMapScale,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavTree } from '../../../../domains/world/places';
import { formatAtlasTruthfulScaleHud, type AtlasThreeCameraMode } from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeWorkstationProps } from './atlasThreeWorkstationTypes';

export interface UseAtlasThreeNavDerivedArgs {
  readonly mapKey: string;
  readonly mapScale: AtlasMapScale;
  readonly metersPerUnit: number | null | undefined;
  readonly externalNav: AtlasWebglNavTree | null | undefined;
  readonly worldSceneGraph: AtlasThreeWorkstationProps['worldSceneGraph'];
  readonly terraConaEnabled: boolean;
  readonly terraConaInteriorTitle: string | null | undefined;
  readonly onBackToTerraConaCity: (() => void) | undefined;
  readonly isChildDocumentEditMode: boolean;
  readonly activePlaceId: string | null | undefined;
  readonly zoomActiveMapId: string | null;
  readonly zoomLayerStateRef: MutableRefObject<AtlasZoomLayerState>;
  readonly focusIntent: AtlasWorldFocusIntent | null;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly cameraMode: AtlasThreeCameraMode;
  readonly hudPitchRad: number;
  readonly hudSpan: number;
  readonly layersOpen: boolean;
  readonly layersScrollRef: MutableRefObject<HTMLDivElement | null>;
  readonly prevLayersOpenRef: MutableRefObject<boolean>;
  readonly lastAutoScrolledPlaceRef: MutableRefObject<string | null>;
}

export function useAtlasThreeNavDerived(args: UseAtlasThreeNavDerivedArgs) {
  const {
    mapKey,
    mapScale,
    metersPerUnit,
    externalNav,
    worldSceneGraph,
    terraConaEnabled,
    terraConaInteriorTitle,
    onBackToTerraConaCity,
    isChildDocumentEditMode,
    activePlaceId,
    zoomActiveMapId,
    zoomLayerStateRef,
    focusIntent,
    canvasRef,
    cameraMode,
    hudPitchRad,
    hudSpan,
    layersOpen,
    layersScrollRef,
    prevLayersOpenRef,
    lastAutoScrolledPlaceRef,
  } = args;

  const mapIdByPlaceId = useMemo(
    () => new Map((externalNav?.nodes ?? []).map((n) => [n.id, n.primaryMapId] as const)),
    [externalNav],
  );
  const navNodeById = useMemo(
    () => new Map((externalNav?.nodes ?? []).map((n) => [n.id, n] as const)),
    [externalNav],
  );
  // SCM-05 / SCM-07: camera-/LOD-driven layer indicator derived purely from AtlasWorldScenePlan.
  // In explicit single-document edit mode (`isChildDocumentEditMode`), lock strictly to the
  // edited map document's true owner (`activeDocMapId`) so child landmarks sharing the same map
  // (e.g. Whisper Road / Marktplatz) can NEVER hijack the `Ebenen` badge.
  const activeDocMapId = useMemo(() => mapKey.split(':')[0] || null, [mapKey]);
  const zoomLayerState: AtlasZoomLayerState = useMemo(
    () =>
      deriveZoomLayerHierarchyState({
        activeEditorMapId: isChildDocumentEditMode ? activeDocMapId : zoomActiveMapId,
        worldRootMapId: externalNav?.worldPrimaryMapId ?? null,
        worldLabelDe: externalNav?.worldLabel ?? 'Welt',
        nodes: (externalNav?.nodes ?? []).map((n) => ({
          id: n.id,
          label: n.label,
          sub: n.sub,
          parentId: n.parentId,
          primaryMapId: n.primaryMapId,
        })),
        fallbackPlaceId: activePlaceId,
      }),
    [activeDocMapId, activePlaceId, externalNav, isChildDocumentEditMode, zoomActiveMapId],
  );
  zoomLayerStateRef.current = zoomLayerState;

  /** Honest empty/generating gate: settlement map with no stamps (world-HF stand-in). */
  const emptySettlementNotice = useMemo(() => {
    if (terraConaEnabled) return null;
    if (!worldSceneGraph || worldSceneGraph.sources.length === 0) return null;
    if (hudSpan > 160) return null;
    const targetMapId =
      focusIntent?.targetMapId ?? zoomLayerState.activeMapId ?? zoomActiveMapId ?? null;
    if (!targetMapId) return null;
    const src = worldSceneGraph.sources.find((s) => s.mapId === targetMapId);
    if (!src || src.mapScale !== 'settlement' || src.look !== 'outdoor') return null;
    const hausCount = src.doc.objects.filter((o) => o.type === 'haus' || o.type === 'turm').length;
    const worldSizedHf = Boolean(
      src.doc.heightfield && !src.doc.heightfield.biomeOnly && src.doc.heightfield.cols >= 64,
    );
    const sourceTag = (src.doc as { _auenweltSource?: string })._auenweltSource;
    const isStub =
      hausCount === 0 ||
      worldSizedHf ||
      (typeof sourceTag === 'string' && sourceTag.includes('terra-cona-world'));
    if (!isStub) return null;
    const labelDe = focusIntent?.labelDe ?? zoomLayerState.activeLabelDe ?? 'Ort';
    return {
      mapId: targetMapId,
      labelDe,
      reasonDe: `„${labelDe}“ hat noch keine Siedlungsgenerierung. Die grüne Fläche ist kein Stadtplan — derzeit erzeugt UA-SETTLE-GEN nur Dornell (Straßen/Parzellen/Gebäude inkl. Herberge).`,
    };
  }, [
    focusIntent?.labelDe,
    focusIntent?.targetMapId,
    hudSpan,
    terraConaEnabled,
    worldSceneGraph,
    zoomActiveMapId,
    zoomLayerState.activeLabelDe,
    zoomLayerState.activeMapId,
  ]);

  const zoomAncestorPlaceSet = useMemo(
    () => new Set(zoomLayerState.activeBreadcrumbPlaceIds),
    [zoomLayerState.activeBreadcrumbPlaceIds],
  );
  const layersChipLabel =
    onBackToTerraConaCity && terraConaInteriorTitle
      ? terraConaInteriorTitle
      : zoomLayerState.activeLabelDe;
  const scaleHud = useMemo(() => {
    const c = canvasRef.current;
    const aspect = c && c.clientHeight > 0 ? c.clientWidth / c.clientHeight : 16 / 10;
    const isWorld =
      mapScale === 'world' && Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0);
    const rawMetersPerUnit = isWorld
      ? resolveWorldCalibrationMetersPerUnit({
          maps: worldSceneGraph!.maps,
          rootMetersPerUnit: metersPerUnit ?? null,
          activeMapId: zoomLayerState.activeMapId,
        })
      : (metersPerUnit ?? null);
    const effectiveMetersPerUnit =
      mapScale === 'interior' && rawMetersPerUnit === null ? 0.05 : rawMetersPerUnit;
    return formatAtlasTruthfulScaleHud(hudSpan, {
      isWorldSceneGraph: isWorld,
      metersPerUnit: effectiveMetersPerUnit,
      mode: cameraMode,
      pitchRad: hudPitchRad,
      aspect,
    });
  }, [cameraMode, hudPitchRad, hudSpan, mapScale, metersPerUnit, worldSceneGraph, zoomLayerState.activeMapId]);

  // C: Keep the scrollable `Ebenen` drawer aligned with the active place ONLY when
  // the drawer opens or `zoomLayerState.activePlaceId` actually changes (never per frame,
  // never scrolls the outer page, never steals keyboard focus, never alters `navSearch`).
  useEffect(() => {
    const justOpened = layersOpen && !prevLayersOpenRef.current;
    prevLayersOpenRef.current = layersOpen;
    if (!layersOpen) return;

    const targetPlaceId = zoomLayerState.activePlaceId;
    if (!targetPlaceId) return;
    if (!justOpened && lastAutoScrolledPlaceRef.current === targetPlaceId) return;

    const container = layersScrollRef.current;
    if (!container) return;

    const findActiveNode = (): HTMLElement | null => {
      const nodes = container.querySelectorAll<HTMLElement>('[data-atlas-nav-node]');
      for (const node of nodes) {
        if (node.getAttribute('data-atlas-nav-node') === targetPlaceId) {
          return node;
        }
      }
      return null;
    };

    const el = findActiveNode();
    if (!el) return;
    lastAutoScrolledPlaceRef.current = targetPlaceId;

    // Container-only `block: 'nearest'` scroll so the outer document NEVER scrolls!
    if (typeof container.getBoundingClientRect === 'function' && typeof el.getBoundingClientRect === 'function') {
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const pad = 8;
      if (cRect.height > 0 && eRect.height > 0) {
        if (eRect.top < cRect.top + pad) {
          container.scrollTop += eRect.top - (cRect.top + pad);
        } else if (eRect.bottom > cRect.bottom - pad) {
          container.scrollTop += eRect.bottom - (cRect.bottom - pad);
        }
        return;
      }
    }
    // Defensive fallback (e.g. jsdom without layout geometry)
    if (typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        /* ignore unsupported scroll options */
      }
    }
  }, [layersOpen, zoomLayerState.activePlaceId]);

  return {
    mapIdByPlaceId,
    navNodeById,
    activeDocMapId,
    zoomLayerState,
    emptySettlementNotice,
    zoomAncestorPlaceSet,
    layersChipLabel,
    scaleHud,
  };
}
