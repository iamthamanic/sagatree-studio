# Composition Gate — hardening-s2-architecture

- HEAD_SHA: 19deb282e0ee971d26025967bc337100ec850220
- BASE_SHA: 099b4b58d443c925c289a0192a214858aff0edf3
- HOP_DIGEST: f4ceb3d7a66c6ea72e362dbe68d29896762aaadd3879cccce0869e8f3499c970
- Date: 2026-12-25
- Verdict: CLEAR
- Acceptance tier: real-host-e2e
- Deferred integration: none

## Event
Slice 2 of the Post-Feature 4-Skill Hardening Sprint (#1411, related to #1328) decomposes all 6 remaining >2,000 LOC god-files into cohesive #94-compliant modules strictly under 2,000 LOC each, removes 54 MB of provably unreferenced assets and 2 obsolete docs, refreshes edge-infra/issue contracts, and preserves 100% of host HTTP routes, AuthZ/playerView guards, and `window.__sagatreeAtlas` E2E contracts.

## Hop chain
`server/src/api/library-routes.ts` (25 LOC barrel) → `server/src/api/library/{shared,characters-routes,worlds-routes,npcs-routes,looks-routes,items-projects-routes}.ts` (50/50 routes verbatim, fail-closed solo-loopback/CSRF/owner checks intact) · `src/app/character/edit/CharacterEditor.tsx` (1,905 LOC) → `{characterEditorHelpers,CharacterAttributesTab}` · `src/infrastructure/world/atlas-three/atlas-three-runtime.ts` (1,963 LOC) → 8 cohesive sibling modules (shaders, environment-rig, single-scene-builder, gizmo, lighting-sync, picking, camera-ops, runtime-stats) · `src/app/world/atlas/WorldAtlasWorkbench.tsx` (1,990 LOC) → 5 sibling modules (`worldAtlasSpatialHelpers`, `useWorldAtlasChildSceneMaps`, `useWorldAtlasTerraConaBuildings`, `useWorldAtlasPlaceNav`, `WorldAtlasWorkbenchChrome`) · `src/app/world/atlas/unified/UnifiedAtlasEditor.tsx` (1,958 LOC) → 11 sibling modules · `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` (1,960 LOC) → 19 cohesive sibling modules (including restored `listTerraConaBuildings`, `getRendererInfo()` fallback shape, `setView`/`setCameraMode` parity, and ref-based `worldIdRef`/`isPlayerViewRef`/`sagaPublicIdRef` fallback scope).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Owner-scoped library routes and `isPlayerView`/`canEdit` Atlas guards remain strictly fail-closed across module splits. | All 50/50 library HTTP routes retain original ownership/CSRF/loopback guards in `server/src/api/library/*.ts`. Atlas `eraser` tool adds explicit `!isPlayerViewRef.current` defense-in-depth; `sanitizeTerraConaHitForViewPure` strips all 7 GM/interior fields uniformly; `useWorldAtlasChildSceneMaps` avoids unstable `summaries` dep cancellations. | pass |
| Invalid/missing | Unreferenced asset/doc deletion and edge-infra source splits must not break runtime loaders, license inventory, or migration contracts. | 0 live references to deleted `human.glb`, `human-female-quality-20260921-f5-face1.vrm`, `FEATURE_COMPARISON.md`, and `src/MARKETPLACE_SETUP.md`. `docs/licensing/asset-inventory.json` regenerated cleanly (594 assets, 0 uncleared). `edge-infra-contracts`, `stack-migration-issue-contracts`, and `mig-002.json` SHA-256 verified via `npm run check:stack-migration-prep`. | pass |
| Two consumers / crash | Existing Three.js E2E bridge consumers (`window.__sagatreeAtlas`) and full-stack character/city-interior journeys must behave identically after decomposition. | Adversarial review caught and fixed dropped `listTerraConaBuildings`, `getRendererInfo()` fallback drift, and `setView`/`setCameraMode` drift before merge. Verified live with `character-editor.spec.ts`, `terra-cona-city-interiors.spec.ts`, and `terra-cona-s5-ui-pbr.spec.ts` (3/3 passed). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| bridge: `listTerraConaBuildings` | high | `AtlasThreeWorkstation` → `window.__sagatreeAtlas` → E2E | Static grep tests did not call `listTerraConaBuildings`; TypeScript did not catch omitted optional interface method. | done: restored on `AtlasThreeWindowBridge` and `win.__sagatreeAtlas`; verified via `terra-cona-city-interiors.spec.ts`. |
| bridge: `getRendererInfo()` fallback | high | `AtlasThreeWorkstation` → `atlasThreeWindowBridge` | Union type masked the mismatched fallback keys during initial extraction. | done: restored exact `{ webglRenderer, webglVendor, isSoftwareWebgl }` contract. |
| effect: unstable `summaries` dep | high | `WorldAtlasWorkbench` → `useWorldAtlasChildSceneMaps` | Extracted hook added array reference `summaries` to deps alongside `childSummaryKey`. | done: read via `summariesRef` kept current without re-triggering fetches. |
| bridge: `setView` / `setCameraMode` parity | medium | `AtlasThreeWorkstation` → `window.__sagatreeAtlas` | Extraction omitted `setCameraMode(next.mode)` in `setView` and `pitchRad` / `animate=false` in `setCameraMode`. | done: restored verbatim base behavior. |

## Skip reason
n/a

## Notes
- `archive/supabase-legacy/`, `public/auenwelt/`, `provision_auenwelt_test_saga`, and `server/src/bootstrap/dornhain-default-world-mirror.ts` are intentionally retained because they are active runtime/test assets or locked by the ECC required checks ruleset. Use `Related to #1328` (not `Closes #1328`).
