/**
 * InitiativeBar — Live encounter initiative strip with turn highlight, HP stages,
 * condition chips & GM "Nächster Zug" control (MP-U03 / #1362).
 * Location: src/app/session/playtable/InitiativeBar.tsx
 *
 * Security invariants:
 * - Defense-in-depth: filters `participant.hidden === true` for non-GM roles.
 * - For non-GM roles (`player` / `spectator`), NPCs ALWAYS show strictly qualitative
 *   `hpStage` (never numeric `hpCurrent`/`hpMax` or `0/0`).
 * - For GM role, if `hpRedacted === true`, shows `hpStage` instead of misleading `0/0 TP`.
 * - When `currentTurnIndex === -1` (hidden enemy turn), non-GMs see a neutral "Verdeckter Zug"
 *   indicator with zero leaked hidden actor details.
 */
import * as React from 'react';
import {
  ArrowRight,
  CircleNotch,
  Eye,
  ShieldChevron,
  Sword,
} from '@phosphor-icons/react';
import type { RulesetKey } from '../../../domains/rules/kernel';
import {
  currentEncounterActor,
  resolveConditionLabel,
  type EncounterParticipant,
  type EncounterState,
} from '../../../domains/session/contracts/combat-encounter';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

function hpStageKey(stage: EncounterParticipant['hpStage']) {
  if (stage === 'Unverletzt') return 'sagaSession.playtable.hpStage.uninjured' as const;
  if (stage === 'Angeschlagen') return 'sagaSession.playtable.hpStage.wounded' as const;
  if (stage === 'Schwer verletzt') return 'sagaSession.playtable.hpStage.critical' as const;
  if (stage === 'Kampfunfähig') return 'sagaSession.playtable.hpStage.incapacitated' as const;
  return 'sagaSession.playtable.hpStage.unknown' as const;
}

export type InitiativeBarRole = 'gm' | 'player' | 'spectator';

export interface InitiativeBarProps {
  readonly encounter: EncounterState | null;
  readonly role: InitiativeBarRole;
  readonly selfCharacterId?: string | null;
  readonly rulesetKey?: RulesetKey;
  readonly selectedParticipantId?: string | null;
  readonly onSelectParticipant?: (participant: EncounterParticipant) => void;
  readonly onNextTurn?: () => Promise<boolean>;
  readonly isBusy?: boolean;
  readonly errorDetail?: string | null;
}

