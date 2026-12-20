/**
 * PlaytableGmCarousel — Clickable Spieler + Encounter Charakter carousel for GM desk (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableGmCarousel.tsx
 */
import { CaretLeft, CaretRight, ShieldChevron, Sword, User } from '@phosphor-icons/react';
import type { EncounterParticipant } from '../../../domains/session/contracts/combat-encounter';
import type { PlaytableParticipantTileModel } from '../../../domains/session/contracts/playtable-shell';
import { Avatar, AvatarFallback, AvatarImage } from '../../../shared/ui/avatar';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { cn } from '../../../shared/ui/utils';

type PlaytableGmCarouselProps = {
  readonly players: readonly PlaytableParticipantTileModel[];
  readonly encounterParticipants: readonly EncounterParticipant[];
  readonly selectedEntityId: string | null;
  readonly onSelectEntity: (id: string, label: string) => void;
};

export function PlaytableGmCarousel({
  players,
  encounterParticipants,
  selectedEntityId,
  onSelectEntity,
}: PlaytableGmCarouselProps) {
  return (
    <section
      aria-label="Spieler und Encounter Charakter Karussell"
      data-gm-character-carousel="v1"
      className="space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm"
    >
      {/* Spieler Carousel */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <User className="h-4 w-4 text-primary" weight="duotone" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
              Spieler
            </h3>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              {players.length}
            </Badge>
          </div>
          <div className="flex items-center gap-1 text-muted-foreground" aria-hidden="true">
            <CaretLeft className="h-3.5 w-3.5" />
            <CaretRight className="h-3.5 w-3.5" />
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {players.map((player) => {
            const active = selectedEntityId === player.id;
            return (
              <Button
                key={player.id}
                type="button"
                variant="outline"
                onClick={() => onSelectEntity(player.id, player.characterName)}
                data-gm-carousel-player={player.id}
                className={cn(
                  'h-auto min-h-11 min-w-[9rem] shrink-0 justify-start gap-2 rounded-lg p-2 text-left',
                  active && 'border-primary bg-primary/10',
                )}
              >
                <Avatar className="h-8 w-8 shrink-0 border border-border">
                  <AvatarImage src={player.characterPortraitUrl ?? undefined} alt={player.characterName} />
                  <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary">
                    {player.characterName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {player.characterName}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {player.displayName}
                  </p>
                </div>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Encounter Charakter Carousel */}
      <div className="space-y-1.5 border-t border-border pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sword className="h-4 w-4 text-accent" weight="duotone" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
              Encounter Charakter
            </h3>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              {encounterParticipants.length}
            </Badge>
          </div>
        </div>
        {encounterParticipants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
            Kein aktiver Encounter — starte einen Kampf im Encounter-Panel, um NPCs/Gegner hier zu fokussieren.
          </p>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {encounterParticipants.map((participant) => {
              const active = selectedEntityId === participant.id;
              return (
                <Button
                  key={participant.id}
                  type="button"
                  variant="outline"
                  onClick={() => onSelectEntity(participant.id, participant.name)}
                  data-gm-carousel-encounter={participant.id}
                  className={cn(
                    'h-auto min-h-11 min-w-[9.5rem] shrink-0 justify-start gap-2 rounded-lg p-2 text-left',
                    active && 'border-accent bg-accent/15',
                  )}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground">
                    <ShieldChevron className="h-4 w-4 text-accent" weight="duotone" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {participant.name}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {participant.kind.toUpperCase()} · HP {participant.hpCurrent}/{participant.hpMax}
                    </p>
                  </div>
                </Button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
