/**
 * character-studio-lighting — Studio stage floor/ring, contact shadow, offline PMREM Studio-IBL & 3-point lighting presets.
 * Location: src/infrastructure/character/avatar/character-studio-lighting.ts
 */
import * as THREE from 'three';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import type { MtoonStyleLights } from './mtoon-style-applier';

interface StudioIblPalette {
  readonly domeTop: string;
  readonly domeBottom: string;
  readonly keyColor: string;
  readonly keyMult: number;
  readonly fillColor: string;
  readonly fillMult: number;
  readonly rimColor: string;
  readonly rimMult: number;
  readonly catchColor: string;
  readonly catchMult: number;
  readonly envIntensity: number;
}

const STUDIO_IBL_PALETTES: Readonly<Record<AvatarLightingModeId, StudioIblPalette>> = {
  daylight: {
    domeTop: '#243044',
    domeBottom: '#101620',
    keyColor: '#FFF9F0',
    keyMult: 2.35,
    fillColor: '#CFE2FF',
    fillMult: 1.25,
    rimColor: '#B8DEFF',
    rimMult: 1.85,
    catchColor: '#FFFFFF',
    catchMult: 3.8,
    envIntensity: 0.78,
  },
  tavern: {
    domeTop: '#2A1D13',
    domeBottom: '#0E0906',
    keyColor: '#FFD29A',
    keyMult: 2.3,
    fillColor: '#8A5634',
    fillMult: 1.05,
    rimColor: '#F59E0B',
    rimMult: 2.1,
    catchColor: '#FFE4BA',
    catchMult: 3.4,
    envIntensity: 0.65,
  },
  cyberpunk_neon: {
    domeTop: '#161136',
    domeBottom: '#070616',
    keyColor: '#44EEFF',
    keyMult: 2.4,
    fillColor: '#FF4D8D',
    fillMult: 1.65,
    rimColor: '#C084FC',
    rimMult: 2.45,
    catchColor: '#B8F7FF',
    catchMult: 4.0,
    envIntensity: 0.85,
  },
};

function makeHdrBasicMaterial(
  hex: string,
  multiplier: number,
  side: THREE.Side = THREE.DoubleSide,
): THREE.MeshBasicMaterial {
  const color = new THREE.Color(hex).multiplyScalar(multiplier);
  return new THREE.MeshBasicMaterial({
    color,
    side,
    toneMapped: false,
  });
}

function buildStudioIblEnvScene(palette: StudioIblPalette): THREE.Scene {
  const envScene = new THREE.Scene();

  const shellGeo = new THREE.SphereGeometry(14, 24, 16);
  const shellMat = makeHdrBasicMaterial(palette.domeBottom, 1.0, THREE.BackSide);
  envScene.add(new THREE.Mesh(shellGeo, shellMat));

  const ceilingGeo = new THREE.CircleGeometry(10, 24);
  const ceilingMat = makeHdrBasicMaterial(palette.domeTop, 1.15);
  const ceiling = new THREE.Mesh(ceilingGeo, ceilingMat);
  ceiling.position.set(0, 8.5, 0);
  ceiling.rotation.x = Math.PI / 2;
  envScene.add(ceiling);

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    hex: string,
    mult: number,
  ) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), makeHdrBasicMaterial(hex, mult));
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Overhead softbox key panel (front-right studio diffusion).
  addSoftbox(5.8, 3.8, [3.6, 5.2, 4.2], [0, 1.4, 0], palette.keyColor, palette.keyMult);
  // Broad cool fill softbox (front-left wrap).
  addSoftbox(6.2, 4.6, [-5.0, 2.2, 3.8], [0, 1.2, 0], palette.fillColor, palette.fillMult);
  // Rear rim strip for armor/hair/cyberware edge separation.
  addSoftbox(7.2, 2.0, [-1.0, 3.4, -5.6], [0, 1.3, 0], palette.rimColor, palette.rimMult);
  // Crisp dual front catchlight panels for wet cornea reflections.
  addSoftbox(1.15, 0.72, [1.55, 2.55, 4.6], [0, 1.6, 0], palette.catchColor, palette.catchMult);
  addSoftbox(0.68, 0.44, [-1.85, 2.15, 4.8], [0, 1.6, 0], palette.catchColor, palette.catchMult * 0.72);
  // Subtle lower bounce strip so chin & nostrils stay readable on dark skin tones.
  addSoftbox(5.0, 1.6, [0, -2.6, 4.0], [0, 1.2, 0], palette.fillColor, 0.52);

  return envScene;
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
 * Offline PMREM studio softbox environment generator (100% offline, zero CDN HDRIs).
 * Caches one WebGLRenderTarget per lighting preset and disposes everything cleanly on dispose().
 */
