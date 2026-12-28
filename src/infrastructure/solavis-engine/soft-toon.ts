/**
 * soft-toon — `palworld-overwatch-soft-real` Soft-Toon shading helper (`SOLAVIS-06`).
 * Location: src/infrastructure/solavis-engine/soft-toon.ts
 *
 * Calibrated to `assets/species-3d/human/golden/human-{female,male}-style-ref.png`:
 * - Soft 2-stage wrapped terminator with linear-calibrated warm shadow tinting.
 * - Controlled soft specular sheen on shoulders, cheeks, collarbones, and thighs.
 * - Subtle mood-scalable Fresnel rim light (`daylight`, `tavern`, `cyberpunk_neon`).
 * - `lightDirection` is evaluated in **view space** (camera-relative).
 * - Chains cleanly onto existing `onBeforeCompile` / `customProgramCacheKey` hooks
 *   without causing `WebGLPrograms` cache collisions.
 * - Live `soft-toon` <-> `pbr` toggle via `uSoftToonWeight` without material/texture leaks.
 * - Skips `solavisHair` materials so hair shading is never double-graded.
 * - Overrides `.clone()` so cloned materials get fresh uniforms and hook state.
 * - Guards every GLSL `normalize` and `pow` against `NaN` in `HalfFloatType` bloom.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';

export type SolavisSoftToonMode = 'soft-toon' | 'pbr';

export type SolavisSoftToonLightingMood = 'daylight' | 'tavern' | 'cyberpunk_neon';

export type SolavisSoftToonSurfaceKind = 'skin' | 'garment' | 'hair' | 'metal';

export interface SolavisSoftToonMoodPreset {
  /** sRGB hex color (converted to linear by Three.js ColorManagement). */
  readonly shadowTint: string;
  readonly shadowStrength: number;
  /** View-space light direction vector. */
  readonly lightDirection: readonly [number, number, number];
  readonly rimColor: string;
  readonly rimStrength: number;
  readonly rimPower: number;
}

export interface SolavisSoftToonSurfaceDefaults {
  readonly terminatorShift: number;
  readonly terminatorSoftness: number;
  readonly shadowStrengthScale: number;
  readonly specColor: string;
  readonly specStrength: number;
  readonly specPower: number;
  readonly rimStrengthScale: number;
}

export interface SolavisSoftToonOptions {
  readonly mode?: SolavisSoftToonMode;
  readonly lightingMood?: SolavisSoftToonLightingMood;
  readonly surfaceKind?: SolavisSoftToonSurfaceKind;
  readonly shadowTint?: THREE.ColorRepresentation;
  readonly shadowStrength?: number;
  readonly terminatorShift?: number;
  readonly terminatorSoftness?: number;
  readonly specColor?: THREE.ColorRepresentation;
  readonly specStrength?: number;
  readonly specPower?: number;
  readonly rimColor?: THREE.ColorRepresentation;
  readonly rimStrength?: number;
  readonly rimPower?: number;
  /** View-space light direction vector. */
  readonly lightDirection?: readonly [number, number, number];
  readonly excludePattern?: RegExp;
}

export type SolavisSoftToonUpdatePatch = Omit<SolavisSoftToonOptions, 'surfaceKind'>;

export interface SolavisSoftToonUniforms {
  readonly uSoftToonWeight: { value: number };
  readonly uSoftToonShadowTint: { value: THREE.Color };
  readonly uSoftToonShadowStrength: { value: number };
  readonly uSoftToonTerminatorShift: { value: number };
  readonly uSoftToonTerminatorSoftness: { value: number };
  readonly uSoftToonSpecColor: { value: THREE.Color };
  readonly uSoftToonSpecStrength: { value: number };
  readonly uSoftToonSpecPower: { value: number };
  readonly uSoftToonRimColor: { value: THREE.Color };
  readonly uSoftToonRimStrength: { value: number };
  readonly uSoftToonRimPower: { value: number };
  readonly uSoftToonLightDir: { value: THREE.Vector3 };
}

