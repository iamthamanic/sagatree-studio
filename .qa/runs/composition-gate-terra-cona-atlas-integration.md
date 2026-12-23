# Composition Gate — terra-cona-atlas-integration

- Feature slug: `terra-cona-atlas-integration`
- HEAD_SHA: 9365c4d8f6e266deff4555345490db27d4cd7bbc
- BASE_SHA: a8d2282afb50bf19b7ed0125e42752859544080d
- HOP_DIGEST: 8c8ec32990548625477185b6cbfab7caa15f9344feaddeb1aea2e7b9cdbc2961
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/terra-cona-canonical-world.self-test.mjs`, `scripts/terra-cona-cartography-lod.self-test.mjs`, `scripts/auenwelt-provision.self-test.mjs`, `scripts/atlas-three-workstation.self-test.mjs`, `scripts/mig-014-better-auth-host.self-test.mjs`, `e2e/atlas-world-zoom-journey.spec.ts`, `npm run test-gate`, `npm run composition-gate`
- Deferred integration: none — live Atlas world overview and capital zooms (Uson, Dornell, Biton Axa, Shima Bay) were verified on the product workstation; ADR-ST-11 R02–R05 remain GO-gated and unused. Dornhain zoom-journey E2E re-passed after Terra Cona Meshopt loading was deferred until a Terra Cona map is actually shown. Merged `origin/main` (`a8d2282afb`, incl. `better-auth@1.7.31` and matching GATE-02/GATE-03 evidence) cleanly with zero conflicts in Atlas product code.

## Event

An authenticated owner opens the Terra Cona world atlas. Host provision refreshes the owner-scoped canvas to revision 12 with the unlabeled v8 basemap. Atlas draws 23 realm/capital pins and 15 geography labels, then on close zoom instantiates the capital metropolis from Meshopt `lod1-glb` / `game-glb` assets. Cookie-only Better Auth 1.7.31 still resolves the same actor for host reads.

## Hop chain

1. **Producer:** `provision_auenwelt_test_saga` writes owner-scoped Terra Cona world/maps with `AUENWELT_CANVAS_REVISION = 12` and `basemapPublicUrl` `/auenwelt/terra-cona-world-map-v8-unlabeled.jpg`.
2. **Authorize:** Missing actor fails closed (`42501`). Stranger provision creates a separate catalog and cannot read the first owner's wiki/characters.
3. **Domain:** `terra-cona-canonical-world.ts` is the SoT for 23 realms, 23 capitals, 15 geography features, and 54 modular assets. `terra-cona-metropolis.ts` builds deterministic asymmetric city blueprints and zoom LOD (`hidden` / `lod1-glb` / `game-glb`).
4. **Infrastructure:** `atlas-three-terra-cona.ts` loads the v8 plane texture and Meshopt GLBs into `InstancedMesh` groups, and only after a Terra Cona map enables that layer. Dornhain atlas mounts skip Meshopt/GLTF setup. Domain stays free of React/Host/HTTP.
5. **Consumer:** `WorldAtlasWorkbench` / `AtlasThreeWorkstation` / `TerraConaInspectorPanel` render the map, pins, city LOD, and realm metadata. Dornhain golden ensure stays explicit.
6. **Auth hop:** Product and host pin `better-auth@1.7.31` (inherited from `origin/main`). Cookie profile remains HttpOnly / no JWT mint; `mig-014` still restores the same actor on login, whoami, and session-ws.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | Each owner gets one Terra Cona catalog; stranger cannot read owner rows | Owner-scoped IDs; stranger provision creates a separate catalog | **PASS** (`auenwelt-provision.self-test`) |
| Invalid/missing | Missing actor denied; unknown labels do not invent realm metadata; far zoom hides city meshes | `42501`; inspector returns empty without a matching realm/geography; LOD `hidden` above world span | **PASS** (`auenwelt-provision.self-test`, `terra-cona-canonical-world.self-test`) |
| Two consumers / crash | Repeat provision keeps the same Terra Cona IDs; atlas workstation scatter stays deterministic; Dornhain document-edit remount still reports `document-edit`; cookie whoami and session-ws share the actor after the auth bump | Crosswalk reuse + workstation self-test + zoom-journey E2E + mig-014 cookie profile | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Auth advisory | High | auth | Fixed | `better-auth` 1.7.12 → 1.7.31 (via `origin/main` merge) for GHSA-q747-mqgr-4gh7; phone-number plugin unused |
| Hono moderate advisories | Low | host HTTP | Open | `@hono/node-server` / `hono` moderate findings remain below the CI high+ audit gate |
| GO-gate | Low | renderer | Respected | Custom WebGL / Three workstation path unchanged; no ADR-ST-11 R02–R05 cutover |
