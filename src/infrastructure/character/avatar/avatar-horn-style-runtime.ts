/**
 * avatar-horn-style-runtime — Skinning-safe live color, 9-morph & head-pivot tilt control
 * (`sd_horn_swept/ram/crown`, `sd_horn_spread_pos/neg`, `sd_horn_scale_pos/neg`, `sd_horn_y_pos/neg`)
 * for Blender CC-03 skull-socketed horn GLBs (`horns-curved`, `horns-small`, `horns-ram`) & `antennae`.
 * Clones only horn/antenna materials per mounted slot so cached GLB templates are never mutated.
 * Location: src/infrastructure/character/avatar/avatar-horn-style-runtime.ts
 */

import * as THREE from 'three';
import type { AvatarHornStyleV1 } from '../../../domains/character/avatar';

const HORN_HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const HORN_MORPH_NAMES = [
  'sd_horn_swept',
  'sd_horn_ram',
  'sd_horn_crown',
  'sd_horn_scale_pos',
  'sd_horn_scale_neg',
  'sd_horn_spread_pos',
  'sd_horn_spread_neg',
  'sd_horn_y_pos',
  'sd_horn_y_neg',
] as const;

interface ClonedHornState {
  materials: Array<{ mat: THREE.MeshStandardMaterial & { shadeColorFactor?: THREE.Color }; baseColor: THREE.Color; baseShade?: THREE.Color }>;
}

interface HornPivotState {
  pivotBone: THREE.Bone;
  baseLocalPos: THREE.Vector3;
  origHeadInv?: THREE.Matrix4;
  isAntennae: boolean;
}

const clonedHornMap = new WeakMap<THREE.Object3D, ClonedHornState>();
const hornPivotMap = new WeakMap<THREE.Object3D, HornPivotState>();

function isHornOrAntennaMaterialName(name: string | undefined): boolean {
  const n = `${name ?? ''}`.toLowerCase();
  return n.includes('horn') || n.includes('ant_chitin') || n.includes('ant_glow');
}

function isAntennaeRoot(root: THREE.Object3D): boolean {
  if (`${root.name}`.toLowerCase().includes('antennae')) return true;
  let found = false;
  root.traverse((obj) => {
    if (!found && `${obj.name}`.toLowerCase().includes('antennae')) found = true;
  });
  return found;
}

function isHornSlotRoot(root: THREE.Object3D): boolean {
  const rn = `${root.name}`.toLowerCase();
  if (rn.includes('horn') || rn.includes('antennae')) return true;
  let found = false;
  root.traverse((obj) => {
    if (found) return;
    const on = `${obj.name}`.toLowerCase();
    if (on.includes('horn') || on.includes('antennae')) found = true;
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (mats.some((m) => isHornOrAntennaMaterialName(m?.name))) found = true;
    }
  });
  return found;
}

function ensureClonedHornState(root: THREE.Object3D): ClonedHornState {
  const existing = clonedHornMap.get(root);
  if (existing) return existing;
  const state: ClonedHornState = { materials: [] };
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isArr = Array.isArray(obj.material);
    const mats = isArr ? obj.material : [obj.material];
    const nextMats = mats.map((raw) => {
      if (!isHornOrAntennaMaterialName(raw?.name)) return raw;
      const cloned = raw.clone() as THREE.MeshStandardMaterial & { shadeColorFactor?: THREE.Color };
      if (cloned.color) {
        state.materials.push({
          mat: cloned,
          baseColor: cloned.color.clone(),
          baseShade: cloned.shadeColorFactor ? cloned.shadeColorFactor.clone() : undefined,
        });
      }
      return cloned;
    });
    obj.material = isArr ? nextMats : nextMats[0];
  });
  clonedHornMap.set(root, state);
  return state;
}

