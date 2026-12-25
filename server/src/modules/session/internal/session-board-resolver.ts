/**
 * session-board-resolver — Server-authoritative simple 2D board resolver
 * and role projection (MP-U05 / #1364).
 * Location: server/src/modules/session/internal/session-board-resolver.ts
 *
 * Security invariants:
 * - Stored strictly under `gameplay.shared.board`; blind `scene`/`gameplay` merges
 *   strip `board` in `session-runtime-store.ts`.
 * - Spectator: `403 FORBIDDEN` on ALL board actions.
 * - Player: `moveToken` ONLY (when `board.enabled === true`), strictly own non-hidden
 *   token (`characterId` matching active session-bound PC with `left_at IS NULL`,
 *   or `ownerUserId` in actorIds). Foreign/NPC/hidden/unknown tokens return `403 FORBIDDEN`.
 * - GM (`writeAccess === true`): `initBoard`, `setBoardMode`, `addToken`,
 *   `moveToken`, `removeToken`, `toggleGmOnly`.
 * - Visible tokens carry `gmOnly: false, visibility: 'public'` so
 *   `projections/index.ts` `objectVisible()` keeps them for players AND spectators.
 * - Hidden tokens carry `gmOnly: true, visibility: 'gm_only'` and are completely
 *   stripped by `projectBoardDataForRole()` across snapshots, `shared`,
 *   `gameplay.shared`, and events for all non-GM roles.
 * - `ownerUserId` is stripped from public tokens for non-GM roles (data minimization).
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import type { SessionPresenceEntry } from './session-runtime-domain.ts';

export const BOARD_SCENE_ACTIONS = new Set([
  'initBoard',
  'setBoardMode',
  'addToken',
  'moveToken',
  'removeToken',
  'toggleGmOnly',
]);

const DEFAULT_BOARD_COLS = 8;
const DEFAULT_BOARD_ROWS = 6;
const MIN_BOARD_DIM = 4;
const MAX_BOARD_DIM = 16;
const MAX_BOARD_TOKENS = 64;
const MAX_TOKEN_LABEL_LEN = 60;
const MAX_GRID_LABEL_LEN = 80;
const MAX_ID_LEN = 128;

const TOKEN_KINDS = new Set(['pc', 'npc', 'prop']);
const TOKEN_COLOR_ROLES = new Set(['primary', 'accent', 'destructive', 'muted']);
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);

type BoardTokenKind = 'pc' | 'npc' | 'prop';
type BoardTokenColorRole = 'primary' | 'accent' | 'destructive' | 'muted';

export type ServerBoardToken = {
  readonly id: string;
  readonly label: string;
  readonly kind: BoardTokenKind;
  readonly characterId: string | null;
  readonly ownerUserId: string | null;
  readonly x: number;
  readonly y: number;
  readonly colorRole: BoardTokenColorRole;
  readonly gmOnly: boolean;
  readonly visibility: 'public' | 'gm_only';
};

export type ServerBoardState = {
  readonly enabled: boolean;
  readonly cols: number;
  readonly rows: number;
  readonly gridLabel: string;
  readonly tokens: readonly ServerBoardToken[];
  readonly updatedAt: string;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isHiddenTokenRecord(token: unknown): boolean {
  if (!isPlainRecord(token)) return false;
  return (
    token.gmOnly === true ||
    token.gm_only === true ||
    token.hidden === true ||
    token.isHidden === true ||
    token.secret === true ||
    token.__gmOnly === true ||
    token.visibility === 'gm_only' ||
    token.visibility === 'gm'
  );
}

function sanitizeTokenId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, MAX_ID_LEN);
  if (!trimmed || FORBIDDEN_IDS.has(trimmed)) return '';
  return trimmed;
}

export function isBoardSceneAction(payload: Record<string, unknown>): boolean {
  return typeof payload.boardAction === 'string' && BOARD_SCENE_ACTIONS.has(payload.boardAction);
}

function clampDim(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(MIN_BOARD_DIM, Math.min(MAX_BOARD_DIM, Math.floor(value)));
}

function parseIntCoord(value: unknown, size: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    return null;
  }
  if (value < 0 || value >= size) return null;
  return value === 0 ? 0 : value;
}

function defaultColorForKind(kind: BoardTokenKind): BoardTokenColorRole {
  if (kind === 'pc') return 'primary';
  return 'muted';
}

function normalizeToken(raw: unknown, cols: number, rows: number): ServerBoardToken | null {
  if (!isPlainRecord(raw)) return null;
  const id = sanitizeTokenId(raw.id);
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, MAX_TOKEN_LABEL_LEN) : '';
  if (!id || !label) return null;
  const kind: BoardTokenKind =
    typeof raw.kind === 'string' && TOKEN_KINDS.has(raw.kind) ? (raw.kind as BoardTokenKind) : 'prop';
  const colorRole: BoardTokenColorRole =
    typeof raw.colorRole === 'string' && TOKEN_COLOR_ROLES.has(raw.colorRole)
      ? (raw.colorRole as BoardTokenColorRole)
      : defaultColorForKind(kind);
  const gmOnly = isHiddenTokenRecord(raw);
  const rawX = typeof raw.x === 'number' && Number.isFinite(raw.x) ? Math.floor(raw.x) : 0;
  const rawY = typeof raw.y === 'number' && Number.isFinite(raw.y) ? Math.floor(raw.y) : 0;
  const xRaw = Math.max(0, Math.min(cols - 1, rawX));
  const yRaw = Math.max(0, Math.min(rows - 1, rawY));
  const characterId = sanitizeTokenId(raw.characterId) || null;
  const ownerUserId = sanitizeTokenId(raw.ownerUserId) || null;
  return {
    id,
    label,
    kind,
    characterId,
    ownerUserId,
    x: xRaw === 0 ? 0 : xRaw,
    y: yRaw === 0 ? 0 : yRaw,
    colorRole,
    gmOnly,
    visibility: gmOnly ? 'gm_only' : 'public',
  };
}

function readExistingBoard(shared: Record<string, unknown>, updatedAt: string): ServerBoardState {
  if (!isPlainRecord(shared.board)) {
    return {
      enabled: false,
      cols: DEFAULT_BOARD_COLS,
      rows: DEFAULT_BOARD_ROWS,
      gridLabel: '2D-Brett',
      tokens: [],
      updatedAt,
    };
  }
  const raw = shared.board;
  const cols = clampDim(raw.cols, DEFAULT_BOARD_COLS);
  const rows = clampDim(raw.rows, DEFAULT_BOARD_ROWS);
  const gridLabel =
    typeof raw.gridLabel === 'string' && raw.gridLabel.trim()
      ? raw.gridLabel.trim().slice(0, MAX_GRID_LABEL_LEN)
      : '2D-Brett';
  const tokens: ServerBoardToken[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(raw.tokens)) {
    const limit = Math.min(raw.tokens.length, MAX_BOARD_TOKENS * 4);
    for (let i = 0; i < limit; i += 1) {
      if (tokens.length >= MAX_BOARD_TOKENS) break;
      const t = normalizeToken(raw.tokens[i], cols, rows);
      if (!t || seenIds.has(t.id)) continue;
      seenIds.add(t.id);
      tokens.push(t);
    }
  }
  return {
    enabled: raw.enabled === true,
    cols,
    rows,
    gridLabel,
    tokens,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt && raw.updatedAt.length <= 64
        ? raw.updatedAt
        : updatedAt,
  };
}

function collectBoundCharacterIds(
  db: HostDatabase,
  sessionId: string,
  roster: readonly SessionPresenceEntry[],
  actorIds: readonly string[],
): ReadonlySet<string> {
  const actorSet = new Set(actorIds);
  const out = new Set<string>();
  for (const entry of roster) {
    if (actorSet.has(entry.userId) && entry.characterId) {
      out.add(entry.characterId);
    }
  }
  try {
    for (const userId of actorIds) {
      const row = db
        .prepare(
          'SELECT character_id FROM session_players WHERE session_id = ? AND user_id = ? AND left_at IS NULL',
        )
        .get(sessionId, userId) as { character_id: string | null } | undefined;
      if (row?.character_id) {
        out.add(row.character_id);
      }
    }
  } catch {
    // Isolated in-memory fixtures may omit session_players.
  }
  return out;
}

function projectTokenListForNonGm(board: unknown): unknown {
  if (!isPlainRecord(board)) return board;
  if (!Array.isArray(board.tokens)) return board;
  let changed = false;
  const projected: unknown[] = [];
  for (const t of board.tokens) {
    if (isHiddenTokenRecord(t)) {
      changed = true;
      continue;
    }
    if (isPlainRecord(t) && Object.prototype.hasOwnProperty.call(t, 'ownerUserId')) {
      const copy = { ...t };
      delete copy.ownerUserId;
      projected.push(copy);
      changed = true;
    } else {
      projected.push(t);
    }
  }
  if (!changed) return board;
  return { ...board, tokens: projected };
}

/**
 * Strip hidden tokens (`gmOnly`/`gm_only`/`secret`/`__gmOnly`/`visibility: 'gm_only'`),
 * `ownerUserId` on public tokens, and secret board event payloads for non-GM roles.
 * Never mutates caller objects.
 */
