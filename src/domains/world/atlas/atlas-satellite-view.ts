/**
 * atlas-satellite-view — Pure-domain synthetic satellite top-down view contract (ATL3-C01 / #1299).
 * Location: src/domains/world/atlas/atlas-satellite-view.ts
 *
 * Pure domain — NO React, NO Three.js, NO DOM, NO Host SDK (BR-005).
 *
 * Governs calibrated ground-span presets (1000m / 200m / 30m), top-down fog/water/shadow/grid
 * render profiles over the SAME canonical 3D world scene, and cross-mode feature/AuthZ parity.
 */
import { ATLAS_HEIGHT_MAX } from './atlas-heightfield';
import type { AtlasMapScale } from './atlas-map-pins';

export type AtlasSatelliteCameraMode = 'ortho-topdown' | 'diorama-oblique' | 'perspective';

export type AtlasSatelliteCalibratedPreset = {
  readonly id: 'sat-1000m' | 'sat-200m' | 'sat-30m';
  readonly targetGroundMeters: number;
  readonly labelDe: string;
  readonly fallbackSpanWu: number;
};

/**
 * Canonical calibrated ground-span presets required by ATL3-C01 (#1299) A/B checks.
 * In `ortho-topdown`, visible ground height is exact `2 * spanWu`, so
 * `spanWu = targetGroundMeters / (2 * metersPerUnit)`.
 */
export const ATLAS_SATELLITE_CALIBRATED_PRESETS: readonly AtlasSatelliteCalibratedPreset[] = [
  { id: 'sat-1000m', targetGroundMeters: 1000, labelDe: '1000 m', fallbackSpanWu: 500 },
  { id: 'sat-200m', targetGroundMeters: 200, labelDe: '200 m', fallbackSpanWu: 100 },
  { id: 'sat-30m', targetGroundMeters: 30, labelDe: '30 m', fallbackSpanWu: 15 },
];

export type AtlasSatelliteSpanResolution = {
  readonly spanWu: number;
  readonly calibrated: boolean;
  readonly groundMeters: number | null;
  readonly fallbackReason: 'none' | 'uncalibrated' | 'invalid-target';
};

function clampNumber(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value === Infinity) return max;
  if (value === -Infinity) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Derive orthographic camera half-height (`spanWu`) for a target visible vertical ground span
 * in meters using persisted `metersPerUnit`. NEVER invents meters when uncalibrated.
 */
export function resolveAtlasSatelliteSpanForMeters(
  targetGroundMeters: number,
  metersPerUnit: number | null | undefined,
  fallbackSpanWu = 200,
): AtlasSatelliteSpanResolution {
  const safeFallback =
    typeof fallbackSpanWu === 'number' && Number.isFinite(fallbackSpanWu)
      ? clampNumber(fallbackSpanWu, 0.08, 2400)
      : 200;
  if (!Number.isFinite(targetGroundMeters) || targetGroundMeters <= 0) {
    return {
      spanWu: safeFallback,
      calibrated: false,
      groundMeters: null,
      fallbackReason: 'invalid-target',
    };
  }
  if (
    typeof metersPerUnit !== 'number' ||
    !Number.isFinite(metersPerUnit) ||
    metersPerUnit <= 0
  ) {
    return {
      spanWu: safeFallback,
      calibrated: false,
      groundMeters: null,
      fallbackReason: 'uncalibrated',
    };
  }
  const denom = 2 * metersPerUnit;
  if (!Number.isFinite(denom) || denom <= 0) {
    return {
      spanWu: safeFallback,
      calibrated: false,
      groundMeters: null,
      fallbackReason: 'invalid-target',
    };
  }
  const rawSpan = targetGroundMeters / denom;
  if (!Number.isFinite(rawSpan) && rawSpan !== Infinity) {
    return {
      spanWu: safeFallback,
      calibrated: false,
      groundMeters: null,
      fallbackReason: 'invalid-target',
    };
  }
  const clampedSpan = clampNumber(rawSpan, 0.08, 2400);
  const computedMeters = clampedSpan * denom;
  if (!Number.isFinite(computedMeters) || computedMeters <= 0) {
    return {
      spanWu: safeFallback,
      calibrated: false,
      groundMeters: null,
      fallbackReason: 'invalid-target',
    };
  }
  return {
    spanWu: clampedSpan,
    calibrated: true,
    groundMeters: computedMeters,
    fallbackReason: 'none',
  };
}

