/**
 * CityBlueprintV1 — Lossless compact tuple codec & runtime validator.
 * Location: src/domains/world/city-blueprint/codec.ts
 *
 * Bit-packing layout for packedMeta (29-bit non-negative JS integer):
 *   bits  0..2  (3b, mask 0x07): roleCode  (0=absent, 1..7  = roleIdx+1)
 *   bits  3..7  (5b, mask 0x1f): styleCode (0=absent, 1..31 = styleIdx+1)
 *   bits  8..13 (6b, mask 0x3f): distCode  (0=absent, 1..63 = distIdx+1)
 *   bits 14..21 (8b, mask 0xff): glbCode   (0=absent, 1..255 = glbIdx+1)
 *   bits 22..26 (5b, mask 0x1f): floors    (0..31)
 *   bit  27     (1b):            manual flag
 *   bit  28     (1b):            gmOnly flag
 *
 * Exact coordinates beyond scale=10 precision, non-default lot IDs, table index
 * overflows, and optional name/note metadata are preserved losslessly in tuple[6].
 */

import type {
  CityBlueprintCompactV1,
  CityBlueprintLot,
  CityBlueprintLotCompactExtra,
  CityBlueprintLotCompactTuple,
  CityBlueprintLotTables,
  CityBlueprintV1,
  CityBlueprintWireV1,
} from './types.ts';

const DEFAULT_SCALE = 10;

const ROLE_MAX_IDX = 6; // 3 bits, 0 reserved
const STYLE_MAX_IDX = 30; // 5 bits, 0 reserved
const DIST_MAX_IDX = 62; // 6 bits, 0 reserved
const GLB_MAX_IDX = 254; // 8 bits, 0 reserved
const FLOORS_MAX = 31; // 5 bits

const STYLE_SHIFT = 3;
const DIST_SHIFT = 8;
const GLB_SHIFT = 14;
const FLOORS_SHIFT = 22;
const MANUAL_BIT = 1 << 27;
const GM_ONLY_BIT = 1 << 28;

function defaultLotId(index: number): string {
  return `lot-${String(index + 1).padStart(4, '0')}`;
}

function internTableValue(table: string[], indexMap: Map<string, number>, value: string | undefined): number {
  if (value === undefined) return -1;
  const existing = indexMap.get(value);
  if (existing !== undefined) return existing;
  const next = table.length;
  table.push(value);
  indexMap.set(value, next);
  return next;
}

function scaleIfExact(
  value: number,
  scale: number,
  extra: CityBlueprintLotCompactExtra,
  key: 'x' | 'y' | 'w' | 'd' | 'rot',
): number {
  const scaled = Math.round(value * scale);
  if (Number.isFinite(value) && scaled / scale === value) {
    return scaled;
  }
  extra[key] = value;
  return Number.isFinite(scaled) ? scaled : 0;
}

