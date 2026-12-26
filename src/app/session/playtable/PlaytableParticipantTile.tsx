/**
 * PlaytableParticipantTile — Webcam / Character avatar tile for 2x2 OBS grid & GM webcam strip (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableParticipantTile.tsx
 *
 * Player mode: webcam feed surface + small character avatar inset.
 * Character mode: prominent character avatar portrait.
 */
import {
  Microphone,
  MicrophoneSlash,
  User,
  VideoCamera,
  VideoCameraSlash,
} from '@phosphor-icons/react';
import type {
  PlayerCameraDisplayMode,
  PlaytableParticipantTileModel,
} from '../../../domains/session/contracts/playtable-shell';
import { Avatar, AvatarFallback, AvatarImage } from '../../../shared/ui/avatar';
import { Badge } from '../../../shared/ui/badge';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

type PlaytableParticipantTileProps = {
  readonly participant: PlaytableParticipantTileModel;
  readonly mode: PlayerCameraDisplayMode;
  readonly compact?: boolean;
  readonly selected?: boolean;
  readonly onSelect?: () => void;
  readonly className?: string;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function PlaytableParticipantTile({
  participant,
  mode,
  compact = false,
  selected = false,
  onSelect,
  className,
}: PlaytableParticipantTileProps) {
  const { t } = useLocale();
  const interactive = typeof onSelect === 'function';
  const showCharacterMode = mode === 'character';

  const content = (
    <>
      {/* Visual surface: Player webcam vs. Character portrait */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/50">
        {showCharacterMode ? (
          participant.characterPortraitUrl ? (
            <img
              src={participant.characterPortraitUrl}
              alt={participant.characterName}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 p-3 text-center">
              <Avatar className={compact ? 'h-12 w-12 border border-border' : 'h-16 w-16 border border-primary/35'}>
                <AvatarImage src={participant.avatarUrl ?? undefined} alt={participant.characterName} />
                <AvatarFallback className="bg-primary/15 text-base font-semibold text-primary">
                  {initials(participant.characterName)}
                </AvatarFallback>
              </Avatar>
              <span className="text-xs font-medium text-muted-foreground">
                {participant.isPlaceholder
                  ? t('sagaSession.playtable.tile.emptyCharSlot')
                  : t('sagaSession.playtable.tile.characterMode')}
              </span>
            </div>
          )
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-muted/60 p-3 text-center">
            <Avatar className={compact ? 'h-10 w-10 border border-border' : 'h-14 w-14 border border-border'}>
              <AvatarImage src={participant.avatarUrl ?? undefined} alt={participant.displayName} />
              <AvatarFallback className="bg-card text-sm font-semibold text-foreground">
                {participant.isPlaceholder ? (
                  <User className="h-5 w-5 text-muted-foreground" weight="regular" aria-hidden="true" />
                ) : (
                  initials(participant.displayName)
                )}
              </AvatarFallback>
            </Avatar>
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {participant.cameraActive ? (
                <VideoCamera className="h-3.5 w-3.5 text-primary" weight="fill" aria-hidden="true" />
              ) : (
                <VideoCameraSlash className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
              )}
              <span>
                {participant.cameraActive
                  ? t('sagaSession.playtable.tile.cameraOn')
                  : t('sagaSession.playtable.tile.cameraOff')}
              </span>
            </span>
          </div>
        )}

        {/* Top-left online / speaking pill */}
        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              participant.isOnline ? 'bg-primary' : 'bg-muted-foreground/40',
            )}
            aria-hidden="true"
          />
          {participant.isSelf ? (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {t('sagaSession.playtable.tile.selfBadge')}
            </Badge>
          ) : null}
        </div>

        {/* Top-right mic badge */}
        <div className="absolute right-2 top-2 rounded-md border border-border bg-card/85 p-1 text-foreground">
          {participant.micActive ? (
            <Microphone
              className="h-3.5 w-3.5 text-primary"
              weight="fill"
              role="img"
              aria-label={t('sagaSession.playtable.tile.micOn')}
            />
          ) : (
            <MicrophoneSlash
              className="h-3.5 w-3.5 text-muted-foreground"
              weight="regular"
              role="img"
              aria-label={t('sagaSession.playtable.tile.micMuted')}
            />
          )}
        </div>

        {/* Player mode ALWAYS shows small Character Avatar Inset */}
        {!showCharacterMode ? (
          <div
            data-avatar-inset="true"
            className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-lg border border-border bg-card/95 p-1 pr-2 shadow-sm"
            title={participant.characterName}
          >
            <Avatar className={compact ? 'h-6 w-6 border border-primary/40' : 'h-7 w-7 border border-primary/40'}>
              <AvatarImage
                src={participant.characterPortraitUrl ?? undefined}
                alt={participant.characterName}
              />
              <AvatarFallback className="bg-primary/15 text-[10px] font-semibold text-primary">
                {initials(participant.characterName)}
              </AvatarFallback>
            </Avatar>
            <span className="max-w-[5.5rem] truncate text-[11px] font-medium text-foreground">
              {participant.characterName}
            </span>
          </div>
        ) : null}
      </div>

      {/* Bottom identity bar */}
      <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-2.5 py-1.5 text-left">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {showCharacterMode ? participant.characterName : participant.displayName}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {showCharacterMode ? participant.displayName : participant.roleLabel}
          </p>
        </div>
        <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
          {participant.isOnline
            ? t('sagaSession.playtable.tile.online')
            : t('sagaSession.playtable.tile.offline')}
        </span>
      </div>
    </>
  );

  const baseClass = cn(
    'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm transition-colors',
    participant.isSpeaking || selected ? 'border-primary ring-1 ring-primary/40' : 'border-border',
    compact ? 'h-28 w-44 shrink-0 sm:h-32 sm:w-48' : 'min-h-[9.5rem] sm:min-h-[11rem]',
    className,
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        data-participant-tile={participant.id}
        data-participant-tile-mode={mode}
        className={cn(baseClass, 'min-h-11 cursor-pointer hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
      >
        {content}
      </button>
    );
  }

  return (
    <article
      data-participant-tile={participant.id}
      data-participant-tile-mode={mode}
      className={baseClass}
    >
      {content}
    </article>
  );
}
