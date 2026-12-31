/**
 * city-world-obb-layout — Strict SAT OBB overlap checks & realistic asset scaling
 * from actual post-normalization GLB extents (eliminates double-scaled landmarks & house overlaps).
 * Location: src/domains/world/city-blueprint/city-world-obb-layout.ts
 *
 * Pure domain module: zero React, Three.js, DOM, or HTTP imports.
 */

export type OrientedBox2D = {
  readonly id?: string;
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly isLandmark?: boolean;
};

export type AssetExtent3D = {
  readonly extentX: number;
  readonly extentY: number;
  readonly extentZ: number;
};

const ARCH_GATE_ASSET_IDS = new Set([
  'p7-lm-dornell-gate',
  'euro-triumph-gate-v1',
  'p2-jp-torii-grand',
  'p3-st-fortress-gate',
  'p7-ork-spiked-gate',
]);

export function isArchGateAssetId(assetId: string): boolean {
  return ARCH_GATE_ASSET_IDS.has(assetId);
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap test with zero shrink factor.
 * A positive `gapWu` enforces clean breathing room between neighboring buildings.
 */
export function obbsOverlapStrict(
  a: OrientedBox2D,
  b: OrientedBox2D,
  gapWu = 0.06,
): boolean {
  const dx = b.wx - a.wx;
  const dz = b.wz - a.wz;
  const ahw = Math.max(0.05, a.halfW) + gapWu * 0.5;
  const ahd = Math.max(0.05, a.halfD) + gapWu * 0.5;
  const bhw = Math.max(0.05, b.halfW) + gapWu * 0.5;
  const bhd = Math.max(0.05, b.halfD) + gapWu * 0.5;

  // Fast bounding-circle reject
  const rA = Math.hypot(ahw, ahd);
  const rB = Math.hypot(bhw, bhd);
  if (dx * dx + dz * dz >= (rA + rB) * (rA + rB)) return false;

  const ca = Math.cos(a.rotRad);
  const sa = Math.sin(a.rotRad);
  const cb = Math.cos(b.rotRad);
  const sb = Math.sin(b.rotRad);

  const axX = ca;
  const axZ = -sa;
  const azX = sa;
  const azZ = ca;
  const bxX = cb;
  const bxZ = -sb;
  const bzX = sb;
  const bzZ = cb;

  // Test all 4 separating axes
  const axes: ReadonlyArray<readonly [number, number]> = [
    [axX, axZ],
    [azX, azZ],
    [bxX, bxZ],
    [bzX, bzZ],
  ];
  for (const [ux, uz] of axes) {
    const dist = Math.abs(dx * ux + dz * uz);
    const projA = ahw * Math.abs(axX * ux + axZ * uz) + ahd * Math.abs(azX * ux + azZ * uz);
    const projB = bhw * Math.abs(bxX * ux + bxZ * uz) + bhd * Math.abs(bzX * ux + bzZ * uz);
    if (dist >= projA + projB) return false;
  }
  return true;
}

/**
 * Computes realistic uniform scale from real normalized GLB extents (`extentX`, `extentZ`)
 * and the desired world blueprint footprint (`targetWidthWu`, `targetDepthWu`).
 *
 * Fixes the historical double-scaling bug where `landmark` GLBs (already normalized to `4.8 wu`)
 * were multiplied again by `targetScale = Math.max(1.15, Math.min(3.1, lw * 0.62))` → `12..15 wu`!
 */
export function computeRealisticAssetScale(args: {
  readonly assetId: string;
  readonly isLandmark: boolean;
  readonly targetWidthWu: number;
  readonly targetDepthWu: number;
  readonly floors?: number;
  readonly worldDiameter: number;
  readonly actualExtent?: AssetExtent3D | null;
  readonly overrideScale?: number;
}): {
  readonly scale: number;
  readonly halfW: number;
  readonly halfD: number;
} {
  const { assetId, isLandmark, worldDiameter, actualExtent } = args;
  const ov =
    typeof args.overrideScale === 'number' && Number.isFinite(args.overrideScale) && args.overrideScale > 0
      ? args.overrideScale
      : 1;

  // Fallback pre-load normalized dimensions matching `normalizeMergedAssetParts`
  const normMax = isLandmark ? 4.8 : 3.4;
  const extX = Math.max(0.25, actualExtent?.extentX ?? normMax * 0.85);
  const extZ = Math.max(0.25, actualExtent?.extentZ ?? normMax * 0.72);
  const maxExt = Math.max(extX, extZ, 0.25);

  const cityNorm = Math.max(0.65, Math.min(1.45, worldDiameter / 96));

  let desiredMaxWu: number;
  if (isArchGateAssetId(assetId)) {
    // Triumph arches & gates stay proportional over avenues instead of crushing neighbor blocks.
    const clampedBp = Math.max(2.4, Math.min(3.8, Math.max(args.targetWidthWu, args.targetDepthWu) * 0.85));
    desiredMaxWu = Math.min(4.2 * cityNorm, clampedBp * 1.08);
  } else if (isLandmark) {
    const bpFoot = Math.max(args.targetWidthWu, args.targetDepthWu);
    desiredMaxWu = Math.max(2.6 * cityNorm, Math.min(6.4 * cityNorm, bpFoot * 1.05));
  } else {
    const floors = Math.max(1, Math.min(5, Number.isFinite(args.floors) ? (args.floors as number) : 2));
    const floorBoost = 0.86 + (floors - 2) * 0.06;
    const bpFoot = Math.max(args.targetWidthWu, args.targetDepthWu);
    desiredMaxWu = Math.max(1.15, Math.min(2.25 * cityNorm, Math.max(bpFoot * 1.02, 1.55 * cityNorm) * floorBoost));
  }

  const baseScale = desiredMaxWu / maxExt;
  const scale = Math.max(0.18, Math.min(2.4, baseScale)) * ov;
  return {
    scale,
    halfW: extX * scale * 0.5,
    halfD: extZ * scale * 0.5,
  };
}

/**
 * Counts strict SAT OBB overlaps across a placed list of city buildings/landmarks.
 * Arch gates are excluded from intersecting dry road centerlines, only checked against buildings.
 */
export function countCityObbOverlaps(
  boxes: readonly OrientedBox2D[],
  gapWu = 0,
): number {
  let overlaps = 0;
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]!;
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (obbsOverlapStrict(a, boxes[j]!, gapWu)) {
        overlaps += 1;
      }
    }
  }
  return overlaps;
}

export function assertZeroCityObbOverlaps(
  boxes: readonly OrientedBox2D[],
  label: string,
  gapWu = 0,
): void {
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]!;
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j]!;
      if (obbsOverlapStrict(a, b, gapWu)) {
        throw new Error(
          `[city-world-obb-layout] Overlap in ${label}: ${a.id ?? i} <-> ${b.id ?? j}`,
        );
      }
    }
  }
}

/** Builds clean collision OBBs for Third-Person sliding & self-test assertions. */
export function collectPlacedCityObbs(
  entries: ReadonlyArray<{
    readonly id: string;
    readonly wx: number;
    readonly wz: number;
    readonly rotRad: number;
    readonly halfW: number;
    readonly halfD: number;
    readonly isLandmark?: boolean;
  }>,
): OrientedBox2D[] {
  return entries.map((e) => ({
    id: e.id,
    wx: e.wx,
    wz: e.wz,
    rotRad: e.rotRad,
    halfW: e.halfW,
    halfD: e.halfD,
    ...(e.isLandmark ? { isLandmark: true } : {}),
  }));
}
