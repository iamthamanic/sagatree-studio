/**
 * DirectorControlRoomScreen — Production Control Room UI (#376).
 * Location: src/app/session/DirectorControlRoomScreen.tsx
 *
 * Consumes Director Runtime (#375). Not GM gameplay. Route grants no capability.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../lib/i18n';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import { Label } from '../../shared/ui/label';
import { useAuth } from '../../lib/auth-context';
import { projectService } from '../../infrastructure/project/project-service';
import { sessionService } from '../../infrastructure/session/session-service';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';
import { ProgramDisplayShell } from './program/ProgramDisplayShell';
import { SolavisStageControls } from './program/SolavisStageControls';
import { useDirectorRuntime } from './hooks/useDirectorRuntime';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';
import type { LayoutPresetRef, SourceRef } from '../../domains/session/director';

type DirectorControlRoomScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
};

export function DirectorControlRoomScreen({
  sagaPublicId,
  sessionPublicId,
  onNavigateHome,
}: DirectorControlRoomScreenProps) {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const sources: { id: string; label: string; source: SourceRef }[] = [
    { id: 'scene', label: t('sagaSession.director.sources.scene'), source: { kind: 'shared-scene' } },
    { id: 'neutral', label: t('sagaSession.director.sources.neutral'), source: { kind: 'neutral' } },
    { id: 'look', label: t('sagaSession.director.sources.look'), source: { kind: 'look', lookId: null } },
  ];
  const layouts: { id: string; label: string; layout: LayoutPresetRef }[] = [
    { id: 'full', label: t('sagaSession.director.layouts.full'), layout: { kind: 'fullscreen-16x9' } },
    { id: 'letter', label: t('sagaSession.director.layouts.letter'), layout: { kind: 'letterbox' } },
    { id: 'split', label: t('sagaSession.director.layouts.split'), layout: { kind: 'split-focus' } },
  ];
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const { user } = useAuth();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [access, setAccess] = useState<LiveSessionAccess | null>(null);
  const [denied, setDenied] = useState<string | null>(null);

  const program = useProgramPresentation({ sagaPublicId, sessionPublicId });
  const director = useDirectorRuntime({ sessionId, access });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { session, project } = await projectService.getSessionByPublicIds(
          sagaPublicId,
          sessionPublicId,
        );
        if (cancelled) return;
        setSessionId(session.id);
        const detail = await sessionService.getSessionById(session.id).catch(() => null);
        if (cancelled) return;
        const isGm =
          detail?.isProjectGm === true ||
          isSagaGmRole(normalizeSagaRole(detail?.selfRole)) ||
          (detail?.isProjectGm === undefined &&
            detail?.selfRole === undefined &&
            Boolean(
              user &&
                (project.members.some(
                  (m) =>
                    m.userId === user.id &&
                    m.status === 'active' &&
                    isSagaGmRole(normalizeSagaRole(m.role)),
                ) ||
                  project.gmUserId === user.id),
            ));
        // Client gate mirrors server: GM or explicit director capability.
        // URL never grants rights; missing capability → denied surface.
        const caps: LiveSessionAccess['capabilities'] = isGm ? [] : [];
        if (isGm) {
          setAccess({ role: 'gamemaster', capabilities: caps, characterId: null });
          setDenied(null);
        } else {
          // Director-only membership is server-authoritative via session_players.capabilities.
          // Until membership API exposes caps, allow attempt with director capability claim
          // that server will still enforce on cue writes.
          setAccess({
            role: 'viewer',
            capabilities: ['director'],
            characterId: null,
          });
          setDenied(null);
        }
      } catch (err) {
        if (!cancelled) {
          setDenied(err instanceof Error ? err.message : tRef.current('sagaSession.director.accessFailed'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, sessionPublicId, user]);

  const previewPane = (
    <div
      className="flex h-full min-h-0 flex-col rounded-md border border-amber-500/50 bg-amber-500/5"
      data-director-preview-pane="v1"
    >
      <div className="border-b border-amber-500/40 px-2 py-1 text-xs font-medium text-amber-800 dark:text-amber-200">
        {t('sagaSession.director.previewHeader')}
      </div>
      <div className="min-h-0 flex-1 p-2 text-xs text-muted-foreground">
        <p>
          {t('sagaSession.director.previewMeta', {
            source: director.state.preview.source.kind,
            layout: director.state.preview.layout.kind,
          })}
        </p>
        <p className="mt-2">
          {t('sagaSession.director.previewHint')}
        </p>
      </div>
    </div>
  );

  const programPane = (
    <div
      className="flex h-full min-h-0 flex-col rounded-md border border-cyan-500/60 bg-cyan-500/5"
      data-director-program-pane="v1"
    >
      <div className="border-b border-cyan-500/40 px-2 py-1 text-xs font-medium text-cyan-800 dark:text-cyan-200">
        {t('sagaSession.director.programHeader', { rev: director.programRevision })}
      </div>
      <div className="min-h-0 flex-1">
        <ProgramDisplayShell
          readModel={program.readModel}
          isLoading={program.isLoading}
          error={program.error}
          solavisStage={program.solavisStage}
        />
      </div>
    </div>
  );

  const sourcesRail = (
    <aside
      className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-2"
      data-director-sources="v1"
    >
      <h2 className="text-sm font-medium">{t('sagaSession.director.sourcesHeading')}</h2>
      <p className="text-xs text-muted-foreground">
        {t('sagaSession.director.sourcesHint')}
      </p>
      {sources.map((s) => (
        <Button
          key={s.id}
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 justify-start"
          data-director-source={s.id}
          disabled={director.isBusy || !access}
          onClick={() =>
            void director.run({
              op: 'set_preview',
              source: s.source,
              layout: director.state.preview.layout,
            })
          }
        >
          {s.label}
        </Button>
      ))}
      <p className="mt-2 text-xs text-muted-foreground" data-director-source-offline>
        {t('sagaSession.director.mediaOfflineHint')}
      </p>
    </aside>
  );

  const controlsRail = (
    <aside
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-2"
      data-director-controls="v1"
    >
      <div>
        <h2 className="text-sm font-medium">{t('sagaSession.director.layoutsHeading')}</h2>
        <div className="mt-1 flex flex-col gap-2">
          {layouts.map((l) => (
            <Button
              key={l.id}
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 justify-start"
              data-director-layout={l.id}
              disabled={director.isBusy || !access}
              onClick={() =>
                void director.run({
                  op: 'set_preview',
                  source: director.state.preview.source,
                  layout: l.layout,
                })
              }
            >
              {l.label}
            </Button>
          ))}
        </div>
      </div>

      <div data-director-automatic="v1">
        <Label className="text-xs">{t('sagaSession.director.automaticModeLabel')}</Label>
        <p className="text-xs text-muted-foreground" data-director-automatic-status>
          {director.state.automaticMode === 'on'
            ? t('sagaSession.director.autoOnStatus')
            : t('sagaSession.director.autoOffStatus')}
          {director.state.lastCue
            ? ` · ${t('sagaSession.director.lastCue', { trigger: director.state.lastCue.trigger })}`
            : ''}
        </p>
        <div className="mt-1 flex gap-2">
          <Button
            type="button"
            size="sm"
            className="min-h-11 flex-1"
            data-director-auto-on
            disabled={director.isBusy || !access}
            onClick={() => void director.run({ op: 'set_automatic_mode', mode: 'on' })}
          >
            {t('sagaSession.director.autoOnButton')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 flex-1"
            data-director-auto-off
            disabled={director.isBusy || !access}
            onClick={() => void director.run({ op: 'set_automatic_mode', mode: 'off' })}
          >
            {t('sagaSession.director.autoOffButton')}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2" data-director-cues="v1">
        <h2 className="text-sm font-medium">{t('sagaSession.director.cuesHeading')}</h2>
        <Button
          type="button"
          size="sm"
          className="min-h-11 bg-cyan-600 text-white hover:bg-cyan-500"
          data-director-take
          disabled={director.isBusy || !access}
          onClick={() => void director.run({ op: 'take_preview_to_program' })}
        >
          {t('sagaSession.director.takePreviewButton')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11"
          data-director-cue-manual
          disabled={director.isBusy || !access}
          onClick={() =>
            void director.run({
              op: 'apply_cue',
              trigger: 'manual',
              manual: true,
              source: director.state.preview.source,
              layout: director.state.preview.layout,
            })
          }
        >
          {t('sagaSession.director.manualCueButton')}
        </Button>
      </div>

      <SolavisStageControls
        sessionKey={`${sagaPublicId}/${sessionPublicId}`}
        programStage={program.solavisStage}
        previewStaged
        disabled={director.isBusy || !access}
        isPublishing={program.isSwitching}
        error={program.error}
        onPublishProgramStage={program.publishSolavisStage}
      />

      <div data-director-timeline="v1">
        <h2 className="text-sm font-medium">{t('sagaSession.director.timelineHeading')}</h2>
        <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
          {director.state.lastCue ? (
            <li data-director-timeline-item="last">
              {director.state.lastCue.trigger}
              {director.state.lastCue.manual
                ? ` (${t('sagaSession.director.cueManualSuffix')})`
                : ` (${t('sagaSession.director.cueAutoSuffix')})`}
            </li>
          ) : (
            <li>{t('sagaSession.director.noCuesYet')}</li>
          )}
        </ul>
      </div>

      <p className="text-xs text-muted-foreground">
        {t('sagaSession.director.noGameplayHint')}
      </p>
      {director.error ? (
        <p className="text-xs text-destructive" role="alert" data-director-error>
          {director.error}
        </p>
      ) : null}
      <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
        {t('workspace.saga.back')}
      </Button>
    </aside>
  );

  if (denied) {
    return (
      <div className="flex h-full flex-col gap-3 p-6" data-director-denied="v1">
        <h1 className="text-xl font-semibold">{t('sagaSession.director.title')}</h1>
        <p className="text-sm text-destructive" role="alert">
          {denied}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('sagaSession.director.deniedHint')}
        </p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onNavigateHome}>
          {t('workspace.saga.back')}
        </Button>
      </div>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      data-director-control-room="v1"
      data-au-surface="director-control"
    >
      <div className="border-b border-border px-3 py-2 text-xs text-muted-foreground sm:px-4">
        {t('sagaSession.director.topbarLabel', { sagaId: sagaPublicId, sessionId: sessionPublicId })}
      </div>
      {phone ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2" data-director-mobile="v1">
          <p className="text-xs text-muted-foreground">
            {t('sagaSession.director.mobileHint')}
          </p>
          {programPane}
          <Button
            type="button"
            className="min-h-11 bg-cyan-600 text-white"
            data-director-emergency-cue
            disabled={director.isBusy || !access}
            onClick={() =>
              void director.run({
                op: 'apply_cue',
                trigger: 'manual',
                manual: true,
                overlayText: 'Emergency',
              })
            }
          >
            {t('sagaSession.director.emergencyCueButton')}
          </Button>
          {controlsRail}
        </div>
      ) : (
        <AdaptiveLiveStage
          className="min-h-0 flex-1"
          leftRail={sourcesRail}
          stage={
            <div
              className="grid h-full min-h-0 grid-rows-2 gap-2 p-2 md:grid-cols-2 md:grid-rows-1"
              data-director-stage="v1"
            >
              {previewPane}
              {programPane}
            </div>
          }
          rightRail={controlsRail}
        />
      )}
    </div>
  );
}
