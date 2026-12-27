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
  applyAlphaCutoutFlags,
  hexToRgb,
  mixRgb,
  sanitizeColorHex,
  setMatTextures,
  type MaterialBaseline,
  type MutableMat,
} from './avatar-creator-shader-materials';
import { HAIR_SIZE } from './avatar-creator-shader-canvas';
import { drawHairGradient } from './avatar-creator-shader-pbr-maps';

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
  ensureHairCanvas: () => HTMLCanvasElement | null;
  ensureHairTexture: (canvas: HTMLCanvasElement) => THREE.CanvasTexture;
}

function applyBucketTint(
  mats: readonly THREE.Material[],
  baselineMap: ReadonlyMap<THREE.Material, MaterialBaseline>,
  hex: string,
  graying: number,
): void {
  const rgb = mixRgb(hexToRgb(hex), [208, 212, 218], graying * 0.78);
  const tint = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  const shade = tint.clone().multiplyScalar(0.68);
  for (const mat of mats) {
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

  const untexturedHairMats: THREE.Material[] = [];
  for (const mat of state.hairMaterials) {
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

  const hairKey = `${hairBase}|${hairHi}|${hiStrength}|${graying}`;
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
  const beardKey = `${beardHex}|${graying}`;
  if (state.beardMaterials.length > 0 && beardKey !== state.lastBeardKey) {
    state.lastBeardKey = beardKey;
    applyBucketTint(state.beardMaterials, state.baselineMap, beardHex, graying);
  }

  const eyebrowHex = sanitizeColorHex(style.hair.eyebrowColor, hairBase);
  const eyebrowKey = `${eyebrowHex}|${graying}`;
  if (state.eyebrowMaterials.length > 0 && eyebrowKey !== state.lastEyebrowKey) {
    state.lastEyebrowKey = eyebrowKey;
    applyBucketTint(state.eyebrowMaterials, state.baselineMap, eyebrowHex, graying);
  }
}

export { HAIR_SIZE };
