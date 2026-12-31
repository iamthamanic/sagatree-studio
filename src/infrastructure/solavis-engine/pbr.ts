/**
 * pbr — Shared PBR texture cache, GPU resource disposal, imported material normalization,
 * and PBR <-> MToon snapshot/restore helpers for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/pbr.ts
 */
import * as THREE from 'three';

export interface SolavisTextureImageLike {
  readonly width?: number;
  readonly height?: number;
  readonly naturalWidth?: number;
  readonly naturalHeight?: number;
  readonly videoWidth?: number;
  readonly videoHeight?: number;
}

export type SolavisTextureDownscaler = (
  image: unknown,
  targetWidth: number,
  targetHeight: number,
) => unknown;

export interface SolavisTextureCacheOptions {
  readonly vramBudgetMb?: number;
  readonly maxTextureSize?: number;
  readonly downscaleImage?: SolavisTextureDownscaler;
}

export interface SolavisTextureBudgetReport {
  readonly estimatedBytes: number;
  readonly budgetBytes: number;
  readonly downscaledCount: number;
  readonly evictedTextureCount: number;
}

const SECONDARY_TEXTURE_SLOTS = [
  'aoMap',
  'bumpMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'lightMap',
  'emissiveMap',
  'metalnessMap',
  'roughnessMap',
  'normalMap',
  'alphaMap',
] as const;

const BUDGETED_TEXTURE_SLOTS = ['map', ...SECONDARY_TEXTURE_SLOTS] as const;
type BudgetedTextureSlot = (typeof BUDGETED_TEXTURE_SLOTS)[number];

function readTextureDimensions(texture: THREE.Texture): { width: number; height: number } | null {
  const image = texture.image as SolavisTextureImageLike | null | undefined;
  if (!image || typeof image !== 'object') return null;
  const width = image.naturalWidth || image.videoWidth || image.width || 0;
  const height = image.naturalHeight || image.videoHeight || image.height || 0;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

function defaultDownscaleImage(
  image: unknown,
  targetWidth: number,
  targetHeight: number,
): unknown {
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(image as CanvasImageSource, 0, 0, targetWidth, targetHeight);
        return canvas;
      }
    }
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(image as CanvasImageSource, 0, 0, targetWidth, targetHeight);
        return canvas;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function estimateSolavisTextureBytes(texture: THREE.Texture): number {
  const dims = readTextureDimensions(texture);
  if (!dims) return 0;
  const mipFactor = texture.generateMipmaps === false ? 1 : 4 / 3;
  return Math.round(dims.width * dims.height * 4 * mipFactor);
}

export function enforceSolavisTextureMaxSize(
  texture: THREE.Texture,
  maxTextureSize: number,
  downscaleImage?: SolavisTextureDownscaler,
): boolean {
  if (!Number.isFinite(maxTextureSize) || maxTextureSize < 64) return false;
  const dims = readTextureDimensions(texture);
  if (!dims) return false;
  const largestSide = Math.max(dims.width, dims.height);
  if (largestSide <= maxTextureSize) return false;
  const scale = maxTextureSize / largestSide;
  const targetWidth = Math.max(1, Math.round(dims.width * scale));
  const targetHeight = Math.max(1, Math.round(dims.height * scale));
  const scaler = downscaleImage ?? defaultDownscaleImage;
  const scaled = scaler(texture.image, targetWidth, targetHeight);
  if (!scaled) return false;
  texture.image = scaled;
  texture.needsUpdate = true;
  return true;
}

function toBudgetBytes(vramBudgetMb?: number): number | null {
  if (typeof vramBudgetMb !== 'number' || !Number.isFinite(vramBudgetMb) || vramBudgetMb <= 0) {
    return null;
  }
  return Math.round(vramBudgetMb * 1024 * 1024);
}

export class SolavisTextureCache {
  private readonly entries = new Map<string, THREE.Texture>();
  private readonly entryBytes = new Map<string, number>();
  private totalBytes = 0;
  private vramBudgetBytes: number | null;
  private maxTextureSize: number | null;
  private downscaleImage?: SolavisTextureDownscaler;

  constructor(options: SolavisTextureCacheOptions = {}) {
    this.vramBudgetBytes = toBudgetBytes(options.vramBudgetMb);
    this.maxTextureSize =
      typeof options.maxTextureSize === 'number' && Number.isFinite(options.maxTextureSize)
        ? options.maxTextureSize
        : null;
    this.downscaleImage = options.downscaleImage;
  }

  get size(): number {
    return this.entries.size;
  }

  getEstimatedBytes(): number {
    return this.totalBytes;
  }

  getVramBudgetBytes(): number | null {
    return this.vramBudgetBytes;
  }

  setLimits(options: SolavisTextureCacheOptions): void {
    if ('vramBudgetMb' in options) {
      this.vramBudgetBytes = toBudgetBytes(options.vramBudgetMb);
    }
    if ('maxTextureSize' in options) {
      this.maxTextureSize =
        typeof options.maxTextureSize === 'number' && Number.isFinite(options.maxTextureSize)
          ? options.maxTextureSize
          : null;
    }
    if ('downscaleImage' in options) {
      this.downscaleImage = options.downscaleImage;
    }
    this.evictOverBudget();
  }

  private touch(key: string, texture: THREE.Texture): void {
    const bytes = this.entryBytes.get(key) ?? 0;
    this.entries.delete(key);
    this.entryBytes.delete(key);
    this.entries.set(key, texture);
    this.entryBytes.set(key, bytes);
  }

