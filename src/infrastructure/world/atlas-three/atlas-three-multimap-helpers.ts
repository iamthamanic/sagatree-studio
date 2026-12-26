/**
 * atlas-three-multimap-helpers — Types, opacity math, cutout clipping, transforms & heightfield hashes.
 * Location: src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts
 */
import * as THREE from 'three';
import {
  DEFAULT_ATLAS_BOUNDS,
  clipPolylineOutsideRects,
  type AtlasWorldSceneGroupPlan,
  type AtlasHeightfield,
  type AtlasLocalCutoutRect,
  type AtlasMapScale,
  type AtlasWorldTerrainBounds,
  type UnifiedCanvasDoc,
  type UnifiedCanvasStroke,
  type WorldAtlasBounds,
} from '../../../domains/world/atlas';
import type { AtlasThreeLook, AtlasThreeScenePlan, AtlasThreeSurfaceKey } from './atlas-three-scene';
import type { AtlasThreeFogOverlayHandle } from './atlas-three-play-objects';
import type { AtlasThreeWorldTerrainStats } from './atlas-three-world-terrain';

export type AtlasThreeWorldMapSource = {
  readonly mapId: string;
  readonly doc: UnifiedCanvasDoc;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly bounds?: WorldAtlasBounds;
  readonly revisionKey?: string;
};

type ClonedGroupMaterial = {
  readonly material: THREE.Material;
  readonly surfaceKey: AtlasThreeSurfaceKey | 'water' | 'ao';
};

export type AtlasThreeMapGroupNode = {
  readonly mapId: string;
  readonly depth: number;
  readonly pivot: THREE.Group;
  readonly content: THREE.Group;
  readonly pickables: THREE.Object3D[];
  readonly overlayMeshes: THREE.Object3D[];
  readonly waterMeshes: THREE.Object3D[];
  readonly scenePlan: AtlasThreeScenePlan;
  readonly fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
  readonly buildSignature: string;
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: ClonedGroupMaterial[];
  readonly cutoutSignature: string;
  readonly hasOwnTerrain: boolean;
  lodState: string;
  detailWeight: number;
  targetOpacity: number;
  currentOpacity: number;
  targetWaterOpacity: number;
  currentWaterOpacity: number;
  exiting: boolean;
};

export type AtlasThreeGroupOpacitySnapshot = {
  readonly detailWeight: number;
  readonly opacity: number;
  readonly waterOpacity: number;
  readonly depth: number;
  readonly lodState: string;
  readonly exiting: boolean;
};

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Compute target opacity for macro non-water overlays (macro landmark markers & macro roads)
 * on World/Continent/Country maps (`depth 1..3`) when Shared World Terrain is active.
 * Always fades completely to exact `0` (NEVER lingering `0.08` ghost geometry!) before
 * entering settlement scale, and symmetrically fades back in when zooming out.
 */
export function computeMacroOverlayTargetOpacity(input: {
  readonly depth: number;
  readonly detailWeight: number;
  readonly viewSpan: number;
  readonly childWeight: number;
  readonly hasActiveSettlementOrDeeper: boolean;
}): number {
  const { depth, detailWeight, viewSpan, childWeight, hasActiveSettlementOrDeeper } = input;
  if (depth <= 1) {
    if (hasActiveSettlementOrDeeper) return 0;
    const spanFade = smoothstep01(80, 195, viewSpan);
    const childFade = 1 - smoothstep01(0.45, 0.95, childWeight);
    return Math.max(0, Math.min(1, spanFade * childFade));
  }
  if (depth === 2) {
    if (hasActiveSettlementOrDeeper) return 0;
    const spanFade = smoothstep01(30, 88, viewSpan);
    const childFade = 1 - smoothstep01(0.25, 0.85, childWeight);
    return Math.max(0, Math.min(1, detailWeight * spanFade * childFade));
  }
  // depth === 3 (Country): fades smoothly to 0 as settlement comes into close-up view
  const spanFade = smoothstep01(9, 28, viewSpan);
  const childFade = 1 - smoothstep01(0.15, 0.72, childWeight);
  return Math.max(0, Math.min(1, detailWeight * spanFade * childFade));
}

/**
 * Compute target opacity for macro river/water overlays (`surfaceKey === 'water'`) on `depth 1..3`.
 * Keeps slim regional carrier rivers active across regional/approach zoom up to the Liang-Barsky
 * settlement cutout, then smoothly hands over to the calibrated local settlement river at close-up
 * zoom so no coarse blunt macro ribbon sits beside a narrow village stream.
 */
