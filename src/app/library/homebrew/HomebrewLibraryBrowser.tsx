/**
 * HomebrewLibraryBrowser — `/library/homebrew` overview with visual cards & Radix catalog filters (HB-03).
 * Location: src/app/library/homebrew/HomebrewLibraryBrowser.tsx
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CircleNotch,
  Crown,
  Flask,
  LockSimple,
  MagnifyingGlass,
  Plus,
  Sparkle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  SAGATREE_CORE_CATALOG_V01,
  buildGeisterjaegerEntries,
  cloneCatalogEntryToPack,
  type HomebrewEntry,
  type HomebrewPackRecord,
  type HomebrewSupportTier,
} from '../../../domains/homebrew';
import { homebrewService } from '../../../infrastructure/homebrew';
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
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Textarea } from '../../../shared/ui/textarea';
import { HomebrewCatalogCard, HomebrewPackCard } from './HomebrewBrowserCards';
import { HomebrewCatalogDetailDialog } from './HomebrewCatalogDetailDialog';
import { StarterPackPicker } from './HomebrewVisualPickers';
import { createEntryId, getRankRoman, supportDotClass } from './homebrewUiHelpers';

export interface HomebrewLibraryBrowserProps {
  readonly enabled: boolean;
  readonly onOpenPack: (packPublicId: string) => void;
}

export function HomebrewLibraryBrowser({ enabled, onOpenPack }: HomebrewLibraryBrowserProps) {
  const { t } = useLocale();
  const [packs, setPacks] = useState<readonly HomebrewPackRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogSupportFilter, setCatalogSupportFilter] = useState<'all' | HomebrewSupportTier>('all');
  const [catalogRankFilter, setCatalogRankFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createStarter, setCreateStarter] = useState<'blank' | 'geisterjaeger'>('blank');
  const [isCreating, setIsCreating] = useState(false);
  const [inspectedCatalogEntry, setInspectedCatalogEntry] = useState<HomebrewEntry | null>(null);

  const loadPacks = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await homebrewService.listPacks();
      setPacks(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('homebrew.status.loadError'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!enabled) return;
    void loadPacks();
  }, [enabled, loadPacks]);

  const query = searchQuery.trim().toLowerCase();

  const filteredPacks = useMemo(() => {
    if (!query) return packs;
    return packs.filter(
      (pack) =>
        pack.name.toLowerCase().includes(query) ||
        pack.description.toLowerCase().includes(query) ||
        pack.publicId.toLowerCase().includes(query),
    );
  }, [packs, query]);

  const filteredCatalog = useMemo(() => {
    const all = SAGATREE_CORE_CATALOG_V01.entries;
    const filtered = all.filter((entry) => {
      if (catalogSupportFilter !== 'all' && entry.support !== catalogSupportFilter) return false;
      if (catalogRankFilter !== 'all' && String(entry.rank) !== catalogRankFilter) return false;
      if (!query) return true;
      return (
        entry.name.toLowerCase().includes(query) ||
        entry.id.toLowerCase().includes(query) ||
        entry.source.toLowerCase().includes(query) ||
        entry.narrativeText.toLowerCase().includes(query) ||
        entry.variants.some((v) => v.name.toLowerCase().includes(query))
      );
    });
    return query || catalogSupportFilter !== 'all' || catalogRankFilter !== 'all'
      ? filtered.slice(0, 36)
      : filtered.slice(0, 18);
  }, [query, catalogSupportFilter, catalogRankFilter]);

  const handleCreatePack = async (starterOverride?: 'blank' | 'geisterjaeger', nameOverride?: string) => {
    const starter = starterOverride ?? createStarter;
    const name = (nameOverride ?? createName).trim() || (starter === 'geisterjaeger' ? 'Geisterjäger' : '');
    if (!name) return;

    setIsCreating(true);
    try {
      const created = await homebrewService.createPack({
        name,
        description:
          starter === 'geisterjaeger'
            ? 'Core-Referenzpaket mit Wolfsbiss, Nachtfährte und Mondamulett.'
            : createDescription.trim(),
        rulesetKey: 'sagatree-core',
        entries: starter === 'geisterjaeger' ? buildGeisterjaegerEntries() : [],
        origin:
          starter === 'geisterjaeger'
            ? {
                kind: 'template_copy',
                sourceId: 's-animal',
                sourceName: 'Tiergeist-Ruf',
                catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
                sourceCommitSha: SAGATREE_CORE_CATALOG_V01.sourceCommitSha,
              }
            : { kind: 'original' },
      });
      setCreateOpen(false);
      setCreateName('');
      setCreateDescription('');
      setPacks((prev) => [created, ...prev]);
      onOpenPack(created.publicId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('homebrew.status.saveError'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyCatalogEntryToNewPack = async (catalogEntry: HomebrewEntry) => {
    setIsCreating(true);
    try {
      const copy = cloneCatalogEntryToPack(catalogEntry, {
        id: createEntryId(catalogEntry.id),
        name: `${catalogEntry.name} (Kopie)`,
        catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
        catalogCommitSha: SAGATREE_CORE_CATALOG_V01.sourceCommitSha,
      });
      const created = await homebrewService.createPack({
        name: `${catalogEntry.name} Paket`,
        description: `Vorlage aus Core-Katalog v0.1 (${catalogEntry.name})`,
        rulesetKey: 'sagatree-core',
        entries: [copy],
        origin: {
          kind: 'template_copy',
          sourceId: catalogEntry.id,
          sourceName: catalogEntry.name,
          catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
          sourceCommitSha: SAGATREE_CORE_CATALOG_V01.sourceCommitSha,
        },
      });
      toast.success(t('homebrew.catalog.copiedToast', { name: catalogEntry.name }));
      onOpenPack(created.publicId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('homebrew.status.saveError'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeletePack = async (pack: HomebrewPackRecord) => {
    if (!confirm(t('homebrew.actions.deleteConfirm', { name: pack.name }))) return;
    try {
      await homebrewService.deletePack(pack.publicId);
      setPacks((prev) => prev.filter((item) => item.id !== pack.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('homebrew.status.saveError'));
    }
  };

  const coverage = SAGATREE_CORE_CATALOG_V01.coverage;

  return (
    <div className="min-w-0 space-y-6" data-homebrew-browser>
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/35 bg-primary/10 text-primary">
            <Flask className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold leading-tight">{t('homebrew.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('homebrew.subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={isCreating}
            data-homebrew-create-geisterjaeger
            onClick={() => void handleCreatePack('geisterjaeger', 'Geisterjäger')}
          >
            <Sparkle className="mr-2 size-4" aria-hidden />
            {t('homebrew.actions.newGeisterjaeger')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            data-homebrew-create-pack
            onClick={() => {
              setCreateStarter('blank');
              setCreateName('');
              setCreateDescription('');
              setCreateOpen(true);
            }}
          >
            <Plus className="mr-2 size-4" aria-hidden />
            {t('homebrew.actions.newPack')}
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_170px]">
        <div className="relative min-w-0">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label={t('homebrew.searchPlaceholder')}
            placeholder={t('homebrew.searchPlaceholder')}
            className="min-h-11 pl-10"
            data-homebrew-search
          />
        </div>

        <Select
          value={catalogSupportFilter}
          onValueChange={(val) => setCatalogSupportFilter(val as 'all' | HomebrewSupportTier)}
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

        <Select value={catalogRankFilter} onValueChange={setCatalogRankFilter}>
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

      {error ? (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void loadPacks()}>
            {t('homebrew.error.retry')}
          </Button>
        </div>
      ) : null}

      <section className="space-y-3">
        <h3 className="text-base font-bold">{t('homebrew.sections.myPacks')}</h3>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <CircleNotch className="size-6 animate-spin text-muted-foreground" aria-hidden />
          </div>
        ) : filteredPacks.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center">
            <p className="text-sm font-medium">{t('homebrew.empty.packs')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('homebrew.empty.packsHint')}</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredPacks.map((pack) => (
              <HomebrewPackCard
                key={pack.id}
                pack={pack}
                onOpen={() => onOpenPack(pack.publicId)}
                onDelete={() => void handleDeletePack(pack)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold">{t('homebrew.sections.coreCatalog')}</h3>
            <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              <LockSimple className="size-3.5" aria-hidden />
              {t('homebrew.catalog.readOnlyBadge')}
            </span>
          </div>
          <span className="font-mono text-xs text-muted-foreground">
            {t('homebrew.catalog.coverageBadge', {
              mechanics: coverage.mechanicsImported,
              variants: coverage.variantsImported,
              paths: coverage.pathsValid,
            })}
          </span>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span>{t('homebrew.catalog.fixedCoreNote', { count: coverage.fixedCoreCount })}</span>
          <span>
            {t('homebrew.catalog.supportSummary', {
              auto: coverage.supportCounts.auto,
              gm: coverage.supportCounts.gmDecision,
              unsupported: coverage.supportCounts.unsupported,
            })}
          </span>
          <span className="font-mono">SHA {coverage.sourceCommitSha.slice(0, 7)}</span>
        </div>
        {filteredCatalog.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('homebrew.empty.noCatalogMatch')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredCatalog.map((entry) => (
              <HomebrewCatalogCard
                key={entry.id}
                entry={entry}
                disabled={isCreating}
                onInspect={() => setInspectedCatalogEntry(entry)}
                onCopy={() => void handleCopyCatalogEntryToNewPack(entry)}
              />
            ))}
          </div>
        )}
      </section>

      <HomebrewCatalogDetailDialog
        entry={inspectedCatalogEntry}
        disabled={isCreating}
        onOpenChange={(open) => {
          if (!open) setInspectedCatalogEntry(null);
        }}
        onCopy={(entry) => void handleCopyCatalogEntryToNewPack(entry)}
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('homebrew.create.title')}</DialogTitle>
            <DialogDescription>{t('homebrew.create.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="hb-create-name">{t('homebrew.create.nameLabel')}</Label>
              <Input
                id="hb-create-name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={t('homebrew.create.namePlaceholder')}
                className="min-h-11"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hb-create-desc">{t('homebrew.create.descLabel')}</Label>
              <Textarea
                id="hb-create-desc"
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder={t('homebrew.create.descPlaceholder')}
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('homebrew.create.starterLabel')}</Label>
              <StarterPackPicker
                value={createStarter}
                ariaLabel={t('homebrew.create.starterLabel')}
                onChange={setCreateStarter}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen(false)}>
              {t('homebrew.actions.cancel')}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={isCreating || !createName.trim()}
              onClick={() => void handleCreatePack()}
            >
              {t('homebrew.actions.create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
