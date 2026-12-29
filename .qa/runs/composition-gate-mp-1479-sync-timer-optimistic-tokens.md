# Composition Gate — mp-1479-sync-timer-optimistic-tokens

- HEAD_SHA: 14f791daa9110a88f6ef8a1bedb86d405e9f31d8
- BASE_SHA: 2eab508c17115cdfa34ecfaa3f0a2cf8caeb7feb
- Date: 2026-12-29
- HOP_DIGEST: b0446144c2ffd3ac3083d346916dac1f7ddeef3fcd81f8147af6dad35222b348
- Acceptance tier: product-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
Implements GitHub Issue `#1479` (`[MP] Synchronisierter Session-Timer, optimistisches Token-Ziehen & Token-Animation`) on the existing SSE + REST + `STALE_REVISION` stack (no WebSockets):
1. Server-authoritative synchronized turn/round timer (`gameplay.shared.turnTimer`) with GM-only mutations and `serverNowMs` EMA clock-offset sync across GM, Player, and Spectator (incl. reconnect).
2. Non-blocking optimistic 2D board token movement with per-token coalesced serialization and deterministic rollback on `STALE_REVISION` (`409`), `FORBIDDEN` (`403`), or network errors.
3. `150ms` WAAPI FLIP token glide animation strictly honoring `prefers-reduced-motion: reduce`.

## Hop chain
`GmQuickImproToolbox` / `GmImproTimerTab` (`useGamemasterTurnTimer`) → `useSessionRuntime` (`POST /api/v1/sessions/:id/runtime/commands`, `kind: 'gameplay'`, `timerAction`) → `session-runtime-store.ts` (`applyOp` strips `turnTimer`; `writeAccess === true` check) → `session-turn-timer-resolver.ts` → SQLite `session_runtime` → `serverNowMs` stamped at HTTP & SSE serialization (`session-routes.ts`, `session-routes-runtime-handlers.ts`, incl. `type: 'sync'` on `tipRevision === lastEventId`) → `session-clock-offset.ts` / `session-runtime-channel.ts` (EMA offset; outlier spikes discarded on push samples) → `SessionTurnTimerPill` (`GamemasterLiveScreen`, `PlayerLiveScreen`, `ViewerLiveScreen`).
`PlaytableBoard2D` (`useOptimisticBoardMoves` + `useTokenGlideAnimation`) → `useGamemasterLiveBoard` / `usePlayerPanel` → `useSessionRuntime` (`latestRevisionRef` monotonic guard + `activeSessionRef` guard) → `session-board-resolver.ts` (unchanged fail-closed checks) → rollback + localized DE/EN alert on rejection.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM starts/pauses/resets timer; Player & Spectator see same countdown within ~1s (incl. after reload); Player & Spectator receive `403` on timer commands. | `turnTimer` omits `id`/secret keys so role projection passes identically to GM/Player/Spectator; `writeAccess === true` enforced in both store and resolver; `serverNowMs` synced via HTTP RTT & SSE frames. | pass |
| Invalid/missing | Blind `scene`/`gameplay` merges cannot spoof `turnTimer`; bad/non-finite `durationSec` returns `INVALID_OPERATION`; malformed `remainingMs`/`endsAtMs` rejected; hidden/foreign token moves remain `403`; `STALE_REVISION` returns `409`. | `applyOp` deletes `incomingShared.turnTimer`; resolver validates bounds and ignores client `endsAtMs`/`remainingMs`; `session-board-resolver.ts` untouched. | pass |
| Two consumers / crash | Rapid clicks coalesce without self-conflict; rejection drops queued moves for that token and reverts to server state; deleted/hidden token prunes queue; superseded confirm does not overwrite pending live status; `prefers-reduced-motion: reduce` runs 0 animations. | `useOptimisticBoardMoves` tracks `latestSeqByTokenRef`, prunes `queueRef` on `visibleTokens` change, and clears `pendingMoves` on rollback; `useTokenGlideAnimation` checks `matchMedia('(prefers-reduced-motion: reduce)')` inside `useLayoutEffect`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `RPC-FP`: `session-runtime-service.ts` touched RPC fingerprint | medium | `session-runtime-service` → `rpc-contracts` | Initial edit placed clock offset inside RPC-fingerprinted file. | done: extracted `session-clock-offset.ts`, reverted `session-runtime-service.ts`, moved snapshot clock fetch to `session-runtime-channel.ts` (`rpc-contracts/` untouched). |
| `Arch F-01`: `PlayerLiveScreen` inline `readSessionTurnTimerState` | medium | `PlayerLiveScreen` → `useSessionTurnTimer` | Missing `useMemo`. | done: `useMemo` + primitive deps (no `eslint-disable`). |
| `Arch F-02/F-03`: SSE push outlier & reconnect sync | medium | `session-routes-runtime-handlers` → `session-runtime-channel` → `turn-timer` | Push spikes >2s snapped offset; reconnect with `tipRevision === lastEventId` sent no `serverNowMs`. | done: `isPushSample: true` discards >2s spikes; server emits `type: 'sync'` with `serverNowMs`. |
| `Arch F-04/F-05/F-06`: queue prune, superseded confirm, monotonic revision | medium | `useOptimisticBoardMoves`, `useSessionRuntime` | Disappeared token left queued RPC; stale confirm overwrote live status; `resync` could step revision back. | done: all 3 fixed. |
| `Sec F-06 / Arch F-08,F-10,F-11,F-12,F-17`: bounds, fallback guard, `sr-only` expiry alert, `rollbackReason` clear, `flex-wrap`, animate spy | low | `turn-timer`, `session-turn-timer-resolver`, `GmQuickImproToolbox`, `SessionTurnTimerPill`, `PlaytableBoard2D`, live screens, E2E | Caught by parallel Security + Architecture reviews. | done: all fixed and re-verified. |
| `Codex P2 5088683837`: inline token ref callback cancelled active FLIP glide on re-render | medium | `PlaytableBoard2D` → `useTokenGlideAnimation` | Inline `ref={(el) => registerTokenElement(token.id, el)}` changed identity when `[board]` effect created a new `focusedCell` object, passing `null` to old ref and cancelling the 150ms WAAPI glide. | done (`a3c99e619`): cached stable per-token `getTokenRef(tokenId)` callback, moved cancellation to `!alive.has(id)` cleanup in `useLayoutEffect`, and added no-op guard on `setFocusedCell`. |

