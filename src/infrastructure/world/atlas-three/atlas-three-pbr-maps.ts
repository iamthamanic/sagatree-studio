/**
 * atlas-three-pbr-maps — Browser-safe CC0-1.0 Poly Haven & MapSynth PBR ground/interior texture loader.
 * Location: src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts
 *
 * Infrastructure layer (Three.js only — NO React, NO DOM-unsafe crash in Node headless tests).
 * Loads 512×512 WebP albedo/normal/roughness triplets from `/assets/atlas/pbr/` (CC0-1.0,
 * see `public/assets/atlas/pbr/PROVENANCE.md`). Returns `null` in Node/headless environments
 * and fails silently on network errors so procedural fallbacks always remain active.
 *
 * Supports optional spike/benchmark overrides (`?pbrWorkshopDir=...&pbrWorkshopFormat=webp|ktx2`)
 * including lazy-loaded Three.js `KTX2Loader` for Basis Universal / UASTC GPU-compressed textures.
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
  diff: THREE.Texture;
  nor: THREE.Texture;
  rough: THREE.Texture;
};

type PbrWorkshopOverride = {
  readonly dir: string;
  readonly format: 'webp' | 'ktx2';
  readonly rockKey: string;
  readonly transcoderPath: string;
  readonly kinds: ReadonlySet<AtlasCc0PbrKind>;
};

type Ktx2LoaderLike = {
  setTranscoderPath: (path: string) => Ktx2LoaderLike;
  detectSupport: (renderer: THREE.WebGLRenderer) => Ktx2LoaderLike;
  load: (
    url: string,
    onLoad: (tex: THREE.CompressedTexture) => void,
    onProgress?: (ev: ProgressEvent) => void,
    onError?: (err: unknown) => void,
  ) => void;
};

let sharedKtx2Renderer: THREE.WebGLRenderer | null = null;
let sharedKtx2LoaderPromise: Promise<Ktx2LoaderLike | null> | null = null;

/** Register the active WebGLRenderer so optional KTX2 workshop loads can detect GPU formats. */
export function setAtlasPbrKtx2Renderer(renderer: THREE.WebGLRenderer | null): void {
  if (sharedKtx2Renderer !== renderer) {
    sharedKtx2Renderer = renderer;
    sharedKtx2LoaderPromise = null;
  }
}

function getSharedKtx2Loader(transcoderPath: string): Promise<Ktx2LoaderLike | null> {
  if (!sharedKtx2Renderer) return Promise.resolve(null);
  if (!sharedKtx2LoaderPromise) {
    const renderer = sharedKtx2Renderer;
    sharedKtx2LoaderPromise = import('three/examples/jsm/loaders/KTX2Loader.js')
      .then((mod) => {
        const loader = new mod.KTX2Loader() as unknown as Ktx2LoaderLike;
        loader.setTranscoderPath(transcoderPath);
        loader.detectSupport(renderer);
        return loader;
      })
      .catch(() => null);
  }
  return sharedKtx2LoaderPromise;
}

function resolveWorkshopOverride(): PbrWorkshopOverride | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    let stored: Record<string, string> | null = null;
    try {
      const raw = window.sessionStorage?.getItem('sagatree:pbr-workshop');
      if (raw) stored = JSON.parse(raw) as Record<string, string>;
    } catch {
      stored = null;
    }
    const rawDir = (params.get('pbrWorkshopDir') ?? stored?.dir ?? '').trim();
    if (!rawDir) return null;
    if (!/^\/(assets|workshop-assets)\/[a-zA-Z0-9/_-]+$/.test(rawDir)) return null;
    const rawFmt = (params.get('pbrWorkshopFormat') ?? stored?.format ?? '').trim().toLowerCase();
    const format: 'webp' | 'ktx2' = rawFmt === 'ktx2' ? 'ktx2' : 'webp';
    const rawRock = (params.get('pbrWorkshopRockKey') ?? stored?.rockKey ?? '').trim() || 'rock';
    const rockKey = /^[a-z0-9_-]+$/.test(rawRock) ? rawRock : 'rock';
    const rawTranscoder = (params.get('pbrWorkshopTranscoder') ?? stored?.transcoderPath ?? '').trim() || '/basis/';
    const transcoderPath = /^\/[a-zA-Z0-9/_-]+\/$/.test(rawTranscoder) ? rawTranscoder : '/basis/';
    return {
      dir: rawDir.replace(/\/+$/, ''),
      format,
      rockKey,
      transcoderPath,
      kinds: new Set<AtlasCc0PbrKind>(['cobble', 'rock', 'forest']),
    };
  } catch {
    return null;
  }
}

