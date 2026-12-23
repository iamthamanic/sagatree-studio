/**
 * atlas-collab-merge — ATL4-C01 deterministic 3-way feature merge & conflict detection.
 * Location: src/domains/world/atlas/atlas-collab-merge.ts
 *
 * Pure domain module (NO React, NO HTTP, NO Host imports).
 * Enables concurrent GMs to edit disjoint features without silent data loss;
 * same-feature divergent edits produce explicit conflict entries requiring user resolution.
 */

import {
  pruneOrphanDoors,
  serializeUnifiedCanvasDoc,
  type UnifiedCanvasDoc,
  type UnifiedCanvasDoor,
  type UnifiedCanvasFloorDef,
  type UnifiedCanvasObject,
  type UnifiedCanvasRoom,
  type UnifiedCanvasStroke,
  type UnifiedCanvasWall,
} from './unified-canvas-doc';
import type { UnifiedCanvasToken } from './atlas-play-objects';

/** Ephemeral presence TTL (ms). Client heartbeat interval should stay <= TTL / 3. */
export const ATLAS_COLLAB_PRESENCE_TTL_MS = 30_000 as const;
export const ATLAS_COLLAB_PRESENCE_HEARTBEAT_MS = 10_000 as const;
export const ATLAS_COLLAB_MAX_PRESENCE_PER_MAP = 24 as const;

export type AtlasCollabPresenceEntry = {
  readonly presenceId: string;
  readonly displayName: string;
  readonly mapId: string;
  readonly activeTool: string;
  readonly selectedEntityId: string | null;
  readonly isSelf: boolean;
  readonly updatedAtMs: number;
};

export type AtlasCollabCollectionKey =
  | 'objects'
  | 'rooms'
  | 'walls'
  | 'doors'
  | 'strokes'
  | 'tokens'
  | 'floors'
  | 'meta';

export type AtlasCollabConflictKind =
  | 'modify_modify'
  | 'modify_delete'
  | 'delete_modify'
  | 'add_add';

export type AtlasCollabConflictResolution = 'local' | 'remote';

export type AtlasCollabConflictItem = {
  readonly key: string;
  readonly collection: AtlasCollabCollectionKey;
  readonly entityId: string;
  readonly kind: AtlasCollabConflictKind;
  readonly base: unknown;
  readonly local: unknown;
  readonly remote: unknown;
};

export type AtlasCollabMergeResult = {
  readonly merged: UnifiedCanvasDoc;
  readonly conflicts: readonly AtlasCollabConflictItem[];
  readonly autoMergedLocalCount: number;
  readonly autoMergedRemoteCount: number;
};

