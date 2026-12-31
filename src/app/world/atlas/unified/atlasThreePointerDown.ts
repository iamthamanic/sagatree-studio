import type { Dispatch, MutableRefObject, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import {
  ATLAS_BIOME_BRUSHES,
  DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
  DEFAULT_ATLAS_3D_GRID_STEP,
  applyMapEdit,
  demolishAtlasSplineRoadWithSmoothing,
  createAtlasPrefabObject,
  createAtlasToken,
  floorElevationY,
  sampleHeightfield,
  snapAtlasAngleDeg,
  snapAtlasWorldPoint,
  type AtlasBiomeBrushId,
  type AtlasMapScale,
  type AtlasTerrainBiomeId,
  type AtlasTerrainSculptMode,
  type AtlasTokenKind,
  type SpatialEntityNode,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  emptyTerraConaDeltaHeightfield,
  isLegacyTerraConaHeightfield,
  migrateLegacyTerraConaHeightfield,
  sampleTerraConaCombinedElevation,
} from '../../../../domains/world/terra-cona';
import type {
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import {
  uid,
  type AtlasThreeToolId,
  type DragSession,
} from './atlasThreeWorkstationTypes';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';
import {
  applySingleHeightDabInPlace,
  makeTerrainBrushElevationSampler,
  resolveSculptGroundPoint,
  showLiveTerrainBrush,
  startContinuousHeightSculpt,
  stopContinuousHeightSculpt,
} from './atlasThreeInteractiveTools';

export interface AtlasThreePointerDownCtx {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEdit: boolean;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly activeTool: AtlasThreeToolId;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly terraConaEnabledRef: MutableRefObject<boolean>;
  readonly mapScaleRef: MutableRefObject<AtlasMapScale>;
  readonly activeFloorLevelRef: MutableRefObject<number | null>;
  readonly snapEnabledRef: MutableRefObject<boolean>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly placingAssetIdRef: MutableRefObject<string | null>;
  readonly movingBuildingIdRef: MutableRefObject<string | null>;
  readonly terraConaClickDownRef: MutableRefObject<{ px: number; py: number; pointerId: number } | null>;
  readonly lastSculptHoverRef: MutableRefObject<{ x: number; z: number; px: number; py: number } | null>;
  readonly onBeginEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly onCancelEditBatchRef?: MutableRefObject<(() => void) | undefined>;
  readonly onCommitDocRef: MutableRefObject<((next: UnifiedCanvasDoc, recordHistory?: boolean) => void) | undefined>;
  readonly setHudCoords?: (coords: string) => void;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
  readonly findSpatialEntityForFeature: (featureId: string) => SpatialEntityNode | null;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly setMovingBuildingId: Dispatch<SetStateAction<string | null>>;
  readonly selectedId: string | null;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly sculptRadius: number;
  readonly sculptStrength: number;
  readonly flattenPlateauRatio: number;
  readonly biomeMode: 'mask' | 'stroke';
  readonly biomeMaskId: AtlasTerrainBiomeId;
  readonly biomeMaskRadius: number;
  readonly biomeMaskStrength: number;
  readonly biomeId: AtlasBiomeBrushId;
  readonly biomeWidth: number;
  readonly selectedPrefabId: string;
  readonly prefabVariantId: string;
  readonly prefabSeed: number;
  readonly prefabAngleDeg: number;
  readonly stampSize: number;
  readonly tokenLabel: string;
  readonly tokenKind: AtlasTokenKind;
  readonly tokenRadius: number;
  readonly tokenRefId: string;
  readonly tokenSecret: boolean;
  readonly fogRevealRadius: number;
}

export function runAtlasThreePointerDown(
  ev: ReactPointerEvent<HTMLCanvasElement>,
  ctx: AtlasThreePointerDownCtx,
): void {
  const {
    runtimeRef,
    canvasRef,
    dragRef,
    docRef,
    canEdit,
    canEditRef,
    activeTool,
    isPlayerViewRef,
    terraConaEnabledRef,
    mapScaleRef,
    activeFloorLevelRef,
    snapEnabledRef,
    selectedTerraConaBuildingRef,
    placingAssetIdRef,
    movingBuildingIdRef,
    terraConaClickDownRef,
    lastSculptHoverRef,
    onBeginEditBatchRef,
    onCommitDocRef,
    findSpatialEntityForFeature,
    setSelectedId,
    setMovingBuildingId,
    selectedId,
    sculptMode,
    sculptRadius,
    sculptStrength,
    flattenPlateauRatio,
    biomeMode,
    biomeMaskId,
    biomeMaskRadius,
    biomeMaskStrength,
    biomeId,
    biomeWidth,
    selectedPrefabId,
    prefabVariantId,
    prefabSeed,
    prefabAngleDeg,
    stampSize,
    tokenLabel,
    tokenKind,
    tokenRadius,
    tokenRefId,
    tokenSecret,
    fogRevealRadius,
  } = ctx;
  const inner =     (ev: ReactPointerEvent<HTMLCanvasElement>) => {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (!rt || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const cur = rt.getTargetView();

      // Right-click or Alt+drag smoothly orbits from anywhere; Shift+drag orbits when not actively authoring.
      if (ev.button === 2 || ev.altKey || (ev.shiftKey && (!canEdit || activeTool === 'hand'))) {
        dragRef.current = {
          kind: 'orbit',
          startPx: px,
          startPy: py,
          startYaw: cur.yawRad,
          startPitch: cur.pitchRad,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }
      if (ev.button === 1 || activeTool === 'hand') {
        const tcStats = terraConaEnabledRef.current ? rt.getTerraConaStats() : null;
        const canPickTc = Boolean(
          tcStats &&
            (tcStats.visibleCities > 0 ||
              tcStats.visibleSites > 0 ||
              tcStats.customBuildingCount > 0 ||
              (tcStats.cityBlueprint?.loadedLots ?? 0) > 0 ||
              (tcStats.cityBlueprint?.worldSettlementNodes ?? 0) > 0),
        );
        if (ev.button === 0 && canPickTc) {
          if (
            canEdit &&
            !isPlayerViewRef.current &&
            !placingAssetIdRef.current &&
            !movingBuildingIdRef.current
          ) {
            const directHit = rt.pickTerraConaBuildingAtScreen(px, py);
            if (directHit) {
              const bt = rt.getTerraConaBuildingCanvasTransform(directHit.buildingId);
              const planeY = bt ? bt.canvasY + 0.6 : directHit.worldY;
              const startPt = rt.pickWorldPointAtScreen(px, py) ?? rt.screenToGround(px, py, planeY);
              if (startPt) {
                dragRef.current = {
                  kind: 'move-terra-cona-building',
                  buildingId: directHit.buildingId,
                  hit: directHit,
                  planeY,
                  startCanvasX: startPt.x,
                  startCanvasZ: startPt.z,
                  startPx: px,
                  startPy: py,
                  dragActivated: false,
                  origWorldX: directHit.worldX,
                  origWorldZ: directHit.worldZ,
                  origRotationRad: directHit.rotationRad,
                  curWorldX: directHit.worldX,
                  curWorldZ: directHit.worldZ,
                  curRotationRad: directHit.rotationRad,
                  axisLock: null,
                };
                canvas.setPointerCapture(ev.pointerId);
                return;
              }
            }
          }
          terraConaClickDownRef.current = { px, py, pointerId: ev.pointerId };
        }
        dragRef.current = {
          kind: 'pan',
          startPx: px,
          startPy: py,
          startX: cur.x,
          startZ: cur.z,
          span: cur.span,
          yawRad: cur.yawRad,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      const isTerraConaWorld = terraConaEnabledRef.current && mapScaleRef.current === 'world';
      const ground =
        (activeTool === 'height' ? resolveSculptGroundPoint(rt, px, py, 0) : rt.screenToGround(px, py)) ??
        (isTerraConaWorld && (activeTool === 'height' || activeTool === 'biome')
          ? rt.screenToGround(px, py, 0)
          : null);
      if (!ground) return;
      const activeFloor = activeFloorLevelRef.current;
      const activeFloorPlaneY =
        activeFloor !== null && activeFloor !== 0
          ? floorElevationY(docRef.current.floors ?? [], activeFloor)
          : undefined;
      const editGround =
        activeFloorPlaneY !== undefined ? rt.screenToGround(px, py, activeFloorPlaneY) : ground;

      if (activeTool === 'stamp' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(editGround.x, editGround.z, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const snappedAngle = snapAtlasAngleDeg(prefabAngleDeg, DEFAULT_ATLAS_3D_ANGLE_STEP_DEG, effectiveSnap);
        const objId = uid();
        const created = createAtlasPrefabObject({
          id: objId,
          prefabId: selectedPrefabId,
          x: snapped.x,
          y: snapped.y,
          size: stampSize,
          angle: snappedAngle,
          variantId: prefabVariantId,
          seed: prefabSeed,
          ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
        });
        if (!created) return;
        const next = applyMapEdit(docRef.current, {
          op: 'add_object',
          object: created,
        });
        onCommitDocRef.current(next, true);
        setSelectedId(objId);
        return;
      }

      if (activeTool === 'token' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(editGround.x, editGround.z, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const tkId = uid();
        const created = createAtlasToken({
          id: tkId,
          label: tokenLabel.trim() || 'Token',
          kind: tokenKind,
          x: snapped.x,
          y: snapped.y,
          radius: tokenRadius,
          refId: tokenRefId.trim() || undefined,
          secret: tokenSecret,
          ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
        });
        if (!created) return;
        onCommitDocRef.current(applyMapEdit(docRef.current, { op: 'add_token', token: created }), true);
        setSelectedId(tkId);
        return;
      }

      if (activeTool === 'fog' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const curDoc = docRef.current;
        let next = curDoc;
        if (!curDoc.fogOfWar?.enabled) {
          next = applyMapEdit(next, { op: 'set_fog_of_war', enabled: true, defaultHidden: true });
        }
        next = applyMapEdit(next, {
          op: 'add_fog_reveal_zone',
          zone: {
            id: uid(),
            shape: 'circle',
            x: Math.round(editGround.x * 10) / 10,
            y: Math.round(editGround.z * 10) / 10,
            radius: Math.max(20, fogRevealRadius),
            ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
          },
        });
        onCommitDocRef.current(next, true);
        return;
      }

      if (activeTool === 'height' && canEdit && !isPlayerViewRef.current) {
        // SWS-08 (F1/F2): batch entire height sculpt stroke as ONE undoable entry
        onBeginEditBatchRef.current?.();
        const sculptPt = resolveSculptGroundPoint(rt, px, py, 0) ?? ground;
        const effectiveRadius = isTerraConaWorld ? sculptRadius : Math.min(180, sculptRadius);
        const op: AtlasTerrainSculptMode = ev.shiftKey ? 'lower' : sculptMode;
        const lockedTarget =
          op === 'flatten'
            ? isTerraConaWorld
              ? sampleTerraConaCombinedElevation(docRef.current.heightfield, sculptPt.x, sculptPt.z)
              : docRef.current.heightfield
                ? sampleHeightfield(docRef.current.heightfield, sculptPt.x, sculptPt.z)
                : 0
            : undefined;
        const initialHf = docRef.current.heightfield;
        const startElev = makeTerrainBrushElevationSampler(isTerraConaWorld, docRef, initialHf)(sculptPt.x, sculptPt.z);
        lastSculptHoverRef.current = { x: sculptPt.x, z: sculptPt.z, px, py };
        stopContinuousHeightSculpt(dragRef.current);
        const hDrag: Extract<DragSession, { kind: 'height' }> = {
          kind: 'height',
          initialHeightfield: initialHf,
          workingHeightfield: initialHf,
          isTerraConaWorld,
          startElevation: startElev,
          targetHeight: lockedTarget,
          anchorElevation: startElev,
          dirtyMinX: sculptPt.x - effectiveRadius,
          dirtyMaxX: sculptPt.x + effectiveRadius,
          dirtyMinZ: sculptPt.z - effectiveRadius,
          dirtyMaxZ: sculptPt.z + effectiveRadius,
          lastPx: px,
          lastPy: py,
          shiftKey: ev.shiftKey,
          lastGroundX: sculptPt.x,
          lastGroundZ: sculptPt.z,
          lastDabAt: performance.now(),
          rafId: null,
        };
        dragRef.current = hDrag;
        const sculptCtx = {
          rt, canvas, dragRef, docRef, canEditRef, isPlayerViewRef, isTerraConaWorld,
          onCommitDocRef, onCancelEditBatchRef: ctx.onCancelEditBatchRef, sculptMode, sculptRadius, sculptStrength, flattenPlateauRatio,
          setHudCoords: ctx.setHudCoords, setSculptCursorBadge: ctx.setSculptCursorBadge,
        };
        applySingleHeightDabInPlace(sculptCtx, hDrag, sculptPt.x, sculptPt.z, op, 1.0);
        showLiveTerrainBrush({
          rt, isTerraConaWorld, docRef, x: sculptPt.x, z: sculptPt.z,
          radius: sculptRadius, strength: sculptStrength, mode: op, active: true,
        });
        startContinuousHeightSculpt(hDrag, sculptCtx);
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      if (activeTool === 'biome' && canEdit && !isPlayerViewRef.current) {
        if (biomeMode === 'mask') {
          onBeginEditBatchRef.current?.();
          const effectiveBiomeRadius = isTerraConaWorld
            ? biomeMaskRadius
            : Math.min(180, biomeMaskRadius);
          const biomeBaseDoc =
            isTerraConaWorld && isLegacyTerraConaHeightfield(docRef.current.heightfield)
              ? { ...docRef.current, heightfield: migrateLegacyTerraConaHeightfield(docRef.current.heightfield, emptyTerraConaDeltaHeightfield()) ?? undefined }
              : docRef.current;
          const next = applyMapEdit(biomeBaseDoc, {
            op: 'paint_biome_mask',
            brush: {
              x: ground.x,
              y: ground.z,
              radius: effectiveBiomeRadius,
              strength: biomeMaskStrength,
              biome: biomeMaskId,
              ...(isTerraConaWorld ? { defaultHeightfield: emptyTerraConaDeltaHeightfield() } : {}),
            },
          });
          docRef.current = next;
          onCommitDocRef.current(next, !onBeginEditBatchRef.current);
          dragRef.current = { kind: 'biome', subMode: 'mask' };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
        if (!editGround) return;
        // SWS-08 (F1/F2): batch entire biome stroke as ONE undoable entry
        onBeginEditBatchRef.current?.();
        const spec = ATLAS_BIOME_BRUSHES.find((b) => b.id === biomeId) ?? ATLAS_BIOME_BRUSHES[0]!;
        const strokeId = uid();
        const next = applyMapEdit(docRef.current, {
          op: 'add_stroke',
          stroke: {
            id: strokeId,
            material: spec.material,
            width: biomeWidth,
            points: [
              [Math.round(editGround.x * 10) / 10, Math.round(editGround.z * 10) / 10],
              [Math.round((editGround.x + 1) * 10) / 10, Math.round((editGround.z + 1) * 10) / 10],
            ],
            ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
          },
        });
        onCommitDocRef.current(next, !onBeginEditBatchRef.current);
        dragRef.current = {
          kind: 'biome',
          subMode: 'stroke',
          strokeId,
          planeY: activeFloorPlaneY,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      const pickedGizmoAxis =
        canEdit &&
        !isPlayerViewRef.current &&
        ((selectedId && (activeTool === 'move' || activeTool === 'select')) ||
          (!selectedId &&
            terraConaEnabledRef.current &&
            Boolean(selectedTerraConaBuildingRef.current) &&
            (activeTool === 'move' || activeTool === 'select')))
          ? rt.pickGizmoAxis(px, py)
          : null;
      if (pickedGizmoAxis && !selectedId && terraConaEnabledRef.current && selectedTerraConaBuildingRef.current) {
        const curTc = selectedTerraConaBuildingRef.current;
        const bt = rt.getTerraConaBuildingCanvasTransform(curTc.buildingId);
        const planeY = bt ? bt.canvasY + 1.2 : curTc.worldY;
        const startPt = rt.screenToGround(px, py, planeY);
        if (startPt) {
          setMovingBuildingId(null);
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-terra-cona-building',
            buildingId: curTc.buildingId,
            hit: curTc,
            planeY,
            startCanvasX: startPt.x,
            startCanvasZ: startPt.z,
            startPx: px,
            startPy: py,
            dragActivated: true,
            origWorldX: curTc.worldX,
            origWorldZ: curTc.worldZ,
            origRotationRad: curTc.rotationRad,
            curWorldX: curTc.worldX,
            curWorldZ: curTc.worldZ,
            curRotationRad: curTc.rotationRad,
            axisLock: pickedGizmoAxis,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }
      if (pickedGizmoAxis && selectedId) {
        const selectedObj = docRef.current.objects.find((o) => o.id === selectedId);
        if (selectedObj) {
          const objFloor = selectedObj.floorLevel ?? 0;
          const objPlaneY =
            objFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], objFloor) : undefined;
          const objHit =
            objPlaneY !== undefined ? (rt.screenToGround(px, py, objPlaneY) ?? ground) : ground;
          const spatialEntity = findSpatialEntityForFeature(selectedObj.id);
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-object',
            id: selectedObj.id,
            startGroundX: objHit.x,
            startGroundZ: objHit.z,
            origX: selectedObj.x,
            origY: selectedObj.y,
            origSize: selectedObj.size,
            planeY: objPlaneY,
            axisLock: pickedGizmoAxis,
            spatialEntityId: spatialEntity?.id ?? null,
            spatialMapId: spatialEntity?.mapId ?? null,
            origBoundsWorld: spatialEntity?.boundsWorld ?? null,
            lastBoundsWorld: null,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
        const selectedTk = (docRef.current.tokens ?? []).find((tk) => tk.id === selectedId);
        if (selectedTk) {
          const tkFloor = selectedTk.floorLevel ?? 0;
          const tkPlaneY =
            tkFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], tkFloor) : undefined;
          const tkHit =
            tkPlaneY !== undefined ? (rt.screenToGround(px, py, tkPlaneY) ?? ground) : ground;
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-token',
            id: selectedTk.id,
            startGroundX: tkHit.x,
            startGroundZ: tkHit.z,
            origX: selectedTk.x,
            origY: selectedTk.y,
            planeY: tkPlaneY,
            axisLock: pickedGizmoAxis,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }

      const picked = rt.pickCanonicalId(px, py);
      if (activeTool === 'eraser' && canEdit && !isPlayerViewRef.current && picked) {
        const curDoc = docRef.current;
        if (curDoc.objects.some((o) => o.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_object', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if ((curDoc.tokens ?? []).some((tk) => tk.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_token', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if ((curDoc.doors ?? []).some((dr) => dr.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_door', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if (curDoc.strokes.some((s) => s.id === picked)) {
          const hitStroke = curDoc.strokes.find((s) => s.id === picked);
          onCommitDocRef.current(
            hitStroke?.roadMeta
              ? demolishAtlasSplineRoadWithSmoothing(curDoc, picked)
              : applyMapEdit(curDoc, { op: 'remove_stroke', id: picked }),
            true,
          );
        }
        return;
      }

      if (
        !picked &&
        ev.button === 0 &&
        canEdit &&
        !isPlayerViewRef.current &&
        terraConaEnabledRef.current &&
        (activeTool === 'select' || activeTool === 'move') &&
        !placingAssetIdRef.current &&
        !movingBuildingIdRef.current
      ) {
        const directHit = rt.pickTerraConaBuildingAtScreen(px, py);
        if (directHit) {
          const bt = rt.getTerraConaBuildingCanvasTransform(directHit.buildingId);
          const planeY = bt ? bt.canvasY + 0.6 : directHit.worldY;
          const startPt = rt.pickWorldPointAtScreen(px, py) ?? rt.screenToGround(px, py, planeY);
          if (startPt) {
            dragRef.current = {
              kind: 'move-terra-cona-building',
              buildingId: directHit.buildingId,
              hit: directHit,
              planeY,
              startCanvasX: startPt.x,
              startCanvasZ: startPt.z,
              startPx: px,
              startPy: py,
              dragActivated: false,
              origWorldX: directHit.worldX,
              origWorldZ: directHit.worldZ,
              origRotationRad: directHit.rotationRad,
              curWorldX: directHit.worldX,
              curWorldZ: directHit.worldZ,
              curRotationRad: directHit.rotationRad,
              axisLock: null,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
        }
      }
      if (picked) {
        const tokenHit = (docRef.current.tokens ?? []).find((tk) => tk.id === picked);
        if (tokenHit) {
          setSelectedId(tokenHit.id);
          if (canEdit && (activeTool === 'move' || activeTool === 'select')) {
            const tkFloor = tokenHit.floorLevel ?? 0;
            const tkPlaneY =
              tkFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], tkFloor) : undefined;
            const tkHit = tkPlaneY !== undefined ? (rt.screenToGround(px, py, tkPlaneY) ?? ground) : ground;
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'move-token',
              id: tokenHit.id,
              startGroundX: tkHit.x,
              startGroundZ: tkHit.z,
              origX: tokenHit.x,
              origY: tokenHit.y,
              planeY: tkPlaneY,
            };
            canvas.setPointerCapture(ev.pointerId);
          }
          return;
        }
        const doorHit = (docRef.current.doors ?? []).find((dr) => dr.id === picked);
        if (doorHit) {
          setSelectedId(doorHit.id);
          return;
        }
        const obj = docRef.current.objects.find((o) => o.id === picked);
        const spatialEntity = findSpatialEntityForFeature(picked);
        setSelectedId(picked);
        if (obj && canEdit) {
          if (activeTool === 'rotate') {
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'rotate-object',
              id: obj.id,
              startPx: px,
              origAngle: obj.angle ?? 0,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'scale') {
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'scale-object',
              id: obj.id,
              startPx: px,
              origSize: obj.size,
              origX: obj.x,
              origY: obj.y,
              spatialEntityId: spatialEntity?.id ?? null,
              spatialMapId: spatialEntity?.mapId ?? null,
              origBoundsWorld: spatialEntity?.boundsWorld ?? null,
              lastBoundsWorld: null,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'move' || activeTool === 'select') {
            const objFloor = obj.floorLevel ?? 0;
            const objPlaneY =
              objFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], objFloor) : undefined;
            const objHit = objPlaneY !== undefined ? (rt.screenToGround(px, py, objPlaneY) ?? ground) : ground;
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'move-object',
              id: obj.id,
              startGroundX: objHit.x,
              startGroundZ: objHit.z,
              origX: obj.x,
              origY: obj.y,
              origSize: obj.size,
              planeY: objPlaneY,
              spatialEntityId: spatialEntity?.id ?? null,
              spatialMapId: spatialEntity?.mapId ?? null,
              origBoundsWorld: spatialEntity?.boundsWorld ?? null,
              lastBoundsWorld: null,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
        } else if (spatialEntity && canEdit) {
          // SCM M-1: Cross-map drag directly in Multi-Map World Space (e.g. dragging a house inside Dornhain)
          if (activeTool === 'scale') {
            dragRef.current = {
              kind: 'scale-spatial-entity',
              id: picked,
              spatialEntityId: spatialEntity.id,
              startPx: px,
              origBoundsWorld: spatialEntity.boundsWorld,
              lastBoundsWorld: null,
              moved: false,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'move' || activeTool === 'select') {
            dragRef.current = {
              kind: 'move-spatial-entity',
              id: picked,
              spatialEntityId: spatialEntity.id,
              startGroundX: ground.x,
              startGroundZ: ground.z,
              origBoundsWorld: spatialEntity.boundsWorld,
              lastBoundsWorld: null,
              moved: false,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
        }
      } else {
        setSelectedId(null);
        dragRef.current = ev.shiftKey
          ? {
              kind: 'orbit',
              startPx: px,
              startPy: py,
              startYaw: cur.yawRad,
              startPitch: cur.pitchRad,
            }
          : {
              kind: 'pan',
              startPx: px,
              startPy: py,
              startX: cur.x,
              startZ: cur.z,
              span: cur.span,
              yawRad: cur.yawRad,
            };
        canvas.setPointerCapture(ev.pointerId);
      }
    };
  inner(ev);
}
