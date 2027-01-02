/**
 * face-anchor-runtime — evaluate SagaTreeFaceAnchorsV1 on deformed Three.js meshes (#399).
 * Location: src/infrastructure/character/avatar/face-anchor-runtime.ts
 *
 * Reads skinned + morphed vertex positions; missing/invalid bindings → unavailable (no synthetic fallback).
 */

import * as THREE from 'three';
import type {
  SagaTreeFaceAnchorId,
  SagaTreeFaceAnchorTriangleBinding,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar/face-anchor-contract';
import { validateFaceAnchorTriangleBinding } from '../../../domains/character/avatar/face-anchor-contract';

export type FaceAnchorEvaluationStatus = 'available' | 'unavailable';

export interface FaceAnchorWorldPositionV1 {
  readonly status: 'available';
  readonly anchorId: SagaTreeFaceAnchorId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface FaceAnchorUnavailableV1 {
  readonly status: 'unavailable';
  readonly anchorId: SagaTreeFaceAnchorId;
}

export type FaceAnchorEvaluationV1 = FaceAnchorWorldPositionV1 | FaceAnchorUnavailableV1;

export interface FaceAnchorRuntimeSnapshotV1 {
  readonly evaluations: Readonly<Partial<Record<SagaTreeFaceAnchorId, FaceAnchorEvaluationV1>>>;
}

const _vertex = new THREE.Vector3();
const _vertexB = new THREE.Vector3();
const _vertexC = new THREE.Vector3();
const _morphDelta = new THREE.Vector3();
const _world = new THREE.Vector3();

function isExcludedWearableOrOutline(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const n = cur.name;
    if (
      n.startsWith('cc03-') ||
      n.startsWith('skinned-') ||
      n.startsWith('rigid-') ||
      n === 'saga-skinned-wearables' ||
      n === 'saga-rigid-equipment' ||
      cur.userData?.solavisOutlineHull === true
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function directMeshChildren(group: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const child of group.children) {
    if (child instanceof THREE.Mesh && !isExcludedWearableOrOutline(child)) {
      out.push(child);
    }
  }
  return out;
}

function resolveOriginalIndex(mesh: THREE.Mesh): THREE.BufferAttribute | null {
  const original = mesh.userData?.solavisOriginalIndex as THREE.BufferAttribute | undefined;
  return original ?? mesh.geometry?.index ?? null;
}

/** Index mesh/skinned nodes and multi-primitive groups by stable node name (first match wins). */
export function buildFaceAnchorNodeIndex(root: THREE.Object3D): ReadonlyMap<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  root.traverse((object) => {
    if (isExcludedWearableOrOutline(object)) return;
    const name = object.name.trim();
    if (!name || map.has(name)) return;
    if (object instanceof THREE.Mesh) {
      map.set(name, object);
      return;
    }
    if (object instanceof THREE.Group && directMeshChildren(object).length > 0) {
      map.set(name, object);
    }
  });
  return map;
}

interface PrimitiveIndexRange {
  readonly triangleCount: number;
  readonly indexOffset: number;
  readonly nonIndexedVertexOffset: number;
}

function resolvePrimitiveRange(
  mesh: THREE.Mesh,
  primitiveIndex: number,
): PrimitiveIndexRange | null {
  const geometry = mesh.geometry;
  const originalIndex = resolveOriginalIndex(mesh);
  const groups = geometry.groups;
  // When body-hide-mask replaces geometry.index with a compacted buffer, geometry.groups
  // reflects the masked sub-range; treat single-primitive masked meshes as full original index.
  if (groups && groups.length > 0 && originalIndex === geometry.index) {
    if (primitiveIndex < 0 || primitiveIndex >= groups.length) return null;
    const group = groups[primitiveIndex];
    const triangleCount = Math.floor(group.count / 3);
    return {
      triangleCount,
      indexOffset: group.start,
      nonIndexedVertexOffset: group.start,
    };
  }
  if (primitiveIndex !== 0) return null;
  if (originalIndex) {
    return {
      triangleCount: Math.floor(originalIndex.count / 3),
      indexOffset: 0,
      nonIndexedVertexOffset: 0,
    };
  }
  const position = geometry.getAttribute('position');
  if (!position) return null;
  return {
    triangleCount: Math.floor(position.count / 3),
    indexOffset: 0,
    nonIndexedVertexOffset: 0,
  };
}

function triangleVertexIndices(
  mesh: THREE.Mesh,
  primitiveIndex: number,
  triangleIndex: number,
): [number, number, number] | null {
  const range = resolvePrimitiveRange(mesh, primitiveIndex);
  if (!range || triangleIndex < 0 || triangleIndex >= range.triangleCount) return null;

  const index = resolveOriginalIndex(mesh);
  if (index) {
    const base = range.indexOffset + triangleIndex * 3;
    if (base + 2 >= index.count) return null;
    return [index.getX(base), index.getX(base + 1), index.getX(base + 2)];
  }
  const position = mesh.geometry.getAttribute('position');
  if (!position) return null;
  const base = range.nonIndexedVertexOffset + triangleIndex * 3;
  if (base + 2 >= position.count) return null;
  return [base, base + 1, base + 2];
}

function readDeformedVertex(mesh: THREE.Mesh, vertexIndex: number, target: THREE.Vector3): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  if (!position || vertexIndex < 0 || vertexIndex >= position.count) {
    target.set(0, 0, 0);
    return;
  }
  target.fromBufferAttribute(position, vertexIndex);

  const morphPositions = geometry.morphAttributes.position;
  const influences = mesh.morphTargetInfluences;
  if (morphPositions?.length && influences?.length) {
    for (let i = 0; i < morphPositions.length; i += 1) {
      const weight = influences[i] ?? 0;
      if (weight === 0) continue;
      const morphAttr = morphPositions[i];
      if (!morphAttr) continue;
      _morphDelta.fromBufferAttribute(morphAttr, vertexIndex);
      target.addScaledVector(_morphDelta, weight);
    }
  }

  if (mesh instanceof THREE.SkinnedMesh) {
    mesh.applyBoneTransform(vertexIndex, target);
  }
}

function resolveMeshForBinding(
  nodeIndex: ReadonlyMap<string, THREE.Object3D>,
  binding: SagaTreeFaceAnchorTriangleBinding,
): { readonly mesh: THREE.Mesh; readonly primitiveIndex: number } | null {
  const node = nodeIndex.get(binding.nodeIdentity.trim());
  if (!node) return null;
  if (node instanceof THREE.Group) {
    const children = directMeshChildren(node);
    if (binding.primitiveIndex < 0 || binding.primitiveIndex >= children.length) return null;
    return { mesh: children[binding.primitiveIndex], primitiveIndex: 0 };
  }
  if (!(node instanceof THREE.Mesh)) return null;
  if (binding.primitiveIndex > 0 && node.parent instanceof THREE.Group) {
    const siblings = directMeshChildren(node.parent);
    if (siblings.length > binding.primitiveIndex && siblings[0] === node) {
      return { mesh: siblings[binding.primitiveIndex], primitiveIndex: 0 };
    }
  }
  return { mesh: node, primitiveIndex: binding.primitiveIndex };
}

/**
 * Evaluate one anchor in world space from the current deformed mesh state.
 * Caller must have updated skeleton/morphs and called updateMatrixWorld on the graph.
 */
export function evaluateFaceAnchorWorldPosition(
  nodeIndex: ReadonlyMap<string, THREE.Object3D>,
  anchorId: SagaTreeFaceAnchorId,
  binding: SagaTreeFaceAnchorTriangleBinding,
  target?: THREE.Vector3,
): FaceAnchorEvaluationV1 {
  const validated = validateFaceAnchorTriangleBinding(binding, anchorId);
  if (!validated.ok) {
    return { status: 'unavailable', anchorId };
  }

  const resolved = resolveMeshForBinding(nodeIndex, binding);
  if (!resolved) {
    return { status: 'unavailable', anchorId };
  }

  const { mesh, primitiveIndex } = resolved;
  const geometry = mesh.geometry;
  if (!geometry) {
    return { status: 'unavailable', anchorId };
  }

  const indices = triangleVertexIndices(mesh, primitiveIndex, binding.triangleIndex);
  if (!indices) {
    return { status: 'unavailable', anchorId };
  }

  readDeformedVertex(mesh, indices[0], _vertex);
  readDeformedVertex(mesh, indices[1], _vertexB);
  readDeformedVertex(mesh, indices[2], _vertexC);

  const { u, v, w } = binding.barycentric;
  _world.copy(_vertex).multiplyScalar(u);
  _world.addScaledVector(_vertexB, v);
  _world.addScaledVector(_vertexC, w);

  mesh.localToWorld(_world);

  const out = target ?? new THREE.Vector3();
  out.copy(_world);

  return {
    status: 'available',
    anchorId,
    x: out.x,
    y: out.y,
    z: out.z,
  };
}

export function evaluateFaceAnchorsManifest(
  root: THREE.Object3D,
  manifest: SagaTreeFaceAnchorsManifestV1,
): FaceAnchorRuntimeSnapshotV1 {
  root.updateMatrixWorld(true);
  const nodeIndex = buildFaceAnchorNodeIndex(root);
  const evaluations: Partial<Record<SagaTreeFaceAnchorId, FaceAnchorEvaluationV1>> = {};

  for (const [id, binding] of Object.entries(manifest.anchors)) {
    if (!binding) continue;
    const anchorId = id as SagaTreeFaceAnchorId;
    evaluations[anchorId] = evaluateFaceAnchorWorldPosition(nodeIndex, anchorId, binding);
  }

  return { evaluations };
}
