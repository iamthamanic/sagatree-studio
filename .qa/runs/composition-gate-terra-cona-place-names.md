# Composition Gate — terra-cona-place-names

- Feature slug: `terra-cona-place-names`
- HEAD_SHA: 1805e591bbede6d9e917658ba327674e4078de83
- BASE_SHA: ebd2f1402eee994867c86fc1cb0e200bb96cecac
- HOP_DIGEST: 7b97001113114c3917d39fb73e3801d62d81c2cc28b92194b0625b02ed96fde8
- Date: 2026-12-22
- Verdict: CLEAR
- Acceptance tier: `scripts/auenwelt-provision.self-test.mjs`, `scripts/stack-migration-prep-check.mjs`, `npm run lint`, `npm run typecheck`, `npm run test-gate`, `e2e/terra-cona-product-acceptance.spec.ts`
- Deferred integration: none — local Terra Cona hardware WebGL journey passed (`Terra Cona → Dornell → Herberge (Demo) → Gastraum`).

## Event

Owner opts into Terra Cona provision. Host seeds and refreshes owner-scoped places, maps, wiki, characters, and NPC/creature placements using the new realm/capital display names. Technical IDs (`state:*`, `burg:16`, `auenwelt.v1.*`, preset `vlonvhel`) stay stable. Dornhain `ensure-dornhain-default` stays the default golden path.

## Hop chain

1. **Producer:** `POST /api/v1/projects/provision-auenwelt` → `provision_auenwelt_test_saga` reads hierarchy/meta plus `.qa/fixtures/auenwelt-v1/{lore,characters,npc-creatures}/pack.json`.
2. **Authorize:** Actor required; missing actor fails `42501`. Crosswalk rows keyed by `owner_user_id`.
3. **Persist:** SQLite worlds/places/maps/`lore_*`/`npc_creature_*` plus `auenwelt_import_crosswalk` at `AUENWELT_DATA_VERSION` `1.2.0` (copies `1.1.0` or legacy `1.0.0` rows forward). Place/map names sync; fixture-owned wiki bodies refresh unless the owner edited them.
4. **Consumer:** Lorekeeper wiki lists project articles; library parses NPC payloads; Atlas navigation uses display labels such as `Dornell`.
5. **Isolation:** A second owner receives a separate world/project; Dornhain ensure still seeds Brenna Steelsong independently.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | Two owners provision independent Terra Cona catalogs with the same display names | Owner-scoped IDs + crosswalk; stranger cannot read owner lore/characters | **PASS** |
| Invalid/missing | Missing actor denied; missing content pack fails closed | `42501` + `auenwelt-content-pack-missing` | **PASS** |
| Two consumers / crash | Second provision creates 0 duplicates, refreshes fixture display names, and keeps user wiki/character edits | Crosswalk reuse + hash-guarded lore sync | **PASS** (`auenwelt-provision.self-test`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| (none) | — | — | — | Settlement filename `vlonvhel-settlement.json` and preset key `vlonvhel` unchanged |
