/**
 * atlas-street-props — Placeable street props (lantern, fountain, bench, market_stall,
 * roadside_tree, hedge), single dry placement & along-road verge placement (#1500 / #1485 Slice 2).
 * Location: src/domains/world/atlas/atlas-street-props.ts
 *
 * Pure domain — zero React, Three.js, DOM, or HTTP imports.
 */
import type { UnifiedCanvasDoc, UnifiedCanvasObject, UnifiedCanvasStampType, UnifiedCanvasStroke } from './unified-canvas-doc';

export type AtlasStreetPropKind =
  | 'lantern'
  | 'fountain'
  | 'bench'
  | 'market_stall'
  | 'roadside_tree'
  | 'hedge';

export const ATLAS_STREET_PROP_KINDS: readonly AtlasStreetPropKind[] = [
  'lantern',
  'fountain',
  'bench',
  'market_stall',
  'roadside_tree',
  'hedge',
];

const PROP_KIND_SET: ReadonlySet<string> = new Set(ATLAS_STREET_PROP_KINDS);

export const ATLAS_STREET_PROP_SPECS: Readonly<Record<AtlasStreetPropKind, {
  readonly kind: AtlasStreetPropKind;
  readonly stampFallback: UnifiedCanvasStampType;
  readonly defaultSize: number;
  readonly defaultSpacingWu: number;
  readonly vergeOffsetWu: number;
}>> = {
  lantern: { kind: 'lantern', stampFallback: 'lampe', defaultSize: 1.4, defaultSpacingWu: 18, vergeOffsetWu: 1.4 },
  fountain: { kind: 'fountain', stampFallback: 'fels', defaultSize: 3.4, defaultSpacingWu: 48, vergeOffsetWu: 3.2 },
  bench: { kind: 'bench', stampFallback: 'stuhl', defaultSize: 2.0, defaultSpacingWu: 22, vergeOffsetWu: 1.8 },
  market_stall: { kind: 'market_stall', stampFallback: 'tisch', defaultSize: 3.6, defaultSpacingWu: 26, vergeOffsetWu: 2.6 },
  roadside_tree: { kind: 'roadside_tree', stampFallback: 'baum', defaultSize: 3.2, defaultSpacingWu: 20, vergeOffsetWu: 2.8 },
  hedge: { kind: 'hedge', stampFallback: 'baum', defaultSize: 2.2, defaultSpacingWu: 12, vergeOffsetWu: 1.7 },
};

export type AtlasPlannedStreetProp = {
  readonly kind: AtlasStreetPropKind;
  readonly x: number;
  readonly z: number;
  readonly angleDeg: number;
  readonly size: number;
  readonly valid: boolean;
  readonly rejectReason?: 'water' | 'road' | 'bridge' | 'invalid';
};

export function isValidAtlasStreetPropKind(raw: unknown): raw is AtlasStreetPropKind {
  return typeof raw === 'string' && PROP_KIND_SET.has(raw);
}

const isFin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (v: number): number => { const n = Math.round(v * 100) / 100; return n === 0 ? 0 : n; };

function normalizeDeg(deg: number): number {
  const wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  return r2(wrapped);
}

function safeHalfW(w: number): number {
  return isFin(w) ? Math.max(1.2, w * 0.5) : 4.0;
}

function pointToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const len = Math.sqrt(len2) || 1;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz, tx: dx / len, tz: dz / len };
}

function isOnAnyBridge(px: number, pz: number, strokes: readonly UnifiedCanvasStroke[]): boolean {
  for (const s of strokes) {
    const hw = safeHalfW(s.width);
    for (const bs of s.roadMeta?.bridgeSpans ?? []) {
      const dx = bs.endX - bs.startX;
      const dz = bs.endZ - bs.startZ;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - bs.startX) * dx + (pz - bs.startZ) * dz) / len2)) : 0.5;
      const cx = bs.startX + dx * t;
      const cz = bs.startZ + dz * t;
      if (Math.hypot(px - cx, pz - cz) <= hw + 2.2) return true;
    }
  }
  return false;
}

