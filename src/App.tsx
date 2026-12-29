/**
 * App — composition root: AuthGate, Layout, History routing (#133/#276), lazy views.
 * Location: src/App.tsx
 *
 * App-area imports must go through each area's public barrel (`app/<area>`) or
 * heavy screen entry (`app/<area>/root`) — enforced by architecture-boundary-check.
 */
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { AuthProvider } from './lib/auth-context';
import { I18nProvider } from './lib/i18n';
import { ThemeProvider } from './lib/theme-provider';
import { AuthGate, Layout, ViewLoadingFallback, useAppLocation } from './app/shell';
import { DownloadScreen, PublicAppGate } from './app/download';
import { Dashboard } from './app/dashboard';
import { Toaster } from './shared/ui/sonner';
const ItemWorkbenchScreen = lazy(() =>
  import('./app/items').then((module) => ({ default: module.ItemWorkbenchScreen })),
);
const NotFoundPlaceholder = lazy(() =>
  import('./app/items').then((module) => ({ default: module.NotFoundPlaceholder })),
);
const LookCreateScreen = lazy(() =>
  import('./app/look').then((module) => ({ default: module.LookCreateScreen })),
);
const LookEditScreen = lazy(() =>
  import('./app/look').then((module) => ({ default: module.LookEditScreen })),
);
const NpcCreatureCreateScreen = lazy(() =>
  import('./app/npc-creature').then((module) => ({ default: module.NpcCreatureCreateScreen })),
);
const NpcCreatureEditorScreen = lazy(() =>
  import('./app/npc-creature').then((module) => ({ default: module.NpcCreatureEditorScreen })),
);
const SagaResourceScreen = lazy(() =>
  import('./app/project').then((module) => ({ default: module.SagaResourceScreen })),
);
const SagaEditorScreen = lazy(() =>
  import('./app/saga').then((module) => ({ default: module.SagaEditorScreen })),
);
const SessionResourceScreen = lazy(() =>
  import('./app/session').then((module) => ({ default: module.SessionResourceScreen })),
);
const WorldAtlasScreen = lazy(() =>
  import('./app/world').then((module) => ({ default: module.WorldAtlasScreen })),
);
import {
  assertPlayerNotRoutedToGamemaster,
  resolveCanonicalLiveEntry,
} from './domains/session/contracts/session-entry-routing';
import { resolveCanonicalLobbyEntry } from './domains/session/contracts/session-lobby';
import { takeInviteReturnPath } from './domains/session/contracts/session-invite';

const CharacterEditor = lazy(() =>
  import('./app/character/root').then((module) => ({ default: module.CharacterEditor })),
);
const GamemasterPanel = lazy(() =>
  import('./app/session').then((module) => ({ default: module.GamemasterPanel })),
);
const Marketplace = lazy(() =>
  import('./app/marketplace').then((module) => ({ default: module.Marketplace })),
);
const ProjectJoin = lazy(() =>
  import('./app/project').then((module) => ({ default: module.ProjectJoin })),
);
const SessionJoin = lazy(() =>
  import('./app/session').then((module) => ({ default: module.SessionJoin })),
);
const SessionInviteResolve = lazy(() =>
  import('./app/session').then((module) => ({ default: module.SessionInviteResolve })),
);
const Library = lazy(() =>
  import('./app/library/root').then((module) => ({ default: module.Library })),
);
const HomebrewPackEditorScreen = lazy(() =>
  import('./app/library/root').then((module) => ({ default: module.HomebrewPackEditorScreen })),
);
const Profile = lazy(() =>
  import('./app/profile').then((module) => ({ default: module.Profile })),
);
const RulesetsTest = lazy(() =>
  import('./app/rulesets').then((module) => ({ default: module.RulesetsTest })),
);

if (import.meta.env.DEV) {
  void import('./lib/devtrack').then(({ initDevTrack }) => initDevTrack());
}

function LazyView({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ViewLoadingFallback />}>{children}</Suspense>;
}

