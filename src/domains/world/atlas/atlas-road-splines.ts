/**
 * atlas-road-splines — Pure domain model for editable spline roads (#1500 / #1485).
 * Location: src/domains/world/atlas/atlas-road-splines.ts
 *
 * Citystate-Metropolis principle: "The road determines everything."
 * - Centripetal Catmull-Rom curve sampling & sharp-corner beveling (zero overshoot / spikes)
 * - 90° orthogonal snap + endpoint / interior T-junction auto-connect + guide lines
 * - Strict #1516 water-bridge rule: bridges emit ONLY over water with 2 dry abutments
 * - Live ghost preview (length, cost hint, bridge count, sharp-corner warning)
 * - Immutable commit / control-point drag / demolish-with-terrain-smoothing reducers
 *
 * Zero React, zero Three.js, zero HTTP, zero `any`.
 */
import { clampAtlasHeight, heightfieldIndex, type AtlasHeightfield } from './atlas-heightfield';
import type { UnifiedCanvasDoc, UnifiedCanvasStroke } from './unified-canvas-doc';

export type AtlasRoadKind = 'alley' | 'street' | 'avenue';
export type AtlasRoadVergeKind = 'none' | 'cobble' | 'green' | 'alley_trees';
export type AtlasRoadCurveMode = 'straight' | 'curve';
export type AtlasRoadSnapKind = 'junction' | 'endpoint' | 'ortho' | 'free';

export type AtlasRoadPreset = {
  readonly kind: AtlasRoadKind;
  readonly widthM: number;
  readonly widthWu: number;
  readonly costPerM: number;
  readonly defaultVerge: AtlasRoadVergeKind;
};

export const ATLAS_ROAD_PRESETS: Readonly<Record<AtlasRoadKind, AtlasRoadPreset>> = {
  alley: { kind: 'alley', widthM: 3, widthWu: 3, costPerM: 1, defaultVerge: 'cobble' },
  street: { kind: 'street', widthM: 8, widthWu: 8, costPerM: 2, defaultVerge: 'cobble' },
  avenue: { kind: 'avenue', widthM: 14, widthWu: 14, costPerM: 4, defaultVerge: 'alley_trees' },
};

export const ATLAS_ROAD_KINDS: readonly AtlasRoadKind[] = ['alley', 'street', 'avenue'];
export const ATLAS_ROAD_VERGE_KINDS: readonly AtlasRoadVergeKind[] = ['none', 'cobble', 'green', 'alley_trees'];

const MAX_CONTROL_POINTS = 128;
const MAX_BRIDGE_SPANS = 24;
const MAX_BACKUP_CELLS = 2048;
const MAX_COORD_ABS = 50000;
const WATER_WET_BELOW = 0.02;
const DRY_ABUTMENT_MIN = 0.10;
const ORTHO_SNAP_DEG = 9;
const ACUTE_SPIKE_DEG = 30;
const STRAIGHT_BEVEL_DEG = 65;

export type AtlasRoadGuideLine = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly kind: 'ortho' | 'tangent' | 'junction';
};

export type AtlasRoadBridgeSpan = {
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
  readonly midX: number;
  readonly midZ: number;
  readonly rotRad: number;
  readonly spanWu: number;
  readonly deckY: number;
};

export type AtlasRoadTerrainBackupCell = readonly [number, number];

export type AtlasRoadSplineMeta = {
  readonly kind: AtlasRoadKind;
  readonly curveMode: AtlasRoadCurveMode;
  readonly verge: AtlasRoadVergeKind;
  readonly controlPoints: readonly (readonly [number, number])[];
  readonly bridgeSpans?: readonly AtlasRoadBridgeSpan[];
  readonly terrainBackup?: readonly AtlasRoadTerrainBackupCell[];
};

export type AtlasRoadSnapResult = {
  readonly snapped: readonly [number, number];
  readonly snapKind: AtlasRoadSnapKind;
  readonly guideLines: readonly AtlasRoadGuideLine[];
  readonly targetStrokeId: string | null;
  readonly hasSharpCornerWarning: boolean;
  readonly leadInPoint: readonly [number, number] | null;
};

export type AtlasRoadPreviewResult = {
  readonly snappedCursor: readonly [number, number];
  readonly snapKind: AtlasRoadSnapKind;
  readonly guideLines: readonly AtlasRoadGuideLine[];
  readonly previewPoints: readonly (readonly [number, number])[];
  readonly effectiveControlPoints: readonly (readonly [number, number])[];
  readonly lengthM: number;
  readonly estimatedCost: number;
  readonly bridgeSpans: readonly AtlasRoadBridgeSpan[];
  readonly hasSharpCornerWarning: boolean;
  readonly canCommit: boolean;
};

const ROAD_KIND_SET: ReadonlySet<string> = new Set(ATLAS_ROAD_KINDS);
const VERGE_SET: ReadonlySet<string> = new Set(ATLAS_ROAD_VERGE_KINDS);

