/**
 * character-studio-lighting — Studio stage floor/ring, contact shadow, offline PMREM Studio-IBL & 3-point lighting presets.
 * Location: src/infrastructure/character/avatar/character-studio-lighting.ts
 */
import * as THREE from 'three';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import { SolavisSceneIblCache, type SolavisQualityTier } from '../../solavis-engine';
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
    domeTop: '#2D3D56',
    domeBottom: '#121A28',
    keyColor: '#FFF9F0',
    keyMult: 2.55,
    fillColor: '#CFE2FF',
    fillMult: 1.38,
    rimColor: '#B8DEFF',
    rimMult: 2.05,
    catchColor: '#FFFFFF',
    catchMult: 4.1,
    envIntensity: 1.05,
  },
  tavern: {
    domeTop: '#2A1D13',
    domeBottom: '#0E0906',
    keyColor: '#FFD29A',
    keyMult: 2.45,
    fillColor: '#9C633B',
    fillMult: 1.15,
    rimColor: '#F59E0B',
    rimMult: 2.25,
    catchColor: '#FFE4BA',
    catchMult: 3.6,
    envIntensity: 0.88,
  },
  cyberpunk_neon: {
    domeTop: '#161136',
    domeBottom: '#070616',
    keyColor: '#44EEFF',
    keyMult: 2.55,
    fillColor: '#FF4D8D',
    fillMult: 1.75,
    rimColor: '#C084FC',
    rimMult: 2.55,
    catchColor: '#B8F7FF',
    catchMult: 4.2,
    envIntensity: 1.05,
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

/**
 * Offline PMREM studio softbox environment generator (100% offline, zero CDN HDRIs).
 * Delegates PMREM generation, caching, and disposal to Solavis Engine (`SolavisSceneIblCache`).
 */
export class StudioEnvironmentIblManager {
  private readonly cache: SolavisSceneIblCache<AvatarLightingModeId>;

  constructor(renderer: THREE.WebGLRenderer) {
    this.cache = new SolavisSceneIblCache<AvatarLightingModeId>(
      renderer,
      (mode) => buildStudioIblEnvScene(STUDIO_IBL_PALETTES[mode]),
      { sigma: 0.04, near: 0.1, far: 100, position: new THREE.Vector3(0, 1.3, 0) },
    );
  }

  apply(scene: THREE.Scene, mode: AvatarLightingModeId, intensityOverride?: number): void {
    const palette = STUDIO_IBL_PALETTES[mode];
    const intensity = typeof intensityOverride === 'number' ? intensityOverride : palette.envIntensity;
    this.cache.apply(scene, mode, intensity);
  }

  resetForContextRestore(scene?: THREE.Scene): void {
    this.cache.handleContextRestored(scene);
  }

  dispose(scene?: THREE.Scene): void {
    this.cache.dispose(scene);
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
  contactShadowMaterial?: THREE.MeshBasicMaterial;
} {
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#101A2C',
    roughness: 0.82,
    metalness: 0.12,
    envMapIntensity: 0.35,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), floorMaterial);
  floor.name = 'studio-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let contactShadowMaterial: THREE.MeshBasicMaterial | undefined;
  const shadowTex = createContactShadowTexture();
  if (shadowTex) {
    contactShadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.78), contactShadowMaterial);
    contactShadow.name = 'studio-contact-shadow';
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    contactShadow.renderOrder = 1;
    scene.add(contactShadow);
  }

  const floorRingMaterial = new THREE.MeshBasicMaterial({
    color: '#097D92',
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.57, 96), floorRingMaterial);
  ring.name = 'studio-floor-ring';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  scene.add(ring);

  return { floorMaterial, floorRingMaterial, contactShadowMaterial };
}

