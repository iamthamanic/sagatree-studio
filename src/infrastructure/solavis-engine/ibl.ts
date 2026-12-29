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

/**
 * Converts an equirectangular source texture to a PMREM WebGLRenderTarget.
 * Note: unconditionally disposes `sourceTexture` after conversion.
 */
export function createSolavisEquirectangularEnvTarget(
  renderer: THREE.WebGLRenderer,
  sourceTexture: THREE.Texture,
): THREE.WebGLRenderTarget {
  sourceTexture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    return pmrem.fromEquirectangular(sourceTexture);
  } finally {
    sourceTexture.dispose();
    pmrem.dispose();
  }
}

/**
 * Convenience wrapper returning the PMREM texture.
 * Note: unconditionally disposes `sourceTexture`. Prefer `createSolavisEquirectangularEnvTarget`
 * when you need to dispose the underlying WebGLRenderTarget framebuffer explicitly.
 */
export function createSolavisEquirectangularEnvMap(
  renderer: THREE.WebGLRenderer,
  sourceTexture: THREE.Texture,
): THREE.Texture {
  return createSolavisEquirectangularEnvTarget(renderer, sourceTexture).texture;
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
  readonly fallbackEnvTarget?: THREE.WebGLRenderTarget | null;
}): SolavisHdriIblController {
  let hdriEnvRT: THREE.WebGLRenderTarget | null = null;
  let hdriEnvTex: THREE.Texture | null = null;
  let activeFallbackRT: THREE.WebGLRenderTarget | null = params.fallbackEnvTarget ?? null;
  let activeFallback: THREE.Texture | null = params.fallbackEnvMap;
  let loadStarted = false;
  let disposed = false;

  const setIntensity = (scene: THREE.Scene, intensity: number): void => {
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = intensity;
    }
  };

  const disposeFallback = (): void => {
    if (activeFallbackRT) {
      activeFallbackRT.dispose();
      activeFallbackRT = null;
      activeFallback = null;
    } else if (activeFallback) {
      activeFallback.dispose();
      activeFallback = null;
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
        if (disposed || renderer.getContext?.().isContextLost?.()) {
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
          hdriEnvRT = envRT;
          hdriEnvTex = envRT.texture;
          scene.environment = hdriEnvTex;
          disposeFallback();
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
    if (hdriEnvRT) {
      hdriEnvRT.dispose();
      hdriEnvRT = null;
      hdriEnvTex = null;
    } else if (hdriEnvTex) {
      hdriEnvTex.dispose();
      hdriEnvTex = null;
    }
    disposeFallback();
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

export type SolavisTimeOfDay = 'day' | 'evening' | 'night';

export type SolavisGroundBounceOptions = {
  readonly skyZenith: string;
  readonly skyHorizon: string;
  readonly biomeTintHex: string;
  readonly timeOfDay: SolavisTimeOfDay;
  readonly sunDirection?: readonly [number, number, number];
  readonly sunIntensity?: number;
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Deterministic ground-bounce fill color derived from the dominant terrain/biome tint
 * and time of day. Lifts shadow undersides cheaply without extra GI draw calls.
 */
export function computeSolavisGroundBounceColor(
  biomeTintHex: string,
  timeOfDay: SolavisTimeOfDay,
): string {
  const base = new THREE.Color(biomeTintHex);
  const ambientTarget =
    timeOfDay === 'night'
      ? new THREE.Color('#233247')
      : timeOfDay === 'evening'
        ? new THREE.Color('#7f5946')
        : new THREE.Color('#7e8e6e');
  const mixAmt = timeOfDay === 'night' ? 0.58 : timeOfDay === 'evening' ? 0.42 : 0.34;
  const gain = timeOfDay === 'night' ? 0.62 : timeOfDay === 'evening' ? 0.88 : 1.05;
  base.lerp(ambientTarget, mixAmt).multiplyScalar(gain);
  base.setRGB(clamp01(base.r), clamp01(base.g), clamp01(base.b));
  return `#${base.getHexString()}`;
}

/**
 * Generates a procedural 128x64 equirectangular environment PMREM WebGLRenderTarget with a
 * zenith-to-horizon sky gradient, directional sun highlight, and smooth biome-tinted
 * lower-hemisphere ground-bounce radiance. Dispose the returned target when no longer needed.
 */
export function createSolavisGroundBounceEnvTarget(
  renderer: THREE.WebGLRenderer,
  options: SolavisGroundBounceOptions,
): THREE.WebGLRenderTarget {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  const zenith = new THREE.Color(options.skyZenith);
  const horizon = new THREE.Color(options.skyHorizon);
  const groundHex = computeSolavisGroundBounceColor(options.biomeTintHex, options.timeOfDay);
  const ground = new THREE.Color(groundHex);
  const groundDeep = ground.clone().multiplyScalar(0.52);
  const sunCol =
    options.timeOfDay === 'night'
      ? new THREE.Color('#b4cdf0')
      : options.timeOfDay === 'evening'
        ? new THREE.Color('#ffd098')
        : new THREE.Color('#fff4df');
  const rawSd = options.sunDirection ?? [0.55, 0.62, 0.56];
  const sx = Number.isFinite(rawSd[0]) ? rawSd[0] : 0.55;
  const sy = Number.isFinite(rawSd[1]) ? rawSd[1] : 0.62;
  const sz = Number.isFinite(rawSd[2]) ? rawSd[2] : 0.56;
  const sunVec = new THREE.Vector3(sx, sy, sz);
  if (sunVec.lengthSq() > 1e-6) sunVec.normalize();
  const sunStrength = Number.isFinite(options.sunIntensity)
    ? (options.sunIntensity as number)
    : options.timeOfDay === 'night'
      ? 0.45
      : 1.35;
  const tmp = new THREE.Color();
  const srgb = new THREE.Color();
  const dir = new THREE.Vector3();

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      // Match Three.js equirectUv(dir): u = atan(dir.z, dir.x)/(2*PI) + 0.5 -> dir.z = -sinPhi*sin(theta)
      dir.set(-sinPhi * Math.cos(theta), cosPhi, -sinPhi * Math.sin(theta));

      if (cosPhi >= 0) {
        const tSky = Math.pow(clamp01(cosPhi), 0.58);
        tmp.copy(horizon).lerp(zenith, tSky);
        const dotSun = Math.max(0, dir.dot(sunVec));
        const sunGlow = Math.pow(dotSun, 18) * sunStrength * 0.55 + Math.pow(dotSun, 96) * sunStrength;
        if (sunGlow > 0.001) {
          tmp.lerp(sunCol, clamp01(sunGlow * 0.72));
        }
      } else {
        // Smooth transition from horizon across equator with zero discontinuity
        const tGnd = Math.pow(clamp01(-cosPhi), 0.65);
        tmp.copy(horizon).lerp(ground, tGnd * 0.65).lerp(groundDeep, tGnd * tGnd * 0.55);
      }

      // Encode linear working color to sRGB before packing into SRGBColorSpace Uint8Array
      tmp.getRGB(srgb, THREE.SRGBColorSpace);
      const idx = (y * width + x) * 4;
      data[idx] = Math.round(clamp01(srgb.r) * 255);
      data[idx + 1] = Math.round(clamp01(srgb.g) * 255);
      data[idx + 2] = Math.round(clamp01(srgb.b) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return createSolavisEquirectangularEnvTarget(renderer, tex);
}

/** Convenience wrapper returning the texture from `createSolavisGroundBounceEnvTarget`. */
export function createSolavisGroundBounceEnvMap(
  renderer: THREE.WebGLRenderer,
  options: SolavisGroundBounceOptions,
): THREE.Texture {
  return createSolavisGroundBounceEnvTarget(renderer, options).texture;
}
