/**
 * session-turn-timer-resolver — Server-authoritative synchronized turn/round timer (#1479).
 * Location: server/src/modules/session/internal/session-turn-timer-resolver.ts
 *
 * Security & projection invariants:
 * - Stored strictly under `gameplay.shared.turnTimer`; blind `scene`/`gameplay` merges
 *   strip `turnTimer` in `session-runtime-store.ts`.
 * - GM ONLY (`writeAccess === true`); non-GM actors receive `FORBIDDEN`.
 * - Omits `id` and any secret keys so `server/src/projections/index.ts` passes
 *   `turnTimer` unchanged to GM, Player, and Spectator.
 */

export const TURN_TIMER_ACTIONS = new Set(['start', 'pause', 'reset']);

const DEFAULT_DURATION_SEC = 60;
const MIN_DURATION_SEC = 5;
const MAX_DURATION_SEC = 3600;
const VALID_STATUSES = new Set(['idle', 'running', 'paused']);

export type TurnTimerStatus = 'idle' | 'running' | 'paused';
export type TurnTimerAction = 'start' | 'pause' | 'reset';

export type ServerTurnTimerState = {
  readonly status: TurnTimerStatus;
  readonly durationSec: number;
  readonly remainingMs: number;
  readonly endsAtMs: number | null;
  readonly updatedAt: string;
};

export type ResolveTurnTimerResult =
  | {
      readonly ok: true;
      readonly nextShared: Record<string, unknown>;
      readonly eventPayload: Record<string, unknown>;
    }
  | {
      readonly ok: false;
      readonly error: 'FORBIDDEN' | 'INVALID_OPERATION';
    };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isTurnTimerAction(payload: Record<string, unknown>): boolean {
  return Object.hasOwn(payload, 'timerAction');
}

function readCurrentTimer(previousShared: Record<string, unknown>): ServerTurnTimerState | null {
  if (!Object.hasOwn(previousShared, 'turnTimer')) return null;
  const raw = previousShared.turnTimer;
  if (!isPlainRecord(raw)) return null;
  const status = raw.status;
  if (typeof status !== 'string' || !VALID_STATUSES.has(status)) return null;
  const durationSec = raw.durationSec;
  if (
    typeof durationSec !== 'number' ||
    !Number.isFinite(durationSec) ||
    durationSec < MIN_DURATION_SEC ||
    durationSec > MAX_DURATION_SEC
  ) {
    return null;
  }
  const remainingMs = raw.remainingMs;
  if (
    typeof remainingMs !== 'number' ||
    !Number.isFinite(remainingMs) ||
    remainingMs < 0 ||
    remainingMs > MAX_DURATION_SEC * 1000
  ) {
    return null;
  }
  const endsAtMs = raw.endsAtMs;
  if (status === 'running') {
    if (typeof endsAtMs !== 'number' || !Number.isFinite(endsAtMs) || endsAtMs < 0) {
      return null;
    }
  } else if (endsAtMs !== null && endsAtMs !== undefined) {
    return null;
  }
  return {
    status: status as TurnTimerStatus,
    durationSec: Math.round(durationSec),
    remainingMs: Math.round(remainingMs),
    endsAtMs: status === 'running' ? Math.round(endsAtMs as number) : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : '',
  };
}

function parseOptionalDurationSec(
  payload: Record<string, unknown>,
): { readonly ok: true; readonly value: number | undefined } | { readonly ok: false } {
  if (!Object.hasOwn(payload, 'durationSec') || payload.durationSec === undefined) {
    return { ok: true, value: undefined };
  }
  const raw = payload.durationSec;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ok: false };
  }
  const clamped = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Math.round(raw)));
  return { ok: true, value: clamped };
}

export function resolveTurnTimerCommand(input: {
  readonly writeAccess: boolean;
  readonly previousShared: Record<string, unknown>;
  readonly payload: Record<string, unknown>;
  readonly updatedAt: string;
  readonly nowMs?: number;
}): ResolveTurnTimerResult {
  if (!input.writeAccess) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  const rawAction = input.payload.timerAction;
  if (typeof rawAction !== 'string' || !TURN_TIMER_ACTIONS.has(rawAction)) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }
  const action = rawAction as TurnTimerAction;
  const parsedDuration = parseOptionalDurationSec(input.payload);
  if (!parsedDuration.ok) {
    return { ok: false, error: 'INVALID_OPERATION' };
  }

  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
      ? Math.floor(input.nowMs)
      : Date.now();
  const current = readCurrentTimer(input.previousShared);
  const requestedDurationSec = parsedDuration.value;

  let turnTimer: ServerTurnTimerState;
  if (action === 'start') {
    const durationSec = requestedDurationSec ?? current?.durationSec ?? DEFAULT_DURATION_SEC;
    let baseMs: number;
    if (
      input.payload.restart === true ||
      requestedDurationSec !== undefined ||
      !current ||
      current.status === 'idle'
    ) {
      baseMs = durationSec * 1000;
    } else if (current.status === 'paused') {
      baseMs = current.remainingMs > 0 ? Math.min(current.remainingMs, durationSec * 1000) : durationSec * 1000;
    } else {
      const liveMs = current.endsAtMs !== null ? Math.max(0, current.endsAtMs - nowMs) : 0;
      baseMs = liveMs > 0 ? liveMs : durationSec * 1000;
    }
    turnTimer = {
      status: 'running',
      durationSec,
      remainingMs: baseMs,
      endsAtMs: nowMs + baseMs,
      updatedAt: input.updatedAt,
    };
  } else if (action === 'pause') {
    const durationSec = current?.durationSec ?? requestedDurationSec ?? DEFAULT_DURATION_SEC;
    let remainingMs: number;
    if (current?.status === 'running' && current.endsAtMs !== null) {
      remainingMs = Math.max(0, current.endsAtMs - nowMs);
    } else {
      remainingMs = current
        ? Math.max(0, Math.min(current.remainingMs, durationSec * 1000))
        : durationSec * 1000;
    }
    turnTimer = {
      status: 'paused',
      durationSec,
      remainingMs,
      endsAtMs: null,
      updatedAt: input.updatedAt,
    };
  } else {
    const durationSec = requestedDurationSec ?? current?.durationSec ?? DEFAULT_DURATION_SEC;
    turnTimer = {
      status: 'idle',
      durationSec,
      remainingMs: durationSec * 1000,
      endsAtMs: null,
      updatedAt: input.updatedAt,
    };
  }

  return {
    ok: true,
    nextShared: { ...input.previousShared, turnTimer },
    eventPayload: {
      timerAction: action,
      status: turnTimer.status,
      durationSec: turnTimer.durationSec,
      remainingMs: turnTimer.remainingMs,
      endsAtMs: turnTimer.endsAtMs,
      updatedAt: turnTimer.updatedAt,
      visibility: 'public',
    },
  };
}
