/**
 * atlas-three-terrain-shader — Unreal/RAGE multi-layer PBR terrain splatting shader.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts
 *
 * Drives full CC0-1.0 PBR albedo, normal & roughness channels across:
 *   - grass / meadow, forest / soil, wet coastal sand,
 *   - triplanar steep cliff & alpine rock (zero UV stretching),
 *   - cobblestone urban hub aprons,
 *   - alpine snow & Tomarak volcanic basalt (scaled by TERRA_CONA_WORLD_SCALE),
 *   - macro+micro domain-warped breakup noise (zero visible tiling),
 *   - subtle grazing Fresnel rim light (#1429 #9) on cliffs & mountain ridges.
 */
import * as THREE from 'three';
import {
  resolveAtlasMaterialQualityTier,
  type AtlasGraphicsPresetId,
} from '../../../domains/world/atlas';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  FUSAI_VOLCANO_OUTER_RADIUS,
  TERRA_CONA_POLITICAL_MAP_SIZE,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_SCALE,
  terraConaMapX,
  terraConaMapZ,
} from '../../../domains/world/terra-cona';
import { buildSolavisTerrainScreeGlsl } from '../../solavis-engine';
import {
  FALLBACK_HEIGHT_TOLERANCE,
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  MAX_FALLBACK_REFINEMENTS,
  type TerraConaTerrainUniforms,
  type TerrainFallbackMask,
} from './atlas-three-world-terrain-geometry';

const TOMARAK_X = terraConaMapX(670).toFixed(1);
const TOMARAK_Z = terraConaMapZ(362).toFixed(1);
const TOMARAK_R0 = (80 * TERRA_CONA_WORLD_SCALE).toFixed(1);
const TOMARAK_R1 = (125 * TERRA_CONA_WORLD_SCALE).toFixed(1);
const FUSAI_X = FUSAI_VOLCANO_CENTER_X.toFixed(1);
const FUSAI_Z = FUSAI_VOLCANO_CENTER_Z.toFixed(1);
const FUSAI_R0 = (FUSAI_VOLCANO_OUTER_RADIUS * 0.38).toFixed(1);
const FUSAI_R1 = (FUSAI_VOLCANO_OUTER_RADIUS * 1.24).toFixed(1);

