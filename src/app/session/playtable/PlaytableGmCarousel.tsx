/**
 * PlaytableGmCarousel — Clickable Spieler + Encounter Charakter carousel for GM desk (MP-U01 / #1360, MP-U03 / #1362).
 * Location: src/app/session/playtable/PlaytableGmCarousel.tsx
 */
import * as React from 'react';
import {
  CircleNotch,
  Eye,
  FirstAid,
  IdentificationCard,
  ShieldChevron,
  Sword,
  User,
} from '@phosphor-icons/react';
import type { RulesetKey } from '../../../domains/rules/kernel';
import {
  resolveConditionLabel,
  type EncounterParticipant,
} from '../../../domains/session/contracts/combat-encounter';
import type { PlaytableParticipantTileModel } from '../../../domains/session/contracts/playtable-shell';
import { Avatar, AvatarFallback, AvatarImage } from '../../../shared/ui/avatar';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

function hpStageKey(stage: EncounterParticipant['hpStage']) {
  if (stage === 'Unverletzt') return 'sagaSession.playtable.hpStage.uninjured' as const;
  if (stage === 'Angeschlagen') return 'sagaSession.playtable.hpStage.wounded' as const;
  if (stage === 'Schwer verletzt') return 'sagaSession.playtable.hpStage.critical' as const;
  if (stage === 'Kampfunfähig') return 'sagaSession.playtable.hpStage.incapacitated' as const;
  return 'sagaSession.playtable.hpStage.unknown' as const;
}

type PlaytableGmCarouselProps = {
  readonly players: readonly PlaytableParticipantTileModel[];
  readonly encounterParticipants: readonly EncounterParticipant[];
  readonly currentTurnParticipantId?: string | null;
  readonly selectedEntityId: string | null;
  readonly rulesetKey?: RulesetKey;
  readonly combatBusy?: boolean;
  readonly errorDetail?: string | null;
  readonly onSelectEntity: (id: string, label: string) => void;
  readonly onQuickDamage?: (participantId: string, amount: number, mode: 'damage' | 'heal') => Promise<boolean>;
  readonly onOpenCharacterSheet?: (characterId: string) => void;
};

