/**
 * useCombatEncounter — Runtime-backed combat encounter read/mutate (#300).
 * Location: src/app/session/hooks/useCombatEncounter.ts
 */
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import type { RulesetKey } from '../../../domains/rules/kernel';
import {
  parseCombatCommandInput,
  parseConditionCommandInput,
  parseDamageCommandInput,
  readEncounterState,
  type CombatCommandInput,
  type ConditionCommandInput,
  type DamageCommandInput,
  type EncounterState,
} from '../../../domains/session/contracts/combat-encounter';
import type { SessionPresenceEntry } from '../../../domains/session/contracts/session-runtime';
import { projectService } from '../../../infrastructure/project/project-service';
import { useSessionRuntime } from './useSessionRuntime';

export interface UseCombatEncounterResult {
  encounter: EncounterState | null;
  combatActive: boolean;
  roster: readonly SessionPresenceEntry[];
  isLoading: boolean;
  error: string | null;
  isBusy: boolean;
  sessionId: string | null;
  resync: () => Promise<void>;
  runCombat: (input: CombatCommandInput) => Promise<boolean>;
  applyDamage: (input: DamageCommandInput) => Promise<boolean>;
  applyCondition: (input: ConditionCommandInput) => Promise<boolean>;
}

export function useCombatEncounter(input: {
  sagaPublicId: string;
  sessionPublicId: string;
  enabled?: boolean;
}): UseCombatEncounterResult {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const enabled = input.enabled !== false;
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(enabled);
  const [isBusy, setIsBusy] = useState(false);
  const inFlightRef = useRef(false);
  const sessionGenRef = useRef(0);

  const runtime = useSessionRuntime(enabled ? sessionId : null);

  useEffect(() => {
    const gen = ++sessionGenRef.current;
    let cancelled = false;
    setCommandError(null);
    if (!enabled || !input.sagaPublicId || !input.sessionPublicId) {
      setIsBootstrapping(false);
      setBootstrapError(null);
      setSessionId(null);
      return;
    }
    setIsBootstrapping(true);
    setBootstrapError(null);
    setSessionId(null);

    const load = async () => {
      try {
        const { session } = await projectService.getSessionByPublicIds(
          input.sagaPublicId,
          input.sessionPublicId,
        );
        if (cancelled || gen !== sessionGenRef.current) return;
        setSessionId(session.id);
        setIsBootstrapping(false);
      } catch (err) {
        if (cancelled || gen !== sessionGenRef.current) return;
        setBootstrapError(
          err instanceof Error ? err.message : tRef.current('sagaSession.hooks.combat.loadError'),
        );
        setIsBootstrapping(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, input.sagaPublicId, input.sessionPublicId]);

  const shared = runtime.state?.gameplay.shared ?? {};
  const rulesetKey: RulesetKey =
    typeof shared.rulesetKey === 'string' && shared.rulesetKey.trim()
      ? (shared.rulesetKey.trim() as RulesetKey)
      : 'sagatree-core';
  const encounter = readEncounterState(shared, rulesetKey);
  const combatActive = runtime.state?.gameplay.combatActive === true;

  const runCombat = async (command: CombatCommandInput): Promise<boolean> => {
    if (!enabled || inFlightRef.current) return false;
    const gen = sessionGenRef.current;
    inFlightRef.current = true;
    try {
      setIsBusy(true);
      setCommandError(null);
      const parsed = parseCombatCommandInput({ ...command } as unknown as Record<string, unknown>);
      const payload: Record<string, unknown> = { action: parsed.action };
      if (parsed.action === 'start') {
        payload.participants = parsed.participants.map((p) => ({
          kind: p.kind,
          refId: p.refId,
          name: p.name ?? null,
          ...(p.kind === 'npc' && p.hidden === true ? { hidden: true } : {}),
        }));
      }
      if (parsed.action === 'spendAction') {
        payload.participantId = parsed.participantId;
        payload.slot = parsed.slot;
      }
      const next = await runtime.applyCommand({
        kind: 'combat',
        payload,
        idempotencyKey: `combat:${parsed.action}:${crypto.randomUUID()}`,
      });
      return next !== null;
    } catch (err) {
      if (gen === sessionGenRef.current) {
        setCommandError(
          err instanceof Error ? err.message : t('sagaSession.hooks.combat.commandFailed'),
        );
      }
      return false;
    } finally {
      inFlightRef.current = false;
      if (gen === sessionGenRef.current) setIsBusy(false);
    }
  };

  const applyDamage = async (command: DamageCommandInput): Promise<boolean> => {
    if (!enabled || inFlightRef.current) return false;
    const gen = sessionGenRef.current;
    inFlightRef.current = true;
    try {
      setIsBusy(true);
      setCommandError(null);
      const parsed = parseDamageCommandInput({ ...command });
      const next = await runtime.applyCommand({
        kind: 'damage',
        payload: {
          participantId: parsed.participantId,
          amount: parsed.amount,
          mode: parsed.mode,
        },
        idempotencyKey: `damage:${parsed.mode}:${crypto.randomUUID()}`,
      });
      return next !== null;
    } catch (err) {
      if (gen === sessionGenRef.current) {
        setCommandError(
          err instanceof Error ? err.message : t('sagaSession.hooks.combat.damageFailed'),
        );
      }
      return false;
    } finally {
      inFlightRef.current = false;
      if (gen === sessionGenRef.current) setIsBusy(false);
    }
  };

  const applyCondition = async (command: ConditionCommandInput): Promise<boolean> => {
    if (!enabled || inFlightRef.current) return false;
    const gen = sessionGenRef.current;
    inFlightRef.current = true;
    try {
      setIsBusy(true);
      setCommandError(null);
      const parsed = parseConditionCommandInput({ ...command });
      const next = await runtime.applyCommand({
        kind: 'condition',
        payload: {
          participantId: parsed.participantId,
          op: parsed.op,
          condition: parsed.condition,
        },
        idempotencyKey: `condition:${parsed.op}:${crypto.randomUUID()}`,
      });
      return next !== null;
    } catch (err) {
      if (gen === sessionGenRef.current) {
        setCommandError(
          err instanceof Error ? err.message : t('sagaSession.hooks.combat.conditionFailed'),
        );
      }
      return false;
    } finally {
      inFlightRef.current = false;
      if (gen === sessionGenRef.current) setIsBusy(false);
    }
  };

  return {
    encounter,
    combatActive,
    roster: runtime.state?.roster ?? [],
    isLoading: isBootstrapping || runtime.isLoading,
    error: commandError ?? bootstrapError ?? runtime.commandError ?? runtime.error,
    isBusy,
    sessionId,
    resync: runtime.resync,
    runCombat,
    applyDamage,
    applyCondition,
  };
}