export function projectBoardDataForRole(
  snapshot: Record<string, unknown>,
  role: 'gm' | 'player' | 'spectator',
): Record<string, unknown> {
  if (role === 'gm') return snapshot;

  if (typeof snapshot.boardAction === 'string') {
    if (isHiddenTokenRecord(snapshot)) {
      return { boardAction: snapshot.boardAction, redacted: true };
    }
    if (Array.isArray(snapshot.tokens)) {
      const cleanedBoard = projectTokenListForNonGm({ tokens: snapshot.tokens }) as Record<string, unknown>;
      return { ...snapshot, tokens: cleanedBoard.tokens };
    }
  }

  let next = snapshot;
  const ensureCopy = () => {
    if (next === snapshot) next = { ...snapshot };
    return next;
  };

  if (Object.prototype.hasOwnProperty.call(snapshot, 'board')) {
    const cleaned = projectTokenListForNonGm(snapshot.board);
    if (cleaned !== snapshot.board) {
      ensureCopy().board = cleaned;
    }
  }
  if (isPlainRecord(snapshot.shared) && Object.prototype.hasOwnProperty.call(snapshot.shared, 'board')) {
    const cleaned = projectTokenListForNonGm(snapshot.shared.board);
    if (cleaned !== snapshot.shared.board) {
      ensureCopy().shared = { ...snapshot.shared, board: cleaned };
    }
  }
  if (isPlainRecord(snapshot.gameplay)) {
    const gp = snapshot.gameplay;
    if (isPlainRecord(gp.shared) && Object.prototype.hasOwnProperty.call(gp.shared, 'board')) {
      const cleaned = projectTokenListForNonGm(gp.shared.board);
      if (cleaned !== gp.shared.board) {
        ensureCopy().gameplay = {
          ...gp,
          shared: { ...gp.shared, board: cleaned },
        };
      }
    }
  }
  if (isPlainRecord(snapshot.payload)) {
    const cleanedPayload = projectBoardDataForRole(snapshot.payload, role);
    if (cleanedPayload !== snapshot.payload) {
      ensureCopy().payload = cleanedPayload;
    }
  }
  if (Array.isArray(snapshot.events)) {
    let changed = false;
    const cleanedEvents = snapshot.events.map((ev) => {
      if (!isPlainRecord(ev)) return ev;
      if (typeof ev.boardAction === 'string' && isHiddenTokenRecord(ev)) {
        changed = true;
        return { boardAction: ev.boardAction, redacted: true };
      }
      if (isPlainRecord(ev.payload)) {
        const cleanedPayload = projectBoardDataForRole(ev.payload, role);
        if (cleanedPayload !== ev.payload) {
          changed = true;
          return { ...ev, payload: cleanedPayload };
        }
      }
      return ev;
    });
    if (changed) {
      ensureCopy().events = cleanedEvents;
    }
  }
  return next;
}

