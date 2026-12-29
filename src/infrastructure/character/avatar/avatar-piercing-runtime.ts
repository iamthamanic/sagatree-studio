/**
 * avatar-piercing-runtime — Vertex-/landmark-anchored multi-slot ear & face piercing runtime (CC-08C).
 * Location: src/infrastructure/character/avatar/avatar-piercing-runtime.ts
 *
 * Anchors store rest-pose triangle **vertex indices** [v0, v1, v2] on `Body_Base` (NOT mutable
 * geometry.index positions), so `applyBodyMaskBits` never invalidates them. Anchors are always
 * computed in **rest-pose local space** (using the pristine unmasked index attribute captured at
 * `bindAvatar` time) so async face-anchor manifests, idle poses, or stature scales never skew them.
 */

import * as THREE from 'three';
import {
  MAX_AVATAR_PIERCINGS,
  type AvatarPiercingItemV1,
  type PiercingSlotId,
  type PiercingStyleId,
} from '../../../domains/character/avatar';
import type {
  SagaTreeFaceAnchorId,
  SagaTreeFaceAnchorTriangleBinding,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar/face-anchor-contract';

export interface PiercingVertexAnchor {
  readonly mesh: THREE.SkinnedMesh;
  readonly v0: number;
  readonly v1: number;
  readonly v2: number;
  readonly sideSign: number; // +1 left (+X), -1 right (-X), 0 center
  readonly isEar: boolean;
  readonly secondary?: {
    readonly v0: number;
    readonly v1: number;
    readonly v2: number;
  };
}

interface MountedPiercingMesh {
  readonly key: string;
  item: AvatarPiercingItemV1;
  readonly side: 'left' | 'right' | 'center';
  readonly style: PiercingStyleId;
  readonly slot: PiercingSlotId;
  readonly group: THREE.Group;
  readonly material: THREE.MeshStandardMaterial;
}

const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _pSec = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _headPos = new THREE.Vector3();
const _headQuat = new THREE.Quaternion();
const _parentInvWorld = new THREE.Matrix4();
const _parentWorldQuat = new THREE.Quaternion();
const _basis = new THREE.Matrix4();
const _userEuler = new THREE.Euler();
const _userQuat = new THREE.Quaternion();
const _mid = new THREE.Vector3();
const _spanDir = new THREE.Vector3();
const _outDir = new THREE.Vector3();
const _projScratch = new THREE.Vector3();
const _tmpRest = new THREE.Vector3();

function isExcludedMesh(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('cc03-') || cur.name === 'Body_Mask') return true;
    cur = cur.parent;
  }
  return false;
}

function readDeformedLocalVertex(
  mesh: THREE.SkinnedMesh,
  vertexIndex: number,
  out: THREE.Vector3,
): void {
  const geom = mesh.geometry;
  const pos = geom.getAttribute('position');
  if (!pos || vertexIndex < 0 || vertexIndex >= pos.count) {
    out.set(0, 0, 0);
    return;
  }
  out.fromBufferAttribute(pos, vertexIndex);
  const morphPositions = geom.morphAttributes.position;
  const influences = mesh.morphTargetInfluences;
  if (morphPositions?.length && influences?.length) {
    for (let i = 0; i < morphPositions.length; i += 1) {
      const w = influences[i] ?? 0;
      if (w === 0) continue;
      const attr = morphPositions[i];
      if (!attr) continue;
      _delta.fromBufferAttribute(attr, vertexIndex);
      out.addScaledVector(_delta, w);
    }
  }
  if (typeof mesh.applyBoneTransform === 'function') {
    mesh.applyBoneTransform(vertexIndex, out);
  }
}

/**
 * Pure helper exported for Node self-tests: evaluates a vertex-indexed anchor
 * on a morphed/skinned mesh in world space and returns its centroid + surface normal.
 */
export function evaluateDeformedSurfaceFrame(
  mesh: THREE.SkinnedMesh,
  v0: number,
  v1: number,
  v2: number,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  readDeformedLocalVertex(mesh, v0, _p0);
  readDeformedLocalVertex(mesh, v1, _p1);
  readDeformedLocalVertex(mesh, v2, _p2);
  outPos.copy(_p0).add(_p1).add(_p2).multiplyScalar(1 / 3);
  _e1.subVectors(_p1, _p0);
  _e2.subVectors(_p2, _p0);
  outNormal.crossVectors(_e1, _e2);
  if (outNormal.lengthSq() > 1e-12) outNormal.normalize();
  else outNormal.set(0, 0, 1);
  outPos.applyMatrix4(mesh.matrixWorld);
  outNormal.transformDirection(mesh.matrixWorld).normalize();
}