function isFin(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function normalizeAngleDiffDeg(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

function dist2d(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function isBoundedCoord(v: unknown): v is number {
  return isFin(v) && Math.abs(v) <= MAX_COORD_ABS;
}

function parseBridgeSpan(raw: unknown): AtlasRoadBridgeSpan | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (
    !isBoundedCoord(r.startX) || !isBoundedCoord(r.startZ) || !isBoundedCoord(r.endX) || !isBoundedCoord(r.endZ) ||
    !isBoundedCoord(r.midX) || !isBoundedCoord(r.midZ) || !isFin(r.rotRad) || !isFin(r.spanWu) || !isFin(r.deckY)
  ) return null;
  if (r.spanWu <= 0 || r.spanWu > MAX_COORD_ABS || Math.abs(r.deckY) > 500) return null;
  return {
    startX: round2(r.startX), startZ: round2(r.startZ),
    endX: round2(r.endX), endZ: round2(r.endZ),
    midX: round2(r.midX), midZ: round2(r.midZ),
    rotRad: round3(r.rotRad), spanWu: round2(r.spanWu), deckY: round3(r.deckY),
  };
}

export function parseAtlasRoadSplineMeta(raw: unknown): AtlasRoadSplineMeta | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== 'string' || !ROAD_KIND_SET.has(r.kind)) return null;
  if (r.curveMode !== 'straight' && r.curveMode !== 'curve') return null;
  const curveMode: AtlasRoadCurveMode = r.curveMode;
  if (typeof r.verge !== 'string' || !VERGE_SET.has(r.verge)) return null;
  if (!Array.isArray(r.controlPoints) || r.controlPoints.length < 2 || r.controlPoints.length > MAX_CONTROL_POINTS) return null;
  const controlPoints: Array<readonly [number, number]> = [];
  for (const pt of r.controlPoints) {
    if (!Array.isArray(pt) || pt.length < 2 || !isBoundedCoord(pt[0]) || !isBoundedCoord(pt[1])) return null;
    controlPoints.push([round2(pt[0]), round2(pt[1])]);
  }
  let bridgeSpans: AtlasRoadBridgeSpan[] | undefined;
  if (r.bridgeSpans !== undefined) {
    if (!Array.isArray(r.bridgeSpans) || r.bridgeSpans.length > MAX_BRIDGE_SPANS) return null;
    bridgeSpans = [];
    for (const bs of r.bridgeSpans) {
      const parsed = parseBridgeSpan(bs);
      if (!parsed) return null;
      bridgeSpans.push(parsed);
    }
  }
  let terrainBackup: AtlasRoadTerrainBackupCell[] | undefined;
  if (r.terrainBackup !== undefined) {
    if (!Array.isArray(r.terrainBackup) || r.terrainBackup.length > MAX_BACKUP_CELLS) return null;
    terrainBackup = [];
    const seenIdx = new Set<number>();
    for (const cell of r.terrainBackup) {
      if (!Array.isArray(cell) || cell.length < 2 || !isFin(cell[0]) || !isFin(cell[1])) return null;
      if (!Number.isInteger(cell[0]) || cell[0] < 0 || cell[0] >= 128 * 128) return null;
      if (seenIdx.has(cell[0])) continue;
      seenIdx.add(cell[0]);
      terrainBackup.push([cell[0], round3(clampAtlasHeight(cell[1]))]);
    }
  }
  return {
    kind: r.kind as AtlasRoadKind,
    curveMode,
    verge: r.verge as AtlasRoadVergeKind,
    controlPoints,
    ...(bridgeSpans && bridgeSpans.length > 0 ? { bridgeSpans } : {}),
    ...(terrainBackup && terrainBackup.length > 0 ? { terrainBackup } : {}),
  };
}

export function serializeAtlasRoadSplineMeta(meta: AtlasRoadSplineMeta): AtlasRoadSplineMeta {
  return {
    kind: meta.kind,
    curveMode: meta.curveMode,
    verge: meta.verge,
    controlPoints: meta.controlPoints.slice(0, MAX_CONTROL_POINTS).filter(([x, y]) => isFin(x) && isFin(y)).map(([x, y]) => [round2(x), round2(y)] as const),
    ...(meta.bridgeSpans && meta.bridgeSpans.length > 0
      ? { bridgeSpans: meta.bridgeSpans.slice(0, MAX_BRIDGE_SPANS).filter((b) => isFin(b.spanWu) && b.spanWu > 0 && isFin(b.deckY)).map((b) => ({
          startX: round2(b.startX), startZ: round2(b.startZ),
          endX: round2(b.endX), endZ: round2(b.endZ),
          midX: round2(b.midX), midZ: round2(b.midZ),
          rotRad: round3(b.rotRad), spanWu: round2(b.spanWu), deckY: round3(b.deckY),
        })) }
      : {}),
    ...(meta.terrainBackup && meta.terrainBackup.length > 0
      ? { terrainBackup: meta.terrainBackup.slice(0, MAX_BACKUP_CELLS).filter(([i, h]) => Number.isInteger(i) && i >= 0 && isFin(h)).map(([i, h]) => [i, round3(clampAtlasHeight(h))] as const) }
      : {}),
  };
}

