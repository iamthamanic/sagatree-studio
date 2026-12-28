/**
 * look-slider-svg — Shared 2-layer SVG renderer for Character Editor Look slider icons.
 * Location: src/app/character/avatar/icons/look-slider-svg.tsx
 *
 * `base` paths render muted anatomical context (`strokeOpacity=0.62`, decorative companion to
 * accessible text labels); `accent` paths render the active body/face/style feature and
 * directional measurement cue at full opacity.
 */

export interface LookSliderIconGlyph {
  readonly base: readonly string[];
  readonly accent: readonly string[];
  readonly fillAccent?: readonly string[];
}

export function LookSliderSvg({
  iconKey,
  glyph,
  className = 'h-[18px] w-[18px] shrink-0 text-primary',
}: {
  readonly iconKey: string;
  readonly glyph: LookSliderIconGlyph;
  readonly className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-look-slider-icon={iconKey}
    >
      {glyph.base.map((d, i) => (
        <path key={`b${i}`} d={d} strokeOpacity={0.62} />
      ))}
      {glyph.accent.map((d, i) => (
        <path key={`a${i}`} d={d} />
      ))}
      {glyph.fillAccent?.map((d, i) => (
        <path key={`f${i}`} d={d} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}
