/**
 * useGamemasterLiveDice — GM dice drawer state, Escape focus restoration,
 * and roll/group-check command handlers.
 */
import { useEffect, useRef, useState } from 'react';
import type {
  DiceConsoleRollInput,
  GmGroupCheckPromptInput,
} from './playtable';
import { makeGmRollKey } from './gm-live-helpers';

export type GmDiceDrawerMode = 'none' | 'group-check' | 'secret-roll';

export function useGamemasterLiveDice({
  canUseGmControls,
  applyRollCommand,
}: {
  readonly canUseGmControls: boolean;
  readonly applyRollCommand: (
    payload: Record<string, unknown>,
    idempotencyKey: string,
  ) => Promise<boolean>;
}) {
  const [gmDiceDrawer, setGmDiceDrawer] = useState<GmDiceDrawerMode>('none');
  const [gmSecretRollMode, setGmSecretRollMode] = useState<boolean>(true);
  const groupCheckTriggerRef = useRef<HTMLButtonElement | null>(null);
  const secretRollTriggerRef = useRef<HTMLButtonElement | null>(null);
  const lastDrawerTriggerRef = useRef<'group-check' | 'secret-roll' | null>(null);

  const closeDiceDrawerAndRestoreFocus = () => {
    const last = lastDrawerTriggerRef.current;
    setGmDiceDrawer('none');
    requestAnimationFrame(() => {
      if (last === 'group-check') groupCheckTriggerRef.current?.focus();
      else if (last === 'secret-roll') secretRollTriggerRef.current?.focus();
    });
  };

  useEffect(() => {
    if (gmDiceDrawer === 'none') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      closeDiceDrawerAndRestoreFocus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gmDiceDrawer]);

  const handleGmRollFormula = async (input: DiceConsoleRollInput): Promise<boolean> => {
    if (!canUseGmControls) return false;
    const payload: Record<string, unknown> = {
      intent: 'dice-formula',
      formula: input.formula.trim(),
      mode: input.mode,
    };
    if (input.gmOnly) payload.gmOnly = true;
    if (input.label) payload.label = input.label;
    if (input.followUpToRollId) payload.followUpToRollId = input.followUpToRollId;
    return applyRollCommand(payload, makeGmRollKey('gm-dice'));
  };

  const handleGmPromptGroupCheck = async (input: GmGroupCheckPromptInput): Promise<boolean> => {
    if (!canUseGmControls) return false;
    return applyRollCommand(
      {
        action: 'promptGroupCheck',
        skill: input.skill,
        target: input.target,
        mode: input.mode,
        note: input.note,
      },
      makeGmRollKey('gm-group-check'),
    );
  };

  const handleGmClearGroupCheck = async (): Promise<boolean> => {
    if (!canUseGmControls) return false;
    return applyRollCommand(
      { action: 'clearGroupCheck' },
      makeGmRollKey('gm-group-check-clear'),
    );
  };

  return {
    gmDiceDrawer,
    setGmDiceDrawer,
    gmSecretRollMode,
    setGmSecretRollMode,
    groupCheckTriggerRef,
    secretRollTriggerRef,
    lastDrawerTriggerRef,
    closeDiceDrawerAndRestoreFocus,
    handleGmRollFormula,
    handleGmPromptGroupCheck,
    handleGmClearGroupCheck,
  };
}
