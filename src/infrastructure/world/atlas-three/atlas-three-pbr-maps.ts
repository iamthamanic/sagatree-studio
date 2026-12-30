/**
 * atlas-three-pbr-maps — Browser-safe CC0-1.0 Poly Haven PBR ground/interior texture loader.
 * Location: src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts
 *
 * Infrastructure layer (Three.js only — NO React, NO DOM-unsafe crash in Node headless tests).
 * Loads 512×512 WebP albedo/normal/roughness triplets from `/assets/atlas/pbr/` (CC0-1.0,
 * see `public/assets/atlas/pbr/PROVENANCE.md`). Returns `null` in Node/headless environments
 * and fails silently on network errors so procedural fallbacks always remain active.
 */
import * as THREE from 'three';

export const ATLAS_CC0_PBR_KINDS = [
  'grass',
  'forest',
  'sand',
  'rock',
  'snow',
  'cobble',
  'wood',
  'bark',
] as const;

export type AtlasCc0PbrKind = (typeof ATLAS_CC0_PBR_KINDS)[number];

export type AtlasCc0PbrMaps = {
  readonly diff: THREE.Texture;
  readonly nor: THREE.Texture;
  readonly rough: THREE.Texture;
};

type CachedEntry = {
  readonly maps: AtlasCc0PbrMaps;
  readonly pending: { remaining: number; failed: boolean; callbacks: Array<() => void> };
  ready: boolean;
};

function canLoadBrowserTextures(): boolean {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

function configureTexture(tex: THREE.Texture, srgb: boolean, anisotropy: number): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export class AtlasThreePbrMapCache {
  private readonly cache = new Map<AtlasCc0PbrKind, CachedEntry>();
  private readonly retiredTextures: THREE.Texture[] = [];
  private readonly loader: THREE.TextureLoader | null;
  private disposed = false;

  constructor(private readonly anisotropy = 4) {
    this.loader = canLoadBrowserTextures() ? new THREE.TextureLoader() : null;
  }

  /**
   * Request a CC0 PBR texture set for `kind`. Returns `null` in headless Node environments.
   * Calls `onReady()` once all 3 channels (`diff`, `nor`, `rough`) finish loading cleanly.
   */
  loadSet(kind: AtlasCc0PbrKind, onReady?: () => void): AtlasCc0PbrMaps | null {
    if (this.disposed || !this.loader) return null;
    const existing = this.cache.get(kind);
    if (existing) {
      if (existing.ready) {
        onReady?.();
      } else if (onReady && !existing.pending.failed) {
        existing.pending.callbacks.push(onReady);
      }
      return existing.maps;
    }

    const pending: CachedEntry['pending'] = {
      remaining: 3,
      failed: false,
      callbacks: onReady ? [onReady] : [],
    };
    const settle = (ok: boolean): void => {
      if (this.disposed) return;
      if (!ok) {
        pending.failed = true;
        pending.callbacks.length = 0;
        const failedEntry = this.cache.get(kind);
        if (failedEntry && failedEntry.pending === pending) {
          // Defer GPU disposal until cache dispose() so live-bound placeholders never go black mid-frame.
          this.retiredTextures.push(failedEntry.maps.diff, failedEntry.maps.nor, failedEntry.maps.rough);
          this.cache.delete(kind);
        }
        return;
      }
      pending.remaining -= 1;
      if (pending.remaining <= 0 && !pending.failed) {
        const current = this.cache.get(kind);
        if (current) current.ready = true;
        const cbs = pending.callbacks.splice(0, pending.callbacks.length);
        for (const cb of cbs) cb();
      }
    };

    const base = `/assets/atlas/pbr/${kind}`;
    const diff = configureTexture(
      this.loader.load(
        `${base}_diff.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      true,
      this.anisotropy,
    );
    const nor = configureTexture(
      this.loader.load(
        `${base}_nor.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      false,
      this.anisotropy,
    );
    const rough = configureTexture(
      this.loader.load(
        `${base}_rough.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      false,
      this.anisotropy,
    );

    const maps: AtlasCc0PbrMaps = { diff, nor, rough };
    this.cache.set(kind, { maps, pending, ready: false });
    return maps;
  }

  isReady(kind: AtlasCc0PbrKind): boolean {
    return this.cache.get(kind)?.ready === true;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    for (const entry of this.cache.values()) {
      entry.maps.diff.needsUpdate = true;
      entry.maps.nor.needsUpdate = true;
      entry.maps.rough.needsUpdate = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.cache.values()) {
      entry.pending.callbacks.length = 0;
      entry.maps.diff.dispose();
      entry.maps.nor.dispose();
      entry.maps.rough.dispose();
    }
    this.cache.clear();
    for (const tex of this.retiredTextures) tex.dispose();
    this.retiredTextures.length = 0;
  }
}
