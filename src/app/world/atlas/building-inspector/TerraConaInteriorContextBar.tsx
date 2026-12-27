/**
 * TerraConaInteriorContextBar — Compact header shown at the top of `#atlas-tools-drawer`
 * while editing a Terra Cona building interior or dungeon.
 * Location: src/app/world/atlas/building-inspector/TerraConaInteriorContextBar.tsx
 */
import { ArrowLeft } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { useLocale } from '../../../../lib/i18n';

export type TerraConaInteriorContextBarProps = {
  readonly title: string;
  readonly isPersisted: boolean;
  readonly onBackToCity: () => void;
};

export function TerraConaInteriorContextBar({
  title,
  isPersisted,
  onBackToCity,
}: TerraConaInteriorContextBarProps) {
  const { t } = useLocale();
  return (
    <div
      role="region"
      aria-label={t('editors.atlas.inspector.openInterior')}
      data-terra-cona-interior-context
      className="space-y-2 rounded-xl border border-primary/60 bg-primary/10 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold text-foreground">{title}</span>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
            isPersisted
              ? 'border-primary/60 bg-primary/15 text-primary'
              : 'border-border bg-card/70 text-muted-foreground'
          }`}
        >
          {isPersisted ? t('editors.atlas.inspector.persisted') : t('editors.atlas.inspector.onDemand')}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        data-terra-cona-drawer-back-to-city
        className="min-h-11 w-full gap-1.5 border-primary/60 text-xs font-semibold"
        onClick={onBackToCity}
      >
        <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden />
        <span>{t('editors.atlas.backToCity')}</span>
      </Button>
    </div>
  );
}
