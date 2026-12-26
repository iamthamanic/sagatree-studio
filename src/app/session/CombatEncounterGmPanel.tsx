/**
 * CombatEncounterGmPanel — GM controls for encounter start/turn/HP/conditions (#300).
 * Location: src/app/session/CombatEncounterGmPanel.tsx
 *
 * Also hosts DeathLifecycleControls (#373) for selected PC participants.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import { CaretRight, Eye } from '@phosphor-icons/react';
import { useLocale, type I18nContextValue } from '../../lib/i18n';
import { defaultRulesetRegistry, type RulesetKey } from '../../domains/rules/kernel';
import type { NpcCreatureInstance } from '../../domains/npc-creature';
import {
  currentEncounterActor,
  getCombatActionSlots,
  isEncounterActionSlot,
  resolveConditionLabel,
  type EncounterActionSlot,
  type EncounterParticipant,
  type EncounterState,
} from '../../domains/session/contracts/combat-encounter';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';
import type { SessionPresenceEntry } from '../../domains/session/contracts/session-runtime';
import { listNpcCreatureInstances } from '../../infrastructure/npc-creature/npc-creature-service';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { Checkbox } from '../../shared/ui/checkbox';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import { DeathLifecycleControls } from './DeathLifecycleControls';

type CombatEncounterGmPanelProps = {
  projectId: string | null;
  roster: readonly SessionPresenceEntry[];
  encounter: EncounterState | null;
  combatActive: boolean;
  isBusy: boolean;
  error: string | null;
  sessionId?: string | null;
  access?: LiveSessionAccess | null;
  rulesetKey?: RulesetKey;
  /** Optional lifted NPC instance list (avoids duplicate fetches when mounted with GmActionPalette). */
  instances?: readonly NpcCreatureInstance[];
  selectedEntityId?: string | null;
  onSelectEntity?: (participant: EncounterParticipant) => void;
  onStart: (participants: Array<{ kind: 'pc' | 'npc'; refId: string; name?: string; hidden?: boolean }>) => Promise<boolean>;
  onEnd: () => Promise<boolean>;
  onNextTurn: () => Promise<boolean>;
  onDamage: (participantId: string, amount: number, mode: 'damage' | 'heal') => Promise<boolean>;
  onCondition: (participantId: string, op: 'add' | 'remove', condition: string) => Promise<boolean>;
  onSpendAction: (participantId: string, slot: EncounterActionSlot) => Promise<boolean>;
};

