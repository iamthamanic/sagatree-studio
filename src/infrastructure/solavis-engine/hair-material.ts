/**
 * hair-material — Reusable stylized hair, beard & eyebrow material factory (`SOLAVIS-05`).
 * Location: src/infrastructure/solavis-engine/hair-material.ts
 *
 * Design:
 * - Supports opaque 3D strand clumps and dithered `alphaHash` edges (never hard 1-bit cutout).
 * - Adds skinned Kajiya-Kay-like anisotropic highlight band and root-to-tip ambient occlusion
 *   with configurable root polarity (`'top'` default for hanging hair/beards).
 * - Guards every GLSL `normalize` and `pow` to prevent `NaN` propagation into `HalfFloatType` bloom.
 * - Exposes live uniform updates (`baseColor`, `highlightColor`, `highlightStrength`,
 *   `graying`, `roughness`, `lightDirection`, `strandAxis`) without mutating borrowed PBR maps.
 * - Preserves shader + fresh uniforms on `.clone()`, never owns/disposes borrowed textures.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import {
  SOLAVIS_SOFT_TOON_MOOD_PRESETS,
  SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS,
  type SolavisSoftToonLightingMood,
} from './soft-toon';

export type SolavisHairSlot = 'hair' | 'beard' | 'eyebrows';

export type SolavisHairAlphaMode = 'opaque' | 'alpha-hash';

export type SolavisHairRootPolarity = 'top' | 'bottom';

export interface SolavisHairSoftToonOptions {
  readonly lightingMood?: SolavisSoftToonLightingMood;
  readonly strength?: number;
  readonly shadowTint?: THREE.ColorRepresentation;
  readonly rimColor?: THREE.ColorRepresentation;
  readonly rimStrength?: number;
}

export interface SolavisHairSourceMaps {
  readonly map?: THREE.Texture | null;
  readonly normalMap?: THREE.Texture | null;
  readonly roughnessMap?: THREE.Texture | null;
  readonly metalnessMap?: THREE.Texture | null;
  readonly aoMap?: THREE.Texture | null;
  readonly alphaMap?: THREE.Texture | null;
}

export interface SolavisHairMaterialParams {
  readonly slot?: SolavisHairSlot;
  readonly alphaMode?: SolavisHairAlphaMode;
  readonly side?: THREE.Side;
  readonly baseColor?: THREE.ColorRepresentation;
  readonly highlightColor?: THREE.ColorRepresentation;
  readonly highlightStrength?: number;
  readonly graying?: number;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly rootAoStrength?: number;
  readonly rootPolarity?: SolavisHairRootPolarity;
  readonly rootMinY?: number;
  readonly rootSpanY?: number;
  readonly specularShift?: number;
  readonly strandAxis?: readonly [number, number, number];
  /** View-space light direction vector. */
  readonly lightDirection?: readonly [number, number, number];
  /** Optional Soft-Toon lighting curve aligned with skin/garment mood presets. */
  readonly softToon?: boolean | SolavisHairSoftToonOptions;
  /** Note: `alphaMode: 'alpha-hash'` always excludes outline (fail-closed). */
  readonly outlineExcluded?: boolean;
  readonly sourceMaps?: SolavisHairSourceMaps;
}

export interface SolavisHairShaderUniforms {
  readonly uHairHighlightColor: { value: THREE.Color };
  readonly uHairHighlightStrength: { value: number };
  readonly uHairGraying: { value: number };
  readonly uHairRootAoStrength: { value: number };
  readonly uHairRootPolarity: { value: number };
  readonly uHairRootMinY: { value: number };
  readonly uHairRootSpanY: { value: number };
  readonly uHairSpecShift: { value: number };
  readonly uHairStrandAxis: { value: THREE.Vector3 };
  readonly uHairLightDir: { value: THREE.Vector3 };
  readonly uHairSoftToonStrength: { value: number };
  readonly uHairShadowTint: { value: THREE.Color };
  readonly uHairRimColor: { value: THREE.Color };
  readonly uHairRimStrength: { value: number };
}