export type ResolveBoardOutcome =
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly eventPayload: Record<string, unknown>;
    }
  | {
      readonly ok: false;
      readonly error: 'FORBIDDEN' | 'INVALID_OPERATION';
    };

export function resolveBoardCommand(input: {
  readonly db: HostDatabase;
  readonly sessionId: string;
  readonly actorUserId: string;
  readonly actorIds: readonly string[];
  readonly writeAccess: boolean;
  readonly memberRole: 'gm' | 'player' | 'spectator';
  readonly roster: readonly SessionPresenceEntry[];
  readonly previousShared: Record<string, unknown>;
  readonly payload: Record<string, unknown>;
  readonly updatedAt: string;
}): ResolveBoardOutcome {
  const action = typeof input.payload.boardAction === 'string' ? input.payload.boardAction : '';
  if (!BOARD_SCENE_ACTIONS.has(action)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  if (input.memberRole === 'spectator' && !input.writeAccess) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  if (!input.writeAccess && action !== 'moveToken') {
    return { ok: false, error: 'FORBIDDEN' };
  }

  const current = readExistingBoard(input.previousShared, input.updatedAt);

  if (action === 'initBoard') {
    const cols = clampDim(input.payload.cols, current.cols);
    const rows = clampDim(input.payload.rows, current.rows);
    const gridLabel =
      typeof input.payload.gridLabel === 'string' && input.payload.gridLabel.trim()
        ? input.payload.gridLabel.trim().slice(0, MAX_GRID_LABEL_LEN)
        : current.gridLabel;
    const enabled =
      typeof input.payload.enabled === 'boolean' ? input.payload.enabled : true;
    const reset = input.payload.reset === true;
    const tokens: ServerBoardToken[] = reset
      ? []
      : current.tokens.map((t) => ({
          ...t,
          x: Math.max(0, Math.min(cols - 1, t.x)),
          y: Math.max(0, Math.min(rows - 1, t.y)),
        }));
    const seenIds = new Set(tokens.map((t) => t.id));
    if (Array.isArray(input.payload.tokens)) {
      const limit = Math.min(input.payload.tokens.length, MAX_BOARD_TOKENS * 4);
      for (let i = 0; i < limit; i += 1) {
        if (tokens.length >= MAX_BOARD_TOKENS) break;
        const parsed = normalizeToken(input.payload.tokens[i], cols, rows);
        if (!parsed || seenIds.has(parsed.id)) continue;
        seenIds.add(parsed.id);
        tokens.push(parsed);
      }
    }
    const board: ServerBoardState = {
      enabled,
      cols,
      rows,
      gridLabel,
      tokens,
      updatedAt: input.updatedAt,
    };
    return {
      ok: true,
      nextShared: { ...input.previousShared, board },
      eventPayload: { boardAction: 'initBoard', enabled, cols, rows, gridLabel },
    };
  }

  if (action === 'setBoardMode') {
    if (typeof input.payload.enabled !== 'boolean') {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const enabled = input.payload.enabled;
    const board: ServerBoardState = {
      ...current,
      enabled,
      updatedAt: input.updatedAt,
    };
    return {
      ok: true,
      nextShared: { ...input.previousShared, board },
      eventPayload: { boardAction: 'setBoardMode', enabled },
    };
  }

  if (action === 'addToken') {
    if (current.tokens.length >= MAX_BOARD_TOKENS) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const label =
      typeof input.payload.label === 'string'
        ? input.payload.label.trim().slice(0, MAX_TOKEN_LABEL_LEN)
        : '';
    if (!label) return { ok: false, error: 'INVALID_OPERATION' };
    const kind: BoardTokenKind =
      typeof input.payload.kind === 'string' && TOKEN_KINDS.has(input.payload.kind)
        ? (input.payload.kind as BoardTokenKind)
        : 'npc';
    const x =
      input.payload.x === undefined ? 0 : parseIntCoord(input.payload.x, current.cols);
    const y =
      input.payload.y === undefined ? 0 : parseIntCoord(input.payload.y, current.rows);
    if (x === null || y === null) return { ok: false, error: 'INVALID_OPERATION' };
    // Fail-closed: reuse isHiddenTokenRecord so hidden/isHidden/secret/__gmOnly/visibility:'gm'|'gm_only' stay hidden.
    const gmOnly = isHiddenTokenRecord(input.payload);
    const characterId = sanitizeTokenId(input.payload.characterId) || null;
    const ownerUserId = sanitizeTokenId(input.payload.ownerUserId) || null;
    const colorRole: BoardTokenColorRole =
      typeof input.payload.colorRole === 'string' && TOKEN_COLOR_ROLES.has(input.payload.colorRole)
        ? (input.payload.colorRole as BoardTokenColorRole)
        : defaultColorForKind(kind);
    const rawId =
      input.payload.tokenId !== undefined
        ? sanitizeTokenId(input.payload.tokenId)
        : `tok-${randomUUID().slice(0, 8)}`;
    if (!rawId || current.tokens.some((t) => t.id === rawId)) {
      return { ok: false, error: 'INVALID_OPERATION' };
    }
    const token: ServerBoardToken = {
      id: rawId,
      label,
      kind,
      characterId,
      ownerUserId,
      x,
      y,
      colorRole,
      gmOnly,
      visibility: gmOnly ? 'gm_only' : 'public',
    };
    const board: ServerBoardState = {
      ...current,
      tokens: [...current.tokens, token],
      updatedAt: input.updatedAt,
    };
    return {
      ok: true,
      nextShared: { ...input.previousShared, board },
      eventPayload: gmOnly
        ? { boardAction: 'addToken', gmOnly: true, visibility: 'gm_only' }
        : {
            boardAction: 'addToken',
            tokenId: token.id,
            label: token.label,
            kind: token.kind,
            x: token.x,
            y: token.y,
            visibility: 'public',
          },
    };
  }

  if (action === 'moveToken') {
    const tokenId = sanitizeTokenId(input.payload.tokenId);
    if (!tokenId) return { ok: false, error: 'INVALID_OPERATION' };
    const x = parseIntCoord(input.payload.x, current.cols);
    const y = parseIntCoord(input.payload.y, current.rows);
    if (x === null || y === null) return { ok: false, error: 'INVALID_OPERATION' };

    if (!input.writeAccess && !current.enabled) {
      return { ok: false, error: 'FORBIDDEN' };
    }

    const target = current.tokens.find((t) => t.id === tokenId);
    if (!target) {
      // Non-GM receives uniform FORBIDDEN so existence of gmOnly tokens is never leaked.
      return { ok: false, error: input.writeAccess ? 'INVALID_OPERATION' : 'FORBIDDEN' };
    }

    if (!input.writeAccess) {
      if (target.gmOnly || target.visibility === 'gm_only') {
        return { ok: false, error: 'FORBIDDEN' };
      }
      const actorIdSet = new Set(input.actorIds);
      const boundChars = collectBoundCharacterIds(
        input.db,
        input.sessionId,
        input.roster,
        input.actorIds,
      );
      const ownsByChar = target.characterId !== null && boundChars.has(target.characterId);
      // Prefer character binding when characterId is present so reassigned PCs revoke prior owners.
      const ownsByUser =
        target.characterId === null &&
        target.ownerUserId !== null &&
        actorIdSet.has(target.ownerUserId);
      if (!ownsByChar && !ownsByUser) {
        return { ok: false, error: 'FORBIDDEN' };
      }
    }

    const updatedToken: ServerBoardToken = { ...target, x, y };
    const board: ServerBoardState = {
      ...current,
      tokens: current.tokens.map((t) => (t.id === tokenId ? updatedToken : t)),
      updatedAt: input.updatedAt,
    };
    return {
      ok: true,
      nextShared: { ...input.previousShared, board },
      eventPayload: updatedToken.gmOnly
        ? { boardAction: 'moveToken', gmOnly: true, visibility: 'gm_only' }
        : {
            boardAction: 'moveToken',
            tokenId: updatedToken.id,
            x: updatedToken.x,
            y: updatedToken.y,
            visibility: 'public',
          },
    };
  }

  if (action === 'removeToken') {
    const tokenId = sanitizeTokenId(input.payload.tokenId);
    if (!tokenId) return { ok: false, error: 'INVALID_OPERATION' };
    const target = current.tokens.find((t) => t.id === tokenId);
    if (!target) return { ok: false, error: 'INVALID_OPERATION' };
    const board: ServerBoardState = {
      ...current,
      tokens: current.tokens.filter((t) => t.id !== tokenId),
      updatedAt: input.updatedAt,
    };
    return {
      ok: true,
      nextShared: { ...input.previousShared, board },
      eventPayload: target.gmOnly
        ? { boardAction: 'removeToken', gmOnly: true, visibility: 'gm_only' }
        : { boardAction: 'removeToken', tokenId, visibility: 'public' },
    };
  }

  // toggleGmOnly (GM only)
  const tokenId = sanitizeTokenId(input.payload.tokenId);
  if (!tokenId) return { ok: false, error: 'INVALID_OPERATION' };
  const target = current.tokens.find((t) => t.id === tokenId);
  if (!target) return { ok: false, error: 'INVALID_OPERATION' };
  const rawVis =
    typeof input.payload.visibility === 'string'
      ? input.payload.visibility.trim().toLowerCase()
      : '';
  const nextGmOnly =
    typeof input.payload.gmOnly === 'boolean'
      ? input.payload.gmOnly
      : typeof input.payload.hidden === 'boolean'
        ? input.payload.hidden
        : typeof input.payload.isHidden === 'boolean'
          ? input.payload.isHidden
          : rawVis === 'gm_only' || rawVis === 'gm' || rawVis === 'private' || rawVis === 'hidden'
            ? true
            : rawVis === 'public'
              ? false
              : isHiddenTokenRecord(input.payload)
                ? true
                : !target.gmOnly;
  const updatedToken: ServerBoardToken = {
    ...target,
    gmOnly: nextGmOnly,
    visibility: nextGmOnly ? 'gm_only' : 'public',
  };
  const board: ServerBoardState = {
    ...current,
    tokens: current.tokens.map((t) => (t.id === tokenId ? updatedToken : t)),
    updatedAt: input.updatedAt,
  };
  return {
    ok: true,
    nextShared: { ...input.previousShared, board },
    eventPayload: nextGmOnly
      ? { boardAction: 'toggleGmOnly', gmOnly: true, visibility: 'gm_only' }
      : { boardAction: 'toggleGmOnly', tokenId, gmOnly: false, visibility: 'public' },
  };
}
