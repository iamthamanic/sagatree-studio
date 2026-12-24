# Composition Gate — LORE-01 (World Setting Metadata, @-Mentions, Relations/Factions F19 & Zero-Spoilers F27)

- BASE_SHA: 06bb030e109a315db8e6d4bb00b0d71957076668
- HEAD_SHA: bee3181f3cdf5466ecae09131067641939cd440b
- HOP_DIGEST: 4128e7a7b0c4010b40009117a20040013cab8808c54e3504851a7754ba6b33c5
- Acceptance tier: real-host-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
- GM edits world setting metadata (`settingGenre`, `currencyLabel`, `namingStyleTags`) in Lorekeeper or library routes, authors Lorekeeper articles with `@Name` / `@[Multi Word Name]` references, manages typed relations/factions (`ally`, `rival`, `member_of`, `located_in`, `owns`, `secret_link`, `label`, `gmOnly`), and controls fine-grained zero-spoiler visibility (`gm_only`, `selected_players`, `party`) including 1-click Reveal to Party.

## Hop chain
- UI (`LoreWorldSettingsBar`, `LoreWikiPane`, `LoreArticleRelationsCard`, `LoreRelationshipsPane`, `LorekeeperWorkspace`)
- → Frontend HTTP facades (`src/infrastructure/lorekeeper/lorekeeper-service.ts`, `src/infrastructure/world/world-profile-service.ts`, `src/infrastructure/host/host-library-http.ts`)
- → Host HTTP routes (`server/src/api/lorekeeper-routes.ts`, `server/src/api/library-routes.ts`)
- → Public module ports (`server/src/modules/lorekeeper/index.ts`, `server/src/modules/world/index.ts`, `server/src/modules/project/index.ts`)
- → SQLite persistence via migration `0043_world_setting_and_lorekeeper_upgrade.sql` and Drizzle schema `server/src/persistence/schema/world.ts`.

## Simulations
- **N-actors:** GM, Player A (granted `selected_players`), Player B (non-granted active member), and Outsider tested end-to-end in `scripts/lore-01-lorekeeper-upgrade.self-test.mjs`. `gm_only` returns 404 to both players and is omitted from list/search/mentions/backlinks; `selected_players: [playerA]` returns 200 to Player A with `visibleToUserIds: []` redacted and 404 to Player B; Outsider receives 403 on all Lorekeeper endpoints and world PATCH.
- **Invalid/missing:** Unknown `visibility` strings return `400 invalid-visibility` (no silent `gm_only` downgrade); `public_candidate` on relationships returns `400 invalid-visibility` (no SQLite CHECK 500); cross-saga relationship endpoints return `400 invalid-relationship-endpoint`; non-GM `PATCH`/`DELETE /relationships/:id`, `/reveal`, or bypassing `selected_players` via `PATCH /articles/:id` return `403 not-authorized`; non-GM owner cannot spoof `publishStatus: 'exported'`; email addresses (`mail@example.com`) and 1-char tokens are ignored by `@`-mention parser; German umlauts (`Ä`/`Ö`/`Ü`) and macOS NFD strings normalize cleanly via NFC.
- **Two consumers / crash:** `syncArticleLinks` wraps `DELETE FROM lore_links` + `INSERT INTO lore_links` inside a SQLite `SAVEPOINT` so mid-write failure rolls back cleanly without losing existing links. Concurrent `listRelationships` / `getArticle` calls evaluate `effectiveVisibility` fail-closed against `visibility` + `reveal_scope` + `gm_only` + endpoint visibility across articles/quests/notes/events/world_places. `LoreWikiPane` article fetch cancels stale responses on fast selection changes, and `LoreArticleRelationsCard` surfaces load errors with Retry.

## Flags
- No new feature flags required; existing Lorekeeper module stays gated behind project membership/GM Policy checks and world edit checks (`canEditWorld`).
- `stack-migration-prep-check`: PASS (contracts=90, RPC=57, Edge=25, Infra=13; execution-blocked=0; architecture-approved=5).
- `npm run test-gate`: PASS (exit 0).
- `node scripts/browser-e2e-with-host.mjs e2e/lore-01-lorekeeper-upgrade.spec.ts`: PASS (1 passed, 12.1s).
- Pre-push adversarial review (3 parallel read-only reviewers): 0 Critical; all confirmed High & Medium findings fixed prior to commit.
