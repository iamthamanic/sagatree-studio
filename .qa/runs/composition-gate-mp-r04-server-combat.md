# Composition Gate — mp-r04-server-combat (#1359 / MP-R04)

- HEAD_SHA: 065456fdc4117332631b0ffe0e2a1fb19da20ab6
- BASE_SHA: 67ef9c9fc56a326bcc1b9cffea6863dd002f408f
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Implements server-authoritative combat resolution (`combat`, `damage`,
  `condition`, plus dual-shape `combat:damage`/`combat:condition`) inside
  `server/src/modules/session/internal/session-combat-resolver.ts`, sourcing
  `rulesetKey` from `play_sessions.ruleset_key`, stripping all
  `FORGED_ENCOUNTER_KEYS` and internal keys, removing `combat` from `applyOp`
  blind merge and blocking `gameplay`/`scene` overwrites of `combatActive`,
  `shared.encounter`, `shared.hpByCharacter`, and `shared.conditionsByCharacter`.
  Runs `projectCombatDataForRole` BEFORE `projectSessionSnapshot` so hidden
  participants (`hidden`, `isHidden`, `gmOnly`, `secret`, `visibility: 'gm_only'`)
  are stripped and `currentTurnIndex` remapped (`-1` on hidden turns) before
  object-visibility checks run. Uses an explicit non-GM allowlist (stripping
  `ownerUserId` and numeric NPC HP), preserves `hpStage` on double projection,
  emits visible-only `participantCount` in `start` and visible
  `currentTurnIndex` in `nextTurn` (raw values inside `gmOnlyDetails`), enforces
  `npc_creature_instances.session_id` cross-session isolation with uniform
  `NPC_NOT_FOUND`, validates `characters`-table NPC fallback (`character_type === 'npc'`,
  `sheet_status === 'complete'`, `rulesetKey`), prevents hidden-NPC
  `spendAction` ID probing, allows off-turn `reaction` for conscious own PCs,
  fails closed to `'spectator'` when a real `play_sessions` row lacks an active
  `project_members` row while downgrading demoted writers (`can_write=0`) from
  `'gm'` to `'player'` (preserving isolated `seedSession()` fixtures without
  `play_sessions`), and atomically syncs NPC `runtime.currentHp` /
  `runtime.conditions` inside the same `BEGIN IMMEDIATE` transaction.

## Event

GM or player submits `POST /api/v1/sessions/:sessionId/runtime/commands` with
`kind: 'combat'`, `kind: 'damage'`, or `kind: 'condition'`; subscribed
GM/player/spectator clients receive role-projected snapshots and SSE/realtime
events.

## Hop chain

1. Producer: Authenticated session member submits `combat`/`damage`/`condition` with `expectedRevision` and `idempotencyKey`.
2. Transport: `server/src/api/session-routes.ts` forwards full `Actor` (`linkedSoloActorIds`) and maps `NPC_NOT_FOUND` / `CHARACTER_NOT_FOUND` / `UNSUPPORTED_RULESET` to HTTP `422`.
3. Service: `session-runtime-store.ts` enforces `session_members` + `resolveSessionProjectRole` (denying spectators completely, allowing non-GM only `spendAction`), blocks `completed` sessions, checks `command_idempotency` before RNG, and invokes `resolveCombatCommand` inside `BEGIN IMMEDIATE`.
4. Persistence: `session_runtime`, `session_events`, `command_idempotency`, PC `hpByCharacter`/`conditionsByCharacter`, and `npc_creature_instances.runtime` commit atomically.
5. Consumer: `projectRuntimeSnapshotForRole` runs `projectCombatDataForRole` before `projectSessionSnapshot` and again after `projectRollDataForRole` (idempotent on `hpStage`); `CombatEncounterGmPanel`, `PlaytableGmCarousel`, `player-panel.ts`, and `combat-encounter.ts` handle `hpRedacted: true` and `currentTurnIndex: -1` safely.

## Simulations

### N-actors
GM, Player 1, Player 2, Spectator, orphan/inactive project member, and demoted
writer (`can_write=0`): only GM may `start`, `end`, `nextTurn`, `damage`,
`condition`; players may `spendAction` only on their own conscious PC (`reaction`
allowed off-turn); spectators and inactive members receive `403 FORBIDDEN`;
demoted writers drop to `'player'`. Hidden enemies are completely omitted from
player & spectator snapshots, SSE frames, `Last-Event-ID` catch-up, and
realtime fan-out (including visible-only `participantCount` and `currentTurnIndex`).

### Invalid/missing
Forged `initiative`/`hpCurrent`/`hpMax`/`round`/`currentTurnIndex`/`actions`/`status`
ignored; cross-project and cross-session `npc_creature_instances` return uniform
`NPC_NOT_FOUND`; PC added as `kind: 'npc'` returns `FORBIDDEN`; hidden-NPC
`spendAction` returns uniform `INVALID_OPERATION`; blind `combat` merge and
`gameplay`/`scene` combat overwrites blocked; out-of-range damage amounts,
24-condition overflow, duplicate/active `start`, inactive non-`start`, and
completed-session commands return `INVALID_OPERATION`.

### Two consumers / crash
Two parallel SSE streams (Player + Spectator) plus GM receive consistent
role-projected frames; double projection on `GET /runtime` preserves `hpStage`
(`'Unverletzt'` never flips to `'Kampfunfähig'`); idempotent replay of
`combat:start` never advances RNG; `npc_creature_instances` sync executes in
the same SQLite transaction.

## Flags

- Acceptance tier: host-http-and-sse
- Deferred integration: `GmActionPalette` `start-encounter` participant picker & full Combat UI (`#1362` / `MP-U03`), full in-game sheet (`#1363` / `MP-U04`), 2D board (`#1364` / `MP-U05`), and full Phase 1 Playwright E2E (`#1365` / `MP-Q01`).
