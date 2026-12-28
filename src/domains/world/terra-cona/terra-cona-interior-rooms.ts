/**
 * terra-cona-interior-rooms — Pure floor-plan geometry helpers & FloorBuilder for
 * typed multi-floor Terra Cona interiors.
 * Location: src/domains/world/terra-cona/terra-cona-interior-rooms.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / Math.random / Date.now.
 */

import type {
  UnifiedCanvasDoor,
  UnifiedCanvasMaterial,
  UnifiedCanvasObject,
  UnifiedCanvasOpeningKind,
  UnifiedCanvasRoom,
  UnifiedCanvasStampType,
  UnifiedCanvasWall,
} from '../atlas/unified-canvas-doc';

export const INTERIOR_CANVAS_MIN = 80;
export const INTERIOR_CANVAS_MAX = 920;
export const INTERIOR_CENTER = 500;
const PIXELS_PER_METER = 16;

export type InteriorFootprint = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly w: number;
  readonly h: number;
};

export function clampInteriorCoord(v: number, lo = 60, hi = 940): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

/**
 * Convert physical building dimensions (`widthM × depthM * scale`) into a centered
 * canvas footprint preserving aspect ratio within playable bounds `[160..660]`.
 */
export function footprintFromPhysicalMeta(
  widthM: number,
  depthM: number,
  scale = 1,
): InteriorFootprint {
  const safeScale = Number.isFinite(scale) ? Math.max(0.65, Math.min(1.6, scale)) : 1;
  const rawW = Math.max(6, widthM) * safeScale * PIXELS_PER_METER;
  const rawH = Math.max(6, depthM) * safeScale * PIXELS_PER_METER;
  let w = rawW;
  let h = rawH;
  const maxDim = Math.max(w, h);
  if (maxDim > 640) {
    const f = 640 / maxDim;
    w *= f;
    h *= f;
  }
  const minDim = Math.min(w, h);
  if (minDim < 180) {
    const f = Math.min(180 / minDim, 640 / Math.max(w, h));
    w *= f;
    h *= f;
  }
  const rw = Math.round(w);
  const rh = Math.round(h);
  const minX = clampInteriorCoord(INTERIOR_CENTER - rw * 0.5, INTERIOR_CANVAS_MIN, INTERIOR_CANVAS_MAX - rw);
  const minY = clampInteriorCoord(INTERIOR_CENTER - rh * 0.5, INTERIOR_CANVAS_MIN, INTERIOR_CANVAS_MAX - rh);
  return { minX, minY, maxX: minX + rw, maxY: minY + rh, w: rw, h: rh };
}

export class FloorBuilder {
  readonly prefix: string;
  readonly floorLevel: number;
  readonly flipX: boolean;
  readonly rooms: UnifiedCanvasRoom[] = [];
  readonly walls: UnifiedCanvasWall[] = [];
  readonly doors: UnifiedCanvasDoor[] = [];
  readonly objects: UnifiedCanvasObject[] = [];
  private wallIds = new Set<string>();
  private propIdx = 0;

  constructor(prefix: string, floorLevel: number, flipX: boolean) {
    this.prefix = prefix;
    this.floorLevel = floorLevel;
    this.flipX = flipX;
  }

  mx(x: number): number {
    return this.flipX ? clampInteriorCoord(INTERIOR_CENTER * 2 - x) : clampInteriorCoord(x);
  }

  rawX(x: number): number {
    return this.flipX ? INTERIOR_CENTER * 2 - x : x;
  }

  private rx(x: number, w: number): number {
    return this.flipX ? clampInteriorCoord(INTERIOR_CENTER * 2 - (x + w)) : clampInteriorCoord(x);
  }

  addRoom(tag: string, x: number, y: number, w: number, h: number, material: UnifiedCanvasMaterial): void {
    const rw = Math.max(24, Math.round(w));
    const rh = Math.max(24, Math.round(h));
    this.rooms.push({
      id: `${this.prefix}-room-${tag}`,
      x: this.rx(x, rw),
      y: clampInteriorCoord(y),
      w: rw,
      h: rh,
      material,
      floorLevel: this.floorLevel,
    });
  }

  addWall(tag: string, x1: number, y1: number, x2: number, y2: number, width = 6): string {
    const id = `${this.prefix}-wall-${tag}`;
    this.wallIds.add(id);
    this.walls.push({
      id,
      x1: this.mx(x1),
      y1: clampInteriorCoord(y1),
      x2: this.mx(x2),
      y2: clampInteriorCoord(y2),
      width,
      floorLevel: this.floorLevel,
    });
    return id;
  }