function cloneHeaderBase(bp: CityBlueprintWireV1): Omit<CityBlueprintV1, 'lots'> {
  const { lots: _lots, lotTables: _tables, lotsCompact: _compact, ...rest } = bp;
  return {
    ...rest,
    bounds: { ...rest.bounds },
    palette: { ...rest.palette },
    ...(rest.zonePalettes ? { zonePalettes: { ...rest.zonePalettes } } : {}),
    ...(rest.worldScaleHint ? { worldScaleHint: { ...rest.worldScaleHint } } : {}),
    ...(rest.osm ? { osm: { ...rest.osm } } : {}),
    ...(rest.subTowns ? { subTowns: [...rest.subTowns] } : {}),
    ...(rest.regionPois ? { regionPois: [...rest.regionPois] } : {}),
    water: {
      lakes: rest.water.lakes.map((lake) => ({
        ...lake,
        points: lake.points.map((pt) => [pt[0], pt[1]] as const),
        ...(lake.islands
          ? {
              islands: lake.islands.map((island) => ({
                ...island,
                points: island.points.map((pt) => [pt[0], pt[1]] as const),
              })),
            }
          : {}),
      })),
      canals: rest.water.canals.map((canal) => ({
        ...canal,
        points: canal.points.map((pt) => [pt[0], pt[1]] as const),
      })),
    },
    parks: rest.parks.map((park) => ({
      ...park,
      points: park.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    cliffs: rest.cliffs.map((cliff) => ({
      ...cliff,
      points: cliff.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    plazas: rest.plazas.map((plaza) => ({ ...plaza })),
    walls: rest.walls.map((wall) => ({
      ...wall,
      points: wall.points.map((pt) => [pt[0], pt[1]] as const),
      ...(wall.gates ? { gates: wall.gates.map((gate) => ({ ...gate })) } : {}),
      ...(wall.towers ? { towers: wall.towers.map((pt) => [pt[0], pt[1]] as const) } : {}),
    })),
    bridges: rest.bridges.map((bridge) => ({ ...bridge })),
    streets: rest.streets.map((street) => ({
      ...street,
      points: street.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    districts: rest.districts.map((district) => ({ ...district })),
    landmarks: rest.landmarks.map((landmark) => ({ ...landmark })),
  };
}

export function encodeCityBlueprintCompact(bp: CityBlueprintV1): CityBlueprintCompactV1 {
  const scale = DEFAULT_SCALE;
  const roles: string[] = [];
  const styleZones: string[] = [];
  const districts: string[] = [];
  const glbs: string[] = [];

  const roleMap = new Map<string, number>();
  const styleMap = new Map<string, number>();
  const distMap = new Map<string, number>();
  const glbMap = new Map<string, number>();

  const lotsCompact: CityBlueprintLotCompactTuple[] = bp.lots.map((lot, i) => {
    const extra: CityBlueprintLotCompactExtra = {};
    let hasExtra = false;

    if (lot.id !== defaultLotId(i)) {
      extra.id = lot.id;
      hasExtra = true;
    }
    if (lot.name !== undefined) {
      extra.name = lot.name;
      hasExtra = true;
    }
    if (lot.note !== undefined) {
      extra.note = lot.note;
      hasExtra = true;
    }

    const sx = scaleIfExact(lot.x, scale, extra, 'x');
    const sy = scaleIfExact(lot.y, scale, extra, 'y');
    const sw = scaleIfExact(lot.w, scale, extra, 'w');
    const sd = scaleIfExact(lot.d, scale, extra, 'd');
    const srot = scaleIfExact(lot.rot, scale, extra, 'rot');
    if (
      extra.x !== undefined ||
      extra.y !== undefined ||
      extra.w !== undefined ||
      extra.d !== undefined ||
      extra.rot !== undefined
    ) {
      hasExtra = true;
    }

    const roleIdx = internTableValue(roles, roleMap, lot.role);
    const styleIdx = internTableValue(styleZones, styleMap, lot.styleZone);
    const distIdx = internTableValue(districts, distMap, lot.district);
    const glbIdx = internTableValue(glbs, glbMap, lot.glb);

    let roleCode = 0;
    if (roleIdx >= 0) {
      if (roleIdx <= ROLE_MAX_IDX) roleCode = roleIdx + 1;
      else {
        extra.roleIdx = roleIdx;
        hasExtra = true;
      }
    }

    let styleCode = 0;
    if (styleIdx >= 0) {
      if (styleIdx <= STYLE_MAX_IDX) styleCode = styleIdx + 1;
      else {
        extra.styleIdx = styleIdx;
        hasExtra = true;
      }
    }

    let distCode = 0;
    if (distIdx >= 0) {
      if (distIdx <= DIST_MAX_IDX) distCode = distIdx + 1;
      else {
        extra.distIdx = distIdx;
        hasExtra = true;
      }
    }

    let glbCode = 0;
    if (glbIdx >= 0) {
      if (glbIdx <= GLB_MAX_IDX) glbCode = glbIdx + 1;
      else {
        extra.glbIdx = glbIdx;
        hasExtra = true;
      }
    }

    const rawFloors = lot.floors;
    let floorsCode = 0;
    if (Number.isInteger(rawFloors) && rawFloors >= 0 && rawFloors <= FLOORS_MAX) {
      floorsCode = rawFloors;
    } else {
      extra.floors = rawFloors;
      hasExtra = true;
    }

    let packed =
      roleCode |
      (styleCode << STYLE_SHIFT) |
      (distCode << DIST_SHIFT) |
      (glbCode << GLB_SHIFT) |
      (floorsCode << FLOORS_SHIFT);
    if (lot.manual === true) packed |= MANUAL_BIT;
    if (lot.gmOnly === true) packed |= GM_ONLY_BIT;

    if (hasExtra) {
      return [sx, sy, sw, sd, srot, packed, extra] as const;
    }
    return [sx, sy, sw, sd, srot, packed] as const;
  });

  const lotTables: CityBlueprintLotTables = {
    roles,
    styleZones,
    districts,
    glbs,
    scale,
  };

  return {
    ...cloneHeaderBase(bp),
    lotTables,
    lotsCompact,
  };
}

export function decodeCityBlueprintCompact(wire: CityBlueprintWireV1): CityBlueprintV1 {
  const base = cloneHeaderBase(wire);

  if (Array.isArray(wire.lots)) {
    return {
      ...base,
      lots: wire.lots.map((lot) => ({ ...lot })),
    };
  }

  const tables = wire.lotTables;
  const scale = tables && typeof tables.scale === 'number' && tables.scale > 0
    ? tables.scale
    : DEFAULT_SCALE;
  const tuples = Array.isArray(wire.lotsCompact) ? wire.lotsCompact : [];

  const lots: CityBlueprintLot[] = tuples.map((tuple, i) => {
    const [sx, sy, sw, sd, srot, packed] = tuple;
    const extra = tuple.length >= 7 ? tuple[6] : undefined;

    const roleCode = packed & 0x07;
    const styleCode = (packed >>> STYLE_SHIFT) & 0x1f;
    const distCode = (packed >>> DIST_SHIFT) & 0x3f;
    const glbCode = (packed >>> GLB_SHIFT) & 0xff;
    const floorsCode = (packed >>> FLOORS_SHIFT) & 0x1f;
    const isManual = (packed & MANUAL_BIT) !== 0;
    const isGmOnly = (packed & GM_ONLY_BIT) !== 0;

    const roleIdx = extra?.roleIdx !== undefined ? extra.roleIdx : roleCode - 1;
    const styleIdx = extra?.styleIdx !== undefined ? extra.styleIdx : styleCode - 1;
    const distIdx = extra?.distIdx !== undefined ? extra.distIdx : distCode - 1;
    const glbIdx = extra?.glbIdx !== undefined ? extra.glbIdx : glbCode - 1;

    const role = roleIdx >= 0 ? (tables.roles[roleIdx] ?? 'residential') : 'residential';
    const district = distIdx >= 0 ? (tables.districts[distIdx] ?? '') : '';
    const styleZone = styleIdx >= 0 ? tables.styleZones[styleIdx] : undefined;
    const glb = glbIdx >= 0 ? tables.glbs[glbIdx] : undefined;

    const lot: CityBlueprintLot = {
      id: extra?.id ?? defaultLotId(i),
      x: extra?.x !== undefined ? extra.x : sx / scale,
      y: extra?.y !== undefined ? extra.y : sy / scale,
      w: extra?.w !== undefined ? extra.w : sw / scale,
      d: extra?.d !== undefined ? extra.d : sd / scale,
      rot: extra?.rot !== undefined ? extra.rot : srot / scale,
      role,
      ...(styleZone !== undefined ? { styleZone } : {}),
      district,
      ...(glb !== undefined ? { glb } : {}),
      floors: extra?.floors !== undefined ? extra.floors : floorsCode,
      ...(isManual ? { manual: true } : {}),
      ...(isGmOnly ? { gmOnly: true } : {}),
      ...(extra?.name !== undefined ? { name: extra.name } : {}),
      ...(extra?.note !== undefined ? { note: extra.note } : {}),
    };

    return lot;
  });

  return {
    ...base,
    lots,
  };
}

export function isCityBlueprintWire(value: unknown): value is CityBlueprintWireV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.schemaVersion !== 'CityBlueprintV1') return false;
  if (typeof candidate.id !== 'string' || typeof candidate.slug !== 'string') return false;
  if (typeof candidate.name !== 'string') return false;
  if (!candidate.bounds || typeof candidate.bounds !== 'object') return false;
  if (!candidate.water || typeof candidate.water !== 'object') return false;
  const hasLots = Array.isArray(candidate.lots);
  const hasCompact = Array.isArray(candidate.lotsCompact) && candidate.lotTables !== undefined;
  return hasLots || hasCompact;
}

export function validateCityBlueprintV1(bp: CityBlueprintV1): string[] {
  const errors: string[] = [];

  if (bp.schemaVersion !== 'CityBlueprintV1') {
    errors.push(`schemaVersion must be 'CityBlueprintV1', got ${String(bp.schemaVersion)}`);
  }
  if (!bp.id || typeof bp.id !== 'string') errors.push('missing or invalid id');
  if (!bp.slug || typeof bp.slug !== 'string') errors.push('missing or invalid slug');
  if (!bp.name || typeof bp.name !== 'string') errors.push('missing or invalid name');

  if (
    !bp.bounds ||
    !Number.isFinite(bp.bounds.width) ||
    bp.bounds.width <= 0 ||
    !Number.isFinite(bp.bounds.height) ||
    bp.bounds.height <= 0
  ) {
    errors.push('bounds.width and bounds.height must be finite positive numbers');
  }

  if (!bp.water || !Array.isArray(bp.water.lakes) || !Array.isArray(bp.water.canals)) {
    errors.push('water.lakes and water.canals must be arrays');
  }

  const requiredArrays: Array<keyof CityBlueprintV1> = [
    'parks',
    'cliffs',
    'plazas',
    'walls',
    'bridges',
    'streets',
    'districts',
    'landmarks',
    'lots',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(bp[key])) {
      errors.push(`${key} must be an array`);
    }
  }

  if (Array.isArray(bp.lots)) {
    for (let i = 0; i < bp.lots.length; i += 1) {
      const lot = bp.lots[i];
      if (!lot || typeof lot !== 'object') {
        errors.push(`lots[${i}] must be an object`);
        continue;
      }
      if (!lot.id || typeof lot.id !== 'string') errors.push(`lots[${i}].id missing`);
      if (
        !Number.isFinite(lot.x) ||
        !Number.isFinite(lot.y) ||
        !Number.isFinite(lot.w) ||
        !Number.isFinite(lot.d) ||
        !Number.isFinite(lot.rot) ||
        !Number.isFinite(lot.floors)
      ) {
        errors.push(`lots[${i}] has non-finite numeric geometry or floors`);
      }
    }
  }

  if (Array.isArray(bp.landmarks)) {
    for (let i = 0; i < bp.landmarks.length; i += 1) {
      const lm = bp.landmarks[i];
      if (!lm || typeof lm !== 'object') {
        errors.push(`landmarks[${i}] must be an object`);
        continue;
      }
      if (!lm.id || typeof lm.id !== 'string') errors.push(`landmarks[${i}].id missing`);
      if (
        !Number.isFinite(lm.pin) ||
        !Number.isFinite(lm.x) ||
        !Number.isFinite(lm.y) ||
        !Number.isFinite(lm.w) ||
        !Number.isFinite(lm.d) ||
        !Number.isFinite(lm.rot)
      ) {
        errors.push(`landmarks[${i}] has non-finite numeric geometry or pin`);
      }
      if (typeof lm.gmOnly !== 'boolean') {
        errors.push(`landmarks[${i}].gmOnly must be a boolean`);
      }
    }
  }

  return errors;
}
