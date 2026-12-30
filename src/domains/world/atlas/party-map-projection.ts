/**
 * party-map-projection — GM/player atlas payload redaction (ATL2-G01 / #1229 / #1316).
 * Location: src/domains/world/atlas/party-map-projection.ts
 *
 * Pure domain: strips GM-only secrets and Fog-of-War hidden objects/tokens/rooms/walls/doors
 * from layers + generator_meta for party view. Host stores must call these helpers.
 */

/** Golden crypt ids + any entity flagged `secret: true`. */
export const UNIFIED_SECRET_IDS: ReadonlySet<string> = new Set(['s.crypt', 's.obj.crypt']);

/**
 * Parity with PostgreSQL `(json->>'flag')::boolean` + COALESCE defaults used in
 * get/list_world_atlas_map player redaction (094/102/105).
 */
export function coercePgBoolean(value: unknown, whenNull: boolean): boolean {
  if (value === undefined || value === null) return whenNull;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return whenNull;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === '') return whenNull;
    if (['true', 't', 'yes', 'y', 'on', '1'].includes(normalized)) return true;
    if (['false', 'f', 'no', 'n', 'off', '0'].includes(normalized)) return false;
    return whenNull;
  }
  return whenNull;
}

export function featureIsSecret(props: Record<string, unknown>): boolean {
  return coercePgBoolean(props.secret, false) === true;
}

export function featureDiscovered(props: Record<string, unknown>): boolean {
  return coercePgBoolean(props.discovered, true) === true;
}

export function entityIsSecret(row: Record<string, unknown>): boolean {
  if (coercePgBoolean(row.secret, false) === true) return true;
  return typeof row.id === 'string' && UNIFIED_SECRET_IDS.has(row.id);
}

/** GeoJSON FeatureCollection → party-visible features only. */
export function filterPartyLayers(layers: Record<string, unknown>): Record<string, unknown> {
  const features = Array.isArray(layers.features) ? layers.features : [];
  const visible = features.filter((feat) => {
    if (!feat || typeof feat !== 'object' || Array.isArray(feat)) return false;
    const props = (feat as { properties?: unknown }).properties;
    if (!props || typeof props !== 'object' || Array.isArray(props)) return true;
    const p = props as Record<string, unknown>;
    if (featureIsSecret(p)) return false;
    return featureDiscovered(p);
  });
  return { type: 'FeatureCollection', features: visible };
}

type RawFogZone = {
  readonly id: string;
  readonly shape: 'circle' | 'rect' | 'polygon';
  readonly x: number;
  readonly y: number;
  readonly radius?: number;
  readonly w?: number;
  readonly h?: number;
  readonly points?: readonly (readonly [number, number])[];
  readonly floorLevel?: number;
};

type RawFogState = {
  readonly enabled: boolean;
  readonly defaultHidden: boolean;
  readonly revealedZones: readonly RawFogZone[];
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function pointInPolygonRaw(x: number, y: number, pts: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function parseRawFog(raw: unknown): RawFogState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.enabled === undefined || r.enabled === null) return null;
  const enabled = coercePgBoolean(r.enabled, true);
  const defaultHidden = coercePgBoolean(r.defaultHidden, true);
  const zonesRaw = Array.isArray(r.revealedZones) ? r.revealedZones : [];
  const revealedZones: RawFogZone[] = [];
  for (const entry of zonesRaw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const z = entry as Record<string, unknown>;
    const id = typeof z.id === 'string' ? z.id.trim() : '';
    if (!id || !isFiniteNum(z.x) || !isFiniteNum(z.y)) continue;
    const floorLevel = isFiniteNum(z.floorLevel) ? Math.round(z.floorLevel) : undefined;
    if (z.shape === 'circle' && isFiniteNum(z.radius) && z.radius > 0) {
      revealedZones.push({
        id,
        shape: 'circle',
        x: z.x,
        y: z.y,
        radius: z.radius,
        ...(floorLevel !== undefined && floorLevel !== 0 ? { floorLevel } : {}),
      });
    } else if (z.shape === 'rect' && isFiniteNum(z.w) && isFiniteNum(z.h) && z.w > 0 && z.h > 0) {
      revealedZones.push({
        id,
        shape: 'rect',
        x: z.x,
        y: z.y,
        w: z.w,
        h: z.h,
        ...(floorLevel !== undefined && floorLevel !== 0 ? { floorLevel } : {}),
      });
    } else if (z.shape === 'polygon' && Array.isArray(z.points) && z.points.length >= 3) {
      const pts: [number, number][] = [];
      let ok = true;
      for (const p of z.points) {
        if (!Array.isArray(p) || p.length < 2 || !isFiniteNum(p[0]) || !isFiniteNum(p[1])) {
          ok = false;
          break;
        }
        pts.push([p[0], p[1]]);
      }
      if (ok) {
        revealedZones.push({
          id,
          shape: 'polygon',
          x: z.x,
          y: z.y,
          points: pts,
          ...(floorLevel !== undefined && floorLevel !== 0 ? { floorLevel } : {}),
        });
      }
    }
  }
  return { enabled, defaultHidden, revealedZones };
}

function pointInRawZone(z: RawFogZone, x: number, y: number): boolean {
  if (z.shape === 'circle') {
    const rad = z.radius ?? 0;
    const dx = x - z.x;
    const dy = y - z.y;
    return dx * dx + dy * dy <= rad * rad;
  }
  if (z.shape === 'rect') {
    return x >= z.x && x <= z.x + (z.w ?? 0) && y >= z.y && y <= z.y + (z.h ?? 0);
  }
  if (z.shape === 'polygon' && z.points) {
    return pointInPolygonRaw(x, y, z.points);
  }
  return false;
}