export function computePolylineLength(points: readonly (readonly [number, number])[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i += 1) {
    len += dist2d(points[i - 1]![0], points[i - 1]![1], points[i]![0], points[i]![1]);
  }
  return len;
}

function catmullRomCentripetal(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  tNorm: number,
): readonly [number, number] {
  const dt = (a: readonly [number, number], b: readonly [number, number]): number =>
    Math.max(1e-3, Math.sqrt(dist2d(a[0], a[1], b[0], b[1])));
  const t0 = 0;
  const t1 = t0 + dt(p0, p1);
  const t2 = t1 + dt(p1, p2);
  const t3 = t2 + dt(p2, p3);
  const t = t1 + (t2 - t1) * tNorm;
  const lerp = (a: readonly [number, number], b: readonly [number, number], u: number): [number, number] => [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
  ];
  const a1 = lerp(p0, p1, (t - t0) / (t1 - t0));
  const a2 = lerp(p1, p2, (t - t1) / (t2 - t1));
  const a3 = lerp(p2, p3, (t - t2) / (t3 - t2));
  const b1 = lerp(a1, a2, (t - t0) / (t2 - t0));
  const b2 = lerp(a2, a3, (t - t1) / (t3 - t1));
  const c = lerp(b1, b2, (t - t1) / (t2 - t1));
  return [round2(c[0]), round2(c[1])];
}

function dedupeConsecutive(pts: readonly (readonly [number, number])[]): Array<readonly [number, number]> {
  const out: Array<readonly [number, number]> = [];
  for (const p of pts) {
    if (!isFin(p[0]) || !isFin(p[1])) continue;
    if (out.length === 0 || dist2d(out[out.length - 1]![0], out[out.length - 1]![1], p[0], p[1]) > 0.08) {
      out.push([round2(p[0]), round2(p[1])]);
    }
  }
  return out;
}

/** Sample straight (with sharp-corner bevel) or centripetal Catmull-Rom road spline. */
export function sampleAtlasRoadSpline(
  controlPoints: readonly (readonly [number, number])[],
  curveMode: AtlasRoadCurveMode,
  stepWu = 1.4,
): readonly (readonly [number, number])[] {
  const clean = dedupeConsecutive(controlPoints);
  if (clean.length <= 1) return clean;
  const safeStep = isFin(stepWu) ? Math.max(0.5, Math.min(20, stepWu)) : 1.4;

  if (clean.length === 2 || curveMode === 'straight') {
    // Bevel sharp interior corners (< 65°) to prevent miter needle spikes.
    const poly: Array<readonly [number, number]> = [clean[0]!];
    for (let i = 1; i < clean.length - 1; i += 1) {
      const a = clean[i - 1]!;
      const b = clean[i]!;
      const c = clean[i + 1]!;
      const l1 = dist2d(a[0], a[1], b[0], b[1]);
      const l2 = dist2d(b[0], b[1], c[0], c[1]);
      if (l1 > 0.5 && l2 > 0.5) {
        const dot = Math.max(-1, Math.min(1, ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (l1 * l2)));
        const angleDeg = (Math.acos(dot) * 180) / Math.PI;
        if (angleDeg < STRAIGHT_BEVEL_DEG) {
          const cut = Math.min(l1 * 0.28, l2 * 0.28, Math.max(3, safeStep * 2.2));
          poly.push([round2(b[0] + ((a[0] - b[0]) / l1) * cut), round2(b[1] + ((a[1] - b[1]) / l1) * cut)]);
          poly.push([round2(b[0] + ((c[0] - b[0]) / l2) * cut), round2(b[1] + ((c[1] - b[1]) / l2) * cut)]);
          continue;
        }
      }
      poly.push(b);
    }
    poly.push(clean[clean.length - 1]!);
    const out: Array<readonly [number, number]> = [poly[0]!];
    for (let i = 1; i < poly.length; i += 1) {
      const a = poly[i - 1]!;
      const b = poly[i]!;
      const len = dist2d(a[0], a[1], b[0], b[1]);
      const segs = Math.max(1, Math.min(256, Math.ceil(len / safeStep)));
      for (let s = 1; s <= segs; s += 1) {
        const u = s / segs;
        out.push([round2(a[0] + (b[0] - a[0]) * u), round2(a[1] + (b[1] - a[1]) * u)]);
      }
    }
    return dedupeConsecutive(out);
  }

  const out: Array<readonly [number, number]> = [clean[0]!];
  for (let i = 0; i < clean.length - 1; i += 1) {
    const p1 = clean[i]!;
    const p2 = clean[i + 1]!;
    const p0: readonly [number, number] = i === 0 ? [p1[0] * 2 - p2[0], p1[1] * 2 - p2[1]] : clean[i - 1]!;
    const p3: readonly [number, number] = i === clean.length - 2 ? [p2[0] * 2 - p1[0], p2[1] * 2 - p1[1]] : clean[i + 2]!;
    const segLen = dist2d(p1[0], p1[1], p2[0], p2[1]);
    const steps = Math.max(4, Math.min(128, Math.ceil(segLen / safeStep)));
    for (let s = 1; s <= steps; s += 1) {
      out.push(catmullRomCentripetal(p0, p1, p2, p3, s / steps));
    }
  }
  return dedupeConsecutive(out);
}

