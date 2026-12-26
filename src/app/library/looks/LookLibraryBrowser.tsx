/**
 * LookLibraryBrowser — Bibliothek › Looks tab (#343).
 * Uses EntityBrowser for Liste / Grid / Karussell like other Library tabs.
 * Location: src/app/library/looks/LookLibraryBrowser.tsx
 */
import {
  CircleNotch,
  Plus,
  MagnifyingGlass
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { EntityBrowser } from '../EntityBrowser';
import { LookLibraryCard } from './LookLibraryCard';
import { useLookLibrary } from './useLookLibrary';
import { toast } from 'sonner';
import { useLocale } from '../../../lib/i18n';

const LOOK_LIBRARY_VIEW_MODE_STORAGE_KEY = 'sagatree_library_looks_view_mode';

export interface LookLibraryBrowserProps {
  enabled?: boolean;
  /** When false, hide create/edit/duplicate/archive. */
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

  const showResults =
    !library.isLoading && !library.error && library.filteredLooks.length > 0;

  return (
    <div className="space-y-4" data-look-library-browser>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            placeholder={t('libraryItems.looks.browser.searchPlaceholder')}
            value={library.searchQuery}
            onChange={(event) => library.setSearchQuery(event.target.value)}
            className="h-11 min-h-11 pl-10"
            aria-label={t('libraryItems.looks.browser.searchAria')}
            data-look-library-search
          />
        </div>
        {canMutate && !showResults ? (
          <Button type="button" onClick={onCreateLook} data-look-create>
            <Plus className="mr-2 size-4" />
            {t('libraryItems.looks.browser.createButton')}
          </Button>
        ) : null}
      </div>

      {library.error ? (
        <div className="rounded-lg border border-destructive bg-destructive/10 p-3" role="alert">
          <p className="text-sm text-destructive">{library.error}</p>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={library.refresh}>
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : null}

      {library.isLoading ? (
        <div className="flex items-center justify-center py-12" data-look-library-loading>
          <CircleNotch className="size-8 animate-spin text-muted-foreground" aria-label={t('libraryItems.common.loadingShort')} />
        </div>
      ) : null}

      {!library.isLoading && !library.error && library.looks.length === 0 ? (
        <div
          className="rounded-lg border border-dashed border-border p-8 text-center"
          data-look-library-empty
        >
          <p className="text-muted-foreground">{t('libraryItems.looks.browser.emptyNone')}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('libraryItems.looks.browser.emptyHint')}
          </p>
          {canMutate ? (
            <Button type="button" className="mt-4" onClick={onCreateLook}>
              <Plus className="mr-2 size-4" />
              {t('libraryItems.looks.browser.emptyCta')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {!library.isLoading && library.looks.length > 0 && library.filteredLooks.length === 0 ? (
        <div className="rounded-lg border border-border p-6 text-center" data-look-library-filtered-empty>
          <p className="text-muted-foreground">{t('libraryItems.looks.browser.emptySearch')}</p>
          <Button type="button" size="sm" variant="outline" className="mt-3" onClick={library.resetFilters}>
            {t('libraryItems.common.resetFilters')}
          </Button>
        </div>
      ) : null}

      {showResults ? (
        <div data-look-library-success>
          <EntityBrowser
            storageKey={LOOK_LIBRARY_VIEW_MODE_STORAGE_KEY}
            items={library.filteredLooks.map((look) => ({
              ...look,
              id: look.profile.id,
            }))}
            getId={(look) => look.profile.id}
            onOpenItem={(look) => onEditLook(look.profile.id)}
            toolbarLeft={
              library.filteredLooks.length === 1
                ? t('libraryItems.looks.browser.countOne', { count: library.filteredLooks.length })
                : t('libraryItems.looks.browser.countMany', { count: library.filteredLooks.length })
            }
            toolbarRight={
              canMutate ? (
                <Button type="button" size="sm" className="h-8" onClick={onCreateLook} data-look-create>
                  <Plus className="mr-1 size-3.5" />
                  {t('library.actions.newShort')}
                </Button>
              ) : null
            }
            renderItem={(look) => (
              <LookLibraryCard
                look={look}
                canMutate={canMutate}
                onEdit={onEditLook}
                onDuplicate={handleDuplicate}
                onArchive={handleArchive}
              />
            )}
          />
        </div>
      ) : null}
    </div>
  );
}
