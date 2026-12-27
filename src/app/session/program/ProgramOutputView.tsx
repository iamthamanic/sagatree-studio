/**
 * ProgramOutputView — control-free Program Output composition (#365).
 * Location: src/app/session/program/ProgramOutputView.tsx
 */
import type { ProgramPresentationReadModel } from '../../../domains/session/presentation/program-presentation';
import type { SolavisStageSnapshot } from '../../../infrastructure/solavis-engine';
import { useLocale } from '../../../lib/i18n';
import { SharedScenePresentationView } from '../SharedScenePresentationView';
import { SolavisProgramStageBanner } from './SolavisProgramStageBanner';
import { useSolavisLiveStage } from './useSolavisLiveStage';

type ProgramOutputViewProps = {
  readModel: ProgramPresentationReadModel | null;
  isLoading?: boolean;
  error?: string | null;
  solavisStage?: SolavisStageSnapshot | null;
};

/**
 * Renders presentation-safe program content only (no private controls).
 */
export function ProgramOutputView({
  readModel,
  isLoading = false,
  error = null,
  solavisStage = null,
}: ProgramOutputViewProps) {
  const { t } = useLocale();
  const liveStage = useSolavisLiveStage(solavisStage);

  if (isLoading) {
    return (
      <div
        className="flex h-full items-center justify-center text-sm text-muted-foreground"
        data-program-output="loading"
        role="status"
      >
        {t('sagaSession.program.output.loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground"
        data-program-output="error"
        role="alert"
      >
        {t('sagaSession.program.output.error')}
      </div>
    );
  }

  if (!readModel) {
    return (
      <div
        className="flex h-full items-center justify-center text-sm text-muted-foreground"
        data-program-output="empty"
      >
        {t('sagaSession.program.output.empty')}
      </div>
    );
  }

  const { program, scene, status } = readModel;
  const vignetteStrength = liveStage.moodFrame?.postFx.vignetteStrength ?? 0;
  // Map live interpolated camera FOV (34–50 deg) to subtle framing zoom inside 2D Program stage.
  const fovDeg = liveStage.cameraPose?.fovDeg ?? 46;
  const stageScale = Number(Math.max(1, Math.min(1.08, 46 / Math.max(30, fovDeg))).toFixed(3));

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
      style={
        liveStage.moodFrame
          ? {
              boxShadow: `inset 0 0 90px rgba(0, 0, 0, ${vignetteStrength.toFixed(2)})`,
            }
          : undefined
      }
      data-program-output="v1"
      data-program-status={status}
      data-program-source={program.source.kind}
      data-program-layout={program.layout.kind}
      data-program-revision={String(program.programRevision)}
      data-solavis-live-fov={String(Math.round(fovDeg))}
    >
      <SolavisProgramStageBanner
        stage={liveStage.safeStage ?? solavisStage}
        moodFrame={liveStage.moodFrame}
        audioMuted={liveStage.audioMuted}
        onToggleAudio={liveStage.safeStage ? liveStage.toggleAudio : undefined}
      />
      <div
        className="flex min-h-0 flex-1 flex-col transition-transform duration-300 motion-reduce:transition-none"
        style={stageScale > 1 ? { transform: `scale(${stageScale})`, transformOrigin: 'center center' } : undefined}
      >
      {program.overlay?.kind === 'title' ? (
        <p
          className="pointer-events-none absolute left-4 top-4 z-10 max-w-[80%] truncate text-sm font-medium text-foreground/90 drop-shadow"
          data-program-overlay="title"
        >
          {program.overlay.text}
        </p>
      ) : null}

      {program.source.kind === 'look' ? (
        <div
          className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground"
          data-program-fallback="look-neutral"
        >
          {t('sagaSession.program.output.lookUnavailable')}
        </div>
      ) : null}

      {program.source.kind === 'neutral' ? (
        <div
          className="flex h-full items-center justify-center text-sm text-muted-foreground"
          data-program-source-neutral
        >
          {t('sagaSession.program.output.neutralReady')}
        </div>
      ) : null}

      {program.source.kind === 'shared-scene' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">
          <SharedScenePresentationView presentation={scene} />
        </div>
      ) : null}
      </div>
    </div>
  );
}
