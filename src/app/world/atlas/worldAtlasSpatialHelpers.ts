/**
 * worldAtlasSpatialHelpers — Pure helpers for Spatial Containment Model (SCM)
 * hydration and multi-map upsert payload preparation extracted from WorldAtlasWorkbench.tsx.
 */
import { tryNodeKindFromPlaceKind } from '../../../domains/world/hierarchy';
import type { WorldPlaceMapLinkVm, WorldPlaceVm } from '../../../domains/world/places';
import {
  atlasMapOwnerPlace,
  extractMapFrameFromGeneratorMeta,
  extractSpatialArchiveFromGeneratorMeta,
  mergeMapFrameIntoGeneratorMeta,
  mergeSpatialArchiveIntoGeneratorMeta,
  mergeUnifiedCanvasIntoGeneratorMeta,
  parseUnifiedCanvasDoc,
  projectSpatialOperationToMapUpdates,
  type AtlasWorldSpaceNode,
  type SpatialArchiveMeta,
  type SpatialMapPersistSnapshot,
  type SpatialMapSourceInput,
  type SpatialStructureRole,
  type SpatialWorldModel,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
  type WorldOperationPlan,
} from '../../../domains/world/atlas';

export function resolveSpatialStructureRole(
  vm: WorldAtlasMapVm,
  worldPlaces: readonly WorldPlaceVm[],
  worldLinks: readonly WorldPlaceMapLinkVm[],
): SpatialStructureRole {
  if (vm.parentMapId === null) return 'world';
  const owner = atlasMapOwnerPlace(vm.id, worldPlaces, worldLinks);
  const nk = owner ? tryNodeKindFromPlaceKind(owner.kind) : null;
  if (nk === 'continent') return 'continent';
  if (nk === 'country') return 'country';
  if (nk === 'place') return 'settlement';
  if (nk === 'building') return 'building';
  if (nk === 'room') return 'room';
  if (vm.kind === 'scene') return 'room';
  if (vm.kind === 'settlement') return 'settlement';
  return 'landmass';
}

export function buildSpatialWorldSourceInputs(params: {
  readonly rootMap: WorldAtlasMapVm;
  readonly rootTitle: string;
  readonly rootDoc: UnifiedCanvasDoc;
  readonly childMapVms: readonly WorldAtlasMapVm[];
  readonly worldPlaces: readonly WorldPlaceVm[];
  readonly worldLinks: readonly WorldPlaceMapLinkVm[];
}): SpatialMapSourceInput[] {
  const { rootMap, rootTitle, rootDoc, childMapVms, worldPlaces, worldLinks } = params;
  const inputs: SpatialMapSourceInput[] = [
    {
      mapId: rootMap.id,
      title: rootMap.title || rootTitle,
      role: 'world',
      parentMapId: null,
      parentAnchor: null,
      bounds: rootMap.bounds,
      doc: rootDoc,
      spatialArchive: extractSpatialArchiveFromGeneratorMeta(rootMap.generatorMeta),
    },
  ];
  for (const vm of childMapVms) {
    const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
    const parsed = parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas);
    if (!parsed || !frame.parentAnchor) continue;
    inputs.push({
      mapId: vm.id,
      title: vm.title,
      role: resolveSpatialStructureRole(vm, worldPlaces, worldLinks),
      parentMapId: vm.parentMapId,
      parentAnchor: frame.parentAnchor,
      bounds: vm.bounds,
      doc: parsed,
      spatialArchive: extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta),
    });
  }
  return inputs;
}

export function captureWorldAtlasMapSnapshots(params: {
  readonly rootMap: WorldAtlasMapVm | null;
  readonly rootDoc: UnifiedCanvasDoc;
  readonly childMapVms: readonly WorldAtlasMapVm[];
  readonly mapIds: readonly string[];
}): Readonly<Record<string, SpatialMapPersistSnapshot>> {
  const { rootMap, rootDoc, childMapVms, mapIds } = params;
  const out: Record<string, SpatialMapPersistSnapshot> = {};
  const byId = new Map<string, WorldAtlasMapVm>();
  if (rootMap) byId.set(rootMap.id, rootMap);
  for (const vm of childMapVms) byId.set(vm.id, vm);
  for (const id of mapIds) {
    const vm = byId.get(id);
    if (!vm) continue;
    const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
    const doc =
      rootMap && vm.id === rootMap.id
        ? rootDoc
        : (parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas) ?? rootDoc);
    out[id] = {
      doc,
      parentAnchor: frame.parentAnchor,
      bounds: vm.bounds,
      spatialArchive: extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta),
    };
  }
  return out;
}

