/**
 * board-2d — Pure domain contract for simple 2D tactical board (MP-U05 / #1364).
 * Location: src/domains/session/contracts/board-2d.ts
 *
 * Stored under `gameplay.shared.board` via `scene` commands (`boardAction`).
 * Visible tokens MUST carry `visibility: 'public'` and `gmOnly: false` so role
 * projections retain them for both players and spectators. Hidden tokens carry
 * `gmOnly: true` and `visibility: 'gm_only'` and are stripped server-side for
 * all non-GM roles.
 *
 * Never imports React, HTTP adapters, Atlas, or Three.js.
 */

export const DEFAULT_BOARD_COLS = 8;
export const DEFAULT_BOARD_ROWS = 6;
export const MIN_BOARD_DIM = 4;
export const MAX_BOARD_DIM = 16;
export const MAX_BOARD_TOKENS = 64;
export const MAX_BOARD_TOKEN_LABEL_LEN = 60;
export const MAX_BOARD_GRID_LABEL_LEN = 80;
export const MAX_BOARD_ID_LEN = 128;

export type BoardTokenKind = 'pc' | 'npc' | 'prop';
export type BoardTokenColorRole = 'primary' | 'accent' | 'destructive' | 'muted';
export type BoardTokenVisibility = 'public' | 'gm_only';

export type Board2DToken = {
  readonly id: string;
  readonly label: string;
  readonly kind: BoardTokenKind;
  readonly characterId: string | null;
  readonly ownerUserId: string | null;
  readonly x: number;
  readonly y: number;
  readonly colorRole: BoardTokenColorRole;
  readonly gmOnly: boolean;
  readonly visibility: BoardTokenVisibility;
};

export type Board2DState = {
  readonly enabled: boolean;
  readonly cols: number;
  readonly rows: number;
  readonly gridLabel: string;
  readonly tokens: readonly Board2DToken[];
  readonly updatedAt?: string;
};

export type BoardCommandAction =
  | 'initBoard'
  | 'setBoardMode'
  | 'addToken'
  | 'moveToken'
  | 'removeToken'
  | 'toggleGmOnly';

export type BoardActorRole = 'gm' | 'player' | 'spectator';

const TOKEN_KINDS = new Set<BoardTokenKind>(['pc', 'npc', 'prop']);
const TOKEN_COLOR_ROLES = new Set<BoardTokenColorRole>([
  'primary',
  'accent',
  'destructive',
  'muted',
]);
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isHiddenBoardTokenRecord(raw: Record<string, unknown>): boolean {
  return (
    raw.gmOnly === true ||
    raw.gm_only === true ||
    raw.secret === true ||
    raw.__gmOnly === true ||
    raw.visibility === 'gm_only'
  );
}

export function clampBoardDim(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(MIN_BOARD_DIM, Math.min(MAX_BOARD_DIM, Math.floor(value)));
}

export function clampBoardCoord(value: number, size: number): number {
  if (!Number.isFinite(value)) return 0;
  const max = Math.max(0, size - 1);
  const clamped = Math.max(0, Math.min(max, Math.floor(value)));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Brand color roles: Cyan (`primary`) = PC / active; neutral (`muted`) = NPC / prop at rest.
 * Gold (`accent`) is reserved for hover feedback and Danger (`destructive`) for destructive/invalid states.
 */
export function defaultColorRoleForKind(kind: BoardTokenKind): BoardTokenColorRole {
  if (kind === 'pc') return 'primary';
  return 'muted';
}

export function boardCellLabel(x: number, y: number): string {
  const colChar = String.fromCharCode(65 + Math.max(0, Math.min(25, Math.floor(x))));
  return `${colChar}${Math.max(1, Math.floor(y) + 1)}`;
}

export function normalizeBoardToken(
  raw: unknown,
  cols: number,
  rows: number,
): Board2DToken | null {
  if (!isPlainRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, MAX_BOARD_ID_LEN) : '';
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, MAX_BOARD_TOKEN_LABEL_LEN) : '';
  if (!id || !label || FORBIDDEN_IDS.has(id)) return null;

  const kind: BoardTokenKind =
    typeof raw.kind === 'string' && TOKEN_KINDS.has(raw.kind as BoardTokenKind)
      ? (raw.kind as BoardTokenKind)
      : 'prop';
  const colorRole: BoardTokenColorRole =
    typeof raw.colorRole === 'string' && TOKEN_COLOR_ROLES.has(raw.colorRole as BoardTokenColorRole)
      ? (raw.colorRole as BoardTokenColorRole)
      : defaultColorRoleForKind(kind);

  const gmOnly = isHiddenBoardTokenRecord(raw);
  const visibility: BoardTokenVisibility = gmOnly ? 'gm_only' : 'public';
  const rawX = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : 0;
  const rawY = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : 0;
  const characterId =
    typeof raw.characterId === 'string' && raw.characterId.trim()
      ? raw.characterId.trim().slice(0, MAX_BOARD_ID_LEN)
      : null;
  const ownerUserId =
    typeof raw.ownerUserId === 'string' && raw.ownerUserId.trim()
      ? raw.ownerUserId.trim().slice(0, MAX_BOARD_ID_LEN)
      : null;

  return {
    id,
    label,
    kind,
    characterId,
    ownerUserId,
    x: clampBoardCoord(rawX, cols),
    y: clampBoardCoord(rawY, rows),
    colorRole,
    gmOnly,
    visibility,
  };
}

