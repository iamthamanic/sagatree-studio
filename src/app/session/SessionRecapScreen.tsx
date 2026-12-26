/**
 * SessionRecapScreen — Audience-safe Recap + next-session CTA (#492 / #572).
 * Location: src/app/session/SessionRecapScreen.tsx
 *
 * Prefers persisted session_recaps when completed; GM creates next same-saga session.
 */
import { Button } from '../../shared/ui/button';
import { AdaptivePage } from '../../shared/ui/adaptive';
import { useLocale } from '../../lib/i18n';
import { pathForSagaSection, pathForSessionPhase } from '../shell';
import { useSessionPrepareRecap } from './hooks/useSessionPrepareRecap';
import { EpisodeSummaryPanel } from './EpisodeSummaryPanel';
import { SessionRecapPromoteActions } from './SessionRecapPromoteActions';

type SessionRecapScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
  onNavigate: (path: string) => void;
};

export function SessionRecapScreen({
  sagaPublicId,
  sessionPublicId,
  onNavigateHome,
  onNavigate,
}: SessionRecapScreenProps) {
  const { t } = useLocale();
  const { model, isLoading, error, isCreatingNext, createNextSession, refresh } =
    useSessionPrepareRecap({
      sagaPublicId,
      sessionPublicId,
    });

  const handlePrimary = async () => {
    if (!model) return;
    if (model.recapCta.kind === 'next-session') {
      const created = await createNextSession();
      if (created) {
        onNavigate(
          pathForSessionPhase(created.sagaPublicId, created.sessionPublicId, 'prepare'),
        );
      }
      return;
    }
    if (model.recapCta.kind === 'saga') {
      onNavigate(pathForSagaSection(sagaPublicId, 'overview'));
      return;
    }
    onNavigateHome();
  };

  return (
    <AdaptivePage className="h-full w-full min-h-[50vh]">
      <div
        className="mx-auto flex h-full min-h-[50vh] max-w-3xl flex-col gap-4 overflow-y-auto p-4 sm:p-6"
        data-au-surface="session-recap"
        data-session-recap="v1"
      >
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t('sagaSession.session.recap.eyebrow')}
            </p>
            <h1 className="text-2xl font-semibold text-foreground">
              {model?.summary.sessionName ?? t('sagaSession.session.recap.titleFallback')}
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
            {t('sagaSession.session.recap.loading')}
          </p>
        ) : null}

        {error ? (
          <p className="text-sm text-destructive" role="alert" data-session-recap-error>
            {error}
          </p>
        ) : null}

        {model ? (
          <>
            <section
              className="rounded-lg border border-border bg-card/40 p-4"
              data-session-recap-meta
            >
              <h2 className="text-sm font-medium">
                {t('sagaSession.session.recap.summaryHeading')}
              </h2>
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.common.statusLabel')}
                  </dt>
                  <dd data-session-recap-status>
                    {model.status === 'scheduled'
                      ? t('sagaSession.prepare.status.scheduled')
                      : model.status === 'waiting'
                        ? t('sagaSession.prepare.status.waiting')
                        : model.status === 'active'
                          ? t('sagaSession.prepare.status.active')
                          : model.status === 'paused'
                            ? t('sagaSession.prepare.status.paused')
                            : model.status === 'completed'
                              ? t('sagaSession.prepare.status.completed')
                              : model.status === 'cancelled'
                                ? t('sagaSession.prepare.status.cancelled')
                                : model.summary.statusLabelDe}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.common.participantsLabel')}
                  </dt>
                  <dd>{model.summary.playerCount}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t('sagaSession.session.recap.flagsLabel')}
                  </dt>
                  <dd data-session-recap-flag-count>{model.flagCount}</dd>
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
            </section>

            <EpisodeSummaryPanel
              sessionId={model.summary.sessionId}
              isGm={model.selfRole === 'gamemaster'}
              playerSummaryText={model.summaryText}
            />

            <section
              className="rounded-lg border border-border bg-card/40 p-4"
              data-session-recap-roster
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

            <section
              className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
              data-session-recap-actions
            >
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() =>
                  onNavigate(pathForSagaSection(sagaPublicId, 'overview'))
                }
                data-session-recap-saga
              >
                {t('sagaSession.session.recap.toSaga')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                onClick={() => void refresh()}
                data-session-recap-refresh
              >
                {t('sagaSession.session.common.refresh')}
              </Button>
            </section>
          </>
        ) : null}

        <section
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          data-session-recap-actions-shell
        >
          <Button
            type="button"
            className="min-h-11"
            disabled={!model || isCreatingNext}
            onClick={() => void handlePrimary()}
            data-session-recap-primary
          >
            {isCreatingNext
              ? t('sagaSession.session.recap.creatingNext')
              : model?.recapCta.kind === 'next-session'
                ? t('sagaSession.prepare.cta.nextSession')
                : t('sagaSession.session.recap.toSaga')}
          </Button>
        </section>

        <section
          className="rounded-lg border border-border bg-card/40 p-4"
          data-session-recap-highlights
        >
          <h2 className="text-sm font-medium">
            {t('sagaSession.session.recap.highlightsHeading')}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('sagaSession.session.recap.highlightsHint')}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {(model?.highlights ?? [
              {
                id: 'pending',
                kind: 'empty',
                summary: t('sagaSession.session.recap.eventsLoading'),
              },
            ]).map((h) => (
              <li
                key={h.id}
                className="rounded-md border border-border/50 px-3 py-2"
                data-session-recap-highlight={h.kind}
              >
                <span className="text-xs uppercase tracking-wide text-muted-foreground">
                  {h.kind}
                </span>
                <p>{h.summary}</p>
                {model?.selfRole === 'gamemaster' && model.summary.sessionId ? (
                  <SessionRecapPromoteActions
                    sessionId={model.summary.sessionId}
                    highlight={h}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdaptivePage>
  );
}
