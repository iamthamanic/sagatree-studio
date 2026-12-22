# Terra Cona product default — acceptance

Tracking issue: #1343. Depends on #1384 place names on `main`.

## Goal

New and normal users start with **Terra Cona** as the default world and saga. Dornhain stays the CI / Golden Reset catalog and is no longer auto-created on the normal first-run path.

## Preconditions

- Terra Cona Phase C content pack and final display names are on `main`.
- `ensure-dornhain-default` and Dornhain golden seeds still exist.

## Acceptance

- [x] Session first-run and host solo bootstrap provision Terra Cona, not Dornhain
- [x] User-visible starter / provision labels say **Terra Cona**, not Auenwelt
- [x] Normal user library is not auto-seeded with a Dornhain world or saga
- [x] Known Dornhain player characters (Brenna Steelsong, Kael Softstep, Seris Vale, Orrin Ashveil) are playable in the Terra Cona saga
- [x] World, maps, places, lore/wiki, NPCs and creatures of that saga remain Terra Cona
- [x] Repeat provision is idempotent and owner-isolated
- [x] `/api/v1/projects/ensure-starter` with `dornhain.whisper` still seeds the Dornhain golden catalog
- [x] `ensure-dornhain-default` is not deleted
- [x] Self-test covers Terra Cona default, Dornhain PC takeover, idempotency, isolation, and later Dornhain golden ensure

## Evidence

- `node --experimental-strip-types scripts/auenwelt-provision.self-test.mjs` → 8 playable PCs, Terra Cona world, no auto Dornhain
- Host bootstrap smoke → solo catalog worlds `Terra Cona` only
- Admin library after login: 1 world `Terra Cona`, 1 saga `Terra Cona — Testabenteuer`, 8 characters including Brenna/Kael/Seris/Orrin
- `npm run lint && npm run typecheck && npm run test-gate` → PASS
- `SAGATREE_TERRA_CONA_ACCEPTANCE=1 PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs e2e/terra-cona-product-acceptance.spec.ts` → 1 passed
- `e2e/atl2-h03-golden-journey.spec.ts` → 4 passed

## Composition Gate

- Proof: `.qa/runs/composition-gate-terra-cona-product-default.md`
- Verdict: CLEAR
- HEAD_SHA: 1a1f571a59b223b3950a316d0fcfdb39b5d2a8e0
