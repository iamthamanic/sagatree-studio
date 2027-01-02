import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  SagaAtlasIcon,
  SagaCharacterIcon,
  SagaChronicleIcon,
  SagaInventoryIcon,
  SagaLooksIcon,
  SagaNpcCreatureIcon,
} from '../../shared/ui';
import { Button } from '../../shared/ui/button';
import { Tabs, TabsContent } from '../../shared/ui/tabs';
import { Input } from '../../shared/ui/input';
import { Plus, MagnifyingGlass, CircleNotch, Copy, Flask } from '@phosphor-icons/react';
import {
  useCharacterSummaries,
  CreateCharacterEntryDialog,
  setCharacterEditorBootstrap,
} from '../character';
import type { CharacterSummaryVm } from '../../domains/character';
import { resolveAvatarSurfaceView } from '../../domains/character/avatar';
import { SAGATREE_NATIVE_CHIP } from './libraryNativeBadge';
import {
  sagatreeNativeSagaCoverUrl,
  sagatreeNativeSagaCoverUrlByTitle,
} from '../../domains/saga/use-cases/sagatree-native-saga-covers';
import { useProjectSummaries } from '../project';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';
import type { ProjectSummaryVm } from '../../domains/project/contracts/project.types';
import { projectService } from '../../infrastructure/project/project-service';
import { sagaDefinitionService } from '../../infrastructure/saga/saga-definition-service';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import {
  parseLibraryTabFromPathname,
  pathForHomebrewEdit,
  pathForLibraryTab,
  pathForSagaNew,
  pathForSagaSection,
} from '../shell';
import { EntityBrowser, type EntityBrowserRenderContext } from './EntityBrowser';
import { EntityBrowserCard, type EntityBrowserChip } from './EntityBrowserCard';
import { EntityBrowserCornerMenuTrigger } from './EntityBrowserCornerMenu';
import { useWorldProfiles } from '../world';
import type { CreateWorldProfileDto, WorldProfileVm } from '../../domains/world/contracts/world.types';
import { toast } from 'sonner';
import {
  ADVENTURE_VIEW_MODE_STORAGE_KEY,
  CHARACTER_VIEW_MODE_STORAGE_KEY,
  WORLD_VIEW_MODE_STORAGE_KEY,
  copyTextToClipboard,
  filterLibraryCharacters,
  filterLibraryProjects,
  filterLibraryWorlds,
  readLibraryTabFromLocation,
  type LibraryEntityMenuState,
  type LibraryTab,
} from './library-helpers';
import { LibraryCharacterCard, LibraryWorldCard } from './LibraryEntityCards';
import { LibraryEmptyState, LibraryTabSpinner } from './LibraryEmptyState';
import { LibraryEntityModals } from './LibraryEntityModals';

const WorldProfileEditorDialog = lazy(() =>
  import('../world').then((module) => ({
    default: module.WorldProfileEditorDialog,
  })),
);

const ItemLibraryBrowser = lazy(() =>
  import('./items').then((module) => ({
    default: module.ItemLibraryBrowser,
  })),
);

const LookLibraryBrowser = lazy(() =>
  import('./looks').then((module) => ({
    default: module.LookLibraryBrowser,
  })),
);

const NpcCreatureLibraryBrowser = lazy(() =>
  import('./npc-creatures').then((module) => ({
    default: module.NpcCreatureLibraryBrowser,
  })),
);

const HomebrewLibraryBrowser = lazy(() =>
  import('./homebrew').then((module) => ({
    default: module.HomebrewLibraryBrowser,
  })),
);

interface LibraryProps {
  /** Shell pathname — keeps tab in sync without remounting on every /library/:tab. */
  pathname?: string;
  onNavigate: (view: string) => void;
  onNavigateToItem: (itemId: string) => void;
  onNavigateToLookCreate?: () => void;
  onNavigateToLookEdit?: (lookId: string) => void;
  onNavigateToNpcCreate?: () => void;
  onNavigateToNpcEdit?: (definitionId: string) => void;
  onNavigateToCharacterEditor?: () => void;
  /** When false, Looks tab hides create/edit/duplicate/archive. Default true. */
  canMutateLooks?: boolean;
}

