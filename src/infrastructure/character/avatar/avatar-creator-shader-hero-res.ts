/**
 * avatar-creator-shader-hero-res — Resolution selection & per-size cache helpers for CC-14 2K hero face compositing.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts
 *
 * Keeps `avatar-creator-shader-canvas.ts` under the 800-LOC ratchet while allowing hero close-ups
 * to preserve native 2048² albedo detail and distant/lite tiers to stay at 1024².
 */
import type * as THREE from 'three';
import type { AvatarCreatorStyleV1 } from '../../../domains/character/avatar';
import type { MasterVariantId, MuscleSliderWeights } from './avatar-creator-shader-muscle';

export const STANDARD_HERO_CANVAS_SIZE = 1024;
export const HIGH_RES_HERO_CANVAS_SIZE = 2048;

export type CreatorShaderCanvasSlot =
  | 'skinAlbedo' | 'skinEmissive' | 'skinRoughness' | 'skinAo' | 'skinNormal'
  | 'lipNormal' | 'lipAlbedo' | 'faceAlbedo' | 'faceEmissive'
  | 'eyeLeft' | 'eyeRight' | 'hair';

export type CreatorShaderTextureSlot =
  | 'skinAlbedo' | 'skinEmissive' | 'skinRoughness' | 'skinAo' | 'skinNormal'
  | 'lipNormal' | 'lipAlbedo' | 'eyeLeft' | 'eyeRight' | 'hair';

export interface CreatorShaderStyleInput {
  style: AvatarCreatorStyleV1;
  skinColorHex: string;
  hairColorHex: string;
  hairTraitId?: string | null;
  age: number;
  renderMode?: 'mtoon' | 'pbr';
  muscleWeights?: Partial<MuscleSliderWeights>;
  masterVariant?: MasterVariantId | null;
  qualityTier?: 'high' | 'balanced' | 'medium' | 'lite';
  preferHighResHero?: boolean;
}

export interface FaceUvLutEntry {
  readonly lut: Int32Array;
  readonly feather: Uint8Array;
  readonly coveredTexels: Int32Array;
  readonly hasCoverage: boolean;
}

export interface StubbleMaskEntry {
  readonly texels: Int32Array;
  readonly alpha: Uint8Array;
}

export function resolveHeroSkinCanvasSize(opts: {
  readonly hasHeroFace: boolean;
  readonly heroDetailStrength: number;
  readonly qualityTier?: 'high' | 'balanced' | 'medium' | 'lite';
  readonly preferHighRes?: boolean;
}): number {
  if (!opts.hasHeroFace || opts.heroDetailStrength <= 0.01) {
    return STANDARD_HERO_CANVAS_SIZE;
  }
  if (opts.preferHighRes === true) return HIGH_RES_HERO_CANVAS_SIZE;
  if (opts.preferHighRes === false) return STANDARD_HERO_CANVAS_SIZE;
  return opts.qualityTier === 'lite' ? STANDARD_HERO_CANVAS_SIZE : HIGH_RES_HERO_CANVAS_SIZE;
}

export function isCanvasSizeMatch(canvas: HTMLCanvasElement | null, size: number): boolean {
  return Boolean(canvas && canvas.width === size && canvas.height === size);
}

export function needsTextureRecreate(tex: THREE.CanvasTexture | null, canvas: HTMLCanvasElement): boolean {
  if (!tex) return true;
  return tex.image !== canvas;
}