export interface SolavisSoftToonHandle {
  readonly kind: 'solavis-soft-toon-v1';
  readonly ownsTextures: false;
  readonly surfaceKind: SolavisSoftToonSurfaceKind;
  mode: SolavisSoftToonMode;
  lightingMood: SolavisSoftToonLightingMood;
  readonly uniforms: SolavisSoftToonUniforms;
  readonly wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly wrappedCacheKey: THREE.Material['customProgramCacheKey'];
  readonly prevOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly prevCacheKey: THREE.Material['customProgramCacheKey'];
  readonly prevClone: THREE.Material['clone'];
  readonly hadOwnUserDataMarker: boolean;
}

export const SOLAVIS_SOFT_TOON_CACHE_KEY = 'solavis-soft-toon-v1';

// Recalibrated for Three.js ColorManagement linear space (`#D89C82` -> linear ~0.68/0.33/0.22).
export const SOLAVIS_SOFT_TOON_MOOD_PRESETS: Readonly<
  Record<SolavisSoftToonLightingMood, SolavisSoftToonMoodPreset>
> = {
  daylight: {
    shadowTint: '#D89C82',
    shadowStrength: 0.42,
    lightDirection: [0.38, 0.72, 0.58],
    rimColor: '#C9E6F5',
    rimStrength: 0.24,
    rimPower: 3.1,
  },
  tavern: {
    shadowTint: '#BA7C5D',
    shadowStrength: 0.48,
    lightDirection: [0.46, 0.62, 0.64],
    rimColor: '#F59E0B',
    rimStrength: 0.34,
    rimPower: 2.8,
  },
  cyberpunk_neon: {
    shadowTint: '#7E6BA8',
    shadowStrength: 0.46,
    lightDirection: [-0.42, 0.58, 0.7],
    rimColor: '#22D3EE',
    rimStrength: 0.44,
    rimPower: 2.6,
  },
};

export const SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS: Readonly<
  Record<SolavisSoftToonSurfaceKind, SolavisSoftToonSurfaceDefaults>
> = {
  skin: {
    terminatorShift: 0.08,
    terminatorSoftness: 0.28,
    shadowStrengthScale: 1.0,
    specColor: '#FFF4EA',
    specStrength: 0.22,
    specPower: 24,
    rimStrengthScale: 1.0,
  },
  garment: {
    terminatorShift: 0.04,
    terminatorSoftness: 0.32,
    shadowStrengthScale: 0.85,
    specColor: '#E5E7EB',
    specStrength: 0.06,
    specPower: 14,
    rimStrengthScale: 0.75,
  },
  hair: {
    terminatorShift: 0.06,
    terminatorSoftness: 0.26,
    shadowStrengthScale: 0.9,
    specColor: '#F5DFC8',
    specStrength: 0.14,
    specPower: 20,
    rimStrengthScale: 0.9,
  },
  metal: {
    terminatorShift: 0.02,
    terminatorSoftness: 0.2,
    shadowStrengthScale: 0.45,
    specColor: '#FFFFFF',
    specStrength: 0.32,
    specPower: 48,
    rimStrengthScale: 1.1,
  },
};

// Token-bounded so eyelids, eyebrows, eyewear, and eyepads are NOT falsely excluded.
const DEFAULT_EXCLUDE_RE =
  /(?:^|[^a-z])(?:eye|eyes|lefteye|righteye|eyeball|cornea|sclera|iris|pupil|eyelash|eyelashes|lash|lashes|tearline|gizmo|helper|debug|collider|hitbox)(?:$|[^a-z])/i;

const SOFT_TOON_HANDLES = new WeakMap<THREE.Material, SolavisSoftToonHandle>();
const DEFAULT_ON_BEFORE_COMPILE = THREE.Material.prototype.onBeforeCompile;
const DEFAULT_CACHE_KEY = THREE.Material.prototype.customProgramCacheKey;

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

function testPatternSafe(pattern: RegExp, value: string): boolean {
  if (pattern.global || pattern.sticky) pattern.lastIndex = 0;
  return pattern.test(value);
}

function isStandardOrPhysicalMaterial(
  mat: THREE.Material,
): mat is THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}