export type AtlasSatelliteRenderProfileInput = {
  readonly mode: AtlasSatelliteCameraMode;
  readonly span: number;
  readonly aspect: number;
  readonly distance: number;
  readonly indoor: boolean;
  readonly maxTerrainElevation?: number;
  readonly focusElevation?: number;
  readonly mapScale?: AtlasMapScale;
};

export type AtlasSatelliteRenderProfile = {
  readonly isTopDown: boolean;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly fogExpDensity: number;
  /** `1` in `ortho-topdown`, `0` otherwise — suppresses horizon tinting & corner melt. */
  readonly waterTopDownFactor: number;
  /** `1` in `ortho-topdown`, `0` otherwise — keeps outer meadow pixels crisp straight-down. */
  readonly meadowTopDownFactor: number;
  readonly shadowHalf: number;
  readonly sunDist: number;
  readonly shadowNear: number;
  readonly shadowFar: number;
  readonly shadowNormalBias: number;
  readonly gridElevationY: number;
};

/**
 * Pure renderer-neutral camera/atmosphere/shadow/grid profile shared by `atlas-three-camera`
 * and `atlas-three-runtime`.
 *
 * - In `ortho-topdown`:
 *   - Fog is strongly attenuated (`0.015 / d` outdoor, `0.04 / d` indoor) so PBR textures and
 *     directional shadows remain high-contrast without uniform ~14% washout.
 *   - Shadow frustum covers the FULL visible aspect-aware rectangle (`max(span, span * aspect) * 1.08`,
 *     capped at `1150` outdoor / `78` indoor) so 16:10 / 16:9 screens show zero cutoff corners.
 *   - Tactical grid elevation clears Dornhain / world terrain peaks instead of sinking underground.
 * - In `diorama-oblique` and `perspective`: preserves exact baseline atmosphere & shadow formulas.
 */
export function resolveAtlasSatelliteRenderProfile(
  input: AtlasSatelliteRenderProfileInput,
): AtlasSatelliteRenderProfile {
  const isTopDown = input.mode === 'ortho-topdown';
  const safeSpan = clampNumber(input.span, 0.08, 3600);
  const safeAspect = clampNumber(input.aspect, 0.25, 4.0);
  const d = Math.max(80, Number.isFinite(input.distance) ? input.distance : 80);
  const maxElev = Number.isFinite(input.maxTerrainElevation)
    ? Math.max(0, input.maxTerrainElevation!)
    : 0;
  const focusElev = Number.isFinite(input.focusElevation) ? input.focusElevation! : 0;

  const fogNear = input.indoor ? d * 1.15 : d * 1.1;
  const fogFar = input.indoor ? d * 4.2 : d * 7.0;
  const fogExpDensity = isTopDown
    ? input.indoor
      ? 0.04 / d
      : 0.015 / d
    : input.indoor
      ? 0.2 / d
      : 0.155 / d;

  const shadowCap = input.indoor ? 78 : isTopDown ? 1600 : 680;
  // Diagonal half-extent covers the full viewport under ANY yaw or directional sun rotation.
  const rawShadowHalf = isTopDown
    ? Math.hypot(safeSpan, safeSpan * safeAspect) * 1.05
    : safeSpan * 1.55;
  const shadowHalf = clampNumber(rawShadowHalf, 1.4, shadowCap);
  const sunDist = isTopDown
    ? Math.max(18, shadowHalf * 2.1, maxElev * 3 + 40)
    : Math.max(12, shadowHalf * 2.1, maxElev * 2.6 + 40);
  const shadowNear = Math.max(0.5, sunDist * 0.08);
  const shadowFar = isTopDown
    ? Math.max(80, sunDist * 3.2 + maxElev * 2)
    : Math.max(40, sunDist * 3.0 + maxElev * 2);
  const shadowNormalBias = clampNumber(shadowHalf * 0.0007, 0.002, 0.028);

  const baseGridY = input.mapScale === 'world' ? 2.2 : 0.72;
  const focusClearance = input.mapScale === 'world' ? 1.2 : 0.5;
  const rawGridY = isTopDown
    ? Math.max(baseGridY, focusElev + focusClearance, maxElev + 0.65)
    : Math.max(baseGridY, focusElev + (input.mapScale === 'world' ? 0.6 : 0.35));
  const gridElevationY = clampNumber(rawGridY, baseGridY, ATLAS_HEIGHT_MAX + 5);

  return {
    isTopDown,
    fogNear,
    fogFar,
    fogExpDensity,
    waterTopDownFactor: isTopDown ? 1 : 0,
    meadowTopDownFactor: isTopDown ? 1 : 0,
    shadowHalf,
    sunDist,
    shadowNear,
    shadowFar,
    shadowNormalBias,
    gridElevationY,
  };
}

