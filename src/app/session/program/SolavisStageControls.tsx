/**
 * SolavisStageControls — Compact 1-click Mood, Camera, Reveal (L0–L5) & Program publish controls (`#1464`).
 * Location: src/app/session/program/SolavisStageControls.tsx
 *
 * Classification: PERFORMANCE / Live (`CE-*` + `AU-*`: >=44px touch targets, WCAG AA,
 * Tief-Obsidian matte surfaces, Petrol selected state, Gold hover accent, Phosphor icons).
 */
import { useRef, useState } from 'react';
import {
  Broadcast,
  CloudLightning,
  Eye,
  Fire,
  Skull,
  Sun,
  VideoCamera,
  Warning,
} from '@phosphor-icons/react';
import {
  SOLAVIS_CAMERA_PRESET_IDS,
  SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS,
  SOLAVIS_MOOD_IDS,
  SOLAVIS_MOOD_PRESETS,
  serializeSolavisProgramState,
  type SolavisCameraPresetId,
  type SolavisMoodId,
  type SolavisRevealLevel,
  type SolavisStageSnapshot,
} from '../../../infrastructure/solavis-engine';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';

export type SolavisStageControlsProps = {
  /** Session identity used to scope staged drafts across direct session navigation. */
  sessionKey?: string | null;
  /** Current authoritative program snapshot read from `world_state.shared.solavisStage`. */
  programStage: SolavisStageSnapshot | null;
  /** Preview-only GM/director mode: edits stage locally until user clicks "Auf Sendung". */
  previewStaged?: boolean;
  /** Disable writes when viewer lacks GM/director authority or runtime is busy. */
  disabled?: boolean;
  isPublishing?: boolean;
  error?: string | null;
  /** Publishes strictly sanitized `audience: 'program'` state (IV-07). */
  onPublishProgramStage: (stage: SolavisStageSnapshot) => Promise<boolean>;
};

const REVEAL_LEVELS: readonly SolavisRevealLevel[] = [0, 1, 2, 3, 4, 5];

type TranslateFn = ReturnType<typeof useLocale>['t'];

function translateMood(t: TranslateFn, id: SolavisMoodId): string {
  switch (id) {
    case 'day': return t('sagaSession.program.solavis.mood.day');
    case 'tavern': return t('sagaSession.program.solavis.mood.tavern');
    case 'storm': return t('sagaSession.program.solavis.mood.storm');
    case 'crypt': return t('sagaSession.program.solavis.mood.crypt');
    case 'combat_alarm': return t('sagaSession.program.solavis.mood.combat_alarm');
  }
}

function translateCamera(t: TranslateFn, id: SolavisCameraPresetId): string {
  switch (id) {
    case 'establishing': return t('sagaSession.program.solavis.camera.establishing');
    case 'speaker_closeup': return t('sagaSession.program.solavis.camera.speaker_closeup');
    case 'over_the_shoulder': return t('sagaSession.program.solavis.camera.over_the_shoulder');
    case 'reveal_zoom': return t('sagaSession.program.solavis.camera.reveal_zoom');
    case 'overview': return t('sagaSession.program.solavis.camera.overview');
  }
}

function translateReveal(t: TranslateFn, lvl: SolavisRevealLevel): string {
  switch (lvl) {
    case 0: return t('sagaSession.program.solavis.reveal.0');
    case 1: return t('sagaSession.program.solavis.reveal.1');
    case 2: return t('sagaSession.program.solavis.reveal.2');
    case 3: return t('sagaSession.program.solavis.reveal.3');
    case 4: return t('sagaSession.program.solavis.reveal.4');
    case 5: return t('sagaSession.program.solavis.reveal.5');
  }
}

function MoodIcon({ moodId }: { moodId: SolavisMoodId }) {
  switch (moodId) {
    case 'day':
      return <Sun className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />;
    case 'tavern':
      return <Fire className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />;
    case 'crypt':
      return <Skull className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />;
    case 'combat_alarm':
      return <Warning className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />;
  }
}

type StageDraft = {
  sessionKey: string | null;
  dirty: boolean;
  baseProgramKey: string;
  moodId: SolavisMoodId;
  cameraPresetId: SolavisCameraPresetId;
  revealLevel: SolavisRevealLevel;
};

type ScopedStatus = {
  sessionKey: string | null;
  text: string;
};