function readRestBindingLocal(
  mesh: THREE.SkinnedMesh,
  origIndex: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null,
  binding: SagaTreeFaceAnchorTriangleBinding | undefined,
): THREE.Vector3 | null {
  if (!binding) return null;
  const pos = mesh.geometry.getAttribute('position');
  if (!pos) return null;
  const groups = mesh.geometry.groups;
  let offset = 0;
  let triCount = origIndex ? Math.floor(origIndex.count / 3) : Math.floor(pos.count / 3);
  if (groups && groups.length > 0) {
    if (binding.primitiveIndex < 0 || binding.primitiveIndex >= groups.length) return null;
    const g = groups[binding.primitiveIndex];
    offset = g.start;
    triCount = Math.floor(g.count / 3);
  } else if (binding.primitiveIndex !== 0) {
    return null;
  }
  if (binding.triangleIndex < 0 || binding.triangleIndex >= triCount) return null;
  const base = offset + binding.triangleIndex * 3;
  const i0 = origIndex ? origIndex.getX(base) : base;
  const i1 = origIndex ? origIndex.getX(base + 1) : base + 1;
  const i2 = origIndex ? origIndex.getX(base + 2) : base + 2;
  if (i0 >= pos.count || i1 >= pos.count || i2 >= pos.count) return null;
  const { u, v, w } = binding.barycentric;
  const out = new THREE.Vector3();
  _p0.fromBufferAttribute(pos, i0);
  _p1.fromBufferAttribute(pos, i1);
  _p2.fromBufferAttribute(pos, i2);
  out.copy(_p0).multiplyScalar(u).addScaledVector(_p1, v).addScaledVector(_p2, w);
  return out;
}

function findNearestRestTriplet(
  mesh: THREE.SkinnedMesh,
  origIndex: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null,
  targetLocal: THREE.Vector3,
  sideSign: number,
  earBand?: { yMin: number; yMax: number; zMax: number; minAbsX: number },
): { v0: number; v1: number; v2: number } | null {
  const pos = mesh.geometry.getAttribute('position');
  if (!pos || pos.count < 3) return null;

  let bestV = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    _tmpRest.fromBufferAttribute(pos, i);
    if (sideSign > 0 && _tmpRest.x < 0.001) continue;
    if (sideSign < 0 && _tmpRest.x > -0.001) continue;
    if (earBand) {
      if (_tmpRest.y < earBand.yMin || _tmpRest.y > earBand.yMax || _tmpRest.z > earBand.zMax) continue;
      if (Math.abs(_tmpRest.x) < earBand.minAbsX) continue;
    }
    const d2 = _tmpRest.distanceToSquared(targetLocal);
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestV = i;
    }
  }
  if (bestV < 0) return null;

  if (origIndex) {
    for (let t = 0; t + 2 < origIndex.count; t += 3) {
      const a = origIndex.getX(t);
      const b = origIndex.getX(t + 1);
      const c = origIndex.getX(t + 2);
      if (a === bestV || b === bestV || c === bestV) {
        return { v0: a, v1: b, v2: c };
      }
    }
    return null;
  }
  const base = Math.floor(bestV / 3) * 3;
  if (base + 2 >= pos.count) return null;
  return { v0: base, v1: base + 1, v2: base + 2 };
}

function findPrimaryBodyMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let body: THREE.SkinnedMesh | null = null;
  let fallback: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    if (isExcludedMesh(obj) || !(obj instanceof THREE.SkinnedMesh)) return;
    if (!obj.geometry?.getAttribute('position')) return;
    if (obj.name === 'Body_Base' || obj.parent?.name === 'Body_Base') {
      if (!body || obj.geometry.attributes.position.count > body.geometry.attributes.position.count) {
        body = obj;
      }
    } else if (!fallback) {
      fallback = obj;
    }
  });
  return body ?? fallback;
}

