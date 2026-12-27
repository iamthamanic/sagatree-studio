/**
 * SolavisProgramStageBanner — Read-only, IV-07-sanitized Program stage surface (`#1464`).
 * Location: src/app/session/program/SolavisProgramStageBanner.tsx
 *
 * Strictly displays `audience: 'program'` output (live mood tint, camera framing badge,
 * Fog of Imagination veil L0–L5, max 1 primary + 2 secondary public focus subjects, and
 * optional >=44px ambience audio toggle). Zero GM controls, zero `gm_only` / `character_specific`.
 * Uses explicit high-contrast light ink (`#F4F1EA`) on dark mood surfaces for >= 4.5:1 WCAG AA
 * in both Tief-Obsidian (dark) and Warmes Papier (light) themes.
 */
import { Eye, Sparkle, SpeakerHigh, SpeakerSlash, VideoCamera } from '@phosphor-icons/react';
import {
  getSolavisMoodPreset,
  projectSolavisStageForAudience,
  type SolavisCameraPresetId,
  type SolavisMoodFrame,
  type SolavisMoodId,
  type SolavisRevealLevel,
  type SolavisStageSnapshot,
} from '../../../infrastructure/solavis-engine';
import { useLocale } from '../../../lib/i18n';

export type SolavisProgramStageBannerProps = {
  stage: SolavisStageSnapshot | null | undefined;
  moodFrame?: SolavisMoodFrame | null;
  audioMuted?: boolean;
  onToggleAudio?: () => void;
};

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

export function SolavisProgramStageBanner({
  stage,
  moodFrame = null,
  audioMuted = true,
  onToggleAudio,
}: SolavisProgramStageBannerProps) {
  const { t } = useLocale();
  if (!stage) return null;
  // Always re-project fail-closed as `program` so no caller can accidentally pass preview data (IV-07).
  const safe = projectSolavisStageForAudience(stage, 'program');
  const mood = getSolavisMoodPreset(safe.moodId);
  const surfaceTint = moodFrame?.surfaceTintHex ?? mood.surfaceTintHex;
  const accentHex = moodFrame?.accentHex ?? mood.accentHex;
  const fogColorHex = moodFrame?.fog.fogColorHex ?? mood.fog.fogColorHex;
  const fogActive = safe.revealLevel < 5;

  return (
    <div
      className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs text-[#F4F1EA]"
      style={{
        backgroundColor: surfaceTint,
        borderBottomColor: accentHex,
      }}
      data-solavis-program-stage="v1"
      data-solavis-program-mood={safe.moodId}
      data-solavis-program-camera={safe.cameraPresetId}
      data-solavis-program-reveal={String(safe.revealLevel)}
      data-solavis-program-rev={String(safe.programRevision)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-sm border bg-[#0A0E17]/90 px-2 py-0.5 font-mono text-[11px] font-medium text-[#F4F1EA]"
          style={{ borderColor: accentHex }}
          data-solavis-badge-mood
        >
          <Sparkle className="h-3.5 w-3.5 shrink-0" weight="fill" aria-hidden="true" />
          <span>{translateMood(t, safe.moodId)}</span>
        </span>
        <span
          className="inline-flex items-center gap-1.5 rounded-sm border border-[#243247] bg-[#0A0E17]/90 px-2 py-0.5 font-mono text-[11px] text-[#F4F1EA]"
          data-solavis-badge-camera
        >
          <VideoCamera className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
          <span>{translateCamera(t, safe.cameraPresetId)}</span>
        </span>
        <span
          className="inline-flex items-center gap-1.5 rounded-sm border border-[#243247] bg-[#0A0E17]/90 px-2 py-0.5 font-mono text-[11px] text-[#DCE2E8]"
          data-solavis-badge-reveal
        >
          <Eye className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
          <span>{translateReveal(t, safe.revealLevel)}</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {safe.focus.primary || safe.focus.secondary.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]"
            data-solavis-program-focus
          >
            {safe.focus.primary ? (
              <span className="rounded-sm bg-[#097D92] px-1.5 py-0.5 text-[#F4F1EA]">
                {safe.focus.primary}
              </span>
            ) : null}
            {safe.focus.secondary.map((id) => (
              <span
                key={id}
                className="rounded-sm border border-[#243247] bg-[#0A0E17]/90 px-1.5 py-0.5 text-[#DCE2E8]"
              >
                {id}
              </span>
            ))}
          </div>
        ) : null}
        {onToggleAudio ? (
          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={!audioMuted}
            aria-label={
              audioMuted
                ? t('sagaSession.program.solavis.audioUnmute')
                : t('sagaSession.program.solavis.audioMute')
            }
            data-solavis-stage-audio-toggle
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border border-[#243247] bg-[#0A0E17]/90 px-2 text-[#F4F1EA] transition-colors hover:border-[#DBA038] hover:text-[#DBA038] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DBA038]"
          >
            {audioMuted ? (
              <SpeakerSlash className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            ) : (
              <SpeakerHigh className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {fogActive ? (
        <div
          className="pointer-events-none absolute inset-x-0 top-full z-10 h-16 transition-opacity"
          style={{
            background: `linear-gradient(to bottom, ${fogColorHex}, transparent)`,
            opacity: safe.fogOpacity,
            transitionDuration: `${safe.revealTransitionMs}ms`,
          }}
          data-solavis-fog-veil
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}
