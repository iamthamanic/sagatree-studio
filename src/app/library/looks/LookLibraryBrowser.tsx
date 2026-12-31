/**
 * LookLibraryBrowser — Bibliothek › Mods browser uniting Look profiles and `.stmod` packages (#343 / #1550).
 * Location: src/app/library/looks/LookLibraryBrowser.tsx
 */
import { useMemo, useState } from 'react';
import {
  CircleNotch,
  MagnifyingGlass,
  Plus,
  ShieldCheck,
  UploadSimple,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  MOD_LIBRARY_FILTER_KINDS,
  adaptInstalledModToLibraryMod,
  adaptLookProfileToLibraryMod,
  countModLibraryByKind,
  filterModLibraryItems,
  type InstalledModRecord,
} from '../../../domains/mods';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';
import { EntityBrowser } from '../EntityBrowser';
import { LookLibraryCard } from './LookLibraryCard';
import { ModImportDialog } from './ModImportDialog';
import { ModLibraryCard } from './ModLibraryCard';
import { useLookLibrary } from './useLookLibrary';
import { useModLibrary } from './useModLibrary';

export const LOOK_LIBRARY_VIEW_MODE_STORAGE_KEY = 'sagatree_library_looks_view_mode';

export interface LookLibraryBrowserProps {
  enabled?: boolean;
  canMutate?: boolean;
  onCreateLook: () => void;
  onEditLook: (profileId: string) => void;
}