const LIBRARY_TAB_BUTTONS: readonly {
  id: LibraryTab;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}[] = [
  { id: 'characters', icon: SagaCharacterIcon },
  { id: 'npcs', icon: SagaNpcCreatureIcon },
  { id: 'adventures', icon: SagaChronicleIcon },
  { id: 'worlds', icon: SagaAtlasIcon },
  { id: 'items', icon: SagaInventoryIcon },
  { id: 'looks', icon: SagaLooksIcon },
  { id: 'homebrew', icon: Flask },
];

export function Library({
  pathname: pathnameProp,
  onNavigate,
  onNavigateToItem,
  onNavigateToLookCreate,
  onNavigateToLookEdit,
  onNavigateToNpcCreate,
  onNavigateToNpcEdit,
  onNavigateToCharacterEditor,
  canMutateLooks = true,
}: LibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<LibraryTab>(() => readLibraryTabFromLocation());
  const [visitedTabs, setVisitedTabs] = useState<Set<LibraryTab>>(() => {
    const initial = readLibraryTabFromLocation();
    return new Set<LibraryTab>(['characters', initial]);
  });
  const [createCharacterOpen, setCreateCharacterOpen] = useState(false);
  const [worldEditorOpen, setWorldEditorOpen] = useState(false);
  const [editingWorld, setEditingWorld] = useState<WorldProfileVm | null>(null);
  const { user } = useAuth();
  const { t } = useLocale();

  const {
    characters,
    isLoading,
    error,
    deleteCharacter,
    duplicateCharacter,
    refreshCharacters,
  } = useCharacterSummaries({
    enabled: visitedTabs.has('characters'),
  });
  const {
    projects,
    isLoading: projectsLoading,
    error: projectsError,
    refreshProjects,
  } = useProjectSummaries({
    enabled: visitedTabs.has('adventures') || visitedTabs.has('npcs'),
  });
  const [sagaMenuBusyId, setSagaMenuBusyId] = useState<string | null>(null);
  const [worldMenuBusyId, setWorldMenuBusyId] = useState<string | null>(null);
  const [characterMenuBusyId, setCharacterMenuBusyId] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<ProjectSummaryVm | null>(null);
  const [entityMenu, setEntityMenu] = useState<LibraryEntityMenuState | null>(null);
  const {
    worlds,
    isLoading: worldsLoading,
    error: worldsError,
    reconnectApi,
    createWorld,
    updateWorld,
    duplicateWorld,
    deleteWorld,
  } = useWorldProfiles({ enabled: visitedTabs.has('worlds') });
  const itemsTabVisited = visitedTabs.has('items');
  const looksTabVisited = visitedTabs.has('looks');
  const npcsTabVisited = visitedTabs.has('npcs');
  const homebrewTabVisited = visitedTabs.has('homebrew');

  const isProjectGm = (project: ProjectSummaryVm) =>
    project.selfRole !== undefined
      ? isSagaGmRole(normalizeSagaRole(project.selfRole))
      : Boolean(user?.id) && project.gmUserId === user?.id;
  const gmProjects = projects.filter(
    (project) => project.status === 'active' && isProjectGm(project),
  );

  // Always re-fetch character summaries when Library mounts so saves from the
  // editor are visible immediately (cache may still look "fresh" otherwise).
  useEffect(() => {
    void refreshCharacters({ force: true });
  }, [refreshCharacters]);

  // Keep tab in sync with shell pathname (deep links, back/forward, sidebar).
  useEffect(() => {
    const path = pathnameProp
      ?? (typeof window !== 'undefined' ? window.location.pathname : '');
    if (parseLibraryTabFromPathname(path) === null && path !== '' && path !== '/library') {
      return;
    }
    const tab = parseLibraryTabFromPathname(path) ?? readLibraryTabFromLocation();
    setActiveTab((current) => (current === tab ? current : tab));
    setVisitedTabs((current) => (current.has(tab) ? current : new Set(current).add(tab)));
  }, [pathnameProp]);

  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  // One-shot: normalize bare `/library` / `?tab=` bookmarks onto slash paths.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (parseLibraryTabFromPathname(window.location.pathname) === null) return;
    const tab = readLibraryTabFromLocation();
    const canonical = pathForLibraryTab(tab);
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== canonical) {
      onNavigateRef.current(canonical);
    }
  }, []);

  const handleTabChange = (value: string) => {
    const tab = value as LibraryTab;
    setActiveTab(tab);
    setVisitedTabs((current) => new Set(current).add(tab));
    const nextPath = pathForLibraryTab(tab);
    if (`${window.location.pathname}${window.location.search}` !== nextPath) {
      onNavigate(nextPath);
    }
  };

  const handleNpcCreate = () => {
    if (onNavigateToNpcCreate) {
      onNavigateToNpcCreate();
      return;
    }
    onNavigate('npc-creature-create');
  };

  const handleLookCreate = () => {
    if (onNavigateToLookCreate) {
      onNavigateToLookCreate();
      return;
    }
    onNavigate('look-create');
  };

  const handleLookEdit = (lookId: string) => {
    if (onNavigateToLookEdit) {
      onNavigateToLookEdit(lookId);
      return;
    }
    console.warn('[library] onNavigateToLookEdit is not wired; cannot open look', lookId);
  };

  const handleDeleteCharacter = async (char: CharacterSummaryVm) => {
    const label = char.publicId ? `„${char.name}“ (${char.publicId})` : `„${char.name}“`;
    if (!confirm(t('libraryItems.library.character.deleteConfirm', { label }))) return;
    setCharacterMenuBusyId(char.id);
    try {
      const success = await deleteCharacter(char.id);
      if (success) toast.success(t('libraryItems.library.character.deleted'));
      else toast.error(t('libraryItems.library.character.deleteFailed'));
    } finally {
      setCharacterMenuBusyId(null);
    }
  };

  const handleDuplicateCharacter = async (char: CharacterSummaryVm) => {
    setCharacterMenuBusyId(char.id);
    try {
      const created = await duplicateCharacter(char.id);
      if (created) {
        toast.success(created.publicId ? t('libraryItems.library.character.duplicatedWithId', { publicId: created.publicId }) : t('libraryItems.library.character.duplicated'));
      } else {
        toast.error(t('libraryItems.library.character.duplicateFailed'));
      }
    } finally {
      setCharacterMenuBusyId(null);
    }
  };

  const openCreateWorld = () => {
    setEditingWorld(null);
    setWorldEditorOpen(true);
  };

  const openEditWorld = (world: WorldProfileVm) => {
    setEditingWorld(world);
    setWorldEditorOpen(true);
  };

  const handleSaveWorld = async (payload: CreateWorldProfileDto): Promise<boolean> => {
    const saved = editingWorld
      ? await updateWorld(editingWorld.id, payload)
      : await createWorld(payload);
    if (!saved) {
      toast.error(t('libraryItems.library.world.saveFailed'));
      return false;
    }
    toast.success(editingWorld ? t('libraryItems.library.world.saved') : t('libraryItems.library.world.created'));
    setEditingWorld(null);
    return true;
  };

  const handleDeleteWorld = async (world: WorldProfileVm) => {
    if (!confirm(t('libraryItems.library.world.deleteConfirm', { name: world.name, id: world.publicId || world.id }))) {
      return;
    }
    setWorldMenuBusyId(world.id);
    try {
      const success = await deleteWorld(world.id);
      if (success) toast.success(t('libraryItems.library.world.deleted'));
      else toast.error(t('libraryItems.library.world.deleteFailed'));
    } finally {
      setWorldMenuBusyId(null);
    }
  };

  const handleDuplicateWorld = async (world: WorldProfileVm) => {
    setWorldMenuBusyId(world.id);
    try {
      const created = await duplicateWorld(world.id);
      if (created) {
        toast.success(created.publicId ? t('libraryItems.library.world.duplicatedWithId', { publicId: created.publicId }) : t('libraryItems.library.world.duplicated'));
      } else {
        toast.error(t('libraryItems.library.world.duplicateFailed'));
      }
    } finally {
      setWorldMenuBusyId(null);
    }
  };

  /** #571 — Library primary entry is always saga overview (not Leiten/Teilnehmen). */
  const openSagaOverview = (project: ProjectSummaryVm) => {
    onNavigate(pathForSagaSection(project.publicId, 'overview'));
  };

  const runCountBySagaId = (() => {
    const counts = new Map<string, number>();
    for (const p of projects) {
      if (!p.sagaId) continue;
      counts.set(p.sagaId, (counts.get(p.sagaId) ?? 0) + 1);
    }
    return counts;
  })();

  const duplicateSagaRun = async (
    project: ProjectSummaryVm,
    mode: 'fresh' | 'with_progress',
  ) => {
    if (!project.sagaId || !project.sagaVersionId) {
      toast.error(t('libraryItems.library.saga.noVersion'));
      return;
    }
    if (!isProjectGm(project)) {
      toast.error(t('libraryItems.library.saga.duplicateGmOnly'));
      return;
    }
    setSagaMenuBusyId(project.id);
    try {
      const created = await sagaDefinitionService.duplicatePlaythrough({
        projectId: project.id,
        mode,
      });
      setDuplicateTarget(null);
      await refreshProjects({ force: true });
      toast.success(mode === 'with_progress' ? t('libraryItems.library.saga.duplicatedProgress') : t('libraryItems.library.saga.duplicatedFresh'));
      if (created.publicId) {
        onNavigate(pathForSagaSection(created.publicId, 'overview'));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('libraryItems.common.duplicateFailed'));
    } finally {
      setSagaMenuBusyId(null);
    }
  };

  const deleteSagaRun = async (project: ProjectSummaryVm) => {
    if (!isProjectGm(project)) {
      toast.error(t('libraryItems.library.saga.deleteGmOnly'));
      return;
    }
    const title = project.sagaTitle?.trim() || project.name;
    if (!confirm(t('libraryItems.library.saga.deleteConfirm', { title, id: project.publicId }))) {
      return;
    }
    setSagaMenuBusyId(project.id);
    try {
      await projectService.deleteProject(project.id);
      await refreshProjects({ force: true });
      toast.success(t('libraryItems.library.saga.deleted'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('libraryItems.library.saga.deleteFailed'));
    } finally {
      setSagaMenuBusyId(null);
    }
  };

  const copyField = async (label: string, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) toast.success(t('libraryItems.common.copied', { label }));
    else toast.error(t('libraryItems.common.copyFailed', { label }));
  };

  const closeEntityMenu = useCallback(() => setEntityMenu(null), []);

  const toggleSagaMenu = useCallback(
    (project: ProjectSummaryVm, rect: DOMRect, triggerEl: HTMLElement) => {
      setEntityMenu((prev) =>
        prev?.kind === 'saga' && prev.entity.publicId === project.publicId
          ? null
          : {
              kind: 'saga',
              entity: project,
              anchor: { menuKey: project.publicId, top: rect.bottom + 4, left: rect.right - 224, triggerEl },
            },
      );
    },
    [],
  );

  const toggleWorldMenu = useCallback(
    (world: WorldProfileVm, rect: DOMRect, triggerEl: HTMLElement) => {
      setEntityMenu((prev) =>
        prev?.kind === 'world' && prev.entity.id === world.id
          ? null
          : {
              kind: 'world',
              entity: world,
              anchor: { menuKey: world.publicId || world.id, top: rect.bottom + 4, left: rect.right - 224, triggerEl },
            },
      );
    },
    [],
  );

  const toggleCharacterMenu = useCallback(
    (char: CharacterSummaryVm, rect: DOMRect, triggerEl: HTMLElement) => {
      setEntityMenu((prev) =>
        prev?.kind === 'character' && prev.entity.id === char.id
          ? null
          : {
              kind: 'character',
              entity: char,
              anchor: { menuKey: char.publicId || char.id, top: rect.bottom + 4, left: rect.right - 224, triggerEl },
            },
      );
    },
    [],
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredCharacters = filterLibraryCharacters(characters, normalizedSearch);
  const filteredWorlds = filterLibraryWorlds(worlds, normalizedSearch);
  const filteredProjects = filterLibraryProjects(projects, normalizedSearch);

  const renderProject = (project: ProjectSummaryVm, context: EntityBrowserRenderContext) => {
    const storyTitle = project.sagaTitle?.trim() || project.name;
    const runCount = project.sagaId ? (runCountBySagaId.get(project.sagaId) ?? 1) : 1;
    const chips: EntityBrowserChip[] = [];
    if (project.sagaOrigin === 'native') chips.push(SAGATREE_NATIVE_CHIP);
    chips.push({
      label: t(`libraryItems.library.projectStatus.${project.status}`),
      tone: project.status === 'active' ? 'success' : 'default',
    });
    chips.push({
      label: project.memberCount === 1
        ? t('libraryItems.library.saga.memberOne', { count: project.memberCount })
        : t('libraryItems.library.saga.memberMany', { count: project.memberCount }),
      tone: 'muted',
    });
    if (runCount > 1) chips.push({ label: t('libraryItems.library.saga.groupChip', { name: project.name }), tone: 'muted' });
    const coverUrl =
      (project.sagaSlug ? sagatreeNativeSagaCoverUrl(project.sagaSlug) : null)
      ?? sagatreeNativeSagaCoverUrlByTitle(storyTitle);
    const stopMenuBubble = (event: { stopPropagation: () => void }) => event.stopPropagation();

    return (
      <EntityBrowserCard
        title={storyTitle}
        meta={project.description || t('libraryItems.common.noDescription')}
        imageUrl={coverUrl ?? undefined}
        imageFallback={storyTitle}
        imageAlt={t('libraryItems.library.saga.imageAlt', { title: storyTitle })}
        imageAspect="landscape"
        imageObjectFit="cover"
        imageObjectPosition="center bottom"
        metaChips={chips}
        metaExtra={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 min-h-7 w-full min-w-0 gap-0.5 px-1.5 font-mono text-[10px]"
            onClick={(event) => {
              stopMenuBubble(event);
              void copyField(t('libraryItems.library.saga.joinCodeLabel'), project.code);
            }}
            aria-label={t('libraryItems.library.saga.copyJoinCodeAria', { code: project.code })}
            data-library-saga-copy-code={project.code}
          >
            <span className="truncate">{t('libraryItems.library.saga.codeBadge', { code: project.code })}</span>
            <Copy className="size-2.5 shrink-0 opacity-70" aria-hidden="true" />
          </Button>
        }
        variant={context.variant}
        isCenter={context.isCenter}
        onOpen={
          context.variant === 'list' || context.variant === 'grid' || context.isCenter
            ? () => openSagaOverview(project)
            : undefined
        }
        cornerAction={
          <EntityBrowserCornerMenuTrigger
            compact={context.variant === 'list'}
            busy={sagaMenuBusyId === project.id}
            label={t('libraryItems.common.actionsFor', { name: storyTitle })}
            menuKey={project.publicId}
            open={entityMenu?.kind === 'saga' && entityMenu.entity.publicId === project.publicId}
            onToggle={(rect, triggerEl) => toggleSagaMenu(project, rect, triggerEl)}
            dataAttr="library-saga-menu"
          />
        }
        actions={
          <Button
            variant="default"
            size="sm"
            className="min-h-11 w-full min-w-0 bg-cyan-600 text-white hover:bg-cyan-500"
            onClick={(event) => {
              stopMenuBubble(event);
              openSagaOverview(project);
            }}
            data-library-saga-open={project.publicId}
          >
            <SagaChronicleIcon className="mr-1 h-3 w-3 shrink-0" />
            <span className="truncate text-xs">{t('libraryItems.library.saga.openButton')}</span>
          </Button>
        }
      />
    );
  };

  const renderWorld = (world: WorldProfileVm, context: EntityBrowserRenderContext) => (
    <LibraryWorldCard
      world={world}
      context={context}
      worldMenuBusyId={worldMenuBusyId}
      entityMenu={entityMenu}
      onToggleWorldMenu={toggleWorldMenu}
      onNavigate={onNavigate}
      onEditWorld={openEditWorld}
    />
  );

  const renderCharacter = (char: CharacterSummaryVm, context: EntityBrowserRenderContext) => (
    <LibraryCharacterCard
      char={char}
      context={context}
      t={t}
      characterMenuBusyId={characterMenuBusyId}
      entityMenu={entityMenu}
      resolveAvatarSurface={resolveAvatarSurfaceView}
      onToggleCharacterMenu={toggleCharacterMenu}
      onOpenEditor={(characterId) => {
        setCharacterEditorBootstrap({ kind: 'character-edit', characterId });
        onNavigate('character-editor');
      }}
    />
  );

  const worldsEmptyState = (
    <LibraryEmptyState
      icon={SagaAtlasIcon}
      message={searchQuery ? t('library.empty.worldsSearch') : t('library.empty.worldsNone')}
      ctaLabel={!searchQuery ? t('library.empty.worldsCta') : undefined}
      onCta={!searchQuery ? openCreateWorld : undefined}
    />
  );

  const charactersEmptyState = (
    <LibraryEmptyState
      icon={SagaCharacterIcon}
      message={searchQuery ? t('library.empty.charactersSearch') : t('library.empty.charactersNone')}
      ctaLabel={!searchQuery ? t('library.empty.charactersCta') : undefined}
      onCta={!searchQuery ? () => setCreateCharacterOpen(true) : undefined}
    />
  );

  const adventuresEmptyState = (
    <LibraryEmptyState
      icon={SagaChronicleIcon}
      message={searchQuery ? t('library.empty.sagasSearch') : t('library.empty.sagasNone')}
      ctaLabel={!searchQuery ? t('library.actions.newSaga') : undefined}
      onCta={!searchQuery ? () => onNavigate(pathForSagaNew()) : undefined}
      ctaButtonClassName="min-h-11"
      ctaDataAttr
    />
  );

  return (
    <div className="min-w-0 p-4 md:p-8">
      <div className="mx-auto min-w-0 max-w-7xl space-y-4 md:space-y-6">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl">{t('library.title')}</h1>
          <p className="text-muted-foreground text-sm md:text-base">{t('library.subtitle')}</p>
        </div>

        {activeTab !== 'items' && activeTab !== 'npcs' && activeTab !== 'looks' && activeTab !== 'homebrew' ? (
          <div className="relative min-w-0">
            <MagnifyingGlass className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('library.search.placeholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        ) : null}

        <Tabs value={activeTab} onValueChange={handleTabChange} className="@container w-full min-w-0">
          {/*
            Plain buttons (not Radix TabsTrigger): Radix activates on mousedown only.
            Coverflow/Embla and some pointer paths can swallow mousedown before React;
            click remains reliable. Tabs Root still drives TabsContent panels.
          */}
          <div
            role="tablist"
            aria-label={t('library.title')}
            className="bg-muted/60 text-muted-foreground relative z-20 grid h-auto w-full max-w-full min-w-0 grid-cols-2 gap-1 rounded-lg border border-foreground/10 p-1 shadow-sm @[36rem]:grid-cols-4 @[60rem]:grid-cols-7"
          >
            {LIBRARY_TAB_BUTTONS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              const tabLabel = t(`library.tabs.${tab.id}`);
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-state={selected ? 'active' : 'inactive'}
                  data-library-tab={tab.id}
                  className={
                    selected
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:bg-accent hover:border-accent hover:text-accent-foreground inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-[background-color,border-color,box-shadow,color,transform] duration-150 active:scale-[0.98] sm:text-sm'
                      : 'text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-accent inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium transition-[background-color,border-color,box-shadow,color,transform] duration-150 active:scale-[0.98] sm:text-sm'
                  }
                  onClick={() => handleTabChange(tab.id)}
                >
                  <Icon className="mr-1.5 size-4 shrink-0 sm:mr-2" aria-hidden />
                  <span className="truncate">{tabLabel}</span>
                </button>
              );
            })}
          </div>

          <TabsContent value="characters" className="min-w-0 space-y-4">
            {error && (
              <div className="min-w-0 overflow-hidden rounded-lg border border-destructive bg-destructive/10 p-3">
                <p className="break-words text-sm text-destructive">{error}</p>
              </div>
            )}
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <CircleNotch className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <EntityBrowser
                storageKey={CHARACTER_VIEW_MODE_STORAGE_KEY}
                items={filteredCharacters}
                getId={(char) => char.id}
                renderItem={renderCharacter}
                emptyState={charactersEmptyState}
                toolbarLeft={
                  <span>
                    {filteredCharacters.length === 1
                      ? t('library.counts.characterOne', { count: filteredCharacters.length })
                      : t('library.counts.characterMany', { count: filteredCharacters.length })}
                  </span>
                }
                toolbarRight={
                  <Button size="sm" onClick={() => setCreateCharacterOpen(true)}>
                    <Plus className="w-4 h-4 mr-2" />
                    <span className="hidden sm:inline">{t('library.actions.newCharacter')}</span>
                    <span className="sm:hidden">{t('library.actions.newShort')}</span>
                  </Button>
                }
              />
            )}
          </TabsContent>

          <TabsContent value="npcs" className="min-w-0 space-y-4">
            {npcsTabVisited ? (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-12">
                    <CircleNotch className="w-8 h-8 animate-spin text-muted-foreground" />
                  </div>
                }
              >
                <NpcCreatureLibraryBrowser
                  enabled={npcsTabVisited}
                  onCreateNpc={handleNpcCreate}
                  onEditNpc={onNavigateToNpcEdit}
                  onNavigateToCharacterEditor={
                    onNavigateToCharacterEditor ?? (() => onNavigate('character-editor'))
                  }
                  gmProjects={gmProjects}
                />
              </Suspense>
            ) : null}
          </TabsContent>

          <TabsContent value="adventures" className="min-w-0 space-y-4">
            {projectsError && (
              <div className="min-w-0 overflow-hidden rounded-lg border border-destructive bg-destructive/10 p-3">
                <p className="break-words text-sm text-destructive">{projectsError}</p>
              </div>
            )}
            {projectsLoading ? (
              <div className="flex items-center justify-center py-12">
                <CircleNotch className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <EntityBrowser
                storageKey={ADVENTURE_VIEW_MODE_STORAGE_KEY}
                items={filteredProjects}
                getId={(project) => project.id}
                renderItem={renderProject}
                emptyState={adventuresEmptyState}
                toolbarLeft={
                  <span>
                    {filteredProjects.length === 1
                      ? t('library.counts.sagaOne', { count: filteredProjects.length })
                      : t('library.counts.sagaMany', { count: filteredProjects.length })}
                  </span>
                }
                toolbarRight={
                  <Button
                    size="sm"
                    className="min-h-11"
                    onClick={() => onNavigate(pathForSagaNew())}
                    data-library-saga-create
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    {t('library.actions.newSaga')}
                  </Button>
                }
              />
            )}
          </TabsContent>

          <TabsContent value="worlds" className="min-w-0 space-y-4">
            {worldsError && (
              <div className="min-w-0 space-y-2 overflow-hidden rounded-lg border border-destructive bg-destructive/10 p-3">
                <p className="break-words text-sm text-destructive">{worldsError}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  data-worlds-api-reconnect
                  onClick={() => {
                    void reconnectApi();
                  }}
                >
                  {t('library.actions.reconnectApi')}
                </Button>
              </div>
            )}
            {worldsLoading ? (
              <div className="flex items-center justify-center py-12">
                <CircleNotch className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <EntityBrowser
                storageKey={WORLD_VIEW_MODE_STORAGE_KEY}
                items={filteredWorlds}
                getId={(world) => world.id}
                renderItem={renderWorld}
                emptyState={worldsEmptyState}
                toolbarLeft={
                  <span>
                    {filteredWorlds.length === 1
                      ? t('library.counts.worldOne', { count: filteredWorlds.length })
                      : t('library.counts.worldMany', { count: filteredWorlds.length })}
                  </span>
                }
                toolbarRight={
                  <Button size="sm" onClick={openCreateWorld}>
                    <Plus className="w-4 h-4 mr-2" />
                    <span className="hidden sm:inline">{t('library.actions.newWorld')}</span>
                    <span className="sm:hidden">{t('library.actions.newShort')}</span>
                  </Button>
                }
              />
            )}
          </TabsContent>

          <TabsContent value="items" className="min-w-0 space-y-4">
            {itemsTabVisited ? (
              <Suspense fallback={<LibraryTabSpinner />}>
                <ItemLibraryBrowser
                  enabled={itemsTabVisited}
                  onCreateItem={() => onNavigate('item-create')}
                  onOpenItem={onNavigateToItem}
                />
              </Suspense>
            ) : null}
          </TabsContent>

          <TabsContent value="looks" className="min-w-0 space-y-4">
            {looksTabVisited ? (
              <Suspense fallback={<LibraryTabSpinner />}>
                <LookLibraryBrowser
                  enabled={looksTabVisited}
                  canMutate={canMutateLooks}
                  onCreateLook={handleLookCreate}
                  onEditLook={handleLookEdit}
                />
              </Suspense>
            ) : null}
          </TabsContent>

          <TabsContent value="homebrew" className="min-w-0 space-y-4">
            {homebrewTabVisited ? (
              <Suspense fallback={<LibraryTabSpinner />}>
                <HomebrewLibraryBrowser
                  enabled={homebrewTabVisited}
                  onOpenPack={(packPublicId) => onNavigate(pathForHomebrewEdit(packPublicId))}
                />
              </Suspense>
            ) : null}
          </TabsContent>
        </Tabs>
      </div>

      {worldEditorOpen && (
        <Suspense fallback={null}>
          <WorldProfileEditorDialog
            open={worldEditorOpen}
            world={editingWorld}
            onOpenChange={(open) => {
              setWorldEditorOpen(open);
              if (!open) setEditingWorld(null);
            }}
            onSave={handleSaveWorld}
          />
        </Suspense>
      )}

      <CreateCharacterEntryDialog
        open={createCharacterOpen}
        onOpenChange={setCreateCharacterOpen}
        onNavigateToEditor={() => onNavigate('character-editor')}
      />

      <LibraryEntityModals
        t={t}
        userId={user?.id}
        duplicateTarget={duplicateTarget}
        sagaMenuBusyId={sagaMenuBusyId}
        worldMenuBusyId={worldMenuBusyId}
        characterMenuBusyId={characterMenuBusyId}
        entityMenu={entityMenu}
        onCloseDuplicate={() => setDuplicateTarget(null)}
        onDuplicateSagaRun={(project, mode) => void duplicateSagaRun(project, mode)}
        onCloseEntityMenu={closeEntityMenu}
        onCopyField={(label, value) => void copyField(label, value)}
        onSetDuplicateTarget={setDuplicateTarget}
        onDeleteSagaRun={(project) => void deleteSagaRun(project)}
        onDuplicateWorld={(world) => void handleDuplicateWorld(world)}
        onDeleteWorld={(world) => void handleDeleteWorld(world)}
        onDuplicateCharacter={(char) => void handleDuplicateCharacter(char)}
        onDeleteCharacter={(char) => void handleDeleteCharacter(char)}
      />
    </div>
  );
}
