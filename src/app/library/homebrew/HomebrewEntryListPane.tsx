/**
 * HomebrewEntryListPane — Left pane: Radix filters, visual entry rows & Core template modal (HB-03).
 * Location: src/app/library/homebrew/HomebrewEntryListPane.tsx
 */
import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crown,
  Funnel,
  GraduationCap,
  MagnifyingGlass,
  Plus,
  Sparkle,
  Trash,
  TreasureChest,
} from '@phosphor-icons/react';
import {
  SAGATREE_CORE_CATALOG_V01,
  type HomebrewEntry,
  type HomebrewEntryKind,
  type HomebrewSupportTier,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  HomebrewActionChip,
  HomebrewEntryIconSlot,
  HomebrewOriginChip,
  HomebrewSupportChip,
} from './HomebrewVisualWidgets';
import {
  createBlankEntry,
  getEntryEffectPreviewText,
  getRankRoman,
  normalizeHomebrewSourceKey,
  supportDotClass,
} from './homebrewUiHelpers';

export interface HomebrewEntryListPaneProps {
  readonly entries: readonly HomebrewEntry[];
  readonly selectedEntryId: string | null;
  readonly stickyDesktop?: boolean;
  readonly onSelectEntry: (entryId: string) => void;
  readonly onAddEntry: (entry: HomebrewEntry) => void;
  readonly onCopyTemplate: (catalogEntry: HomebrewEntry) => void;
  readonly onRemoveEntry: (entryId: string) => void;
  readonly onReorderEntry: (entryId: string, direction: 'up' | 'down') => void;
}

