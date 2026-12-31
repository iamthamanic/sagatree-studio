/**
 * useAtlasThreeRoadSpline — Interactive 3D road-spline authoring state, live ghost preview
 * sync, keyboard shortcuts (Enter/Escape/Backspace), and demolish-with-smoothing (#1500 / #1485).
 * Location: src/app/world/atlas/unified/useAtlasThreeRoadSpline.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  ATLAS_ROAD_PRESETS,
  buildAtlasRoadPreview,
  canHitFeature,
  commitAtlasSplineRoad,
  demolishAtlasSplineRoadWithSmoothing,
  pickStrokeAt,
  sampleHeightfield,
  type AtlasMapScale,
  type AtlasRoadCurveMode,
  type AtlasRoadKind,
  type AtlasRoadPreviewResult,
  type AtlasRoadVergeKind,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  TERRA_CONA_RELIEF_WATER_LEVEL,
  sampleTerraConaBaseElevation,
  sampleTerraConaCombinedElevation,
} from '../../../../domains/world/terra-cona';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import { isAtlasCityBlueprintSurfaceActive } from './atlasThreeKeyboard';
import { uid, type AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export type AtlasThreeRoadSplineController = {
  readonly roadKind: AtlasRoadKind;
  readonly setRoadKind: (kind: AtlasRoadKind) => void;
  readonly curveMode: AtlasRoadCurveMode;
  readonly setCurveMode: (mode: AtlasRoadCurveMode) => void;
  readonly verge: AtlasRoadVergeKind;
  readonly setVerge: (verge: AtlasRoadVergeKind) => void;
  readonly orthoSnap: boolean;
  readonly setOrthoSnap: (v: boolean) => void;
  readonly junctionSnap: boolean;
  readonly setJunctionSnap: (v: boolean) => void;
  readonly draftPoints: readonly (readonly [number, number])[];
  readonly preview: AtlasRoadPreviewResult | null;
  readonly canCommit: boolean;
  readonly commitDraft: () => boolean;
  readonly undoDraftPoint: () => void;
  readonly cancelDraft: () => void;
  readonly handleCanvasPointerDown: (ev: { readonly clientX: number; readonly clientY: number; readonly detail: number; readonly button: number; readonly shiftKey: boolean }) => boolean;
  readonly handleCanvasPointerMove: (ev: { readonly clientX: number; readonly clientY: number; readonly shiftKey: boolean }) => boolean;
  readonly handleCanvasDoubleClick: () => boolean;
  readonly tryEraseRoadAtScreen: (px: number, py: number) => boolean;
};

export function useAtlasThreeRoadSpline(input: {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly doc: UnifiedCanvasDoc;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly activeTool: AtlasThreeToolId;
  readonly activeFloorLevel: number | null;
  readonly terraConaEnabled: boolean;
  readonly mapScale: AtlasMapScale;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly onCommitDocRef: MutableRefObject<(next: UnifiedCanvasDoc, recordHistory: boolean) => void>;
}): AtlasThreeRoadSplineController {
  const { runtimeRef, canvasRef, doc, docRef, activeTool, activeFloorLevel, terraConaEnabled, mapScale, canEdit, isPlayerView, onCommitDocRef } = input;
  const [roadKind, setRoadKindState] = useState<AtlasRoadKind>('street');
  const [curveMode, setCurveMode] = useState<AtlasRoadCurveMode>('curve');
  const [verge, setVerge] = useState<AtlasRoadVergeKind>(ATLAS_ROAD_PRESETS.street.defaultVerge);
  const [orthoSnap, setOrthoSnap] = useState(true);
  const [junctionSnap, setJunctionSnap] = useState(true);
  const [draftPoints, setDraftPoints] = useState<readonly (readonly [number, number])[]>([]);
  const [cursor, setCursor] = useState<readonly [number, number] | null>(null);
  const draftRef = useRef(draftPoints);
  draftRef.current = draftPoints;

  const setRoadKind = useCallback((kind: AtlasRoadKind) => {
    setRoadKindState(kind);
    setVerge(ATLAS_ROAD_PRESETS[kind].defaultVerge);
  }, []);

  const getSampleY = useCallback(() => {
    const rt = runtimeRef.current;
    const hf = docRef.current.heightfield && !docRef.current.heightfield.biomeOnly ? docRef.current.heightfield : null;
    if (rt) {
      return {
        sampleY: (wx: number, wz: number): number => rt.sampleTerrainElevation(wx, wz),
        waterLevel: terraConaEnabled && mapScale === 'world' ? TERRA_CONA_RELIEF_WATER_LEVEL : (hf?.waterLevel ?? 0),
      };
    }
    if (terraConaEnabled && mapScale === 'world') {
      return {
        sampleY: (wx: number, wz: number): number =>
          hf?.deltaMode ? sampleTerraConaCombinedElevation(hf, wx, wz) : sampleTerraConaBaseElevation(wx, wz),
        waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
      };
    }
    return {
      sampleY: (wx: number, wz: number): number => (hf ? sampleHeightfield(hf, wx, wz) : 0),
      waterLevel: hf?.waterLevel ?? 0,
    };
  }, [runtimeRef, docRef, terraConaEnabled, mapScale]);

  const preview = useMemo<AtlasRoadPreviewResult | null>(() => {
    if (activeTool !== 'road' || !canEdit || isPlayerView) return null;
    if (draftPoints.length === 0 && !cursor) return null;
    const { sampleY, waterLevel } = getSampleY();
    return buildAtlasRoadPreview(draftPoints, cursor, doc.strokes, {
      kind: roadKind,
      curveMode,
      snapRadiusWu: Math.max(6, ATLAS_ROAD_PRESETS[roadKind].widthWu * 0.9),
      orthoSnapEnabled: orthoSnap,
      junctionSnapEnabled: junctionSnap,
      sampleY,
      waterLevel,
    });
  }, [activeTool, canEdit, isPlayerView, draftPoints, cursor, doc.strokes, roadKind, curveMode, orthoSnap, junctionSnap, getSampleY]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (activeTool !== 'road' || !canEdit || isPlayerView || !preview) {
      rt.setRoadSplinePreview(null);
      return;
    }
    const { sampleY } = getSampleY();
    rt.setRoadSplinePreview({
      previewPoints: preview.previewPoints,
      controlPoints: draftPoints,
      guideLines: preview.guideLines,
      bridgeSpans: preview.bridgeSpans,
      widthWu: ATLAS_ROAD_PRESETS[roadKind].widthWu,
      verge,
      hasSharpCornerWarning: preview.hasSharpCornerWarning,
      sampleY,
    });
  }, [runtimeRef, activeTool, canEdit, isPlayerView, preview, draftPoints, roadKind, verge, getSampleY]);

  useEffect(() => {
    if (activeTool !== 'road') {
      if (draftRef.current.length > 0) setDraftPoints([]);
      setCursor(null);
      runtimeRef.current?.setRoadSplinePreview(null);
    }
  }, [activeTool, runtimeRef]);

  useEffect(() => {
    return () => {
      runtimeRef.current?.setRoadSplinePreview(null);
    };
  }, [runtimeRef]);

  const commitDraft = useCallback((): boolean => {
    const pts = draftRef.current;
    if (pts.length < 2 || !canEdit || isPlayerView) return false;
    // Clear synchronously before React re-renders to prevent double-commit on double-click / Enter.
    draftRef.current = [];
    const { sampleY, waterLevel } = getSampleY();
    const next = commitAtlasSplineRoad(docRef.current, {
      id: uid(),
      controlPoints: pts,
      kind: roadKind,
      curveMode,
      verge,
      ...(activeFloorLevel !== null && activeFloorLevel !== 0 ? { floorLevel: activeFloorLevel } : {}),
      sampleY,
      waterLevel,
    });
    if (next === docRef.current) return false;
    docRef.current = next;
    onCommitDocRef.current(next, true);
    setDraftPoints([]);
    setCursor(null);
    runtimeRef.current?.setRoadSplinePreview(null);
    return true;
  }, [canEdit, isPlayerView, getSampleY, docRef, roadKind, curveMode, verge, activeFloorLevel, onCommitDocRef, runtimeRef]);

  const undoDraftPoint = useCallback(() => setDraftPoints((prev) => prev.slice(0, -1)), []);
  const cancelDraft = useCallback(() => {
    draftRef.current = [];
    setDraftPoints([]);
    setCursor(null);
    runtimeRef.current?.setRoadSplinePreview(null);
  }, [runtimeRef]);

  useEffect(() => {
    if (activeTool !== 'road' || !canEdit || isPlayerView) return;
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.defaultPrevented) return;
      if (isAtlasCityBlueprintSurfaceActive(ev.target as HTMLElement | null)) return;
      if ((ev.target as HTMLElement | null)?.closest('input,textarea,select,button,[contenteditable="true"],[role="dialog"],[role="listbox"],[role="menu"],[role="slider"]')) return;
      if (ev.key === 'Escape') {
        cancelDraft();
      } else if (ev.key === 'Enter' && draftRef.current.length >= 2) {
        ev.preventDefault();
        commitDraft();
      } else if (ev.key === 'Backspace' && draftRef.current.length > 0) {
        ev.preventDefault();
        undoDraftPoint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, canEdit, isPlayerView, cancelDraft, commitDraft, undoDraftPoint]);

  const groundAt = useCallback((clientX: number, clientY: number): readonly [number, number] | null => {
    const rt = runtimeRef.current;
    const canvas = canvasRef.current;
    if (!rt || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const g = rt.screenToGround(clientX - rect.left, clientY - rect.top) ?? rt.screenToGround(clientX - rect.left, clientY - rect.top, 0);
    return g ? [g.x, g.z] : null;
  }, [runtimeRef, canvasRef]);

  const handleCanvasPointerDown = useCallback((ev: { readonly clientX: number; readonly clientY: number; readonly detail: number; readonly button: number; readonly shiftKey: boolean }): boolean => {
    if (activeTool !== 'road' || !canEdit || isPlayerView || ev.button !== 0) return false;
    if (ev.detail >= 2) {
      commitDraft();
      return true;
    }
    const pt = groundAt(ev.clientX, ev.clientY);
    if (!pt) return true;
    const { sampleY, waterLevel } = getSampleY();
    const built = buildAtlasRoadPreview(draftRef.current, pt, docRef.current.strokes, {
      kind: roadKind,
      curveMode,
      snapRadiusWu: Math.max(6, ATLAS_ROAD_PRESETS[roadKind].widthWu * 0.9),
      orthoSnapEnabled: ev.shiftKey ? !orthoSnap : orthoSnap,
      junctionSnapEnabled: junctionSnap,
      sampleY,
      waterLevel,
    });
    draftRef.current = built.effectiveControlPoints;
    setDraftPoints(built.effectiveControlPoints);
    setCursor(built.snappedCursor);
    return true;
  }, [activeTool, canEdit, isPlayerView, commitDraft, groundAt, getSampleY, docRef, roadKind, curveMode, orthoSnap, junctionSnap]);

  const handleCanvasPointerMove = useCallback((ev: { readonly clientX: number; readonly clientY: number; readonly shiftKey: boolean }): boolean => {
    if (activeTool !== 'road' || !canEdit || isPlayerView) return false;
    const pt = groundAt(ev.clientX, ev.clientY);
    if (pt) setCursor(pt);
    return true;
  }, [activeTool, canEdit, isPlayerView, groundAt]);

  const handleCanvasDoubleClick = useCallback((): boolean => {
    if (activeTool !== 'road' || !canEdit || isPlayerView) return false;
    return commitDraft();
  }, [activeTool, canEdit, isPlayerView, commitDraft]);

  const tryEraseRoadAtScreen = useCallback((px: number, py: number): boolean => {
    const rt = runtimeRef.current;
    if (!rt || !canEdit || isPlayerView) return false;
    if (!canHitFeature(docRef.current.layers, docRef.current.layerLocks, 'stroke', { forEdit: true })) return false;
    const g = rt.screenToGround(px, py) ?? rt.screenToGround(px, py, 0);
    if (!g) return false;
    const hit = pickStrokeAt(docRef.current, g.x, g.z, 12);
    if (!hit || !hit.roadMeta) return false;
    if (activeFloorLevel !== null && (hit.floorLevel ?? 0) !== activeFloorLevel) return false;
    const next = demolishAtlasSplineRoadWithSmoothing(docRef.current, hit.id);
    docRef.current = next;
    onCommitDocRef.current(next, true);
    return true;
  }, [runtimeRef, canEdit, isPlayerView, docRef, activeFloorLevel, onCommitDocRef]);

  return {
    roadKind, setRoadKind, curveMode, setCurveMode, verge, setVerge,
    orthoSnap, setOrthoSnap, junctionSnap, setJunctionSnap,
    draftPoints, preview, canCommit: draftPoints.length >= 2,
    commitDraft, undoDraftPoint, cancelDraft,
    handleCanvasPointerDown, handleCanvasPointerMove, handleCanvasDoubleClick, tryEraseRoadAtScreen,
  };
}
