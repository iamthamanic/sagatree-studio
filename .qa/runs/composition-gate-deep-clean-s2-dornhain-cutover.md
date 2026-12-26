# Composition Gate — deep-clean-s2-dornhain-cutover

- Feature slug: `deep-clean-s2-dornhain-cutover`
- HEAD_SHA: a9a968cd4600710a8b253b40ccc443658b9b3f4b
- BASE_SHA: f5161a7708bc2f6886ee58027ffeac77da6112de
- HOP_DIGEST: e2d3262748d119a06304ae5dac13b3de7c53e5cae860c4592283dcb7d7695f0c
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: `scripts/auenwelt-provision.self-test.mjs`, `scripts/atl4-q01-worldbuilding-gate.self-test.mjs`, `scripts/fe-host-07-product-auth.self-test.mjs`, `npm run check:stack-migration-prep`, `npm run typecheck`, `node scripts/architecture-boundary-check.mjs`, `npm run test-gate`
- Deferred integration: none — Terra Cona bootstrap, legacy basemap URL in-place migration, and DB nav marker verified locally; Browser E2E + Atlas isolated product journey running in CI.

## Event

Slice 2 removes legacy Dornhain default-world seeders and superseded Dornhain tests, renames active `public/auenwelt/` and `server/src/application/auenwelt-provision/` directories to `terra-cona` equivalents, migrates persisted `/auenwelt/` basemap and tile URLs in place without overwriting user canvas edits, and exposes `data-atlas-nav-source="db"` on the DB-backed Terra Cona hierarchy drawer.

## Hop chain

1. **Producer:** `create-host.ts` boots without Dornhain seeding; `project-infra/index.ts` falls back to `provisionAuenwelt(actor, { dryRun: false })` on `P0002` inside `ensureNativeStarterProject`.
2. **Authorize:** Actor check (`42501`) and `linkedSoloActorIds` reuse remain unchanged in `provision_auenwelt_test_saga/index.ts`.
3. **Persist:** Existing Terra Cona `world_atlas_maps` rows with legacy `/auenwelt/` `basemapPublicUrl` or `basemapTileLayer` URLs are migrated in place to `/terra-cona/` via `rewriteLegacyAuenweltBasemapUrls()`, preserving `unifiedCanvas` and user edits.
4. **Consumer:** `WorldAtlasWorkbench.tsx` normalizes legacy `/auenwelt/` URLs on read; `AtlasThreeLayersDrawer.tsx` wraps `TerraConaHierarchyTree` with `data-atlas-nav-source={externalNav ? 'db' : undefined}`; `scripts/generate-terra-cona-thumbnails.mjs` writes to `public/terra-cona/terra-cona-thumbs`.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | Owner and remote player each receive isolated Terra Cona world/maps/places | Crosswalk owner-scoping + `provisionAuenwelt` per actor | **PASS** (`auenwelt-provision.self-test`, `fe-host-07`, `atl4-q01`) |
| Invalid/missing | Unauth/outsider/player denied; unrevealed maps hidden and secrets redacted | `401/403/404` + theme-only dungeon redaction verified on Terra Cona/Dornell/Gastraum | **PASS** (`atl4-q01-worldbuilding-gate.self-test`) |
| Two consumers / crash | Re-provisioning with legacy `/auenwelt/` basemap & tile URLs preserves user `unifiedCanvas` edits | `rewriteLegacyAuenweltBasemapUrls()` updates URLs only, keeping `user.edit.preserved` | **PASS** (`auenwelt-provision.self-test`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| (none) | — | — | — | Open deferred tech-debt tracked in PR #1447 body (All-Severity table) |
