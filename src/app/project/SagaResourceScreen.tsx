/**
 * SagaResourceScreen — Canonical /sagas/** workspace shell (#276 / #489 / #571 / #saga-workspace-ia).
 * Location: src/app/project/SagaResourceScreen.tsx
 *
 * Persistent chrome: SagaHubMetaBar + Übersicht · Welt · Einstellungen on every
 * saga tab (AdaptivePage header). Karte uses viewport min-height so the
 * canvas sits flush under chrome; body stays scrollable.
 */
import { useEffect, useState } from 'react';
import {
  CircleNotch
} from '@phosphor-icons/react';
import { isSagaGmRole } from '../../domains/saga/roles';
import { Button } from '../../shared/ui/button';
import { AdaptivePage } from '../../shared/ui/adaptive';
import { Skeleton } from '../../shared/ui/skeleton';
import { buildSessionJoinPath } from '../../domains/session/contracts/session-entry-routing';
import { resolveHubSessionEntryPhase } from '../../domains/session/contracts/session-prepare-recap';
import { resolveSagaPrimaryAction } from '../../domains/project/use-cases/saga-primary-action';
import { resolveSagaWorldSub } from '../../domains/project/contracts/saga-workspace-nav';
import type { SagaEpisodeVm } from '../../domains/project/contracts/saga-overview';
import type { SagaSectionId } from '../shell';
import { pathForSagaList, pathForSagaSection, pathForSessionPhase } from '../shell';
import { SagaCreateForm } from './SagaCreateForm';
import { SagaListPanel } from './SagaListPanel';
import { SagaWorkspaceChrome } from './SagaWorkspaceChrome';
import { SagaWorldSubNav } from './SagaWorldSubNav';
import { SagaVisualStyleSettings } from './SagaVisualStyleSettings';
import { SagaPermissionSettings } from './SagaPermissionSettings';
import { WorldLookPreviewPanel } from './WorldLookPreviewPanel';
import { SagaWorldMapPanel } from './SagaWorldMapPanel';
import { SagaWorkspaceCatalogSection } from './SagaWorkspaceCatalogSection';
import { LorekeeperWorkspace, QuestWorkspace } from '../lorekeeper';
import type { LorekeeperPaneId } from '../../domains/lorekeeper';
import { toast } from 'sonner';
import { sessionService } from '../../infrastructure/session/session-service';
import { useLocale } from '../../lib/i18n';
import { useSagaOverview } from './hooks/useSagaOverview';
import { useSagaEnsembleProfiles } from './hooks/useSagaEnsembleProfiles';
import { gmDefaultCharacterPortraitUrl } from '../../domains/character/use-cases/sagatree-native-gm-presence';
import { SagaEpisodeList } from './overview/SagaEpisodeList';
import { SagaEnsembleStrip } from './overview/SagaEnsembleStrip';

type SagaResourceScreenProps = {
  mode: 'list' | 'new' | 'section';
  sagaPublicId?: string | null;
  section?: SagaSectionId;
  lorePane?: LorekeeperPaneId;
  onNavigateHome: () => void;
  onNavigate?: (view: string) => void;
};

const SECTION_LABEL_KEYS = {
  overview: 'sagaSession.project.nav.overview',
  characters: 'sagaSession.project.resource.sections.characters',
  world: 'sagaSession.project.nav.world',
  'npc-creatures': 'sagaSession.project.worldNav.npcCreatures',
  map: 'sagaSession.project.worldNav.map',
  items: 'sagaSession.project.worldNav.items',
  quests: 'sagaSession.project.worldNav.quests',
  lore: 'sagaSession.project.worldNav.lore',
  sessions: 'sagaSession.project.resource.sections.sessions',
  settings: 'shell.nav.settings',
} as const satisfies Record<SagaSectionId, string>;

const WORLD_CONTENT = new Set<SagaSectionId>([
  'world',
  'map',
  'npc-creatures',
  'items',
  'quests',
  'lore',
]);

const HUB_SECTIONS = new Set<SagaSectionId>(['overview', 'sessions', 'characters']);

