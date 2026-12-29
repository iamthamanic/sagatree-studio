/**
 * PlaytableBoard2D — Simple interactive 2D tactical grid board (MP-U05 / #1364).
 * Location: src/app/session/playtable/PlaytableBoard2D.tsx
 *
 * 100% SagaTree Design System tokens (Darker Grotesque, src/shared/ui/*,
 * @phosphor-icons/react explicit named imports, zero hex hardcodes).
 * - Brand color roles: Cyan (`primary`) = PC / active selection; neutral (`muted`) = NPC / prop at rest;
 *   Gold (`accent`) = hover feedback; Danger (`destructive`) = destructive actions / errors only.
 * - GM: add PC/NPC/hidden tokens (placed on first empty cell), move any token, toggle gmOnly, remove token.
 * - Player: select & move own visible PC token only (server enforces 403 otherwise).
 * - Spectator: strictly read-only, zero controls, zero gmOnly tokens.
 * - WAI-ARIA 1.2 grid: `role="grid"` -> `role="row"` -> `role="gridcell"` with roving `tabIndex`.
 * - Touch targets: every cell, token button, and toolbar control enforces >= 44×44px.
 */
import * as React from 'react';
import {
  Cube,
  Eye,
  EyeSlash,
  GridFour,
  Plus,
  Shield,
  Trash,
  User,
} from '@phosphor-icons/react';
import {
  MAX_BOARD_TOKEN_LABEL_LEN,
  boardCellLabel,
  canMoveBoardToken,
  findFirstEmptyBoardCell,
  type Board2DState,
  type Board2DToken,
  type BoardActorRole,
  type BoardTokenKind,
} from '../../../domains/session/contracts/board-2d';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Checkbox } from '../../../shared/ui/checkbox';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';
import {
  useOptimisticBoardMoves,
  type BoardMoveRejectReason,
  type BoardMoveResult,
} from './useOptimisticBoardMoves';
import { useTokenGlideAnimation } from './useTokenGlideAnimation';

export type { BoardMoveRejectReason, BoardMoveResult };

export type BoardAddTokenInput = {
  readonly label: string;
  readonly kind: BoardTokenKind;
  readonly x: number;
  readonly y: number;
  readonly gmOnly: boolean;
  readonly characterId?: string | null;
};

type PlaytableBoard2DProps = {
  readonly board: Board2DState | null;
  readonly role: BoardActorRole;
  readonly actorUserId?: string | null;
  readonly actorCharacterId?: string | null;
  readonly isBusy?: boolean;
  readonly errorDetail?: string | null;
  readonly onMoveToken?: (tokenId: string, x: number, y: number) => Promise<BoardMoveResult> | BoardMoveResult;
  readonly onAddToken?: (input: BoardAddTokenInput) => Promise<boolean> | void;
  readonly onRemoveToken?: (tokenId: string) => Promise<boolean> | void;
  readonly onToggleGmOnly?: (tokenId: string, gmOnly: boolean) => Promise<boolean> | void;
  readonly onInitBoard?: () => Promise<boolean> | void;
  readonly className?: string;
};

function tokenKindIcon(kind: BoardTokenKind) {
  if (kind === 'pc') return User;
  if (kind === 'npc') return Shield;
  return Cube;
}

function tokenSurfaceClass(token: Board2DToken, selected: boolean): string {
  const base =
    token.colorRole === 'primary'
      ? 'border-primary/70 bg-primary/15 text-foreground'
      : 'border-border bg-muted/60 text-foreground';
  return cn(
    base,
    token.gmOnly && 'border-dashed opacity-85',
    selected && 'border-primary bg-primary/25 ring-2 ring-primary ring-offset-1 ring-offset-background',
  );
}