function isPointRevealedByRawFog(
  fog: RawFogState | null,
  x: number,
  y: number,
  floorLevel: number,
): boolean {
  if (!fog || !fog.enabled || !fog.defaultHidden) return true;
  const lvl = Math.round(floorLevel);
  for (const z of fog.revealedZones) {
    if ((z.floorLevel ?? 0) !== lvl) continue;
    if (pointInRawZone(z, x, y)) return true;
  }
  return false;
}

function isBoundsRevealedByRawFog(
  fog: RawFogState | null,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  floorLevel: number,
): boolean {
  if (!fog || !fog.enabled || !fog.defaultHidden) return true;
  const lvl = Math.round(floorLevel);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  for (const z of fog.revealedZones) {
    if ((z.floorLevel ?? 0) !== lvl) continue;
    if (z.shape === 'circle') {
      const r = z.radius ?? 0;
      const clampedX = Math.max(minX, Math.min(z.x, maxX));
      const clampedY = Math.max(minY, Math.min(z.y, maxY));
      const dx = z.x - clampedX;
      const dy = z.y - clampedY;
      if (dx * dx + dy * dy <= r * r) return true;
    } else if (z.shape === 'rect') {
      const zx2 = z.x + (z.w ?? 0);
      const zy2 = z.y + (z.h ?? 0);
      if (minX <= zx2 && maxX >= z.x && minY <= zy2 && maxY >= z.y) return true;
    } else if (z.shape === 'polygon' && z.points) {
      if (
        pointInRawZone(z, cx, cy) ||
        pointInRawZone(z, minX, minY) ||
        pointInRawZone(z, maxX, minY) ||
        pointInRawZone(z, maxX, maxY) ||
        pointInRawZone(z, minX, maxY)
      ) {
        return true;
      }
      for (const pt of z.points) {
        if (pt[0] >= minX && pt[0] <= maxX && pt[1] >= minY && pt[1] <= maxY) return true;
      }
    }
  }
  return false;
}

function segmentIntersectsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / lenSq)) : 0;
  const px = x1 + dx * t;
  const py = y1 + dy * t;
  const ex = cx - px;
  const ey = cy - py;
  return ex * ex + ey * ey <= r * r;
}

function pointOnSegment2d(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  return (
    px >= Math.min(ax, bx) - 1e-9 &&
    px <= Math.max(ax, bx) + 1e-9 &&
    py >= Math.min(ay, by) - 1e-9 &&
    py <= Math.max(ay, by) + 1e-9
  );
}

function segmentsIntersect2d(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const cross = (ux: number, uy: number, vx: number, vy: number, wx: number, wy: number) =>
    (vx - ux) * (wy - uy) - (vy - uy) * (wx - ux);
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  if (
    ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
    ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))
  ) {
    return true;
  }
  if (Math.abs(d1) <= 1e-9 && pointOnSegment2d(ax, ay, cx, cy, dx, dy)) return true;
  if (Math.abs(d2) <= 1e-9 && pointOnSegment2d(bx, by, cx, cy, dx, dy)) return true;
  if (Math.abs(d3) <= 1e-9 && pointOnSegment2d(cx, cy, ax, ay, bx, by)) return true;
  if (Math.abs(d4) <= 1e-9 && pointOnSegment2d(dx, dy, ax, ay, bx, by)) return true;
  return false;
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx1: number,
  ry1: number,
  rx2: number,
  ry2: number,
): boolean {
  if (
    (x1 >= rx1 && x1 <= rx2 && y1 >= ry1 && y1 <= ry2) ||
    (x2 >= rx1 && x2 <= rx2 && y2 >= ry1 && y2 <= ry2)
  ) {
    return true;
  }
  return (
    segmentsIntersect2d(x1, y1, x2, y2, rx1, ry1, rx2, ry1) ||
    segmentsIntersect2d(x1, y1, x2, y2, rx2, ry1, rx2, ry2) ||
    segmentsIntersect2d(x1, y1, x2, y2, rx2, ry2, rx1, ry2) ||
    segmentsIntersect2d(x1, y1, x2, y2, rx1, ry2, rx1, ry1)
  );
}

function segmentIntersectsPolygon(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pts: readonly (readonly [number, number])[],
): boolean {
  if (pointInPolygonRaw(x1, y1, pts) || pointInPolygonRaw(x2, y2, pts)) return true;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (segmentsIntersect2d(x1, y1, x2, y2, a[0], a[1], b[0], b[1])) return true;
  }
  return false;
}

function isSegmentRevealedByRawFog(
  fog: RawFogState | null,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  floorLevel: number,
): boolean {
  if (!fog || !fog.enabled || !fog.defaultHidden) return true;
  const lvl = Math.round(floorLevel);
  for (const z of fog.revealedZones) {
    if ((z.floorLevel ?? 0) !== lvl) continue;
    if (z.shape === 'circle') {
      if (segmentIntersectsCircle(x1, y1, x2, y2, z.x, z.y, z.radius ?? 0)) return true;
    } else if (z.shape === 'rect') {
      if (segmentIntersectsRect(x1, y1, x2, y2, z.x, z.y, z.x + (z.w ?? 0), z.y + (z.h ?? 0))) {
        return true;
      }
    } else if (z.shape === 'polygon' && z.points) {
      if (segmentIntersectsPolygon(x1, y1, x2, y2, z.points)) return true;
    }
  }
  return false;
}

function parseFloorNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Math.round(Number(v));
  return null;
}
function getRowFloorLevel(row: Record<string, unknown>): number { return parseFloorNum(row.floorLevel) ?? 0; }

