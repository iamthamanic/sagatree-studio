/**
 * InteractiveRollCalculatorWidget — live SagaTree check probability & roll calculator
 * bound to the active character (Issue #1566 Slice 3).
 * Location: src/app/ai-assistant/widgets/InteractiveRollCalculatorWidget.tsx
 */
import { useMemo, useState } from 'react';
import { DiceFive } from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildInteractiveSkillOptions,
  computeExactProbeOdds,
  type InteractiveRollConfig,
  type InteractiveRollMode,
} from '../../../domains/ai-providers/aiberto-tiers';
import { resolveProbeGrade } from '../../../domains/rules/sagatree/probe';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { useAibertoLiveCharacter } from '../aiberto-live-character-store';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--popover)',
  borderColor: 'var(--border)',
  borderRadius: '8px',
  color: 'var(--popover-foreground)',
  fontSize: '12px',
} as const;

function signed(v: number): string {
  return v >= 0 ? `+${v}` : `${v}`;
}

function rollD20(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / 20) * 20;
    let sample = 0;
    do {
      crypto.getRandomValues(buf);
      sample = buf[0] ?? 0;
    } while (sample >= limit);
    return (sample % 20) + 1;
  }
  return Math.floor(Math.random() * 20) + 1;
}

export type InteractiveRollCalculatorWidgetProps = {
  readonly title: string;
  readonly interactive: InteractiveRollConfig;
};

