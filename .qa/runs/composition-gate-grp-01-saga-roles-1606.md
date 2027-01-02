# Composition Gate — grp-01-saga-roles-1606

- HEAD_SHA: 387e41066ea37572fbc8f05ec8a0bc9b20e4142e
- BASE_SHA: d5fc87ce59c07243569ee2c0167bac48e6ff51ca
- HOP_DIGEST: 1bbd3a0beaea068649c8ddada620fcd1242dd46664c6abc3751f0ac8f78955ab
- Date: 2027-01-02
- Verdict: CLEAR
- Acceptance tier: full-host-e2e
- Deferred integration: Ed25519 device identities & account-free onboarding (GRP-02 / #1607) and host-to-host saga transfer (GRP-06 / #1611).

## Event
A host owner or member creates a saga (optionally designating another user as GM while staying player), views per-saga roles (`gm`, `co_gm`, `player`, `spectator`) separately from the host-device indicator, invites players/spectators, and assigns or atomically hands over GM/Co-GM roles via `POST /api/v1/projects/:projectId/roles`.

## Hop chain
`SagaCreateForm` / `SagaPermissionSettings` / `SagaListPanel` / `SagaHubMetaBar` → `project-service.ts` / `saga-permission-service.ts` → `host-project-http.ts` / `host-library-http.ts` → `server/src/api/project-routes.ts` / `library/items-projects-routes.ts` / `session-routes.ts` → `server/src/modules/ops/internal/host-metadata-store.ts` (`host_metadata`) + `server/src/modules/permissions/internal/policy-service.ts` + `saga-governance-store.ts` + `server/src/modules/project/internal/project-membership-store.ts` + `project-provision-store.ts` + `server/src/modules/session/internal/session-invite-store.ts` + `session-access-store.ts` + `session-media-token.ts` + `server/src/modules/saga/internal/saga-projections-store.ts` → SQLite `STRICT` tables (migration `0047_identities_and_host_owner.sql`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors (Host ≠ GM) | Host owner without `gm`/`co_gm` role cannot read `gm_only` secrets or call GM endpoints (`403`); `co_gm` acts in own saga but is denied in foreign saga; same actor can be `gm` in Saga A and `player` in Saga B. | `PolicyService.#authorizeSessionGm`, `resolveProjectRole`, `ProjectMembershipStore.isProjectGm`, `SagaGovernanceStore`, and `SagaProjectionsStore` authorize strictly via active `project_members.role`. Verified in `scripts/grp-01-saga-roles-and-host-gm.self-test.mjs` and `e2e/grp-01-saga-roles.spec.ts`. | pass |
| Invalid/missing / privilege escalation | Players cannot self-promote or invite as `gm`/`co_gm`; `claimedRole` ignored; inactive members, outsiders, and spectators denied GM rights; invalid role rejected `422`. | `parseSagaInviteRole` allows only `player`/`spectator`; `assignMemberRole` requires `isHostOwner` or active primary `gm` and active target membership; `POST /api/v1/projects/:projectId/roles` validates via Zod. Verified in `scripts/grp-01-saga-roles-and-host-gm.self-test.mjs`. | pass |
| Two consumers / crash (Last-GM, demotion & legacy 0047 upgrade) | Last active `gm` cannot be demoted or leave (`409 LAST_GM_REQUIRED`); demotion strips stale `bundle.saga.gm` grants; pre-0047 DBs normalize legacy roles, upgrade non-GM/inactive `projects.gm_user_id` rows when no active GM exists, and backfill missing `gm_user_id` rows without re-promoting handed-over owners. | `assignMemberRole` and `leave` run inside `BEGIN IMMEDIATE` with last-GM checks; `syncMemberRoleDemotion` deletes stale GM bundle grants; migration `0047_identities_and_host_owner.sql` normalizes legacy strings, upgrades non-GM owner rows when no active GM exists, and skips backfill when an active GM already exists. Verified in `grp-01-saga-roles-and-host-gm.self-test.mjs`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| scope: `identities` table skeleton | Low | Persistence → Identity | `identities` table is created empty in `0047` with nullable `host_owner_identity_id` so GRP-02 adds Ed25519 keys without rebuilding tables. | deferred: GRP-02 (#1607). |
| legacy: `projects.gm_user_id` mirror | Low | Project store | Retained and synced on GM changes for backward compatibility with older fixtures. | done: PolicyService ignores `gm_user_id` for GM grants; `isProjectGm` falls back only when zero active GM/Co-GM rows exist in `project_members`. |
| legacy: `project_members` role fallback in UI | Info | Domain → UI | `normalizeSagaRole` still accepts `gamemaster`/`viewer`/`observer` on read for older payloads. | done: fail-closed normalizer; writes emit canonical `gm`/`co_gm`/`player`/`spectator`. |
| ui: Alert warning icon specificity | Low | `SagaCreateForm` / `SagaPermissionSettings` | shadcn `Alert` sets `[&>svg]:text-foreground`, overriding plain `text-[#DBA038]`. | done: updated to `!text-[#DBA038]` and matched `isHost` badge on linked Better Auth member rows. |
| security: host DB filesystem notice | Info | UI | Host operators with filesystem access can technically read SQLite directly. | done: explicit transparency `Alert` shown in both `SagaCreateForm` and `SagaPermissionSettings`. |
| ci: `terra-cona-s3-metropolises.self-test.mjs` | Info | Test harness | Pre-existing macOS CPU timing flake unrelated to GRP-01. | deferred: verified on Linux CI `Test Gate`. |

## Skip reason
n/a

## Notes
- Focused tests all green: `grp-01-saga-roles-and-host-gm.self-test.mjs`, `rpc-session-access`, `rpc-session-lifecycle`, `rpc-saga-projections`, `mig-023`, `mig-311`, `fe-host-02-session-http`, `mp-a02-runtime-sse-stream`, `session-invite-share-entry-check`, `session-lobby-preflight-check`, `session-prepare-recap-check`, `live-session-role-capability-contract-check`, `server/src/__tests__/security-guardrails.test.ts` (13/13), `architecture-boundary-check`, `comment-hygiene-diff-check` (0 warnings), `npm run typecheck`, `npm run lint`, `npm run build`, `check:stack-migration-prep` (90/57/25/13, 0 stale; 42/42 + 6/6).
- Codex round-2 fixes verified: `invited_role` threaded through HTTP invite resolve/join (`session_invites`), authoritative `selfRole`/`isProjectGm` on session detail/list & UI loaders (`co_gm`/`spectator`), migration `0047` owner upgrade when no active GM exists.
- Codex round-3 fixes verified: `syncProjectMemberSessionWriteAccess` upserts `session_members(can_write=1)` on promotion + `#ensureRuntimeSeed` seeds active `gm`/`co_gm` + `joinSessionByCode` preserves GM writer access; `resolveSessionInvite` checks `session_members` for target session; `leavePlaySession` revokes spectator `session_members` even without a `session_players` row.
- Codex round-4 fixes verified: `hydrateSessionRecapGenerateStoreFromDb` + `generateSessionRecap` authorize active `gm`/`co_gm` `project_members` (denying stale `gm_user_id` 403); `decideLobbyEnterLive` returns `viewer-live` and `SessionLobbyScreen` navigates spectators to `/live/viewer`.
- Codex round-5 fixes verified: `SagaVisualStyleSettings`, `WorldLookPreviewPanel`, `SessionLookSettings`, `DirectorControlRoomScreen`, `Library`, and `LibraryEntityModals` authorize from authoritative `selfRole`/`isProjectGm` (multi-GM & `co_gm` supported, stale `gm_user_id` ignored when role is present).
- Codex round-6 fixes verified: `ProjectMembershipStore.leave` invokes `onRoleChange(role: null)` to revoke `session_members` atomically and shifts `projects.gm_user_id` when a non-last `gm` leaves; `getPlaySession` emits `hasRuntimeMembership` and `useSessionLobby`/`usePlaytableMembership` require it for spectators; `Library.tsx` (`duplicateSagaRun`/`deleteSagaRun`) and `duplicate_saga_playthrough` authorize via `isProjectGm`.
- Codex round-7 fixes verified: `loadLinkedActorIdsForSync` + `syncProjectMemberSessionWriteAccess` reconcile bidirectional solo/remote identities on demotion/leave and `SessionRuntimeStore.memberCanWrite` enforces active `gm`/`co_gm` membership when `project_members` rows exist; `resolveSessionInvite` emits `self_role` so already-joined spectators opening a default `player` invite route to `/live/viewer`.
- Browser E2E `e2e/grp-01-saga-roles.spec.ts` PASS (14.9s); Dark/Light Desktop (`1440×900`) & Mobile (`390×844`) screenshots visually inspected.
