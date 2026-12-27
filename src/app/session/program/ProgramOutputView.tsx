/**
 * ProgramOutputView — control-free Program Output composition (#365).
 * Location: src/app/session/program/ProgramOutputView.tsx
 */
import type { SharedScenePresentation } from '../../../domains/session/contracts/shared-scene-presentation';
import type { ProgramPresentationReadModel } from '../../../domains/session/presentation/program-presentation';
import {
  projectSolavisStageForAudience,
  type SolavisRevealLevel,
  type SolavisStageSnapshot,
} from '../../../infrastructure/solavis-engine';
import { useLocale } from '../../../lib/i18n';
import { SharedScenePresentationView } from '../SharedScenePresentationView';
import { SolavisProgramStageBanner } from './SolavisProgramStageBanner';
import { useSolavisLiveStage } from './useSolavisLiveStage';

function projectSceneForRevealLevel(
  scene: SharedScenePresentation | null,
  revealLevel: SolavisRevealLevel,
  silhouetteLabel: string,
): SharedScenePresentation | null {
  if (!scene || revealLevel >= 5) return scene;
  if (revealLevel <= 1) {
    return {
      ...scene,
      title: silhouetteLabel,
      locationLabel: null,
      description: null,
      backdropUrl: revealLevel === 1 ? scene.backdropUrl : null,
      visibleActors: [],
    };
  }
  if (revealLevel === 2) {
    return {
      ...scene,
      description: null,
      visibleActors: scene.visibleActors.map((a) => ({
        ...a,
        displayName: silhouetteLabel,
        portraitUrl: null,
      })),
    };
  }
  if (revealLevel === 3) {
    return {
      ...scene,
      description: null,
    };
  }
  return scene;
}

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
  // Derive disclosure level synchronously from incoming prop so L0 never flashes L5 on first paint (IV-07/IV-10).
  const effectiveStage = solavisStage
    ? projectSolavisStageForAudience(solavisStage, 'program')
    : liveStage.safeStage;
  const activeRevealLevel: SolavisRevealLevel = effectiveStage?.revealLevel ?? 5;
  const fogActive = effectiveStage !== null && activeRevealLevel < 5;
  const fogColorHex = liveStage.moodFrame?.fog.fogColorHex ?? '#0A0E17';
  const fogOpacity = effectiveStage?.fogOpacity ?? 0;
  const revealDurationMs = effectiveStage?.revealTransitionMs ?? 0;
  const revealedScene = projectSceneForRevealLevel(
    scene,
    activeRevealLevel,
    t('sagaSession.program.solavis.silhouetteLabel'),
  );
  const sceneFilterStyle =
    activeRevealLevel === 1
      ? { filter: 'brightness(0.18) blur(10px)' }
      : activeRevealLevel === 2
        ? { filter: 'blur(6px)' }
        : activeRevealLevel === 3
          ? { filter: 'blur(2px)' }
          : undefined;
  const vignetteStrength = liveStage.moodFrame?.postFx.vignetteStrength ?? 0;
  // Map live interpolated camera FOV (34–50 deg) and lateral position to 5 distinct framing states.
  const fovDeg = liveStage.cameraPose?.fovDeg ?? 46;
  const stageScale = Number(Math.max(0.94, Math.min(1.12, 1 + (46 - fovDeg) * 0.01)).toFixed(3));
  const posX = liveStage.cameraPose?.position[0] ?? 0;
  const originX = Math.max(30, Math.min(70, Math.round(50 + posX * 4)));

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
        stage={effectiveStage}
        moodFrame={liveStage.moodFrame}
        audioMuted={liveStage.audioMuted}
        onToggleAudio={effectiveStage ? liveStage.toggleAudio : undefined}
      />
      <div
        className="flex min-h-0 flex-1 flex-col transition-transform duration-300 motion-reduce:transition-none"
        style={
          stageScale !== 1 || originX !== 50
            ? { transform: `scale(${stageScale})`, transformOrigin: `${originX}% center` }
            : undefined
        }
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
        activeRevealLevel === 0 ? (
          <div
            className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center"
            style={{ backgroundColor: fogColorHex }}
            data-solavis-scene-obscured="0"
          >
            <div className="max-w-sm space-y-1.5 rounded-md border border-[#243247] bg-[#0A0E17]/95 px-5 py-4 text-[#F4F1EA]">
              <p className="text-base font-semibold">{t('sagaSession.program.solavis.obscuredTitle')}</p>
              <p className="text-xs text-[#DCE2E8]">{t('sagaSession.program.solavis.obscuredHint')}</p>
            </div>
          </div>
        ) : (
          <div
            className="relative min-h-0 flex-1 overflow-y-auto p-4 md:p-8"
            style={sceneFilterStyle}
            data-solavis-scene-obscured={activeRevealLevel < 5 ? String(activeRevealLevel) : undefined}
          >
            <SharedScenePresentationView presentation={revealedScene} />
          </div>
        )
      ) : null}
      {fogActive && activeRevealLevel > 0 ? (
        <div
          className="pointer-events-none absolute inset-0 z-10 transition-opacity motion-reduce:transition-none"
          style={{
            background: `linear-gradient(to bottom, ${fogColorHex}, transparent 85%)`,
            opacity: fogOpacity,
            transitionDuration: `${revealDurationMs}ms`,
          }}
          data-solavis-scene-fog-overlay
          aria-hidden="true"
        />
      ) : null}
      </div>
    </div>
  );
}