/** Auto-connect endpoints/T-junctions, apply 90° ortho snap, emit guides & anti-spike lead-in. */
export function computeAtlasRoadSnap(
  cursor: readonly [number, number],
  draftPoints: readonly (readonly [number, number])[],
  existingStrokes: readonly UnifiedCanvasStroke[],
  opts: {
    readonly snapRadiusWu?: number;
    readonly orthoSnapEnabled?: boolean;
    readonly junctionSnapEnabled?: boolean;
    readonly ignoreStrokeId?: string;
    readonly floorLevel?: number;
  } = {},
): AtlasRoadSnapResult {
  const rawR = opts.snapRadiusWu ?? 6;
  const snapR = isFin(rawR) ? Math.max(1, Math.min(60, rawR)) : 6;
  const orthoOn = opts.orthoSnapEnabled ?? true;
  const junctionOn = opts.junctionSnapEnabled ?? true;
  const targetFloor = isFin(opts.floorLevel) ? Math.round(opts.floorLevel) : 0;
  const guides: AtlasRoadGuideLine[] = [];

  if (junctionOn) {
    let bestEp: { pt: readonly [number, number]; d: number; strokeId: string; tx: number; ty: number } | null = null;
    let bestSeg: { pt: readonly [number, number]; d: number; strokeId: string; tx: number; ty: number } | null = null;
    for (const s of existingStrokes) {
      if (s.id === opts.ignoreStrokeId || s.material === 'wasser' || s.points.length < 2) continue;
      if (s.material !== 'pflaster' && !s.roadMeta) continue;
      if ((isFin(s.floorLevel) ? Math.round(s.floorLevel) : 0) !== targetFloor) continue;
      const effR = Math.max(snapR, s.width * 0.55);
      for (const endIdx of [0, s.points.length - 1]) {
        const ep = s.points[endIdx]!;
        const nbr = s.points[endIdx === 0 ? 1 : s.points.length - 2]!;
        const d = dist2d(cursor[0], cursor[1], ep[0], ep[1]);
        const l = dist2d(ep[0], ep[1], nbr[0], nbr[1]);
        if (d <= effR && l > 1e-3 && (!bestEp || d < bestEp.d)) {
          bestEp = { pt: [round2(ep[0]), round2(ep[1])], d, strokeId: s.id, tx: (nbr[0] - ep[0]) / l, ty: (nbr[1] - ep[1]) / l };
        }
      }
      for (let i = 1; i < s.points.length; i += 1) {
        const a = s.points[i - 1]!;
        const b = s.points[i]!;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((cursor[0] - a[0]) * dx + (cursor[1] - a[1]) * dy) / lenSq));
        const px = a[0] + dx * t;
        const py = a[1] + dy * t;
        const d = dist2d(cursor[0], cursor[1], px, py);
        if (d <= effR && (!bestSeg || d < bestSeg.d)) {
          const l = Math.sqrt(lenSq);
          bestSeg = { pt: [round2(px), round2(py)], d, strokeId: s.id, tx: dx / l, ty: dy / l };
        }
      }
    }
    const useEndpoint = bestEp && (!bestSeg || bestEp.d <= bestSeg.d + 1.5);
    const chosen = useEndpoint ? bestEp : bestSeg;
    if (chosen) {
      const snapKind: AtlasRoadSnapKind = useEndpoint ? 'endpoint' : 'junction';
      guides.push({ x1: chosen.pt[0] - chosen.tx * 12, y1: chosen.pt[1] - chosen.ty * 12, x2: chosen.pt[0] + chosen.tx * 12, y2: chosen.pt[1] + chosen.ty * 12, kind: 'junction' });
      let hasSharpCornerWarning = false;
      let leadInPoint: readonly [number, number] | null = null;
      const prev = draftPoints[draftPoints.length - 1];
      if (prev) {
        const l = dist2d(prev[0], prev[1], chosen.pt[0], chosen.pt[1]);
        if (l > 0.5) {
          const ax = (prev[0] - chosen.pt[0]) / l;
          const ay = (prev[1] - chosen.pt[1]) / l;
          // Endpoints: preserve sign so collinear 180° continuation is smooth (not a hairpin foldback).
          const rawDot = ax * chosen.tx + ay * chosen.ty;
          const dot = useEndpoint ? Math.max(-1, Math.min(1, rawDot)) : Math.max(0, Math.min(1, Math.abs(rawDot)));
          const angleDeg = (Math.acos(dot) * 180) / Math.PI;
          if (angleDeg < ACUTE_SPIKE_DEG) {
            hasSharpCornerWarning = true;
            const nx = -chosen.ty;
            const ny = chosen.tx;
            const side = ax * nx + ay * ny >= 0 ? 1 : -1;
            const offset = Math.min(6, l * 0.45);
            leadInPoint = [round2(chosen.pt[0] + nx * side * offset), round2(chosen.pt[1] + ny * side * offset)];
          }
        }
      }
      return { snapped: chosen.pt, snapKind, guideLines: guides, targetStrokeId: chosen.strokeId, hasSharpCornerWarning, leadInPoint };
    }
  }

  if (orthoOn && draftPoints.length >= 1) {
    const anchor = draftPoints[draftPoints.length - 1]!;
    const dx = cursor[0] - anchor[0];
    const dy = cursor[1] - anchor[1];
    const len = Math.hypot(dx, dy);
    if (len >= 0.5) {
      const refAngleDeg = draftPoints.length >= 2
        ? (Math.atan2(anchor[1] - draftPoints[draftPoints.length - 2]![1], anchor[0] - draftPoints[draftPoints.length - 2]![0]) * 180) / Math.PI
        : 0;
      const curAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      for (const offset of [0, 90, 180, -90]) {
        const targetDeg = refAngleDeg + offset;
        if (normalizeAngleDiffDeg(curAngleDeg, targetDeg) <= ORTHO_SNAP_DEG) {
          const rad = (targetDeg * Math.PI) / 180;
          const sx = round2(anchor[0] + Math.cos(rad) * len);
          const sy = round2(anchor[1] + Math.sin(rad) * len);
          guides.push({
            x1: round2(anchor[0] - Math.cos(rad) * Math.max(8, len * 0.25)),
            y1: round2(anchor[1] - Math.sin(rad) * Math.max(8, len * 0.25)),
            x2: round2(anchor[0] + Math.cos(rad) * (len + 10)),
            y2: round2(anchor[1] + Math.sin(rad) * (len + 10)),
            kind: offset === 0 || Math.abs(offset) === 180 ? 'tangent' : 'ortho',
          });
          return { snapped: [sx, sy], snapKind: 'ortho', guideLines: guides, targetStrokeId: null, hasSharpCornerWarning: false, leadInPoint: null };
        }
      }
    }
  }

  return { snapped: [round2(cursor[0]), round2(cursor[1])], snapKind: 'free', guideLines: guides, targetStrokeId: null, hasSharpCornerWarning: false, leadInPoint: null };
}

