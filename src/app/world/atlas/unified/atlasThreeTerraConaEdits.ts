import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  addTerraConaCustomBuilding,
  fingerprintTerraConaBuildingEdits,
  isTerraConaBuildingEditsEmpty,
  markTerraConaBuildingDeleted,
  restoreTerraConaBuilding,
  updateTerraConaCustomBuilding,
  upsertTerraConaBuildingOverride,
  validateBuildingStretchPlacement,
  type TerraConaBuildingEditsState,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
} from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingEditPatch } from '../TerraConaBuildingInspector';
import type {
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export function sanitizeTerraConaHitForViewPure(
  hit: TerraConaBuildingPickHit | null,
  allowGm: boolean,
): TerraConaBuildingPickHit | null {
  if (!hit) return null;
  if (allowGm) return hit;
  if (
    hit.gmNote === undefined &&
    hit.interiorUpperFloors === undefined &&
    hit.interiorHasCellar === undefined &&
    hit.interiorHasSecretDungeon === undefined &&
    hit.interiorDungeonTheme === undefined &&
    hit.interiorSeedOffset === undefined &&
    hit.interiorSecretForPlayers === undefined
  ) {
    return hit;
  }
  return {
    ...hit,
    gmNote: undefined,
    interiorUpperFloors: undefined,
    interiorHasCellar: undefined,
    interiorHasSecretDungeon: undefined,
    interiorDungeonTheme: undefined,
    interiorSeedOffset: undefined,
    interiorSecretForPlayers: undefined,
  };
}

export interface UseAtlasThreeTerraConaEditsArgs {
  readonly doc: UnifiedCanvasDoc;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canEdit: boolean;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerView: boolean;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly terraConaSettlementCapital: string | null | undefined;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly selectedTerraConaBuildingRef: MutableRefObject<TerraConaBuildingPickHit | null>;
  readonly setSelectedTerraConaBuilding: Dispatch<SetStateAction<TerraConaBuildingPickHit | null>>;
  readonly setPlacingAssetId: Dispatch<SetStateAction<string | null>>;
  readonly setMovingBuildingId: Dispatch<SetStateAction<string | null>>;
  readonly setTool: Dispatch<SetStateAction<AtlasThreeToolId>>;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly userSelectionSeqRef: MutableRefObject<number>;
  readonly onCommitDocRef: MutableRefObject<(next: UnifiedCanvasDoc, recordHistory?: boolean) => void>;
  readonly openToolsForBuildingInspectorRef: MutableRefObject<() => void>;
}

export function useAtlasThreeTerraConaEdits(args: UseAtlasThreeTerraConaEditsArgs) {
  const {
    doc,
    docRef,
    canEdit,
    canEditRef,
    isPlayerView,
    isPlayerViewRef,
    terraConaSettlementCapital,
    runtimeRef,
    selectedTerraConaBuildingRef,
    setSelectedTerraConaBuilding,
    setPlacingAssetId,
    setMovingBuildingId,
    setTool,
    setSelectedId,
    userSelectionSeqRef,
    onCommitDocRef,
    openToolsForBuildingInspectorRef,
  } = args;

  const sanitizeTerraConaHitForView = sanitizeTerraConaHitForViewPure;
  const [stretchBlockedReason, setStretchBlockedReason] = useState<'road' | 'water' | null>(null);

  // Clear edit modes and strip GM-only selection fields immediately when edit rights drop or player view activates.
  useEffect(() => {
    if (!canEdit || isPlayerView) {
      setPlacingAssetId(null);
      setMovingBuildingId(null);
      setTool((prev) => (prev === 'hand' || prev === 'select' ? prev : 'hand'));
      setSelectedTerraConaBuilding((prev) => sanitizeTerraConaHitForView(prev, false));
    }
  }, [canEdit, isPlayerView, sanitizeTerraConaHitForView]);

  // Keep selectedTerraConaBuilding synced with doc.terraConaEdits across Undo/Redo, deletes & reloads.
  useEffect(() => {
    const sel = selectedTerraConaBuildingRef.current;
    if (!sel) return;
    const allowGm = canEdit && !isPlayerView;
    const edits = doc.terraConaEdits;
    if (sel.isCustom) {
      const b = edits?.customBuildings.find((item) => item.id === sel.buildingId);
      if (!b) {
        setSelectedTerraConaBuilding(null);
        setMovingBuildingId(null);
        runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
        return;
      }
      if (
        b.assetId !== sel.assetId ||
        b.x !== sel.worldX ||
        b.z !== sel.worldZ ||
        b.rotationRad !== sel.rotationRad ||
        b.scale !== sel.scale ||
        b.scaleX !== sel.scaleX ||
        b.scaleZ !== sel.scaleZ ||
        b.customName !== sel.customName ||
        (allowGm && b.gmNote !== sel.gmNote) ||
        (allowGm &&
          (b.interiorUpperFloors !== sel.interiorUpperFloors ||
            b.interiorHasCellar !== sel.interiorHasCellar ||
            b.interiorHasSecretDungeon !== sel.interiorHasSecretDungeon ||
            b.interiorDungeonTheme !== sel.interiorDungeonTheme ||
            b.interiorSeedOffset !== sel.interiorSeedOffset ||
            b.interiorSecretForPlayers !== sel.interiorSecretForPlayers))
      ) {
        setSelectedTerraConaBuilding(
          sanitizeTerraConaHitForView(
            {
              ...sel,
              assetId: b.assetId,
              worldX: b.x,
              worldZ: b.z,
              rotationRad: b.rotationRad,
              scale: b.scale,
              scaleX: b.scaleX,
              scaleZ: b.scaleZ,
              customName: b.customName,
              gmNote: allowGm ? b.gmNote : undefined,
              interiorUpperFloors: allowGm ? b.interiorUpperFloors : undefined,
              interiorHasCellar: allowGm ? b.interiorHasCellar : undefined,
              interiorHasSecretDungeon: allowGm ? b.interiorHasSecretDungeon : undefined,
              interiorDungeonTheme: allowGm ? b.interiorDungeonTheme : undefined,
              interiorSeedOffset: allowGm ? b.interiorSeedOffset : undefined,
              interiorSecretForPlayers: allowGm ? b.interiorSecretForPlayers : undefined,
            },
            allowGm,
          ),
        );
      }
      return;
    }
    const ov =
      edits && Object.hasOwn(edits.overrides, sel.buildingId)
        ? edits.overrides[sel.buildingId]
        : undefined;
    if (ov?.deleted === true) {
      setSelectedTerraConaBuilding(null);
      setMovingBuildingId(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
      return;
    }
    // Read override fields directly from doc.terraConaEdits so Undo/Redo & metadata edits never wait on async 80ms sync.
    const liveHit = runtimeRef.current?.getTerraConaBuildingHitById(sel.buildingId) ?? null;
    const baseHit = liveHit ?? sel;
    const nextAssetId = ov?.assetId ?? baseHit.assetId;
    const nextWorldX = ov?.x ?? baseHit.worldX;
    const nextWorldZ = ov?.z ?? baseHit.worldZ;
    const nextRotationRad = ov?.rotationRad ?? baseHit.rotationRad;
    const nextScale = ov?.scale ?? baseHit.scale;
    const nextScaleX = ov?.scaleX;
    const nextScaleZ = ov?.scaleZ;
    const nextCustomName = ov?.customName;
    const nextHasOverride = Boolean(ov);
    const nextGmNote = allowGm ? ov?.gmNote : undefined;
    const nextUpper = allowGm ? ov?.interiorUpperFloors : undefined;
    const nextCellar = allowGm ? ov?.interiorHasCellar : undefined;
    const nextSecretDungeon = allowGm ? ov?.interiorHasSecretDungeon : undefined;
    const nextTheme = allowGm ? ov?.interiorDungeonTheme : undefined;
    const nextSeedOffset = allowGm ? ov?.interiorSeedOffset : undefined;
    const nextSecretForPlayers = allowGm ? ov?.interiorSecretForPlayers : undefined;
    if (
      nextAssetId !== sel.assetId ||
      nextWorldX !== sel.worldX ||
      nextWorldZ !== sel.worldZ ||
      nextRotationRad !== sel.rotationRad ||
      nextScale !== sel.scale ||
      nextScaleX !== sel.scaleX ||
      nextScaleZ !== sel.scaleZ ||
      nextCustomName !== sel.customName ||
      nextHasOverride !== sel.hasOverride ||
      (allowGm && nextGmNote !== sel.gmNote) ||
      (allowGm &&
        (nextUpper !== sel.interiorUpperFloors ||
          nextCellar !== sel.interiorHasCellar ||
          nextSecretDungeon !== sel.interiorHasSecretDungeon ||
          nextTheme !== sel.interiorDungeonTheme ||
          nextSeedOffset !== sel.interiorSeedOffset ||
          nextSecretForPlayers !== sel.interiorSecretForPlayers))
    ) {
      setSelectedTerraConaBuilding(
        sanitizeTerraConaHitForView(
          {
            ...baseHit,
            assetId: nextAssetId,
            worldX: nextWorldX,
            worldZ: nextWorldZ,
            rotationRad: nextRotationRad,
            scale: nextScale,
            scaleX: nextScaleX,
            scaleZ: nextScaleZ,
            customName: nextCustomName,
            hasOverride: nextHasOverride,
            gmNote: nextGmNote,
            interiorUpperFloors: nextUpper,
            interiorHasCellar: nextCellar,
            interiorHasSecretDungeon: nextSecretDungeon,
            interiorDungeonTheme: nextTheme,
            interiorSeedOffset: nextSeedOffset,
            interiorSecretForPlayers: nextSecretForPlayers,
          },
          allowGm,
        ),
      );
    }
  }, [canEdit, doc.terraConaEdits, isPlayerView, sanitizeTerraConaHitForView]);

  const applyTerraConaEdits = useCallback(
    (nextEdits: TerraConaBuildingEditsState, recordHistory = true) => {
      if (!canEditRef.current || isPlayerViewRef.current) return false;
      const current = docRef.current;
      const prevFp = fingerprintTerraConaBuildingEdits(current.terraConaEdits);
      const nextFp = fingerprintTerraConaBuildingEdits(nextEdits);
      if (prevFp === nextFp) return false;
      const nextDoc = isTerraConaBuildingEditsEmpty(nextEdits)
        ? (() => {
            const { terraConaEdits: _dropped, ...rest } = current;
            void _dropped;
            return rest;
          })()
        : { ...current, terraConaEdits: nextEdits };
      docRef.current = nextDoc;
      onCommitDocRef.current(nextDoc, recordHistory);
      return true;
    },
    [],
  );

  const handleUpdateTerraConaBuilding = useCallback(
    (
      hit: TerraConaBuildingPickHit,
      patch: TerraConaBuildingEditPatch,
      recordHistory = true,
    ) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      if (patch.scaleX !== undefined || patch.scaleZ !== undefined || patch.scale !== undefined || patch.rotationRad !== undefined || patch.x !== undefined || patch.z !== undefined) {
        const prevSX = hit.scaleX ?? 1;
        const prevSZ = hit.scaleZ ?? 1;
        const nextSX = patch.scaleX ?? prevSX;
        const nextSZ = patch.scaleZ ?? prevSZ;
        const nextS = patch.scale ?? hit.scale;
        const roadSegments = docRef.current.strokes
          .filter((s) => Boolean(s.roadMeta && s.points.length >= 2))
          .flatMap((s) => s.points.slice(1).map((b, idx) => {
            const a = s.points[idx]!;
            return { ax: a[0], az: a[1], bx: b[0], bz: b[1], halfWidthWu: Math.max(1.2, s.width * 0.5) };
          }));
        const rt = runtimeRef.current;
        const stretchCheck = validateBuildingStretchPlacement({
          x: patch.x ?? hit.worldX,
          z: patch.z ?? hit.worldZ,
          rotationRad: patch.rotationRad ?? hit.rotationRad,
          baseWidthWu: Math.max(3, (hit.widthM ?? 8) * 0.45),
          baseDepthWu: Math.max(3, (hit.depthM ?? 8) * 0.45),
          scale: nextS,
          scaleX: nextSX,
          scaleZ: nextSZ,
          waterLevel: docRef.current.heightfield?.waterLevel ?? 0,
          sampleY: rt ? (wx, wz) => rt.sampleTerrainElevation(wx, wz) : undefined,
          roadSegments,
        });
        const isExpanding = nextSX > prevSX || nextSZ > prevSZ || nextS > hit.scale;
        if (!stretchCheck.valid && isExpanding && (patch.scaleX !== undefined || patch.scaleZ !== undefined || patch.scale !== undefined)) {
          setStretchBlockedReason(stretchCheck.reason ?? 'road');
          return;
        }
        setStretchBlockedReason(null);
      }
      const currentEdits = docRef.current.terraConaEdits;
      const nextEdits = hit.isCustom
        ? updateTerraConaCustomBuilding(currentEdits, hit.buildingId, patch)
        : upsertTerraConaBuildingOverride(currentEdits, hit.buildingId, patch);
      if (!applyTerraConaEdits(nextEdits, recordHistory)) return;
      if (hit.isCustom) {
        const updated = nextEdits.customBuildings.find((b) => b.id === hit.buildingId);
        if (updated) {
          setSelectedTerraConaBuilding((prev) =>
            prev && prev.buildingId === hit.buildingId
              ? {
                  ...prev,
                  assetId: updated.assetId,
                  worldX: updated.x,
                  worldZ: updated.z,
                  rotationRad: updated.rotationRad,
                  scale: updated.scale,
                  scaleX: updated.scaleX,
                  scaleZ: updated.scaleZ,
                  customName: updated.customName,
                  gmNote: updated.gmNote,
                  interiorUpperFloors: updated.interiorUpperFloors,
                  interiorHasCellar: updated.interiorHasCellar,
                  interiorHasSecretDungeon: updated.interiorHasSecretDungeon,
                  interiorDungeonTheme: updated.interiorDungeonTheme,
                  interiorSeedOffset: updated.interiorSeedOffset,
                  interiorSecretForPlayers: updated.interiorSecretForPlayers,
                }
              : prev,
          );
        }
      } else {
        const ov = Object.hasOwn(nextEdits.overrides, hit.buildingId)
          ? nextEdits.overrides[hit.buildingId]
          : undefined;
        setSelectedTerraConaBuilding((prev) =>
          prev && prev.buildingId === hit.buildingId
            ? {
                ...prev,
                assetId: ov?.assetId ?? prev.assetId,
                worldX: ov?.x ?? prev.worldX,
                worldZ: ov?.z ?? prev.worldZ,
                rotationRad: ov?.rotationRad ?? prev.rotationRad,
                scale: ov?.scale ?? prev.scale,
                scaleX: ov?.scaleX,
                scaleZ: ov?.scaleZ,
                customName: ov?.customName,
                gmNote: ov?.gmNote,
                interiorUpperFloors: ov?.interiorUpperFloors,
                interiorHasCellar: ov?.interiorHasCellar,
                interiorHasSecretDungeon: ov?.interiorHasSecretDungeon,
                interiorDungeonTheme: ov?.interiorDungeonTheme,
                interiorSeedOffset: ov?.interiorSeedOffset,
                interiorSecretForPlayers: ov?.interiorSecretForPlayers,
                hasOverride: Boolean(ov),
              }
            : prev,
        );
      }
    },
    [applyTerraConaEdits],
  );

  const handleDeleteTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const nextEdits = markTerraConaBuildingDeleted(docRef.current.terraConaEdits, hit.buildingId);
      applyTerraConaEdits(nextEdits);
      setMovingBuildingId(null);
      setSelectedTerraConaBuilding(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
    },
    [applyTerraConaEdits],
  );

  const handleRestoreTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const nextEdits = restoreTerraConaBuilding(docRef.current.terraConaEdits, hit.buildingId);
      applyTerraConaEdits(nextEdits);
      setSelectedTerraConaBuilding(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
    },
    [applyTerraConaEdits],
  );

  const handlePlaceCustomTerraConaBuilding = useCallback(
    (assetId: string, worldX: number, worldZ: number) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
      if (!def) return;
      let nearest = TERRA_CONA_REALMS[0]!;
      let bestDistSq = Infinity;
      for (const r of TERRA_CONA_REALMS) {
        const dx = r.capitalX - worldX;
        const dz = r.capitalY - worldZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = r;
        }
      }
      const { state, building } = addTerraConaCustomBuilding(docRef.current.terraConaEdits, {
        assetId,
        x: worldX,
        z: worldZ,
        rotationRad: 0,
        scale: 1,
        capital: terraConaSettlementCapital ?? nearest.capital,
        realm: nearest.name,
        landmark: def.role === 'landmark',
      });
      if (!building) return;
      if (!applyTerraConaEdits(state)) return;
      setPlacingAssetId(null);
      const nextHit: TerraConaBuildingPickHit = {
        capital: building.capital,
        realm: building.realm,
        buildingId: building.id,
        assetId: building.assetId,
        landmark: building.landmark,
        kind: 'custom_building',
        rotationRad: building.rotationRad,
        scale: building.scale,
        isCustom: true,
        hasOverride: false,
        worldX: building.x,
        worldY: 0,
        worldZ: building.z,
        radiusWu: building.landmark ? 2.4 : 1.8,
      };
      userSelectionSeqRef.current += 1;
      setSelectedId(null);
      setSelectedTerraConaBuilding(nextHit);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', nextHit);
      openToolsForBuildingInspectorRef.current();
    },
    [applyTerraConaEdits, terraConaSettlementCapital],
  );
  const handlePlaceCustomTerraConaBuildingRef = useRef(handlePlaceCustomTerraConaBuilding);
  handlePlaceCustomTerraConaBuildingRef.current = handlePlaceCustomTerraConaBuilding;
  const handleUpdateTerraConaBuildingRef = useRef(handleUpdateTerraConaBuilding);
  handleUpdateTerraConaBuildingRef.current = handleUpdateTerraConaBuilding;

  return {
    sanitizeTerraConaHitForView,
    applyTerraConaEdits,
    handleUpdateTerraConaBuilding,
    handleDeleteTerraConaBuilding,
    handleRestoreTerraConaBuilding,
    handlePlaceCustomTerraConaBuilding,
    handlePlaceCustomTerraConaBuildingRef,
    handleUpdateTerraConaBuildingRef,
    stretchBlockedReason,
  };
}
