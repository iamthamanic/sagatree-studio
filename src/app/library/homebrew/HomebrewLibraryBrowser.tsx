/**
 * HomebrewLibraryBrowser — `/library/homebrew` overview with default 5-rank Skilltree,
 * card-list view, Radix catalog filters & Geisterjäger deduplication (HB-03).
 * Location: src/app/library/homebrew/HomebrewLibraryBrowser.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleNotch,
  Flask,
  FolderOpen,
  GitBranch,
  LockSimple,
  Plus,
  Sparkle,
  SquaresFour,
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
import { AbilitySkillTree } from './AbilitySkillTree';
import { HomebrewCatalogCard, HomebrewPackCard } from './HomebrewBrowserCards';
import { HomebrewBrowserFilters } from './HomebrewBrowserFilters';
import { HomebrewCatalogDetailDialog } from './HomebrewCatalogDetailDialog';
import { HomebrewCreatePackDialog } from './HomebrewCreatePackDialog';
import {
  buildFixedCoreByArchetype,
  buildHomebrewSkillTreeItems,
  findExistingGeisterjaegerPack,
  fixedCoreToHomebrewEntry,
} from './homebrewCatalogHelpers';
import { createEntryId } from './homebrewUiHelpers';

export interface HomebrewLibraryBrowserProps {
  readonly enabled: boolean;
  readonly onOpenPack: (packPublicId: string) => void;
}

export function HomebrewLibraryBrowser({ enabled, onOpenPack }: HomebrewLibraryBrowserProps) {
  const { t, locale } = useLocale();
  const [packs, setPacks] = useState<readonly HomebrewPackRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogSupportFilter, setCatalogSupportFilter] = useState<'all' | HomebrewSupportTier>('all');
  const [catalogRankFilter, setCatalogRankFilter] = useState<string>('all');
  const [catalogView, setCatalogView] = useState<'skilltree' | 'cards'>('skilltree');
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createStarter, setCreateStarter] = useState<'blank' | 'geisterjaeger'>('blank');
  const [isCreating, setIsCreating] = useState(false);
  const creatingRef = useRef(false);
  const [inspectedCatalogEntry, setInspectedCatalogEntry] = useState<HomebrewEntry | null>(null);

  const existingGeisterjaegerPack = useMemo(() => findExistingGeisterjaegerPack(packs), [packs]);

  const catalogById = useMemo(() => {
    const map = new Map<string, HomebrewEntry>();
    for (const entry of SAGATREE_CORE_CATALOG_V01.entries) {
      map.set(entry.id, entry);
    }
    return map;
  }, []);

  const matchingCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SAGATREE_CORE_CATALOG_V01.entries.filter((entry) => {
      if (catalogSupportFilter !== 'all' && entry.support !== catalogSupportFilter) return false;
      if (catalogRankFilter !== 'all' && String(entry.rank) !== catalogRankFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.narrativeText.toLowerCase().includes(q) ||
        entry.variants.some((v) => v.name.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, catalogSupportFilter, catalogRankFilter]);

  const skillTreeItems = useMemo(
    () => buildHomebrewSkillTreeItems(matchingCatalog, locale, t),
    [matchingCatalog, locale, t],
  );

  const fixedCoreByArchetype = useMemo(() => buildFixedCoreByArchetype(), []);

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
    return query || catalogSupportFilter !== 'all' || catalogRankFilter !== 'all'
      ? matchingCatalog.slice(0, 36)
      : matchingCatalog.slice(0, 18);
  }, [matchingCatalog, query, catalogSupportFilter, catalogRankFilter]);

  const handleCreatePack = async (starterOverride?: 'blank' | 'geisterjaeger', nameOverride?: string) => {
    if (creatingRef.current) return;
    const starter = starterOverride ?? createStarter;
    const name = (nameOverride ?? createName).trim() || (starter === 'geisterjaeger' ? 'Geisterjäger' : '');
    if (!name) return;

    const isDefaultGeisterjaegerName =
      name.toLowerCase() === 'geisterjäger' || name.toLowerCase() === 'spirit hunter';
    if (starter === 'geisterjaeger' && existingGeisterjaegerPack && isDefaultGeisterjaegerName) {
      toast.info(t('homebrew.geisterjaeger.alreadyExistsToast'));
      setCreateOpen(false);
      onOpenPack(existingGeisterjaegerPack.publicId);
      return;
    }

    creatingRef.current = true;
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
      creatingRef.current = false;
      setIsCreating(false);
    }
  };

  const handleCopyCatalogEntryToNewPack = async (catalogEntry: HomebrewEntry) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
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
      creatingRef.current = false;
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
            className="min-h-11 hover:text-[#7F5109] dark:hover:text-accent"
            disabled={isCreating}
            data-homebrew-create-geisterjaeger
            onClick={() => {
              if (existingGeisterjaegerPack) {
                toast.info(t('homebrew.geisterjaeger.alreadyExistsToast'));
                onOpenPack(existingGeisterjaegerPack.publicId);
                return;
              }
              void handleCreatePack('geisterjaeger', 'Geisterjäger');
            }}
          >
            {existingGeisterjaegerPack ? (
              <FolderOpen className="mr-2 size-4" aria-hidden />
            ) : (
              <Sparkle className="mr-2 size-4" aria-hidden />
            )}
            {existingGeisterjaegerPack
              ? t('homebrew.actions.openGeisterjaeger')
              : t('homebrew.actions.newGeisterjaeger')}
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

      <HomebrewBrowserFilters
        searchQuery={searchQuery}
        catalogSupportFilter={catalogSupportFilter}
        catalogRankFilter={catalogRankFilter}
        onSearchChange={setSearchQuery}
        onSupportFilterChange={setCatalogSupportFilter}
        onRankFilterChange={setCatalogRankFilter}
      />

      {error ? (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-destructive">{error}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 hover:text-[#7F5109] dark:hover:text-accent"
            onClick={() => void loadPacks()}
          >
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
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold">{t('homebrew.sections.coreCatalog')}</h3>
            <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              <LockSimple className="size-3.5" aria-hidden />
              {t('homebrew.catalog.readOnlyBadge')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={t('homebrew.catalog.viewSwitchAria')}
              className="inline-flex rounded-lg border border-border bg-muted p-0.5"
            >
              <button
                type="button"
                aria-pressed={catalogView === 'skilltree'}
                data-homebrew-catalog-view="skilltree"
                onClick={() => setCatalogView('skilltree')}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  catalogView === 'skilltree'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                }`}
              >
                <GitBranch className="size-4" aria-hidden />
                {t('homebrew.catalog.viewSkilltree')}
              </button>
              <button
                type="button"
                aria-pressed={catalogView === 'cards'}
                data-homebrew-catalog-view="cards"
                onClick={() => setCatalogView('cards')}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  catalogView === 'cards'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                }`}
              >
                <SquaresFour className="size-4" aria-hidden />
                {t('homebrew.catalog.viewCards')}
              </button>
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              {t('homebrew.catalog.coverageBadge', {
                mechanics: coverage.mechanicsImported,
                variants: coverage.variantsImported,
                paths: coverage.pathsValid,
              })}
            </span>
          </div>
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
        {catalogView === 'skilltree' ? (
          skillTreeItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('homebrew.empty.noCatalogMatch')}</p>
          ) : (
            <AbilitySkillTree
              items={skillTreeItems}
              fixedCoreByArchetype={fixedCoreByArchetype}
              searchQuery={searchQuery}
              onSelectAbility={(node) => {
                const found = catalogById.get(node.id);
                if (found) setInspectedCatalogEntry(found);
              }}
              onSelectFixedCore={(core) => {
                setInspectedCatalogEntry(
                  fixedCoreToHomebrewEntry({
                    id: core.id,
                    source: core.source,
                    name: core.name,
                    effect: core.effect,
                    rank: 1,
                  }),
                );
              }}
            />
          )
        ) : filteredCatalog.length === 0 ? (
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
        onCopy={
          inspectedCatalogEntry && !inspectedCatalogEntry.fixedCore
            ? (entry) => void handleCopyCatalogEntryToNewPack(entry)
            : undefined
        }
        footerNote={
          inspectedCatalogEntry?.fixedCore
            ? t('homebrew.catalog.fixedCoreExplain')
            : undefined
        }
      />

      <HomebrewCreatePackDialog
        open={createOpen}
        name={createName}
        description={createDescription}
        starter={createStarter}
        isCreating={isCreating}
        existingGeisterjaegerPack={existingGeisterjaegerPack}
        onOpenChange={setCreateOpen}
        onNameChange={setCreateName}
        onDescriptionChange={setCreateDescription}
        onStarterChange={setCreateStarter}
        onSubmit={() => void handleCreatePack()}
        onOpenExisting={onOpenPack}
      />
    </div>
  );
}
