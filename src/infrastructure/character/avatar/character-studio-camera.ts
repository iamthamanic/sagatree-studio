/**
 * character-studio-camera — Orbit limits, framing, face-mapping dolly/pan & renderer resize.
 * Location: src/infrastructure/character/avatar/character-studio-camera.ts
 */
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Quick camera frames for the Character Editor 3D preview. */
export type AvatarCameraFrameId = 'full' | 'portrait' | 'face' | 'feet';

export function applyStudioOrbitLimits(
  controls: OrbitControls,
  mode: 'default' | 'inspect',
): void {
  if (mode === 'inspect') {
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 0.35;
    controls.maxDistance = 18;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;
    return;
  }
  controls.enablePan = false;
  controls.screenSpacePanning = false;
  controls.minDistance = 1.4;
  controls.maxDistance = 16;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.72;
}

export function applyFaceMappingOrbitLimits(
  controls: OrbitControls,
  draggingMarker: boolean,
): void {
  controls.enabled = true;
  controls.enableRotate = false;
  controls.enableZoom = !draggingMarker;
  controls.enablePan = !draggingMarker;
  controls.screenSpacePanning = true;
  controls.minDistance = 0.06;
  controls.maxDistance = 2.5;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI - 0.05;
  controls.update();
}

export function dollyCameraForFaceMapping(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  deltaY: number,
): void {
  if (!Number.isFinite(deltaY) || deltaY === 0) return;
  const offset = camera.position.clone().sub(controls.target);
  const distance = offset.length();
  if (!(distance > 1e-6)) return;

  const factor = Math.exp(deltaY * 0.0015);
  const next = Math.min(2.5, Math.max(0.06, distance * factor));
  offset.multiplyScalar(next / distance);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

export function panCameraForFaceMapping(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLCanvasElement,
  deltaXPx: number,
  deltaYPx: number,
): void {
  if (!Number.isFinite(deltaXPx) || !Number.isFinite(deltaYPx)) return;
  if (deltaXPx === 0 && deltaYPx === 0) return;

  const height = Math.max(1, canvas.clientHeight);
  const distance = camera.position.distanceTo(controls.target);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const worldPerPixel = (2 * Math.tan(fov / 2) * distance) / height;

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

  const move = right
    .multiplyScalar(-deltaXPx * worldPerPixel)
    .addScaledVector(up, -deltaYPx * worldPerPixel);

  camera.position.add(move);
  controls.target.add(move);
  controls.update();
}

export function fitFullBodyCamera(
  modelContainer: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): void {
  modelContainer.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(modelContainer);
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const distance = Math.max(1.4, (size.y * 0.62) / Math.tan(verticalFov / 2));
  controls.maxDistance = Math.max(controls.maxDistance, distance * 1.35);
  controls.target.set(center.x, center.y * 0.96, center.z);
  camera.position.set(center.x, center.y * 0.98, center.z + distance * 1.1);
  camera.near = Math.max(0.01, distance / 100);
  camera.far = Math.max(30, distance * 8);
  camera.updateProjectionMatrix();
  controls.update();
}

export function fitRegionCamera(
  modelContainer: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  options: {
    bandMin: number;
    bandMax: number;
    heightScale: number;
    preferBone: THREE.Object3D | null;
    boneYBias: number;
    minDistance?: number;
  },
): void {
  modelContainer.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(modelContainer);
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new THREE.Vector3());
  const fullCenter = bounds.getCenter(new THREE.Vector3());
  const regionMinY = bounds.min.y + size.y * options.bandMin;
  const regionMaxY = bounds.min.y + size.y * options.bandMax;
  const regionHeight = Math.max(0.2, regionMaxY - regionMinY);
  const center = new THREE.Vector3(fullCenter.x, (regionMinY + regionMaxY) / 2, fullCenter.z);

  if (options.preferBone) {
    const boneWorld = new THREE.Vector3();
    options.preferBone.getWorldPosition(boneWorld);
    center.x = boneWorld.x;
    center.z = boneWorld.z;
    center.y = boneWorld.y + regionHeight * options.boneYBias;
  }

  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const distance = Math.max(
    options.minDistance ?? 0.45,
    (regionHeight * options.heightScale) / Math.tan(verticalFov / 2),
  );
  controls.target.copy(center);
  camera.position.set(center.x, center.y + regionHeight * 0.02, center.z + distance);
  camera.near = Math.max(0.01, distance / 100);
  camera.far = Math.max(30, distance * 8);
  camera.updateProjectionMatrix();
  controls.update();
}

export function resizeStudioRenderer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  maxPixelRatio = 2,
): void {
  const canvas = renderer.domElement;
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  const pixelRatio = Math.min(window.devicePixelRatio || 1, Math.max(0.5, maxPixelRatio));
  const targetWidth = Math.round(width * pixelRatio);
  const targetHeight = Math.round(height * pixelRatio);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
}