/**
 * Strict #1516 water-bridge detection: emits a bridge span ONLY where road samples
 * cross water (`<= waterLevel + 0.06`) AND BOTH abutments rest on dry banks (`> waterLevel + 0.10`).
 * Completely dry roads ALWAYS return `[]`.
 */
export function detectAtlasRoadWaterBridges(
  sampledPoints: readonly (readonly [number, number])[],
  _widthWu: number,
  sampleY: (wx: number, wz: number) => number,
  waterLevel = 0,
): readonly AtlasRoadBridgeSpan[] {
  if (sampledPoints.length < 3) return [];
  const out: AtlasRoadBridgeSpan[] = [];
  let inWet = false;
  let wetStartIdx = -1;

  const isDry = (y: number): boolean => Number.isFinite(y) && y > waterLevel + DRY_ABUTMENT_MIN;
  const isWet = (y: number): boolean => Number.isFinite(y) && y < waterLevel - WATER_WET_BELOW;
  const maxBankSearch = 40;

  for (let i = 0; i < sampledPoints.length; i += 1) {
    const p = sampledPoints[i]!;
    const y = sampleY(p[0], p[1]);
    if (isWet(y) && !inWet) {
      inWet = true;
      wetStartIdx = i;
    } else if (!isWet(y) && inWet) {
      inWet = false;
      const wetEndIdx = i - 1;
      // Search outward past gentle shoreline transition samples (`waterLevel - 0.02 .. waterLevel + 0.10`).
      let entryIdx = -1;
      for (let j = wetStartIdx - 1; j >= 0 && wetStartIdx - j <= maxBankSearch; j -= 1) {
        const jp = sampledPoints[j]!;
        const jy = sampleY(jp[0], jp[1]);
        if (isWet(jy)) break;
        if (isDry(jy)) { entryIdx = j; break; }
      }
      let exitIdx = -1;
      for (let j = wetEndIdx + 1; j < sampledPoints.length && j - wetEndIdx <= maxBankSearch; j += 1) {
        const jp = sampledPoints[j]!;
        const jy = sampleY(jp[0], jp[1]);
        if (isWet(jy)) break;
        if (isDry(jy)) { exitIdx = j; break; }
      }
      if (entryIdx >= 0 && exitIdx >= 0) {
        const entryPt = sampledPoints[entryIdx]!;
        const exitPt = sampledPoints[exitIdx]!;
        const ey = sampleY(entryPt[0], entryPt[1]);
        const xy = sampleY(exitPt[0], exitPt[1]);
        const spanWu = dist2d(entryPt[0], entryPt[1], exitPt[0], exitPt[1]);
        if (spanWu >= 1.2 && out.length < MAX_BRIDGE_SPANS) {
          out.push({
            startX: round2(entryPt[0]), startZ: round2(entryPt[1]),
            endX: round2(exitPt[0]), endZ: round2(exitPt[1]),
            midX: round2((entryPt[0] + exitPt[0]) * 0.5),
            midZ: round2((entryPt[1] + exitPt[1]) * 0.5),
            rotRad: round3(Math.atan2(exitPt[1] - entryPt[1], exitPt[0] - entryPt[0])),
            spanWu: round2(spanWu),
            deckY: round3(Math.max(waterLevel + 0.35, (ey + xy) * 0.5 + 0.08)),
          });
        }
      }
    }
  }
  return out;
}

