import type { Dispatch, MutableRefObject, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import {
  DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
  DEFAULT_ATLAS_3D_GRID_STEP,
  applyMapEdit,
  checkContainment,
  floorElevationY,
  getAtlasPrefabById,
  isAtlasConformableRoadStroke,
  isAtlasWorldError,
  localToWorld,
  resolveAtlasPrefabFootprint2d,
  resolveAtlasPrefabInstanceParams,
  snapAtlasAngleDeg,
  snapAtlasWorldPoint,
  worldToLocal,
  type AtlasMapScale,
  type AtlasTerrainBiomeId,
  type AtlasTerrainSculptMode,
  type AtlasWorldFocusIntent,
  type SpatialBounds2D,
  type SpatialEditIntent,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import { emptyTerraConaDeltaHeightfield } from '../../../../domains/world/terra-cona';
import type {
  AtlasThreeCameraMode,
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { TerraConaBuildingEditPatch } from '../TerraConaBuildingInspector';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';
import { clamp, type AtlasThreeToolId, type DragSession } from './atlasThreeWorkstationTypes';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';
import {
  cancelHeightSculptDrag, finishHeightSculptDrag, formatAtlasHudCoordsWithHeight,
  makeTerrainBrushElevationSampler, resolveSculptGroundPoint, showLiveTerrainBrush,
  stepHeightSculptMove, stepTerraConaBuildingDrag, stopContinuousHeightSculpt,
} from './atlasThreeInteractiveTools';

export interface AtlasThreePointerMoveCtx {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEdit: boolean;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly activeTool: AtlasThreeToolId;
  readonly activeToolRef: MutableRefObject<AtlasThreeToolId>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly terraConaEnabledRef: MutableRefObject<boolean>;
  readonly mapScaleRef: MutableRefObject<AtlasMapScale>;
  readonly activeFloorLevelRef: MutableRefObject<number | null>;
  readonly snapEnabledRef: MutableRefObject<boolean>;
  readonly hoveredBuildingIdRef: MutableRefObject<string | null>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly worldSceneGraphActiveRef: MutableRefObject<boolean>;
  readonly spatialContainmentRef: MutableRefObject<AtlasSpatialContainmentAdapter | null>;
  readonly focusSeqRef: MutableRefObject<number>;
  readonly focusIntentRef: MutableRefObject<AtlasWorldFocusIntent | null>;
  readonly onCommitDocRef: MutableRefObject<((next: UnifiedCanvasDoc, recordHistory?: boolean) => void) | undefined>;
  readonly onBeginEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly onCancelEditBatchRef?: MutableRefObject<(() => void) | undefined>;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
  readonly lastSculptHoverRef: MutableRefObject<{ x: number; z: number; px: number; py: number } | null>;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedTerraConaBuilding: Dispatch<SetStateAction<TerraConaBuildingPickHit | null>>;
  readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
    (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch, recordHistory?: boolean) => void
  >;
  readonly updateDragBreachIndicator: (
    entityId: string,
    boundsWorld: SpatialBounds2D,
  ) => void;
  readonly setHudCoords: Dispatch<SetStateAction<string>>;
  readonly setHoveredTerraConaBuilding: Dispatch<SetStateAction<TerraConaBuildingPickHit | null>>;
  readonly setFocusIntent: Dispatch<SetStateAction<AtlasWorldFocusIntent | null>>;
  readonly setCameraMode: Dispatch<SetStateAction<AtlasThreeCameraMode>>;
  readonly cameraMode: AtlasThreeCameraMode;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly sculptRadius: number;
  readonly sculptStrength: number;
  readonly flattenPlateauRatio: number;
  readonly biomeMaskId: AtlasTerrainBiomeId;
  readonly biomeMaskRadius: number;
  readonly biomeMaskStrength: number;
  readonly selectedPrefabId: string;
  readonly prefabVariantId: string;
  readonly prefabSeed: number;
  readonly prefabAngleDeg: number;
  readonly stampSize: number;
  readonly tokenRadius: number;
  readonly fogRevealRadius: number;
}

export function runAtlasThreePointerMove(
  ev: ReactPointerEvent<HTMLCanvasElement>,
  ctx: AtlasThreePointerMoveCtx,
): void {
  const {
    runtimeRef,
    canvasRef,
    dragRef,
    docRef,
    canEdit,
    canEditRef,
    activeTool,
    activeToolRef,
    isPlayerViewRef,
    terraConaEnabledRef,
    mapScaleRef,
    activeFloorLevelRef,
    snapEnabledRef,
    hoveredBuildingIdRef,
    selectedTerraConaBuildingRef,
    worldSceneGraphActiveRef,
    spatialContainmentRef,
    focusSeqRef,
    focusIntentRef,
    onCommitDocRef,
    onBeginEditBatchRef,
    lastSculptHoverRef,
    setSelectedId,
    setSelectedTerraConaBuilding,
    handleUpdateTerraConaBuildingRef,
    updateDragBreachIndicator,
    setHudCoords,
    setHoveredTerraConaBuilding,
    setFocusIntent,
    setCameraMode,
    cameraMode,
    sculptMode,
    sculptRadius,
    sculptStrength,
    flattenPlateauRatio,
    biomeMaskId,
    biomeMaskRadius,
    biomeMaskStrength,
    selectedPrefabId,
    prefabVariantId,
    prefabSeed,
    prefabAngleDeg,
    stampSize,
    tokenRadius,
    fogRevealRadius,
  } = ctx;
  const inner =     (ev: ReactPointerEvent<HTMLCanvasElement>) => {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (!rt || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const ground = rt.screenToGround(px, py);
      const activeFloor = activeFloorLevelRef.current;
      const activeFloorPlaneY =
        activeFloor !== null && activeFloor !== 0
          ? floorElevationY(docRef.current.floors ?? [], activeFloor)
          : undefined;
      const hudGround =
        activeTool !== 'height' && activeFloorPlaneY !== undefined
          ? (rt.screenToGround(px, py, activeFloorPlaneY) ?? ground)
          : ground;
      const drag = dragRef.current;
      const isTcH = terraConaEnabledRef.current && mapScaleRef.current === 'world';
      const skipHudPick = drag?.kind === 'pan' || drag?.kind === 'orbit';
      const pickedHud = !skipHudPick && (isTcH || activeTool === 'height') ? rt.pickWorldPointAtScreen(px, py) : null;
      const terrainHudPt = pickedHud && pickedHud.hitKind === 'terrain' ? { x: pickedHud.x, z: pickedHud.z } : null;
      const cachedSampler = !skipHudPick && (terrainHudPt || hudGround || activeTool === 'height') ? makeTerrainBrushElevationSampler(isTcH, docRef) : null;
      const waterLevelHud = cachedSampler ? rt.getTerrainWaterLevel() : null;
      if (cachedSampler && (terrainHudPt || hudGround)) {
        const ptH = terrainHudPt ?? hudGround!;
        setHudCoords(formatAtlasHudCoordsWithHeight(ptH.x, ptH.z, cachedSampler(ptH.x, ptH.z), waterLevelHud));
      }
      if (!drag) {
        if (activeTool === 'stamp' && canEdit && hudGround) {
          const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
          const snapped = snapAtlasWorldPoint(
            hudGround.x,
            hudGround.z,
            DEFAULT_ATLAS_3D_GRID_STEP,
            effectiveSnap,
          );
          const snappedAngle = snapAtlasAngleDeg(
            prefabAngleDeg,
            DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            effectiveSnap,
          );
          const activeDef = getAtlasPrefabById(selectedPrefabId);
          const previewRef = activeDef
            ? {
                prefabId: activeDef.id,
                prefabVersion: activeDef.version,
                variantId: prefabVariantId,
                seed: prefabSeed,
              }
            : null;
          const resolvedVar = previewRef ? resolveAtlasPrefabInstanceParams(previewRef) : null;
          const footprint2d = previewRef ? resolveAtlasPrefabFootprint2d(previewRef, stampSize) : null;
          rt.setPlacementPreview({
            x: snapped.x,
            z: snapped.y,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: Math.max(8, stampSize * 28),
            angleDeg: snappedAngle,
            widthScale: resolvedVar?.widthScale ?? 1,
            ...(footprint2d ? { width: footprint2d.width, depth: footprint2d.depth } : {}),
          });
        } else if (activeTool === 'token' && canEdit && hudGround) {
          const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
          const snapped = snapAtlasWorldPoint(
            hudGround.x,
            hudGround.z,
            DEFAULT_ATLAS_3D_GRID_STEP,
            effectiveSnap,
          );
          rt.setPlacementPreview({
            x: snapped.x,
            z: snapped.y,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: tokenRadius,
            angleDeg: 0,
            width: tokenRadius * 2,
            depth: tokenRadius * 2,
          });
        } else if (activeTool === 'fog' && canEdit && hudGround) {
          rt.setPlacementPreview({
            x: hudGround.x,
            z: hudGround.z,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: fogRevealRadius,
            angleDeg: 0,
            width: fogRevealRadius * 1.4,
            depth: fogRevealRadius * 1.4,
          });
        } else {
          rt.setPlacementPreview(null);
        }
        const brushGround = activeTool === 'height' ? (terrainHudPt ?? ground ?? (isTcH ? rt.screenToGround(px, py, 0) : null)) : null;
        if (activeTool === 'height' && canEdit && !isPlayerViewRef.current && brushGround) {
          const mode = ev.shiftKey ? 'lower' : sculptMode;
          lastSculptHoverRef.current = { x: brushGround.x, z: brushGround.z, px, py };
          const hElev = cachedSampler ? cachedSampler(brushGround.x, brushGround.z) : 0;
          const waterY = waterLevelHud ?? 0;
          ctx.setSculptCursorBadge?.({ px, py, stageW: canvas.clientWidth || 640, stageH: canvas.clientHeight || 480, heightM: hElev - waterY, deltaM: null, mode, targetHeightM: null, active: false });
          showLiveTerrainBrush({ rt, isTerraConaWorld: isTcH, docRef, x: brushGround.x, z: brushGround.z, radius: sculptRadius, strength: sculptStrength, mode, active: false });
        } else { rt.setTerrainBrushPreview(null); ctx.setSculptCursorBadge?.(null); }
        const pickToolOk = activeToolRef.current === 'hand' || activeToolRef.current === 'select';
        const tcStats = rt.getTerraConaStats();
        const hasPickable = tcStats.visibleCities > 0 || tcStats.visibleSites > 0 || tcStats.customBuildingCount > 0 || (tcStats.cityBlueprint?.loadedLots ?? 0) > 0 || (tcStats.cityBlueprint?.worldSettlementNodes ?? 0) > 0;
        if (pickToolOk && terraConaEnabledRef.current && hasPickable) {
          const hit = rt.pickTerraConaBuildingAtScreen(px, py);
          const nextId = hit?.buildingId ?? null;
          if (nextId !== hoveredBuildingIdRef.current) {
            hoveredBuildingIdRef.current = nextId;
            setHoveredTerraConaBuilding(hit);
            rt.setTerraConaBuildingHighlight('hover', hit);
          }
        } else if (hoveredBuildingIdRef.current !== null) {
          hoveredBuildingIdRef.current = null;
          setHoveredTerraConaBuilding(null);
          rt.setTerraConaBuildingHighlight('hover', null);
        }
        return;
      }

      if (drag.kind === 'orbit') {
        if (drag.thirdPerson || rt.isThirdPersonActive()) {
          const ddx = px - (drag.lastPx ?? drag.startPx), ddy = py - (drag.lastPy ?? drag.startPy);
          drag.lastPx = px; drag.lastPy = py;
          if (ddx !== 0 || ddy !== 0) rt.orbitByDelta(-ddx * 0.006, ddy * 0.005);
          return;
        }
        const dx = px - drag.startPx, dy = py - drag.startPy;
        const nextMode = cameraMode === 'ortho-topdown' ? 'diorama-oblique' : cameraMode;
        if (nextMode !== cameraMode) setCameraMode(nextMode);
        rt.setView({ mode: nextMode, yawRad: drag.startYaw - dx * 0.006, pitchRad: drag.startPitch + dy * 0.005 }, false, { manualPitch: true });
        return;
      }

      if (drag.kind === 'pan') {
        if (worldSceneGraphActiveRef.current) {
          focusSeqRef.current += 1;
          rt.setFocusTargetMapId(null);
          if (focusIntentRef.current) setFocusIntent(null);
        }
        const h = Math.max(1, canvas.clientHeight);
        const worldPerPx = (drag.span * 2) / h;
        const dx = (px - drag.startPx) * worldPerPx;
        const dy = (py - drag.startPy) * worldPerPx;
        const cos = Math.cos(drag.yawRad);
        const sin = Math.sin(drag.yawRad);
        rt.setView(
          {
            x: drag.startX - (dx * cos + dy * sin),
            z: drag.startZ - (-dx * sin + dy * cos),
          },
          false,
        );
        return;
      }

      // Defense-in-depth AuthZ guard: abort any mutating drag immediately if edit rights or GM view revoked mid-drag
      if (!canEditRef.current || isPlayerViewRef.current) {
        return;
      }

      const moveGround =
        (drag.kind === 'move-object' || drag.kind === 'move-token') && drag.planeY !== undefined
          ? rt.screenToGround(px, py, drag.planeY)
          : ground;
      if (drag.kind === 'move-token' && moveGround) {
        let rawX = drag.origX + (moveGround.x - drag.startGroundX);
        let rawY = drag.origY + (moveGround.z - drag.startGroundZ);
        if (drag.axisLock === 'x') rawY = drag.origY;
        else if (drag.axisLock === 'z') rawX = drag.origX;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(rawX, rawY, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const nx = drag.axisLock === 'z' ? drag.origX : snapped.x;
        const ny = drag.axisLock === 'x' ? drag.origY : snapped.y;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, { op: 'move_token', id: drag.id, x: nx, y: ny }),
          false,
        );
        return;
      }
      if (drag.kind === 'move-object' && moveGround) {
        const mapNodes = spatialContainmentRef.current?.world.mapNodes;
        let rawX = drag.origX + (moveGround.x - drag.startGroundX);
        let rawY = drag.origY + (moveGround.z - drag.startGroundZ);
        if (worldSceneGraphActiveRef.current && mapNodes && drag.spatialMapId) {
          const curLocal = worldToLocal(mapNodes, drag.spatialMapId, {
            x: moveGround.x,
            y: moveGround.z,
          });
          const startLocal = worldToLocal(mapNodes, drag.spatialMapId, {
            x: drag.startGroundX,
            y: drag.startGroundZ,
          });
          if (!isAtlasWorldError(curLocal) && !isAtlasWorldError(startLocal)) {
            rawX = drag.origX + (curLocal.value.x - startLocal.value.x);
            rawY = drag.origY + (curLocal.value.y - startLocal.value.y);
          }
        }
        if (drag.axisLock === 'x') rawY = drag.origY;
        else if (drag.axisLock === 'z') rawX = drag.origX;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(rawX, rawY, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const nx = drag.axisLock === 'z' ? drag.origX : snapped.x;
        const ny = drag.axisLock === 'x' ? drag.origY : snapped.y;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, { op: 'move_object', id: drag.id, x: nx, y: ny }),
          false,
        );
        if (drag.spatialEntityId && drag.origBoundsWorld) {
          let nextBounds: SpatialBounds2D | null = null;
          if (worldSceneGraphActiveRef.current) {
            let dx = nx - drag.origX;
            let dz = ny - drag.origY;
            if (mapNodes && drag.spatialMapId) {
              const origWorld = localToWorld(mapNodes, drag.spatialMapId, {
                x: drag.origX,
                y: drag.origY,
              });
              const nextWorld = localToWorld(mapNodes, drag.spatialMapId, {
                x: nx,
                y: ny,
              });
              if (!isAtlasWorldError(origWorld) && !isAtlasWorldError(nextWorld)) {
                dx = nextWorld.value.x - origWorld.value.x;
                dz = nextWorld.value.y - origWorld.value.y;
              }
            }
            nextBounds = {
              minX: drag.origBoundsWorld.minX + dx,
              minY: drag.origBoundsWorld.minY + dz,
              maxX: drag.origBoundsWorld.maxX + dx,
              maxY: drag.origBoundsWorld.maxY + dz,
            };
          } else if (mapNodes && drag.spatialMapId) {
            const half = Math.max(4, (drag.origSize || 0.5) * 18);
            // Project all four local corners so rotated child anchor chains never collapse an axis.
            const localCorners = [
              { x: nx - half, y: ny - half },
              { x: nx + half, y: ny - half },
              { x: nx + half, y: ny + half },
              { x: nx - half, y: ny + half },
            ] as const;
            let minX = Number.POSITIVE_INFINITY;
            let minY = Number.POSITIVE_INFINITY;
            let maxX = Number.NEGATIVE_INFINITY;
            let maxY = Number.NEGATIVE_INFINITY;
            let allProjected = true;
            for (const c of localCorners) {
              const projected = localToWorld(mapNodes, drag.spatialMapId, c);
              if (isAtlasWorldError(projected)) {
                allProjected = false;
                break;
              }
              if (projected.value.x < minX) minX = projected.value.x;
              if (projected.value.x > maxX) maxX = projected.value.x;
              if (projected.value.y < minY) minY = projected.value.y;
              if (projected.value.y > maxY) maxY = projected.value.y;
            }
            if (allProjected) {
              nextBounds = { minX, minY, maxX, maxY };
            }
          }
          drag.lastBoundsWorld = nextBounds;
          updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        }
        return;
      }

      if (drag.kind === 'move-terra-cona-building') {
        stepTerraConaBuildingDrag({
          rt, drag, px, py, shiftKey: ev.shiftKey,
          selectedTerraConaBuildingRef, setSelectedId, setSelectedTerraConaBuilding,
          onBeginEditBatchRef, handleUpdateTerraConaBuildingRef,
        });
        return;
      }

      if (drag.kind === 'move-spatial-entity' && ground) {
        const dx = ground.x - drag.startGroundX;
        const dz = ground.z - drag.startGroundZ;
        if (Math.hypot(dx, dz) > 1e-4) drag.moved = true;
        const nextBounds: SpatialBounds2D = {
          minX: drag.origBoundsWorld.minX + dx,
          minY: drag.origBoundsWorld.minY + dz,
          maxX: drag.origBoundsWorld.maxX + dx,
          maxY: drag.origBoundsWorld.maxY + dz,
        };
        drag.lastBoundsWorld = nextBounds;
        updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        return;
      }

      if (drag.kind === 'rotate-object') {
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const nextAngle = snapAtlasAngleDeg(
          drag.origAngle + (px - drag.startPx) * 0.8,
          DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
          effectiveSnap,
        );
        onCommitDocRef.current(
          applyMapEdit(docRef.current, {
            op: 'transform_object',
            id: drag.id,
            patch: { angle: nextAngle },
          }),
          false,
        );
        return;
      }

      if (drag.kind === 'scale-object') {
        const nextSize = Math.round(clamp(drag.origSize * (1 + (px - drag.startPx) / 140), 0.15, 6) * 100) / 100;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, {
            op: 'transform_object',
            id: drag.id,
            patch: { size: nextSize },
          }),
          false,
        );
        if (drag.spatialEntityId && drag.origBoundsWorld) {
          const factor = nextSize / Math.max(0.05, drag.origSize);
          const cx = (drag.origBoundsWorld.minX + drag.origBoundsWorld.maxX) / 2;
          const cy = (drag.origBoundsWorld.minY + drag.origBoundsWorld.maxY) / 2;
          const halfW = ((drag.origBoundsWorld.maxX - drag.origBoundsWorld.minX) / 2) * factor;
          const halfH = ((drag.origBoundsWorld.maxY - drag.origBoundsWorld.minY) / 2) * factor;
          const nextBounds: SpatialBounds2D = {
            minX: cx - halfW,
            minY: cy - halfH,
            maxX: cx + halfW,
            maxY: cy + halfH,
          };
          drag.lastBoundsWorld = nextBounds;
          updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        }
        return;
      }

      if (drag.kind === 'scale-spatial-entity') {
        const factor = clamp(1 + (px - drag.startPx) / 140, 0.25, 5);
        if (Math.abs(factor - 1) > 1e-3) drag.moved = true;
        const cx = (drag.origBoundsWorld.minX + drag.origBoundsWorld.maxX) / 2;
        const cy = (drag.origBoundsWorld.minY + drag.origBoundsWorld.maxY) / 2;
        const halfW = ((drag.origBoundsWorld.maxX - drag.origBoundsWorld.minX) / 2) * factor;
        const halfH = ((drag.origBoundsWorld.maxY - drag.origBoundsWorld.minY) / 2) * factor;
        const nextBounds: SpatialBounds2D = {
          minX: cx - halfW,
          minY: cy - halfH,
          maxX: cx + halfW,
          maxY: cy + halfH,
        };
        drag.lastBoundsWorld = nextBounds;
        updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        return;
      }

      if (drag.kind === 'height') {
        const isTerraConaWorld = drag.isTerraConaWorld;
        const hitPt = resolveSculptGroundPoint(rt, px, py, drag.anchorElevation);
        stepHeightSculptMove(drag, px, py, ev.shiftKey, hitPt, { rt, canvas, dragRef, docRef, canEditRef, isPlayerViewRef, isTerraConaWorld, onCommitDocRef, onCancelEditBatchRef: ctx.onCancelEditBatchRef, sculptMode, sculptRadius, sculptStrength, flattenPlateauRatio, setHudCoords, setSculptCursorBadge: ctx.setSculptCursorBadge });
        return;
      }

      if (drag.kind === 'biome' && drag.subMode === 'mask') {
        const isTerraConaWorld = terraConaEnabledRef.current && mapScaleRef.current === 'world';
        const biomeGroundMask = ground ?? (isTerraConaWorld ? rt.screenToGround(px, py, 0) : null);
        if (!biomeGroundMask) return;
        const effectiveBiomeRadius = isTerraConaWorld
          ? biomeMaskRadius
          : Math.min(180, biomeMaskRadius);
        const next = applyMapEdit(docRef.current, {
          op: 'paint_biome_mask',
          brush: {
            x: biomeGroundMask.x,
            y: biomeGroundMask.z,
            radius: effectiveBiomeRadius,
            strength: biomeMaskStrength * 0.55,
            biome: biomeMaskId,
            ...(isTerraConaWorld ? { defaultHeightfield: emptyTerraConaDeltaHeightfield() } : {}),
          },
        });
        docRef.current = next;
        onCommitDocRef.current(next, false);
        return;
      }

      const biomeGround =
        drag.kind === 'biome' && drag.subMode === 'stroke' && drag.planeY !== undefined
          ? rt.screenToGround(px, py, drag.planeY)
          : ground;
      if (drag.kind === 'biome' && drag.subMode === 'stroke' && drag.strokeId && biomeGround) {
        const curDoc = docRef.current;
        const target = curDoc.strokes.find((s) => s.id === drag.strokeId);
        if (!target) return;
        const last = target.points[target.points.length - 1];
        if (last && Math.hypot(biomeGround.x - last[0], biomeGround.z - last[1]) < 6) return;
        const nextStrokes = curDoc.strokes.map((s) =>
          s.id === drag.strokeId
            ? {
              ...s,
              points: [
                ...s.points,
                [
                  Math.round(biomeGround.x * 10) / 10,
                  Math.round(biomeGround.z * 10) / 10,
                ] as const,
              ],
            }
            : s,
        );
        onCommitDocRef.current({ ...curDoc, strokes: nextStrokes, demoSeed: false }, false);
      }
    };
  inner(ev);
}

