/**
 * terra-cona-volcano-relief — Pure deterministic stratovolcano relief for Der Fusai Vulkan (Marosan).
 * Location: src/domains/world/terra-cona/terra-cona-volcano-relief.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP.
 * Positioned directly on the northern volcanic peak of Marosan (`914.5, 352.7` on the
 * Original Terra Cona map). Outer radius (`34 wu`) stays cleanly clear of Shima Bay (`932.4, 434.0`).
 */
import { terraConaMapX, terraConaMapZ } from './terra-cona-hydrology';

export const FUSAI_VOLCANO_CENTER_X = terraConaMapX(914.5);
export const FUSAI_VOLCANO_CENTER_Z = terraConaMapZ(352.7);
export const FUSAI_VOLCANO_OUTER_RADIUS = 34;
export const FUSAI_VOLCANO_RIM_RADIUS = 6.2;
export const FUSAI_VOLCANO_RIM_HEIGHT = 27.5;
export const FUSAI_VOLCANO_CALDERA_DEPTH = 10.2;

function smooth01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Shared radial fluted ridge offset used by both terrain relief and the 3D volcano cone mesh. */
export function sampleFusaiFluteOffset(dx: number, dz: number): number {
  const dist = Math.hypot(dx, dz);
  const outer = FUSAI_VOLCANO_OUTER_RADIUS;
  if (dist >= outer || dist <= FUSAI_VOLCANO_RIM_RADIUS * 1.05) return 0;
  const angle = Math.atan2(dz, dx);
  const t = dist / outer;
  const innerFade = smooth01((dist - FUSAI_VOLCANO_RIM_RADIUS * 1.05) / (FUSAI_VOLCANO_RIM_RADIUS * 1.2));
  const flankMask = innerFade * (1 - smooth01((t - 0.72) / 0.28));
  return (
    (Math.cos(angle * 5 + 0.4) * 0.55 + Math.sin(angle * 8 - 1.1) * 0.3 + Math.cos(angle * 13 + 0.9) * 0.15) *
    flankMask *
    2.4
  );
}

/** Target stratovolcano height above sea level at local offset `(dx, dz)` from the center. */
export function sampleFusaiVolcanoTargetHeight(dx: number, dz: number): number {
  const dist = Math.hypot(dx, dz);
  const outer = FUSAI_VOLCANO_OUTER_RADIUS;
  if (dist >= outer) return 0;
  const t = dist / outer;
  const cone = Math.pow(1 - t, 1.58) * FUSAI_VOLCANO_RIM_HEIGHT + sampleFusaiFluteOffset(dx, dz);
  const craterT = dist < FUSAI_VOLCANO_RIM_RADIUS ? 1 - smooth01(dist / FUSAI_VOLCANO_RIM_RADIUS) : 0;
  return cone - craterT * craterT * FUSAI_VOLCANO_CALDERA_DEPTH;
}

/**
 * Raises the northern tip of Marosan (`geo-fusai`) into a fluted stratovolcano cone
 * with a recessed summit caldera bowl. Leaves all points outside `FUSAI_VOLCANO_OUTER_RADIUS`
 * untouched.
 */
export function applyTerraConaVolcanoRelief(elev: number, x: number, z: number): number {
  const dx = x - FUSAI_VOLCANO_CENTER_X;
  const dz = z - FUSAI_VOLCANO_CENTER_Z;
  const distSq = dx * dx + dz * dz;
  const outer = FUSAI_VOLCANO_OUTER_RADIUS;
  if (distSq >= outer * outer) return elev;

  const t = Math.sqrt(distSq) / outer;
  const rimEdge = smooth01(1 - (t - 0.84) / 0.16);
  const target = sampleFusaiVolcanoTargetHeight(dx, dz);
  const blended = elev * (1 - rimEdge) + Math.max(elev, target) * rimEdge;
  return blended > elev ? blended : elev;
}
