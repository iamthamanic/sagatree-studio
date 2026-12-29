/**
 * avatar-creator-shader-muscle — CC-07B / CC-08B live per-region muscle relief compositing.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts
 *
 * Loads local offline CC0-1.0 muscle maps (`public/assets/avatars/species/muscle-maps/`)
 * and blends 9 independent per-region anatomical normal relief + warm Soft-Toon/PBR shadow shading
 * directly onto the avatar skin albedo & normal canvases.
 */

import type { AvatarMuscleVisibilityMapV1, MuscleVisibilityKey } from '../../../domains/character/avatar';

export type MasterVariantId = 'masculine' | 'feminine' | 'neutral';

export interface MuscleSliderWeights {
  muscleDefinition: number;
  chestMuscle: number;
  absDefinition: number;
  shoulderMuscle: number;
  backMuscle: number;
  upperArmMuscle: number;
  forearmMuscle: number;
  thighMuscle: number;
  calfMuscle: number;
}

export interface MuscleRegionIntensities {
  chest: number;
  abs: number;
  shoulder: number;
  upperArm: number;
  forearm: number;
  back: number;
  glute: number;
  thigh: number;
  calf: number;
  maxActive: number;
  cacheKey: string;
}

const MUSCLE_MAP_BASE = '/assets/avatars/species/muscle-maps';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Convert bipolar morph `-1..+1` into smooth relief weight `0..1`:
 * `-1` (0%) -> `0.00` completely smooth
 * `0`  (neutral) -> `0.34` baseline (masculine) / `0.24` (feminine) / `0.29` (neutral)
 * `+1` (100%) -> `1.00` sharp sculpted definition
 */
function morphToRelief(raw: number | undefined, baseline: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return baseline;
  const clamped = Math.max(-1, Math.min(1, raw));
  if (clamped >= 0) return clamp01(baseline + (1 - baseline) * clamped);
  return clamp01(baseline * (1 + clamped));
}

export function inferMasterVariantFromUrl(url: string | null | undefined): MasterVariantId | null {
  if (!url) return null;
  if (url.includes('sagatree-master-masculine-v1')) return 'masculine';
  if (url.includes('sagatree-master-feminine-v1')) return 'feminine';
  if (url.includes('sagatree-master-neutral-v1')) return 'neutral';
  return null;
}

export function extractMuscleWeightsFromBody(
  body: Readonly<Record<string, number | undefined>> | undefined,
): Partial<MuscleSliderWeights> {
  if (!body) return {};
  return {
    muscleDefinition: body.muscleDefinition,
    chestMuscle: body.chestMuscle,
    absDefinition: body.absDefinition,
    shoulderMuscle: body.shoulderMuscle,
    backMuscle: body.backMuscle,
    upperArmMuscle: body.upperArmMuscle,
    forearmMuscle: body.forearmMuscle,
    thighMuscle: body.thighMuscle,
    calfMuscle: body.calfMuscle,
  };
}