function stableSerialize(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableSerialize(entry)).join(',')}]`;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(rec[k])}`).join(',')}}`;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return stableSerialize(a) === stableSerialize(b);
}

function makeConflictKey(collection: AtlasCollabCollectionKey, entityId: string): string {
  return `${collection}:${entityId}`;
}

type CollectionMergeOutcome<T> = {
  readonly items: T[];
  readonly conflicts: AtlasCollabConflictItem[];
  readonly localWins: number;
  readonly remoteWins: number;
};

function mergeKeyedCollection<T>(
  collection: Exclude<AtlasCollabCollectionKey, 'meta'>,
  baseList: readonly T[],
  localList: readonly T[],
  remoteList: readonly T[],
  getId: (item: T) => string,
): CollectionMergeOutcome<T> {
  const baseMap = new Map<string, T>();
  const localMap = new Map<string, T>();
  const remoteMap = new Map<string, T>();
  const orderedIds: string[] = [];
  const seen = new Set<string>();

  const register = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    orderedIds.push(id);
  };

  for (const item of baseList) {
    const id = getId(item);
    baseMap.set(id, item);
    register(id);
  }
  for (const item of remoteList) {
    const id = getId(item);
    remoteMap.set(id, item);
    register(id);
  }
  for (const item of localList) {
    const id = getId(item);
    localMap.set(id, item);
    register(id);
  }

  const items: T[] = [];
  const conflicts: AtlasCollabConflictItem[] = [];
  let localWins = 0;
  let remoteWins = 0;

  for (const id of orderedIds) {
    const hasBase = baseMap.has(id);
    const hasLocal = localMap.has(id);
    const hasRemote = remoteMap.has(id);
    const baseVal = baseMap.get(id);
    const localVal = localMap.get(id);
    const remoteVal = remoteMap.get(id);

    if (!hasBase) {
      if (hasLocal && !hasRemote) {
        items.push(localVal as T);
        localWins += 1;
      } else if (!hasLocal && hasRemote) {
        items.push(remoteVal as T);
        remoteWins += 1;
      } else if (hasLocal && hasRemote) {
        if (valuesEqual(localVal, remoteVal)) {
          items.push(remoteVal as T);
        } else {
          // Preserve remote in tentative merged doc and emit explicit add_add conflict.
          items.push(remoteVal as T);
          conflicts.push({
            key: makeConflictKey(collection, id),
            collection,
            entityId: id,
            kind: 'add_add',
            base: null,
            local: localVal,
            remote: remoteVal,
          });
        }
      }
      continue;
    }

    const localChanged = hasLocal !== hasBase || (hasLocal && !valuesEqual(baseVal, localVal));
    const remoteChanged = hasRemote !== hasBase || (hasRemote && !valuesEqual(baseVal, remoteVal));

    if (!localChanged && !remoteChanged) {
      if (hasBase) items.push(baseVal as T);
      continue;
    }
    if (localChanged && !remoteChanged) {
      if (hasLocal) items.push(localVal as T);
      localWins += 1;
      continue;
    }
    if (!localChanged && remoteChanged) {
      if (hasRemote) items.push(remoteVal as T);
      remoteWins += 1;
      continue;
    }

    // Both changed.
    if (!hasLocal && !hasRemote) continue;
    if (hasLocal && hasRemote && valuesEqual(localVal, remoteVal)) {
      items.push(remoteVal as T);
      continue;
    }

    let kind: AtlasCollabConflictKind = 'modify_modify';
    if (hasLocal && !hasRemote) kind = 'modify_delete';
    else if (!hasLocal && hasRemote) kind = 'delete_modify';

    // Tentative value keeps remote when present so zero server state is silently lost.
    if (hasRemote) items.push(remoteVal as T);
    conflicts.push({
      key: makeConflictKey(collection, id),
      collection,
      entityId: id,
      kind,
      base: baseVal ?? null,
      local: hasLocal ? localVal : null,
      remote: hasRemote ? remoteVal : null,
    });
  }

  return { items, conflicts, localWins, remoteWins };
}

function mergeSingletonField<T>(
  fieldId: string,
  baseVal: T,
  localVal: T,
  remoteVal: T,
  conflicts: AtlasCollabConflictItem[],
): { readonly value: T; readonly localWin: number; readonly remoteWin: number } {
  const localChanged = !valuesEqual(baseVal, localVal);
  const remoteChanged = !valuesEqual(baseVal, remoteVal);
  if (!localChanged && !remoteChanged) return { value: baseVal, localWin: 0, remoteWin: 0 };
  if (localChanged && !remoteChanged) return { value: localVal, localWin: 1, remoteWin: 0 };
  if (!localChanged && remoteChanged) return { value: remoteVal, localWin: 0, remoteWin: 1 };
  if (valuesEqual(localVal, remoteVal)) return { value: remoteVal, localWin: 0, remoteWin: 0 };
  conflicts.push({
    key: makeConflictKey('meta', fieldId),
    collection: 'meta',
    entityId: fieldId,
    kind: 'modify_modify',
    base: baseVal ?? null,
    local: localVal ?? null,
    remote: remoteVal ?? null,
  });
  return { value: remoteVal, localWin: 0, remoteWin: 0 };
}

/**
 * 3-way merge of `local` and `remote` relative to their common `base` snapshot.
 * Disjoint edits merge cleanly with `conflicts.length === 0`.
 * Any same-feature divergent edit emits an explicit conflict (never silently overwritten).
 */
export function mergeUnifiedCanvasDocs3Way(
  baseRaw: UnifiedCanvasDoc,
  localRaw: UnifiedCanvasDoc,
  remoteRaw: UnifiedCanvasDoc,
): AtlasCollabMergeResult {
  // Normalize serialization defaults (angle: 0, floorLevel: 0, secret: false, layerLocks: {})
  // so round-tripped server docs never trigger spurious conflicts on untouched entities.
  const base = serializeUnifiedCanvasDoc(baseRaw);
  const local = serializeUnifiedCanvasDoc(localRaw);
  const remote = serializeUnifiedCanvasDoc(remoteRaw);
  const objects = mergeKeyedCollection<UnifiedCanvasObject>(
    'objects',
    base.objects,
    local.objects,
    remote.objects,
    (x) => x.id,
  );
  const rooms = mergeKeyedCollection<UnifiedCanvasRoom>(
    'rooms',
    base.rooms,
    local.rooms,
    remote.rooms,
    (x) => x.id,
  );
  const walls = mergeKeyedCollection<UnifiedCanvasWall>(
    'walls',
    base.walls,
    local.walls,
    remote.walls,
    (x) => x.id,
  );
  const doors = mergeKeyedCollection<UnifiedCanvasDoor>(
    'doors',
    base.doors ?? [],
    local.doors ?? [],
    remote.doors ?? [],
    (x) => x.id,
  );
  const strokes = mergeKeyedCollection<UnifiedCanvasStroke>(
    'strokes',
    base.strokes,
    local.strokes,
    remote.strokes,
    (x) => x.id,
  );
  const tokens = mergeKeyedCollection<UnifiedCanvasToken>(
    'tokens',
    base.tokens ?? [],
    local.tokens ?? [],
    remote.tokens ?? [],
    (x) => x.id,
  );
  const floors = mergeKeyedCollection<UnifiedCanvasFloorDef>(
    'floors',
    base.floors ?? [],
    local.floors ?? [],
    remote.floors ?? [],
    (x) => String(x.level),
  );

  const conflicts: AtlasCollabConflictItem[] = [
    ...objects.conflicts,
    ...rooms.conflicts,
    ...walls.conflicts,
    ...doors.conflicts,
    ...strokes.conflicts,
    ...tokens.conflicts,
    ...floors.conflicts,
  ];

  const layers = mergeSingletonField('layers', base.layers, local.layers, remote.layers, conflicts);
  const layerLocks = mergeSingletonField(
    'layerLocks',
    base.layerLocks ?? {},
    local.layerLocks ?? {},
    remote.layerLocks ?? {},
    conflicts,
  );
  const fogOfWar = mergeSingletonField(
    'fogOfWar',
    base.fogOfWar,
    local.fogOfWar,
    remote.fogOfWar,
    conflicts,
  );
  const atmosphere = mergeSingletonField(
    'atmosphere',
    base.atmosphere,
    local.atmosphere,
    remote.atmosphere,
    conflicts,
  );
  const heightfield = mergeSingletonField(
    'heightfield',
    base.heightfield ?? null,
    local.heightfield ?? null,
    remote.heightfield ?? null,
    conflicts,
  );
  const demoSeed = mergeSingletonField(
    'demoSeed',
    baseRaw.demoSeed,
    localRaw.demoSeed,
    remoteRaw.demoSeed,
    conflicts,
  );

  // Detect wall-delete vs concurrent door-add/modify so pruneOrphanDoors never drops a door silently.
  const survivingWallIds = new Set(walls.items.map((w) => w.id));
  const baseWallMap = new Map(base.walls.map((w) => [w.id, w]));
  const localWallIds = new Set(local.walls.map((w) => w.id));
  const remoteWallIds = new Set(remote.walls.map((w) => w.id));
  for (const door of doors.items) {
    if (survivingWallIds.has(door.wallId)) continue;
    const baseWall = baseWallMap.get(door.wallId);
    if (!baseWall) continue;
    const wallKey = makeConflictKey('walls', door.wallId);
    if (conflicts.some((c) => c.key === wallKey)) continue;
    const localDeleted = !localWallIds.has(door.wallId);
    const remoteDeleted = !remoteWallIds.has(door.wallId);
    if (localDeleted && !remoteDeleted) {
      conflicts.push({
        key: wallKey,
        collection: 'walls',
        entityId: door.wallId,
        kind: 'delete_modify',
        base: baseWall,
        local: null,
        remote: remote.walls.find((w) => w.id === door.wallId) ?? baseWall,
      });
    } else if (!localDeleted && remoteDeleted) {
      conflicts.push({
        key: wallKey,
        collection: 'walls',
        entityId: door.wallId,
        kind: 'modify_delete',
        base: baseWall,
        local: local.walls.find((w) => w.id === door.wallId) ?? baseWall,
        remote: null,
      });
    }
  }

  const sortedFloors = [...floors.items].sort((a, b) => a.level - b.level);
  const mergedRaw: UnifiedCanvasDoc = {
    format: remote.format,
    layers: layers.value,
    layerLocks: layerLocks.value,
    ...(sortedFloors.length > 0 ? { floors: sortedFloors } : {}),
    strokes: strokes.items,
    objects: objects.items,
    rooms: rooms.items,
    walls: walls.items,
    doors: doors.items,
    ...(tokens.items.length > 0 ? { tokens: tokens.items } : {}),
    ...(fogOfWar.value ? { fogOfWar: fogOfWar.value } : {}),
    ...(atmosphere.value ? { atmosphere: atmosphere.value } : {}),
    ...(heightfield.value ? { heightfield: heightfield.value } : {}),
    ...(demoSeed.value !== undefined ? { demoSeed: demoSeed.value } : {}),
  };

  return {
    merged: pruneOrphanDoors(mergedRaw),
    conflicts,
    autoMergedLocalCount:
      objects.localWins +
      rooms.localWins +
      walls.localWins +
      doors.localWins +
      strokes.localWins +
      tokens.localWins +
      floors.localWins +
      layers.localWin +
      layerLocks.localWin +
      fogOfWar.localWin +
      atmosphere.localWin +
      heightfield.localWin,
    autoMergedRemoteCount:
      objects.remoteWins +
      rooms.remoteWins +
      walls.remoteWins +
      doors.remoteWins +
      strokes.remoteWins +
      tokens.remoteWins +
      floors.remoteWins +
      layers.remoteWin +
      layerLocks.remoteWin +
      fogOfWar.remoteWin +
      atmosphere.remoteWin +
      heightfield.remoteWin,
  };
}

function applyKeyedResolution<T>(
  list: readonly T[],
  conflict: AtlasCollabConflictItem,
  chosen: unknown,
  getId: (item: T) => string,
): T[] {
  const without = list.filter((item) => getId(item) !== conflict.entityId);
  if (chosen === null || chosen === undefined) return without;
  return [...without, chosen as T];
}

/**
 * Apply explicit per-conflict user choices (`'local'` | `'remote'`) to a 3-way merge result.
 * Unspecified conflicts default to `'remote'` to fail closed against silent server overwrite.
 */
export function resolveAtlasCollabConflicts(
  result: AtlasCollabMergeResult,
  choices: Readonly<Record<string, AtlasCollabConflictResolution>>,
): UnifiedCanvasDoc {
  let doc: UnifiedCanvasDoc = {
    ...result.merged,
    objects: [...result.merged.objects],
    rooms: [...result.merged.rooms],
    walls: [...result.merged.walls],
    doors: [...(result.merged.doors ?? [])],
    strokes: [...result.merged.strokes],
    tokens: [...(result.merged.tokens ?? [])],
    floors: [...(result.merged.floors ?? [])],
  };

  for (const conflict of result.conflicts) {
    const choice: AtlasCollabConflictResolution = choices[conflict.key] ?? 'remote';
    const chosen = choice === 'local' ? conflict.local : conflict.remote;
    switch (conflict.collection) {
      case 'objects':
        doc = { ...doc, objects: applyKeyedResolution(doc.objects, conflict, chosen, (x) => x.id) };
        break;
      case 'rooms':
        doc = { ...doc, rooms: applyKeyedResolution(doc.rooms, conflict, chosen, (x) => x.id) };
        break;
      case 'walls':
        doc = { ...doc, walls: applyKeyedResolution(doc.walls, conflict, chosen, (x) => x.id) };
        break;
      case 'doors':
        doc = { ...doc, doors: applyKeyedResolution(doc.doors ?? [], conflict, chosen, (x) => x.id) };
        break;
      case 'strokes':
        doc = { ...doc, strokes: applyKeyedResolution(doc.strokes, conflict, chosen, (x) => x.id) };
        break;
      case 'tokens':
        doc = { ...doc, tokens: applyKeyedResolution(doc.tokens ?? [], conflict, chosen, (x) => x.id) };
        break;
      case 'floors': {
        const nextFloors = applyKeyedResolution(
          doc.floors ?? [],
          conflict,
          chosen,
          (x) => String(x.level),
        ).sort((a, b) => a.level - b.level);
        doc = { ...doc, floors: nextFloors };
        break;
      }
      case 'meta':
        if (conflict.entityId === 'layers' && chosen) {
          doc = { ...doc, layers: chosen as UnifiedCanvasDoc['layers'] };
        } else if (conflict.entityId === 'layerLocks') {
          doc = {
            ...doc,
            layerLocks: (chosen ?? {}) as NonNullable<UnifiedCanvasDoc['layerLocks']>,
          };
        } else if (conflict.entityId === 'fogOfWar') {
          if (chosen) doc = { ...doc, fogOfWar: chosen as UnifiedCanvasDoc['fogOfWar'] };
          else {
            const { fogOfWar: _removed, ...rest } = doc;
            doc = rest;
          }
        } else if (conflict.entityId === 'atmosphere') {
          if (chosen) doc = { ...doc, atmosphere: chosen as UnifiedCanvasDoc['atmosphere'] };
          else {
            const { atmosphere: _removed, ...rest } = doc;
            doc = rest;
          }
        } else if (conflict.entityId === 'heightfield') {
          if (chosen) doc = { ...doc, heightfield: chosen as UnifiedCanvasDoc['heightfield'] };
          else {
            const { heightfield: _removed, ...rest } = doc;
            doc = rest;
          }
        } else if (conflict.entityId === 'demoSeed') {
          if (typeof chosen === 'boolean') doc = { ...doc, demoSeed: chosen };
          else {
            const { demoSeed: _removed, ...rest } = doc;
            doc = rest;
          }
        }
        break;
    }
  }

  return pruneOrphanDoors(doc);
}

/** German short label for a conflict collection. */
export function atlasCollabCollectionLabelDe(collection: AtlasCollabCollectionKey): string {
  switch (collection) {
    case 'objects':
      return 'Objekt';
    case 'rooms':
      return 'Raum / Fläche';
    case 'walls':
      return 'Wand';
    case 'doors':
      return 'Tür / Öffnung';
    case 'strokes':
      return 'Pfad / Straße';
    case 'tokens':
      return 'Token';
    case 'floors':
      return 'Stockwerk';
    case 'meta':
      return 'Karten-Ebene';
  }
}

/** German short label for a conflict kind. */
export function atlasCollabConflictKindLabelDe(kind: AtlasCollabConflictKind): string {
  switch (kind) {
    case 'modify_modify':
      return 'Beide bearbeitet';
    case 'modify_delete':
      return 'Lokal bearbeitet · Server gelöscht';
    case 'delete_modify':
      return 'Lokal gelöscht · Server bearbeitet';
    case 'add_add':
      return 'Konflikthafte Neuanlage';
  }
}
