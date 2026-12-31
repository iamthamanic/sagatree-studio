/**
 * atlas-three-runtime-shaders — Lighting specs, GLSL shaders, runtime config types,
 * and procedural textures/environment helpers extracted from atlas-three-runtime.ts.
 */
import * as THREE from 'three';
import {
  buildSolavisCityWaterDepthGlsl,
  createSolavisEquirectangularEnvMap,
} from '../../solavis-engine';
import type {
  AtlasGraphicsPresetId,
  AtlasWorldScenePlan,
} from '../../../domains/world/atlas';
import type { AtlasThreeCameraView } from './atlas-three-camera';
import {
  ATLAS_THREE_SURFACES,
  type AtlasThreeSurfaceSpec,
} from './atlas-three-scene';
import type { AtlasThreeTerraConaStats } from './atlas-three-terra-cona';

export const EMPTY_TERRA_CONA_STATS: AtlasThreeTerraConaStats = {
  enabled: false,
  lod: 'hidden',
  visibleCities: 0,
  visibleSites: 0,
  customBuildingCount: 0,
  instanceCount: 0,
  roadCount: 0,
  treeCount: 0,
  loadedAssets: 0,
  mapReady: false,
  highlightDisposedCount: 0,
};

export const SURFACE_SPEC_BY_KEY: ReadonlyMap<string, AtlasThreeSurfaceSpec> = new Map(
  Object.entries(ATLAS_THREE_SURFACES),
);

export type AtlasThreeLightingMode = 'day' | 'evening' | 'night';
export type AtlasThreeStyleMode = 'pbr' | 'illustrated' | 'cel';

export type AtlasThreeProjectedPin = {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly left: number;
  readonly top: number;
  readonly visible: boolean;
  /** Projected screen-space pixel span of the pin's World-Space footprint (for hierarchy reveal). */
  readonly projectedSpanPx?: number;
};

export type AtlasThreeRuntimeConfig = {
  readonly canvas: HTMLCanvasElement;
  readonly presetId: AtlasGraphicsPresetId;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  readonly onContextLostChange?: (lost: boolean) => void;
  /** SCM-05 / SCM-07: emits camera-driven `activeEditorMapId` from AtlasWorldScenePlan without doc-swap. */
  readonly onActiveEditorMapChange?: (mapId: string | null) => void;
};

export type LightingSpec = {
  readonly skyZenith: string;
  readonly skyHorizon: string;
  readonly sunGlow: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly fillColor: string;
  readonly fillIntensity: number;
  readonly exposure: number;
  readonly waterDeep: string;
  readonly waterShallow: string;
  readonly waterSky: string;
  readonly meadowLight: string;
  readonly meadowDark: string;
  readonly sunDir: readonly [number, number, number];
};

