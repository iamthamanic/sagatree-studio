/**
 * useWorldAtlasTerraConaBuildings — On-demand Terra Cona city building interior
 * lifecycle (virtual preview, lazy CAS persistence on first GM edit, reforge, back-to-city).
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import {
  buildTerraConaBuildingInteriorDoc,
  isValidTerraConaBuildingKey,
  terraConaBuildingKey,
  type TerraConaBuildingRef,
} from '../../../domains/world/terra-cona';
import {
  nextTerraConaInteriorSeedOffset,
  redactUnifiedCanvasForParty,
  type AtlasNavCameraView,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import type { TerraConaBuildingPickHit } from '../../../infrastructure/world/atlas-three';
import type { useWorldAtlasEditor } from './useWorldAtlasEditor';

export function readTerraConaMapBuildingKey(
  meta: Readonly<Record<string, unknown>> | undefined,
  isPlayer: boolean,
): string | null {
  const raw = isPlayer ? meta?.partyBuildingKey : meta?.terraConaBuildingKey;
  return isValidTerraConaBuildingKey(raw) ? raw : null;
}

export type VirtualTerraConaBuilding = {
  readonly key: string;
  readonly ref: TerraConaBuildingRef;
  readonly title: string;
  readonly returnMapId: string;
  readonly doc: UnifiedCanvasDoc;
  readonly saving: boolean;
};

export type CityCameraRestoreSnapshot = {
  readonly mapId: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly span: number;
  readonly mode: AtlasNavCameraView['mode'];
  readonly selectedBuildingId?: string;
};

export function useWorldAtlasTerraConaBuildings(params: {
  readonly worldProfileId: string;
  readonly editingAllowed: boolean;
  readonly effectivePlayerView: boolean;
  readonly editor: ReturnType<typeof useWorldAtlasEditor>;
  readonly childMapVms: readonly WorldAtlasMapVm[];
  readonly setChildMapVms: Dispatch<SetStateAction<readonly WorldAtlasMapVm[]>>;
  readonly worldPrimaryMapId: string | null;
  readonly liveNavCameraRef: MutableRefObject<AtlasNavCameraView>;
}) {
  const {
    worldProfileId,
    editingAllowed,
    effectivePlayerView,
    editor,
    childMapVms,
    setChildMapVms,
    worldPrimaryMapId,
    liveNavCameraRef,
  } = params;

  const [virtualBuilding, setVirtualBuilding] = useState<VirtualTerraConaBuilding | null>(null);
  const virtualBuildingDocRef = useRef<UnifiedCanvasDoc | null>(null);
  const virtualBuildingMetaRef = useRef<{
    readonly key: string;
    readonly ref: TerraConaBuildingRef;
    readonly title: string;
    readonly returnMapId: string;
  } | null>(null);
  const virtualPersistInflightRef = useRef(false);
  const virtualEnterSessionIdRef = useRef(0);
  const [transitioningBuildingMapId, setTransitioningBuildingMapId] = useState<string | null>(null);
  const transitioningBuildingSavedRef = useRef<WorldAtlasMapVm | null>(null);
  const [adoptedBuildingTransition, setAdoptedBuildingTransition] = useState<{
    readonly key: string;
    readonly baseEpoch: number;
  } | null>(null);
  const [cityReturnSnapshot, setCityReturnSnapshot] = useState<CityCameraRestoreSnapshot | null>(null);
  const [pendingCityRestore, setPendingCityRestore] = useState<CityCameraRestoreSnapshot | null>(null);
  const [pendingBuildingRestore, setPendingBuildingRestore] = useState<{
    readonly mapId: string;
    readonly buildingId: string;
  } | null>(null);
  const reforgeInflightRef = useRef(false);
  const [virtualSaveError, setVirtualSaveError] = useState<string | null>(null);

  const clearVirtualBuilding = useCallback(() => {
    virtualEnterSessionIdRef.current += 1;
    virtualBuildingDocRef.current = null;
    virtualBuildingMetaRef.current = null;
    transitioningBuildingSavedRef.current = null;
    setTransitioningBuildingMapId(null);
    setAdoptedBuildingTransition(null);
    setVirtualBuilding(null);
    setVirtualSaveError(null);
  }, []);

  const persistedBuildingMapByKey = useMemo(() => {
    const map = new Map<string, WorldAtlasMapVm>();
    for (const vm of childMapVms) {
      const k = readTerraConaMapBuildingKey(vm.generatorMeta, effectivePlayerView);
      if (k) map.set(k, vm);
    }
    return map;
  }, [childMapVms, effectivePlayerView]);

  const persistedBuildingKeys = useMemo(
    () => new Set(persistedBuildingMapByKey.keys()),
    [persistedBuildingMapByKey],
  );

  const persistedTerraConaSeedOffsets = useMemo(() => {
    const out = new Map<string, number>();
    if (effectivePlayerView) return out;
    for (const [k, vm] of persistedBuildingMapByKey.entries()) {
      const tc = vm.generatorMeta?.terraConaBuilding as Record<string, unknown> | undefined;
      const offset = tc?.interiorSeedOffset;
      if (typeof offset === 'number' && Number.isFinite(offset) && offset >= 0) {
        out.set(k, Math.round(offset));
      }
    }
    return out;
  }, [effectivePlayerView, persistedBuildingMapByKey]);

  const latestReforgeGuardRef = useRef({
    editingAllowed,
    effectivePlayerView,
    activeMapId: editor.activeMapId,
  });
  latestReforgeGuardRef.current = {
    editingAllowed,
    effectivePlayerView,
    activeMapId: editor.activeMapId,
  };

  // Fail-closed: if Player View turns ON while inside a virtual on-demand interior, clear immediately.
  useEffect(() => {
    if (!effectivePlayerView || !virtualBuilding) return;
    clearVirtualBuilding();
  }, [effectivePlayerView, virtualBuilding, clearVirtualBuilding]);

  const handleRestoreTerraConaBuildingConsumed = useCallback(() => {
    setPendingBuildingRestore(null);
  }, []);

  const handleEnterTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (effectivePlayerView && hit.interiorSecretForPlayers === true) return;
      const returnMapId = editor.activeMapId ?? worldPrimaryMapId;
      if (!returnMapId) return;
      const cam = liveNavCameraRef.current;
      const snapshot: CityCameraRestoreSnapshot = {
        mapId: returnMapId,
        centerX: Number.isFinite(cam.centerX) ? cam.centerX : hit.worldX,
        centerY: Number.isFinite(cam.centerY) ? cam.centerY : hit.worldZ,
        span: Number.isFinite(cam.span) && cam.span > 0 ? cam.span : 55,
        mode: cam.mode,
        selectedBuildingId: hit.buildingId,
      };
      const ref: TerraConaBuildingRef = {
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        ...(hit.customName ? { customName: hit.customName } : {}),
        kind: hit.kind,
        ...(hit.siteName ? { siteName: hit.siteName } : {}),
        scale: hit.scale,
        ...(hit.interiorUpperFloors !== undefined ? { interiorUpperFloors: hit.interiorUpperFloors } : {}),
        ...(hit.interiorHasCellar !== undefined ? { interiorHasCellar: hit.interiorHasCellar } : {}),
        ...(hit.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: hit.interiorHasSecretDungeon } : {}),
        ...(hit.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: hit.interiorDungeonTheme } : {}),
        ...(hit.interiorSeedOffset !== undefined ? { interiorSeedOffset: hit.interiorSeedOffset } : {}),
        ...(hit.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: hit.interiorSecretForPlayers } : {}),
      };
      const key = terraConaBuildingKey(ref);
      const existing = persistedBuildingMapByKey.get(key);
      if (effectivePlayerView && !existing) return;
      if (existing) {
        if (!editor.setActiveMapId(existing.id)) return;
        setCityReturnSnapshot(snapshot);
        setPendingCityRestore(null);
        setPendingBuildingRestore(null);
        clearVirtualBuilding();
        return;
      }

      setCityReturnSnapshot(snapshot);
      setPendingCityRestore(null);
      setPendingBuildingRestore(null);
      setVirtualSaveError(null);
      virtualEnterSessionIdRef.current += 1;
      transitioningBuildingSavedRef.current = null;
      setTransitioningBuildingMapId(null);
      setAdoptedBuildingTransition(null);

      const spec = buildTerraConaBuildingInteriorDoc(ref);
      const initialDoc = effectivePlayerView
        ? (redactUnifiedCanvasForParty(spec.doc) as UnifiedCanvasDoc)
        : spec.doc;
      virtualBuildingDocRef.current = effectivePlayerView ? null : spec.doc;
      virtualBuildingMetaRef.current = {
        key: spec.key,
        ref: spec.ref,
        title: spec.title,
        returnMapId,
      };
      setVirtualBuilding({
        key: spec.key,
        ref: spec.ref,
        title: spec.title,
        returnMapId,
        doc: initialDoc,
        saving: false,
      });
    },
    [clearVirtualBuilding, editor, effectivePlayerView, liveNavCameraRef, persistedBuildingMapByKey, worldPrimaryMapId],
  );

  const persistVirtualBuilding = useCallback(async () => {
    const meta = virtualBuildingMetaRef.current;
    const latestDoc = virtualBuildingDocRef.current;
    if (!meta || !latestDoc || !editingAllowed || virtualPersistInflightRef.current) return;
    const sessionId = virtualEnterSessionIdRef.current;
    virtualPersistInflightRef.current = true;
    setVirtualSaveError(null);
    setVirtualBuilding((prev) => (prev ? { ...prev, saving: true } : prev));
    try {
      let lastSentDoc = latestDoc;
      const existingTransition = transitioningBuildingSavedRef.current;
      let saved = existingTransition
        ? await editor.upsertBuildingInteriorMap({
            worldProfileId,
            mapId: existingTransition.id,
            parentMapId: existingTransition.parentMapId,
            kind: existingTransition.kind === 'legacy_tiles' ? 'scene' : existingTransition.kind,
            title: existingTransition.title,
            sortOrder: existingTransition.sortOrder,
            bounds: existingTransition.bounds,
            layers: existingTransition.layers,
            basemapStoragePath: existingTransition.basemapStoragePath,
            azgaarMapStoragePath: existingTransition.azgaarMapStoragePath,
            generatorMeta: { ...existingTransition.generatorMeta, unifiedCanvas: lastSentDoc },
            expectedRevision: existingTransition.revision,
          })
        : await editor.upsertBuildingInteriorMap({
            worldProfileId,
            mapId: null,
            parentMapId: meta.returnMapId,
            kind: 'scene',
            title: meta.title,
            sortOrder: null,
            bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
            layers: { type: 'FeatureCollection', features: [] },
            basemapStoragePath: null,
            azgaarMapStoragePath: null,
            generatorMeta: {
              engine: 'unified_canvas',
              auenwelt: false,
              terraConaBuildingKey: meta.key,
              terraConaBuilding: meta.ref,
              unifiedCanvas: lastSentDoc,
            },
            expectedRevision: null,
          });
      if (
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        transitioningBuildingSavedRef.current = saved;
      }
      while (
        virtualBuildingDocRef.current &&
        virtualBuildingDocRef.current !== lastSentDoc &&
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        lastSentDoc = virtualBuildingDocRef.current;
        saved = await editor.upsertBuildingInteriorMap({
          worldProfileId,
          mapId: saved.id,
          parentMapId: saved.parentMapId,
          kind: saved.kind === 'legacy_tiles' ? 'scene' : saved.kind,
          title: saved.title,
          sortOrder: saved.sortOrder,
          bounds: saved.bounds,
          layers: saved.layers,
          basemapStoragePath: saved.basemapStoragePath,
          azgaarMapStoragePath: saved.azgaarMapStoragePath,
          generatorMeta: { ...saved.generatorMeta, unifiedCanvas: lastSentDoc },
          expectedRevision: saved.revision,
        });
        transitioningBuildingSavedRef.current = saved;
      }
      try {
        await editor.reloadList();
      } catch {
        // List refresh failure must not lose the already-persisted map handle.
      }
      if (
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        transitioningBuildingSavedRef.current = saved;
        setTransitioningBuildingMapId(saved.id);
        setVirtualBuilding((prev) => (prev ? { ...prev, saving: false } : prev));
        if (!editor.setActiveMapId(saved.id)) {
          transitioningBuildingSavedRef.current = null;
          setTransitioningBuildingMapId(null);
        }
      }
    } catch (err) {
      if (virtualEnterSessionIdRef.current === sessionId) {
        setVirtualSaveError(
          err instanceof Error ? err.message : 'Gebäude konnte nicht gespeichert werden.',
        );
        setVirtualBuilding((prev) => (prev ? { ...prev, saving: false } : prev));
      }
    } finally {
      virtualPersistInflightRef.current = false;
    }
  }, [editingAllowed, editor, worldProfileId]);

  const handleVirtualBuildingDocChange = useCallback(
    (nextDoc: UnifiedCanvasDoc) => {
      if (!editingAllowed || !virtualBuildingMetaRef.current) return;
      virtualBuildingDocRef.current = nextDoc;
      setVirtualBuilding((prev) => (prev ? { ...prev, doc: nextDoc } : prev));
      void persistVirtualBuilding();
    },
    [editingAllowed, persistVirtualBuilding],
  );

  const isPersistedBuildingActive =
    !virtualBuilding && readTerraConaMapBuildingKey(editor.map?.generatorMeta, effectivePlayerView) !== null;

  useEffect(() => {
    if (!transitioningBuildingMapId) return;
    if (editor.map?.id !== transitioningBuildingMapId) return;
    const adoptedKey = virtualBuildingMetaRef.current?.key ?? null;
    virtualBuildingDocRef.current = null;
    virtualBuildingMetaRef.current = null;
    transitioningBuildingSavedRef.current = null;
    if (adoptedKey) {
      setAdoptedBuildingTransition({ key: adoptedKey, baseEpoch: editor.contentEpoch });
    }
    setVirtualBuilding(null);
    setTransitioningBuildingMapId(null);
  }, [editor.map?.id, editor.contentEpoch, transitioningBuildingMapId]);

  const handleBackToTerraConaCity = useCallback(() => {
    const targetMapId = cityReturnSnapshot?.mapId ?? editor.map?.parentMapId ?? worldPrimaryMapId;
    if (targetMapId && targetMapId !== editor.activeMapId && !editor.setActiveMapId(targetMapId)) {
      return;
    }
    clearVirtualBuilding();
    if (cityReturnSnapshot && targetMapId === cityReturnSnapshot.mapId) {
      setPendingCityRestore(cityReturnSnapshot);
      setPendingBuildingRestore(
        cityReturnSnapshot.selectedBuildingId
          ? { mapId: cityReturnSnapshot.mapId, buildingId: cityReturnSnapshot.selectedBuildingId }
          : null,
      );
    } else {
      setPendingCityRestore(null);
      setPendingBuildingRestore(null);
    }
  }, [cityReturnSnapshot, clearVirtualBuilding, editor, worldPrimaryMapId]);

  const handleReforgePersistedTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!editingAllowed || effectivePlayerView || reforgeInflightRef.current) return;
      const returnMapId = editor.activeMapId ?? worldPrimaryMapId;
      if (!returnMapId) return;
      const key = terraConaBuildingKey({ capital: hit.capital, buildingId: hit.buildingId });
      const existing = persistedBuildingMapByKey.get(key);
      if (!existing) return;
      const existingTc = existing.generatorMeta?.terraConaBuilding as Record<string, unknown> | undefined;
      const existingOffset =
        typeof existingTc?.interiorSeedOffset === 'number' && Number.isFinite(existingTc.interiorSeedOffset)
          ? existingTc.interiorSeedOffset
          : 0;
      const nextSeedOffset = nextTerraConaInteriorSeedOffset(
        Math.max(existingOffset, hit.interiorSeedOffset ?? 0),
      );
      const cam = liveNavCameraRef.current;
      const snapshot: CityCameraRestoreSnapshot = {
        mapId: returnMapId,
        centerX: Number.isFinite(cam.centerX) ? cam.centerX : hit.worldX,
        centerY: Number.isFinite(cam.centerY) ? cam.centerY : hit.worldZ,
        span: Number.isFinite(cam.span) && cam.span > 0 ? cam.span : 55,
        mode: cam.mode,
        selectedBuildingId: hit.buildingId,
      };
      const ref: TerraConaBuildingRef = {
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        ...(hit.customName ? { customName: hit.customName } : {}),
        kind: hit.kind,
        ...(hit.siteName ? { siteName: hit.siteName } : {}),
        scale: hit.scale,
        ...(hit.interiorUpperFloors !== undefined ? { interiorUpperFloors: hit.interiorUpperFloors } : {}),
        ...(hit.interiorHasCellar !== undefined ? { interiorHasCellar: hit.interiorHasCellar } : {}),
        ...(hit.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: hit.interiorHasSecretDungeon } : {}),
        ...(hit.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: hit.interiorDungeonTheme } : {}),
        interiorSeedOffset: nextSeedOffset,
        ...(hit.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: hit.interiorSecretForPlayers } : {}),
      };
      const spec = buildTerraConaBuildingInteriorDoc(ref);
      setVirtualSaveError(null);
      reforgeInflightRef.current = true;
      void editor
        .upsertBuildingInteriorMap({
          worldProfileId,
          mapId: existing.id,
          parentMapId: existing.parentMapId,
          kind: existing.kind === 'legacy_tiles' ? 'scene' : existing.kind,
          title: spec.title,
          sortOrder: existing.sortOrder,
          bounds: existing.bounds,
          layers: existing.layers,
          basemapStoragePath: existing.basemapStoragePath,
          azgaarMapStoragePath: existing.azgaarMapStoragePath,
          generatorMeta: {
            ...existing.generatorMeta,
            terraConaBuildingKey: spec.key,
            terraConaBuilding: spec.ref,
            unifiedCanvas: spec.doc,
          },
          expectedRevision: existing.revision,
        })
        .then(async (saved) => {
          setChildMapVms((prev) => prev.map((vm) => (vm.id === saved.id ? saved : vm)));
          await editor.reloadList().catch(() => {
            /* keep freshly saved VM handle */
          });
          const g = latestReforgeGuardRef.current;
          if (!g.editingAllowed || g.effectivePlayerView || g.activeMapId !== returnMapId) return;
          if (editor.setActiveMapId(saved.id)) {
            setCityReturnSnapshot(snapshot);
            setPendingCityRestore(null);
            setPendingBuildingRestore(null);
          }
        })
        .catch((err) => {
          setVirtualSaveError(
            err instanceof Error ? err.message : 'Innenraum konnte nicht neu generiert werden.',
          );
        })
        .finally(() => {
          reforgeInflightRef.current = false;
        });
    },
    [
      editingAllowed,
      effectivePlayerView,
      editor,
      liveNavCameraRef,
      persistedBuildingMapByKey,
      setChildMapVms,
      worldPrimaryMapId,
      worldProfileId,
    ],
  );

  const activeTerraConaBackHandler =
    virtualBuilding || isPersistedBuildingActive ? handleBackToTerraConaCity : undefined;
  const persistedMapBuildingKey = readTerraConaMapBuildingKey(
    editor.map?.generatorMeta,
    effectivePlayerView,
  );
  const adoptedBuildingEpoch =
    !virtualBuilding &&
    persistedMapBuildingKey &&
    adoptedBuildingTransition?.key === persistedMapBuildingKey
      ? Math.max(0, editor.contentEpoch - adoptedBuildingTransition.baseEpoch)
      : null;
  const unifiedEditorInstanceKey = virtualBuilding
    ? `tc-building:${virtualBuilding.key}:0:${effectivePlayerView ? 'p' : 'gm'}`
    : adoptedBuildingEpoch !== null && persistedMapBuildingKey
      ? `tc-building:${persistedMapBuildingKey}:${adoptedBuildingEpoch}:${effectivePlayerView ? 'p' : 'gm'}`
      : `${editor.map?.id ?? 'none'}:${editor.contentEpoch}:${effectivePlayerView ? 'p' : 'gm'}`;

  useEffect(() => {
    if (!pendingCityRestore || virtualBuilding) return;
    if (
      editor.activeMapId === pendingCityRestore.mapId &&
      editor.map?.id === pendingCityRestore.mapId
    ) {
      const timer = window.setTimeout(() => setPendingCityRestore(null), 1200);
      return () => window.clearTimeout(timer);
    }
  }, [editor.activeMapId, editor.map?.id, pendingCityRestore, virtualBuilding]);

  return {
    virtualBuilding,
    virtualBuildingMetaRef,
    virtualSaveError,
    clearVirtualBuilding,
    persistedBuildingKeys,
    persistedTerraConaSeedOffsets,
    pendingCityRestore,
    pendingBuildingRestore,
    handleRestoreTerraConaBuildingConsumed,
    handleEnterTerraConaBuilding,
    persistVirtualBuilding,
    handleVirtualBuildingDocChange,
    isPersistedBuildingActive,
    activeTerraConaBackHandler,
    handleReforgePersistedTerraConaBuilding,
    unifiedEditorInstanceKey,
  };
}
