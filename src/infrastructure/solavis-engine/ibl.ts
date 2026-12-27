/**
 * ibl — Single PMREMGenerator / Image-Based Lighting owner for Solavis Engine (`#1461`).
 * Location: src/infrastructure/solavis-engine/ibl.ts
 *
 * Provides:
 * - Equirectangular procedural texture -> PMREM envMap conversion
 * - Offline-safe CC0 HDRI async loader with automatic fallback disposal
 * - Cached PMREM scene builder for studio presets (character & item previews)
 */
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export function createSolavisEquirectangularEnvMap(
  renderer: THREE.WebGLRenderer,
  sourceTexture: THREE.Texture,
): THREE.Texture {
  sourceTexture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const env = pmrem.fromEquirectangular(sourceTexture).texture;
    return env;
  } finally {
    sourceTexture.dispose();
    pmrem.dispose();
  }
}

export interface SolavisHdriIblController {
  loadHdri: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    onReady?: () => void,
  ) => void;
  isHdriLoaded: () => boolean;
  setIntensity: (scene: THREE.Scene, intensity: number) => void;
  dispose: (scene?: THREE.Scene) => void;
}

function canLoadHdriInEnv(): boolean {
  return typeof window !== 'undefined' && typeof fetch === 'function';
}

export function createSolavisHdriIblController(params: {
  readonly hdriUrl: string;
  readonly fallbackEnvMap: THREE.Texture;
}): SolavisHdriIblController {
  let hdriEnvTex: THREE.Texture | null = null;
  let activeFallback: THREE.Texture | null = params.fallbackEnvMap;
  let loadStarted = false;
  let disposed = false;

  const setIntensity = (scene: THREE.Scene, intensity: number): void => {
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = intensity;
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
      params.hdriUrl,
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
        // Offline / missing HDRI keeps the procedural fallback envMap active silently.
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
    isHdriLoaded: () => hdriEnvTex !== null,
    setIntensity,
    dispose,
  };
}

function disposeTempEnvScene(envScene: THREE.Scene): void {
  envScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry.dispose();
    if (Array.isArray(obj.material)) {
      for (const m of obj.material) m.dispose();
    } else {
      obj.material.dispose();
    }
  });
}

/**
 * Caches PMREM WebGLRenderTargets generated from lightweight procedural softbox scenes.
 * 100% offline (zero CDN HDRIs) with strict disposal & context-loss recovery.
 */
export class SolavisSceneIblCache<TKey extends string = string> {
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private readonly targets = new Map<TKey, THREE.WebGLRenderTarget>();
  private activeKey: TKey | null = null;
  private failed = false;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly buildScene: (key: TKey) => THREE.Scene,
    private readonly options: {
      readonly sigma?: number;
      readonly near?: number;
      readonly far?: number;
      readonly position?: THREE.Vector3;
    } = {},
  ) {}

  apply(scene: THREE.Scene, key: TKey, intensity?: number): boolean {
    if (this.disposed || this.failed) return false;
    let target = this.targets.get(key);
    if (!target) {
      try {
        if (!this.pmremGenerator) {
          this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        }
        const envScene = this.buildScene(key);
        try {
          target = this.pmremGenerator.fromScene(
            envScene,
            this.options.sigma ?? 0.04,
            this.options.near ?? 0.1,
            this.options.far ?? 100,
            this.options.position ? { position: this.options.position } : undefined,
          );
          this.targets.set(key, target);
        } finally {
          disposeTempEnvScene(envScene);
        }
      } catch {
        this.pmremGenerator?.dispose();
        this.pmremGenerator = null;
        this.failed = true;
        scene.environment = null;
        return false;
      }
    }
    if (this.activeKey !== key || scene.environment !== target.texture) {
      scene.environment = target.texture;
      this.activeKey = key;
    }
    if (typeof intensity === 'number' && 'environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = intensity;
    }
    return true;
  }

  handleContextLost(scene?: THREE.Scene): void {
    if (this.disposed) return;
    this.releaseResources(scene);
  }

  handleContextRestored(scene?: THREE.Scene): void {
    if (this.disposed) return;
    this.releaseResources(scene);
    this.failed = false;
  }

  private releaseResources(scene?: THREE.Scene): void {
    if (scene) {
      scene.environment = null;
    }
    for (const target of this.targets.values()) {
      target.dispose();
    }
    this.targets.clear();
    this.pmremGenerator?.dispose();
    this.pmremGenerator = null;
    this.activeKey = null;
  }

  dispose(scene?: THREE.Scene): void {
    this.disposed = true;
    this.releaseResources(scene);
    this.failed = false;
  }
}

function buildNeutralStudioScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(12, 20, 14),
    new THREE.MeshBasicMaterial({ color: '#1B2230', side: THREE.BackSide, toneMapped: false }),
  );
  envScene.add(shell);
  const panels: Array<{
    w: number;
    h: number;
    pos: [number, number, number];
    color: string;
    mult: number;
  }> = [
    { w: 5.5, h: 3.5, pos: [3.2, 4.4, 3.6], color: '#FFF6E8', mult: 2.2 },
    { w: 6.0, h: 4.0, pos: [-4.4, 2.0, 3.2], color: '#CFE2FF', mult: 1.3 },
    { w: 6.5, h: 2.0, pos: [0, 3.2, -4.8], color: '#B8DEFF', mult: 1.75 },
    { w: 4.2, h: 1.4, pos: [0, -2.5, 3.4], color: '#D6DCE8', mult: 0.65 },
  ];
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color).multiplyScalar(p.mult),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), mat);
    mesh.position.set(...p.pos);
    mesh.lookAt(0, 0.5, 0);
    envScene.add(mesh);
  }
  return envScene;
}

export type SolavisNeutralStudioIblHandle = {
  handleContextLost(): void;
  handleContextRestored(): void;
  dispose(): void;
};

/**
 * Convenience offline studio IBL for standalone 3D previews (e.g. Workbench Item preview).
 * Returns lifecycle callbacks for context loss/restoration and disposal.
 */
export function createSolavisNeutralStudioIbl(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  intensity = 0.85,
): SolavisNeutralStudioIblHandle {
  const cache = new SolavisSceneIblCache<'neutral'>(renderer, () => buildNeutralStudioScene(), {
    sigma: 0.04,
  });
  cache.apply(scene, 'neutral', intensity);
  return {
    handleContextLost: () => cache.handleContextLost(scene),
    handleContextRestored: () => {
      cache.handleContextRestored(scene);
      cache.apply(scene, 'neutral', intensity);
    },
    dispose: () => cache.dispose(scene),
  };
}
