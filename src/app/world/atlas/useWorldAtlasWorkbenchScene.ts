/**
 * useWorldAtlasWorkbenchScene — scene-graph child map hydration, pins, Terra Cona
 * presentation flags, and reduced-motion state extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/useWorldAtlasWorkbenchScene.ts
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TERRA_CONA_CAPITAL_NAMES,
  TERRA_CONA_REALM_NAMES,
  isTerraConaBasemapUrl,
} from '../../../domains/world/terra-cona';
import {
  buildAtlasMapPins,
  buildAtlasWorldPins,
  type UnifiedCanvasDoc,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import type { WorldPlaceMapLinkVm, WorldPlaceVm } from '../../../domains/world/places';
import { useWorldAtlasChildSceneMaps } from './useWorldAtlasChildSceneMaps';

export function useWorldAtlasReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return reducedMotion;
}

export function resolveTerraConaBasemapState(activeMap: WorldAtlasMapVm | null): {
  readonly terraConaBasemapUrl: string | null;
  readonly terraConaActive: boolean;
} {
  const rawUrl =
    typeof activeMap?.generatorMeta?.basemapPublicUrl === 'string'
      ? activeMap.generatorMeta.basemapPublicUrl
      : null;
  const terraConaBasemapUrl = rawUrl?.startsWith('/auenwelt/')
    ? rawUrl.replace(/^\/auenwelt\//, '/terra-cona/')
    : rawUrl;
  const terraConaActive =
    isTerraConaBasemapUrl(terraConaBasemapUrl) || activeMap?.generatorMeta?.auenwelt === true;
  return { terraConaBasemapUrl, terraConaActive };
}

export function useWorldAtlasWorkbenchScene({
  worldProfileId,
  effectivePlayerView,
  sagaPublicId,
  isListScopeSynced,
  summaries,
  activeMap,
  activeMapId,
  contentEpoch,
  canvasDoc,
  worldPlaces,
  worldLinks,
  terraConaActive,
}: {
  readonly worldProfileId: string;
  readonly effectivePlayerView: boolean;
  readonly sagaPublicId: string | null;
  readonly isListScopeSynced: boolean;
  readonly summaries: readonly WorldAtlasMapSummary[];
  readonly activeMap: WorldAtlasMapVm | null;
  readonly activeMapId: string | null;
  readonly contentEpoch: number;
  readonly canvasDoc: UnifiedCanvasDoc;
  readonly worldPlaces: readonly WorldPlaceVm[];
  readonly worldLinks: readonly WorldPlaceMapLinkVm[];
  readonly terraConaActive: boolean;
}) {
  const [childMapVms, setChildMapVms] = useState<readonly WorldAtlasMapVm[]>([]);
  const worldRootSummaryId = useMemo(
    () =>
      summaries.find(
        (s) => s.parentMapId === null && (s.kind === 'world' || s.kind === 'legacy_tiles'),
      )?.id ??
      summaries.find((s) => s.parentMapId === null)?.id ??
      null,
    [summaries],
  );
  const childSummaryKey = useMemo(
    () =>
      worldRootSummaryId
        ? summaries
            .filter((s) => s.id !== worldRootSummaryId)
            .map((s) => `${s.id}:${s.revision}`)
            .sort()
            .join('|')
        : '',
    [worldRootSummaryId, summaries],
  );
  const childMapVmsRef = useRef<readonly WorldAtlasMapVm[]>(childMapVms);
  const spatialPersistInFlightRef = useRef(false);
  if (!spatialPersistInFlightRef.current) {
    childMapVmsRef.current = childMapVms;
  }
  const { editorCanvasDocLatestRef, rootDocSyncVersion, worldSceneGraph } =
    useWorldAtlasChildSceneMaps({
      worldProfileId,
      effectivePlayerView,
      sagaPublicId,
      isListScopeSynced,
      worldRootSummaryId,
      childSummaryKey,
      summaries,
      activeMap,
      contentEpoch,
      canvasDoc,
      childMapVms,
      setChildMapVms,
      childMapVmsRef,
      worldPlaces,
      worldLinks,
    });

  const activeMapPins = useMemo(() => {
    const pins =
      worldSceneGraph && activeMap?.parentMapId === null
        ? buildAtlasWorldPins({
            maps: worldSceneGraph.maps,
            places: worldPlaces,
            links: worldLinks,
            rootMapId: activeMap.id,
          })
        : buildAtlasMapPins({ mapId: activeMapId, places: worldPlaces, links: worldLinks });
    if (!terraConaActive || activeMap?.parentMapId !== null) return pins;
    return pins.filter(
      (pin) =>
        pin.kind === 'continent' ||
        pin.kind === 'country' ||
        TERRA_CONA_CAPITAL_NAMES.has(pin.label) ||
        TERRA_CONA_REALM_NAMES.has(pin.label),
    );
  }, [activeMap?.id, activeMap?.parentMapId, activeMapId, terraConaActive, worldLinks, worldPlaces, worldSceneGraph]);

  return {
    childMapVms,
    setChildMapVms,
    childMapVmsRef,
    spatialPersistInFlightRef,
    editorCanvasDocLatestRef,
    rootDocSyncVersion,
    worldSceneGraph,
    activeMapPins,
  };
}
