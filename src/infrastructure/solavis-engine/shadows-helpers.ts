/**
 * shadows-helpers — Pure shadow preset, texel-snapped frustum & Three.js CSM chunk patch helpers (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/shadows-helpers.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type { SolavisQualityTier } from './quality';

export interface SolavisSoftShadowPreset {
  readonly cascades: number;
  readonly mapSize: number;
  readonly radius: number;
  readonly bias: number;
  readonly normalBias: number;
  readonly fade: boolean;
  readonly maxFar: number;
}

export const SOLAVIS_SHADOW_PRESETS: Readonly<Record<SolavisQualityTier, SolavisSoftShadowPreset>> = {
  high: { cascades: 3, mapSize: 2048, radius: 3.0, bias: -0.00025, normalBias: 0.025, fade: true, maxFar: 260 },
  balanced: { cascades: 2, mapSize: 1024, radius: 2.5, bias: -0.00035, normalBias: 0.03, fade: true, maxFar: 180 },
  lite: { cascades: 1, mapSize: 1024, radius: 1.5, bias: -0.0005, normalBias: 0.035, fade: false, maxFar: 120 },
};

export function clampShadowFinite(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function safeShadowMapSize(raw: number | undefined, fallback: number): number {
  return Math.max(128, Math.round(clampShadowFinite(raw, 128, 4096, fallback)));
}

export function isValidShadowVec3(v: THREE.Vector3): boolean {
  const lenSq = v.lengthSq();
  return Number.isFinite(lenSq) && lenSq > 1e-8;
}

export function tiltAwayFromZenith(dir: THREE.Vector3): void {
  // Upstream Three.js CSM.update() hardcodes up = (0, 1, 0), so exact ±Y degenerates.
  if (Math.abs(dir.y) > 0.96) {
    dir.x = dir.x === 0 && dir.z === 0 ? 0.28 : dir.x * 2;
    dir.normalize();
  }
}

/**
 * Splice ONLY the `NUM_DIR_LIGHTS` block from `CSMShader` into live `three@0.186.1`
 * `lights_fragment_begin`, preserving `STANDARD` DFG/multiscattering, `USE_IRIDESCENCE`,
 * `NUM_SUN_LIGHTS`, `USE_LIGHT_PROBES_GRID`, and point-shadow guards.
 */
export function buildPatchedCsmLightsFragmentBegin(liveChunk: string, csmChunk: string): string {
  const liveDirStart = liveChunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 )');
  const liveNextStart = liveChunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS', liveDirStart);
  const csmDirStart = csmChunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 )');
  const csmNextStart = csmChunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS', csmDirStart);
  if (liveDirStart < 0 || liveNextStart < 0 || csmDirStart < 0 || csmNextStart < 0) {
    return csmChunk;
  }
  const csmDirBlock = csmChunk
    .slice(csmDirStart, csmNextStart)
    .replaceAll('dist / margin', 'dist / max( margin, 0.0001 )');
  return liveChunk.slice(0, liveDirStart) + csmDirBlock + liveChunk.slice(liveNextStart);
}

/**
 * Apply soft shadow parameters cleanly to a `THREE.DirectionalLight`.
 * Disposes any existing `shadow.map` only when `mapSize` actually changes.
 */
export function applySolavisSoftShadowPreset(
  light: THREE.DirectionalLight,
  preset: Partial<SolavisSoftShadowPreset>,
): void {
  const shadow = light.shadow;
  if (!shadow) return;
  if (typeof preset.radius === 'number' && Number.isFinite(preset.radius)) {
    shadow.radius = Math.max(0, Math.min(10, preset.radius));
  }
  if (typeof preset.bias === 'number' && Number.isFinite(preset.bias)) {
    shadow.bias = Math.max(-0.02, Math.min(0.02, preset.bias));
  }
  if (typeof preset.normalBias === 'number' && Number.isFinite(preset.normalBias)) {
    shadow.normalBias = Math.max(0, Math.min(1, preset.normalBias));
  }
  if (typeof preset.mapSize === 'number' && Number.isFinite(preset.mapSize)) {
    const size = safeShadowMapSize(preset.mapSize, shadow.mapSize.width || 1024);
    if (shadow.mapSize.width !== size || shadow.mapSize.height !== size) {
      shadow.mapSize.set(size, size);
      shadow.map?.dispose();
      shadow.map = null;
    }
  }
}

const _followOrigin = new THREE.Vector3(0, 0, 0);
const _followUp = new THREE.Vector3(0, 1, 0);
const _followAltUp = new THREE.Vector3(0, 0, 1);
const _followDir = new THREE.Vector3();
const _followLightMat = new THREE.Matrix4();
const _followLightMatInv = new THREE.Matrix4();
const _followCenterLight = new THREE.Vector3();
const _followSnappedWorld = new THREE.Vector3();

/**
 * Snap a directional light's orthographic shadow frustum to the exact shadow-map
 * texel grid around `target` to eliminate shadow edge shimmer during camera pans.
 */
export function updateSolavisFollowShadowFrustum(
  light: THREE.DirectionalLight,
  target: THREE.Vector3,
  lightDirection: THREE.Vector3,
  frustumHalfExtent: number,
  options: { readonly distance?: number; readonly near?: number; readonly far?: number } = {},
): void {
  const half = Math.max(1, Number.isFinite(frustumHalfExtent) ? frustumHalfExtent : 60);
  const mapRes = Math.max(128, light.shadow.mapSize.width || 1024);
  const texelSize = (half * 2) / mapRes;

  _followDir.copy(lightDirection);
  if (!isValidShadowVec3(_followDir)) _followDir.set(0.5, -0.8, 0.35);
  _followDir.normalize();

  const up = Math.abs(_followDir.y) > 0.96 ? _followAltUp : _followUp;
  _followLightMat.lookAt(_followOrigin, _followDir, up);
  _followLightMatInv.copy(_followLightMat).invert();

  _followCenterLight.copy(target).applyMatrix4(_followLightMatInv);
  _followCenterLight.x = Math.floor(_followCenterLight.x / texelSize) * texelSize;
  _followCenterLight.y = Math.floor(_followCenterLight.y / texelSize) * texelSize;
  _followCenterLight.z = Math.floor(_followCenterLight.z / texelSize) * texelSize;
  _followSnappedWorld.copy(_followCenterLight).applyMatrix4(_followLightMat);

  const dist = Math.max(half * 1.5, options.distance ?? half * 2.5);
  light.target.position.copy(_followSnappedWorld);
  light.position.copy(_followSnappedWorld).addScaledVector(_followDir, -dist);
  light.target.updateMatrixWorld();

  const cam = light.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = Math.max(0.1, options.near ?? 1);
  cam.far = Math.max(cam.near + 10, options.far ?? dist * 2.5);
  cam.updateProjectionMatrix();
}
