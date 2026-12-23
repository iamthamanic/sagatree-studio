# Composition Gate — mp-r03-server-rolls (#1358 / MP-R03)

- HEAD_SHA: e62263d5d63afc3ea475f7927dae81c86d254148
- BASE_SHA: 9b6d0a46de68a403e297a8a22e412d5e02190a09
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Implements server-authoritative roll resolution and `rollFeed` (cap 50)
  inside `server/src/modules/session/internal/session-roll-resolver.ts`, sourcing
  `rulesetKey` strictly from `play_sessions.ruleset_key`, stripping all forged
  client result keys (including `specialization`, `total`, `grade`, `natural`,
  `dice`, `rulesetKey`, `critKind`, `isSecret`, `redacted`, `gmOnlyDetails`,
  `gmOnlyTarget`), keeping ADR-ST-08 idempotency before RNG evaluation, nesting
  secret GM rolls under `gmOnlyDetails` and pre-resolution group-check SG under
  `gmOnlyTarget`, projecting secret entries to a 9-field `secret-hint` allowlist
  across HTTP, snapshots, SSE live frames, `Last-Event-ID` catch-up, and
  `realtime/index.ts` fan-out (with per-occupant error isolation and
  `eventSequence`-qualified correlation keys), denying spectators on `kind: 'roll'`,
  forwarding `linkedSoloActorIds`, enforcing project/session scope and
  `sheet_status === 'complete'` on character lookups, hardening `shared-rolls.ts`
  readers fail-closed, and fixing the pre-existing `kind: 'presence'`
  `characterId` ownership/PC/sheet/ruleset validation & `roster`/`session_players`
  sync bug.

## Event

Player or GM submits `POST /api/v1/sessions/:sessionId/runtime/commands` with
`kind: 'roll'` (standard skill check, free `dice-formula`, `promptGroupCheck`, or
`clearGroupCheck`) or `kind: 'presence'`, and subscribed GM/player/spectator
clients receive role-projected snapshots and SSE/realtime events.

## Hop chain

1. Producer: Authenticated member submits `kind: 'roll'` or `kind: 'presence'` with `expectedRevision` and `idempotencyKey`.
2. Transport: `server/src/api/session-routes.ts` resolves full `Actor` (preserving `linkedSoloActorIds`), maps `UNSUPPORTED_RULESET` / `NO_DRIVE` / `CHARACTER_NOT_FOUND` to HTTP `422`.
3. Service: `session/index.ts` forwards `actorIds(actor)` into `session-runtime-store.ts`; store enforces `session_members` write/read access, denies `spectator` on `kind: 'roll'`, normalizes `presence` fields once, checks `command_idempotency` BEFORE RNG/mutable character validation, and invokes `resolveRollCommand` inside `BEGIN IMMEDIATE`.
4. Persistence: `session_runtime`, `session_events`, `command_idempotency` (and `session_players` for `presence`) commit atomically; `rollFeed` capped at 50; Drive decremented inside `driveByCharacter`.
5. Consumer: `projectRuntimeSnapshotForRole` (with null-guard returning `{}` for dropped GM-only containers) + `projectRollDataForRole` project HTTP responses, snapshots, SSE live frames, `Last-Event-ID` catch-up, and `realtime/index.ts` fan-out; `shared-rolls.ts` readers fail closed.

## Simulations

### N-actors
GM, Player 1 (incl. migrated `linkedSoloActorIds` PC), Player 2, Spectator, and
cross-project outsider: spectators receive `403` on `kind: 'roll'` and retain
`'spectator'` role in `realtime/index.ts`; cross-project characters and GM
cross-binding another player's PC onto Player 1's `presence` row are rejected
(`403`); secret GM rolls show full details to GM only and strictly the 9-key
`secret-hint` to Player 1 & Spectator across HTTP, snapshot, SSE, and
`Last-Event-ID` replay without overwriting `shared.lastRoll` or `checkTarget`.

### Invalid/missing
Forged result keys (`total`, `grade`, `natural`, `specialization`, `rulesetKey`,
etc.) ignored; invalid/non-string `mode`, out-of-bounds `target`/`resistance`,
oversized `followUpToRollId`, invalid `dice-formula`, draft PC, unbound
`useDrive`, exhausted Drive (`NO_DRIVE`), secret `promptGroupCheck`, stale
`promptId`, mismatched `skill`, duplicate group-check response, and completed
session rolls return `422`; rejected `presence` (`403`/`422`) leaves
`session_players` and `roster` untouched; omitted `characterId` on `presence`
preserves existing binding.

### Two consumers / crash
Two parallel SSE consumers (GM + Spectator + Player) plus `realtime.onCommitted`
fan-out share the same projection contract; dropped GM-only containers return
`{}` without crashing `projectRollDataForRole`; multiple events at the same
`revision` correlate distinctly via `EV-<revision>-<eventSequence>` and
internal correlation key; ADR-ST-08 replay returns the exact prior roll without
re-rolling RNG.

## Flags

- Acceptance tier: host-http-and-sse
- Deferred integration: live Dice UI / `RollFeed` / `GroupCheckBanner` / `GmGroupCheckPromptCard` (`#1361` / `MP-U02`), server-authoritative combat (`#1359` / `MP-R04`), and full multi-client Playwright acceptance (`#1365` / `MP-Q01`).
