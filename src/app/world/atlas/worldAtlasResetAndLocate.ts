/**
 * worldAtlasResetAndLocate — Dornhain golden reset & child map parent-frame locate
 * operations extracted from useWorldAtlasEditor.ts.
 * Location: src/app/world/atlas/worldAtlasResetAndLocate.ts
 */
import {
  DORNHAIN_GOLDEN_MAPS,
  DORNHAIN_GOLDEN_PLACES,
  DORNHAIN_WORLD_LAYER_TITLE,
  DORNHAIN_WORLD_MAP_SEED,
  buildDornhainGoldenChildGeneratorMeta,
  buildDornhainUnifiedGeneratorMeta,
  emptyUnifiedCanvasDoc,
  extractDungeonMetaFromGeneratorMeta,
  extractUnifiedCanvasFromGeneratorMeta,
  extractWebglRuntimeFromGeneratorMeta,
  isAtlasRevisionConflictMessage,
  isDornhainGoldenRootMap,
  mergeMapFrameIntoGeneratorMeta,
  normalizeDornhainWorldLayerTitle,
  planDornhainGoldenReset,
  type DornhainGoldenResetMode,
  type DungeonGeneratorMeta,
  type MapFrameMeta,
  type UnifiedCanvasDoc,
  type WebglRuntimeState,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
  type reduceAtlasPersistStatus,
} from '../../../domains/world/atlas';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

type PersistEvent = Parameters<typeof reduceAtlasPersistStatus>[1];