function findHeadBones(root: THREE.Object3D): {
  headBone: THREE.Bone | null;
  eyeLBone: THREE.Bone | null;
  eyeRBone: THREE.Bone | null;
} {
  let headBone: THREE.Bone | null = null;
  let eyeLBone: THREE.Bone | null = null;
  let eyeRBone: THREE.Bone | null = null;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Bone)) return;
    const n = obj.name.toLowerCase();
    if (!headBone && n === 'head') headBone = obj;
    if (!eyeLBone && (n === 'lefteye' || n === 'left_eye')) eyeLBone = obj;
    if (!eyeRBone && (n === 'righteye' || n === 'right_eye')) eyeRBone = obj;
  });
  return { headBone, eyeLBone, eyeRBone };
}

function getBoneRestLocalInMesh(
  mesh: THREE.SkinnedMesh,
  boneName: string,
  fallback: THREE.Vector3,
): THREE.Vector3 {
  const skel = mesh.skeleton;
  if (!skel) return fallback;
  const idx = skel.bones.findIndex((b) => b.name.toLowerCase() === boneName);
  if (idx < 0 || !skel.boneInverses[idx]) return fallback;
  const restWorld = new THREE.Matrix4().copy(skel.boneInverses[idx]).invert();
  return new THREE.Vector3().setFromMatrixPosition(restWorld);
}

function createPiercingGeometryGroup(
  slot: PiercingSlotId,
  style: PiercingStyleId,
  material: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `piercing-${slot}-${style}`;
  const isEar = slot.startsWith('ear_');
  const baseR = isEar ? 0.0052 : 0.0042;
  const tubeR = isEar ? 0.0011 : 0.0009;

  if (style === 'ring') {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(baseR, tubeR, 10, 22), material);
    mesh.position.set(0, -baseR * 0.65, 0);
    mesh.rotation.y = Math.PI * 0.5;
    g.add(mesh);
  } else if (style === 'horseshoe') {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(baseR * 0.95, tubeR, 10, 20, Math.PI * 1.45), material);
    mesh.rotation.z = Math.PI * 0.775;
    mesh.position.set(0, -baseR * 0.55, 0);
    g.add(mesh);
    const ballGeo = new THREE.SphereGeometry(tubeR * 1.7, 8, 8);
    const b1 = new THREE.Mesh(ballGeo, material);
    const b2 = new THREE.Mesh(ballGeo, material);
    b1.position.set(-baseR * 0.68, -baseR * 1.15, 0);
    b2.position.set(baseR * 0.68, -baseR * 1.15, 0);
    g.add(b1, b2);
  } else if (style === 'drop') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(baseR * 0.78, tubeR * 0.95, 8, 18), material);
    ring.position.set(0, -baseR * 0.5, 0);
    ring.rotation.y = Math.PI * 0.5;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(baseR * 0.72, 0), material);
    gem.position.set(0, -baseR * 2.1, 0);
    gem.scale.set(0.65, 1.35, 0.65);
    g.add(ring, gem);
  } else if (style === 'barbell') {
    const len = slot === 'ear_industrial' ? 0.026 : 0.011;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 0.85, tubeR * 0.85, len, 8), material);
    rod.rotation.z = Math.PI * 0.5;
    const ballGeo = new THREE.SphereGeometry(tubeR * 1.9, 10, 10);
    const b1 = new THREE.Mesh(ballGeo, material);
    const b2 = new THREE.Mesh(ballGeo, material);
    b1.position.x = -len * 0.5;
    b2.position.x = len * 0.5;
    g.add(rod, b1, b2);
  } else {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 0.6, tubeR * 0.6, 0.004, 8), material);
    stem.rotation.x = Math.PI * 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(baseR * 0.52, 12, 10), material);
    head.position.z = 0.0022;
    g.add(stem, head);
  }

  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = false;
    }
  });
  return g;
}

function disposeGroup(group: THREE.Group): void {
  const geos = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) geos.add(obj.geometry);
  });
  for (const geo of geos) geo.dispose();
  group.removeFromParent();
}

function applyMaterialProps(mat: THREE.MeshStandardMaterial, item: AvatarPiercingItemV1): void {
  mat.color.set(item.color);
  mat.metalness = item.metallic;
  mat.roughness = Math.max(0.08, 0.42 - item.metallic * 0.28);
  if (item.emissiveGlow > 0.01) mat.emissive.set(item.color);
  else mat.emissive.set('#000000');
  mat.emissiveIntensity = item.emissiveGlow * 1.8;
}

