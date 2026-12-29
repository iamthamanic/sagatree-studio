/**
 * world-terrain-scree — Reusable Solavis GLSL helper for mid-slope bare-earth
 * and scree blending without consuming extra sampler2D units.
 * Location: src/infrastructure/solavis-engine/world-terrain-scree.ts
 */

export type SolavisTerrainScreeConfig = {
  readonly slopeOnsetStart: number;
  readonly slopeOnsetEnd: number;
  readonly slopeFadeStart: number;
  readonly slopeFadeEnd: number;
  readonly rockBlendRatio: number;
  readonly layerWeight: number;
};

export const DEFAULT_SOLAVIS_TERRAIN_SCREE_CONFIG: Readonly<SolavisTerrainScreeConfig> = {
  slopeOnsetStart: 0.09,
  slopeOnsetEnd: 0.16,
  slopeFadeStart: 0.18,
  slopeFadeEnd: 0.28,
  rockBlendRatio: 0.52,
  layerWeight: 0.62,
};

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(3) : '0.000';
}

/**
 * Generates pure GLSL functions for mid-slope scree mask calculation and color blending.
 * Zero extra `sampler2D` bindings.
 */
export function buildSolavisTerrainScreeGlsl(
  config: Partial<SolavisTerrainScreeConfig> = {},
): string {
  const c: SolavisTerrainScreeConfig = { ...DEFAULT_SOLAVIS_TERRAIN_SCREE_CONFIG, ...config };
  return `
float solavisComputeScreeBand(float slopeAmt, float midNoise, float isSnow, float isSand) {
  return smoothstep(${fmt(c.slopeOnsetStart)}, ${fmt(c.slopeOnsetEnd)}, slopeAmt)
    * (1.0 - smoothstep(${fmt(c.slopeFadeStart)}, ${fmt(c.slopeFadeEnd)}, slopeAmt))
    * (0.55 + 0.45 * midNoise)
    * (1.0 - isSnow * 0.75)
    * (1.0 - isSand * 0.65);
}
vec3 solavisBlendScree(vec3 ground, vec3 soilPbr, vec3 rockPbr, float screeBand) {
  vec3 screeCol = mix(soilPbr, rockPbr, ${fmt(c.rockBlendRatio)});
  return mix(ground, screeCol, screeBand * ${fmt(c.layerWeight)});
}`;
}