export type AtlasSatelliteFeatureEntry = {
  readonly id: string;
  readonly authority: 'canonical' | 'suggestive' | 'atmospheric';
  readonly gmOnly?: boolean;
};

export type AtlasSatelliteModeSnapshot = {
  readonly mode: AtlasSatelliteCameraMode;
  readonly focusX: number;
  readonly focusZ: number;
  readonly yawRad: number;
  readonly span: number;
  readonly pitchRad: number;
  readonly clearRootCount: number;
  readonly features: readonly AtlasSatelliteFeatureEntry[];
};

export type AtlasSatelliteModeParityInput = {
  readonly reference: AtlasSatelliteModeSnapshot;
  readonly candidates: readonly AtlasSatelliteModeSnapshot[];
  readonly isPlayerView: boolean;
  readonly positionEpsilon?: number;
  readonly angleEpsilon?: number;
  readonly spanEpsilon?: number;
};

export type AtlasSatelliteModeParityReport = {
  readonly ok: boolean;
  readonly deltaCount: number;
  readonly missingCanonicalIds: readonly string[];
  readonly extraCanonicalIds: readonly string[];
  readonly clearRootViolations: number;
  readonly unauthorizedGmLeaks: readonly string[];
  readonly nonCanonicalPromotions: readonly string[];
  readonly cameraDriftModes: readonly AtlasSatelliteCameraMode[];
  readonly topDownPitchViolations: readonly AtlasSatelliteCameraMode[];
};

function canonicalIdSet(features: readonly AtlasSatelliteFeatureEntry[]): Set<string> {
  const out = new Set<string>();
  for (const f of features) {
    if (f.authority === 'canonical') out.add(f.id);
  }
  return out;
}

/**
 * Verify that `ortho-topdown`, `diorama-oblique`, and `perspective` render the EXACT same
 * canonical world scene without root resets, GM-secret leaks, suggestive-as-canon promotions,
 * or camera focus/yaw/span drift.
 */
function countClearRootViolations(count: number): number {
  if (!Number.isFinite(count) || count < 0) return 1;
  return count > 0 ? Math.trunc(count) : 0;
}