export function resolveMuscleRegionIntensities(
  weights: Partial<MuscleSliderWeights> | undefined,
  variant: MasterVariantId | null,
  visibilityOverrides?: AvatarMuscleVisibilityMapV1,
): MuscleRegionIntensities {
  const base = variant === 'masculine' ? 0.36 : variant === 'feminine' ? 0.24 : 0.29;
  const global = morphToRelief(weights?.muscleDefinition, base);

  // Explicit per-region visibility (0..1) overrides global directly with NO Math.max/min lock.
  // Legacy bipolar morph sliders also override global directly when moved off neutral.
  const resolveRegion = (visKey: MuscleVisibilityKey, legacyMorphRaw?: number): number => {
    if (visibilityOverrides && Object.prototype.hasOwnProperty.call(visibilityOverrides, visKey)) {
      const ov = visibilityOverrides[visKey];
      if (typeof ov === 'number' && Number.isFinite(ov)) return clamp01(ov);
    }
    if (typeof legacyMorphRaw === 'number' && Number.isFinite(legacyMorphRaw) && Math.abs(legacyMorphRaw) >= 0.005) {
      return morphToRelief(legacyMorphRaw, base);
    }
    return global;
  };

  const chest = resolveRegion('chestDefinition', weights?.chestMuscle);
  const abs = resolveRegion('absDefinition', weights?.absDefinition);
  const shoulder = resolveRegion('shoulderDefinition', weights?.shoulderMuscle);
  const upperArm = resolveRegion('upperArmDefinition', weights?.upperArmMuscle);
  const forearm = resolveRegion('forearmDefinition', weights?.forearmMuscle);
  const back = resolveRegion('backDefinition', weights?.backMuscle);
  const glute = resolveRegion('gluteDefinition');
  const thigh = resolveRegion('thighDefinition', weights?.thighMuscle);
  const calf = resolveRegion('calfDefinition', weights?.calfMuscle);
  const maxActive = Math.max(chest, abs, shoulder, upperArm, forearm, back, glute, thigh, calf);

  const q = (v: number) => Math.round(v * 100);
  const cacheKey = `${variant ?? 'none'}|${q(chest)},${q(abs)},${q(shoulder)},${q(upperArm)},${q(forearm)},${q(back)},${q(glute)},${q(thigh)},${q(calf)}`;
  return { chest, abs, shoulder, upperArm, forearm, back, glute, thigh, calf, maxActive, cacheKey };
}

interface LoadedMuscleBundle {
  variant: MasterVariantId;
  normalW: number;
  normalH: number;
  normalData: Uint8ClampedArray;
  aoData: Uint8ClampedArray;
  maskW: number;
  maskH: number;
  maskAData: Uint8ClampedArray;
  maskBData: Uint8ClampedArray;
  maskCData: Uint8ClampedArray;
}

