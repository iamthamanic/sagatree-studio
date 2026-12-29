/**
 * useAtlasThreeZoneAndProps — Interactive 3D district-zone planning & street-prop
 * placement state, live Solavis ghost preview, restyle/delete with GM manual-edit
 * protection, and synchronous commit ref guard (#1500 / #1485 Slice 2).
 * Location: src/app/world/atlas/unified/useAtlasThreeZoneAndProps.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ATLAS_STREET_PROP_SPECS,
  commitDistrictZone,
  commitStreetProps,
  deleteDistrictZone,
  planStreetPropLineAlongRoad,
  planStreetPropPlacement,
  planZoneLotsAlongRoads,
  restyleDistrictZone,
  type AtlasDistrictZoneDensity,
  type AtlasDistrictZoneMode,
  type AtlasMapScale,
  type AtlasStreetPropKind,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { TerraConaStylePackId } from '../../../../domains/world/terra-cona';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export type AtlasStreetPropPlacementMode = 'single' | 'along_road';
export type AtlasStreetPropSide = 'left' | 'right' | 'both';

export type AtlasZoneStatusFeedback = {
  readonly kind: 'committed' | 'restyled' | 'deleted' | 'props_committed' | 'empty';
  readonly primaryCount: number;
  readonly protectedCount: number;
};

export function useAtlasThreeZoneAndProps(input: {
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
}) {
  const { runtimeRef, canvasRef, doc, docRef, activeTool, activeFloorLevel, terraConaEnabled, mapScale, canEdit, isPlayerView, onCommitDocRef } = input;
  const [zoneMode, setZoneMode] = useState<AtlasDistrictZoneMode>('road_strip');
  const [stylePack, setStylePack] = useState<TerraConaStylePackId>('euro-canal');
  const [density, setDensity] = useState<AtlasDistrictZoneDensity>('balanced');
  const [zoneDraftPts, setZoneDraftPts] = useState<readonly (readonly [number, number])[]>([]);
  const [hoverWorld, setHoverWorld] = useState<readonly [number, number] | null>(null);
  const [restyleTarget, setRestyleTarget] = useState<Readonly<Record<string, TerraConaStylePackId>>>({});
  const [propKind, setPropKind] = useState<AtlasStreetPropKind>('lantern');
  const [propMode, setPropMode] = useState<AtlasStreetPropPlacementMode>('single');
  const [propSide, setPropSide] = useState<AtlasStreetPropSide>('both');
  const [zoneFeedback, setZoneFeedback] = useState<AtlasZoneStatusFeedback | null>(null);
  const [propFeedback, setPropFeedback] = useState<AtlasZoneStatusFeedback | null>(null);

  const zoneSeqRef = useRef(1);
  const propSeqRef = useRef(1);
  const committingRef = useRef(false);

  const sampleElevation = useCallback(
    (wx: number, wz: number): number => runtimeRef.current?.sampleTerrainElevation(wx, wz) ?? 0,
    [runtimeRef],
  );

  // Absent heightfield / shared world terrain / Terra Cona world mode must be treated as dry, not sea-level water.
  const getTerrainPlacementOpts = useCallback((targetDoc: UnifiedCanvasDoc) => {
    const rt = runtimeRef.current;
    const waterLevel = rt
      ? rt.getTerrainWaterLevel()
      : (targetDoc.heightfield && !targetDoc.heightfield.biomeOnly)
        ? targetDoc.heightfield.waterLevel
        : (terraConaEnabled && mapScale === 'world') ? 0 : null;
    if (waterLevel === null) return {};
    return { sampleY: sampleElevation, waterLevel };
  }, [mapScale, runtimeRef, sampleElevation, terraConaEnabled]);

  const getSettlementCoordOps = useCallback(() => {
    const tr = terraConaEnabled && mapScale === 'settlement'
      ? runtimeRef.current?.getTerraConaSettlementTransform() ?? null
      : null;
    if (!tr || !Number.isFinite(tr.cityScale) || tr.cityScale <= 0) return null;
    return {
      lotScaleDivisor: tr.cityScale,
      canvasToWorld: (cx: number, cz: number) => ({
        x: tr.worldAnchorX + (cx - tr.canvasAnchorX) / tr.cityScale,
        z: tr.worldAnchorZ + (cz - tr.canvasAnchorZ) / tr.cityScale,
      }),
      worldToCanvas: (wx: number, wz: number) => ({
        x: tr.canvasAnchorX + (wx - tr.worldAnchorX) * tr.cityScale,
        z: tr.canvasAnchorZ + (wz - tr.worldAnchorZ) * tr.cityScale,
      }),
    };
  }, [mapScale, runtimeRef, terraConaEnabled]);

  const zoneOutlinePoints = useMemo(() => {
    if (activeTool !== 'zone') return [] as (readonly [number, number])[];
    return hoverWorld && zoneDraftPts.length > 0 ? [...zoneDraftPts, hoverWorld] : zoneDraftPts;
  }, [activeTool, hoverWorld, zoneDraftPts]);

  const zonePreview = useMemo(() => {
    if (activeTool !== 'zone' || zoneOutlinePoints.length < 2) return null;
    if (zoneMode === 'polygon' && zoneOutlinePoints.length < 3) return null;
    const coordOps = getSettlementCoordOps();
    const scaleMult = coordOps?.lotScaleDivisor ?? 1;
    const terrainOpts = getTerrainPlacementOpts(doc);
    return planZoneLotsAlongRoads({
      mode: zoneMode,
      points: zoneOutlinePoints,
      strokes: doc.strokes,
      stylePack,
      density,
      existingBuildings: (doc.terraConaEdits?.customBuildings ?? []).map((b) => {
        const p = coordOps ? coordOps.worldToCanvas(b.x, b.z) : { x: b.x, z: b.z };
        return { x: p.x, z: p.z, radius: 4.5 * scaleMult };
      }),
      ...terrainOpts,
      seedKey: 'preview',
    });
  }, [activeTool, density, doc, getSettlementCoordOps, getTerrainPlacementOpts, stylePack, zoneMode, zoneOutlinePoints]);

  const propPreview = useMemo(() => {
    if (activeTool !== 'prop' || !hoverWorld) return null;
    return planStreetPropPlacement({
      kind: propKind,
      x: hoverWorld[0],
      z: hoverWorld[1],
      strokes: doc.strokes,
      ...getTerrainPlacementOpts(doc),
    });
  }, [activeTool, doc, getTerrainPlacementOpts, hoverWorld, propKind]);

  // Sync live 3D Solavis ghost preview for active zone or prop tool.
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (!canEdit || isPlayerView || (activeTool !== 'zone' && activeTool !== 'prop')) {
      rt.setZonePropPreview(null);
      return;
    }
    if (activeTool === 'zone') {
      rt.setZonePropPreview(
        zoneOutlinePoints.length > 0 || (zonePreview && zonePreview.lots.length > 0)
          ? {
              zoneOutlinePoints,
              zoneClosed: zoneMode === 'polygon' && zoneOutlinePoints.length >= 3,
              zoneLots: zonePreview?.lots ?? [],
              sampleY: sampleElevation,
            }
          : null,
      );
      return;
    }
    rt.setZonePropPreview(
      propPreview
        ? {
            propMarker: {
              x: propPreview.x,
              z: propPreview.z,
              radiusWu: Math.max(1.2, ATLAS_STREET_PROP_SPECS[propKind].defaultSize * 0.65),
              valid: propPreview.valid,
            },
            sampleY: sampleElevation,
          }
        : null,
    );
  }, [activeTool, canEdit, isPlayerView, propKind, propPreview, runtimeRef, sampleElevation, zoneMode, zoneOutlinePoints, zonePreview]);

  // Clear preview & stale feedback on tool switch, permission drop, or unmount.
  useEffect(() => {
    if (activeTool !== 'zone' || !canEdit || isPlayerView) {
      setZoneDraftPts([]);
      setZoneFeedback(null);
    }
    if (activeTool !== 'prop' || !canEdit || isPlayerView) setPropFeedback(null);
    if ((activeTool !== 'zone' && activeTool !== 'prop') || !canEdit || isPlayerView) setHoverWorld(null);
  }, [activeTool, canEdit, isPlayerView]);

  useEffect(() => {
    return () => { runtimeRef.current?.setZonePropPreview(null); };
  }, [runtimeRef]);

  const pickGroundAtEvent = useCallback((ev: ReactPointerEvent<HTMLCanvasElement>): readonly [number, number] | null => {
    const canvas = canvasRef.current;
    const rt = runtimeRef.current;
    if (!canvas || !rt) return null;
    const r = canvas.getBoundingClientRect();
    const hit = rt.pickWorldPointAtScreen(ev.clientX - r.left, ev.clientY - r.top);
    return hit ? [hit.x, hit.z] : null;
  }, [canvasRef, runtimeRef]);

  const commitZone = useCallback((overridePts?: readonly (readonly [number, number])[]) => {
    if (committingRef.current || !canEdit || isPlayerView) return false;
    const pts = overridePts ?? zoneDraftPts;
    const minPts = zoneMode === 'polygon' ? 3 : 2;
    if (pts.length < minPts) return false;
    committingRef.current = true;
    try {
      const coordOps = getSettlementCoordOps();
      const terrainOpts = getTerrainPlacementOpts(docRef.current);
      const id = `zn-${Date.now().toString(36)}-${zoneSeqRef.current++}`;
      const res = commitDistrictZone(docRef.current, {
        id,
        mode: zoneMode,
        points: pts,
        stylePack,
        density,
        floorLevel: activeFloorLevel ?? 0,
        ...terrainOpts,
        ...(coordOps ?? {}),
      });
      if (res.placedCount === 0) {
        setZoneFeedback({ kind: 'empty', primaryCount: 0, protectedCount: 0 });
        return false;
      }
      docRef.current = res.doc;
      onCommitDocRef.current(res.doc, true);
      setZoneDraftPts([]);
      setZoneFeedback({ kind: 'committed', primaryCount: res.placedCount, protectedCount: 0 });
      return true;
    } finally {
      committingRef.current = false;
    }
  }, [activeFloorLevel, canEdit, density, docRef, getSettlementCoordOps, getTerrainPlacementOpts, isPlayerView, onCommitDocRef, stylePack, zoneDraftPts, zoneMode]);

  const handleRestyleZone = useCallback((zoneId: string, nextPack: TerraConaStylePackId) => {
    if (committingRef.current || !canEdit || isPlayerView) return;
    committingRef.current = true;
    try {
      const res = restyleDistrictZone(docRef.current, zoneId, nextPack);
      docRef.current = res.doc;
      onCommitDocRef.current(res.doc, true);
      setZoneFeedback({ kind: 'restyled', primaryCount: res.restyledCount, protectedCount: res.protectedCount });
    } finally {
      committingRef.current = false;
    }
  }, [canEdit, docRef, isPlayerView, onCommitDocRef]);

  const handleDeleteZone = useCallback((zoneId: string) => {
    if (committingRef.current || !canEdit || isPlayerView) return;
    committingRef.current = true;
    try {
      const res = deleteDistrictZone(docRef.current, zoneId);
      docRef.current = res.doc;
      onCommitDocRef.current(res.doc, true);
      setRestyleTarget((prev) => { const next = { ...prev }; delete next[zoneId]; return next; });
      setZoneFeedback({ kind: 'deleted', primaryCount: res.removedCount, protectedCount: res.retainedCount });
    } finally {
      committingRef.current = false;
    }
  }, [canEdit, docRef, isPlayerView, onCommitDocRef]);

  const commitPropsAtWorld = useCallback((wx: number, wz: number): boolean => {
    if (committingRef.current || !canEdit || isPlayerView) return false;
    committingRef.current = true;
    try {
      const current = docRef.current;
      const terrainOpts = getTerrainPlacementOpts(current);
      const planned = propMode === 'single'
        ? [planStreetPropPlacement({ kind: propKind, x: wx, z: wz, strokes: current.strokes, ...terrainOpts })]
        : (() => {
            const roadStrokes = current.strokes.filter((s) => Boolean(s.roadMeta && s.points.length >= 2));
            let bestStroke = roadStrokes[0] ?? null;
            let bestDist = Infinity;
            for (const s of roadStrokes) {
              for (const [px, pz] of s.points) {
                const d = Math.hypot(px - wx, pz - wz);
                if (d < bestDist) { bestDist = d; bestStroke = s; }
              }
            }
            return bestStroke
              ? planStreetPropLineAlongRoad({ kind: propKind, stroke: bestStroke, allStrokes: current.strokes, side: propSide, ...terrainOpts })
              : [];
          })();
      const valid = planned.filter((p) => p.valid);
      if (valid.length === 0) {
        setPropFeedback({ kind: 'empty', primaryCount: 0, protectedCount: 0 });
        return false;
      }
      const next = commitStreetProps(current, valid, {
        idPrefix: `prop-${Date.now().toString(36)}-${propSeqRef.current++}`,
        floorLevel: activeFloorLevel ?? 0,
      });
      docRef.current = next;
      onCommitDocRef.current(next, true);
      setPropFeedback({ kind: 'props_committed', primaryCount: valid.length, protectedCount: 0 });
      return true;
    } finally {
      committingRef.current = false;
    }
  }, [activeFloorLevel, canEdit, docRef, getTerrainPlacementOpts, isPlayerView, onCommitDocRef, propKind, propMode, propSide]);

  const commitPropsAlongLatestRoad = useCallback((): boolean => {
    const roadStrokes = docRef.current.strokes.filter((s) => Boolean(s.roadMeta && s.points.length >= 2));
    const latest = roadStrokes[roadStrokes.length - 1];
    if (!latest) {
      setPropFeedback({ kind: 'empty', primaryCount: 0, protectedCount: 0 });
      return false;
    }
    if (committingRef.current || !canEdit || isPlayerView) return false;
    committingRef.current = true;
    try {
      const terrainOpts = getTerrainPlacementOpts(docRef.current);
      const planned = planStreetPropLineAlongRoad({ kind: propKind, stroke: latest, allStrokes: docRef.current.strokes, side: propSide, ...terrainOpts }).filter((p) => p.valid);
      if (planned.length === 0) { setPropFeedback({ kind: 'empty', primaryCount: 0, protectedCount: 0 }); return false; }
      const next = commitStreetProps(docRef.current, planned, { idPrefix: `prop-${Date.now().toString(36)}-${propSeqRef.current++}`, floorLevel: activeFloorLevel ?? 0 });
      docRef.current = next; onCommitDocRef.current(next, true);
      setPropFeedback({ kind: 'props_committed', primaryCount: planned.length, protectedCount: 0 });
      return true;
    } finally { committingRef.current = false; }
  }, [activeFloorLevel, canEdit, docRef, getTerrainPlacementOpts, isPlayerView, onCommitDocRef, propKind, propSide]);

  const handleCanvasPointerDown = useCallback((ev: ReactPointerEvent<HTMLCanvasElement>): boolean => {
    if (!canEdit || isPlayerView || ev.button !== 0) return false;
    const pt = pickGroundAtEvent(ev);
    if (!pt) return false;
    if (activeTool === 'zone') { setZoneDraftPts((prev) => [...prev, pt]); return true; }
    if (activeTool === 'prop') { commitPropsAtWorld(pt[0], pt[1]); return true; }
    return false;
  }, [activeTool, canEdit, commitPropsAtWorld, isPlayerView, pickGroundAtEvent]);

  const handleCanvasPointerMove = useCallback((ev: ReactPointerEvent<HTMLCanvasElement>): boolean => {
    if (!canEdit || isPlayerView || (activeTool !== 'zone' && activeTool !== 'prop')) return false;
    if (activeTool === 'zone' && zoneDraftPts.length === 0) return false;
    const pt = pickGroundAtEvent(ev);
    if (pt) setHoverWorld(pt);
    return false;
  }, [activeTool, canEdit, isPlayerView, pickGroundAtEvent, zoneDraftPts.length]);

  const handleCanvasDoubleClick = useCallback((): boolean => {
    if (!canEdit || isPlayerView || activeTool !== 'zone') return false;
    return commitZone();
  }, [activeTool, canEdit, commitZone, isPlayerView]);

  const clearZoneDraft = useCallback(() => { setZoneDraftPts([]); setHoverWorld(null); }, []);
  const undoZonePoint = useCallback(() => { setZoneDraftPts((prev) => prev.slice(0, -1)); }, []);

  return {
    zoneMode, setZoneMode, stylePack, setStylePack, density, setDensity,
    zoneDraftPts, zonePreview, zones: doc.districtZones ?? [],
    restyleTarget, setRestyleTarget,
    commitZone, handleRestyleZone, handleDeleteZone, clearZoneDraft, undoZonePoint,
    propKind, setPropKind, propMode, setPropMode, propSide, setPropSide, propPreview,
    commitPropsAlongLatestRoad,
    zoneFeedback, propFeedback,
    handleCanvasPointerDown, handleCanvasPointerMove, handleCanvasDoubleClick,
  };
}

export type AtlasThreeZonePropsController = ReturnType<typeof useAtlasThreeZoneAndProps>;
