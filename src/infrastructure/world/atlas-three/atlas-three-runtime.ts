/**
 * atlas-three-runtime — Productive interactive Three.js Atlas engine (ADR-ST-11 / V7-V17).
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime.ts
 *
 * Features:
 *  - Camera-following INFINITE Ocean / Meadow / Cavern horizon planes + Atmospheric Sky Dome
 *    + exponential FogExp2 so ZERO square edges ever appear at any zoom level.
 *  - Silky Google-Maps inertia zoom & pan with cursor-pinned logarithmic scaling and
 *    automatic zoom-based Diorama pitch curve.
 *  - V7/V8 Dornhain visual craft: procedural PBR textures, PCFShadowMap, ACES Filmic,
 *    ground contact AO discs, animated chimney smoke, alpine peak mist, warm lanterns/torches,
 *    multi-cluster instanced trees/mountains, and PBR / Illustrativ / Cel style presets.
 *  - Interactive 3D Tactical Battle Grid, 3D raycast picking, Cyan/Gold Transform Gizmo,
 *    WebGL context-loss recovery, and screen-projected HTML Place Pins.
 */
import * as THREE from 'three';
import {
  atlasGeometryLodRank,
  buildAtlasStreamingAuthScopeKey,
  buildAtlasWorldScenePlan,
  createAtlasWorldCameraState,
  evaluateAtlasStreamingBudgetHealth,
  floorElevationY,
  resolveAtlasAtmosphereRenderSpec,
  resolveAtlasGeometryLodTier,
  resolveAtlasGridOverlayStep,
  resolveAtlasSatelliteRenderProfile,
  resolveAtlasStreamingBudget,
  sampleHeightfield,
  wallPointAt,
  type AtlasAtmosphereRenderSpec,
  type AtlasAtmosphereState,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasMapPin,
  type TerraConaBuildingEditsState,
  type AtlasMapScale,
  type AtlasReferenceImageLayer,
  type AtlasScatterKind,
  type AtlasStreamingPresetBudget,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type AtlasWorldScenePlan,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import {
  AtlasThreeMultiMapGraph,
  type AtlasThreeMultiMapStats,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap';
import { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import {
  autoAtlasThreePitchForSpan,
  buildAtlasThreeCameraRig,
  clampAtlasThreePitch,
  computeVisibleGroundSpanWu,
  dampAtlasThreeView,
  defaultAtlasThreePitch,
  interpolateAtlasThreeView,
  solveAnchoredCameraFocus,
  type AtlasThreeCameraMode,
  type AtlasThreeCameraView,
  type AtlasThreeWorldPoint3,
} from './atlas-three-camera';
import {
  ATLAS_THREE_SURFACES,
  buildAtlasScatterGeometry,
  buildAtlasThreeScenePlan,
  scatterKindHasTierGeometry,
  type AtlasThreeLook,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
  type AtlasThreeSurfaceSpec,
} from './atlas-three-scene';
import {
  createAtlasThreeFogOverlay,
  type AtlasThreeFogOverlayHandle,
} from './atlas-three-play-objects';
import {
  AtlasThreeRainSystem,
  type AtlasThreeRainStats,
} from './atlas-three-atmosphere';
import {
  AtlasThreeMaterialKit,
  type AtlasThreeMaterialKitStats,
} from './atlas-three-material-kit';
import {
  buildTerraConaWorldHeightfieldSource,
  sampleTerraConaReliefElevation,
  type TerraConaMapStyle,
} from '../../../domains/world/auenwelt';
import type {
  AtlasThreeTerraConaLayer,
  AtlasThreeTerraConaStats,
  TerraConaBuildingPickHit,
} from './atlas-three-terra-cona';

const EMPTY_TERRA_CONA_STATS: AtlasThreeTerraConaStats = {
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

const SURFACE_SPEC_BY_KEY: ReadonlyMap<string, AtlasThreeSurfaceSpec> = new Map(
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

type LightingSpec = {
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

const OUTDOOR_LIGHTING: Readonly<Record<AtlasThreeLightingMode, LightingSpec>> = {
  day: {
    // Balanced sunlit V8 Dornhain golden-afternoon atmosphere (crisp relief & shadows, no washout)
    skyZenith: '#386d86',
    skyHorizon: '#98bec3',
    sunGlow: '#ffefd0',
    hemiSky: '#dfece2',
    hemiGround: '#4a5f42',
    hemiIntensity: 1.62,
    sunColor: '#ffe4bc',
    sunIntensity: 3.15,
    fillColor: '#91bcd4',
    fillIntensity: 0.68,
    exposure: 1.06,
    waterDeep: '#12465d',
    waterShallow: '#318696',
    waterSky: '#a4cbd0',
    meadowLight: '#83a85d',
    meadowDark: '#567c44',
    sunDir: [-12, 16, 10],
  },
  evening: {
    skyZenith: '#2c3d59',
    skyHorizon: '#b9836a',
    sunGlow: '#ffba73',
    hemiSky: '#f2c199',
    hemiGround: '#433b42',
    hemiIntensity: 1.4,
    sunColor: '#ffaa5c',
    sunIntensity: 3.55,
    fillColor: '#8ba2c7',
    fillIntensity: 0.62,
    exposure: 1.12,
    waterDeep: '#1d394f',
    waterShallow: '#4e6f82',
    waterSky: '#dfa580',
    meadowLight: '#869653',
    meadowDark: '#52633c',
    sunDir: [-18, 8.5, 11],
  },
  night: {
    skyZenith: '#0a1421',
    skyHorizon: '#1c3145',
    sunGlow: '#9ec2f0',
    hemiSky: '#6d8cb8',
    hemiGround: '#1e2733',
    hemiIntensity: 0.92,
    sunColor: '#b7d0f5',
    sunIntensity: 1.42,
    fillColor: '#4c6588',
    fillIntensity: 0.48,
    exposure: 1.02,
    waterDeep: '#0a1c2b',
    waterShallow: '#1b3e52',
    waterSky: '#4a688c',
    meadowLight: '#3b5748',
    meadowDark: '#263a33',
    sunDir: [8, 15, -10],
  },
};

const INDOOR_LIGHTING: LightingSpec = {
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

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunGlow;
uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));
  float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunGlow * pow(sunAmt, 14.0) * 0.28;
  col += uSunGlow * pow(sunAmt, 128.0) * 0.45;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uTile;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
uniform float uTopDown;
uniform float uPolitical;
uniform sampler2D uWorldHeightTex;
uniform float uHasWorldHeight;
uniform vec2 uWorldMin;
uniform vec2 uWorldExtent;
uniform float uHeightMin;
uniform float uHeightMax;
uniform float uWaterLevel;
varying vec3 vWorld;

float wave(vec2 p) {
  return sin(p.x * 0.93 - p.y * 0.58 + uTime * 0.52) * 0.20
       + sin(p.y * 1.41 + p.x * 0.67 - uTime * 0.44) * 0.20
       + sin((p.x * 0.31 - p.y * 0.95) * 1.85 + uTime * 0.68) * 0.20
       + cos((p.x * 0.88 + p.y * 0.47) * 2.35 - uTime * 0.77) * 0.20
       + cos((p.x * 0.53 - p.y * 0.85) * 3.15 + uTime * 0.61) * 0.20;
}

void main() {
  // Multi-scale smooth ocean ripples attenuated cleanly at wide overview to prevent diagonal moiré
  float overview = smoothstep(260.0, 500.0, uSpan) * (1.0 - clamp(uTopDown, 0.0, 1.0));
  float rippleAtten = 1.0 - smoothstep(140.0, 520.0, uSpan) * 0.82;
  vec2 p = vWorld.xz / uTile;
  float h1 = wave(p * 1.15);
  float h2 = wave(p * 2.45 + vec2(3.7, -2.3));
  float eps = 0.08;
  float gx = ((wave((p + vec2(eps, 0.0)) * 1.15) - h1) * 0.5
           + (wave((p + vec2(eps * 0.7, 0.0)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.22) * rippleAtten;
  float gz = ((wave((p + vec2(0.0, eps)) * 1.15) - h1) * 0.5
           + (wave((p + vec2(0.0, eps * 0.7)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.22) * rippleAtten;
  vec3 n = normalize(vec3(gx, 0.92, gz));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 3.6);

  // Bathymetry for true shores only. Overview must read as ONE continuous ocean —
  // never a pale rectangular shelf matching any HF UV domain (bounds via uniforms).
  float coastal = 0.0;
  float foam = 0.0;
  float col_caustics = 0.0;
  if (uHasWorldHeight > 0.5) {
    vec2 extent = max(uWorldExtent, vec2(1e-3));
    vec2 huv = (vWorld.xz - uWorldMin) / extent;
    vec2 huvClamped = clamp(huv, 0.0, 1.0);
    float outside = max(
      max(max(-huv.x, huv.x - 1.0), max(-huv.y, huv.y - 1.0)),
      0.0
    );
    // Outside region AABB → pure deep ocean (no invented shelf geography).
    float outsideFade = 1.0 - smoothstep(0.0, 0.05, outside);
    float hNorm = texture2D(uWorldHeightTex, huvClamped).r;
    float bedH = mix(uHeightMin, uHeightMax, hNorm);
    float edgeProx = min(
      min(huvClamped.x, 1.0 - huvClamped.x),
      min(huvClamped.y, 1.0 - huvClamped.y)
    );
    // Narrow perimeter fade (5% = 170 wu on 3400 wu world) so outer-ocean sculpted islands get full foam & shallows.
    float edgeDeep = smoothstep(0.0, 0.05, edgeProx);
    bedH = mix(uHeightMin, bedH, edgeDeep * outsideFade);
    float depth = uWaterLevel - bedH;
    // Smooth overview transition avoids popping at mid-zoom; only beach band tints far out.
    float shoreGate = 1.0 - smoothstep(0.0, mix(8.5, 1.4, overview), max(0.0, depth));
    coastal = shoreGate * outsideFade * edgeDeep;
    if (uPolitical > 0.5) {
      vec3 atlasOceanDeep = vec3(0.13, 0.30, 0.44);
      vec3 atlasOceanShallow = vec3(0.28, 0.50, 0.64);
      vec3 polCol = mix(atlasOceanDeep, atlasOceanShallow, clamp(coastal * 0.78, 0.0, 1.0));
      gl_FragColor = vec4(polCol, clamp(uOpacity, 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    float shoreBand = step(-0.04, depth) * (1.0 - smoothstep(0.0, 0.62, abs(depth - 0.08))) * outsideFade * edgeDeep;
    float surfWave = 0.5 + 0.5 * sin(depth * 4.2 - uTime * 1.45 + h1 * 5.2);
    float surfBreakup = 0.55 + 0.45 * sin(vWorld.x * 0.65 - vWorld.z * 0.52 + h2 * 3.1);
    foam = shoreBand * smoothstep(0.38, 0.90, surfWave * surfBreakup) * mix(0.46, 0.14, overview);
    // Animated shallow-water caustics (#1429 #8) — near-zoom only, zero extra render pass.
    float causticNear = 1.0 - smoothstep(75.0, 220.0, uSpan);
    float causticDepth = smoothstep(0.02, 0.28, depth) * (1.0 - smoothstep(1.2, 4.6, depth));
    float c1 = sin(vWorld.x * 0.72 + vWorld.z * 0.41 + uTime * 0.92 + h1 * 2.2);
    float c2 = cos(vWorld.x * 0.48 - vWorld.z * 0.81 - uTime * 0.74 + h2 * 2.0);
    float caustic = pow(clamp(1.0 - abs(c1 + c2) * 0.58, 0.0, 1.0), 4.0);
    col_caustics = caustic * causticDepth * causticNear * outsideFade * edgeDeep;
  } else {
    float centerDist = length(vWorld.xz - uFocus);
    coastal = 1.0 - smoothstep(uSpan * 0.55, uSpan * 2.2, centerDist);
    if (uPolitical > 0.5) {
      vec3 atlasOceanDeep = vec3(0.13, 0.30, 0.44);
      vec3 atlasOceanShallow = vec3(0.28, 0.50, 0.64);
      vec3 polCol = mix(atlasOceanDeep, atlasOceanShallow, clamp(coastal * 0.78, 0.0, 1.0));
      gl_FragColor = vec4(polCol, clamp(uOpacity, 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
  }

  float swell = 0.5 + 0.5 * sin(vWorld.x * 0.015 + uTime * 0.32) * cos(vWorld.z * 0.017 - uTime * 0.25);
  float waveAmt = mix(1.0, 0.08, overview) * (1.0 - smoothstep(100.0, 380.0, uSpan) * 0.85);
  float shallowMix = clamp(coastal * mix(0.68, 0.24, overview) + 0.04 * h1 * waveAmt + 0.025 * swell * waveAmt, 0.0, 1.0);
  vec3 col = mix(uDeep, uShallow, shallowMix);
  col = mix(col, uSky, clamp(fres * mix(0.34, 0.22, overview), 0.0, 0.5));
  col += vec3(0.16, 0.26, 0.28) * col_caustics;
  col = mix(col, vec3(0.87, 0.94, 0.93), clamp(foam, 0.0, 0.48));
  col += vec3(1.0, 0.96, 0.86) * pow(max(dot(reflect(-normalize(uSunDir), n), v), 0.0), 76.0) * mix(0.44, 0.12, overview);
  // Horizon melt — overview ocean dissolves into fog, while ortho-topdown satellite keeps corners crisp.
  float horizDist = length(vWorld.xz - uFocus);
  float fogStart = mix(uSpan * 2.0, uSpan * 0.85, overview);
  float fogEnd = mix(uSpan * 6.4, uSpan * 2.8, overview);
  float fogF = smoothstep(fogStart, fogEnd, horizDist);
  float topDownFogScale = mix(1.0, 0.12, clamp(uTopDown, 0.0, 1.0));
  col = mix(col, uFogColor, clamp(fogF * mix(0.9, 0.98, overview) * topDownFogScale, 0.0, 1.0));
  gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MEADOW_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const MEADOW_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uIndoor;
uniform float uTopDown;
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
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GRID_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const GRID_FRAGMENT = /* glsl */ `
uniform float uStep;
uniform vec3 uColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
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
}`;

function createRadialSoftTexture(innerRgba: string, midRgba: string, outerRgba: string): THREE.CanvasTexture {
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

function createProceduralWarmEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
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
  src.mapping = THREE.EquirectangularReflectionMapping;
  src.colorSpace = THREE.SRGBColorSpace;
  src.flipY = false;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(src).texture;
  src.dispose();
  pmrem.dispose();
  return env;
}

export class AtlasThreeRuntime {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly midDetailGroup = new THREE.Group();
  private readonly nearDetailGroup = new THREE.Group();
  private readonly multiMap: AtlasThreeMultiMapGraph;
  private worldMaps: readonly AtlasWorldSceneMapInput[] = [];
  private terraCona: AtlasThreeTerraConaLayer | null = null;
  private terraConaLoad: Promise<void> | null = null;
  private terraConaEnabled = false;
  private terraConaMapStyle: TerraConaMapStyle = 'satellite';
  private readonly scratchProjVec = new THREE.Vector3();
  private terraConaBuildingEdits: TerraConaBuildingEditsState | null = null;
  private terraConaSettlementCapital: string | null = null;
  private terraConaSyncAt = 0;
  private worldSources = new Map<string, AtlasThreeWorldMapSource>();
  private worldScenePlan: AtlasWorldScenePlan | null = null;
  private focusTargetMapId: string | null = null;
  private lastReportedEditorMapId: string | null | undefined = undefined;
  private clearRootCount = 0;
  private lodTier: AtlasGeometryLodTier = 'mid';
  private scatterInstanceCount = 0;
  private singleDocMaxElevation = 0;
  private cachedWorldElevKey = '';
  private cachedWorldFocusElev = 0;
  private cachedWorldMaxElev = 0;
  private lastFogExpDensity = 0;
  private lastShadowHalf = 0;
  private lastVisibleGroundSpanWu = 0;
  private readonly scatterTierMeshes: Array<{
    readonly mesh: THREE.InstancedMesh;
    readonly minLodTier: AtlasGeometryLodTier;
    readonly exactLodTier?: AtlasGeometryLodTier;
  }> = [];
  private activeGizmoAxis: 'x' | 'z' | null = null;
  private readonly gizmoGroup = new THREE.Group();
  private readonly selectionRing: THREE.Mesh;
  private readonly gizmoAxisX: THREE.Mesh;
  private readonly gizmoAxisZ: THREE.Mesh;
  private readonly placementGhostGroup = new THREE.Group();
  private readonly placementGhostRing: THREE.Mesh;
  private readonly placementGhostFootprint: THREE.Mesh;
  private readonly placementGhostArrow: THREE.Mesh;
  private readonly skyDome: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly infiniteOcean: THREE.Mesh;
  private readonly infiniteMeadow: THREE.Mesh;
  private readonly meadowMat: THREE.ShaderMaterial;
  private readonly gridMesh: THREE.Mesh;
  private readonly gridMat: THREE.ShaderMaterial;
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.DirectionalLight();
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.OrthographicCamera();
  private readonly materialKit: AtlasThreeMaterialKit;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly haloMat: THREE.SpriteMaterial;
  private readonly haloTex: THREE.CanvasTexture;
  private readonly aoMat: THREE.MeshBasicMaterial;
  private readonly aoTex: THREE.CanvasTexture;
  private readonly mistMat: THREE.SpriteMaterial;
  private readonly mistTex: THREE.CanvasTexture;
  private readonly smokePuffs: Array<{
    readonly sprite: THREE.Sprite;
    readonly base: THREE.Vector3;
    readonly phase: number;
  }> = [];
  private readonly torchLights: Array<{
    readonly light: THREE.PointLight;
    readonly baseIntensity: number;
    readonly phase: number;
  }> = [];
  private envMap: THREE.Texture;
  private readonly pickables: THREE.Mesh[] = [];
  private readonly interiorPbrCache = new AtlasThreePbrMapCache(4);
  private readonly interiorPbrMaterials = new Map<AtlasThreeSurfaceKey, THREE.MeshStandardMaterial>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly editPlaneNormal = new THREE.Vector3(0, 1, 0);
  private readonly editPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private presetId: AtlasGraphicsPresetId;
  private doc: UnifiedCanvasDoc | null = null;
  private mapScale: AtlasMapScale = 'world';
  private look: AtlasThreeLook = 'outdoor';
  /** True when SWS active editor (or local look) is indoor — drives meadow/terrain/shadow budgets. */
  private deepIndoorFocus = false;
  private seed = 'dornhain.unified.v4';
  private hideRoofs = false;
  private hideRoads = false;
  private activeFloorLevel: number | null = null;
  private lightingMode: AtlasThreeLightingMode = 'day';
  private atmosphereState: AtlasAtmosphereState | null = null;
  private lastAtmosphereSpec: AtlasAtmosphereRenderSpec | null = null;
  private lastAtmosphereKey = '';
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpMist = new THREE.Color();
  private readonly sceneBg = new THREE.Color('#98bec3');
  private readonly sceneFog = new THREE.FogExp2('#98bec3', 0.0012);
  private readonly rainSystem: AtlasThreeRainSystem;
  private readonly referenceImageLayer = new AtlasThreeReferenceImageLayer({
    onReady: () => {
      this.renderDirty = true;
    },
  });
  private referenceImageState: AtlasReferenceImageLayer | null = null;
  private referenceImageUrl: string | null = null;
  private styleMode: AtlasThreeStyleMode = 'pbr';
  private showGrid = false;
  private pins: readonly AtlasMapPin[] = [];
  private selectedId: string | null = null;
  private selectedTerraConaBuildingId: string | null = null;
  private gizmoVisible = false;
  private isPlayerView = false;
  private worldId = 'default';
  private ownerId: string | null = null;
  private sagaPublicId: string | null = null;
  private streamingAuthScopeKey = buildAtlasStreamingAuthScopeKey({
    worldId: 'default',
    isPlayerView: false,
    sagaPublicId: null,
  });
  private lastAppliedStyleMode: AtlasThreeStyleMode | null = null;
  private lastAppliedStyleLook: AtlasThreeLook | null = null;
  private lastAppliedMaterialCount = -1;
  private lastAppliedMaterialMutationVersion = -1;
  private lastAppliedMultiMapGroupCount = -1;
  private fogOverlayHandle: AtlasThreeFogOverlayHandle | null = null;
  private plan: AtlasThreeScenePlan | null = null;
  private sceneKey = '';
  private docRevision = 0;
  private manualPitchOverride = false;
  private view: AtlasThreeCameraView = {
    mode: 'diorama-oblique',
    x: 500,
    z: 500,
    span: 430,
    yawRad: 0.42,
    pitchRad: autoAtlasThreePitchForSpan('diorama-oblique', 430),
  };
  private targetView: AtlasThreeCameraView = { ...this.view };
  /** Active cursor-pinned 3D world anchor maintained across every intermediate damped frame (Phase A). */
  private zoomAnchor: {
    readonly anchorWorld: AtlasThreeWorldPoint3;
    readonly targetNdcX: number;
    readonly targetNdcY: number;
    readonly screenPx: number;
    readonly screenPy: number;
  } | null = null;
  private flight: {
    readonly from: AtlasThreeCameraView;
    readonly to: AtlasThreeCameraView;
    readonly startMs: number;
    readonly durationMs: number;
  } | null = null;
  private rafId = 0;
  private startTime = performance.now();
  private lastFrameMs = performance.now();
  private lastCameraNotifyMs = 0;
  private lastIdleRenderMs = 0;
  private renderDirty = true;
  /** Rolling full-rate render FPS (only samples frames that actually call renderer.render). */
  private fpsSamples: number[] = [];
  private lastRenderAtMs = 0;
  private lastFps = 0;
  private worldMapsTopologySig = '';
  private lastPinEmitKey = '';
  private disposed = false;
  private contextLost = false;
  private readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  private readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  private readonly onContextLostChange?: (lost: boolean) => void;
  private readonly onContextLostListener: (ev: Event) => void;
  private readonly onContextRestoredListener: () => void;

  constructor(private readonly config: AtlasThreeRuntimeConfig) {
    this.presetId = config.presetId;
    this.onCameraChange = config.onCameraChange;
    this.onProjectedPins = config.onProjectedPins;
    this.onContextLostChange = config.onContextLostChange;

    this.renderer = new THREE.WebGLRenderer({
      canvas: config.canvas,
      antialias: config.presetId !== 'lite',
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.applyQualityProfile(config.presetId);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.materialKit = new AtlasThreeMaterialKit({
      presetId: config.presetId,
      maxAnisotropy: aniso,
      seed: this.seed,
      authScope: {
        worldId: this.worldId,
        ownerId: this.ownerId,
        visibility: this.isPlayerView ? 'player' : 'gm',
        sagaPublicId: this.sagaPublicId,
      },
    });
    this.envMap = createProceduralWarmEnvMap(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.58;

    // 1) Atmospheric Sky Dome (follows camera — seamless horizon!)
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#3e748c') },
        uHorizon: { value: new THREE.Color('#9ec2c6') },
        uSunGlow: { value: new THREE.Color('#fff1d1') },
        uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
      },
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(18000, 32, 16), this.skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;

    // 2) Infinite Ocean Plane (28,000×28,000, locked to camera X/Z every frame — ZERO square borders!)
    this.waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTile: { value: 26 },
        uDeep: { value: new THREE.Color('#134f6e') },
        uShallow: { value: new THREE.Color('#2f8ea1') },
        uSky: { value: new THREE.Color('#a8cfd4') },
        uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
        uFogColor: { value: new THREE.Color('#9ec2c6') },
        uFocus: { value: new THREE.Vector2(500, 500) },
        uSpan: { value: 430 },
        uOpacity: { value: 1.0 },
        uTopDown: { value: 0.0 },
        uPolitical: { value: 0.0 },
        uWorldHeightTex: { value: null },
        uHasWorldHeight: { value: 0.0 },
        uHeightMin: { value: -12.0 },
        uHeightMax: { value: 36.0 },
        uWaterLevel: { value: 0.0 },
        uWorldMin: { value: new THREE.Vector2(0, 0) },
        uWorldExtent: { value: new THREE.Vector2(1000, 1000) },
      },
    });
    const oceanGeo = new THREE.PlaneGeometry(28000, 28000, 1, 1);
    oceanGeo.rotateX(-Math.PI / 2);
    this.infiniteOcean = new THREE.Mesh(oceanGeo, this.waterMat);
    this.infiniteOcean.frustumCulled = false;
    this.infiniteOcean.renderOrder = 1;

    // 3) Infinite Meadow / Cavern Horizon Plane (for settlement / interior scales — zero edges!)
    this.meadowMat = new THREE.ShaderMaterial({
      vertexShader: MEADOW_VERTEX,
      fragmentShader: MEADOW_FRAGMENT,
      side: THREE.DoubleSide,
      uniforms: {
        uLight: { value: new THREE.Color('#8bb562') },
        uDark: { value: new THREE.Color('#5d874a') },
        uFogColor: { value: new THREE.Color('#9ec2c6') },
        uFocus: { value: new THREE.Vector2(500, 500) },
        uSpan: { value: 220 },
        uIndoor: { value: 0 },
        uTopDown: { value: 0.0 },
      },
    });
    const meadowGeo = new THREE.PlaneGeometry(28000, 28000, 1, 1);
    meadowGeo.rotateX(-Math.PI / 2);
    this.infiniteMeadow = new THREE.Mesh(meadowGeo, this.meadowMat);
    this.infiniteMeadow.frustumCulled = false;
    this.infiniteMeadow.receiveShadow = true;

    // 4) Interactive 3D Tactical Battle Grid (toggled via bottom taskbar ▦ button!)
    this.gridMat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERTEX,
      fragmentShader: GRID_FRAGMENT,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uStep: { value: 40 },
        uColor: { value: new THREE.Color('#06b6d4') },
        uFocus: { value: new THREE.Vector2(500, 500) },
        uSpan: { value: 220 },
      },
    });
    const gridGeo = new THREE.PlaneGeometry(8000, 8000, 1, 1);
    gridGeo.rotateX(-Math.PI / 2);
    this.gridMesh = new THREE.Mesh(gridGeo, this.gridMat);
    this.gridMesh.frustumCulled = false;
    this.gridMesh.renderOrder = 4;
    this.gridMesh.visible = false;

    this.sun.castShadow = true;
    this.scene.add(
      this.skyDome,
      this.infiniteOcean,
      this.infiniteMeadow,
      this.gridMesh,
      this.hemi,
      this.sun,
      this.sun.target,
      this.fill,
      this.fill.target,
      this.root,
      this.gizmoGroup,
    );

    // 5) 3D Selection Ring + Transform Gizmo handles (SagaTree Cyan + Gold)
    const ringGeo = new THREE.RingGeometry(0.85, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectionRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        side: THREE.DoubleSide,
        depthWrite: false,
        transparent: true,
        opacity: 0.94,
      }),
    );
    const axisGeoX = new THREE.BoxGeometry(1.0, 0.14, 0.14);
    axisGeoX.translate(0.5, 0, 0);
    this.gizmoAxisX = new THREE.Mesh(
      axisGeoX,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    this.gizmoAxisX.renderOrder = 100;
    const axisGeoZ = new THREE.BoxGeometry(0.14, 0.14, 1.0);
    axisGeoZ.translate(0, 0, 0.5);
    this.gizmoAxisZ = new THREE.Mesh(
      axisGeoZ,
      new THREE.MeshBasicMaterial({ color: 0x06b6d4, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    this.gizmoAxisZ.renderOrder = 100;
    this.gizmoGroup.add(this.selectionRing, this.gizmoAxisX, this.gizmoAxisZ);
    this.gizmoGroup.visible = false;

    // 5b) Translucent 3D Prefab Placement Ghost Preview (#1313)
    const ghostRingGeo = new THREE.RingGeometry(0.84, 1.0, 36);
    ghostRingGeo.rotateX(-Math.PI / 2);
    this.placementGhostRing = new THREE.Mesh(
      ghostRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        side: THREE.DoubleSide,
        depthWrite: false,
        transparent: true,
        opacity: 0.72,
      }),
    );
    const ghostFootGeo = new THREE.BoxGeometry(1, 0.25, 1);
    ghostFootGeo.translate(0, 0.14, 0);
    this.placementGhostFootprint = new THREE.Mesh(
      ghostFootGeo,
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        depthWrite: false,
        transparent: true,
        opacity: 0.24,
      }),
    );
    const ghostArrowGeo = new THREE.ConeGeometry(0.24, 0.52, 4);
    ghostArrowGeo.rotateX(Math.PI / 2);
    this.placementGhostArrow = new THREE.Mesh(
      ghostArrowGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        depthWrite: false,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.placementGhostGroup.add(
      this.placementGhostRing,
      this.placementGhostFootprint,
      this.placementGhostArrow,
    );
    this.placementGhostGroup.visible = false;
    this.scene.add(this.placementGhostGroup);

    // 6) Atmospheric sprite & contact-shadow textures
    this.haloTex = createRadialSoftTexture(
      'rgba(255,240,198,1)',
      'rgba(255,178,94,0.52)',
      'rgba(255,140,60,0)',
    );
    this.haloMat = new THREE.SpriteMaterial({
      map: this.haloTex,
      color: 0xffb86c,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.aoTex = createRadialSoftTexture(
      'rgba(10,18,14,0.52)',
      'rgba(10,18,14,0.22)',
      'rgba(10,18,14,0)',
    );
    this.aoMat = new THREE.MeshBasicMaterial({
      map: this.aoTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.mistTex = createRadialSoftTexture(
      'rgba(232,242,244,0.38)',
      'rgba(220,235,238,0.16)',
      'rgba(210,228,232,0)',
    );
    this.mistMat = new THREE.SpriteMaterial({
      map: this.mistTex,
      transparent: true,
      depthWrite: false,
      fog: true,
    });

    this.onContextLostListener = (ev: Event) => {
      ev.preventDefault();
      this.contextLost = true;
      this.rainSystem.handleContextLost();
      this.referenceImageLayer.handleContextLost();
      this.onContextLostChange?.(true);
    };
    this.onContextRestoredListener = () => {
      if (this.disposed) return;
      this.contextLost = false;
      this.envMap.dispose();
      this.envMap = createProceduralWarmEnvMap(this.renderer);
      this.scene.environment = this.envMap;
      this.haloTex.needsUpdate = true;
      this.aoTex.needsUpdate = true;
      this.mistTex.needsUpdate = true;
      this.materialKit.handleContextRestored();
      this.multiMap.worldTerrain.handleContextRestored();
      this.terraCona?.handleContextRestored();
      this.referenceImageLayer.handleContextRestored();
      this.lastAtmosphereSpec = null;
      this.lastAtmosphereKey = '';
      this.sceneKey = '';
      this.renderDirty = true;
      this.onContextLostChange?.(false);
    };
    this.rainSystem = new AtlasThreeRainSystem(this.scene);
    this.scene.add(this.referenceImageLayer.group);
    this.multiMap = new AtlasThreeMultiMapGraph(
      (key, seedOverride) => this.getMaterial(key, seedOverride),
      this.waterMat,
      this.aoMat,
      {
        register: (base, clone) => this.materialKit.registerMaterialClone(base, clone),
        unregister: (clone) => this.materialKit.unregisterMaterialClone(clone),
      },
    );
    this.multiMap.worldTerrain.setPresetId(this.presetId);
    this.scene.add(this.multiMap.rootGroup);
    config.canvas.addEventListener('webglcontextlost', this.onContextLostListener);
    config.canvas.addEventListener('webglcontextrestored', this.onContextRestoredListener);

    this.startLoop();
  }

  applyQualityProfile(presetId: AtlasGraphicsPresetId): void {
    if (this.disposed) return;
    this.presetId = presetId;
    this.applyScaleQualityHints();
    const shadowSize = presetId === 'high' ? 2048 : 1024;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.enabled = true;
    const prevShadow = this.sun.shadow.mapSize.x;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (prevShadow !== shadowSize && this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = presetId === 'high' ? 3 : 1.5;
    this.sun.castShadow = true;
    this.materialKit?.applyPreset(presetId);
    this.multiMap?.worldTerrain.setPresetId(presetId);
    this.lastAppliedStyleMode = null;
    if (this.materialKit) {
      this.applyStyleToMaterials(true);
    }
    this.sceneKey = '';
    this.renderDirty = true;
  }

  /**
   * Indoor / settlement scale DPR cap without flipping shadow modes/targets
   * (avoiding SwiftShader full-scene shader recompilations during zoom transitions).
   */
  private applyScaleQualityHints(forceIndoor = false): void {
    const indoor =
      forceIndoor ||
      this.deepIndoorFocus ||
      this.look === 'indoor' ||
      this.mapScale === 'interior';
    const presetId = this.presetId;
    const maxDpr = indoor
      ? presetId === 'high'
        ? 1.5
        : presetId === 'balanced'
          ? 1.25
          : 1
      : presetId === 'high'
        ? 2
        : presetId === 'balanced'
          ? 1.5
          : 1;
    const targetDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (targetDpr !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(targetDpr);
    }
  }

  setSceneState(input: {
    readonly doc: UnifiedCanvasDoc;
    readonly mapScale: AtlasMapScale;
    readonly look: AtlasThreeLook;
    readonly seed: string;
    readonly hideRoofs: boolean;
    /** Explore/play (Hand tool): hide path/border wire ribbons. */
    readonly hideRoads?: boolean;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly atmosphere?: AtlasAtmosphereState | null;
    readonly styleMode?: AtlasThreeStyleMode;
    readonly showGrid?: boolean;
    readonly pins: readonly AtlasMapPin[];
    readonly selectedId: string | null;
    readonly gizmoVisible: boolean;
    readonly activeFloorLevel?: number | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (this.disposed) return;
    const docChanged = this.doc !== input.doc;
    const scaleChanged = this.mapScale !== input.mapScale;
    const lookChanged = this.look !== input.look;
    const seedChanged = this.seed !== input.seed;
    const roofChanged = this.hideRoofs !== input.hideRoofs;
    const nextHideRoads = Boolean(input.hideRoads);
    const roadsChanged = this.hideRoads !== nextHideRoads;
    const nextFloorLevel = input.activeFloorLevel === undefined ? this.activeFloorLevel : input.activeFloorLevel;
    const floorChanged = this.activeFloorLevel !== nextFloorLevel;
    const nextLightingMode: AtlasThreeLightingMode = input.atmosphere?.timeOfDay ?? input.doc.atmosphere?.timeOfDay ?? input.lightingMode;
    const lightChanged = this.lightingMode !== nextLightingMode;
    const nextStyle = input.styleMode ?? this.styleMode;
    const styleChanged = this.styleMode !== nextStyle;
    const nextPlayerView =
      input.isPlayerView !== undefined ? Boolean(input.isPlayerView) : this.isPlayerView;
    const playerViewChanged = this.isPlayerView !== nextPlayerView;
    const prevHf = this.doc?.heightfield;
    this.doc = input.doc;
    const hf = input.doc?.heightfield;
    if (hf !== prevHf) {
      let maxElev = 0;
      if (hf && !hf.biomeOnly) {
        for (const hv of hf.heights) {
          if (Number.isFinite(hv) && hv > maxElev) maxElev = hv;
        }
      }
      this.singleDocMaxElevation = maxElev;
    }
    this.mapScale = input.mapScale;
    this.look = input.look;
    this.seed = input.seed;
    this.hideRoofs = input.hideRoofs;
    this.hideRoads = nextHideRoads;
    this.activeFloorLevel = nextFloorLevel;
    this.lightingMode = nextLightingMode;
    this.atmosphereState = input.atmosphere ?? input.doc.atmosphere ?? null;
    this.lastAtmosphereKey = '';
    this.styleMode = nextStyle;
    this.isPlayerView = nextPlayerView;
    this.materialKit.setSeed(input.seed);
    this.updateStreamingAuthScopeKey();
    this.showGrid = Boolean(input.showGrid);
    this.gridMesh.visible = this.showGrid;
    this.pins = input.pins;
    this.selectedId = input.selectedId;
    this.gizmoVisible = input.gizmoVisible;
    if (scaleChanged || lookChanged) {
      this.applyScaleQualityHints();
    }
    if (scaleChanged || hf !== prevHf) {
      this.applyTerraConaWorldOverride();
    }
    if (styleChanged) {
      this.applyStyleToMaterials();
    }
    this.renderDirty = true;
    if (
      docChanged ||
      scaleChanged ||
      lookChanged ||
      seedChanged ||
      roofChanged ||
      roadsChanged ||
      floorChanged ||
      lightChanged ||
      playerViewChanged
    ) {
      this.docRevision += 1;
      this.sceneKey = '';
    }
    this.updateSelectionGizmo();
  }

  setActiveFloorLevel(level: number | null): void {
    const normalized = level === null ? null : Math.round(level);
    if (this.activeFloorLevel === normalized) return;
    this.activeFloorLevel = normalized;
    this.docRevision += 1;
    this.sceneKey = '';
    this.renderDirty = true;
  }

  private applyStyleToMaterials(applyToMultiMap = false): void {
    const matCount = this.materialKit.getLiveMaterialCount();
    const mutationVersion = this.materialKit.getMutationVersion();
    const multiMapGroups = applyToMultiMap ? this.multiMap.getGroupCount() : 0;
    if (
      this.lastAppliedStyleMode === this.styleMode &&
      this.lastAppliedStyleLook === this.look &&
      this.lastAppliedMaterialCount === matCount &&
      this.lastAppliedMaterialMutationVersion === mutationVersion &&
      this.lastAppliedMultiMapGroupCount === multiMapGroups
    ) {
      return;
    }
    this.lastAppliedStyleMode = this.styleMode;
    this.lastAppliedStyleLook = this.look;
    this.lastAppliedMaterialCount = matCount;
    this.lastAppliedMaterialMutationVersion = mutationVersion;
    this.lastAppliedMultiMapGroupCount = multiMapGroups;
    this.materialKit.forEachCachedSurfaceMaterial((surfaceKey, mat) => {
      const spec = SURFACE_SPEC_BY_KEY.get(surfaceKey);
      if (!spec) return;
      if (this.styleMode === 'cel') {
        mat.roughness = Math.min(1, spec.roughness + 0.08);
        mat.normalScale.set(spec.normalScale * 0.35, spec.normalScale * 0.35);
      } else if (this.styleMode === 'illustrated') {
        mat.roughness = Math.min(1, spec.roughness + 0.03);
        mat.normalScale.set(spec.normalScale * 0.72, spec.normalScale * 0.72);
      } else {
        mat.roughness = spec.roughness;
        mat.normalScale.set(spec.normalScale, spec.normalScale);
      }
    });
    if (applyToMultiMap) {
      this.multiMap.applyStyleMode(this.styleMode);
    }
  }

  setFocusTargetMapId(mapId: string | null): void {
    this.focusTargetMapId = mapId;
    this.renderDirty = true;
  }

  isFlightActive(): boolean {
    return this.flight !== null;
  }

  getActiveScenePlan(): AtlasWorldScenePlan | null {
    return this.worldScenePlan;
  }

  private applyTerraConaWorldOverride(): void {
    const worldOverride = this.terraConaEnabled && this.mapScale === 'world';
    const userHf = worldOverride ? (this.doc?.heightfield ?? null) : null;
    this.multiMap.setTerraConaHeightfieldOverride(
      worldOverride ? buildTerraConaWorldHeightfieldSource(userHf) : null,
      userHf,
    );
    this.multiMap.worldTerrain.setTerraConaEnabled(worldOverride, () => {
      this.renderDirty = true;
    });
    if (worldOverride) {
      this.multiMap.worldTerrain.setTerraConaMapStyle(this.terraConaMapStyle);
    }
  }

  setTerraConaPresentation(input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    if (this.disposed) return;
    this.terraConaEnabled = Boolean(input.enabled);
    this.terraConaSettlementCapital = input.settlementCapital ?? null;
    if (input.buildingEdits !== undefined) {
      this.terraConaBuildingEdits = input.buildingEdits;
      this.terraConaSyncAt = 0;
    }
    this.applyTerraConaWorldOverride();
    if (this.terraConaEnabled) this.ensureTerraConaLayer();
    else {
      this.selectedTerraConaBuildingId = null;
      this.setActiveGizmoAxis(null);
      this.updateSelectionGizmo();
    }
    this.renderDirty = true;
  }

  getTerraConaBuildingCanvasTransform(
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingCanvasTransform(buildingId);
  }

  terraConaCanvasPointToWorld(canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } {
    if (!this.terraCona) return { x: canvasX, z: canvasZ };
    return this.terraCona.canvasPointToWorld(canvasX, canvasZ);
  }

  getTerraConaBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingHitById(buildingId);
  }

  setReferenceImagePresentation(input: {
    readonly layer: AtlasReferenceImageLayer | null | undefined;
    readonly resolvedUrl: string | null;
  }): void {
    if (this.disposed) return;
    this.referenceImageState = input.layer ?? null;
    this.referenceImageUrl = input.resolvedUrl;
    if (this.contextLost) return;
    this.referenceImageLayer.sync({
      layer: this.referenceImageState,
      resolvedUrl: this.referenceImageUrl,
      isPlayerView: this.isPlayerView,
      isSatelliteTopDown: this.view.mode === 'ortho-topdown',
    });
    this.renderDirty = true;
  }

  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    if (this.disposed) return;
    if (this.terraConaMapStyle === style) return;
    this.terraConaMapStyle = style;
    if (this.terraConaEnabled && this.mapScale === 'world') {
      this.multiMap.worldTerrain.setTerraConaMapStyle(style);
    }
    this.terraConaSyncAt = 0;
    this.renderDirty = true;
  }

  getTerraConaMapStyle(): TerraConaMapStyle {
    return this.terraConaMapStyle;
  }

  /** Batch projection of world points to screen pixels for Terra Cona map labels (reuses scratch vector). */
  projectWorldPoints(
    points: readonly { readonly id: string; readonly x: number; readonly z: number }[],
  ): Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> {
    if (this.disposed) return [];
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const pad = 48;
    const out: Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> = [];
    this.camera.updateMatrixWorld();
    const v = this.scratchProjVec;
    const isWorld = this.mapScale === 'world' && this.worldMaps.length > 0;
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
      const rawElev = isWorld
        ? this.multiMap.worldTerrain.sampleElevation(pt.x, pt.z)
        : this.mapScale === 'world'
          ? sampleTerraConaReliefElevation(pt.x, pt.z)
          : 0;
      const y = Number.isFinite(rawElev) ? Math.max(0.6, rawElev + 1.2) : 1.0;
      v.set(pt.x, y, pt.z).project(this.camera);
      const left = ((v.x + 1) * 0.5) * w;
      const top = ((1 - v.y) * 0.5) * h;
      const visible =
        v.z >= -1 && v.z <= 1 && left >= -pad && left <= w + pad && top >= -pad && top <= h + pad;
      out.push({ id: pt.id, left, top, visible });
    }
    return out;
  }

  getTerraConaStats(): AtlasThreeTerraConaStats {
    return this.terraCona?.getStats() ?? EMPTY_TERRA_CONA_STATS;
  }

  pickTerraConaBuildingAtScreen(px: number, py: number): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.terraCona.pickBuilding(this.raycaster);
  }

  setTerraConaBuildingHighlight(
    kind: 'hover' | 'selected',
    hit: TerraConaBuildingPickHit | null,
  ): void {
    if (this.disposed) return;
    if (kind === 'selected') {
      this.selectedTerraConaBuildingId = hit?.buildingId ?? null;
      if (!hit) this.setActiveGizmoAxis(null);
      this.updateSelectionGizmo();
    }
    if (!this.terraCona) return;
    if (kind === 'hover') this.terraCona.setHoveredBuilding(hit);
    else this.terraCona.setSelectedBuilding(hit);
    this.renderDirty = true;
  }

  listTerraConaBuildings(capital?: string): readonly TerraConaBuildingPickHit[] {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return [];
    return this.terraCona.listRenderedBuildings(capital);
  }

  projectTerraConaBuildingToScreen(
    buildingId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    const hit = this.terraCona.getBuildingHitById(buildingId);
    if (!hit) return null;
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const projected = new THREE.Vector3(hit.worldX, hit.worldY + 1.2, hit.worldZ).project(
      this.camera,
    );
    const px = ((projected.x + 1) * 0.5) * w;
    const py = ((1 - projected.y) * 0.5) * h;
    const visible =
      projected.z >= -1 && projected.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h;
    return { px, py, visible };
  }

  /** Dornhain and other non-Terra-Cona maps must not pay Meshopt/GLTF setup on mount. */
  private ensureTerraConaLayer(): void {
    if (this.disposed || this.terraCona || this.terraConaLoad) return;
    this.terraConaLoad = import('./atlas-three-terra-cona')
      .then(({ AtlasThreeTerraConaLayer }) => {
        if (this.disposed || this.terraCona) return;
        const layer = new AtlasThreeTerraConaLayer();
        this.terraCona = layer;
        this.scene.add(layer.group);
        this.renderDirty = true;
      })
      .finally(() => {
        this.terraConaLoad = null;
      });
  }

  setWorldSceneGraph(input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    if (this.disposed) return;
    const nextTopologySig = input.maps
      .map((m) => {
        const a = m.parentAnchor;
        const aKey = a
          ? `${a.parentMapId}:${a.centerX},${a.centerY},${a.extentX},${a.extentY},${a.rotationRad}`
          : 'root';
        return `${m.id}:${m.status ?? ''}:${aKey}`;
      })
      .join('|');
    this.worldMaps = input.maps;
    this.worldSources = new Map(input.sources.map((s) => [s.mapId, s] as const));
    this.renderDirty = true;
    // Leaving the world graph (standalone map) must clear indoor SWS latch so outdoor
    // ocean/meadow + quality profile restore without remounting the runtime.
    if (input.maps.length === 0 && this.deepIndoorFocus) {
      this.deepIndoorFocus = false;
      this.applyScaleQualityHints(false);
    }
    if (nextTopologySig !== this.worldMapsTopologySig) {
      this.worldMapsTopologySig = nextTopologySig;
      this.worldScenePlan = null;
      this.lastReportedEditorMapId = undefined;
    }
  }

  getWorldCameraState(): AtlasWorldCameraState {
    return createAtlasWorldCameraState({
      focusWorld: { x: this.view.x, y: this.view.z, z: 0 },
      span: this.view.span,
      yawRad: this.view.yawRad,
      pitchRad: this.view.pitchRad,
      projection: this.view.mode,
    });
  }

  setWorldCameraState(
    state: AtlasWorldCameraState,
    animate = false,
    opts?: { readonly preserveMinSpan?: boolean },
  ): void {
    this.setView(
      {
        mode: state.projection,
        x: state.focusWorld.x,
        z: state.focusWorld.y,
        span: state.span,
        yawRad: state.yawRad,
        pitchRad: state.pitchRad,
      },
      animate,
      opts,
    );
  }

  /** Two-finger trackpad scroll / drag pan in screen pixels (respects camera yaw). */
  panByScreenDelta(deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaPxX) || !Number.isFinite(deltaPxY)) {
      return { ...this.targetView };
    }
    this.flight = null;
    this.zoomAnchor = null;
    this.focusTargetMapId = null;
    const h = Math.max(1, this.config.canvas.clientHeight || 800);
    const worldPerPx = (this.targetView.span * 2) / h;
    const dx = deltaPxX * worldPerPx;
    const dy = deltaPxY * worldPerPx;
    const cos = Math.cos(this.targetView.yawRad);
    const sin = Math.sin(this.targetView.yawRad);
    this.targetView = {
      ...this.targetView,
      x: this.targetView.x + (dx * cos + dy * sin),
      z: this.targetView.z + (-dx * sin + dy * cos),
    };
    this.renderDirty = true;
    return { ...this.targetView };
  }

  /** Incremental yaw/pitch orbit delta (Shift+Wheel / Trackpad orbit). */
  orbitByDelta(deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaYawRad) || !Number.isFinite(deltaPitchRad)) {
      return { ...this.targetView };
    }
    this.flight = null;
    this.zoomAnchor = null;
    const nextMode: AtlasThreeCameraMode =
      this.targetView.mode === 'ortho-topdown' ? 'diorama-oblique' : this.targetView.mode;
    this.manualPitchOverride = true;
    this.targetView = {
      ...this.targetView,
      mode: nextMode,
      yawRad: this.targetView.yawRad + deltaYawRad,
      pitchRad: clampAtlasThreePitch(nextMode, this.targetView.pitchRad + deltaPitchRad),
    };
    this.renderDirty = true;
    return { ...this.targetView };
  }

  getMultiMapStats(): AtlasThreeMultiMapStats {
    const stats = this.multiMap.getStats();
    return {
      ...stats,
      clearRootCount: this.clearRootCount,
    };
  }

  getView(): AtlasThreeCameraView {
    return { ...this.view };
  }

  getTargetView(): AtlasThreeCameraView {
    return { ...this.targetView };
  }

  setView(
    next: Partial<AtlasThreeCameraView>,
    animate = false,
    opts?: {
      readonly manualPitch?: boolean;
      readonly preserveMinSpan?: boolean;
      readonly durationMs?: number;
    },
  ): void {
    this.zoomAnchor = null;
    const targetMode: AtlasThreeCameraMode = next.mode ?? this.targetView.mode;
    const minSpan = this.worldMaps.length > 0 || opts?.preserveMinSpan ? 0.08 : 16;
    const maxSpan = this.terraConaEnabled && this.mapScale === 'world' ? 3600 : 2400;
    const rawSpan =
      next.span !== undefined && Number.isFinite(next.span) ? next.span : this.targetView.span;
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, rawSpan));
    if (opts?.manualPitch) {
      this.manualPitchOverride = true;
    } else if (next.mode) {
      this.manualPitchOverride = false;
    }
    const pitch =
      next.pitchRad !== undefined && Number.isFinite(next.pitchRad)
        ? clampAtlasThreePitch(targetMode, next.pitchRad)
        : next.mode || !this.manualPitchOverride
          ? autoAtlasThreePitchForSpan(targetMode, nextSpan)
          : this.targetView.pitchRad;
    const target: AtlasThreeCameraView = {
      mode: targetMode,
      x: next.x !== undefined && Number.isFinite(next.x) ? next.x : this.targetView.x,
      z: next.z !== undefined && Number.isFinite(next.z) ? next.z : this.targetView.z,
      y:
        next.y !== undefined && Number.isFinite(next.y)
          ? next.y
          : this.targetView.y,
      span: nextSpan,
      yawRad:
        next.yawRad !== undefined && Number.isFinite(next.yawRad)
          ? next.yawRad
          : this.targetView.yawRad,
      pitchRad: pitch,
    };
      if (animate) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this.targetView = target;
      const durationMs = Math.max(120, Math.min(600, opts?.durationMs ?? 420));
      this.flight = reduced
        ? null
        : { from: { ...this.view }, to: target, startMs: performance.now(), durationMs };
      if (!this.flight) {
        this.view = target;
        this.syncActiveCamera(
          Math.max(1, this.config.canvas.clientWidth || 1),
          Math.max(1, this.config.canvas.clientHeight || 1),
        );
        this.onCameraChange?.(this.view);
      }
    } else {
      this.flight = null;
      this.targetView = target;
      this.view = target;
      this.syncActiveCamera(
        Math.max(1, this.config.canvas.clientWidth || 1),
        Math.max(1, this.config.canvas.clientHeight || 1),
      );
      this.onCameraChange?.(this.view);
    }
    this.renderDirty = true;
  }

  /**
   * True 3D surface/terrain raycast under canvas pixel `(px, py)` (Phase A):
   * hits rendered terrain chunks and buildings/plazas first, with a clean heightfield-corrected
   * ground-plane fallback over open ocean or empty space.
   */
  pickWorldPointAtScreen(
    px: number,
    py: number,
  ): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly hitKind: 'surface' | 'terrain' | 'plane';
  } | null {
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);

    if (this.worldMaps.length > 0) {
      // Check rendered buildings/overlays AND shared terrain chunks
      const targets: THREE.Object3D[] = [
        ...this.multiMap.getAllPickables(),
        ...this.multiMap.worldTerrain.getChunkMeshes(),
      ];
      if (targets.length > 0) {
        const hits = this.raycaster.intersectObjects(targets, false);
        for (const hit of hits) {
          // Ignore ocean backing planes when solid terrain/building is hit
          const name = hit.object.name || '';
          if (name.includes('ocean') || name.includes('water')) continue;
          const terrainHit = name.startsWith('atlas3:terrain-chunk:');
          if (terrainHit && !this.multiMap.worldTerrain.isTerrainHitVisible(hit.object, hit.point)) {
            continue;
          }
          const hitKind = terrainHit ? 'terrain' : 'surface';
          return { x: hit.point.x, y: hit.point.y, z: hit.point.z, hitKind };
        }
      }
    } else {
      const activePickables = this.getActivePickables();
      if (activePickables.length > 0) {
        const hits = this.raycaster.intersectObjects(activePickables, false);
        for (const hit of hits) {
          if (hit.object.name === 'atlas3:water') continue;
          return { x: hit.point.x, y: hit.point.y, z: hit.point.z, hitKind: 'surface' };
        }
      }
    }

    const out = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, out)) return null;
    const sampledY =
      this.worldMaps.length > 0 ? this.multiMap.getActiveEditorElevationY(out.x, out.z) : out.y;
    return { x: out.x, y: sampledY, z: out.z, hitKind: 'plane' };
  }

  /**
   * Exact projection-anchored zoom by a multiplicative span factor around canvas pixel `(px, py)`.
   * Shared by mouse wheel, trackpad pinch, AND +/- zoom buttons so every zoom path preserves
   * the exact 3D world point under `(px, py)` across every intermediate damped frame.
   */
  zoomByFactorAtScreen(factor: number, px: number, py: number): AtlasThreeCameraView {
    this.flight = null;
    const w = Math.max(1, this.config.canvas.clientWidth || 1280);
    const h = Math.max(1, this.config.canvas.clientHeight || 800);
    const aspect = w / h;
    const ndcX = (px / w) * 2 - 1;
    const ndcY = -(py / h) * 2 + 1;

    // Keep the exact original 3D world anchor across consecutive ticks at the same screen spot (<= 4 px)
    // so zero raycast quantization drift accumulates during a multi-step wheel gesture!
    let anchorWorld: AtlasThreeWorldPoint3 | null = null;
    if (
      this.zoomAnchor &&
      Math.hypot(px - this.zoomAnchor.screenPx, py - this.zoomAnchor.screenPy) <= 4
    ) {
      anchorWorld = this.zoomAnchor.anchorWorld;
    } else {
      const picked = this.pickWorldPointAtScreen(px, py);
      if (picked) {
        anchorWorld = { x: picked.x, y: picked.y, z: picked.z };
      }
    }

    const minSpan = this.worldMaps.length > 0 ? 0.08 : 16;
    const maxSpan = this.terraConaEnabled && this.mapScale === 'world' ? 3600 : 2400;
    const safeFactor = Math.max(0.45, Math.min(2.2, Number.isFinite(factor) ? factor : 1));
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, this.targetView.span * safeFactor));

    const nextPitch =
      this.targetView.mode === 'ortho-topdown'
        ? Math.PI / 2
        : this.manualPitchOverride
          ? this.targetView.pitchRad
          : autoAtlasThreePitchForSpan(this.targetView.mode, nextSpan);

    const sampleFocusElevation =
      this.worldMaps.length > 0
        ? (wx: number, wz: number) => this.multiMap.getActiveEditorElevationY(wx, wz)
        : undefined;

    let nextX = this.targetView.x;
    let nextZ = this.targetView.z;
    let nextY = this.targetView.y ?? 0;

    if (anchorWorld) {
      const candidate: AtlasThreeCameraView = {
        ...this.targetView,
        span: nextSpan,
        pitchRad: nextPitch,
      };
      const solved = solveAnchoredCameraFocus({
        view: candidate,
        anchorWorld,
        targetNdcX: ndcX,
        targetNdcY: ndcY,
        aspect,
        sampleFocusElevation,
      });
      nextX = solved.x;
      nextZ = solved.z;
      nextY = solved.y;
      this.zoomAnchor = {
        anchorWorld,
        targetNdcX: ndcX,
        targetNdcY: ndcY,
        screenPx: px,
        screenPy: py,
      };
    }

    this.targetView = {
      ...this.targetView,
      x: nextX,
      z: nextZ,
      y: nextY,
      span: nextSpan,
      pitchRad: nextPitch,
    };

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      this.view = { ...this.targetView };
      this.zoomAnchor = null;
      this.onCameraChange?.(this.view);
    }
    this.renderDirty = true;

    return { ...this.targetView };
  }

  /**
   * Cursor-anchored logarithmic wheel/pinch zoom toward the exact 3D point under `(px, py)`.
   */
  zoomAtScreen(deltaY: number, px: number, py: number): AtlasThreeCameraView {
    const clampedDelta = Math.max(-240, Math.min(240, Number.isFinite(deltaY) ? deltaY : 0));
    const factor = Math.exp(clampedDelta * 0.00125);
    return this.zoomByFactorAtScreen(factor, px, py);
  }

  /** Smoothly ease yaw (e.g. clicking the compass dial snaps smoothly back to 0° North). */
  setYawAnimated(yawRad: number): void {
    this.setView({ yawRad }, true);
  }

  flyTo(x: number, z: number, span: number): void {
    this.manualPitchOverride = false;
    this.setView(
      {
        x,
        z,
        span,
        pitchRad: autoAtlasThreePitchForSpan(this.targetView.mode, span),
      },
      true,
    );
  }

  /** Capture the current WebGL frame as a lightweight JPEG data URL for seamless flight transitions. */
  captureFrameDataUrl(): string | null {
    try {
      if (this.disposed || this.contextLost) return null;
      if (this.renderDirty || !this.sceneKey) {
        this.ensureScene();
      }
      const w = Math.max(1, this.config.canvas.clientWidth || 1);
      const h = Math.max(1, this.config.canvas.clientHeight || 1);
      this.syncActiveCamera(w, h);
      this.renderer.render(this.scene, this.camera);
      return this.config.canvas.toDataURL('image/jpeg', 0.84);
    } catch {
      return null;
    }
  }

  /** Smooth arrival glide onto the newly loaded map's exact content center. */
  frameContentBounds(opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    this.ensureScene();
    const bounds =
      this.terraConaEnabled && this.mapScale === 'world'
        ? { centerX: 500, centerZ: 500, fitSpan: 560 }
        : (this.plan?.contentBounds ?? {
            centerX: this.mapScale === 'settlement' ? 370 : 500,
            centerZ: this.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              this.mapScale === 'world' ? 430 : this.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = this.targetView.mode;
    const targetSpan = bounds.fitSpan;
    // SWS-05 (E2): preserve current yaw orientation across mode/map framing.
    const targetYaw = this.targetView.yawRad;
    const targetPitch = autoAtlasThreePitchForSpan(mode, targetSpan);
    this.manualPitchOverride = false;

    if (opts?.animateFrom) {
      const startSpan =
        opts.animateFrom === 'in'
          ? Math.min(3600, targetSpan * 1.48)
          : Math.max(48, targetSpan * 0.68);
      this.view = {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: startSpan,
        yawRad: targetYaw,
        pitchRad: autoAtlasThreePitchForSpan(mode, startSpan),
      };
      this.targetView = { ...this.view };
      this.setView(
        {
          mode,
          x: bounds.centerX,
          z: bounds.centerZ,
          span: targetSpan,
          yawRad: targetYaw,
          pitchRad: targetPitch,
        },
        true,
      );
      return;
    }

    this.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: targetSpan,
        yawRad: targetYaw,
        pitchRad: targetPitch,
      },
      false,
    );
  }

  resetCamera(): void {
    this.ensureScene();
    const bounds =
      this.terraConaEnabled && this.mapScale === 'world'
        ? { centerX: 500, centerZ: 500, fitSpan: 560 }
        : (this.plan?.contentBounds ?? {
            centerX: this.mapScale === 'settlement' ? 370 : 500,
            centerZ: this.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              this.mapScale === 'world' ? 430 : this.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = this.targetView.mode;
    this.manualPitchOverride = false;
    this.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: bounds.fitSpan,
        yawRad: mode === 'ortho-topdown' ? 0 : 0.42,
        pitchRad: autoAtlasThreePitchForSpan(mode, bounds.fitSpan),
      },
      true,
    );
  }

  /** Show or hide translucent 3D placement ghost indicator at snapped ground coords (#1313). */
  setPlacementPreview(
    preview: {
      readonly x: number;
      readonly z: number;
      readonly y?: number;
      readonly radius: number;
      readonly angleDeg: number;
      readonly widthScale?: number;
      readonly width?: number;
      readonly depth?: number;
    } | null,
  ): void {
    if (!preview || !Number.isFinite(preview.x) || !Number.isFinite(preview.z)) {
      if (this.placementGhostGroup.visible) {
        this.placementGhostGroup.visible = false;
        this.renderDirty = true;
      }
      return;
    }
    const r = Math.max(4, preview.radius);
    const wScale = Math.max(0.4, Math.min(2.5, preview.widthScale ?? 1));
    const width =
      typeof preview.width === 'number' && Number.isFinite(preview.width) && preview.width > 0
        ? preview.width
        : r * 1.4 * wScale;
    const depth =
      typeof preview.depth === 'number' && Number.isFinite(preview.depth) && preview.depth > 0
        ? preview.depth
        : r * 1.4;
    const groundY =
      typeof preview.y === 'number' && Number.isFinite(preview.y)
        ? preview.y
        : this.worldMaps.length > 0
          ? this.multiMap.getActiveEditorElevationY(preview.x, preview.z)
          : 0;
    this.placementGhostGroup.position.set(preview.x, groundY + 0.35, preview.z);
    this.placementGhostGroup.rotation.set(0, (preview.angleDeg * Math.PI) / 180, 0);
    this.placementGhostRing.scale.set(width * 0.62, 1, depth * 0.62);
    this.placementGhostFootprint.scale.set(width, 1, depth);
    const arrowScale = Math.max(6, Math.min(28, Math.min(width, depth) * 0.45));
    this.placementGhostArrow.scale.set(arrowScale, arrowScale, arrowScale);
    this.placementGhostArrow.position.set(0, 0.28, depth * 0.5 + arrowScale * 0.45 + 2);
    this.placementGhostGroup.visible = true;
    this.renderDirty = true;
  }

  /** Raycast screen coordinates (px relative to canvas) to ground or elevated floor plane (x, z). */
  screenToGround(px: number, py: number, elevationY?: number): { readonly x: number; readonly z: number } | null {
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    const plane =
      typeof elevationY === 'number' && Number.isFinite(elevationY)
        ? this.editPlane.set(this.editPlaneNormal, -elevationY)
        : this.groundPlane;
    if (!this.raycaster.ray.intersectPlane(plane, out)) return null;
    return { x: out.x, z: out.z };
  }

  /** Read-only projection from World Space (x, y, z) to canvas pixels (px, py). */
  projectWorldPointToScreen(
    x: number,
    z: number,
    y?: number,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } {
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const pyWorld = y ?? (this.worldMaps.length > 0 ? this.multiMap.getActiveEditorElevationY(x, z) : 0);
    const v = new THREE.Vector3(x, pyWorld, z).project(this.camera);
    const px = ((v.x + 1) * 0.5) * w;
    const py = ((1 - v.y) * 0.5) * h;
    return {
      px: Math.round(px * 100) / 100,
      py: Math.round(py * 100) / 100,
      visible: v.z >= -1 && v.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h,
    };
  }

  /** Read-only WebGL renderer identification (hardware vs software labelling, A.3). */
  getRendererInfo(): {
    readonly webglRenderer: string;
    readonly webglVendor: string;
    readonly isSoftwareWebgl: boolean;
    readonly fps: number;
    readonly deepIndoorFocus: boolean;
    readonly mapScale: AtlasMapScale;
    readonly look: AtlasThreeLook;
    readonly pixelRatio: number;
  } {
    const gl = this.renderer.getContext();
    if (this.contextLost || gl.isContextLost()) {
      return {
        webglRenderer: 'context-lost',
        webglVendor: 'unknown',
        isSoftwareWebgl: false,
        fps: 0,
        deepIndoorFocus: this.deepIndoorFocus,
        mapScale: this.mapScale,
        look: this.look,
        pixelRatio: this.renderer.getPixelRatio(),
      };
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const webglRenderer = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
    const webglVendor = String(
      dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    );
    const isSoftwareWebgl = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(webglRenderer);
    return {
      webglRenderer,
      webglVendor,
      isSoftwareWebgl,
      fps: this.lastFps,
      deepIndoorFocus: this.deepIndoorFocus,
      mapScale: this.mapScale,
      look: this.look,
      pixelRatio: this.renderer.getPixelRatio(),
    };
  }

  /** Raycast screen pointer against visible transform gizmo axis handles (`x` | `z`). */
  pickGizmoAxis(px: number, py: number): 'x' | 'z' | null {
    if (!this.gizmoGroup.visible || !this.gizmoVisible) return null;
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.gizmoGroup.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObjects([this.gizmoAxisX, this.gizmoAxisZ], false);
    const first = hits[0]?.object;
    if (first === this.gizmoAxisX) return 'x';
    if (first === this.gizmoAxisZ) return 'z';
    return null;
  }

  /** Highlight active gizmo drag axis (`x` | `z` | null). */
  setActiveGizmoAxis(axis: 'x' | 'z' | null): void {
    if (this.activeGizmoAxis === axis) return;
    this.activeGizmoAxis = axis;
    const matX = this.gizmoAxisX.material;
    const matZ = this.gizmoAxisZ.material;
    if (matX instanceof THREE.MeshBasicMaterial) {
      matX.color.setHex(axis === 'x' ? 0xfbbf24 : 0xf59e0b);
      matX.opacity = axis === 'z' ? 0.45 : 0.96;
    }
    if (matZ instanceof THREE.MeshBasicMaterial) {
      matZ.color.setHex(axis === 'z' ? 0x22d3ee : 0x06b6d4);
      matZ.opacity = axis === 'x' ? 0.45 : 0.96;
    }
    this.renderDirty = true;
  }

  getLodTier(): AtlasGeometryLodTier {
    return this.lodTier;
  }

  private getActivePickables(): THREE.Object3D[] {
    if (this.worldMaps.length > 0) {
      return [...this.multiMap.getAllPickables()];
    }
    return this.pickables.filter((obj) => obj.visible);
  }

  /**
   * Project a live Multi-Map / local feature id to canvas pixels from its pickable
   * mesh/instance world center (not a flat ground estimate). Elevated indoor props
   * (e.g. `g.tav.table`) miss ground-plane projectWorldPointToScreen on software GL.
   */
  projectFeatureIdToScreen(
    featureId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean; readonly y: number } | null {
    if (!featureId || featureId.startsWith('__')) return null;
    const allPickables = this.getActivePickables();
    const worldPos = new THREE.Vector3();
    for (const obj of allPickables) {
      if (!obj.visible) continue;
      const triIds = obj.userData.triIds as string[] | undefined;
      const instIds = obj.userData.instanceIds as string[] | undefined;
      if (instIds && obj instanceof THREE.InstancedMesh) {
        let instHits = 0;
        const acc = new THREE.Vector3();
        const tmpPos = new THREE.Vector3();
        const m = new THREE.Matrix4();
        for (let i = 0; i < instIds.length; i += 1) {
          if (instIds[i] !== featureId) continue;
          obj.getMatrixAt(i, m);
          tmpPos.setFromMatrixPosition(m);
          acc.add(tmpPos);
          instHits += 1;
        }
        if (instHits === 0) continue;
        worldPos.copy(acc).multiplyScalar(1 / instHits);
        obj.localToWorld(worldPos);
        const screen = this.projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
        return { ...screen, y: worldPos.y };
      }
      if (triIds && obj instanceof THREE.Mesh) {
        const geometry = obj.geometry;
        const position = geometry.getAttribute('position');
        if (!position) continue;
        const index = geometry.getIndex();
        const vertLimit = index ? index.count : position.count;
        let faceHits = 0;
        const acc = new THREE.Vector3();
        const tmp = new THREE.Vector3();
        for (let faceIdx = 0; faceIdx < triIds.length; faceIdx++) {
          if (triIds[faceIdx] !== featureId) continue;
          if (faceIdx * 3 + 2 >= vertLimit) continue;
          const ia = index ? index.getX(faceIdx * 3) : faceIdx * 3;
          const ib = index ? index.getX(faceIdx * 3 + 1) : faceIdx * 3 + 1;
          const ic = index ? index.getX(faceIdx * 3 + 2) : faceIdx * 3 + 2;
          if (ia >= position.count || ib >= position.count || ic >= position.count) continue;
          tmp.set(
            (position.getX(ia) + position.getX(ib) + position.getX(ic)) / 3,
            (position.getY(ia) + position.getY(ib) + position.getY(ic)) / 3,
            (position.getZ(ia) + position.getZ(ib) + position.getZ(ic)) / 3,
          );
          acc.add(tmp);
          faceHits += 1;
        }
        if (faceHits === 0) continue;
        worldPos.copy(acc).multiplyScalar(1 / faceHits);
        obj.updateWorldMatrix(true, false);
        obj.localToWorld(worldPos);
        const screen = this.projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
        return { ...screen, y: worldPos.y };
      }
    }
    return null;
  }

  /** Raycast screen coordinates to canonical feature ID (tokens -> doors -> objects -> terrain/floors). */
  pickCanonicalId(px: number, py: number): string | null {
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const allPickables = this.getActivePickables();
    const hits = this.raycaster.intersectObjects(allPickables, false);
    const tokenIds = new Set<string>((this.doc?.tokens ?? []).map((t) => t.id));
    const doorIds = new Set<string>((this.doc?.doors ?? []).map((d) => d.id));
    const objectIds = new Set<string>((this.doc?.objects ?? []).map((o) => o.id));
    if (this.worldMaps.length > 0) {
      for (const src of this.worldSources.values()) {
        for (const t of src.doc.tokens ?? []) tokenIds.add(t.id);
        for (const d of src.doc.doors ?? []) doorIds.add(d.id);
        for (const o of src.doc.objects) objectIds.add(o.id);
      }
    }
    let firstDoor: string | null = null;
    let firstObject: string | null = null;
    let fallback: string | null = null;
    for (const hit of hits) {
      let id: string | null = null;
      const triIds = hit.object.userData.triIds as string[] | undefined;
      const instIds = hit.object.userData.instanceIds as string[] | undefined;
      if (triIds && typeof hit.faceIndex === 'number') {
        id = triIds[hit.faceIndex] ?? null;
      } else if (instIds && typeof hit.instanceId === 'number') {
        id = instIds[hit.instanceId] ?? null;
      }
      if (!id || id.startsWith('__') || id === 'g.ocean' || id === 'w.ocean') continue;
      if (tokenIds.has(id)) return id;
      if (!firstDoor && doorIds.has(id)) firstDoor = id;
      if (!firstObject && objectIds.has(id)) firstObject = id;
      if (!fallback) fallback = id;
    }
    return firstDoor ?? firstObject ?? fallback;
  }

  getRenderedIds(): string[] {
    if (this.worldMaps.length > 0) {
      return this.multiMap.getRenderedIds();
    }
    return [...(this.plan?.ids ?? [])].sort();
  }

  private updateStreamingAuthScopeKey(): void {
    const nextKey = buildAtlasStreamingAuthScopeKey({
      worldId: this.worldId,
      isPlayerView: this.isPlayerView,
      sagaPublicId: this.sagaPublicId,
    });
    const materialPurged = this.materialKit.setAuthScope({
      worldId: this.worldId,
      ownerId: this.ownerId,
      visibility: this.isPlayerView ? 'player' : 'gm',
      sagaPublicId: this.sagaPublicId,
    });
    if (nextKey === this.streamingAuthScopeKey && !materialPurged) return;
    this.streamingAuthScopeKey = nextKey;
    this.multiMap.setAuthScope(nextKey, materialPurged);
    this.lastAppliedStyleMode = null;
    this.sceneKey = '';
    this.clearRoot();
    this.renderDirty = true;
  }

  /** Enforce AuthZ isolation across world/role/saga switches (#1301/#1319). */
  setStreamingAuthScope(input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (this.disposed) return;
    if (input.worldId !== undefined) {
      this.worldId = input.worldId.trim() || 'default';
    }
    if (input.ownerId !== undefined) {
      this.ownerId = input.ownerId;
    }
    if (input.sagaPublicId !== undefined) {
      this.sagaPublicId = input.sagaPublicId;
    }
    if (input.isPlayerView !== undefined) {
      this.isPlayerView = input.isPlayerView;
    }
    this.updateStreamingAuthScopeKey();
  }

  getStats(): {
    readonly calls: number;
    readonly triangles: number;
    readonly geometries: number;
    readonly textures: number;
    readonly contextLost: boolean;
    readonly rooms: number;
    readonly clearRootCount: number;
    readonly activeMapCount: number;
    readonly lodTier: AtlasGeometryLodTier;
    readonly scatterInstances: number;
    readonly cameraMode: AtlasThreeCameraMode;
    readonly pitchRad: number;
    readonly yawRad: number;
    readonly fogExpDensity: number;
    readonly shadowHalf: number;
    readonly visibleGroundSpanWu: number;
  } {
    return {
      calls: this.contextLost ? 0 : this.renderer.info.render.calls,
      triangles: this.contextLost ? 0 : this.renderer.info.render.triangles,
      geometries: this.contextLost ? 0 : this.renderer.info.memory.geometries,
      textures: this.contextLost ? 0 : this.renderer.info.memory.textures,
      contextLost: this.contextLost,
      rooms: this.doc?.rooms.length ?? 0,
      clearRootCount: this.clearRootCount,
      activeMapCount: this.worldMaps.length > 0 ? this.multiMap.getStats().groupCount : 1,
      lodTier: this.lodTier,
      scatterInstances:
        this.worldMaps.length > 0 ? this.multiMap.getScatterCount() : this.scatterInstanceCount,
      cameraMode: this.view.mode,
      pitchRad: this.view.pitchRad,
      yawRad: this.view.yawRad,
      fogExpDensity: this.lastFogExpDensity,
      shadowHalf: this.lastShadowHalf,
      visibleGroundSpanWu: this.lastVisibleGroundSpanWu,
    };
  }

  getAtmosphereStats(): {
    readonly timeOfDay: AtlasThreeLightingMode;
    readonly fogPreset: AtlasAtmosphereRenderSpec['fogPreset'];
    readonly weather: AtlasAtmosphereRenderSpec['weather'];
    readonly budgetTier: AtlasAtmosphereRenderSpec['budgetTier'];
    readonly authority: 'atmospheric';
    readonly fogEnabled: boolean;
    readonly fogExpDensity: number;
    readonly rain: AtlasThreeRainStats;
  } {
    const spec =
      this.lastAtmosphereSpec ??
      resolveAtlasAtmosphereRenderSpec({
        state: this.atmosphereState ?? {
          timeOfDay: this.lightingMode,
          fogPreset: 'none',
          fogDensity: 0,
          weather: 'clear',
          rainIntensity: 0,
          authority: 'atmospheric',
        },
        presetId: this.presetId,
        sceneSeed: this.seed,
        indoor: this.deepIndoorFocus || this.look === 'indoor' || this.mapScale === 'interior',
        isTopDown: this.view.mode === 'ortho-topdown',
      });
    return {
      timeOfDay: spec.timeOfDay,
      fogPreset: spec.fogPreset,
      weather: spec.weather,
      budgetTier: spec.budgetTier,
      authority: 'atmospheric',
      fogEnabled:
        spec.fogDensityMultiplier > 1 || spec.fogMinExpDensity > 0 || spec.fogTintBlend > 0,
      fogExpDensity: this.lastFogExpDensity,
      rain: this.rainSystem.getStats(),
    };
  }

  getStreamingStats(): {
    readonly presetId: AtlasGraphicsPresetId;
    readonly authScopeKey: string;
    readonly budget: AtlasStreamingPresetBudget;
    readonly activeMapCount: number;
    readonly activeChunkCount: number;
    readonly maxActiveLod: number;
    readonly scopePurgeCount: number;
    readonly excludedUnlocatedIds: readonly string[];
    readonly totalTriangles: number;
    readonly terrainCache: AtlasThreeMultiMapStats['terrain']['cache'];
    readonly withinBudget: boolean;
    readonly warnings: readonly string[];
  } {
    const budget = resolveAtlasStreamingBudget(this.presetId, this.worldMaps.length);
    const mm = this.multiMap.getStats();
    const activeMapCount = this.worldMaps.length > 0 ? mm.groupCount : 1;
    const totalTriangles = this.contextLost ? 0 : this.renderer.info.render.triangles;
    const health = evaluateAtlasStreamingBudgetHealth({
      budget,
      activeMapCount,
      activeChunkCount: mm.terrain.chunkCount,
      cachedTileCount: mm.terrain.cache.cachedCount,
      cacheBytes: mm.terrain.cache.estimatedBytes,
      totalTriangles,
    });
    return {
      presetId: this.presetId,
      authScopeKey: this.streamingAuthScopeKey,
      budget,
      activeMapCount,
      activeChunkCount: mm.terrain.chunkCount,
      maxActiveLod: mm.terrain.maxActiveLod,
      scopePurgeCount: mm.scopePurgeCount,
      excludedUnlocatedIds: mm.excludedUnlocatedIds,
      totalTriangles,
      terrainCache: mm.terrain.cache,
      withinBudget: health.withinBudget,
      warnings: health.warnings,
    };
  }

  getMaterialKitStats(): AtlasThreeMaterialKitStats {
    return this.materialKit.getStats();
  }

  private getMaterial(
    key: AtlasThreeSurfaceKey,
    seedOverride?: string,
  ): THREE.MeshStandardMaterial {
    if (this.presetId !== 'lite') {
      const cc0Kind =
        key === 'floor-wood'
          ? 'wood'
          : key === 'floor-stone' ||
              key === 'floor-cobble' ||
              key === 'floor-dungeon-moss' ||
              key === 'floor-dungeon-basalt' ||
              key === 'floor-dungeon-frost'
            ? 'cobble'
            : null;
      if (cc0Kind) {
        const cached = this.interiorPbrMaterials.get(key);
        if (cached) return cached;
        const maps = this.interiorPbrCache.loadSet(cc0Kind, () => {
          this.renderDirty = true;
        });
        if (maps) {
          const spec = ATLAS_THREE_SURFACES[key];
          const mat = new THREE.MeshStandardMaterial({
            map: maps.diff,
            normalMap: maps.nor,
            roughnessMap: maps.rough,
            normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
            color: key === 'floor-wood' ? '#d8b48c' : spec.color,
            roughness: spec.roughness,
            metalness: 0.0,
          });
          this.interiorPbrMaterials.set(key, mat);
          return mat;
        }
      }
    }
    return this.materialKit.getSurfaceMaterial(key, ATLAS_THREE_SURFACES[key], {
      seed: seedOverride ?? this.seed,
    });
  }

  private clearRoot(): void {
    if (this.fogOverlayHandle) {
      this.fogOverlayHandle.dispose();
      this.fogOverlayHandle = null;
    }
    if (this.root.children.length > 0) {
      this.clearRootCount += 1;
    }
    const disposeGroupChildren = (group: THREE.Group): void => {
      for (const child of [...group.children]) {
        group.remove(child);
        if (child instanceof THREE.Group) {
          disposeGroupChildren(child);
          continue;
        }
        if (child instanceof THREE.InstancedMesh) {
          child.dispose();
        }
        if (child instanceof THREE.Mesh) child.geometry.dispose();
        if (child instanceof THREE.PointLight) child.dispose();
      }
    };
    disposeGroupChildren(this.root);
    this.smokePuffs.length = 0;
    this.torchLights.length = 0;
    this.pickables.length = 0;
    this.scatterTierMeshes.length = 0;
    this.scatterInstanceCount = 0;
    this.plan = null;
  }

  private computeEffectiveLodSpan(): { readonly span: number; readonly scale: AtlasMapScale } {
    if (this.worldMaps.length > 0 && this.worldScenePlan?.activeEditorMapId) {
      const activeId = this.worldScenePlan.activeEditorMapId;
      const activeSrc = this.worldSources.get(activeId);
      const activeEntry = this.worldScenePlan.entries.find((e) => e.mapId === activeId);
      if (activeSrc) {
        const scaleX = activeEntry?.worldTransform.scaleX;
        if (typeof scaleX === 'number' && Number.isFinite(scaleX) && scaleX > 1e-4) {
          return { span: Math.max(24, this.view.span / scaleX), scale: activeSrc.mapScale };
        }
        const b = activeSrc.bounds;
        const extent = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) : 1000;
        const localSpan =
          extent > 0 && extent < 999 ? this.view.span * (1000 / extent) : this.view.span;
        return { span: localSpan, scale: activeSrc.mapScale };
      }
    }
    return { span: this.view.span, scale: this.mapScale };
  }

  private applyLodTierVisibility(): void {
    const rank = atlasGeometryLodRank(this.lodTier);
    const showMid = rank >= 1;
    const showNear = rank >= 2;
    this.midDetailGroup.visible = showMid;
    this.nearDetailGroup.visible = showNear;
    for (const child of this.midDetailGroup.children) child.visible = showMid;
    for (const child of this.nearDetailGroup.children) child.visible = showNear;
    for (const item of this.scatterTierMeshes) {
      item.mesh.visible = item.exactLodTier
        ? this.lodTier === item.exactLodTier
        : rank >= atlasGeometryLodRank(item.minLodTier);
    }
    if (this.worldMaps.length > 0) {
      this.multiMap.setLodTier(this.lodTier);
    }
  }

  private ensureScene(dtSec?: number): void {
    if (this.worldMaps.length > 0) {
      // SWS-04 + Phase 1/2 Multi-Map Scene Graph: shared chunked world terrain +
      // smooth `detailWeight` crossfade with ZERO clearRoot() calls during zoom/navigation.
      this.root.visible = false;
      this.multiMap.rootGroup.visible = true;
      const w = Math.max(1, this.config.canvas.clientWidth || 1280);
      const h = Math.max(1, this.config.canvas.clientHeight || 800);
      const camState = this.getWorldCameraState();
      const streamingBudget = resolveAtlasStreamingBudget(this.presetId, this.worldMaps.length);
      const nextPlan = buildAtlasWorldScenePlan({
        maps: this.worldMaps,
        camera: camState,
        viewportPx: { width: w, height: h },
        previousPlan: this.worldScenePlan,
        focusTargetMapId: this.focusTargetMapId,
        config: {
          maxActiveMaps: streamingBudget.maxActiveMaps,
          sseRefinePx: streamingBudget.sseRefinePx,
          sseCoarsenPx: streamingBudget.sseCoarsenPx,
          sseReplaceParentPx: streamingBudget.sseReplaceParentPx,
        },
      });
      this.worldScenePlan = nextPlan;
      if (nextPlan.activeEditorMapId !== this.lastReportedEditorMapId) {
        this.lastReportedEditorMapId = nextPlan.activeEditorMapId;
        this.config.onActiveEditorMapChange?.(nextPlan.activeEditorMapId);
      }
      // Editor look/scale may stay outdoor/world while SWS focuses an indoor child map —
      // derive indoor from the active editor source (Gastraum path).
      const activeSrc = nextPlan.activeEditorMapId
        ? this.worldSources.get(nextPlan.activeEditorMapId)
        : undefined;
      const indoorFocus =
        activeSrc?.look === 'indoor' ||
        activeSrc?.mapScale === 'interior' ||
        this.look === 'indoor' ||
        this.mapScale === 'interior';
      if (this.deepIndoorFocus !== indoorFocus) {
        this.deepIndoorFocus = indoorFocus;
        this.applyScaleQualityHints(indoorFocus);
      } else if (indoorFocus) {
        this.deepIndoorFocus = true;
      }
      const lodCtx = this.computeEffectiveLodSpan();
      this.lodTier = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, this.presetId, this.lodTier);
      this.multiMap.sync({
        scenePlan: nextPlan,
        sources: this.worldSources,
        presetId: this.presetId,
        hideRoofs: this.hideRoofs,
        hideRoads: this.hideRoads,
        viewSpan: this.view.span,
        camera: camState,
        viewportPx: { width: w, height: h },
        dtSec,
        // Pause Visumaxx chunk rebuilds + hide landmass while fully indoors (FPS).
        suspendWorldTerrain: indoorFocus,
        activeFloorLevel: this.activeFloorLevel,
        lodTier: this.lodTier,
        isPlayerView: this.isPlayerView,
        authScopeKey: this.streamingAuthScopeKey,
        streamingBudget,
      });
      this.applyStyleToMaterials(true);
      this.updateSelectionGizmo();
      return;
    }

    this.root.visible = true;
    this.multiMap.rootGroup.visible = false;
    const mmStats = this.multiMap.getStats();
    if (
      mmStats.groupCount > 0 ||
      mmStats.terrain.enabled ||
      mmStats.terrain.chunkCount > 0 ||
      mmStats.terrain.cache.cachedCount > 0
    ) {
      this.rainSystem.releaseGpuResources();
      this.multiMap.dispose();
    }
    // Non-multimap branch never derives indoor from SWS — drop any stale latch.
    if (this.deepIndoorFocus) {
      this.deepIndoorFocus = false;
      this.applyScaleQualityHints(false);
    }
    if (!this.doc) return;
    // Automatic smooth roof cutaway when zoomed deep into a settlement building.
    const autoCutaway = this.mapScale === 'settlement' && this.view.span < 58;
    const effectiveHideRoofs = this.hideRoofs || autoCutaway;
    // SWS-04 (D2): do NOT key on zoom lodBucket — zooming never triggers clearRoot()!
    const key = `${this.docRevision}|${this.presetId}|${effectiveHideRoofs ? 'cut' : 'full'}|f${this.activeFloorLevel ?? 'all'}|p${this.isPlayerView ? 1 : 0}|${this.streamingAuthScopeKey}`;
    if (key === this.sceneKey && this.plan) return;

    this.clearRoot();
    const warmWindows = true;
    const plan = buildAtlasThreeScenePlan(this.doc, {
      mapScale: this.mapScale,
      look: this.look,
      span: this.view.span,
      presetId: this.presetId,
      seed: this.seed,
      hideRoofs: effectiveHideRoofs,
      hideRoads: this.hideRoads,
      warmWindows,
      activeFloorLevel: this.mapScale === 'interior' ? this.activeFloorLevel : null,
      isPlayerView: this.isPlayerView,
    });

    const mountBuilderMap = (
      builderMap: ReadonlyMap<AtlasThreeSurfaceKey, AtlasThreeScenePlan['builders'] extends Map<AtlasThreeSurfaceKey, infer B> ? B : never>,
      targetGroup: THREE.Group,
      includePickable: boolean,
      castDetailShadow = true,
    ): void => {
      for (const [surfaceKey, builder] of builderMap) {
        if (builder.triangleCount === 0) continue;
        const mesh = new THREE.Mesh(builder.build(), this.getMaterial(surfaceKey));
        const flat = surfaceKey.startsWith('sheet') || surfaceKey.startsWith('floor');
        mesh.castShadow = !flat && castDetailShadow;
        mesh.receiveShadow = true;
        mesh.userData.triIds = builder.triIds;
        mesh.name = `atlas3:${surfaceKey}`;
        targetGroup.add(mesh);
        if (includePickable) this.pickables.push(mesh);
      }
    };

    mountBuilderMap(plan.builders, this.root, true, true);
    this.root.add(this.midDetailGroup, this.nearDetailGroup);
    mountBuilderMap(plan.midDetailBuilders, this.midDetailGroup, true, true);
    mountBuilderMap(plan.nearDetailBuilders, this.nearDetailGroup, true, false);
    this.lodTier = resolveAtlasGeometryLodTier(this.view.span, this.mapScale, this.presetId, this.lodTier);

    if (plan.water.triangleCount > 0) {
      const mesh = new THREE.Mesh(plan.water.build(), this.waterMat);
      mesh.userData.triIds = plan.water.triIds;
      mesh.name = 'atlas3:water';
      mesh.renderOrder = 2;
      this.root.add(mesh);
      this.pickables.push(mesh);
    }

    if (plan.terrain) {
      const mesh = new THREE.Mesh(plan.terrain, this.getMaterial('terrain'));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'atlas3:terrain';
      this.root.add(mesh);
    }

    if (plan.doorInstances.matrices.length > 0) {
      const inst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        this.getMaterial('wood-dark'),
        plan.doorInstances.matrices.length,
      );
      plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.userData.instanceIds = plan.doorInstances.ids;
      inst.name = 'atlas3:doors';
      this.root.add(inst);
      this.pickables.push(inst);
    }

    // Instanced suggestive scenery scatter (1 draw call per mesh part + progressive LOD tier!)
    for (const batch of plan.scatterBatches) {
      this.scatterInstanceCount += batch.matrices.length;
      if (scatterKindHasTierGeometry(batch.kind)) {
        const tiers = (['far', 'mid', 'near'] as const).filter(
          (t) => atlasGeometryLodRank(t) >= atlasGeometryLodRank(batch.minLodTier),
        );
        for (const tier of tiers) {
          const { parts } = buildAtlasScatterGeometry(batch.kind, tier);
          for (const part of parts) {
            const inst = new THREE.InstancedMesh(
              part.geo,
              this.getMaterial(part.surface),
              batch.matrices.length,
            );
            batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
            inst.instanceMatrix.needsUpdate = true;
            inst.computeBoundingSphere();
            inst.castShadow =
              batch.kind !== 'flower' &&
              batch.kind !== 'rubble' &&
              batch.kind !== 'scree' &&
              batch.kind !== 'bone_pile';
            inst.receiveShadow = true;
            inst.name = `atlas3:scatter:${batch.kind}:${tier}`;
            this.root.add(inst);
            this.scatterTierMeshes.push({
              mesh: inst,
              minLodTier: batch.minLodTier,
              exactLodTier: tier,
            });
          }
        }
      } else {
        const { parts } = buildAtlasScatterGeometry(batch.kind, batch.minLodTier);
        for (const part of parts) {
          const inst = new THREE.InstancedMesh(
            part.geo,
            this.getMaterial(part.surface),
            batch.matrices.length,
          );
          batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.castShadow =
            batch.kind !== 'flower' &&
            batch.kind !== 'rubble' &&
            batch.kind !== 'scree' &&
            batch.kind !== 'bone_pile';
          inst.receiveShadow = true;
          inst.name = `atlas3:scatter:${batch.kind}:${batch.minLodTier}`;
          this.root.add(inst);
          this.scatterTierMeshes.push({ mesh: inst, minLodTier: batch.minLodTier });
        }
      }
    }
    this.applyLodTierVisibility();

    // Soft Ground Contact Shadow AO Discs (single InstancedMesh draw call!)
    if (plan.aoDiscs.length > 0) {
      const discGeo = new THREE.PlaneGeometry(2, 2);
      discGeo.rotateX(-Math.PI / 2);
      const aoInst = new THREE.InstancedMesh(discGeo, this.aoMat, plan.aoDiscs.length);
      const mat4 = new THREE.Matrix4();
      const quat = new THREE.Quaternion();
      plan.aoDiscs.forEach((d, i) => {
        mat4.compose(new THREE.Vector3(d.x, d.y, d.z), quat, new THREE.Vector3(d.radius, 1, d.radius));
        aoInst.setMatrixAt(i, mat4);
      });
      aoInst.instanceMatrix.needsUpdate = true;
      aoInst.computeBoundingSphere();
      aoInst.renderOrder = 2;
      aoInst.name = 'atlas3:ao';
      this.root.add(aoInst);
    }

    // Animated Chimney Smoke Puffs (V7/V8 Dornhain cozy life!)
    for (const base of plan.smokePoints.slice(0, 12)) {
      for (let k = 0; k < 3; k += 1) {
        const sprite = new THREE.Sprite(this.mistMat);
        sprite.position.copy(base);
        sprite.scale.setScalar(10);
        sprite.renderOrder = 4;
        this.root.add(sprite);
        this.smokePuffs.push({ sprite, base: base.clone(), phase: k / 3 });
      }
    }

    // Subtle Alpine Peak Mist Sprites
    for (const m of plan.mistPoints.slice(0, 14)) {
      const sprite = new THREE.Sprite(this.mistMat);
      sprite.position.copy(m.position);
      sprite.scale.set(m.scale * 1.4, m.scale * 0.65, 1);
      sprite.renderOrder = 3;
      this.root.add(sprite);
    }

    // Warm Torches, Hearth Fires, Tavern Candles & Street Lanterns
    const torchColor = new THREE.Color(0xffb154);
    const torchCap =
      this.presetId === 'high' ? 12 : this.presetId === 'balanced' ? 6 : 3;
    const initialTorchScale =
      this.deepIndoorFocus || this.look === 'indoor' || this.lightingMode === 'night'
        ? 1.18
        : this.lightingMode === 'evening'
          ? 0.84
          : 0.36;
    for (let ti = 0; ti < Math.min(torchCap, plan.torches.length); ti += 1) {
      const t = plan.torches[ti]!;
      const baseIntensity = 1.9 * (t.radius / 4) ** 2;
      const light = new THREE.PointLight(
        torchColor,
        baseIntensity * initialTorchScale,
        t.radius,
        2,
      );
      light.position.copy(t.position);
      this.root.add(light);
      this.torchLights.push({ light, baseIntensity, phase: ti * 1.37 });
      const sprite = new THREE.Sprite(this.haloMat);
      sprite.position.copy(t.position);
      sprite.scale.setScalar(t.radius * 0.24);
      sprite.renderOrder = 3;
      this.root.add(sprite);
    }

    this.plan = plan;
    if (plan.fogOverlay?.fogOfWar.enabled && plan.fogOverlay.fogOfWar.defaultHidden) {
      this.fogOverlayHandle = createAtlasThreeFogOverlay({
        fogOfWar: plan.fogOverlay.fogOfWar,
        activeFloorLevel: plan.fogOverlay.activeFloorLevel,
        elevationY: plan.fogOverlay.floorY,
        isPlayerView: this.isPlayerView,
      });
      if (this.fogOverlayHandle) {
        this.root.add(this.fogOverlayHandle.mesh);
      }
    }
    this.sceneKey = key;
    this.applyStyleToMaterials();
    this.updateSelectionGizmo();
  }

  private updateSelectionGizmo(): void {
    // Terra Cona selected building 3D transform gizmo (X=Gold, Z=Cyan; Cyan ring owned by Terra Cona layer)
    if (!this.selectedId && this.terraConaEnabled && this.selectedTerraConaBuildingId && this.terraCona) {
      const bt = this.terraCona.getBuildingCanvasTransform(this.selectedTerraConaBuildingId);
      if (bt && this.gizmoVisible) {
        const axisLen = Math.max(6, Math.min(28, bt.radius * 1.15));
        const thick = Math.max(1.2, Math.min(5, axisLen * 0.16));
        this.gizmoGroup.position.set(bt.canvasX, bt.canvasY + 1.2, bt.canvasZ);
        this.selectionRing.visible = false;
        this.gizmoAxisX.scale.set(axisLen, thick, thick);
        this.gizmoAxisZ.scale.set(thick, thick, axisLen);
        this.gizmoAxisX.visible = true;
        this.gizmoAxisZ.visible = true;
        this.gizmoGroup.visible = true;
        return;
      }
      this.gizmoGroup.visible = false;
      return;
    }
    if (!this.selectedId || !this.doc) {
      this.gizmoGroup.visible = false;
      return;
    }
    this.selectionRing.visible = true;
    const isFloorVisible = (lvl: number): boolean => {
      if (this.activeFloorLevel === null) return true;
      if (this.activeFloorLevel >= 0) return lvl >= 0 && lvl <= this.activeFloorLevel;
      return lvl === this.activeFloorLevel;
    };
    const obj = this.doc.objects.find((o) => o.id === this.selectedId);
    if (obj) {
      const objFloor = obj.floorLevel ?? 0;
      if (!isFloorVisible(objFloor)) {
        this.gizmoGroup.visible = false;
        return;
      }
      const floorY = floorElevationY(this.doc.floors ?? [], objFloor);
      const radius = Math.max(16, obj.size * 44);
      this.gizmoGroup.position.set(obj.x, floorY + (obj.z ?? 0) + 1.2, obj.y);
      this.selectionRing.scale.set(radius, 1, radius);
      this.gizmoAxisX.scale.set(radius * 1.45, 1, 1);
      this.gizmoAxisZ.scale.set(1, 1, radius * 1.45);
      this.gizmoAxisX.visible = this.gizmoVisible;
      this.gizmoAxisZ.visible = this.gizmoVisible;
      this.gizmoGroup.visible = true;
      return;
    }
    const token = (this.doc.tokens ?? []).find((t) => t.id === this.selectedId);
    if (token) {
      const tkFloor = token.floorLevel ?? 0;
      if (!isFloorVisible(tkFloor)) {
        this.gizmoGroup.visible = false;
        return;
      }
      const floorY = floorElevationY(this.doc.floors ?? [], tkFloor);
      const radius = Math.max(12, token.radius * 1.45);
      this.gizmoGroup.position.set(token.x, floorY + (token.z ?? 0) + 1.2, token.y);
      this.selectionRing.scale.set(radius, 1, radius);
      this.gizmoAxisX.scale.set(radius * 1.45, 1, 1);
      this.gizmoAxisZ.scale.set(1, 1, radius * 1.45);
      this.gizmoAxisX.visible = this.gizmoVisible;
      this.gizmoAxisZ.visible = this.gizmoVisible;
      this.gizmoGroup.visible = true;
      return;
    }
    const door = (this.doc.doors ?? []).find((d) => d.id === this.selectedId);
    if (door) {
      const wall = this.doc.walls.find((w) => w.id === door.wallId);
      if (wall) {
        const doorFloor = door.floorLevel ?? wall.floorLevel ?? 0;
        if (!isFloorVisible(doorFloor)) {
          this.gizmoGroup.visible = false;
          return;
        }
        const [dx, dz] = wallPointAt(wall, door.t);
        const floorY = floorElevationY(this.doc.floors ?? [], doorFloor);
        const radius = Math.max(14, door.width * 0.85);
        this.gizmoGroup.position.set(dx, floorY + 1.2, dz);
        this.selectionRing.scale.set(radius, 1, radius);
        this.gizmoAxisX.visible = false;
        this.gizmoAxisZ.visible = false;
        this.gizmoGroup.visible = true;
        return;
      }
    }
    this.gizmoGroup.visible = false;
  }

  private syncActiveCamera(w: number, h: number): {
    readonly rig: ReturnType<typeof buildAtlasThreeCameraRig>;
  } {
    const aspect = w / Math.max(1, h);
    const sampledY =
      this.worldMaps.length > 0 ? this.multiMap.getActiveEditorElevationY(this.view.x, this.view.z) : 0;
    const activeY =
      this.zoomAnchor && Number.isFinite(this.view.y) ? this.view.y! : sampledY;
    this.groundPlane.constant = -activeY;
    const rig = buildAtlasThreeCameraRig({ ...this.view, y: activeY }, aspect);
    if (rig.perspective) {
      const cam =
        this.camera instanceof THREE.PerspectiveCamera
          ? this.camera
          : new THREE.PerspectiveCamera();
      cam.fov = rig.fovYDeg;
      cam.aspect = aspect;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    } else {
      const cam =
        this.camera instanceof THREE.OrthographicCamera
          ? this.camera
          : new THREE.OrthographicCamera();
      cam.left = -rig.halfWidth;
      cam.right = rig.halfWidth;
      cam.top = rig.halfHeight;
      cam.bottom = -rig.halfHeight;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    }
    this.camera.position.set(rig.eye[0], rig.eye[1], rig.eye[2]);
    this.camera.up.set(rig.up[0], rig.up[1], rig.up[2]);
    this.camera.lookAt(rig.at[0], rig.at[1], rig.at[2]);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    return { rig };
  }

  private syncCameraAndLighting(w: number, h: number, elapsedSec: number): void {
    const { rig } = this.syncActiveCamera(w, h);

    const lodCtx = this.computeEffectiveLodSpan();
    const nextLod = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, this.presetId, this.lodTier);
    if (nextLod !== this.lodTier) {
      this.lodTier = nextLod;
      this.applyLodTierVisibility();
      this.renderDirty = true;
    }

    const indoor = this.deepIndoorFocus || this.look === 'indoor' || this.mapScale === 'interior';
    const effectiveLook: AtlasThreeLook = indoor ? 'indoor' : this.look;
    const spec = indoor ? INDOOR_LIGHTING : OUTDOOR_LIGHTING[this.lightingMode];
    const at = new THREE.Vector3(rig.at[0], rig.at[1], rig.at[2]);
    const sunDir = new THREE.Vector3(spec.sunDir[0], spec.sunDir[1], spec.sunDir[2]).normalize();
    const fillDir = new THREE.Vector3(7, 6, -7).normalize();
    const aspect = h > 0 ? w / h : 16 / 10;
    const hfTex =
      this.worldMaps.length > 0 ? this.multiMap.worldTerrain.getHeightFieldTexture() : null;
    const isTopDownMode = this.view.mode === 'ortho-topdown';
    let focusElevation = 0;
    let maxTerrainElevation = 0;
    if (!indoor && (isTopDownMode || this.showGrid)) {
      if (this.worldMaps.length > 0) {
        const revKey = this.multiMap.worldTerrain.getRevisionKey() ?? '';
        const halfSample = isTopDownMode
          ? Math.max(10, this.view.span * Math.max(1, aspect) * 0.5)
          : 0;
        const posBucket = Math.max(0.5, this.view.span * 0.02);
        const elevCacheKey = `${revKey}|${isTopDownMode ? 1 : 0}|${Math.round(this.view.x / posBucket)}|${Math.round(this.view.z / posBucket)}|${Math.round(halfSample * 2)}`;
        if (elevCacheKey !== this.cachedWorldElevKey) {
          const rawFocus = this.multiMap.worldTerrain.sampleElevation(this.view.x, this.view.z);
          const safeFocus = Number.isFinite(rawFocus) ? rawFocus : 0;
          let sampledMax = Math.max(0, safeFocus);
          if (isTopDownMode) {
            const sx = this.view.x;
            const sz = this.view.z;
            const c1 = this.multiMap.worldTerrain.sampleElevation(sx - halfSample, sz - halfSample);
            const c2 = this.multiMap.worldTerrain.sampleElevation(sx + halfSample, sz - halfSample);
            const c3 = this.multiMap.worldTerrain.sampleElevation(sx - halfSample, sz + halfSample);
            const c4 = this.multiMap.worldTerrain.sampleElevation(sx + halfSample, sz + halfSample);
            if (Number.isFinite(c1) && c1 > sampledMax) sampledMax = c1;
            if (Number.isFinite(c2) && c2 > sampledMax) sampledMax = c2;
            if (Number.isFinite(c3) && c3 > sampledMax) sampledMax = c3;
            if (Number.isFinite(c4) && c4 > sampledMax) sampledMax = c4;
          }
          this.cachedWorldElevKey = elevCacheKey;
          this.cachedWorldFocusElev = safeFocus;
          this.cachedWorldMaxElev = sampledMax;
        }
        focusElevation = this.cachedWorldFocusElev;
        maxTerrainElevation = this.cachedWorldMaxElev;
      } else {
        const rawFocus =
          this.doc?.heightfield && !this.doc.heightfield.biomeOnly
            ? (sampleHeightfield(this.doc.heightfield, this.view.x, this.view.z) ?? 0)
            : 0;
        focusElevation = Number.isFinite(rawFocus) ? rawFocus : 0;
        maxTerrainElevation = Math.max(0, this.singleDocMaxElevation, focusElevation);
      }
    }
    const satelliteProfile = resolveAtlasSatelliteRenderProfile({
      mode: this.view.mode,
      span: this.view.span,
      aspect,
      distance: rig.distance,
      indoor,
      maxTerrainElevation,
      focusElevation,
      mapScale: this.mapScale,
    });
    const atm = this.atmosphereState;
    const atmKey = `${this.lightingMode}|${atm?.timeOfDay ?? ''}|${atm?.fogPreset ?? 'none'}|${atm?.fogDensity ?? 0}|${atm?.weather ?? 'clear'}|${atm?.rainIntensity ?? 0}|${atm?.seed ?? ''}|${this.presetId}|${this.seed}|${indoor ? 1 : 0}|${satelliteProfile.isTopDown ? 1 : 0}`;
    let atmSpec = this.lastAtmosphereSpec;
    if (!atmSpec || atmKey !== this.lastAtmosphereKey) {
      atmSpec = resolveAtlasAtmosphereRenderSpec({
        state: atm ?? {
          timeOfDay: this.lightingMode,
          fogPreset: 'none',
          fogDensity: 0,
          weather: 'clear',
          rainIntensity: 0,
          authority: 'atmospheric',
        },
        presetId: this.presetId,
        sceneSeed: this.seed,
        indoor,
        isTopDown: satelliteProfile.isTopDown,
      });
      this.lastAtmosphereSpec = atmSpec;
      this.lastAtmosphereKey = atmKey;
    }

    const effectiveFogDensity = satelliteProfile.isTopDown
      ? satelliteProfile.fogExpDensity
      : Math.max(
          atmSpec.fogMinExpDensity,
          satelliteProfile.fogExpDensity * atmSpec.fogDensityMultiplier,
        );
    this.lastFogExpDensity = effectiveFogDensity;
    this.lastShadowHalf = satelliteProfile.shadowHalf;
    this.lastVisibleGroundSpanWu = computeVisibleGroundSpanWu(this.view, aspect);

    // Seamless Exponential Fog + Sky Dome matched 1:1 (zero per-frame allocations)
    const effectiveHorizon = this.tmpHorizon.set(spec.skyHorizon);
    if (atmSpec.fogTintBlend > 0) {
      const mistHex =
        atmSpec.timeOfDay === 'night'
          ? '#263448'
          : atmSpec.timeOfDay === 'evening'
            ? '#7d737a'
            : '#a5b5bd';
      effectiveHorizon.lerp(this.tmpMist.set(mistHex), atmSpec.fogTintBlend);
    }
    this.sceneBg.copy(effectiveHorizon);
    this.sceneFog.color.copy(effectiveHorizon);
    this.sceneFog.density = effectiveFogDensity;
    if (this.scene.background !== this.sceneBg) this.scene.background = this.sceneBg;
    if (this.scene.fog !== this.sceneFog) this.scene.fog = this.sceneFog;
    this.skyDome.position.set(rig.eye[0], 0, rig.eye[2]);
    this.skyMat.uniforms.uZenith!.value.set(spec.skyZenith);
    this.skyMat.uniforms.uHorizon!.value.copy(effectiveHorizon);
    this.skyMat.uniforms.uSunGlow!.value.set(spec.sunGlow);
    this.skyMat.uniforms.uSunDir!.value.copy(sunDir);

    // Seed-driven GPU rain streaks (strictly 0 indoors, on clear weather, or low/lite budget)
    this.rainSystem.sync(atmSpec);
    this.referenceImageLayer.sync({
      layer: this.referenceImageState,
      resolvedUrl: this.referenceImageUrl,
      isPlayerView: this.isPlayerView,
      isSatelliteTopDown: this.view.mode === 'ortho-topdown',
    });
    if (atmSpec.enableAnimatedRain && atmSpec.rainParticleCount > 0) {
      this.rainSystem.update(elapsedSec, at, this.view.span, atmSpec);
      this.renderDirty = true;
    }

    // Lock INFINITE surround planes to camera target X/Z — zero borders at ANY zoom!
    // Indoor rooms must NOT keep the meadow plane (fill-rate + shadow receivers).
    const isWorldOcean = !indoor && this.look === 'outdoor' && this.mapScale === 'world';
    const isOutdoorLand = !indoor && this.look === 'outdoor' && this.mapScale !== 'world';
    this.infiniteOcean.visible = isWorldOcean;
    this.infiniteMeadow.visible = isOutdoorLand;
    const wy =
      this.worldMaps.length > 0 && hfTex
        ? hfTex.waterLevel
        : this.plan
          ? this.plan.waterLevel
          : -0.52;
    this.infiniteOcean.position.set(this.view.x, wy, this.view.z);
    this.infiniteMeadow.position.set(this.view.x, -0.54, this.view.z);
    this.meadowMat.uniforms.uLight!.value.set(spec.meadowLight);
    this.meadowMat.uniforms.uDark!.value.set(spec.meadowDark);
    this.meadowMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
    this.meadowMat.uniforms.uFocus!.value.set(this.view.x, this.view.z);
    this.meadowMat.uniforms.uSpan!.value = this.view.span;
    this.meadowMat.uniforms.uIndoor!.value = indoor ? 1 : 0;
    this.meadowMat.uniforms.uTopDown!.value = satelliteProfile.meadowTopDownFactor;

    // Tactical grid follows camera target and clears Dornhain/world terrain peaks in ortho-topdown
    this.gridMesh.position.set(this.view.x, satelliteProfile.gridElevationY, this.view.z);
    this.gridMat.uniforms.uStep!.value = resolveAtlasGridOverlayStep(this.view.span);
    this.gridMat.uniforms.uFocus!.value.set(this.view.x, this.view.z);
    this.gridMat.uniforms.uSpan!.value = this.view.span;
    this.gridMat.uniforms.uColor!.value.set(
      this.lightingMode === 'evening' ? '#fde68a' : '#22d3ee',
    );

    // Style-aware lighting & exposure
    const styleExp =
      this.styleMode === 'illustrated' ? 1.06 : this.styleMode === 'cel' ? 0.96 : 1.0;
    this.hemi.color.set(spec.hemiSky);
    this.hemi.groundColor.set(spec.hemiGround);
    this.hemi.intensity = spec.hemiIntensity * atmSpec.hemiIntensityScale;
    this.sun.color.set(spec.sunColor);
    this.sun.intensity =
      spec.sunIntensity * (this.styleMode === 'cel' ? 1.15 : 1.0) * atmSpec.sunIntensityScale;
    // Dynamic aspect-aware shadow frustum (covers full 16:10 / 16:9 viewport in ortho-topdown).
    const { shadowHalf, sunDist, shadowNear, shadowFar, shadowNormalBias } = satelliteProfile;
    this.sun.position.copy(at).addScaledVector(sunDir, sunDist);
    this.sun.target.position.copy(at);
    this.sun.shadow.camera.left = -shadowHalf;
    this.sun.shadow.camera.right = shadowHalf;
    this.sun.shadow.camera.top = shadowHalf;
    this.sun.shadow.camera.bottom = -shadowHalf;
    this.sun.shadow.camera.near = shadowNear;
    this.sun.shadow.camera.far = shadowFar;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = shadowNormalBias;
    this.sun.shadow.camera.updateProjectionMatrix();

    this.fill.color.set(spec.fillColor);
    this.fill.intensity = spec.fillIntensity;
    this.fill.position.copy(at).addScaledVector(fillDir, Math.max(20, this.view.span * 1.8));
    this.fill.target.position.copy(at);

    this.renderer.toneMappingExposure = spec.exposure * styleExp;
    this.waterMat.uniforms.uTime!.value = elapsedSec;
    this.waterMat.uniforms.uTopDown!.value = satelliteProfile.waterTopDownFactor;
    this.waterMat.uniforms.uPolitical!.value =
      this.terraConaEnabled && this.mapScale === 'world' && this.terraConaMapStyle === 'political'
        ? 1.0
        : 0.0;
    // OUT overview (oblique/perspective): pull deep/shallow toward horizon; ortho-topdown keeps bathymetry crisp.
    if (this.view.span > 700 && !indoor && !satelliteProfile.isTopDown) {
      const deep = new THREE.Color(spec.waterDeep).lerp(new THREE.Color(spec.skyHorizon), 0.28);
      const shallow = deep.clone().lerp(new THREE.Color(spec.waterShallow), 0.22);
      this.waterMat.uniforms.uDeep!.value.copy(deep);
      this.waterMat.uniforms.uShallow!.value.copy(shallow);
    } else {
      this.waterMat.uniforms.uDeep!.value.set(spec.waterDeep);
      this.waterMat.uniforms.uShallow!.value.set(spec.waterShallow);
    }
    this.waterMat.uniforms.uSky!.value.set(spec.waterSky);
    this.waterMat.uniforms.uSunDir!.value.copy(sunDir);
    this.waterMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
    this.waterMat.uniforms.uFocus!.value.set(this.view.x, this.view.z);
    this.waterMat.uniforms.uSpan!.value = this.view.span;
    if (hfTex) {
      this.waterMat.uniforms.uWorldHeightTex!.value = hfTex.texture;
      this.waterMat.uniforms.uHasWorldHeight!.value = hfTex.texture ? 1.0 : 0.0;
      this.waterMat.uniforms.uHeightMin!.value = hfTex.minH;
      this.waterMat.uniforms.uHeightMax!.value = hfTex.maxH;
      this.waterMat.uniforms.uWaterLevel!.value = hfTex.waterLevel;
      this.waterMat.uniforms.uWorldMin!.value.set(hfTex.worldMinX, hfTex.worldMinZ);
      this.waterMat.uniforms.uWorldExtent!.value.set(hfTex.worldExtentX, hfTex.worldExtentZ);
    } else {
      this.waterMat.uniforms.uHasWorldHeight!.value = 0.0;
    }
    if (this.worldMaps.length > 0) {
      this.multiMap.syncWaterUniforms(this.waterMat);
    }

    // Gentle rising chimney smoke animation
    for (const puff of this.smokePuffs) {
      const cycle = (elapsedSec * 0.22 + puff.phase) % 1;
      puff.sprite.position.set(
        puff.base.x + Math.sin(elapsedSec * 0.7 + puff.phase * 6) * 4 + cycle * 12,
        puff.base.y + cycle * 26,
        puff.base.z + cycle * 6,
      );
      const s = 6 + cycle * 14;
      puff.sprite.scale.setScalar(s);
    }

    // Subtle organic firelight flicker on hearth fires, candles & dungeon torches
    const torchScale =
      indoor || this.lightingMode === 'night'
        ? 1.18
        : this.lightingMode === 'evening'
          ? 0.84
          : 0.36;
    for (const tl of this.torchLights) {
      const wave =
        Math.sin(elapsedSec * 6.4 + tl.phase) * 0.055 +
        Math.sin(elapsedSec * 11.3 + tl.phase * 2.1) * 0.03;
      tl.light.intensity = tl.baseIntensity * torchScale * (1 + wave);
    }

    // Adjust IBL bounce for outdoor daylight vs warm tavern/crypt interior
    this.scene.environmentIntensity =
      indoor ? 0.42 : this.lightingMode === 'night' ? 0.28 : 0.62;
  }

  private emitProjectedPins(w: number, h: number): void {
    if (!this.onProjectedPins) return;
    if (this.pins.length === 0) {
      if (this.lastPinEmitKey !== '') {
        this.lastPinEmitKey = '';
        this.onProjectedPins([]);
      }
      return;
    }
    const projected: AtlasThreeProjectedPin[] = [];
    const v = new THREE.Vector3();
    const isWorldMode = this.worldMaps.length > 0;
    const terrainSrc = isWorldMode ? this.multiMap.worldTerrain.getSource() : null;
    const pinLift = isWorldMode
      ? Math.min(7.5, Math.max(0.05, this.view.span * 0.032))
      : 14;
    const denom = Math.max(1e-6, this.view.span * 2);

    for (const pin of this.pins) {
      let pinY = pinLift;
      if (terrainSrc) {
        const groundY = this.multiMap.worldTerrain.sampleElevation(pin.x, pin.y);
        pinY = (Number.isFinite(groundY) ? Math.max(terrainSrc.waterLevel, groundY) : 0) + pinLift;
      }
      v.set(pin.x, pinY, pin.y).project(this.camera);
      const visible = v.z >= -1 && v.z <= 1;
      const left = Math.round(((v.x + 1) * 0.5) * w);
      const top = Math.round(((1 - v.y) * 0.5) * h);
      const projectedSpanPx =
        typeof pin.worldSpan === 'number' && Number.isFinite(pin.worldSpan) && pin.worldSpan > 0
          ? Math.round(((pin.worldSpan / denom) * h) * 10) / 10
          : undefined;
      projected.push({
        id: pin.id,
        label: pin.label,
        kind: pin.kind ?? 'place',
        left,
        top,
        visible: visible && left >= -80 && left <= w + 80 && top >= -40 && top <= h + 40,
        ...(projectedSpanPx !== undefined ? { projectedSpanPx } : {}),
      });
    }
    const key = projected
      .map((p) => `${p.id}:${p.left},${p.top},${p.visible ? 1 : 0},${p.projectedSpanPx ?? ''}`)
      .join('|');
    if (key !== this.lastPinEmitKey) {
      this.lastPinEmitKey = key;
      this.onProjectedPins(projected);
    }
  }

  private startLoop(): void {
    const IDLE_RENDER_INTERVAL_MS = 250;
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      if (this.contextLost || !this.doc) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      const w = this.config.canvas.clientWidth;
      const h = this.config.canvas.clientHeight;
      if (w < 8 || h < 8) return;
      let resized = false;
      const dpr = this.renderer.getPixelRatio();
      if (
        this.config.canvas.width !== Math.floor(w * dpr) ||
        this.config.canvas.height !== Math.floor(h * dpr)
      ) {
        this.renderer.setSize(w, h, false);
        resized = true;
      }

      let cameraActive = false;
      if (this.flight) {
        cameraActive = true;
        const t = (now - this.flight.startMs) / this.flight.durationMs;
        this.view = interpolateAtlasThreeView(this.flight.from, this.flight.to, t);
        if (t >= 1) {
          this.view = this.flight.to;
          this.targetView = { ...this.view };
          this.flight = null;
          this.onCameraChange?.(this.view);
        } else if (now - this.lastCameraNotifyMs > 48) {
          this.lastCameraNotifyMs = now;
          this.onCameraChange?.(this.view);
        }
      } else {
        const aspect = w / Math.max(1, h);
        const anchorCtx = this.zoomAnchor
          ? {
              anchorWorld: this.zoomAnchor.anchorWorld,
              targetNdcX: this.zoomAnchor.targetNdcX,
              targetNdcY: this.zoomAnchor.targetNdcY,
              aspect,
              sampleFocusElevation:
                this.worldMaps.length > 0
                  ? (wx: number, wz: number) => this.multiMap.getActiveEditorElevationY(wx, wz)
                  : undefined,
            }
          : null;
        const damped = dampAtlasThreeView(this.view, this.targetView, dtSec, 12.5, anchorCtx);
        if (!damped.settled) {
          cameraActive = true;
          this.view = damped.next;
          if (now - this.lastCameraNotifyMs > 48) {
            this.lastCameraNotifyMs = now;
            this.onCameraChange?.(this.view);
          }
        } else {
          const changed =
            this.view.x !== damped.next.x ||
            this.view.z !== damped.next.z ||
            (this.view.y ?? 0) !== (damped.next.y ?? 0) ||
            this.view.span !== damped.next.span ||
            this.view.yawRad !== damped.next.yawRad ||
            this.view.pitchRad !== damped.next.pitchRad;
          // Always finalize both `view` and `targetView` to `damped.next` BEFORE clearing
          // `zoomAnchor` so the next frame never re-damps unanchored or suffers a Y jump!
          this.view = damped.next;
          this.targetView = { ...damped.next };
          this.zoomAnchor = null;
          if (changed) {
            cameraActive = true;
            this.onCameraChange?.(this.view);
          }
        }
      }

      const needsFullRate =
        cameraActive ||
        resized ||
        this.renderDirty ||
        this.multiMap.hasPendingOpacityTransition();
      if (!needsFullRate && now - this.lastIdleRenderMs < IDLE_RENDER_INTERVAL_MS) {
        return;
      }
      this.renderDirty = false;
      this.lastIdleRenderMs = now;

      this.ensureScene(dtSec);
      this.syncCameraAndLighting(w, h, (now - this.startTime) * 0.001);
      if (this.terraConaEnabled && this.mapScale === 'world') {
        const hub = this.terraCona?.getNearestCityHub(this.view.x, this.view.z) ?? {
          x: 0,
          z: 0,
          radius: 0,
          active: false,
        };
        this.multiMap.worldTerrain.updateTerraConaFrame(
          this.view.span,
          hub.x,
          hub.z,
          hub.radius,
          hub.active,
        );
      }
      if (this.terraConaEnabled && now - this.terraConaSyncAt > 80) {
        this.terraConaSyncAt = now;
        if (!this.terraCona) {
          this.ensureTerraConaLayer();
        } else {
          void this.terraCona.sync({
            enabled: true,
            mapScale: this.mapScale,
            span: this.view.span,
            cameraX: this.view.x,
            cameraZ: this.view.z,
            presetId: this.presetId,
            settlementCapital: this.terraConaSettlementCapital,
            buildingEdits: this.terraConaBuildingEdits,
            terrainRevisionKey:
              this.worldMaps.length > 0
                ? (this.multiMap.worldTerrain.getRevisionKey() ?? '')
                : 'fallback',
            terrainDirtyBounds:
              this.worldMaps.length > 0
                ? this.multiMap.worldTerrain.getLastDirtyBounds()
                : null,
            mapReady: this.multiMap.worldTerrain.hasTerraConaTexture(),
            mapStyle: this.terraConaMapStyle,
            sampleGroundY: (x, z) => {
              if (this.worldMaps.length > 0) {
                return this.multiMap.worldTerrain.sampleElevation(x, z);
              }
              if (this.mapScale === 'world') {
                return sampleTerraConaReliefElevation(x, z);
              }
              return 0;
            },
          }).then((changed) => {
            if (this.disposed) return;
            if (changed) {
              this.updateSelectionGizmo();
              this.renderDirty = true;
            }
          });
        }
      } else if (!this.terraConaEnabled && this.terraCona?.getStats().enabled) {
        void this.terraCona.sync({
          enabled: false,
          mapScale: this.mapScale,
          span: this.view.span,
          cameraX: this.view.x,
          cameraZ: this.view.z,
          presetId: this.presetId,
          settlementCapital: null,
        }).then((changed) => {
          if (this.disposed) return;
          if (changed) this.renderDirty = true;
        });
      }
      this.renderer.render(this.scene, this.camera);
      if (this.lastRenderAtMs > 0) {
        const dt = now - this.lastRenderAtMs;
        if (dt > 0 && dt < 250) {
          this.fpsSamples.push(1000 / dt);
          if (this.fpsSamples.length > 45) this.fpsSamples.shift();
          let sum = 0;
          for (const s of this.fpsSamples) sum += s;
          this.lastFps = Math.round((sum / this.fpsSamples.length) * 10) / 10;
        }
      }
      this.lastRenderAtMs = now;
      this.emitProjectedPins(w, h);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.config.canvas.removeEventListener('webglcontextlost', this.onContextLostListener);
    this.config.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredListener);
    this.rainSystem.dispose();
    this.referenceImageLayer.dispose();
    this.scene.remove(this.referenceImageLayer.group);
    this.multiMap.dispose();
    if (this.terraCona) {
      this.scene.remove(this.terraCona.group);
      this.terraCona.dispose();
      this.terraConaBuildingEdits = null;
      this.terraCona = null;
    }
    this.selectedTerraConaBuildingId = null;
    this.setActiveGizmoAxis(null);
    this.gizmoGroup.visible = false;
    this.clearRoot();
    for (const mat of this.interiorPbrMaterials.values()) mat.dispose();
    this.interiorPbrMaterials.clear();
    this.interiorPbrCache.dispose();
    this.materialKit.dispose();
    this.envMap.dispose();
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.infiniteOcean.geometry.dispose();
    this.waterMat.dispose();
    this.infiniteMeadow.geometry.dispose();
    this.meadowMat.dispose();
    this.gridMesh.geometry.dispose();
    this.gridMat.dispose();
    this.haloTex.dispose();
    this.haloMat.dispose();
    this.aoTex.dispose();
    this.aoMat.dispose();
    this.mistTex.dispose();
    this.mistMat.dispose();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.gizmoAxisX.geometry.dispose();
    (this.gizmoAxisX.material as THREE.Material).dispose();
    this.gizmoAxisZ.geometry.dispose();
    (this.gizmoAxisZ.material as THREE.Material).dispose();
    this.placementGhostRing.geometry.dispose();
    (this.placementGhostRing.material as THREE.Material).dispose();
    this.placementGhostFootprint.geometry.dispose();
    (this.placementGhostFootprint.material as THREE.Material).dispose();
    this.placementGhostArrow.geometry.dispose();
    (this.placementGhostArrow.material as THREE.Material).dispose();
    this.sun.dispose();
    this.hemi.dispose();
    this.fill.dispose();
    this.renderer.dispose();
  }
}
