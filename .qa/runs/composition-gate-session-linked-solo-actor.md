# Composition Gate — session-linked-solo-actor

- HEAD_SHA: f5e9a3c338e6e5f2964a48f838d3b3788b579334
- BASE_SHA: 96c7d3ff42c01bd38fb32aef296cfb48c3e77fde
- HOP_DIGEST: 863f4ff5645e9437fd771ce7f4bc8f2aa89a1366a2c8a1cd10c0821af3b5ac8a
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: product-host-verified (mig-311, mp-a01, mp-u01, tool-02, test-gate; live localhost:3006 check pending post-push refresh)
- Deferred integration: session-runtime-store single-string membership lookup (`queries.getSnapshot`, `resolveMembership`, `listEventsSince`) tracked as pre-existing follow-up

## Event
A migrated Better Auth account (`remote-account` with server-loaded `linkedSoloActorIds`) creates, lists, joins, updates status, leaves, manages invites, checks lobby readiness, and reads recaps for play sessions owned by its linked solo actor ID; meanwhile, `useSessions` propagates errors instead of swallowing them as `null`.

## Hop chain
`SessionJoin` → `useSessions.createSession` / `joinSession` (re-throws on failure for `toast.error`) → `sessionService` → `POST /api/v1/sessions` (and related session routes in `server/src/api/session-routes.ts` + `session-routes-runtime-handlers.ts`) → `resolveSessionActor` (loads `linkedSoloActorIds` server-side from Identity SQLite) → `createSessionInfraPorts` (`resolveActor(actorOrId)`) → `session.lifecycle` / `session.access` / `session.recap` (`actorIds(actor)` expands `linkedSoloActorIds` only for `remote-account`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Linked solo owner (`remote-account` + `linkedSoloActorIds`) succeeds; unrelated `stranger` (`linkedSoloActorIds: []`) receives `42501` and sees no foreign sessions. | `mig-311-session-adapter.self-test.mjs` proves positive lifecycle/invite/recap for `authLinkedOwner`, negative `42501` for `strangerRemote` (including revoking an active token), and negative `42501` for bare `authLinkedOwner.actorId` string. | pass |
| Invalid/missing | Invalid status codes return `22023`; empty/unauthenticated actors fail closed (`42501`); frontend displays real API error toast instead of silent no-op. | Server keeps status/payload validation unchanged; `useSessions` re-throws to `SessionJoin`'s existing `try/catch` → `toast.error`. | pass |
| Two consumers / crash | Existing string callers in legacy tests/adapters stay compatible; no schema, RPC, or persistence-contract changes. | `resolveActor(actorOrId: Actor | string)` preserves string compatibility; rate-limit keys, `gmUserId` DTO, and `lobbyReady.publish` keep string `actorId`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| identity: `linkedSoloActorIds` dropped at infra bridge | resolved | `session-routes.ts` → `session-infra-ports.ts` | Prior fixes updated `deletePlaySession`, `saveSessionRecapSummary`, and `setSessionLookProfile`, leaving 9 other bridge methods passing bare `actorId` strings. | done: centralized `resolveActor(actorOrId)` across all methods in `session-infra-ports.ts` and passed `actorResult.actor` at all 11 route call sites. |
| follow-up: runtime store single-string membership | medium (pre-existing, out of scope) | `session/index.ts` → `session-runtime-store.ts` | `queries.getSnapshot`, `resolveMembership`, and `listEventsSince` compare a single `actor_user_id` string. | documented for dedicated follow-up PR; not expanded here to keep fix minimal. |

## Skip reason
n/a

## Notes
- Pre-push adversarial review completed (0 Critical, 0 High; Medium #1 pre-existing runtime store membership & #2 HTTP route wiring test noted; Low #1 inline DRY & #4 test ordering/bare-string check fixed).
- Does not touch character, atlas, ai-assistant, or lorekeeper paths.