function readImagePixels(img: HTMLImageElement, targetSize: number): Uint8ClampedArray | null {
  const c = document.createElement('canvas');
  try {
    c.width = targetSize;
    c.height = targetSize;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, targetSize, targetSize);
    return ctx.getImageData(0, 0, targetSize, targetSize).data;
  } catch {
    return null;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

function loadImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export class AvatarMuscleReliefCache {
  private variant: MasterVariantId | null = null;
  private bundle: LoadedMuscleBundle | null = null;
  private loadingVariant: MasterVariantId | null = null;
  private failedVariant: MasterVariantId | null = null;
  private loadToken = 0;
  private disposed = false;

  getVariant(): MasterVariantId | null {
    return this.variant;
  }

  hasReadyBundle(variant: MasterVariantId | null): boolean {
    return Boolean(variant && this.bundle && this.bundle.variant === variant);
  }

  ensureLoaded(variant: MasterVariantId | null, onReady: () => void): void {
    if (this.disposed || !variant) return;
    if (this.variant !== variant) {
      this.failedVariant = null;
    }
    this.variant = variant;
    // Cancel any stale in-flight request when reverting to an already-loaded variant (A->B->A race).
    if (this.loadingVariant && this.loadingVariant !== variant) {
      this.loadToken += 1;
      this.loadingVariant = null;
    }
    if (this.bundle?.variant === variant || this.loadingVariant === variant || this.failedVariant === variant) {
      return;
    }
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;

    this.loadingVariant = variant;
    const token = ++this.loadToken;
    const prefix = `${MUSCLE_MAP_BASE}/sagatree-master-${variant}-muscle`;

    void Promise.all([
      loadImg(`${prefix}-normal.jpg`),
      loadImg(`${prefix}-ao.jpg`),
      loadImg(`${prefix}-mask-a.png`),
      loadImg(`${prefix}-mask-b.png`),
      loadImg(`${prefix}-mask-c.png`),
    ]).then(([normImg, aoImg, maskAImg, maskBImg, maskCImg]) => {
      if (this.disposed || token !== this.loadToken) return;
      this.loadingVariant = null;
      if (!normImg || !aoImg || !maskAImg || !maskBImg || !maskCImg) {
        this.failedVariant = variant;
        return;
      }
      const normalData = readImagePixels(normImg, 1024);
      const aoData = readImagePixels(aoImg, 1024);
      const maskAData = readImagePixels(maskAImg, 512);
      const maskBData = readImagePixels(maskBImg, 512);
      const maskCData = readImagePixels(maskCImg, 512);
      if (!normalData || !aoData || !maskAData || !maskBData || !maskCData) {
        this.failedVariant = variant;
        return;
      }
      this.failedVariant = null;
      this.bundle = {
        variant,
        normalW: 1024,
        normalH: 1024,
        normalData,
        aoData,
        maskW: 512,
        maskH: 512,
        maskAData,
        maskBData,
        maskCData,
      };
      onReady();
    });
  }

  /**
   * Composite warm anatomical crease shading directly onto `skinAlbedoCtx` (works in BOTH
   * Soft-Toon default mode & PBR mode — matches the warm peach-sienna shadows in Golden Refs).
   */
  compositeOntoSkinAlbedo(
    ctx: CanvasRenderingContext2D,
    size: number,
    baseRgb: [number, number, number],
    intensities: MuscleRegionIntensities,
    isPbrMode: boolean,
  ): void {
    const b = this.bundle;
    if (!b || intensities.maxActive < 0.01) return;

    const img = ctx.getImageData(0, 0, size, size);
    const px = img.data;
    const strength = isPbrMode ? 0.42 : 0.52;
    const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
    // Scale warmth smoothly for pale, medium, deep & fantasy skin tones without gray mud.
    const shadR = baseRgb[0] * (0.62 - 0.04 * lum);
    const shadG = baseRgb[1] * (0.44 - 0.04 * lum);
    const shadB = baseRgb[2] * (0.37 - 0.02 * lum);

    const wChest = intensities.chest;
    const wAbs = intensities.abs;
    const wShoulder = intensities.shoulder;
    const wUpperArm = intensities.upperArm;
    const wForearm = intensities.forearm;
    const wBack = intensities.back;
    const wGlute = intensities.glute;
    const wThigh = intensities.thigh;
    const wCalf = intensities.calf;

    const aoData = b.aoData;
    const ma = b.maskAData;
    const mb = b.maskBData;
    const mc = b.maskCData;
    const nStride = b.normalW;
    const mStride = b.maskW;

    for (let y = 0; y < size; y += 1) {
      const sy = size === nStride ? y : Math.min(nStride - 1, Math.floor((y * nStride) / size));
      const my = Math.min(mStride - 1, Math.floor((y * mStride) / size));
      const rowP = y * size;
      const rowN = sy * nStride;
      const rowM = my * mStride;
      for (let x = 0; x < size; x += 1) {
        const sx = size === nStride ? x : Math.min(nStride - 1, Math.floor((x * nStride) / size));
        const aoV = aoData[(rowN + sx) * 4];
        if (aoV >= 250) continue; // fast skip: peak / flat skin!

        const mx = Math.min(mStride - 1, Math.floor((x * mStride) / size));
        const mIdx = (rowM + mx) * 4;
        const localW =
          (ma[mIdx] / 255) * wChest +
          (ma[mIdx + 1] / 255) * wAbs +
          (ma[mIdx + 2] / 255) * wShoulder +
          (mb[mIdx] / 255) * wForearm +
          (mb[mIdx + 1] / 255) * wThigh +
          (mb[mIdx + 2] / 255) * wCalf +
          (mc[mIdx] / 255) * wBack +
          (mc[mIdx + 1] / 255) * wUpperArm +
          (mc[mIdx + 2] / 255) * wGlute;
        if (localW < 0.01) continue;

        const crease = 1 - aoV / 255;
        const t = Math.min(0.72, crease * Math.min(1.0, localW) * strength);
        const pIdx = (rowP + x) * 4;
        px[pIdx] = Math.round(px[pIdx] * (1 - t) + shadR * t);
        px[pIdx + 1] = Math.round(px[pIdx + 1] * (1 - t) + shadG * t);
        px[pIdx + 2] = Math.round(px[pIdx + 2] * (1 - t) + shadB * t);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /**
   * Blend per-region muscle tangent normal onto `normalCtx` (using RNM-lite additive tangent delta).
   */
  compositeOntoSkinNormal(
    ctx: CanvasRenderingContext2D,
    size: number,
    intensities: MuscleRegionIntensities,
  ): void {
    const b = this.bundle;
    if (!b || intensities.maxActive < 0.01) return;

    const img = ctx.getImageData(0, 0, size, size);
    const px = img.data;
    const nd = b.normalData;
    const ma = b.maskAData;
    const mb = b.maskBData;
    const mc = b.maskCData;
    const nStride = b.normalW;
    const mStride = b.maskW;

    const wChest = intensities.chest;
    const wAbs = intensities.abs;
    const wShoulder = intensities.shoulder;
    const wUpperArm = intensities.upperArm;
    const wForearm = intensities.forearm;
    const wBack = intensities.back;
    const wGlute = intensities.glute;
    const wThigh = intensities.thigh;
    const wCalf = intensities.calf;

    for (let y = 0; y < size; y += 1) {
      const sy = size === nStride ? y : Math.min(nStride - 1, Math.floor((y * nStride) / size));
      const my = Math.min(mStride - 1, Math.floor((y * mStride) / size));
      const rowP = y * size;
      const rowN = sy * nStride;
      const rowM = my * mStride;
      for (let x = 0; x < size; x += 1) {
        const sx = size === nStride ? x : Math.min(nStride - 1, Math.floor((x * nStride) / size));
        const nIdx = (rowN + sx) * 4;
        const dx = nd[nIdx] / 127.5 - 1;
        const dy = nd[nIdx + 1] / 127.5 - 1;
        if (Math.abs(dx) < 0.012 && Math.abs(dy) < 0.012) continue;

        const mx = Math.min(mStride - 1, Math.floor((x * mStride) / size));
        const mIdx = (rowM + mx) * 4;
        const localW = Math.min(
          1,
          (ma[mIdx] / 255) * wChest +
            (ma[mIdx + 1] / 255) * wAbs +
            (ma[mIdx + 2] / 255) * wShoulder +
            (mb[mIdx] / 255) * wForearm +
            (mb[mIdx + 1] / 255) * wThigh +
            (mb[mIdx + 2] / 255) * wCalf +
            (mc[mIdx] / 255) * wBack +
            (mc[mIdx + 1] / 255) * wUpperArm +
            (mc[mIdx + 2] / 255) * wGlute,
        );
        if (localW < 0.01) continue;

        const pIdx = (rowP + x) * 4;
        const bx = px[pIdx] / 127.5 - 1 + dx * localW * 0.82;
        const by = px[pIdx + 1] / 127.5 - 1 + dy * localW * 0.82;
        const cx = Math.max(-0.92, Math.min(0.92, bx));
        const cy = Math.max(-0.92, Math.min(0.92, by));
        const cz = Math.sqrt(Math.max(0.16, 1 - cx * cx - cy * cy));
        px[pIdx] = Math.round((cx * 0.5 + 0.5) * 255);
        px[pIdx + 1] = Math.round((cy * 0.5 + 0.5) * 255);
        px[pIdx + 2] = Math.round((cz * 0.5 + 0.5) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  reset(): void {
    this.loadToken += 1;
    this.bundle = null;
    this.loadingVariant = null;
    this.failedVariant = null;
    this.variant = null;
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
  }
}
