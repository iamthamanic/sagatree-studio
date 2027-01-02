/**
 * AibertoWidgetRenderer — renders strictly validated structured chat blocks with Recharts (AIB-T1).
 * Location: src/app/ai-assistant/widgets/AibertoWidgetRenderer.tsx
 *
 * Security: zero `dangerouslySetInnerHTML`; validates blocks via `validateAibertoReplyBlock`.
 * Theme: SagaTree Cyan (#06B6D4) / Gold (#F59E0B) / Slate tokens.
 */
import { useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  DiceFive,
  Lightning,
  Sparkle,
} from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getAibertoTierLabel,
  normalizeAibertoNavigateTarget,
  validateAibertoReplyBlock,
  type AibertoChartColorToken,
  type AibertoQuickAction,
  type AibertoReplyBlock,
  type AibertoTier,
} from '../../../domains/ai-providers/aiberto-tiers';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { renderSafeChatMarkdown } from '../safe-chat-markdown';
import { BuildCheckWidget } from './BuildCheckWidget';
import { InteractiveRollCalculatorWidget } from './InteractiveRollCalculatorWidget';
import { VisualRuleGuideCard } from './VisualRuleGuideCard';

const CHART_COLOR_BY_TOKEN: Readonly<Record<AibertoChartColorToken, string>> = {
  cyan: 'var(--chart-1)',
  gold: 'var(--chart-2)',
  muted: 'var(--muted-foreground)',
};

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--popover)',
  borderColor: 'var(--border)',
  borderRadius: '8px',
  color: 'var(--popover-foreground)',
  fontSize: '12px',
} as const;

function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

function rollDie(sides: number): number {
  const safeSides = Number.isFinite(sides)
    ? Math.max(2, Math.min(100, Math.round(sides)))
    : 20;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / safeSides) * safeSides;
    let sample = 0;
    do {
      crypto.getRandomValues(buf);
      sample = buf[0] ?? 0;
    } while (sample >= limit);
    return (sample % safeSides) + 1;
  }
  return Math.floor(Math.random() * safeSides) + 1;
}

function seriesColor(token: AibertoChartColorToken | undefined, idx: number): string {
  if (token) return CHART_COLOR_BY_TOKEN[token];
  return idx % 2 === 0 ? CHART_COLOR_BY_TOKEN.cyan : CHART_COLOR_BY_TOKEN.gold;
}

