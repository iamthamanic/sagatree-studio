/**
 * avatar-creator-shader-hair — Hair, beard & eyebrow material tint helpers (CC-06).
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-hair.ts
 *
 * Extracted from avatar-creator-shader-runtime.ts to stay cleanly under the 800-LOC ratchet
 * while keeping head hair, beard, and eyebrow tint caches strictly separated from skin/eye/lip maps.
 */

import * as THREE from 'three';
import type { AvatarCreatorStyleV1 } from '../../../domains/character/avatar';
import {
  createSolavisHairMaterial,
  disposeSolavisHairMaterial,
  getSolavisHairMaterialHandle,
  updateSolavisHairMaterial,
  type SolavisHairSlot,
  type SolavisSoftToonLightingMood,
} from '../../solavis-engine';
import {
  applyAlphaCutoutFlags,
  hexToRgb,
  isBeardMaterialName,
  isEyebrowMaterialName,
  isHairMaterialName,
  mixRgb,
  sanitizeColorHex,
  setMatTextures,
  type MaterialBaseline,
  type MutableMat,
} from './avatar-creator-shader-materials';
import { HAIR_SIZE } from './avatar-creator-shader-canvas';
import { drawHairGradient } from './avatar-creator-shader-pbr-maps';

const SCULPTED_OPAQUE_HAIR_RE = /^(?:hair_3d_|beard_3d_|hair_eyebrow_)/i;
const HAIR_CARD_MATERIAL_RE = /^(?:hair_card_|beard_card_)/i;
const MESHY_HAIR_MATERIAL_RE = /^(?:hair_meshy_.*|mat_[a-z0-9-]+-hair)$/i;