export function computeMacroWaterTargetOpacity(input: {
  readonly depth: number;
  readonly detailWeight: number;
  readonly viewSpan: number;
  readonly childWeight: number;
  readonly hasActiveSettlementOrDeeper: boolean;
}): number {
  const { depth, detailWeight, viewSpan, childWeight, hasActiveSettlementOrDeeper } = input;
  if (depth <= 1) {
    if (hasActiveSettlementOrDeeper) return 0;
    return Math.max(0, Math.min(1, 1 - smoothstep01(0.35, 0.9, childWeight)));
  }
  if (depth === 2) {
    if (hasActiveSettlementOrDeeper && viewSpan < 10) return 0;
    return Math.max(0, Math.min(1, detailWeight * (1 - smoothstep01(0.35, 0.9, childWeight))));
  }
  // depth === 3 (Country): stays active through regional approach (`span >= 8`), then hands off
  // smoothly (`span 8 -> 2.8`) once the calibrated local settlement river owns the frame.
  const closeHandoff = hasActiveSettlementOrDeeper ? smoothstep01(2.8, 8.0, viewSpan) : 1;
  return Math.max(0, Math.min(1, Math.max(detailWeight, hasActiveSettlementOrDeeper ? 0.95 : 0) * closeHandoff));
}

export type AtlasThreeMultiMapStats = {
  readonly activeMapIds: readonly string[];
  readonly activeEditorMapId: string | null;
  readonly groupCount: number;
  readonly liveGeometryCount: number;
  readonly clearRootCount: number;
  readonly incrementalSyncCount: number;
  readonly ownPerMapTerrainCount: number;
  readonly terrain: AtlasThreeWorldTerrainStats;
  readonly groupOpacities: Readonly<Record<string, AtlasThreeGroupOpacitySnapshot>>;
  readonly authScopeKey: string;
  readonly scopePurgeCount: number;
  readonly excludedUnlocatedIds: readonly string[];
};

/** Exponential opacity damping time constant (~180 ms smooth Google-Maps fade). */
const OPACITY_DAMP_RATE = 10.5;
const OPACITY_EXIT_EPSILON = 0.015;

function pointInsideCutout(x: number, y: number, c: AtlasLocalCutoutRect): boolean {
  if (x < c.minX || x > c.maxX || y < c.minY || y > c.maxY) return false;
  if (!c.oriented) return true;
  const o = c.oriented;
  const dx = x - o.centerX;
  const dy = y - o.centerY;
  const cos = Math.cos(o.rotationRad);
  const sin = Math.sin(o.rotationRad);
  const ux = dx * cos + dy * sin;
  const uy = -dx * sin + dy * cos;
  return Math.abs(ux) <= o.extentX && Math.abs(uy) <= o.extentY;
}

function pointInsideAnyCutout(
  x: number,
  y: number,
  cutouts: readonly AtlasLocalCutoutRect[],
): boolean {
  for (const c of cutouts) {
    if (pointInsideCutout(x, y, c)) return true;
  }
  return false;
}

function rectFullyInsideAnyCutout(
  x: number,
  y: number,
  w: number,
  h: number,
  cutouts: readonly AtlasLocalCutoutRect[],
): boolean {
  for (const c of cutouts) {
    if (!c.oriented) {
      if (x >= c.minX && y >= c.minY && x + w <= c.maxX && y + h <= c.maxY) return true;
      continue;
    }
    // An oriented rectangle is convex, so an axis-aligned rect lies fully inside iff all 4 corners do.
    if (
      pointInsideCutout(x, y, c) &&
      pointInsideCutout(x + w, y, c) &&
      pointInsideCutout(x + w, y + h, c) &&
      pointInsideCutout(x, y + h, c)
    ) {
      return true;
    }
  }
  return false;
}

function clipPolylineOutsideCutouts(
  points: readonly (readonly [number, number])[],
  cutouts: readonly AtlasLocalCutoutRect[],
): readonly (readonly (readonly [number, number])[])[] {
  let segments: (readonly (readonly [number, number])[])[] = [points];
  for (const c of cutouts) {
    const next: (readonly (readonly [number, number])[])[] = [];
    if (!c.oriented) {
      for (const seg of segments) {
        next.push(...clipPolylineOutsideRects(seg, [c]));
      }
    } else {
      const o = c.oriented;
      const cos = Math.cos(o.rotationRad);
      const sin = Math.sin(o.rotationRad);
      const localRect = {
        minX: -o.extentX,
        minY: -o.extentY,
        maxX: o.extentX,
        maxY: o.extentY,
      };
      for (const seg of segments) {
        const unrot: [number, number][] = seg.map(([px, py]) => {
          const dx = px - o.centerX;
          const dy = py - o.centerY;
          return [dx * cos + dy * sin, -dx * sin + dy * cos];
        });
        for (const clipped of clipPolylineOutsideRects(unrot, [localRect])) {
          next.push(
            clipped.map(([ux, uy]) => [
              o.centerX + ux * cos - uy * sin,
              o.centerY + ux * sin + uy * cos,
            ] as const),
          );
        }
      }
    }
    segments = next;
    if (segments.length === 0) break;
  }
  return segments;
}

