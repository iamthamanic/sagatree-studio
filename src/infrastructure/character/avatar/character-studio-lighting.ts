/**
 * character-studio-lighting — Studio stage floor/ring and 3-point lighting rig presets.
 * Location: src/infrastructure/character/avatar/character-studio-lighting.ts
 */
import * as THREE from 'three';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import type { MtoonStyleLights } from './mtoon-style-applier';

export function createStudioFloorAndRing(scene: THREE.Scene): {
  floorMaterial: THREE.MeshStandardMaterial;
  floorRingMaterial: THREE.MeshBasicMaterial;
} {
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#111C2E',
    roughness: 0.82,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const floorRingMaterial = new THREE.MeshBasicMaterial({
    color: '#3B82F6',
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.57, 96), floorRingMaterial);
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
    args.styleLights.hemisphere.intensity = 0.65;
    args.styleLights.key.color.set('#FFB766');
    args.styleLights.key.intensity = 2.15;
    args.styleLights.key.position.set(2.4, 3.1, 2.2);
    args.styleLights.fill.color.set('#8A5A3A');
    args.styleLights.fill.intensity = 0.72;
    args.styleLights.fill.position.set(-2.4, 2.1, 2.2);
    args.styleLights.rim.color.set('#F59E0B');
    args.styleLights.rim.intensity = 1.4;
    args.styleLights.rim.position.set(-2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#1F150E');
    args.floorRingMaterial?.color.set('#DBA038');
    args.renderer.toneMappingExposure = 1.06;
    return;
  }
  if (args.mode === 'cyberpunk_neon') {
    applyBgAndFog('#070614', 6, 20);
    args.styleLights.hemisphere.color.set('#4338CA');
    args.styleLights.hemisphere.groundColor.set('#180828');
    args.styleLights.hemisphere.intensity = 0.75;
    args.styleLights.key.color.set('#22D3EE');
    args.styleLights.key.intensity = 2.1;
    args.styleLights.key.position.set(-2.6, 2.8, 2.5);
    args.styleLights.fill.color.set('#F43F5E');
    args.styleLights.fill.intensity = 1.15;
    args.styleLights.fill.position.set(2.4, 2.1, 2.2);
    args.styleLights.rim.color.set('#E879F9');
    args.styleLights.rim.intensity = 2.1;
    args.styleLights.rim.position.set(2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#0B0A1F');
    args.floorRingMaterial?.color.set('#22D3EE');
    args.renderer.toneMappingExposure = 1.14;
    return;
  }
  applyBgAndFog('#0B1322', 8, 24);
  args.styleLights.hemisphere.color.set('#E8F0FA');
  args.styleLights.hemisphere.groundColor.set('#222A38');
  args.styleLights.hemisphere.intensity = 0.82;
  args.styleLights.key.color.set('#FFF7EC');
  args.styleLights.key.intensity = 2.05;
  args.styleLights.key.position.set(2.1, 3.3, 3.1);
  args.styleLights.fill.color.set('#B8CCE4');
  args.styleLights.fill.intensity = 0.85;
  args.styleLights.fill.position.set(-2.4, 2.1, 2.2);
  args.styleLights.rim.color.set('#7EC8E3');
  args.styleLights.rim.intensity = 1.3;
  args.styleLights.rim.position.set(-2.2, 2.6, -3.2);
  args.floorMaterial?.color.set('#111C2E');
  args.floorRingMaterial?.color.set('#097D92');
  args.renderer.toneMappingExposure = 1.04;
}
