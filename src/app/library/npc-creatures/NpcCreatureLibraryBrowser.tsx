/**
 * NpcCreatureLibraryBrowser — Library tab NPCs & Kreaturen (#197) + promotion CTAs (#200).
 * Composes search, filters, EntityBrowser cards/list, empty/loading/error,
 * Statblock view, and Template/Compact/Controller actions.
 * Location: src/app/library/npc-creatures/NpcCreatureLibraryBrowser.tsx
 */
import { useCallback, useState } from 'react';
import {
  Copy,
  CopySimple,
  PencilSimple,
  CircleNotch,
  Plus,
  ArrowsClockwise,
  MagnifyingGlass,
  Trash,
  UserPlus,
  Users,
  Sword
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useLocale } from '../../../lib/i18n';
import {
  buildNpcCreatureIconPublicSrc,
  classifyNpcLibraryPromotionAction,
  deriveNpcCreaturePower,
  librarySourceOf,
  planCompactToFullPromotion,
  planTemplateToCharacterPromotion,
  type NpcCreatureCatalogRecord,
  type NpcCreatureDefinition,
} from '../../../domains/npc-creature';
import type { ProjectSummaryVm } from '../../../domains/project/contracts/project.types';
import { getAuthenticatedUserId } from '../../../lib/authenticatedUser';
import {
  archiveNpcCreatureDefinition,
  duplicateNpcCreatureDefinition,
} from '../../../infrastructure/npc-creature/npc-creature-service';
import { setCharacterEditorBootstrap } from '../../character';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { EntityBrowser, type EntityBrowserRenderContext } from '../EntityBrowser';
import { EntityBrowserCard } from '../EntityBrowserCard';
import {
  copyPublicIdMenuLabel,
  EntityBrowserCornerMenuPortal,
  EntityBrowserCornerMenuTrigger,
  type EntityBrowserCornerMenuItem,
} from '../EntityBrowserCornerMenu';
import { copyLibraryField } from '../copyLibraryField';
import { SAGATREE_NATIVE_CHIP } from '../libraryNativeBadge';
import { useLibraryCornerMenu } from '../useLibraryCornerMenu';
import { NpcCreatureAssignControllerDialog } from './NpcCreatureAssignControllerDialog';
import { NpcCreatureSpawnInstanceDialog } from './NpcCreatureSpawnInstanceDialog';
import { NpcCreatureLibraryFiltersBar } from './NpcCreatureLibraryFilters';
import { NpcCreatureStatblockView } from './NpcCreatureStatblockView';
import {
  NPC_CREATURE_LIBRARY_VIEW_MODE_STORAGE_KEY,
} from './npcCreatureLibraryLabels';
import { useNpcCreatureLibrary } from './useNpcCreatureLibrary';

type BrowserItem = NpcCreatureCatalogRecord & { id: string };

export interface NpcCreatureLibraryBrowserProps {
  enabled?: boolean;
  /** Opens Quick Create / full-character chooser (#198). */
  onCreateNpc?: () => void;
  /** Opens Statblock editor for an existing definition (#198). */
  onEditNpc?: (definitionId: string) => void;
  /** Opens CharacterEditor after promotion bootstrap (#200). */
  onNavigateToCharacterEditor?: () => void;
  /** Active campaigns where the current user is GM (#200). */
  gmProjects?: readonly ProjectSummaryVm[];
}

function toBrowserItems(
  records: readonly NpcCreatureCatalogRecord[],
): BrowserItem[] {
  return records.map((record) => ({
    ...record,
    id: record.definition.id,
  }));
}