function isExcludedMaterial(
  mat: THREE.Material,
  meshName: string,
  excludePattern?: RegExp,
): boolean {
  if (mat.transparent || mat.opacity < 0.99) return true;
  const ud = mat.userData as { solavisOutline?: boolean; solavisHair?: unknown } | undefined;
  if (ud?.solavisOutline === true || ud?.solavisHair !== undefined) return true;
  const combined = `${meshName} ${mat.name}`;
  if (DEFAULT_EXCLUDE_RE.test(combined)) return true;
  if (excludePattern && testPatternSafe(excludePattern, combined)) return true;
  return false;
}

function buildUniformValues(
  options: SolavisSoftToonOptions,
): {
  mode: SolavisSoftToonMode;
  lightingMood: SolavisSoftToonLightingMood;
  surfaceKind: SolavisSoftToonSurfaceKind;
  uniforms: SolavisSoftToonUniforms;
} {
  const mode: SolavisSoftToonMode = options.mode ?? 'soft-toon';
  const lightingMood: SolavisSoftToonLightingMood = options.lightingMood ?? 'daylight';
  const surfaceKind: SolavisSoftToonSurfaceKind = options.surfaceKind ?? 'skin';
  const mood = SOLAVIS_SOFT_TOON_MOOD_PRESETS[lightingMood];
  const surface = SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS[surfaceKind];

  const lightDir = new THREE.Vector3();
  setNormalizedVec3(lightDir, options.lightDirection ?? mood.lightDirection, mood.lightDirection);

  const uniforms: SolavisSoftToonUniforms = {
    uSoftToonWeight: { value: mode === 'soft-toon' ? 1 : 0 },
    uSoftToonShadowTint: { value: new THREE.Color(options.shadowTint ?? mood.shadowTint) },
    uSoftToonShadowStrength: {
      value: clampRange(
        options.shadowStrength ?? mood.shadowStrength * surface.shadowStrengthScale,
        0,
        1,
        mood.shadowStrength * surface.shadowStrengthScale,
      ),
    },
    uSoftToonTerminatorShift: {
      value: clampRange(options.terminatorShift ?? surface.terminatorShift, -0.5, 0.5, surface.terminatorShift),
    },
    uSoftToonTerminatorSoftness: {
      value: clampRange(options.terminatorSoftness ?? surface.terminatorSoftness, 0.04, 0.65, surface.terminatorSoftness),
    },
    uSoftToonSpecColor: { value: new THREE.Color(options.specColor ?? surface.specColor) },
    uSoftToonSpecStrength: {
      value: clampRange(options.specStrength ?? surface.specStrength, 0, 1.5, surface.specStrength),
    },
    uSoftToonSpecPower: {
      value: clampRange(options.specPower ?? surface.specPower, 4, 128, surface.specPower),
    },
    uSoftToonRimColor: { value: new THREE.Color(options.rimColor ?? mood.rimColor) },
    uSoftToonRimStrength: {
      value: clampRange(
        options.rimStrength ?? mood.rimStrength * surface.rimStrengthScale,
        0,
        1.5,
        mood.rimStrength * surface.rimStrengthScale,
      ),
    },
    uSoftToonRimPower: {
      value: clampRange(options.rimPower ?? mood.rimPower, 1, 8, mood.rimPower),
    },
    uSoftToonLightDir: { value: lightDir },
  };
  return { mode, lightingMood, surfaceKind, uniforms };
}