function isRoomRevealedByRawFog(
  fog: RawFogState,
  row: Record<string, unknown>,
  fl: number,
): boolean {
  if (Array.isArray(row.points) && row.points.length >= 3) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of row.points) {
      if (!Array.isArray(p) || p.length < 2 || !isFiniteNum(p[0]) || !isFiniteNum(p[1])) {
        return false;
      }
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    return isBoundsRevealedByRawFog(fog, minX, minY, maxX, maxY, fl);
  }
  if (!isFiniteNum(row.x) || !isFiniteNum(row.y) || !isFiniteNum(row.w) || !isFiniteNum(row.h)) {
    return false;
  }
  return isBoundsRevealedByRawFog(
    fog,
    Math.min(row.x, row.x + row.w),
    Math.min(row.y, row.y + row.h),
    Math.max(row.x, row.x + row.w),
    Math.max(row.y, row.y + row.h),
    fl,
  );
}

function isStrokeRevealedByRawFog(
  fog: RawFogState,
  row: Record<string, unknown>,
  fl: number,
): boolean {
  if (!Array.isArray(row.points) || row.points.length === 0) return false;
  const pts: [number, number][] = [];
  for (const p of row.points) {
    if (Array.isArray(p) && p.length >= 2 && isFiniteNum(p[0]) && isFiniteNum(p[1])) {
      pts.push([p[0], p[1]]);
    } else if (
      p &&
      typeof p === 'object' &&
      !Array.isArray(p) &&
      isFiniteNum((p as Record<string, unknown>).x) &&
      isFiniteNum((p as Record<string, unknown>).y)
    ) {
      const po = p as Record<string, unknown>;
      pts.push([po.x as number, po.y as number]);
    } else {
      return false;
    }
  }
  if (pts.length === 1) return isPointRevealedByRawFog(fog, pts[0][0], pts[0][1], fl);
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    if (isSegmentRevealedByRawFog(fog, a[0], a[1], b[0], b[1], fl)) {
      return true;
    }
  }
  return false;
}

function isDoorRevealedByRawFog(
  fog: RawFogState,
  dRow: Record<string, unknown>,
  wallById: ReadonlyMap<string, Record<string, unknown>>,
): boolean {
  const wallId = dRow.wallId;
  if (typeof wallId !== 'string') return false;
  const wall = wallById.get(wallId);
  if (!wall) return false;
  if (!isFiniteNum(wall.x1) || !isFiniteNum(wall.y1) || !isFiniteNum(wall.x2) || !isFiniteNum(wall.y2)) {
    return false;
  }
  if (!isFiniteNum(dRow.t)) return false;
  const u = Math.min(1, Math.max(0, dRow.t));
  const px = wall.x1 + (wall.x2 - wall.x1) * u;
  const py = wall.y1 + (wall.y2 - wall.y1) * u;
  const fl = dRow.floorLevel !== undefined ? getRowFloorLevel(dRow) : getRowFloorLevel(wall);
  return isPointRevealedByRawFog(fog, px, py, fl);
}

const PARTY_ROAD_META_KEYS: ReadonlySet<string> = new Set(['kind', 'curveMode', 'verge', 'controlPoints', 'bridgeSpans']);

function sanitizeStrokeRoadMetaForParty(entry: unknown): unknown {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
  const s = entry as Record<string, unknown>;
  if (!s.roadMeta || typeof s.roadMeta !== 'object' || Array.isArray(s.roadMeta)) return entry;
  const rm = s.roadMeta as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(rm)) { if (PARTY_ROAD_META_KEYS.has(key)) clean[key] = rm[key]; }
  return { ...s, roadMeta: clean };
}

