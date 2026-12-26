/**
 * atlas-spatial-propagation-geometry — Liang-Barsky 2D clipping & freeland boundary reconciliation.
 * Location: src/domains/world/atlas/atlas-spatial-propagation-geometry.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDK (BR-005).
 */
import {
  SPATIAL_EPSILON,
  boundsFromPoints,
  type SpatialBounds2D,
  type SpatialEntityNode,
  type SpatialPoint2D,
} from './atlas-spatial-containment';
import { round6 } from './atlas-spatial-propagation-types';

// ─── Liang-Barsky 2D Segment & Polyline Clipping (Pure Domain) ───────────────

/**
 * Compute Liang-Barsky parametric entry/exit `[t0, t1]` where segment `a -> b`
 * lies INSIDE `rect`. Returns `null` if the segment does not intersect `rect`.
 */
export function liangBarskySegmentInterval(
  a: SpatialPoint2D,
  b: SpatialPoint2D,
  rect: SpatialBounds2D,
): readonly [number, number] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const checks: readonly (readonly [number, number])[] = [
    [-dx, a[0] - rect.minX],
    [dx, rect.maxX - a[0]],
    [-dy, a[1] - rect.minY],
    [dy, rect.maxY - a[1]],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-12) {
      if (q < -SPATIAL_EPSILON) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  if (t1 < t0) return null;
  return [Math.max(0, t0), Math.min(1, t1)] as const;
}

function lerpPoint(a: SpatialPoint2D, b: SpatialPoint2D, t: number): SpatialPoint2D {
  return [round6(a[0] + (b[0] - a[0]) * t), round6(a[1] + (b[1] - a[1]) * t)] as const;
}

/** Clip segment `a -> b` to remain INSIDE `bounds`. Returns null if completely outside. */
export function clipSegmentInsideBounds(
  a: SpatialPoint2D,
  b: SpatialPoint2D,
  bounds: SpatialBounds2D,
): readonly [SpatialPoint2D, SpatialPoint2D] | null {
  const hit = liangBarskySegmentInterval(a, b, bounds);
  if (!hit) return null;
  const [t0, t1] = hit;
  if (t1 - t0 <= 1e-9) return null;
  return [lerpPoint(a, b, t0), lerpPoint(a, b, t1)] as const;
}

/**
 * Clip segment `a -> b` to remain OUTSIDE `rect` (Liang-Barsky complement).
 * Returns 0, 1, or 2 sub-segments.
 */
export function clipSegmentOutsideRect(
  a: SpatialPoint2D,
  b: SpatialPoint2D,
  rect: SpatialBounds2D,
): readonly (readonly [SpatialPoint2D, SpatialPoint2D])[] {
  const hit = liangBarskySegmentInterval(a, b, rect);
  if (!hit) return [[a, b]];
  const [t0, t1] = hit;
  const out: (readonly [SpatialPoint2D, SpatialPoint2D])[] = [];
  if (t0 > 1e-6) {
    out.push([a, lerpPoint(a, b, t0)]);
  }
  if (t1 < 1 - 1e-6) {
    out.push([lerpPoint(a, b, t1), b]);
  }
  return out;
}

function stitchSegmentsToPolylines(
  segments: readonly (readonly [SpatialPoint2D, SpatialPoint2D])[],
): readonly (readonly SpatialPoint2D[])[] {
  const result: SpatialPoint2D[][] = [];
  for (const [p0, p1] of segments) {
    const prev = result[result.length - 1];
    if (prev) {
      const tail = prev[prev.length - 1]!;
      if (Math.hypot(tail[0] - p0[0], tail[1] - p0[1]) <= 1e-4) {
        if (Math.hypot(tail[0] - p1[0], tail[1] - p1[1]) > 1e-6) {
          prev.push(p1);
        }
        continue;
      }
    }
    if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1e-6) {
      result.push([p0, p1]);
    }
  }
  return result;
}

/** Clip a polyline so all resulting sub-polylines stay INSIDE `bounds` (coastal capping). */
export function clipPolylineInsideBounds(
  points: readonly SpatialPoint2D[],
  bounds: SpatialBounds2D,
): readonly (readonly SpatialPoint2D[])[] {
  if (points.length < 2) return [];
  const kept: (readonly [SpatialPoint2D, SpatialPoint2D])[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const seg = clipSegmentInsideBounds(points[i]!, points[i + 1]!, bounds);
    if (seg) kept.push(seg);
  }
  return stitchSegmentsToPolylines(kept);
}

/**
 * Clip a polyline outside a list of cutout rectangles (Liang-Barsky).
 * Shared by SCM-04 FLOWING routing/capping AND SWS Multi-Map cutout filtering (Finding M-2).
 */
export function clipPolylineOutsideRects(
  points: readonly SpatialPoint2D[],
  rects: readonly SpatialBounds2D[],
): readonly (readonly SpatialPoint2D[])[] {
  if (points.length < 2) return [];
  if (rects.length === 0) return [points];

  let segments: (readonly [SpatialPoint2D, SpatialPoint2D])[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    segments.push([points[i]!, points[i + 1]!]);
  }
  for (const rect of rects) {
    const next: (readonly [SpatialPoint2D, SpatialPoint2D])[] = [];
    for (const [a, b] of segments) {
      for (const sub of clipSegmentOutsideRect(a, b, rect)) {
        next.push(sub);
      }
    }
    segments = next;
    if (segments.length === 0) break;
  }
  return stitchSegmentsToPolylines(segments);
}