export function isMeshyHairMaterial(mat: THREE.Material): boolean {
  const name = mat.name ?? '';
  if (!MESHY_HAIR_MATERIAL_RE.test(name)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}

export interface SolavisHairSwapEntry {
  mesh: THREE.Mesh;
  slotIndex: number;
  original: THREE.Material;
  solavisMat: THREE.MeshStandardMaterial;
  slot: SolavisHairSlot;
}

export function isHairCardMaterial(mat: THREE.Material): boolean {
  const name = mat.name ?? '';
  if (!HAIR_CARD_MATERIAL_RE.test(name)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}

export function isSculptedOpaqueHairMaterial(mat: THREE.Material): boolean {
  const m = mat as THREE.Material & { alphaTest?: number; transparent?: boolean };
  const name = mat.name ?? '';
  if (!SCULPTED_OPAQUE_HAIR_RE.test(name)) return false;
  if (m.transparent || (typeof m.alphaTest === 'number' && m.alphaTest > 0)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}

function resolveHairSlotForName(name: string): SolavisHairSlot | null {
  if (isEyebrowMaterialName(name)) return 'eyebrows';
  if (isBeardMaterialName(name)) return 'beard';
  if (isHairMaterialName(name)) return 'hair';
  return null;
}

function computeMeshLocalYBounds(mesh: THREE.Mesh): { minY: number; spanY: number } {
  const geom = mesh.geometry;
  if (!geom) return { minY: 0, spanY: 0.45 };
  if (!geom.boundingBox) geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb || !Number.isFinite(bb.min.y) || !Number.isFinite(bb.max.y) || bb.max.y - bb.min.y < 0.02) {
    return { minY: 0, spanY: 0.45 };
  }
  return { minY: bb.min.y, spanY: bb.max.y - bb.min.y };
}

/**
 * Upgrade opaque sculpted 3D hair/beard/eyebrow materials under `root` to `SOLAVIS-05`
 * `createSolavisHairMaterial` (Kajiya-Kay anisotropic highlight + root AO + Soft-Toon sync).
 * Leaves legacy `.mhclo` `MASK` materials untouched.
 */
export function upgradeSculptedHairRoot(
  root: THREE.Object3D,
  swapsMap: WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>,
  opts: {
    readonly mood?: SolavisSoftToonLightingMood;
    readonly softToonEnabled?: boolean;
  } = {},
): THREE.MeshStandardMaterial[] {
  const mood: SolavisSoftToonLightingMood = opts.mood ?? 'daylight';
  const strength = opts.softToonEnabled === false ? 0 : 1;
  const entries: SolavisHairSwapEntry[] = [];
  const created: THREE.MeshStandardMaterial[] = [];
  const matCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isArray = Array.isArray(obj.material);
    const mats = isArray ? (obj.material as THREE.Material[]) : [obj.material];
    const bounds = computeMeshLocalYBounds(obj);
    for (let i = 0; i < mats.length; i += 1) {
      const orig = mats[i];
      if (!orig || getSolavisHairMaterialHandle(orig)) continue;
      if (isMeshyHairMaterial(orig)) continue; // Keep baked Meshy PBR hair intact (no gradient overwrite)
      const isCard = isHairCardMaterial(orig);
      const isOpaqueSculpt = !isCard && isSculptedOpaqueHairMaterial(orig);
      if (!isCard && !isOpaqueSculpt) continue;
      const slot: SolavisHairSlot = resolveHairSlotForName(orig.name ?? '') ?? 'hair';
      let next = matCache.get(orig);
      if (!next) {
        const std = orig as THREE.MeshStandardMaterial;
        const isScalp = /scalp/i.test(orig.name ?? '');
        next = createSolavisHairMaterial({
          slot,
          alphaMode: isCard ? 'alpha-hash' : 'opaque',
          side: isCard ? THREE.DoubleSide : THREE.FrontSide,
          baseColor: std.color ? std.color.clone() : '#2B201B',
          roughness: slot === 'eyebrows' ? 0.84 : (isScalp ? 0.90 : (isCard ? 0.82 : 0.78)),
          rootAoStrength: slot === 'eyebrows' ? 0 : (isScalp ? 0.08 : (isCard ? 0.14 : 0.16)),
          rootPolarity: 'top',
          rootMinY: bounds.minY,
          rootSpanY: bounds.spanY,
          softToon: { lightingMood: mood, strength },
          outlineExcluded: isCard,
          sourceMaps: {
            map: std.map,
            normalMap: isCard ? std.normalMap : null,
            roughnessMap: isCard ? std.roughnessMap : null,
            metalnessMap: std.metalnessMap,
            aoMap: std.aoMap,
          },
        });
        next.name = orig.name;
        matCache.set(orig, next);
        created.push(next);
      }
      if (isArray) (obj.material as THREE.Material[])[i] = next;
      else obj.material = next;
      entries.push({ mesh: obj, slotIndex: isArray ? i : -1, original: orig, solavisMat: next, slot });
    }
  });

  if (entries.length > 0) {
    const prev = swapsMap.get(root) ?? [];
    swapsMap.set(root, [...prev, ...entries]);
  }
  return created;
}

/** Restore original GLB materials and dispose Solavis hair wrappers (`ownsTextures: false`). */
export function restoreSculptedHairRoot(
  root: THREE.Object3D,
  swapsMap: WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>,
): void {
  const entries = swapsMap.get(root);
  if (!entries || entries.length === 0) return;
  const toDispose = new Set<THREE.MeshStandardMaterial>();
  for (const e of entries) {
    if (e.slotIndex >= 0 && Array.isArray(e.mesh.material)) {
      e.mesh.material[e.slotIndex] = e.original;
    } else {
      e.mesh.material = e.original;
    }
    toDispose.add(e.solavisMat);
  }
  swapsMap.delete(root);
  for (const m of toDispose) disposeSolavisHairMaterial(m);
}

export interface HairBucketState {
  hairMaterials: THREE.Material[];
  beardMaterials: THREE.Material[];
  eyebrowMaterials: THREE.Material[];
  baselineMap: Map<THREE.Material, MaterialBaseline>;
  lastHairKey: string;
  lastBeardKey: string;
  lastEyebrowKey: string;
  hairRedrawCount: number;
  hairTex: THREE.CanvasTexture | null;
  softToonEnabled?: boolean;
  lightingMood?: SolavisSoftToonLightingMood;
  ensureHairCanvas: () => HTMLCanvasElement | null;
  ensureHairTexture: (canvas: HTMLCanvasElement) => THREE.CanvasTexture;
}

