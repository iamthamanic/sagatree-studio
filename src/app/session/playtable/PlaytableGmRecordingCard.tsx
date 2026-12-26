/**
 * PlaytableGmRecordingCard — Recordingübersicht (● REC + 4 Mic-VU-Meter) for GM desk (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableGmRecordingCard.tsx
 */
import * as React from 'react';
import {
  Microphone,
  MicrophoneSlash,
  Record as RecordIcon,
  Waveform,
} from '@phosphor-icons/react';
import {
  buildRecordingMicChannels,
  type RecordingMicChannel,
} from '../../../domains/session/contracts/playtable-shell';
import type { MediaPlaneHealth } from '../../../domains/session/media/media-plane-contract';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

type PlaytableGmRecordingCardProps = {
  readonly participants: readonly { readonly id: string; readonly name: string; readonly micActive: boolean }[];
  readonly mediaHealth: MediaPlaneHealth;
};

export function PlaytableGmRecordingCard({
  participants,
  mediaHealth,
}: PlaytableGmRecordingCardProps) {
  const { t } = useLocale();
  const [isRecording, setIsRecording] = React.useState(false);
  const [mutedById, setMutedById] = React.useState<Record<string, boolean>>({});

  const channels: readonly RecordingMicChannel[] = React.useMemo(
    () => buildRecordingMicChannels({ participants, mutedById }),
    [participants, mutedById],
  );

  const toggleMute = (channelKey: string) => {
    setMutedById((prev) => ({ ...prev, [channelKey]: !prev[channelKey] }));
  };

  return (
    <section
      aria-label={t('sagaSession.playtable.recording.title')}
      data-gm-recording-overview="v1"
      className="space-y-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waveform className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
            {t('sagaSession.playtable.recording.title')}
          </h3>
        </div>
        <Button
          type="button"
          size="sm"
          variant={isRecording ? 'destructive' : 'outline'}
          className="min-h-11 gap-1.5 px-3 text-xs font-semibold"
          data-gm-rec-indicator="true"
          data-gm-rec-active={isRecording ? 'true' : 'false'}
          aria-pressed={isRecording}
          onClick={() => setIsRecording((prev) => !prev)}
        >
          <RecordIcon className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>REC</span>
        </Button>
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{t('sagaSession.playtable.recording.mediaPlane', { health: mediaHealth })}</span>
        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
          {isRecording
            ? t('sagaSession.playtable.recording.statusActive')
            : t('sagaSession.playtable.recording.statusReady')}
        </Badge>
      </div>

      {/* 4 Mic VU-Meters */}
      <div className="space-y-2" data-gm-vu-meters="4">
        {channels.map((ch) => {
          const channelKey = ch.participantId ?? `slot-${ch.index}`;
          const channelLabel = ch.participantId
            ? ch.label
            : t('sagaSession.playtable.recording.channelFallback', { index: ch.index + 1 });
          return (
          <div
            key={channelKey}
            data-gm-vu-meter={String(ch.index)}
            className="flex items-center gap-2"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11 shrink-0"
              aria-pressed={ch.muted}
              onClick={() => toggleMute(channelKey)}
              aria-label={
                ch.muted
                  ? t('sagaSession.playtable.recording.unmuteAria', { code: ch.channelCode })
                  : t('sagaSession.playtable.recording.muteAria', { code: ch.channelCode })
              }
            >
              {ch.muted ? (
                <MicrophoneSlash className="h-4 w-4 text-muted-foreground" weight="regular" aria-hidden="true" />
              ) : (
                <Microphone className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
              )}
            </Button>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-medium text-foreground">
                  {ch.channelCode} · {channelLabel}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {ch.muted ? 'MUTE' : `${ch.levelPercent}%`}
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
                role="meter"
                aria-label={t('sagaSession.playtable.recording.levelAria', { code: ch.channelCode })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={ch.levelPercent}
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    ch.muted ? 'bg-muted-foreground/30' : ch.active ? 'bg-primary' : 'bg-muted-foreground/40',
                  )}
                  style={{ width: `${ch.levelPercent}%` }}
                />
              </div>
            </div>
          </div>
          );
        })}
      </div>
    </section>
  );
}