export const OUTDOOR_LIGHTING: Readonly<Record<AtlasThreeLightingMode, LightingSpec>> = {
  day: {
    // Sculptural warm Fantasy-Diorama sun (#1498 Slice 1 — longer, warmer shadows)
    skyZenith: '#336a8a',
    skyHorizon: '#9fc2c8',
    sunGlow: '#ffe9be',
    hemiSky: '#cfe4f0',
    hemiGround: '#4a5a3a',
    hemiIntensity: 1.12,
    sunColor: '#ffe0a8',
    sunIntensity: 3.35,
    fillColor: '#7eaed4',
    fillIntensity: 0.44,
    exposure: 1.04,
    waterDeep: '#0d3f58',
    waterShallow: '#2894a1',
    waterSky: '#a8d1d8',
    meadowLight: '#83a85d',
    meadowDark: '#567c44',
    sunDir: [-16, 11.5, 11.5],
  },
  evening: {
    // Golden Hour diorama mood (#1498 Slice 1)
    skyZenith: '#2a3b59',
    skyHorizon: '#c98862',
    sunGlow: '#ffb266',
    hemiSky: '#f2c199',
    hemiGround: '#433b42',
    hemiIntensity: 1.32,
    sunColor: '#ff9c48',
    sunIntensity: 3.65,
    fillColor: '#8ba2c7',
    fillIntensity: 0.56,
    exposure: 1.10,
    waterDeep: '#1d394f',
    waterShallow: '#4e6f82',
    waterSky: '#dfa580',
    meadowLight: '#869653',
    meadowDark: '#52633c',
    sunDir: [-20, 6.8, 11],
  },
  night: {
    // Moonlight with warm city torches (#1498 Slice 1)
    skyZenith: '#081220',
    skyHorizon: '#192e44',
    sunGlow: '#9ec2f0',
    hemiSky: '#6384b6',
    hemiGround: '#1b2430',
    hemiIntensity: 0.90,
    sunColor: '#a8c8f8',
    sunIntensity: 1.50,
    fillColor: '#4c6588',
    fillIntensity: 0.46,
    exposure: 1.03,
    waterDeep: '#0a1c2b',
    waterShallow: '#1b3e52',
    waterSky: '#4a688c',
    meadowLight: '#3b5748',
    meadowDark: '#263a33',
    sunDir: [10, 12.5, -11],
  },
};

export const INDOOR_LIGHTING: LightingSpec = {
  skyZenith: '#11161d',
  skyHorizon: '#191f26',
  sunGlow: '#ffd4a3',
  hemiSky: '#c9bba6',
  hemiGround: '#4a3829',
  hemiIntensity: 1.55,
  sunColor: '#ffe0b4',
  sunIntensity: 2.6,
  fillColor: '#a6b8cc',
  fillIntensity: 0.56,
  exposure: 1.16,
  waterDeep: '#102f3a',
  waterShallow: '#2a6670',
  waterSky: '#4e6c72',
  meadowLight: '#242930',
  meadowDark: '#14181e',
  sunDir: [-9, 17, 7],
};

export const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunGlow;
uniform vec3 uSunDir;
uniform float uPostFxActive;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));
  float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunGlow * pow(sunAmt, 14.0) * 0.28;
  col += uSunGlow * pow(sunAmt, 128.0) * 0.45;
  gl_FragColor = vec4(col, 1.0);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

export const WATER_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uTile;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform float uWaterQuality;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
uniform float uTopDown;
uniform float uPolitical;
uniform float uPostFxActive;
uniform sampler2D uWorldHeightTex;
uniform float uHasWorldHeight;
uniform vec2 uWorldMin;
uniform vec2 uWorldExtent;
uniform float uHeightMin;
uniform float uHeightMax;
uniform float uWaterLevel;
uniform sampler2D uCloudShadowMap;
uniform float uHasCloudShadowMap;
uniform vec2 uCloudShadowOffset;
uniform float uCloudShadowScale;
uniform float uCloudShadowIntensity;
uniform float uCloudShadowZoomFade;
uniform float uCloudShadowSoftness;
uniform vec3 uCloudShadowTint;
varying vec3 vWorld;
${buildSolavisCityWaterDepthGlsl()}

float wave(vec2 p) {
  return sin(p.x * 0.93 - p.y * 0.58 + uTime * 0.52) * 0.20
       + sin(p.y * 1.41 + p.x * 0.67 - uTime * 0.44) * 0.20
       + sin((p.x * 0.31 - p.y * 0.95) * 1.85 + uTime * 0.68) * 0.20
       + cos((p.x * 0.88 + p.y * 0.47) * 2.35 - uTime * 0.77) * 0.20
       + cos((p.x * 0.53 - p.y * 0.85) * 3.15 + uTime * 0.61) * 0.20;
}

