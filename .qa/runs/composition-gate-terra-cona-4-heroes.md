# Composition Gate — terra-cona-4-heroes

- HEAD_SHA: 49897904ae9acacce22bf9077984639485e0877a
- BASE_SHA: a215035823a9c9386f6f5e90b6acc02ac993dfbc
- HOP_DIGEST: 1de096d29935e5c8120acb541cf41a9b32699fa86c9e1b63beba7ee955fcf8ba
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + visual screenshot QA)
- Deferred integration: Custom 3D hair-card styles, Brenna arm/neck rune tattoos, Selino topknot, and fresh rendered WebP portraits (Slice 3 `feat/cc-09a-terra-cona-4-hero-hair-tattoos-species-looks`); 4 removable starter outfits (Slice 4 `feat/cc-09b-terra-cona-4-starter-outfits-wearables`).

## Event
Ersetzt alle 11 veralteten Standard-/Pregen-Charaktere (`Mira Kell`, `Oren Vask`, `Selin Drae`, `Nima Holt`, `Kael Softstep`, `Seris Vale`, `Orrin Ashveil`, `Brenna Sturmfaust`, `Kael Schattenpfad`, `Liora Mondschein`, `Oskar Federkiel`) durch die **4 kanonischen Terra-Cona-Stufe-1-Helden** (`Mira Kelisan`, `Oren Vandark`, `Brenna Steelsong`, `Selino Drae`) — alle auf Basis-Unterwäsche-Körper (`traits.clothing: 'none'`, `traits.accessory: 'none'`) mit separaten Starter-Items in Inventory v2 (`inventory_json` + `inventory_schema_version = 2` + `sheet_json.inventory_v2`) und `v0.1-playtest` Stufe-1-Fähigkeiten (`m-pulse`, `p-burstmove`, `x-scan`, `b-guard`).

## Hop chain
`.qa/fixtures/auenwelt-v1/{characters/pack.json,role-placement.json,lore/pack.json}` + `server/src/migration/cutover/dornhain-catalog.ts` (preserving stable `dh-ch-*` IDs) → `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/{canonical-hero-sheets,obsolete-pregen-cleanup,reference-character-avatars,legacy-fixture-ownership,provision-content-sync,index}.ts` (owner-scoped 4-hero upsert, guarded non-destructive soft-delete, crosswalk retention for live preserved PCs, duplicate unguarded `dh-ch-*` delete removed, non-clobbering backfill) → `src/domains/character/use-cases/{dornhain-pregen-sheets,ensemble-character-identity,sagatree-native-pregen-portraits}.ts` + `src/domains/session/contracts/{prepared-adventure-fixture,golden-adventure-dornhain}.ts` → `src/app/library/LibraryEntityCards.tsx` (`zollgesandter` EN map) + `src/app/project/SagaWorkspaceCatalogSection.tsx` (`pregen.*` alias lookup).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Exact 4 canonical Level-1 heroes seeded per owner with full FE↔Host parity (`attributes`, `skills`, `sagatreeProfile`, `trainedSkills` multiplicity, `starterItems`, `fantasy-basic` IDs, `v0.1-playtest` abilities, base underwear, separate Inventory v2) and zero cross-owner leakage. | `scripts/terra-cona-4-heroes.self-test.mjs` + `scripts/auenwelt-provision.self-test.mjs` + `e2e/terra-cona-4-heroes.spec.ts` (Library shows exact 4 cards). | pass |
| Invalid/missing | Unmodified obsolete fixture rows soft-deleted; user-created, user-renamed, user-edited (`description`, `notes`, `portrait_storage_path`, non-empty `inventory_json`, embedded `inventory_v2`, higher `level`) rows preserved **with** crosswalk rows intact; non-clobbering backfill across `sagatreeProfile`/`sagaTreeProfile`/`sagatree_profile` aliases; prototype-key safety on portrait ID & name resolvers. | `obsolete-pregen-cleanup.ts`, `index.ts` backfill guards, `scripts/auenwelt-provision.self-test.mjs`, `scripts/terra-cona-4-heroes.self-test.mjs`, `scripts/cc-07-golden-ref-mira-oren.self-test.mjs`. | pass |
| Two consumers / crash | Host `characters` HTTP + FE `character-service.ts` hydration (`normalizeSagaTreeProfile`, `Inventory v2` 5/20), Library DE/EN card labels, `pregen.*` ↔ `tc-ch-*` saga binding labels, `mig-700` cutover drill, `cc-07` golden-ref E2E, `13/13` server self-tests. | `e2e/terra-cona-4-heroes.spec.ts` (`20.1s`), `e2e/cc-07-golden-ref-mira-oren.spec.ts` (`1.2m`), `mig-700-dornhain-cutover-drill.self-test.mjs`, `npm --prefix server run self-test` (`13/13`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| cleanup: unconditional crosswalk wipe | high | `obsolete-pregen-cleanup.ts` | Standalone `DELETE` loop ignored whether a row was preserved. | done: Delete crosswalk rows ONLY for soft-deleted or already absent/deleted `runtime_id`s. |
| cleanup: duplicate unguarded `dh-ch-*` delete | high | `provision-content-sync.ts` | Pre-existing rename block bypassed `obsolete-pregen-cleanup.ts` guards. | done: Removed duplicate character soft-delete block from `provision-content-sync.ts`. |
| backfill: overwrite / split-brain risk | high | `provision_auenwelt_test_saga/index.ts` | Missed `sagaTreeProfile`/`sagatree_profile` aliases and non-empty v1 `inventory_json`. | done: Preserve existing fields/aliases; only seed `inventory_json` when empty and keep `sheet_json.inventory_v2` in sync. |
| saga-binding: `pregen.*` alias lookup miss | high | `sagatree-native-pregen-portraits.ts` → `SagaWorkspaceCatalogSection.tsx` | `PREGEN_ID_BY_DISPLAY_NAME` switched return value from `pregen.*` to `tc-ch-*`. | done: Added `sagatreeNativePregenAliasIdsByName()` indexing both `tc-ch-*` and `pregen.*`. |
| i18n: unmapped `zollgesandter` | medium | `LibraryEntityCards.tsx` | New German class label lacked `CLASS_I18N_KEY_MAP` entry. | done: Mapped `'zollgesandter'` → `'editors.character.archetypeName.diplomat'`. |
| parity: `trainedSkills` multiplicity | medium | `canonical-hero-sheets.ts` | Used `Object.keys` instead of repeating entries per point like `backgroundSkillPointsToTrainedSkills`. | done: Sorted and repeated per point; asserted full deep parity in `terra-cona-4-heroes.self-test.mjs`. |
| fixture: level mismatch | high | `prepared-adventure-fixture.ts` | `FIXTURE_PREGENS` dropped to `level: 1` while top-level fixture stayed `2`. | done: Aligned `PREPARED_ADVENTURE_FIXTURE.level` to `1`. |