function RollCalculatorWidget({
  block,
}: {
  readonly block: Extract<AibertoReplyBlock, { type: 'roll-calculator' }>;
}) {
  const { t } = useLocale();
  const [lastRoll, setLastRoll] = useState<{ die: number; total: number } | null>(null);
  const sides = block.quickRoll?.die ?? 20;
  const bonus = block.quickRoll?.bonus ?? block.totalBonus;

  const handleRoll = () => {
    const rolled = rollDie(sides);
    setLastRoll({ die: rolled, total: rolled + bonus });
  };

  return (
    <div
      className="min-w-0 space-y-3 rounded-xl border border-primary/40 bg-background/60 p-3"
      data-aiberto-widget="roll-calculator"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <DiceFive size={18} weight="regular" className="shrink-0 text-primary" aria-hidden />
            <span className="truncate">{block.title}</span>
          </h4>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">{block.formula}</p>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-primary/50 font-mono text-xs text-cyan-800 dark:text-primary"
        >
          {t('aiberto.widgets.totalBonus')}: {formatSigned(block.totalBonus)}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {block.modifiers.map((mod) => (
          <span
            key={mod.label}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-foreground"
          >
            <span className="text-muted-foreground">{mod.label}:</span>
            <span className="font-mono font-semibold">{formatSigned(mod.value)}</span>
          </span>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {block.dcProbabilities.map((entry) => (
          <div
            key={entry.dc}
            className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-card/70 px-2.5 py-1.5 text-xs"
          >
            <span className="whitespace-nowrap text-muted-foreground">{entry.label}</span>
            <span className="whitespace-nowrap font-mono font-bold text-cyan-800 dark:text-primary">
              {entry.probabilityPct}%
            </span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className="min-h-11 gap-1.5"
          onClick={handleRoll}
          data-aiberto-roll-now
        >
          <DiceFive size={18} weight="regular" aria-hidden />
          {lastRoll ? t('aiberto.widgets.rollAgain') : t('aiberto.widgets.rollNow')}
        </Button>
        {lastRoll ? (
          <div
            className="min-w-[140px] flex-1 rounded-lg border border-accent/60 bg-card px-3 py-2 text-xs"
            role="status"
            data-aiberto-roll-result
          >
            <p className="whitespace-nowrap font-mono font-bold text-foreground">
              {t('aiberto.widgets.rollResult', {
                die: lastRoll.die,
                bonus: formatSigned(bonus),
                total: lastRoll.total,
              })}
            </p>
            {sides === 20 && lastRoll.die === 20 ? (
              <p className="font-semibold text-amber-800 dark:text-accent">
                {t('aiberto.widgets.rollCritSuccess')}
              </p>
            ) : sides === 20 && lastRoll.die === 1 ? (
              <p className="font-semibold text-red-700 dark:text-destructive">
                {t('aiberto.widgets.rollCritFailure')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {block.note ? <p className="text-[11px] text-muted-foreground">{block.note}</p> : null}
    </div>
  );
}

function ChartWidget({
  block,
}: {
  readonly block: Extract<AibertoReplyBlock, { type: 'chart' }>;
}) {
  const { t } = useLocale();
  const mutableData = block.data.map((row) => ({ ...row }));
  const unitSuffix = block.unit ?? '';

  return (
    <div
      role="figure"
      className="min-w-0 space-y-2 rounded-xl border border-border bg-background/60 p-3"
      data-aiberto-widget="chart"
      data-aiberto-chart-type={block.chartType}
      aria-label={block.title}
    >
      <div className="min-w-0">
        <h4 className="text-sm font-bold text-foreground">{block.title}</h4>
        {block.subtitle ? (
          <p className="text-xs text-muted-foreground">{block.subtitle}</p>
        ) : null}
      </div>
      <span className="sr-only">
        {t('aiberto.widgets.chartDataSummary', {
          title: block.title,
          count: block.data.length,
        })}
        {': '}
        {block.data
          .map(
            (row) =>
              `${String(row[block.xKey] ?? '')} ${block.series
                .map((s) => `${s.label} ${String(row[s.dataKey] ?? '')}${unitSuffix}`)
                .join(', ')}`,
          )
          .join('; ')}
      </span>
      <div className="h-[190px] w-full min-w-0" data-aiberto-chart-container>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {block.chartType === 'bar' ? (
            <BarChart data={mutableData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey={block.xKey}
                interval="preserveStartEnd"
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
              />
              <YAxis
                width={44}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
                unit={unitSuffix}
              />
              <RechartsTooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value: unknown) => `${String(value ?? '')}${unitSuffix}`}
              />
              {block.series.length > 1 ? <Legend wrapperStyle={{ fontSize: '11px' }} /> : null}
              {block.series.map((s, idx) => (
                <Bar
                  key={s.dataKey}
                  dataKey={s.dataKey}
                  name={s.label}
                  fill={seriesColor(s.colorToken, idx)}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          ) : block.chartType === 'radar' ? (
            <RadarChart data={mutableData} outerRadius="68%">
              <PolarGrid stroke="var(--border)" />
              <PolarAngleAxis
                dataKey={block.xKey}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              />
              <PolarRadiusAxis
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                axisLine={false}
              />
              <RechartsTooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value: unknown) => `${String(value ?? '')}${unitSuffix}`}
              />
              {block.series.length > 1 ? <Legend wrapperStyle={{ fontSize: '11px' }} /> : null}
              {block.series.map((s, idx) => {
                const color = seriesColor(s.colorToken, idx);
                return (
                  <Radar
                    key={s.dataKey}
                    name={s.label}
                    dataKey={s.dataKey}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.28}
                    isAnimationActive={false}
                  />
                );
              })}
            </RadarChart>
          ) : (
            <LineChart data={mutableData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey={block.xKey}
                interval="preserveStartEnd"
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
              />
              <YAxis
                width={44}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
                unit={unitSuffix}
              />
              <RechartsTooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value: unknown) => `${String(value ?? '')}${unitSuffix}`}
              />
              {block.series.length > 1 ? <Legend wrapperStyle={{ fontSize: '11px' }} /> : null}
              {block.series.map((s, idx) => (
                <Line
                  key={s.dataKey}
                  type="monotone"
                  dataKey={s.dataKey}
                  name={s.label}
                  stroke={seriesColor(s.colorToken, idx)}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function TableWidget({
  block,
}: {
  readonly block: Extract<AibertoReplyBlock, { type: 'table' }>;
}) {
  return (
    <div
      className="min-w-0 space-y-2 rounded-xl border border-border bg-background/60 p-3"
      data-aiberto-widget="table"
    >
      <h4 className="text-sm font-bold text-foreground">{block.title}</h4>
      <div
        className="w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        role="region"
        aria-label={block.title}
        tabIndex={0}
      >
        <table className="w-full border-collapse text-xs">
          <caption className="sr-only">{block.title}</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              {block.columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-2 py-1.5 font-semibold ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIdx) => (
              <tr key={rowIdx} className="border-b border-border/50 last:border-b-0">
                {block.columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-2 py-1.5 text-foreground ${col.align === 'right' ? 'text-right font-mono' : 'text-left'}`}
                  >
                    {row[col.key] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function stripMarkdownEmphasis(text: string): string {
  return text
    .replace(/\[cite:[a-zA-Z0-9_.:-]+\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/_{1,2}([^_\n]+)_{1,2}/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function ComparisonWidget({
  block,
}: {
  readonly block: Extract<AibertoReplyBlock, { type: 'comparison' }>;
}) {
  const { t } = useLocale();
  return (
    <div
      className="min-w-0 space-y-2 rounded-xl border border-amber-600/45 bg-background/60 p-3 dark:border-accent/45"
      data-aiberto-widget="comparison"
    >
      <h4 className="text-sm font-bold text-foreground">{block.title}</h4>
      <div
        className="w-full overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        role="region"
        aria-label={block.title}
        tabIndex={0}
      >
        <table className="w-full border-collapse text-xs">
          <caption className="sr-only">{block.title}</caption>
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th scope="col" className="px-2.5 py-2 text-left font-semibold text-muted-foreground">
                <span className="sr-only">{t('aiberto.widgets.comparisonMetric')}</span>
              </th>
              {block.columns.map((col, idx) => (
                <th
                  key={`${col}-${idx}`}
                  scope="col"
                  className="break-words px-2.5 py-2 text-left font-semibold text-foreground"
                >
                  {stripMarkdownEmphasis(col)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIdx) => (
              <tr
                key={`${row.label}-${rowIdx}`}
                className="border-b border-border/60 last:border-b-0"
              >
                <th
                  scope="row"
                  className="break-words px-2.5 py-2 text-left font-semibold text-foreground"
                >
                  {stripMarkdownEmphasis(row.label)}
                </th>
                {row.values.map((val, colIdx) => (
                  <td
                    key={`${rowIdx}-${colIdx}`}
                    className="break-words px-2.5 py-2 text-foreground tabular-nums"
                  >
                    {stripMarkdownEmphasis(val) || '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type AibertoWidgetRendererProps = {
  readonly blocks: readonly AibertoReplyBlock[];
  readonly onOpenSection: (sectionId: string) => void;
  readonly onNavigate?: (path: string) => void;
  readonly onPrompt?: (prompt: string) => void;
  readonly onSelectTier?: (tier: AibertoTier) => void;
};

export function AibertoWidgetRenderer({
  blocks,
  onOpenSection,
  onNavigate,
  onPrompt,
  onSelectTier,
}: AibertoWidgetRendererProps) {
  const { locale, t } = useLocale();

  const handleAction = (action: AibertoQuickAction) => {
    if (action.kind === 'navigate') {
      const normalized = normalizeAibertoNavigateTarget(action.target);
      if (normalized) onNavigate?.(normalized);
      return;
    }
    if (action.kind === 'open-section') {
      onOpenSection(action.target);
      return;
    }
    onPrompt?.(action.target);
  };

  return (
    <div className="min-w-0 space-y-2.5" data-aiberto-widgets>
      {blocks.map((rawBlock, idx) => {
        const block = validateAibertoReplyBlock(rawBlock);
        if (!block) return null;

        switch (block.type) {
          case 'markdown':
            return (
              <div key={`md-${idx}`} data-aiberto-safe-markdown>
                {renderSafeChatMarkdown(block.text)}
              </div>
            );

          case 'roll-calculator':
            return block.interactive ? (
              <InteractiveRollCalculatorWidget
                key={`roll-${idx}`}
                title={block.title}
                interactive={block.interactive}
              />
            ) : (
              <RollCalculatorWidget key={`roll-${idx}`} block={block} />
            );

          case 'visual-rule-guide':
            return (
              <VisualRuleGuideCard
                key={`vrg-${idx}`}
                guideId={block.guideId}
                highlightFaqId={block.highlightFaqId}
                onOpenSection={onOpenSection}
              />
            );

          case 'build-check':
            return (
              <BuildCheckWidget
                key={`bc-${idx}`}
                block={block}
                onPrompt={onPrompt}
              />
            );

          case 'chart':
            return <ChartWidget key={`chart-${idx}`} block={block} />;

          case 'table':
            return <TableWidget key={`tbl-${idx}`} block={block} />;

          case 'comparison':
            return <ComparisonWidget key={`cmp-${idx}`} block={block} />;

          case 'rule-card':
            return (
              <div
                key={`rule-${block.sectionId}-${idx}`}
                className="min-w-0 space-y-2 rounded-xl border border-border bg-background/60 p-3"
                data-aiberto-widget="rule-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="min-w-0 flex-1 text-sm font-bold text-foreground">
                    {block.number ? `§${block.number} · ` : ''}
                    {block.title}
                  </h4>
                  <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                    {t('aiberto.widgets.citation', { id: block.citationId })}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {stripMarkdownEmphasis(block.excerpt)}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 gap-1.5"
                  onClick={() => onOpenSection(block.sectionId)}
                  aria-label={t('aiberto.composer.openSectionAria', { sectionId: block.sectionId })}
                >
                  <BookOpenText size={16} weight="regular" aria-hidden />
                  {t('aiberto.widgets.openRulebook')}
                </Button>
              </div>
            );

          case 'quick-actions':
            return (
              <div
                key={`qa-${idx}`}
                className="min-w-0 space-y-2"
                data-aiberto-widget="quick-actions"
              >
                {block.title ? (
                  <p className="text-xs font-semibold text-muted-foreground">{block.title}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {block.actions.map((action) => (
                    <Button
                      key={action.id}
                      type="button"
                      variant="outline"
                      className="min-h-11 whitespace-normal text-left text-xs"
                      onClick={() => handleAction(action)}
                      data-aiberto-quick-action={action.kind}
                    >
                      {action.label}
                      <ArrowRight size={16} weight="regular" aria-hidden className="ml-1 shrink-0" />
                    </Button>
                  ))}
                </div>
              </div>
            );

          case 'upgrade-card': {
            const targetLabel = getAibertoTierLabel(block.requiredTier, locale);
            const isSage = block.requiredTier === 'sage';
            return (
              <div
                key={`upg-${idx}`}
                className={`min-w-0 space-y-2.5 rounded-xl border p-3 ${
                  isSage
                    ? 'border-accent/60 bg-accent/10'
                    : 'border-primary/50 bg-primary/10'
                }`}
                data-aiberto-widget="upgrade-card"
                data-aiberto-upgrade-target={block.requiredTier}
              >
                <div className="flex items-start gap-2">
                  {isSage ? (
                    <Sparkle size={18} weight="regular" className="mt-0.5 shrink-0 text-amber-800 dark:text-accent" aria-hidden />
                  ) : (
                    <Lightning size={18} weight="regular" className="mt-0.5 shrink-0 text-cyan-800 dark:text-primary" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-sm font-bold text-foreground">{block.title}</h4>
                      <Badge variant="outline" className="text-[11px]">
                        {t('aiberto.widgets.tierRequired', { tier: targetLabel })}
                      </Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {block.explanation}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  className="min-h-11 gap-1.5"
                  onClick={() => onSelectTier?.(block.requiredTier)}
                  data-aiberto-upgrade-cta={block.requiredTier}
                >
                  {block.ctaLabel}
                  <ArrowRight size={16} weight="regular" aria-hidden />
                </Button>
              </div>
            );
          }

          default:
            return null;
        }
      })}
    </div>
  );
}