export interface SolavisHairMaterialHandle {
  readonly kind: 'solavis-hair-v1';
  readonly slot: SolavisHairSlot;
  readonly ownsTextures: false;
  alphaMode: SolavisHairAlphaMode;
  customSide: THREE.Side | undefined;
  outlineExcluded: boolean | undefined;
  softToonMood: SolavisSoftToonLightingMood;
  readonly uniforms: SolavisHairShaderUniforms;
}

const SOLAVIS_HAIR_CACHE_KEY = 'solavis-hair-v1';
const HAIR_SOFT_TOON = SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS.hair;
const HAIR_ST_EDGE_LOW = (HAIR_SOFT_TOON.terminatorShift - HAIR_SOFT_TOON.terminatorSoftness).toFixed(3);
const HAIR_ST_EDGE_HIGH = (HAIR_SOFT_TOON.terminatorShift + HAIR_SOFT_TOON.terminatorSoftness).toFixed(3);
const HAIR_ST_BLEND = (0.58 * HAIR_SOFT_TOON.shadowStrengthScale).toFixed(3);
const HAIR_ST_RIM_SCALE = HAIR_SOFT_TOON.rimStrengthScale;

const DEFAULT_BASE_COLOR: Readonly<Record<SolavisHairSlot, string>> = {
  hair: '#3A281E',
  beard: '#3A281E',
  eyebrows: '#2E2018',
};

const DEFAULT_HIGHLIGHT_COLOR: Readonly<Record<SolavisHairSlot, string>> = {
  hair: '#B08968',
  beard: '#9C7A5C',
  eyebrows: '#7B6049',
};

const DEFAULT_STRAND_AXIS: Readonly<Record<SolavisHairSlot, readonly [number, number, number]>> = {
  hair: [0, 1, 0],
  beard: [0, 1, 0],
  eyebrows: [1, 0, 0],
};

const DEFAULT_LIGHT_DIR: readonly [number, number, number] = [0.35, 0.72, 0.6];

