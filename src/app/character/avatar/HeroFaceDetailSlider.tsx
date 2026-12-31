/**
 * HeroFaceDetailSlider — CC-14 "Individuelle Form" slider (`0–100%`) blending the solved 39-slider
 * parametric head (`0%`) with the synchronized Ultra Morph residual & albedo contour (`100%`).
 * Location: src/app/character/avatar/HeroFaceDetailSlider.tsx
 */
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';

interface HeroFaceDetailSliderProps {
  value: number;
  disabled?: boolean;
  onChange: (next: number) => void;
  onFocusFace?: () => void;
}

export function HeroFaceDetailSlider({
  value,
  disabled = false,
  onChange,
  onFocusFace,
}: HeroFaceDetailSliderProps) {
  const { t } = useLocale();
  const safeVal = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
  const pct = Math.round(safeVal * 100);
  const modeHint =
    pct === 0
      ? t('editors.character.avatar.heroFaceDetail.modeSliders')
      : pct === 100
        ? t('editors.character.avatar.heroFaceDetail.modeFull')
        : t('editors.character.avatar.heroFaceDetail.modeBlend', { pct });

  return (
    <div
      className="space-y-2.5 rounded-lg border border-border bg-card p-3"
      data-testid="avatar-hero-face-detail-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <label
            htmlFor="avatar-hero-face-detail-slider"
            className="block text-sm font-medium text-foreground"
          >
            {t('editors.character.avatar.heroFaceDetail.label')}
          </label>
          <p className="text-xs text-muted-foreground">{modeHint}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-primary" data-testid="avatar-hero-face-detail-value">
            {pct}%
          </span>
          {pct !== 100 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 px-2.5 text-xs hover:text-accent"
              disabled={disabled}
              onClick={() => {
                onFocusFace?.();
                onChange(1);
              }}
            >
              {t('editors.character.avatar.resetShort')}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex min-h-11 items-center gap-3">
        <span className="w-8 font-mono text-[11px] text-muted-foreground">0%</span>
        <div className="relative flex min-h-11 w-full items-center">
          <div className="pointer-events-none h-2 w-full rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <input
            id="avatar-hero-face-detail-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={pct}
            disabled={disabled}
            data-testid="avatar-hero-face-detail-slider"
            aria-label={t('editors.character.avatar.heroFaceDetail.label')}
            className="absolute inset-0 h-11 min-h-11 w-full cursor-pointer appearance-none bg-transparent accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:rounded disabled:opacity-50"
            onPointerDown={() => onFocusFace?.()}
            onChange={(e) => onChange(Math.max(0, Math.min(1, Number(e.target.value) / 100)))}
          />
        </div>
        <span className="w-10 text-right font-mono text-[11px] text-muted-foreground">100%</span>
      </div>
    </div>
  );
}