function applyBucketTint(
  mats: readonly THREE.Material[],
  baselineMap: ReadonlyMap<THREE.Material, MaterialBaseline>,
  hex: string,
  graying: number,
  softToonStrength: number,
  lightingMood: SolavisSoftToonLightingMood,
): void {
  const rgb = mixRgb(hexToRgb(hex), [208, 212, 218], graying * 0.78);
  const tint = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  const ungrayed = new THREE.Color(hex);
  const shade = tint.clone().multiplyScalar(0.68);
  const hiColor = ungrayed.clone().lerp(new THREE.Color('#D4B499'), 0.42);
  for (const mat of mats) {
    if (mat instanceof THREE.MeshStandardMaterial && getSolavisHairMaterialHandle(mat)) {
      updateSolavisHairMaterial(mat, {
        baseColor: ungrayed,
        highlightColor: hiColor,
        highlightStrength: 0.08,
        graying,
        softToon: { lightingMood, strength: softToonStrength },
      });
      continue;
    }
    const baseline = baselineMap.get(mat);
    const m = mat as MutableMat;
    let defineChanged = false;
    if (baseline?.originalMap) {
      defineChanged = setMatTextures(m, {
        map: baseline.originalMap,
        shadeMultiplyTexture: baseline.originalMap,
      });
      if (applyAlphaCutoutFlags(m, baseline)) defineChanged = true;
    }
    m.color?.copy(tint);
    if (m.shadeColorFactor) m.shadeColorFactor.copy(shade);
    if (defineChanged) mat.needsUpdate = true;
  }
}

