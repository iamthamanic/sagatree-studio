/**
 * CombatActionBar — Player combat action bar with ruleset `combat.actionSlots`
 * and 1-click host-authoritative combat rolls (MP-U03 / #1362).
 * Location: src/app/session/playtable/CombatActionBar.tsx
 *
 * Security & gameplay invariants:
 * - ZERO client-side RNG: all rolls dispatch via server `kind: 'roll'`.
 * - Outside the player's own turn, `main`/`move`/`free` and attack rolls are disabled;
 *   only `reaction` stays enabled for a conscious own PC with a reaction slot remaining.
 * - Unconscious / 0 HP PCs have ALL actions disabled (matching server resolver 422).
 */
import * as React from 'react';
import {
  CircleNotch,
  Crosshair,
  Flame,
  Footprints,
  HandPalm,
  Lightning,
  Sword,
} from '@phosphor-icons/react';
import { defaultRulesetRegistry, type RulesetKey } from '../../../domains/rules/kernel';
import type { SagaTreeSkillKey } from '../../../domains/rules/sagatree/character-creation';
import {
  currentEncounterActor,
  isEncounterActionSlot,
  type EncounterActionSlot,
  type EncounterParticipant,
  type EncounterState,
} from '../../../domains/session/contracts/combat-encounter';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';

export interface CombatActionBarProps {
  readonly encounter: EncounterState | null;
  readonly participant: EncounterParticipant | null;
  readonly rulesetKey?: RulesetKey;
  readonly attackSkill?: SagaTreeSkillKey;
  readonly damageFormula?: string;
  readonly critDamageFormula?: string;
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly isBusy?: boolean;
  readonly errorDetail?: string | null;
  readonly onSpendAction: (participantId: string, slot: EncounterActionSlot) => Promise<boolean>;
  readonly onAttackRoll?: (skill: SagaTreeSkillKey) => Promise<boolean>;
  readonly onDamageRoll?: (formula: string, label: string) => Promise<boolean>;
}

function slotIcon(slotId: string) {
  if (slotId === 'main') return Sword;
  if (slotId === 'move') return Footprints;
  if (slotId === 'reaction') return HandPalm;
  return Lightning;
}

function isParticipantUnconscious(participant: EncounterParticipant): boolean {
  if (participant.kind === 'pc' && !participant.hpRedacted && participant.hpCurrent <= 0) return true;
  return participant.conditions.some((cond) => {
    const lower = cond.trim().toLowerCase();
    return (
      lower === 'bewusstlos' ||
      lower === 'unconscious' ||
      lower === 'kampfunfähig' ||
      lower === 'tot' ||
      lower === 'dead'
    );
  });
}

