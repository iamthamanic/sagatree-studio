/**
 * shadows — Cascaded Shadow Maps (`three/addons/csm/CSM.js`) & texel-snapped follow-shadow (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/shadows.ts
 *
 * Design:
 * - Uses Three.js native `CSM` (`3` cascades on `high`, `2` on `balanced`, `fade = true`)
 *   with surgical `lights_fragment_begin` splicing via `shadows-helpers.ts`.
 * - Falls back cleanly to `1` texel-aligned `DirectionalLight` on `lite`, software WebGL,
 *   or orthographic cameras (`mode: 'follow-fallback'`).
 * - Reference-counts global `THREE.ShaderChunk` overrides and restores on last `dispose()`.
 * - Collision-safe chaining of `onBeforeCompile` / `customProgramCacheKey` with disposed-flag
 *   guard so out-of-order `dispose()` becomes an exact no-op.
 * - Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import { CSM, type CSMMode } from 'three/addons/csm/CSM.js';
import type { SolavisQualityTier } from './quality';
import {
  SOLAVIS_SHADOW_PRESETS,
  applySolavisSoftShadowPreset,
  buildPatchedCsmLightsFragmentBegin,
  clampShadowFinite,
  isValidShadowVec3,
  safeShadowMapSize,
  tiltAwayFromZenith,
  updateSolavisFollowShadowFrustum,
  type SolavisSoftShadowPreset,
} from './shadows-helpers';

export {
  SOLAVIS_SHADOW_PRESETS,
  applySolavisSoftShadowPreset,
  updateSolavisFollowShadowFrustum,
  type SolavisSoftShadowPreset,
};

export type SolavisCsmMode = 'csm' | 'follow-fallback';
export type SolavisCsmSplitMode = Exclude<CSMMode, 'custom'>;

export interface SolavisCsmOptions {
  readonly camera: THREE.Camera;
  readonly parent: THREE.Object3D;
  readonly qualityTier?: SolavisQualityTier;
  readonly isSoftwareWebGl?: boolean;
  /** Direction rays travel (opposite sign of `impostor.ts` `sunDirection`). */
  readonly lightDirection?: THREE.Vector3;
  readonly lightColor?: THREE.ColorRepresentation;
  readonly lightIntensity?: number;
  readonly maxFar?: number;
  readonly shadowMapSize?: number;
  readonly cascades?: number;
  readonly splitMode?: SolavisCsmSplitMode;
  readonly fade?: boolean;
  readonly lightNear?: number;
  readonly lightFar?: number;
  readonly lightMargin?: number;
  readonly followExtent?: number;
  readonly radius?: number;
  readonly bias?: number;
  readonly normalBias?: number;
}

interface PatchedMaterialRecord {
  readonly prevOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly prevCacheKey: THREE.Material['customProgramCacheKey'];
  readonly wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'];
  readonly wrappedCacheKey: THREE.Material['customProgramCacheKey'];
}

const DEFAULT_ON_BEFORE_COMPILE = THREE.Material.prototype.onBeforeCompile;
const DEFAULT_CACHE_KEY = THREE.Material.prototype.customProgramCacheKey;

let activeCsmChunkUsers = 0;
let savedLightsFragmentBegin: string | null = null;
let savedLightsParsBegin: string | null = null;

function acquireCsmShaderChunks(): void {
  if (activeCsmChunkUsers === 0) {
    savedLightsFragmentBegin = THREE.ShaderChunk.lights_fragment_begin;
    savedLightsParsBegin = THREE.ShaderChunk.lights_pars_begin;
  }
  activeCsmChunkUsers += 1;
}

function applySurgicalCsmChunkPatch(): void {
  if (savedLightsFragmentBegin === null) return;
  THREE.ShaderChunk.lights_fragment_begin = buildPatchedCsmLightsFragmentBegin(
    savedLightsFragmentBegin,
    THREE.ShaderChunk.lights_fragment_begin,
  );
}