function attachShaderHook(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  uniforms: SolavisSoftToonUniforms,
  prevOnBeforeCompile: THREE.Material['onBeforeCompile'],
  prevCacheKey: THREE.Material['customProgramCacheKey'],
): {
  wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'];
  wrappedCacheKey: THREE.Material['customProgramCacheKey'];
} {
  // Prevent Three.js WebGLPrograms cache collision when prevCacheKey is the default
  // `Material.prototype.customProgramCacheKey` (which calls `this.onBeforeCompile.toString()`).
  const hasDefaultCacheKey = prevCacheKey === DEFAULT_CACHE_KEY;
  const hasCustomPrevHook =
    typeof prevOnBeforeCompile === 'function' && prevOnBeforeCompile !== DEFAULT_ON_BEFORE_COMPILE;
  const staticPrevHookKey = hasDefaultCacheKey
    ? hasCustomPrevHook
      ? prevOnBeforeCompile.toString()
      : ''
    : '';

  const wrappedCacheKey: THREE.Material['customProgramCacheKey'] = function cacheKey(
    this: THREE.Material,
  ): string {
    const prevKey = hasDefaultCacheKey
      ? staticPrevHookKey
      : typeof prevCacheKey === 'function'
        ? prevCacheKey.call(this)
        : '';
    return prevKey ? `${prevKey}|${SOLAVIS_SOFT_TOON_CACHE_KEY}` : SOLAVIS_SOFT_TOON_CACHE_KEY;
  };

  const wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'] = function compile(
    this: THREE.Material,
    shader,
    renderer,
  ): void {
    if (hasCustomPrevHook) {
      prevOnBeforeCompile.call(this, shader, renderer);
    }
    shader.uniforms.uSoftToonWeight = uniforms.uSoftToonWeight;
    shader.uniforms.uSoftToonShadowTint = uniforms.uSoftToonShadowTint;
    shader.uniforms.uSoftToonShadowStrength = uniforms.uSoftToonShadowStrength;
    shader.uniforms.uSoftToonTerminatorShift = uniforms.uSoftToonTerminatorShift;
    shader.uniforms.uSoftToonTerminatorSoftness = uniforms.uSoftToonTerminatorSoftness;
    shader.uniforms.uSoftToonSpecColor = uniforms.uSoftToonSpecColor;
    shader.uniforms.uSoftToonSpecStrength = uniforms.uSoftToonSpecStrength;
    shader.uniforms.uSoftToonSpecPower = uniforms.uSoftToonSpecPower;
    shader.uniforms.uSoftToonRimColor = uniforms.uSoftToonRimColor;
    shader.uniforms.uSoftToonRimStrength = uniforms.uSoftToonRimStrength;
    shader.uniforms.uSoftToonRimPower = uniforms.uSoftToonRimPower;
    shader.uniforms.uSoftToonLightDir = uniforms.uSoftToonLightDir;

    if (!shader.fragmentShader.includes('#include <opaque_fragment>')) {
      return;
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSoftToonWeight;
uniform vec3 uSoftToonShadowTint;
uniform float uSoftToonShadowStrength;
uniform float uSoftToonTerminatorShift;
uniform float uSoftToonTerminatorSoftness;
uniform vec3 uSoftToonSpecColor;
uniform float uSoftToonSpecStrength;
uniform float uSoftToonSpecPower;
uniform vec3 uSoftToonRimColor;
uniform float uSoftToonRimStrength;
uniform float uSoftToonRimPower;
uniform vec3 uSoftToonLightDir;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uSoftToonWeight > 0.001) {
  float stNLen = length(normal);
  vec3 stN = stNLen > 0.0001 ? normal / stNLen : vec3(0.0, 0.0, 1.0);
  float stVLen = length(vViewPosition);
  vec3 stV = stVLen > 0.0001 ? vViewPosition / stVLen : vec3(0.0, 0.0, 1.0);
  float stLLen = length(uSoftToonLightDir);
  vec3 stL = stLLen > 0.0001 ? uSoftToonLightDir / stLLen : normalize(vec3(0.38, 0.72, 0.58));
  float stNdotL = dot(stN, stL);
  float stSoft = max(0.04, uSoftToonTerminatorSoftness);
  float stBand = smoothstep(uSoftToonTerminatorShift - stSoft, uSoftToonTerminatorShift + stSoft, stNdotL);
  // Attenuate shadow lift on metallic surfaces and pitch-dark scenes (no self-glow).
  float stSceneLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  float stLitGate = smoothstep(0.005, 0.14, stSceneLum);
  float stNonMetal = 1.0 - clamp(metalnessFactor, 0.0, 1.0) * 0.75;
  vec3 stShadowColor = diffuseColor.rgb * uSoftToonShadowTint;
  vec3 stToonBase = mix(stShadowColor, diffuseColor.rgb, stBand);
  float stShadowMix = clamp(uSoftToonShadowStrength, 0.0, 1.0) * stNonMetal * stLitGate * (1.0 - stBand * 0.55);
  vec3 stGraded = mix(outgoingLight, stToonBase, stShadowMix);
  vec3 stRawH = stL + stV;
  float stHLen = length(stRawH);
  vec3 stH = stHLen > 0.0001 ? stRawH / stHLen : stV;
  float stNdotH = clamp(dot(stN, stH), 0.0001, 1.0);
  float stSpec = pow(stNdotH, max(4.0, uSoftToonSpecPower)) * smoothstep(-0.1, 0.35, stNdotL) * stLitGate;
  float stNdotV = clamp(dot(stN, stV), 0.0, 1.0);
  float stRim = pow(max(1.0 - stNdotV, 0.0001), max(1.0, uSoftToonRimPower)) * smoothstep(-0.2, 0.55, stNdotL + 0.35) * stLitGate;
  vec3 stResult = stGraded + uSoftToonSpecColor * stSpec * max(0.0, uSoftToonSpecStrength) + uSoftToonRimColor * stRim * max(0.0, uSoftToonRimStrength);
  outgoingLight = mix(outgoingLight, stResult, clamp(uSoftToonWeight, 0.0, 1.0));
}
#include <opaque_fragment>`,
      );
  };

  material.customProgramCacheKey = wrappedCacheKey;
  material.onBeforeCompile = wrappedOnBeforeCompile;
  return { wrappedOnBeforeCompile, wrappedCacheKey };
}

