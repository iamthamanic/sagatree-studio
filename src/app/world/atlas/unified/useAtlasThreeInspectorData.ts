import { useCallback, useEffect, useMemo, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  ATLAS_PREFAB_CATALOG,
  getAtlasPrefabById,
  resolveAtlasPrefabInstanceParams,
  searchAtlasPrefabs,
  type AtlasPrefabCategory,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
  type UnifiedCanvasToken,
} from '../../../../domains/world/atlas';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export interface UseAtlasThreeInspectorDataArgs {
  readonly doc: UnifiedCanvasDoc;
  readonly activeFloorLevel: number | null;
  readonly canEdit: boolean;
  readonly selectedId: string | null;
  readonly setTokenLabelDraft: Dispatch<SetStateAction<string>>;
  readonly prefabQuery: string;
  readonly prefabCategory: AtlasPrefabCategory | 'all';
  readonly selectedPrefabId: string;
  readonly featureQuery: string;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly onCommitDoc: (next: UnifiedCanvasDoc, recordHistory?: boolean) => void;
  readonly activeTool: AtlasThreeToolId;
}

export function useAtlasThreeInspectorData(args: UseAtlasThreeInspectorDataArgs) {
  const {
    doc,
    activeFloorLevel,
    canEdit,
    selectedId,
    setTokenLabelDraft,
    prefabQuery: prefabSearch,
    prefabCategory,
    selectedPrefabId,
    featureQuery,
    runtimeRef,
    onCommitDoc,
    activeTool,
  } = args;

  const isFloorVisible = useCallback(
    (lvl: number): boolean => {
      if (activeFloorLevel === null) return true;
      if (activeFloorLevel >= 0) return lvl >= 0 && lvl <= activeFloorLevel;
      return lvl === activeFloorLevel;
    },
    [activeFloorLevel],
  );

  const visibleObjects = useMemo(
    () =>
      activeFloorLevel === null
        ? doc.objects
        : doc.objects.filter((o) => isFloorVisible(o.floorLevel ?? 0)),
    [activeFloorLevel, doc.objects, isFloorVisible],
  );

  const selectedObject = useMemo(
    () => (selectedId ? visibleObjects.find((o) => o.id === selectedId) ?? null : null),
    [selectedId, visibleObjects],
  );

  const visibleTokens = useMemo<readonly UnifiedCanvasToken[]>(
    () =>
      activeFloorLevel === null
        ? (doc.tokens ?? [])
        : (doc.tokens ?? []).filter((tk) => isFloorVisible(tk.floorLevel ?? 0)),
    [activeFloorLevel, doc.tokens, isFloorVisible],
  );

  const selectedToken = useMemo<UnifiedCanvasToken | null>(
    () => (selectedId ? visibleTokens.find((tk) => tk.id === selectedId) ?? null : null),
    [selectedId, visibleTokens],
  );

  useEffect(() => {
    setTokenLabelDraft(selectedToken?.label ?? '');
  }, [selectedToken?.id, selectedToken?.label]);

  const selectedDoor = useMemo(() => {
    if (!selectedId) return null;
    const dr = (doc.doors ?? []).find((d) => d.id === selectedId);
    if (!dr) return null;
    if (activeFloorLevel === null) return dr;
    const parentWall = doc.walls.find((w) => w.id === dr.wallId);
    const fl = dr.floorLevel ?? parentWall?.floorLevel ?? 0;
    return isFloorVisible(fl) ? dr : null;
  }, [activeFloorLevel, doc.doors, doc.walls, isFloorVisible, selectedId]);

  const filteredPrefabs = useMemo(
    () => searchAtlasPrefabs(prefabSearch, prefabCategory),
    [prefabCategory, prefabSearch],
  );

  const activePrefabDef = useMemo(
    () => getAtlasPrefabById(selectedPrefabId) ?? ATLAS_PREFAB_CATALOG[0]!,
    [selectedPrefabId],
  );

  const selectedPrefabDef = useMemo(
    () => (selectedObject?.prefab ? getAtlasPrefabById(selectedObject.prefab.prefabId) : null),
    [selectedObject],
  );

  const selectedPrefabResolved = useMemo(
    () => (selectedObject?.prefab ? resolveAtlasPrefabInstanceParams(selectedObject.prefab) : null),
    [selectedObject],
  );

  useEffect(() => {
    if ((activeTool !== 'stamp' && activeTool !== 'token' && activeTool !== 'fog') || !canEdit) {
      runtimeRef.current?.setPlacementPreview(null);
    }
  }, [activeTool, canEdit]);

  const inspectorBatchRef = useRef(false);

  const filteredTokens = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    if (!q) return visibleTokens.slice(0, 24);
    return visibleTokens
      .filter(
        (tk) =>
          tk.id.toLowerCase().includes(q) ||
          tk.label.toLowerCase().includes(q) ||
          tk.kind.toLowerCase().includes(q) ||
          Boolean(tk.refId && tk.refId.toLowerCase().includes(q)),
      )
      .slice(0, 40);
  }, [featureQuery, visibleTokens]);

  const filteredObjects = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    if (!q) return visibleObjects.slice(0, 24);
    return visibleObjects
      .filter((o) => {
        const prefabLabel = o.prefab ? getAtlasPrefabById(o.prefab.prefabId)?.labelDe : undefined;
        return (
          o.id.toLowerCase().includes(q) ||
          o.type.toLowerCase().includes(q) ||
          Boolean(prefabLabel && prefabLabel.toLowerCase().includes(q)) ||
          Boolean(o.prefab && o.prefab.prefabId.toLowerCase().includes(q))
        );
      })
      .slice(0, 40);
  }, [featureQuery, visibleObjects]);

  const toggleLayer = useCallback(
    (layerId: UnifiedCanvasLayerId, checked: boolean) => {
      onCommitDoc(
        {
          ...doc,
          layers: { ...doc.layers, [layerId]: checked },
        },
        true,
      );
    },
    [doc, onCommitDoc],
  );

  return {
    isFloorVisible,
    visibleObjects,
    selectedObject,
    visibleTokens,
    selectedToken,
    selectedDoor,
    filteredPrefabs,
    activePrefabDef,
    selectedPrefabDef,
    selectedPrefabResolved,
    inspectorBatchRef,
    filteredTokens,
    filteredObjects,
    toggleLayer,
  };
}