/**
 * Safely read `gameplay.shared.board`.
 * Defense-in-depth: strips hidden tokens whenever `options.allowGmOnly` is not strictly `true`,
 * and deduplicates token IDs (first wins).
 */
export function readBoard2DState(
  shared: Record<string, unknown> | null | undefined,
  options?: { readonly allowGmOnly?: boolean },
): Board2DState | null {
  if (!shared || !isPlainRecord(shared.board)) return null;
  const raw = shared.board;
  const cols = clampBoardDim(raw.cols, DEFAULT_BOARD_COLS);
  const rows = clampBoardDim(raw.rows, DEFAULT_BOARD_ROWS);
  const gridLabel =
    typeof raw.gridLabel === 'string' && raw.gridLabel.trim()
      ? raw.gridLabel.trim().slice(0, MAX_BOARD_GRID_LABEL_LEN)
      : '2D-Brett';
  const allowGmOnly = options?.allowGmOnly === true;
  const tokens: Board2DToken[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(raw.tokens)) {
    const limit = Math.min(raw.tokens.length, MAX_BOARD_TOKENS * 4);
    for (let i = 0; i < limit; i += 1) {
      if (tokens.length >= MAX_BOARD_TOKENS) break;
      const parsed = normalizeBoardToken(raw.tokens[i], cols, rows);
      if (!parsed || seenIds.has(parsed.id)) continue;
      seenIds.add(parsed.id);
      if (!allowGmOnly && (parsed.gmOnly || parsed.visibility === 'gm_only')) continue;
      tokens.push(parsed);
    }
  }
  return {
    enabled: raw.enabled === true,
    cols,
    rows,
    gridLabel,
    tokens,
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.length <= 64 ? { updatedAt: raw.updatedAt } : {}),
  };
}

/**
 * Permission helper mirrored by `session-board-resolver.ts`.
 * GM moves any token; player moves only own non-hidden token; spectator moves none.
 */
export function canMoveBoardToken(input: {
  readonly role: BoardActorRole;
  readonly token: Board2DToken;
  readonly actorUserId?: string | null;
  readonly actorCharacterId?: string | null;
}): boolean {
  if (input.role === 'gm') return true;
  if (input.role !== 'player') return false;
  if (input.token.gmOnly || input.token.visibility === 'gm_only') return false;
  if (input.token.characterId !== null) {
    return Boolean(input.actorCharacterId && input.token.characterId === input.actorCharacterId);
  }
  if (input.actorUserId && input.token.ownerUserId === input.actorUserId) {
    return true;
  }
  return false;
}

/** First unoccupied `(x, y)` cell scanning row-major from `(0, 0)`. */
export function findFirstEmptyBoardCell(board: Board2DState): { readonly x: number; readonly y: number } {
  const occupied = new Set(board.tokens.map((t) => `${t.x},${t.y}`));
  for (let y = 0; y < board.rows; y += 1) {
    for (let x = 0; x < board.cols; x += 1) {
      if (!occupied.has(`${x},${y}`)) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}
