# Composition Gate — mp-r05-session-ruleset (#1357 / MP-R05)

- HEAD_SHA: 52f344d3a98ad052b97bdeaa16a7a0d11cbd3aa7
- BASE_SHA: db6d4401840e883955ed2a7a6bc6b83e695522ed
- Date: 2026-12-22
- Verdict: CLEAR
- Note: Binds play sessions to a ruleset (`play_sessions.ruleset_key`, migration
  `0040_session_ruleset_binding.sql` adding the `ruleset_key` column + index and
  seeding official `sagatree-core` / `dnd-5.5e` rulesets). Enforces ruleset
  visibility/ownership on session creation (both `/api/v1/sessions` and
  `/api/v1/projects/:projectId/sessions`), normalizes `characterId` on join,
  validates `sheet_json` via Zod, and rejects mismatched characters with HTTP 422
  `RULESET_MISMATCH`. Proven by `scripts/mp-r05-session-ruleset-binding.self-test.mjs`.

## Event

Session creation / join: client → session/project routes → session module stores →
host SQLite `play_sessions` / `rulesets` → lobby/join response.

## Hop chain

1. Producer: GM creates play/project session with ruleset key (default `sagatree-core`)
2. Transport: `server/src/api/session-routes.ts` and `server/src/api/project-routes.ts` validate and forward `rulesetKey` / `ruleset_key`
3. Service: session lifecycle / invite / access stores enforce ruleset visibility and character compatibility via `session-ruleset.ts`
4. Persistence: `play_sessions.ruleset_key` column + index `play_sessions_ruleset_key_idx` (migration 0040), joined against `rulesets`
5. Consumer: lobby API exposes key + display name; join normalizes `characterId` and checks character ownership + ruleset → 422 on mismatch

## Simulations

### N-actors
GM, second owner (`user-b`), matching player and mismatching player are separate
fixtures in the self-test; private rulesets of `user-b` are rejected fail-closed
as `UNKNOWN_RULESET` for non-owners, and only mismatching players are rejected
with `RULESET_MISMATCH`.

### Invalid/missing
Unknown/private-other-owner ruleset key → 422 `UNKNOWN_RULESET`; empty key → 422
`INVALID_RULESET_KEY`; missing key → defaults to `sagatree-core`; whitespace-padded
mismatched `characterId` → 422 `RULESET_MISMATCH`; nonexistent `characterId` on
invite join → `FORBIDDEN`; legacy sessions are backfilled by migration 0040.

### Two consumers / crash
Lobby listing and join path read the same persisted `ruleset_key`; no in-memory state
diverges across restarts.

## Flags

- Acceptance tier: feature-e2e
- Deferred integration: ruleset selection UI in client (follow-up issues of #1351)