export function InitiativeBar({
  encounter,
  role,
  selfCharacterId = null,
  rulesetKey = 'sagatree-core',
  selectedParticipantId = null,
  onSelectParticipant,
  onNextTurn,
  isBusy = false,
  errorDetail = null,
}: InitiativeBarProps) {
  const { t } = useLocale();
  const [nextTurnBusy, setNextTurnBusy] = React.useState(false);
  const [nextTurnError, setNextTurnError] = React.useState<string | null>(null);
  const inFlightRef = React.useRef(false);
  const errorDetailRef = React.useRef(errorDetail);
  errorDetailRef.current = errorDetail;

  React.useEffect(() => {
    setNextTurnError(null);
  }, [encounter?.round, encounter?.currentTurnIndex]);

  if (!encounter || encounter.status !== 'active') {
    return null;
  }

  const visibleParticipants =
    role === 'gm'
      ? encounter.participants
      : encounter.participants.filter((p) => p.hidden !== true);

  const currentActor = currentEncounterActor(encounter);
  const isHiddenTurn = role !== 'gm' && encounter.currentTurnIndex === -1;

  const handleNextTurn = async () => {
    if (!onNextTurn || role !== 'gm' || inFlightRef.current || isBusy) return;
    inFlightRef.current = true;
    setNextTurnBusy(true);
    setNextTurnError(null);
    try {
      const ok = await onNextTurn();
      if (!ok) {
        setNextTurnError(errorDetailRef.current || t('sagaSession.playtable.initiative.nextTurnError'));
      }
    } catch (err) {
      setNextTurnError(
        err instanceof Error ? err.message : t('sagaSession.playtable.initiative.nextTurnError'),
      );
    } finally {
      inFlightRef.current = false;
      setNextTurnBusy(false);
    }
  };

  const announcerText = isHiddenTurn
    ? t('sagaSession.playtable.initiative.announceHidden', { round: encounter.round })
    : currentActor
      ? t('sagaSession.playtable.initiative.announceTurn', { round: encounter.round, name: currentActor.name })
      : t('sagaSession.playtable.initiative.round', { round: encounter.round });

  return (
    <section
      aria-label={t('sagaSession.playtable.initiative.barAria')}
      data-initiative-bar="v1"
      data-initiative-role={role}
      data-initiative-round={String(encounter.round)}
      className="w-full min-w-0 space-y-2 rounded-xl border border-border bg-card p-2.5 text-card-foreground"
    >
      <span className="sr-only" aria-live="polite">
        {announcerText}
      </span>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-foreground">
            <Sword className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.playtable.initiative.title')}</span>
          </span>
          <Badge variant="outline" className="shrink-0 font-mono text-xs tabular-nums">
            {t('sagaSession.playtable.initiative.round', { round: encounter.round })}
          </Badge>
          {isHiddenTurn ? (
            <Badge
              variant="secondary"
              className="gap-1 text-xs"
              data-initiative-hidden-turn="true"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('sagaSession.playtable.initiative.hiddenTurn')}</span>
            </Badge>
          ) : currentActor ? (
            <Badge
              variant="default"
              className="max-w-full min-w-0 text-xs"
              title={currentActor.name}
              data-initiative-active-label="true"
            >
              <span className="truncate">
                {t('sagaSession.playtable.initiative.activeTurn', { name: currentActor.name })}
              </span>
            </Badge>
          ) : null}
        </div>

        {role === 'gm' && onNextTurn ? (
          <Button
            type="button"
            size="sm"
            className="min-h-11 shrink-0 gap-1.5 px-3 text-xs"
            disabled={isBusy || nextTurnBusy}
            aria-busy={nextTurnBusy || undefined}
            data-initiative-next-turn="true"
            onClick={() => {
              void handleNextTurn();
            }}
          >
            {nextTurnBusy ? (
              <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
            ) : (
              <ArrowRight className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            )}
            <span>{t('sagaSession.playtable.initiative.nextTurn')}</span>
          </Button>
        ) : null}
      </div>

      {nextTurnError ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {nextTurnError}
        </p>
      ) : null}

      <ul
        className="flex list-none gap-2 overflow-x-auto p-0 pb-1"
        aria-label={t('sagaSession.playtable.initiative.orderAria')}
      >
        {visibleParticipants.map((participant) => {
          const isCurrent = currentActor !== null && currentActor.id === participant.id;
          const isSelf =
            selfCharacterId !== null &&
            participant.kind === 'pc' &&
            participant.refId === selfCharacterId;
          const isSelected = selectedParticipantId === participant.id;
          const isHiddenForGm = role === 'gm' && participant.hidden === true;
          const showRedactedStage =
            participant.hpRedacted === true || (role !== 'gm' && participant.kind === 'npc');
          const hpLabel = showRedactedStage
            ? t(hpStageKey(participant.hpStage))
            : t('sagaSession.playtable.initiative.hpFraction', {
                current: participant.hpCurrent,
                max: participant.hpMax,
              });
          const isInteractive = Boolean(onSelectParticipant) && role === 'gm';

          const pillClasses = cn(
            'flex min-h-11 min-w-[9.5rem] max-w-[14rem] shrink-0 flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors',
            isCurrent
              ? 'border-primary bg-primary/15'
              : 'border-border bg-background',
            isSelected && 'ring-2 ring-accent ring-offset-1 ring-offset-card',
            isHiddenForGm && 'border-dashed',
            isInteractive &&
              'hover:border-accent hover:bg-accent/10 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          );

          const inner = (
            <>
              <div className="flex w-full min-w-0 items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <ShieldChevron
                    className={cn('h-4 w-4 shrink-0', isCurrent ? 'text-primary' : 'text-muted-foreground')}
                    weight="regular"
                    aria-hidden="true"
                  />
                  <span
                    className="truncate text-xs font-semibold text-foreground"
                    title={participant.name}
                  >
                    {participant.name}
                    {isSelf ? ` ${t('sagaSession.playtable.initiative.selfSuffix')}` : ''}
                    {isCurrent ? (
                      <span className="sr-only"> {t('sagaSession.playtable.initiative.currentTurnSr')}</span>
                    ) : null}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-foreground">
                  <span className="sr-only">{t('sagaSession.playtable.initiative.title')} </span>
                  {participant.initiative}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <Badge
                  variant={showRedactedStage ? 'outline' : 'secondary'}
                  className="text-xs tabular-nums"
                  data-initiative-hp-stage={showRedactedStage ? (participant.hpStage ?? 'Unbekannt') : undefined}
                >
                  {hpLabel}
                </Badge>
                {isHiddenForGm ? (
                  <Badge variant="outline" className="gap-1 border-primary/50 text-xs text-foreground">
                    <Eye className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
                    <span>{t('sagaSession.playtable.initiative.hiddenBadge')}</span>
                  </Badge>
                ) : null}
                {participant.conditions.map((cond) => (
                  <Badge key={cond} variant="outline" className="text-xs">
                    {resolveConditionLabel(cond, rulesetKey)}
                  </Badge>
                ))}
              </div>
            </>
          );

          return (
            <li key={participant.id} className="shrink-0">
              {isInteractive ? (
                <button
                  type="button"
                  data-initiative-item={participant.id}
                  data-initiative-current={isCurrent ? 'true' : 'false'}
                  data-initiative-hidden-gm={isHiddenForGm ? 'true' : undefined}
                  aria-pressed={isSelected}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => onSelectParticipant?.(participant)}
                  className={pillClasses}
                >
                  {inner}
                </button>
              ) : (
                <div
                  data-initiative-item={participant.id}
                  data-initiative-current={isCurrent ? 'true' : 'false'}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={pillClasses}
                >
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
