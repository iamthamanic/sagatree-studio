/**
 * cloud-shadows — Seamless procedural drifting cloud shadows (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/cloud-shadows.ts
 *
 * Design:
 * - Generates a deterministic, tileable periodic fBm `DataTexture` offline (`0` bytes in repo).
 * - Exposes `SolavisCloudShadowController` with shared uniforms (`intensity`, `scale`, `speed`,
 *   `windDir`, `zoomFade`, `softness`, `shadowTint`; default `intensity = 0`).
 * - Chains cleanly onto existing `onBeforeCompile` / `customProgramCacheKey` hooks (coexists
 *   with `soft-toon.ts` and `shadows.ts` CSM) and supports `InstancedMesh` / `BatchedMesh`.
 * - Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';

export interface SolavisCloudShadowParams {
  readonly intensity?: number;
  readonly scale?: number;
  readonly speed?: number;
  readonly windDir?: readonly [number, number];
  readonly zoomFade?: number;
  readonly softness?: number;
  readonly shadowTint?: THREE.ColorRepresentation;
}

export interface SolavisCloudShadowUniforms {
  readonly uCloudShadowMap: { value: THREE.Texture };
  readonly uCloudShadowOffset: { value: THREE.Vector2 };
  readonly uCloudShadowScale: { value: number };
  readonly uCloudShadowIntensity: { value: number };
  readonly uCloudShadowZoomFade: { value: number };
  readonly uCloudShadowSoftness: { value: number };
  readonly uCloudShadowTint: { value: THREE.Color };
}

export interface SolavisCloudShadowTextureOptions {
  readonly size?: number;
  readonly seed?: number;
  readonly coverage?: number;
  readonly octaves?: number;
}

interface CloudPatchRecord {
  readonly prevOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly prevCacheKey: THREE.Material['customProgramCacheKey'];
  readonly wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly wrappedCacheKey: THREE.Material['customProgramCacheKey'];
  readonly state: { active: boolean };
}

const CLOUD_SHADOW_CACHE_KEY = 'solavis-cloud-shadows-v1';
const DEFAULT_ON_BEFORE_COMPILE = THREE.Material.prototype.onBeforeCompile;
const DEFAULT_CACHE_KEY = THREE.Material.prototype.customProgramCacheKey;

function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function hashPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (Math.imul(px, 374761393) + Math.imul(py, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hashPeriodic(x0, y0, period, seed);
  const n10 = hashPeriodic(x0 + 1, y0, period, seed);
  const n01 = hashPeriodic(x0, y0 + 1, period, seed);
  const n11 = hashPeriodic(x0 + 1, y0 + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Generate a deterministic, seamlessly tileable procedural cloud-density `DataTexture`.
 * Stored in the RGBA channels (`R=G=B=shadowMask`, `A=255`) with `RepeatWrapping`.
 */