function CharacterEditorView() {
  // Capture edit / promotion id once per mount so clearing sessionStorage after hydrate
  // does not remount the editor mid-load.
  const [mountKey] = useState(() => {
    if (typeof sessionStorage === 'undefined') return 'new-character';
    const editId = sessionStorage.getItem('sagatree:character-edit-id');
    if (editId) return editId;
    const promotion = sessionStorage.getItem('sagatree:npc-promotion');
    if (promotion) return `npc-promotion:${promotion.length}`;
    return 'new-character';
  });
  return (
    <LazyView>
      <CharacterEditor key={mountKey} />
    </LazyView>
  );
}

function AppShell() {
  const {
    currentView,
    itemId,
    createTypeSlug,
    lookId,
    sagaDefinitionId,
    npcCreatureDefinitionId,
    search,
    pathname,
    route,
    navigateToView,
    navigateToPath,
    navigateToItem,
    navigateToItemCreateType,
    navigateToLookCreate,
    navigateToLookEdit,
    navigateToNpcCreatureCreate,
    navigateToNpcCreatureEdit,
    navigateToWorldAtlas,
    navigateToSagaDefinitionEdit,
    navigateToSessionLive,
    navigateToSessionPhase,
    worldPublicId,
    homebrewPackPublicId,
  } = useAppLocation();

  const handleNavigate = (view: string) => {
    if (view.startsWith('/')) {
      navigateToPath(view);
      return;
    }
    navigateToView(view);
  };

  useEffect(() => {
    const inviteReturn = takeInviteReturnPath();
    if (inviteReturn) {
      navigateToPath(inviteReturn);
    }
  }, [navigateToPath]);

  const layoutView =
    currentView === 'item-create'
    || currentView === 'item-detail'
    || currentView === 'look-create'
    || currentView === 'look-edit'
    || currentView === 'npc-creature-create'
    || currentView === 'npc-creature-edit'
    || currentView === 'world-atlas'
    || currentView === 'homebrew-edit'
    || currentView === 'saga-list'
    || currentView === 'saga-new'
    || currentView === 'saga-section'
    || currentView === 'saga-definition-create'
    || currentView === 'saga-definition-edit'
    || currentView === 'session-phase'
    || currentView === 'session-live'
    || currentView === 'session-invite'
    || currentView === 'character-public'
      ? (currentView.startsWith('saga') || currentView.startsWith('session')
        ? 'dashboard'
        : currentView === 'character-public'
          ? 'character-editor'
          : 'library')
      : currentView;

  const renderView = () => {
    switch (currentView) {
      case 'dashboard':
        return <Dashboard onNavigate={handleNavigate} />;
      case 'character-editor':
        return <CharacterEditorView />;
      case 'character-public':
        return <CharacterEditorView />;
      case 'adventure-editor':
        // Compatibility route — canonical navigation is /sagas/:sagaPublicId/**
        return (
          <LazyView>
            <SagaResourceScreen
              mode="list"
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        );
      case 'gamemaster':
        // Compatibility route — canonical is /sagas/.../live/gamemaster
        return (
          <LazyView>
            <GamemasterPanel />
          </LazyView>
        );
      case 'marketplace':
        return (
          <LazyView>
            <Marketplace />
          </LazyView>
        );
      case 'library':
        return (
          <LazyView>
            <Library
              pathname={pathname}
              onNavigate={handleNavigate}
              onNavigateToItem={navigateToItem}
              onNavigateToLookCreate={navigateToLookCreate}
              onNavigateToLookEdit={navigateToLookEdit}
              onNavigateToNpcCreate={navigateToNpcCreatureCreate}
              onNavigateToNpcEdit={navigateToNpcCreatureEdit}
              onNavigateToCharacterEditor={() => handleNavigate('character-editor')}
            />
          </LazyView>
        );
      case 'profile':
        return (
          <LazyView>
            <Profile />
          </LazyView>
        );
      case 'join':
        return (
          <LazyView>
            <ProjectJoin
              onBack={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        );
      case 'session-join':
        return (
          <LazyView>
            <SessionJoin
              onBack={() => handleNavigate('dashboard')}
              onJoinAsGM={(sessionId, meta) => {
                const decision = resolveCanonicalLobbyEntry({
                  role: 'gamemaster',
                  sagaPublicId: meta?.sagaPublicId ?? null,
                  sessionPublicId: meta?.sessionPublicId ?? null,
                });
                if (decision.kind === 'lobby') {
                  navigateToSessionPhase(
                    decision.sagaPublicId,
                    decision.sessionPublicId,
                    'lobby',
                  );
                  return;
                }
                // Fallback: legacy live if lobby IDs incomplete (should be rare)
                const live = resolveCanonicalLiveEntry({
                  role: 'gamemaster',
                  sagaPublicId: meta?.sagaPublicId ?? null,
                  sessionPublicId: meta?.sessionPublicId ?? null,
                });
                if (live.kind === 'live') {
                  navigateToSessionLive(
                    live.sagaPublicId,
                    live.sessionPublicId,
                    live.liveView,
                  );
                  return;
                }
                console.warn(
                  '[app] GM join missing public IDs; staying on session-join',
                  {
                    sessionId,
                    reason:
                      decision.kind === 'unauthorized'
                        ? decision.reason
                        : 'lobby_unavailable',
                  },
                );
              }}
              onJoinAsPlayer={(sessionId, code, meta) => {
                const decision = resolveCanonicalLobbyEntry({
                  role: 'player',
                  sagaPublicId: meta?.sagaPublicId ?? null,
                  sessionPublicId: meta?.sessionPublicId ?? null,
                });
                if (decision.kind === 'lobby') {
                  navigateToSessionPhase(
                    decision.sagaPublicId,
                    decision.sessionPublicId,
                    'lobby',
                  );
                  return;
                }
                const live = resolveCanonicalLiveEntry({
                  role: 'player',
                  sagaPublicId: meta?.sagaPublicId ?? null,
                  sessionPublicId: meta?.sessionPublicId ?? null,
                });
                if (live.kind === 'live') {
                  assertPlayerNotRoutedToGamemaster('player', live.liveView);
                  navigateToSessionLive(
                    live.sagaPublicId,
                    live.sessionPublicId,
                    live.liveView,
                    meta?.characterPublicId ?? undefined,
                  );
                  return;
                }
                console.warn(
                  '[app] player join missing public IDs; staying on session-join',
                  { sessionId, code },
                );
              }}
              onNavigateToCharacterEditor={() => handleNavigate('character-editor')}
            />
          </LazyView>
        );
      case 'session-invite':
        return (
          <LazyView>
            <SessionInviteResolve
              onNavigate={handleNavigate}
              onNavigateHome={() => handleNavigate('dashboard')}
            />
          </LazyView>
        );
      case 'rulesets-test':
        return (
          <LazyView>
            <RulesetsTest />
          </LazyView>
        );
      case 'item-create':
        return (
          <LazyView>
            <ItemWorkbenchScreen
              key={createTypeSlug ?? 'picker'}
              route="create"
              createTypeSlug={createTypeSlug}
              onBack={() => handleNavigate('library')}
              onNavigateToItem={(id) => navigateToItem(id, { replace: true })}
              onNavigateToCreateType={(slug) => navigateToItemCreateType(slug, { replace: true })}
            />
          </LazyView>
        );
      case 'item-detail':
        return (
          <LazyView>
            <ItemWorkbenchScreen
              route="detail"
              itemId={itemId}
              onBack={() => handleNavigate('library')}
              onNavigateToItem={(id) => navigateToItem(id, { replace: true })}
            />
          </LazyView>
        );
      case 'look-create':
        return (
          <LazyView>
            <LookCreateScreen
              onBack={() => handleNavigate('library')}
              onCreated={(id) => navigateToLookEdit(id, { replace: true })}
            />
          </LazyView>
        );
      case 'look-edit':
        return (
          <LazyView>
            <LookEditScreen
              key={lookId ?? 'missing'}
              lookId={lookId ?? ''}
              onBack={() => {
                void import('./app/look')
                  .then(({ takeLookEditorReturnPath }) => {
                    handleNavigate(takeLookEditorReturnPath() ?? 'library');
                  })
                  .catch(() => {
                    handleNavigate('library');
                  });
              }}
              onNavigateToLookEdit={(id) => navigateToLookEdit(id, { replace: true })}
            />
          </LazyView>
        );
      case 'npc-creature-create':
        return (
          <LazyView>
            <NpcCreatureCreateScreen
              onBack={() => handleNavigate('library')}
              onCreated={(id) => navigateToNpcCreatureEdit(id, { replace: true })}
              onNavigateToCharacterEditor={() => handleNavigate('character-editor')}
            />
          </LazyView>
        );
      case 'npc-creature-edit':
        return (
          <LazyView>
            <NpcCreatureEditorScreen
              key={npcCreatureDefinitionId ?? 'missing'}
              definitionId={npcCreatureDefinitionId ?? ''}
              onBack={() => handleNavigate('library')}
            />
          </LazyView>
        );
      case 'world-atlas':
        return (
          <LazyView>
            <WorldAtlasScreen
              key={worldPublicId ?? 'missing'}
              worldPublicId={worldPublicId ?? ''}
              onBack={() => handleNavigate('/library/worlds')}
            />
          </LazyView>
        );
      case 'homebrew-edit':
        return (
          <LazyView>
            <HomebrewPackEditorScreen
              key={homebrewPackPublicId ?? 'missing'}
              packPublicId={homebrewPackPublicId ?? ''}
              onBack={() => handleNavigate('/library/homebrew')}
            />
          </LazyView>
        );
      case 'saga-list':
        return (
          <LazyView>
            <SagaResourceScreen
              mode="list"
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        );
      case 'saga-new':
        return (
          <LazyView>
            <SagaResourceScreen
              mode="new"
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        );
      case 'saga-section':
        return (
          <LazyView>
            <SagaResourceScreen
              mode="section"
              sagaPublicId={route.kind === 'saga-section' ? route.sagaPublicId : null}
              section={route.kind === 'saga-section' ? route.section : 'overview'}
              lorePane={route.kind === 'saga-section' ? route.lorePane ?? 'wiki' : 'wiki'}
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        );
      case 'saga-definition-create':
        return (
          <LazyView>
            <SagaEditorScreen
              mode="create"
              sagaId={null}
              onBack={() => handleNavigate('library')}
              onNavigateToEditor={(id) => navigateToSagaDefinitionEdit(id, { replace: true })}
            />
          </LazyView>
        );
      case 'saga-definition-edit':
        return (
          <LazyView>
            <SagaEditorScreen
              key={sagaDefinitionId ?? 'missing'}
              mode="edit"
              sagaId={sagaDefinitionId}
              onBack={() => handleNavigate('library')}
              onNavigateToEditor={(id) => navigateToSagaDefinitionEdit(id, { replace: true })}
            />
          </LazyView>
        );
      case 'session-phase':
        return route.kind === 'session-phase' ? (
          <LazyView>
            <SessionResourceScreen
              sagaPublicId={route.sagaPublicId}
              sessionPublicId={route.sessionPublicId}
              phase={route.phase}
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        ) : null;
      case 'session-live':
        return route.kind === 'session-live' ? (
          <LazyView>
            <SessionResourceScreen
              sagaPublicId={route.sagaPublicId}
              sessionPublicId={route.sessionPublicId}
              liveView={route.liveView}
              characterPublicId={route.characterPublicId}
              onNavigateHome={() => handleNavigate('dashboard')}
              onNavigate={handleNavigate}
            />
          </LazyView>
        ) : null;
      case 'download':
        // Prefer PublicAppGate for unauthenticated visits; keep parity if routed in-shell.
        return <DownloadScreen />;
      case 'not-found':
        return (
          <LazyView>
            <NotFoundPlaceholder
              attemptedPath={route.kind === 'not-found' ? route.attemptedPath : '/'}
              onHome={() => handleNavigate('dashboard')}
            />
          </LazyView>
        );
      default:
        return <Dashboard onNavigate={handleNavigate} />;
    }
  };

  return (
    <Layout currentView={layoutView} onNavigate={handleNavigate}>
      {renderView()}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <I18nProvider>
          <PublicAppGate>
            <AuthGate>
              <AppShell />
            </AuthGate>
          </PublicAppGate>
          <Toaster />
        </I18nProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
