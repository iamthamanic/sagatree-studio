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
  TERRA_CONA_POLITICAL_MAP_SIZE,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_SCALE,
} from '../../../domains/world/auenwelt';
import {
  FALLBACK_HEIGHT_TOLERANCE,
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  MAX_FALLBACK_REFINEMENTS,
  type TerraConaTerrainUniforms,
  type TerrainFallbackMask,
} from './atlas-three-world-terrain-geometry';

const TOMARAK_X = (670 * TERRA_CONA_WORLD_SCALE).toFixed(1);
const TOMARAK_Z = (362 * TERRA_CONA_WORLD_SCALE).toFixed(1);
const TOMARAK_R0 = (80 * TERRA_CONA_WORLD_SCALE).toFixed(1);
const TOMARAK_R1 = (125 * TERRA_CONA_WORLD_SCALE).toFixed(1);

export function enhanceWorldTerrainMaterial(
  base: THREE.MeshStandardMaterial,
  fallbackMask?: TerrainFallbackMask,
  presetId: AtlasGraphicsPresetId = 'balanced',
  terraCona?: TerraConaTerrainUniforms,
): THREE.MeshStandardMaterial {
  const mat = base.clone();
  mat.vertexColors = true;
  const enableDetailShader = resolveAtlasMaterialQualityTier(presetId).enableTerrainDetailShader;
  if (terraCona) {
    // Clear inherited base grass maps so Terra Cona binds its own multi-layer PBR albedo,
    // normal & roughness uniforms cleanly within the 16-unit WebGL2 fragment sampler budget
    // (13 custom samplers + envMap + shadowMap = 15 <= 16).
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
  if (!enableDetailShader && !fallbackMask && !terraCona) {
    return mat;
  }
  mat.onBeforeCompile = (shader) => {
    if (terraCona) {
      shader.uniforms.uTerraConaActive = terraCona.active;
      shader.uniforms.uTerraConaSpan = terraCona.span;
      shader.uniforms.uTerraConaCityHub = terraCona.cityHub;
      shader.uniforms.uTerraConaPolitical = terraCona.political;
      shader.uniforms.uTerraConaPoliticalMap = terraCona.politicalMap;
      shader.uniforms.uTerraConaPoliticalReady = terraCona.politicalReady;
      shader.uniforms.uPbrGrass = terraCona.pbrGrass;
      shader.uniforms.uPbrForest = terraCona.pbrForest;
      shader.uniforms.uPbrSand = terraCona.pbrSand;
      shader.uniforms.uPbrRock = terraCona.pbrRock;
      shader.uniforms.uPbrSnow = terraCona.pbrSnow;
      shader.uniforms.uPbrCobble = terraCona.pbrCobble;
      shader.uniforms.uPbrGroundNor = terraCona.pbrGroundNor;
      shader.uniforms.uPbrRockNor = terraCona.pbrRockNor;
      shader.uniforms.uPbrCobbleNor = terraCona.pbrCobbleNor;
      shader.uniforms.uPbrGroundRough = terraCona.pbrGroundRough;
      shader.uniforms.uPbrRockRough = terraCona.pbrRockRough;
      shader.uniforms.uPbrCobbleRough = terraCona.pbrCobbleRough;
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
varying vec3 vAtlasVertColor;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;
vAtlasWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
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
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
${terraCona ? `uniform float uTerraConaActive;
uniform float uTerraConaSpan;
uniform vec4 uTerraConaCityHub;
uniform float uTerraConaPolitical;
uniform sampler2D uTerraConaPoliticalMap;
uniform float uTerraConaPoliticalReady;
uniform sampler2D uPbrGrass;
uniform sampler2D uPbrForest;
uniform sampler2D uPbrSand;
uniform sampler2D uPbrRock;
uniform sampler2D uPbrSnow;
uniform sampler2D uPbrCobble;
uniform sampler2D uPbrGroundNor;
uniform sampler2D uPbrRockNor;
uniform sampler2D uPbrCobbleNor;
uniform sampler2D uPbrGroundRough;
uniform sampler2D uPbrRockRough;
uniform sampler2D uPbrCobbleRough;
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
  vec3 w = pow(abs(wnorm), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  vec3 sx = texture2D(tex, wpos.zy * freq).rgb;
  vec3 sy = texture2D(tex, wpos.xz * freq).rgb;
  vec3 sz = texture2D(tex, wpos.xy * freq).rgb;
  return sx * w.x + sy * w.y + sz * w.z;
}`,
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
      float snowMaskL = smoothstep(26.0, 38.0, wy) * (1.0 - smoothstep(0.26, 0.44, slopeAmt)) * (1.0 - isTomarakL);
      vec3 colL = vAtlasVertColor;
      colL = mix(colL, vec3(0.32, 0.34, 0.34), cliffMaskL * 0.72);
      colL = mix(colL, vec3(0.11, 0.10, 0.095), isTomarakL * smoothstep(10.0, 26.0, wy) * 0.96);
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
  vec2 warp = vec2(atlasVNoise(wp * 0.015 + vec2(1.3, 4.7)), atlasVNoise(wp * 0.015 + vec2(6.2, -3.1))) - 0.5;
  vec2 wpW = wp + warp * 22.0;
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
      float isVolcZone = clamp(max(isDarkVolc, isTomarak), 0.0, 1.0);

      float snowNoise = macro * 0.58 + mid * 0.42;
      float altSnow = smoothstep(28.0, 39.0, wy + (snowNoise - 0.5) * 9.0) * (1.0 - smoothstep(0.24, 0.44, slopeAmt)) * (1.0 - isVolcZone);
      float isPaintedSnow = smoothstep(0.58, 0.76, vLum) * (1.0 - smoothstep(0.08, 0.18, vChroma));
      float isSnow = clamp(max(altSnow, isPaintedSnow * (1.0 - isVolcZone)), 0.0, 1.0) * (1.0 - isVolcZone);

      vec3 meadowDark = vec3(0.072, 0.195, 0.042);
      vec3 meadowSun = vec3(0.215, 0.378, 0.086);
      vec3 grassPbr = mix(meadowDark, meadowSun, smoothstep(0.20, 0.80, mid * 0.56 + macro * 0.44));
      grassPbr = mix(grassPbr, vec3(0.27, 0.42, 0.10), smoothstep(0.54, 0.88, micro) * 0.32);

      vec3 forestPbr = mix(vec3(0.028, 0.095, 0.024), vec3(0.076, 0.18, 0.042), mid * 0.60 + fine * 0.40);
      vec3 soilPbr = mix(vec3(0.17, 0.105, 0.052), vec3(0.31, 0.20, 0.105), mid * 0.55 + micro * 0.45);
      vec3 swampPbr = mix(vec3(0.055, 0.082, 0.042), vec3(0.115, 0.14, 0.068), mid * 0.6 + micro * 0.4);
      float duneWave = 0.5 + 0.5 * sin(wp.x * 0.26 + wp.y * 0.12 + macro * 5.8);
      vec3 sandPbr = mix(vec3(0.50, 0.37, 0.17), vec3(0.72, 0.57, 0.30), duneWave * 0.48 + micro * 0.52);
      vec3 beachSand = vec3(0.62, 0.53, 0.34) * (0.88 + 0.20 * micro);

      float cliffFbm = atlasVNoise(vec2((wp.x + wp.y) * 0.12, wy * 0.40));
      float strata = 0.82 + 0.20 * sin(wy * 0.92 + cliffFbm * 4.8);
      vec3 alpineRock = vec3(0.25, 0.265, 0.275) * strata * (0.80 + 0.38 * micro);
      vec3 darkBasalt = vec3(0.085, 0.078, 0.075) * strata * (0.78 + 0.40 * micro);
      vec3 rockPbr = mix(alpineRock, darkBasalt, clamp(isVolcZone * 0.92, 0.0, 0.95));
      vec3 snowPbr = vec3(0.80, 0.86, 0.92) * (0.90 + 0.16 * micro);

      float sandBand = (1.0 - smoothstep(0.0, 1.45, wy)) * (1.0 - smoothstep(0.26, 0.48, slopeAmt));
      if (uPbrReady > 0.5 && wy > -0.35) {
        float dualMix = smoothstep(0.20, 0.80, macro);
        if (isRock < 0.96 && isSnow < 0.96) {
          vec3 grassTex = sampleDualScale(uPbrGrass, wp, 0.075, dualMix);
          grassPbr = mix(grassPbr, grassTex * vec3(0.84, 1.02, 0.72), 0.74);
        }
        if (isForest > 0.01) {
          vec3 forestTex = sampleDualScale(uPbrForest, wp, 0.095, dualMix);
          forestPbr = mix(forestPbr, forestTex * vec3(0.56, 0.74, 0.48), 0.74);
        }
        if (isSand > 0.01 || sandBand > 0.01) {
          vec3 sandTex = sampleDualScale(uPbrSand, wp, 0.068, dualMix);
          sandPbr = mix(sandPbr, sandTex * vec3(1.06, 0.96, 0.78), 0.76);
          beachSand = mix(beachSand, sandTex * vec3(1.02, 0.96, 0.84), 0.68);
        }
        if (isRock > 0.01) {
          vec3 rockTri = sampleTriplanar(uPbrRock, vAtlasWorldPos, vAtlasWorldNormal, 0.115);
          vec3 rockTriLit = rockTri * strata * (0.86 + 0.28 * micro);
          rockPbr = mix(rockTriLit, rockTriLit * vec3(0.36, 0.34, 0.33), clamp(isVolcZone * 0.92, 0.0, 0.95));
        }
        if (isSnow > 0.01) {
          vec3 snowTex = sampleDualScale(uPbrSnow, wp, 0.058, dualMix);
          snowPbr = mix(snowPbr, snowTex * vec3(0.95, 0.99, 1.04), 0.74);
        }
      }

      vec3 pbrGround = grassPbr;
      pbrGround = mix(pbrGround, forestPbr, clamp(isForest * 0.92, 0.0, 0.95));
      pbrGround = mix(pbrGround, soilPbr, clamp(isSoil * 0.85, 0.0, 0.90));
      pbrGround = mix(pbrGround, swampPbr, clamp(isSwamp * 0.72, 0.0, 0.78));
      pbrGround = mix(pbrGround, grassPbr, clamp(isMeadow * 0.75, 0.0, 0.80));
      pbrGround = mix(pbrGround, sandPbr, clamp(isSand * 0.94, 0.0, 0.96));
      pbrGround = mix(pbrGround, rockPbr, isRock * 0.94);
      pbrGround = mix(pbrGround, snowPbr, isSnow * 0.94);
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.78);
      pbrGround = mix(pbrGround, vCol * (0.92 + 0.16 * (micro - 0.5)), 0.16 * (1.0 - isVolcZone));

      // Wet shoreline darkening right above sea level (#1429 shoreline realism)
      float wetLip = (1.0 - smoothstep(-0.05, 0.65, wy)) * (1.0 - isRock * 0.4);
      pbrGround *= mix(1.0, 0.68, wetLip * 0.72);

      // Real CC0 cobblestone PBR splatting inside the nearest visible capital hub
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float cityMask = 1.0 - smoothstep(hubR * 0.30, hubR * 0.92, cityDist);
        vec3 cobbleCol = mix(vec3(0.22, 0.19, 0.14), vec3(0.32, 0.28, 0.22), micro);
        if (uPbrReady > 0.5) {
          cobbleCol = sampleDualScale(uPbrCobble, wp, 0.18, smoothstep(0.25, 0.75, macro)) * vec3(0.95, 0.90, 0.82);
        }
        vec3 earthCol = mix(vec3(0.20, 0.16, 0.09), vec3(0.11, 0.18, 0.06), smoothstep(0.25, 0.78, mid));
        pbrGround = mix(pbrGround, mix(earthCol, cobbleCol, cityMask * 0.74), cityMask * 0.56 * (1.0 - isRock));
      }

      // Subtle biome-tinted atmospheric haze (#1429 #10 light)
      float hazeDist = length(vAtlasWorldPos.xz - cameraPosition.xz);
      float hazeAmt = smoothstep(uTerraConaSpan * 1.15, uTerraConaSpan * 3.6, hazeDist)
        * (1.0 - smoothstep(420.0, 960.0, uTerraConaSpan)) * 0.28;
      vec3 coolMist = vec3(0.58, 0.69, 0.77);
      vec3 warmDust = vec3(0.76, 0.67, 0.52);
      vec3 hazeCol = mix(coolMist, warmDust, clamp(isSand + isSoil * 0.6, 0.0, 1.0));
      pbrGround = mix(pbrGround, hazeCol, hazeAmt);

      diffuseColor.rgb = pbrGround * (0.95 + 0.10 * (fine - 0.5) + 0.08 * (mid - 0.5));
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
}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
${enableDetailShader && terraCona ? `{
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > -0.05) {
    vec2 nWp = vAtlasWorldPos.xz;
    float slopeN = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float distFadeN = mix(1.0, 0.28, smoothstep(160.0, 720.0, uTerraConaSpan));
    vec3 worldPerturb;
    if (uPbrReady > 0.5) {
      float rockMaskN = smoothstep(0.12, 0.34, slopeN);
      float cityMaskN = 0.0;
      if (uTerraConaCityHub.w > 0.5) {
        cityMaskN = (1.0 - smoothstep(uTerraConaCityHub.z * 0.30, uTerraConaCityHub.z * 0.92, length(nWp - uTerraConaCityHub.xy))) * (1.0 - rockMaskN);
      }
      vec3 gNor = rockMaskN < 0.98 ? sampleDualScale(uPbrGroundNor, nWp, 0.075, 0.5) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      if (cityMaskN > 0.02) {
        vec3 cNor = sampleDualScale(uPbrCobbleNor, nWp, 0.18, 0.5) * 2.0 - 1.0;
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
  float wetShore = 1.0 - smoothstep(-0.2, 0.95, wyR);
  float rockR = smoothstep(0.12, 0.36, slopeR + max(0.0, wyR - 18.0) * 0.014);
  float isTomarakR = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(vAtlasWorldPos.xz - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
  float snowR = smoothstep(28.0, 39.0, wyR) * (1.0 - smoothstep(0.26, 0.46, slopeR)) * (1.0 - isTomarakR);
  float sampledRough = mix(0.92, 0.74, rockR);
  ${enableDetailShader && terraCona ? `if (uPbrReady > 0.5 && wyR > -0.35) {
    float gR = texture2D(uPbrGroundRough, vAtlasWorldPos.xz * 0.075).g;
    float rR = sampleTriplanar(uPbrRockRough, vAtlasWorldPos, vAtlasWorldNormal, 0.115).g;
    sampledRough = mix(gR, rR, rockR);
    if (uTerraConaCityHub.w > 0.5) {
      float cMaskR = (1.0 - smoothstep(uTerraConaCityHub.z * 0.30, uTerraConaCityHub.z * 0.92, length(vAtlasWorldPos.xz - uTerraConaCityHub.xy))) * (1.0 - rockR);
      if (cMaskR > 0.02) {
        float cR = texture2D(uPbrCobbleRough, vAtlasWorldPos.xz * 0.18).g;
        sampledRough = mix(sampledRough, cR, cMaskR * 0.78);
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
    float fresRim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 3.2);
    float sunWrap = 0.45 + 0.55 * max(dot(normalize(vAtlasWorldNormal), normalize(uTerrainSunDir)), 0.0);
    totalEmissiveRadiance += uTerrainRimColor * fresRim * clamp(ridgeMask + crestMask, 0.0, 1.0) * sunWrap * 0.22;
  }
}` : ''}`,
        );
    } else if (fallbackMask) {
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

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
varying vec3 vAtlasWorldPos;`,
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
if (atlasFallbackCount > 0 &&
    all(greaterThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.xy)) &&
    all(lessThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.zw))) {
  for (int index = 0; index < ${MAX_FALLBACK_REFINEMENTS}; index++) {
    if (index >= atlasFallbackCount) break;
    vec4 bounds = atlasFallbackBounds[index];
    if (all(greaterThanEqual(vAtlasWorldPos.xz, bounds.xy)) &&
        all(lessThanEqual(vAtlasWorldPos.xz, bounds.zw))) {
      vec2 uv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
      float normalizedY = texture2D(atlasFallbackHeight, uv).r;
      float heightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, normalizedY);
      if (normalizedY > 0.0 && normalizedY < 1.0 &&
          vAtlasWorldPos.y > heightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
      break;
    }
  }
}`,
        );
    }
  };
  mat.customProgramCacheKey = () =>
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v11`;
  mat.needsUpdate = true;
  return mat;
}
