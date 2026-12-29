/**
 * turn-timer — Pure contract for server-authoritative synchronized turn/round timer (#1479).
 * Location: src/domains/session/contracts/turn-timer.ts
 *
 * Stored under `gameplay.shared.turnTimer`. Deliberately omits `id` and any secret keys
 * so role projections expose the identical countdown to GM, Player, and Spectator.
 * Zero React, HTTP, or host SDK imports.
 */

export const TURN_TIMER_PRESETS_SEC = [30, 60, 90] as const;
export const DEFAULT_TURN_TIMER_DURATION_SEC = 60;
export const MIN_TURN_TIMER_DURATION_SEC = 5;
export const MAX_TURN_TIMER_DURATION_SEC = 3600;

export type TurnTimerStatus = 'idle' | 'running' | 'paused';
export type TurnTimerAction = 'start' | 'pause' | 'reset';

export type SessionTurnTimerState = {
  readonly status: TurnTimerStatus;
  readonly durationSec: number;
  readonly remainingMs: number;
  readonly endsAtMs: number | null;
  readonly updatedAt: string;
};

const VALID_STATUSES = new Set<TurnTimerStatus>(['idle', 'running', 'paused']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Parse and validate `shared.turnTimer` fail-closed. Returns `null` if absent or malformed.
 */
export function readSessionTurnTimerState(
  shared: Readonly<Record<string, unknown>> | null | undefined,
): SessionTurnTimerState | null {
  if (!shared || typeof shared !== 'object' || !Object.hasOwn(shared, 'turnTimer')) {
    return null;
  }
  const raw = shared.turnTimer;
  if (!isPlainRecord(raw)) return null;

  const status = raw.status;
  if (typeof status !== 'string' || !VALID_STATUSES.has(status as TurnTimerStatus)) {
    return null;
  }
  const durationSec = raw.durationSec;
  if (
    typeof durationSec !== 'number' ||
    !Number.isFinite(durationSec) ||
    durationSec < MIN_TURN_TIMER_DURATION_SEC ||
    durationSec > MAX_TURN_TIMER_DURATION_SEC
  ) {
    return null;
  }
  const remainingMs = raw.remainingMs;
  if (
    typeof remainingMs !== 'number' ||
    !Number.isFinite(remainingMs) ||
    remainingMs < 0 ||
    remainingMs > MAX_TURN_TIMER_DURATION_SEC * 1000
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
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : '';

  return {
    status: status as TurnTimerStatus,
    durationSec: Math.round(durationSec),
    remainingMs: Math.round(remainingMs),
    endsAtMs: status === 'running' ? Math.round(endsAtMs as number) : null,
    updatedAt,
  };
}

/**
 * Compute remaining milliseconds using client `nowMs` adjusted by `serverClockOffsetMs`
 * (`serverNowMs - clientNowMs`).
 */
export function computeTurnTimerRemainingMs(
  timer: SessionTurnTimerState | null,
  nowMs: number,
  serverClockOffsetMs = 0,
): number {
  if (!timer) return DEFAULT_TURN_TIMER_DURATION_SEC * 1000;
  if (timer.status === 'running' && timer.endsAtMs !== null) {
    const safeOffset = Number.isFinite(serverClockOffsetMs) ? serverClockOffsetMs : 0;
    const adjustedNow = nowMs + safeOffset;
    return Math.max(0, timer.endsAtMs - adjustedNow);
  }
  return Math.max(0, timer.remainingMs);
}

/** Ceil remaining milliseconds to display seconds (`>= 0`). */
export function computeTurnTimerDisplaySeconds(remainingMs: number): number {
  const clamped = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0;
  return Math.max(0, Math.ceil(clamped / 1000));
}

/**
 * Lightweight EMA clock-offset estimator (`serverNowMs - estimatedClientMidpoint`).
 * Snaps immediately on first sample or large drift (> 2 s) and smooths jitter otherwise.
 */
export function computeSmoothedClockOffsetMs(
  previousOffsetMs: number | null,
  serverNowMs: number,
  clientNowMs: number,
  rttMs = 0,
  options: { readonly isPushSample?: boolean } = {},
): number {
  const halfRtt = Number.isFinite(rttMs) && rttMs > 0 ? rttMs / 2 : 0;
  const sample = serverNowMs - (clientNowMs - halfRtt);
  if (!Number.isFinite(sample)) {
    return previousOffsetMs !== null && Number.isFinite(previousOffsetMs) ? previousOffsetMs : 0;
  }
  if (previousOffsetMs === null || !Number.isFinite(previousOffsetMs)) {
    return Math.round(sample);
  }
  const delta = Math.abs(sample - previousOffsetMs);
  if (delta > 2_000) {
    // Discard transient push/SSE latency spikes instead of snapping the countdown.
    if (options.isPushSample) return Math.round(previousOffsetMs);
    return Math.round(sample);
  }
  return Math.round(previousOffsetMs * 0.7 + sample * 0.3);
}