export type LocateChildOnParentDeps = {
  readonly map: WorldAtlasMapVm;
  readonly worldProfileId: string;
  readonly childMapId: string;
  readonly childPlaceId?: string | null;
  readonly frame: MapFrameMeta;
  readonly anchor: {
    readonly centerX: number;
    readonly centerY: number;
    readonly extentX: number;
    readonly extentY: number;
  };
  readonly playerView: boolean;
  readonly sagaPublicId: string | null;
  readonly upsertMap: typeof worldAtlasService.upsertMap;
  readonly setSaving: (saving: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly reloadList: () => Promise<void>;
};

export async function runLocateChildOnParent(
  deps: LocateChildOnParentDeps,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }> {
  deps.setSaving(true);
  deps.setError(null);
  try {
    const child = await worldAtlasService.getMap(
      deps.childMapId,
      deps.playerView,
      deps.sagaPublicId,
    );
    if (child.parentMapId && child.parentMapId !== deps.map.id) {
      const reason = 'Kindkarte gehört nicht zur aktuellen Elternkarte.';
      deps.setError(reason);
      return { ok: false, reason };
    }
    const generatorMeta = mergeMapFrameIntoGeneratorMeta(child.generatorMeta, deps.frame);
    await deps.upsertMap({
      worldProfileId: child.worldProfileId,
      mapId: child.id,
      parentMapId: child.parentMapId ?? deps.map.id,
      kind: child.kind === 'legacy_tiles' ? 'region' : child.kind,
      title: child.title,
      sortOrder: child.sortOrder,
      bounds: child.bounds,
      layers: child.layers,
      basemapStoragePath: child.basemapStoragePath,
      azgaarMapStoragePath: child.azgaarMapStoragePath,
      generatorMeta,
      expectedRevision: child.revision,
    });
    const placeId = deps.childPlaceId?.trim();
    if (placeId) {
      await worldPlaceService.linkMap({
        worldProfileId: deps.worldProfileId,
        placeId,
        mapId: deps.map.id,
        usage: 'overview',
        anchor: {
          x: deps.anchor.centerX,
          y: deps.anchor.centerY,
          extentX: deps.anchor.extentX,
          extentY: deps.anchor.extentY,
        },
      });
    }
    await deps.reloadList();
    return { ok: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Verorten fehlgeschlagen.';
    deps.setError(reason);
    return { ok: false, reason };
  } finally {
    deps.setSaving(false);
  }
}

export type DornhainGoldenResetDeps = {
  readonly mode: DornhainGoldenResetMode;
  readonly map: WorldAtlasMapVm | null;
  readonly canEdit: boolean;
  readonly sagaPublicId: string | null;
  readonly summaries: readonly WorldAtlasMapSummary[];
  readonly upsertMap: typeof worldAtlasService.upsertMap;
  readonly goldenMaps?: typeof DORNHAIN_GOLDEN_MAPS;
  readonly buildChildMeta?: typeof buildDornhainGoldenChildGeneratorMeta;
  readonly setSaving: (saving: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setCanvasDoc: (doc: UnifiedCanvasDoc) => void;
  readonly setWebglRuntime: (rt: WebglRuntimeState | null) => void;
  readonly setDungeonMeta: (meta: DungeonGeneratorMeta | null) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly reloadList: () => Promise<void>;
  readonly reloadActiveMap: () => Promise<void>;
  readonly bumpPersist: (event: PersistEvent) => void;
  readonly bumpContentEpoch: () => void;
};

export async function runDornhainGoldenReset(
  deps: DornhainGoldenResetDeps,
): Promise<{ readonly noteDe: string | null }> {
  const { map, canEdit, sagaPublicId, summaries, mode } = deps;
  const goldenMaps = deps.goldenMaps ?? DORNHAIN_GOLDEN_MAPS;
  const buildChildMeta = deps.buildChildMeta ?? buildDornhainGoldenChildGeneratorMeta;

  if (!map || !canEdit) {
    throw new Error('Keine Bearbeitungsrechte für Reset auf Golden.');
  }
  if (
    !isDornhainGoldenRootMap({
      parentMapId: map.parentMapId,
      kind: map.kind,
      generatorMeta: map.generatorMeta,
    })
  ) {
    throw new Error(
      'Reset auf Golden ist nur für die Dornhain-Weltwurzelkarte verfügbar — nicht für Detailkarten oder andere Welten.',
    );
  }
  const plan = planDornhainGoldenReset(mode, { sessionProgressResetAvailable: false });
  deps.setSaving(true);
  deps.setError(null);
  deps.bumpPersist({ type: 'save_start' });
  try {
    const worldRootId = map.parentMapId
      ? (summaries.find((s) => s.kind === 'world')?.id ?? map.id)
      : map.id;

    if (plan.restoreCanvas) {
      const worldMeta = buildDornhainUnifiedGeneratorMeta();
      const worldDoc =
        extractUnifiedCanvasFromGeneratorMeta(worldMeta) ?? emptyUnifiedCanvasDoc(false);
      const rootSummary = summaries.find((s) => s.id === worldRootId) ?? null;
      const rootVm =
        map.id === worldRootId
          ? map
          : await worldAtlasService.getMap(worldRootId, false, sagaPublicId);
      const nextRoot = await deps.upsertMap({
        worldProfileId: rootVm.worldProfileId,
        mapId: rootVm.id,
        parentMapId: rootVm.parentMapId,
        kind: rootVm.kind === 'legacy_tiles' ? 'world' : rootVm.kind,
        title: normalizeDornhainWorldLayerTitle(rootVm.title) || DORNHAIN_WORLD_LAYER_TITLE,
        sortOrder: rootVm.sortOrder,
        bounds: rootVm.bounds,
        layers: rootVm.layers,
        basemapStoragePath: rootVm.basemapStoragePath,
        azgaarMapStoragePath: rootVm.azgaarMapStoragePath,
        generatorMeta: {
          ...rootVm.generatorMeta,
          ...worldMeta,
          seed: DORNHAIN_WORLD_MAP_SEED,
        },
        expectedRevision: rootVm.revision,
      });
      void rootSummary;

      const listed = await worldAtlasService.listMaps(map.worldProfileId, {
        playerView: false,
        sagaPublicId,
      });
      const mapsBySeed = new Map<string, WorldAtlasMapVm>();
      mapsBySeed.set(DORNHAIN_WORLD_MAP_SEED, nextRoot);
      for (const summary of listed) {
        if (summary.id === nextRoot.id) continue;
        const vm = await worldAtlasService.getMap(summary.id, false, sagaPublicId);
        const seed = typeof vm.generatorMeta.seed === 'string' ? vm.generatorMeta.seed : null;
        if (seed) mapsBySeed.set(seed, vm);
      }

      for (const childSpec of goldenMaps) {
        const parentSeed = childSpec.parentMapSeedKey ?? DORNHAIN_WORLD_MAP_SEED;
        const parentVm = mapsBySeed.get(parentSeed);
        if (!parentVm) {
          throw new Error(`Golden-Elternkarte fehlt: ${parentSeed}`);
        }
        const generatorMeta = buildChildMeta(childSpec, parentVm.id);
        const prev = mapsBySeed.get(childSpec.seedKey) ?? null;
        const saved = await deps.upsertMap({
          worldProfileId: map.worldProfileId,
          mapId: prev?.id ?? null,
          parentMapId: parentVm.id,
          kind: childSpec.kind,
          title: childSpec.title,
          sortOrder: prev?.sortOrder ?? 0,
          bounds: prev?.bounds ?? parentVm.bounds,
          layers: prev?.layers ?? { type: 'FeatureCollection', features: [] },
          basemapStoragePath: prev?.basemapStoragePath ?? null,
          azgaarMapStoragePath: prev?.azgaarMapStoragePath ?? null,
          generatorMeta: prev ? { ...prev.generatorMeta, ...generatorMeta } : generatorMeta,
          expectedRevision: prev?.revision ?? null,
        });
        mapsBySeed.set(childSpec.seedKey, saved);
      }

      if (map.id === nextRoot.id) {
        deps.setMap(nextRoot);
        deps.setCanvasDoc(
          extractUnifiedCanvasFromGeneratorMeta(nextRoot.generatorMeta) ?? worldDoc,
        );
        deps.setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(nextRoot.generatorMeta));
        deps.setDungeonMeta(extractDungeonMetaFromGeneratorMeta(nextRoot.generatorMeta));
      } else {
        await deps.reloadActiveMap();
      }
      deps.setDirtyCanvas(false);
      deps.setDirtyLayers(null);
      deps.bumpContentEpoch();
    }

    if (plan.restoreGoldenPlaces) {
      const existing = await worldPlaceService.listPlaces(map.worldProfileId, {
        playerView: false,
        sagaPublicId,
      });
      const bySeed = new Map(
        existing
          .filter((p) => typeof p.seedKey === 'string' && p.seedKey.length > 0)
          .map((p) => [p.seedKey as string, p]),
      );
      const listedAfter = await worldAtlasService.listMaps(map.worldProfileId, {
        playerView: false,
        sagaPublicId,
      });
      const mapsBySeed = new Map<string, string>();
      mapsBySeed.set(DORNHAIN_WORLD_MAP_SEED, worldRootId);
      for (const summary of listedAfter) {
        const vm = await worldAtlasService.getMap(summary.id, false, sagaPublicId);
        const seed = typeof vm.generatorMeta.seed === 'string' ? vm.generatorMeta.seed : null;
        if (seed) mapsBySeed.set(seed, vm.id);
      }
      for (const spec of DORNHAIN_GOLDEN_PLACES) {
        const parentId = spec.parentSeedKey
          ? (bySeed.get(spec.parentSeedKey)?.id ?? null)
          : null;
        const prev = bySeed.get(spec.seedKey);
        const saved = await worldPlaceService.upsertPlace({
          worldProfileId: map.worldProfileId,
          placeId: prev?.id ?? null,
          parentPlaceId: parentId,
          kind: spec.kind,
          name: spec.name,
          description: spec.description,
          status: 'canonical',
          seedKey: spec.seedKey,
          sortOrder: spec.sortOrder,
        });
        bySeed.set(spec.seedKey, saved);
        const mapSpec = goldenMaps.find((m) => m.placeSeedKey === spec.seedKey);
        const childMapId = mapSpec ? mapsBySeed.get(mapSpec.seedKey) : null;
        if (childMapId) {
          await worldPlaceService.linkMap({
            worldProfileId: map.worldProfileId,
            placeId: saved.id,
            mapId: childMapId,
            usage: 'primary',
            featureId: saved.id,
            anchor: {},
          });
        }
        if (spec.anchor) {
          const parentMapId = mapSpec?.parentMapSeedKey
            ? (mapsBySeed.get(mapSpec.parentMapSeedKey) ?? worldRootId)
            : worldRootId;
          await worldPlaceService.linkMap({
            worldProfileId: map.worldProfileId,
            placeId: saved.id,
            mapId: parentMapId,
            usage: 'overview',
            featureId: saved.id,
            anchor: { x: spec.anchor.x, y: spec.anchor.y, source: DORNHAIN_WORLD_MAP_SEED },
          });
        }
      }
    }

    deps.bumpPersist({ type: 'save_ok' });
    await deps.reloadList();
    return { noteDe: plan.sessionProgressNoteDe };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Reset auf Golden fehlgeschlagen.';
    const conflict = isAtlasRevisionConflictMessage(message);
    deps.setError(message);
    deps.bumpPersist({ type: 'save_fail', conflict });
    throw err;
  } finally {
    deps.setSaving(false);
  }
}