export function evaluateAtlasSatelliteModeParity(
  input: AtlasSatelliteModeParityInput,
): AtlasSatelliteModeParityReport {
  const posEps =
    input.positionEpsilon !== undefined && Number.isFinite(input.positionEpsilon) && input.positionEpsilon >= 0
      ? input.positionEpsilon
      : 0.05;
  const angEps =
    input.angleEpsilon !== undefined && Number.isFinite(input.angleEpsilon) && input.angleEpsilon >= 0
      ? input.angleEpsilon
      : 0.01;
  const spanEps =
    input.spanEpsilon !== undefined && Number.isFinite(input.spanEpsilon) && input.spanEpsilon >= 0
      ? input.spanEpsilon
      : 0.05;

  const refCanon = canonicalIdSet(input.reference.features);
  const missingCanonical = new Set<string>();
  const extraCanonical = new Set<string>();
  const unauthorizedLeaks = new Set<string>();
  const nonCanonicalPromotions = new Set<string>();
  const cameraDriftModes: AtlasSatelliteCameraMode[] = [];
  const topDownPitchViolations: AtlasSatelliteCameraMode[] = [];
  let clearRootViolations = countClearRootViolations(input.reference.clearRootCount);

  const allSnapshots: readonly AtlasSatelliteModeSnapshot[] = [
    input.reference,
    ...input.candidates,
  ];
  for (const snap of allSnapshots) {
    for (const f of snap.features) {
      if (input.isPlayerView && f.gmOnly === true) {
        unauthorizedLeaks.add(f.id);
      }
      if (f.authority === 'canonical' && f.id.startsWith('scat-')) {
        nonCanonicalPromotions.add(f.id);
      }
    }
    if (
      snap.mode === 'ortho-topdown' &&
      (!Number.isFinite(snap.pitchRad) || Math.abs(snap.pitchRad - Math.PI / 2) > 1e-3)
    ) {
      if (!topDownPitchViolations.includes(snap.mode)) {
        topDownPitchViolations.push(snap.mode);
      }
    }
  }

  for (const cand of input.candidates) {
    clearRootViolations += countClearRootViolations(cand.clearRootCount);
    const candCanon = canonicalIdSet(cand.features);
    for (const id of refCanon) {
      if (!candCanon.has(id)) missingCanonical.add(id);
    }
    for (const id of candCanon) {
      if (!refCanon.has(id)) extraCanonical.add(id);
    }
    const cameraFinite =
      Number.isFinite(cand.focusX) &&
      Number.isFinite(input.reference.focusX) &&
      Number.isFinite(cand.focusZ) &&
      Number.isFinite(input.reference.focusZ) &&
      Number.isFinite(cand.span) &&
      Number.isFinite(input.reference.span) &&
      Number.isFinite(cand.yawRad) &&
      Number.isFinite(input.reference.yawRad);
    let drifted = !cameraFinite;
    if (cameraFinite) {
      const dx = Math.abs(cand.focusX - input.reference.focusX);
      const dz = Math.abs(cand.focusZ - input.reference.focusZ);
      const dSpan = Math.abs(cand.span - input.reference.span);
      const rawDYaw = Math.abs(cand.yawRad - input.reference.yawRad) % (Math.PI * 2);
      const dYaw = Math.min(rawDYaw, Math.PI * 2 - rawDYaw);
      drifted = dx > posEps || dz > posEps || dSpan > spanEps || dYaw > angEps;
    }
    if (drifted && !cameraDriftModes.includes(cand.mode)) {
      cameraDriftModes.push(cand.mode);
    }
  }

  const missingCanonicalIds = [...missingCanonical].sort();
  const extraCanonicalIds = [...extraCanonical].sort();
  const unauthorizedGmLeaks = [...unauthorizedLeaks].sort();
  const promotionIds = [...nonCanonicalPromotions].sort();
  const deltaCount = missingCanonicalIds.length + extraCanonicalIds.length;

  const ok =
    deltaCount === 0 &&
    clearRootViolations === 0 &&
    unauthorizedGmLeaks.length === 0 &&
    promotionIds.length === 0 &&
    cameraDriftModes.length === 0 &&
    topDownPitchViolations.length === 0;

  return {
    ok,
    deltaCount,
    missingCanonicalIds,
    extraCanonicalIds,
    clearRootViolations,
    unauthorizedGmLeaks,
    nonCanonicalPromotions: promotionIds,
    cameraDriftModes,
    topDownPitchViolations,
  };
}
