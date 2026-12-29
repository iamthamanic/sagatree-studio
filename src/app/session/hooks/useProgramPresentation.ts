/**
 * useProgramPresentation — Program Output read + authorized switch (#365).
 * Location: src/app/session/hooks/useProgramPresentation.ts
 */
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import {
  buildProgramPresentationReadModel,
  parseProgramPresentationCommandInput,
  type ProgramPresentationCommandInput,
  type ProgramPresentationReadModel,
} from '../../../domains/session/presentation/program-presentation';
import { projectService } from '../../../infrastructure/project/project-service';
import {
  readSolavisProgramState,
  serializeSolavisProgramState,
  type SolavisStageSnapshot,
} from '../../../infrastructure/solavis-engine';
import { projectSharedSceneForRevealLevel } from '../program/solavis-scene-reveal';
import { useSessionRuntime } from './useSessionRuntime';

const EMPTY_SHARED: Record<string, unknown> = Object.freeze({});

export type UseProgramPresentationResult = {
  readModel: ProgramPresentationReadModel | null;
  shared: Record<string, unknown>;
  serverClockOffsetMs: number;
  solavisStage: SolavisStageSnapshot | null;
  isLoading: boolean;
  error: string | null;
  isSwitching: boolean;
  resync: () => Promise<void>;
  switchProgram: (input: ProgramPresentationCommandInput) => Promise<boolean>;
  publishSolavisStage: (stage: SolavisStageSnapshot) => Promise<boolean>;
};

export function useProgramPresentation(input: {
  sagaPublicId: string;
  sessionPublicId: string;
}): UseProgramPresentationResult {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);

  const runtime = useSessionRuntime(sessionId);

  useEffect(() => {
    let cancelled = false;
    if (!input.sagaPublicId || !input.sessionPublicId) {
      setIsBootstrapping(false);
      setBootstrapError(null);
      setSessionId(null);
      return;
    }
    setIsBootstrapping(true);
    setBootstrapError(null);
    setSessionId(null);

    const load = async () => {
      try {
        const { session } = await projectService.getSessionByPublicIds(
          input.sagaPublicId,
          input.sessionPublicId,
        );
        if (cancelled) return;
        setSessionId(session.id);
        setIsBootstrapping(false);
      } catch (err) {
        if (cancelled) return;
        setBootstrapError(
          err instanceof Error ? err.message : tRef.current('sagaSession.hooks.program.loadError'),
        );
        setIsBootstrapping(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [input.sagaPublicId, input.sessionPublicId]);

  const shared = runtime.state?.gameplay.shared ?? EMPTY_SHARED;
  const solavisStage =
    shared && typeof shared.solavisStage === 'object' && shared.solavisStage !== null
      ? readSolavisProgramState(shared)
      : null;
  const rawReadModel =
    runtime.state || !isBootstrapping
      ? buildProgramPresentationReadModel(shared)
      : null;
  // Project scene content by revealLevel BEFORE PlaytableStageSlot, PlayerLiveScreen, ViewerLiveScreen,
  // or /live/display read `readModel.scene` (IV-10).
  const readModel =
    rawReadModel && solavisStage && solavisStage.revealLevel < 5 && rawReadModel.scene
      ? {
          ...rawReadModel,
          scene: projectSharedSceneForRevealLevel(
            rawReadModel.scene,
            solavisStage.revealLevel,
            t('sagaSession.program.solavis.silhouetteLabel'),
          ),
        }
      : rawReadModel;

  const publishSolavisStage = async (stage: SolavisStageSnapshot): Promise<boolean> => {
    try {
      setIsSwitching(true);
      const sanitized = serializeSolavisProgramState(stage);
      const next = await runtime.applyCommand({
        kind: 'cue',
        payload: {
          op: 'publish_solavis_stage',
          solavisStage: sanitized,
        },
        idempotencyKey: `solavis-stage:${crypto.randomUUID()}`,
      });
      return next !== null;
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : t('sagaSession.hooks.program.switchFailed'),
      );
      return false;
    } finally {
      setIsSwitching(false);
    }
  };

  const switchProgram = async (
    commandInput: ProgramPresentationCommandInput,
  ): Promise<boolean> => {
    try {
      setIsSwitching(true);
      const parsed = parseProgramPresentationCommandInput({
        source: commandInput.source,
        layout: commandInput.layout,
        overlay: commandInput.overlay,
      });
      const next = await runtime.applyCommand({
        kind: 'program',
        payload: {
          source: parsed.source,
          layout: parsed.layout,
          overlay: parsed.overlay,
        },
        idempotencyKey: `program:${crypto.randomUUID()}`,
      });
      return next !== null;
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : t('sagaSession.hooks.program.switchFailed'),
      );
      return false;
    } finally {
      setIsSwitching(false);
    }
  };

  return {
    readModel,
    shared,
    serverClockOffsetMs: runtime.serverClockOffsetMs,
    solavisStage,
    isLoading: isBootstrapping || runtime.isLoading,
    error: bootstrapError ?? runtime.error,
    isSwitching,
    resync: runtime.resync,
    switchProgram,
    publishSolavisStage,
  };
}
