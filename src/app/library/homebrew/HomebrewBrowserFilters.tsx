/**
 * HomebrewBrowserFilters — Search input + Radix Support & Rank filter bar for Homebrew browser.
 * Location: src/app/library/homebrew/HomebrewBrowserFilters.tsx
 */
import { Crown, MagnifyingGlass } from '@phosphor-icons/react';
import type { HomebrewSupportTier } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { getRankRoman, supportDotClass } from './homebrewUiHelpers';

export interface HomebrewBrowserFiltersProps {
  readonly searchQuery: string;
  readonly catalogSupportFilter: 'all' | HomebrewSupportTier;
  readonly catalogRankFilter: string;
  readonly onSearchChange: (next: string) => void;
  readonly onSupportFilterChange: (next: 'all' | HomebrewSupportTier) => void;
  readonly onRankFilterChange: (next: string) => void;
}

export function HomebrewBrowserFilters({
  searchQuery,
  catalogSupportFilter,
  catalogRankFilter,
  onSearchChange,
  onSupportFilterChange,
  onRankFilterChange,
}: HomebrewBrowserFiltersProps) {
  const { t } = useLocale();
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_170px]">
      <div className="relative min-w-0">
        <MagnifyingGlass
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={t('homebrew.searchPlaceholder')}
          placeholder={t('homebrew.searchPlaceholder')}
          className="min-h-11 pl-10"
          data-homebrew-search
        />
      </div>

      <Select
        value={catalogSupportFilter}
        onValueChange={(val) => onSupportFilterChange(val as 'all' | HomebrewSupportTier)}
      >
        <SelectTrigger
          aria-label={t('homebrew.filter.allSupport')}
          data-homebrew-catalog-filter-support
          className="min-h-11 bg-input text-xs"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <span
              className={`size-2 shrink-0 rounded-full ${
                catalogSupportFilter === 'all'
                  ? 'bg-muted-foreground'
                  : supportDotClass(catalogSupportFilter)
              }`}
              aria-hidden
            />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            <span className="size-2 rounded-full bg-muted-foreground" aria-hidden />
            <SelectItemText>{t('homebrew.filter.allSupport')}</SelectItemText>
          </SelectItem>
          <SelectItem value="auto">
            <span className="size-2 rounded-full bg-primary" aria-hidden />
            <SelectItemText>{t('homebrew.support.auto')}</SelectItemText>
          </SelectItem>
          <SelectItem value="gm_decision">
            <span className="size-2 rounded-full bg-accent" aria-hidden />
            <SelectItemText>{t('homebrew.support.gm_decision')}</SelectItemText>
          </SelectItem>
          <SelectItem value="unsupported">
            <span className="size-2 rounded-full bg-destructive" aria-hidden />
            <SelectItemText>{t('homebrew.support.unsupported')}</SelectItemText>
          </SelectItem>
        </SelectContent>
      </Select>

      <Select value={catalogRankFilter} onValueChange={onRankFilterChange}>
        <SelectTrigger
          aria-label={t('homebrew.editor.rankLabel')}
          data-homebrew-catalog-filter-rank
          className="min-h-11 bg-input text-xs"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Crown className="size-3.5 shrink-0 text-accent" aria-hidden />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            <Crown className="size-3.5" aria-hidden />
            <SelectItemText>{t('homebrew.filter.allRanks')}</SelectItemText>
          </SelectItem>
          {([1, 2, 3, 4, 5] as const).map((rank) => (
            <SelectItem key={rank} value={String(rank)}>
              <span className="font-mono text-xs font-bold">R{getRankRoman(rank)}</span>
              <SelectItemText>
                {t('homebrew.filter.rankLabel', { rank })} · {t(`homebrew.rankName.${rank}`)}
              </SelectItemText>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
