/**
 * ktx2 — Shared KTX2 / Basis Universal texture loading for Solavis Engine.
 * Location: src/infrastructure/solavis-engine/ktx2.ts
 *
 * Owns the lazy Three.js KTX2Loader, GPU compressed-format detection and the
 * loader lifecycle (transcoder workers). Consumers register the active renderer
 * and unregister it on teardown; a loader that finishes loading after teardown
 * is disposed instead of being kept alive.
 */
import type * as THREE from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

let registeredRenderer: THREE.WebGLRenderer | null = null;
let loaderPromise: Promise<KTX2Loader | null> | null = null;
let activeLoader: KTX2Loader | null = null;
let generation = 0;

function releaseLoader(): void {
  generation += 1;
  activeLoader?.dispose();
  activeLoader = null;
  loaderPromise = null;
}

/** Register the renderer whose GPU capabilities decide the KTX2 transcode target. */
export function registerSolavisKtx2Renderer(renderer: THREE.WebGLRenderer): void {
  if (registeredRenderer === renderer) return;
  releaseLoader();
  registeredRenderer = renderer;
}

/** Unregister a renderer on teardown and dispose the shared KTX2 loader it used. */
export function unregisterSolavisKtx2Renderer(renderer: THREE.WebGLRenderer): void {
  if (registeredRenderer !== renderer) return;
  releaseLoader();
  registeredRenderer = null;
}

/** Resolve the shared KTX2 loader, or null when no renderer is registered or loading fails. */
export function getSolavisKtx2Loader(transcoderPath: string): Promise<KTX2Loader | null> {
  const renderer = registeredRenderer;
  if (!renderer) return Promise.resolve(null);
  if (!loaderPromise) {
    const startedAt = generation;
    loaderPromise = import('three/examples/jsm/loaders/KTX2Loader.js')
      .then((mod) => {
        const loader: KTX2Loader = new mod.KTX2Loader();
        if (startedAt !== generation || registeredRenderer !== renderer) {
          loader.dispose();
          return null;
        }
        loader.setTranscoderPath(transcoderPath);
        loader.detectSupport(renderer);
        activeLoader = loader;
        return loader;
      })
      .catch(() => null);
  }
  return loaderPromise;
}