export function buildAtlasRoadPreview(
  draftPoints: readonly (readonly [number, number])[],
  cursor: readonly [number, number] | null,
  existingStrokes: readonly UnifiedCanvasStroke[],
  opts: {
    readonly kind: AtlasRoadKind;
    readonly curveMode: AtlasRoadCurveMode;
    readonly snapRadiusWu?: number;
    readonly orthoSnapEnabled?: boolean;
    readonly junctionSnapEnabled?: boolean;
    readonly sampleY?: (wx: number, wz: number) => number;
    readonly waterLevel?: number;
  },
): AtlasRoadPreviewResult {
  const preset = ATLAS_ROAD_PRESETS[opts.kind];
  const snap = cursor
    ? computeAtlasRoadSnap(cursor, draftPoints, existingStrokes, opts)
    : { snapped: draftPoints[draftPoints.length - 1] ?? ([0, 0] as const), snapKind: 'free' as const, guideLines: [], targetStrokeId: null, hasSharpCornerWarning: false, leadInPoint: null };
  const effective: Array<readonly [number, number]> = [...draftPoints];
  if (cursor) {
    if (snap.leadInPoint) effective.push(snap.leadInPoint);
    if (effective.length === 0 || dist2d(effective[effective.length - 1]![0], effective[effective.length - 1]![1], snap.snapped[0], snap.snapped[1]) > 0.25) {
      effective.push(snap.snapped);
    }
  }
  const previewPoints = sampleAtlasRoadSpline(effective, opts.curveMode);
  const lengthM = round2(computePolylineLength(previewPoints));
  const bridgeSpans = opts.sampleY
    ? detectAtlasRoadWaterBridges(previewPoints, preset.widthWu, opts.sampleY, opts.waterLevel ?? 0)
    : [];
  return {
    snappedCursor: snap.snapped,
    snapKind: snap.snapKind,
    guideLines: snap.guideLines,
    previewPoints,
    effectiveControlPoints: effective,
    lengthM,
    estimatedCost: Math.round(lengthM * preset.costPerM + bridgeSpans.length * 40),
    bridgeSpans,
    hasSharpCornerWarning: snap.hasSharpCornerWarning,
    canCommit: effective.length >= 2 && lengthM >= 1,
  };
}

function polylineBounds(pts: readonly (readonly [number, number])[], pad: number) {
  let minX = Infinity; let minZ = Infinity; let maxX = -Infinity; let maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad };
}

