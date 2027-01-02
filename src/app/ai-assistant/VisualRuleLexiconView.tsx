/**
 * VisualRuleLexiconView — categorized browser for all 28 visual rule guides & unified
 * hybrid search across guides, FAQs, abilities, species traits, items & rulebook (§).
 * Location: src/app/ai-assistant/VisualRuleLexiconView.tsx
 */
import { useMemo, useState } from 'react';
import { ArrowLeft, BookOpenText, MagnifyingGlass } from '@phosphor-icons/react';
import {
  VISUAL_RULE_CATEGORY_META,
  listVisualRuleGuides,
  listVisualRuleGuidesByCategory,
  searchUnifiedKnowledge,
  type VisualRuleCategoryId,
} from '../../domains/rulebook/knowledge';
import { useLocale } from '../../lib/i18n';
import { Badge } from '../../shared/ui/badge';
import { Input } from '../../shared/ui/input';
import { ScrollArea } from '../../shared/ui/scroll-area';
import { VisualRuleGuideCard } from './widgets/VisualRuleGuideCard';

export type VisualRuleLexiconViewProps = {
  readonly onOpenSection: (sectionId: string) => void;
};

export function VisualRuleLexiconView({ onOpenSection }: VisualRuleLexiconViewProps) {
  const { locale, t } = useLocale();
  const [category, setCategory] = useState<VisualRuleCategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [selectedGuide, setSelectedGuide] = useState<{
    readonly guideId: string;
    readonly highlightFaqId?: string;
  } | null>(null);

  const trimmed = query.trim();
  const guides = useMemo(
    () => listVisualRuleGuidesByCategory(category),
    [category],
  );
  const allCount = listVisualRuleGuides().length;

  const searchHits = useMemo(() => {
    if (!trimmed) return [];
    return searchUnifiedKnowledge(trimmed, { locale, limit: 18 });
  }, [locale, trimmed]);

  if (selectedGuide) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2" data-aiberto-lexicon-detail>
        <button
          type="button"
          onClick={() => setSelectedGuide(null)}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:text-amber-800 dark:hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-aiberto-lexicon-back
        >
          <ArrowLeft size={14} weight="bold" aria-hidden />
          <span>{t('aiberto.lexicon.backToOverview')}</span>
        </button>
        <ScrollArea className="min-h-0 flex-1 pr-1">
          <VisualRuleGuideCard
            guideId={selectedGuide.guideId}
            highlightFaqId={selectedGuide.highlightFaqId}
            onOpenSection={onOpenSection}
          />
        </ScrollArea>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5" data-aiberto-lexicon>
      <div className="relative shrink-0">
        <label className="sr-only" htmlFor="aiberto-lexicon-search">
          {t('aiberto.lexicon.searchLabel')}
        </label>
        <MagnifyingGlass
          size={16}
          weight="regular"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id="aiberto-lexicon-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('aiberto.lexicon.searchPlaceholder')}
          className="h-11 pl-9"
          autoComplete="off"
          data-aiberto-lexicon-search
        />
      </div>

      {!trimmed ? (
        <div
          className="flex shrink-0 flex-wrap gap-1.5"
          role="group"
          aria-label={t('aiberto.lexicon.categoriesAria')}
        >
          <button
            type="button"
            onClick={() => setCategory('all')}
            aria-pressed={category === 'all'}
            className={`min-h-11 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              category === 'all'
                ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                : 'border-border bg-card text-foreground hover:border-accent hover:text-amber-800 dark:hover:text-accent'
            }`}
          >
            {t('aiberto.lexicon.allCategories', { count: allCount })}
          </button>
          {VISUAL_RULE_CATEGORY_META.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              aria-pressed={category === cat.id}
              data-aiberto-lexicon-category={cat.id}
              className={`min-h-11 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                category === cat.id
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-amber-800 dark:hover:text-accent'
              }`}
            >
              {cat.label[locale]}
            </button>
          ))}
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1 rounded-lg border border-border">
        <ul className="space-y-1.5 p-2" data-aiberto-lexicon-list>
          {trimmed ? (
            searchHits.length > 0 ? (
              searchHits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (hit.guideId) {
                        setSelectedGuide({
                          guideId: hit.guideId,
                          ...(hit.faqId ? { highlightFaqId: hit.faqId } : {}),
                        });
                      } else if (hit.sectionId) {
                        onOpenSection(hit.sectionId);
                      }
                    }}
                    className="flex min-h-11 w-full flex-col items-start gap-1 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-bold text-foreground">
                        {hit.title}
                      </span>
                      <Badge variant="outline" className="shrink-0 text-[11px]">
                        {hit.sourceKind === 'visual-guide'
                          ? t('aiberto.lexicon.kindGuide')
                          : hit.sourceKind === 'faq'
                            ? t('aiberto.lexicon.kindFaq')
                            : hit.sourceKind === 'ability'
                              ? t('aiberto.lexicon.kindAbility')
                              : hit.sourceKind === 'species-trait'
                                ? t('aiberto.lexicon.kindTrait')
                                : hit.sourceKind === 'item'
                                  ? t('aiberto.lexicon.kindItem')
                                  : t('aiberto.lexicon.kindRule')}
                      </Badge>
                    </div>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{hit.snippet}</p>
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-4 text-xs text-muted-foreground">
                {t('aiberto.lexicon.noHits')}
              </li>
            )
          ) : (
            guides.map((guide) => (
              <li key={guide.id}>
                <button
                  type="button"
                  onClick={() => setSelectedGuide({ guideId: guide.id })}
                  data-aiberto-lexicon-card={guide.id}
                  className="flex min-h-11 w-full flex-col items-start gap-1 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-foreground">
                      <BookOpenText size={14} weight="regular" className="shrink-0 text-primary" aria-hidden />
                      <span className="truncate">{guide.title[locale]}</span>
                    </span>
                    <Badge variant="outline" className="shrink-0 text-[11px]">
                      {t('aiberto.lexicon.faqBadge', { count: guide.faqs.length })}
                    </Badge>
                  </div>
                  <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                    {guide.plainSummary[locale]}
                  </p>
                </button>
              </li>
            ))
          )}
        </ul>
      </ScrollArea>
    </div>
  );
}
