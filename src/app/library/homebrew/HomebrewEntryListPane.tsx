/**
 * HomebrewEntryListPane — Left pane: searchable/filterable pack entries + Core template copy modal (HB-03).
 * Location: src/app/library/homebrew/HomebrewEntryListPane.tsx
 */
import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  LockSimple,
  MagnifyingGlass,
  Plus,
  Trash,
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
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';
import { createBlankEntry, resolveHomebrewAbilityIconId, supportBadgeClasses } from './homebrewUiHelpers';

export interface HomebrewEntryListPaneProps {
  readonly entries: readonly HomebrewEntry[];
  readonly selectedEntryId: string | null;
  readonly onSelectEntry: (entryId: string) => void;
  readonly onAddEntry: (entry: HomebrewEntry) => void;
  readonly onCopyTemplate: (catalogEntry: HomebrewEntry) => void;
  readonly onRemoveEntry: (entryId: string) => void;
  readonly onReorderEntry: (entryId: string, direction: 'up' | 'down') => void;
}

export function HomebrewEntryListPane({
  entries,
  selectedEntryId,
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
    <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3">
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
          placeholder={t('homebrew.filter.searchEntries')}
          className="min-h-11 pl-9"
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        <select
          aria-label={t('homebrew.editor.kindLabel')}
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as 'all' | HomebrewEntryKind)}
          className="min-h-11 rounded-md border border-border bg-input px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">{t('homebrew.filter.allKinds')}</option>
          <option value="ability">{t('homebrew.kind.ability')}</option>
          <option value="specialization">{t('homebrew.kind.specialization')}</option>
          <option value="item_rule">{t('homebrew.kind.item_rule')}</option>
        </select>

        <select
          aria-label={t('homebrew.filter.allSupport')}
          value={supportFilter}
          onChange={(e) => setSupportFilter(e.target.value as 'all' | HomebrewSupportTier)}
          className="min-h-11 rounded-md border border-border bg-input px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">{t('homebrew.filter.allSupport')}</option>
          <option value="auto">{t('homebrew.support.auto')}</option>
          <option value="gm_decision">{t('homebrew.support.gm_decision')}</option>
          <option value="unsupported">{t('homebrew.support.unsupported')}</option>
        </select>

        <select
          aria-label={t('homebrew.editor.rankLabel')}
          value={rankFilter}
          onChange={(e) => setRankFilter(e.target.value)}
          className="min-h-11 rounded-md border border-border bg-input px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">{t('homebrew.filter.allRanks')}</option>
          {[1, 2, 3, 4, 5].map((rank) => (
            <option key={rank} value={String(rank)}>
              {t('homebrew.filter.rankLabel', { rank })}
            </option>
          ))}
        </select>
      </div>

      <div className="max-h-[34rem] space-y-2 overflow-y-auto pr-0.5">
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
                className={`rounded-md border p-2 transition-colors ${
                  selected
                    ? 'border-primary bg-primary/15'
                    : 'border-border bg-secondary/40 hover:border-accent'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectEntry(entry.id)}
                  className="group flex min-h-11 w-full items-start gap-2.5 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <AbilityEmblem
                    abilityId={resolveHomebrewAbilityIconId(entry)}
                    source={entry.source}
                    sourceType={entry.sourceType}
                    rank={entry.rank}
                    selected={selected}
                    size="sm"
                  />
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{entry.name}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        R{entry.rank}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded border border-border bg-card px-1.5 py-0.5 text-muted-foreground">
                        {t(`homebrew.kind.${entry.kind}`)}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 ${supportBadgeClasses(entry.support)}`}
                      >
                        {t(`homebrew.support.${entry.support}`)}
                      </span>
                      {entry.readOnlyBuiltin ? (
                        <LockSimple className="size-3.5 text-muted-foreground" aria-hidden />
                      ) : null}
                    </div>
                  </div>
                </button>
                <div className="mt-1.5 flex items-center justify-between border-t border-border/60 pt-1.5">
                  <span className="truncate font-mono text-[10px] text-muted-foreground">
                    {entry.id}
                  </span>
                  <div className="flex items-center gap-1">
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
              placeholder={t('homebrew.templateModal.searchPlaceholder')}
              className="min-h-11"
              data-homebrew-template-search
            />
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {filteredTemplates.map((item) => (
                <div
                  key={item.id}
                  data-homebrew-template-row={item.id}
                  className="group flex flex-col gap-2 rounded-md border border-border bg-secondary/40 p-3 transition-colors hover:border-accent sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <AbilityEmblem
                      abilityId={resolveHomebrewAbilityIconId(item)}
                      source={item.source}
                      sourceType={item.sourceType}
                      rank={item.rank}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{item.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">{item.id}</span>
                        <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          <LockSimple className="size-3" aria-hidden />
                          {t('homebrew.catalog.readOnlyBadge')}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {item.source} · {t('homebrew.filter.rankLabel', { rank: item.rank })} ·{' '}
                        {t(`homebrew.support.${item.support}`)}
                      </p>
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
