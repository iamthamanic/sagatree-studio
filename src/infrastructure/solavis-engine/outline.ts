/**
 * outline — SkinnedMesh + MorphTarget inverted-hull silhouette outline (`SOLAVIS-06`).
 * Location: src/infrastructure/solavis-engine/outline.ts
 *
 * Design:
 * - Creates lightweight `BackSide` inverted-hull sibling meshes sharing the exact
 *   source `BufferGeometry`, `Skeleton` (for `SkinnedMesh`), and `morphTargetInfluences`.
 * - Extrudes strictly after `#include <morphtarget_vertex>` and `#include <skinning_vertex>`
 *   along the morphed & skinned normal with distance-clamped world width (`min <= max`).
 * - Excludes eyes, cornea, sclera, iris, pupil, eyelashes, tearline, transparent / cutout /
 *   `alphaHash` / `alphaMap` meshes, `InstancedMesh`, `BatchedMesh`, geometries lacking
 *   `normal` attributes, and UI gizmos / helpers / floor rings.
 * - `lite` quality tier or `setEnabled(false)` hides all hull meshes (`0` extra draw calls).
 * - Call `detach(root)` or `dispose()` BEFORE `disposeSolavisObject3DGpuResources(root)`.
 * - Note on `GTAOPass`: `GTAOPass`'s `overrideMaterial` ignores custom vertex extrusion;
 *   exclude `userData.solavisOutline === true` meshes during AO G-buffer passes when wiring.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type { SolavisQualityTier } from './quality';

export interface SolavisOutlineOptions {
  readonly widthFactor?: number;
  readonly minWorldWidth?: number;
  readonly maxWorldWidth?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly qualityTier?: SolavisQualityTier;
  readonly enabled?: boolean;
  readonly extraExcludePattern?: RegExp;
}

export interface SolavisOutlineStats {
  readonly attachedCount: number;
  readonly activeDrawCalls: number;
  readonly enabled: boolean;
  readonly qualityTier: SolavisQualityTier;
  readonly disposed: boolean;
}

interface OutlineEntry {
  readonly source: THREE.Mesh;
  readonly outlineMesh: THREE.Mesh;
  readonly isSkinned: boolean;
}

const DEFAULT_OUTLINE_COLOR = '#241A18';
const DEFAULT_WIDTH_FACTOR = 0.0014;
const DEFAULT_MIN_WORLD_WIDTH = 0.001;
const DEFAULT_MAX_WORLD_WIDTH = 0.006;
const OUTLINE_CACHE_KEY = 'solavis-silhouette-outline-v1';

// Token-bounded so eyebrows, earrings, springs, slashes, shadow_cloak, floor_length_cloak stay included.
const EXCLUDE_TOKEN_RE =
  /(?:^|[^a-z])(?:eye|eyes|lefteye|righteye|eyeball|cornea|sclera|iris|pupil|eyelash|eyelashes|lash|lashes|tearline|gizmo|helper|debug|collider|hitbox|vfx)(?:$|[^a-z])/i;
const EXCLUDE_ENV_SUFFIX_RE =
  /(?:^|[^a-z])(?:(?:ground|stage|studio|room|world)[_-])?(?:floor|shadow|ring)(?:[_-](?:plane|mesh|disc|quad|grid|blob|contact|drop|catcher|proxy|receiver|caster|collider))?$/i;
const EXCLUDE_ENV_COMPOUND_RE =
  /(?:^|[^a-z])(?:contact|blob|drop|ground|fake|soft|cast)[_-]shadow(?:$|[^a-z])|(?:^|[^a-z])(?:selection|focus|highlight|indicator|target|floor|ground|magic|halo|aura|glow)[_-]ring(?:$|[^a-z])/i;

function isExcludedName(value: string): boolean {
  if (!value) return false;
  if (EXCLUDE_TOKEN_RE.test(value)) return true;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return EXCLUDE_ENV_SUFFIX_RE.test(trimmed) || EXCLUDE_ENV_COMPOUND_RE.test(trimmed);
}

function clampRange(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function testPatternSafe(pattern: RegExp, value: string): boolean {
  if (pattern.global || pattern.sticky) pattern.lastIndex = 0;
  return pattern.test(value);
}

function isMaterialExcluded(mat: THREE.Material | undefined, extraExcludePattern?: RegExp): boolean {
  if (!mat) return true;
  const ud = mat.userData as {
    solavisOutline?: boolean;
    solavisOutlineExclude?: boolean;
    solavisHair?: { alphaMode?: string };
  };
  if (ud.solavisOutline === true || ud.solavisOutlineExclude === true) return true;
  if (ud.solavisHair?.alphaMode === 'alpha-hash') return true;
  if (mat.transparent || mat.opacity < 0.99 || mat.alphaTest > 0 || mat.alphaHash) return true;
  const withAlpha = mat as THREE.Material & { alphaMap?: THREE.Texture | null };
  if (withAlpha.alphaMap !== null && withAlpha.alphaMap !== undefined) return true;
  if (isExcludedName(mat.name)) return true;
  if (extraExcludePattern && testPatternSafe(extraExcludePattern, mat.name)) return true;
  return false;
}

/**
 * Determine whether a mesh must be skipped by silhouette outline attachment.
 */