export function PlaytableGmCarousel({
  players,
  encounterParticipants,
  currentTurnParticipantId = null,
  selectedEntityId,
  rulesetKey = 'sagatree-core',
  combatBusy = false,
  errorDetail = null,
  onSelectEntity,
  onQuickDamage,
  onOpenCharacterSheet,
}: PlaytableGmCarouselProps) {
  const { t } = useLocale();
  const amountInputId = React.useId();
  const [quickAmount, setQuickAmount] = React.useState('5');
  const [quickBusy, setQuickBusy] = React.useState(false);
  const [quickError, setQuickError] = React.useState<string | null>(null);
  const inFlightRef = React.useRef(false);
  const errorDetailRef = React.useRef(errorDetail);
  errorDetailRef.current = errorDetail;

  const selectedParticipant =
    encounterParticipants.find((p) => p.id === selectedEntityId) ?? null;

  React.useEffect(() => {
    setQuickError(null);
  }, [selectedEntityId]);

  const runQuickDamage = async (mode: 'damage' | 'heal') => {
    if (!selectedParticipant || !onQuickDamage || inFlightRef.current || combatBusy) return;
    const raw = quickAmount.trim();
    if (!/^\d+$/.test(raw)) {
      setQuickError(t('sagaSession.playtable.carousel.amountIntError'));
      return;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 9999) {
      setQuickError(t('sagaSession.playtable.carousel.amountRangeError'));
      return;
    }
    inFlightRef.current = true;
    setQuickBusy(true);
    setQuickError(null);
    try {
      const ok = await onQuickDamage(selectedParticipant.id, n, mode);
      if (!ok) {
        setQuickError(
          errorDetailRef.current ||
            (mode === 'damage'
              ? t('sagaSession.playtable.carousel.damageApplyError')
              : t('sagaSession.playtable.carousel.healApplyError')),
        );
      }
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? err.message
          : mode === 'damage'
            ? t('sagaSession.playtable.carousel.damageFailed')
            : t('sagaSession.playtable.carousel.healFailed'),
      );
    } finally {
      inFlightRef.current = false;
      setQuickBusy(false);
    }
  };

  return (
    <section
      aria-label={t('sagaSession.playtable.carousel.aria')}
      data-gm-character-carousel="v1"
      className="w-full min-w-0 space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm"
    >
      {/* Spieler Carousel */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <User className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
              {t('sagaSession.playtable.carousel.playersTitle')}
            </h3>
            <Badge variant="outline" className="px-1.5 py-0 text-xs">
              {players.length}
            </Badge>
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
                aria-pressed={active}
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
                  <p className="truncate text-xs font-semibold text-foreground" title={player.characterName}>
                    {player.characterName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={player.displayName}>
                    {player.displayName}
                  </p>
                </div>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Encounter Charakter Carousel */}
      <div className="space-y-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sword className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
              {t('sagaSession.playtable.carousel.encounterTitle')}
            </h3>
            <Badge variant="outline" className="px-1.5 py-0 text-xs">
              {encounterParticipants.length}
            </Badge>
          </div>
        </div>
        {encounterParticipants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
            {t('sagaSession.playtable.carousel.encounterEmpty')}
          </p>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {encounterParticipants.map((participant) => {
                const active = selectedEntityId === participant.id;
                const isCurrentTurn = currentTurnParticipantId === participant.id;
                const conditionLabels = participant.conditions.map((c) =>
                  resolveConditionLabel(c, rulesetKey),
                );
                return (
                  <Button
                    key={participant.id}
                    type="button"
                    variant="outline"
                    aria-pressed={active}
                    onClick={() => onSelectEntity(participant.id, participant.name)}
                    data-gm-carousel-encounter={participant.id}
                    data-gm-carousel-turn={isCurrentTurn ? 'true' : 'false'}
                    className={cn(
                      'h-auto min-h-11 min-w-[10.5rem] max-w-[15rem] shrink-0 justify-start gap-2 rounded-lg p-2 text-left',
                      active && 'border-primary bg-primary/10',
                      isCurrentTurn && 'ring-1 ring-primary',
                      participant.hidden && 'border-dashed',
                    )}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground">
                      <ShieldChevron className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1">
                        <p className="truncate text-xs font-semibold text-foreground" title={participant.name}>
                          {participant.name}
                        </p>
                        {participant.hidden ? (
                          <Eye
                            className="h-3.5 w-3.5 shrink-0 text-primary"
                            weight="regular"
                            role="img"
                            aria-label={t('sagaSession.playtable.initiative.hiddenBadge')}
                          />
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-xs tabular-nums text-muted-foreground">
                        {participant.kind.toUpperCase()} ·{' '}
                        {participant.hpRedacted
                          ? t(hpStageKey(participant.hpStage))
                          : t('sagaSession.playtable.combat.hpBadge', {
                              current: participant.hpCurrent,
                              max: participant.hpMax,
                            })}
                      </p>
                      {conditionLabels.length > 0 ? (
                        <p
                          className="truncate text-xs text-muted-foreground"
                          title={conditionLabels.join(', ')}
                        >
                          {conditionLabels.join(', ')}
                        </p>
                      ) : null}
                    </div>
                  </Button>
                );
              })}
            </div>

            {selectedParticipant && onQuickDamage ? (
              <div
                className="space-y-2 rounded-lg border border-border bg-muted/30 p-2"
                data-gm-carousel-quick-controls="v1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-foreground" title={selectedParticipant.name}>
                    {t('sagaSession.playtable.carousel.focusLabel', { name: selectedParticipant.name })}
                  </span>
                  {selectedParticipant.kind === 'pc' && onOpenCharacterSheet ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 shrink-0 gap-1.5 text-xs"
                      aria-haspopup="dialog"
                      aria-label={t('sagaSession.playtable.carousel.openSheetOfAria', {
                        name: selectedParticipant.name,
                      })}
                      data-gm-carousel-open-sheet={selectedParticipant.refId}
                      onClick={() => onOpenCharacterSheet(selectedParticipant.refId)}
                    >
                      <IdentificationCard className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                      <span>{t('sagaSession.playtable.dock.fullSheetShort')}</span>
                    </Button>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-end gap-1.5">
                  <div className="space-y-1">
                    <Label htmlFor={amountInputId} className="text-xs">
                      {t('sagaSession.playtable.common.hpShort')}
                    </Label>
                    <Input
                      id={amountInputId}
                      type="number"
                      min={0}
                      max={9999}
                      value={quickAmount}
                      onChange={(e) => setQuickAmount(e.target.value)}
                      disabled={combatBusy || quickBusy}
                      aria-label={t('sagaSession.playtable.carousel.amountAria')}
                      className="min-h-11 w-20 font-mono text-xs tabular-nums"
                      data-gm-carousel-amount="true"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={combatBusy || quickBusy}
                    aria-busy={quickBusy || undefined}
                    onClick={() => void runQuickDamage('damage')}
                    className="min-h-11 flex-1 gap-1 text-xs"
                    data-gm-carousel-damage="true"
                  >
                    {quickBusy ? (
                      <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
                    ) : (
                      <Sword className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                    )}
                    <span>{t('sagaSession.playtable.dice.damage')}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={combatBusy || quickBusy}
                    aria-busy={quickBusy || undefined}
                    onClick={() => void runQuickDamage('heal')}
                    className="min-h-11 flex-1 gap-1 text-xs"
                    data-gm-carousel-heal="true"
                  >
                    {quickBusy ? (
                      <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
                    ) : (
                      <FirstAid className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                    )}
                    <span>{t('sagaSession.playtable.common.heal')}</span>
                  </Button>
                </div>
                {quickError ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {quickError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