export function applyHairBuckets(
  state: HairBucketState,
  style: AvatarCreatorStyleV1,
  hairColorHex: string,
): void {
  const safeHairHex = sanitizeColorHex(hairColorHex, '#231D1A');
  const hairBase = sanitizeColorHex(style.hair.baseColor || safeHairHex, safeHairHex);
  const hairHi = sanitizeColorHex(style.hair.highlightColor, '#6C5442');
  const hiStrength = Number.isFinite(style.hair.highlightStrength)
    ? Math.max(0, Math.min(1, style.hair.highlightStrength))
    : 0;
  const graying = Number.isFinite(style.hair.graying)
    ? Math.max(0, Math.min(1, style.hair.graying))
    : 0;
  const softToonStrength = state.softToonEnabled === false ? 0 : 1;
  const lightingMood: SolavisSoftToonLightingMood = state.lightingMood ?? 'daylight';

  const blendedHair = mixRgb(
    mixRgb(hexToRgb(hairBase), hexToRgb(hairHi), hiStrength * 0.42),
    [208, 212, 218],
    graying * 0.78,
  );
  const hairTint = new THREE.Color().setRGB(
    blendedHair[0] / 255,
    blendedHair[1] / 255,
    blendedHair[2] / 255,
    THREE.SRGBColorSpace,
  );
  const hairShadeTint = hairTint.clone().multiplyScalar(0.68);
  const solavisBase = new THREE.Color(hairBase);
  const solavisHi = new THREE.Color(hairHi);

  const untexturedHairMats: THREE.Material[] = [];
  for (const mat of state.hairMaterials) {
    if (isMeshyHairMaterial(mat)) {
      const m = mat as MutableMat;
      const baseline = state.baselineMap.get(mat);
      let defineChanged = false;
      if (baseline?.originalMap) {
        defineChanged = setMatTextures(m, { map: baseline.originalMap, shadeMultiplyTexture: baseline.originalMap });
      }
      m.color?.setRGB(1, 1, 1);
      if (m.transparent !== false) { m.transparent = false; defineChanged = true; }
      if (m.alphaTest !== 0) { m.alphaTest = 0; defineChanged = true; }
      if (m.depthWrite !== true) m.depthWrite = true;
      if (m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; defineChanged = true; }
      if (defineChanged) mat.needsUpdate = true;
      continue;
    }
    if (mat instanceof THREE.MeshStandardMaterial && getSolavisHairMaterialHandle(mat)) {
      const isStreakMat = /streak/i.test(mat.name ?? '');
      if (isStreakMat) {
        const streakMix = hiStrength <= 0 ? 0 : Math.min(1, hiStrength * 1.45);
        const streakRgb = mixRgb(hexToRgb(hairBase), hexToRgb(hairHi), streakMix);
        const streakBase = new THREE.Color().setRGB(
          streakRgb[0] / 255,
          streakRgb[1] / 255,
          streakRgb[2] / 255,
          THREE.SRGBColorSpace,
        );
        updateSolavisHairMaterial(mat, {
          baseColor: streakBase,
          highlightColor: solavisHi,
          highlightStrength: hiStrength <= 0 ? 0 : Math.min(0.32, hiStrength * 0.24),
          graying,
          softToon: { lightingMood, strength: softToonStrength },
        });
      } else {
        updateSolavisHairMaterial(mat, {
          baseColor: solavisBase,
          highlightColor: solavisHi,
          highlightStrength: hiStrength <= 0 ? 0 : Math.min(0.24, hiStrength * 0.16),
          graying,
          softToon: { lightingMood, strength: softToonStrength },
        });
      }
      continue;
    }
    const baseline = state.baselineMap.get(mat);
    const m = mat as MutableMat;
    if (baseline?.originalMap) {
      let defineChanged = setMatTextures(m, {
        map: baseline.originalMap,
        shadeMultiplyTexture: baseline.originalMap,
      });
      if (applyAlphaCutoutFlags(m, baseline)) defineChanged = true;
      m.color?.copy(hairTint);
      if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
      if (defineChanged) mat.needsUpdate = true;
    } else {
      untexturedHairMats.push(mat);
    }
  }

  const hairKey = `${hairBase}|${hairHi}|${hiStrength}|${graying}|${softToonStrength}|${lightingMood}`;
  if (untexturedHairMats.length > 0 && hairKey !== state.lastHairKey) {
    state.lastHairKey = hairKey;
    state.hairRedrawCount += 1;
    const hCanvas = state.ensureHairCanvas();
    const ctx = hCanvas?.getContext('2d');
    if (hCanvas && ctx) {
      drawHairGradient(ctx, hairBase, hairHi, hiStrength, graying);
      state.hairTex = state.ensureHairTexture(hCanvas);
      state.hairTex.needsUpdate = true;
    }
  }
  if (untexturedHairMats.length > 0 && state.hairTex) {
    for (const mat of untexturedHairMats) {
      const m = mat as MutableMat;
      const defineChanged = setMatTextures(m, {
        map: state.hairTex,
        shadeMultiplyTexture: state.hairTex,
      });
      m.color?.set('#ffffff');
      if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
      if (defineChanged) mat.needsUpdate = true;
    }
  }

  const beardHex = sanitizeColorHex(style.hair.beardColor, hairBase);
  const beardKey = `${beardHex}|${graying}|${softToonStrength}|${lightingMood}`;
  if (state.beardMaterials.length > 0 && beardKey !== state.lastBeardKey) {
    state.lastBeardKey = beardKey;
    applyBucketTint(state.beardMaterials, state.baselineMap, beardHex, graying, softToonStrength, lightingMood);
  }

  const eyebrowHex = sanitizeColorHex(style.hair.eyebrowColor, hairBase);
  const eyebrowKey = `${eyebrowHex}|${graying}|${softToonStrength}|${lightingMood}`;
  if (state.eyebrowMaterials.length > 0 && eyebrowKey !== state.lastEyebrowKey) {
    state.lastEyebrowKey = eyebrowKey;
    applyBucketTint(state.eyebrowMaterials, state.baselineMap, eyebrowHex, graying, softToonStrength, lightingMood);
  }
}

export { HAIR_SIZE };