export function isSolavisOutlineExcludedMesh(
  mesh: THREE.Mesh,
  extraExcludePattern?: RegExp,
): boolean {
  const ud = mesh.userData as {
    solavisOutline?: boolean;
    solavisOutlineExclude?: boolean;
  };
  if (ud.solavisOutline === true || ud.solavisOutlineExclude === true) return true;
  if (mesh instanceof THREE.InstancedMesh || mesh instanceof THREE.BatchedMesh) return true;
  if (!mesh.geometry || !mesh.geometry.attributes.normal) return true;
  if (isExcludedName(mesh.name)) return true;
  if (extraExcludePattern && testPatternSafe(extraExcludePattern, mesh.name)) return true;

  if (Array.isArray(mesh.material)) {
    if (mesh.material.length === 0) return true;
    for (let i = 0; i < mesh.material.length; i += 1) {
      if (isMaterialExcluded(mesh.material[i], extraExcludePattern)) return true;
    }
    return false;
  }
  return isMaterialExcluded(mesh.material, extraExcludePattern);
}

export class SolavisSilhouetteOutlineController {
  private readonly material: THREE.MeshBasicMaterial;
  private readonly uniforms: {
    readonly uOutlineWidthFactor: { value: number };
    readonly uOutlineMinWorldWidth: { value: number };
    readonly uOutlineMaxWorldWidth: { value: number };
  };
  private readonly entries: OutlineEntry[] = [];
  private readonly attachedSources = new WeakSet<THREE.Mesh>();
  private enabled = true;
  private qualityTier: SolavisQualityTier = 'high';
  private extraExcludePattern: RegExp | undefined;
  private disposed = false;

