/**
 * HomebrewLibraryBrowser — `/library/homebrew` overview screen (HB-03).
 * Location: src/app/library/homebrew/HomebrewLibraryBrowser.tsx
 *
 * Shows private packs, pack creation (blank or Geisterjäger starter), and searchable
 * read-only Core v0.1 catalog with coverage report.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CircleNotch,
  Copy,
  Flask,
  LockSimple,
  MagnifyingGlass,
  Plus,
  Sparkle,
  Trash,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  SAGATREE_CORE_CATALOG_V01,
  buildGeisterjaegerEntries,
  cloneCatalogEntryToPack,
  type HomebrewEntry,
  type HomebrewPackRecord,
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
import { Textarea } from '../../../shared/ui/textarea';
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';
import { createEntryId, resolveHomebrewAbilityIconId, supportBadgeClasses } from './homebrewUiHelpers';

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
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createStarter, setCreateStarter] = useState<'blank' | 'geisterjaeger'>('blank');
  const [isCreating, setIsCreating] = useState(false);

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
    if (!query) return all.slice(0, 18);
    return all
      .filter(
        (entry) =>
          entry.name.toLowerCase().includes(query) ||
          entry.id.toLowerCase().includes(query) ||
          entry.source.toLowerCase().includes(query) ||
          entry.variants.some((v) => v.name.toLowerCase().includes(query)),
      )
      .slice(0, 36);
  }, [query]);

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
        description: `Vorlage aus Core-Katalog v0.1 (${catalogEntry.id})`,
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
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Flask className="size-5 text-primary" aria-hidden />
            <h2 className="text-lg font-bold">{t('homebrew.title')}</h2>
          </div>
          <p className="text-sm text-muted-foreground">{t('homebrew.subtitle')}</p>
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
              <div
                key={pack.id}
                data-homebrew-pack-card={pack.publicId}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-accent"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="truncate font-bold">{pack.name}</h4>
                    <span className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                      {pack.publicId}
                    </span>
                  </div>
                  {pack.description ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">{pack.description}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded border border-border bg-secondary px-2 py-0.5 font-mono">
                      {pack.rulesetKey}
                    </span>
                    <span className="rounded border border-border bg-secondary px-2 py-0.5">
                      {t('homebrew.status.draft', { version: pack.draftVersion })}
                    </span>
                    {pack.latestReleaseVersion !== null ? (
                      <span className="rounded border border-primary/40 bg-primary/15 px-2 py-0.5 text-primary">
                        {t('homebrew.status.released', { version: pack.latestReleaseVersion })}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    className="min-h-11 flex-1"
                    data-homebrew-open-pack={pack.publicId}
                    onClick={() => onOpenPack(pack.publicId)}
                  >
                    {t('homebrew.actions.openEditor')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="min-h-11 min-w-11"
                    aria-label={t('homebrew.actions.deletePack')}
                    onClick={() => void handleDeletePack(pack)}
                  >
                    <Trash className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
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
              <div
                key={entry.id}
                className="flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-border bg-card p-3 transition-colors hover:border-accent"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <AbilityEmblem
                    abilityId={resolveHomebrewAbilityIconId(entry)}
                    source={entry.source}
                    sourceType={entry.sourceType}
                    rank={entry.rank}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <span className="truncate font-semibold">{entry.name}</span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${supportBadgeClasses(entry.support)}`}
                      >
                        {t(`homebrew.support.${entry.support}`)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                      <span className="font-mono">{entry.id}</span>
                      <span>·</span>
                      <span>{entry.source}</span>
                      <span>·</span>
                      <span>{t('homebrew.filter.rankLabel', { rank: entry.rank })}</span>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  disabled={isCreating}
                  onClick={() => void handleCopyCatalogEntryToNewPack(entry)}
                >
                  <Copy className="mr-2 size-4" aria-hidden />
                  {t('homebrew.actions.copyTemplate')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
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
              <Label htmlFor="hb-create-starter">{t('homebrew.create.starterLabel')}</Label>
              <select
                id="hb-create-starter"
                value={createStarter}
                onChange={(e) => setCreateStarter(e.target.value === 'geisterjaeger' ? 'geisterjaeger' : 'blank')}
                className="min-h-11 w-full rounded-md border border-border bg-input px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="blank">{t('homebrew.create.starterBlank')}</option>
                <option value="geisterjaeger">{t('homebrew.create.starterGeisterjaeger')}</option>
              </select>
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