export function redactUnifiedCanvasForParty(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const doc = raw as Record<string, unknown>;
  const secretFloorLevels = new Set<number>();
  let filteredFloors: unknown = doc.floors;
  if (Array.isArray(doc.floors)) {
    const visibleFloors: unknown[] = [];
    for (const floor of doc.floors) {
      if (!floor || typeof floor !== 'object' || Array.isArray(floor)) continue;
      const f = floor as Record<string, unknown>;
      if (coercePgBoolean(f.secret, false) === true) {
        const fl = parseFloorNum(f.level);
        if (fl !== null) secretFloorLevels.add(fl);
        continue;
      }
      visibleFloors.push(floor);
    }
    filteredFloors = visibleFloors;
  }
  const onSecretFloor = (row: Record<string, unknown>): boolean => {
    if (secretFloorLevels.size === 0) return false;
    return secretFloorLevels.has(getRowFloorLevel(row));
  };

  const rawFog = parseRawFog(doc.fogOfWar);
  const fogEnforced = Boolean(rawFog && rawFog.enabled && rawFog.defaultHidden);

  const filterList = (key: string): unknown => {
    const list = doc[key];
    if (!Array.isArray(list)) return list;
    return list.filter((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const row = item as Record<string, unknown>;
      if (entityIsSecret(row) || onSecretFloor(row)) return false;
      if (!fogEnforced || !rawFog) return true;
      const fl = getRowFloorLevel(row);
      if (key === 'objects' || key === 'tokens') {
        return isFiniteNum(row.x) && isFiniteNum(row.y)
          ? isPointRevealedByRawFog(rawFog, row.x, row.y, fl)
          : false;
      }
      if (key === 'rooms') {
        return isRoomRevealedByRawFog(rawFog, row, fl);
      }
      if (key === 'walls') {
        if (!isFiniteNum(row.x1) || !isFiniteNum(row.y1) || !isFiniteNum(row.x2) || !isFiniteNum(row.y2)) {
          return false;
        }
        return isSegmentRevealedByRawFog(rawFog, row.x1, row.y1, row.x2, row.y2, fl);
      }
      if (key === 'strokes') {
        return isStrokeRevealedByRawFog(rawFog, row, fl);
      }
      return true;
    });
  };
  const visibleWalls = filterList('walls');
  const visibleWallById = new Map<string, Record<string, unknown>>();
  if (Array.isArray(visibleWalls)) {
    for (const w of visibleWalls) {
      if (w && typeof w === 'object' && typeof (w as Record<string, unknown>).id === 'string') {
        visibleWallById.set((w as Record<string, unknown>).id as string, w as Record<string, unknown>);
      }
    }
  }
  const rawDoors = filterList('doors');
  const visibleDoors = Array.isArray(rawDoors)
    ? rawDoors.filter((door) => {
        if (!door || typeof door !== 'object' || Array.isArray(door)) return false;
        const dRow = door as Record<string, unknown>;
        if (typeof dRow.wallId !== 'string') {
          return !fogEnforced && dRow.wallId === undefined;
        }
        if (!visibleWallById.has(dRow.wallId)) return false;
        if (fogEnforced && rawFog) {
          return isDoorRevealedByRawFog(rawFog, dRow, visibleWallById);
        }
        return true;
      })
    : rawDoors;

  const sanitizedFog = rawFog
    ? {
        enabled: rawFog.enabled,
        defaultHidden: rawFog.defaultHidden,
        revealedZones: rawFog.revealedZones.filter((z) => !secretFloorLevels.has(z.floorLevel ?? 0)),
      }
    : undefined;

  const sanitizedAtmosphere = sanitizeAtmosphereForParty(doc.atmosphere);
  const { visibleZones: sanitizedDistrictZones, hiddenBuildingIds } = partitionDistrictZonesForParty(doc.districtZones, secretFloorLevels, fogEnforced ? rawFog : null);
  const sanitizedTerraConaEdits = sanitizeTerraConaEditsForParty(doc.terraConaEdits, hiddenBuildingIds);
  const {
    atmosphere: _droppedAtmosphere,
    terraConaEdits: _droppedTerraConaEdits,
    districtZones: _droppedDistrictZones,
    referenceImage: rawRefImage,
    ...docWithoutAtmosphere
  } = doc;
  void _droppedAtmosphere;
  void _droppedTerraConaEdits;
  void _droppedDistrictZones;
  // ATL2-P01 (#1238): reference images are GM-only unless explicitly revealed (`playerVisible: true`).
  const visibleReferenceImage = sanitizeReferenceImageForParty(rawRefImage);

  const sanitizedStrokesRaw = filterList('strokes');
  const sanitizedStrokes = Array.isArray(sanitizedStrokesRaw)
    ? sanitizedStrokesRaw.map(sanitizeStrokeRoadMetaForParty)
    : sanitizedStrokesRaw;

  return {
    ...docWithoutAtmosphere,
    ...(doc.floors !== undefined ? { floors: filteredFloors } : {}),
    objects: filterList('objects'),
    rooms: filterList('rooms'),
    strokes: sanitizedStrokes,
    walls: visibleWalls,
    doors: visibleDoors,
    ...(doc.tokens !== undefined ? { tokens: filterList('tokens') } : {}),
    ...(sanitizedFog ? { fogOfWar: sanitizedFog } : {}),
    ...(sanitizedAtmosphere !== undefined ? { atmosphere: sanitizedAtmosphere } : {}),
    ...(sanitizedTerraConaEdits !== undefined ? { terraConaEdits: sanitizedTerraConaEdits } : {}),
    ...(sanitizedDistrictZones !== undefined ? { districtZones: sanitizedDistrictZones } : {}),
    ...(visibleReferenceImage ? { referenceImage: visibleReferenceImage } : {}),
  };
}

const PARTY_REFERENCE_IMAGE_KEYS: ReadonlySet<string> = new Set(['authority', 'storagePath', 'mimeType', 'fileName', 'visible', 'playerVisible', 'x', 'y', 'scale', 'rotationDeg', 'opacity', 'sourceKind']);
const PARTY_REFERENCE_IMAGE_MIMES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp']);
const PARTY_REFERENCE_IMAGE_SOURCE_KINDS: ReadonlySet<string> = new Set(['hand_drawn', 'ai_generated', 'licensed_asset', 'other']);
const SAFE_PARTY_REF_PATH_RE = /^[a-zA-Z0-9._:/-]+$/;

function isSafePartyReferenceStoragePath(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('/')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return /^asset:\/\/[a-zA-Z0-9._-]+$/.test(trimmed);
  }
  return SAFE_PARTY_REF_PATH_RE.test(trimmed) && !trimmed.includes(':');
}

function sanitizeReferenceImageForParty(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  if (row.authority !== 'reference_non_canonical' || row.playerVisible !== true) {
    return undefined;
  }
  if (!isSafePartyReferenceStoragePath(row.storagePath)) return undefined;
  const mimeRaw = typeof row.mimeType === 'string' ? row.mimeType.trim().toLowerCase() : '';
  if (!PARTY_REFERENCE_IMAGE_MIMES.has(mimeRaw)) return undefined;
  const clamp = (v: unknown, fallback: number, min: number, max: number) =>
    Math.max(min, Math.min(max, isFiniteNum(v) ? v : fallback));
  const sourceKind =
    typeof row.sourceKind === 'string' && PARTY_REFERENCE_IMAGE_SOURCE_KINDS.has(row.sourceKind)
      ? row.sourceKind
      : 'other';
  // Allowlist only non-sensitive display fields; strip GM sourceNote (prompts), licenseNote, consentConfirmed & extras.
  return {
    authority: 'reference_non_canonical',
    storagePath: row.storagePath.trim(),
    mimeType: mimeRaw,
    fileName: typeof row.fileName === 'string' ? row.fileName.trim().slice(0, 120) : 'referenzkarte',
    visible: row.visible === true,
    playerVisible: true,
    x: clamp(row.x, 500, -1000, 2000),
    y: clamp(row.y, 500, -1000, 2000),
    scale: clamp(row.scale, 1, 0.1, 8),
    rotationDeg: clamp(row.rotationDeg, 0, -180, 180),
    opacity: clamp(row.opacity, 0.45, 0, 1),
    sourceKind,
  };
}