const HAIR_HANDLES = new WeakMap<THREE.Material, SolavisHairMaterialHandle>();

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampRange(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function setNormalizedVec3(
  target: THREE.Vector3,
  tuple: readonly [number, number, number],
  fallback: readonly [number, number, number],
): void {
  const len = Math.hypot(tuple[0], tuple[1], tuple[2]);
  if (Number.isFinite(len) && len > 1e-5) {
    target.set(tuple[0] / len, tuple[1] / len, tuple[2] / len);
  } else {
    target.set(fallback[0], fallback[1], fallback[2]).normalize();
  }
}

function resolveSideForMode(alphaMode: SolavisHairAlphaMode, requested?: THREE.Side): THREE.Side {
  if (requested !== undefined) return requested;
  return alphaMode === 'alpha-hash' ? THREE.DoubleSide : THREE.FrontSide;
}

function applyAlphaMode(
  material: THREE.MeshStandardMaterial,
  alphaMode: SolavisHairAlphaMode,
  requestedSide?: THREE.Side,
): boolean {
  const nextAlphaHash = alphaMode === 'alpha-hash';
  const nextSide = resolveSideForMode(alphaMode, requestedSide);
  const doubleSidedChanged =
    (material.side === THREE.DoubleSide) !== (nextSide === THREE.DoubleSide);
  const recompile = material.alphaHash !== nextAlphaHash || doubleSidedChanged;
  material.transparent = false;
  material.alphaHash = nextAlphaHash;
  material.alphaTest = 0;
  material.depthWrite = true;
  material.side = nextSide;
  return recompile;
}

function injectHairShader(
  material: THREE.MeshStandardMaterial,
  uniforms: SolavisHairShaderUniforms,
): void {
  material.customProgramCacheKey = () => SOLAVIS_HAIR_CACHE_KEY;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHairHighlightColor = uniforms.uHairHighlightColor;
    shader.uniforms.uHairHighlightStrength = uniforms.uHairHighlightStrength;
    shader.uniforms.uHairGraying = uniforms.uHairGraying;
    shader.uniforms.uHairRootAoStrength = uniforms.uHairRootAoStrength;
    shader.uniforms.uHairRootPolarity = uniforms.uHairRootPolarity;
    shader.uniforms.uHairRootMinY = uniforms.uHairRootMinY;
    shader.uniforms.uHairRootSpanY = uniforms.uHairRootSpanY;
    shader.uniforms.uHairSpecShift = uniforms.uHairSpecShift;
    shader.uniforms.uHairStrandAxis = uniforms.uHairStrandAxis;
    shader.uniforms.uHairLightDir = uniforms.uHairLightDir;
    shader.uniforms.uHairSoftToonStrength = uniforms.uHairSoftToonStrength;
    shader.uniforms.uHairShadowTint = uniforms.uHairShadowTint;
    shader.uniforms.uHairRimColor = uniforms.uHairRimColor;
    shader.uniforms.uHairRimStrength = uniforms.uHairRimStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uHairStrandAxis;
varying float vSolavisHairLocalY;
varying vec3 vSolavisHairStrandAxis;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSolavisHairLocalY = transformed.y;`,
      )
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
{
  vec3 hAxis = uHairStrandAxis;
  #ifdef USE_SKINNING
    hAxis = ( skinMatrix * vec4( hAxis, 0.0 ) ).xyz;
  #endif
  #ifdef USE_BATCHING
    hAxis = mat3( batchingMatrix ) * hAxis;
  #endif
  #ifdef USE_INSTANCING
    hAxis = mat3( instanceMatrix ) * hAxis;
  #endif
  vec3 hAxisView = mat3( modelViewMatrix ) * hAxis;
  float hAxisLen = length( hAxisView );
  vSolavisHairStrandAxis = hAxisLen > 0.0001 ? hAxisView / hAxisLen : vec3( 0.0, 1.0, 0.0 );
}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uHairHighlightColor;
uniform float uHairHighlightStrength;
uniform float uHairGraying;
uniform float uHairRootAoStrength;
uniform float uHairRootPolarity;
uniform float uHairRootMinY;
uniform float uHairRootSpanY;
uniform float uHairSpecShift;
uniform vec3 uHairLightDir;
uniform float uHairSoftToonStrength;
uniform vec3 uHairShadowTint;
uniform vec3 uHairRimColor;
uniform float uHairRimStrength;
varying float vSolavisHairLocalY;
varying vec3 vSolavisHairStrandAxis;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float hairLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 grayTint = vec3(mix(hairLuma, 0.36, 0.35));
  diffuseColor.rgb = mix(diffuseColor.rgb, grayTint, clamp(uHairGraying, 0.0, 1.0));
  float rawY = clamp((vSolavisHairLocalY - uHairRootMinY) / max(0.02, uHairRootSpanY), 0.0, 1.0);
  // Polarity 1.0 = top-rooted (scalp/jaw at maxY, tips hanging down toward minY).
  float rootToTip = mix(rawY, 1.0 - rawY, clamp(uHairRootPolarity, 0.0, 1.0));
  float rootAo = mix(1.0 - clamp(uHairRootAoStrength, 0.0, 0.85), 1.0, smoothstep(0.0, 0.62, rootToTip));
  diffuseColor.rgb *= rootAo;
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  float nLen = length(normal);
  vec3 hN = nLen > 0.0001 ? normal / nLen : vec3(0.0, 0.0, 1.0);
  float vLen = length(vViewPosition);
  vec3 hV = vLen > 0.0001 ? vViewPosition / vLen : vec3(0.0, 0.0, 1.0);
  vec3 rawAxis = vSolavisHairStrandAxis - hN * dot(vSolavisHairStrandAxis, hN);
  float rawAxisLen = length(rawAxis);
  vec3 fallbackRef = abs(hN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 fallbackAxis = cross(hN, fallbackRef);
  float fbLen = length(fallbackAxis);
  vec3 hT = rawAxisLen > 0.0001 ? rawAxis / rawAxisLen : (fbLen > 0.0001 ? fallbackAxis / fbLen : vec3(1.0, 0.0, 0.0));
  vec3 rawShifted = hT + hN * uHairSpecShift;
  float shLen = length(rawShifted);
  vec3 shiftedT = shLen > 0.0001 ? rawShifted / shLen : hT;
  float lLen = length(uHairLightDir);
  vec3 hL = lLen > 0.0001 ? uHairLightDir / lLen : normalize(vec3(0.35, 0.72, 0.60));
  vec3 rawH = hL + hV;
  float halfLen = length(rawH);
  vec3 hH = halfLen > 0.0001 ? rawH / halfLen : hV;
  float dotTH = clamp(dot(shiftedT, hH), -1.0, 1.0);
  float sinTH = sqrt(max(0.0, 1.0 - dotTH * dotTH));
  float specExp = mix(128.0, 18.0, clamp(roughnessFactor, 0.0, 1.0));
  float dirAtten = smoothstep(-0.35, 0.4, dot(hN, hL));
  float kkBand = pow(max(sinTH, 0.0001), specExp) * dirAtten;
  float rawY = clamp((vSolavisHairLocalY - uHairRootMinY) / max(0.02, uHairRootSpanY), 0.0, 1.0);
  float rootToTip = mix(rawY, 1.0 - rawY, clamp(uHairRootPolarity, 0.0, 1.0));
  float tipMask = smoothstep(0.08, 0.55, rootToTip);
  if (uHairSoftToonStrength > 0.001) {
    float stNdotL = dot(hN, hL);
    float stBand = smoothstep(${HAIR_ST_EDGE_LOW}, ${HAIR_ST_EDGE_HIGH}, stNdotL);
    vec3 stShade = diffuseColor.rgb * uHairShadowTint;
    vec3 stBase = mix(stShade, diffuseColor.rgb, stBand);
    outgoingLight = mix(outgoingLight, mix(outgoingLight, stBase, ${HAIR_ST_BLEND}), clamp(uHairSoftToonStrength, 0.0, 1.0) * (1.0 - stBand * 0.55));
    float stNdotV = clamp(dot(hN, hV), 0.0, 1.0);
    float stRim = pow(max(1.0 - stNdotV, 0.0001), 2.9) * smoothstep(-0.2, 0.55, stNdotL + 0.35);
    outgoingLight += uHairRimColor * stRim * max(0.0, uHairRimStrength) * clamp(uHairSoftToonStrength, 0.0, 1.0);
  }
  outgoingLight += uHairHighlightColor * kkBand * max(0.0, uHairHighlightStrength) * tipMask;
}
#include <opaque_fragment>`,
      );
  };
}

