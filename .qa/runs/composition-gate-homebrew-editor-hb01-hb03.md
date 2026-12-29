# Composition Gate — homebrew-editor-hb01-hb03

- Feature slug: `homebrew-editor-hb01-hb03`
- HEAD_SHA: 97171a8c2912f6c6cd79590c677123ca2711d420
- BASE_SHA: 335abc23ad10291f3716bc38e5fe82353a441690
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: `scripts/import-core-ability-catalog.mjs --check` (PASS: 150/150 mechanics, 450/450 variants, 75/75 valid paths, 5 fixed core, 0 duplicates), `scripts/hb-01-03-homebrew-editor.self-test.mjs` (PASS: domain, Geisterjäger, real SQLite + Hono HTTP security/IDOR/V1-immutability/409/429/upgrade/rollback), `scripts/mig-309-rulesets.self-test.mjs` (PASS), `scripts/mp-r01-ruleset-kernel.self-test.mjs` (PASS), `scripts/mp-r02-sagatree-core-ruleset.self-test.mjs` (PASS), `scripts/architecture-boundary-check.mjs` (PASS, loc-ratchet pinned=59), `scripts/stack-migration-edge-source-contracts.mjs` (PASS, 0 stale), `scripts/stack-migration-edge-contracts.mjs` (PASS, 0 stale), `npm run lint` (PASS, 37 files), `npm run typecheck` (PASS, 37 files), `npm run build` (PASS, 8.24s), `e2e/homebrew-editor-hb03.spec.ts` via `scripts/browser-e2e-with-host.mjs` (PASS, 7.9s; screenshots `hb03-desktop-dark.png`, `hb03-desktop-light.png`, `hb03-mobile-test.png` visually inspected via `read_file`).
- Deferred integration: `HB-04` (CharacterEditor ability learning & live playtable execution + Mondamulett live verbuchung) and `HB-05` (comparison scenarios) intentionally deferred to Slice 2 after `CC-10` and `#1479` (`Refs #1502`).

## Event

An authenticated creator opens `/library/homebrew`, creates a private Core Homebrew pack, opens `/library/homebrew/:packPublicId/edit`, copies read-only Core catalog template `s-animal` (`Tiergeist-Ruf`) into `Wolfsbiss`, saves the draft, reloads with stable entry ID and intact provenance, runs a deterministic preview roll (`Mira` level 6, `d20=9` -> `14 vs 14`), verifies world-profile magic lock (`gegenwart_no_magic` blocks before rolling), freezes an immutable `V1` snapshot, evolves draft to `V2`, and a verified saga GM approves `V1`, upgrades `V1 -> V2`, and rolls back `V2 -> V1`.

## Hop chain

