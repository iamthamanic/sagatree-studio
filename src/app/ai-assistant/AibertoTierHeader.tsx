/**
 * AibertoTierHeader — compact 3-tier segmented selector & per-reply mode badge (AIB-T1).
 * Location: src/app/ai-assistant/AibertoTierHeader.tsx
 */
import type { ReactNode } from 'react';
import { ArrowBendDownRight, BookBookmark, Cpu, Info, Sparkle } from '@phosphor-icons/react';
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
  | { readonly kind: 'scholar-pending' }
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
    <div className="mb-2 shrink-0 space-y-1 px-0.5" data-aiberto-tier-header>
      <div
        role="group"
        aria-label={t('aiberto.tiers.label')}
        className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/40 p-1"
        data-aiberto-tier-selector
      >
        {AIBERTO_TIERS.map((tier) => {
          const selected = activeTier === tier;
          const label = getAibertoTierLabel(tier, locale);
          return (
            <button
              key={tier}
              type="button"
              aria-pressed={selected}
              data-aiberto-tier={tier}
              title={hintByTier[tier]}
              onClick={() => {
                if (!selected) onSelectTier(tier);
              }}
              className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                selected
                  ? 'bg-primary text-primary-foreground shadow-sm hover:bg-accent hover:text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/15 hover:text-amber-800 dark:hover:text-accent'
              }`}
            >
              {tier === 'novice' ? (
                <BookBookmark size={15} weight="regular" className="shrink-0" aria-hidden />
              ) : tier === 'scholar' ? (
                <Cpu size={15} weight="regular" className="shrink-0" aria-hidden />
              ) : (
                <Sparkle size={15} weight="regular" className="shrink-0" aria-hidden />
              )}
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>
      <p className="px-1 text-[11px] leading-snug text-muted-foreground" data-aiberto-tier-hint>
        {hintByTier[activeTier]}
      </p>
    </div>
  );
}

export function AibertoModeBadge({ info }: { readonly info: AibertoModeBadgeInfo }) {
  const { locale, t } = useLocale();

  let label: string;
  let tooltip: string;
  let className: string;
  let icon: ReactNode;

  if (info.kind === 'novice') {
    label = t('aiberto.badge.novice');
    tooltip = t('aiberto.badge.noviceTooltip');
    className = 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-primary';
    icon = <BookBookmark size={12} weight="regular" aria-hidden />;
  } else if (info.kind === 'novice-fallback') {
    label = t('aiberto.badge.noviceFallback');
    tooltip = t('aiberto.badge.noviceFallbackTooltip');
    className = 'border-accent/50 bg-accent/10 text-amber-800 dark:text-accent';
    icon = <ArrowBendDownRight size={12} weight="regular" aria-hidden />;
  } else if (info.kind === 'scholar-pending') {
    label = locale === 'en' ? 'Scholar · Status' : 'Gelehrter · Hinweis';
    tooltip = t('aiberto.widgets.scholarPendingNotice');
    className = 'border-border bg-muted/60 text-foreground';
    icon = <Info size={12} weight="regular" aria-hidden />;
  } else if (info.kind === 'scholar') {
    const model = info.modelName || 'WebGPU';
    label = t('aiberto.badge.scholar');
    tooltip = t('aiberto.badge.scholarTooltip', { model });
    className = 'border-primary/50 bg-primary/15 text-cyan-800 dark:text-primary';
    icon = <Cpu size={12} weight="regular" aria-hidden />;
  } else {
    const providerLabel = info.model
      ? `${info.provider || 'AI'} · ${info.model}`
      : info.provider || 'AI';
    label = t('aiberto.badge.sage', { provider: providerLabel });
    tooltip = t('aiberto.badge.sageTooltip', { provider: providerLabel });
    className = 'border-accent/60 bg-accent/15 text-amber-800 dark:text-accent';
    icon = <Sparkle size={12} weight="regular" aria-hidden />;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={`mb-1.5 inline-flex max-w-full cursor-help items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
          data-aiberto-mode-badge={info.kind}
          aria-label={`${label}: ${tooltip}`}
          title={tooltip}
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