export function getSolavisHairMaterialHandle(
  material: THREE.Material | null | undefined,
): SolavisHairMaterialHandle | null {
  if (!material) return null;
  const ud = material.userData as { solavisHairDisposed?: boolean } | undefined;
  if (ud?.solavisHairDisposed) return null;
  return HAIR_HANDLES.get(material) ?? null;
}

/**
 * Create a stylized RPG hair, beard, or eyebrow material backed by `MeshStandardMaterial`.
 * External PBR maps are attached by reference only (`ownsTextures: false`).
 * Overrides `.clone()` so cloned instances receive fresh uniforms and shader hooks.
 */
export function createSolavisHairMaterial(
  params: SolavisHairMaterialParams = {},
): THREE.MeshStandardMaterial {
  const slot: SolavisHairSlot = params.slot ?? 'hair';
  const alphaMode: SolavisHairAlphaMode = params.alphaMode ?? 'opaque';
  const polarity: SolavisHairRootPolarity = params.rootPolarity ?? 'top';
  const maps = params.sourceMaps;

  const material = new THREE.MeshStandardMaterial({
    name: `solavis-${slot}-material`,
    color: new THREE.Color(params.baseColor ?? DEFAULT_BASE_COLOR[slot]),
    roughness: clampRange(params.roughness ?? 0.72, 0.08, 1.0, 0.72),
    metalness: clampUnit(params.metalness ?? 0.02, 0.02),
    map: maps?.map ?? null,
    normalMap: maps?.normalMap ?? null,
    roughnessMap: maps?.roughnessMap ?? null,
    metalnessMap: maps?.metalnessMap ?? null,
    aoMap: maps?.aoMap ?? null,
    alphaMap: maps?.alphaMap ?? null,
  });

  applyAlphaMode(material, alphaMode, params.side);

  const strandVec = new THREE.Vector3();
  setNormalizedVec3(strandVec, params.strandAxis ?? DEFAULT_STRAND_AXIS[slot], DEFAULT_STRAND_AXIS[slot]);
  const lightVec = new THREE.Vector3();
  setNormalizedVec3(lightVec, params.lightDirection ?? DEFAULT_LIGHT_DIR, DEFAULT_LIGHT_DIR);

  const safeRootMinY =
    typeof params.rootMinY === 'number' && Number.isFinite(params.rootMinY) ? params.rootMinY : 0;

  const softToonCfg = typeof params.softToon === 'object' ? params.softToon : undefined;
  const softToonMood: SolavisSoftToonLightingMood = softToonCfg?.lightingMood ?? 'daylight';
  const moodPreset = SOLAVIS_SOFT_TOON_MOOD_PRESETS[softToonMood];
  const initialSoftToonStrength =
    params.softToon === true
      ? 1
      : softToonCfg
        ? clampUnit(softToonCfg.strength ?? 1, 1)
        : 0;

  const uniforms: SolavisHairShaderUniforms = {
    uHairHighlightColor: {
      value: new THREE.Color(params.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR[slot]),
    },
    uHairHighlightStrength: {
      value: clampRange(params.highlightStrength ?? 0.18, 0, 2, 0.18),
    },
    uHairGraying: { value: clampUnit(params.graying ?? 0, 0) },
    uHairRootAoStrength: { value: clampRange(params.rootAoStrength ?? 0.38, 0, 0.85, 0.38) },
    uHairRootPolarity: { value: polarity === 'top' ? 1 : 0 },
    uHairRootMinY: { value: safeRootMinY },
    uHairRootSpanY: { value: clampRange(params.rootSpanY ?? 0.45, 0.02, 5, 0.45) },
    uHairSpecShift: { value: clampRange(params.specularShift ?? 0.14, -0.8, 0.8, 0.14) },
    uHairStrandAxis: { value: strandVec },
    uHairLightDir: { value: lightVec },
    uHairSoftToonStrength: { value: initialSoftToonStrength },
    uHairShadowTint: { value: new THREE.Color(softToonCfg?.shadowTint ?? moodPreset.shadowTint) },
    uHairRimColor: { value: new THREE.Color(softToonCfg?.rimColor ?? moodPreset.rimColor) },
    uHairRimStrength: {
      value: clampRange(
        softToonCfg?.rimStrength ?? moodPreset.rimStrength * HAIR_ST_RIM_SCALE,
        0,
        1.5,
        moodPreset.rimStrength * HAIR_ST_RIM_SCALE,
      ),
    },
  };

  const handle: SolavisHairMaterialHandle = {
    kind: SOLAVIS_HAIR_CACHE_KEY,
    slot,
    ownsTextures: false,
    alphaMode,
    customSide: params.side,
    outlineExcluded: params.outlineExcluded,
    softToonMood,
    uniforms,
  };
  HAIR_HANDLES.set(material, handle);
  const ud = material.userData as {
    solavisHair?: { kind: string; slot: SolavisHairSlot; ownsTextures: false; alphaMode: SolavisHairAlphaMode };
    solavisOutlineExclude?: boolean;
  };
  ud.solavisHair = {
    kind: SOLAVIS_HAIR_CACHE_KEY,
    slot,
    ownsTextures: false,
    alphaMode,
  };
  ud.solavisOutlineExclude = params.outlineExcluded ?? (alphaMode === 'alpha-hash' || Boolean(maps?.alphaMap));
  injectHairShader(material, uniforms);

  material.clone = (): THREE.MeshStandardMaterial => {
    const cloned = createSolavisHairMaterial({
      slot: handle.slot,
      alphaMode: handle.alphaMode,
      side: handle.customSide,
      outlineExcluded: handle.outlineExcluded,
      baseColor: material.color.clone(),
      highlightColor: uniforms.uHairHighlightColor.value.clone(),
      highlightStrength: uniforms.uHairHighlightStrength.value,
      graying: uniforms.uHairGraying.value,
      roughness: material.roughness,
      metalness: material.metalness,
      rootAoStrength: uniforms.uHairRootAoStrength.value,
      rootPolarity: uniforms.uHairRootPolarity.value >= 0.5 ? 'top' : 'bottom',
      rootMinY: uniforms.uHairRootMinY.value,
      rootSpanY: uniforms.uHairRootSpanY.value,
      specularShift: uniforms.uHairSpecShift.value,
      strandAxis: [
        uniforms.uHairStrandAxis.value.x,
        uniforms.uHairStrandAxis.value.y,
        uniforms.uHairStrandAxis.value.z,
      ],
      lightDirection: [
        uniforms.uHairLightDir.value.x,
        uniforms.uHairLightDir.value.y,
        uniforms.uHairLightDir.value.z,
      ],
      softToon: {
        lightingMood: handle.softToonMood,
        strength: uniforms.uHairSoftToonStrength.value,
        shadowTint: uniforms.uHairShadowTint.value.clone(),
        rimColor: uniforms.uHairRimColor.value.clone(),
        rimStrength: uniforms.uHairRimStrength.value,
      },
      sourceMaps: {
        map: material.map,
        normalMap: material.normalMap,
        roughnessMap: material.roughnessMap,
        metalnessMap: material.metalnessMap,
        aoMap: material.aoMap,
        alphaMap: material.alphaMap,
      },
    });
    if (material.name) cloned.name = material.name;
    cloned.emissive.copy(material.emissive);
    cloned.emissiveMap = material.emissiveMap;
    cloned.emissiveIntensity = material.emissiveIntensity;
    cloned.aoMapIntensity = material.aoMapIntensity;
    cloned.envMapIntensity = material.envMapIntensity;
    cloned.normalScale.copy(material.normalScale);
    cloned.bumpMap = material.bumpMap;
    cloned.bumpScale = material.bumpScale;
    cloned.vertexColors = material.vertexColors;
    cloned.fog = material.fog;
    cloned.toneMapped = material.toneMapped;
    return cloned;
  };

  return material;
}