export class AvatarPiercingRuntime {
  private readonly container = new THREE.Group();
  private readonly anchors = new Map<string, PiercingVertexAnchor>();
  private readonly mounted = new Map<string, MountedPiercingMesh>();
  private avatarRoot: THREE.Object3D | null = null;
  private bodyMesh: THREE.SkinnedMesh | null = null;
  private origIndex: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null = null;
  private headBone: THREE.Bone | null = null;
  private restEyeSpan = 0.06;
  private faceAnchorsManifest: SagaTreeFaceAnchorsManifestV1 | null = null;
  private desiredItems: readonly AvatarPiercingItemV1[] = [];
  private captureDepth = 0;
  private disposed = false;

  constructor() {
    this.container.name = 'cc03-piercings';
  }

  bindAvatar(root: THREE.Object3D | null, manifest?: SagaTreeFaceAnchorsManifestV1 | null): void {
    this.unbind();
    this.avatarRoot = root;
    if (manifest !== undefined) this.faceAnchorsManifest = manifest;
    if (!root) return;
    this.bodyMesh = findPrimaryBodyMesh(root);
    if (!this.bodyMesh) return;
    this.origIndex = this.bodyMesh.geometry.index;
    this.headBone = findHeadBones(root).headBone;
    if (root.parent) root.parent.add(this.container);
    else root.add(this.container);
    this.rebuildAnchors();
    this.syncMountedMeshes();
    this.update();
  }

  setFaceAnchorsManifest(manifest: SagaTreeFaceAnchorsManifestV1 | null): void {
    this.faceAnchorsManifest = manifest;
    if (this.avatarRoot && this.bodyMesh) {
      this.rebuildAnchors();
      this.update();
    }
  }

  syncPiercings(items: readonly AvatarPiercingItemV1[]): void {
    this.desiredItems = items.slice(0, MAX_AVATAR_PIERCINGS);
    if (this.disposed) return;
    this.syncMountedMeshes();
    this.update();
  }

  beginFaceMappingBaseFaceCapture(): () => void {
    this.captureDepth += 1;
    if (this.captureDepth === 1) this.container.visible = false;
    return () => {
      this.captureDepth = Math.max(0, this.captureDepth - 1);
      if (this.captureDepth === 0) this.container.visible = true;
    };
  }

  private resolveRestPoint(anchorId: SagaTreeFaceAnchorId, fallback: THREE.Vector3): THREE.Vector3 {
    const mesh = this.bodyMesh;
    if (!mesh) return fallback;
    const binding = this.faceAnchorsManifest?.anchors[anchorId];
    return readRestBindingLocal(mesh, this.origIndex, binding) ?? fallback;
  }