// Organic rotated hash/value noise for natural water foam & caustics (ZERO grid artifacts)
float waterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x),
    mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float waterFbm(vec2 p) {
  mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
  float v = 0.0;
  v += 0.54 * waterNoise(p);
  p = r * p * 2.03 + vec2(7.3, -4.1);
  v += 0.30 * waterNoise(p);
  p = r * p * 2.11 + vec2(-3.7, 9.2);
  v += 0.16 * waterNoise(p);
  return v;
}

// 4-wave directional Gerstner normal + analytical Jacobian determinant (#1429 #13 & #15)
vec4 gerstnerNormalJacobian(vec2 xz, float atten, float hiFreqFade) {
  vec2 d[4];
  d[0] = normalize(vec2(0.84, 0.54));
  d[1] = normalize(vec2(-0.62, 0.78));
  d[2] = normalize(vec2(0.28, -0.96));
  d[3] = normalize(vec2(-0.91, -0.41));
  float freq[4];
  freq[0] = 0.16; freq[1] = 0.29; freq[2] = 0.47; freq[3] = 0.73;
  float steep[4];
  steep[0] = 0.085; steep[1] = 0.07; steep[2] = 0.06 * hiFreqFade; steep[3] = 0.045 * hiFreqFade;
  float speed[4];
  speed[0] = 0.82; speed[1] = 1.08; speed[2] = 1.34; speed[3] = 1.62;

  float nx = 0.0;
  float nz = 0.0;
  float jxx = 1.0;
  float jzz = 1.0;
  float jxz = 0.0;
  for (int i = 0; i < 4; i++) {
    float ph = dot(xz, d[i]) * freq[i] + uTime * speed[i];
    float s = sin(ph);
    float c = cos(ph);
    float qa = steep[i] * atten;
    nx -= d[i].x * qa * c;
    nz -= d[i].y * qa * c;
    jxx -= qa * d[i].x * d[i].x * s;
    jzz -= qa * d[i].y * d[i].y * s;
    jxz -= qa * d[i].x * d[i].y * s;
  }
  float jac = jxx * jzz - jxz * jxz;
  return vec4(normalize(vec3(nx, 1.0, nz)), jac);
}