function clampFinite(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

/**
 * Clone horn/antenna materials on the mounted slot BEFORE `onSlotMounted` snapshots or
 * applies MToon/Solavis hooks, so the shared GLB template cache is never mutated.
 */
export function prepareHornCloneMaterials(root: THREE.Object3D): void {
  if (!isHornSlotRoot(root)) return;
  ensureClonedHornState(root);
}

/**
 * Attach a child `cc03-horn-pivot` bone under `hostHeadBone` positioned at the prop's
 * skull-base pivot in head-local **rest-pose** space and substitute it for the `head` joint
 * in the clone's SkinnedMesh skeleton. Rotating/scaling/translating this bone tracks LiveAct
 * & idle head motion on GPU skinning while keeping all `sd_horn_*` morphs intact.
 */
export function attachHornPivotToClone(
  clone: THREE.Object3D,
  hostHeadBone: THREE.Bone | undefined,
): void {
  if (!hostHeadBone) return;
  const prev = hornPivotMap.get(clone);
  if (prev) {
    if (prev.pivotBone.parent === hostHeadBone) return;
    prev.pivotBone.removeFromParent();
    hornPivotMap.delete(clone);
    clone.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        const bones = [...obj.skeleton.bones];
        const inverses = obj.skeleton.boneInverses.map((inv) => inv.clone());
        let restored = false;
        for (let i = 0; i < bones.length; i += 1) {
          if (bones[i] === prev.pivotBone) {
            bones[i] = hostHeadBone;
            if (prev.origHeadInv) inverses[i] = prev.origHeadInv.clone();
            restored = true;
          }
        }
        if (restored) {
          const nextSkel = new THREE.Skeleton(bones, inverses);
          obj.skeleton.dispose();
          obj.bind(nextSkel, obj.bindMatrix);
        }
      }
    });
  }
  const meshes: THREE.SkinnedMesh[] = [];
  clone.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) meshes.push(obj);
  });
  if (meshes.length === 0) return;

  const firstHeadMesh = meshes.find((m) => m.skeleton.bones.some((b) => b.name === 'head'));
  if (!firstHeadMesh) return;
  const headJointIdx = firstHeadMesh.skeleton.bones.findIndex((b) => b.name === 'head');
  const headRestInv = firstHeadMesh.skeleton.boneInverses[headJointIdx];

  hostHeadBone.updateWorldMatrix(true, false);
  clone.updateWorldMatrix(true, true);

  const bbox = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) {
      const box = m.geometry.boundingBox.clone().applyMatrix4(m.bindMatrix);
      bbox.union(box);
    }
  }
  const pivotSkelPos = bbox.isEmpty()
    ? new THREE.Vector3()
    : new THREE.Vector3(
        (bbox.min.x + bbox.max.x) * 0.5,
        bbox.min.y,
        (bbox.min.z + bbox.max.z) * 0.5,
      );
  // Use GLB rest-pose head inverseBindMatrix so live idle/LiveAct pose or stature scale
  // never displaces the pivot center on re-equip or species swap.
  const baseLocalPos = headRestInv
    ? pivotSkelPos.clone().applyMatrix4(headRestInv)
    : pivotSkelPos.clone().applyMatrix4(new THREE.Matrix4().copy(hostHeadBone.matrixWorld).invert());

  const pivotBone = new THREE.Bone();
  pivotBone.name = 'cc03-horn-pivot';
  pivotBone.position.copy(baseLocalPos);
  hostHeadBone.add(pivotBone);
  pivotBone.updateWorldMatrix(true, false);

  const pivotInvBind = new THREE.Matrix4().copy(pivotBone.matrixWorld).invert();
  for (const mesh of meshes) {
    const bones = [...mesh.skeleton.bones];
    const inverses = mesh.skeleton.boneInverses.map((inv) => inv.clone());
    let replaced = false;
    for (let i = 0; i < bones.length; i += 1) {
      if (bones[i]?.name === 'head') {
        bones[i] = pivotBone;
        const headDelta = new THREE.Matrix4()
          .copy(hostHeadBone.matrixWorld)
          .multiply(inverses[i]);
        inverses[i] = pivotInvBind.clone().multiply(headDelta);
        replaced = true;
      }
    }
    if (replaced) {
      const nextSkel = new THREE.Skeleton(bones, inverses);
      mesh.skeleton.dispose();
      mesh.bind(nextSkel, mesh.bindMatrix);
    }
  }

  hornPivotMap.set(clone, {
    pivotBone,
    baseLocalPos: baseLocalPos.clone(),
    origHeadInv: headRestInv ? headRestInv.clone() : undefined,
    isAntennae: isAntennaeRoot(clone),
  });
}

export function disposeHornClonedMaterials(root: THREE.Object3D): void {
  const prev = clonedHornMap.get(root);
  if (prev) {
    for (const entry of prev.materials) {
      entry.mat.dispose();
    }
    clonedHornMap.delete(root);
  }
  const pivot = hornPivotMap.get(root);
  if (pivot) {
    pivot.pivotBone.removeFromParent();
    hornPivotMap.delete(root);
  }
}

