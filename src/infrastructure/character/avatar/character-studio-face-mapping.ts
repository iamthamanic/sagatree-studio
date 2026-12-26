/**
 * character-studio-face-mapping — Face mapping raycast, projection, width scale & anchor loading.
 * Location: src/infrastructure/character/avatar/character-studio-face-mapping.ts
 */
import * as THREE from 'three';
import {
  parseFaceAnchorsManifestV1,
  type SagaTreeFaceAnchorId,
  type SagaTreeFaceAnchorTriangleBinding,
  type SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar';
import {
  computeFaceMappingFaceWidthWorld,
  selectFaceMappingSurfaceAwareCandidate,
} from '../../../domains/character/avatar/face-mapping-auto-surface-select-v1';
import { listFaceAnchorsManifestUrlCandidates } from '../liveact/face-anchors-manifest-url';
import {
  buildFaceAnchorNodeIndex,
  evaluateFaceAnchorWorldPosition,
} from './face-anchor-runtime';
import {
  listFaceMappingRaycastCandidates,
  raycastFaceMappingPointer,
  type FaceMappingRaycastCandidateV1,
  type FaceMappingRaycastHitV1,
} from './face-mapping-raycast';
import { beginFaceMappingBaseFaceCaptureVisibility } from './face-mapping-base-face-capture-visibility';

export function beginExcludedMarkerCapture(root: THREE.Object3D): () => void {
  const hide: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.userData?.sagatreeExcludeFaceMapping === true) {
      hide.push(obj);
    }
  });
  if (hide.length === 0) return () => undefined;
  return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal: [] });
}

export function evaluateBindingWorld(
  root: THREE.Object3D,
  binding: SagaTreeFaceAnchorTriangleBinding,
  anchorId: SagaTreeFaceAnchorId = 'noseTip',
): { x: number; y: number; z: number } | null {
  const index = buildFaceAnchorNodeIndex(root);
  const result = evaluateFaceAnchorWorldPosition(index, anchorId, binding);
  if (result.status !== 'available') return null;
  return { x: result.x, y: result.y, z: result.z };
}

export function listRaycastCandidatesAtCanvas(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  canvasX: number;
  canvasY: number;
}): FaceMappingRaycastCandidateV1[] {
  const width = Math.max(1, Math.round(args.canvas.clientWidth));
  const height = Math.max(1, Math.round(args.canvas.clientHeight));
  return listFaceMappingRaycastCandidates({
    camera: args.camera,
    root: args.root,
    canvasWidth: width,
    canvasHeight: height,
    canvasX: args.canvasX,
    canvasY: args.canvasY,
  });
}

export function resolveFaceWidthWorldHelper(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  leftOuterCanvas?: { readonly x: number; readonly y: number } | null;
  rightOuterCanvas?: { readonly x: number; readonly y: number } | null;
}): number | null {
  if (args.leftOuterBinding && args.rightOuterBinding) {
    const lp = evaluateBindingWorld(args.root, args.leftOuterBinding, 'eyeLeftOuter');
    const rp = evaluateBindingWorld(args.root, args.rightOuterBinding, 'eyeRightOuter');
    const fromBindings = computeFaceMappingFaceWidthWorld(lp, rp);
    if (fromBindings != null) return fromBindings;
  }
  if (args.leftOuterCanvas && args.rightOuterCanvas) {
    const lHits = listRaycastCandidatesAtCanvas({
      camera: args.camera,
      root: args.root,
      canvas: args.canvas,
      canvasX: args.leftOuterCanvas.x,
      canvasY: args.leftOuterCanvas.y,
    });
    const rHits = listRaycastCandidatesAtCanvas({
      camera: args.camera,
      root: args.root,
      canvas: args.canvas,
      canvasX: args.rightOuterCanvas.x,
      canvasY: args.rightOuterCanvas.y,
    });
    return computeFaceMappingFaceWidthWorld(
      lHits[0]?.worldPoint ?? null,
      rHits[0]?.worldPoint ?? null,
    );
  }
  return null;
}

export function raycastFaceMappingAtCanvasHelper(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  canvasX: number;
  canvasY: number;
  anchorId?: SagaTreeFaceAnchorId;
  faceWidthWorld?: number | null;
  leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
}): FaceMappingRaycastHitV1 | null {
  const width = Math.max(1, Math.round(args.canvas.clientWidth));
  const height = Math.max(1, Math.round(args.canvas.clientHeight));
  const faceWidthWorld =
    args.faceWidthWorld !== undefined
      ? args.faceWidthWorld
      : resolveFaceWidthWorldHelper({
          camera: args.camera,
          root: args.root,
          canvas: args.canvas,
          leftOuterBinding: args.leftOuterBinding,
          rightOuterBinding: args.rightOuterBinding,
        });
  return raycastFaceMappingPointer({
    camera: args.camera,
    root: args.root,
    canvasWidth: width,
    canvasHeight: height,
    canvasX: args.canvasX,
    canvasY: args.canvasY,
    selectCandidate: args.anchorId
      ? (candidates) => {
          const selection = selectFaceMappingSurfaceAwareCandidate(
            candidates.map((c) => ({
              order: c.order,
              distance: c.distance,
              nodeIdentity: c.nodeIdentity,
            })),
            args.anchorId!,
            {
              faceWidthWorld,
              allowSameRayExpandedDepth: false,
            },
          );
          if (selection.selectedIndex == null) return null;
          return candidates[selection.selectedIndex] ?? null;
        }
      : undefined,
  });
}

export function projectWorldPointToCanvas(
  scratch: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  z: number,
): { x: number; y: number } | null {
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  scratch.set(x, y, z).project(camera);
  if (!Number.isFinite(scratch.x) || !Number.isFinite(scratch.y) || scratch.z > 1) {
    return null;
  }
  return {
    x: (scratch.x * 0.5 + 0.5) * width,
    y: (-scratch.y * 0.5 + 0.5) * height,
  };
}

export function captureCanvasFrameFromRenderer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): { image: HTMLCanvasElement; canvasWidth: number; canvasHeight: number } | null {
  renderer.render(scene, camera);
  const src = renderer.domElement;
  const canvasWidth = Math.max(1, Math.round(src.clientWidth));
  const canvasHeight = Math.max(1, Math.round(src.clientHeight));
  if (!(src.width > 0) || !(src.height > 0)) return null;
  const image = document.createElement('canvas');
  image.width = src.width;
  image.height = src.height;
  const ctx = image.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0);
  return { image, canvasWidth, canvasHeight };
}

export async function fetchFaceAnchorsManifestForModel(args: {
  modelUrl: string;
  characterOverride: SagaTreeFaceAnchorsManifestV1 | null;
  isCurrent: () => boolean;
  onBind: (manifest: SagaTreeFaceAnchorsManifestV1 | null) => void;
}): Promise<void> {
  if (args.characterOverride) {
    const parsed = parseFaceAnchorsManifestV1(args.characterOverride);
    if (parsed.ok && args.isCurrent()) {
      args.onBind(parsed.manifest);
      return;
    }
  }
  args.onBind(null);
  const candidates = listFaceAnchorsManifestUrlCandidates(args.modelUrl);
  for (const manifestUrl of candidates) {
    try {
      const response = await fetch(manifestUrl);
      if (!response.ok || !args.isCurrent()) continue;
      const payload: unknown = await response.json();
      if (!args.isCurrent()) return;
      const parsed = parseFaceAnchorsManifestV1(payload);
      if (parsed.ok) {
        args.onBind(parsed.manifest);
        return;
      }
    } catch {
      // Try next candidate — mapping stays unavailable if all fail (#400).
    }
  }
}