const PARTY_TC_RESERVED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const PARTY_TC_OVERRIDE_KEYS: ReadonlySet<string> = new Set(['id', 'deleted', 'x', 'z', 'rotationRad', 'scale', 'scaleX', 'scaleZ', 'assetId', 'customName']);
const PARTY_TC_CUSTOM_KEYS: ReadonlySet<string> = new Set(['id', 'assetId', 'x', 'z', 'rotationRad', 'scale', 'scaleX', 'scaleZ', 'capital', 'realm', 'landmark', 'customName']);
const PARTY_TC_ROOT_KEYS: ReadonlySet<string> = new Set(['coordScaleVersion', 'overrides', 'customBuildings']);
const PARTY_ZONE_KEYS: ReadonlySet<string> = new Set(['id', 'name', 'mode', 'points', 'snappedRoadId', 'stylePack', 'density', 'buildingIds', 'floorLevel']);
const PARTY_ZONE_MODES: ReadonlySet<string> = new Set(['road_strip', 'polygon']);
const PARTY_ZONE_DENSITIES: ReadonlySet<string> = new Set(['sparse', 'balanced', 'dense']);
function isZonePointsValid(raw: unknown): raw is readonly (readonly [number, number])[] {
  return Array.isArray(raw) && raw.length >= 2 && raw.length <= 64 && raw.every((p) => Array.isArray(p) && p.length >= 2 && isFiniteNum(p[0]) && isFiniteNum(p[1]));
}
function isZoneRevealedByFog(fog: RawFogState, pts: readonly (readonly [number, number])[], fl: number): boolean {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of pts) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  return isBoundsRevealedByRawFog(fog, minX, minY, maxX, maxY, fl);
}
function partitionDistrictZonesForParty(raw: unknown, secretFloorLevels: ReadonlySet<number>, fog: RawFogState | null): { visibleZones: unknown[] | undefined; hiddenBuildingIds: Set<string> } {
  const hiddenBuildingIds = new Set<string>();
  if (!Array.isArray(raw)) return { visibleZones: undefined, hiddenBuildingIds };
  const out: Record<string, unknown>[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const z = entry as Record<string, unknown>;
    const bids = Array.isArray(z.buildingIds) ? z.buildingIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 96 && !PARTY_TC_RESERVED_KEYS.has(id)) : [];
    const fl = getRowFloorLevel(z);
    const idOk = typeof z.id === 'string' && z.id.length > 0 && z.id.length <= 96 && !PARTY_TC_RESERVED_KEYS.has(z.id) && !UNIFIED_SECRET_IDS.has(z.id);
    const zPts = z.points;
    const hidden = !idOk || coercePgBoolean(z.secret, false) === true || secretFloorLevels.has(fl) || !isZonePointsValid(zPts) || (fog !== null && !isZoneRevealedByFog(fog, zPts, fl));
    if (hidden) { for (const id of bids) hiddenBuildingIds.add(id); continue; }
    if (!PARTY_ZONE_MODES.has(String(z.mode)) || !PARTY_ZONE_DENSITIES.has(String(z.density)) || typeof z.stylePack !== 'string') continue;
    const clean: Record<string, unknown> = { id: z.id, mode: z.mode, points: zPts.map((p) => [p[0], p[1]]), stylePack: z.stylePack, density: z.density, buildingIds: bids };
    if (Object.hasOwn(z, 'name') && typeof z.name === 'string') clean.name = z.name.trim().slice(0, 64);
    if (Object.hasOwn(z, 'snappedRoadId') && typeof z.snappedRoadId === 'string' && !PARTY_TC_RESERVED_KEYS.has(z.snappedRoadId)) clean.snappedRoadId = z.snappedRoadId.slice(0, 96);
    if (Object.hasOwn(z, 'floorLevel') && fl !== 0) clean.floorLevel = fl;
    out.push(clean);
  }
  return { visibleZones: out.length > 0 ? out : undefined, hiddenBuildingIds };
}
function isValidPartyTcFieldValue(field: string, value: unknown): boolean {
  if (field === 'deleted' || field === 'landmark') return typeof value === 'boolean';
  if (field === 'scaleX' || field === 'scaleZ') return isFiniteNum(value) && value >= 0.55 && value <= 2.2;
  if (field === 'x' || field === 'z' || field === 'rotationRad' || field === 'scale') return isFiniteNum(value);
  return typeof value === 'string';
}
function sanitizeTerraConaEditsForParty(raw: unknown, hiddenZoneBuildingIds?: ReadonlySet<string>): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const overrides: Record<string, unknown> = {};
  if (r.overrides && typeof r.overrides === 'object' && !Array.isArray(r.overrides)) {
    for (const [k, v] of Object.entries(r.overrides as Record<string, unknown>)) {
      if (PARTY_TC_RESERVED_KEYS.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const o = v as Record<string, unknown>; const clean: Record<string, unknown> = {}; let hasData = false;
      for (const field of PARTY_TC_OVERRIDE_KEYS) {
        if (field === 'id' || !Object.hasOwn(o, field)) continue;
        if (o[field] !== undefined && isValidPartyTcFieldValue(field, o[field])) { clean[field] = o[field]; hasData = true; }
      }
      if (!hasData) continue;
      clean.id = Object.hasOwn(o, 'id') && typeof o.id === 'string' && o.id === k ? o.id : k; overrides[k] = clean;
    }
  }
  const customBuildings: unknown[] = [];
  if (Array.isArray(r.customBuildings)) {
    for (const item of r.customBuildings) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const b = item as Record<string, unknown>;
      if (typeof b.id === 'string' && hiddenZoneBuildingIds?.has(b.id)) continue;
      const clean: Record<string, unknown> = {};
      for (const field of PARTY_TC_CUSTOM_KEYS) {
        if (Object.hasOwn(b, field) && b[field] !== undefined && isValidPartyTcFieldValue(field, b[field])) clean[field] = b[field];
      }
      if (typeof clean.id === 'string' && !PARTY_TC_RESERVED_KEYS.has(clean.id) && typeof clean.assetId === 'string') customBuildings.push(clean);
    }
  }
  if (Object.keys(overrides).length === 0 && customBuildings.length === 0) return undefined;
  return r.coordScaleVersion === 2 || r.coordScaleVersion === 3 ? { coordScaleVersion: r.coordScaleVersion, overrides, customBuildings } : { overrides, customBuildings };
}

