/**
 * atlas-three-world-terrain — Shared Chunked World Terrain Renderer (Phase 1.3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts
 *
 * Renders the ONE shared world heightfield as incrementally mounted, frustum-scoped
 * quadtree chunks with Visumaxx-ready `AtlasTerrainChunkDescriptor` metadata:
 *  - ZERO per-continent / per-country / per-place landmass island meshes.
 *  - Keep-coarse: level-0 base chunk always stays mounted beneath finer LOD chunks.
 *  - Downward border skirts eliminate T-junction cracks between adjacent LOD levels.
 *  - Zero `clearRoot()` calls; clean GPU geometry disposal on chunk eviction & teardown.
 */
import * as THREE from 'three';
import {
  ATLAS_STREAMING_PRESET_BUDGETS,
  ATLAS_TERRAIN_CHUNK_MAX_LOD,
  createRegionHeightfieldSource,
  resolveAtlasMaterialQualityTier,
  sampleCatalogWorldHeight,
  sampleWorldHeight,
  type AtlasGraphicsPresetId,
  type AtlasMultiRegionTerrainChunkPlan,
  type AtlasStreamingPresetBudget,
  type AtlasTerrainChunkDescriptor,
  type AtlasTerrainRegionCatalog,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
  type AtlasWorldTerrainChunkPlan,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_POLITICAL_MAP_SIZE,
  TERRA_CONA_RELIEF_REVISION_KEY,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  buildTerraConaPoliticalMapBuffer,
  type TerraConaMapStyle,
} from '../../../domains/world/auenwelt';
import { type AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { AtlasThreeTerrainTileCache } from './atlas-three-tile-cache';
import {
  FALLBACK_HEIGHT_TOLERANCE,
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  MAX_FALLBACK_REFINEMENTS,
  TERRAIN_LOD_LIFT_STEP,
  createPlaceholder1x1Texture,
  sampleFallbackHeight,
  type AtlasThreeWorldTerrainStats,
  type TerraConaTerrainUniforms,
  type TerrainChunkNode,
  type TerrainFallbackMask,
} from './atlas-three-world-terrain-geometry';
import {
  disposeTerrain,
  releaseTerrainSceneResources,
  setTerrainCatalog,
  setTerrainSource,
  buildTerrainStats,
  checkTerrainHitVisible,
  readTerrainHeightFieldTexture,
  type WorldTerrainLifecycleContext,
} from './atlas-three-world-terrain-lifecycle';
import {
  rebuildWorldTerrainHeightTexture,
  syncWorldTerrainChunks,
  syncWorldTerrainFallbackMasks,
  type WorldTerrainSyncContext,
  type WorldTerrainSyncInput,
} from './atlas-three-world-terrain-sync';

export {
  buildTerrainChunkGeometry,
  type AtlasThreeWorldTerrainStats,
  type TerraConaTerrainUniforms,
} from './atlas-three-world-terrain-geometry';

const HEIGHT_TEX_RES = 512;
export const TERRAIN_HEIGHT_TEX_RES = HEIGHT_TEX_RES;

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
    // Pure 3D procedural PBR terrain: drop grass map/normalMap/roughnessMap so vertex biome
    // colors stay uncontaminated (no muddy brown/green tint on snow, sand, rock or meadows!).
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
  }
  mat.roughness = 0.90;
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
      shader.uniforms.uPbrGroundNor = terraCona.pbrGroundNor;
      shader.uniforms.uPbrRockNor = terraCona.pbrRockNor;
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
uniform sampler2D uPbrGroundNor;
uniform sampler2D uPbrRockNor;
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
  vec3 b = texture2D(tex, (ATLAS_ROT * wp) * (freq * 0.43) + vec2(0.37, 0.61)).rgb;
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
      // Lightweight pure 3D biome PBR path for lite preset (no baked 2D map, no fbm loops).
      float coastBandL = 1.0 - smoothstep(0.0, 1.35, wy);
      float cliffMaskL = smoothstep(0.20, 0.46, slopeAmt);
      float isTomarakL = 1.0 - smoothstep(80.0, 125.0, length(wp - vec2(670.0, 362.0)));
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
      float hill = 0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0);
      diffuseColor.rgb = polCol * hill;
    } else {
      float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
      diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
    }
  } else` : ""}
  {
  // Rotated domain-warped multi-scale FBM: ZERO square tile repetition at ANY zoom level!
  vec2 warp = vec2(atlasVNoise(wp * 0.019 + vec2(1.3, 4.7)), atlasVNoise(wp * 0.019 + vec2(6.2, -3.1))) - 0.5;
  vec2 wpW = wp + warp * 18.0;
  float macro = atlasRotFbm(wpW * 0.012 + vec2(3.7, -2.1));
  float mid = atlasRotFbm(ATLAS_ROT * wpW * 0.078 + vec2(-5.2, 8.4));
  float micro = atlasRotFbm(ATLAS_ROT * wp * 0.82 + warp * 2.2);
  ${terraCona ? `if (uTerraConaActive > 0.5) {
    // Pure 3D PBR Terra Cona terrain driven by exact LINEAR vertex biome colors (ZERO grass map tint!)
    if (wy <= -0.05) {
      diffuseColor.rgb = vec3(0.02, 0.11, 0.18) * (0.86 + 0.18 * macro);
    } else {
      float fine = atlasVNoise(ATLAS_ROT * wp * 3.8 + vec2(-3.1, 7.2));
      float fbmMed = mid;
      float fbmFine = micro;
      float fbmMacro = macro;

      // Exact linear-space biome classification from raw vertex color (sRGB->linear converted by Three.js)
      vec3 vCol = vAtlasVertColor;
      float vLum = dot(vCol, vec3(0.299, 0.587, 0.114));
      float vChroma = max(vCol.r, max(vCol.g, vCol.b)) - min(vCol.r, min(vCol.g, vCol.b));

      float isForest = smoothstep(0.005, 0.055, vCol.g - max(vCol.r, vCol.b)) * (1.0 - smoothstep(0.14, 0.28, vLum));
      float isMeadow = smoothstep(0.015, 0.10, vCol.g - max(vCol.r * 0.95, vCol.b)) * smoothstep(0.12, 0.28, vLum);
      float isSand = smoothstep(0.04, 0.22, vCol.r - vCol.b) * smoothstep(0.20, 0.44, vCol.g) * smoothstep(0.28, 0.50, vLum);
      float isSoil = smoothstep(0.04, 0.16, vCol.r - vCol.b) * (1.0 - smoothstep(0.20, 0.38, vLum));
      float isSwamp = smoothstep(0.005, 0.05, vCol.g - vCol.b) * (1.0 - smoothstep(0.09, 0.18, vLum)) * (1.0 - smoothstep(3.0, 10.0, wy));
      float isPaintedRock = (1.0 - smoothstep(0.03, 0.09, vChroma)) * smoothstep(0.15, 0.22, vLum) * (1.0 - smoothstep(0.30, 0.42, vLum));
      float isCliff = smoothstep(0.13, 0.34, slopeAmt);
      float isRock = clamp(max(isCliff + smoothstep(18.0, 28.0, wy) * 0.72, isPaintedRock), 0.0, 1.0);

      // Dark volcanic rock detection + radial Tomarak massif mask precede snow so Tomarak Vulkangebirge stays craggy basalt/ash
      float isDarkVolc = isSoil * (1.0 - smoothstep(0.14, 0.26, vLum));
      float isTomarak = 1.0 - smoothstep(80.0, 125.0, length(wp - vec2(670.0, 362.0)));
      float isVolcZone = clamp(max(isDarkVolc, isTomarak), 0.0, 1.0);

      // Sharp alpine peaks with ridged noise breakup (zero smooth white pillows, zero snow on Tomarak volcano!)
      float snowNoise = fbmMacro * 0.58 + fbmMed * 0.42;
      float altSnow = smoothstep(26.0, 36.0, wy + (snowNoise - 0.5) * 9.0) * (1.0 - smoothstep(0.24, 0.44, slopeAmt)) * (1.0 - isVolcZone);
      float isPaintedSnow = smoothstep(0.58, 0.76, vLum) * (1.0 - smoothstep(0.08, 0.18, vChroma));
      float isSnow = clamp(max(altSnow, isPaintedSnow * (1.0 - isVolcZone)), 0.0, 1.0) * (1.0 - isVolcZone);

      // Lush, rich, high-contrast procedural PBR surfaces (linear space)
      vec3 meadowDark = vec3(0.075, 0.205, 0.042);
      vec3 meadowSun = vec3(0.215, 0.385, 0.088);
      vec3 grassPbr = mix(meadowDark, meadowSun, smoothstep(0.20, 0.80, fbmMed * 0.56 + fbmMacro * 0.44));
      grassPbr = mix(grassPbr, vec3(0.275, 0.435, 0.105), smoothstep(0.54, 0.88, micro) * 0.34);

      vec3 forestPbr = mix(vec3(0.028, 0.098, 0.024), vec3(0.078, 0.185, 0.044), fbmMed * 0.60 + fine * 0.40);
      vec3 soilPbr = mix(vec3(0.17, 0.105, 0.052), vec3(0.31, 0.20, 0.105), fbmMed * 0.55 + fbmFine * 0.45);
      vec3 swampPbr = mix(vec3(0.06, 0.085, 0.042), vec3(0.12, 0.145, 0.072), fbmMed * 0.6 + micro * 0.4);

      float duneWave = 0.5 + 0.5 * sin(wp.x * 0.32 + wp.y * 0.14 + fbmMacro * 5.8);
      vec3 sandPbr = mix(vec3(0.50, 0.37, 0.17), vec3(0.72, 0.57, 0.30), duneWave * 0.48 + fbmFine * 0.52);
      vec3 beachSand = vec3(0.62, 0.53, 0.34) * (0.88 + 0.20 * micro);

      // Triplanar-style subtle stone strata for vertical bay cliffs & steep peaks
      float cliffFbm = atlasVNoise(vec2((wp.x + wp.y) * 0.14, wy * 0.42));
      float strata = 0.84 + 0.18 * sin(wy * 0.95 + cliffFbm * 4.8);
      vec3 alpineRock = vec3(0.26, 0.27, 0.275) * strata * (0.80 + 0.38 * fbmFine);
      vec3 darkBasalt = vec3(0.09, 0.082, 0.078) * strata * (0.78 + 0.40 * fbmFine);
      vec3 rockPbr = mix(alpineRock, darkBasalt, clamp(isVolcZone * 0.92, 0.0, 0.95));
      vec3 snowPbr = vec3(0.78, 0.84, 0.90) * (0.90 + 0.16 * fbmFine);

      float sandBand = (1.0 - smoothstep(0.0, 1.35, wy)) * (1.0 - smoothstep(0.26, 0.48, slopeAmt));
      if (uPbrReady > 0.5 && wy > -0.35) {
        float dualMix = smoothstep(0.22, 0.78, fbmMacro);
        if (isRock < 0.96 && isSnow < 0.96) {
          vec3 grassTex = sampleDualScale(uPbrGrass, wp, 0.085, dualMix);
          grassPbr = mix(grassPbr, grassTex * vec3(0.86, 1.02, 0.74), 0.68);
        }
        if (isForest > 0.01) {
          vec3 forestTex = sampleDualScale(uPbrForest, wp, 0.11, dualMix);
          forestPbr = mix(forestPbr, forestTex * vec3(0.58, 0.76, 0.50), 0.70);
        }
        if (isSand > 0.01 || sandBand > 0.01) {
          vec3 sandTex = sampleDualScale(uPbrSand, wp, 0.075, dualMix);
          sandPbr = mix(sandPbr, sandTex * vec3(1.06, 0.96, 0.78), 0.72);
          beachSand = mix(beachSand, sandTex * vec3(1.02, 0.96, 0.84), 0.64);
        }
        if (isRock > 0.01) {
          vec3 rockTri = sampleTriplanar(uPbrRock, vAtlasWorldPos, vAtlasWorldNormal, 0.13);
          vec3 rockTriLit = rockTri * strata * (0.88 + 0.24 * fbmFine);
          rockPbr = mix(rockTriLit, rockTriLit * vec3(0.38, 0.35, 0.34), clamp(isVolcZone * 0.92, 0.0, 0.95));
        }
        if (isSnow > 0.01) {
          vec3 snowTex = sampleDualScale(uPbrSnow, wp, 0.065, dualMix);
          snowPbr = mix(snowPbr, snowTex * vec3(0.95, 0.99, 1.04), 0.70);
        }
      }

      vec3 pbrGround = grassPbr;
      pbrGround = mix(pbrGround, forestPbr, clamp(isForest * 0.92, 0.0, 0.95));
      pbrGround = mix(pbrGround, soilPbr, clamp(isSoil * 0.85, 0.0, 0.90));
      pbrGround = mix(pbrGround, swampPbr, clamp(isSwamp * 0.72, 0.0, 0.78));
      pbrGround = mix(pbrGround, grassPbr, clamp(isMeadow * 0.75, 0.0, 0.80));
      pbrGround = mix(pbrGround, sandPbr, clamp(isSand * 0.94, 0.0, 0.96));
      pbrGround = mix(pbrGround, rockPbr, isRock * 0.92);
      pbrGround = mix(pbrGround, snowPbr, isSnow * 0.94);

      // Warm damp sandy shore meeting the ONE animated 3D ocean cleanly
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.76);

      // Break up residual biome transitions smoothly in world space (suppressed on Tomarak basalt so painted snow doesn't bleed white)
      pbrGround = mix(pbrGround, vCol * (0.92 + 0.16 * (fbmFine - 0.5)), 0.18 * (1.0 - isVolcZone));

      // Soft organic stone-cobble / earth blend inside the nearest visible capital hub
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float cityMask = 1.0 - smoothstep(hubR * 0.34, hubR * 0.94, cityDist);
        float cobbleGrain = atlasVNoise(wp * 2.4) * 0.5 + atlasVNoise(ATLAS_ROT * wp * 5.2) * 0.5;
        vec3 cobbleCol = mix(vec3(0.22, 0.19, 0.14), vec3(0.32, 0.28, 0.22), cobbleGrain);
        vec3 earthCol = mix(vec3(0.20, 0.16, 0.09), vec3(0.11, 0.18, 0.06), smoothstep(0.25, 0.78, fbmMed));
        pbrGround = mix(pbrGround, mix(earthCol, cobbleCol, cityMask * 0.65), cityMask * 0.44 * (1.0 - isRock));
      }

      // Subtle biome-tinted atmospheric haze (#1429 #10 light) for oblique/close views only
      float hazeDist = length(vAtlasWorldPos.xz - cameraPosition.xz);
      float hazeAmt = smoothstep(uTerraConaSpan * 1.15, uTerraConaSpan * 3.4, hazeDist)
        * (1.0 - smoothstep(260.0, 620.0, uTerraConaSpan)) * 0.26;
      vec3 coolMist = vec3(0.58, 0.69, 0.76);
      vec3 warmDust = vec3(0.76, 0.68, 0.54);
      vec3 hazeCol = mix(coolMist, warmDust, clamp(isSand + isSoil * 0.6, 0.0, 1.0));
      pbrGround = mix(pbrGround, hazeCol, hazeAmt);

      diffuseColor.rgb = pbrGround * (0.92 + 0.16 * (fine - 0.5) + 0.10 * (mid - 0.5));
    }
  } else` : ''}
  {
    // Warm sunlit meadow vs rich forest soil variation (breaks flat green plastic look at ALL spans)
    vec3 warmEarth = vec3(0.56, 0.49, 0.34);
    vec3 sunGrass = vec3(0.60, 0.72, 0.38);
    vec3 cliffRock = vec3(0.47, 0.49, 0.46);
    vec3 wetSand = vec3(0.58, 0.55, 0.41);

    float earthPatch = smoothstep(0.54, 0.84, macro) * smoothstep(1.2, 4.0, wy) * (1.0 - smoothstep(10.0, 18.0, wy));
    diffuseColor.rgb = mix(diffuseColor.rgb, warmEarth, earthPatch * 0.28);
    diffuseColor.rgb = mix(diffuseColor.rgb, sunGrass, smoothstep(0.42, 0.78, mid) * 0.16 * (1.0 - slopeAmt));

    // Steep slope rock strata blending (only on real cliffs/ridges, never gentle rolling meadows)
    float rockMask = smoothstep(0.18, 0.44, slopeAmt);
    float strata = 0.88 + 0.20 * sin(wy * 2.6 + macro * 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock * strata, rockMask * 0.65);

    // Coastal damp-sand & shoreline darkening near water level
    float coastBand = 1.0 - smoothstep(0.0, 1.8, abs(wy - 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, wetSand, coastBand * 0.32);

    // Multi-scale crisp luminance grain (stays readable from planet zoom down to tavern close-up!)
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
    float distFadeN = mix(1.0, 0.25, smoothstep(120.0, 480.0, uTerraConaSpan));
    vec3 worldPerturb;
    if (uPbrReady > 0.5) {
      float rockMaskN = smoothstep(0.12, 0.34, slopeN);
      vec3 gNor = vec3(0.0, 0.0, 1.0);
      if (rockMaskN < 0.98) {
        gNor = sampleDualScale(uPbrGroundNor, nWp, 0.085, 0.5) * 2.0 - 1.0;
      }
      vec3 rNor = vec3(0.0, 0.0, 1.0);
      if (rockMaskN > 0.02) {
        rNor = sampleTriplanar(uPbrRockNor, vAtlasWorldPos, vAtlasWorldNormal, 0.13) * 2.0 - 1.0;
      }
      vec3 mixedNor = mix(gNor, rNor, rockMaskN);
      float bumpStr = mix(0.42, 0.92, rockMaskN) * distFadeN;
      worldPerturb = vec3(mixedNor.x * bumpStr, mixedNor.y * bumpStr * 0.25, mixedNor.z * bumpStr);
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
  float rockR = smoothstep(0.14, 0.36, slopeR + max(0.0, wyR - 16.0) * 0.014);
  float isTomarakR = 1.0 - smoothstep(80.0, 125.0, length(vAtlasWorldPos.xz - vec2(670.0, 362.0)));
  float snowR = smoothstep(26.0, 36.0, wyR) * (1.0 - smoothstep(0.28, 0.48, slopeR)) * (1.0 - isTomarakR);
  float microRough = 0.0;
  ${enableDetailShader && terraCona ? 'if (uPbrReady > 0.5 && wyR > -0.35) { microRough = length(texture2D(uPbrGroundNor, vAtlasWorldPos.xz * 0.085).xy - vec2(0.5)) * 0.34 - 0.04; }' : ''}
  roughnessFactor = clamp(mix(0.90, 0.72, rockR) + microRough, 0.22, 0.98);
  roughnessFactor = mix(roughnessFactor, 0.44, snowR);
  roughnessFactor = mix(roughnessFactor, 0.24, wetShore * 0.74);
  ${terraCona ? '} else if (uTerraConaActive > 0.5) { roughnessFactor = 0.96; }' : ''}
}`,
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
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v10`;
  mat.needsUpdate = true;
  return mat;
}

export class AtlasThreeWorldTerrain {
  readonly rootGroup = new THREE.Group();
  private readonly chunks = new Map<string, TerrainChunkNode>();
  private source: AtlasWorldHeightfieldSource | null = null;
  private catalog: AtlasTerrainRegionCatalog | null = null;
  private regionSources = new Map<string, AtlasWorldHeightfieldSource>();
  private lastPlan: AtlasWorldTerrainChunkPlan | null = null;
  private lastActiveRegionIds: readonly string[] = [];
  private incrementalSyncCount = 0;
  private dirtyRemeshCount = 0;
  private readonly stitchSignatures = new Map<string, string>();
  private readonly dirtyChunkInvalidations = new Set<string>();
  private lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null = null;
  private preserveNonDirtyOnRevisionChange = false;
  private preserveCacheOnNextSync = false;
  private forceFullRemesh = false;
  private enhancedMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly fallbackHeightTexture = { value: null as THREE.DataTexture | null };
  private readonly fallbackHeightBounds = { value: new THREE.Vector4() };
  private readonly placeholderWhiteTex = createPlaceholder1x1Texture(255, 255, 255, true);
  private readonly placeholderNormalTex = createPlaceholder1x1Texture(128, 128, 255, false);
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private pbrMapsRequested = false;
  private disposed = false;
  private readonly terraConaUniforms: TerraConaTerrainUniforms = {
    active: { value: 0 },
    map: { value: null },
    mapReady: { value: 0 },
    span: { value: 1200 },
    cityHub: { value: new THREE.Vector4(0, 0, 0, 0) },
    political: { value: 0 },
    politicalMap: { value: null },
    politicalReady: { value: 0 },
    pbrGrass: { value: this.placeholderWhiteTex },
    pbrForest: { value: this.placeholderWhiteTex },
    pbrSand: { value: this.placeholderWhiteTex },
    pbrRock: { value: this.placeholderWhiteTex },
    pbrSnow: { value: this.placeholderWhiteTex },
    pbrGroundNor: { value: this.placeholderNormalTex },
    pbrRockNor: { value: this.placeholderNormalTex },
    pbrReady: { value: 0 },
  };
  private terraConaTexture: THREE.Texture | null = null;
  private terraConaPoliticalTex: THREE.DataTexture | null = null;
  private terraConaLoading = false;
  private terraConaLoadToken = 0;
  private heightTex: THREE.DataTexture | null = null;
  private heightTexRevision = '';
  private heightTexBounds: AtlasWorldTerrainBounds | null = null;
  private readonly tileCache = new AtlasThreeTerrainTileCache();
  private streamingBudget: AtlasStreamingPresetBudget | null = null;
  private presetId: AtlasGraphicsPresetId = 'balanced';

  constructor(
    private readonly getTerrainMaterial: () => THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:shared-world-terrain';
  }

  private disposeEnhancedMaterial(): void {
    if (!this.enhancedMaterial) return;
    this.cloneRegistry?.unregister(this.enhancedMaterial);
    this.enhancedMaterial.dispose();
    this.enhancedMaterial = null;
  }

  /** Clears cached terrain material and mounted chunk meshes so the next chunk sync rebuilds cleanly under the active world seed. */
  invalidateMaterial(): void {
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  /** Apply quality preset shader mode + dispose stale cloned textures cleanly across ALL preset changes. */
  setPresetId(nextPresetId: AtlasGraphicsPresetId): void {
    if (nextPresetId === this.presetId) return;
    this.presetId = nextPresetId;
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  /** Switch AuthZ tile cache scope; purges & disposes foreign-scope entries AND live chunks + enhancedMaterial immediately. */
  setAuthScope(authScopeKey: string, force = false): number {
    const prevScope = this.tileCache.getStats().authScopeKey;
    if (!force && prevScope === authScopeKey) {
      return 0;
    }
    const purged = this.tileCache.setAuthScope(authScopeKey, force);
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.disposeEnhancedMaterial();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.heightTexRevision = '';
    this.preserveNonDirtyOnRevisionChange = false;
    this.preserveCacheOnNextSync = false;
    this.forceFullRemesh = true;
    return purged;
  }

  handleContextRestored(): void {
    if (this.heightTex) {
      this.heightTex.needsUpdate = true;
    }
    if (this.terraConaTexture) {
      this.terraConaTexture.needsUpdate = true;
    }
    if (this.terraConaPoliticalTex) {
      this.terraConaPoliticalTex.needsUpdate = true;
    }
  }

  hasTerraConaTexture(): boolean {
    return this.terraConaPoliticalTex !== null || this.terraConaUniforms.mapReady.value > 0.5;
  }

  private ensureTerraConaPoliticalTexture(): void {
    if (this.terraConaPoliticalTex) return;
    const buf = buildTerraConaPoliticalMapBuffer();
    const copy = new Uint8Array(buf.data);
    const tex = new THREE.DataTexture(copy, buf.width, buf.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.terraConaPoliticalTex = tex;
    this.terraConaUniforms.politicalMap.value = tex;
    this.terraConaUniforms.politicalReady.value = 1;
  }

  /** Toggle Terra Cona surface instantaneously between political `Karte` and 3D PBR `Satellit`. */
  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    const isPolitical = style === 'political';
    if (isPolitical) {
      this.ensureTerraConaPoliticalTexture();
    }
    this.terraConaUniforms.political.value = isPolitical ? 1 : 0;
  }

  private ensureTerraConaPbrMaps(onReady?: () => void): void {
    if (this.pbrMapsRequested) return;
    if (!resolveAtlasMaterialQualityTier(this.presetId).enableTerrainDetailShader) return;
    this.pbrMapsRequested = true;
    const kinds = ['grass', 'forest', 'sand', 'rock', 'snow'] as const;
    let remaining = kinds.length;
    const token = this.terraConaLoadToken;
    const markReady = (): void => {
      if (this.disposed || token !== this.terraConaLoadToken) return;
      remaining -= 1;
      if (remaining <= 0) {
        this.terraConaUniforms.pbrReady.value = 1;
        onReady?.();
      }
    };
    const grass = this.pbrMapCache.loadSet('grass', markReady);
    const forest = this.pbrMapCache.loadSet('forest', markReady);
    const sand = this.pbrMapCache.loadSet('sand', markReady);
    const rock = this.pbrMapCache.loadSet('rock', markReady);
    const snow = this.pbrMapCache.loadSet('snow', markReady);
    if (!grass || !forest || !sand || !rock || !snow) return;
    this.terraConaUniforms.pbrGrass.value = grass.diff;
    this.terraConaUniforms.pbrForest.value = forest.diff;
    this.terraConaUniforms.pbrSand.value = sand.diff;
    this.terraConaUniforms.pbrRock.value = rock.diff;
    this.terraConaUniforms.pbrSnow.value = snow.diff;
    this.terraConaUniforms.pbrGroundNor.value = grass.nor;
    this.terraConaUniforms.pbrRockNor.value = rock.nor;
  }

  /** Activate or disable the unified Terra Cona 3D relief + political atlas shader. */
  setTerraConaEnabled(enabled: boolean, onTextureReady?: () => void): void {
    const prevActive = this.terraConaUniforms.active.value > 0.5;
    this.terraConaUniforms.active.value = enabled ? 1 : 0;
    if (prevActive !== enabled) {
      this.invalidateMaterial();
    }
    if (!enabled) {
      this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
      this.terraConaUniforms.political.value = 0;
      return;
    }
    this.ensureTerraConaPoliticalTexture();
    this.ensureTerraConaPbrMaps(onTextureReady);
    this.terraConaUniforms.mapReady.value = 1;
    onTextureReady?.();
  }

  /** Zero-alloc per-frame update of zoom span & nearest visible capital hub for urban PBR blend. */
  updateTerraConaFrame(
    span: number,
    cityHubX = 0,
    cityHubZ = 0,
    cityHubRadius = 0,
    cityHubActive = false,
  ): void {
    this.terraConaUniforms.span.value = Number.isFinite(span) ? span : 1200;
    this.terraConaUniforms.cityHub.value.set(
      cityHubX,
      cityHubZ,
      cityHubRadius,
      cityHubActive ? 1 : 0,
    );
  }

  /** Apply preset-scoped chunk & LRU cache limits (no-op if unchanged). */
  applyStreamingBudget(budget: AtlasStreamingPresetBudget): void {
    const prev = this.streamingBudget;
    if (
      prev &&
      prev.presetId === budget.presetId &&
      prev.maxCachedTerrainTiles === budget.maxCachedTerrainTiles &&
      prev.maxCacheBytes === budget.maxCacheBytes &&
      prev.maxTerrainChunks === budget.maxTerrainChunks &&
      prev.maxTerrainLod === budget.maxTerrainLod &&
      prev.terrainChunkResolution === budget.terrainChunkResolution &&
      prev.terrainSplitScreenPx === budget.terrainSplitScreenPx
    ) {
      return;
    }
    this.streamingBudget = budget;
    this.setPresetId(budget.presetId);
    this.tileCache.applyLimits(budget.maxCachedTerrainTiles, budget.maxCacheBytes);
  }


  private createLifecycleContext(): WorldTerrainLifecycleContext {
    const s = this;
    return {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, pbrMapCache: s.pbrMapCache,
      placeholderWhiteTex: s.placeholderWhiteTex, placeholderNormalTex: s.placeholderNormalTex,
      terraConaUniforms: s.terraConaUniforms, fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      dirtyChunkInvalidations: s.dirtyChunkInvalidations, regionSources: s.regionSources,
      disposeEnhancedMaterial: () => s.disposeEnhancedMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      dispose: () => s.dispose(),
      rebuildHeightTextureFromBounds: (b, r, fn) => s.rebuildHeightTextureFromBounds(b, r, fn),
      get source() { return s.source; }, set source(v) { s.source = v; },
      get catalog() { return s.catalog; }, set catalog(v) { s.catalog = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastDirtyBounds() { return s.lastDirtyBounds; }, set lastDirtyBounds(v) { s.lastDirtyBounds = v; },
      get heightTex() { return s.heightTex; }, set heightTex(v) { s.heightTex = v; },
      get heightTexBounds() { return s.heightTexBounds; }, set heightTexBounds(v) { s.heightTexBounds = v; },
      get heightTexRevision() { return s.heightTexRevision; }, set heightTexRevision(v) { s.heightTexRevision = v; },
      get terraConaPoliticalTex() { return s.terraConaPoliticalTex; }, set terraConaPoliticalTex(v) { s.terraConaPoliticalTex = v; },
      get pbrMapsRequested() { return s.pbrMapsRequested; }, set pbrMapsRequested(v) { s.pbrMapsRequested = v; },
      get terraConaTexture() { return s.terraConaTexture; }, set terraConaTexture(v) { s.terraConaTexture = v; }, get terraConaLoading() { return s.terraConaLoading; }, set terraConaLoading(v) { s.terraConaLoading = v; },
      get terraConaLoadToken() { return s.terraConaLoadToken; }, set terraConaLoadToken(v) { s.terraConaLoadToken = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
      get disposed() { return s.disposed; }, set disposed(v) { s.disposed = v; },
    };
  }

  setSource(
    source: AtlasWorldHeightfieldSource | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainSource(this.createLifecycleContext(), source, dirtyBounds, options);
  }

  setCatalog(
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainCatalog(this.createLifecycleContext(), catalog, dirtyBounds, options);
  }

  getSource(): AtlasWorldHeightfieldSource | null {
    return this.source;
  }

  /** O(1) active terrain revision key for render-path caches without allocating getStats(). */
  getRevisionKey(): string | null {
    return this.catalog?.revisionKey ?? this.source?.revisionKey ?? null;
  }

  /** Last incremental dirty world rect associated with the current revisionKey (null on full reset). */
  getLastDirtyBounds(): {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null {
    return this.lastDirtyBounds ? { ...this.lastDirtyBounds } : null;
  }

  getCatalog(): AtlasTerrainRegionCatalog | null {
    return this.catalog;
  }

  getHeightFieldTexture() {
    return readTerrainHeightFieldTexture(this.heightTex, this.heightTexBounds, this.source, this.catalog);
  }

  private rebuildHeightTextureFromBounds(
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sampleFn: (wx: number, wz: number) => number,
  ): void {
    const state = {
      heightTex: this.heightTex,
      heightTexBounds: this.heightTexBounds,
      heightTexRevision: this.heightTexRevision,
      fallbackHeightTexture: this.fallbackHeightTexture,
      fallbackHeightBounds: this.fallbackHeightBounds,
    };
    rebuildWorldTerrainHeightTexture(state, bounds, revisionKey, sampleFn);
    this.heightTex = state.heightTex;
    this.heightTexBounds = state.heightTexBounds;
    this.heightTexRevision = state.heightTexRevision;
  }

  private resolveSourceForChunk(desc: AtlasTerrainChunkDescriptor): AtlasWorldHeightfieldSource | null {
    if (desc.regionId) {
      return this.regionSources.get(desc.regionId) ?? this.source;
    }
    return this.source;
  }

  private resolveChunkMaterial(): THREE.Material {
    if (this.enhancedMaterial) return this.enhancedMaterial;
    const base = this.getTerrainMaterial();
    if (base instanceof THREE.MeshStandardMaterial) {
      this.enhancedMaterial = enhanceWorldTerrainMaterial(
        base,
        undefined,
        this.presetId,
        this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
      );
      if (this.enhancedMaterial !== base) {
        this.cloneRegistry?.register(base, this.enhancedMaterial);
      }
      return this.enhancedMaterial;
    }
    return base;
  }

  /** Mounted terrain chunk meshes for accurate 3D raycast picking under cursor (Phase A). */
  getChunkMeshes(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const node of this.chunks.values()) {
      out.push(node.mesh);
    }
    return out;
  }

  isTerrainHitVisible(object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    return checkTerrainHitVisible(this.chunks, this.rootGroup.visible, this.fallbackHeightTexture, this.fallbackHeightBounds, object, point);
  }

  sampleElevation(worldX: number, worldZ: number): number {
    if (this.catalog) {
      return (
        sampleCatalogWorldHeight(this.catalog, worldX, worldZ) +
        ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP
      );
    }
    if (!this.source) return 0;
    return sampleWorldHeight(this.source, worldX, worldZ) + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
  }


  sync(input: WorldTerrainSyncInput): AtlasWorldTerrainChunkPlan | null {
    // Live getter/setter context so applyStreamingBudget() / setAuthScope() updates
    // take effect immediately during the same sync call.
    const s = this;
    const ctx: WorldTerrainSyncContext = {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, cloneRegistry: s.cloneRegistry,
      getTerrainMaterial: s.getTerrainMaterial,
      get source() { return s.source; },
      get catalog() { return s.catalog; },
      get presetId() { return s.presetId; },
      get streamingBudget() { return s.streamingBudget; },
      get terraConaUniforms() { return s.terraConaUniforms; },
      fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      applyStreamingBudget: (b) => s.applyStreamingBudget(b),
      setAuthScope: (k, f) => s.setAuthScope(k, f),
      resolveSourceForChunk: (d) => s.resolveSourceForChunk(d),
      resolveChunkMaterial: () => s.resolveChunkMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      disposeChunkMaterial: (n) => s.disposeChunkMaterial(n),
      enhanceMaterial: enhanceWorldTerrainMaterial,
      syncFallbackMasks: () => s.syncFallbackMasks(),
      dirtyChunkInvalidations: s.dirtyChunkInvalidations,
      get dirtyRemeshCount() { return s.dirtyRemeshCount; }, set dirtyRemeshCount(v) { s.dirtyRemeshCount = v; },
      get incrementalSyncCount() { return s.incrementalSyncCount; }, set incrementalSyncCount(v) { s.incrementalSyncCount = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
    };
    return syncWorldTerrainChunks(ctx, input);
  }

  getStats(): AtlasThreeWorldTerrainStats {
    return buildTerrainStats(
      this.chunks, this.lastPlan, this.lastActiveRegionIds, this.catalog, this.source,
      this.incrementalSyncCount, this.dirtyRemeshCount, this.tileCache,
    );
  }

  releaseSceneResources(): void {
    releaseTerrainSceneResources(this.createLifecycleContext());
  }

  dispose(): void {
    disposeTerrain(this.createLifecycleContext());
  }

  private disposeChunkNode(node: TerrainChunkNode): void {
    this.rootGroup.remove(node.mesh);
    node.geometry.dispose();
    this.disposeChunkMaterial(node);
  }

  private disposeChunkMaterial(node: TerrainChunkNode): void {
    if (node.fallbackMask) {
      if (node.mesh.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(node.mesh.material);
      }
      node.mesh.material.dispose();
    }
  }


  private syncFallbackMasks(): void {
    syncWorldTerrainFallbackMasks({ chunks: this.chunks });
  }
}

