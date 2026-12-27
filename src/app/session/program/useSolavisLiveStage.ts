/**
 * useSolavisLiveStage — Live runtime binding for `SolavisStage`, `SolavisMoodController`,
 * `SolavisDirector`, and `SolavisAudio` inside Program Output surfaces (`#1464`).
 * Location: src/app/session/program/useSolavisLiveStage.ts
 *
 * Drives smooth <= 900 ms mood crossfades, camera framing transitions (instant on
 * `prefersReducedMotion`), and synchronized procedural ambience audio (muted until user click).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SolavisAudio,
  SolavisStage,
  detectPrefersReducedMotion,
  projectSolavisStageForAudience,
  type SolavisDirectorPose,
  type SolavisMoodFrame,
  type SolavisStageSnapshot,
} from '../../../infrastructure/solavis-engine';

export interface UseSolavisLiveStageResult {
  readonly safeStage: SolavisStageSnapshot | null;
  readonly moodFrame: SolavisMoodFrame | null;
  readonly cameraPose: SolavisDirectorPose | null;
  readonly audioMuted: boolean;
  readonly toggleAudio: () => void;
}

export function useSolavisLiveStage(
  incomingStage: SolavisStageSnapshot | null | undefined,
): UseSolavisLiveStageResult {
  const stageRef = useRef<SolavisStage | null>(null);
  const audioRef = useRef<SolavisAudio | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);

  if (!stageRef.current) {
    const initial = incomingStage
      ? projectSolavisStageForAudience(incomingStage, 'program')
      : null;
    stageRef.current = new SolavisStage({
      moodId: initial?.moodId ?? 'day',
      cameraPresetId: initial?.cameraPresetId ?? 'establishing',
      revealLevel: initial?.revealLevel ?? 5,
    });
  }

  const [audioMuted, setAudioMuted] = useState(true);
  const [safeStage, setSafeStage] = useState<SolavisStageSnapshot | null>(() =>
    incomingStage ? projectSolavisStageForAudience(incomingStage, 'program') : null,
  );
  const [moodFrame, setMoodFrame] = useState<SolavisMoodFrame | null>(() =>
    incomingStage ? stageRef.current?.moods.getFrame() ?? null : null,
  );
  const [cameraPose, setCameraPose] = useState<SolavisDirectorPose | null>(() =>
    incomingStage ? stageRef.current?.director.getCurrentPose() ?? null : null,
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTsRef.current = null;
  }, []);

  const ensureAudio = useCallback((): SolavisAudio => {
    if (!audioRef.current) {
      audioRef.current = new SolavisAudio({ muted: true, muteOnHidden: true });
      stageRef.current?.attachAudio(audioRef.current);
    }
    return audioRef.current;
  }, []);

  const sanitizedIncoming = incomingStage
    ? projectSolavisStageForAudience(incomingStage, 'program')
    : null;
  const stageSignature = sanitizedIncoming
    ? JSON.stringify({
        moodId: sanitizedIncoming.moodId,
        cameraPresetId: sanitizedIncoming.cameraPresetId,
        revealLevel: sanitizedIncoming.revealLevel,
        revealTransitionMs: sanitizedIncoming.revealTransitionMs,
        programRevision: sanitizedIncoming.programRevision,
        focus: sanitizedIncoming.focus,
        entities: sanitizedIncoming.entities.map((e) => [e.id, e.label, e.revealLevel]),
      })
    : '';
  const sanitizedRef = useRef<SolavisStageSnapshot | null>(sanitizedIncoming);
  sanitizedRef.current = sanitizedIncoming;

  useEffect(() => {
    const runtime = stageRef.current;
    if (!runtime) return;
    const sanitized = sanitizedRef.current;
    if (!stageSignature || !sanitized) {
      stopLoop();
      if (audioRef.current) {
        audioRef.current.dispose();
        audioRef.current = null;
        runtime.attachAudio(null);
      }
      setAudioMuted(true);
      setSafeStage(null);
      setMoodFrame(null);
      setCameraPose(null);
      return;
    }

    const prefersReducedMotion = detectPrefersReducedMotion();

    runtime.setEntities(sanitized.entities);
    runtime.setFocusSubjects(sanitized.focus);
    runtime.setRevealLevel(sanitized.revealLevel, {
      durationMs: sanitized.revealTransitionMs,
      prefersReducedMotion,
    });
    runtime.setMood(sanitized.moodId, {
      durationMs: sanitized.revealTransitionMs,
      prefersReducedMotion,
      syncAudio: audioRef.current !== null && !audioRef.current.getState().muted,
    });
    const decision = runtime.director.requestShot({
      presetId: sanitized.cameraPresetId,
      manual: true,
      prefersReducedMotion,
      transitionMs: sanitized.revealTransitionMs,
    });
    const committed = runtime.takePreviewToProgram();
    setSafeStage({ ...committed, programRevision: sanitized.programRevision });
    setMoodFrame(runtime.moods.getFrame());
    setCameraPose(runtime.director.getCurrentPose());

    stopLoop();
    const shouldAnimate =
      !prefersReducedMotion &&
      (runtime.moods.getFrame().isTransitioning || decision.shot.transitionDurationMs > 0);
    if (!shouldAnimate || typeof requestAnimationFrame !== 'function') {
      return;
    }

    const startedAt = performance.now();
    const maxRunMs = 1000;
    const tick = (now: number) => {
      const prev = lastTsRef.current ?? now;
      lastTsRef.current = now;
      const dtSec = Math.min(0.1, Math.max(0, (now - prev) / 1000));
      runtime.step(dtSec);
      const nextMood = runtime.moods.getFrame();
      const nextPose = runtime.director.getCurrentPose();
      setMoodFrame(nextMood);
      setCameraPose(nextPose);
      if (nextMood.isTransitioning || now - startedAt < maxRunMs) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        stopLoop();
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [stageSignature, stopLoop]);

  const toggleAudio = useCallback(() => {
    const audio = ensureAudio();
    const nextMuted = !audio.getState().muted;
    audio.setMuted(nextMuted);
    setAudioMuted(nextMuted);
    if (!nextMuted) {
      void audio.unlock();
      stageRef.current?.moods.syncAudio(audio, 0.25);
    }
  }, [ensureAudio]);

  useEffect(() => {
    return () => {
      stopLoop();
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, [stopLoop]);

  return { safeStage, moodFrame, cameraPose, audioMuted, toggleAudio };
}
