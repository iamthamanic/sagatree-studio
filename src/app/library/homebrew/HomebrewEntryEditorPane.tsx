/**
 * HomebrewEntryEditorPane — Center pane: basic mask, rule sequence, balance hints & validation (HB-03).
 * Location: src/app/library/homebrew/HomebrewEntryEditorPane.tsx
 */
import { LockSimple, Warning } from '@phosphor-icons/react';
import {
  formatHomebrewRuleSummary,
  type HomebrewEntry,
  type HomebrewEntryKind,
  type HomebrewValidationReport,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Textarea } from '../../../shared/ui/textarea';
import { HomebrewRuleSequenceForm } from './HomebrewRuleSequenceForm';

export interface HomebrewEntryEditorPaneProps {
  readonly entry: HomebrewEntry | null;
  readonly validation: HomebrewValidationReport | null;
  readonly onUpdateEntry: (entryId: string, updater: (prev: HomebrewEntry) => HomebrewEntry) => void;
}

const SELECT_CLS =
  'min-h-11 w-full rounded-md border border-border bg-input px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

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
  const balanceHints = (validation?.balanceHints ?? []).filter((hint) => hint.entryId === entry.id);
  const patch = (updater: (prev: HomebrewEntry) => HomebrewEntry) => onUpdateEntry(entry.id, updater);

  return (
    <section
      className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
      data-homebrew-editor-pane
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{t('homebrew.editor.basicTitle')}</h2>
          <span className="font-mono text-xs text-muted-foreground" data-homebrew-entry-id>
            {entry.id}
          </span>
        </div>

        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{t('homebrew.editor.originTitle')}: </span>
          {entry.origin.kind === 'template_copy' || entry.origin.kind === 'core_catalog' ? (
            <span className="inline-flex items-center gap-1" data-homebrew-origin-info>
              <LockSimple className="size-3.5" aria-hidden />
              {t('homebrew.editor.originCopied', {
                name: entry.origin.sourceName ?? entry.origin.sourceEntryId ?? '',
                id: entry.origin.sourceEntryId ?? '',
              })}
            </span>
          ) : (
            <span data-homebrew-origin-info>{t('homebrew.editor.originOriginal')}</span>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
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
            <Label htmlFor="hb-entry-kind">{t('homebrew.editor.kindLabel')}</Label>
            <select
              id="hb-entry-kind"
              value={entry.kind}
              onChange={(e) =>
                patch((prev) => ({ ...prev, kind: e.target.value as HomebrewEntryKind }))
              }
              className={SELECT_CLS}
            >
              <option value="ability">{t('homebrew.kind.ability')}</option>
              <option value="specialization">{t('homebrew.kind.specialization')}</option>
              <option value="item_rule">{t('homebrew.kind.item_rule')}</option>
            </select>
          </div>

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
            <Label htmlFor="hb-entry-rank">{t('homebrew.editor.rankLabel')}</Label>
            <select
              id="hb-entry-rank"
              value={String(entry.rank)}
              onChange={(e) => {
                const rank = Number.parseInt(e.target.value, 10);
                const minLevels: Record<number, number> = { 1: 1, 2: 5, 3: 9, 4: 13, 5: 17 };
                const rankNames: Record<number, string> = {
                  1: 'Novize',
                  2: 'Spezialist',
                  3: 'Experte',
                  4: 'Meister',
                  5: 'Legende',
                };
                patch((prev) => ({
                  ...prev,
                  rank,
                  rankName: rankNames[rank] ?? prev.rankName,
                  minimumLevel: Math.max(prev.minimumLevel, minLevels[rank] ?? 1),
                }));
              }}
              className={SELECT_CLS}
            >
              {[1, 2, 3, 4, 5].map((rank) => (
                <option key={rank} value={String(rank)}>
                  {t('homebrew.filter.rankLabel', { rank })}
                </option>
              ))}
            </select>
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

        <div className="space-y-1.5">
          <Label htmlFor="hb-entry-narrative">{t('homebrew.editor.narrativeLabel')}</Label>
          <Textarea
            id="hb-entry-narrative"
            rows={2}
            value={entry.narrativeText}
            onChange={(e) => patch((prev) => ({ ...prev, narrativeText: e.target.value }))}
          />
        </div>

        <div className="rounded-md border border-border bg-secondary/40 p-3">
          <p className="text-xs font-semibold text-muted-foreground">
            {t('homebrew.editor.generatedRuleLabel')}
          </p>
          <p className="mt-1 text-sm">{ruleSummary}</p>
        </div>
      </div>

      <HomebrewRuleSequenceForm
        entry={entry}
        isPassive={isPassive}
        selectClassName={SELECT_CLS}
        onPatch={patch}
      />

      {balanceHints.map((hint) => (
        <div
          key={hint.entryId}
          className="rounded-md border border-accent/50 bg-accent/10 p-3 text-xs"
        >
          <p className="flex items-center gap-1.5 font-bold text-accent">
            <Warning className="size-4" aria-hidden />
            {t('homebrew.editor.balanceTitle')}
          </p>
          <p className="mt-1 text-foreground">
            {t('homebrew.editor.balanceText', {
              actual: hint.expectedAverageDamage.toFixed(1),
              delta: hint.delta.toFixed(1),
              guidance: hint.guidanceAverageDamage.toFixed(1),
              rank: hint.rank,
            })}
          </p>
        </div>
      ))}

      {entryIssues.length > 0 ? (
        <div className="space-y-1 rounded-md border border-border bg-muted/40 p-3 text-xs">
          <p className="font-bold">{t('homebrew.editor.validationTitle')}</p>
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