export class StudioEnvironmentIblManager {
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private readonly targets = new Map<AvatarLightingModeId, THREE.WebGLRenderTarget>();
  private activeMode: AvatarLightingModeId | null = null;
  private failed = false;
  private disposed = false;

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  apply(scene: THREE.Scene, mode: AvatarLightingModeId, intensityOverride?: number): void {
    if (this.disposed || this.failed) return;
    const palette = STUDIO_IBL_PALETTES[mode];
    const intensity = typeof intensityOverride === 'number' ? intensityOverride : palette.envIntensity;

    let target = this.targets.get(mode);
    if (!target) {
      try {
        if (!this.pmremGenerator) {
          this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        }
        const envScene = buildStudioIblEnvScene(palette);
        try {
          target = this.pmremGenerator.fromScene(envScene, 0.04, 0.1, 100, {
            position: new THREE.Vector3(0, 1.3, 0),
          });
          this.targets.set(mode, target);
        } finally {
          disposeTempEnvScene(envScene);
        }
      } catch {
        this.pmremGenerator?.dispose();
        this.pmremGenerator = null;
        this.failed = true;
        scene.environment = null;
        return;
      }
    }

    if (this.activeMode !== mode || scene.environment !== target.texture) {
      scene.environment = target.texture;
      this.activeMode = mode;
    }
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = intensity;
    }
  }

  resetForContextRestore(scene?: THREE.Scene): void {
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
    this.activeMode = null;
  }

  dispose(scene?: THREE.Scene): void {
    this.disposed = true;
    this.releaseResources(scene);
    this.failed = false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const bodyGrad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.48);
  bodyGrad.addColorStop(0, 'rgba(2, 5, 12, 0.72)');
  bodyGrad.addColorStop(0.45, 'rgba(2, 5, 12, 0.34)');
  bodyGrad.addColorStop(0.78, 'rgba(2, 5, 12, 0.08)');
  bodyGrad.addColorStop(1, 'rgba(2, 5, 12, 0.0)');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, size, size);

  for (const side of [-1, 1]) {
    const fx = cx + side * size * 0.16;
    const fGrad = ctx.createRadialGradient(fx, cy, size * 0.01, fx, cy, size * 0.17);
    fGrad.addColorStop(0, 'rgba(0, 2, 6, 0.55)');
    fGrad.addColorStop(1, 'rgba(0, 2, 6, 0.0)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStudioFloorAndRing(scene: THREE.Scene): {
  floorMaterial: THREE.MeshStandardMaterial;
  floorRingMaterial: THREE.MeshBasicMaterial;
} {
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#111C2E',
    roughness: 0.82,
    metalness: 0.12,
    envMapIntensity: 0.35,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), floorMaterial);
  floor.name = 'studio-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowTex = createContactShadowTexture();
  if (shadowTex) {
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.78), contactMat);
    contactShadow.name = 'studio-contact-shadow';
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    contactShadow.renderOrder = 1;
    scene.add(contactShadow);
  }

  const floorRingMaterial = new THREE.MeshBasicMaterial({
    color: '#3B82F6',
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.57, 96), floorRingMaterial);
  ring.name = 'studio-floor-ring';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  scene.add(ring);

  return { floorMaterial, floorRingMaterial };
}

