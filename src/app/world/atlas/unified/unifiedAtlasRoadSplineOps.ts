/**
 * unifiedAtlasRoadSplineOps — 2D spline-road drawing helpers (live ghost preview,
 * 90°/junction snap guides, double-click commit, and demolish-with-smoothing) (#1500 / #1485).
 * Location: src/app/world/atlas/unified/unifiedAtlasRoadSplineOps.ts
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAtlasCityBlueprintSurfaceActive } from './atlasThreeKeyboard';
import { uid } from './unifiedAtlasTypes';
import {
  ATLAS_ROAD_PRESETS,
  buildAtlasRoadPreview,
  commitAtlasSplineRoad,
  demolishAtlasSplineRoadWithSmoothing,
  sampleHeightfield,
  type AtlasRoadPreviewResult,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';

export function use2dRoadSplineState(
  tool: string,
  doc: UnifiedCanvasDoc,
  widthWu: number,
  onCommit: (id: string, controlPoints: readonly (readonly [number, number])[]) => void,
) {
  const [draft, setDraft] = useState<readonly (readonly [number, number])[]>([]);
  const [cursor, setCursor] = useState<readonly [number, number] | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const preview = useMemo<AtlasRoadPreviewResult | null>(() => {
    if (tool !== 'road' || (draft.length === 0 && !cursor)) return null;
    return build2dSplineRoadPreview(doc, draft, cursor, widthWu, true);
  }, [tool, doc, draft, cursor, widthWu]);
  useEffect(() => {
    if (tool !== 'road') {
      if (draftRef.current.length > 0) setDraft([]);
      setCursor(null);
    }
  }, [tool]);
  useEffect(() => {
    if (tool !== 'road') return;
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.defaultPrevented) return;
      if (isAtlasCityBlueprintSurfaceActive(ev.target as HTMLElement | null)) return;
      if ((ev.target as HTMLElement | null)?.closest('input,textarea,select,button,[contenteditable="true"],[role="dialog"],[role="listbox"],[role="menu"],[role="slider"]')) return;
      if (ev.key === 'Escape') {
        draftRef.current = [];
        setDraft([]);
        setCursor(null);
      } else if (ev.key === 'Backspace' && draftRef.current.length > 0) {
        ev.preventDefault();
        const nextPts = draftRef.current.slice(0, -1);
        draftRef.current = nextPts;
        setDraft(nextPts);
      } else if (ev.key === 'Enter' && draftRef.current.length >= 2) {
        ev.preventDefault();
        const committed = draftRef.current;
        draftRef.current = [];
        onCommit(uid(), committed);
        setDraft([]);
        setCursor(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, onCommit]);
  return { draft, draftRef, setDraft, setCursor, preview };
}

export function build2dSplineRoadPreview(
  doc: UnifiedCanvasDoc,
  draftPoints: readonly (readonly [number, number])[],
  cursor: readonly [number, number] | null,
  widthWu: number,
  orthoSnapEnabled: boolean,
): AtlasRoadPreviewResult {
  const kind = widthWu >= 11 ? 'avenue' : widthWu >= 5.5 ? 'street' : 'alley';
  const hf = doc.heightfield && !doc.heightfield.biomeOnly ? doc.heightfield : null;
  return buildAtlasRoadPreview(draftPoints, cursor, doc.strokes, {
    kind,
    curveMode: 'curve',
    snapRadiusWu: Math.max(6, widthWu * 0.9),
    orthoSnapEnabled,
    junctionSnapEnabled: true,
    sampleY: (wx, wz) => (hf ? sampleHeightfield(hf, wx, wz) : 0),
    waterLevel: hf?.waterLevel ?? 0,
  });
}

export function commit2dSplineRoad(
  doc: UnifiedCanvasDoc,
  id: string,
  controlPoints: readonly (readonly [number, number])[],
  widthWu: number,
  floorLevel: number | null,
): UnifiedCanvasDoc {
  const kind = widthWu >= 11 ? 'avenue' : widthWu >= 5.5 ? 'street' : 'alley';
  const hf = doc.heightfield && !doc.heightfield.biomeOnly ? doc.heightfield : null;
  return commitAtlasSplineRoad(doc, {
    id,
    controlPoints,
    kind,
    curveMode: 'curve',
    verge: ATLAS_ROAD_PRESETS[kind].defaultVerge,
    ...(floorLevel !== null && floorLevel !== 0 ? { floorLevel } : {}),
    sampleY: (wx, wz) => (hf ? sampleHeightfield(hf, wx, wz) : 0),
    waterLevel: hf?.waterLevel ?? 0,
  });
}

export function erase2dStrokeSmart(doc: UnifiedCanvasDoc, strokeId: string): UnifiedCanvasDoc {
  const target = doc.strokes.find((s) => s.id === strokeId);
  if (target?.roadMeta) {
    return demolishAtlasSplineRoadWithSmoothing(doc, strokeId);
  }
  return { ...doc, strokes: doc.strokes.filter((s) => s.id !== strokeId), demoSeed: false };
}

export function drawRoadPreviewOverlay2d(
  ctx: CanvasRenderingContext2D,
  preview: AtlasRoadPreviewResult,
  widthWu: number,
  pixelsPerUnit: number,
): void {
  const inv = 1 / Math.max(0.2, pixelsPerUnit);
  ctx.save();
  // Snap guide lines (90° / tangent / junction)
  ctx.strokeStyle = '#DBA038';
  ctx.lineWidth = 1.5 * inv;
  ctx.setLineDash([6 * inv, 4 * inv]);
  for (const g of preview.guideLines) {
    ctx.beginPath();
    ctx.moveTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Ghost road ribbon
  if (preview.previewPoints.length >= 2) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = preview.hasSharpCornerWarning ? 'rgba(212,78,74,0.68)' : 'rgba(9,125,146,0.65)';
    ctx.lineWidth = Math.max(2, widthWu);
    ctx.beginPath();
    ctx.moveTo(preview.previewPoints[0]![0], preview.previewPoints[0]![1]);
    for (let i = 1; i < preview.previewPoints.length; i += 1) {
      ctx.lineTo(preview.previewPoints[i]![0], preview.previewPoints[i]![1]);
    }
    ctx.stroke();
  }

  // Water bridge spans highlighted in Gold
  if (preview.bridgeSpans.length > 0) {
    ctx.strokeStyle = '#DBA038';
    ctx.lineWidth = Math.max(3, widthWu + 2);
    for (const bs of preview.bridgeSpans) {
      ctx.beginPath();
      ctx.moveTo(bs.startX, bs.startZ);
      ctx.lineTo(bs.endX, bs.endZ);
      ctx.stroke();
    }
  }

  // Control-point handles
  ctx.fillStyle = '#DBA038';
  ctx.strokeStyle = '#030508';
  ctx.lineWidth = 1.2 * inv;
  for (const cp of preview.effectiveControlPoints) {
    ctx.beginPath();
    ctx.arc(cp[0], cp[1], 4.5 * inv, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