function conformDryRoadToHeightfield(
  hf: AtlasHeightfield,
  sampledPoints: readonly (readonly [number, number])[],
  widthWu: number,
  waterLevel: number,
  sampleY?: (wx: number, wz: number) => number,
): { readonly nextHf: AtlasHeightfield; readonly backup: readonly AtlasRoadTerrainBackupCell[] } {
  if (!sampleY) return { nextHf: hf, backup: [] };
  const nextHeights = hf.heights.slice();
  const backupMap = new Map<number, number>();
  const halfW = Math.max(hf.cellSize * 0.6, widthWu * 0.55);
  const bankW = halfW + hf.cellSize * 1.1;
  const r2 = bankW * bankW;
  const bounds = polylineBounds(sampledPoints, bankW);
  const isDelta = hf.deltaMode === true;
  const col0 = Math.max(0, Math.floor((bounds.minX - hf.originX) / hf.cellSize));
  const col1 = Math.min(hf.cols - 1, Math.ceil((bounds.maxX - hf.originX) / hf.cellSize));
  const row0 = Math.max(0, Math.floor((bounds.minZ - hf.originZ) / hf.cellSize));
  const row1 = Math.min(hf.rows - 1, Math.ceil((bounds.maxZ - hf.originZ) / hf.cellSize));

  for (let row = row0; row <= row1; row += 1) {
    const cz = hf.originZ + (row + 0.5) * hf.cellSize;
    for (let col = col0; col <= col1; col += 1) {
      const cx = hf.originX + (col + 0.5) * hf.cellSize;
      let bestD2 = r2;
      let targetAbsY: number | null = null;
      for (const p of sampledPoints) {
        const dx = cx - p[0];
        const dz = cz - p[1];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          const py = sampleY(p[0], p[1]);
          if (!Number.isFinite(py) || py < waterLevel - WATER_WET_BELOW) continue;
          bestD2 = d2;
          targetAbsY = py;
        }
      }
      if (targetAbsY === null) continue;
      const idx = heightfieldIndex(hf.cols, col, row);
      const curRaw = nextHeights[idx] ?? 0;
      const curAbs = sampleY(cx, cz);
      if (!Number.isFinite(curAbs) || curAbs < waterLevel - WATER_WET_BELOW) continue;
      const baseAtCell = isDelta ? curAbs - curRaw : 0;
      const d = Math.sqrt(bestD2);
      const blend = d <= halfW ? 0.65 : 0.65 * (1 - (d - halfW) / Math.max(1e-3, bankW - halfW));
      const newAbs = curAbs + (targetAbsY - curAbs) * blend;
      const newRaw = round3(clampAtlasHeight(isDelta ? newAbs - baseAtCell : newAbs));
      if (Math.abs(newRaw - curRaw) > 0.004 && backupMap.size < MAX_BACKUP_CELLS) {
        if (!backupMap.has(idx)) backupMap.set(idx, round3(curRaw));
        nextHeights[idx] = newRaw;
      }
    }
  }
  const backup = Array.from(backupMap.entries());
  if (backup.length === 0) return { nextHf: hf, backup: [] };
  return {
    nextHf: { ...hf, heights: nextHeights, assetRef: { ...hf.assetRef, version: hf.assetRef.version + 1 } },
    backup,
  };
}

export function commitAtlasSplineRoad(
  doc: UnifiedCanvasDoc,
  input: {
    readonly id: string;
    readonly controlPoints: readonly (readonly [number, number])[];
    readonly kind: AtlasRoadKind;
    readonly curveMode: AtlasRoadCurveMode;
    readonly verge?: AtlasRoadVergeKind;
    readonly floorLevel?: number;
    readonly secret?: boolean;
    readonly sampleY?: (wx: number, wz: number) => number;
    readonly waterLevel?: number;
  },
): UnifiedCanvasDoc {
  const cleanCp = dedupeConsecutive(input.controlPoints).slice(0, MAX_CONTROL_POINTS);
  if (cleanCp.length < 2) return doc;
  const preset = ATLAS_ROAD_PRESETS[input.kind];
  const sampled = sampleAtlasRoadSpline(cleanCp, input.curveMode);
  if (sampled.length < 2) return doc;
  const verge = input.verge ?? preset.defaultVerge;
  const wl = isFin(input.waterLevel) ? input.waterLevel : (doc.heightfield?.waterLevel ?? 0);
  const bridgeSpans = input.sampleY
    ? detectAtlasRoadWaterBridges(sampled, preset.widthWu, input.sampleY, wl)
    : [];
  let nextHf = doc.heightfield ?? null;
  let terrainBackup: readonly AtlasRoadTerrainBackupCell[] = [];
  // Secret roads must not carve visible terrain signatures into shared heightfields.
  if (nextHf && !nextHf.biomeOnly && input.secret !== true) {
    const conformed = conformDryRoadToHeightfield(nextHf, sampled, preset.widthWu, wl, input.sampleY);
    nextHf = conformed.nextHf;
    terrainBackup = conformed.backup;
  }
  const clampedFloor = isFin(input.floorLevel) ? Math.max(-5, Math.min(10, Math.round(input.floorLevel))) : 0;
  const stroke: UnifiedCanvasStroke = {
    id: input.id,
    material: 'pflaster',
    width: preset.widthWu,
    points: sampled,
    ...(clampedFloor !== 0 ? { floorLevel: clampedFloor } : {}),
    ...(input.secret === true ? { secret: true } : {}),
    roadMeta: serializeAtlasRoadSplineMeta({
      kind: input.kind,
      curveMode: input.curveMode,
      verge,
      controlPoints: cleanCp,
      ...(bridgeSpans.length > 0 ? { bridgeSpans } : {}),
      ...(terrainBackup.length > 0 ? { terrainBackup } : {}),
    }),
  };
  return {
    ...doc,
    strokes: [...doc.strokes, stroke],
    ...(nextHf !== doc.heightfield ? { heightfield: nextHf } : {}),
    demoSeed: false,
  };
}

