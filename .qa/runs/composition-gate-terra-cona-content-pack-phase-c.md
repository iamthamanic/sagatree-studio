# Composition Gate — terra-cona-content-pack-phase-c

- Feature slug: `terra-cona-content-pack-phase-c`
- HEAD_SHA: b28b059bf46558e8a1c762d893339e1a52a37528
- BASE_SHA: b0957e6bdd61c86fa083388cab4d99e5b5684325
- Date: 2026-12-22
- Verdict: CLEAR
- Acceptance tier: `scripts/auenwelt-provision.self-test.mjs`, `scripts/stack-migration-prep-check.mjs`, `npm run lint`, `npm run typecheck`, `npm run test-gate`
- Deferred integration: Hardware WebGL Terra Cona product journey (`e2e/terra-cona-product-acceptance.spec.ts`) remains an opt-in atlas acceptance path and is not required to prove Phase C catalog seeding.

## Event

Owner opts into Terra Cona provision. Host seeds owner-scoped Lorekeeper wiki articles, native playable characters, and NPC/creature definitions plus placements for Vlonvhel / Herberge / Gastraum or honest `unlocated`. Dornhain `ensure-dornhain-default` stays the default golden path.

## Hop chain

1. **Producer:** `POST /api/v1/projects/provision-auenwelt` → `provision_auenwelt_test_saga` reads `.qa/fixtures/auenwelt-v1/{lore,characters,npc-creatures}/pack.json`.
2. **Authorize:** Actor required; missing actor fails `42501`. Crosswalk rows keyed by `owner_user_id`.
3. **Persist:** SQLite worlds/characters/`lore_*`/`npc_creature_*` plus `auenwelt_import_crosswalk` at `AUENWELT_DATA_VERSION` `1.1.0` (copies `1.0.0` rows forward).
4. **Consumer:** Lorekeeper wiki lists project articles; library parses NPC payloads (`name`/`kind`/`world:` ids); Atlas pins use instance `display_name` + `runtime.placeId`.
5. **Isolation:** A second owner receives a separate world/project; Dornhain ensure still seeds Brenna Steelsong independently.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | Two owners provision independent Terra Cona catalogs | Owner-scoped IDs + crosswalk; stranger cannot read owner lore/characters | **PASS** |
| Invalid/missing | Missing actor denied; missing content pack fails closed | `42501` + `auenwelt-content-pack-missing` | **PASS** |
| Two consumers / crash | Second provision creates 0 duplicates and keeps user wiki/character edits | Crosswalk reuse + insert-only seed writes | **PASS** (`auenwelt-provision.self-test`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| (none) | — | — | — | Dornhain ensure-dornhain-default.ts unchanged |
