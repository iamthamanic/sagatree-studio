/**
 * HomebrewCatalogDetailDialog — Full read-only Core catalog sheet with copy action (HB-03).
 * Location: src/app/library/homebrew/HomebrewCatalogDetailDialog.tsx
 */
import {
  Clock,
  Copy,
  Crosshair,
  DiceSix,
  Gear,
  LockSimple,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import type { HomebrewEntry } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import {
  HomebrewActionChip,
  HomebrewEntryIconSlot,
  HomebrewOriginChip,
  HomebrewRuleChips,
  HomebrewSupportChip,
} from './HomebrewVisualWidgets';
import { getRankRoman, normalizeHomebrewSourceKey } from './homebrewUiHelpers';

export interface HomebrewCatalogDetailDialogProps {
  readonly entry: HomebrewEntry | null;
  readonly disabled: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCopy: (entry: HomebrewEntry) => void;
}

export function HomebrewCatalogDetailDialog({
  entry,
  disabled,
  onOpenChange,
  onCopy,
}: HomebrewCatalogDetailDialogProps) {
  const { t } = useLocale();

  const roman = entry ? getRankRoman(entry.rank) : 'I';
  const localizedSource = entry
    ? t(`homebrew.source.${normalizeHomebrewSourceKey(entry.source)}`)
    : '';
  const localizedSourceType = entry ? t(`homebrew.sourceType.${entry.sourceType}`) : '';
  const rankName = entry
    ? t(`homebrew.rankName.${Math.min(5, Math.max(1, entry.rank)) as 1 | 2 | 3 | 4 | 5}`)
    : '';
  const hasWorldGates =
    entry !== null &&
    (entry.gates.magicMin > 0 ||
      entry.gates.technologyMin > 0 ||
      entry.gates.requiresBinding ||
      entry.gates.extraordinaryBiology);
  const hasRequirements =
    entry !== null &&
    (entry.requirements.length > 0 || entry.minimumLowerSourceAbilities > 0 || hasWorldGates);

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        data-homebrew-catalog-detail-dialog
      >
        {entry ? (
          <>
            <DialogHeader className="shrink-0 space-y-3 border-b border-border px-6 pt-6 pb-4 text-left">
              <div className="flex min-w-0 items-start gap-3 pr-8">
                <HomebrewEntryIconSlot entry={entry} size="md" />
                <div className="min-w-0 flex-1 space-y-1">
                  <DialogTitle className="break-words text-xl font-bold leading-tight">
                    {entry.name}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    {localizedSource} · {localizedSourceType} ·{' '}
                    {t('homebrew.filter.rankLabel', { rank: entry.rank })} ({rankName}) ·{' '}
                    {t('homebrew.rankMinLevelShort', { level: entry.minimumLevel })}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <HomebrewActionChip actionType={entry.cost.actionType} />
                <HomebrewSupportChip support={entry.support} />
                <HomebrewOriginChip entry={entry} />
                {entry.cost.signature ? (
                  <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                    {t('homebrew.catalog.signatureBadge')}
                  </span>
                ) : null}
                {entry.cost.maintained ? (
                  <span className="rounded border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                    {t('homebrew.catalog.maintainedBadge')}
                  </span>
                ) : null}
              </div>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
              <div className="grid gap-2 rounded-lg border border-border bg-secondary/40 p-3 sm:grid-cols-3">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden />
                    {t('homebrew.detail.limitLabel')}
                  </p>
                  <p className="text-sm font-semibold">{entry.cost.limitLabel || '—'}</p>
                </div>
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Crosshair className="size-3.5" aria-hidden />
                    {t('homebrew.detail.targetLabel')}
                  </p>
                  <p className="text-sm font-semibold">
                    {t(`homebrew.targetGroup.${entry.target.group}`)} · {entry.target.rangeLabel}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden />
                    {t('homebrew.detail.durationLabel')}
                  </p>
                  <p className="text-sm font-semibold">{entry.duration.label || '—'}</p>
                </div>
              </div>

              <HomebrewRuleChips entry={entry} showLimit />

              <section className="space-y-1.5 rounded-lg border border-border bg-card p-3.5">
                <h4 className="flex items-center gap-1.5 text-sm font-bold">
                  <DiceSix className="size-4 text-primary" aria-hidden />
                  {t('homebrew.detail.triggerCheckTitle')}
                </h4>
                <p className="text-sm text-muted-foreground">{entry.trigger.description}</p>
                <p className="font-mono text-xs leading-relaxed text-foreground">
                  {entry.check.kind === 'none'
                    ? t('homebrew.catalog.noCheck')
                    : entry.check.description}
                </p>
              </section>

              <section className="space-y-2 rounded-lg border border-border bg-card p-3.5">
                <h4 className="text-sm font-bold">{t('homebrew.detail.effectTitle')}</h4>
                <p className="text-sm leading-relaxed text-foreground">
                  {entry.narrativeText || entry.effects.map((fx) => fx.summary).join(' · ')}
                </p>
                {entry.effects.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {entry.effects.map((fx) => (
                      <span
                        key={fx.id}
                        className="rounded border border-primary/35 bg-primary/10 px-2 py-0.5 font-mono text-[11px] text-foreground"
                      >
                        {fx.summary}
                      </span>
                    ))}
                  </div>
                ) : null}
              </section>

              {entry.failureText || entry.scalingText ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {entry.failureText ? (
                    <section className="space-y-1 rounded-lg border border-border bg-card p-3.5">
                      <h4 className="flex items-center gap-1.5 text-sm font-bold">
                        <WarningCircle className="size-4 text-accent" aria-hidden />
                        {t('homebrew.detail.failureTitle')}
                      </h4>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {entry.failureText}
                      </p>
                    </section>
                  ) : null}
                  {entry.scalingText ? (
                    <section className="space-y-1 rounded-lg border border-border bg-card p-3.5">
                      <h4 className="text-sm font-bold">{t('homebrew.detail.scalingTitle')}</h4>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {entry.scalingText}
                      </p>
                    </section>
                  ) : null}
                </div>
              ) : null}

              <section className="space-y-2 rounded-lg border border-border bg-card p-3.5">
                <h4 className="text-sm font-bold">{t('homebrew.detail.requirementsTitle')}</h4>
                {hasRequirements ? (
                  <div className="space-y-2">
                    {entry.minimumLowerSourceAbilities > 0 ? (
                      <p className="text-sm text-foreground">
                        {t('homebrew.catalog.minLowerSource', {
                          count: entry.minimumLowerSourceAbilities,
                          source: localizedSource,
                        })}
                      </p>
                    ) : null}
                    {entry.requirements.length > 0 ? (
                      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {entry.requirements.map((req, idx) => (
                          <li key={idx}>{req}</li>
                        ))}
                      </ul>
                    ) : null}
                    {hasWorldGates ? (
                      <div className="flex flex-wrap gap-1.5">
                        {entry.gates.magicMin > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px]">
                            <Sparkle className="size-3" aria-hidden />
                            {t('homebrew.chips.magicGate', { min: entry.gates.magicMin })}
                          </span>
                        ) : null}
                        {entry.gates.technologyMin > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px]">
                            <Gear className="size-3" aria-hidden />
                            {t('homebrew.chips.techGate', { min: entry.gates.technologyMin })}
                          </span>
                        ) : null}
                        {entry.gates.requiresBinding ? (
                          <span className="rounded border border-border bg-muted px-2 py-0.5 text-[11px]">
                            {t('homebrew.detail.requiresBinding')}
                          </span>
                        ) : null}
                        {entry.gates.extraordinaryBiology ? (
                          <span className="rounded border border-border bg-muted px-2 py-0.5 text-[11px]">
                            {t('homebrew.detail.extraordinaryBiology')}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t('homebrew.detail.noRequirements')}
                  </p>
                )}
              </section>

              {entry.variants.length > 0 ? (
                <section className="space-y-2">
                  <h4 className="text-sm font-bold">{t('homebrew.detail.variantsTitle')}</h4>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {entry.variants.map((variant) => (
                      <div
                        key={variant.setting}
                        className="space-y-1.5 rounded-lg border border-border bg-secondary/40 p-3"
                      >
                        <span className="inline-block rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t(`homebrew.detail.setting.${variant.setting}`)}
                        </span>
                        <p className="font-bold leading-tight">{variant.name}</p>
                        {variant.gates.magicMin > 0 || variant.gates.technologyMin > 0 ? (
                          <div className="flex flex-wrap gap-1 font-mono text-[10px] text-muted-foreground">
                            {variant.gates.magicMin > 0 ? (
                              <span>{t('homebrew.chips.magicGate', { min: variant.gates.magicMin })}</span>
                            ) : null}
                            {variant.gates.technologyMin > 0 ? (
                              <span>{t('homebrew.chips.techGate', { min: variant.gates.technologyMin })}</span>
                            ) : null}
                          </div>
                        ) : null}
                        <p className="text-xs leading-snug text-muted-foreground">
                          {variant.interpretation}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <LockSimple className="size-3.5 shrink-0" aria-hidden />
                  {t('homebrew.detail.originTitle')}: {t('homebrew.origin.core')} ·{' '}
                  {t('homebrew.catalog.readOnlyBadge')} · {t('homebrew.filter.rankLabel', { rank: entry.rank })} (R{roman})
                </span>
                <span className="font-mono text-[11px]" title={t('homebrew.detail.catalogRef')}>
                  {t('homebrew.detail.catalogRef')}: {entry.id}
                </span>
              </section>
            </div>

            <DialogFooter className="shrink-0 flex-col gap-3 border-t border-border bg-card px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">{t('homebrew.catalog.copyExplain')}</p>
              <div className="flex flex-wrap gap-2 sm:shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => onOpenChange(false)}
                >
                  {t('homebrew.templateModal.close')}
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={disabled}
                  data-homebrew-detail-copy-template={entry.id}
                  onClick={() => {
                    onCopy(entry);
                    onOpenChange(false);
                  }}
                >
                  <Copy className="mr-1.5 size-4" aria-hidden />
                  {t('homebrew.catalog.copyAsTemplate')}
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