export function CombatActionBar({
  encounter,
  participant,
  rulesetKey = 'sagatree-core',
  attackSkill = 'melee',
  damageFormula = '1d6',
  critDamageFormula = '2d6',
  readOnly = false,
  disabled = false,
  isBusy = false,
  errorDetail = null,
  onSpendAction,
  onAttackRoll,
  onDamageRoll,
}: CombatActionBarProps) {
  const { t } = useLocale();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = React.useState(false);
  const inFlightRef = React.useRef(false);
  const errorDetailRef = React.useRef(errorDetail);
  errorDetailRef.current = errorDetail;

  const resolvedRulesetKey: RulesetKey = React.useMemo(
    () => (defaultRulesetRegistry.find(rulesetKey) ? rulesetKey : 'sagatree-core'),
    [rulesetKey],
  );
  const actionSlots = React.useMemo(
    () => defaultRulesetRegistry.get(resolvedRulesetKey).combat.actionSlots,
    [resolvedRulesetKey],
  );

  React.useEffect(() => {
    setFeedback(null);
    setFeedbackIsError(false);
  }, [encounter?.round, encounter?.currentTurnIndex]);

  if (!encounter || encounter.status !== 'active' || !participant) {
    return null;
  }

  const currentActor = currentEncounterActor(encounter);
  const isMyTurn = currentActor?.id === participant.id;
  const unconscious = isParticipantUnconscious(participant);
  const isHiddenTurn = encounter.currentTurnIndex === -1;
  const blocked = readOnly || disabled;
  const showFullAttack = Boolean(onAttackRoll && onDamageRoll);

  const runAction = async (
    key: string,
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successText: string,
    failText: string,
  ) => {
    if (inFlightRef.current || isBusy || blocked) return;
    inFlightRef.current = true;
    setBusyKey(key);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      const outcome = await fn();
      if (outcome.ok) {
        setFeedbackIsError(false);
        setFeedback(successText);
      } else {
        setFeedbackIsError(true);
        setFeedback(outcome.error || errorDetailRef.current || failText);
      }
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(err instanceof Error ? err.message : failText);
    } finally {
      inFlightRef.current = false;
      setBusyKey(null);
    }
  };

  const canActThisTurn = !blocked && !unconscious && isMyTurn && busyKey === null && !isBusy;
  const hasMainAction = participant.actions.main >= 1;

  return (
    <section
      aria-label={t('sagaSession.playtable.combat.barAria')}
      data-combat-action-bar="v1"
      data-combat-my-turn={isMyTurn ? 'true' : 'false'}
      className="w-full min-w-0 space-y-2.5 rounded-xl border border-border bg-card p-2.5 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-foreground">
            {t('sagaSession.playtable.combat.title')}
          </span>
          <Badge
            variant={unconscious ? 'destructive' : isMyTurn ? 'default' : 'outline'}
            className="text-xs"
            data-combat-turn-badge="true"
          >
            {unconscious
              ? t('sagaSession.playtable.combat.statusUnconscious')
              : isMyTurn
                ? t('sagaSession.playtable.combat.statusYourTurn')
                : isHiddenTurn
                  ? t('sagaSession.playtable.combat.statusWaitHidden')
                  : t('sagaSession.playtable.combat.statusWaitTurn')}
          </Badge>
        </div>
        {participant.kind === 'pc' && !participant.hpRedacted ? (
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {t('sagaSession.playtable.combat.hpBadge', {
              current: participant.hpCurrent,
              max: participant.hpMax,
            })}
          </Badge>
        ) : null}
      </div>

      {/* Ruleset Action Economy Slots */}
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label={t('sagaSession.playtable.combat.slotsAria')}
      >
        {actionSlots.map((slot) => {
          if (!isEncounterActionSlot(slot.id, resolvedRulesetKey)) return null;
          const slotId: EncounterActionSlot = slot.id;
          const remaining = participant.actions[slotId] ?? 0;
          const isReaction = slotId === 'reaction';
          const enabled =
            !blocked &&
            !unconscious &&
            remaining >= 1 &&
            (isReaction || isMyTurn) &&
            busyKey === null &&
            !isBusy;
          const Icon = slotIcon(slot.id);
          const isThisBusy = busyKey === `slot:${slot.id}`;
          return (
            <Button
              key={slot.id}
              type="button"
              size="sm"
              variant={enabled && isMyTurn && slotId === 'main' && !showFullAttack ? 'default' : 'outline'}
              disabled={!enabled}
              aria-busy={isThisBusy || undefined}
              data-combat-action-slot={slot.id}
              data-combat-action-remaining={String(remaining)}
              title={
                unconscious
                  ? t('sagaSession.playtable.combat.slotTitleUnconscious')
                  : blocked
                    ? t('sagaSession.playtable.combat.slotTitleBlocked')
                    : !isReaction && !isMyTurn
                      ? t('sagaSession.playtable.combat.slotTitleNotYourTurn')
                      : remaining < 1
                        ? t('sagaSession.playtable.combat.slotTitleSpent')
                        : t('sagaSession.playtable.combat.slotTitleUse', { label: slot.label })
              }
              className="min-h-11 min-w-11 flex-1 basis-[7.5rem] gap-1.5 px-2.5 text-xs"
              onClick={() => {
                void runAction(
                  `slot:${slot.id}`,
                  async () => ({ ok: await onSpendAction(participant.id, slotId) }),
                  t('sagaSession.playtable.combat.slotUsed', { label: slot.label }),
                  t('sagaSession.playtable.combat.slotFailed', { label: slot.label }),
                );
              }}
            >
              {isThisBusy ? (
                <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
              ) : (
                <Icon className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              )}
              <span className="truncate" title={slot.label}>
                {slot.label}
              </span>
              <Badge variant="secondary" className="px-1.5 py-0 font-mono text-xs tabular-nums">
                {remaining}
              </Badge>
            </Button>
          );
        })}
      </div>

      {/* 1-Click Host-Authoritative Combat Rolls */}
      {onAttackRoll || onDamageRoll ? (
        <div
          className="flex flex-wrap gap-1.5 border-t border-border pt-2"
          role="group"
          aria-label={t('sagaSession.playtable.combat.quickAttacksAria')}
        >
          {showFullAttack && onAttackRoll && onDamageRoll ? (
            <Button
              type="button"
              size="sm"
              variant="default"
              disabled={!canActThisTurn || !hasMainAction}
              aria-busy={busyKey === 'full-attack' || undefined}
              data-combat-roll-action="full"
              title={t('sagaSession.playtable.combat.fullAttackTitle')}
              className="min-h-11 flex-1 basis-[7.5rem] gap-1.5 px-2.5 text-xs"
              onClick={() => {
                void runAction(
                  'full-attack',
                  async () => {
                    const spent = await onSpendAction(participant.id, 'main');
                    if (!spent) {
                      return { ok: false, error: t('sagaSession.playtable.combat.mainSpendError') };
                    }
                    const atk = await onAttackRoll(attackSkill);
                    if (!atk) {
                      return {
                        ok: false,
                        error: t('sagaSession.playtable.combat.fullAttackAtkError'),
                      };
                    }
                    const dmg = await onDamageRoll(
                      damageFormula,
                      t('sagaSession.playtable.dice.damage'),
                    );
                    if (!dmg) {
                      return {
                        ok: false,
                        error: t('sagaSession.playtable.combat.attackDmgError'),
                      };
                    }
                    return { ok: true };
                  },
                  t('sagaSession.playtable.combat.fullAttackSuccess'),
                  t('sagaSession.playtable.combat.fullAttackFailed'),
                );
              }}
            >
              {busyKey === 'full-attack' ? (
                <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
              ) : (
                <Sword className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              )}
              <span>{t('sagaSession.playtable.combat.fullAttack')}</span>
            </Button>
          ) : null}

          {onAttackRoll ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canActThisTurn}
              aria-busy={busyKey === 'attack-only' || undefined}
              data-combat-roll-action="attack"
              title={t('sagaSession.playtable.combat.attackOnlyTitle')}
              className="min-h-11 flex-1 basis-[6.5rem] gap-1.5 px-2.5 text-xs"
              onClick={() => {
                void runAction(
                  'attack-only',
                  async () => ({ ok: await onAttackRoll(attackSkill) }),
                  t('sagaSession.playtable.combat.attackSuccess'),
                  t('sagaSession.playtable.combat.attackFailed'),
                );
              }}
            >
              {busyKey === 'attack-only' ? (
                <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
              ) : (
                <Crosshair className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              )}
              <span>{t('sagaSession.playtable.combat.attackOnly')}</span>
            </Button>
          ) : null}

          {onDamageRoll ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canActThisTurn}
                aria-busy={busyKey === 'damage' || undefined}
                data-combat-roll-action="damage"
                title={t('sagaSession.playtable.combat.damageTitle', { formula: damageFormula })}
                className="min-h-11 flex-1 basis-[6rem] gap-1.5 px-2.5 text-xs"
                onClick={() => {
                  void runAction(
                    'damage',
                    async () => ({
                      ok: await onDamageRoll(damageFormula, t('sagaSession.playtable.dice.damage')),
                    }),
                    t('sagaSession.playtable.combat.damageSuccess', { formula: damageFormula }),
                    t('sagaSession.playtable.combat.damageFailed'),
                  );
                }}
              >
                {busyKey === 'damage' ? (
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
                disabled={!canActThisTurn}
                aria-busy={busyKey === 'crit-damage' || undefined}
                data-combat-roll-action="crit-damage"
                title={t('sagaSession.playtable.combat.critDamageTitle', {
                  formula: critDamageFormula,
                })}
                className="min-h-11 flex-1 basis-[6.5rem] gap-1.5 px-2.5 text-xs"
                onClick={() => {
                  void runAction(
                    'crit-damage',
                    async () => ({
                      ok: await onDamageRoll(
                        critDamageFormula,
                        t('sagaSession.playtable.combat.critDamage'),
                      ),
                    }),
                    t('sagaSession.playtable.combat.critDamageSuccess', {
                      formula: critDamageFormula,
                    }),
                    t('sagaSession.playtable.combat.critDamageFailed'),
                  );
                }}
              >
                {busyKey === 'crit-damage' ? (
                  <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
                ) : (
                  <Flame className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                )}
                <span>{t('sagaSession.playtable.combat.critDamage')}</span>
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {feedback ? (
        <p
          role={feedbackIsError ? 'alert' : 'status'}
          className={
            feedbackIsError
              ? 'text-xs font-medium text-destructive'
              : 'text-xs text-muted-foreground'
          }
        >
          {feedback}
        </p>
      ) : null}
    </section>
  );
}