/**
 * Replacement-Refinement overlay filter (ADR-SWS-01 §5.2 / D4 + SCM Finding M-2):
 * removes coarse parent objects/rooms superseded by an active child map inside
 * `cutoutRectsLocal` AND clips `freeland` strokes (rivers/roads) & parent walls cleanly
 * along exact (including rotated) cutout borders via Liang-Barsky.
 */
export function applyLocalCutoutFilter(
  doc: UnifiedCanvasDoc,
  cutouts: readonly AtlasLocalCutoutRect[],
): UnifiedCanvasDoc {
  if (cutouts.length === 0) return doc;
  const rooms = doc.rooms.filter((r) => {
    if (r.id === 'w.ocean' || r.id === 'g.ocean') return true;
    return !rectFullyInsideAnyCutout(r.x, r.y, r.w, r.h, cutouts);
  });
  const objects = doc.objects.filter((o) => !pointInsideAnyCutout(o.x, o.y, cutouts));
  const strokes: UnifiedCanvasStroke[] = [];
  for (const s of doc.strokes) {
    const clippedSegments = clipPolylineOutsideCutouts(s.points, cutouts);
    for (let i = 0; i < clippedSegments.length; i += 1) {
      const seg = clippedSegments[i]!;
      if (seg.length < 2) continue;
      strokes.push({
        ...s,
        id: i === 0 ? s.id : `${s.id}#clip${i}`,
        points: seg,
      });
    }
  }
  // Also clip parent walls outside replacement cutouts and retain/remap only doors on surviving segments.
  const walls: typeof doc.walls[number][] = [];
  const clippedWallsByOrigId = new Map<string, Array<typeof doc.walls[number]>>();
  for (const wall of doc.walls) {
    const clippedWallSegs = clipPolylineOutsideCutouts(
      [
        [wall.x1, wall.y1],
        [wall.x2, wall.y2],
      ],
      cutouts,
    );
    const created: Array<typeof doc.walls[number]> = [];
    for (let i = 0; i < clippedWallSegs.length; i += 1) {
      const seg = clippedWallSegs[i]!;
      if (seg.length < 2) continue;
      const p0 = seg[0]!;
      const p1 = seg[seg.length - 1]!;
      if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1e-4) continue;
      const nextWall = {
        ...wall,
        id: i === 0 ? wall.id : `${wall.id}#clip${i}`,
        x1: p0[0],
        y1: p0[1],
        x2: p1[0],
        y2: p1[1],
      };
      walls.push(nextWall);
      created.push(nextWall);
    }
    if (created.length > 0) {
      clippedWallsByOrigId.set(wall.id, created);
    }
  }
  const origWallsById = new Map(doc.walls.map((w) => [w.id, w] as const));
  const doors = doc.doors
    ? doc.doors.flatMap((door) => {
        const origWall = origWallsById.get(door.wallId);
        const candidates = clippedWallsByOrigId.get(door.wallId);
        if (!origWall || !candidates || candidates.length === 0) return [];
        const dx = origWall.x1 + (origWall.x2 - origWall.x1) * door.t;
        const dy = origWall.y1 + (origWall.y2 - origWall.y1) * door.t;
        if (pointInsideAnyCutout(dx, dy, cutouts)) return [];
        for (const segWall of candidates) {
          const sx = segWall.x2 - segWall.x1;
          const sy = segWall.y2 - segWall.y1;
          const lenSq = sx * sx + sy * sy;
          if (lenSq < 1e-8) continue;
          const tSeg = ((dx - segWall.x1) * sx + (dy - segWall.y1) * sy) / lenSq;
          if (tSeg < -1e-4 || tSeg > 1 + 1e-4) continue;
          const px = segWall.x1 + sx * tSeg;
          const py = segWall.y1 + sy * tSeg;
          if (Math.hypot(dx - px, dy - py) <= 0.5) {
            return [{ ...door, wallId: segWall.id, t: Math.max(0, Math.min(1, tSeg)) }];
          }
        }
        return [];
      })
    : doc.doors;
  return {
    ...doc,
    rooms,
    objects,
    strokes,
    walls,
    ...(doors !== undefined ? { doors } : {}),
  };
}

function cutoutSignature(cutouts: readonly AtlasLocalCutoutRect[]): string {
  if (cutouts.length === 0) return '';
  return cutouts
    .map((c) => {
      const rot = c.oriented ? `@${Math.round(c.oriented.rotationRad * 10000)}` : '';
      return `${c.childMapId}:${c.minX},${c.minY},${c.maxX},${c.maxY}${rot}`;
    })
    .sort()
    .join('|');
}