export function enhanceWorldTerrainMaterial(
  base: THREE.MeshStandardMaterial,
  fallbackMask?: TerrainFallbackMask,
  presetId: AtlasGraphicsPresetId = 'balanced',
  terraCona?: TerraConaTerrainUniforms,
  contourLinesUniform?: { value: number },
): THREE.MeshStandardMaterial {
  const mat = base.clone();
  mat.vertexColors = true;
  const enableDetailShader = resolveAtlasMaterialQualityTier(presetId).enableTerrainDetailShader;
  const effectiveContourUniform = contourLinesUniform ?? { value: 0 };
  if (terraCona) {
    // Clear inherited base grass maps so Terra Cona binds its own multi-layer PBR albedo,
    // normal & roughness uniforms cleanly within the 16-unit WebGL2 fragment sampler budget
    // (worst-case high LOD0: 9 custom + 1 fallbackHeight + 1 cloudShadow + 1 PMREM + 3 CSM = 15/16).
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.envMapIntensity = 1.05;
  } else if (base.normalMap || base.roughnessMap) {
    mat.normalMap = base.normalMap;
    mat.roughnessMap = base.roughnessMap;
  }
  mat.roughness = 0.88;
  mat.metalness = 0.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uContourLines = effectiveContourUniform;
    if (terraCona) {
      shader.uniforms.uTerraConaActive = terraCona.active;
      shader.uniforms.uTerraConaSpan = terraCona.span;
      shader.uniforms.uTerraConaCityHub = terraCona.cityHub;
      shader.uniforms.uTerraConaCityGroundTint = terraCona.cityGroundTint;
      shader.uniforms.uTerraConaPolitical = terraCona.political;
      shader.uniforms.uTerraConaPoliticalMap = terraCona.politicalMap;
      shader.uniforms.uTerraConaPoliticalReady = terraCona.politicalReady;
      shader.uniforms.uPbrGrass = terraCona.pbrGrass;
      shader.uniforms.uPbrForest = terraCona.pbrForest;
      shader.uniforms.uPbrSand = terraCona.pbrSand;
      shader.uniforms.uPbrRock = terraCona.pbrRock;
      shader.uniforms.uPbrCobble = terraCona.pbrCobble;
      shader.uniforms.uPbrGroundNor = terraCona.pbrGroundNor;
      shader.uniforms.uPbrRockNor = terraCona.pbrRockNor;
      shader.uniforms.uPbrGroundRough = terraCona.pbrGroundRough;
      shader.uniforms.uTerrainSunDir = terraCona.sunDir;
      shader.uniforms.uTerrainRimColor = terraCona.rimColor;
      shader.uniforms.uPbrReady = terraCona.pbrReady;
    }
    if (enableDetailShader || terraCona) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
varying vec2 vAtlasWpW;
attribute vec3 aTerrainBake;
varying vec3 vAtlasBake;
float atlasVHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float atlasVVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atlasVHash2(i), atlasVHash2(i + vec2(1.0, 0.0)), u.x),
    mix(atlasVHash2(i + vec2(0.0, 1.0)), atlasVHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;
vAtlasWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vec2 atlasVwarp = vec2(atlasVVNoise(atlasWp.xz * 0.015 + vec2(1.3, 4.7)), atlasVVNoise(atlasWp.xz * 0.015 + vec2(6.2, -3.1))) - 0.5;
vAtlasWpW = atlasWp.xz + atlasVwarp * 22.0;
vAtlasBake = aTerrainBake;
#ifdef USE_COLOR
vAtlasVertColor = color.rgb;
#else
vAtlasVertColor = vec3(1.0);
#endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uContourLines;
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
varying vec2 vAtlasWpW;
varying vec3 vAtlasBake;
${terraCona ? `uniform float uTerraConaActive;
uniform float uTerraConaSpan;
uniform vec4 uTerraConaCityHub;
uniform vec3 uTerraConaCityGroundTint;
uniform float uTerraConaPolitical;
uniform sampler2D uTerraConaPoliticalMap;
uniform float uTerraConaPoliticalReady;
uniform sampler2D uPbrGrass;
uniform sampler2D uPbrForest;
uniform sampler2D uPbrSand;
uniform sampler2D uPbrRock;
uniform sampler2D uPbrCobble;
uniform sampler2D uPbrGroundNor;
uniform sampler2D uPbrRockNor;
uniform sampler2D uPbrGroundRough;
uniform vec3 uTerrainSunDir;
uniform vec3 uTerrainRimColor;
uniform float uPbrReady;` : ''}
float atlasHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float atlasVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atlasHash2(i), atlasHash2(i + vec2(1.0, 0.0)), u.x),
    mix(atlasHash2(i + vec2(0.0, 1.0)), atlasHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
const mat2 ATLAS_ROT = mat2(0.80, 0.60, -0.60, 0.80);
float atlasRotFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    v += a * atlasVNoise(q);
    q = ATLAS_ROT * q * 2.07 + vec2(13.7, -7.3);
    a *= 0.48;
  }
  return v;
}
vec3 sampleDualScale(sampler2D tex, vec2 wp, float freq, float mixFactor) {
  vec3 a = texture2D(tex, wp * freq).rgb;
  vec3 b = texture2D(tex, (ATLAS_ROT * wp) * (freq * 0.41) + vec2(0.37, 0.61)).rgb;
  return mix(a, b, clamp(mixFactor, 0.0, 1.0));
}
vec3 sampleTriplanar(sampler2D tex, vec3 wpos, vec3 wnorm, float freq) {
  vec3 w = pow(max(abs(wnorm), vec3(0.0001)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  vec3 sx = texture2D(tex, wpos.zy * freq).rgb;
  vec3 sy = texture2D(tex, wpos.xz * freq).rgb;
  vec3 sz = texture2D(tex, wpos.xy * freq).rgb;
  return sx * w.x + sy * w.y + sz * w.z;
}
${buildSolavisTerrainScreeGlsl()}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  vec2 wp = vAtlasWorldPos.xz;
  float wy = vAtlasWorldPos.y;
  float slopeAmt = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
  ${!enableDetailShader && terraCona ? `if (uTerraConaActive > 0.5) {
    if (uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
      if (wy <= 0.015) {
        diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
      } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
        vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
        diffuseColor.rgb = texture2D(uTerraConaPoliticalMap, pUv).rgb * (0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0));
      } else {
        float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
        diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
      }
    } else {
      float coastBandL = 1.0 - smoothstep(0.0, 1.35, wy);
      float cliffMaskL = smoothstep(0.20, 0.46, slopeAmt);
      float isTomarakL = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(wp - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
      float fusaiNoiseL = atlasVNoise(wp * 0.09 + vec2(4.2, -3.1)) * 0.65 + atlasVNoise(wp * 0.24) * 0.35;
      float fusaiDistL = length(wp - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoiseL - 0.5) * 18.0;
      float isFusaiL = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, fusaiDistL)) * smoothstep(1.2, 7.5, wy);
      float isVolcL = clamp(max(isTomarakL, isFusaiL), 0.0, 1.0);
      float snowMaskL = smoothstep(26.0, 38.0, wy) * (1.0 - smoothstep(0.26, 0.44, slopeAmt)) * (1.0 - isVolcL);
      vec3 colL = vAtlasVertColor;
      colL = mix(colL, vec3(0.32, 0.34, 0.34), cliffMaskL * 0.72);
      colL = mix(colL, vec3(0.11, 0.10, 0.095), isVolcL * smoothstep(3.0, 22.0, wy) * 0.96);
      colL = mix(colL, vec3(0.84, 0.89, 0.94), snowMaskL * 0.88);
      colL = mix(colL, vec3(0.68, 0.58, 0.38), coastBandL * 0.55 * step(-0.05, wy));
      diffuseColor.rgb = colL;
    }
  }` : enableDetailShader ? `
  ${terraCona ? `if (uTerraConaActive > 0.5 && uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
    if (wy <= 0.015) {
      diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
    } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
      vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
      vec3 polCol = texture2D(uTerraConaPoliticalMap, pUv).rgb;
      diffuseColor.rgb = polCol * (0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0));
    } else {
      float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
      diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
    }
  } else` : ''}
  {
  vec2 wpW = vAtlasWpW;
  vec2 warp = (wpW - wp) * (1.0 / 22.0);
  float macro = atlasRotFbm(wpW * 0.009 + vec2(3.7, -2.1));
  float mid = atlasRotFbm(ATLAS_ROT * wpW * 0.068 + vec2(-5.2, 8.4));
  float micro = atlasRotFbm(ATLAS_ROT * wp * 0.72 + warp * 2.2);
  ${terraCona ? `if (uTerraConaActive > 0.5) {
    if (wy <= -0.05) {
      diffuseColor.rgb = mix(vec3(0.018, 0.085, 0.145), vec3(0.28, 0.25, 0.16), smoothstep(-3.8, -0.1, wy) * 0.72) * (0.86 + 0.18 * macro);
    } else {
      float fine = atlasVNoise(ATLAS_ROT * wp * 3.6 + vec2(-3.1, 7.2));
      vec3 vCol = vAtlasVertColor;
      float vLum = dot(vCol, vec3(0.299, 0.587, 0.114));
      float vChroma = max(vCol.r, max(vCol.g, vCol.b)) - min(vCol.r, min(vCol.g, vCol.b));

      float isForest = smoothstep(0.005, 0.055, vCol.g - max(vCol.r, vCol.b)) * (1.0 - smoothstep(0.14, 0.28, vLum));
      float isMeadow = smoothstep(0.015, 0.10, vCol.g - max(vCol.r * 0.95, vCol.b)) * smoothstep(0.12, 0.28, vLum);
      float isSand = smoothstep(0.04, 0.22, vCol.r - vCol.b) * smoothstep(0.20, 0.44, vCol.g) * smoothstep(0.28, 0.50, vLum);
      float isSoil = smoothstep(0.04, 0.16, vCol.r - vCol.b) * (1.0 - smoothstep(0.20, 0.38, vLum));
      float isSwamp = smoothstep(0.005, 0.05, vCol.g - vCol.b) * (1.0 - smoothstep(0.09, 0.18, vLum)) * (1.0 - smoothstep(3.0, 10.0, wy));
      float isPaintedRock = (1.0 - smoothstep(0.03, 0.09, vChroma)) * smoothstep(0.15, 0.22, vLum) * (1.0 - smoothstep(0.30, 0.42, vLum));
      float isCliff = smoothstep(0.12, 0.34, slopeAmt);
      float isRock = clamp(max(isCliff + smoothstep(18.0, 29.0, wy) * 0.72, isPaintedRock), 0.0, 1.0);

      float isDarkVolc = isSoil * (1.0 - smoothstep(0.14, 0.26, vLum));
      float isTomarak = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(wp - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
      float fusaiNoise = macro * 0.52 + mid * 0.33 + micro * 0.15;
      float fusaiDist = length(wp - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoise - 0.5) * 20.0;
      float isFusai = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, fusaiDist)) * clamp(smoothstep(1.0, 8.0, wy) * 0.85 + smoothstep(0.14, 0.36, slopeAmt) * 0.35, 0.0, 1.0);
      float isVolcZone = clamp(max(max(isDarkVolc, isTomarak), isFusai), 0.0, 1.0);

      float snowNoise = macro * 0.58 + mid * 0.42;
      float altSnow = smoothstep(28.0, 39.0, wy + (snowNoise - 0.5) * 9.0) * (1.0 - smoothstep(0.24, 0.44, slopeAmt)) * (1.0 - isVolcZone);
      float isPaintedSnow = smoothstep(0.58, 0.76, vLum) * (1.0 - smoothstep(0.08, 0.18, vChroma));
      float isSnow = clamp(max(altSnow, isPaintedSnow * (1.0 - isVolcZone)), 0.0, 1.0) * (1.0 - isVolcZone);

      // Richer diorama ground palette (lifts pale pastel washout -> readable relief)
      vec3 meadowDark = vec3(0.048, 0.145, 0.030);
      vec3 meadowSun = vec3(0.165, 0.305, 0.068);
      vec3 grassPbr = mix(meadowDark, meadowSun, smoothstep(0.18, 0.82, mid * 0.56 + macro * 0.44));
      grassPbr = mix(grassPbr, vec3(0.215, 0.34, 0.078), smoothstep(0.54, 0.88, micro) * 0.30);

      vec3 forestPbr = mix(vec3(0.018, 0.070, 0.016), vec3(0.056, 0.145, 0.032), mid * 0.60 + fine * 0.40);
      vec3 soilPbr = mix(vec3(0.14, 0.082, 0.038), vec3(0.26, 0.162, 0.080), mid * 0.55 + micro * 0.45);
      vec3 swampPbr = mix(vec3(0.038, 0.062, 0.030), vec3(0.088, 0.115, 0.052), mid * 0.6 + micro * 0.4);
      float duneWave = (0.5 + 0.5 * sin(wpW.x * 0.14 + wpW.y * 0.07 + macro * 6.5))
        * (1.0 - smoothstep(140.0, 420.0, uTerraConaSpan)) * 0.25;
      vec3 sandPbr = mix(vec3(0.42, 0.30, 0.13), vec3(0.62, 0.48, 0.24), clamp(duneWave + micro * 0.78, 0.0, 1.0));
      vec3 beachSand = vec3(0.54, 0.44, 0.27) * (0.86 + 0.22 * micro);

      float cliffFbm = atlasVNoise(vec2((wp.x + wp.y) * 0.12, wy * 0.40));
      float strata = 0.78 + 0.24 * sin(wy * 0.92 + cliffFbm * 4.8);
      vec3 alpineRock = vec3(0.20, 0.215, 0.23) * strata * (0.78 + 0.40 * micro);
      vec3 darkBasalt = vec3(0.068, 0.062, 0.060) * strata * (0.76 + 0.42 * micro);
      vec3 rockPbr = mix(alpineRock, darkBasalt, clamp(isVolcZone * 0.94, 0.0, 0.96));
      vec3 snowPbr = vec3(0.76, 0.83, 0.90) * (0.90 + 0.16 * micro);

      // Safe fallback if a non-chunk geometry omits aTerrainBake (unbound attr reads 0,0,0)
      vec3 bakeSafe = dot(vAtlasBake, vAtlasBake) < 0.0001 ? vec3(1.0, 1.0, 0.5) : vAtlasBake;
      float sandBand = (1.0 - smoothstep(0.0, 1.45, wy)) * (1.0 - smoothstep(0.26, 0.48, slopeAmt)) * (1.0 - isFusai * 0.85) * (1.0 - isTomarak * 0.85);
      // SDF-driven organic coastline transition (#1498 S2): works on any live-sculpted shore,
      // gated by elevation + cliff/volcano masks so sheer peaks never collect sand.
      float coastNoise = (mid - 0.5) * 0.08 + (micro - 0.5) * 0.04;
      float shoreElevGate = 1.0 - smoothstep(1.0, 3.0, wy);
      float sdfBeach = (1.0 - smoothstep(0.02, 0.30, bakeSafe.y + coastNoise)) * smoothstep(-0.08, 0.04, bakeSafe.y) * shoreElevGate * (1.0 - smoothstep(0.26, 0.48, slopeAmt)) * (1.0 - isFusai * 0.85) * (1.0 - isTomarak * 0.85);
      sandBand = max(sandBand, sdfBeach * 0.88);
      // Mid-slope bare-earth / scree transition via Solavis helper (zero extra sampler2D units)
      float screeBand = solavisComputeScreeBand(slopeAmt, mid, isSnow, isSand);
      if (uPbrReady > 0.5 && wy > -0.35) {
        float dualMix = mix(0.28, 0.72, smoothstep(0.20, 0.80, macro));
        if (isRock < 0.96 && isSnow < 0.96) {
          vec3 grassTex = sampleDualScale(uPbrGrass, wpW, 0.075, dualMix);
          grassPbr = mix(grassPbr, grassTex * vec3(0.64, 0.84, 0.52), 0.74);
        }
        if (isForest > 0.01) {
          vec3 forestTex = sampleDualScale(uPbrForest, wpW, 0.095, dualMix);
          forestPbr = mix(forestPbr, forestTex * vec3(0.42, 0.60, 0.36), 0.76);
        }
        if (isSand > 0.01 || sandBand > 0.01) {
          vec3 sandTex = sampleDualScale(uPbrSand, wpW, 0.068, dualMix);
          sandPbr = mix(sandPbr, sandTex * vec3(0.88, 0.78, 0.60), 0.76);
          beachSand = mix(beachSand, sandTex * vec3(0.84, 0.76, 0.62), 0.68);
        }
        if (isRock > 0.01 || screeBand > 0.01) {
          vec3 rockTri = sampleTriplanar(uPbrRock, vAtlasWorldPos, vAtlasWorldNormal, 0.115);
          vec3 rockTriLit = rockTri * strata * (0.86 + 0.28 * micro);
          rockPbr = mix(rockTriLit, rockTriLit * vec3(0.36, 0.34, 0.33), clamp(isVolcZone * 0.92, 0.0, 0.95));
        }
        if (isSnow > 0.01) {
          float snowGrain = dot(sampleDualScale(uPbrSand, wp, 0.082, dualMix), vec3(0.299, 0.587, 0.114));
          vec3 snowSparkle = mix(vec3(0.76, 0.84, 0.92), vec3(0.94, 0.97, 1.0), clamp(0.45 + 0.35 * snowGrain + 0.25 * fine, 0.0, 1.0));
          snowPbr = mix(snowPbr, snowSparkle, 0.72);
        }
      }

      vec3 pbrGround = grassPbr;
      pbrGround = mix(pbrGround, forestPbr, clamp(isForest * 0.92, 0.0, 0.95));
      pbrGround = mix(pbrGround, soilPbr, clamp(isSoil * 0.85, 0.0, 0.90));
      pbrGround = mix(pbrGround, swampPbr, clamp(isSwamp * 0.72, 0.0, 0.78));
      pbrGround = mix(pbrGround, grassPbr, clamp(isMeadow * 0.75, 0.0, 0.80));
      pbrGround = mix(pbrGround, sandPbr, clamp(isSand * 0.94, 0.0, 0.96));
      pbrGround = solavisBlendScree(pbrGround, soilPbr, rockPbr, screeBand);
      pbrGround = mix(pbrGround, rockPbr, isRock * 0.94);
      pbrGround = mix(pbrGround, snowPbr, isSnow * 0.94);
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.78);
      pbrGround = mix(pbrGround, vCol * (0.92 + 0.16 * (micro - 0.5)), 0.16 * (1.0 - isVolcZone));

      // Wet shoreline darkening right above sea level (#1429 + SDF shoreline rim #1498 S2)
      float wetLip = (1.0 - smoothstep(-0.05, 0.65, wy)) * (1.0 - isRock * 0.55);
      float wetRimElev = 1.0 - smoothstep(0.8, 2.4, wy);
      float sdfWetRim = (1.0 - smoothstep(-0.03, 0.14, bakeSafe.y + (micro - 0.5) * 0.02)) * smoothstep(-0.08, 0.04, bakeSafe.y) * wetRimElev * (1.0 - isRock * 0.55);
      pbrGround *= mix(1.0, 0.62, clamp(max(wetLip * 0.72, sdfWetRim * 0.88), 0.0, 0.92));

      // Unified culture-calibrated cobblestone/earth city-ground zone (zero new sampler2D units)
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float edgeNoise = (macro - 0.5) * hubR * 0.18 + (mid - 0.5) * hubR * 0.10;
        float cityMask = (1.0 - smoothstep(hubR * 0.56, hubR * 0.88, cityDist + edgeNoise))
          * smoothstep(0.18, 0.75, wy) * (1.0 - isCliff * 0.85);
        vec3 baseTint = uTerraConaCityGroundTint;
        vec3 cobbleCol = baseTint * (0.80 + 0.32 * micro);
        if (uPbrReady > 0.5) {
          vec3 rawCobble = sampleDualScale(uPbrCobble, wp, 0.19, smoothstep(0.25, 0.75, macro));
          float cLum = dot(rawCobble, vec3(0.2126, 0.7152, 0.0722));
          cobbleCol = mix(baseTint * (0.78 + 0.44 * cLum), rawCobble * baseTint * 1.65, 0.40);
        }
        float districtVar = 0.92 + 0.14 * mid + 0.06 * (fine - 0.5);
        pbrGround = mix(pbrGround, cobbleCol * districtVar, cityMask * 0.92);
      }

      // Subtle biome-tinted atmospheric haze (#1429 #10 light, softened so it never washes out plains)
      float hazeDist = length(vAtlasWorldPos.xz - cameraPosition.xz);
      float hazeAmt = smoothstep(uTerraConaSpan * 1.75, uTerraConaSpan * 4.2, hazeDist)
        * (1.0 - smoothstep(420.0, 960.0, uTerraConaSpan)) * 0.13;
      vec3 coolMist = vec3(0.54, 0.65, 0.74);
      vec3 warmDust = vec3(0.70, 0.62, 0.48);
      vec3 hazeCol = mix(coolMist, warmDust, clamp(isSand + isSoil * 0.6, 0.0, 1.0));
      pbrGround = mix(pbrGround, hazeCol, hazeAmt);

      // Subtle macro relief shade contrast + time-independent horizon AO & cavity (#1498 S2)
      float nearDetailFade = 1.0 - smoothstep(70.0, 240.0, uTerraConaSpan);
      float detailGrainA = atlasVNoise(ATLAS_ROT * wp * 2.7 + vec2(4.3, -2.7));
      float detailGrainB = atlasVNoise(ATLAS_ROT * wp * 5.8 + vec2(-6.1, 1.9));
      float nearMicro = 1.0 + ((detailGrainA * 0.62 + detailGrainB * 0.38) - 0.5) * 0.16 * nearDetailFade;
      float bakedHorizonAo = mix(0.72, 1.0, clamp(bakeSafe.x, 0.0, 1.0));
      float bakedCavity = mix(0.84, 1.04, clamp(bakeSafe.z, 0.0, 1.0));
      float reliefContrast = clamp(0.88 + smoothstep(0.0, 22.0, wy) * 0.12 - slopeAmt * 0.14 * smoothstep(140.0, 520.0, uTerraConaSpan), 0.74, 1.0);
      diffuseColor.rgb = pbrGround * reliefContrast * bakedHorizonAo * bakedCavity * nearMicro * (0.94 + 0.12 * (fine - 0.5) + 0.10 * (mid - 0.5));
    }
  } else` : ''}
  {
    vec3 warmEarth = vec3(0.56, 0.49, 0.34);
    vec3 sunGrass = vec3(0.60, 0.72, 0.38);
    vec3 cliffRock = vec3(0.47, 0.49, 0.46);
    vec3 wetSand = vec3(0.58, 0.55, 0.41);
    float earthPatch = smoothstep(0.54, 0.84, macro) * smoothstep(1.2, 4.0, wy) * (1.0 - smoothstep(10.0, 18.0, wy));
    diffuseColor.rgb = mix(diffuseColor.rgb, warmEarth, earthPatch * 0.28);
    diffuseColor.rgb = mix(diffuseColor.rgb, sunGrass, smoothstep(0.42, 0.78, mid) * 0.16 * (1.0 - slopeAmt));
    float rockMask = smoothstep(0.18, 0.44, slopeAmt);
    float strata = 0.88 + 0.20 * sin(wy * 2.6 + macro * 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock * strata, rockMask * 0.65);
    float coastBand = 1.0 - smoothstep(0.0, 1.8, abs(wy - 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, wetSand, coastBand * 0.32);
    float grain = (macro - 0.5) * 0.14 + (mid - 0.5) * 0.14 + (micro - 0.5) * 0.16;
    diffuseColor.rgb *= clamp(1.0 + grain, 0.74, 1.24);
  }
  }` : ''}
  float contourRawFw = fwidth(wy);
  if (uContourLines > 0.5 && wy > 0.05) {
    float contourSlopeGate = smoothstep(0.002, 0.02, contourRawFw);
    float fw = max(contourRawFw, 0.001);
    float minorDist = abs(fract(wy / 10.0 + 0.5) - 0.5) * 10.0;
    float majorDist = abs(fract(wy / 50.0 + 0.5) - 0.5) * 50.0;
    float minorFade = 1.0 - smoothstep(1.8, 4.5, contourRawFw);
    float majorFade = 1.0 - smoothstep(9.0, 22.0, contourRawFw);
    float minorLine = (1.0 - smoothstep(fw * 0.45, fw * 1.35, minorDist)) * minorFade;
    float majorLine = (1.0 - smoothstep(fw * 0.85, fw * 2.15, majorDist)) * majorFade;
    float surfLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 contourInk = surfLum < 0.22 ? vec3(0.92, 0.86, 0.72) : vec3(0.08, 0.10, 0.12);
    float contourAlpha = max(minorLine * 0.34, majorLine * 0.72) * contourSlopeGate * clamp(uContourLines, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, contourInk, contourAlpha);
  }
}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
${enableDetailShader && terraCona ? `{
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > -0.05) {
    vec2 nWp = vAtlasWorldPos.xz;
    float slopeN = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float distFadeN = mix(1.0, 0.36, smoothstep(160.0, 720.0, uTerraConaSpan));
    vec3 worldPerturb;
    if (uPbrReady > 0.5) {
      float rockMaskN = smoothstep(0.09, 0.34, slopeN);
      float cityMaskN = 0.0;
      if (uTerraConaCityHub.w > 0.5) {
        float macroN = atlasRotFbm(vAtlasWpW * 0.009 + vec2(3.7, -2.1));
        float midN = atlasRotFbm(ATLAS_ROT * vAtlasWpW * 0.068 + vec2(-5.2, 8.4));
        float hubRN = max(uTerraConaCityHub.z, 0.001);
        float edgeNoiseN = (macroN - 0.5) * hubRN * 0.18 + (midN - 0.5) * hubRN * 0.10;
        float cliffN = smoothstep(0.12, 0.34, slopeN);
        cityMaskN = (1.0 - smoothstep(hubRN * 0.56, hubRN * 0.88, length(nWp - uTerraConaCityHub.xy) + edgeNoiseN))
          * smoothstep(0.18, 0.75, vAtlasWorldPos.y) * (1.0 - cliffN * 0.85);
      }
      vec3 gNor = rockMaskN < 0.98 ? sampleDualScale(uPbrGroundNor, vAtlasWpW, 0.075, 0.5) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      if (cityMaskN > 0.02) {
        vec3 cNor = sampleDualScale(uPbrGroundNor, nWp, 0.18, 0.5) * 2.0 - 1.0;
        gNor = mix(gNor, cNor, cityMaskN * 0.85);
      }
      vec3 rNor = rockMaskN > 0.02 ? sampleTriplanar(uPbrRockNor, vAtlasWorldPos, vAtlasWorldNormal, 0.115) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      vec3 mixedNor = mix(gNor, rNor, rockMaskN);
      float bumpStr = mix(0.46, 0.98, rockMaskN) * distFadeN;
      vec3 surfN = normalize(vAtlasWorldNormal);
      vec3 refAxis = abs(surfN.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      vec3 surfT = normalize(cross(surfN, refAxis));
      vec3 surfB = cross(surfN, surfT);
      worldPerturb = (surfT * mixedNor.x + surfB * mixedNor.y) * bumpStr;
    } else {
      float epsN = 0.45;
      float h0 = atlasVNoise(ATLAS_ROT * nWp * 0.55) * 0.65 + atlasVNoise(nWp * 1.9) * 0.35;
      float hx = atlasVNoise(ATLAS_ROT * (nWp + vec2(epsN, 0.0)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(epsN, 0.0)) * 1.9) * 0.35;
      float hz = atlasVNoise(ATLAS_ROT * (nWp + vec2(0.0, epsN)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(0.0, epsN)) * 1.9) * 0.35;
      float bumpStr = mix(0.18, 0.55, smoothstep(0.08, 0.35, slopeN)) * distFadeN;
      worldPerturb = vec3((h0 - hx) * bumpStr, 0.0, (h0 - hz) * bumpStr);
    }
    normal = normalize(normal + mat3(viewMatrix) * worldPerturb);
  }
}` : ''}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
{
  ${terraCona ? 'if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5) {' : ''}
  float wyR = vAtlasWorldPos.y;
  float slopeR = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
  vec3 bakeSafeR = dot(vAtlasBake, vAtlasBake) < 0.0001 ? vec3(1.0, 1.0, 0.5) : vAtlasBake;
  float isTomarakR = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(vAtlasWorldPos.xz - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
  float fusaiNoiseR = atlasVNoise(vAtlasWorldPos.xz * 0.09 + vec2(4.2, -3.1));
  float isFusaiR = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, length(vAtlasWorldPos.xz - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoiseR - 0.5) * 18.0)) * smoothstep(1.2, 7.5, wyR);
  float rockR = smoothstep(0.09, 0.36, slopeR + max(0.0, wyR - 18.0) * 0.014);
  float sdfWetR = (1.0 - smoothstep(-0.02, 0.12, bakeSafeR.y)) * smoothstep(-0.08, 0.04, bakeSafeR.y) * (1.0 - smoothstep(0.9, 2.2, wyR));
  float wetShore = max(1.0 - smoothstep(-0.2, 0.95, wyR), sdfWetR) * (1.0 - rockR * 0.65) * (1.0 - isFusaiR * 0.7) * (1.0 - isTomarakR * 0.6);
  float snowR = smoothstep(28.0, 39.0, wyR) * (1.0 - smoothstep(0.26, 0.46, slopeR)) * (1.0 - clamp(max(isTomarakR, isFusaiR), 0.0, 1.0));
  float sampledRough = mix(0.92, 0.74, rockR);
  ${enableDetailShader && terraCona ? `if (uPbrReady > 0.5 && wyR > -0.35) {
    float gR = texture2D(uPbrGroundRough, vAtlasWpW * 0.075).g;
    float rR = clamp(sampleTriplanar(uPbrGroundRough, vAtlasWorldPos, vAtlasWorldNormal, 0.115).g * 0.85, 0.56, 0.86);
    sampledRough = mix(gR, rR, rockR);
    if (uTerraConaCityHub.w > 0.5) {
      float macroR = atlasRotFbm(vAtlasWpW * 0.009 + vec2(3.7, -2.1));
      float midR = atlasRotFbm(ATLAS_ROT * vAtlasWpW * 0.068 + vec2(-5.2, 8.4));
      float hubRR = max(uTerraConaCityHub.z, 0.001);
      float edgeNoiseR = (macroR - 0.5) * hubRR * 0.18 + (midR - 0.5) * hubRR * 0.10;
      float cliffR = smoothstep(0.12, 0.34, slopeR);
      float cMaskR = (1.0 - smoothstep(hubRR * 0.56, hubRR * 0.88, length(vAtlasWorldPos.xz - uTerraConaCityHub.xy) + edgeNoiseR))
        * smoothstep(0.18, 0.75, wyR) * (1.0 - cliffR * 0.85);
      if (cMaskR > 0.02) {
        float cBase = texture2D(uPbrGroundRough, vAtlasWorldPos.xz * 0.19).g;
        float cR = clamp(cBase * 0.86, 0.58, 0.90);
        sampledRough = mix(sampledRough, cR, cMaskR * 0.85);
      }
    }
  }` : ''}
  roughnessFactor = clamp(sampledRough, 0.24, 0.98);
  roughnessFactor = mix(roughnessFactor, 0.46, snowR);
  roughnessFactor = mix(roughnessFactor, 0.22, wetShore * 0.76);
  ${terraCona ? '} else if (uTerraConaActive > 0.5) { roughnessFactor = 0.96; }' : ''}
}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
${enableDetailShader && terraCona ? `{
  // Subtle grazing Fresnel rim light (#1429 #9) on steep cliffs, alpine ridges & volcanic crests
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > 4.0) {
    float slopeRim = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float ridgeMask = smoothstep(0.14, 0.40, slopeRim) * smoothstep(4.0, 16.0, vAtlasWorldPos.y);
    float crestMask = smoothstep(20.0, 34.0, vAtlasWorldPos.y) * 0.65;
    float fresRim = pow(max(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 0.0001), 3.2);
    float sunWrap = 0.45 + 0.55 * max(dot(normalize(vAtlasWorldNormal), normalize(uTerrainSunDir)), 0.0);
    totalEmissiveRadiance += uTerrainRimColor * fresRim * clamp(ridgeMask + crestMask, 0.0, 1.0) * sunWrap * 0.22;
  }
}` : ''}`,
        );
    } else {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uContourLines;
varying vec3 vAtlasWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float wyC = vAtlasWorldPos.y;
float contourRawFwL = fwidth(wyC);
if (uContourLines > 0.5 && wyC > 0.05) {
  float contourSlopeGateL = smoothstep(0.002, 0.02, contourRawFwL);
  float fw = max(contourRawFwL, 0.001);
  float minorDist = abs(fract(wyC / 10.0 + 0.5) - 0.5) * 10.0;
  float majorDist = abs(fract(wyC / 50.0 + 0.5) - 0.5) * 50.0;
  float minorFadeL = 1.0 - smoothstep(1.8, 4.5, contourRawFwL);
  float majorFadeL = 1.0 - smoothstep(9.0, 22.0, contourRawFwL);
  float minorLine = (1.0 - smoothstep(fw * 0.45, fw * 1.35, minorDist)) * minorFadeL;
  float majorLine = (1.0 - smoothstep(fw * 0.85, fw * 2.15, majorDist)) * majorFadeL;
  float surfLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 contourInk = surfLum < 0.22 ? vec3(0.92, 0.86, 0.72) : vec3(0.08, 0.10, 0.12);
  float contourAlpha = max(minorLine * 0.34, majorLine * 0.72) * contourSlopeGateL * clamp(uContourLines, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, contourInk, contourAlpha);
}`,
        );
    }
    if (fallbackMask) {
      shader.uniforms.atlasFallbackCount = fallbackMask.count;
      shader.uniforms.atlasFallbackUnionBounds = fallbackMask.unionBounds;
      shader.uniforms.atlasFallbackBounds = fallbackMask.bounds;
      shader.uniforms.atlasFallbackHeight = fallbackMask.heightTexture;
      shader.uniforms.atlasFallbackHeightBounds = fallbackMask.heightBounds;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform int atlasFallbackCount;
uniform vec4 atlasFallbackUnionBounds;
uniform vec4 atlasFallbackBounds[${MAX_FALLBACK_REFINEMENTS}];
uniform sampler2D atlasFallbackHeight;
uniform vec4 atlasFallbackHeightBounds;`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
if (all(greaterThan(atlasFallbackHeightBounds.zw, vec2(0.0)))) {
  bool matchedFallbackBounds = false;
  if (atlasFallbackCount > 0 &&
      all(greaterThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.xy)) &&
      all(lessThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.zw))) {
    for (int index = 0; index < ${MAX_FALLBACK_REFINEMENTS}; index++) {
      if (index >= atlasFallbackCount) break;
      vec4 bounds = atlasFallbackBounds[index];
      if (all(greaterThanEqual(vAtlasWorldPos.xz, bounds.xy)) &&
          all(lessThanEqual(vAtlasWorldPos.xz, bounds.zw))) {
        matchedFallbackBounds = true;
        vec2 uv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
        float normalizedY = texture2D(atlasFallbackHeight, uv).r;
        float heightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, normalizedY);
        if (normalizedY > 0.0 && normalizedY < 1.0 &&
            vAtlasWorldPos.y > heightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
        break;
      }
    }
  }${terraCona ? `
  if (!matchedFallbackBounds && atlasFallbackCount > 0 && vAtlasWorldPos.y > -0.04) {
    vec2 seaUv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
    if (all(greaterThanEqual(seaUv, vec2(0.0))) && all(lessThanEqual(seaUv, vec2(1.0)))) {
      float seaNormY = texture2D(atlasFallbackHeight, seaUv).r;
      float seaHeightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, seaNormY);
      if (seaNormY > 0.0 && seaNormY < 1.0 && seaHeightY <= -0.5 &&
          vAtlasWorldPos.y > seaHeightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
    }
  }` : ''}
}`,
        );
    }
  };
  mat.customProgramCacheKey = () =>
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v25`;
  mat.needsUpdate = true;
  return mat;
}
