# Composition Gate — mp-u01-playtable-shell (#1360 / MP-U01)

- HEAD_SHA: e9808936bd4a05f1d3530f8b56c16b191f8bd93e
- BASE_SHA: 2c1255f440c743b914605fab50363eb00456c346
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Returns sanitized active public `players` (`id`, `sessionId`, `userId`,
  `characterId`, `isOnline`, `joinedAt: null`) from `GET /api/v1/sessions/:sessionId`
  while keeping strict `project_members` active GM/player authorization, stripping
  GM-only fields (`joinCode`, `notes`, `worldState`) for non-GMs at the store layer,
  and forwarding the full `Actor` (`linkedSoloActorIds`). Updates
  `usePlaytableMembership` to guard synchronously against stale keys and auth
  hydration, exposes retry/error UI, keeps `PlayerLiveScreen` /
  `GamemasterLiveScreen` / `ViewerLiveScreen` fail-closed with CE-01 stage
  permanence and AU-compliant 44px touch targets, and includes a surgical
  `better-auth` `1.7.12` -> `1.7.31` patch bump resolving `GHSA-q747-mqgr-4gh7`
  plus a `try/finally` server-close leak fix in
  `scripts/atl2-r01-renderer-decision.self-test.mjs`.

## Event

Playtable shell load & session membership resolution: client (`usePlaytableMembership`) →
`GET /api/v1/sessions/:sessionId` (`session-routes.ts`) → `sessionInfra.getPlaySession(actor, sessionId)` →
`SessionLifecycleStore.getPlaySession` (SQLite `play_sessions` + `project_members` + `session_players`) →
`publicSessionDto` → fail-closed role decision (`resolvePlaytableShellAccess`).

## Hop chain

1. Producer: Authenticated user opens `/sagas/:saga/sessions/:session/live/{gamemaster|player|viewer}`
2. Transport: `server/src/api/session-routes.ts` forwards full `Actor` (preserving `linkedSoloActorIds`) to `sessionInfra.getPlaySession`
3. Service: `SessionLifecycleStore.getPlaySession` enforces active `project_members` GM/player membership and strips `joinCode`/`notes`/`worldState` for non-GMs
4. Persistence: Active `session_players` rows (`left_at IS NULL`) projected to public player metadata (`id`, `sessionId`, `userId`, `characterId`, `isOnline`, `joinedAt: null`)
5. Consumer: `publicSessionDto` serializes sanitized `players`; `usePlaytableMembership` holds fail-closed loading across auth hydration and key switches, and live screens gate controls strictly on resolved membership

## Simulations

### N-actors
GM, active project player, linked-solo migrated owner, observer, and removed player
(`left_at IS NOT NULL` or deleted `project_members` row): observers/removed players
are denied (`42501` / HTTP `403`); non-GM active players receive public `players`
without `joinCode`, `notes`, or `worldState`; `usePlaytableMembership` rejects URL
privilege escalation on `/live/gamemaster` and `/live/player`.

### Invalid/missing
Missing auth or pending `authLoading` holds fail-closed loading without flashing
mismatch banners or exposing writable docks; fetch errors surface `role="alert"`
with an explicit `Erneut versuchen` retry button bypassing in-flight dedupe;
`better-auth` `1.7.31` verified via `mig-014`, `mig-015`, `mig-020`, and `npm audit --audit-level=high` (`high=0, critical=0`).

### Two consumers / crash
`PlayerLiveScreen`, `GamemasterLiveScreen`, and `ViewerLiveScreen` share the same
`resolvePlaytableShellAccess` and `GET /api/v1/sessions/:sessionId` contract;
`e2e/golden-mobile-journeys.spec.ts` passes `21/21` across `chromium`,
`mobile-chrome`, and `tablet-chrome`.

## Flags

- Acceptance tier: feature-e2e
- Deferred integration: live WebRTC media-plane connect, server-authoritative rolls (`#1358`/`#1361`), combat (`#1359`/`#1362`), full in-game sheet (`#1363`), and 2D board (`#1364`).