export function SagaResourceScreen({
  mode,
  sagaPublicId,
  section = 'overview',
  lorePane = 'wiki',
  onNavigateHome,
  onNavigate,
}: SagaResourceScreenProps) {
  const { t } = useLocale();
  const navigate = (view: string) => {
    if (onNavigate) {
      onNavigate(view);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', view.startsWith('/') ? view : `/${view}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  if (mode === 'list') {
    return (
      <AdaptivePage data-au-surface="saga-list" className="h-full w-full">
        <SagaListPanel onNavigate={navigate} onNavigateHome={onNavigateHome} />
      </AdaptivePage>
    );
  }

  if (mode === 'new') {
    return (
      <AdaptivePage data-au-surface="saga-new" className="h-full w-full">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6" data-saga-new>
          <h1 className="text-2xl font-semibold text-foreground">{t('workspace.saga.newTitle')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('sagaSession.project.resource.newDescription')}
          </p>
          <SagaCreateForm
            onCancel={() => navigate(pathForSagaList())}
            onCreated={(publicId) => navigate(pathForSagaSection(publicId, 'overview'))}
          />
        </div>
      </AdaptivePage>
    );
  }

  const id = sagaPublicId?.trim() || null;

  if (!id) {
    return (
      <AdaptivePage data-au-surface="saga-section" className="h-full w-full">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
          <p className="text-sm text-destructive" role="alert">
            {t('sagaSession.project.resource.invalidUrl')}
          </p>
          <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={onNavigateHome}>
            {t('workspace.saga.back')}
          </Button>
        </div>
      </AdaptivePage>
    );
  }

  if (section === 'settings') {
    return (
      <SagaWorkspaceChrome
        sagaPublicId={id}
        section={section}
        onNavigate={navigate}
        onNavigateHome={onNavigateHome}
        contentClassName="mx-auto flex max-w-3xl flex-col gap-6"
      >
        <SagaVisualStyleSettings sagaPublicId={id} onNavigate={onNavigate} />
        <WorldLookPreviewPanel sagaPublicId={id} onNavigate={onNavigate} />
        <SagaPermissionSettings sagaPublicId={id} />
      </SagaWorkspaceChrome>
    );
  }

  if (WORLD_CONTENT.has(section)) {
    return (
      <SagaWorldShell
        sagaPublicId={id}
        section={section}
        lorePane={lorePane}
        onNavigate={navigate}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (HUB_SECTIONS.has(section)) {
    return (
      <SagaOverviewSection
        sagaPublicId={id}
        section={section}
        onNavigate={navigate}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  return (
    <SagaWorkspaceChrome
      sagaPublicId={id}
      section={section}
      onNavigate={navigate}
      onNavigateHome={onNavigateHome}
    >
      <p className="text-sm text-muted-foreground" data-saga-section-unavailable>
        {t('sagaSession.project.resource.sectionUnavailable', {
          section: t(SECTION_LABEL_KEYS[section]),
        })}
      </p>
    </SagaWorkspaceChrome>
  );
}

/**
 * Welt shell — persistent chrome + subtabs.
 * Map/Orte claim remaining viewport height (no drop); page body still scrolls.
 */
function SagaWorldShell({
  sagaPublicId,
  section,
  onNavigate,
  onNavigateHome,
  lorePane = 'wiki',
}: {
  sagaPublicId: string;
  section: SagaSectionId;
  onNavigate: (view: string) => void;
  onNavigateHome: () => void;
  lorePane?: LorekeeperPaneId;
}) {
  const sub = resolveSagaWorldSub(section) ?? 'map';
  const isMap = sub === 'map' || sub === 'places';
  // Keep WebGL atlas mounted across NPC/Items/… so Karte returns map-first (no remount flash).
  const [mapWarm, setMapWarm] = useState(isMap);
  useEffect(() => {
    if (isMap) setMapWarm(true);
  }, [isMap]);

  return (
    <SagaWorkspaceChrome
      sagaPublicId={sagaPublicId}
      section={section}
      onNavigate={onNavigate}
      onNavigateHome={onNavigateHome}
      fillBody={isMap}
      worldSubNav={
        <SagaWorldSubNav
          sagaPublicId={sagaPublicId}
          active={section}
          onNavigate={onNavigate}
        />
      }
    >
      <div
        className={isMap ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'min-w-0'}
        data-saga-world-shell
        data-au-content-width="saga-world"
        data-atlas-keepalive={mapWarm ? (isMap ? 'active' : 'parked') : undefined}
      >
        {mapWarm ? (
          <div
            className={
              isMap
                ? 'flex min-h-0 min-w-0 flex-1 flex-col'
                : // Keep real viewport size while parked — display:none shrinks WebGL to 260×240 and flashes UI on resume.
                  'pointer-events-none fixed inset-0 -z-10 opacity-0'
            }
            aria-hidden={!isMap}
            data-atlas-keepalive-host={isMap ? 'active' : 'parked'}
          >
            <SagaWorldMapPanel sagaPublicId={sagaPublicId} onNavigate={onNavigate} />
          </div>
        ) : null}
        {!isMap && sub === 'lore' ? (
          <LorekeeperWorkspace
            sagaPublicId={sagaPublicId}
            pane={lorePane}
            onPaneChange={(next) => {
              onNavigate(`/sagas/${encodeURIComponent(sagaPublicId)}/lore/${next}`);
            }}
          />
        ) : null}
        {!isMap && sub === 'quests' ? <QuestWorkspace sagaPublicId={sagaPublicId} /> : null}
        {!isMap && sub !== 'lore' && sub !== 'quests' ? (
          <SagaWorkspaceCatalogSection
            sagaPublicId={sagaPublicId}
            section={sub}
            onNavigate={onNavigate}
          />
        ) : null}
      </div>
    </SagaWorkspaceChrome>
  );
}

/**
 * Overview hub — story title as H1, Library tabs, episodes + ensemble (#saga-workspace-ia).
 */
function SagaOverviewSection({
  sagaPublicId,
  section,
  onNavigate,
  onNavigateHome,
}: {
  sagaPublicId: string;
  section: SagaSectionId;
  onNavigate: (view: string) => void;
  onNavigateHome: () => void;
}) {
  const { t } = useLocale();
  const { model, isLoading, error, refresh } = useSagaOverview({ sagaPublicId });
  const ensembleMembers = useSagaEnsembleProfiles(model?.ensemble ?? []);
  const showCharacterCatalog = section === 'characters';

  const openEpisode = (episode: SagaEpisodeVm) => {
    const phase = resolveHubSessionEntryPhase(episode.status);
    onNavigate(pathForSessionPhase(sagaPublicId, episode.sessionPublicId, phase));
  };

  const deleteEpisode = async (episode: SagaEpisodeVm) => {
    if (!model?.isGm && !isSagaGmRole(model?.selfRole)) {
      toast.error(t('sagaSession.project.resource.deleteGmOnly'));
      return;
    }
    const title = episode.name?.trim() || t('sagaSession.project.common.sessionTitle', { number: episode.sessionNumber });
    if (
      !window.confirm(
        t('sagaSession.project.resource.deleteConfirm', { title, id: episode.sessionPublicId }),
      )
    ) {
      return;
    }
    try {
      await sessionService.deleteSession(episode.sessionId);
      toast.success(t('sagaSession.project.resource.deleteSuccess'));
      await refresh({ force: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sagaSession.project.resource.deleteFailed'));
    }
  };

  const runPrimary = () => {
    if (!model) return;
    const action = resolveSagaPrimaryAction(model, model.selfRole);
    if (action.kind === 'wait') return;
    if (action.kind === 'host-session') {
      onNavigate(
        buildSessionJoinPath({
          sagaPublicId,
          projectId: model.projectId,
          intent: 'create',
        }),
      );
      return;
    }
    if (action.sessionPublicId) {
      const episode = model.episodes.find((e) => e.sessionPublicId === action.sessionPublicId);
      const phase = episode
        ? resolveHubSessionEntryPhase(episode.status)
        : 'lobby';
      onNavigate(pathForSessionPhase(sagaPublicId, action.sessionPublicId, phase));
    }
  };

  return (
    <SagaWorkspaceChrome
      sagaPublicId={sagaPublicId}
      section={section}
      onNavigate={onNavigate}
      onNavigateHome={onNavigateHome}
      data-saga-hub
    >
      {error ? (
        <div className="space-y-3" role="alert" data-saga-overview-error>
          <p className="text-sm text-destructive">{error}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void refresh({ force: true });
              }}
            >
              {t('sagaSession.project.common.reload')}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onNavigateHome}>
              {t('sagaSession.project.resource.backToList')}
            </Button>
          </div>
        </div>
      ) : null}

      {!error && isLoading && !model ? (
        <div className="space-y-4" data-saga-overview-loading aria-busy="true">
          <Skeleton className="h-[min(70vh,28rem)] w-full" />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleNotch className="size-4 animate-spin" aria-hidden />
            {t('sagaSession.project.resource.overviewLoading')}
          </div>
        </div>
      ) : null}

      {!error && model && !showCharacterCatalog ? (
        <div
          className="mt-1 flex min-h-0 w-full min-w-0 flex-col gap-3"
          data-saga-hub-overview-panels
        >
          <div className="flex min-h-0 min-w-0 flex-col" data-saga-hub-sessions-panel>
            <SagaEpisodeList
              episodes={model.episodes}
              sagaTitle={model.title}
              onOpenEpisode={openEpisode}
              canDeleteEpisodes={model.isGm || isSagaGmRole(model.selfRole)}
              onDeleteEpisode={deleteEpisode}
              primaryAction={resolveSagaPrimaryAction(model, model.selfRole)}
              onPrimary={runPrimary}
            />
          </div>
          <div
            className="flex max-h-[min(70vh,28rem)] min-h-0 min-w-0 flex-col"
            data-saga-hub-ensemble
          >
            <SagaEnsembleStrip
              ensemble={ensembleMembers}
              gmWorldPortraitUrl={gmDefaultCharacterPortraitUrl()}
              onManageCharacters={() =>
                onNavigate(pathForSagaSection(sagaPublicId, 'characters'))
              }
            />
          </div>
        </div>
      ) : null}

      {showCharacterCatalog ? (
        <div className="space-y-3" data-saga-hub-character-catalog>
          <SagaWorkspaceCatalogSection
            sagaPublicId={sagaPublicId}
            section="characters"
            onNavigate={onNavigate}
          />
        </div>
      ) : null}
    </SagaWorkspaceChrome>
  );
}
