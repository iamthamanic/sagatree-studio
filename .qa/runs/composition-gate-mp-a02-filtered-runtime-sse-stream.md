# Composition Gate — mp-a02-filtered-runtime-sse-stream (#1355)

- HEAD_SHA: 42c7464576dc8c6a3d47f7af1d439133952b68e3
- BASE_SHA: 0d7c51b9f8a12761c4600ec9594a06073258db2d
- HOP_DIGEST: 01c8eafa6fb79bf1fad9ef90dcc2ba81256f4e01b8af9e1a0f7d265b817e1e08
- Date: 2026-12-20
- Verdict: CLEAR
- Acceptance tier: feature-integration
- Deferred integration: Colyseus / WebSocket transport and merging with lobby-ready SSE stream explicitly out of scope per #1355

## Event

`GET /api/v1/sessions/:sessionId/runtime/stream` opens a role-filtered Server-Sent Events (SSE)
stream for `SessionRuntimeState`. Committed runtime mutations fan out from `session-runtime-store`
through `createRealtimeSessionRooms` (`onCommitted` -> `onFanout`) to `RuntimeStreamHub`,
delivering per-subscriber role-projected updates in < 500 ms, supporting `Last-Event-ID` revision
resync via `listEventsSince`, and immediately terminating streams on revoked membership (HTTP 403).

## Hop chain

1. **Client Channel (`src/infrastructure/session/session-runtime-channel.ts`):** Loads initial snapshot via `sessionRuntimeService.getSnapshot`, opens SSE stream with `credentials: 'include'` and `Last-Event-ID` on reconnect, maps incoming snapshots via `mapSnapshotJson`, falls back to 2.5 s HTTP polling only while SSE is disconnected, and stops both SSE and polling on HTTP 401/403.
2. **HTTP Route (`server/src/api/session-routes.ts`):** Authenticates actor from Better-Auth cookie (`resolveSessionActor`), enforces fail-closed membership (`session_members` + `PolicyService.authorize('player.project.read')`), replays missed revisions via `listSessionRuntimeEventsSince` when `Last-Event-ID` is present, joins `realtime` room, and subscribes to `runtimeStream`.
3. **Commit & Fanout (`server/src/modules/session/internal/session-runtime-store.ts` -> `server/src/realtime/index.ts` -> `server/src/bootstrap/create-host.ts` -> `server/src/realtime/runtime-stream.ts`):** `onCommitted` fires only after durable SQLite COMMIT (never on rejected commands or idempotent replays). `realtimeRooms.onCommitted` re-verifies membership, disconnects revoked actors via `onRevoked`, and calls `onFanout`, which logs to `realtime-fanout.jsonl` and publishes to `RuntimeStreamHub`.
4. **Per-Subscriber Projection (`server/src/api/session-routes.ts` -> `server/src/modules/session/session-infra-ports.ts` -> `server/src/projections/index.ts`):** Before emitting any initial, replayed, or live SSE frame, resolves fresh role via `PolicyService` (`session.gm` / `resolveProjectRole`, fail-closed to `spectator`) and filters both event `payload` and `snapshot` through `projectRuntimeSnapshotForRole`.

Cardinality: 1 SSE frame per committed revision per authorized active subscriber; 0 frames on rejected commands, idempotent replays, or revoked actors.

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Parallel GM, Player, and Spectator SSE clients receive committed runtime updates locally in < 500 ms (~9 ms measured), with Player/Spectator stripped of all GM secrets (`secretMarker()`, `gmOnly`, `gm_only`, `gmNotes`, `hiddenFromPlayers`, `secret`, `visibility: 'gm_only'`, `visibility: 'party'`, plus `visibility: 'shared'` for Spectator) while GM sees all fields. | `onFanout` routes committed snapshots/payloads to `RuntimeStreamHub`; each subscriber projects against fresh `PolicyService.resolveProjectRole` + `projectRuntimeSnapshotForRole`. | pass |
| Invalid/missing | Unauthenticated requests get 401; non-members get 403; rejected commands (409 stale revision, 403 player write) and idempotent `idempotencyKey` replays emit 0 SSE events. | `resolveSessionActor` + `session_members` + `player.project.read` guard route; `onCommitted` fires only on `committed: true` after SQLite `COMMIT`. | pass |
| Two consumers / crash | Reconnect with `Last-Event-ID` replays missed revisions in ascending order via `listEventsSince` (role-filtered) without gaps or duplicates; revoking `session_members` or `project_members.active = 0` closes open streams with 0 further events and returns 403 on reconnect. | Route subscribes before initial replay with `lastSentRevision` dedup; `onRevoked`, per-delivery membership recheck, heartbeat recheck, and `POST /leave` all close revoked streams immediately. | pass |

## Flags

| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| project-read-policy-op | note | session-routes -> policy-service | Used `player.project.read` alongside `session_members` so project-level deactivation (`active = 0`) also revokes active SSE streams | done: verified both `session_members` delete and `project_members.active = 0` in `mp-a02-runtime-sse-stream.self-test.mjs` |

## Skip reason

n/a

## Notes

- Verified by `scripts/mp-a02-runtime-sse-stream.self-test.mjs` (wired into `server/package.json` `self-test` and `scripts/test-gate.mjs`).
- Local verification: `mp-a02` PASS (~9 ms latency), `mp-a01` PASS, `npm --prefix server run self-test` PASS, `npm run typecheck` PASS, `npm run build` PASS, `CI=true npm run test-gate` PASS.
- QA follow-up fixes verified: ahead-cursor (`Last-Event-ID > tipRevision`) recovery snapshot + live events, CORS preflight `last-event-id`, `joinSessionByCode`/`leavePlaySession` post-commit SSE fan-out, safe heartbeat `try/catch` + `unref()` + `closeAll()` on `host.stop()`.