export function prepareSpatialMapMutations(params: {
  readonly rootMap: WorldAtlasMapVm;
  readonly prevRootDoc: UnifiedCanvasDoc;
  readonly prevChildren: readonly WorldAtlasMapVm[];
  readonly nextWorld: SpatialWorldModel;
  readonly plan: WorldOperationPlan;
  readonly explicitSnapshots?: Readonly<Record<string, SpatialMapPersistSnapshot>>;
}): {
  readonly nextRootDoc: UnifiedCanvasDoc;
  readonly updatedChildMap: Map<string, WorldAtlasMapVm>;
  readonly prepared: Array<{
    readonly mapId: string;
    readonly vm: WorldAtlasMapVm;
    readonly nextMeta: Record<string, unknown>;
    readonly nextBounds: WorldAtlasMapVm['bounds'] | undefined;
  }>;
} {
  const { rootMap, prevRootDoc, prevChildren, nextWorld, plan, explicitSnapshots } = params;
  const docsByMapId: Record<string, UnifiedCanvasDoc> = { [rootMap.id]: prevRootDoc };
  const spatialArchiveByMapId: Record<string, SpatialArchiveMeta> = {
    [rootMap.id]: extractSpatialArchiveFromGeneratorMeta(rootMap.generatorMeta),
  };
  const mapNodes: Record<string, AtlasWorldSpaceNode> = {
    [rootMap.id]: { id: rootMap.id, parentAnchor: null, bounds: rootMap.bounds },
  };
  const vmById = new Map<string, WorldAtlasMapVm>([[rootMap.id, rootMap]]);
  for (const vm of prevChildren) {
    vmById.set(vm.id, vm);
    const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
    const parsed = parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas);
    if (parsed) docsByMapId[vm.id] = parsed;
    spatialArchiveByMapId[vm.id] = extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta);
    mapNodes[vm.id] = { id: vm.id, parentAnchor: frame.parentAnchor, bounds: vm.bounds };
  }

  const mutations = explicitSnapshots
    ? Object.entries(explicitSnapshots).map(([mapId, snap]) => ({
        mapId,
        nextDoc: snap.doc,
        nextParentAnchor: snap.parentAnchor,
        nextSpatialArchive: snap.spatialArchive,
        nextBounds: snap.bounds,
      }))
    : projectSpatialOperationToMapUpdates({
        world: nextWorld,
        plan,
        docsByMapId,
        mapNodes,
        spatialArchiveByMapId,
      });

  const updatedChildMap = new Map<string, WorldAtlasMapVm>();
  const prepared: Array<{
    readonly mapId: string;
    readonly vm: WorldAtlasMapVm;
    readonly nextMeta: Record<string, unknown>;
    readonly nextBounds: WorldAtlasMapVm['bounds'] | undefined;
  }> = [];
  let nextRootDoc = prevRootDoc;
  for (const m of mutations) {
    const vm = vmById.get(m.mapId);
    if (!vm) continue;
    if (m.mapId === rootMap.id) {
      nextRootDoc = m.nextDoc;
    }
    let nextMeta = mergeUnifiedCanvasIntoGeneratorMeta(vm.generatorMeta, m.nextDoc);
    if (m.nextParentAnchor !== undefined) {
      const prevFrame = extractMapFrameFromGeneratorMeta(nextMeta);
      nextMeta = mergeMapFrameIntoGeneratorMeta(nextMeta, {
        ...prevFrame,
        parentAnchor: m.nextParentAnchor,
      });
    }
    if (m.nextSpatialArchive !== undefined) {
      nextMeta = mergeSpatialArchiveIntoGeneratorMeta(nextMeta, m.nextSpatialArchive);
    }
    const nextBounds = m.nextBounds;
    if (m.mapId !== rootMap.id) {
      updatedChildMap.set(m.mapId, {
        ...vm,
        generatorMeta: nextMeta,
        ...(nextBounds ? { bounds: nextBounds } : {}),
      });
    }
    prepared.push({ mapId: m.mapId, vm, nextMeta, nextBounds });
  }
  return { nextRootDoc, updatedChildMap, prepared };
}

export type SpatialCommittedEntry = {
  readonly mapId: string;
  readonly prevVm: WorldAtlasMapVm;
  readonly savedVm: WorldAtlasMapVm;
};

export async function rollbackCommittedSpatialMaps(params: {
  readonly committed: readonly SpatialCommittedEntry[];
  readonly rootMapId: string;
  readonly persistMapMeta: (
    vm: WorldAtlasMapVm,
    nextMeta: Record<string, unknown>,
    nextBounds?: WorldAtlasMapVm['bounds'],
  ) => Promise<WorldAtlasMapVm>;
  readonly onRootRestored: (restored: WorldAtlasMapVm) => void;
}): Promise<{
  readonly restoredById: Map<string, WorldAtlasMapVm>;
  readonly rollbackFailed: boolean;
}> {
  const { committed, rootMapId, persistMapMeta, onRootRestored } = params;
  const restoredById = new Map<string, WorldAtlasMapVm>();
  let rollbackFailed = false;
  for (let i = committed.length - 1; i >= 0; i -= 1) {
    const entry = committed[i]!;
    try {
      const restored = await persistMapMeta(
        entry.savedVm,
        entry.prevVm.generatorMeta,
        entry.prevVm.bounds,
      );
      restoredById.set(entry.mapId, restored);
      if (entry.mapId === rootMapId) {
        onRootRestored(restored);
      }
    } catch (rbErr) {
      rollbackFailed = true;
      console.warn('[atlas] SCM compensating rollback failed for map', entry.mapId, rbErr);
      restoredById.set(entry.mapId, entry.savedVm);
    }
  }
  return { restoredById, rollbackFailed };
}

export function buildChildLocateFrame(params: {
  readonly parentId: string;
  readonly nextMapId: string;
  readonly childParentMapId: string | null;
  readonly placeNav: readonly {
    readonly mapId: string | null;
    readonly located: boolean;
    readonly x: number;
    readonly y: number;
    readonly focusRect: { readonly width: number; readonly height: number };
  }[];
}) {
  const navItem =
    params.childParentMapId === params.parentId
      ? params.placeNav.find((n) => n.mapId === params.nextMapId && n.located)
      : undefined;
  if (!navItem) return null;
  return {
    status: 'ready' as const,
    parentAnchor: {
      parentMapId: params.parentId,
      centerX: navItem.x,
      centerY: navItem.y,
      extentX: Math.max(1e-6, navItem.focusRect.width / 2),
      extentY: Math.max(1e-6, navItem.focusRect.height / 2),
      rotationRad: 0,
      metersPerUnit: null,
    },
  };
}