  private evictOverBudget(protectedKey?: string): void {
    if (this.vramBudgetBytes === null) return;
    while (this.totalBytes > this.vramBudgetBytes && this.entries.size > 1) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined || oldestKey === protectedKey) break;
      this.delete(oldestKey);
    }
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): THREE.Texture | undefined {
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    this.touch(key, existing);
    return existing;
  }

  getOrCreate<T extends THREE.Texture>(key: string, factory: () => T): T {
    const existing = this.entries.get(key);
    if (existing) {
      this.touch(key, existing);
      return existing as T;
    }
    const created = factory();
    if (this.maxTextureSize !== null) {
      enforceSolavisTextureMaxSize(created, this.maxTextureSize, this.downscaleImage);
    }
    const bytes = estimateSolavisTextureBytes(created);
    this.entries.set(key, created);
    this.entryBytes.set(key, bytes);
    this.totalBytes += bytes;
    this.evictOverBudget(key);
    return created;
  }

  delete(key: string): boolean {
    const existing = this.entries.get(key);
    if (!existing) return false;
    const bytes = this.entryBytes.get(key) ?? 0;
    this.entries.delete(key);
    this.entryBytes.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - bytes);
    existing.dispose();
    return true;
  }

  disposeAll(): void {
    for (const tex of this.entries.values()) {
      tex.dispose();
    }
    this.entries.clear();
    this.entryBytes.clear();
    this.totalBytes = 0;
  }
}

export function applySolavisTextureBudget(
  root: THREE.Object3D,
  options: {
    readonly maxTextureSize: number;
    readonly vramBudgetMb: number;
    readonly downscaleImage?: SolavisTextureDownscaler;
  },
): SolavisTextureBudgetReport {
  const budgetBytes = toBudgetBytes(options.vramBudgetMb) ?? 0;
  const textures = new Set<THREE.Texture>();
  const refsByTexture = new Map<
    THREE.Texture,
    Array<{ material: THREE.Material; slot: BudgetedTextureSlot }>
  >();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      const rec = mat as unknown as Record<string, unknown>;
      for (const slot of BUDGETED_TEXTURE_SLOTS) {
        const value = rec[slot];
        if (!(value instanceof THREE.Texture)) continue;
        textures.add(value);
        const list = refsByTexture.get(value) ?? [];
        list.push({ material: mat, slot });
        refsByTexture.set(value, list);
      }
    }
  });

  let downscaledCount = 0;
  if (Number.isFinite(options.maxTextureSize) && options.maxTextureSize >= 64) {
    for (const tex of textures) {
      if (enforceSolavisTextureMaxSize(tex, options.maxTextureSize, options.downscaleImage)) {
        downscaledCount += 1;
      }
    }
  }

  const computeEstimatedBytes = (): number => {
    let sum = 0;
    for (const tex of textures) {
      sum += estimateSolavisTextureBytes(tex);
    }
    return sum;
  };

  let estimatedBytes = computeEstimatedBytes();
  let evictedTextureCount = 0;

  while (budgetBytes > 0 && estimatedBytes > budgetBytes) {
    let largestTex: THREE.Texture | null = null;
    let largestSide = 0;
    for (const tex of textures) {
      const dims = readTextureDimensions(tex);
      if (!dims) continue;
      const side = Math.max(dims.width, dims.height);
      if (side > 256 && side > largestSide) {
        largestSide = side;
        largestTex = tex;
      }
    }
    if (!largestTex) break;
    const nextCap = Math.max(256, Math.floor(largestSide / 2));
    if (!enforceSolavisTextureMaxSize(largestTex, nextCap, options.downscaleImage)) break;
    downscaledCount += 1;
    estimatedBytes = computeEstimatedBytes();
  }

  if (budgetBytes > 0 && estimatedBytes > budgetBytes) {
    for (const slot of SECONDARY_TEXTURE_SLOTS) {
      if (estimatedBytes <= budgetBytes) break;
      for (const [tex, refs] of [...refsByTexture.entries()]) {
        if (estimatedBytes <= budgetBytes) break;
        const remainingRefs: Array<{ material: THREE.Material; slot: BudgetedTextureSlot }> = [];
        let detachedAny = false;
        for (const ref of refs) {
          if (ref.slot === slot) {
            const rec = ref.material as unknown as Record<string, unknown>;
            rec[slot] = null;
            ref.material.needsUpdate = true;
            detachedAny = true;
          } else {
            remainingRefs.push(ref);
          }
        }
        if (!detachedAny) continue;
        if (remainingRefs.length === 0) {
          refsByTexture.delete(tex);
          textures.delete(tex);
          tex.dispose();
          evictedTextureCount += 1;
          estimatedBytes = computeEstimatedBytes();
        } else {
          refsByTexture.set(tex, remainingRefs);
        }
      }
    }
  }

  return {
    estimatedBytes,
    budgetBytes,
    downscaledCount,
    evictedTextureCount,
  };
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
    readonly maxTextureSize?: number;
    readonly vramBudgetMb?: number;
    readonly downscaleImage?: SolavisTextureDownscaler;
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
  if (typeof options.maxTextureSize === 'number' || typeof options.vramBudgetMb === 'number') {
    applySolavisTextureBudget(root, {
      maxTextureSize: options.maxTextureSize ?? Number.POSITIVE_INFINITY,
      vramBudgetMb: options.vramBudgetMb ?? 0,
      downscaleImage: options.downscaleImage,
    });
  }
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