1. **Rules Kernel Extension (`src/domains/rules/kernel/{types,index,sagatree-core}.ts`):** Additive `RulesetContentExtensionApi` attached to `SAGATREE_CORE_RULESET` reusing `parseDiceFormula` (zero second dice engine).
2. **Pure Homebrew Domain (`src/domains/homebrew/*`):** Manifest, canonical SHA-256 checksum, declarative validation (script/prototype/cycle/unresolved-ref rejection, Core §12.6 non-blocking balance hints), deterministic preview evaluation, Core v0.1 catalog importer (`150/150`, `450/450`, `75/75`, `5` fixed core, `0` dupes, `auto=91`, `gm_decision=59`, `unsupported=0`), and canonical `Geisterjäger` fixture (`Wolfsbiss`, `Nachtfährte`, `Mondamulett`).
3. **Host SQLite Persistence & Policy (`server/migrations/0044_homebrew_packs.sql`, `server/src/persistence/table-ownership.ts`, `server/src/modules/rulesets/{index.ts,internal/homebrew-store.ts,internal/homebrew-ports.ts}`):** Owner-scoped private packs, append-only immutable releases, optimistic concurrency (`409`), saga GM-only release decisions (`session.gm` / `player.project.read`), non-owner GM pack-probing guard.
4. **Host HTTP API (`server/src/api/{homebrew-routes,create-app}.ts`):** Mounted inside `create-app.ts` (zero edits to `route-registry.ts`), `Cache-Control: no-store`, bounded JSON (`readBoundedRequestText`, `isJsonMediaType`), per-actor 60 writes/min rate limit (`429`), strips/ignores client `role`/`ownerUserId`.
5. **Frontend Facade (`src/infrastructure/homebrew/*`):** `homebrewService` using `credentials: 'include'`. Excluded from legacy Supabase edge-infra port inventory (`LEGACY_INFRA_AREA_EXCLUDE`).
6. **Routing, i18n & Library Workbench UI (`src/app/shell/routing/{routes,library-routes,useAppLocation,index}.ts`, `src/App.tsx`, `src/app/library/{Library,LibraryEmptyState,root,homebrew/*}`, `src/lib/i18n/locales/{index,{de,en}/library,{de,en}/homebrew}.ts`):** `/library/homebrew` + `/library/homebrew/:packPublicId/edit` (resolved before `/library/:tab` fallback), modular components all ≤ 443 LOC, `Tief-Obsidian` / `Warmes Papier`, `@phosphor-icons/react`, DE/EN i18n, `@container/main` + `useAdaptiveContentBand` 3-column desktop / `Inhalt / Bearbeiten / Testen` mobile layout (`min-h-11` touch targets).

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors (Owner / Stranger / GM / Unauth) | Unauth `401`, Stranger list `[]`, IDOR GET/PATCH/DELETE/release `403`, Stranger saga list `403`, claimed `role: 'gm'` `403`, non-owner GM probing blocked | `hb-01-03-homebrew-editor.self-test.mjs` against real SQLite + Hono + PolicyService | **PASS** |
| Invalid/missing | `eval()` script rejected `400` without partial insert, cycles rejected, unresolved `item_ability_ref` rejected, `1000d6` rejected, rank 1 `2d6+2` warns `+3.5` without blocking | `hb-01-03-homebrew-editor.self-test.mjs` | **PASS** |
| Two consumers / crash | Same `src/domains/homebrew/` + `src/domains/rules/kernel/` loaded by both Node Host (`--experimental-strip-types`) and Vite bundle; draft edits after `V1` release keep `V1` immutable; stale `expectedDraftVersion` returns `409`; GM upgrades `V1 -> V2` and rolls back `V2 -> V1`; `>60` writes/min returns `429` | `hb-01-03-homebrew-editor.self-test.mjs` + `npm run build` | **PASS** |
| Geisterjäger preview parity | `Wolfsbiss` (`d20=9` -> `14 vs 14`, crit `2d6+2`, fail consumes use, `magic:0` blocked before roll); `Nachtfährte` (`+7` vs `+9`); `Mondamulett` (shared counter, unlearned blocked); Host `preview-roll` matches domain | Self-test + E2E (`hb03-desktop-dark.png`, `hb03-desktop-light.png`, `hb03-mobile-test.png`) | **PASS** |
| Cross-device UI / Locale / Theme | Desktop Dark (`Tief-Obsidian`), Desktop Light (`Warmes Papier`), Mobile `390x844` (`Inhalt / Bearbeiten / Testen`), ≥44px touch targets, zero horizontal overflow, EN locale reload (`Save`, `Run test roll`, `Test mode`) | `e2e/homebrew-editor-hb03.spec.ts` (7.9s) + visual `read_file` QA | **PASS** |

## Flags

| Finding | Severity | Area | Status | Notes |
|---|---|---|---|---|
| `listSagaReleases` fallback used `ruleset.read` without `rulesetId` (allowed authenticated non-members to list saga bindings) | High | security/server | Fixed | Replaced with `authorize('player.project.read', actor, { projectId })` and added explicit `403` regression test |
| Non-owner GM could probe arbitrary private pack IDs via `setSagaRelease` | Medium | security/server | Fixed | Non-owner GM may only decide on packs already proposed/bound to that saga |
| Mobile header (`390px`) squished pack name input next to badges | Medium | ui/mobile | Fixed | Split header into clean 2-row responsive layout; verified on `hb03-mobile-test.png` |
| `loc-ratchet` exceeded in `Library.tsx`, `routes.ts`, and `sagatree-core-catalog-v0.1.generated.ts` | Medium | architecture | Fixed | Extracted `LibraryEmptyState.tsx`, `library-routes.ts`, and formatted generated catalog 1 line per record (`254` LOC) |
| Local `python3` lacks `pglast` pip package for `stack-migration-rpc-verify-postgres.py` | Info | env | Noted | Unchanged Postgres/RPC contracts; verified in CI where `pglast` is installed |
| Write rate-limit bucket in `homebrew-routes.ts` is in-memory per host process | Low | ops | Noted | Acceptable for single-host SQLite monolith; migrate to SQLite bucket if multi-process deployment is introduced |
| Effect step list editor exposes formula/summary editing; adding/removing individual effect steps and full `item_ability_ref` picker arrive alongside `HB-04` | Info | ui | Noted | Out of Slice 1 minimal vertical loop; tracked under `#1502` |