export function SolavisStageControls({
  sessionKey = null,
  programStage,
  previewStaged = false,
  disabled = false,
  isPublishing = false,
  error = null,
  onPublishProgramStage,
}: SolavisStageControlsProps) {
  const { t } = useLocale();
  const activeSessionKey = sessionKey ?? null;
  const activeSessionKeyRef = useRef<string | null>(activeSessionKey);
  activeSessionKeyRef.current = activeSessionKey;
  const programStageKey = programStage
    ? `${programStage.programRevision}:${programStage.moodId}:${programStage.cameraPresetId}:${programStage.revealLevel}`
    : 'none';

  const [draft, setDraft] = useState<StageDraft | null>(null);
  const [status, setStatus] = useState<ScopedStatus | null>(null);

  const activeDraft =
    draft &&
    draft.sessionKey === activeSessionKey &&
    ((previewStaged && draft.dirty) || draft.baseProgramKey === programStageKey)
      ? draft
      : null;

  const moodId: SolavisMoodId = activeDraft ? activeDraft.moodId : (programStage?.moodId ?? 'day');
  const cameraPresetId: SolavisCameraPresetId = activeDraft
    ? activeDraft.cameraPresetId
    : (programStage?.cameraPresetId ?? 'establishing');
  const revealLevel: SolavisRevealLevel = activeDraft
    ? activeDraft.revealLevel
    : (programStage?.revealLevel ?? 5);
  const statusMessage = status && status.sessionKey === activeSessionKey ? status.text : null;

  const busy = disabled || isPublishing;

  const commitStage = async (
    nextMood: SolavisMoodId,
    nextCamera: SolavisCameraPresetId,
    nextReveal: SolavisRevealLevel,
  ) => {
    const requestSessionKey = activeSessionKey;
    setStatus(null);
    const nextRevision = (programStage?.programRevision ?? 0) + 1;
    const sanitized = serializeSolavisProgramState({
      moodId: nextMood,
      cameraPresetId: nextCamera,
      revealLevel: nextReveal,
      revealTransitionMs: 600,
      focus: programStage?.focus ?? { primary: null, secondary: [] },
      entities: programStage?.entities ?? [],
      programRevision: nextRevision,
      updatedAt: new Date().toISOString(),
    });
    const ok = await onPublishProgramStage(sanitized);
    if (activeSessionKeyRef.current !== requestSessionKey) return;
    if (ok) {
      setDraft((prev) =>
        prev && prev.sessionKey === requestSessionKey
          ? { ...prev, dirty: false }
          : prev,
      );
    }
    setStatus({
      sessionKey: requestSessionKey,
      text: ok
        ? t('sagaSession.program.solavis.publishSuccess', { rev: nextRevision })
        : t('sagaSession.program.solavis.publishFailed'),
    });
  };

  const selectMood = (next: SolavisMoodId) => {
    setDraft({
      sessionKey: activeSessionKey,
      dirty: true,
      baseProgramKey: programStageKey,
      moodId: next,
      cameraPresetId,
      revealLevel,
    });
    if (!previewStaged) {
      void commitStage(next, cameraPresetId, revealLevel);
    }
  };

  const selectCamera = (next: SolavisCameraPresetId) => {
    setDraft({
      sessionKey: activeSessionKey,
      dirty: true,
      baseProgramKey: programStageKey,
      moodId,
      cameraPresetId: next,
      revealLevel,
    });
    if (!previewStaged) {
      void commitStage(moodId, next, revealLevel);
    }
  };

  const selectReveal = (next: SolavisRevealLevel) => {
    setDraft({
      sessionKey: activeSessionKey,
      dirty: true,
      baseProgramKey: programStageKey,
      moodId,
      cameraPresetId,
      revealLevel: next,
    });
    if (!previewStaged) {
      void commitStage(moodId, cameraPresetId, next);
    }
  };

  const activeMood = SOLAVIS_MOOD_PRESETS[moodId];
  const minAutoSec = Math.round(SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS / 1000);

  return (
    <section
      className="space-y-3 rounded-md border border-border bg-card p-3"
      data-solavis-stage-controls="v1"
      aria-label={t('sagaSession.program.solavis.aria')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            {t('sagaSession.program.solavis.title')}
          </h3>
          <p className="font-mono text-[11px] text-muted-foreground">
            {previewStaged
              ? t('sagaSession.program.solavis.previewHint', { seconds: minAutoSec })
              : t('sagaSession.program.solavis.directHint', { seconds: minAutoSec })}
          </p>
        </div>
        <span
          className="inline-flex h-3 w-3 rounded-full border border-border"
          style={{ backgroundColor: activeMood.accentHex }}
          aria-hidden="true"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">
          {t('sagaSession.program.solavis.moodHeading')}
        </p>
        <div className="grid grid-cols-2 gap-1.5" data-solavis-mood-grid>
          {SOLAVIS_MOOD_IDS.map((id) => {
            const selected = moodId === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => selectMood(id)}
                data-solavis-mood-btn={id}
                className={`flex min-h-11 items-center gap-1.5 rounded-md border px-2.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 ${
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <MoodIcon moodId={id} />
                <span className="truncate">{translateMood(t, id)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <VideoCamera className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
          <span>{t('sagaSession.program.solavis.cameraHeading')}</span>
        </p>
        <div className="grid grid-cols-2 gap-1.5" data-solavis-camera-grid>
          {SOLAVIS_CAMERA_PRESET_IDS.map((id) => {
            const selected = cameraPresetId === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => selectCamera(id)}
                data-solavis-camera-btn={id}
                className={`flex min-h-11 items-center justify-center rounded-md border px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 ${
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <span className="truncate">{translateCamera(t, id)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.program.solavis.revealHeading')}</span>
          </span>
          <span className="font-mono text-[11px] text-foreground">
            {translateReveal(t, revealLevel)}
          </span>
        </p>
        <div className="grid grid-cols-3 gap-1.5" data-solavis-reveal-grid>
          {REVEAL_LEVELS.map((lvl) => {
            const selected = revealLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={selected}
                aria-label={translateReveal(t, lvl)}
                disabled={busy}
                onClick={() => selectReveal(lvl)}
                data-solavis-reveal-btn={String(lvl)}
                className={`flex min-h-11 min-w-11 items-center justify-center rounded-md border font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 ${
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                L{lvl}
              </button>
            );
          })}
        </div>
      </div>

      {previewStaged ? (
        <Button
          type="button"
          className="min-h-11 w-full gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
          disabled={busy}
          data-solavis-take-to-program
          onClick={() => void commitStage(moodId, cameraPresetId, revealLevel)}
        >
          <Broadcast className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
          <span>
            {isPublishing
              ? t('sagaSession.program.solavis.publishing')
              : t('sagaSession.program.solavis.takeToProgram')}
          </span>
        </Button>
      ) : null}

      {statusMessage ? (
        <p className="text-xs text-muted-foreground" role="status" data-solavis-stage-status>
          {statusMessage}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert" data-solavis-stage-error>
          {error}
        </p>
      ) : null}
    </section>
  );
}