export function CombatEncounterGmPanel({
  projectId,
  roster,
  encounter,
  combatActive,
  isBusy,
  error,
  sessionId = null,
  access = null,
  rulesetKey = 'sagatree-core',
  instances: externalInstances,
  selectedEntityId = null,
  onSelectEntity,
  onStart,
  onEnd,
  onNextTurn,
  onDamage,
  onCondition,
  onSpendAction,
}: CombatEncounterGmPanelProps) {
  const { t } = useLocale();
  const idPrefix = useId();
  const [localInstances, setLocalInstances] = useState<NpcCreatureInstance[]>([]);
  const [selectedPcs, setSelectedPcs] = useState<Record<string, boolean>>({});
  const [selectedNpcs, setSelectedNpcs] = useState<Record<string, boolean>>({});
  const [hiddenNpcs, setHiddenNpcs] = useState<Record<string, boolean>>({});
  const [targetId, setTargetId] = useState('');
  const [amount, setAmount] = useState('5');
  const [condition, setCondition] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const instances = externalInstances ?? localInstances;
  const resolvedRulesetKey: RulesetKey = useMemo(
    () => (defaultRulesetRegistry.find(rulesetKey) ? rulesetKey : 'sagatree-core'),
    [rulesetKey],
  );
  const actionSlots = useMemo(() => getCombatActionSlots(resolvedRulesetKey), [resolvedRulesetKey]);
  const conditionPresets = useMemo(
    () => defaultRulesetRegistry.get(resolvedRulesetKey).combat.conditions,
    [resolvedRulesetKey],
  );

  useEffect(() => {
    if (externalInstances !== undefined) return;
    let cancelled = false;
    if (!projectId) {
      setLocalInstances([]);
      return;
    }
    void listNpcCreatureInstances(projectId)
      .then((rows) => {
        if (!cancelled) {
          setLocalInstances(
            rows.filter((inst) => !sessionId || !inst.sessionId || inst.sessionId === sessionId),
          );
        }
      })
      .catch(() => {
        if (!cancelled) setLocalInstances([]);
      });
    return () => {
      cancelled = true;
    };
  }, [externalInstances, projectId, sessionId]);

  useEffect(() => {
    setSelectedPcs({});
    setSelectedNpcs({});
    setHiddenNpcs({});
    setTargetId('');
    setMessage(null);
  }, [projectId, sessionId]);

  useEffect(() => {
    if (encounter?.status !== 'active' || encounter.participants.length === 0) {
      setTargetId('');
      return;
    }
    if (
      selectedEntityId &&
      encounter.participants.some((p) => p.id === selectedEntityId) &&
      targetId !== selectedEntityId
    ) {
      setTargetId(selectedEntityId);
      return;
    }
    if (!targetId || !encounter.participants.some((p) => p.id === targetId)) {
      setTargetId(encounter.participants[0]?.id ?? '');
    }
  }, [encounter, selectedEntityId, targetId]);

  const actor = encounter ? currentEncounterActor(encounter) : null;
  const active = encounter?.status === 'active';

  const togglePc = (characterId: string) => {
    setSelectedPcs((prev) => ({ ...prev, [characterId]: !prev[characterId] }));
  };

  const toggleNpc = (instanceId: string) => {
    setSelectedNpcs((prev) => {
      const nextChecked = !prev[instanceId];
      if (!nextChecked) {
        setHiddenNpcs((hPrev) => {
          if (!hPrev[instanceId]) return hPrev;
          const next = { ...hPrev };
          delete next[instanceId];
          return next;
        });
      }
      return { ...prev, [instanceId]: nextChecked };
    });
  };

  const toggleNpcHidden = (instanceId: string) => {
    setHiddenNpcs((prev) => ({ ...prev, [instanceId]: !prev[instanceId] }));
  };

  const startEncounter = async () => {
    setMessage(null);
    const participants: Array<{ kind: 'pc' | 'npc'; refId: string; name?: string; hidden?: boolean }> = [];
    for (const entry of roster) {
      if (entry.characterId && selectedPcs[entry.characterId]) {
        participants.push({ kind: 'pc', refId: entry.characterId });
      }
    }
    for (const instance of instances) {
      if (selectedNpcs[instance.id]) {
        participants.push({
          kind: 'npc',
          refId: instance.id,
          name: instance.displayName,
          ...(hiddenNpcs[instance.id] ? { hidden: true } : {}),
        });
      }
    }
    if (participants.length === 0) {
      setMessage(t('sagaSession.combat.encounter.selectAtLeastOne'));
      return;
    }
    try {
      const ok = await onStart(participants);
      setMessage(
        ok
          ? t('sagaSession.combat.encounter.started')
          : t('sagaSession.combat.encounter.startFailed'),
      );
      if (ok) {
        setSelectedPcs({});
        setSelectedNpcs({});
        setHiddenNpcs({});
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('sagaSession.combat.encounter.startFailed'));
    }
  };

  const runDamage = async (mode: 'damage' | 'heal') => {
    setMessage(null);
    if (!targetId) {
      setMessage(t('sagaSession.combat.encounter.selectTarget'));
      return;
    }
    const raw = amount.trim();
    if (!/^\d+$/.test(raw)) {
      setMessage(t('sagaSession.combat.encounter.invalidAmount'));
      return;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 9999) {
      setMessage(t('sagaSession.combat.encounter.invalidAmount'));
      return;
    }
    try {
      const ok = await onDamage(targetId, n, mode);
      setMessage(
        ok
          ? mode === 'heal'
            ? t('sagaSession.combat.encounter.healApplied')
            : t('sagaSession.combat.encounter.damageApplied')
          : t('sagaSession.combat.encounter.actionFailed'),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('sagaSession.combat.encounter.actionFailed'));
    }
  };

  const runCondition = async (op: 'add' | 'remove') => {
    setMessage(null);
    if (!targetId || !condition.trim()) {
      setMessage(t('sagaSession.combat.encounter.conditionRequired'));
      return;
    }
    try {
      const ok = await onCondition(targetId, op, condition.trim());
      setMessage(
        ok
          ? t('sagaSession.combat.encounter.conditionUpdated')
          : t('sagaSession.combat.encounter.conditionFailed'),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('sagaSession.combat.encounter.conditionFailed'));
    }
  };

  const runSimpleAction = async (fn: () => Promise<boolean>, okMsg: string, errMsg: string) => {
    setMessage(null);
    try {
      const ok = await fn();
      setMessage(ok ? okMsg : errMsg);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : errMsg);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-4" data-combat-encounter-gm="v1">
      <div>
        <h4 className="mb-1 text-sm md:text-base">{t('sagaSession.combat.encounter.title')}</h4>
        <p className="mb-3 text-xs text-muted-foreground">
          {t('sagaSession.combat.encounter.description')}
        </p>
      </div>

      {!active ? (
        <div className="space-y-3 rounded-md border border-border/60 p-3">
          <p className="text-xs font-medium">{t('sagaSession.combat.encounter.pickParticipants')}</p>
          <div className="space-y-2">
            <Label className="text-xs">{t('sagaSession.combat.encounter.pcsLabel')}</Label>
            {roster.filter((r) => r.characterId).length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('sagaSession.combat.encounter.noPcs')}</p>
            ) : (
              roster
                .filter((r) => r.characterId)
                .map((r) => {
                  const charId = r.characterId as string;
                  const checkboxId = `${idPrefix}-pc-${r.userId}`;
                  return (
                    <Label
                      key={r.userId}
                      htmlFor={checkboxId}
                      className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-normal"
                    >
                      <Checkbox
                        id={checkboxId}
                        checked={Boolean(selectedPcs[charId])}
                        onCheckedChange={() => togglePc(charId)}
                        disabled={isBusy}
                        data-combat-select-pc={charId}
                      />
                      <span className="truncate">{charId}</span>
                    </Label>
                  );
                })
            )}
          </div>
          <div className="space-y-2">
            <Label className="text-xs">{t('sagaSession.combat.encounter.npcsLabel')}</Label>
            {instances.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t('sagaSession.combat.encounter.noNpcs')}
              </p>
            ) : (
              instances.map((instance) => {
                const pickId = `${idPrefix}-npc-${instance.id}`;
                const hideId = `${idPrefix}-hide-${instance.id}`;
                return (
                  <div key={instance.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <Label
                      htmlFor={pickId}
                      className="flex min-h-11 cursor-pointer items-center gap-2 font-normal"
                    >
                      <Checkbox
                        id={pickId}
                        checked={Boolean(selectedNpcs[instance.id])}
                        onCheckedChange={() => toggleNpc(instance.id)}
                        disabled={isBusy}
                        data-combat-select-npc={instance.id}
                      />
                      <span className="truncate">
                        {t('sagaSession.combat.encounter.npcHpOption', {
                          name: instance.displayName,
                          current: instance.runtime.currentHp,
                          max: instance.snapshot.maxHealth,
                        })}
                      </span>
                    </Label>
                    <Label
                      htmlFor={hideId}
                      className="flex min-h-11 cursor-pointer items-center gap-1.5 font-normal text-muted-foreground"
                    >
                      <Checkbox
                        id={hideId}
                        checked={Boolean(hiddenNpcs[instance.id])}
                        onCheckedChange={() => toggleNpcHidden(instance.id)}
                        disabled={isBusy || !selectedNpcs[instance.id]}
                        data-combat-hide-npc={instance.id}
                      />
                      <Eye className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                      <span>{t('sagaSession.combat.encounter.hiddenLabel')}</span>
                    </Label>
                  </div>
                );
              })
            )}
          </div>
          <Button
            type="button"
            size="sm"
            className="min-h-11"
            onClick={() => void startEncounter()}
            disabled={isBusy || !projectId}
            data-combat-start
          >
            {t('sagaSession.combat.encounter.startButton')}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="rounded-md border border-primary/40 bg-primary/10 p-3 text-xs"
            data-combat-active-banner
          >
            <p className="font-medium">
              {t('sagaSession.combat.encounter.roundLabel', { round: encounter?.round ?? 1 })}
              {actor ? ` · ${t('sagaSession.combat.encounter.turnLabel', { name: actor.name })}` : ''}
              {combatActive ? ` · ${t('sagaSession.combat.encounter.activeLabel')}` : ''}
            </p>
          </div>

          <div className="space-y-2" data-combat-initiative-list>
            {(encounter?.participants ?? []).map((p, index) => (
              <ParticipantRow
                key={p.id}
                participant={p}
                rulesetKey={resolvedRulesetKey}
                t={t}
                isCurrent={index === (encounter?.currentTurnIndex ?? -1)}
                selected={targetId === p.id}
                onSelect={() => {
                  setTargetId(p.id);
                  onSelectEntity?.(p);
                }}
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11"
              disabled={isBusy}
              onClick={() =>
                void runSimpleAction(
                  onNextTurn,
                  t('sagaSession.combat.encounter.nextTurnDone'),
                  t('sagaSession.combat.encounter.nextTurnFailed'),
                )
              }
              data-combat-next-turn
            >
              {t('sagaSession.combat.encounter.nextTurnButton')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="min-h-11"
              disabled={isBusy}
              onClick={() =>
                void runSimpleAction(
                  onEnd,
                  t('sagaSession.combat.encounter.ended'),
                  t('sagaSession.combat.encounter.endFailed'),
                )
              }
              data-combat-end
            >
              {t('sagaSession.combat.encounter.endButton')}
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="combat-amount" className="text-xs">{t('sagaSession.combat.encounter.damageHealLabel')}</Label>
              <Input
                id="combat-amount"
                type="number"
                min={0}
                max={9999}
                className="min-h-11 tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isBusy}
                data-combat-amount
              />
            </div>
            <div className="flex items-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={isBusy || !targetId}
                onClick={() => void runDamage('damage')}
                data-combat-damage
              >
                {t('sagaSession.combat.encounter.damageButton')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={isBusy || !targetId}
                onClick={() => void runDamage('heal')}
                data-combat-heal
              >
                {t('sagaSession.combat.encounter.healButton')}
              </Button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="combat-condition" className="text-xs">{t('sagaSession.combat.encounter.conditionLabel')}</Label>
              <Input
                id="combat-condition"
                className="min-h-11"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder={t('sagaSession.combat.encounter.conditionPlaceholder')}
                disabled={isBusy}
                data-combat-condition
              />
            </div>
            <div className="flex items-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={isBusy || !targetId}
                onClick={() => void runCondition('add')}
                data-combat-condition-add
              >
                {t('sagaSession.combat.encounter.addButton')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={isBusy || !targetId}
                onClick={() => void runCondition('remove')}
                data-combat-condition-remove
              >
                {t('sagaSession.combat.encounter.removeButton')}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('sagaSession.combat.encounter.knownConditionsAria')}>
            {conditionPresets.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={isBusy || !targetId}
                onClick={() => setCondition(preset.id)}
                className="min-h-11 text-xs"
              >
                {preset.label}
              </Button>
            ))}
          </div>

          {actor ? (
            <div className="flex flex-wrap gap-2">
              {actionSlots.map((slotSpec) => {
                if (!isEncounterActionSlot(slotSpec.id, resolvedRulesetKey)) return null;
                const slot = slotSpec.id;
                return (
                  <Button
                    key={slot}
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-11 text-xs"
                    disabled={isBusy || actor.actions[slot] < 1}
                    onClick={() =>
                      void runSimpleAction(
                        () => onSpendAction(actor.id, slot),
                        t('sagaSession.combat.encounter.slotSpent', { label: slotSpec.label }),
                        t('sagaSession.combat.encounter.actionFailed'),
                      )
                    }
                    data-combat-spend={slot}
                  >
                    {slotSpec.label} ({actor.actions[slot]})
                  </Button>
                );
              })}
            </div>
          ) : null}

          {(() => {
            const selected =
              encounter?.participants.find((p) => p.id === targetId) ?? null;
            const lifeCharacterId = selected?.kind === 'pc' ? selected.refId : null;
            return (
              <div data-death-lifecycle-slot="v1" className="pt-2">
                <DeathLifecycleControls
                  sessionId={sessionId}
                  access={access}
                  characterId={lifeCharacterId}
                  participantId={selected?.kind === 'pc' ? selected.id : null}
                  characterName={selected?.kind === 'pc' ? selected.name : null}
                />
              </div>
            );
          })()}
        </div>
      )}

      {!combatActive ? (
        <div data-death-lifecycle-slot="idle" className="pt-2">
          <DeathLifecycleControls
            sessionId={sessionId}
            access={access}
            characterId={
              roster.find((r) => typeof r.characterId === 'string' && r.characterId)?.characterId
              ?? null
            }
            participantId={null}
            characterName={null}
          />
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-destructive" role="alert" data-combat-error>
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="text-xs text-muted-foreground" role="status" aria-live="polite" data-combat-message>
          {message}
        </p>
      ) : null}
    </div>
  );
}

