/**
 * useWorldAtlasWorkbenchWebglNav — WebGL nav tree state, CRUD callbacks, and
 * single-map edit/return camera snapshot logic extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/useWorldAtlasWorkbenchWebglNav.ts
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  buildAtlasWebglNavTree,
  worldNodeKindFromWebglNavUiKind,
  type AtlasPlaceNavItem,
  type WorldPlaceMapLinkVm,
  type WorldPlaceVm,
} from '../../../domains/world/places';
import { tryNodeKindFromPlaceKind, type WorldNodeKind } from '../../../domains/world/hierarchy';
import type { AtlasWorldCameraState, WorldAtlasMapSummary, WorldAtlasMapVm } from '../../../domains/world/atlas';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';
import type { WebglNavCreateRequest } from './WebglNavTreeActionHost';

export type WorldFocusRestore = {
  readonly camera: AtlasWorldCameraState;
  readonly focusedMapId: string | null;
  readonly focusedPlaceId: string | null;
};

export function useWorldAtlasWorkbenchWebglNav({
  worldProfileId,
  title,
  editingAllowed,
  worldPrimaryMapId,
  activeMap,
  activeMapId,
  breadcrumb,
  summaries,
  worldPlaces,
  worldLinks,
  placeNavStatus,
  placeNavError,
  setActivePlaceId,
  setPlaceNavTick,
  setActiveMapId,
  openMapWithHierarchy,
}: {
  readonly worldProfileId: string;
  readonly title: string;
  readonly editingAllowed: boolean;
  readonly worldPrimaryMapId: string | null;
  readonly activeMap: WorldAtlasMapVm | null;
  readonly activeMapId: string | null;
  readonly breadcrumb: readonly WorldAtlasMapSummary[];
  readonly summaries: readonly WorldAtlasMapSummary[];
  readonly worldPlaces: readonly WorldPlaceVm[];
  readonly worldLinks: readonly WorldPlaceMapLinkVm[];
  readonly placeNavStatus: Parameters<typeof buildAtlasWebglNavTree>[0]['status'];
  readonly placeNavError: string | null;
  readonly setActivePlaceId: (id: string | null) => void;
  readonly setPlaceNavTick: (updater: (t: number) => number) => void;
  readonly setActiveMapId: (id: string | null) => boolean;
  readonly openMapWithHierarchy: (mapId: string, mode: 'child' | 'ancestor' | 'raw') => void;
  readonly placeNav?: readonly AtlasPlaceNavItem[];
}) {
  const [webglCreateRequest, setWebglCreateRequest] = useState<WebglNavCreateRequest | null>(null);
  const [webglArchivePlaceId, setWebglArchivePlaceId] = useState<string | null>(null);
  const [webglReparentPlaceId, setWebglReparentPlaceId] = useState<string | null>(null);
  const [webglActionError, setWebglActionError] = useState<string | null>(null);
  const savedWorldReturnRef = useRef<WorldFocusRestore | null>(null);
  const [pendingWorldRestore, setPendingWorldRestore] = useState<WorldFocusRestore | null>(null);

  const webglNavTree = useMemo(
    () =>
      buildAtlasWebglNavTree({
        worldProfileId,
        worldLabel: title,
        worldPrimaryMapId,
        places: worldPlaces,
        links: worldLinks,
        status: placeNavStatus,
        errorMessage: placeNavError,
      }),
    [worldProfileId, title, worldPrimaryMapId, worldPlaces, worldLinks, placeNavStatus, placeNavError],
  );

  const openTargetMapByRelation = useCallback(
    (mapId: string) => {
      const crumb = breadcrumb.some((c) => c.id === mapId);
      const summary = summaries.find((s) => s.id === mapId);
      const isDirect = !!activeMapId && summary?.parentMapId === activeMapId;
      openMapWithHierarchy(mapId, crumb ? 'ancestor' : isDirect ? 'child' : 'raw');
    },
    [activeMapId, breadcrumb, openMapWithHierarchy, summaries],
  );

  const handleRequestEditMap = useCallback(
    (payload: {
      readonly mapId: string;
      readonly placeId: string | null;
      readonly worldCamera: AtlasWorldCameraState | null;
      readonly focusedMapId: string | null;
    }) => {
      if (activeMap?.parentMapId === null && payload.worldCamera) {
        savedWorldReturnRef.current = {
          camera: payload.worldCamera,
          focusedMapId: payload.focusedMapId ?? payload.mapId,
          focusedPlaceId: payload.placeId,
        };
      }
      if (payload.placeId) setActivePlaceId(payload.placeId);
      openTargetMapByRelation(payload.mapId);
    },
    [activeMap?.parentMapId, openTargetMapByRelation, setActivePlaceId],
  );

  const handleReturnToWorldFromEdit = useCallback(() => {
    if (!worldPrimaryMapId) return;
    const saved = savedWorldReturnRef.current;
    savedWorldReturnRef.current = null;
    if (saved) setPendingWorldRestore(saved);
    setActivePlaceId(saved?.focusedPlaceId ?? null);
    if (activeMapId !== worldPrimaryMapId) {
      openMapWithHierarchy(worldPrimaryMapId, 'ancestor');
    }
  }, [activeMapId, openMapWithHierarchy, setActivePlaceId, worldPrimaryMapId]);

  const onWebglNavRename = editingAllowed
    ? async ({ placeId, label }: { readonly placeId: string; readonly label: string }) => {
        try {
          setWebglActionError(null);
          await worldPlaceService.renameNode({ worldProfileId, placeId, name: label });
          setPlaceNavTick((t) => t + 1);
        } catch (err) {
          console.error('[atlas] rename from WebGL nav:', err);
          setWebglActionError(err instanceof Error ? err.message : 'Umbenennen fehlgeschlagen.');
        }
      }
    : undefined;

  const onWebglNavAdd = editingAllowed
    ? ({ uiKind, parentId }: { readonly uiKind: string; readonly parentId: string | null }) => {
        const childKind = worldNodeKindFromWebglNavUiKind(uiKind);
        if (!childKind) {
          setWebglActionError('Dieser Typ kann hier nicht angelegt werden.');
          return;
        }
        const worldRootId = webglNavTree?.worldId ?? `world:${worldProfileId.trim()}`;
        let parentPlaceId: string | null = null;
        let parentKind: WorldNodeKind | null = null;
        if (parentId && parentId !== worldRootId && parentId !== 'atlas') {
          parentPlaceId = parentId;
          parentKind =
            tryNodeKindFromPlaceKind(worldPlaces.find((p) => p.id === parentId)?.kind ?? '') ??
            null;
        }
        setWebglActionError(null);
        setWebglCreateRequest({ childKind, parentPlaceId, parentKind });
      }
    : undefined;

  const onWebglNavDuplicate = editingAllowed
    ? ({ placeId }: { readonly placeId: string }) => {
        setWebglActionError(null);
        void worldPlaceService
          .duplicateNode({ worldProfileId, placeId, deep: false })
          .then((result) => {
            setPlaceNavTick((t) => t + 1);
            const newPlaceId = String(result.targetPlaceId ?? result.placeId ?? '');
            const newMapId =
              result.targetMapId == null && result.primaryMapId == null
                ? null
                : String(result.targetMapId ?? result.primaryMapId);
            if (newPlaceId) setActivePlaceId(newPlaceId);
            if (newMapId) setActiveMapId(newMapId);
          })
          .catch((err) => {
            console.error('[atlas] duplicate from WebGL nav:', err);
            setWebglActionError(err instanceof Error ? err.message : 'Duplizieren fehlgeschlagen.');
          });
      }
    : undefined;

  const onWebglNavArchive = editingAllowed
    ? ({ placeId }: { readonly placeId: string }) => {
        setWebglActionError(null);
        setWebglArchivePlaceId(placeId);
      }
    : undefined;

  const onWebglNavReparent = editingAllowed
    ? ({ placeId }: { readonly placeId: string }) => {
        setWebglActionError(null);
        setWebglReparentPlaceId(placeId);
      }
    : undefined;

  return {
    webglNavTree,
    webglCreateRequest,
    setWebglCreateRequest,
    webglArchivePlaceId,
    setWebglArchivePlaceId,
    webglReparentPlaceId,
    setWebglReparentPlaceId,
    webglActionError,
    pendingWorldRestore,
    setPendingWorldRestore,
    openTargetMapByRelation,
    handleRequestEditMap,
    handleReturnToWorldFromEdit,
    onWebglNavRename,
    onWebglNavAdd,
    onWebglNavDuplicate,
    onWebglNavArchive,
    onWebglNavReparent,
  };
}
