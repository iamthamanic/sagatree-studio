/**
 * avatar-creator-shader-hero-face — CC-10A adapter for baked Meshy-7.5 / artist hero face presets.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts
 *
 * Delegates Shrinkwrap delta application to `SolavisHeroFaceController` via the public Solavis
 * barrel (`src/infrastructure/solavis-engine/index.ts`) and loads an optional feathered RGBA face
 * albedo overlay (`/assets/avatars/species/hero-faces/<slug>-face-albedo.webp`) strictly for
 * allowlisted `HeroFacePresetId` slugs.
 */
import type { Material, MeshStandardMaterial, Object3D, Texture } from 'three';
import { isHeroFacePresetId, type HeroFacePresetId } from '../../../domains/character/avatar';
import { SolavisHeroFaceController } from '../../solavis-engine';

export function drawHeroFaceLipCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  safeSkinHex: string,
  heroFaceImg: HTMLImageElement,
  heroDetail: number,
): void {
  ctx.fillStyle = safeSkinHex;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = Math.max(0, Math.min(1, heroDetail));
  ctx.drawImage(heroFaceImg, 0, 0, size, size);
  ctx.globalAlpha = 1;
}

export function applyHeroFaceLipMaterials(lipMaterials: readonly Material[], lipAlbedoTex: Texture): void {
  for (const mat of lipMaterials) {
    const m = mat as MeshStandardMaterial & { shadeMultiplyTexture?: Texture | null };
    if (m.color) m.color.set('#ffffff');
    m.map = lipAlbedoTex;
    if ('shadeMultiplyTexture' in m) m.shadeMultiplyTexture = lipAlbedoTex;
    m.roughness = 0.42;
    m.metalness = 0;
    m.needsUpdate = true;
  }
}

export function resolveHeroFaceDeltaUrl(presetId: HeroFacePresetId): string {
  if (!isHeroFacePresetId(presetId)) {
    throw new Error(`Unsupported heroFacePresetId: ${String(presetId)}`);
  }
  return `/assets/avatars/species/hero-faces/${presetId}-face-delta.json`;
}

export function resolveHeroFaceAlbedoUrl(presetId: HeroFacePresetId): string {
  if (!isHeroFacePresetId(presetId)) {
    throw new Error(`Unsupported heroFacePresetId: ${String(presetId)}`);
  }
  return `/assets/avatars/species/hero-faces/${presetId}-face-albedo.webp`;
}

export class AvatarHeroFaceRuntime {
  private readonly deltaController = new SolavisHeroFaceController();
  private readonly albedoImages = new Map<string, HTMLImageElement>();
  private readonly failedUrls = new Set<string>();
  private activePresetId: HeroFacePresetId | null = null;
  private disposed = false;

  bind(root: Object3D | null, eyeBoneNodes?: { left?: Object3D | null; right?: Object3D | null }): void {
    this.deltaController.bind(root, eyeBoneNodes);
  }

  registerEyebrowRoot(root: Object3D): void {
    this.deltaController.registerEyebrowRoot(root);
  }

  unregisterEyebrowRoot(root: Object3D): void {
    this.deltaController.unregisterEyebrowRoot(root);
  }

  applyAaaMaterialOverrides(): void {
    this.deltaController.applyAaaMaterialOverrides();
  }

  /**
   * Ensure delta JSON and feathered albedo WebP are fetched & applied for `presetId`.
   * Scales residual geometry & returned albedo by `detailStrength` (`0..1`).
   */
  syncPreset(
    presetId: HeroFacePresetId | undefined,
    onReady?: () => void,
    detailStrength = 1,
  ): HTMLImageElement | null {
    if (this.disposed) return null;
    const clampedStrength = Number.isFinite(detailStrength) ? Math.max(0, Math.min(1, detailStrength)) : 1;
    this.deltaController.setDetailStrength(clampedStrength);
    const next = presetId && isHeroFacePresetId(presetId) ? presetId : null;
    if (!next) {
      if (this.activePresetId !== null) {
        this.activePresetId = null;
        this.deltaController.applyUrl(null);
      }
      return null;
    }
    this.activePresetId = next;
    this.deltaController.applyUrl(resolveHeroFaceDeltaUrl(next), () => {
      if (!this.disposed && this.activePresetId === next) onReady?.();
    });
    if (clampedStrength <= 1e-4) return null;
    return this.ensureAlbedoImage(resolveHeroFaceAlbedoUrl(next), next, onReady);
  }

  private ensureAlbedoImage(
    url: string,
    presetId: HeroFacePresetId,
    onReady?: () => void,
  ): HTMLImageElement | null {
    if (typeof Image === 'undefined' || this.failedUrls.has(url)) return null;
    const hit = this.albedoImages.get(url);
    if (hit) {
      return hit.complete && hit.naturalWidth > 0 ? hit : null;
    }
    const img = new Image();
    img.onload = () => {
      if (!this.disposed && this.activePresetId === presetId && this.albedoImages.get(url) === img) {
        onReady?.();
      }
    };
    img.onerror = () => {
      img.onload = null;
      img.onerror = null;
      this.albedoImages.delete(url);
      this.failedUrls.add(url);
    };
    img.src = url;
    this.albedoImages.set(url, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  reset(): void {
    this.activePresetId = null;
    this.deltaController.applyUrl(null);
    this.failedUrls.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.activePresetId = null;
    this.deltaController.dispose();
    for (const img of this.albedoImages.values()) {
      img.onload = null;
      img.onerror = null;
    }
    this.albedoImages.clear();
    this.failedUrls.clear();
  }
}
