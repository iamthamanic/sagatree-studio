/**
 * pbr — Shared PBR texture cache, GPU resource disposal, imported material normalization,
 * and PBR <-> MToon snapshot/restore helpers for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/pbr.ts
 */
import * as THREE from 'three';

export class SolavisTextureCache {
  private readonly entries = new Map<string, THREE.Texture>();

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): THREE.Texture | undefined {
    return this.entries.get(key);
  }

  getOrCreate<T extends THREE.Texture>(key: string, factory: () => T): T {
    const existing = this.entries.get(key);
    if (existing) return existing as T;
    const created = factory();
    this.entries.set(key, created);
    return created;
  }

  delete(key: string): boolean {
    const existing = this.entries.get(key);
    if (!existing) return false;
    this.entries.delete(key);
    existing.dispose();
    return true;
  }

  disposeAll(): void {
    for (const tex of this.entries.values()) {
      tex.dispose();
    }
    this.entries.clear();
  }
}

/**
 * Dispose geometries, materials, non-borrowed textures, and skeletons under `root`.
 * Call `outline.detach(root)` or `outline.dispose()` BEFORE invoking this helper so
 * `SolavisSilhouetteOutlineController` does not keep references to disposed buffers.
 */
export function disposeSolavisObject3DGpuResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    const ud = obj.userData as { solavisOutline?: boolean } | undefined;
    if (ud?.solavisOutline === true) return;
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      skeletons.add(obj.skeleton);
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        materials.add(mat);
        const hairMeta = (mat.userData as { solavisHair?: { ownsTextures?: boolean } } | undefined)
          ?.solavisHair;
        if (hairMeta?.ownsTextures === false) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    }
  });
  for (const skel of skeletons) skel.dispose();
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

export function normalizeSolavisImportedMaterials(
  root: THREE.Object3D,
  options: {
    readonly maxAnisotropy?: number;
    readonly envMapIntensity?: number;
  } = {},
): void {
  const aniso = typeof options.maxAnisotropy === 'number' ? Math.max(1, options.maxAnisotropy) : undefined;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        if (typeof options.envMapIntensity === 'number') {
          mat.envMapIntensity = options.envMapIntensity;
        }
        if (aniso) {
          for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) {
            if (tex) tex.anisotropy = Math.min(aniso, Math.max(1, tex.anisotropy || aniso));
          }
        }
      }
    }
  });
}

export interface SolavisMaterialSnapshot {
  readonly material: THREE.Material;
  readonly color: THREE.Color | null;
  readonly roughness: number | null;
  readonly metalness: number | null;
  readonly envMapIntensity: number | null;
}

export function captureSolavisMaterialSnapshots(root: THREE.Object3D): SolavisMaterialSnapshot[] {
  const seen = new Set<THREE.Material>();
  const snapshots: SolavisMaterialSnapshot[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      const rec = mat as THREE.Material & {
        color?: THREE.Color;
        roughness?: number;
        metalness?: number;
        envMapIntensity?: number;
      };
      snapshots.push({
        material: mat,
        color: rec.color instanceof THREE.Color ? rec.color.clone() : null,
        roughness: typeof rec.roughness === 'number' ? rec.roughness : null,
        metalness: typeof rec.metalness === 'number' ? rec.metalness : null,
        envMapIntensity: typeof rec.envMapIntensity === 'number' ? rec.envMapIntensity : null,
      });
    }
  });
  return snapshots;
}

export function restoreSolavisMaterialSnapshots(
  snapshots: readonly SolavisMaterialSnapshot[],
): void {
  for (const snap of snapshots) {
    const rec = snap.material as THREE.Material & {
      color?: THREE.Color;
      roughness?: number;
      metalness?: number;
      envMapIntensity?: number;
      needsUpdate: boolean;
    };
    if (snap.color && rec.color instanceof THREE.Color) {
      rec.color.copy(snap.color);
    }
    if (snap.roughness !== null && typeof rec.roughness === 'number') {
      rec.roughness = snap.roughness;
    }
    if (snap.metalness !== null && typeof rec.metalness === 'number') {
      rec.metalness = snap.metalness;
    }
    if (snap.envMapIntensity !== null && typeof rec.envMapIntensity === 'number') {
      rec.envMapIntensity = snap.envMapIntensity;
    }
    rec.needsUpdate = true;
  }
}