function buildMetaChips(
  definition: NpcCreatureDefinition,
  machtgradLabel: string,
  t: ReturnType<typeof useLocale>['t'],
): Array<string | typeof SAGATREE_NATIVE_CHIP> {
  const chips: Array<string | typeof SAGATREE_NATIVE_CHIP> = [
    t('libraryItems.npcs.levelMachtgrad', {
      level: definition.level,
      machtgrad: machtgradLabel,
    }),
  ];
  if (definition.sheetMode === 'compact') {
    chips.push(
      definition.combatProfile === 'noncombat'
        ? t('libraryItems.npcs.combatProfile.noncombat')
        : `${t(`libraryItems.npcs.combatRole.${definition.combatRole}`)} · ${t(`libraryItems.npcs.combatProfile.${definition.combatProfile}`)}`,
    );
  }
  chips.push(t(`libraryItems.npcs.sheetMode.${definition.sheetMode}`));
  const source = librarySourceOf(definition);
  if (source === 'core' || source === 'pack') {
    chips.unshift(SAGATREE_NATIVE_CHIP);
  } else {
    chips.push(t(`libraryItems.npcs.source.${source}`));
  }
  return chips;
}

export function NpcCreatureLibraryBrowser({
  enabled = true,
  onCreateNpc,
  onEditNpc,
  onNavigateToCharacterEditor,
  gmProjects = [],
}: NpcCreatureLibraryBrowserProps) {
  const { t } = useLocale();
  const library = useNpcCreatureLibrary({ enabled });
  const [viewDefinition, setViewDefinition] = useState<NpcCreatureDefinition | null>(
    null,
  );
  const [statblockOpen, setStatblockOpen] = useState(false);
  const [assignDefinition, setAssignDefinition] = useState<NpcCreatureDefinition | null>(
    null,
  );
  const [assignOpen, setAssignOpen] = useState(false);
  const [spawnDefinition, setSpawnDefinition] = useState<NpcCreatureDefinition | null>(
    null,
  );
  const [spawnOpen, setSpawnOpen] = useState(false);
  const {
    anchor: npcMenuAnchor,
    busyKey: npcMenuBusyKey,
    setBusyKey: setNpcMenuBusyKey,
    toggle: toggleCornerMenu,
    close: closeCornerMenu,
    isOpen: isNpcMenuOpen,
  } = useLibraryCornerMenu();
  const [npcMenuRecord, setNpcMenuRecord] = useState<NpcCreatureCatalogRecord | null>(
    null,
  );

  const toggleNpcMenu = useCallback(
    (record: NpcCreatureCatalogRecord, rect: DOMRect, triggerEl: HTMLElement) => {
      const menuKey = record.publicId || record.definition.id;
      const wasOpen = isNpcMenuOpen(menuKey);
      toggleCornerMenu(menuKey, rect, triggerEl);
      setNpcMenuRecord(wasOpen ? null : record);
    },
    [isNpcMenuOpen, toggleCornerMenu],
  );

  const closeNpcMenu = useCallback(() => {
    closeCornerMenu();
    setNpcMenuRecord(null);
  }, [closeCornerMenu]);

  const handleDuplicateNpc = async (record: NpcCreatureCatalogRecord) => {
    const menuKey = record.publicId || record.definition.id;
    setNpcMenuBusyKey(menuKey);
    try {
      const created = await duplicateNpcCreatureDefinition(
        record.definition.id,
        record.definition,
      );
      toast.success(
        created.publicId
          ? t('libraryItems.npcs.browser.duplicatedWithId', { publicId: created.publicId })
          : t('libraryItems.npcs.browser.duplicated'),
      );
      library.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('libraryItems.common.duplicateFailed'));
    } finally {
      setNpcMenuBusyKey(null);
    }
  };

  const handleArchiveNpc = async (record: NpcCreatureCatalogRecord) => {
    const label = record.publicId
      ? `„${record.definition.name}“ (${record.publicId})`
      : `„${record.definition.name}“`;
    if (!confirm(t('libraryItems.npcs.browser.archiveConfirm', { label }))) {
      return;
    }
    const menuKey = record.publicId || record.definition.id;
    setNpcMenuBusyKey(menuKey);
    try {
      await archiveNpcCreatureDefinition(record.definition.id);
      toast.success(t('libraryItems.npcs.browser.archived'));
      library.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('libraryItems.common.archiveFailed'));
    } finally {
      setNpcMenuBusyKey(null);
    }
  };

  const openStatblock = (definition: NpcCreatureDefinition) => {
    setViewDefinition(definition);
    setStatblockOpen(true);
  };

  const handleCreate = () => {
    onCreateNpc?.();
  };

  const openCharacterEditor = () => {
    if (onNavigateToCharacterEditor) {
      onNavigateToCharacterEditor();
      return;
    }
    toast.error(t('libraryItems.npcs.browser.editorUnavailable'));
  };

  const handleTemplateToCharacter = (definition: NpcCreatureDefinition) => {
    const result = planTemplateToCharacterPromotion(definition);
    if (result.ok === false) {
      toast.error(result.message);
      return;
    }
    setCharacterEditorBootstrap({ kind: 'npc-promotion', plan: result.plan });
    openCharacterEditor();
  };

  const handleCompactToFull = async (record: NpcCreatureCatalogRecord) => {
    try {
      const userId = await getAuthenticatedUserId();
      const result = planCompactToFullPromotion(record, {
        userId,
        editableWorldProfileIds:
          record.worldProfileId && record.definition.scope === 'world'
            ? [record.worldProfileId]
            : [],
      });
      if (result.ok === false) {
        toast.error(result.message);
        return;
      }
      setCharacterEditorBootstrap({ kind: 'npc-promotion', plan: result.plan });
      openCharacterEditor();
    } catch (error) {
      console.error('Compact→Full plan failed:', error);
      toast.error(
        error instanceof Error ? error.message : t('libraryItems.npcs.browser.promoteFailed'),
      );
    }
  };

  const handleAssignController = (definition: NpcCreatureDefinition) => {
    if (gmProjects.length === 0) {
      toast.error(t('libraryItems.npcs.browser.assignRequiresGm'));
      return;
    }
    setAssignDefinition(definition);
    setAssignOpen(true);
  };

  const handleSpawnInstance = (definition: NpcCreatureDefinition) => {
    if (gmProjects.length === 0) {
      toast.error(t('libraryItems.npcs.browser.spawnRequiresGm'));
      return;
    }
    setSpawnDefinition(definition);
    setSpawnOpen(true);
  };

  const items = toBrowserItems(library.filteredRecords);
  const catalogEmpty = library.records.length === 0;

  const emptyState = library.hasActiveFilters ? (
    <div className="px-4 py-12 text-center" data-npc-library-empty>
      <Users className="mx-auto mb-4 size-12 text-muted-foreground" aria-hidden="true" />
      <p className="mb-4 text-muted-foreground">{t('libraryItems.common.noFilterResults')}</p>
      <Button
        type="button"
        variant="outline"
        className="h-11 min-h-11"
        onClick={library.resetFilters}
      >
        {t('libraryItems.common.resetFilters')}
      </Button>
    </div>
  ) : catalogEmpty ? (
    <div className="px-4 py-12 text-center" data-npc-library-empty>
      <Users className="mx-auto mb-4 size-12 text-muted-foreground" aria-hidden="true" />
      <p className="mb-2 text-muted-foreground">
        {t('libraryItems.npcs.browser.emptyNone')}
      </p>
      <p className="mx-auto mb-4 max-w-md text-sm text-muted-foreground">
        {t('libraryItems.npcs.browser.emptyHint')}
      </p>
      <Button
        type="button"
        className="h-11 min-h-11"
        onClick={handleCreate}
        data-npc-library-create-empty
      >
        <Plus className="mr-2 size-4" aria-hidden="true" />
        {t('libraryItems.npcs.browser.emptyCta')}
      </Button>
    </div>
  ) : (
    <div className="px-4 py-12 text-center" data-npc-library-empty>
      <p className="text-muted-foreground">{t('libraryItems.npcs.browser.emptySearch')}</p>
    </div>
  );

  const renderItem = (
    record: BrowserItem,
    context: EntityBrowserRenderContext,
  ) => {
    const { definition } = record;
    const derived = deriveNpcCreaturePower(definition);
    const iconSrc = definition.iconKey
      ? buildNpcCreatureIconPublicSrc(definition.iconKey)
      : null;
    const menuKey = record.publicId || definition.id;
    const menuBusy = npcMenuBusyKey === menuKey;
    return (
      <EntityBrowserCard
        title={definition.name}
        meta={t(`libraryItems.npcs.category.${definition.category}`)}
        metaChips={buildMetaChips(definition, t(`libraryItems.npcs.machtgrad.${derived.machtgrad}`), t)}
        imageUrl={iconSrc ?? undefined}
        imageAlt={t('libraryItems.npcs.portrait.alt', { name: definition.name })}
        imageFallback={definition.name}
        imageObjectFit="contain"
        variant={context.variant}
        isCenter={context.isCenter}
        onOpen={
          context.variant === 'list' ||
          context.variant === 'grid' ||
          context.isCenter
            ? () => openStatblock(definition)
            : undefined
        }
        cornerAction={
          <EntityBrowserCornerMenuTrigger
            compact={context.variant === 'list'}
            busy={menuBusy}
            label={t('libraryItems.common.actionsFor', { name: definition.name })}
            menuKey={menuKey}
            open={isNpcMenuOpen(menuKey)}
            onToggle={(rect, triggerEl) => toggleNpcMenu(record, rect, triggerEl)}
            dataAttr="library-npc-menu"
          />
        }
        actions={
          <div className="flex w-full gap-2">
            <Button
              variant="default"
              size="sm"
              className="h-11 min-h-11 flex-1 bg-cyan-600 text-white hover:bg-cyan-500"
              onClick={() => openStatblock(definition)}
              aria-label={t('libraryItems.npcs.browser.openAria', { name: definition.name })}
            >
              <span className="text-xs">{t('libraryItems.common.open')}</span>
            </Button>
            {definition.scope === 'personal' ? (
              <Button
                variant="outline"
                size="sm"
                className="h-11 min-h-11 flex-1"
                onClick={() => onEditNpc?.(definition.id)}
                aria-label={t('libraryItems.npcs.browser.editAria', { name: definition.name })}
                data-npc-library-edit
              >
                <PencilSimple className="mr-1 size-3" aria-hidden="true" />
                <span className="text-xs">{t('library.actions.edit')}</span>
              </Button>
            ) : null}
          </div>
        }
      />
    );
  };

  return (
    <div className="space-y-4" data-npc-library-browser>
      <div className="relative">
        <MagnifyingGlass
          className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          placeholder={t('libraryItems.npcs.browser.searchPlaceholder')}
          value={library.searchQuery}
          onChange={(event) => library.setSearchQuery(event.target.value)}
          className="h-11 min-h-11 pl-10"
          aria-label={t('libraryItems.npcs.browser.searchAria')}
          data-npc-library-search
        />
      </div>

      <NpcCreatureLibraryFiltersBar
        filters={library.filters}
        onChange={library.setFilters}
        onReset={library.resetFilters}
        showReset={library.hasActiveFilters}
      />

      {library.error ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-10 text-center"
          role="alert"
          data-npc-library-error
        >
          <p className="mb-4 text-sm text-destructive">{library.error}</p>
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11"
            onClick={library.refresh}
          >
            <ArrowsClockwise className="mr-2 size-4" aria-hidden="true" />
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : library.isLoading ? (
        <div
          className="flex items-center justify-center py-12"
          aria-busy="true"
          aria-label={t('libraryItems.npcs.browser.loadingAria')}
          data-npc-library-loading
        >
          <CircleNotch className="size-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <EntityBrowser
          storageKey={NPC_CREATURE_LIBRARY_VIEW_MODE_STORAGE_KEY}
          items={items}
          getId={(item) => item.id}
          renderItem={renderItem}
          emptyState={emptyState}
          toolbarLeft={
            <span>
              {library.hasActiveFilters
                ? t('libraryItems.npcs.browser.countFiltered', {
                    filtered: items.length,
                    total: library.records.length,
                  })
                : items.length === 1
                  ? t('libraryItems.npcs.browser.countOne', { count: items.length })
                  : t('libraryItems.npcs.browser.countMany', { count: items.length })}
            </span>
          }
          toolbarRight={
            <Button
              size="sm"
              className="h-11 min-h-11"
              onClick={handleCreate}
              data-npc-library-create
            >
              <Plus className="mr-2 size-4" aria-hidden="true" />
              {t('library.actions.newShort')}
            </Button>
          }
        />
      )}

      <NpcCreatureStatblockView
        definition={viewDefinition}
        open={statblockOpen}
        onOpenChange={(open) => {
          setStatblockOpen(open);
          if (!open) setViewDefinition(null);
        }}
      />

      <NpcCreatureAssignControllerDialog
        open={assignOpen}
        onOpenChange={(open) => {
          setAssignOpen(open);
          if (!open) setAssignDefinition(null);
        }}
        definition={assignDefinition}
        gmProjects={gmProjects}
      />

      <NpcCreatureSpawnInstanceDialog
        open={spawnOpen}
        onOpenChange={(open) => {
          setSpawnOpen(open);
          if (!open) setSpawnDefinition(null);
        }}
        definition={spawnDefinition}
        gmProjects={gmProjects}
      />

      {npcMenuAnchor && npcMenuRecord ? (
        <EntityBrowserCornerMenuPortal
          anchor={npcMenuAnchor}
          busy={npcMenuBusyKey === npcMenuAnchor.menuKey}
          dataAttr="library-npc-menu"
          contentDataAttr="library-npc-menu-content"
          onClose={closeNpcMenu}
          items={(() => {
            const definition = npcMenuRecord.definition;
            const promotion = classifyNpcLibraryPromotionAction(definition);
            const items: EntityBrowserCornerMenuItem[] = [
              {
                id: 'copy-id',
                label: copyPublicIdMenuLabel(t('libraryItems.npcs.idLabel'), npcMenuRecord.publicId),
                icon: <Copy className="size-4 shrink-0" aria-hidden="true" />,
                disabled: !npcMenuRecord.publicId,
                onSelect: () =>
                  void copyLibraryField(t('libraryItems.npcs.idLabel'), npcMenuRecord.publicId ?? '', t),
              },
              {
                id: 'duplicate',
                label: t('libraryItems.npcs.browser.menuDuplicate'),
                icon: <CopySimple className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => void handleDuplicateNpc(npcMenuRecord),
              },
            ];
            if (gmProjects.length > 0) {
              items.push({
                id: 'spawn',
                label: t('libraryItems.npcs.browser.menuSpawn'),
                icon: <Sword className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => handleSpawnInstance(definition),
              });
            }
            if (promotion === 'template-to-character') {
              items.push({
                id: 'template-to-character',
                label: t('libraryItems.npcs.browser.menuTemplateToChar'),
                icon: <UserPlus className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => handleTemplateToCharacter(definition),
              });
            } else if (promotion === 'compact-to-full') {
              items.push({
                id: 'compact-to-full',
                label: t('libraryItems.npcs.browser.menuCompactToFull'),
                icon: <UserPlus className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => void handleCompactToFull(npcMenuRecord),
              });
            } else if (promotion === 'controller-assign' && gmProjects.length > 0) {
              items.push({
                id: 'assign-controller',
                label: t('libraryItems.npcs.assign.title'),
                icon: <UserPlus className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => handleAssignController(definition),
              });
            }
            if (
              definition.scope === 'personal' ||
              definition.scope === 'world'
            ) {
              items.push({
                id: 'archive',
                label: t('libraryItems.npcs.browser.menuArchive'),
                icon: <Trash className="size-4 shrink-0" aria-hidden="true" />,
                destructive: true,
                separatorBefore: true,
                onSelect: () => void handleArchiveNpc(npcMenuRecord),
              });
            }
            return items;
          })()}
        />
      ) : null}
    </div>
  );
}