export function PlaytableBoard2D({
  board,
  role,
  actorUserId = null,
  actorCharacterId = null,
  isBusy = false,
  errorDetail = null,
  onMoveToken,
  onAddToken,
  onRemoveToken,
  onToggleGmOnly,
  onInitBoard,
  className,
}: PlaytableBoard2DProps) {
  const { t } = useLocale();
  const isGm = role === 'gm';
  const [selectedTokenId, setSelectedTokenId] = React.useState<string | null>(null);
  const [focusedCell, setFocusedCell] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [newLabel, setNewLabel] = React.useState('');
  const [newKind, setNewKind] = React.useState<BoardTokenKind>('npc');
  const [newGmOnly, setNewGmOnly] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [rollbackReason, setRollbackReason] = React.useState<BoardMoveRejectReason | null>(null);
  const [statusMessage, setStatusMessage] = React.useState('');
  const [isPending, setIsPending] = React.useState(false);
  const inFlightRef = React.useRef(false);
  const cellRefs = React.useRef(new Map<string, HTMLDivElement>());
  const captureRectsRef = React.useRef<() => void>(() => undefined);
  const labelInputId = React.useId();
  const labelErrorId = React.useId();
  const gmOnlyInputId = React.useId();

  const busy = isBusy || isPending;

  // Defense-in-depth: never render gmOnly tokens for non-GM roles.
  const visibleTokens = React.useMemo(() => {
    const list = board?.tokens ?? [];
    if (isGm) return list;
    return list.filter((tok) => !tok.gmOnly && tok.visibility !== 'gm_only');
  }, [board?.tokens, isGm]);

  const { displayTokens, pendingTokenIds, requestMove } = useOptimisticBoardMoves({
    visibleTokens,
    onMoveToken,
    onBeforeMoveStateChange: () => captureRectsRef.current(),
    onRollback: ({ label, reason }) => {
      const msg =
        reason === 'stale_revision'
          ? t('sagaSession.playtable.board.moveRevertedStale', { label })
          : reason === 'forbidden'
            ? t('sagaSession.playtable.board.moveRevertedForbidden', { label })
            : reason === 'network'
              ? t('sagaSession.playtable.board.moveRevertedNetwork', { label })
              : t('sagaSession.playtable.board.moveRevertedGeneric', { label });
      setRollbackReason(reason);
      setLocalError(msg);
      setStatusMessage(msg);
    },
    onConfirmed: (_tokenId, label, x, y) => {
      setRollbackReason(null);
      setStatusMessage(
        t('sagaSession.playtable.board.moved', { label, cell: boardCellLabel(x, y) }),
      );
    },
  });

  const { getTokenRef, captureTokenRects } = useTokenGlideAnimation(displayTokens);
  captureRectsRef.current = captureTokenRects;

  const selectedToken = React.useMemo(
    () => displayTokens.find((tok) => tok.id === selectedTokenId) ?? null,
    [displayTokens, selectedTokenId],
  );

  React.useEffect(() => {
    if (selectedTokenId && !displayTokens.some((tok) => tok.id === selectedTokenId)) {
      setSelectedTokenId(null);
    }
  }, [selectedTokenId, displayTokens]);

  React.useEffect(() => {
    if (!board) return;
    setFocusedCell((prev) => {
      const nextX = Math.min(prev.x, board.cols - 1);
      const nextY = Math.min(prev.y, board.rows - 1);
      return nextX === prev.x && nextY === prev.y ? prev : { x: nextX, y: nextY };
    });
  }, [board]);

  const canSelectToken = (token: Board2DToken): boolean =>
    canMoveBoardToken({
      role,
      token,
      actorUserId,
      actorCharacterId,
    });

  const runGuarded = async (
    action: () => Promise<boolean | void> | void,
    fallbackError: string,
  ): Promise<boolean> => {
    if (busy || inFlightRef.current) return false;
    inFlightRef.current = true;
    setIsPending(true);
    setLocalError(null);
    setRollbackReason(null);
    try {
      const result = await action();
      return result !== false;
    } catch (err) {
      setRollbackReason(null);
      setLocalError(err instanceof Error ? err.message : fallbackError);
      return false;
    } finally {
      inFlightRef.current = false;
      setIsPending(false);
    }
  };

  const handleInit = () => {
    if (!isGm || !onInitBoard) return;
    void runGuarded(async () => {
      const ok = await onInitBoard();
      if (ok !== false) setStatusMessage(t('sagaSession.playtable.board.started'));
      return ok;
    }, t('sagaSession.playtable.board.startError'));
  };

  const handleMove = (token: Board2DToken, x: number, y: number) => {
    if (!onMoveToken || !canSelectToken(token)) return;
    if (token.x === x && token.y === y) return;
    setLocalError(null);
    setRollbackReason(null);
    setStatusMessage(
      t('sagaSession.playtable.board.movePending', { label: token.label, cell: boardCellLabel(x, y) }),
    );
    requestMove(token, x, y);
  };

  const handleCellClick = (x: number, y: number) => {
    setFocusedCell({ x, y });
    if (!selectedToken) return;
    handleMove(selectedToken, x, y);
  };

  const focusCell = (x: number, y: number) => {
    setFocusedCell({ x, y });
    cellRefs.current.get(`${x},${y}`)?.focus();
  };

  const handleCellKeyDown = (e: React.KeyboardEvent, x: number, y: number) => {
    if (!board) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusCell(Math.max(0, x - 1), y);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusCell(Math.min(board.cols - 1, x + 1), y);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(x, Math.max(0, y - 1));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(x, Math.min(board.rows - 1, y + 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      if (selectedToken) {
        handleMove(selectedToken, x, y);
      } else {
        const movableHere = displayTokens.find((tok) => tok.x === x && tok.y === y && canSelectToken(tok));
        if (movableHere) setSelectedTokenId(movableHere.id);
      }
    }
  };

  const handleAddTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGm || !onAddToken || !board) return;
    const trimmed = newLabel.trim();
    if (!trimmed) {
      setFormError(t('sagaSession.playtable.board.tokenNameRequired'));
      return;
    }
    setFormError(null);
    const spot = findFirstEmptyBoardCell(board);
    void runGuarded(async () => {
      const ok = await onAddToken({
        label: trimmed,
        kind: newKind,
        x: spot.x,
        y: spot.y,
        gmOnly: newGmOnly,
      });
      if (ok !== false) {
        setNewLabel('');
        setNewGmOnly(false);
        setStatusMessage(
          t('sagaSession.playtable.board.tokenAdded', { label: trimmed, cell: boardCellLabel(spot.x, spot.y) }),
        );
      }
      return ok;
    }, t('sagaSession.playtable.board.tokenAddError'));
  };

  const handleToggleVisibility = (token: Board2DToken) => {
    if (!isGm || !onToggleGmOnly) return;
    void runGuarded(async () => {
      const nextHidden = !token.gmOnly;
      const ok = await onToggleGmOnly(token.id, nextHidden);
      if (ok !== false) {
        setStatusMessage(
          nextHidden
            ? t('sagaSession.playtable.board.tokenHidden', { label: token.label })
            : t('sagaSession.playtable.board.tokenShown', { label: token.label }),
        );
      }
      return ok;
    }, t('sagaSession.playtable.board.visibilityError'));
  };

  const handleRemove = (token: Board2DToken) => {
    if (!isGm || !onRemoveToken) return;
    void runGuarded(async () => {
      const ok = await onRemoveToken(token.id);
      if (ok !== false) {
        setSelectedTokenId((prev) => (prev === token.id ? null : prev));
        setStatusMessage(t('sagaSession.playtable.board.tokenRemoved', { label: token.label }));
      }
      return ok;
    }, t('sagaSession.playtable.board.tokenRemoveError'));
  };

  const displayError = localError ?? errorDetail;

  if (!board) {
    return (
      <div
        className={cn(
          'flex h-full min-h-[12rem] flex-col items-center justify-center gap-3 p-4 text-center',
          className,
        )}
        data-playtable-board-2d="empty"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/35 bg-primary/10 text-primary">
          <GridFour className="h-6 w-6" weight="duotone" aria-hidden="true" />
        </div>
        <div className="max-w-md space-y-1">
          <p className="text-base font-semibold text-foreground">
            {t('sagaSession.playtable.board.emptyTitle')}
          </p>
          <p className="text-xs text-muted-foreground">
            {isGm
              ? t('sagaSession.playtable.board.emptyGmHint')
              : t('sagaSession.playtable.board.emptyPlayerHint')}
          </p>
        </div>
        {displayError ? (
          <p className="text-xs font-medium text-destructive" role="alert" data-board-error="true">
            {displayError}
          </p>
        ) : null}
        {isGm && onInitBoard ? (
          <Button
            type="button"
            className="min-h-11 gap-1.5"
            disabled={busy}
            data-board-init-btn="true"
            onClick={handleInit}
          >
            <GridFour className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.playtable.board.initButton')}</span>
          </Button>
        ) : null}
      </div>
    );
  }

  const rowIndices = Array.from({ length: board.rows }, (_, y) => y);
  const colIndices = Array.from({ length: board.cols }, (_, x) => x);

  return (
    <div
      className={cn('flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 sm:p-3', className)}
      data-playtable-board-2d="v1"
      data-board-role={role}
      data-board-enabled={board.enabled ? 'true' : 'false'}
      aria-busy={busy}
    >
      <div aria-live="polite" className="sr-only" data-board-live-status="true">
        {statusMessage}
      </div>

      {/* Header status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <GridFour className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <span className="truncate text-sm font-semibold text-foreground">{board.gridLabel}</span>
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {board.cols}×{board.rows}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {selectedToken ? (
            <Badge
              variant="outline"
              className="border-primary/50 bg-primary/10 text-xs font-semibold text-foreground"
              data-board-selected-token={selectedToken.id}
            >
              {t('sagaSession.playtable.board.selectedBadge', {
                label: selectedToken.label,
                cell: boardCellLabel(selectedToken.x, selectedToken.y),
              })}
            </Badge>
          ) : role === 'player' ? (
            <span>{t('sagaSession.playtable.board.hintPlayer')}</span>
          ) : role === 'gm' ? (
            <span>{t('sagaSession.playtable.board.hintGm')}</span>
          ) : (
            <span>{t('sagaSession.playtable.board.hintSpectator')}</span>
          )}
        </div>
      </div>

      {displayError ? (
        <p
          className="text-xs font-medium text-destructive"
          role="alert"
          data-board-error="true"
          data-board-rollback-reason={rollbackReason ?? undefined}
        >
          {displayError}
        </p>
      ) : null}

      {/* Tactical grid (WAI-ARIA 1.2 grid -> row -> gridcell with roving tabIndex) */}
      <div className="min-h-[14rem] flex-1 overflow-auto rounded-lg border border-border bg-muted/20 p-2">
        <div
          role="grid"
          aria-label={board.gridLabel}
          className="inline-flex min-w-full flex-col gap-1"
          data-board-grid="true"
        >
          {rowIndices.map((y) => (
            <div
              key={y}
              role="row"
              className="grid gap-1"
              style={{ gridTemplateColumns: `repeat(${board.cols}, minmax(44px, 1fr))` }}
            >
              {colIndices.map((x) => {
                const cellTokens = displayTokens.filter((tok) => tok.x === x && tok.y === y);
                const cellCoord = boardCellLabel(x, y);
                const isRovingFocus = focusedCell.x === x && focusedCell.y === y;
                const canDropHere = Boolean(selectedToken) && role !== 'spectator';
                const cellAria =
                  `${t('sagaSession.playtable.board.cellAria', { cell: cellCoord })}` +
                  `${cellTokens.length ? `, ${cellTokens.map((tok) => tok.label).join(', ')}` : ''}` +
                  `${canDropHere && selectedToken ? ` — ${t('sagaSession.playtable.board.cellMoveHint', { label: selectedToken.label })}` : ''}`;
                return (
                  <div
                    key={`${x}-${y}`}
                    ref={(el) => {
                      const key = `${x},${y}`;
                      if (el) cellRefs.current.set(key, el);
                      else cellRefs.current.delete(key);
                    }}
                    role="gridcell"
                    data-board-cell={`${x},${y}`}
                    data-board-cell-label={cellCoord}
                    tabIndex={role === 'spectator' ? -1 : isRovingFocus ? 0 : -1}
                    aria-label={cellAria}
                    className={cn(
                      'relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-md border border-border/70 bg-card/90 p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      canDropHere && 'cursor-pointer hover:border-accent hover:bg-accent/10',
                    )}
                    onClick={() => handleCellClick(x, y)}
                    onKeyDown={(e) => handleCellKeyDown(e, x, y)}
                  >
                    <span className="pointer-events-none self-start px-0.5 text-[10px] leading-none text-muted-foreground">
                      {cellCoord}
                    </span>
                    <div className="flex w-full flex-wrap items-center justify-center gap-0.5">
                      {cellTokens.map((token) => {
                        const Icon = tokenKindIcon(token.kind);
                        const selected = selectedTokenId === token.id;
                        const movable = canSelectToken(token);
                        const isPendingMove = pendingTokenIds.has(token.id);
                        return (
                          <button
                            key={token.id}
                            ref={getTokenRef(token.id)}
                            type="button"
                            data-board-token={token.id}
                            data-board-token-label={token.label}
                            data-board-token-pos={`${token.x},${token.y}`}
                            data-board-token-gm-only={token.gmOnly ? 'true' : 'false'}
                            data-board-token-movable={movable ? 'true' : 'false'}
                            data-board-token-pending={isPendingMove ? 'true' : 'false'}
                            title={token.label}
                            aria-pressed={selected}
                            aria-label={
                              token.gmOnly
                                ? t('sagaSession.playtable.board.tokenAriaGmOnly', {
                                    label: token.label,
                                    cell: cellCoord,
                                  })
                                : t('sagaSession.playtable.board.tokenAria', {
                                    label: token.label,
                                    cell: cellCoord,
                                  })
                            }
                            disabled={!movable}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!movable) return;
                              setFocusedCell({ x, y });
                              setSelectedTokenId((prev) => (prev === token.id ? null : token.id));
                            }}
                            className={cn(
                              'flex min-h-11 min-w-11 max-w-full items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                              tokenSurfaceClass(token, selected),
                              isPendingMove && 'border-dashed opacity-90 ring-1 ring-primary/60',
                              movable ? 'cursor-pointer hover:border-accent' : 'cursor-default',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
                            <span className="truncate">{token.label}</span>
                            {token.gmOnly && isGm ? (
                              <EyeSlash className="h-3 w-3 shrink-0 text-muted-foreground" weight="regular" aria-hidden="true" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Stable-height GM selected-token control row (avoids vertical grid jump) */}
      {isGm ? (
        <div
          className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5"
          data-board-gm-token-controls="true"
        >
          {selectedToken ? (
            <>
              <span className="truncate text-xs font-semibold text-foreground">
                {selectedToken.label} · {boardCellLabel(selectedToken.x, selectedToken.y)}
                {selectedToken.gmOnly ? ` · ${t('sagaSession.playtable.board.gmOnly')}` : ''}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 gap-1.5 text-xs"
                  disabled={busy}
                  data-board-toggle-gm-only="true"
                  onClick={() => handleToggleVisibility(selectedToken)}
                >
                  {selectedToken.gmOnly ? (
                    <>
                      <Eye className="h-4 w-4" weight="regular" aria-hidden="true" />
                      <span>{t('sagaSession.playtable.board.showToPlayers')}</span>
                    </>
                  ) : (
                    <>
                      <EyeSlash className="h-4 w-4" weight="regular" aria-hidden="true" />
                      <span>{t('sagaSession.playtable.board.hideFromPlayers')}</span>
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="min-h-11 gap-1.5 text-xs"
                  disabled={busy}
                  data-board-remove-token="true"
                  onClick={() => handleRemove(selectedToken)}
                >
                  <Trash className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.board.removeToken')}</span>
                </Button>
              </div>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {t('sagaSession.playtable.board.selectTokenHint')}
            </span>
          )}
        </div>
      ) : null}

      {/* GM quick add token toolbar */}
      {isGm && onAddToken ? (
        <form
          onSubmit={handleAddTokenSubmit}
          className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-2.5"
          data-board-gm-add-form="true"
        >
          <div className="min-w-[10rem] flex-1 space-y-1">
            <Label htmlFor={labelInputId} className="text-xs font-medium text-foreground">
              {t('sagaSession.playtable.board.newTokenLabel')}
            </Label>
            <Input
              id={labelInputId}
              value={newLabel}
              onChange={(e) => {
                setNewLabel(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder={t('sagaSession.playtable.board.newTokenPlaceholder')}
              maxLength={MAX_BOARD_TOKEN_LABEL_LEN}
              aria-invalid={Boolean(formError)}
              aria-describedby={formError ? labelErrorId : undefined}
              className="min-h-11 text-sm"
              data-board-add-label-input="true"
            />
            {formError ? (
              <p id={labelErrorId} className="text-xs font-medium text-destructive" role="alert">
                {formError}
              </p>
            ) : null}
          </div>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t('sagaSession.playtable.board.tokenKindAria')}
          >
            {(
              [
                ['pc', t('sagaSession.playtable.board.kindPc')],
                ['npc', t('sagaSession.playtable.board.kindNpc')],
                ['prop', t('sagaSession.playtable.board.kindProp')],
              ] as const
            ).map(([kindId, label]) => (
              <Button
                key={kindId}
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  'min-h-11 px-2.5 text-xs',
                  newKind === kindId && 'border-primary bg-primary/15 text-foreground',
                )}
                aria-pressed={newKind === kindId}
                data-board-add-kind={kindId}
                onClick={() => setNewKind(kindId)}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="flex min-h-11 items-center gap-2 px-1">
            <Checkbox
              id={gmOnlyInputId}
              checked={newGmOnly}
              onCheckedChange={(checked) => setNewGmOnly(checked === true)}
              data-board-add-gm-only="true"
            />
            <Label
              htmlFor={gmOnlyInputId}
              className="flex min-h-11 cursor-pointer items-center text-xs font-medium text-foreground"
            >
              {t('sagaSession.playtable.board.gmOnly')}
            </Label>
          </div>
          <Button
            type="submit"
            size="sm"
            className="min-h-11 gap-1.5 text-xs"
            disabled={busy}
            data-board-add-submit="true"
          >
            <Plus className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.playtable.board.addToken')}</span>
          </Button>
        </form>
      ) : null}
    </div>
  );
}
