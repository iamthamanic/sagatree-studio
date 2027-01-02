/**
 * VisualRuleGuideCard — Dice-Throne-style rule card with formula tile, visual steps,
 * live character example, and 5 expandable edge-case FAQs (Issue #1566 Slice 1).
 * Location: src/app/ai-assistant/widgets/VisualRuleGuideCard.tsx
 */
import { useState } from 'react';
import {
  Backpack,
  BookOpenText,
  CaretDown,
  Clock,
  Compass,
  DiceFive,
  Flame,
  Heart,
  Lightning,
  Scales,
  ShieldCheck,
  Sparkle,
  Sword,
  Users,
  Warning,
} from '@phosphor-icons/react';
import {
  VISUAL_RULE_CATEGORY_META,
  formatLiveGuideExample,
  getVisualRuleGuideById,
  type VisualRuleFaqVerdict,
  type VisualRuleIconKey,
} from '../../../domains/rulebook/knowledge';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';
import { useAibertoLiveCharacter } from '../aiberto-live-character-store';

function GuideIcon({ icon }: { readonly icon: VisualRuleIconKey }) {
  const cls = 'shrink-0 text-primary';
  switch (icon) {
    case 'dice': return <DiceFive size={18} weight="regular" className={cls} aria-hidden />;
    case 'scales': return <Scales size={18} weight="regular" className={cls} aria-hidden />;
    case 'shield': return <ShieldCheck size={18} weight="regular" className={cls} aria-hidden />;
    case 'sword': return <Sword size={18} weight="regular" className={cls} aria-hidden />;
    case 'lightning': return <Lightning size={18} weight="regular" className={cls} aria-hidden />;
    case 'heart': return <Heart size={18} weight="regular" className={cls} aria-hidden />;
    case 'flame': return <Flame size={18} weight="regular" className={cls} aria-hidden />;
    case 'backpack': return <Backpack size={18} weight="regular" className={cls} aria-hidden />;
    case 'sparkle': return <Sparkle size={18} weight="regular" className={cls} aria-hidden />;
    case 'compass': return <Compass size={18} weight="regular" className={cls} aria-hidden />;
    case 'users': return <Users size={18} weight="regular" className={cls} aria-hidden />;
    case 'clock': return <Clock size={18} weight="regular" className={cls} aria-hidden />;
    case 'warning': return <Warning size={18} weight="regular" className={cls} aria-hidden />;
    default: return <BookOpenText size={18} weight="regular" className={cls} aria-hidden />;
  }
}

function verdictStyle(verdict: VisualRuleFaqVerdict): string {
  if (verdict === 'yes') {
    return 'border-primary/50 bg-primary/15 text-cyan-800 dark:text-cyan-300';
  }
  if (verdict === 'no') {
    return 'border-destructive/50 bg-destructive/15 text-red-800 dark:text-red-300';
  }
  return 'border-accent/60 bg-accent/15 text-amber-900 dark:text-accent';
}

export type VisualRuleGuideCardProps = {
  readonly guideId: string;
  readonly highlightFaqId?: string;
  readonly onOpenSection?: (sectionId: string) => void;
};

export function VisualRuleGuideCard({
  guideId,
  highlightFaqId,
  onOpenSection,
}: VisualRuleGuideCardProps) {
  const { locale, t } = useLocale();
  const liveCharacter = useAibertoLiveCharacter();
  const guide = getVisualRuleGuideById(guideId);
  const [openFaqId, setOpenFaqId] = useState<string | null>(highlightFaqId ?? null);

  if (!guide) return null;

  const categoryLabel =
    VISUAL_RULE_CATEGORY_META.find((c) => c.id === guide.category)?.label[locale] ?? guide.category;
  const liveExample = formatLiveGuideExample(guide, liveCharacter, locale);

  return (
    <article
      className="min-w-0 space-y-3 rounded-xl border border-primary/40 bg-card p-3"
      data-aiberto-widget="visual-rule-guide"
      data-visual-guide-id={guide.id}
    >
      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-foreground">
            <GuideIcon icon={guide.icon} />
            <span className="truncate">{guide.title[locale]}</span>
          </h4>
          <Badge variant="outline" className="shrink-0 text-[11px]">
            {categoryLabel}
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-foreground/90">
          {guide.plainSummary[locale]}
        </p>
      </header>

      {guide.visualSchema.formula ? (
        <div className="rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-2 font-mono text-xs font-semibold text-foreground">
          {guide.visualSchema.formula[locale]}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {guide.visualSchema.steps.map((step, idx) => (
          <div
            key={`${guide.id}-step-${idx}`}
            className="min-w-0 rounded-lg border border-border bg-background/70 px-2.5 py-2"
          >
            <p className="text-xs font-bold text-foreground">{step.label[locale]}</p>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              {step.detail[locale]}
            </p>
          </div>
        ))}
      </div>

      <div
        className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-2 text-xs leading-relaxed text-foreground"
        data-visual-guide-live-example
      >
        <span className="mr-1.5 font-bold text-amber-900 dark:text-accent">
          {liveCharacter
            ? t('aiberto.lexicon.liveExampleLabel')
            : t('aiberto.lexicon.sampleExampleLabel')}
        </span>
        <span>{liveExample}</span>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-bold text-foreground">
          {t('aiberto.lexicon.faqsHeading', { count: guide.faqs.length })}
        </p>
        <div className="space-y-1" data-visual-guide-faqs>
          {guide.faqs.map((faq) => {
            const expanded = openFaqId === faq.id;
            const verdictText =
              faq.verdict === 'yes'
                ? t('aiberto.lexicon.verdictYes')
                : faq.verdict === 'no'
                  ? t('aiberto.lexicon.verdictNo')
                  : t('aiberto.lexicon.verdictDepends');
            return (
              <div
                key={faq.id}
                className={`rounded-lg border transition-colors ${
                  expanded ? 'border-primary/50 bg-background' : 'border-border bg-background/50'
                }`}
                data-visual-guide-faq={faq.id}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaqId(expanded ? null : faq.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs font-semibold text-foreground transition-colors hover:text-amber-800 dark:hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="min-w-0 flex-1">{faq.question[locale]}</span>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-bold ${verdictStyle(faq.verdict)}`}>
                    {verdictText}
                  </span>
                  <CaretDown
                    size={14}
                    weight="bold"
                    className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden
                  />
                </button>
                {expanded ? (
                  <div className="space-y-2 border-t border-border/70 px-2.5 py-2 text-xs leading-relaxed text-foreground/90">
                    <p>{faq.answer[locale]}</p>
                    {onOpenSection ? (
                      <button
                        type="button"
                        onClick={() => onOpenSection(faq.citationId)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium text-cyan-800 transition-colors hover:border-accent hover:text-amber-800 dark:text-cyan-300 dark:hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <BookOpenText size={14} weight="regular" aria-hidden />
                        <span>{t('aiberto.lexicon.openInRulebook')}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {onOpenSection && guide.ruleCitations.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {guide.ruleCitations.slice(0, 4).map((citeId) => (
            <button
              key={citeId}
              type="button"
              onClick={() => onOpenSection(citeId)}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border bg-background/70 px-2.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-accent hover:text-amber-800 dark:hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <BookOpenText size={13} weight="regular" aria-hidden />
              <span>{citeId.replace(/^stc-/, '§').replace(/-/g, '.')}</span>
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