function releaseCsmShaderChunks(): void {
  if (activeCsmChunkUsers <= 0) return;
  activeCsmChunkUsers -= 1;
  if (activeCsmChunkUsers === 0) {
    if (savedLightsFragmentBegin !== null) {
      THREE.ShaderChunk.lights_fragment_begin = savedLightsFragmentBegin;
      savedLightsFragmentBegin = null;
    }
    if (savedLightsParsBegin !== null) {
      THREE.ShaderChunk.lights_pars_begin = savedLightsParsBegin;
      savedLightsParsBegin = null;
    }
  }
}

export class SolavisCsmController {
  private readonly parent: THREE.Object3D;
  private readonly mode: SolavisCsmMode;
  private readonly csm: CSM | null = null;
  private readonly fallbackLight: THREE.DirectionalLight | null = null;
  private readonly lightDirection = new THREE.Vector3(0.5, -0.78, 0.38).normalize();
  private readonly followTarget = new THREE.Vector3();
  private readonly patchedMaterials = new Map<THREE.Material, PatchedMaterialRecord>();
  private readonly cascadeCount: number;
  private readonly fade: boolean;
  private readonly cacheKeySuffix: string;
  private readonly hasExplicitFollowExtent: boolean;
  private followExtent: number;
  private preset: SolavisSoftShadowPreset;
  private disposed = false;

  constructor(options: SolavisCsmOptions) {
    this.parent = options.parent;
    const tier: SolavisQualityTier = options.qualityTier ?? 'high';
    const basePreset = SOLAVIS_SHADOW_PRESETS[tier];
    const isSoftware = Boolean(options.isSoftwareWebGl);
    const isPerspective = Boolean((options.camera as THREE.PerspectiveCamera).isPerspectiveCamera);

    this.preset = {
      cascades: Math.max(1, Math.min(4, Math.round(clampShadowFinite(options.cascades, 1, 4, basePreset.cascades)))),
      mapSize: isSoftware
        ? Math.min(512, safeShadowMapSize(options.shadowMapSize, 512))
        : safeShadowMapSize(options.shadowMapSize, basePreset.mapSize),
      radius: clampShadowFinite(options.radius, 0, 10, basePreset.radius),
      bias: clampShadowFinite(options.bias, -0.02, 0.02, basePreset.bias),
      normalBias: clampShadowFinite(options.normalBias, 0, 1, basePreset.normalBias),
      fade: options.fade ?? basePreset.fade,
      maxFar: clampShadowFinite(options.maxFar, 10, 50000, basePreset.maxFar),
    };
    this.fade = this.preset.fade;
    this.hasExplicitFollowExtent = typeof options.followExtent === 'number' && Number.isFinite(options.followExtent);
    this.followExtent = Math.max(10, clampShadowFinite(options.followExtent, 10, 5000, this.preset.maxFar * 0.45));

    if (options.lightDirection && isValidShadowVec3(options.lightDirection)) {
      this.lightDirection.copy(options.lightDirection).normalize();
    }

    const useCsm = tier !== 'lite' && !isSoftware && isPerspective && this.preset.cascades > 1;
    const lightIntensity = clampShadowFinite(options.lightIntensity, 0, 20, 2.6);
    const lightColor = options.lightColor ?? '#FFF7EB';

    if (useCsm) {
      this.mode = 'csm';
      this.cascadeCount = this.preset.cascades;
      this.cacheKeySuffix = `solavis-csm-${this.cascadeCount}-${this.fade ? 'fade' : 'hard'}`;
      tiltAwayFromZenith(this.lightDirection);
      acquireCsmShaderChunks();
      try {
        const csm = new CSM({
          camera: options.camera,
          parent: options.parent,
          cascades: this.cascadeCount,
          maxFar: this.preset.maxFar,
          mode: options.splitMode ?? 'practical',
          shadowMapSize: this.preset.mapSize,
          shadowBias: this.preset.bias,
          lightDirection: this.lightDirection.clone(),
          lightIntensity,
          lightNear: clampShadowFinite(options.lightNear, 0.1, 1000, 1),
          lightFar: clampShadowFinite(options.lightFar, 50, 50000, Math.max(1200, this.preset.maxFar * 3)),
          lightMargin: clampShadowFinite(options.lightMargin, 10, 5000, Math.max(120, this.preset.maxFar * 0.5)),
        });
        applySurgicalCsmChunkPatch();
        csm.fade = this.fade;
        csm.updateFrustums();
        for (const light of csm.lights) {
          light.color.set(lightColor);
          light.intensity = lightIntensity; // Re-apply so `0` is not replaced by CSM's `|| 3`.
          applySolavisSoftShadowPreset(light, this.preset);
        }
        this.csm = csm;
      } catch (err) {
        releaseCsmShaderChunks();
        throw err;
      }
    } else {
      this.mode = 'follow-fallback';
      this.cascadeCount = 1;
      this.cacheKeySuffix = 'solavis-shadow-fallback';
      const light = new THREE.DirectionalLight(lightColor, lightIntensity);
      light.name = 'solavis-follow-shadow-light';
      light.castShadow = true;
      applySolavisSoftShadowPreset(light, this.preset);
      this.parent.add(light);
      this.parent.add(light.target);
      updateSolavisFollowShadowFrustum(light, this.followTarget, this.lightDirection, this.followExtent);
      this.fallbackLight = light;
    }
  }