/**
 * Update live stylized hair/beard/eyebrow parameters without replacing textures.
 * Triggers `needsUpdate = true` only when `alphaHash` or `DOUBLE_SIDED` changes.
 */
export function updateSolavisHairMaterial(
  material: THREE.MeshStandardMaterial,
  patch: Omit<SolavisHairMaterialParams, 'sourceMaps' | 'slot'>,
): boolean {
  const handle = getSolavisHairMaterialHandle(material);
  if (!handle) return false;

  if (patch.baseColor !== undefined) material.color.set(patch.baseColor);
  if (patch.roughness !== undefined) {
    material.roughness = clampRange(patch.roughness, 0.08, 1.0, material.roughness);
  }
  if (patch.metalness !== undefined) {
    material.metalness = clampUnit(patch.metalness, material.metalness);
  }
  if (patch.highlightColor !== undefined) {
    handle.uniforms.uHairHighlightColor.value.set(patch.highlightColor);
  }
  if (patch.highlightStrength !== undefined) {
    handle.uniforms.uHairHighlightStrength.value = clampRange(
      patch.highlightStrength,
      0,
      2,
      handle.uniforms.uHairHighlightStrength.value,
    );
  }
  if (patch.graying !== undefined) {
    handle.uniforms.uHairGraying.value = clampUnit(patch.graying, handle.uniforms.uHairGraying.value);
  }
  if (patch.rootAoStrength !== undefined) {
    handle.uniforms.uHairRootAoStrength.value = clampRange(
      patch.rootAoStrength,
      0,
      0.85,
      handle.uniforms.uHairRootAoStrength.value,
    );
  }
  if (patch.rootPolarity !== undefined) {
    handle.uniforms.uHairRootPolarity.value = patch.rootPolarity === 'top' ? 1 : 0;
  }
  if (typeof patch.rootMinY === 'number' && Number.isFinite(patch.rootMinY)) {
    handle.uniforms.uHairRootMinY.value = patch.rootMinY;
  }
  if (patch.rootSpanY !== undefined) {
    handle.uniforms.uHairRootSpanY.value = clampRange(
      patch.rootSpanY,
      0.02,
      5,
      handle.uniforms.uHairRootSpanY.value,
    );
  }
  if (patch.specularShift !== undefined) {
    handle.uniforms.uHairSpecShift.value = clampRange(
      patch.specularShift,
      -0.8,
      0.8,
      handle.uniforms.uHairSpecShift.value,
    );
  }
  if (patch.strandAxis !== undefined) {
    setNormalizedVec3(
      handle.uniforms.uHairStrandAxis.value,
      patch.strandAxis,
      DEFAULT_STRAND_AXIS[handle.slot],
    );
  }
  if (patch.lightDirection !== undefined) {
    setNormalizedVec3(handle.uniforms.uHairLightDir.value, patch.lightDirection, DEFAULT_LIGHT_DIR);
  }
  if (patch.softToon !== undefined) {
    if (patch.softToon === false) {
      handle.uniforms.uHairSoftToonStrength.value = 0;
    } else if (patch.softToon === true) {
      handle.uniforms.uHairSoftToonStrength.value = 1;
    } else {
      const mood = patch.softToon.lightingMood ?? handle.softToonMood;
      const preset = SOLAVIS_SOFT_TOON_MOOD_PRESETS[mood];
      handle.softToonMood = mood;
      handle.uniforms.uHairSoftToonStrength.value = clampUnit(
        patch.softToon.strength ?? handle.uniforms.uHairSoftToonStrength.value,
        handle.uniforms.uHairSoftToonStrength.value,
      );
      if (patch.softToon.shadowTint !== undefined) {
        handle.uniforms.uHairShadowTint.value.set(patch.softToon.shadowTint);
      } else if (patch.softToon.lightingMood !== undefined) {
        handle.uniforms.uHairShadowTint.value.set(preset.shadowTint);
      }
      if (patch.softToon.rimColor !== undefined) {
        handle.uniforms.uHairRimColor.value.set(patch.softToon.rimColor);
      } else if (patch.softToon.lightingMood !== undefined) {
        handle.uniforms.uHairRimColor.value.set(preset.rimColor);
      }
      if (patch.softToon.rimStrength !== undefined) {
        handle.uniforms.uHairRimStrength.value = clampRange(
          patch.softToon.rimStrength,
          0,
          1.5,
          handle.uniforms.uHairRimStrength.value,
        );
      } else if (patch.softToon.lightingMood !== undefined) {
        handle.uniforms.uHairRimStrength.value = preset.rimStrength * HAIR_ST_RIM_SCALE;
      }
    }
  }
  if (patch.outlineExcluded !== undefined) {
    handle.outlineExcluded = patch.outlineExcluded;
  }

  const ud = material.userData as {
    solavisHair?: { alphaMode?: SolavisHairAlphaMode };
    solavisOutlineExclude?: boolean;
  };
  if (patch.alphaMode !== undefined || patch.side !== undefined) {
    const nextMode = patch.alphaMode ?? handle.alphaMode;
    const nextSide = patch.side !== undefined ? patch.side : handle.customSide;
    const recompile = applyAlphaMode(material, nextMode, nextSide);
    handle.alphaMode = nextMode;
    if (ud.solavisHair) ud.solavisHair.alphaMode = nextMode;
    if (patch.side !== undefined) handle.customSide = patch.side;
    if (recompile) material.needsUpdate = true;
  }
  ud.solavisOutlineExclude =
    handle.outlineExcluded ?? (handle.alphaMode === 'alpha-hash' || Boolean(material.alphaMap));
  return true;
}

