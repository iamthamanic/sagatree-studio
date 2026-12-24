/**
 * AibertoTierHeader — compact inline 3-tier segmented control & per-reply mode badge.
 * Location: src/app/ai-assistant/AibertoTierHeader.tsx
 *
 * Explicit AU-02 deviation (requested by owner): compact h-8 segmented control
 * with Radix tooltips (`pinOnClick={false}` so Enter/Space activate buttons cleanly).
 */
import type { ReactNode } from 'react';
import { ArrowBendDownRight, BookBookmark, Cpu, Sparkle } from '@phosphor-icons/react';
import {
  AIBERTO_TIERS,
  getAibertoTierLabel,
  type AibertoTier,
} from '../../domains/ai-providers/aiberto-tier-contract';
import { useLocale } from '../../lib/i18n';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../../shared/ui/tooltip';

export type AibertoModeBadgeInfo =
  | { readonly kind: 'novice' }
  | { readonly kind: 'novice-fallback' }
  | { readonly kind: 'scholar'; readonly modelName?: string }
  | { readonly kind: 'sage'; readonly provider?: string; readonly model?: string };

export function AibertoTierSelector({
  activeTier,
  onSelectTier,
}: {
  readonly activeTier: AibertoTier;
  readonly onSelectTier: (tier: AibertoTier) => void;
}) {
  const { locale, t } = useLocale();

  const hintByTier: Record<AibertoTier, string> = {
    novice: t('aiberto.tiers.noviceHint'),
    scholar: t('aiberto.tiers.scholarHint'),
    sage: t('aiberto.tiers.sageHint'),
  };

  return (
    <div
      className="mb-1.5 flex shrink-0 items-center justify-between gap-2 px-0.5"
      data-aiberto-tier-header
    >
      <div
        role="group"
        aria-label={t('aiberto.tiers.label')}
        className="inline-flex h-8 w-fit max-w-full items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5"
        data-aiberto-tier-selector
      >
        {AIBERTO_TIERS.map((tier) => {
          const selected = activeTier === tier;
          const label = getAibertoTierLabel(tier, locale);
          return (
            <Tooltip key={tier} pinOnClick={false}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-pressed={selected}
                  data-aiberto-tier={tier}
                  onClick={() => {
                    if (!selected) onSelectTier(tier);
                  }}
                  className={`inline-flex h-7 min-w-0 items-center justify-center gap-1 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    selected
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-foreground dark:hover:text-accent-foreground'
                      : 'text-muted-foreground hover:bg-accent/15 hover:text-amber-800 dark:hover:text-accent'
                  }`}
                >
                  {tier === 'novice' ? (
                    <BookBookmark size={14} weight="regular" className="shrink-0" aria-hidden />
                  ) : tier === 'scholar' ? (
                    <Cpu size={14} weight="regular" className="shrink-0" aria-hidden />
                  ) : (
                    <Sparkle size={14} weight="regular" className="shrink-0" aria-hidden />
                  )}
                  <span className="truncate">{label}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-xs">
                {hintByTier[tier]}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}

export function AibertoModeBadge({ info }: { readonly info: AibertoModeBadgeInfo }) {
  const { t } = useLocale();

  let label: string;
  let tooltip: string;
  let className: string;
  let icon: ReactNode;

  if (info.kind === 'novice') {
    label = t('aiberto.badge.novice');
    tooltip = t('aiberto.badge.noviceTooltip');
    className = 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-cyan-300';
    icon = <BookBookmark size={12} weight="regular" aria-hidden />;
  } else if (info.kind === 'novice-fallback') {
    label = t('aiberto.badge.noviceFallback');
    tooltip = t('aiberto.badge.noviceFallbackTooltip');
    className = 'border-border bg-muted/70 text-foreground';
    icon = <ArrowBendDownRight size={12} weight="regular" aria-hidden />;
  } else if (info.kind === 'scholar') {
    const model = info.modelName || 'WebGPU';
    label = t('aiberto.badge.scholar');
    tooltip = t('aiberto.badge.scholarTooltip', { model });
    className = 'border-primary/50 bg-primary/15 text-cyan-800 dark:text-cyan-300';
    icon = <Cpu size={12} weight="regular" aria-hidden />;
  } else {
    const providerLabel = info.model
      ? `${info.provider || 'AI'} · ${info.model}`
      : info.provider || 'AI';
    label = t('aiberto.badge.sage', { provider: providerLabel });
    tooltip = t('aiberto.badge.sageTooltip', { provider: providerLabel });
    className = 'border-amber-600/50 bg-accent/15 text-amber-800 dark:border-accent/60 dark:text-accent';
    icon = <Sparkle size={12} weight="regular" aria-hidden />;
  }

  return (
    <Tooltip pinOnClick={false}>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={`mb-1.5 inline-flex max-w-full cursor-help items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
          data-aiberto-mode-badge={info.kind}
          aria-label={label}
        >
          {icon}
          <span className="truncate">{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-xs">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}
