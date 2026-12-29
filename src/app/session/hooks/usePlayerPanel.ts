/**
 * usePlayerPanel — Loads session runtime + character for Player Panel V1 (#298/#299, #1361).
 * Location: src/app/session/hooks/usePlayerPanel.ts
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPlayerPanelModel,
  type PlayerPanelModel,
} from '../../../domains/session/contracts/player-panel';
import type { RulesetKey } from '../../../domains/rules/kernel';
import type { SagaTreeSkillKey } from '../../../domains/rules/sagatree/character-creation';
import {
  buildParticipantId,
  isEncounterActionSlot,
  type EncounterActionSlot,
} from '../../../domains/session/contracts/combat-encounter';
import {
  readActiveGroupCheck,
  readRollFeed,
  type GroupCheckPrompt,
  type RollMode,
  type SharedRollFeedEntry,
} from '../../../domains/session/contracts/shared-rolls';
import {
  readBoard2DState,
  type Board2DState,
} from '../../../domains/session/contracts/board-2d';
import type { CharacterVm } from '../../../domains/character';
import { assertUrlCharacterMatchesMembership } from '../../../domains/session/contracts/player-character-assignment';
import { characterService } from '../../../infrastructure/character/character-service';
import { projectService } from '../../../infrastructure/project/project-service';
import { sessionService } from '../../../infrastructure/session/session-service';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { useSessionRuntime } from './useSessionRuntime';

export interface RequestCheckOptions {
  mode?: RollMode;
  useDrive?: boolean;
}

export interface RollFormulaInput {
  formula: string;
  mode?: RollMode;
  label?: string;
  followUpToRollId?: string | null;
}

export interface AnswerGroupCheckInput {
  promptId: string;
  skill: string;
  mode?: RollMode;
  useDrive?: boolean;
}

export interface SheetActionResources {
  readonly tempHp: number;
  readonly drive: number | null;
  readonly driveMax: number;
  readonly lastRest: string | null;
}

export type PlayerSheetActionKind =
  | 'shortRest'
  | 'longRest'
  | 'resetResources'
  | 'setTempHp'
  | 'setDrive'
  | 'setGmNote'
  | 'setSceneVisible';

export interface UsePlayerPanelResult {
  model: PlayerPanelModel;
  sessionId: string | null;
  selfUserId: string | null;
  rulesetKey: RulesetKey;
  rollFeed: readonly SharedRollFeedEntry[];
  activeGroupCheck: GroupCheckPrompt | null;
  board: Board2DState | null;
  sheetResources: SheetActionResources;
  sceneVisible: boolean;
  /** Transient command error (does not lock out player controls). */
  commandError: string | null;
  runtimeError: string | null;
  isBootstrapping: boolean;
  resync: () => Promise<void>;
  requestCheck: (skill: SagaTreeSkillKey, options?: RequestCheckOptions) => Promise<boolean>;
  rollFormula: (input: RollFormulaInput) => Promise<boolean>;
  answerGroupCheck: (input: AnswerGroupCheckInput) => Promise<boolean>;
  spendAction: (participantId: string, slot: EncounterActionSlot) => Promise<boolean>;
  runSheetAction: (action: PlayerSheetActionKind, extra?: Record<string, unknown>) => Promise<boolean>;
  moveBoardToken: (tokenId: string, x: number, y: number) => Promise<import('../playtable').BoardMoveResult>;
}

function makeRollIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${performance.now()}`;
}

export function usePlayerPanel(input: {
  sagaPublicId: string;
  sessionPublicId: string;
  characterPublicId: string | null;
  /** Set false when caller passes an external hook instance to avoid duplicate SSE streams. */
  enabled?: boolean;
}): UsePlayerPanelResult {
  const enabled = input.enabled !== false;
  const { user } = useAuth();
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [character, setCharacter] = useState<CharacterVm | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(enabled);
  const mutationInFlightRef = useRef(false);

  const runtime = useSessionRuntime(enabled && input.characterPublicId ? sessionId : null);

  useEffect(() => {
    if (!enabled) {
      setIsBootstrapping(false);
      setBootstrapError(null);
      setSessionId(null);
      setCharacter(null);
      return;
    }
    let cancelled = false;
    setIsBootstrapping(true);
    setBootstrapError(null);
    setSessionId(null);
    setCharacter(null);

    const load = async () => {
      try {
        const { session } = await projectService.getSessionByPublicIds(
          input.sagaPublicId,
          input.sessionPublicId,
        );
        if (cancelled) return;
        setSessionId(session.id);

        if (!input.characterPublicId) {
          setBootstrapError(tRef.current('sagaSession.hooks.playerPanel.missingCharacterRoute'));
          setCharacter(null);
          setIsBootstrapping(false);
          return;
        }

        const detail = await sessionService.getSessionById(session.id);
        if (cancelled) return;
        const membership = detail.players.find((p) => p.userId === user?.id);
        if (!membership?.characterId) {
          setBootstrapError(tRef.current('sagaSession.hooks.playerPanel.noCharacterBound'));
          setIsBootstrapping(false);
          return;
        }

        const bound = await characterService.getCharacterById(membership.characterId);
        if (cancelled) return;
        assertUrlCharacterMatchesMembership({
          urlCharacterPublicId: input.characterPublicId,
          membershipCharacterPublicId: bound.publicId,
        });
        setCharacter(bound);
        setIsBootstrapping(false);
      } catch (err) {
        if (cancelled) return;
        setBootstrapError(
          err instanceof Error ? err.message : tRef.current('sagaSession.hooks.playerPanel.loadError'),
        );
        setIsBootstrapping(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, input.sagaPublicId, input.sessionPublicId, input.characterPublicId, user?.id]);

  const errorMessage = bootstrapError ?? runtime.error;
  const model = buildPlayerPanelModel({
    character,
    runtime: runtime.state,
    selfUserId: user?.id ?? null,
    isLoading: isBootstrapping || runtime.isLoading,
    errorMessage,
    characterPublicId: input.characterPublicId,
  });

  const shared = runtime.state?.gameplay.shared;
  const rulesetKey: RulesetKey =
    typeof shared?.rulesetKey === 'string' && shared.rulesetKey.trim()
      ? (shared.rulesetKey.trim() as RulesetKey)
      : 'sagatree-core';

  const rollFeed = useMemo(
    () =>
      readRollFeed(shared ?? {}, rulesetKey, undefined, {
        allowUnredactedSecrets: false,
      }),
    [shared, rulesetKey],
  );

  const activeGroupCheck = useMemo(
    () =>
      readActiveGroupCheck(shared ?? {}, rulesetKey, undefined, {
        includeGmTarget: false,
      }),
    [shared, rulesetKey],
  );

  const requestCheck = async (
    skill: SagaTreeSkillKey,
    options?: RequestCheckOptions,
  ): Promise<boolean> => {
    if (!model.canAttemptCheck) return false;
    const mode = options?.mode ?? 'normal';
    const useDrive = options?.useDrive === true;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload: {
        skill,
        characterPublicId: input.characterPublicId,
        characterId: character?.id ?? null,
        intent: 'standard-check',
        mode,
        useDrive,
      },
      idempotencyKey: makeRollIdempotencyKey(`player-check:${input.characterPublicId ?? 'none'}:${skill}`),
    });
    return next !== null;
  };

  const rollFormula = async (rollInput: RollFormulaInput): Promise<boolean> => {
    if (!model.canAttemptCheck) return false;
    const formula = rollInput.formula.trim();
    if (!formula) return false;
    const mode = rollInput.mode ?? 'normal';
    const payload: Record<string, unknown> = {
      intent: 'dice-formula',
      formula,
      mode,
    };
    if (rollInput.label) payload.label = rollInput.label;
    if (rollInput.followUpToRollId) payload.followUpToRollId = rollInput.followUpToRollId;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload,
      idempotencyKey: makeRollIdempotencyKey(`player-dice:${input.characterPublicId ?? 'none'}`),
    });
    return next !== null;
  };

  const answerGroupCheck = async (answerInput: AnswerGroupCheckInput): Promise<boolean> => {
    if (!model.canAttemptCheck) return false;
    const mode = answerInput.mode ?? 'normal';
    const useDrive = answerInput.useDrive === true;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload: {
        intent: 'standard-check',
        promptId: answerInput.promptId,
        skill: answerInput.skill,
        characterPublicId: input.characterPublicId,
        characterId: character?.id ?? null,
        mode,
        useDrive,
      },
      idempotencyKey: makeRollIdempotencyKey(`player-group-check:${answerInput.promptId}`),
    });
    return next !== null;
  };

  const spendAction = async (
    participantId: string,
    slot: EncounterActionSlot,
  ): Promise<boolean> => {
    if (!model.canAttemptCheck || !character?.id || mutationInFlightRef.current) return false;
    const expectedParticipantId = buildParticipantId('pc', character.id);
    if (participantId.trim() !== expectedParticipantId) return false;
    if (!isEncounterActionSlot(slot, rulesetKey)) return false;
    mutationInFlightRef.current = true;
    try {
      const next = await runtime.applyCommand({
        kind: 'combat',
        payload: {
          action: 'spendAction',
          participantId: expectedParticipantId,
          slot,
        },
        idempotencyKey: makeRollIdempotencyKey(`player-combat-slot:${slot}`),
      });
      return next !== null;
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  const sheetResources = useMemo<SheetActionResources>(() => {
    const resMap =
      shared?.resourcesByCharacter && typeof shared.resourcesByCharacter === 'object' && !Array.isArray(shared.resourcesByCharacter)
        ? (shared.resourcesByCharacter as Record<string, unknown>)
        : {};
    const driveMap =
      shared?.driveByCharacter && typeof shared.driveByCharacter === 'object' && !Array.isArray(shared.driveByCharacter)
        ? (shared.driveByCharacter as Record<string, unknown>)
        : {};
    const entryRaw = character?.id && Object.hasOwn(resMap, character.id) ? resMap[character.id] : null;
    const entry =
      entryRaw && typeof entryRaw === 'object' && !Array.isArray(entryRaw)
        ? (entryRaw as Record<string, unknown>)
        : {};
    const liveDrive = character?.id && Object.hasOwn(driveMap, character.id) ? driveMap[character.id] : entry.drive;
    return {
      tempHp: typeof entry.tempHp === 'number' && Number.isFinite(entry.tempHp) ? entry.tempHp : 0,
      drive: typeof liveDrive === 'number' && Number.isFinite(liveDrive) ? liveDrive : null,
      driveMax:
        typeof entry.driveMax === 'number' && Number.isFinite(entry.driveMax) && entry.driveMax >= 1
          ? entry.driveMax
          : 3,
      lastRest: typeof entry.lastRest === 'string' ? entry.lastRest : null,
    };
  }, [shared, character?.id]);

  const sceneVisible = shared?.sceneVisible !== false;
  const board = useMemo(
    () => readBoard2DState(shared, { allowGmOnly: false }),
    [shared],
  );

  const moveBoardToken = async (
    tokenId: string,
    x: number,
    y: number,
  ): Promise<import('../playtable').BoardMoveResult> => {
    if (!model.canAttemptCheck) return { ok: false, reason: 'forbidden' };
    if (!tokenId.trim()) return { ok: false, reason: 'rejected' };
    let rejectReason: import('../playtable').BoardMoveRejectReason = 'rejected';
    let rejectMessage: string | undefined;
    const next = await runtime.applyCommand({
      kind: 'scene',
      payload: {
        boardAction: 'moveToken',
        tokenId: tokenId.trim(),
        x,
        y,
      },
      idempotencyKey: makeRollIdempotencyKey('player-board:move'),
      onError: (kind, message) => {
        rejectReason =
          kind === 'stale_revision' || kind === 'forbidden' || kind === 'network'
            ? kind
            : 'rejected';
        rejectMessage = message;
      },
    });
    return next !== null
      ? { ok: true }
      : { ok: false, reason: rejectReason, message: rejectMessage };
  };

  const runSheetAction = async (
    action: PlayerSheetActionKind,
    extra: Record<string, unknown> = {},
  ): Promise<boolean> => {
    if (!model.canAttemptCheck || mutationInFlightRef.current) return false;
    if (action === 'setGmNote' || action === 'setSceneVisible') return false;
    if (!character?.id) return false;
    mutationInFlightRef.current = true;
    try {
      const next = await runtime.applyCommand({
        kind: 'gameplay',
        payload: {
          ...extra,
          sheetAction: action,
          characterId: character.id,
        },
        idempotencyKey: makeRollIdempotencyKey(`player-sheet:${action}`),
      });
      return next !== null;
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  return {
    model,
    sessionId,
    selfUserId: user?.id ?? null,
    rulesetKey,
    rollFeed,
    activeGroupCheck,
    board,
    sheetResources,
    sceneVisible,
    commandError: runtime.commandError,
    runtimeError: runtime.error,
    isBootstrapping,
    resync: runtime.resync,
    requestCheck,
    rollFormula,
    answerGroupCheck,
    spendAction,
    runSheetAction,
    moveBoardToken,
  };
}