function computeRootLocalYBounds(root: THREE.Object3D): { minY: number; spanY: number } {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
    box.copy(obj.geometry.boundingBox).applyMatrix4(relMatrix);
    if (box.min.y < minY) minY = box.min.y;
    if (box.max.y > maxY) maxY = box.max.y;
  });
  if (!Number.isFinite(minY) || !Number.isFinite(maxY) || maxY - minY < 0.02) {
    return { minY: 0, spanY: 0.45 };
  }
  return { minY, spanY: maxY - minY };
}

/**
 * Upgrade meshes under `root` to `createSolavisHairMaterial`, deduplicating shared
 * source materials and preserving PBR properties by reference (`ownsTextures: false`).
 * Callers retain ownership of disposing any replaced original materials.
 */
export function upgradeObject3DHairMaterials(
  root: THREE.Object3D,
  params: Omit<SolavisHairMaterialParams, 'sourceMaps'>,
): THREE.MeshStandardMaterial[] {
  const bounds = computeRootLocalYBounds(root);
  const created: THREE.MeshStandardMaterial[] = [];
  const upgradedMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isArray = Array.isArray(obj.material);
    const materials = isArray ? (obj.material as THREE.Material[]) : [obj.material];
    let replacedAny = false;
    const nextMaterials = materials.map((mat) => {
      if (mat instanceof THREE.MeshStandardMaterial && getSolavisHairMaterialHandle(mat)) {
        updateSolavisHairMaterial(mat, params);
        return mat;
      }
      if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshPhysicalMaterial)) {
        return mat;
      }
      const existing = upgradedMap.get(mat);
      if (existing) {
        replacedAny = true;
        return existing;
      }
      const hairMat = createSolavisHairMaterial({
        ...params,
        rootMinY: params.rootMinY ?? bounds.minY,
        rootSpanY: params.rootSpanY ?? bounds.spanY,
        baseColor: params.baseColor ?? mat.color,
        roughness: params.roughness ?? mat.roughness,
        metalness: params.metalness ?? mat.metalness,
        sourceMaps: {
          map: mat.map,
          normalMap: mat.normalMap,
          roughnessMap: mat.roughnessMap,
          metalnessMap: mat.metalnessMap,
          aoMap: mat.aoMap,
          alphaMap: mat.alphaMap,
        },
      });
      if (mat.name) hairMat.name = mat.name;
      hairMat.emissive.copy(mat.emissive);
      hairMat.emissiveMap = mat.emissiveMap;
      hairMat.emissiveIntensity = mat.emissiveIntensity;
      hairMat.aoMapIntensity = mat.aoMapIntensity;
      hairMat.envMapIntensity = mat.envMapIntensity;
      hairMat.normalScale.copy(mat.normalScale);
      hairMat.bumpMap = mat.bumpMap;
      hairMat.bumpScale = mat.bumpScale;
      hairMat.vertexColors = mat.vertexColors;
      hairMat.fog = mat.fog;
      hairMat.toneMapped = mat.toneMapped;
      const hairUd = hairMat.userData as { solavisOutlineExclude?: boolean };
      hairUd.solavisOutlineExclude =
        params.outlineExcluded ?? (hairMat.alphaHash || Boolean(mat.alphaMap));
      upgradedMap.set(mat, hairMat);
      created.push(hairMat);
      replacedAny = true;
      return hairMat;
    });
    if (replacedAny) {
      obj.material = isArray ? nextMaterials : nextMaterials[0];
    }
  });
  return created;
}

/**
 * Dispose a Solavis hair material without touching borrowed source PBR textures.
 * No-ops for non-hair materials and is safe to call repeatedly.
 */
export function disposeSolavisHairMaterial(material: THREE.Material | null | undefined): void {
  if (!material) return;
  const handle = getSolavisHairMaterialHandle(material);
  if (!handle) return;
  const ud = material.userData as {
    solavisHair?: unknown;
    solavisHairDisposed?: boolean;
  };
  if (ud.solavisHairDisposed) return;
  ud.solavisHairDisposed = true;
  HAIR_HANDLES.delete(material);
  material.dispose();
}
