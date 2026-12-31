/**
 * HomebrewCatalogDetailDialog — Two-tab Core & custom ability detail modal
 * ("Beschreibung & Aussehen" + "Regeln & Mechanik") with optional copy-to-homebrew action.
 * Location: src/app/library/homebrew/HomebrewCatalogDetailDialog.tsx
 */
import {
  Clock,
  Copy,
  Crosshair,
  Crown,
  DiceSix,
  Eye,
  Gear,
  LockSimple,
  Scroll,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import type { HomebrewEntry } from '../../../domains/homebrew';
import {
  getCoreAbilityAppearance,
  getCoreAbilitySettingFlavor,
} from '../../../domains/rules/sagatree/abilities/appearance-descriptions';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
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
  readonly disabled?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCopy?: (entry: HomebrewEntry) => void;
  readonly footerNote?: string;
}

const DETAIL_TAB_TRIGGER_CLASS =
  'min-h-11 flex-1 gap-1.5 text-sm font-bold hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:!text-primary-foreground data-[state=active]:hover:border-accent data-[state=active]:hover:bg-accent/90 data-[state=active]:hover:!text-accent-foreground data-[state=active]:hover:[&_svg]:!text-accent-foreground';

export function HomebrewCatalogDetailDialog({
  entry,
  disabled = false,
  onOpenChange,
  onCopy,
  footerNote,
}: HomebrewCatalogDetailDialogProps) {
  const { t, locale } = useLocale();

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

  const isNarrativeOnly =
    entry !== null && (entry.fixedCore === true || entry.sourceType === 'core_fixed');
  const visualText = entry
    ? entry.visualDescription?.trim() ||
      getCoreAbilityAppearance(entry.origin.sourceEntryId ?? entry.id, locale) ||
      entry.narrativeText.trim() ||
      entry.effects.map((fx) => fx.summary).join(' · ')
    : '';

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        data-homebrew-catalog-detail-dialog
      >
        {entry ? (
          <>
            <DialogHeader className="shrink-0 space-y-3 border-b border-border px-6 pb-4 pt-6 text-left">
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
                {!isNarrativeOnly ? (
                  <HomebrewActionChip actionType={entry.cost.actionType} />
                ) : null}
                <HomebrewSupportChip support={entry.support} />
                <HomebrewOriginChip entry={entry} />
                {entry.cost.signature ? (
                  <span className="inline-flex items-center gap-1 rounded border border-accent/60 bg-accent/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#7F5109] dark:text-accent">
                    <Crown className="size-3" weight="fill" aria-hidden />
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

            <Tabs
              key={entry.id}
              defaultValue="appearance"
              className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden"
            >
              <div className="shrink-0 border-b border-border bg-card px-6 py-2.5">
                <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1">
                  <TabsTrigger
                    value="appearance"
                    data-homebrew-detail-tab="appearance"
                    className={DETAIL_TAB_TRIGGER_CLASS}
                  >
                    <Eye className="size-4" aria-hidden />
                    {t('homebrew.detail.tabAppearance')}
                  </TabsTrigger>
                  <TabsTrigger
                    value="rules"
                    data-homebrew-detail-tab="rules"
                    className={DETAIL_TAB_TRIGGER_CLASS}
                  >
                    <Scroll className="size-4" aria-hidden />
                    {t('homebrew.detail.tabRules')}
                  </TabsTrigger>
                </TabsList>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <TabsContent
                  value="appearance"
                  className="mt-0 space-y-4"
                  data-homebrew-detail-panel="appearance"
                >
                  <section className="space-y-2 rounded-lg border border-border bg-secondary/35 p-4">
                    <h4 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <Eye className="size-4 text-primary" aria-hidden />
                      {t('homebrew.detail.appearanceHeading')}
                    </h4>
                    <p className="text-sm leading-relaxed text-foreground">
                      {visualText || t('homebrew.detail.appearanceEmpty')}
                    </p>
                  </section>

                  {!isNarrativeOnly ? (
                    <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-3">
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
                  ) : null}

                  {entry.variants.length > 0 ? (
                    <section className="space-y-2">
                      <h4 className="text-sm font-bold">{t('homebrew.detail.variantsTitle')}</h4>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {entry.variants.map((variant) => (
                          <div
                            key={variant.setting}
                            className="space-y-1.5 rounded-lg border border-border bg-secondary/35 p-3"
                          >
                            <span className="inline-block rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {t(`homebrew.detail.setting.${variant.setting}`)}
                            </span>
                            <p className="font-bold leading-tight text-foreground">{variant.name}</p>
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
                              {getCoreAbilitySettingFlavor(variant.name, variant.setting, locale)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </TabsContent>

                <TabsContent
                  value="rules"
                  className="mt-0 space-y-4"
                  data-homebrew-detail-panel="rules"
                >
                  {!isNarrativeOnly ? (
                    <>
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
                    </>
                  ) : null}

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

                  <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <LockSimple className="size-3.5 shrink-0" aria-hidden />
                      {t('homebrew.detail.originTitle')}:{' '}
                      {entry.readOnlyBuiltin ? t('homebrew.origin.core') : t('homebrew.origin.original')} ·{' '}
                      {t('homebrew.filter.rankLabel', { rank: entry.rank })} (R{roman})
                    </span>
                    <span className="font-mono text-[11px]" title={t('homebrew.detail.catalogRef')}>
                      {t('homebrew.detail.catalogRef')}: {entry.id}
                    </span>
                  </section>
                </TabsContent>
              </div>
            </Tabs>

            <DialogFooter className="shrink-0 flex-col gap-3 border-t border-border bg-card px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                {footerNote ?? (onCopy ? t('homebrew.catalog.copyExplain') : '')}
              </p>
              <div className="flex flex-wrap gap-2 sm:shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 hover:text-[#7F5109] dark:hover:text-accent"
                  onClick={() => onOpenChange(false)}
                >
                  {t('homebrew.templateModal.close')}
                </Button>
                {onCopy ? (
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
                ) : null}
              </div>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
