/**
 * terra-cona-interior-rooms — Pure floor-plan geometry helpers & FloorBuilder for
 * typed multi-floor Terra Cona interiors.
 * Location: src/domains/world/auenwelt/terra-cona-interior-rooms.ts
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
