# Session Playtable Runtime

Concise architectural map for SagaTree's live multiplayer session runtime (`#1351`, `#1364`, `#1479`). Canonical module boundaries live in [`docs/architecture/host-modular-monolith.md`](../../architecture/host-modular-monolith.md).

## Transport & Concurrency

- **Model:** REST commands + multiplexed role-filtered SSE (`/api/v1/sessions/:id/runtime/stream`) with `Last-Event-ID` replay, polling fallback (`2.5s`), and CAS optimistic concurrency (`expectedRevision` / HTTP `409 STALE_REVISION`). No WebSockets.
- **Server clock sync (`#1479`):** `GET /runtime`, `POST /runtime/commands`, `POST /runtime/presence`, and every SSE frame append `serverNowMs: Date.now()` outside persisted `state_json` (preserving MIG-022 DB parity). Clients maintain a smoothed per-session offset via `computeSmoothedClockOffsetMs` (`src/domains/session/contracts/turn-timer.ts`, `src/infrastructure/session/session-clock-offset.ts`, `src/infrastructure/session/session-runtime-channel.ts`).

## Synchronized Turn Timer (`#1479`)

- **Domain:** `src/domains/session/contracts/turn-timer.ts` (`SessionTurnTimerState`: `status: 'idle' | 'running' | 'paused'`, `durationSec`, `remainingMs`, `endsAtMs`, `updatedAt`). Deliberately omits `id` and secret keys so `server/src/projections/index.ts` passes it cleanly to GM, Player, and Spectator.
- **Server:** `server/src/modules/session/internal/session-turn-timer-resolver.ts` wired into `session-runtime-store.ts`. Strictly GM-only (`writeAccess === true`, else `FORBIDDEN`). `applyOp` strips `incomingShared.turnTimer` so blind `scene`/`gameplay` merges cannot spoof it.
- **UI:** GM controls live in `GmQuickImproToolbox` / `GmImproTimerTab` via `useGamemasterTurnTimer`. Read-only `SessionTurnTimerPill` renders in `GamemasterLiveScreen`, `PlayerLiveScreen`, and `ViewerLiveScreen` using `useSessionTurnTimer`.

## 2D Board Optimistic Moves & Glide (`#1364`, `#1479`)

- **Non-blocking moves:** `src/app/session/playtable/useOptimisticBoardMoves.ts` displays own moves immediately (`data-board-token-pending="true"`) without locking inputs, serializes and coalesces rapid per-token moves to avoid self-conflicts, and deterministically rolls back to authoritative server coordinates on `STALE_REVISION` (`409`), `FORBIDDEN` (`403`), or network errors with localized DE/EN alerts (`data-board-rollback-reason`).
- **Glide animation:** `src/app/session/playtable/useTokenGlideAnimation.ts` applies a `150ms` WAAPI FLIP transition on cell changes and strictly jumps instantly when `prefers-reduced-motion: reduce` is active.
- **Security invariant:** Server `session-board-resolver.ts` remains fail-closed (players move only own visible PC token; `gmOnly` tokens and `ownerUserId` remain stripped for non-GM roles).