  addPerimeter(fp: InteriorFootprint, wallWidth = 8): {
    readonly n: string;
    readonly e: string;
    readonly s: string;
    readonly w: string;
  } {
    return {
      n: this.addWall('n', fp.minX, fp.minY, fp.maxX, fp.minY, wallWidth),
      e: this.addWall('e', fp.maxX, fp.minY, fp.maxX, fp.maxY, wallWidth),
      s: this.addWall('s', fp.maxX, fp.maxY, fp.minX, fp.maxY, wallWidth),
      w: this.addWall('w', fp.minX, fp.maxY, fp.minX, fp.minY, wallWidth),
    };
  }

  addOpening(
    tag: string,
    wallId: string,
    t: number,
    width = 34,
    openingKind: UnifiedCanvasOpeningKind = 'door',
  ): void {
    if (!this.wallIds.has(wallId)) return;
    const clampedT = Math.max(0.12, Math.min(0.88, t));
    this.doors.push({
      id: `${this.prefix}-${openingKind === 'window' ? 'win' : 'door'}-${tag}`,
      wallId,
      t: Math.round(clampedT * 100) / 100,
      width: Math.max(22, Math.round(width)),
      floorLevel: this.floorLevel,
      openingKind,
    });
  }

  addProp(
    type: UnifiedCanvasStampType,
    x: number,
    y: number,
    size = 0.95,
    angle = 0,
    explicitTag?: string,
  ): void {
    const tag = explicitTag ?? `p${this.propIdx++}`;
    const mappedAngle = this.flipX ? ((180 - angle) % 360 + 360) % 360 : angle;
    this.objects.push({
      id: `${this.prefix}-obj-${tag}`,
      type,
      x: this.mx(x),
      y: clampInteriorCoord(y),
      size,
      angle: Math.round(mappedAngle),
      floorLevel: this.floorLevel,
    });
  }

  addStair(canonicalX: number, canonicalY: number, tag = 'stair'): void {
    // Stair coordinates are already transformed/canonical across ALL floors for vertical alignment.
    this.objects.push({
      id: `${this.prefix}-${tag}`,
      type: 'treppe',
      x: clampInteriorCoord(canonicalX),
      y: clampInteriorCoord(canonicalY),
      size: 1.0,
      angle: 0,
      floorLevel: this.floorLevel,
    });
  }

  addTableSet(cx: number, cy: number, chairCount = 2, size = 0.95): void {
    this.addProp('tisch', cx, cy, size, 0);
    const offsets: readonly (readonly [number, number, number])[] = [
      [0, -24, 0],
      [0, 24, 180],
      [-28, 0, 90],
      [28, 0, 270],
    ];
    for (let i = 0; i < Math.min(chairCount, offsets.length); i += 1) {
      const [ox, oy, ang] = offsets[i]!;
      this.addProp('stuhl', cx + ox, cy + oy, 0.85, ang);
    }
  }

  addBarrelRow(x: number, y: number, count: number, stepX = 24, stepY = 0): void {
    for (let i = 0; i < count; i += 1) {
      this.addProp('fass', x + i * stepX, y + i * stepY, 0.9, 0);
    }
  }

  addCrateCluster(x: number, y: number, count: number): void {
    const offsets: readonly (readonly [number, number])[] = [
      [0, 0], [26, 4], [4, 26], [30, 28], [54, 6], [56, 30],
    ];
    for (let i = 0; i < Math.min(count, offsets.length); i += 1) {
      const [ox, oy] = offsets[i]!;
      this.addProp('kiste', x + ox, y + oy, 0.95, (i % 2) * 15);
    }
  }

  addBedNook(x: number, y: number, angle = 0): void {
    this.addProp('bett', x, y, 0.95, angle);
    this.addProp('kiste', x + 28, y + 6, 0.78, 0);
    this.addProp('lampe', x - 18, y - 16, 0.78, 0);
  }
}

export type BuiltFloorGeometry = {
  readonly level: number;
  readonly label: string;
  readonly height: number;
  readonly rooms: UnifiedCanvasRoom[];
  readonly walls: UnifiedCanvasWall[];
  readonly doors: UnifiedCanvasDoor[];
  readonly objects: UnifiedCanvasObject[];
};