export function applyHornStyleToSlot(
  root: THREE.Object3D,
  style: AvatarHornStyleV1 | undefined,
): void {
  if (!isHornSlotRoot(root)) return;
  const pivot = hornPivotMap.get(root);
  if (!style) {
    const prev = clonedHornMap.get(root);
    if (prev) {
      for (const entry of prev.materials) {
        entry.mat.color.copy(entry.baseColor);
        if (entry.mat.shadeColorFactor && entry.baseShade) {
          entry.mat.shadeColorFactor.copy(entry.baseShade);
        }
      }
    }
    if (pivot) {
      pivot.pivotBone.position.copy(pivot.baseLocalPos);
      pivot.pivotBone.rotation.set(0, 0, 0);
      pivot.pivotBone.scale.set(1, 1, 1);
    }
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const infl = obj.morphTargetInfluences;
      if (!dict || !infl) return;
      for (const name of HORN_MORPH_NAMES) {
        const idx = dict[name];
        if (typeof idx === 'number' && idx >= 0 && idx < infl.length) infl[idx] = 0;
      }
    });
    return;
  }

  const state = ensureClonedHornState(root);
  const safeScale = clampFinite(style.scale, 0.5, 1.8, 1);
  const effectiveScale = style.shape === 'small' ? 0.5 + (safeScale - 0.5) * 0.52 : safeScale;
  const ox = clampFinite(style.offsetX, -0.4, 0.4, 0);
  const oy = clampFinite(style.offsetY, -0.4, 0.4, 0);
  const tiltDeg = clampFinite(style.tilt ?? 0, -35, 35, 0);

  if (pivot) {
    pivot.pivotBone.rotation.set(THREE.MathUtils.degToRad(tiltDeg), 0, 0);
    if (pivot.isAntennae) {
      pivot.pivotBone.scale.setScalar(safeScale);
      pivot.pivotBone.position.set(
        pivot.baseLocalPos.x + ox * 0.08,
        pivot.baseLocalPos.y + oy * 0.08,
        pivot.baseLocalPos.z,
      );
    } else {
      pivot.pivotBone.scale.set(1, 1, 1);
      pivot.pivotBone.position.copy(pivot.baseLocalPos);
    }
  }

  if (typeof style.color === 'string' && HORN_HEX_RE.test(style.color.trim())) {
    const tintColor = new THREE.Color(style.color.trim());
    for (const entry of state.materials) {
      entry.mat.color.copy(tintColor);
      if (entry.mat.shadeColorFactor) {
        entry.mat.shadeColorFactor.copy(tintColor).multiplyScalar(0.72);
      }
    }
  }

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const dict = obj.morphTargetDictionary;
    const infl = obj.morphTargetInfluences;
    if (!dict || !infl) return;

    const setTarget = (name: string, weight: number) => {
      const idx = dict[name];
      if (typeof idx === 'number' && idx >= 0 && idx < infl.length) {
        infl[idx] = Math.max(0, Math.min(1, weight));
      }
    };

    const forceRam = style.traitId === 'horns-ram' || style.shape === 'ram';
    setTarget('sd_horn_swept', !forceRam && style.shape === 'swept' ? 1 : 0);
    setTarget('sd_horn_ram', forceRam ? 1 : 0);
    setTarget('sd_horn_crown', !forceRam && style.shape === 'crown' ? 1 : 0);
    setTarget('sd_horn_scale_pos', effectiveScale > 1 ? Math.min(1, (effectiveScale - 1) / 0.8) : 0);
    setTarget('sd_horn_scale_neg', effectiveScale < 1 ? Math.min(1, (1 - effectiveScale) / 0.5) : 0);
    setTarget('sd_horn_spread_pos', ox > 0 ? Math.min(1, ox / 0.4) : 0);
    setTarget('sd_horn_spread_neg', ox < 0 ? Math.min(1, -ox / 0.4) : 0);
    setTarget('sd_horn_y_pos', oy > 0 ? Math.min(1, oy / 0.4) : 0);
    setTarget('sd_horn_y_neg', oy < 0 ? Math.min(1, -oy / 0.4) : 0);
  });
}