  getMode(): SolavisCsmMode {
    return this.mode;
  }

  getCascadeCount(): number {
    return this.cascadeCount;
  }

  getLights(): readonly THREE.DirectionalLight[] {
    if (this.csm) return this.csm.lights;
    return this.fallbackLight ? [this.fallbackLight] : [];
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  setLightDirection(direction: THREE.Vector3): void {
    if (this.disposed || !isValidShadowVec3(direction)) return;
    this.lightDirection.copy(direction).normalize();
    if (this.csm) {
      tiltAwayFromZenith(this.lightDirection);
      this.csm.lightDirection.copy(this.lightDirection);
    } else if (this.fallbackLight) {
      updateSolavisFollowShadowFrustum(
        this.fallbackLight,
        this.followTarget,
        this.lightDirection,
        this.followExtent,
      );
    }
  }

  setLightColor(color: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    for (const light of this.getLights()) light.color.set(color);
  }

  setLightIntensity(intensity: number): void {
    if (this.disposed || !Number.isFinite(intensity)) return;
    const clamped = Math.max(0, Math.min(20, intensity));
    if (this.csm) this.csm.lightIntensity = clamped;
    for (const light of this.getLights()) light.intensity = clamped;
  }

  setShadowPreset(patch: Partial<Omit<SolavisSoftShadowPreset, 'cascades' | 'fade'>>): void {
    if (this.disposed) return;
    this.preset = {
      ...this.preset,
      radius: patch.radius !== undefined ? clampShadowFinite(patch.radius, 0, 10, this.preset.radius) : this.preset.radius,
      bias: patch.bias !== undefined ? clampShadowFinite(patch.bias, -0.02, 0.02, this.preset.bias) : this.preset.bias,
      normalBias:
        patch.normalBias !== undefined
          ? clampShadowFinite(patch.normalBias, 0, 1, this.preset.normalBias)
          : this.preset.normalBias,
      mapSize: patch.mapSize !== undefined ? safeShadowMapSize(patch.mapSize, this.preset.mapSize) : this.preset.mapSize,
      maxFar: patch.maxFar !== undefined ? clampShadowFinite(patch.maxFar, 10, 50000, this.preset.maxFar) : this.preset.maxFar,
    };
    if (this.csm) {
      this.csm.shadowBias = this.preset.bias;
      this.csm.shadowMapSize = this.preset.mapSize;
      this.csm.maxFar = this.preset.maxFar;
      this.csm.updateFrustums();
    } else if (this.fallbackLight) {
      if (patch.maxFar !== undefined && !this.hasExplicitFollowExtent) {
        this.followExtent = Math.max(10, this.preset.maxFar * 0.45);
      }
      applySolavisSoftShadowPreset(this.fallbackLight, this.preset);
      updateSolavisFollowShadowFrustum(
        this.fallbackLight,
        this.followTarget,
        this.lightDirection,
        this.followExtent,
      );
      return;
    }
    for (const light of this.getLights()) applySolavisSoftShadowPreset(light, this.preset);
  }

  /**
   * Wire a material for CSM cascade evaluation while chaining cleanly onto any
   * existing `onBeforeCompile` / `customProgramCacheKey` hook (recommended order:
   * `soft-toon` -> `cloud-shadows` -> `CSM`).
   */
  setupMaterial(material: THREE.Material): void {
    if (this.disposed || !this.csm || this.patchedMaterials.has(material)) return;

    const prevOnBeforeCompile = material.onBeforeCompile;
    const prevCacheKey = material.customProgramCacheKey;
    const hasDefaultCacheKey = prevCacheKey === DEFAULT_CACHE_KEY;
    const hasCustomPrevHook =
      typeof prevOnBeforeCompile === 'function' && prevOnBeforeCompile !== DEFAULT_ON_BEFORE_COMPILE;
    const staticPrevHookKey = hasDefaultCacheKey && hasCustomPrevHook ? prevOnBeforeCompile.toString() : '';

    this.csm.setupMaterial(material);
    const csmOnBeforeCompile = material.onBeforeCompile;
    const suffix = this.cacheKeySuffix;
    const isDisposedRef = (): boolean => this.disposed;

    const wrappedCacheKey: THREE.Material['customProgramCacheKey'] = function cacheKey(
      this: THREE.Material,
    ): string {
      const prevKey = hasDefaultCacheKey
        ? staticPrevHookKey
        : typeof prevCacheKey === 'function'
          ? prevCacheKey.call(this)
          : '';
      if (isDisposedRef()) return prevKey;
      return prevKey ? `${prevKey}|${suffix}` : suffix;
    };

    const wrappedOnBeforeCompile: THREE.Material['onBeforeCompile'] = function compile(
      this: THREE.Material,
      shader,
      renderer,
    ): void {
      if (hasCustomPrevHook) prevOnBeforeCompile.call(this, shader, renderer);
      if (isDisposedRef()) return;
      csmOnBeforeCompile.call(this, shader, renderer);
    };

    material.customProgramCacheKey = wrappedCacheKey;
    material.onBeforeCompile = wrappedOnBeforeCompile;
    material.needsUpdate = true;

    this.patchedMaterials.set(material, {
      prevOnBeforeCompile,
      prevCacheKey,
      wrappedOnBeforeCompile,
      wrappedCacheKey,
    });
  }

  update(followTarget?: THREE.Vector3): void {
    if (this.disposed) return;
    if (this.csm) {
      this.csm.update();
      return;
    }
    if (this.fallbackLight) {
      if (followTarget) this.followTarget.copy(followTarget);
      updateSolavisFollowShadowFrustum(
        this.fallbackLight,
        this.followTarget,
        this.lightDirection,
        this.followExtent,
      );
    }
  }

  updateFrustums(): void {
    if (this.disposed) return;
    if (this.csm) {
      this.csm.updateFrustums();
    } else if (this.fallbackLight) {
      updateSolavisFollowShadowFrustum(
        this.fallbackLight,
        this.followTarget,
        this.lightDirection,
        this.followExtent,
      );
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const [material, record] of this.patchedMaterials.entries()) {
      const stillTopmost =
        material.onBeforeCompile === record.wrappedOnBeforeCompile &&
        material.customProgramCacheKey === record.wrappedCacheKey;
      if (material.defines) {
        delete material.defines.USE_CSM;
        delete material.defines.CSM_CASCADES;
        delete material.defines.CSM_FADE;
      }
      if (stillTopmost) {
        material.onBeforeCompile = record.prevOnBeforeCompile;
        material.customProgramCacheKey = record.prevCacheKey;
      }
      material.needsUpdate = true;
    }
    this.patchedMaterials.clear();

    if (this.csm) {
      for (const light of this.csm.lights) {
        light.shadow.map?.dispose();
        light.shadow.map = null;
        light.dispose();
      }
      this.csm.shaders.clear();
      this.csm.remove();
      releaseCsmShaderChunks();
    }
    if (this.fallbackLight) {
      this.fallbackLight.shadow.map?.dispose();
      this.fallbackLight.shadow.map = null;
      this.fallbackLight.dispose();
      this.parent.remove(this.fallbackLight.target);
      this.parent.remove(this.fallbackLight);
    }
  }
}