function ParticipantRow({
  participant,
  rulesetKey,
  t,
  isCurrent,
  selected,
  onSelect,
}: {
  participant: EncounterParticipant;
  rulesetKey: RulesetKey;
  t: I18nContextValue['t'];
  isCurrent: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const condLabels = participant.conditions.map((c) => resolveConditionLabel(c, rulesetKey));
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-current={isCurrent ? 'step' : undefined}
      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors hover:border-accent hover:bg-accent/10 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
        selected ? 'border-primary bg-primary/10' : 'border-border/60'
      } ${isCurrent ? 'ring-1 ring-primary' : ''} ${participant.hidden ? 'border-dashed' : ''}`}
      data-combat-participant={participant.id}
      data-combat-current={isCurrent ? 'true' : 'false'}
    >
      <span className="flex min-w-0 items-center gap-1.5 font-medium">
        {isCurrent ? (
          <CaretRight className="h-3.5 w-3.5 shrink-0 text-primary" weight="bold" aria-hidden="true" />
        ) : null}
        <span className="truncate" title={participant.name}>
          {participant.name}
          <span className="ml-1 text-muted-foreground">
            ({participant.kind === 'pc' ? 'PC' : 'NPC'} · {t('sagaSession.combat.encounter.initLabel', { value: participant.initiative })})
          </span>
        </span>
        {participant.hidden ? (
          <Badge variant="outline" className="shrink-0 gap-1 border-primary/50 text-xs text-foreground">
            <Eye className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.combat.encounter.hiddenLabel')}</span>
          </Badge>
        ) : null}
      </span>
      <span className="shrink-0 tabular-nums">
        {participant.hpRedacted
          ? (participant.hpStage ?? t('sagaSession.combat.encounter.unknownHpStage'))
          : t('sagaSession.combat.encounter.hpValue', {
              current: participant.hpCurrent,
              max: participant.hpMax,
            })}
        {condLabels.length > 0 ? ` · ${condLabels.join(', ')}` : ''}
      </span>
    </button>
  );
}
