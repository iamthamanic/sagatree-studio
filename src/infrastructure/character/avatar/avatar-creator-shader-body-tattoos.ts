/**
 * avatar-creator-shader-body-tattoos — CC-09A character adapter for body rune tattoos.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts
 *
 * Delegates alpha-mask loading & 2D canvas compositing to `SolavisCanvasMaskCache` via the
 * public Solavis barrel (`src/infrastructure/solavis-engine/index.ts`).
 */

import type { AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { SolavisCanvasMaskCache, type SolavisMaskCompositeLayer } from '../../solavis-engine';
import { hexToRgb, mixRgb } from './avatar-creator-shader-materials';

export const DWARVEN_ARMS_NECK_MASK_URL =
  '/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png';

export function isBodyTattooLayer(layer: AvatarSkinLayerV1): boolean {
  return layer.kind === 'rune_tattoo' && layer.patternId === 'dwarven-arms-neck';
}

export class AvatarBodyTattooCache {
  private readonly cache = new SolavisCanvasMaskCache(DWARVEN_ARMS_NECK_MASK_URL);

  hasReadyMask(): boolean {
    return this.cache.hasReadyMask();
  }

  ensureLoaded(onReady: () => void): void {
    this.cache.ensureLoaded(onReady);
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
    const active: SolavisMaskCompositeLayer[] = [];
    for (const layer of layers) {
      if (!layer.enabled || !isBodyTattooLayer(layer) || layer.opacity <= 0.01) continue;
      active.push({
        colorRgb: mixRgb(hexToRgb(layer.color), baseRgb, 0.14),
        opacity: layer.opacity,
      });
    }
    if (active.length === 0) return;
    this.cache.compositeOntoCanvas(ctx, size, active);
  }

  reset(): void {
    this.cache.reset();
  }

  dispose(): void {
    this.cache.dispose();
  }
}
