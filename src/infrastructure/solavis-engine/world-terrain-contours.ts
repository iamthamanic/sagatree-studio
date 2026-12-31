/**
 * world-terrain-contours — Reusable Solavis GLSL helper for anti-aliased
 * topographic contour lines without consuming extra sampler2D units.
 * Location: src/infrastructure/solavis-engine/world-terrain-contours.ts
 */

export type SolavisTerrainContourConfig = {
  readonly minorInterval: number;
  readonly majorInterval: number;
  readonly minElevation: number;
  readonly minorOpacity: number;
  readonly majorOpacity: number;
  readonly darkLumThreshold: number;
};

export const DEFAULT_SOLAVIS_TERRAIN_CONTOUR_CONFIG: Readonly<SolavisTerrainContourConfig> = {
  minorInterval: 10,
  majorInterval: 50,
  minElevation: 0.05,
  minorOpacity: 0.34,
  majorOpacity: 0.72,
  darkLumThreshold: 0.22,
};

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(3) : '0.000';
}

/**
 * Generates pure GLSL `solavisApplyTerrainContours(baseRgb, wy, rawFw, enabled)`.
 * Callers must compute `rawFw = fwidth(wy)` outside non-uniform control flow.
 */
export function buildSolavisTerrainContourGlsl(
  config: Partial<SolavisTerrainContourConfig> = {},
): string {
  const c: SolavisTerrainContourConfig = { ...DEFAULT_SOLAVIS_TERRAIN_CONTOUR_CONFIG, ...config };
  return `
vec3 solavisApplyTerrainContours(vec3 baseRgb, float wy, float rawFw, float enabled) {
  if (enabled <= 0.5 || wy <= ${fmt(c.minElevation)}) return baseRgb;
  float slopeGate = smoothstep(0.002, 0.02, rawFw);
  float fw = max(rawFw, 0.001);
  float minorDist = abs(fract(wy / ${fmt(c.minorInterval)} + 0.5) - 0.5) * ${fmt(c.minorInterval)};
  float majorDist = abs(fract(wy / ${fmt(c.majorInterval)} + 0.5) - 0.5) * ${fmt(c.majorInterval)};
  float minorFade = 1.0 - smoothstep(${fmt(c.minorInterval * 0.18)}, ${fmt(c.minorInterval * 0.45)}, rawFw);
  float majorFade = 1.0 - smoothstep(${fmt(c.majorInterval * 0.18)}, ${fmt(c.majorInterval * 0.44)}, rawFw);
  float minorLine = (1.0 - smoothstep(fw * 0.45, fw * 1.35, minorDist)) * minorFade;
  float majorLine = (1.0 - smoothstep(fw * 0.85, fw * 2.15, majorDist)) * majorFade;
  float surfLum = dot(baseRgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 ink = surfLum < ${fmt(c.darkLumThreshold)} ? vec3(0.92, 0.86, 0.72) : vec3(0.08, 0.10, 0.12);
  float alpha = max(minorLine * ${fmt(c.minorOpacity)}, majorLine * ${fmt(c.majorOpacity)}) * slopeGate * clamp(enabled, 0.0, 1.0);
  return mix(baseRgb, ink, alpha);
}`;
}