export function applyStudioLightingRig(args: {
  mode: AvatarLightingModeId;
  themeMode?: 'dark' | 'light';
  qualityTier?: SolavisQualityTier;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  styleLights: MtoonStyleLights;
  iblManager?: StudioEnvironmentIblManager;
  floorMaterial?: THREE.MeshStandardMaterial;
  floorRingMaterial?: THREE.MeshBasicMaterial;
  contactShadowMaterial?: THREE.MeshBasicMaterial;
  bgColorScratch: THREE.Color;
  fogScratch: THREE.Fog;
}): void {
  const isLite = args.qualityTier === 'lite';
  const isLightTheme = args.themeMode === 'light';
  const envMult = isLite ? 0.74 : 1.0;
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
    args.styleLights.hemisphere.intensity = 0.52;
    args.styleLights.key.color.set('#FFBA70');
    args.styleLights.key.intensity = 1.92;
    args.styleLights.key.position.set(2.2, 3.2, 2.8);
    args.styleLights.fill.color.set('#966341');
    args.styleLights.fill.intensity = 0.62;
    args.styleLights.fill.position.set(-2.5, 2.1, 2.4);
    args.styleLights.rim.color.set('#F59E0B');
    args.styleLights.rim.intensity = 1.32;
    args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
    args.floorMaterial?.color.set('#1F150E');
    args.floorRingMaterial?.color.set('#DBA038');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.56;
    args.renderer.toneMappingExposure = 1.08;
    args.iblManager?.apply(args.scene, 'tavern', STUDIO_IBL_PALETTES.tavern.envIntensity * envMult);
    return;
  }
  if (args.mode === 'cyberpunk_neon') {
    applyBgAndFog('#070614', 6, 20);
    args.styleLights.hemisphere.color.set('#4338CA');
    args.styleLights.hemisphere.groundColor.set('#180828');
    args.styleLights.hemisphere.intensity = 0.58;
    args.styleLights.key.color.set('#22D3EE');
    args.styleLights.key.intensity = 1.88;
    args.styleLights.key.position.set(-2.4, 3.0, 2.8);
    args.styleLights.fill.color.set('#F43F5E');
    args.styleLights.fill.intensity = 0.98;
    args.styleLights.fill.position.set(2.5, 2.1, 2.4);
    args.styleLights.rim.color.set('#E879F9');
    args.styleLights.rim.intensity = 1.82;
    args.styleLights.rim.position.set(2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#0B0A1F');
    args.floorRingMaterial?.color.set('#22D3EE');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.58;
    args.renderer.toneMappingExposure = 1.12;
    args.iblManager?.apply(args.scene, 'cyberpunk_neon', STUDIO_IBL_PALETTES.cyberpunk_neon.envIntensity * envMult);
    return;
  }
  if (isLightTheme) {
    applyBgAndFog('#ECE8DF', 9, 26);
    args.styleLights.hemisphere.color.set('#FAF6EE');
    args.styleLights.hemisphere.groundColor.set('#CFC6B6');
    args.styleLights.hemisphere.intensity = 0.62;
    args.styleLights.key.color.set('#FFF6EA');
    args.styleLights.key.intensity = 1.52;
    args.styleLights.key.position.set(2.2, 3.2, 3.4);
    args.styleLights.fill.color.set('#C8D9EE');
    args.styleLights.fill.intensity = 0.72;
    args.styleLights.fill.position.set(-2.5, 2.1, 2.7);
    args.styleLights.rim.color.set('#FFF4DF');
    args.styleLights.rim.intensity = 0.84;
    args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
    args.floorMaterial?.color.set('#E2DDD1');
    args.floorRingMaterial?.color.set('#0A7385');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.36;
    args.renderer.toneMappingExposure = 1.04;
    args.iblManager?.apply(args.scene, 'daylight', STUDIO_IBL_PALETTES.daylight.envIntensity * (isLite ? 0.68 : 0.78));
    return;
  }
  applyBgAndFog('#0A1120', 8, 24);
  args.styleLights.hemisphere.color.set('#E8F0FA');
  args.styleLights.hemisphere.groundColor.set('#1C2434');
  args.styleLights.hemisphere.intensity = 0.82;
  args.styleLights.key.color.set('#FFF5E8');
  args.styleLights.key.intensity = 1.82;
  args.styleLights.key.position.set(2.2, 3.2, 3.4);
  args.styleLights.fill.color.set('#C2D8F2');
  args.styleLights.fill.intensity = 0.88;
  args.styleLights.fill.position.set(-2.5, 2.1, 2.7);
  args.styleLights.rim.color.set('#CBE6FF');
  args.styleLights.rim.intensity = 1.15;
  args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
  args.floorMaterial?.color.set('#101A2C');
  args.floorRingMaterial?.color.set('#097D92');
  if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.52;
  args.renderer.toneMappingExposure = 1.10;
  args.iblManager?.apply(args.scene, 'daylight', STUDIO_IBL_PALETTES.daylight.envIntensity * envMult);
}