void main() {
  float overview = smoothstep(380.0, 760.0, uSpan) * (1.0 - clamp(uTopDown, 0.0, 1.0));
  if (uPolitical > 0.5) {
    float pCoastal = 0.0;
    if (uHasWorldHeight > 0.5) {
      vec2 ext = max(uWorldExtent, vec2(1e-3));
      vec2 pHuv = (vWorld.xz - uWorldMin) / ext;
      vec2 pCl = clamp(pHuv, 0.0, 1.0);
      float pOut = 1.0 - smoothstep(0.0, 0.05, max(max(max(-pHuv.x, pHuv.x - 1.0), max(-pHuv.y, pHuv.y - 1.0)), 0.0));
      float pEdge = smoothstep(0.0, 0.05, min(min(pCl.x, 1.0 - pCl.x), min(pCl.y, 1.0 - pCl.y)));
      float pBed = mix(uHeightMin, mix(uHeightMin, uHeightMax, texture2D(uWorldHeightTex, pCl).r), pEdge * pOut);
      pCoastal = (1.0 - smoothstep(0.0, mix(9.5, 1.8, overview), max(0.0, uWaterLevel - pBed))) * pOut * pEdge;
    } else {
      pCoastal = 1.0 - smoothstep(uSpan * 0.55, uSpan * 2.2, length(vWorld.xz - uFocus));
    }
    vec3 polCol = mix(vec3(0.13, 0.30, 0.44), vec3(0.28, 0.50, 0.64), clamp(pCoastal * 0.78, 0.0, 1.0));
    gl_FragColor = vec4(polCol, clamp(uOpacity, 0.0, 1.0));
    if (uPostFxActive < 0.5) {
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
    return;
  }

  float rippleAtten = 1.0 - smoothstep(45.0, 185.0, uSpan) * 0.88;
  float hiFreqFade = 1.0 - smoothstep(55.0, 190.0, uSpan);
  // Domain-warp ocean coordinates so swells never align into diagonal stripes at overview zoom
  float warpStrength = uWaterQuality > 0.5 ? mix(18.0, 56.0, smoothstep(60.0, 260.0, uSpan)) : 0.0;
  vec2 warpedXZ = vWorld.xz;
  if (warpStrength > 0.0) {
    vec2 warp = vec2(
      waterFbm(vWorld.xz * 0.011 + vec2(1.7, -3.2)),
      waterFbm(vWorld.xz * 0.011 + vec2(-4.1, 2.6))
    ) - 0.5;
    warpedXZ = vWorld.xz + warp * warpStrength;
  }
  vec2 p = warpedXZ / uTile;
  float h1 = wave(p * 1.15);
  float h2 = wave(p * 2.45 + vec2(3.7, -2.3));
  vec4 gerstner = gerstnerNormalJacobian(warpedXZ, rippleAtten, hiFreqFade);
  float eps = 0.08;
  float gx = ((wave((p + vec2(eps, 0.0)) * 1.15) - h1) * 0.35
           + (wave((p + vec2(eps * 0.7, 0.0)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.16 * hiFreqFade) * rippleAtten;
  float gz = ((wave((p + vec2(0.0, eps)) * 1.15) - h1) * 0.35
           + (wave((p + vec2(0.0, eps * 0.7)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.16 * hiFreqFade) * rippleAtten;
  float fbmNx = 0.0;
  float fbmNz = 0.0;
  if (uWaterQuality > 0.5 && rippleAtten > 0.05) {
    float fbmN = waterFbm(vWorld.xz * 0.032 + vec2(uTime * 0.015, -uTime * 0.012));
    fbmNx = (waterFbm((vWorld.xz + vec2(2.4, 0.0)) * 0.032 + vec2(uTime * 0.015, -uTime * 0.012)) - fbmN) * rippleAtten * 0.42;
    fbmNz = (waterFbm((vWorld.xz + vec2(0.0, 2.4)) * 0.032 + vec2(uTime * 0.015, -uTime * 0.012)) - fbmN) * rippleAtten * 0.42;
  }
  vec3 n = normalize(gerstner.xyz + vec3(-gx - fbmNx, 0.0, -gz - fbmNz));
  float foamNoise = waterFbm(vWorld.xz * 0.055 + vec2(uTime * 0.03, -uTime * 0.02));
  float crestFoam = (1.0 - smoothstep(0.58, 0.86, gerstner.w))
    * smoothstep(0.50, 0.78, foamNoise)
    * (1.0 - smoothstep(90.0, 290.0, uSpan)) * 0.34;
  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 0.0001), 3.3);

  float coastal = 0.0;
  float foam = 0.0;
  float col_caustics = 0.0;
  float waterDepth = 12.0;
  float outAlpha = clamp(uOpacity, 0.0, 1.0);
  vec3 beerTransmittance = vec3(1.0);
  if (uHasWorldHeight > 0.5) {
    vec2 extent = max(uWorldExtent, vec2(1e-3));
    vec2 huv = (vWorld.xz - uWorldMin) / extent;
    vec2 huvClamped = clamp(huv, 0.0, 1.0);
    float outside = max(max(max(-huv.x, huv.x - 1.0), max(-huv.y, huv.y - 1.0)), 0.0);
    float outsideFade = 1.0 - smoothstep(0.0, 0.05, outside);
    vec3 htSample = texture2D(uWorldHeightTex, huvClamped).rgb;
    vec2 cityH = solavisSampleCityWaterHeight(vWorld.xz, htSample.rg);
    float hNorm = cityH.x;
    // Signed coastline distance packed into G channel (#1498 S2): < 0 = sea, 0 = shore, ±24 wu
    float coastDistWu = (cityH.y - 0.5) * 48.0;
    float seaDistWu = max(0.0, -coastDistWu);
    float bedH = mix(uHeightMin, uHeightMax, hNorm);
    float edgeProx = min(min(huvClamped.x, 1.0 - huvClamped.x), min(huvClamped.y, 1.0 - huvClamped.y));
    float edgeDeep = smoothstep(0.0, 0.05, edgeProx);
    bedH = mix(uHeightMin, bedH, edgeDeep * outsideFade);
    float depth = uWaterLevel - bedH;
    waterDepth = max(0.0, depth);
    float inWaterGate = smoothstep(-0.04, 0.12, depth);
    float shallowDepthGate = (1.0 - smoothstep(1.2, 5.8, waterDepth)) * inWaterGate;
    float shoreByDepth = 1.0 - smoothstep(0.0, mix(9.5, 1.8, overview), waterDepth);
    float shoreBySdf = (1.0 - smoothstep(0.0, mix(11.5, 4.0, overview), seaDistWu)) * shallowDepthGate;
    coastal = max(shoreByDepth, shoreBySdf * 0.85) * outsideFade * edgeDeep;
    // Richer Beer-Lambert turquoise-to-deep-blue absorption (#1429 #16 + #1498 S2 SDF bays)
    // Depth- and overview-gated so deep trenches stay deep blue and inland never bleeds turquoise.
    beerTransmittance = exp(-waterDepth * vec3(0.56, 0.14, 0.065));
    float sdfTurq = (1.0 - smoothstep(0.0, 7.5, seaDistWu)) * shallowDepthGate * (1.0 - overview * 0.65) * outsideFade * edgeDeep;
    beerTransmittance.gb = max(beerTransmittance.gb, vec2(sdfTurq * 0.66, sdfTurq * 0.82));
    float shallowFade = smoothstep(0.0, 0.55, depth);
    outAlpha *= mix(1.0, clamp(0.18 + 0.82 * shallowFade, 0.0, 1.0), outsideFade * edgeDeep);

    float shoreBand = smoothstep(-0.04, 0.08, depth) * (1.0 - smoothstep(0.0, 0.82, abs(depth - 0.14))) * outsideFade * edgeDeep;
    // Nyquist-safe surf wave frequency (~0.62 rad/wu < PI/3.027 texel step on 512x512 Terra Cona)
    float surfDepthGate = smoothstep(-0.04, 0.08, depth) * (1.0 - smoothstep(0.6, 3.4, waterDepth));
    float surfSdfMask = (1.0 - smoothstep(0.0, 8.5, seaDistWu)) * surfDepthGate * outsideFade * edgeDeep;
    float surfWave = 0.5 + 0.5 * sin(seaDistWu * 0.62 - uTime * 1.35 + h1 * 3.8 + foamNoise * 3.4);
    float surfBreakup = 0.42 + 0.58 * foamNoise;
    float shoreFoam = max(
      shoreBand * smoothstep(0.32, 0.86, surfWave * surfBreakup),
      surfSdfMask * smoothstep(0.60, 0.94, surfWave * surfBreakup) * 0.72
    ) * mix(0.76, 0.22, overview);
    foam = max(shoreFoam, crestFoam * smoothstep(0.3, 1.8, waterDepth));
    // Animated organic domain-warped shallow-water caustics (#1429 #8) — zero grid lattice!
    float causticNear = 1.0 - smoothstep(85.0, 240.0, uSpan);
    float causticDepth = smoothstep(0.04, 0.32, depth) * (1.0 - smoothstep(1.3, 3.8, depth));
    vec2 cUv = vWorld.xz * 0.18 + vec2(waterNoise(vWorld.xz * 0.09 + uTime * 0.08), waterNoise(vWorld.xz * 0.11 - uTime * 0.07)) * 1.65;
    float cA = abs(waterFbm(cUv + vec2(uTime * 0.09, -uTime * 0.06)) - 0.5);
    float cB = abs(waterFbm(cUv * 1.37 + vec2(-uTime * 0.07, uTime * 0.10)) - 0.5);
    float caustic = pow(max(clamp(1.0 - min(cA, cB) * 5.8, 0.0, 1.0), 0.0001), 3.0) * 0.58;
    col_caustics = caustic * causticDepth * causticNear * outsideFade * edgeDeep;
  } else {
    float centerDist = length(vWorld.xz - uFocus);
    coastal = 1.0 - smoothstep(uSpan * 0.55, uSpan * 2.2, centerDist);
  }

  float swell = 0.5 + 0.5 * sin(vWorld.x * 0.015 + uTime * 0.32) * cos(vWorld.z * 0.017 - uTime * 0.25);
  float waveAmt = mix(1.0, 0.08, overview) * (1.0 - smoothstep(140.0, 520.0, uSpan) * 0.85);
  vec3 waterBody = mix(uDeep, uShallow, clamp(beerTransmittance.g * 0.75 + coastal * 0.28 + 0.03 * swell * waveAmt, 0.0, 1.0));
  vec3 col = mix(uDeep, waterBody, clamp(mix(0.35, 1.0, 1.0 - overview * 0.55), 0.0, 1.0));

  // Analytical HDRI-style sky-gradient Fresnel reflection (zero WebGL SSR pass — #1498 S2)
  vec3 reflDir = reflect(-v, n);
  float rH = clamp(reflDir.y, 0.0, 1.0);
  vec3 skyRefl = mix(uHorizonColor, uZenithColor, pow(max(rH, 0.0001), 0.52));
  if (uWaterQuality > 1.5) {
    skyRefl = mix(skyRefl, vec3(1.0, 0.92, 0.76), pow(max(dot(reflDir, normalize(uSunDir)), 0.0001), 10.0) * 0.34);
  }
  col = mix(col, skyRefl, clamp(fres * mix(uWaterQuality > 1.5 ? 0.62 : 0.44, 0.26, overview), 0.0, 0.72));
  col += vec3(0.18, 0.32, 0.30) * col_caustics;
  col = mix(col, vec3(0.91, 0.96, 0.96), clamp(foam, 0.0, 0.70));
  vec3 sunN = normalize(uSunDir);
  vec3 reflSun = reflect(-sunN, n);
  float specTight = pow(max(dot(reflSun, v), 0.0001), 110.0) * mix(0.68, 0.16, overview);
  float specBroad = pow(max(dot(reflSun, v), 0.0001), 26.0) * mix(0.14, 0.05, overview);
  col += vec3(1.0, 0.95, 0.84) * (specTight + specBroad);

  float cloudStrength = clamp(uCloudShadowIntensity * uCloudShadowZoomFade, 0.0, 0.85);
  if (cloudStrength > 0.001 && uHasCloudShadowMap > 0.5) {
    vec2 cloudUv = vWorld.xz * uCloudShadowScale + uCloudShadowOffset;
    float cloudSample = clamp(texture2D(uCloudShadowMap, cloudUv).r, 0.0, 1.0);
    if (cloudSample > 0.0001) {
      float cloudMask = pow(max(0.0001, cloudSample), max(0.25, uCloudShadowSoftness));
      col = mix(col, col * uCloudShadowTint, cloudMask * cloudStrength);
    }
  }

  float horizDist = length(vWorld.xz - uFocus);
  float fogStart = mix(uSpan * 2.5, uSpan * 1.35, overview);
  float fogEnd = mix(uSpan * 7.2, uSpan * 3.8, overview);
  float fogF = smoothstep(fogStart, fogEnd, horizDist);
  float topDownFogScale = mix(1.0, 0.12, clamp(uTopDown, 0.0, 1.0));
  col = mix(col, uFogColor, clamp(fogF * mix(0.76, 0.94, overview) * topDownFogScale, 0.0, 0.94));
  gl_FragColor = vec4(col, outAlpha);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

export const MEADOW_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const MEADOW_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uIndoor;
uniform float uTopDown;
uniform float uPostFxActive;
varying vec3 vWorld;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 w = vWorld.xz;
  float macro = vnoise(w * 0.0075) * 0.58 + vnoise(w * 0.022) * 0.42;
  float blade = vnoise(w * 0.19) * 0.65 + vnoise(w * 0.48) * 0.35;
  vec3 col = mix(uDark, uLight, clamp(macro * 0.78 + blade * 0.28, 0.0, 1.0));
  if (uIndoor > 0.5) {
    // Deep cavern stone grain & radial shadow for underground dungeons
    float d = length(w - vec2(500.0, 500.0));
    col *= mix(1.08, 0.52, smoothstep(170.0, 820.0, d));
  } else {
    // Warm sunlit golden-meadow patches (V7/V8 Dornhain warmth)
    float sunPatch = smoothstep(0.56, 0.84, vnoise(w * 0.012 + vec2(11.3, -4.7)));
    col = mix(col, col * vec3(1.12, 1.08, 0.88), sunPatch * 0.45);
  }
  // Fragment-accurate distant horizon melt (attenuated in ortho-topdown satellite view)
  float horizDist = length(vWorld.xz - uFocus);
  float fogF = smoothstep(uSpan * 2.2, uSpan * 6.4, horizDist);
  float topDownFogScale = mix(1.0, 0.15, clamp(uTopDown, 0.0, 1.0));
  col = mix(col, uFogColor, clamp(fogF * 0.88 * topDownFogScale, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

export const GRID_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const GRID_FRAGMENT = /* glsl */ `
uniform float uStep;
uniform vec3 uColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
uniform float uPostFxActive;
varying vec3 vWorld;
void main() {
  vec2 coord = vWorld.xz / uStep;
  vec2 fw = max(fwidth(coord), vec2(0.0005));
  vec2 grid = abs(fract(coord - 0.5) - 0.5) / fw;
  float line = min(grid.x, grid.y);
  float minorAlpha = (1.0 - min(line, 1.0)) * 0.42;

  // Major 5-square tactical lines slightly stronger for tabletop readability
  vec2 majorCoord = coord * 0.2;
  vec2 majorFw = max(fwidth(majorCoord), vec2(0.0005));
  vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / majorFw;
  float majorLine = min(majorGrid.x, majorGrid.y);
  float majorAlpha = (1.0 - min(majorLine, 1.0)) * 0.68;

  float dist = length(vWorld.xz - uFocus);
  float distFade = 1.0 - smoothstep(uSpan * 0.95, uSpan * 2.4, dist);
  float finalAlpha = max(minorAlpha, majorAlpha) * distFade;
  if (finalAlpha < 0.025) discard;
  gl_FragColor = vec4(uColor, finalAlpha);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

export function createRadialSoftTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.42, midRgba);
    g.addColorStop(1, outerRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralWarmEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0.0, '#4a7fa0');
    grad.addColorStop(0.35, '#9cc4d0');
    grad.addColorStop(0.5, '#f5dfc0');
    grad.addColorStop(0.62, '#8b7a5e');
    grad.addColorStop(1.0, '#2a332b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 64);
    // Warm sunlit highlight spot for realistic specular gleam on brass, roofs & wood
    const sunGrad = ctx.createRadialGradient(34, 20, 1, 34, 20, 22);
    sunGrad.addColorStop(0, 'rgba(255, 246, 220, 0.95)');
    sunGrad.addColorStop(0.45, 'rgba(255, 214, 150, 0.45)');
    sunGrad.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 128, 64);
  }
  const src = new THREE.CanvasTexture(c);
  src.colorSpace = THREE.SRGBColorSpace;
  src.flipY = false;
  return createSolavisEquirectangularEnvMap(renderer, src);
}

export type { AtlasWorldScenePlan };