export function LookLibraryBrowser({
  enabled = true,
  canMutate = true,
  onCreateLook,
  onEditLook,
}: LookLibraryBrowserProps) {
  const { t } = useLocale();
  const library = useLookLibrary({ enabled, canMutate });
  const mods = useModLibrary({ enabled, canMutate });
  const [importOpen, setImportOpen] = useState(false);
  const [busyModId, setBusyModId] = useState<string | null>(null);

  const allItems = useMemo(() => {
    const installed = mods.installedMods.map(adaptInstalledModToLibraryMod);
    const looks = library.looks.map(adaptLookProfileToLibraryMod);
    return [...installed, ...looks];
  }, [mods.installedMods, library.looks]);

  const counts = useMemo(() => countModLibraryByKind(allItems), [allItems]);

  const filteredItems = useMemo(
    () => filterModLibraryItems(allItems, library.searchQuery, mods.kindFilter),
    [allItems, library.searchQuery, mods.kindFilter],
  );

  const handleDuplicate = async (profileId: string) => {
    const ok = await library.duplicateLook(profileId);
    if (ok) toast.success(t('libraryItems.looks.browser.duplicated'));
    else toast.error(t('libraryItems.common.duplicateFailed'));
  };

  const handleArchive = async (profileId: string) => {
    if (!confirm(t('libraryItems.looks.browser.archiveConfirm'))) return;
    const ok = await library.archiveLook(profileId);
    if (ok) toast.success(t('libraryItems.looks.browser.archived'));
    else toast.error(t('libraryItems.common.archiveFailed'));
  };

  const handleToggleMod = async (modId: string, nextEnabled: boolean) => {
    setBusyModId(modId);
    try {
      const ok = await mods.toggleModEnabled(modId, nextEnabled);
      if (ok) {
        toast.success(
          nextEnabled
            ? t('libraryItems.mods.card.toggledOn')
            : t('libraryItems.mods.card.toggledOff'),
        );
      } else {
        toast.error(t('libraryItems.mods.card.toggleFailed'));
      }
    } finally {
      setBusyModId(null);
    }
  };

  const handleRemoveMod = async (mod: InstalledModRecord) => {
    if (!confirm(t('libraryItems.mods.card.removeConfirm', { name: mod.name }))) return;
    setBusyModId(mod.id);
    try {
      const ok = await mods.removeMod(mod.id);
      if (ok) toast.success(t('libraryItems.mods.card.removed'));
      else toast.error(t('libraryItems.mods.card.removeFailed'));
    } finally {
      setBusyModId(null);
    }
  };

  const isLoading = library.isLoading && mods.isLoading;
  const combinedError = library.error || mods.error;
  const hasAny = allItems.length > 0;
  const showResults = !isLoading && filteredItems.length > 0;
  const filteredItemByKey = new Map(filteredItems.map((entry) => [entry.key, entry]));
  const countLabel =
    filteredItems.length === 1
      ? t('libraryItems.mods.browser.countOne', { count: filteredItems.length })
      : t('libraryItems.mods.browser.countMany', { count: filteredItems.length });

  return (
    <div className="space-y-4" data-look-library-browser data-mod-library-browser>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            placeholder={t('libraryItems.mods.browser.searchPlaceholder')}
            value={library.searchQuery}
            onChange={(event) => library.setSearchQuery(event.target.value)}
            className="h-11 min-h-11 pl-10"
            aria-label={t('libraryItems.mods.browser.searchAria')}
            data-look-library-search
            data-mod-library-search
          />
        </div>
        {canMutate ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="h-11 min-h-11 gap-2"
              onClick={() => setImportOpen(true)}
              data-mod-import-open
            >
              <UploadSimple className="size-4" aria-hidden="true" />
              {t('libraryItems.mods.browser.importButton')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11 gap-2 shadow-none hover:border-[#C48828] dark:hover:border-[#DBA038]"
              onClick={onCreateLook}
              data-look-create
            >
              <Plus className="size-4" aria-hidden="true" />
              {t('libraryItems.looks.browser.createButton')}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t('libraryItems.mods.browser.filterAria')}
          data-mod-filter-pills
        >
          {MOD_LIBRARY_FILTER_KINDS.map((kind) => {
            const active = mods.kindFilter === kind;
            return (
              <Button
                key={kind}
                type="button"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                className={cn(
                  'h-11 min-h-11 gap-1.5 px-3 shadow-none',
                  active
                    ? 'border-primary'
                    : 'bg-card hover:border-[#C48828] dark:hover:border-[#DBA038]',
                )}
                onClick={() => mods.setKindFilter(kind)}
                data-mod-filter-pill={kind}
              >
                <span>{t(`libraryItems.mods.filters.${kind}`)}</span>
                <span className="font-mono text-xs opacity-80">{counts[kind]}</span>
              </Button>
            );
          })}
        </div>

        <div
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
          data-mod-extension-notice
        >
          <ShieldCheck className="size-4 shrink-0 text-primary dark:text-[var(--chart-3)]" aria-hidden="true" />
          <span>{t('libraryItems.mods.browser.extensionNotice')}</span>
        </div>
      </div>

      {combinedError ? (
        <div className="rounded-lg border border-destructive bg-destructive/10 p-3" role="alert">
          <p className="text-sm text-destructive">{combinedError}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 h-11 min-h-11 shadow-none"
            onClick={() => {
              library.refresh();
              mods.refresh();
            }}
          >
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex items-center justify-center py-12" data-look-library-loading>
          <CircleNotch
            className="size-8 animate-spin text-muted-foreground"
            aria-label={t('libraryItems.common.loadingShort')}
          />
        </div>
      ) : null}

      {!isLoading && !combinedError && !hasAny ? (
        <div
          className="rounded-lg border border-dashed border-border p-8 text-center"
          data-look-library-empty
          data-mod-library-empty
        >
          <p className="text-muted-foreground">{t('libraryItems.mods.browser.emptyNone')}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('libraryItems.mods.browser.emptyHint')}
          </p>
          {canMutate ? (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                className="h-11 min-h-11 gap-2"
                onClick={() => setImportOpen(true)}
              >
                <UploadSimple className="size-4" aria-hidden="true" />
                {t('libraryItems.mods.browser.importButton')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 min-h-11 gap-2 shadow-none"
                onClick={onCreateLook}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t('libraryItems.looks.browser.emptyCta')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!isLoading && hasAny && filteredItems.length === 0 ? (
        <div
          className="rounded-lg border border-border p-6 text-center"
          data-look-library-filtered-empty
        >
          <p className="text-muted-foreground">{t('libraryItems.mods.browser.emptySearch')}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-11 min-h-11 shadow-none"
            onClick={() => {
              library.setSearchQuery('');
              library.resetFilters();
              mods.setKindFilter('all');
            }}
          >
            {t('libraryItems.common.resetFilters')}
          </Button>
        </div>
      ) : null}

      {showResults ? (
        <div data-look-library-success data-mod-library-success>
          <EntityBrowser
            storageKey={LOOK_LIBRARY_VIEW_MODE_STORAGE_KEY}
            items={filteredItems}
            getId={(item) => item.key}
            onOpenItem={(staleItem) => {
              const item = filteredItemByKey.get(staleItem.key) ?? staleItem;
              if (item.lookRecord) onEditLook(item.lookRecord.profile.id);
            }}
            toolbarLeft={countLabel}
            renderItem={(staleItem) => {
              const item = filteredItemByKey.get(staleItem.key) ?? staleItem;
              return item.installedMod ? (
                <ModLibraryCard
                  mod={item.installedMod}
                  canMutate={canMutate}
                  busy={busyModId === item.installedMod.id}
                  onToggleEnabled={(modId, next) => void handleToggleMod(modId, next)}
                  onRemove={(mod) => void handleRemoveMod(mod)}
                />
              ) : item.lookRecord ? (
                <LookLibraryCard
                  look={item.lookRecord}
                  canMutate={canMutate}
                  onEdit={onEditLook}
                  onDuplicate={handleDuplicate}
                  onArchive={handleArchive}
                />
              ) : null;
            }}
          />
        </div>
      ) : null}

      <ModImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onValidate={mods.validateFile}
        onImport={mods.importFile}
        onImported={(saved) =>
          toast.success(t('libraryItems.mods.import.imported', { name: saved.name }))
        }
      />
    </div>
  );
}
