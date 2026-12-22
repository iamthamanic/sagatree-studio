# Terra Cona place names — acceptance

Follow-up after Phase C (`#1342` / `#1381`). Display names only.

## Goal

The 23 Terra Cona realms and 23 capitals use the binding display-name table. Technical IDs, slugs, filenames, and the settlement preset `vlonvhel` stay unchanged.

## Acceptance

- [ ] Hierarchy, map titles, journey, `demoHost.name`, and atlas state/capital labels show the new display names
- [ ] Phase C lore/character/NPC texts use Dornell / Valyr and the other renamed places
- [ ] `AUENWELT_DATA_VERSION` is `1.2.0`; re-provision updates place/map/wiki fixture names without duplicating worlds
- [ ] User wiki/character/NPC edits remain intact on a second provision, including title-only wiki changes
- [ ] A `1.1.0` upgrade refreshes unmodified fixture lore, character descriptions, NPC payloads, and persisted atlas labels
- [ ] Dornhain `ensure-dornhain-default` stays unchanged
- [ ] Self-test covers Dornell capital, Glastard/Osmokan realms, wiki title, and `1.1.0` → `1.2.0` crosswalk copy

## Evidence

- `node --experimental-strip-types scripts/auenwelt-provision.self-test.mjs`
- Journey: `Terra Cona → Dornell → Herberge (Demo) → Gastraum`

## Composition Gate

- Proof: `.qa/runs/composition-gate-terra-cona-place-names.md`
- Verdict: CLEAR
- HEAD_SHA: 6564175d53338cf446ace73a6622f711b52fa5c2