## Skip reason
n/a

## Notes
- `node --experimental-strip-types --test scripts/mp-1479-timer-optimistic-board.self-test.mjs`: **5/5 PASS**
- `node --experimental-strip-types scripts/mp-u05-board-2d.self-test.mjs`: **4/4 PASS**
- `e2e/mp-1479-timer-optimistic-board.spec.ts`, `e2e/mp-u05-board-2d.spec.ts` (post-merge + Codex P2 fix, `--workers=1 --retries=0`): **2/2 PASS (17.5s)** (`MP-U05` sync `50ms`); prior full batch incl. `e2e/tool-02-live-toolbox-and-setup-shortcuts.spec.ts`: **3/3 PASS (30.9s)** (`Element.prototype.animate` spy confirmed `> 0` default and `0` reduced motion)
- `STACK_MIGRATION_PYTHON=/usr/bin/python3 npm run test-gate` (post-merge `#1519` + Codex P2 fix): **PASS** (`security-guardrails-check` PASS, `security-guardrails.test.ts` 8/8 PASS, `secrets clean`, `critical=0, high=0, moderate=1, low=0`, `uncleared=0`, `933` assets inventoried)
- `edge-infra-contracts/*` + `mig-002.json` (`edge-infra-contracts/inventory.json` SHA-256 `2e077a42ddc9b3c4654ad7487b21f79658aa809703141566ef29f9a4ed86acdd`) + `stack-migration-issue-contracts` refreshed; `.qa/intake/rpc-contracts/` untouched.
- Zero forbidden paths touched (`src/app/character/**`, `src/app/world/atlas/**`, `src/app/library/**`, `src/lib/devtrack.ts`, `server/src/auth/**`).
