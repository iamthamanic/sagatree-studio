/**
 * avatar-horn-style-runtime — Skinning-safe live color & 9-morph control
 * (`sd_horn_swept/ram/crown`, `sd_horn_spread_pos/neg`, `sd_horn_scale_pos/neg`, `sd_horn_y_pos/neg`)
 * for Blender CC-03 skull-socketed horn GLBs (`horns-curved`, `horns-small`).
 * Clones only horn materials per mounted slot so cached GLB templates are never mutated.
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

const clonedHornMap = new WeakMap<THREE.Object3D, ClonedHornState>();

function isHornMaterialName(name: string | undefined): boolean {
  return `${name ?? ''}`.toLowerCase().includes('horn');
}

function isHornSlotRoot(root: THREE.Object3D): boolean {
  if (`${root.name}`.toLowerCase().includes('horn')) return true;
  let found = false;
  root.traverse((obj) => {
    if (found) return;
    if (`${obj.name}`.toLowerCase().includes('horn')) found = true;
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (mats.some((m) => isHornMaterialName(m?.name))) found = true;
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
      if (!isHornMaterialName(raw?.name)) return raw;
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

export function disposeHornClonedMaterials(root: THREE.Object3D): void {
  const prev = clonedHornMap.get(root);
  if (!prev) return;
  for (const entry of prev.materials) {
    entry.mat.dispose();
  }
  clonedHornMap.delete(root);
}

export function applyHornStyleToSlot(
  root: THREE.Object3D,
  style: AvatarHornStyleV1 | undefined,
): void {
  if (!isHornSlotRoot(root)) return;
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
  // Map full [0.5..1.8] slider smoothly without a dead zone when shape === 'small'.
  const effectiveScale = style.shape === 'small' ? 0.5 + (safeScale - 0.5) * 0.52 : safeScale;
  const ox = clampFinite(style.offsetX, -0.4, 0.4, 0);
  const oy = clampFinite(style.offsetY, -0.4, 0.4, 0);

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

    setTarget('sd_horn_swept', style.shape === 'swept' ? 1 : 0);
    setTarget('sd_horn_ram', style.shape === 'ram' ? 1 : 0);
    setTarget('sd_horn_crown', style.shape === 'crown' ? 1 : 0);
    setTarget('sd_horn_scale_pos', effectiveScale > 1 ? Math.min(1, (effectiveScale - 1) / 0.8) : 0);
    setTarget('sd_horn_scale_neg', effectiveScale < 1 ? Math.min(1, (1 - effectiveScale) / 0.5) : 0);
    setTarget('sd_horn_spread_pos', ox > 0 ? Math.min(1, ox / 0.4) : 0);
    setTarget('sd_horn_spread_neg', ox < 0 ? Math.min(1, -ox / 0.4) : 0);
    setTarget('sd_horn_y_pos', oy > 0 ? Math.min(1, oy / 0.4) : 0);
    setTarget('sd_horn_y_neg', oy < 0 ? Math.min(1, -oy / 0.4) : 0);
  });
}