type CachedEntry = {
  readonly maps: AtlasCc0PbrMaps;
  readonly pending: { remaining: number; failed: boolean; callbacks: Array<() => void> };
  ready: boolean;
  readonly listeners: Array<() => void>;
};

function canLoadBrowserTextures(): boolean {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

function configureTexture<T extends THREE.Texture>(tex: T, srgb: boolean, anisotropy: number): T {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (!(tex instanceof THREE.CompressedTexture)) {
    tex.generateMipmaps = true;
  }
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class AtlasThreePbrMapCache {
  private readonly cache = new Map<AtlasCc0PbrKind, CachedEntry>();
  private readonly earlyListeners = new Map<AtlasCc0PbrKind, Array<() => void>>();
  private readonly retiredTextures: THREE.Texture[] = [];
  private readonly loader: THREE.TextureLoader | null;
  private disposed = false;

  constructor(private readonly anisotropy = 4) {
    this.loader = canLoadBrowserTextures() ? new THREE.TextureLoader() : null;
  }

  /**
   * Request a PBR texture set for `kind`. Returns `null` in headless Node environments.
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
        const listeners = current?.listeners.splice(0, current.listeners.length) ?? [];
        for (const listener of listeners) listener();
      }
    };

    const override = resolveWorkshopOverride();
    const useOverride = Boolean(override && override.kinds.has(kind));
    const filePrefix = useOverride && kind === 'rock' && override ? override.rockKey : kind;
    const base = useOverride && override ? `${override.dir}/${filePrefix}` : `/assets/atlas/pbr/${kind}`;

    if (useOverride && override?.format === 'ktx2') {
      const placeholder = (): THREE.DataTexture =>
        configureTexture(
          new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat),
          false,
          this.anisotropy,
        );
      const maps: AtlasCc0PbrMaps = {
        diff: placeholder(),
        nor: placeholder(),
        rough: placeholder(),
      };
      const created = { maps, pending, ready: false, listeners: [] as Array<() => void> };
      this.cache.set(kind, created);
      this.attachEarlyListeners(kind, created);

      void getSharedKtx2Loader(override.transcoderPath).then((ktx2) => {
        if (this.disposed) return;
        if (!ktx2) {
          settle(false);
          return;
        }
        const channels: ReadonlyArray<readonly ['diff' | 'nor' | 'rough', boolean]> = [
          ['diff', true],
          ['nor', false],
          ['rough', false],
        ];
        for (const [ch, srgb] of channels) {
          ktx2.load(
            `${base}_${ch}.ktx2`,
            (tex) => {
              if (this.disposed) {
                tex.dispose();
                return;
              }
              const old = maps[ch];
              this.retiredTextures.push(old);
              maps[ch] = configureTexture(tex, srgb, this.anisotropy);
              settle(true);
            },
            undefined,
            () => settle(false),
          );
        }
      });
      return maps;
    }

    const diff = configureTexture(
      this.loader.load(`${base}_diff.webp`, () => settle(true), undefined, () => settle(false)),
      true,
      this.anisotropy,
    );
    const nor = configureTexture(
      this.loader.load(`${base}_nor.webp`, () => settle(true), undefined, () => settle(false)),
      false,
      this.anisotropy,
    );
    const rough = configureTexture(
      this.loader.load(`${base}_rough.webp`, () => settle(true), undefined, () => settle(false)),
      false,
      this.anisotropy,
    );

    const maps: AtlasCc0PbrMaps = { diff, nor, rough };
    const created = { maps, pending, ready: false, listeners: [] as Array<() => void> };
      this.cache.set(kind, created);
      this.attachEarlyListeners(kind, created);
    return maps;
  }


  /**
   * Subscribe to the moment a set becomes ready.
   * KTX2 loads replace the placeholder texture objects, so consumers that copied
   * `maps.diff` / `nor` / `rough` into a material must rebind here.
   * WebP keeps stable texture objects; the callback is still safe.
   */
  watchSet(kind: AtlasCc0PbrKind, listener: () => void): void {
    const entry = this.cache.get(kind);
    if (!entry) {
      const queued = this.earlyListeners.get(kind) ?? [];
      queued.push(listener);
      this.earlyListeners.set(kind, queued);
      return;
    }
    if (entry.pending.failed) return;
    if (entry.ready) {
      listener();
      return;
    }
    entry.listeners.push(listener);
  }

  private attachEarlyListeners(kind: AtlasCc0PbrKind, entry: CachedEntry): void {
    const queued = this.earlyListeners.get(kind);
    if (!queued) return;
    this.earlyListeners.delete(kind);
    if (entry.ready) {
      for (const listener of queued) listener();
      return;
    }
    entry.listeners.push(...queued);
  }

  isReady(kind: AtlasCc0PbrKind): boolean {
    return this.cache.get(kind)?.ready === true;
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