export function createSolavisCloudShadowTexture(
  options: SolavisCloudShadowTextureOptions = {},
): THREE.DataTexture {
  const rawSize = options.size ?? 128;
  const size = Number.isFinite(rawSize) ? Math.max(16, Math.min(512, Math.round(rawSize))) : 128;
  const seed = typeof options.seed === 'number' && Number.isFinite(options.seed) ? Math.floor(options.seed) : 1337;
  const coverage = clamp(options.coverage, 0.1, 0.9, 0.5);
  const octaves =
    typeof options.octaves === 'number' && Number.isFinite(options.octaves)
      ? Math.max(1, Math.min(6, Math.round(options.octaves)))
      : 4;

  const data = new Uint8Array(size * size * 4);
  const lowEdge = Math.max(0.05, 0.72 - coverage * 0.52);
  const highEdge = Math.min(0.98, lowEdge + 0.34);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      let sum = 0;
      let amp = 0.5;
      let norm = 0;
      let period = 4;
      for (let o = 0; o < octaves; o += 1) {
        sum += periodicValueNoise(u, v, period, seed + o * 97) * amp;
        norm += amp;
        amp *= 0.5;
        period *= 2;
      }
      const n = norm > 0 ? sum / norm : 0;
      const density = smoothstep(lowEdge, highEdge, n);
      const byte = Math.max(0, Math.min(255, Math.round(density * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'solavis-cloud-shadow-map';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export class SolavisCloudShadowController {
  readonly uniforms: SolavisCloudShadowUniforms;
  private readonly ownsTexture: boolean;
  private readonly texture: THREE.Texture;
  private readonly windDir = new THREE.Vector2(0.85, 0.52).normalize();
  private speed: number;
  private readonly patchedMaterials = new Map<THREE.Material, CloudPatchRecord>();
  private disposed = false;

  constructor(
    params: SolavisCloudShadowParams = {},
    options: { readonly texture?: THREE.Texture; readonly textureOptions?: SolavisCloudShadowTextureOptions } = {},
  ) {
    if (options.texture) {
      this.texture = options.texture;
      this.ownsTexture = false;
    } else {
      this.texture = createSolavisCloudShadowTexture(options.textureOptions);
      this.ownsTexture = true;
    }
    this.speed = clamp(params.speed, 0, 2.0, 0.015);
    this.setWindDir(params.windDir ?? [0.85, 0.52]);

    this.uniforms = {
      uCloudShadowMap: { value: this.texture },
      uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
      uCloudShadowScale: { value: clamp(params.scale, 1e-5, 1.0, 0.0025) },
      uCloudShadowIntensity: { value: clamp(params.intensity, 0, 0.85, 0.0) },
      uCloudShadowZoomFade: { value: clamp(params.zoomFade, 0, 1.0, 1.0) },
      uCloudShadowSoftness: { value: clamp(params.softness, 0.25, 2.0, 1.0) },
      uCloudShadowTint: { value: new THREE.Color(params.shadowTint ?? '#C8D6E8') },
    };
  }

  private setWindDir(tuple: readonly [number, number]): void {
    const len = Math.hypot(tuple[0], tuple[1]);
    if (Number.isFinite(len) && len > 1e-5) {
      this.windDir.set(tuple[0] / len, tuple[1] / len);
    } else {
      this.windDir.set(0.85, 0.52).normalize();
    }
  }

  getTexture(): THREE.Texture {
    return this.texture;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  update(dtSec: number, overrides?: SolavisCloudShadowParams): void {
    if (this.disposed) return;
    if (overrides) {
      if (overrides.intensity !== undefined) {
        this.uniforms.uCloudShadowIntensity.value = clamp(
          overrides.intensity,
          0,
          0.85,
          this.uniforms.uCloudShadowIntensity.value,
        );
      }
      if (overrides.scale !== undefined) {
        this.uniforms.uCloudShadowScale.value = clamp(
          overrides.scale,
          1e-5,
          1.0,
          this.uniforms.uCloudShadowScale.value,
        );
      }
      if (overrides.speed !== undefined) {
        this.speed = clamp(overrides.speed, 0, 2.0, this.speed);
      }
      if (overrides.windDir !== undefined) {
        this.setWindDir(overrides.windDir);
      }
      if (overrides.zoomFade !== undefined) {
        this.uniforms.uCloudShadowZoomFade.value = clamp(
          overrides.zoomFade,
          0,
          1.0,
          this.uniforms.uCloudShadowZoomFade.value,
        );
      }
      if (overrides.softness !== undefined) {
        this.uniforms.uCloudShadowSoftness.value = clamp(
          overrides.softness,
          0.25,
          2.0,
          this.uniforms.uCloudShadowSoftness.value,
        );
      }
      if (overrides.shadowTint !== undefined) {
        this.uniforms.uCloudShadowTint.value.set(overrides.shadowTint);
      }
    }

    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 2.0) : 0;
    if (safeDt > 0 && this.speed > 0) {
      const off = this.uniforms.uCloudShadowOffset.value;
      off.x = ((off.x + this.windDir.x * this.speed * safeDt) % 1 + 1) % 1;
      off.y = ((off.y + this.windDir.y * this.speed * safeDt) % 1 + 1) % 1;
    }
  }

  patchMaterial(material: THREE.Material): boolean {
    if (this.disposed || this.patchedMaterials.has(material)) return false;

    const prevOnBeforeCompile = material.onBeforeCompile;
    const prevCacheKey = material.customProgramCacheKey;
    const hasDefaultCacheKey = prevCacheKey === DEFAULT_CACHE_KEY;
    const hasCustomPrevHook =
      typeof prevOnBeforeCompile === 'function' && prevOnBeforeCompile !== DEFAULT_ON_BEFORE_COMPILE;
    const staticPrevHookKey = hasDefaultCacheKey && hasCustomPrevHook ? prevOnBeforeCompile.toString() : '';
    const uniforms = this.uniforms;

    const isDisposedRef = (): boolean => this.disposed;
    const patchState = { active: true };

    const wrappedCacheKey: THREE.Material['customProgramCacheKey'] = function cacheKey(
      this: THREE.Material,
    ): string {
      const prevKey = hasDefaultCacheKey
        ? staticPrevHookKey
        : typeof prevCacheKey === 'function'
          ? prevCacheKey.call(this)
          : '';
      if (isDisposedRef() || !patchState.active) return prevKey;
      return prevKey ? `${prevKey}|${CLOUD_SHADOW_CACHE_KEY}` : CLOUD_SHADOW_CACHE_KEY;
    };

    const wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'] = function compile(
      this: THREE.Material,
      shader,
      renderer,
    ): void {
      if (hasCustomPrevHook) {
        prevOnBeforeCompile.call(this, shader, renderer);
      }
      if (isDisposedRef() || !patchState.active) return;
      if (
        !shader.fragmentShader.includes('#include <opaque_fragment>') ||
        !shader.fragmentShader.includes('#include <common>') ||
        !shader.vertexShader.includes('#include <begin_vertex>') ||
        !shader.vertexShader.includes('#include <common>')
      ) {
        return;
      }

      shader.uniforms.uCloudShadowMap = uniforms.uCloudShadowMap;
      shader.uniforms.uCloudShadowOffset = uniforms.uCloudShadowOffset;
      shader.uniforms.uCloudShadowScale = uniforms.uCloudShadowScale;
      shader.uniforms.uCloudShadowIntensity = uniforms.uCloudShadowIntensity;
      shader.uniforms.uCloudShadowZoomFade = uniforms.uCloudShadowZoomFade;
      shader.uniforms.uCloudShadowSoftness = uniforms.uCloudShadowSoftness;
      shader.uniforms.uCloudShadowTint = uniforms.uCloudShadowTint;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vSolavisCloudWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
{
  vec4 cloudLocalPos = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    cloudLocalPos = batchingMatrix * cloudLocalPos;
  #endif
  #ifdef USE_INSTANCING
    cloudLocalPos = instanceMatrix * cloudLocalPos;
  #endif
  vSolavisCloudWorldPos = (modelMatrix * cloudLocalPos).xyz;
}`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uCloudShadowMap;
uniform vec2 uCloudShadowOffset;
uniform float uCloudShadowScale;
uniform float uCloudShadowIntensity;
uniform float uCloudShadowZoomFade;
uniform float uCloudShadowSoftness;
uniform vec3 uCloudShadowTint;
varying vec3 vSolavisCloudWorldPos;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
  float cloudStrength = clamp(uCloudShadowIntensity * uCloudShadowZoomFade, 0.0, 0.85);
  if (cloudStrength > 0.001) {
    vec2 cloudUv = vSolavisCloudWorldPos.xz * uCloudShadowScale + uCloudShadowOffset;
    float cloudSample = clamp(texture2D(uCloudShadowMap, cloudUv).r, 0.0, 1.0);
    if (cloudSample > 0.0001) {
      float cloudMask = pow(max(0.0001, cloudSample), max(0.25, uCloudShadowSoftness));
      outgoingLight = mix(outgoingLight, outgoingLight * uCloudShadowTint, cloudMask * cloudStrength);
    }
  }
}
#include <opaque_fragment>`,
        );
    };

    material.customProgramCacheKey = wrappedCacheKey;
    material.onBeforeCompile = wrappedOnBeforeCompile;
    material.needsUpdate = true;

    this.patchedMaterials.set(material, {
      prevOnBeforeCompile,
      prevCacheKey,
      wrappedOnBeforeCompile,
      wrappedCacheKey,
      state: patchState,
    });
    return true;
  }

  unpatchMaterial(material: THREE.Material): boolean {
    const record = this.patchedMaterials.get(material);
    if (!record) return false;
    record.state.active = false;
    this.patchedMaterials.delete(material);
    const stillTopmost =
      material.onBeforeCompile === record.wrappedOnBeforeCompile &&
      material.customProgramCacheKey === record.wrappedCacheKey;
    if (stillTopmost) {
      material.onBeforeCompile = record.prevOnBeforeCompile;
      material.customProgramCacheKey = record.prevCacheKey;
    }
    material.needsUpdate = true;
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const material of [...this.patchedMaterials.keys()]) {
      this.unpatchMaterial(material);
    }
    if (this.ownsTexture) {
      this.texture.dispose();
    }
  }
}