export function getSolavisSoftToonHandle(
  material: THREE.Material | null | undefined,
): SolavisSoftToonHandle | null {
  if (!material) return null;
  return SOFT_TOON_HANDLES.get(material) ?? null;
}

function snapshotHandleOptions(handle: SolavisSoftToonHandle): SolavisSoftToonOptions {
  return {
    mode: handle.mode,
    lightingMood: handle.lightingMood,
    surfaceKind: handle.surfaceKind,
    shadowTint: handle.uniforms.uSoftToonShadowTint.value.clone(),
    shadowStrength: handle.uniforms.uSoftToonShadowStrength.value,
    terminatorShift: handle.uniforms.uSoftToonTerminatorShift.value,
    terminatorSoftness: handle.uniforms.uSoftToonTerminatorSoftness.value,
    specColor: handle.uniforms.uSoftToonSpecColor.value.clone(),
    specStrength: handle.uniforms.uSoftToonSpecStrength.value,
    specPower: handle.uniforms.uSoftToonSpecPower.value,
    rimColor: handle.uniforms.uSoftToonRimColor.value.clone(),
    rimStrength: handle.uniforms.uSoftToonRimStrength.value,
    rimPower: handle.uniforms.uSoftToonRimPower.value,
    lightDirection: [
      handle.uniforms.uSoftToonLightDir.value.x,
      handle.uniforms.uSoftToonLightDir.value.y,
      handle.uniforms.uSoftToonLightDir.value.z,
    ],
  };
}

function applyToSingleMaterial(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  options: SolavisSoftToonOptions,
): boolean {
  const existing = SOFT_TOON_HANDLES.get(mat);
  if (existing) {
    return updateSingleMaterial(existing, options);
  }
  const { mode, lightingMood, surfaceKind, uniforms } = buildUniformValues(options);
  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const prevClone = mat.clone;
  const ud = mat.userData as { solavisSoftToon?: { kind: string; ownsTextures: false } };
  const hadOwnUserDataMarker = ud.solavisSoftToon !== undefined;

  const { wrappedOnBeforeCompile, wrappedCacheKey } = attachShaderHook(
    mat,
    uniforms,
    prevOnBeforeCompile,
    prevCacheKey,
  );

  const handle: SolavisSoftToonHandle = {
    kind: SOLAVIS_SOFT_TOON_CACHE_KEY,
    ownsTextures: false,
    surfaceKind,
    mode,
    lightingMood,
    uniforms,
    wrappedOnBeforeCompile,
    wrappedCacheKey,
    prevOnBeforeCompile,
    prevCacheKey,
    prevClone,
    hadOwnUserDataMarker,
  };
  SOFT_TOON_HANDLES.set(mat, handle);
  ud.solavisSoftToon = { kind: SOLAVIS_SOFT_TOON_CACHE_KEY, ownsTextures: false };

  mat.clone = function cloneWithSoftToon(this: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial) {
    const cloned = prevClone.call(this);
    if (isStandardOrPhysicalMaterial(cloned)) {
      cloned.onBeforeCompile = prevOnBeforeCompile;
      cloned.customProgramCacheKey = prevCacheKey;
      delete (cloned.userData as { solavisSoftToon?: unknown }).solavisSoftToon;
      applyToSingleMaterial(cloned, snapshotHandleOptions(handle));
    }
    return cloned;
  };

  mat.needsUpdate = true;
  return true;
}