/**
 * Monotonic depth lift per hierarchy level so overlay ribbons & interiors sit cleanly
 * above parent overlays with zero coplanar Z-fighting (ADR-SWS-01 §5.2).
 */
export function multiMapDepthLiftY(depth: number): number {
  const table = [0, 0.08, 0.14, 0.18, 0.184, 0.187];
  const idx = Math.max(0, depth - 1);
  if (idx < table.length) return table[idx]!;
  return 0.187 + (idx - (table.length - 1)) * 0.003;
}

/**
 * Position a map group's pivot + content offset so local `(x, y)` maps to exact
 * World Space `(centerX + dx*cos - dy*sin, elevationY, centerY + dx*sin + dy*cos)`.
 */
export function applyWorldTransformToGroup(
  pivot: THREE.Group,
  content: THREE.Group,
  entry: AtlasWorldSceneGroupPlan,
  bounds: WorldAtlasBounds = DEFAULT_ATLAS_BOUNDS,
  baseElevationY = 0,
): void {
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const { centerX, centerY, scaleX, scaleY, rotationRad } = entry.worldTransform;
  const verticalScale = Math.sqrt(Math.max(1e-8, scaleX * scaleY));
  const depthLiftY = multiMapDepthLiftY(entry.depth);

  pivot.position.set(centerX, baseElevationY + depthLiftY, centerY);
  pivot.rotation.set(0, -rotationRad, 0);
  pivot.scale.set(scaleX, verticalScale, scaleY);
  content.position.set(-midX, 0, -midY);
  pivot.updateMatrixWorld(true);
}

function applyMaterialOpacity(entry: ClonedGroupMaterial, opacity: number): void {
  const clamped = Math.max(0, Math.min(1, opacity));
  const mat = entry.material;
  if (entry.surfaceKey === 'ao') {
    mat.opacity = clamped * 0.72;
    mat.transparent = true;
    mat.depthWrite = false;
    return;
  }
  const isTranslucent = clamped < 0.999;
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms?.uOpacity) {
    mat.uniforms.uOpacity.value = clamped;
    if (mat.transparent !== isTranslucent) {
      mat.transparent = isTranslucent;
      mat.depthWrite = !isTranslucent;
      mat.needsUpdate = true;
    }
    return;
  }
  const prevTransparent = mat.transparent;
  mat.opacity = clamped;
  mat.transparent = isTranslucent;
  mat.depthWrite = !isTranslucent;
  if (prevTransparent !== isTranslucent) {
    mat.needsUpdate = true;
  }
}


const heightArrayHashCache = new WeakMap<readonly number[], string>();

function hashHeightSamples(heights: readonly number[]): string {
  const cached = heightArrayHashCache.get(heights);
  if (cached !== undefined) return cached;
  let hash = 0x811c9dc5;
  for (let i = 0; i < heights.length; i += 1) {
    // Quantize to mm precision so FNV-1a detects elevation diffs quickly without allocation.
    const q = Math.round((heights[i] ?? 0) * 1000) | 0;
    hash ^= q & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (q >>> 8) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (q >>> 16) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (q >>> 24) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  const digest = (hash >>> 0).toString(16);
  heightArrayHashCache.set(heights, digest);
  return digest;
}

function hfElevationKey(hf: AtlasHeightfield): string {
  const geoKey = `${hf.cols}x${hf.rows}@${hf.originX},${hf.originZ}:${hf.cellSize}:w${hf.waterLevel}:b${hf.biomeOnly ? 1 : 0}`;
  return `${geoKey}:${hashHeightSamples(hf.heights)}`;
}

function hfBiomeKey(hf: AtlasHeightfield): string {
  if (!hf.biomeMask && !hf.biomeWeights) return '';
  const maskHash = hf.biomeMask ? hashHeightSamples(hf.biomeMask) : '0';
  const weightHash = hf.biomeWeights ? hashHeightSamples(hf.biomeWeights) : '0';
  return `bm${maskHash}.${weightHash}.${hf.biomeSeed ?? 0}`;
}

function hfVersionKey(hf: AtlasHeightfield): string {
  const assetKey = `${hf.assetRef.kind}:${hf.assetRef.assetId ?? ''}@v${hf.assetRef.version}`;
  const elev = hfElevationKey(hf);
  const biome = hfBiomeKey(hf);
  return biome ? `${assetKey}:${elev}:${biome}` : `${assetKey}:${elev}`;
}


export {
  type ClonedGroupMaterial,
  OPACITY_DAMP_RATE,
  OPACITY_EXIT_EPSILON,
  cutoutSignature,
  applyMaterialOpacity,
  hfElevationKey,
  hfBiomeKey,
  hfVersionKey,
};