const PARTY_ATMOSPHERE_KEYS: ReadonlySet<string> = new Set(['timeOfDay', 'fogPreset', 'fogDensity', 'weather', 'rainIntensity', 'seed', 'authority']);
const PARTY_ATMOSPHERE_TIMES: ReadonlySet<string> = new Set(['day', 'evening', 'night']);
const PARTY_ATMOSPHERE_FOGS: ReadonlySet<string> = new Set(['none', 'mist', 'dense']);
const PARTY_ATMOSPHERE_WEATHERS: ReadonlySet<string> = new Set(['clear', 'rain', 'storm']);

function sanitizeAtmosphereForParty(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  const timeOfDay = typeof row.timeOfDay === 'string' && PARTY_ATMOSPHERE_TIMES.has(row.timeOfDay)
    ? row.timeOfDay
    : 'day';
  const fogPreset = typeof row.fogPreset === 'string' && PARTY_ATMOSPHERE_FOGS.has(row.fogPreset)
    ? row.fogPreset
    : 'none';
  const weather = typeof row.weather === 'string' && PARTY_ATMOSPHERE_WEATHERS.has(row.weather)
    ? row.weather
    : 'clear';
  const defaultFog = fogPreset === 'dense' ? 0.85 : fogPreset === 'mist' ? 0.45 : 0;
  const fogDensity = typeof row.fogDensity === 'number' && Number.isFinite(row.fogDensity)
    ? Math.max(0, Math.min(1, Math.round(row.fogDensity * 1000) / 1000))
    : defaultFog;
  const defaultRain = weather === 'storm' ? 0.9 : weather === 'rain' ? 0.55 : 0;
  const rainIntensity = typeof row.rainIntensity === 'number' && Number.isFinite(row.rainIntensity)
    ? Math.max(0, Math.min(1, Math.round(row.rainIntensity * 1000) / 1000))
    : defaultRain;
  const seed = typeof row.seed === 'number' && Number.isFinite(row.seed) && row.seed >= 0
    ? Math.floor(row.seed) >>> 0
    : undefined;
  return {
    timeOfDay,
    fogPreset,
    fogDensity: fogPreset === 'none' ? 0 : fogDensity,
    weather,
    rainIntensity: weather === 'clear' ? 0 : rainIntensity,
    ...(seed !== undefined ? { seed } : {}),
    authority: 'atmospheric',
  };
}

/**
 * Party / player_view dungeon meta: atmospheric theme only.
 * Seed, confirmed, manualDirty, roomCount, and forge internals stay GM-only.
 */
export function redactDungeonMetaForParty(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  const themeRaw = typeof row.themeKey === 'string' ? row.themeKey.trim() : '';
  if (!themeRaw) return undefined;
  return { themeKey: themeRaw };
}

const PARTY_BUILDING_KEY_RE = /^tc-bldg:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function isSecretTerraConaBuildingMeta(raw: unknown): boolean {
  if (raw === undefined || raw === null) return false;
  if (typeof raw !== 'object' || Array.isArray(raw)) return true;
  const rec = raw as Record<string, unknown>;
  if (!Object.hasOwn(rec, 'interiorSecretForPlayers')) return false;
  const flag = rec.interiorSecretForPlayers;
  // Fail closed on any malformed non-boolean value (e.g. "true", 1, {}).
  return flag !== undefined && flag !== false;
}

/**
 * Party generator_meta projection: unified canvas secrecy + dungeon allowlist.
 * Presentation keys (webglRuntime / mapFrame) stay; GM-only bags are dropped.
 * Non-secret persisted Terra Cona building maps expose ONLY the safe slug key
 * `partyBuildingKey` (never raw `terraConaBuildingKey` / `terraConaBuilding`).
 */
export function redactPartyGeneratorMeta(
  meta: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    engine: Object.hasOwn(meta, 'engine') && typeof meta.engine === 'string' ? meta.engine : 'unified_canvas',
  };
  if (Object.hasOwn(meta, 'unifiedCanvas') && meta.unifiedCanvas !== undefined) {
    out.unifiedCanvas = redactUnifiedCanvasForParty(meta.unifiedCanvas);
  }
  if (Object.hasOwn(meta, 'webglRuntime') && meta.webglRuntime !== undefined) out.webglRuntime = meta.webglRuntime;
  if (Object.hasOwn(meta, 'mapFrame') && meta.mapFrame !== undefined) out.mapFrame = meta.mapFrame;
  if (Object.hasOwn(meta, 'dungeon') && meta.dungeon !== undefined) {
    const dungeon = redactDungeonMetaForParty(meta.dungeon);
    if (dungeon) out.dungeon = dungeon;
  }
  // Strictly server-derived from `terraConaBuildingKey`; NEVER echo client-forged `meta.partyBuildingKey`.
  const rawKey = Object.hasOwn(meta, 'terraConaBuildingKey') ? meta.terraConaBuildingKey : undefined;
  const rawBuilding = Object.hasOwn(meta, 'terraConaBuilding') ? meta.terraConaBuilding : undefined;
  if (
    typeof rawKey === 'string' &&
    rawKey.length <= 120 &&
    PARTY_BUILDING_KEY_RE.test(rawKey) &&
    !isSecretTerraConaBuildingMeta(rawBuilding)
  ) {
    out.partyBuildingKey = rawKey;
  }
  return out;
}

