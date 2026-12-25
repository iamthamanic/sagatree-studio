/**
 * pbr-textures — ATL3-M01 (#1297) deterministic procedural PBR texture synthesis.
 * Location: src/infrastructure/world/atlas-three/pbr-textures.ts
 *
 * Infrastructure layer (Three.js + browser Canvas / headless DataTexture).
 * Delegates deterministic seamless albedo, Sobel normal, roughness, and height
 * buffer synthesis to `src/domains/world/atlas` (`synthesizeProceduralPbrBuffers`),
 * wrapping outputs into `CanvasTexture` in browser DOM contexts or `DataTexture`
 * in headless Node environments.
 */
import * as THREE from 'three';
import {
  ATLAS_PBR_SURFACE_KINDS,
  synthesizeProceduralPbrBuffers,
  type AtlasPbrSurfaceKind,
} from '../../../domains/world/atlas';

export const ATLAS_PBR_KINDS = ATLAS_PBR_SURFACE_KINDS;

export type AtlasPbrKind = AtlasPbrSurfaceKind;

export type AtlasPbrTextureSet = {
  readonly map: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly rough: THREE.Texture;
  readonly height: THREE.Texture;
};

function createChannelTexture(
  data: Uint8ClampedArray,
  size: number,
  srgb: boolean,
  anisotropy: number,
): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      img.data.set(data);
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.flipY = false;
      tex.anisotropy = anisotropy;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
  }

  const tex = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function defaultSeedForKind(kind: AtlasPbrKind): number {
  return ATLAS_PBR_KINDS.indexOf(kind) * 97 + 13;
}

function synthesizeSurface(
  kind: AtlasPbrKind,
  size: number,
  anisotropy: number,
  seed: string | number,
): AtlasPbrTextureSet {
  const buffers = synthesizeProceduralPbrBuffers({
    kind,
    seed,
    size,
  });

  return {
    map: createChannelTexture(buffers.albedo, buffers.size, true, anisotropy),
    normal: createChannelTexture(buffers.normal, buffers.size, false, anisotropy),
    rough: createChannelTexture(buffers.roughness, buffers.size, false, anisotropy),
    height: createChannelTexture(buffers.heightRgba, buffers.size, false, anisotropy),
  };
}

export class AtlasPbrTextureLibrary {
  private readonly sets = new Map<string, AtlasPbrTextureSet>();

  constructor(
    private readonly size: number,
    private readonly anisotropy: number,
  ) {}

  get(kind: AtlasPbrKind, seed?: string | number): AtlasPbrTextureSet {
    const effectiveSeed = seed !== undefined ? seed : defaultSeedForKind(kind);
    const seedTag =
      typeof effectiveSeed === 'number'
        ? `n:${Number.isFinite(effectiveSeed) ? Math.trunc(effectiveSeed) : 0}`
        : `s:${effectiveSeed}`;
    const cacheKey = `${kind}|${seedTag}`;
    const cached = this.sets.get(cacheKey);
    if (cached) {
      this.sets.delete(cacheKey);
      this.sets.set(cacheKey, cached);
      return cached;
    }

    const created = synthesizeSurface(kind, this.size, this.anisotropy, effectiveSeed);
    this.sets.set(cacheKey, created);
    while (this.sets.size > 32) {
      const oldestKey = this.sets.keys().next().value;
      if (!oldestKey) break;
      const evicted = this.sets.get(oldestKey);
      this.sets.delete(oldestKey);
      if (evicted) {
        evicted.map.dispose();
        evicted.normal.dispose();
        evicted.rough.dispose();
        evicted.height.dispose();
      }
    }
    return created;
  }

  dispose(): void {
    for (const set of this.sets.values()) {
      set.map.dispose();
      set.normal.dispose();
      set.rough.dispose();
      set.height.dispose();
    }
    this.sets.clear();
  }
}
