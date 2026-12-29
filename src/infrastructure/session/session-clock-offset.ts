/**
 * session-clock-offset — Per-session smoothed server clock-offset store (#1479).
 * Location: src/infrastructure/session/session-clock-offset.ts
 *
 * Kept separate from `session-runtime-service.ts` so RPC-contract fingerprints stay untouched.
 */
import { computeSmoothedClockOffsetMs } from '../../domains/session/contracts/turn-timer';

const MAX_CLOCK_OFFSET_ENTRIES = 32;
const sessionClockOffsetsMs = new Map<string, number>();

/** Record a server timestamp sample and update the smoothed clock offset for a session. */
export function recordSessionServerClockSample(
  sessionId: string,
  serverNowMs: unknown,
  clientNowMs: number = Date.now(),
  rttMs = 0,
  options: { readonly isPushSample?: boolean } = {},
): number | null {
  if (!sessionId || typeof serverNowMs !== 'number' || !Number.isFinite(serverNowMs)) {
    return null;
  }
  const previous = sessionClockOffsetsMs.has(sessionId)
    ? (sessionClockOffsetsMs.get(sessionId) ?? null)
    : null;
  const next = computeSmoothedClockOffsetMs(previous, serverNowMs, clientNowMs, rttMs, options);
  if (!sessionClockOffsetsMs.has(sessionId) && sessionClockOffsetsMs.size >= MAX_CLOCK_OFFSET_ENTRIES) {
    const oldestKey = sessionClockOffsetsMs.keys().next().value;
    if (oldestKey !== undefined) sessionClockOffsetsMs.delete(oldestKey);
  }
  sessionClockOffsetsMs.set(sessionId, next);
  return next;
}

/** Return the estimated `serverNowMs - clientNowMs` offset for a session (0 if unknown). */
export function getSessionClockOffsetMs(sessionId: string | null | undefined): number {
  if (!sessionId) return 0;
  return sessionClockOffsetsMs.get(sessionId) ?? 0;
}