function isInsideAnyRoad(
  px: number,
  pz: number,
  strokes: readonly UnifiedCanvasStroke[],
  margin = 0.2,
  skipStrokeId?: string,
  skipSegIndex?: number,
): boolean {
  for (const s of strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    const hw = safeHalfW(s.width) + margin;
    for (let i = 1; i < s.points.length; i += 1) {
      if (skipStrokeId && s.id === skipStrokeId && skipSegIndex !== undefined && Math.abs(i - skipSegIndex) <= 1) {
        continue;
      }
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
      if (pointToSeg(px, pz, a[0], a[1], b[0], b[1]).dist < hw) return true;
    }
  }
  return false;
}

/** Plan a single dry street prop; snaps parallel to the nearest road verge when within `snapRadiusWu`. */
export function planStreetPropPlacement(input: {
  readonly kind: AtlasStreetPropKind;
  readonly x: number;
  readonly z: number;
  readonly strokes: readonly UnifiedCanvasStroke[];
  readonly sampleY?: (wx: number, wz: number) => number;
  readonly waterLevel?: number;
  readonly snapRadiusWu?: number;
}): AtlasPlannedStreetProp {
  const spec = ATLAS_STREET_PROP_SPECS[input.kind];
  if (!isFin(input.x) || !isFin(input.z)) {
    return { kind: input.kind, x: 0, z: 0, angleDeg: 0, size: spec.defaultSize, valid: false, rejectReason: 'invalid' };
  }
  const wl = isFin(input.waterLevel) ? input.waterLevel : 0;
  const sampleY = input.sampleY ?? (() => wl + 2);
  const snapR = isFin(input.snapRadiusWu) ? Math.max(0, input.snapRadiusWu) : 16;

  let tx = input.x;
  let tz = input.z;
  let angleDeg = 0;
  let bestDist = snapR;
  let snappedStroke: UnifiedCanvasStroke | null = null;
  let bestSide = 1;
  let bestInfo: { cx: number; cz: number; tx: number; tz: number } | null = null;

  for (const s of input.strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    for (let i = 1; i < s.points.length; i += 1) {
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
      const hit = pointToSeg(input.x, input.z, a[0], a[1], b[0], b[1]);
      if (hit.dist < bestDist) {
        bestDist = hit.dist;
        snappedStroke = s;
        bestInfo = hit;
        const nx = -hit.tz;
        const nz = hit.tx;
        bestSide = (input.x - hit.cx) * nx + (input.z - hit.cz) * nz >= 0 ? 1 : -1;
      }
    }
  }

  if (snappedStroke && bestInfo) {
    const nx = -bestInfo.tz;
    const nz = bestInfo.tx;
    const off = safeHalfW(snappedStroke.width) + spec.vergeOffsetWu;
    tx = bestInfo.cx + nx * bestSide * off;
    tz = bestInfo.cz + nz * bestSide * off;
    // Align local +X (bench length / stall width) parallel with road tangent `(tx, tz)`.
    angleDeg = normalizeDeg((Math.atan2(-bestInfo.tz, bestInfo.tx) * 180) / Math.PI);
  }

  const y = sampleY(tx, tz);
  let rejectReason: AtlasPlannedStreetProp['rejectReason'];
  if (!isFin(y) || y < wl + 0.14) rejectReason = 'water';
  else if (isOnAnyBridge(tx, tz, input.strokes)) rejectReason = 'bridge';
  else if (isInsideAnyRoad(tx, tz, input.strokes, 0.1)) rejectReason = 'road';

  return {
    kind: input.kind,
    x: r2(tx),
    z: r2(tz),
    angleDeg,
    size: spec.defaultSize,
    valid: rejectReason === undefined,
    ...(rejectReason ? { rejectReason } : {}),
  };
}