  constructor(options: SolavisOutlineOptions = {}) {
    this.enabled = options.enabled ?? true;
    this.qualityTier = options.qualityTier ?? 'high';
    this.extraExcludePattern = options.extraExcludePattern;
    const minW = clampRange(
      options.minWorldWidth ?? DEFAULT_MIN_WORLD_WIDTH,
      0.0002,
      0.02,
      DEFAULT_MIN_WORLD_WIDTH,
    );
    const maxW = Math.max(
      minW,
      clampRange(
        options.maxWorldWidth ?? DEFAULT_MAX_WORLD_WIDTH,
        0.0005,
        0.05,
        DEFAULT_MAX_WORLD_WIDTH,
      ),
    );
    this.uniforms = {
      uOutlineWidthFactor: {
        value: clampRange(options.widthFactor ?? DEFAULT_WIDTH_FACTOR, 0.0004, 0.004, DEFAULT_WIDTH_FACTOR),
      },
      uOutlineMinWorldWidth: { value: minW },
      uOutlineMaxWorldWidth: { value: maxW },
    };

    const material = new THREE.MeshBasicMaterial({
      name: 'solavis-silhouette-outline',
      color: new THREE.Color(options.color ?? DEFAULT_OUTLINE_COLOR),
      side: THREE.BackSide,
      depthWrite: true,
      fog: true,
    });
    material.userData.solavisOutline = true;
    material.userData.solavisOutlineExclude = true;
    material.customProgramCacheKey = () => OUTLINE_CACHE_KEY;
    const uniforms = this.uniforms;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uOutlineWidthFactor = uniforms.uOutlineWidthFactor;
      shader.uniforms.uOutlineMinWorldWidth = uniforms.uOutlineMinWorldWidth;
      shader.uniforms.uOutlineMaxWorldWidth = uniforms.uOutlineMaxWorldWidth;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uOutlineWidthFactor;
uniform float uOutlineMinWorldWidth;
uniform float uOutlineMaxWorldWidth;`,
        )
        // Ensure normals are computed, morphed, and skinned unconditionally on MeshBasicMaterial
        // (Three.js 0.186.1 guards these behind USE_ENVMAP || USE_SKINNING).
        .replace(
          '#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )',
          '#if 1',
        )
        .replace(
          '#include <project_vertex>',
          `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
{
  vec3 outViewNormal = transformedNormal;
  #ifdef FLIP_SIDED
    // Undo BackSide flip so the hull extrudes outward along the geometric surface normal.
    outViewNormal = -outViewNormal;
  #endif
  float outLen = length( outViewNormal );
  vec3 outDir = outLen > 0.0001 ? outViewNormal / outLen : vec3( 0.0, 0.0, 1.0 );
  float viewDist = max( 0.35, -mvPosition.z );
  float worldOffset = clamp( uOutlineWidthFactor * viewDist, uOutlineMinWorldWidth, uOutlineMaxWorldWidth );
  mvPosition.xyz += outDir * worldOffset;
}
gl_Position = projectionMatrix * mvPosition;`,
        );
    };
    this.material = material;
  }

  private isEntryVisible(entry: OutlineEntry): boolean {
    if (this.disposed || !this.enabled || this.qualityTier === 'lite') return false;
    if (!entry.source.visible) return false;
    if (isSolavisOutlineExcludedMesh(entry.source, this.extraExcludePattern)) return false;
    return true;
  }

  attach(root: THREE.Object3D, options?: SolavisOutlineOptions): number {
    if (this.disposed) return 0;
    const excludePattern = options?.extraExcludePattern ?? this.extraExcludePattern;
    if (options) {
      this.update({
        widthFactor: options.widthFactor,
        minWorldWidth: options.minWorldWidth,
        maxWorldWidth: options.maxWorldWidth,
        color: options.color,
        qualityTier: options.qualityTier,
        enabled: options.enabled,
      });
    }
    let added = 0;

    // Collect first so adding outline children does not interfere with traversal.
    const candidates: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (this.attachedSources.has(obj)) return;
      if (isSolavisOutlineExcludedMesh(obj, excludePattern)) return;
      candidates.push(obj);
    });

    for (let i = 0; i < candidates.length; i += 1) {
      const source = candidates[i];
      let outlineMesh: THREE.Mesh;
      const isSkinned = source instanceof THREE.SkinnedMesh;
      if (isSkinned && source.skeleton) {
        const skinnedOutline = new THREE.SkinnedMesh(source.geometry, this.material);
        skinnedOutline.bindMode = source.bindMode;
        skinnedOutline.bind(source.skeleton, source.bindMatrix);
        outlineMesh = skinnedOutline;
      } else {
        outlineMesh = new THREE.Mesh(source.geometry, this.material);
      }
      outlineMesh.name = `${source.name || 'mesh'}__solavis_outline`;
      outlineMesh.castShadow = false;
      outlineMesh.receiveShadow = false;
      outlineMesh.frustumCulled = source.frustumCulled;
      outlineMesh.renderOrder = source.renderOrder - 1;
      outlineMesh.layers.mask = source.layers.mask;
      outlineMesh.raycast = () => undefined;
      outlineMesh.userData.solavisOutline = true;
      outlineMesh.userData.solavisOutlineBorrowsGeometry = true;

      if (source.morphTargetDictionary) {
        outlineMesh.morphTargetDictionary = source.morphTargetDictionary;
      }
      if (source.morphTargetInfluences) {
        outlineMesh.morphTargetInfluences = source.morphTargetInfluences;
      }

      const entry: OutlineEntry = { source, outlineMesh, isSkinned };
      outlineMesh.visible = this.isEntryVisible(entry);
      source.add(outlineMesh);
      this.attachedSources.add(source);
      this.entries.push(entry);
      added += 1;
    }
    return added;
  }

  /** Detach all outline hulls belonging to `root` without disposing shared controller material. */
  detach(root: THREE.Object3D): number {
    if (this.disposed) return 0;
    const subtreeMeshes = new Set<THREE.Mesh>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) subtreeMeshes.add(obj);
    });
    let removed = 0;
    for (let i = this.entries.length - 1; i >= 0; i -= 1) {
      const entry = this.entries[i];
      if (!subtreeMeshes.has(entry.source)) continue;
      entry.outlineMesh.visible = false;
      entry.source.remove(entry.outlineMesh);
      this.attachedSources.delete(entry.source);
      this.entries.splice(i, 1);
      removed += 1;
    }
    return removed;
  }

  update(options?: SolavisOutlineOptions): void {
    if (this.disposed) return;
    if (options) {
      if (options.color !== undefined) this.material.color.set(options.color);
      if (options.widthFactor !== undefined) {
        this.uniforms.uOutlineWidthFactor.value = clampRange(
          options.widthFactor,
          0.0004,
          0.004,
          this.uniforms.uOutlineWidthFactor.value,
        );
      }
      if (options.minWorldWidth !== undefined) {
        this.uniforms.uOutlineMinWorldWidth.value = clampRange(
          options.minWorldWidth,
          0.0002,
          0.02,
          this.uniforms.uOutlineMinWorldWidth.value,
        );
      }
      if (options.maxWorldWidth !== undefined) {
        this.uniforms.uOutlineMaxWorldWidth.value = clampRange(
          options.maxWorldWidth,
          0.0005,
          0.05,
          this.uniforms.uOutlineMaxWorldWidth.value,
        );
      }
      // Enforce GLSL ES clamp(x, min, max) precondition: min <= max.
      if (this.uniforms.uOutlineMinWorldWidth.value > this.uniforms.uOutlineMaxWorldWidth.value) {
        this.uniforms.uOutlineMaxWorldWidth.value = this.uniforms.uOutlineMinWorldWidth.value;
      }
      if (options.extraExcludePattern !== undefined) {
        this.extraExcludePattern = options.extraExcludePattern;
      }
      if (options.enabled !== undefined) this.enabled = options.enabled;
      if (options.qualityTier !== undefined) this.qualityTier = options.qualityTier;
    }

    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      entry.outlineMesh.visible = this.isEntryVisible(entry);
      entry.outlineMesh.layers.mask = entry.source.layers.mask;
      if (entry.source.morphTargetInfluences !== entry.outlineMesh.morphTargetInfluences) {
        entry.outlineMesh.morphTargetInfluences = entry.source.morphTargetInfluences;
      }
      if (entry.source.morphTargetDictionary !== entry.outlineMesh.morphTargetDictionary) {
        entry.outlineMesh.morphTargetDictionary = entry.source.morphTargetDictionary;
      }
      if (
        entry.isSkinned &&
        entry.source instanceof THREE.SkinnedMesh &&
        entry.outlineMesh instanceof THREE.SkinnedMesh &&
        entry.source.skeleton
      ) {
        const needsRebind =
          entry.outlineMesh.skeleton !== entry.source.skeleton ||
          entry.outlineMesh.bindMode !== entry.source.bindMode ||
          !entry.outlineMesh.bindMatrix.equals(entry.source.bindMatrix);
        if (needsRebind) {
          entry.outlineMesh.bindMode = entry.source.bindMode;
          entry.outlineMesh.bind(entry.source.skeleton, entry.source.bindMatrix);
        }
      }
    }
  }

  setEnabled(enabled: boolean): void {
    this.update({ enabled });
  }

  setQualityTier(qualityTier: SolavisQualityTier): void {
    this.update({ qualityTier });
  }

  getOutlineMaterial(): Readonly<THREE.MeshBasicMaterial> {
    return this.material;
  }

  getStats(): SolavisOutlineStats {
    let activeDrawCalls = 0;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      if (entry.outlineMesh.visible && entry.source.visible) activeDrawCalls += 1;
    }
    return {
      attachedCount: this.entries.length,
      activeDrawCalls,
      enabled: this.enabled,
      qualityTier: this.qualityTier,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.entries.length; i += 1) {
      const { source, outlineMesh } = this.entries[i];
      outlineMesh.visible = false;
      source.remove(outlineMesh);
      this.attachedSources.delete(source);
    }
    this.entries.length = 0;
    this.material.dispose();
  }
}
