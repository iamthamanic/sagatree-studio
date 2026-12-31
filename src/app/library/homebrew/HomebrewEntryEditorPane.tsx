/**
 * HomebrewEntryEditorPane — Center pane: header emblem, visual pickers, rule chips & balance gauge (HB-03).
 * Location: src/app/library/homebrew/HomebrewEntryEditorPane.tsx
 */
import { LockSimple, Warning } from '@phosphor-icons/react';
import {
  formatHomebrewRuleSummary,
  type HomebrewEntry,
  type HomebrewValidationReport,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Textarea } from '../../../shared/ui/textarea';
import { HomebrewRuleSequenceForm } from './HomebrewRuleSequenceForm';
import { EntryKindPicker, RankTierPicker } from './HomebrewVisualPickers';
import {
  HomebrewBalanceScale,
  HomebrewEntryIconSlot,
  HomebrewOriginChip,
  HomebrewRuleChips,
  HomebrewSupportChip,
} from './HomebrewVisualWidgets';
import {
  RANK_CANONICAL_NAMES_DE,
  RANK_MIN_LEVELS,
  getRankRoman,
} from './homebrewUiHelpers';

export interface HomebrewEntryEditorPaneProps {
  readonly entry: HomebrewEntry | null;
  readonly validation: HomebrewValidationReport | null;
  readonly onUpdateEntry: (entryId: string, updater: (prev: HomebrewEntry) => HomebrewEntry) => void;
}

export function HomebrewEntryEditorPane({
  entry,
  validation,
  onUpdateEntry,
}: HomebrewEntryEditorPaneProps) {
  const { t, locale } = useLocale();

  if (!entry) {
    return (
      <section className="flex min-h-64 items-center justify-center rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
        {t('homebrew.empty.selectEntry')}
      </section>
    );
  }

  const isPassive = entry.kind === 'specialization';
  const ruleSummary = formatHomebrewRuleSummary(entry, locale);
  const entryIssues = (validation?.issues ?? []).filter((issue) => issue.entryId === entry.id);
  const patch = (updater: (prev: HomebrewEntry) => HomebrewEntry) => onUpdateEntry(entry.id, updater);

  return (
    <section
      className="min-w-0 space-y-5 rounded-lg border border-border bg-card p-4"
      data-homebrew-editor-pane
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <HomebrewEntryIconSlot entry={entry} size="lg" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-base font-bold">{t('homebrew.editor.basicTitle')}</h2>
                <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-bold">
                  R{getRankRoman(entry.rank)}
                </span>
                <HomebrewSupportChip support={entry.support} compact />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono" data-homebrew-entry-id>
                  {entry.id}
                </span>
                <HomebrewOriginChip entry={entry} />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{t('homebrew.editor.originTitle')}: </span>
          {entry.origin.kind === 'template_copy' || entry.origin.kind === 'core_catalog' ? (
            <span className="inline-flex items-center gap-1" data-homebrew-origin-info>
              <LockSimple className="size-3.5 shrink-0" aria-hidden />
              {t('homebrew.editor.originCopied', {
                name: entry.origin.sourceName ?? entry.origin.sourceEntryId ?? '',
                id: entry.origin.sourceEntryId ?? '',
              })}
            </span>
          ) : (
            <span data-homebrew-origin-info>{t('homebrew.editor.originOriginal')}</span>
          )}
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="hb-entry-name">{t('homebrew.editor.nameLabel')}</Label>
            <Input
              id="hb-entry-name"
              data-homebrew-entry-name-input
              value={entry.name}
              onChange={(e) => patch((prev) => ({ ...prev, name: e.target.value }))}
              className="min-h-11"
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t('homebrew.editor.kindLabel')}</Label>
            <EntryKindPicker
              value={entry.kind}
              ariaLabel={t('homebrew.editor.kindLabel')}
              onChange={(kind) => patch((prev) => ({ ...prev, kind }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t('homebrew.editor.rankLabel')}</Label>
            <RankTierPicker
              value={entry.rank}
              ariaLabel={t('homebrew.editor.rankLabel')}
              onChange={(rank) =>
                patch((prev) => ({
                  ...prev,
                  rank,
                  rankName: RANK_CANONICAL_NAMES_DE[rank] ?? prev.rankName,
                  minimumLevel: RANK_MIN_LEVELS[rank] ?? prev.minimumLevel,
                }))
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hb-entry-source">{t('homebrew.editor.sourceLabel')}</Label>
              <Input
                id="hb-entry-source"
                value={entry.source}
                onChange={(e) => patch((prev) => ({ ...prev, source: e.target.value }))}
                className="min-h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="hb-entry-min-level">{t('homebrew.editor.minLevelLabel')}</Label>
              <Input
                id="hb-entry-min-level"
                type="number"
                min={1}
                max={20}
                value={entry.minimumLevel}
                onChange={(e) =>
                  patch((prev) => ({
                    ...prev,
                    minimumLevel: Math.max(1, Math.min(20, Number.parseInt(e.target.value || '1', 10))),
                  }))
                }
                className="min-h-11 font-mono"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="hb-entry-visual-description">{t('homebrew.editor.visualDescriptionLabel')}</Label>
          <Textarea
            id="hb-entry-visual-description"
            data-homebrew-entry-visual-input
            rows={2}
            maxLength={2000}
            value={entry.visualDescription ?? ''}
            placeholder={t('homebrew.editor.visualDescriptionPlaceholder')}
            onChange={(e) => patch((prev) => ({ ...prev, visualDescription: e.target.value }))}
          />
          <p className="text-[11px] text-muted-foreground">
            {t('homebrew.editor.visualDescriptionHint')}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="hb-entry-narrative">{t('homebrew.editor.narrativeLabel')}</Label>
          <Textarea
            id="hb-entry-narrative"
            rows={2}
            value={entry.narrativeText}
            onChange={(e) => patch((prev) => ({ ...prev, narrativeText: e.target.value }))}
          />
        </div>

        <div className="space-y-2.5 rounded-lg border border-border bg-secondary/40 p-3.5">
          <p className="text-xs font-semibold text-muted-foreground">
            {t('homebrew.editor.generatedRuleLabel')}
          </p>
          <HomebrewRuleChips entry={entry} />
          <p className="text-sm leading-snug">{ruleSummary}</p>
        </div>

        <HomebrewBalanceScale entry={entry} />
      </div>

      <HomebrewRuleSequenceForm entry={entry} isPassive={isPassive} onPatch={patch} />

      {entryIssues.length > 0 ? (
        <div className="space-y-1.5 rounded-lg border border-border bg-muted/40 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-bold">
            <Warning className="size-4 text-accent" aria-hidden />
            {t('homebrew.editor.validationTitle')}
          </p>
          {entryIssues.map((issue, idx) => (
            <p
              key={`${issue.code}-${idx}`}
              className={
                issue.severity === 'error'
                  ? 'text-destructive'
                  : issue.severity === 'warning'
                    ? 'text-accent'
                    : 'text-muted-foreground'
              }
            >
              {issue.message}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
