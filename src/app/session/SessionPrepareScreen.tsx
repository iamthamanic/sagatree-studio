/**
 * SessionPrepareScreen — Product Prepare surface before Lobby/Live (#492 / #578).
 * Location: src/app/session/SessionPrepareScreen.tsx
 *
 * Context → Zwischen den Sessions / Der Bote → Invite/Lobby CTA.
 */
import { Button } from '../../shared/ui/button';
import { AdaptivePage } from '../../shared/ui/adaptive';
import { useLocale } from '../../lib/i18n';
import { pathForSessionLobby } from '../../domains/session/contracts/session-lobby';
import { pathForSessionLive, pathForSessionPhase } from '../shell';
import { SessionInviteShareButton } from './SessionInviteShareButton';
import { SagaBetweenSessionsSection } from './SagaBetweenSessionsSection';
import { SagaBotePanel } from './SagaBotePanel';
import { useSessionPrepareRecap } from './hooks/useSessionPrepareRecap';

type SessionPrepareScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
  onNavigate: (path: string) => void;
};

export function SessionPrepareScreen({
  sagaPublicId,
  sessionPublicId,
  onNavigateHome,
  onNavigate,
}: SessionPrepareScreenProps) {
  const { t } = useLocale();
  const { model, isLoading, error, refresh } = useSessionPrepareRecap({
    sagaPublicId,
    sessionPublicId,
  });

  const sessionStatusLabel = (status: string, fallback: string): string => {
    switch (status) {
      case 'scheduled': return t('sagaSession.prepare.status.scheduled');
      case 'waiting': return t('sagaSession.prepare.status.waiting');
      case 'active': return t('sagaSession.prepare.status.active');
      case 'paused': return t('sagaSession.prepare.status.paused');
      case 'completed': return t('sagaSession.prepare.status.completed');
      case 'cancelled': return t('sagaSession.prepare.status.cancelled');
      default: return fallback;
    }
  };

  const prepareCtaLabel = (): string => {
    if (!model) return t('sagaSession.session.prepare.toLobbyFallback');
    if (model.prepareCta.kind === 'live-resume') {
      return model.selfRole === 'gamemaster'
        ? t('sagaSession.prepare.cta.resumeLiveGm')
        : t('sagaSession.prepare.cta.toLiveSession');
    }
    if (model.prepareCta.kind === 'lobby') {
      return model.selfRole === 'gamemaster'
        ? t('sagaSession.prepare.cta.toLobby')
        : t('sagaSession.prepare.cta.openLobby');
    }
    return model.prepareCta.labelDe;
  };

  const handlePrimary = () => {
    if (!model) return;
    if (model.prepareCta.kind === 'live-resume') {
      if (model.selfRole === 'gamemaster') {
        onNavigate(pathForSessionLive(sagaPublicId, sessionPublicId, 'gamemaster'));
        return;
      }
      onNavigate(pathForSessionPhase(sagaPublicId, sessionPublicId, 'live'));
      return;
    }
    onNavigate(pathForSessionLobby(sagaPublicId, sessionPublicId));
  };

  return (
    <AdaptivePage className="h-full w-full min-h-[50vh]">
      <div
        className="mx-auto flex h-full min-h-[50vh] max-w-3xl flex-col gap-4 overflow-y-auto p-4 sm:p-6"
        data-au-surface="session-prepare"
        data-session-prepare="v1"
      >
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t('sagaSession.session.prepare.eyebrow')}
            </p>
            <h1 className="text-2xl font-semibold text-foreground">
              {model?.summary.sessionName ?? t('sagaSession.session.prepare.titleFallback')}
            </h1>
            {model?.summary.sagaName ? (
              <p className="text-sm text-muted-foreground">{model.summary.sagaName}</p>
            ) : null}
          </div>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onNavigateHome}>
            {t('workspace.saga.back')}
          </Button>
        </header>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">
            {t('sagaSession.session.prepare.loading')}
          </p>
        ) : null}

        {error ? (
          <p className="text-sm text-destructive" role="alert" data-session-prepare-error>
            {error}
          </p>
        ) : null}

        {model ? (
          <>
            <section
              className="rounded-lg border border-border bg-card/40 p-4"
              data-session-prepare-meta
            >
              <h2 className="text-sm font-medium">
                {t('sagaSession.session.prepare.contextHeading')}
              </h2>
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.common.statusLabel')}
                  </dt>
                  <dd data-session-prepare-status>
                    {sessionStatusLabel(model.status, model.summary.statusLabelDe)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.common.participantsLabel')}
                  </dt>
                  <dd data-session-prepare-player-count>{model.summary.playerCount}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.prepare.codeLabel')}
                  </dt>
                  <dd className="font-mono" data-session-prepare-code>
                    {model.summary.code || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.common.roleLabel')}
                  </dt>
                  <dd>
                    {model.selfRole === 'gamemaster'
                      ? t('sagaSession.session.common.roleGamemaster')
                      : model.selfRole === 'player'
                        ? t('sagaSession.session.common.rolePlayer')
                        : t('sagaSession.session.common.roleViewer')}
                  </dd>
                </div>
              </dl>
              {model.definitionRef ? (
                <p className="mt-3 text-xs text-muted-foreground" data-session-prepare-adventure>
                  {t('sagaSession.session.prepare.adventurePrefix', {
                    ref: model.definitionRef,
                  })}
                </p>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  {t('sagaSession.session.prepare.noAdventureHint')}
                </p>
              )}
            </section>

            <section
              className="rounded-lg border border-border bg-card/40 p-4"
              data-session-prepare-roster
            >
              <h2 className="text-sm font-medium">
                {t('sagaSession.session.common.participantsLabel')}
              </h2>
              <ul className="mt-2 space-y-2 text-sm">
                {model.roster.map((m) => (
                  <li
                    key={`${m.userId}-${m.role}`}
                    className="flex flex-wrap justify-between gap-2 border-b border-border/40 pb-2 last:border-0"
                  >
                    <span>
                      {m.displayName}
                      {m.characterName ? ` · ${m.characterName}` : ''}
                    </span>
                    <span className="text-muted-foreground">
                      {m.role === 'gamemaster'
                        ? t('sagaSession.session.common.roleGmShort')
                        : t('sagaSession.session.common.rolePlayer')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <SagaBetweenSessionsSection
              sessionId={model.summary.sessionId}
              isGm={model.selfRole === 'gamemaster'}
              worldDay={model.worldDay}
              openDeadlines={model.openDeadlines}
            />

            <SagaBotePanel lines={model.boteLines} />

            <section
              className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
              data-session-prepare-actions
            >
              {model.selfRole === 'gamemaster' ? (
                <SessionInviteShareButton
                  sessionId={model.summary.sessionId}
                  className="min-h-11"
                  label={t('sagaSession.session.invite.copyButton')}
                />
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void refresh()}
                data-session-prepare-refresh
              >
                {t('sagaSession.session.common.refresh')}
              </Button>
            </section>
          </>
        ) : null}

        <section
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          data-session-prepare-actions-shell
        >
          <Button
            type="button"
            className="min-h-11"
            disabled={!model}
            onClick={handlePrimary}
            data-session-prepare-primary
          >
            {prepareCtaLabel()}
          </Button>
        </section>
      </div>
    </AdaptivePage>
  );
}