export function HomebrewEntryListPane({
  entries,
  selectedEntryId,
  stickyDesktop = false,
  onSelectEntry,
  onAddEntry,
  onCopyTemplate,
  onRemoveEntry,
  onReorderEntry,
}: HomebrewEntryListPaneProps) {
  const { t } = useLocale();
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | HomebrewEntryKind>('all');
  const [supportFilter, setSupportFilter] = useState<'all' | HomebrewSupportTier>('all');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (kindFilter !== 'all' && entry.kind !== kindFilter) return false;
      if (supportFilter !== 'all' && entry.support !== supportFilter) return false;
      if (rankFilter !== 'all' && String(entry.rank) !== rankFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q)
      );
    });
  }, [entries, search, kindFilter, supportFilter, rankFilter]);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    const list = SAGATREE_CORE_CATALOG_V01.entries;
    if (!q) return list.slice(0, 40);
    return list.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.variants.some((variant) => variant.name.toLowerCase().includes(q)),
    );
  }, [templateSearch]);

  return (
    <aside
      data-homebrew-entry-list-pane
      className={`flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 ${
        stickyDesktop ? 'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto' : ''
      }`}
    >
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11 flex-1"
          data-homebrew-open-template-modal
          onClick={() => setTemplateOpen(true)}
        >
          <Copy className="mr-1.5 size-4" aria-hidden />
          {t('homebrew.actions.copyTemplate')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-homebrew-add-entry
          onClick={() => onAddEntry(createBlankEntry('ability'))}
        >
          <Plus className="mr-1 size-4" aria-hidden />
          {t('homebrew.actions.newEntry')}
        </Button>
      </div>

      <div className="relative">
        <MagnifyingGlass
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('homebrew.filter.searchEntries')}
          placeholder={t('homebrew.filter.searchEntries')}
          className="min-h-11 pl-9"
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
        <Select
          value={kindFilter}
          onValueChange={(val) => setKindFilter(val as 'all' | HomebrewEntryKind)}
        >
          <SelectTrigger
            aria-label={t('homebrew.editor.kindLabel')}
            data-homebrew-filter-kind
            className="min-h-11 bg-input text-xs"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <Funnel className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              <Funnel className="size-3.5" aria-hidden />
              <SelectItemText>{t('homebrew.filter.allKinds')}</SelectItemText>
            </SelectItem>
            <SelectItem value="ability">
              <Sparkle className="size-3.5 text-primary" aria-hidden />
              <SelectItemText>{t('homebrew.kind.ability')}</SelectItemText>
            </SelectItem>
            <SelectItem value="specialization">
              <GraduationCap className="size-3.5 text-accent" aria-hidden />
              <SelectItemText>{t('homebrew.kind.specialization')}</SelectItemText>
            </SelectItem>
            <SelectItem value="item_rule">
              <TreasureChest className="size-3.5 text-primary" aria-hidden />
              <SelectItemText>{t('homebrew.kind.item_rule')}</SelectItemText>
            </SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={supportFilter}
          onValueChange={(val) => setSupportFilter(val as 'all' | HomebrewSupportTier)}
        >
          <SelectTrigger
            aria-label={t('homebrew.filter.allSupport')}
            data-homebrew-filter-support
            className="min-h-11 bg-input text-xs"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <span
                className={`size-2 shrink-0 rounded-full ${
                  supportFilter === 'all' ? 'bg-muted-foreground' : supportDotClass(supportFilter)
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

        <Select value={rankFilter} onValueChange={setRankFilter}>
          <SelectTrigger
            aria-label={t('homebrew.editor.rankLabel')}
            data-homebrew-filter-rank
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

      <div className="space-y-2">
        {filteredEntries.length === 0 ? (
          <p className="rounded border border-border bg-muted/40 p-3 text-center text-xs text-muted-foreground">
            {t('homebrew.empty.entries')}
          </p>
        ) : (
          filteredEntries.map((entry, idx) => {
            const selected = entry.id === selectedEntryId;
            return (
              <div
                key={entry.id}
                data-homebrew-entry-row={entry.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  selected
                    ? 'border-primary bg-primary/15'
                    : 'border-border bg-secondary/40 hover:border-accent hover:bg-accent/10'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectEntry(entry.id)}
                  className="group flex min-h-11 w-full items-start gap-2.5 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <HomebrewEntryIconSlot entry={entry} size="sm" selected={selected} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold leading-tight">{entry.name}</span>
                      <span className="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        R{getRankRoman(entry.rank)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <HomebrewActionChip actionType={entry.cost.actionType} />
                      <HomebrewSupportChip support={entry.support} compact />
                      <HomebrewOriginChip entry={entry} />
                    </div>
                  </div>
                </button>
                <div className="mt-1.5 flex items-center justify-between border-t border-border/60 pt-1">
                  <span
                    className="truncate text-[11px] text-muted-foreground"
                    title={entry.id}
                  >
                    {t(`homebrew.source.${normalizeHomebrewSourceKey(entry.source)}`)} ·{' '}
                    {t('homebrew.rankMinLevelShort', { level: entry.minimumLevel })}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11"
                      disabled={idx === 0}
                      aria-label={t('homebrew.actions.moveUp')}
                      onClick={() => onReorderEntry(entry.id, 'up')}
                    >
                      <ArrowUp className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11"
                      disabled={idx === filteredEntries.length - 1}
                      aria-label={t('homebrew.actions.moveDown')}
                      onClick={() => onReorderEntry(entry.id, 'down')}
                    >
                      <ArrowDown className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11 text-destructive hover:text-destructive"
                      aria-label={t('homebrew.actions.removeEntry')}
                      onClick={() => onRemoveEntry(entry.id)}
                    >
                      <Trash className="size-3.5" aria-hidden />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('homebrew.templateModal.title')}</DialogTitle>
            <DialogDescription>{t('homebrew.templateModal.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              aria-label={t('homebrew.templateModal.searchPlaceholder')}
              placeholder={t('homebrew.templateModal.searchPlaceholder')}
              className="min-h-11"
              data-homebrew-template-search
            />
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {filteredTemplates.map((item) => (
                <div
                  key={item.id}
                  data-homebrew-template-row={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <HomebrewEntryIconSlot entry={item} size="sm" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold">{item.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {t('homebrew.catalog.metaLine', {
                            source: t(`homebrew.source.${normalizeHomebrewSourceKey(item.source)}`),
                            roman: getRankRoman(item.rank),
                            level: item.minimumLevel,
                          })}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <HomebrewActionChip actionType={item.cost.actionType} />
                        <HomebrewSupportChip support={item.support} compact />
                        <HomebrewOriginChip entry={item} />
                      </div>
                      {getEntryEffectPreviewText(item) ? (
                        <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                          {getEntryEffectPreviewText(item)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    className="min-h-11 shrink-0"
                    data-homebrew-copy-template={item.id}
                    onClick={() => {
                      onCopyTemplate(item);
                      setTemplateOpen(false);
                    }}
                  >
                    <Copy className="mr-1.5 size-4" aria-hidden />
                    {t('homebrew.templateModal.copyCta')}
                  </Button>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setTemplateOpen(false)}
            >
              {t('homebrew.templateModal.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