  private rebuildAnchors(): void {
    this.anchors.clear();
    const mesh = this.bodyMesh;
    if (!mesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;

    const headRest = getBoneRestLocalInMesh(mesh, 'head', new THREE.Vector3(0, 1.55, 0));
    const eyeL = getBoneRestLocalInMesh(mesh, 'lefteye', headRest.clone().add(new THREE.Vector3(0.03, 0.03, 0.075)));
    const eyeR = getBoneRestLocalInMesh(mesh, 'righteye', headRest.clone().add(new THREE.Vector3(-0.03, 0.03, 0.075)));
    const eyeMid = eyeL.clone().add(eyeR).multiplyScalar(0.5);
    const eyeSpan = Math.max(0.04, eyeL.distanceTo(eyeR));
    this.restEyeSpan = eyeSpan;
    const s = eyeSpan / 0.06;

    const yMin = eyeMid.y - 0.068 * s;
    const yMax = eyeMid.y + 0.025 * s;
    const zMax = eyeMid.z - 0.032 * s;
    const minAbsX = Math.max(0.055 * s, eyeSpan * 1.05);

    const extractEarSide = (sideSign: 1 | -1) => {
      const sideName = sideSign > 0 ? 'left' : 'right';
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let maxAbsX = 0;
      let count = 0;
      for (let i = 0; i < pos.count; i += 1) {
        _tmpRest.fromBufferAttribute(pos, i);
        if (sideSign > 0 ? _tmpRest.x < minAbsX : _tmpRest.x > -minAbsX) continue;
        if (_tmpRest.y < yMin || _tmpRest.y > yMax || _tmpRest.z > zMax) continue;
        count += 1;
        if (_tmpRest.y < minY) minY = _tmpRest.y;
        if (_tmpRest.y > maxY) maxY = _tmpRest.y;
        if (_tmpRest.z < minZ) minZ = _tmpRest.z;
        if (_tmpRest.z > maxZ) maxZ = _tmpRest.z;
        if (Math.abs(_tmpRest.x) > maxAbsX) maxAbsX = Math.abs(_tmpRest.x);
      }
      if (count === 0) return;

      const h = Math.max(0.03 * s, maxY - minY);
      const d = Math.max(0.015 * s, maxZ - minZ);
      const earBand = { yMin, yMax, zMax, minAbsX };

      const sites: Array<{ slot: PiercingSlotId; tx: number; ty: number; tz: number; sec?: [number, number, number] }> = [
        { slot: 'ear_lobe', tx: sideSign * (maxAbsX * 0.90), ty: minY + h * 0.14, tz: minZ + d * 0.62 },
        { slot: 'ear_helix', tx: sideSign * (maxAbsX * 1.00), ty: minY + h * 0.78, tz: minZ + d * 0.42 },
        { slot: 'ear_tragus', tx: sideSign * (maxAbsX * 0.86), ty: minY + h * 0.44, tz: maxZ - d * 0.10 },
        { slot: 'ear_conch', tx: sideSign * (maxAbsX * 0.91), ty: minY + h * 0.48, tz: minZ + d * 0.42 },
        {
          slot: 'ear_industrial',
          tx: sideSign * (maxAbsX * 0.98),
          ty: minY + h * 0.84,
          tz: minZ + d * 0.25,
          sec: [sideSign * (maxAbsX * 0.92), minY + h * 0.72, maxZ - d * 0.20],
        },
      ];

      for (const st of sites) {
        const tri = findNearestRestTriplet(mesh, this.origIndex, new THREE.Vector3(st.tx, st.ty, st.tz), sideSign, earBand);
        if (!tri) continue;
        const secTri = st.sec
          ? findNearestRestTriplet(mesh, this.origIndex, new THREE.Vector3(st.sec[0], st.sec[1], st.sec[2]), sideSign, earBand)
          : undefined;
        this.anchors.set(`${st.slot}:${sideName}`, { mesh, ...tri, sideSign, isEar: true, ...(secTri ? { secondary: secTri } : {}) });
      }
    };

    extractEarSide(1);
    extractEarSide(-1);

    const noseTip = this.resolveRestPoint('noseTip', eyeMid.clone().add(new THREE.Vector3(0, -0.032 * s, 0.034 * s)));
    const mouthLower = this.resolveRestPoint('mouthLower', noseTip.clone().add(new THREE.Vector3(0, -0.042 * s, -0.015 * s)));
    const mouthCornerL = this.resolveRestPoint('mouthCornerLeft', mouthLower.clone().add(new THREE.Vector3(0.022 * s, 0.008 * s, -0.006 * s)));
    const mouthCornerR = this.resolveRestPoint('mouthCornerRight', mouthLower.clone().add(new THREE.Vector3(-0.022 * s, 0.008 * s, -0.006 * s)));
    const browOuterL = this.resolveRestPoint('browLeftOuter', eyeL.clone().add(new THREE.Vector3(0.016 * s, 0.020 * s, 0.004 * s)));
    const browOuterR = this.resolveRestPoint('browRightOuter', eyeR.clone().add(new THREE.Vector3(-0.016 * s, 0.020 * s, 0.004 * s)));
    const bridgePt = eyeMid.clone().lerp(noseTip, 0.25).add(new THREE.Vector3(0, 0.004 * s, 0.014 * s));

    const mouthHalfSpan = Math.max(0.015 * s, Math.abs(mouthCornerL.x - mouthCornerR.x) * 0.5);
    const browOffsetAbs = Math.max(0.025 * s, Math.abs(browOuterL.x - browOuterR.x) * 0.5);
    const browMidY = (browOuterL.y + browOuterR.y) * 0.5;
    const browMidZ = (browOuterL.z + browOuterR.z) * 0.5;
    const lipBaseY = mouthLower.y - 0.005 * s;
    const lipBaseZ = mouthLower.z + 0.002 * s;
    const snakeX = mouthHalfSpan * 0.58;

    const addFace = (key: string, pt: THREE.Vector3, sideSign: number) => {
      const tri = findNearestRestTriplet(mesh, this.origIndex, pt, sideSign);
      if (tri) this.anchors.set(key, { mesh, ...tri, sideSign, isEar: false });
    };

    addFace('nose_nostril:left', new THREE.Vector3(noseTip.x + 0.012 * s, noseTip.y - 0.003 * s, noseTip.z - 0.010 * s), 1);
    addFace('nose_nostril:right', new THREE.Vector3(noseTip.x - 0.012 * s, noseTip.y - 0.003 * s, noseTip.z - 0.010 * s), -1);
    addFace('nose_septum:center', new THREE.Vector3(noseTip.x, noseTip.y - 0.006 * s, noseTip.z - 0.008 * s), 0);
    addFace('eyebrow:left', new THREE.Vector3(eyeMid.x + browOffsetAbs, browMidY + 0.002 * s, browMidZ + 0.003 * s), 1);
    addFace('eyebrow:right', new THREE.Vector3(eyeMid.x - browOffsetAbs, browMidY + 0.002 * s, browMidZ + 0.003 * s), -1);
    addFace('lip_labret:center', new THREE.Vector3(mouthLower.x, lipBaseY, lipBaseZ), 0);
    addFace('lip_side:left', new THREE.Vector3(mouthLower.x + snakeX, lipBaseY, lipBaseZ - 0.003 * s), 1);
    addFace('lip_side:right', new THREE.Vector3(mouthLower.x - snakeX, lipBaseY, lipBaseZ - 0.003 * s), -1);
    addFace('lip_snakebites:left', new THREE.Vector3(mouthLower.x + snakeX, lipBaseY, lipBaseZ - 0.003 * s), 1);
    addFace('lip_snakebites:right', new THREE.Vector3(mouthLower.x - snakeX, lipBaseY, lipBaseZ - 0.003 * s), -1);
    addFace('nose_bridge:center', bridgePt, 0);
  }

  private syncMountedMeshes(): void {
    const desiredMap = new Map<string, { item: AvatarPiercingItemV1; side: 'left' | 'right' | 'center' }>();
    if (this.bodyMesh) {
      for (const item of this.desiredItems) {
        const sides: Array<'left' | 'right' | 'center'> =
          item.slot === 'nose_septum' || item.slot === 'lip_labret' || item.slot === 'nose_bridge'
            ? ['center']
            : item.slot === 'lip_snakebites' || item.side === 'both'
              ? ['left', 'right']
              : [item.side];
        for (const side of sides) {
          const key = `${item.id}:${side}`;
          if (!desiredMap.has(key)) desiredMap.set(key, { item, side });
        }
      }
    }

    // Remove obsolete entries or ones whose slot/style changed
    for (const [key, entry] of [...this.mounted.entries()]) {
      const next = desiredMap.get(key);
      if (!next || next.item.slot !== entry.slot || next.item.style !== entry.style) {
        disposeGroup(entry.group);
        entry.material.dispose();
        this.mounted.delete(key);
      }
    }

    // Reuse existing GPU buffers on slider/color/glow updates; create only missing entries
    for (const [key, { item, side }] of desiredMap.entries()) {
      const existing = this.mounted.get(key);
      if (existing) {
        existing.item = item;
        applyMaterialProps(existing.material, item);
        continue;
      }
      const mat = new THREE.MeshStandardMaterial({ name: `Piercing_${item.slot}_${side}` });
      applyMaterialProps(mat, item);
      const group = createPiercingGeometryGroup(item.slot, item.style, mat);
      this.container.add(group);
      this.mounted.set(key, { key, item, side, style: item.style, slot: item.slot, group, material: mat });
    }
  }

  update(): void {
    if (this.disposed || this.mounted.size === 0 || !this.bodyMesh || !this.avatarRoot) return;
    // Update full avatar hierarchy so skeleton bones & Body_Base have current-frame matrixWorld.
    this.avatarRoot.updateMatrixWorld(true);
    const mesh = this.bodyMesh;
    if (this.headBone) {
      this.headBone.getWorldPosition(_headPos);
      this.headBone.getWorldQuaternion(_headQuat);
    } else {
      _headPos.set(0, 1.55, 0);
      _headQuat.identity();
    }
    _up.set(0, 1, 0).applyQuaternion(_headQuat).normalize();
    _fwd.set(0, 0, 1).applyQuaternion(_headQuat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_headQuat).normalize();

    const parent = this.container.parent;
    if (parent) {
      _parentInvWorld.copy(parent.matrixWorld).invert();
      parent.getWorldQuaternion(_parentWorldQuat).invert();
    } else {
      _parentInvWorld.identity();
      _parentWorldQuat.identity();
    }
    const worldScale = this.restEyeSpan / 0.06;

    for (const m of this.mounted.values()) {
      const anchor = this.anchors.get(`${m.item.slot}:${m.side}`);
      if (!anchor) {
        m.group.visible = false;
        continue;
      }
      m.group.visible = true;
      evaluateDeformedSurfaceFrame(mesh, anchor.v0, anchor.v1, anchor.v2, _mid, _normal);

      _outDir.copy(_mid).sub(_headPos);
      if (anchor.isEar) {
        _normal.copy(_right).multiplyScalar(anchor.sideSign);
      } else if (_normal.dot(_outDir) < 0) {
        _normal.negate();
      }

      if (anchor.isEar) {
        _e1.copy(_fwd);
        _e2.copy(_up);
      } else {
        _projScratch.copy(_normal).multiplyScalar(_right.dot(_normal));
        _e1.copy(_right).sub(_projScratch);
        if (_e1.lengthSq() < 1e-6) {
          _projScratch.copy(_normal).multiplyScalar(_up.dot(_normal));
          _e1.copy(_up).sub(_projScratch);
        }
        if (_e1.lengthSq() < 1e-6) _e1.set(0, 0, 1);
        _e1.normalize();
        _e2.crossVectors(_normal, _e1);
        if (_e2.lengthSq() < 1e-6) _e2.copy(_up);
        else _e2.normalize();
      }

      if (anchor.secondary && m.item.slot === 'ear_industrial') {
        evaluateDeformedSurfaceFrame(
          mesh,
          anchor.secondary.v0,
          anchor.secondary.v1,
          anchor.secondary.v2,
          _pSec,
          _projScratch,
        );
        _spanDir.subVectors(_pSec, _mid);
        if (_spanDir.lengthSq() > 1e-6) {
          _e1.copy(_spanDir).normalize();
          _e2.crossVectors(_normal, _e1);
          if (_e2.lengthSq() < 1e-6) _e2.copy(_up);
          else _e2.normalize();
        }
        _mid.add(_pSec).multiplyScalar(0.5);
      }

      const xScale = (anchor.isEar ? 0.016 : 0.014) * worldScale;
      const yScale = (anchor.isEar ? 0.018 : 0.014) * worldScale;
      const zScale = 0.010 * worldScale;
      const baseOut = (
        m.item.slot === 'ear_helix'
          ? 0.0045
          : m.item.slot === 'lip_snakebites' || m.item.slot === 'lip_side' || m.item.slot === 'lip_labret'
            ? 0.0030
            : m.item.style === 'stud'
              ? 0.0008
              : 0.0016
      ) * worldScale;
      const ox = m.item.offsetX * xScale * (m.side === 'right' && !anchor.isEar ? -1 : 1);
      const oy = m.item.offsetY * yScale;
      const oz = m.item.depth * zScale + baseOut;
      _mid.addScaledVector(_e1, ox).addScaledVector(_e2, oy).addScaledVector(_normal, oz);

      if (parent) _mid.applyMatrix4(_parentInvWorld);
      m.group.position.copy(_mid);

      _basis.makeBasis(_e1, _e2, _normal);
      m.group.quaternion.setFromRotationMatrix(_basis);
      if (parent) m.group.quaternion.premultiply(_parentWorldQuat);
      _userEuler.set(0, 0, THREE.MathUtils.degToRad(m.item.rotation));
      _userQuat.setFromEuler(_userEuler);
      m.group.quaternion.multiply(_userQuat);
      m.group.scale.setScalar(m.item.scale);
    }
  }

  getActiveCount(): number {
    return this.mounted.size;
  }

  unbind(): void {
    for (const m of this.mounted.values()) {
      disposeGroup(m.group);
      m.material.dispose();
    }
    this.mounted.clear();
    this.anchors.clear();
    this.container.removeFromParent();
    this.container.visible = true;
    this.captureDepth = 0;
    this.avatarRoot = null;
    this.bodyMesh = null;
    this.origIndex = null;
    this.headBone = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unbind();
  }
}
