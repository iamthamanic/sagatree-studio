/**
 * BuildCheckWidget — live character diagnostic card showing completeness, strengths/weaknesses,
 * radar chart, §8.3 armor protection ("Highest Protection wins"), carry load + containers,
 * and Top-5 recommended Core abilities (Issue #1566 Slice 3).
 * Location: src/app/ai-assistant/widgets/BuildCheckWidget.tsx
 */
import {
  Backpack,
  CheckCircle,
  ShieldCheck,
  Sparkle,
  Warning,
} from '@phosphor-icons/react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from 'recharts';
import type { BuildCheckBlock } from '../../../domains/ai-providers/aiberto-tiers';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--popover)',
  borderColor: 'var(--border)',
  borderRadius: '8px',
  color: 'var(--popover-foreground)',
  fontSize: '12px',
} as const;

export type BuildCheckWidgetProps = {
  readonly block: BuildCheckBlock;
  readonly onPrompt?: (prompt: string) => void;
};

export function BuildCheckWidget({ block, onPrompt }: BuildCheckWidgetProps) {
  const { locale, t } = useLocale();
  const loadPct = Math.min(
    100,
    Math.round((block.loadSummary.totalLoad / Math.max(1, block.loadSummary.carryCapacity)) * 100),
  );

  return (
    <article
      className="min-w-0 space-y-3 rounded-xl border border-primary/40 bg-card p-3"
      data-aiberto-widget="build-check"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <ShieldCheck size={18} weight="regular" className="shrink-0 text-primary" aria-hidden />
            <span className="truncate">{block.characterName}</span>
          </h4>
          <p className="text-xs text-muted-foreground">
            {t('aiberto.buildCheck.subtitle', { level: block.level })}
            {block.speciesLabel ? ` · ${block.speciesLabel}` : ''}
            {block.archetype ? ` · ${block.archetype}` : ''}
            {block.essence ? ` · ${block.essence}` : ''}
          </p>
        </div>
        <Badge
          variant="outline"
          className={
            block.isExample
              ? 'shrink-0 border-accent/50 text-[11px] text-amber-900 dark:text-accent'
              : 'shrink-0 border-primary/50 text-[11px] text-cyan-800 dark:text-cyan-300'
          }
        >
          {block.isExample
            ? t('aiberto.buildCheck.badgeExample')
            : t('aiberto.buildCheck.badgeLive')}
        </Badge>
      </header>

      <section className="rounded-lg border border-border bg-background/60 px-2.5 py-2 text-xs">
        {block.completenessIssues.length === 0 ? (
          <p className="flex items-center gap-1.5 font-semibold text-cyan-800 dark:text-cyan-300">
            <CheckCircle size={15} weight="fill" aria-hidden />
            {t('aiberto.buildCheck.allComplete')}
          </p>
        ) : (
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-accent">
              <Warning size={15} weight="fill" aria-hidden />
              {t('aiberto.buildCheck.openItems', { count: block.completenessIssues.length })}
            </p>
            <ul className="list-disc pl-4 text-muted-foreground">
              {block.completenessIssues.slice(0, 5).map((issue, idx) => (
                <li key={idx}>{issue}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-border bg-background/60 p-2">
          <p className="mb-1 text-[11px] font-bold text-foreground">
            {t('aiberto.buildCheck.topStrengths')}
          </p>
          <ul className="space-y-0.5 text-xs">
            {block.strengths.map((s) => (
              <li key={s.label} className="flex items-center justify-between gap-2">
                <span className="truncate text-muted-foreground">{s.label}</span>
                <span className="font-mono font-bold text-cyan-800 dark:text-cyan-300">{s.value}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-border bg-background/60 p-2">
          <p className="mb-1 text-[11px] font-bold text-foreground">
            {t('aiberto.buildCheck.weaknesses')}
          </p>
          <ul className="space-y-0.5 text-xs">
            {block.weaknesses.map((w) => (
              <li key={w.label} className="flex items-center justify-between gap-2">
                <span className="truncate text-muted-foreground">{w.label}</span>
                <span className="font-mono font-semibold text-foreground">{w.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div
        className="h-44 w-full min-w-0"
        role="figure"
        aria-label={t('aiberto.buildCheck.chartAria')}
        data-aiberto-chart-container
      >
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={[...block.radarData]}>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="stat" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} />
            <PolarRadiusAxis domain={[0, 5]} tick={{ fill: 'var(--muted-foreground)', fontSize: 9 }} />
            <RechartsTooltip contentStyle={TOOLTIP_STYLE} />
            <Radar
              dataKey="value"
              stroke="var(--chart-1)"
              fill="var(--chart-1)"
              fillOpacity={0.3}
              isAnimationActive={false}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-background/60 p-2.5 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-foreground">
            <ShieldCheck size={14} weight="regular" className="text-primary" aria-hidden />
            {t('aiberto.buildCheck.armorHeading')}
          </p>
          <p className="mt-1 font-mono font-bold text-foreground">
            {t('aiberto.buildCheck.protectionValue', { value: block.armorSummary.highestProtection })}
            {block.armorSummary.shieldBonus > 0
              ? ` · +${block.armorSummary.shieldBonus} ${t('aiberto.buildCheck.shieldDef')}`
              : ''}
          </p>
          {block.armorSummary.bestArmorName ? (
            <p className="text-muted-foreground">
              {block.armorSummary.bestArmorName}
              {block.armorSummary.armorCount > 1
                ? ` (${t('aiberto.buildCheck.highestWinsHint')})`
                : ''}
            </p>
          ) : (
            <p className="text-muted-foreground">{t('aiberto.buildCheck.noArmor')}</p>
          )}
          {block.armorSummary.minStrengthWarning ? (
            <p className="mt-1 text-amber-900 dark:text-accent">
              {block.armorSummary.minStrengthWarning}
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border border-border bg-background/60 p-2.5 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-foreground">
            <Backpack size={14} weight="regular" className="text-primary" aria-hidden />
            {t('aiberto.buildCheck.loadHeading')}
          </p>
          <p className="mt-1 font-mono font-bold text-foreground">
            {block.loadSummary.totalLoad} / {block.loadSummary.carryCapacity}{' '}
            {block.loadSummary.overloaded ? (
              <span className="text-amber-900 dark:text-accent">
                ({t('aiberto.buildCheck.overloaded')})
              </span>
            ) : null}
          </p>
          <div
            className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={t('aiberto.buildCheck.loadBarAria')}
            aria-valuenow={block.loadSummary.totalLoad}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, block.loadSummary.carryCapacity)}
          >
            <div
              className={`h-full transition-all ${
                block.loadSummary.overloaded ? 'bg-accent' : 'bg-primary'
              }`}
              style={{ width: `${loadPct}%` }}
            />
          </div>
          {block.loadSummary.containers.length > 0 ? (
            <p className="mt-1 truncate text-muted-foreground">
              {block.loadSummary.containers
                .map((c) => `${c.name}: ${c.load}/${c.capacity}`)
                .join(' · ')}
            </p>
          ) : null}
        </div>
      </div>

      {block.recommendedAbilities.length > 0 ? (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Sparkle size={14} weight="regular" className="text-accent" aria-hidden />
            {t('aiberto.buildCheck.recommendedAbilities')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {block.recommendedAbilities.map((ab) => (
              <button
                key={ab.id}
                type="button"
                onClick={() =>
                  onPrompt?.(
                    locale === 'en'
                      ? `Explain the ability ${ab.name}`
                      : `Erkläre die Fähigkeit ${ab.name}`,
                  )
                }
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:text-amber-800 dark:hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>{ab.name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">R{ab.rank}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}