function updateSingleMaterial(
  handle: SolavisSoftToonHandle,
  patch: SolavisSoftToonUpdatePatch,
): boolean {
  if (patch.mode !== undefined) {
    handle.mode = patch.mode;
    handle.uniforms.uSoftToonWeight.value = patch.mode === 'soft-toon' ? 1 : 0;
  }
  if (patch.lightingMood !== undefined) {
    const mood = SOLAVIS_SOFT_TOON_MOOD_PRESETS[patch.lightingMood];
    const surface = SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS[handle.surfaceKind];
    handle.lightingMood = patch.lightingMood;
    if (patch.shadowTint === undefined) handle.uniforms.uSoftToonShadowTint.value.set(mood.shadowTint);
    if (patch.shadowStrength === undefined) {
      handle.uniforms.uSoftToonShadowStrength.value = mood.shadowStrength * surface.shadowStrengthScale;
    }
    if (patch.rimColor === undefined) handle.uniforms.uSoftToonRimColor.value.set(mood.rimColor);
    if (patch.rimStrength === undefined) {
      handle.uniforms.uSoftToonRimStrength.value = mood.rimStrength * surface.rimStrengthScale;
    }
    if (patch.rimPower === undefined) handle.uniforms.uSoftToonRimPower.value = mood.rimPower;
    if (patch.lightDirection === undefined) {
      setNormalizedVec3(handle.uniforms.uSoftToonLightDir.value, mood.lightDirection, mood.lightDirection);
    }
  }
  if (patch.shadowTint !== undefined) handle.uniforms.uSoftToonShadowTint.value.set(patch.shadowTint);
  if (patch.shadowStrength !== undefined) {
    handle.uniforms.uSoftToonShadowStrength.value = clampRange(
      patch.shadowStrength,
      0,
      1,
      handle.uniforms.uSoftToonShadowStrength.value,
    );
  }
  if (patch.terminatorShift !== undefined) {
    handle.uniforms.uSoftToonTerminatorShift.value = clampRange(
      patch.terminatorShift,
      -0.5,
      0.5,
      handle.uniforms.uSoftToonTerminatorShift.value,
    );
  }
  if (patch.terminatorSoftness !== undefined) {
    handle.uniforms.uSoftToonTerminatorSoftness.value = clampRange(
      patch.terminatorSoftness,
      0.04,
      0.65,
      handle.uniforms.uSoftToonTerminatorSoftness.value,
    );
  }
  if (patch.specColor !== undefined) handle.uniforms.uSoftToonSpecColor.value.set(patch.specColor);
  if (patch.specStrength !== undefined) {
    handle.uniforms.uSoftToonSpecStrength.value = clampRange(
      patch.specStrength,
      0,
      1.5,
      handle.uniforms.uSoftToonSpecStrength.value,
    );
  }
  if (patch.specPower !== undefined) {
    handle.uniforms.uSoftToonSpecPower.value = clampRange(
      patch.specPower,
      4,
      128,
      handle.uniforms.uSoftToonSpecPower.value,
    );
  }
  if (patch.rimColor !== undefined) handle.uniforms.uSoftToonRimColor.value.set(patch.rimColor);
  if (patch.rimStrength !== undefined) {
    handle.uniforms.uSoftToonRimStrength.value = clampRange(
      patch.rimStrength,
      0,
      1.5,
      handle.uniforms.uSoftToonRimStrength.value,
    );
  }
  if (patch.rimPower !== undefined) {
    handle.uniforms.uSoftToonRimPower.value = clampRange(
      patch.rimPower,
      1,
      8,
      handle.uniforms.uSoftToonRimPower.value,
    );
  }
  if (patch.lightDirection !== undefined) {
    const mood = SOLAVIS_SOFT_TOON_MOOD_PRESETS[handle.lightingMood];
    setNormalizedVec3(handle.uniforms.uSoftToonLightDir.value, patch.lightDirection, mood.lightDirection);
  }
  return true;
}

