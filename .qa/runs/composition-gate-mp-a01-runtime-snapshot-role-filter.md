# Composition Gate — mp-a01-runtime-snapshot-role-filter (#1352)

- HEAD_SHA: 8f45444a68f34686505d3640f7ef6b20bd5a736e
- BASE_SHA: 11eaecd91e514288ed53777c1097b1c6b4d8e356
- HOP_DIGEST: 5df9a5b7f762f56f8576a7b468be934cef2434894eaedba981a6e57d36ce9b89
- Date: 2026-12-20
- Verdict: CLEAR
- Acceptance tier: feature-integration
- Deferred integration: MP-A02 realtime transport out of scope; projection rulebook in `server/src/projections/index.ts` unchanged

## Event

`GET /api/v1/sessions/:sessionId/runtime`, `POST /api/v1/sessions/:sessionId/runtime/commands`,
and `POST /api/v1/sessions/:sessionId/runtime/presence` project every returned runtime snapshot
through `projectSessionSnapshot` (`server/src/projections/index.ts`) using the actor's
authoritative project membership role resolved via `PolicyService` (`gm` / `player` / `spectator`).

## Hop chain

1. **HTTP Route (`server/src/api/session-routes.ts`):** Resolves authenticated `Actor` from cookie/solo session (never role from query/header/body).
2. **Infra Port (`server/src/modules/session/session-infra-ports.ts`):** Executes `getSessionRuntimeSnapshot` / `applySessionRuntimeCommand` / `setSessionPlayerPresence` and resolves `ProjectionRole` via `PermissionsPorts` (`PolicyService`).
3. **Policy Service (`server/src/modules/permissions/internal/policy-service.ts`):** Evaluates `session.gm` + `resolveProjectRole` against `projects` and active `project_members`; fails closed to `spectator`.
4. **Projection (`server/src/projections/index.ts`):** `projectSessionSnapshot` strips `gmOnly`, `gm_only`, `secret`, `gmNotes`, `hiddenFromPlayers`, and GM-only containers recursively for `player` and `spectator`; GM response stays unchanged.
5. **Defense-in-depth (`server/src/api/session-routes.ts`):** Re-projects runtime responses against `deps.permissions` before HTTP JSON serialization.

Cardinality: 1 snapshot projection per HTTP request; no cross-session fan-out or extra mutations.

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM sees full `gameplay.shared` including secrets; Player and Spectator never receive `gmOnly`/`gm_only`/`gmNotes`/`hiddenFromPlayers`/`secret` on GET or POST commands, even with spoofed `?role=gm` / `X-Role: gm` / body `role: 'gm'`. | Role derived solely from `PolicyService` (`projects` + active `project_members`), projected via `projectSessionSnapshot`. | pass |
| Invalid/missing | Unauthenticated or non-member denied (401/403); missing/unrecognized role fails closed to `spectator`. | `resolveProjectionRole` returns `spectator` when role is unknown; `session_members` gate rejects non-members before snapshot read. | pass |
| Two consumers / crash | Idempotent command replay returns `projectId` from `session_runtime` so replayed snapshots are still projected per caller role; negative canary verifies `filterEnabled: false` leaks `secretMarker()` while `filterEnabled: true` strips it. | `ApplyCommandSuccess.projectId` populated on both fresh commit and idempotent replay; fallback to `queries.getSnapshot`. | pass |

## Flags

| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| replay-project-id | note | session-runtime-store → session-infra-ports | Idempotent replay previously returned only `snapshot` without `projectId` | done: return `projectId` on both commit and replay in `ApplyCommandSuccess` with `queries.getSnapshot` fallback |

## Skip reason

n/a

## Notes

- Verified by `scripts/mp-a01-runtime-snapshot-role-filter.self-test.mjs` (wired into `server/package.json` `self-test` and `scripts/test-gate.mjs`).