export interface AtlasThreePointerUpCtx {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly terraConaEnabledRef: MutableRefObject<boolean>;
  readonly terraConaClickDownRef: MutableRefObject<{ px: number; py: number; pointerId: number } | null>;
  readonly placingAssetIdRef: MutableRefObject<string | null>;
  readonly movingBuildingIdRef: MutableRefObject<string | null>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly spatialContainmentRef: MutableRefObject<AtlasSpatialContainmentAdapter | null>;
  readonly dispatchSpatialIntentRef: MutableRefObject<(intent: SpatialEditIntent) => void>;
  readonly onCommitDocRef: MutableRefObject<((next: UnifiedCanvasDoc, recordHistory?: boolean) => void) | undefined>;
  readonly onCommitEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
  readonly handlePlaceCustomTerraConaBuildingRef: MutableRefObject<
    (assetId: string, worldX: number, worldZ: number) => void
  >;
  readonly handleUpdateTerraConaBuildingRef: MutableRefObject<
    (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch, recordHistory?: boolean) => void
  >;
  readonly openToolsForBuildingInspectorRef: MutableRefObject<() => void>;
  readonly userSelectionSeqRef: MutableRefObject<number>;
  readonly conformRoadOnPaint: boolean;
  readonly sanitizeTerraConaHitForView: (
    hit: TerraConaBuildingPickHit | null,
    allowGm: boolean,
  ) => TerraConaBuildingPickHit | null;
  readonly setDragBoundaryBreach: Dispatch<
    SetStateAction<{
      readonly entityLabelDe: string;
      readonly carrierLabelDe: string;
    } | null>
  >;
  readonly setMovingBuildingId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedTerraConaBuilding: Dispatch<SetStateAction<TerraConaBuildingPickHit | null>>;
}