function collectTargetMaterials(
  target: THREE.Object3D | THREE.Material,
  excludePattern?: RegExp,
): Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> {
  const included = new Set<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();
  if (target instanceof THREE.Material) {
    if (isStandardOrPhysicalMaterial(target) && !isExcludedMaterial(target, '', excludePattern)) {
      included.add(target);
    }
    return Array.from(included);
  }
  target.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat || !isStandardOrPhysicalMaterial(mat) || included.has(mat)) continue;
      if (!isExcludedMaterial(mat, obj.name, excludePattern)) {
        included.add(mat);
      }
    }
  });
  return Array.from(included);
}

/**
 * Apply Soft-Toon (`palworld-overwatch-soft-real`) shading to a material or `Object3D` tree.
 * Deduplicates shared materials, skips `solavisHair`, and preserves all PBR maps intact.
 */
export function applySolavisSoftToonShading(
  target: THREE.Object3D | THREE.Material,
  options: SolavisSoftToonOptions = {},
): Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> {
  const materials = collectTargetMaterials(target, options.excludePattern);
  const touched: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [];
  for (let i = 0; i < materials.length; i += 1) {
    if (applyToSingleMaterial(materials[i], options)) {
      touched.push(materials[i]);
    }
  }
  return touched;
}

/**
 * Live-update Soft-Toon parameters or toggle between `'soft-toon'` and `'pbr'` with zero
 * shader recompilation and zero texture/material allocations.
 * Note: `surfaceKind` is attach-time only (omitted from update patch).
 */
export function updateSolavisSoftToonShading(
  target: THREE.Object3D | THREE.Material,
  patch: SolavisSoftToonUpdatePatch,
): number {
  const materials = collectTargetMaterials(target, patch.excludePattern);
  let updated = 0;
  for (let i = 0; i < materials.length; i += 1) {
    const handle = SOFT_TOON_HANDLES.get(materials[i]);
    if (handle && updateSingleMaterial(handle, patch)) {
      updated += 1;
    }
  }
  return updated;
}

/**
 * Restore original `onBeforeCompile`, `customProgramCacheKey`, and `clone` callbacks on
 * Soft-Toon-patched materials under `target`. If another hook wrapped on top of Soft-Toon,
 * zeroes `uSoftToonWeight` instead of clobbering the outer hook.
 */
export function disposeSolavisSoftToonShading(target: THREE.Object3D | THREE.Material): number {
  const seen = new Set<THREE.Material>();
  let restored = 0;

  const restoreOne = (mat: THREE.Material): void => {
    if (seen.has(mat)) return;
    seen.add(mat);
    const handle = SOFT_TOON_HANDLES.get(mat);
    if (!handle) return;
    const stillTopmost =
      mat.onBeforeCompile === handle.wrappedOnBeforeCompile &&
      mat.customProgramCacheKey === handle.wrappedCacheKey;
    if (stillTopmost) {
      mat.onBeforeCompile = handle.prevOnBeforeCompile;
      mat.customProgramCacheKey = handle.prevCacheKey;
      mat.clone = handle.prevClone;
      mat.needsUpdate = true;
    } else {
      handle.mode = 'pbr';
      handle.uniforms.uSoftToonWeight.value = 0;
    }
    if (!handle.hadOwnUserDataMarker) {
      delete (mat.userData as { solavisSoftToon?: unknown }).solavisSoftToon;
    }
    SOFT_TOON_HANDLES.delete(mat);
    restored += 1;
  };

  if (target instanceof THREE.Material) {
    restoreOne(target);
    return restored;
  }
  target.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      if (mats[i]) restoreOne(mats[i]);
    }
  });
  return restored;
}
