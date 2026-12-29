/**
 * avatar-creator-shader-body-tattoos — CC-09A offline CC0 body rune tattoo mask loader & compositor.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts
 *
 * Loads `public/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png` once offline
 * and blends enabled `rune_tattoo` layers with `patternId === 'dwarven-arms-neck'` directly onto
 * the 1024×1024 avatar skin albedo canvas (works identically in Soft-Toon & PBR modes).
 */

import type { AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { hexToRgb, mixRgb } from './avatar-creator-shader-materials';

export const DWARVEN_ARMS_NECK_MASK_URL =
  '/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png';

export function isBodyTattooLayer(layer: AvatarSkinLayerV1): boolean {
  return layer.kind === 'rune_tattoo' && layer.patternId === 'dwarven-arms-neck';
}

function readMaskBuffer(img: HTMLImageElement, targetW: number, targetH: number): Uint8Array | null {
  const c = document.createElement('canvas');
  try {
    c.width = targetW;
    c.height = targetH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const data = ctx.getImageData(0, 0, targetW, targetH).data;
    const out = new Uint8Array(targetW * targetH);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = data[i * 4];
    }
    return out;
  } catch {
    return null;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

export class AvatarBodyTattooCache {
  private maskData: Uint8Array | null = null;
  private maskW = 0;
  private maskH = 0;
  private loading = false;
  private failed = false;
  private loadToken = 0;
  private activeImg: HTMLImageElement | null = null;
  private disposed = false;

  hasReadyMask(): boolean {
    return this.maskData !== null && this.maskW > 0 && this.maskH > 0;
  }

  ensureLoaded(onReady: () => void): void {
    if (this.disposed || this.maskData || this.loading || this.failed) return;
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    this.loading = true;
    const token = ++this.loadToken;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    this.activeImg = img;
    img.onload = () => {
      img.onload = null;
      img.onerror = null;
      if (this.disposed || token !== this.loadToken || this.activeImg !== img) return;
      this.activeImg = null;
      this.loading = false;
      const w = Math.max(64, Math.min(1024, img.naturalWidth || 1024));
      const h = Math.max(64, Math.min(1024, img.naturalHeight || w));
      const buf = readMaskBuffer(img, w, h);
      if (buf) {
        this.maskData = buf;
        this.maskW = w;
        this.maskH = h;
        onReady();
      } else {
        this.failed = true;
      }
    };
    img.onerror = () => {
      img.onload = null;
      img.onerror = null;
      if (token !== this.loadToken || this.activeImg !== img) return;
      this.activeImg = null;
      this.loading = false;
      this.failed = true;
    };
    img.src = DWARVEN_ARMS_NECK_MASK_URL;
  }

  /**
   * Composite enabled dwarven arm & neck rune layers onto `skinAlbedoCtx`.
   * Subtly mixes chosen ink color toward base skin so tattoos sit naturally inside the dermis.
   */
  compositeOntoSkinAlbedo(
    ctx: CanvasRenderingContext2D,
    size: number,
    baseRgb: [number, number, number],
    layers: readonly AvatarSkinLayerV1[],
  ): void {
    const mask = this.maskData;
    const mw = this.maskW;
    const mh = this.maskH;
    if (!mask || mw <= 0 || mh <= 0 || layers.length === 0) return;
    const active = layers.filter((l) => l.enabled && isBodyTattooLayer(l) && l.opacity > 0.01);
    if (active.length === 0) return;

    const img = ctx.getImageData(0, 0, size, size);
    const px = img.data;
    const sameSize = mw === size && mh === size;

    for (const layer of active) {
      const inkRgb = mixRgb(hexToRgb(layer.color), baseRgb, 0.14);
      const opacity = Math.max(0, Math.min(1, layer.opacity));
      for (let y = 0; y < size; y += 1) {
        const my = sameSize ? y : Math.min(mh - 1, Math.floor((y * mh) / size));
        const rowOff = my * mw;
        const dstRow = y * size;
        for (let x = 0; x < size; x += 1) {
          const mx = sameSize ? x : Math.min(mw - 1, Math.floor((x * mw) / size));
          const mv = mask[rowOff + mx];
          if (mv < 12) continue;
          const a = (mv / 255) * opacity;
          const p = (dstRow + x) * 4;
          px[p] = Math.round(px[p] * (1 - a) + inkRgb[0] * a);
          px[p + 1] = Math.round(px[p + 1] * (1 - a) + inkRgb[1] * a);
          px[p + 2] = Math.round(px[p + 2] * (1 - a) + inkRgb[2] * a);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  reset(): void {
    this.loadToken += 1;
    if (this.activeImg) {
      this.activeImg.onload = null;
      this.activeImg.onerror = null;
      this.activeImg = null;
    }
    this.loading = false;
    this.failed = false;
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
    this.maskData = null;
    this.maskW = 0;
    this.maskH = 0;
  }
}
