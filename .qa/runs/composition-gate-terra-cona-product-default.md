# Composition Gate — terra-cona-product-default

- Feature slug: `terra-cona-product-default`
- HEAD_SHA: 1a1f571a59b223b3950a316d0fcfdb39b5d2a8e0
- BASE_SHA: db6d4401840e883955ed2a7a6bc6b83e695522ed
- HOP_DIGEST: 9fc63afd5c08e2ed3b861047a0491d0a4accd966e1c1255c2a6a4c6658a50563
- Date: 2026-12-22
- Verdict: CLEAR
- Acceptance tier: `scripts/auenwelt-provision.self-test.mjs`, `scripts/stack-migration-prep-check.mjs`, `npm run lint`, `npm run typecheck`, `npm run test-gate`, `e2e/terra-cona-product-acceptance.spec.ts`, `e2e/atl2-h03-golden-journey.spec.ts`
- Deferred integration: none — local Terra Cona hardware WebGL journey and Dornhain golden journey passed after Terra Cona first-run seeding.

## Event

A normal user session or host solo bootstrap provisions Terra Cona as the default world and saga. Known Dornhain player characters become playable in that saga. Dornhain world/maps stay uncreated until explicit `ensure-starter` / `ensure-dornhain-default` for CI and Golden Reset.

## Hop chain

1. **Producer:** Host start calls `provision_auenwelt_test_saga` for the solo actor. FE session restore/login links the MIG-015 solo account, then `POST /api/v1/projects/provision-auenwelt`.
2. **Authorize:** Actor required (`42501` if missing). Linked remote admins reuse `linkedSoloActorIds[0]` so the solo-owned Terra Cona catalog is not duplicated.
3. **Persist:** Owner-scoped Terra Cona world/saga/maps/places/wiki/NPCs plus 4 native PCs and 4 Dornhain PCs (`dh-ch-*` / scoped IDs matching golden ensure). Crosswalk remains `auenwelt.v1` / `1.2.0`.
4. **Consumer:** `/sagas`, `/library/sagas`, `/library/worlds`, and character library show Terra Cona labels and the eight playable characters. Dashboard resume opens the Terra Cona saga.
5. **Golden path:** `POST /api/v1/projects/ensure-starter` with `dornhain.whisper` still seeds Dornhain; existing Dornhain PC IDs are reused, not copied again.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | Each owner gets one Terra Cona catalog; linked admin sees the solo catalog once; stranger cannot read owner rows | Owner-scoped IDs + linked-solo reuse; stranger provision creates a separate 8-PC catalog | **PASS** |
| Invalid/missing | Missing actor denied; missing content pack fails closed; normal first-run does not create Dornhain | `42501` + host seed error `terra-cona-default-seed-failed`; Dornhain world count stays 0 until explicit ensure | **PASS** |
| Two consumers / crash | Repeat provision and later Dornhain ensure keep one Brenna row and the same Terra Cona IDs | Crosswalk reuse + golden PC ID match (`INSERT OR IGNORE`) | **PASS** (`auenwelt-provision.self-test`, admin library uniqueness) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| (none) | — | — | — | `ensure-dornhain-default.ts` unchanged; CI helpers still POST explicit Dornhain starter |