export function toBuiltFloor(b: FloorBuilder, label: string, height = 34): BuiltFloorGeometry {
  return {
    level: b.floorLevel,
    label,
    height,
    rooms: b.rooms,
    walls: b.walls,
    doors: b.doors,
    objects: b.objects,
  };
}

function subtractIntervals(start: number, end: number, cuts: readonly (readonly [number, number])[]): Array<[number, number]> {
  const sorted = [...cuts].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [c1, c2] of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && c1 <= prev[1]) prev[1] = Math.max(prev[1], c2);
    else merged.push([c1, c2]);
  }
  const out: Array<[number, number]> = [];
  let cursor = start;
  for (const [c1, c2] of merged) {
    if (c1 > cursor && Math.min(c1, end) - cursor >= 4) out.push([cursor, Math.min(c1, end)]);
    if (c2 > cursor) cursor = c2;
    if (cursor >= end) break;
  }
  if (end - cursor >= 4) out.push([cursor, end]);
  return out;
}

/**
 * Carves cellar & landing wall segments intersected by connector rects while
 * preserving existing door openings (subtracting overlapping doorways and
 * reparameterizing surviving doors onto split wall segments).
 */
export function carveCellarWallsAndDoors(
  walls: readonly UnifiedCanvasWall[],
  doors: readonly UnifiedCanvasDoor[],
  connRects: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[],
): { readonly walls: UnifiedCanvasWall[]; readonly doors: UnifiedCanvasDoor[] } {
  let curWalls = [...walls];
  let curDoors = [...doors];
  for (const r of connRects) {
    const doorsByWall = new Map<string, UnifiedCanvasDoor[]>();
    for (const d of curDoors) {
      const list = doorsByWall.get(d.wallId);
      if (list) list.push(d);
      else doorsByWall.set(d.wallId, [d]);
    }
    const nextWalls: UnifiedCanvasWall[] = [];
    const nextDoors: UnifiedCanvasDoor[] = [];
    for (const w of curWalls) {
      const isV = Math.abs(w.x1 - w.x2) < 1;
      const isH = Math.abs(w.y1 - w.y2) < 1;
      const wDoors = doorsByWall.get(w.id) ?? [];
      const hitV = isV && w.x1 > r.x + 1 && w.x1 < r.x + r.w - 1 && Math.min(w.y1, w.y2) < r.y + r.h && Math.max(w.y1, w.y2) > r.y;
      const hitH = isH && w.y1 > r.y + 1 && w.y1 < r.y + r.h - 1 && Math.min(w.x1, w.x2) < r.x + r.w && Math.max(w.x1, w.x2) > r.x;
      if (!hitV && !hitH) {
        nextWalls.push(w);
        nextDoors.push(...wDoors);
        continue;
      }
      const p1 = hitV ? w.y1 : w.x1;
      const p2 = hitV ? w.y2 : w.x2;
      const s1 = Math.min(p1, p2);
      const s2 = Math.max(p1, p2);
      const c1 = hitV ? r.y : r.x;
      const c2 = hitV ? r.y + r.h : r.x + r.w;
      const cuts: Array<[number, number]> = [[c1, c2]];
      const pendingDoors: Array<{ door: UnifiedCanvasDoor; center: number }> = [];
      for (const d of wDoors) {
        const center = p1 + (p2 - p1) * d.t;
        const dStart = center - d.width / 2;
        const dEnd = center + d.width / 2;
        if (dStart < c2 && dEnd > c1) cuts.push([dStart, dEnd]);
        else pendingDoors.push({ door: d, center });
      }
      const spans = subtractIntervals(s1, s2, cuts);
      const segs = spans.map(([a, b], idx) => {
        const seg: UnifiedCanvasWall = hitV
          ? { ...w, id: `${w.id}-c${idx}`, y1: a, y2: b }
          : { ...w, id: `${w.id}-c${idx}`, x1: a, x2: b };
        nextWalls.push(seg);
        return { seg, a, b };
      });
      for (const { door, center } of pendingDoors) {
        const match = segs.find(({ a, b }) => center > a && center < b);
        if (match) {
          nextDoors.push({
            ...door,
            wallId: match.seg.id,
            t: Math.max(0.01, Math.min(0.99, (center - match.a) / (match.b - match.a))),
          });
        }
      }
    }
    curWalls = nextWalls;
    curDoors = nextDoors;
  }
  return { walls: curWalls, doors: curDoors };
}