export function InteractiveRollCalculatorWidget({
  title,
  interactive,
}: InteractiveRollCalculatorWidgetProps) {
  const { locale, t } = useLocale();
  const liveCharacter = useAibertoLiveCharacter();
  const usingLive = Boolean(liveCharacter);
  const activeSkills = useMemo(
    () =>
      liveCharacter
        ? buildInteractiveSkillOptions(liveCharacter, locale)
        : interactive.skills,
    [interactive.skills, liveCharacter, locale],
  );
  const [skillKey, setSkillKey] = useState(interactive.skillKey);
  const [targetDc, setTargetDc] = useState(Math.max(8, Math.min(30, interactive.targetDc)));
  const [mode, setMode] = useState<InteractiveRollMode>(interactive.mode);
  const [lastRoll, setLastRoll] = useState<{
    readonly dice: readonly number[];
    readonly kept: number;
    readonly total: number;
    readonly grade: string;
  } | null>(null);

  const activeSkill = useMemo(
    () => activeSkills.find((s) => s.key === skillKey) ?? activeSkills[0]!,
    [activeSkills, skillKey],
  );

  const odds = useMemo(
    () => computeExactProbeOdds(activeSkill.totalBonus, targetDc, mode, activeSkill.rank > 0),
    [activeSkill.rank, activeSkill.totalBonus, mode, targetDc],
  );

  const dcPrefix = locale === 'en' ? 'DC' : 'ZW';
  const chartData = useMemo(
    () =>
      [8, 12, 15, 18, 20, 25].map((dc) => ({
        label: `${dcPrefix} ${dc}`,
        probabilityPct: computeExactProbeOdds(
          activeSkill.totalBonus,
          dc,
          mode,
          activeSkill.rank > 0,
        ).hitPct,
      })),
    [activeSkill.rank, activeSkill.totalBonus, dcPrefix, mode],
  );

  const handleRoll = () => {
    const dice = mode === 'normal' ? [rollD20()] : [rollD20(), rollD20()];
    const kept =
      mode === 'advantage'
        ? Math.max(dice[0]!, dice[1]!)
        : mode === 'disadvantage'
          ? Math.min(dice[0]!, dice[1]!)
          : dice[0]!;
    const total = kept + activeSkill.totalBonus;
    const grade = resolveProbeGrade(total, targetDc, kept);
    setLastRoll({ dice, kept, total, grade });
  };

  const gradeLabel = (grade: string) => {
    if (grade === 'crit-success') return t('aiberto.rollCalc.gradeCritSuccess');
    if (grade === 'success') return t('aiberto.rollCalc.gradeSuccess');
    if (grade === 'crit-failure') return t('aiberto.rollCalc.gradeCritFailure');
    return t('aiberto.rollCalc.gradeFailure');
  };

  const charLabel = liveCharacter?.name ?? interactive.characterName;
  const specShort = locale === 'en' ? 'Spec' : 'Spez';
  const skillSelectId = 'aiberto-roll-skill-select';

  return (
    <div
      className="min-w-0 space-y-3 rounded-xl border border-primary/40 bg-card p-3"
      data-aiberto-widget="roll-calculator"
      data-aiberto-roll-interactive="true"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <DiceFive size={18} weight="regular" className="shrink-0 text-primary" aria-hidden />
            <span className="truncate">{title}</span>
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground" data-aiberto-roll-hero>
            {charLabel} ·{' '}
            <span className="font-mono">
              {activeSkill.attributeKey} {signed(activeSkill.attributeValue)} +{' '}
              {t('aiberto.rollCalc.rankShort')} {signed(activeSkill.rank)} + EB{' '}
              {signed(activeSkill.appliedEb)}
              {activeSkill.specializationBonus > 0 ? ` + ${specShort} ${signed(activeSkill.specializationBonus)}` : ''}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge
            variant="outline"
            className={
              usingLive
                ? 'border-primary/50 text-[11px] text-cyan-800 dark:text-cyan-300'
                : 'border-accent/50 text-[11px] text-amber-900 dark:text-accent'
            }
          >
            {usingLive
              ? t('aiberto.buildCheck.badgeLive')
              : t('aiberto.buildCheck.badgeExample')}
          </Badge>
          <Badge
            variant="outline"
            className="border-primary/50 font-mono text-xs text-cyan-800 dark:text-cyan-300"
          >
            {t('aiberto.widgets.totalBonus')}: {signed(activeSkill.totalBonus)}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={skillSelectId} className="text-[11px] font-semibold text-muted-foreground">
            {t('aiberto.rollCalc.skillLabel')}
          </label>
          <Select value={activeSkill.key} onValueChange={setSkillKey}>
            <SelectTrigger id={skillSelectId} className="h-11 w-full" data-aiberto-roll-skill>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[90]">
              {activeSkills.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label} ({signed(s.totalBonus)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <label htmlFor="aiberto-roll-dc-slider">{t('aiberto.rollCalc.dcLabel')}</label>
            <span className="font-mono text-foreground" data-aiberto-roll-dc-value>
              {targetDc}
            </span>
          </div>
          <input
            id="aiberto-roll-dc-slider"
            type="range"
            min={8}
            max={30}
            step={1}
            value={targetDc}
            onChange={(e) => setTargetDc(Number.parseInt(e.target.value, 10))}
            className="h-11 w-full cursor-pointer accent-primary"
            data-aiberto-roll-dc-slider
          />
        </div>
      </div>

      <div
        className="inline-flex w-full rounded-lg border border-border bg-background p-1"
        role="group"
        aria-label={t('aiberto.rollCalc.modeAria')}
      >
        {(['normal', 'advantage', 'disadvantage'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            data-aiberto-roll-mode={m}
            onClick={() => setMode(m)}
            className={`min-h-11 flex-1 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              mode === m
                ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                : 'text-foreground hover:text-amber-800 dark:hover:text-accent'
            }`}
          >
            {m === 'normal'
              ? t('aiberto.rollCalc.modeNormal')
              : m === 'advantage'
                ? t('aiberto.rollCalc.modeAdvantage')
                : t('aiberto.rollCalc.modeDisadvantage')}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <div className="rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2 text-center">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
            {t('aiberto.rollCalc.hitChance')}
          </p>
          <p className="font-mono text-base font-bold text-cyan-800 dark:text-cyan-300" data-aiberto-roll-hit-pct>
            {odds.hitPct}%
          </p>
        </div>
        <div className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-2 text-center">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
            {t('aiberto.rollCalc.critChance')}
          </p>
          <p className="font-mono text-base font-bold text-amber-900 dark:text-accent" data-aiberto-roll-crit-pct>
            {odds.critPct}%
          </p>
        </div>
        <div className="rounded-lg border border-border bg-background/70 px-2.5 py-2 text-center">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
            {t('aiberto.rollCalc.safeWorking')}
          </p>
          <p className="font-mono text-xs font-bold text-foreground">
            {activeSkill.rank > 0
              ? `${odds.safeValue} (${odds.safeSuccess ? '✓' : '✗'})`
              : t('aiberto.rollCalc.untrained')}
          </p>
        </div>
      </div>

      <div
        className="h-36 w-full min-w-0"
        role="figure"
        aria-label={t('aiberto.rollCalc.chartAria')}
        data-aiberto-chart-container
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
            <YAxis domain={[0, 100]} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
            <RechartsTooltip contentStyle={TOOLTIP_STYLE} />
            <Bar
              dataKey="probabilityPct"
              name={t('aiberto.rollCalc.hitChance')}
              fill="var(--chart-1)"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="min-h-11 gap-1.5"
          onClick={handleRoll}
          data-aiberto-roll-now
        >
          <DiceFive size={16} weight="bold" aria-hidden />
          {t('aiberto.widgets.rollNow')}
        </Button>
        {lastRoll ? (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex min-h-11 items-center rounded-md border border-accent/50 bg-accent/10 px-2.5 font-mono text-xs font-bold text-amber-900 dark:text-accent"
            data-aiberto-roll-result
          >
            {t('aiberto.widgets.rollResult', {
              die: lastRoll.dice.length > 1 ? `[${lastRoll.dice.join('/')}]→${lastRoll.kept}` : lastRoll.kept,
              bonus: signed(activeSkill.totalBonus),
              total: lastRoll.total,
            })}{' '}
            · {gradeLabel(lastRoll.grade)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