export function runAtlasThreePointerUp(
  ev: ReactPointerEvent<HTMLCanvasElement>,
  ctx: AtlasThreePointerUpCtx,
): void {
  const {
    runtimeRef,
    canvasRef,
    dragRef,
    docRef,
    canEditRef,
    isPlayerViewRef,
    terraConaEnabledRef,
    terraConaClickDownRef,
    placingAssetIdRef,
    movingBuildingIdRef,
    selectedTerraConaBuildingRef,
    spatialContainmentRef,
    dispatchSpatialIntentRef,
    onCommitDocRef,
    onCommitEditBatchRef,
    onCancelEditBatchRef,
    handlePlaceCustomTerraConaBuildingRef,
    handleUpdateTerraConaBuildingRef,
    openToolsForBuildingInspectorRef,
    userSelectionSeqRef,
    conformRoadOnPaint,
    sanitizeTerraConaHitForView,
    setDragBoundaryBreach,
    setMovingBuildingId,
    setSelectedId,
    setSelectedTerraConaBuilding,
  } = ctx;
  const inner = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    stopContinuousHeightSculpt(drag);
    setDragBoundaryBreach(null);
    runtimeRef.current?.setActiveGizmoAxis(null);

    // SCM M-1: Cross-map drag (move/scale) routed through SCM pipeline at drag-end
    if (drag.kind === 'move-spatial-entity' || drag.kind === 'scale-spatial-entity') {
      if (drag.moved && drag.lastBoundsWorld) {
        dispatchSpatialIntentRef.current({
          kind: 'resize_or_move',
          entityId: drag.spatialEntityId,
          nextBoundsWorld: drag.lastBoundsWorld,
        });
      }
      dragRef.current = null;
      try {
        canvasRef.current?.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      return;
    }

    // SCM M-1: Local object move/scale — fast direct commit if within bounds;
    // route through SCM pipeline (confirm dialog + auto-grow) ONLY if boundary breached!
    if (
      (drag.kind === 'move-object' || drag.kind === 'scale-object') &&
      drag.spatialEntityId &&
      drag.lastBoundsWorld &&
      spatialContainmentRef.current
    ) {
      const check = checkContainment(
        spatialContainmentRef.current.world,
        drag.spatialEntityId,
        drag.lastBoundsWorld,
      );
      if (!check.fits) {
        onCancelEditBatchRef.current?.();
        dispatchSpatialIntentRef.current({
          kind: 'resize_or_move',
          entityId: drag.spatialEntityId,
          nextBoundsWorld: drag.lastBoundsWorld,
        });
        dragRef.current = null;
        try {
          canvasRef.current?.releasePointerCapture(ev.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }
    }

    if (drag.kind === 'move-terra-cona-building' && !drag.dragActivated) {
      const nextHit = drag.curRotationRad === drag.origRotationRad ? drag.hit : { ...drag.hit, rotationRad: drag.curRotationRad };
      const hit = sanitizeTerraConaHitForView(nextHit, canEditRef.current && !isPlayerViewRef.current);
      userSelectionSeqRef.current += 1;
      if (hit) setSelectedId(null);
      setSelectedTerraConaBuilding(hit);
      setMovingBuildingId(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', hit);
      if (hit) openToolsForBuildingInspectorRef.current();
      dragRef.current = null;
      try { canvasRef.current?.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
      return;
    }
    if (drag.kind === 'height') {
      if (canEditRef.current && !isPlayerViewRef.current) finishHeightSculptDrag({ drag, rt: runtimeRef.current, docRef, onCommitDocRef, onCommitEditBatchRef, setSculptCursorBadge: ctx.setSculptCursorBadge });
      else cancelHeightSculptDrag({ drag, rt: runtimeRef.current, docRef, isTerraConaWorld: terraConaEnabledRef.current, onCancelEditBatchRef, setSculptCursorBadge: ctx.setSculptCursorBadge });
      dragRef.current = null; try { canvasRef.current?.releasePointerCapture(ev.pointerId); } catch { /* ignore */ } return;
    }
    const isEditDrag = drag.kind === 'move-object' || drag.kind === 'move-token' || (drag.kind === 'move-terra-cona-building' && drag.dragActivated) || drag.kind === 'rotate-object' || drag.kind === 'scale-object' || drag.kind === 'biome';
    if (isEditDrag && canEditRef.current && !isPlayerViewRef.current) {
      if (
        drag.kind === 'biome' &&
        drag.subMode === 'stroke' &&
        drag.strokeId &&
        conformRoadOnPaint &&
        docRef.current.heightfield &&
        !docRef.current.heightfield.biomeOnly &&
        !docRef.current.heightfield.deltaMode
      ) {
        const finishedStroke = docRef.current.strokes.find((s) => s.id === drag.strokeId);
        if (finishedStroke && isAtlasConformableRoadStroke(finishedStroke)) {
          const graded = applyMapEdit(docRef.current, {
            op: 'conform_path_slope',
            points: finishedStroke.points,
            width: finishedStroke.width,
          });
          if (graded !== docRef.current) {
            docRef.current = graded;
            onCommitDocRef.current(graded, false);
          }
        }
      }
      if (onCommitEditBatchRef.current) {
        onCommitEditBatchRef.current();
      } else {
        onCommitDocRef.current(docRef.current, true);
      }
    }
    const clickDown = terraConaClickDownRef.current;
    terraConaClickDownRef.current = null;
    if (
      clickDown &&
      clickDown.pointerId === ev.pointerId &&
      drag.kind === 'pan' &&
      terraConaEnabledRef.current
    ) {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (rt && canvas) {
        const rect = canvas.getBoundingClientRect();
        const px = ev.clientX - rect.left;
        const py = ev.clientY - rect.top;
        if (Math.hypot(px - clickDown.px, py - clickDown.py) <= 12) {
          const activePlaceAsset = placingAssetIdRef.current;
          const activeMoveId = movingBuildingIdRef.current;
          if (activePlaceAsset && canEditRef.current && !isPlayerViewRef.current) {
            const pt = rt.pickWorldPointAtScreen(px, py);
            if (pt) {
              const worldPt = rt.terraConaCanvasPointToWorld(pt.x, pt.z);
              handlePlaceCustomTerraConaBuildingRef.current(activePlaceAsset, worldPt.x, worldPt.z);
            }
          } else if (activeMoveId && canEditRef.current && !isPlayerViewRef.current) {
            const pt = rt.pickWorldPointAtScreen(px, py);
            const cur = selectedTerraConaBuildingRef.current;
            if (pt && cur && cur.buildingId === activeMoveId) {
              const worldPt = rt.terraConaCanvasPointToWorld(pt.x, pt.z);
              handleUpdateTerraConaBuildingRef.current(cur, { x: worldPt.x, z: worldPt.z });
              setMovingBuildingId(null);
            }
          } else {
            const rawHit = rt.pickTerraConaBuildingAtScreen(px, py);
            const hit = sanitizeTerraConaHitForView(rawHit, canEditRef.current && !isPlayerViewRef.current);
            userSelectionSeqRef.current += 1;
            if (hit) setSelectedId(null);
            setSelectedTerraConaBuilding(hit);
            setMovingBuildingId(null);
            rt.setTerraConaBuildingHighlight('selected', hit);
            if (hit) {
              openToolsForBuildingInspectorRef.current();
            }
          }
        }
      }
    }
    dragRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
};
  inner(ev);
}

export interface AtlasThreePointerCancelCtx {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly terraConaEnabledRef: MutableRefObject<boolean>;
  readonly terraConaClickDownRef: MutableRefObject<{ px: number; py: number; pointerId: number } | null>;
  readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly setSculptCursorBadge?: (badge: AtlasSculptCursorBadgeState | null) => void;
  readonly setDragBoundaryBreach: Dispatch<SetStateAction<{ readonly entityLabelDe: string; readonly carrierLabelDe: string; } | null>>;
}

export function runAtlasThreePointerCancel(ev: ReactPointerEvent<HTMLCanvasElement>, ctx: AtlasThreePointerCancelCtx): void {
  const { runtimeRef, canvasRef, dragRef, docRef, terraConaEnabledRef, terraConaClickDownRef, onCancelEditBatchRef, setDragBoundaryBreach } = ctx;
  const drag = dragRef.current;
  if (!drag) return;
  if (drag.kind === 'height') { cancelHeightSculptDrag({ drag, rt: runtimeRef.current, docRef, isTerraConaWorld: terraConaEnabledRef.current, onCancelEditBatchRef, setSculptCursorBadge: ctx.setSculptCursorBadge }); }
  else {
    stopContinuousHeightSculpt(drag); runtimeRef.current?.setTerrainBrushPreview(null);
    if (drag.kind === 'move-terra-cona-building' || drag.kind === 'move-object' || drag.kind === 'move-token' || drag.kind === 'rotate-object' || drag.kind === 'scale-object' || drag.kind === 'biome') onCancelEditBatchRef.current?.();
  }
  setDragBoundaryBreach(null); runtimeRef.current?.setActiveGizmoAxis(null); terraConaClickDownRef.current = null; dragRef.current = null;
  try { canvasRef.current?.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
}
