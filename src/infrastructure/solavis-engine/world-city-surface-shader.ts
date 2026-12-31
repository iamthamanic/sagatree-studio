/**
 * world-city-surface-shader — Shared Solavis GLSL snippets for zero-extra-sampler
 * cobblestone city ground (`aCitySurface`) and local carved city water depth (`uCityWaterHeightTex`).
 * Location: src/infrastructure/solavis-engine/world-city-surface-shader.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */

export const SOLAVIS_CITY_GROUND_VERTEX_DECL_GLSL = /* glsl */ `
attribute vec4 aCitySurface;
varying vec4 vCitySurface;
`;

export const SOLAVIS_CITY_GROUND_VERTEX_ASSIGN_GLSL = /* glsl */ `
vCitySurface = aCitySurface;
`;

export const SOLAVIS_CITY_GROUND_FRAGMENT_DECL_GLSL = /* glsl */ `
varying vec4 vCitySurface;
`;

/**
 * Generates fragment GLSL that blends tiled CC0 cobblestone (`uPbrCobble`, ZERO extra
 * sampler2D units!) across the built city area, darker higher-contrast streets, grassy parks,
 * and damp canal/lake beds.
 */
export function buildSolavisCityGroundFragmentGlsl(): string {
  return /* glsl */ `
float solavisCityMask = clamp(vCitySurface.x, 0.0, 1.0);
float solavisStreetMask = clamp(vCitySurface.y, 0.0, 1.0);
float solavisParkMask = clamp(vCitySurface.z, 0.0, 1.0);
float solavisBedMask = clamp(vCitySurface.w, 0.0, 1.0);
if ((solavisCityMask > 0.01 || solavisParkMask > 0.01 || solavisBedMask > 0.01) && isCliff < 0.72) {
  vec3 cityTint = uTerraConaCityGroundTint;
  vec3 cobbleBase = cityTint * (0.76 + 0.24 * micro);
  if (uPbrReady > 0.5) {
    // Tight world-space cobblestone tiling calibrated for street-level readability.
    vec3 rawCobble = sampleDualScale(uPbrCobble, wp, 0.34, smoothstep(0.20, 0.80, macro));
    float cLum = dot(rawCobble, vec3(0.2126, 0.7152, 0.0722));
    vec3 warmGray = mix(vec3(0.36, 0.34, 0.31), cityTint * 0.78, 0.42);
    cobbleBase = mix(warmGray * (0.72 + 0.56 * cLum), rawCobble * mix(vec3(0.95), cityTint * 1.15, 0.35), 0.62);
  }
  float blockVar = 0.90 + 0.14 * mid + 0.06 * (fine - 0.5);
  float cityDryGate = smoothstep(-0.08, 0.38, wy) * (1.0 - solavisBedMask * 0.95);
  pbrGround = mix(pbrGround, cobbleBase * blockVar, solavisCityMask * cityDryGate * 0.96);
  // Darker, crisp high-contrast street paving directly inside the terrain shader.
  if (solavisStreetMask > 0.02) {
    vec3 streetCol = cobbleBase * vec3(0.56, 0.55, 0.53);
    pbrGround = mix(pbrGround, streetCol, solavisStreetMask * cityDryGate * 0.88);
  }
  // Parks stay lush green grass instead of being flattened into cobblestone.
  if (solavisParkMask > 0.02) {
    pbrGround = mix(pbrGround, grassPbr * 1.04, solavisParkMask * cityDryGate * 0.92);
  }
  // Carved canal/lake beds darken subtly so water depth reads clearly through transparency.
  if (solavisBedMask > 0.02) {
    vec3 bedTint = vec3(0.11, 0.18, 0.19) * (0.85 + 0.25 * micro);
    pbrGround = mix(pbrGround, bedTint, solavisBedMask * 0.82);
  }
}
`;
}

/**
 * Generates GLSL uniform declarations + local carved-city height override helper for the
 * single animated Solavis water shader (`WATER_FRAGMENT`). Uses 1 dedicated sampler unit
 * (water shader currently uses 2/16 samplers -> 3/16 total).
 */
export function buildSolavisCityWaterDepthGlsl(): string {
  return /* glsl */ `
uniform sampler2D uCityWaterHeightTex;
uniform float uCityWaterActive;
uniform vec4 uCityWaterBounds;
vec2 solavisSampleCityWaterHeight(vec2 worldXZ, vec2 fallbackRG) {
  if (uCityWaterActive < 0.5 || uCityWaterBounds.z <= 0.001 || uCityWaterBounds.w <= 0.001) {
    return fallbackRG;
  }
  vec2 cuv = (worldXZ - uCityWaterBounds.xy) / uCityWaterBounds.zw;
  if (cuv.x < 0.0 || cuv.x > 1.0 || cuv.y < 0.0 || cuv.y > 1.0) {
    return fallbackRG;
  }
  float edge = min(min(cuv.x, 1.0 - cuv.x), min(cuv.y, 1.0 - cuv.y));
  vec3 cityRGB = texture2D(uCityWaterHeightTex, cuv).rgb;
  // Blend strictly by the organic radial carver weight in B (never a hard square UV rectangle!).
  float blend = smoothstep(0.0, 0.14, edge) * clamp(cityRGB.b, 0.0, 1.0);
  return mix(fallbackRG, cityRGB.rg, blend);
}
`;
}
