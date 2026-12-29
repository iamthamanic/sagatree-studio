/**
 * atlas-three-ibl — CC0-1.0 Poly Haven sky/sun HDRI Image-Based Lighting loader.
 * Location: src/infrastructure/world/atlas-three/atlas-three-ibl.ts
 *
 * Delegates HDRI loading & PMREM conversion to Solavis Engine (`../../solavis-engine`).
 */
import type * as THREE from 'three';
import { createSolavisHdriIblController, type SolavisHdriIblController } from '../../solavis-engine';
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

export function createAtlasThreeIblController(
  fallbackEnvMap: THREE.Texture,
  fallbackEnvTarget?: THREE.WebGLRenderTarget | null,
): AtlasThreeIblController {
  const controller: SolavisHdriIblController = createSolavisHdriIblController({
    hdriUrl: ATLAS_CC0_SKY_HDRI_URL,
    fallbackEnvMap,
    fallbackEnvTarget,
  });

  const syncLightingMode = (
    scene: THREE.Scene,
    mode: AtlasThreeLightingMode,
    indoor: boolean,
  ): void => {
    if (indoor) {
      controller.setIntensity(scene, 0.72);
    } else if (mode === 'night') {
      controller.setIntensity(scene, 0.34);
    } else if (mode === 'evening') {
      controller.setIntensity(scene, 0.85);
    } else {
      controller.setIntensity(scene, 1.05);
    }
  };

  return {
    loadHdri: (renderer, scene, onReady) => controller.loadHdri(renderer, scene, onReady),
    syncLightingMode,
    isHdriLoaded: () => controller.isHdriLoaded(),
    dispose: (scene) => controller.dispose(scene),
  };
}
