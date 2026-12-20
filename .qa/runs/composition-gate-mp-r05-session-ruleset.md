# Composition Gate — mp-r05-session-ruleset (#1357 / MP-R05)

- HEAD_SHA: f672c899786af096483ae343467e0cda9c9c5402
- BASE_SHA: 0d7c51b9f8a12761c4600ec9594a06073258db2d
- Date: 2026-12-20
- Verdict: CLEAR
- Note: Binds play sessions to a ruleset (`play_sessions.ruleset_key`, migration
  `0040_session_ruleset_binding.sql` seeding official `sagatree-core` / `dnd-5.5e`
  rulesets). Lobby API returns key + display name; joins with a character of a
  different ruleset fail with HTTP 422 `RULESET_MISMATCH`. Proven by
  `scripts/mp-r05-session-ruleset-binding.self-test.mjs`.

## Event

Session creation / join: client → session routes → session module stores →
Postgres `play_sessions` / `rulesets` → lobby/join response.

## Hop chain

1. Producer: GM creates play/project session with ruleset key (default `sagatree-core`)
2. Transport: `server/src/api/session-routes.ts` validates and forwards ruleset key
3. Service: session lifecycle / invite / access stores resolve ruleset via `session-ruleset.ts`
4. Persistence: `play_sessions.ruleset_key` FK → `rulesets` (migration 0040)
5. Consumer: lobby API exposes key + display name; join checks character ruleset → 422 on mismatch

## Simulations

### N-actors
GM, matching player and mismatching player are separate fixtures in the self-test;
only the mismatching player is rejected.

### Invalid/missing
Unknown ruleset key → rejected; missing key → defaults to `sagatree-core`;
legacy sessions are backfilled by the migration.

### Two consumers / crash
Lobby listing and join path read the same persisted `ruleset_key`; no in-memory state
diverges across restarts.

## Flags

- Acceptance tier: feature-e2e
- Deferred integration: ruleset selection UI in client (follow-up issues of #1351)
