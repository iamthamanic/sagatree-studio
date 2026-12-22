# Terra Cona content pack (Phase C) — acceptance

Tracking issue: #1342. Depends on #1341 (Lorekeeper) on `main`.

## Goal

Owner-scoped Terra Cona provision seeds wiki/lore, characters, NPCs, and creatures with Terra-Cona-native IDs (not Dornhain copies as end state).

## Acceptance

- [x] Fixtures: `.qa/fixtures/auenwelt-v1/lore/`, `characters/`, `npc-creatures/`
- [x] `provision_auenwelt_test_saga` seeds Lorekeeper + catalogs + placement
- [x] Crosswalk / `AUENWELT_DATA_VERSION` bump (`1.1.0`); second provision idempotent; `1.0.0` crosswalk is copied forward
- [x] Library-ready catalogs: 4 native PCs; NPCs & Kreaturen with parseable payloads and `world:` definition IDs
- [x] Placement: Velra Oss → Gastraum, Tarn Quill / Sira Bell / Kade Marr / Glasflosse → Vlonvhel, Laternenmotte → Herberge; Salzweg-Figuren ehrlich `unlocated`
- [x] Dornhain `ensure-dornhain-default` unchanged
- [x] Self-test covers seed counts, native IDs, user-edit preservation, owner isolation, Dornhain integrity
- [x] Docker host image copies `.qa/fixtures/auenwelt-v1/` recursively (`deployment/Dockerfile.host`)

## Evidence

- `node --experimental-strip-types scripts/auenwelt-provision.self-test.mjs`
- Native IDs: `tc-ch-*`, `tc-npc-*`, `tc-cr-*`, `tc-lore-*`
- Wiki titles include Terra Cona, Vlonvhel, Herberge zum Glockensteg

## Parallelism

Atlas ATL2-H04 / ATL3-R01B do **not** block this work (#1344).
Dornhain demotion is later (#1343).