export function moveAtlasRoadControlPoint(
  doc: UnifiedCanvasDoc,
  strokeId: string,
  cpIndex: number,
  x: number,
  y: number,
  opts: { readonly sampleY?: (wx: number, wz: number) => number; readonly waterLevel?: number } = {},
): UnifiedCanvasDoc {
  if (!isFin(x) || !isFin(y) || !Number.isInteger(cpIndex)) return doc;
  const target = doc.strokes.find((s) => s.id === strokeId);
  if (!target?.roadMeta) return doc;
  const cps = target.roadMeta.controlPoints;
  if (cpIndex < 0 || cpIndex >= cps.length) return doc;
  const nextCps = cps.map((pt, i) => (i === cpIndex ? ([round2(x), round2(y)] as const) : pt));
  const sampled = sampleAtlasRoadSpline(nextCps, target.roadMeta.curveMode);
  const wl = isFin(opts.waterLevel) ? opts.waterLevel : (doc.heightfield?.waterLevel ?? 0);
  const bridgeSpans = opts.sampleY
    ? detectAtlasRoadWaterBridges(sampled, target.width, opts.sampleY, wl)
    : [];
  const nextMeta = serializeAtlasRoadSplineMeta({
    kind: target.roadMeta.kind,
    curveMode: target.roadMeta.curveMode,
    verge: target.roadMeta.verge,
    controlPoints: nextCps,
    ...(bridgeSpans.length > 0 ? { bridgeSpans } : {}),
  });
  return {
    ...doc,
    strokes: doc.strokes.map((s) => (s.id === strokeId ? { ...s, points: sampled, roadMeta: nextMeta } : s)),
    demoSeed: false,
  };
}

/** Remove road stroke and restore backed-up terrain cells (or gently smooth dry footprint). */
export function demolishAtlasSplineRoadWithSmoothing(
  doc: UnifiedCanvasDoc,
  strokeId: string,
): UnifiedCanvasDoc {
  const target = doc.strokes.find((s) => s.id === strokeId);
  if (!target) return doc;
  const remaining = doc.strokes.filter((s) => s.id !== strokeId);
  let nextHf = doc.heightfield ?? null;
  if (target.roadMeta && nextHf && !nextHf.biomeOnly) {
    const nextHeights = nextHf.heights.slice();
    const backup = target.roadMeta.terrainBackup;
    let touched = false;
    if (backup && backup.length > 0) {
      for (const [idx, priorH] of backup) {
        if (Number.isInteger(idx) && idx >= 0 && idx < nextHeights.length && isFin(priorH)) {
          nextHeights[idx] = clampAtlasHeight(priorH);
          touched = true;
        }
      }
    } else if (target.points.length >= 2) {
      const r = Math.max(nextHf.cellSize * 1.1, target.width * 0.75);
      const r2 = r * r;
      const bounds = polylineBounds(target.points, r);
      const col0 = Math.max(1, Math.floor((bounds.minX - nextHf.originX) / nextHf.cellSize));
      const col1 = Math.min(nextHf.cols - 2, Math.ceil((bounds.maxX - nextHf.originX) / nextHf.cellSize));
      const row0 = Math.max(1, Math.floor((bounds.minZ - nextHf.originZ) / nextHf.cellSize));
      const row1 = Math.min(nextHf.rows - 2, Math.ceil((bounds.maxZ - nextHf.originZ) / nextHf.cellSize));
      const src = nextHf.heights;
      const wl = nextHf.waterLevel;
      for (let row = row0; row <= row1; row += 1) {
        const cz = nextHf.originZ + (row + 0.5) * nextHf.cellSize;
        for (let col = col0; col <= col1; col += 1) {
          const cx = nextHf.originX + (col + 0.5) * nextHf.cellSize;
          const idx = heightfieldIndex(nextHf.cols, col, row);
          const curH = src[idx] ?? 0;
          if (!nextHf.deltaMode && curH < wl - WATER_WET_BELOW) continue;
          let near = false;
          for (const p of target.points) {
            const dx = cx - p[0]; const dz = cz - p[1];
            if (dx * dx + dz * dz <= r2) { near = true; break; }
          }
          if (!near) continue;
          const avg = (
            (src[heightfieldIndex(nextHf.cols, col - 1, row)] ?? 0) +
            (src[heightfieldIndex(nextHf.cols, col + 1, row)] ?? 0) +
            (src[heightfieldIndex(nextHf.cols, col, row - 1)] ?? 0) +
            (src[heightfieldIndex(nextHf.cols, col, row + 1)] ?? 0) +
            curH * 2
          ) / 6;
          if (!nextHf.deltaMode && avg < wl + DRY_ABUTMENT_MIN && curH > wl + DRY_ABUTMENT_MIN) continue;
          if (Math.abs(avg - curH) > 0.002) {
            nextHeights[idx] = round3(clampAtlasHeight(avg));
            touched = true;
          }
        }
      }
    }
    if (touched) {
      nextHf = { ...nextHf, heights: nextHeights, assetRef: { ...nextHf.assetRef, version: nextHf.assetRef.version + 1 } };
    }
  }
  return {
    ...doc,
    strokes: remaining,
    ...(nextHf !== doc.heightfield ? { heightfield: nextHf } : {}),
    demoSeed: false,
  };
}