/** Plan evenly spaced props along one or both dry verges of a spline road, skipping water/bridges/intersections. */
export function planStreetPropLineAlongRoad(input: {
  readonly kind: AtlasStreetPropKind;
  readonly stroke: UnifiedCanvasStroke;
  readonly allStrokes: readonly UnifiedCanvasStroke[];
  readonly side?: 'left' | 'right' | 'both';
  readonly spacingWu?: number;
  readonly sampleY?: (wx: number, wz: number) => number;
  readonly waterLevel?: number;
  readonly maxProps?: number;
}): readonly AtlasPlannedStreetProp[] {
  const pts = input.stroke.points;
  if (!input.stroke.roadMeta || pts.length < 2) return [];
  const spec = ATLAS_STREET_PROP_SPECS[input.kind];
  const wl = isFin(input.waterLevel) ? input.waterLevel : 0;
  const sampleY = input.sampleY ?? (() => wl + 2);
  const rawSpacing = isFin(input.spacingWu) ? input.spacingWu : spec.defaultSpacingWu;
  const spacing = Math.max(6, rawSpacing);
  const rawMax = isFin(input.maxProps) ? input.maxProps : 48;
  const maxProps = Math.min(80, Math.max(1, Math.round(rawMax)));
  const sides = input.side === 'left' ? [-1] : input.side === 'right' ? [1] : [-1, 1];
  const off = safeHalfW(input.stroke.width) + spec.vergeOffsetWu;
  const out: AtlasPlannedStreetProp[] = [];
  let acc = spacing * 0.5;

  for (let i = 1; i < pts.length && out.length < maxProps; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (!isFin(a[0]) || !isFin(a[1]) || !isFin(b[0]) || !isFin(b[1])) continue;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.5) continue;
    const tx = (b[0] - a[0]) / segLen;
    const tz = (b[1] - a[1]) / segLen;
    const nx = -tz;
    const nz = tx;
    const angleDeg = normalizeDeg((Math.atan2(-tz, tx) * 180) / Math.PI);
    for (let d = acc; d <= segLen && out.length < maxProps; d += spacing) {
      const cx = a[0] + tx * d;
      const cz = a[1] + tz * d;
      for (const side of sides) {
        if (out.length >= maxProps) break;
        const px = cx + nx * side * off;
        const pz = cz + nz * side * off;
        const y = sampleY(px, pz);
        if (!isFin(y) || y < wl + 0.14) continue;
        if (isOnAnyBridge(px, pz, input.allStrokes) || isOnAnyBridge(cx, cz, input.allStrokes)) continue;
        if (isInsideAnyRoad(px, pz, input.allStrokes, 0.35, input.stroke.id, i)) continue;
        out.push({
          kind: input.kind,
          x: r2(px),
          z: r2(pz),
          angleDeg: side === 1 ? angleDeg : normalizeDeg(angleDeg + 180),
          size: spec.defaultSize,
          valid: true,
        });
      }
    }
    acc = (spacing - ((segLen - acc) % spacing)) % spacing;
  }
  return out;
}

/** Commit valid planned street props as undoable `UnifiedCanvasObject` entries with unique IDs. */
export function commitStreetProps(
  doc: UnifiedCanvasDoc,
  props: readonly AtlasPlannedStreetProp[],
  opts?: { readonly idPrefix?: string; readonly secret?: boolean; readonly floorLevel?: number },
): UnifiedCanvasDoc {
  const valid = props.filter((p) => p.valid);
  if (valid.length === 0) return doc;
  const prefix = opts?.idPrefix ?? 'prop';
  const fl = isFin(opts?.floorLevel) ? Math.max(-5, Math.min(10, Math.round(opts.floorLevel))) : 0;
  const usedIds = new Set(doc.objects.map((o) => o.id));
  const added: UnifiedCanvasObject[] = valid.map((p, i) => {
    let seq = i;
    let id = `${prefix}-${p.kind}-${seq}`;
    while (usedIds.has(id)) { seq += 1; id = `${prefix}-${p.kind}-${seq}`; }
    usedIds.add(id);
    return {
      id,
      type: ATLAS_STREET_PROP_SPECS[p.kind].stampFallback,
      x: p.x,
      y: p.z,
      size: p.size,
      angle: p.angleDeg,
      streetPropKind: p.kind,
      ...(fl !== 0 ? { floorLevel: fl } : {}),
      ...(opts?.secret === true ? { secret: true } : {}),
    };
  });
  return { ...doc, objects: [...doc.objects, ...added], demoSeed: false };
}