// ─── FLOWING Re-Routing & Capping Against Changed Topography (SCM-04) ────────

function pointNearBoundary(p: SpatialPoint2D, b: SpatialBounds2D, tol = 2): boolean {
  return (
    Math.abs(p[0] - b.minX) <= tol ||
    Math.abs(p[0] - b.maxX) <= tol ||
    Math.abs(p[1] - b.minY) <= tol ||
    Math.abs(p[1] - b.maxY) <= tol
  );
}

function clampPointToBounds(p: SpatialPoint2D, b: SpatialBounds2D): SpatialPoint2D {
  return [
    round6(Math.max(b.minX, Math.min(b.maxX, p[0]))),
    round6(Math.max(b.minY, Math.min(b.maxY, p[1]))),
  ] as const;
}

/**
 * Re-route an active FLOWING entity when a landmass/carrier grows or shifts:
 *  - If an endpoint was anchored to the old coastline edge, extend it smoothly to the new coast.
 *  - If the topography shrank, cap the polyline cleanly to the updated bounds (never delete!).
 */
function reconcileFlowingAgainstGrownOrChangedBounds(
  flow: SpatialEntityNode,
  prevCarrierBounds: SpatialBounds2D,
  nextCarrierBounds: SpatialBounds2D,
): {
  readonly kind: 'reroute_flowing' | 'cap_flowing';
  readonly nextPolyline: readonly SpatialPoint2D[];
  readonly nextSegments: readonly (readonly SpatialPoint2D[])[];
  readonly nextBounds: SpatialBounds2D;
} | null {
  const sourceSegments: readonly (readonly SpatialPoint2D[])[] =
    flow.clippedSegmentsWorld && flow.clippedSegmentsWorld.length > 0
      ? flow.clippedSegmentsWorld.filter((seg) => seg.length >= 2)
      : flow.polylineWorld && flow.polylineWorld.length >= 2
        ? [flow.polylineWorld]
        : [];
  if (sourceSegments.length === 0) return null;

  const shrunk =
    nextCarrierBounds.minX > prevCarrierBounds.minX + SPATIAL_EPSILON ||
    nextCarrierBounds.maxX < prevCarrierBounds.maxX - SPATIAL_EPSILON ||
    nextCarrierBounds.minY > prevCarrierBounds.minY + SPATIAL_EPSILON ||
    nextCarrierBounds.maxY < prevCarrierBounds.maxY - SPATIAL_EPSILON;

  if (shrunk) {
    const clipped: (readonly SpatialPoint2D[])[] = [];
    for (const seg of sourceSegments) {
      for (const piece of clipPolylineInsideBounds(seg, nextCarrierBounds)) {
        clipped.push(piece);
      }
    }
    if (clipped.length > 0) {
      const main = clipped[0]!;
      const b = boundsFromPoints(clipped.flat()) ?? flow.boundsWorld;
      return {
        kind: 'cap_flowing',
        nextPolyline: main,
        nextSegments: clipped,
        nextBounds: b,
      };
    }
    // Fallback: clamp path along the surviving coastline edge so FLOWING is capped, never deleted
    const clamped = sourceSegments[0]!.map((pt) => clampPointToBounds(pt, nextCarrierBounds));
    const b = boundsFromPoints(clamped) ?? nextCarrierBounds;
    return {
      kind: 'cap_flowing',
      nextPolyline: clamped,
      nextSegments: [clamped],
      nextBounds: b,
    };
  }

  // Carrier grew: extend any endpoint sitting on an expanded edge to follow the new coastline
  let changed = false;
  const nextSegments: (readonly SpatialPoint2D[])[] = sourceSegments.map((seg) =>
    seg.map((pt, idx) => {
      const isEndpoint = idx === 0 || idx === seg.length - 1;
      if (!isEndpoint || !pointNearBoundary(pt, prevCarrierBounds)) return pt;
      let nx = pt[0];
      let ny = pt[1];
      if (Math.abs(pt[0] - prevCarrierBounds.minX) <= 2 && nextCarrierBounds.minX < prevCarrierBounds.minX) {
        nx = nextCarrierBounds.minX;
        changed = true;
      } else if (Math.abs(pt[0] - prevCarrierBounds.maxX) <= 2 && nextCarrierBounds.maxX > prevCarrierBounds.maxX) {
        nx = nextCarrierBounds.maxX;
        changed = true;
      }
      if (Math.abs(pt[1] - prevCarrierBounds.minY) <= 2 && nextCarrierBounds.minY < prevCarrierBounds.minY) {
        ny = nextCarrierBounds.minY;
        changed = true;
      } else if (Math.abs(pt[1] - prevCarrierBounds.maxY) <= 2 && nextCarrierBounds.maxY > prevCarrierBounds.maxY) {
        ny = nextCarrierBounds.maxY;
        changed = true;
      }
      return [round6(nx), round6(ny)] as const;
    }),
  );

  if (!changed) return null;
  const b = boundsFromPoints(nextSegments.flat()) ?? flow.boundsWorld;
  return {
    kind: 'reroute_flowing',
    nextPolyline: nextSegments[0]!,
    nextSegments,
    nextBounds: b,
  };
}

export { clampPointToBounds, reconcileFlowingAgainstGrownOrChangedBounds };
