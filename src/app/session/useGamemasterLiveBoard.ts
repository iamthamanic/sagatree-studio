/**
 * useGamemasterLiveBoard — 2D board command state, stage override, and overlay controls.
 */
import { useMemo, useRef, useState } from 'react';
import { useLocale } from '../../lib/i18n';
import { readBoard2DState } from '../../domains/session/contracts/board-2d';
import type {
  GmOverlayOption,
  StageSlotOverride,
} from '../../domains/session/contracts/playtable-shell';
import type { SessionCharacterSheetEntry } from '../../infrastructure/session/session-character-sheets';
import type { BoardAddTokenInput, BoardMoveRejectReason, BoardMoveResult } from './playtable';
import type { RuntimeCommandErrorKind } from './hooks/useSessionRuntime';
import {
  buildGmInitialBoardTokens,
  DEFAULT_OVERLAY_COUNTDOWN_SECONDS,
} from './gm-live-helpers';

function toBoardRejectReason(kind: RuntimeCommandErrorKind): BoardMoveRejectReason {
  if (kind === 'stale_revision' || kind === 'forbidden' || kind === 'network') return kind;
  return 'rejected';
}

export function useGamemasterLiveBoard({
  canUseGmControls,
  runtimeSessionId,
  sharedSource,
  applySceneCommand,
  gmSheets,
  roster,
  setActiveOverlay,
  setCountdownSeconds,
}: {
  readonly canUseGmControls: boolean;
  readonly runtimeSessionId: string | null;
  readonly sharedSource: Readonly<Record<string, unknown>>;
  readonly applySceneCommand: (
    payload: Record<string, unknown>,
    idempotencyKey: string,
    onError?: (kind: RuntimeCommandErrorKind, message: string) => void,
  ) => Promise<boolean>;
  readonly gmSheets: readonly SessionCharacterSheetEntry[];
  readonly roster: readonly { readonly characterId?: string | null }[];
  readonly setActiveOverlay: (option: GmOverlayOption) => void;
  readonly setCountdownSeconds: (seconds: number) => void;
}) {
  const { t } = useLocale();
  const [stageOverride, setStageOverride] = useState<StageSlotOverride>('auto');
  const [boardBusy, setBoardBusy] = useState(false);
  const boardInFlightRef = useRef(false);

  const gmBoard = useMemo(
    () => readBoard2DState(sharedSource, { allowGmOnly: canUseGmControls }),
    [sharedSource, canUseGmControls],
  );
  const effectiveStageOverride: StageSlotOverride =
    stageOverride === 'auto' && gmBoard?.enabled ? 'board-2d' : stageOverride;

  const runBoardCommand = async (
    payload: Record<string, unknown>,
    prefix: string,
  ): Promise<boolean> => {
    if (!canUseGmControls || !runtimeSessionId || boardInFlightRef.current) return false;
    boardInFlightRef.current = true;
    setBoardBusy(true);
    try {
      return await applySceneCommand(payload, `gm-board:${prefix}:${crypto.randomUUID()}`);
    } finally {
      boardInFlightRef.current = false;
      setBoardBusy(false);
    }
  };

  const handleGmInitBoard = async (): Promise<boolean> => {
    const initialTokens = buildGmInitialBoardTokens(gmSheets, roster, t);
    return runBoardCommand(
      {
        boardAction: 'initBoard',
        enabled: true,
        cols: 8,
        rows: 6,
        gridLabel: t('sagaSession.live.tacticalBoard2dLabel'),
        ...(initialTokens.length > 0 ? { tokens: initialTokens } : {}),
      },
      'init',
    );
  };

  const handleGmAddBoardToken = (input: BoardAddTokenInput): Promise<boolean> =>
    runBoardCommand(
      {
        boardAction: 'addToken',
        label: input.label,
        kind: input.kind,
        x: input.x,
        y: input.y,
        gmOnly: input.gmOnly,
        ...(input.characterId ? { characterId: input.characterId } : {}),
      },
      'add',
    );

  const handleGmMoveBoardToken = async (
    tokenId: string,
    x: number,
    y: number,
  ): Promise<BoardMoveResult> => {
    if (!canUseGmControls || !runtimeSessionId) {
      return { ok: false, reason: 'forbidden' };
    }
    let rejectReason: BoardMoveRejectReason = 'rejected';
    let rejectMessage: string | undefined;
    const ok = await applySceneCommand(
      { boardAction: 'moveToken', tokenId, x, y },
      `gm-board:move:${crypto.randomUUID()}`,
      (kind, message) => {
        rejectReason = toBoardRejectReason(kind);
        rejectMessage = message;
      },
    );
    return ok ? { ok: true } : { ok: false, reason: rejectReason, message: rejectMessage };
  };

  const handleGmRemoveBoardToken = (tokenId: string): Promise<boolean> =>
    runBoardCommand({ boardAction: 'removeToken', tokenId }, 'remove');

  const handleGmToggleBoardGmOnly = (tokenId: string, gmOnly: boolean): Promise<boolean> =>
    runBoardCommand({ boardAction: 'toggleGmOnly', tokenId, gmOnly }, 'toggle');

  const handleStageOverrideChange = (nextOverride: StageSlotOverride) => {
    setStageOverride(nextOverride);
    if (!canUseGmControls || !runtimeSessionId) return;
    if (nextOverride === 'board-2d') {
      if (!gmBoard) {
        void handleGmInitBoard();
      } else if (!gmBoard.enabled) {
        void runBoardCommand({ boardAction: 'setBoardMode', enabled: true }, 'mode-on');
      }
    } else if (nextOverride === 'auto' || nextOverride === 'scene-image') {
      if (gmBoard?.enabled) {
        void runBoardCommand({ boardAction: 'setBoardMode', enabled: false }, 'mode-off');
      }
    }
  };

  const handleOverlayChange = (option: GmOverlayOption) => {
    setActiveOverlay(option);
    setCountdownSeconds(DEFAULT_OVERLAY_COUNTDOWN_SECONDS);
    if (option === 'map') {
      handleStageOverrideChange('board-2d');
    } else if (option === 'live') {
      handleStageOverrideChange('auto');
    }
  };

  return {
    gmBoard,
    boardBusy,
    effectiveStageOverride,
    handleGmInitBoard,
    handleGmAddBoardToken,
    handleGmMoveBoardToken,
    handleGmRemoveBoardToken,
    handleGmToggleBoardGmOnly,
    handleStageOverrideChange,
    handleOverlayChange,
  };
}
