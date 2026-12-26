/**
 * atlas-three-ibl — CC0-1.0 Poly Haven sky/sun HDRI Image-Based Lighting loader.
 * Location: src/infrastructure/world/atlas-three/atlas-three-ibl.ts
 *
 * Loads `/assets/atlas/env/puresky_1k.hdr` via Three.js `HDRLoader` + `PMREMGenerator`
 * asynchronously in browser environments, replaces the initial procedural fallback envMap
 * cleanly (disposing it), and modulates `scene.environmentIntensity` per lighting mode.
 * Fails silently in Node/headless or network outage so the procedural envMap stays active.
 */
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export const ATLAS_CC0_SKY_HDRI_URL = '/assets/atlas/env/puresky_1k.hdr' as const;

export type AtlasThreeIblController = {
  loadHdri: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    onReady?: () => void,
  ) => void;
  syncLightingMode: (
    scene: THREE.Scene,
    mode: AtlasThreeLightingMode,
    indoor: boolean,
  ) => void;
  isHdriLoaded: () => boolean;
  dispose: (scene?: THREE.Scene) => void;
};

function canLoadHdriInEnv(): boolean {
  return typeof window !== 'undefined' && typeof fetch === 'function';
}

export function createAtlasThreeIblController(
  fallbackEnvMap: THREE.Texture,
): AtlasThreeIblController {
  let hdriEnvTex: THREE.Texture | null = null;
  let activeFallback: THREE.Texture | null = fallbackEnvMap;
  let loadStarted = false;
  let disposed = false;

  const syncLightingMode = (
    scene: THREE.Scene,
    mode: AtlasThreeLightingMode,
    indoor: boolean,
  ): void => {
    if (indoor) {
      scene.environmentIntensity = 0.72;
    } else if (mode === 'night') {
      scene.environmentIntensity = 0.34;
    } else if (mode === 'evening') {
      scene.environmentIntensity = 0.85;
    } else {
      scene.environmentIntensity = 1.05;
    }
  };

  const loadHdri = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    onReady?: () => void,
  ): void => {
    if (disposed || loadStarted || !canLoadHdriInEnv()) return;
    loadStarted = true;
    const loader = new HDRLoader();
    loader.load(
      ATLAS_CC0_SKY_HDRI_URL,
      (hdrData) => {
        if (disposed) {
          hdrData.dispose();
          return;
        }
        try {
          hdrData.mapping = THREE.EquirectangularReflectionMapping;
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const envRT = pmrem.fromEquirectangular(hdrData);
          hdrData.dispose();
          pmrem.dispose();
          hdriEnvTex = envRT.texture;
          scene.environment = hdriEnvTex;
          if (activeFallback) {
            activeFallback.dispose();
            activeFallback = null;
          }
          onReady?.();
        } catch {
          hdrData.dispose();
        }
      },
      undefined,
      () => {
        // Offline / missing HDRI keeps the procedural envMap active without console spam.
      },
    );
  };

  const dispose = (scene?: THREE.Scene): void => {
    if (disposed) return;
    disposed = true;
    if (scene && (scene.environment === hdriEnvTex || scene.environment === activeFallback)) {
      scene.environment = null;
    }
    if (hdriEnvTex) {
      hdriEnvTex.dispose();
      hdriEnvTex = null;
    }
    if (activeFallback) {
      activeFallback.dispose();
      activeFallback = null;
    }
  };

  return {
    loadHdri,
    syncLightingMode,
    isHdriLoaded: () => hdriEnvTex !== null,
    dispose,
  };
}
