/**
 * LookSliderIcon — Unified registry for all 112 bespoke Character Editor Look slider & region icons.
 * Location: src/app/character/avatar/icons/LookSliderIcon.tsx
 */
import { BODY_MORPH_ICONS } from './body-morph-icons';
import { FACE_MORPH_ICONS } from './face-morph-icons';
import { LookSliderSvg, type LookSliderIconGlyph } from './look-slider-svg';
import { STYLE_SLIDER_ICONS } from './style-slider-icons';

export const LOOK_SLIDER_ICON_GLYPHS: Readonly<Record<string, LookSliderIconGlyph>> = {
  ...BODY_MORPH_ICONS,
  ...FACE_MORPH_ICONS,
  ...STYLE_SLIDER_ICONS,
};

export const LOOK_SLIDER_ICON_KEYS: readonly string[] = Object.keys(LOOK_SLIDER_ICON_GLYPHS);

const FALLBACK_GLYPH: LookSliderIconGlyph = BODY_MORPH_ICONS.region_overall;

export function LookSliderIcon({
  iconKey,
  className = 'h-[18px] w-[18px] shrink-0 text-primary',
}: {
  readonly iconKey: string;
  readonly className?: string;
}) {
  const glyph = Object.prototype.hasOwnProperty.call(LOOK_SLIDER_ICON_GLYPHS, iconKey)
    ? LOOK_SLIDER_ICON_GLYPHS[iconKey]
    : FALLBACK_GLYPH;
  return <LookSliderSvg iconKey={iconKey} glyph={glyph} className={className} />;
}

export type { LookSliderIconGlyph };
