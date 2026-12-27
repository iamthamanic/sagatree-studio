/**
 * SessionResourceScreen — foundation shell for Saga session lifecycle / live views (#276/#301/#492).
 * Location: src/app/session/SessionResourceScreen.tsx
 */
import { Button } from '../../shared/ui/button';
import { useLocale, type TranslationKey, type TranslationParams } from '../../lib/i18n';
import { DirectorControlRoomScreen } from './DirectorControlRoomScreen';
import { GamemasterLiveScreen } from './GamemasterLiveScreen';
import { PlayerLiveScreen } from './PlayerLiveScreen';
import { PlayerCharacterResolve } from './PlayerCharacterResolve';
import { ViewerLiveScreen } from './ViewerLiveScreen';
import { SessionLobbyScreen } from './SessionLobbyScreen';
import { SessionPrepareScreen } from './SessionPrepareScreen';
import { SessionRecapScreen } from './SessionRecapScreen';
import { SessionAutoPhaseRedirect } from './SessionAutoPhaseRedirect';
import { ProgramDisplayShell } from './program/ProgramDisplayShell';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import type { LiveViewId, SessionPhaseRouteId } from '../shell';

type SessionResourceScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  phase?: SessionPhaseRouteId;
  liveView?: LiveViewId;
  characterPublicId?: string | null;
  onNavigateHome: () => void;
  onNavigate?: (path: string) => void;
};

function defaultNavigate(path: string): void {
  if (typeof window !== 'undefined') {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function SessionResourceScreen({
  sagaPublicId,
  sessionPublicId,
  phase = 'auto',
  liveView,
  characterPublicId,
  onNavigateHome,
  onNavigate,
}: SessionResourceScreenProps) {
  const { t } = useLocale();
  const navigate = onNavigate ?? defaultNavigate;

  if (phase === 'auto' && !liveView) {
    return (
      <SessionAutoPhaseRedirect
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (phase === 'prepare' && !liveView) {
    return (
      <SessionPrepareScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
        onNavigate={navigate}
      />
    );
  }

  if (phase === 'recap' && !liveView) {
    return (
      <SessionRecapScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
        onNavigate={navigate}
      />
    );
  }

  if (phase === 'lobby' && !liveView) {
    return (
      <SessionLobbyScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
        onNavigate={navigate}
      />
    );
  }
  if (liveView === 'gamemaster') {
    return (
      <GamemasterLiveScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (liveView === 'player-resolve') {
    return (
      <PlayerCharacterResolve
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (liveView === 'player') {
    return (
      <PlayerLiveScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        characterPublicId={characterPublicId ?? null}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (liveView === 'viewer') {
    return (
      <ViewerLiveScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (liveView === 'director') {
    return (
      <DirectorControlRoomScreen
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  if (liveView === 'display') {
    return (
      <SessionDisplayView
        sagaPublicId={sagaPublicId}
        sessionPublicId={sessionPublicId}
      />
    );
  }

  const title = liveView
    ? liveViewLabel(t, liveView, characterPublicId)
    : phaseLabel(t, phase);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {t('sagaSession.session.common.sessionLabel')}
      </p>
      <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">{t('sagaSession.session.resource.sagaLabel')}</dt>
          <dd className="font-mono">{sagaPublicId}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            {t('sagaSession.session.common.sessionLabel')}
          </dt>
          <dd className="font-mono">{sessionPublicId}</dd>
        </div>
        {characterPublicId ? (
          <div>
            <dt className="text-muted-foreground">
              {t('sagaSession.session.resource.characterLabel')}
            </dt>
            <dd className="font-mono">{characterPublicId}</dd>
          </div>
        ) : null}
      </dl>
      <p className="text-sm text-muted-foreground">
        {t('sagaSession.session.resource.disclaimer')}
      </p>
      <Button variant="ghost" className="self-start" onClick={onNavigateHome}>
        {t('workspace.saga.back')}
      </Button>
    </div>
  );
}

/**
 * SessionDisplayView — control-free Program Output display runtime (#365).
 * Location: colocated in SessionResourceScreen.tsx
 * URL alone grants no access; chrome/controls intentionally omitted.
 */
function SessionDisplayView({
  sagaPublicId,
  sessionPublicId,
}: {
  sagaPublicId: string;
  sessionPublicId: string;
}) {
  const { readModel, solavisStage, isLoading, error } = useProgramPresentation({
    sagaPublicId,
    sessionPublicId,
  });

  return (
    <ProgramDisplayShell
      readModel={readModel}
      isLoading={isLoading}
      error={error}
      solavisStage={solavisStage}
    />
  );
}

type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;

function phaseLabel(t: TranslateFn, phase: SessionPhaseRouteId): string {
  switch (phase) {
    case 'prepare':
      return t('sagaSession.session.resource.phasePrepare');
    case 'lobby':
      return t('sagaSession.session.resource.phaseLobby');
    case 'live':
      return t('sagaSession.session.resource.phaseLive');
    case 'recap':
      return t('sagaSession.session.resource.phaseRecap');
    case 'auto':
      return t('sagaSession.session.resource.phaseAuto');
  }
}

function liveViewLabel(
  t: TranslateFn,
  liveView: LiveViewId,
  characterPublicId?: string | null,
): string {
  switch (liveView) {
    case 'gamemaster':
      return t('sagaSession.session.resource.liveGamemaster');
    case 'player':
      return characterPublicId
        ? t('sagaSession.session.resource.livePlayerWithId', { id: characterPublicId })
        : t('sagaSession.session.resource.livePlayer');
    case 'player-resolve':
      return t('sagaSession.session.resource.livePlayerResolve');
    case 'display':
      return t('sagaSession.session.resource.liveDisplay');
    case 'viewer':
      return t('sagaSession.session.resource.liveViewer');
    case 'director':
      return t('sagaSession.session.resource.liveDirector');
  }
}