/** True when any GM-secret or Fog-of-War hidden entity remains in a party-projected payload. */
export function partyPayloadLeaksSecrets(payload: {
  readonly layers?: unknown;
  readonly generatorMeta?: unknown;
}): boolean {
  const layers = payload.layers;
  if (layers && typeof layers === 'object' && !Array.isArray(layers)) {
    const features = Array.isArray((layers as { features?: unknown }).features)
      ? ((layers as { features: unknown[] }).features)
      : [];
    for (const feat of features) {
      if (!feat || typeof feat !== 'object' || Array.isArray(feat)) continue;
      const props = (feat as { properties?: unknown }).properties;
      if (!props || typeof props !== 'object' || Array.isArray(props)) continue;
      const p = props as Record<string, unknown>;
      if (featureIsSecret(p) || featureDiscovered(p) === false) return true;
    }
  }
  const meta = payload.generatorMeta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return false;
  const m = meta as Record<string, unknown>;
  if (Object.hasOwn(m, 'settlement') && m.settlement !== undefined) return true;
  if (
    (Object.hasOwn(m, 'terraConaBuilding') && m.terraConaBuilding !== undefined) ||
    (Object.hasOwn(m, 'terraConaBuildingKey') && m.terraConaBuildingKey !== undefined)
  ) {
    return true;
  }
  if (Object.hasOwn(m, 'partyBuildingKey') && m.partyBuildingKey !== undefined) {
    if (
      typeof m.partyBuildingKey !== 'string' ||
      m.partyBuildingKey.length > 120 ||
      !PARTY_BUILDING_KEY_RE.test(m.partyBuildingKey)
    ) {
      return true;
    }
  }
  const canvas = m.unifiedCanvas;
  if (canvas && typeof canvas === 'object' && !Array.isArray(canvas)) {
    const rawTcEdits = (canvas as Record<string, unknown>).terraConaEdits;
    if (rawTcEdits !== undefined) {
      if (!rawTcEdits || typeof rawTcEdits !== 'object' || Array.isArray(rawTcEdits)) return true;
      const tc = rawTcEdits as Record<string, unknown>;
      for (const key of Object.keys(tc)) { if (!PARTY_TC_ROOT_KEYS.has(key)) return true; }
      if (tc.coordScaleVersion !== undefined && tc.coordScaleVersion !== 2 && tc.coordScaleVersion !== 3) return true;
      if (tc.overrides !== undefined) {
        if (!tc.overrides || typeof tc.overrides !== 'object' || Array.isArray(tc.overrides)) {
          return true;
        }
        for (const [ok, v] of Object.entries(tc.overrides as Record<string, unknown>)) {
          if (PARTY_TC_RESERVED_KEYS.has(ok)) return true;
          if (!v || typeof v !== 'object' || Array.isArray(v)) return true;
          const rec = v as Record<string, unknown>;
          for (const fk of Object.keys(rec)) {
            if (!PARTY_TC_OVERRIDE_KEYS.has(fk)) return true;
            if (!isValidPartyTcFieldValue(fk, rec[fk])) return true;
          }
          if (rec.id !== undefined && rec.id !== ok) return true;
        }
      }
      if (tc.customBuildings !== undefined) {
        if (!Array.isArray(tc.customBuildings)) return true;
        for (const item of tc.customBuildings) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
          const rec = item as Record<string, unknown>;
          for (const fk of Object.keys(rec)) {
            if (!PARTY_TC_CUSTOM_KEYS.has(fk)) return true;
            if (!isValidPartyTcFieldValue(fk, rec[fk])) return true;
          }
        }
      }
    }
    const rawRef = (canvas as Record<string, unknown>).referenceImage;
    if (rawRef !== undefined) {
      if (!rawRef || typeof rawRef !== 'object' || Array.isArray(rawRef)) return true;
      const refRec = rawRef as Record<string, unknown>;
      for (const key of Object.keys(refRec)) {
        if (!PARTY_REFERENCE_IMAGE_KEYS.has(key)) return true;
      }
      if (refRec.authority !== 'reference_non_canonical') return true;
      if (refRec.playerVisible !== true) return true;
      if (!isSafePartyReferenceStoragePath(refRec.storagePath)) return true;
      if (
        typeof refRec.mimeType !== 'string' ||
        !PARTY_REFERENCE_IMAGE_MIMES.has(refRec.mimeType.trim().toLowerCase())
      ) {
        return true;
      }
      if (
        refRec.sourceKind !== undefined &&
        (typeof refRec.sourceKind !== 'string' ||
          !PARTY_REFERENCE_IMAGE_SOURCE_KINDS.has(refRec.sourceKind))
      ) {
        return true;
      }
    }
    const rawAtm = (canvas as Record<string, unknown>).atmosphere;
    if (rawAtm !== undefined) {
      if (!rawAtm || typeof rawAtm !== 'object' || Array.isArray(rawAtm)) return true;
      const atm = rawAtm as Record<string, unknown>;
      for (const key of Object.keys(atm)) {
        if (!PARTY_ATMOSPHERE_KEYS.has(key)) return true;
      }
      if (atm.authority !== 'atmospheric') return true;
      if (typeof atm.timeOfDay !== 'string' || !PARTY_ATMOSPHERE_TIMES.has(atm.timeOfDay)) return true;
      if (typeof atm.fogPreset !== 'string' || !PARTY_ATMOSPHERE_FOGS.has(atm.fogPreset)) return true;
      if (typeof atm.weather !== 'string' || !PARTY_ATMOSPHERE_WEATHERS.has(atm.weather)) return true;
      if (
        atm.fogDensity !== undefined &&
        (typeof atm.fogDensity !== 'number' || !Number.isFinite(atm.fogDensity) || atm.fogDensity < 0 || atm.fogDensity > 1)
      ) {
        return true;
      }
      if (
        atm.rainIntensity !== undefined &&
        (typeof atm.rainIntensity !== 'number' || !Number.isFinite(atm.rainIntensity) || atm.rainIntensity < 0 || atm.rainIntensity > 1)
      ) {
        return true;
      }
      if (
        atm.seed !== undefined &&
        (typeof atm.seed !== 'number' || !Number.isFinite(atm.seed) || atm.seed < 0)
      ) {
        return true;
      }
    }
    const rawFloors = (canvas as Record<string, unknown>).floors;
    if (Array.isArray(rawFloors)) {
      for (const fl of rawFloors) {
        if (fl && typeof fl === 'object' && !Array.isArray(fl) && coercePgBoolean((fl as Record<string, unknown>).secret, false) === true) return true;
      }
    }
    const rawFog = parseRawFog((canvas as Record<string, unknown>).fogOfWar);
    const fogEnforced = Boolean(rawFog && rawFog.enabled && rawFog.defaultHidden);
    const rawZones = (canvas as Record<string, unknown>).districtZones;
    if (rawZones !== undefined) {
      if (!Array.isArray(rawZones)) return true;
      for (const z of rawZones) {
        if (!z || typeof z !== 'object' || Array.isArray(z)) return true;
        const zr = z as Record<string, unknown>;
        if (coercePgBoolean(zr.secret, false) === true || typeof zr.id !== 'string' || PARTY_TC_RESERVED_KEYS.has(zr.id) || UNIFIED_SECRET_IDS.has(zr.id)) return true;
        if (!isZonePointsValid(zr.points) || !PARTY_ZONE_MODES.has(String(zr.mode)) || !PARTY_ZONE_DENSITIES.has(String(zr.density))) return true;
        if (fogEnforced && rawFog && !isZoneRevealedByFog(rawFog, zr.points, getRowFloorLevel(zr))) return true;
        if (Object.hasOwn(zr, 'name') && zr.name !== undefined && typeof zr.name !== 'string') return true;
        if (Object.hasOwn(zr, 'snappedRoadId') && zr.snappedRoadId !== undefined && (typeof zr.snappedRoadId !== 'string' || PARTY_TC_RESERVED_KEYS.has(zr.snappedRoadId))) return true;
        if (Object.hasOwn(zr, 'buildingIds') && zr.buildingIds !== undefined && (!Array.isArray(zr.buildingIds) || zr.buildingIds.some((id) => typeof id !== 'string' || PARTY_TC_RESERVED_KEYS.has(id)))) return true;
        for (const zk of Object.keys(zr)) { if (!PARTY_ZONE_KEYS.has(zk)) return true; }
      }
    }
    const wallById = new Map<string, Record<string, unknown>>();
    const wallList = (canvas as Record<string, unknown>).walls;
    if (Array.isArray(wallList)) {
      for (const w of wallList) {
        if (w && typeof w === 'object' && !Array.isArray(w) && typeof (w as Record<string, unknown>).id === 'string') {
          wallById.set((w as Record<string, unknown>).id as string, w as Record<string, unknown>);
        }
      }
    }
    for (const key of ['objects', 'rooms', 'strokes', 'walls', 'doors', 'tokens'] as const) {
      const list = (canvas as Record<string, unknown>)[key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const row = item as Record<string, unknown>;
        if (entityIsSecret(row)) return true;
        if (key === 'strokes') {
          const rm = row.roadMeta;
          if (rm && typeof rm === 'object' && !Array.isArray(rm)) {
            for (const rk of Object.keys(rm as Record<string, unknown>)) {
              if (!PARTY_ROAD_META_KEYS.has(rk)) return true;
            }
          }
        }
        if (!fogEnforced || !rawFog) continue;
        const fl = getRowFloorLevel(row);
        if (key === 'objects' || key === 'tokens') {
          if (
            !isFiniteNum(row.x) ||
            !isFiniteNum(row.y) ||
            !isPointRevealedByRawFog(rawFog, row.x, row.y, fl)
          ) {
            return true;
          }
        } else if (key === 'rooms') {
          if (!isRoomRevealedByRawFog(rawFog, row, fl)) return true;
        } else if (key === 'walls') {
          if (
            !isFiniteNum(row.x1) ||
            !isFiniteNum(row.y1) ||
            !isFiniteNum(row.x2) ||
            !isFiniteNum(row.y2) ||
            !isSegmentRevealedByRawFog(rawFog, row.x1, row.y1, row.x2, row.y2, fl)
          ) {
            return true;
          }
        } else if (key === 'strokes') {
          if (!isStrokeRevealedByRawFog(rawFog, row, fl)) return true;
        } else if (key === 'doors') {
          if (!isDoorRevealedByRawFog(rawFog, row, wallById)) return true;
        }
      }
    }
  }
  const dungeon = m.dungeon;
  if (dungeon && typeof dungeon === 'object' && !Array.isArray(dungeon)) {
    // Party may keep themeKey only — seed / forge / geometry bags are leaks.
    for (const key of Object.keys(dungeon as Record<string, unknown>)) {
      if (key !== 'themeKey') return true;
    }
  }
  return false;
}
