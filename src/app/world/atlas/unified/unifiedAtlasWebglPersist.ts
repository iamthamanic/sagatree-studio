/**
 * unifiedAtlasWebglPersist — Merges persisted WebGL runtime state back into
 * the canonical UnifiedCanvasDoc while preserving per-floor, building, and secret metadata.
 */
import {
  syncWebglPropsIntoCanvasDoc,
  type UnifiedCanvasDoc,
  type WebglRuntimeState,
} from '../../../../domains/world/atlas';

export function mergeWebglRuntimeIntoCanvasDoc(
  current: UnifiedCanvasDoc,
  parsed: WebglRuntimeState,
  floor: number | null,
): UnifiedCanvasDoc {
  const prevRoomById = new Map(current.rooms.map((r) => [r.id, r] as const));
  const prevWallById = new Map(current.walls.map((w) => [w.id, w] as const));
  const prevDoorById = new Map((current.doors ?? []).map((d) => [d.id, d] as const));
  const prevObjById = new Map(current.objects.map((o) => [o.id, o] as const));
  const prevStrokeById = new Map(current.strokes.map((s) => [s.id, s] as const));
  const syncedRaw = syncWebglPropsIntoCanvasDoc(current, parsed);

  const preserveRoom = (r: (typeof syncedRaw.rooms)[number]) => {
    const prev = prevRoomById.get(r.id);
    const resolvedFloor = floor !== null ? (floor !== 0 ? floor : undefined) : prev?.floorLevel;
    return {
      ...r,
      ...(resolvedFloor !== undefined ? { floorLevel: resolvedFloor } : {}),
      ...(prev?.buildingId ? { buildingId: prev.buildingId } : {}),
      ...(prev?.secret ? { secret: true as const } : {}),
    };
  };
  const preserveWall = (w: (typeof syncedRaw.walls)[number]) => {
    const prev = prevWallById.get(w.id);
    const resolvedFloor = floor !== null ? (floor !== 0 ? floor : undefined) : prev?.floorLevel;
    return {
      ...w,
      ...(resolvedFloor !== undefined ? { floorLevel: resolvedFloor } : {}),
      ...(prev?.height !== undefined ? { height: prev.height } : {}),
      ...(prev?.secret ? { secret: true as const } : {}),
    };
  };
  const preserveDoor = (d: NonNullable<typeof syncedRaw.doors>[number]) => {
    const prev = prevDoorById.get(d.id);
    const resolvedFloor = floor !== null ? (floor !== 0 ? floor : undefined) : prev?.floorLevel;
    return {
      ...d,
      ...(prev?.openingKind ? { openingKind: prev.openingKind } : {}),
      ...(prev?.doorState ? { doorState: prev.doorState } : {}),
      ...(resolvedFloor !== undefined ? { floorLevel: resolvedFloor } : {}),
      ...(prev?.secret ? { secret: true as const } : {}),
    };
  };
  const preserveObj = (o: (typeof syncedRaw.objects)[number]) => {
    const prev = prevObjById.get(o.id);
    const resolvedFloor = floor !== null ? (floor !== 0 ? floor : undefined) : prev?.floorLevel;
    return {
      ...o,
      ...(resolvedFloor !== undefined ? { floorLevel: resolvedFloor } : {}),
      ...(prev?.buildingId ? { buildingId: prev.buildingId } : {}),
      ...(prev?.secret ? { secret: true as const } : {}),
      ...(prev?.prefab ? { prefab: prev.prefab } : {}),
    };
  };
  const preserveStroke = (s: (typeof syncedRaw.strokes)[number]) => {
    const prev = prevStrokeById.get(s.id);
    const resolvedFloor = floor !== null ? (floor !== 0 ? floor : undefined) : prev?.floorLevel;
    return {
      ...s,
      ...(resolvedFloor !== undefined ? { floorLevel: resolvedFloor } : {}),
      ...(prev?.secret ? { secret: true as const } : {}),
    };
  };

  let synced: UnifiedCanvasDoc = {
    ...syncedRaw,
    ...(current.floors ? { floors: current.floors } : {}),
    ...(current.tokens ? { tokens: current.tokens } : {}),
    ...(current.fogOfWar ? { fogOfWar: current.fogOfWar } : {}),
    rooms: syncedRaw.rooms.map(preserveRoom),
    walls: syncedRaw.walls.map(preserveWall),
    doors: (syncedRaw.doors ?? []).map(preserveDoor),
    objects: syncedRaw.objects.map(preserveObj),
    strokes: syncedRaw.strokes.map(preserveStroke),
  };

  if (floor !== null) {
    const wallFloorById = new Map(current.walls.map((w) => [w.id, w.floorLevel ?? 0] as const));
    synced = {
      ...synced,
      rooms: [...current.rooms.filter((r) => (r.floorLevel ?? 0) !== floor), ...synced.rooms],
      walls: [...current.walls.filter((w) => (w.floorLevel ?? 0) !== floor), ...synced.walls],
      doors: [
        ...(current.doors ?? []).filter(
          (d) => (d.floorLevel ?? wallFloorById.get(d.wallId) ?? 0) !== floor,
        ),
        ...(synced.doors ?? []),
      ],
      objects: [...current.objects.filter((o) => (o.floorLevel ?? 0) !== floor), ...synced.objects],
      strokes: [...current.strokes.filter((s) => (s.floorLevel ?? 0) !== floor), ...synced.strokes],
    };
  }

  return synced;
}
