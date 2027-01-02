# Saga Roles & Host ≠ GM Ownership (`GRP-01` / `#1606`)

Canonical per-saga role model separating **host device ownership** (who runs the SQLite host server) from **saga gamemaster authority** (who sees GM secrets and runs sessions).

## Role Contract

- **Canonical type (`src/domains/saga/roles.ts`, re-exported by `server/src/modules/permissions/saga-roles.ts`):**
  - `SagaRole = 'gm' | 'co_gm' | 'player' | 'spectator'`
  - `SAGA_GM_ROLES = ['gm', 'co_gm']`
  - `SAGA_INVITE_ROLES = ['player', 'spectator']`
- **No global roles:** Roles are strictly scoped per saga in `project_members.role`. A user can be `gm` in Saga A and `player` in Saga B.
- **Legacy payload normalizer:** `normalizeSagaRole(raw)` maps `gamemaster → gm`, `co-gm`/`cogm → co_gm`, and `viewer`/`observer → spectator`. Unknown values (including `none`, `admin`, empty strings) return `null` (fail-closed).
- **Direct domain import in `project/`:** `server/src/modules/project/` imports `src/domains/saga/roles.ts` directly (instead of `server/src/modules/permissions/`) to avoid a `project → permissions → project` dependency cycle.

## Host ≠ GM Separation

- **Migration `0047_identities_and_host_owner.sql`:**
  - Adds `identities` (skeleton for `GRP-02`), `host_metadata` (`singleton_id = 1`, `host_id`, `host_owner_user_id`, nullable `host_owner_identity_id`, `auth_mode`), `project_members.{identity_id, granted_by, granted_by_identity_id}`, and `session_invites.invited_role` (`CHECK (invited_role IN ('player', 'spectator'))`).
  - Normalizes legacy role values in `project_members` and backfills missing active `gm` rows from `projects.gm_user_id`.
- **Host Metadata Store (`server/src/modules/ops/internal/host-metadata-store.ts`):**
  - `ensureHostMetadata` initializes the singleton row once on startup and never overwrites `host_owner_user_id`.
  - `isHostOwnerActor(db, actorIds)` identifies the host device owner solely from SQLite.
- **Authorization (`PolicyService`, `ProjectMembershipStore`, `SagaGovernanceStore`):**
  - `#authorizeSessionGm` and `resolveProjectRole` read active `project_members.role` (`gm` / `co_gm`) exclusively; `host_owner` without active `gm`/`co_gm` membership is denied (`403`).
  - `ProjectMembershipStore.isProjectGm` falls back to `projects.gm_user_id` only for legacy test fixtures with zero active GM/Co-GM rows in `project_members` and no row for the actor.
  - Role assignment (`POST /api/v1/projects/:projectId/roles`) is limited to `host_owner` or an active primary `gm` (`co_gm` cannot escalate). Targets must be active members.
  - Demoting or leaving as the last active `gm` fails with `409 LAST_GM_REQUIRED`. Atomic handover (`demoteActorToRole`) transfers `gm` and demotes the previous `gm` in a single `BEGIN IMMEDIATE` transaction.
  - Demoting out of `gm`/`co_gm` strips stale `bundle.saga.gm` grants via `SagaGovernanceStore.syncMemberRoleDemotion`.
  - Invites (`session-invite-store.ts`, `session-access-store.ts`) accept only `player` or `spectator` (`gm`/`co_gm` rejected with `403`); client-supplied `claimedRole` is ignored.

## UI Surface & Transparency Notice

- `src/app/project/SagaRoleBadges.tsx` renders per-saga role badges (`gm` gold `Crown`, `co_gm` petrol `Crown`, `player` neutral `UserCircle`, `spectator` muted `EyeSlash`) separately from the host badge (`HardDrives`).
- `SagaListPanel.tsx` and `overview/SagaHubMetaBar.tsx` display role and host badges independently.
- `SagaCreateForm.tsx` uses Radix `<Select>` for world & GM assignment (`self` vs `other`, allowing the host owner to stay `player`).
- `SagaPermissionSettings.tsx` adds the **Host & Spielleitung** section with 2-column Host vs GM overview, per-member role `<Select>`, atomic GM handover `<AlertDialog>`, and an explicit transparency `<Alert>` noting that anyone with direct filesystem access on the host device can read the SQLite database file.