export function applyStudioLightingRig(args: {
  mode: AvatarLightingModeId;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  styleLights: MtoonStyleLights;
  iblManager?: StudioEnvironmentIblManager;
  floorMaterial?: THREE.MeshStandardMaterial;
  floorRingMaterial?: THREE.MeshBasicMaterial;
  bgColorScratch: THREE.Color;
  fogScratch: THREE.Fog;
}): void {
  const applyBgAndFog = (hex: string, near: number, far: number) => {
    args.bgColorScratch.set(hex);
    args.scene.background = args.bgColorScratch;
    args.fogScratch.color.set(hex);
    args.fogScratch.near = near;
    args.fogScratch.far = far;
    args.scene.fog = args.fogScratch;
  };
  if (args.mode === 'tavern') {
    applyBgAndFog('#19110B', 7, 22);
    args.styleLights.hemisphere.color.set('#E2B57B');
    args.styleLights.hemisphere.groundColor.set('#2B190E');
    args.styleLights.hemisphere.intensity = 0.48;
    args.styleLights.key.color.set('#FFBA70');
    args.styleLights.key.intensity = 1.85;
    args.styleLights.key.position.set(2.4, 3.1, 2.2);
    args.styleLights.fill.color.set('#8C5D3D');
    args.styleLights.fill.intensity = 0.55;
    args.styleLights.fill.position.set(-2.4, 2.1, 2.2);
    args.styleLights.rim.color.set('#F59E0B');
    args.styleLights.rim.intensity = 1.2;
    args.styleLights.rim.position.set(-2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#1F150E');
    args.floorRingMaterial?.color.set('#DBA038');
    args.renderer.toneMappingExposure = 1.02;
    args.iblManager?.apply(args.scene, 'tavern', STUDIO_IBL_PALETTES.tavern.envIntensity);
    return;
  }
  if (args.mode === 'cyberpunk_neon') {
    applyBgAndFog('#070614', 6, 20);
    args.styleLights.hemisphere.color.set('#4338CA');
    args.styleLights.hemisphere.groundColor.set('#180828');
    args.styleLights.hemisphere.intensity = 0.55;
    args.styleLights.key.color.set('#22D3EE');
    args.styleLights.key.intensity = 1.8;
    args.styleLights.key.position.set(-2.6, 2.8, 2.5);
    args.styleLights.fill.color.set('#F43F5E');
    args.styleLights.fill.intensity = 0.95;
    args.styleLights.fill.position.set(2.4, 2.1, 2.2);
    args.styleLights.rim.color.set('#E879F9');
    args.styleLights.rim.intensity = 1.75;
    args.styleLights.rim.position.set(2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#0B0A1F');
    args.floorRingMaterial?.color.set('#22D3EE');
    args.renderer.toneMappingExposure = 1.08;
    args.iblManager?.apply(args.scene, 'cyberpunk_neon', STUDIO_IBL_PALETTES.cyberpunk_neon.envIntensity);
    return;
  }
  applyBgAndFog('#0B1322', 8, 24);
  args.styleLights.hemisphere.color.set('#E8F0FA');
  args.styleLights.hemisphere.groundColor.set('#222A38');
  args.styleLights.hemisphere.intensity = 0.55;
  args.styleLights.key.color.set('#FFF5E8');
  args.styleLights.key.intensity = 1.75;
  args.styleLights.key.position.set(2.1, 3.3, 3.1);
  args.styleLights.fill.color.set('#C2D6EE');
  args.styleLights.fill.intensity = 0.62;
  args.styleLights.fill.position.set(-2.4, 2.1, 2.2);
  args.styleLights.rim.color.set('#C8E4FF');
  args.styleLights.rim.intensity = 0.95;
  args.styleLights.rim.position.set(-1.9, 2.7, -3.2);
  args.floorMaterial?.color.set('#10192A');
  args.floorRingMaterial?.color.set('#097D92');
  args.renderer.toneMappingExposure = 1.0;
  args.iblManager?.apply(args.scene, 'daylight', STUDIO_IBL_PALETTES.daylight.envIntensity);
}
