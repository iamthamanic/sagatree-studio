# Terra Cona content pack (Phase C) — acceptance stub

Tracking issue: #1342. Implement **after** #1341 (Lorekeeper) is on `main`.

## Goal

Owner-scoped Terra Cona provision seeds wiki/lore, characters, NPCs, and creatures with Terra-Cona-native IDs (not Dornhain copies as end state).

## Acceptance (to implement)

- [ ] Fixtures: `.qa/fixtures/auenwelt-v1/lore/`, `characters/`, `npc-creatures/`
- [ ] `provision_auenwelt_test_saga` seeds Lorekeeper + catalogs + placement
- [ ] Crosswalk / `AUENWELT_DATA_VERSION` bump; second provision idempotent
- [ ] Library shows chars / NPCs & Kreaturen for the provisioned world
- [ ] Dornhain `ensure-dornhain-default` unchanged
- [ ] Self-test covers seed counts + owner isolation

## Parallelism

Atlas ATL2-H04 / ATL3-R01B do **not** block this work (#1344).
Dornhain demotion is later (#1343).
