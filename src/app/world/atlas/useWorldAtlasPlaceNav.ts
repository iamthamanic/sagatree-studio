/**
 * useWorldAtlasPlaceNav — Loads place navigation items, world places/links,
 * computes active pins, and provides place/detail-map creation helpers.
 */
import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  buildAtlasPlaceNav,
  type AtlasPlaceNavItem,
  type AtlasWebglNavTreeStatus,
  type WorldPlaceKind,
  type WorldPlaceMapLinkVm,
  type WorldPlaceVm,
} from '../../../domains/world/places';
import { tryNodeKindFromPlaceKind } from '../../../domains/world/hierarchy';
import {
  atlasMapOwnerPlace,
  atlasMapScaleForKind,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

export function detailUsageForPlace(kind: WorldPlaceKind) {
  if (kind === 'dungeon') return 'dungeon' as const;
  if (kind === 'building' || kind === 'interior') return 'interior' as const;
  if (kind === 'settlement') return 'footprint' as const;
  return 'battlemap' as const;
}

export function mapKindForPlace(kind: WorldPlaceKind) {
  if (kind === 'settlement') return 'settlement' as const;
  if (kind === 'region' || kind === 'area' || kind === 'realm') return 'region' as const;
  return 'scene' as const;
}

export function useWorldAtlasPlaceNav(params: {
  readonly worldProfileId: string;
  readonly effectivePlayerView: boolean;
  readonly sagaPublicId: string | null;
  readonly placeNavTick: number;
  readonly activeMapId: string | null;
  readonly activePlaceId: string | null;
  readonly setActivePlaceId: Dispatch<SetStateAction<string | null>>;
  readonly worldPrimaryMapId: string | null;
}) {
  const {
    worldProfileId,
    effectivePlayerView,
    sagaPublicId,
    placeNavTick,
    activeMapId,
    activePlaceId,
    setActivePlaceId,
    worldPrimaryMapId,
  } = params;

  const [placeNav, setPlaceNav] = useState<readonly AtlasPlaceNavItem[]>([]);
  const [worldPlaces, setWorldPlaces] = useState<readonly WorldPlaceVm[]>([]);
  const [worldLinks, setWorldLinks] = useState<readonly WorldPlaceMapLinkVm[]>([]);
  const [placeNavStatus, setPlaceNavStatus] = useState<AtlasWebglNavTreeStatus>('loading');
  const [placeNavError, setPlaceNavError] = useState<string | undefined>(undefined);

  const reloadPlaceNav = useCallback(async () => {
    const id = worldProfileId.trim();
    if (!id) {
      setPlaceNav([]);
      setWorldPlaces([]);
      setWorldLinks([]);
      setPlaceNavStatus('empty');
      setPlaceNavError(undefined);
      return;
    }
    setPlaceNavStatus('loading');
    setPlaceNavError(undefined);
    try {
      const listOpts = { playerView: effectivePlayerView, sagaPublicId };
      const [places, links] = await Promise.all([
        worldPlaceService.listPlaces(id, listOpts),
        worldPlaceService.listMapLinks(id, listOpts),
      ]);
      setWorldPlaces(places);
      setWorldLinks(links);
      setPlaceNav(buildAtlasPlaceNav(places, links));
      setPlaceNavStatus(places.some((p) => p.status !== 'archived') ? 'ready' : 'empty');
    } catch (err) {
      console.warn('[atlas] place nav:', err);
      setPlaceNav([]);
      setWorldPlaces([]);
      setWorldLinks([]);
      setPlaceNavStatus('error');
      setPlaceNavError(
        err instanceof Error ? err.message : 'Weltstruktur konnte nicht geladen werden.',
      );
    }
  }, [worldProfileId, effectivePlayerView, sagaPublicId, placeNavTick]);

  useEffect(() => {
    void reloadPlaceNav();
  }, [reloadPlaceNav, placeNavTick, activeMapId]);

  const activeMapOwner = useMemo(
    () => atlasMapOwnerPlace(activeMapId, worldPlaces, worldLinks),
    [activeMapId, worldPlaces, worldLinks],
  );
  const activeMapScale = atlasMapScaleForKind(
    activeMapOwner ? tryNodeKindFromPlaceKind(activeMapOwner.kind) : null,
  );
  const activeNodeKind = useMemo(() => {
    const selected = activePlaceId ? worldPlaces.find((p) => p.id === activePlaceId) : null;
    return tryNodeKindFromPlaceKind(selected?.kind ?? activeMapOwner?.kind ?? '');
  }, [activePlaceId, worldPlaces, activeMapOwner]);

  // Keep WebGL nav highlight in sync with the active primary map's true shallowest owner.
  useEffect(() => {
    if (!activeMapId) return;
    const owner = atlasMapOwnerPlace(activeMapId, worldPlaces, worldLinks);
    if (owner) {
      setActivePlaceId(owner.id);
      return;
    }
    if (activeMapId === worldPrimaryMapId) {
      setActivePlaceId(null);
    }
  }, [activeMapId, worldPlaces, worldLinks, worldPrimaryMapId, setActivePlaceId]);

  return {
    placeNav,
    worldPlaces,
    worldLinks,
    placeNavStatus,
    placeNavError,
    activeMapOwner,
    activeMapScale,
    activeNodeKind,
  };
}

export async function createAtlasDetailMapForPlace(params: {
  readonly worldProfileId: string;
  readonly place: WorldPlaceVm;
  readonly createChildMap: (
    title: string,
    opts?: { readonly kind?: 'settlement' | 'region' | 'scene'; readonly generatorMeta?: Record<string, unknown> },
  ) => Promise<WorldAtlasMapVm | null>;
}): Promise<void> {
  const { worldProfileId, place, createChildMap } = params;
  const created = await createChildMap(`${place.name} (Detail)`, {
    kind: mapKindForPlace(place.kind),
    generatorMeta: {
      placeId: place.id,
      placeSeedKey: place.seedKey,
      detailMissing: false,
    },
  });
  if (!created) return;
  try {
    await worldPlaceService.linkMap({
      worldProfileId,
      placeId: place.id,
      mapId: created.id,
      usage: detailUsageForPlace(place.kind),
    });
  } catch (err) {
    console.error(err);
  }
}

export async function createAtlasPlaceFromCanvas(params: {
  readonly worldProfileId: string;
  readonly activeMapId: string | undefined;
  readonly input: {
    readonly name: string;
    readonly placeKind: WorldPlaceKind;
    readonly seedKey: string;
    readonly x: number;
    readonly y: number;
  };
}): Promise<void> {
  const { worldProfileId, activeMapId, input } = params;
  const place = await worldPlaceService.upsertPlace({
    worldProfileId,
    kind: input.placeKind,
    name: input.name,
    seedKey: input.seedKey,
    description: `Atlas-Anker X=${Math.round(input.x)} Y=${Math.round(input.y)}`,
    status: 'draft',
  });
  if (activeMapId) {
    try {
      await worldPlaceService.linkMap({
        worldProfileId,
        placeId: place.id,
        mapId: activeMapId,
        usage:
          input.placeKind === 'settlement'
            ? 'overview'
            : input.placeKind === 'building'
              ? 'footprint'
              : 'overview',
        anchor: { x: input.x, y: input.y, source: 'unified-atlas' },
      });
    } catch (err) {
      console.warn('[atlas] place map link:', err);
    }
  }
}

export function useWorldAtlasReferenceImageUrl(params: {
  readonly storagePath: string | undefined;
  readonly playerVisible: boolean | undefined;
  readonly effectivePlayerView: boolean;
}): string | null {
  const [resolved, setResolved] = useState<{ readonly path: string; readonly url: string } | null>(
    null,
  );
  const activeRefPath = params.storagePath?.trim() ?? '';
  const activeRefAllowed =
    Boolean(activeRefPath) && (!params.effectivePlayerView || params.playerVisible === true);
  useEffect(() => {
    if (!activeRefAllowed) {
      setResolved(null);
      return;
    }
    let cancelled = false;
    setResolved(null);
    void import('../../../infrastructure/world/world-atlas-service')
      .then(({ worldAtlasService }) => worldAtlasService.createSignedUrl(activeRefPath))
      .then((url) => {
        if (!cancelled) setResolved({ path: activeRefPath, url });
      })
      .catch(() => {
        if (!cancelled) setResolved(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRefAllowed, activeRefPath]);
  return activeRefAllowed && resolved?.path === activeRefPath ? resolved.url : null;
}
