<!-- migration-contract:v2 localId=MIG-313 -->
# MIG-313: Port infrastructure/world adapters from Supabase to host repositories

## Type

feature

## Intent

src/infrastructure/world: bestehende Aufrufer über den freigegebenen Host transportieren und die vollständige RPC-/Tabellen-/Storage-/Realtime-Abhängigkeit erhalten.

## Goal

src/infrastructure/world: bestehende Aufrufer über den freigegebenen Host transportieren und die vollständige RPC-/Tabellen-/Storage-/Realtime-Abhängigkeit erhalten. Zielpfade: .

## Non-Goals

- Unapproved framework substitution
- Production cutover or Supabase shutdown
- Retirement of any reachable legacy behavior without owner sign-off

## Context

- Epic: #773; historische Baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`; keine Produktionszustandsbehauptung.
- Verbindliche Architektur: `docs/architecture/migration-owner-decisions-2026-10-23.md`.
- Quellpfade und bestehende Adapter: `src/domains/character/inventory-v2/primitives.ts`, `src/domains/items/definition.ts`, `src/domains/items/pack.ts`, `src/domains/items/packs/build-standard-item.ts`, `src/domains/items/packs/contemporary-basic.ts`, `src/domains/items/packs/context-packs.ts`, `src/domains/items/packs/core-snapshots.ts`, `src/domains/items/packs/fantasy-basic.ts`, `src/domains/items/packs/index.ts`, `src/domains/items/packs/scifi-basic.ts`, `src/domains/items/packs/terra-cona-starter.ts`, `src/domains/items/taxonomy.ts`, `src/domains/items/world-catalog.ts`, `src/domains/media/index.ts`, `src/domains/media/optimization-contract.ts`, `src/domains/media/optimization-policy.ts`, `src/domains/npc-creature/definition.ts`, `src/domains/npc-creature/pack.ts`, `src/domains/npc-creature/packs/animals.ts`, `src/domains/npc-creature/packs/build-builtin.ts`, `src/domains/npc-creature/packs/context-packs.ts`, `src/domains/npc-creature/packs/fantasy-basics.ts`, `src/domains/npc-creature/packs/index.ts`, `src/domains/npc-creature/taxonomy.ts`, `src/domains/npc-creature/world-catalog.ts`, `src/domains/rules/sagatree/items/carry-capacity.ts`, `src/domains/rules/sagatree/items/index.ts`, `src/domains/rules/sagatree/items/resource-affordability.ts`, `src/domains/rules/sagatree/items/tool-rules.ts`, `src/domains/rules/sagatree/items/types.ts`, `src/domains/rules/sagatree/items/validators.ts`, `src/domains/rules/sagatree/npc-creature-power/benchmarks.ts`, `src/domains/rules/sagatree/npc-creature-power/combat-roles.ts`, `src/domains/rules/sagatree/npc-creature-power/compute.ts`, `src/domains/rules/sagatree/npc-creature-power/damage-steps.ts`, `src/domains/rules/sagatree/npc-creature-power/index.ts`, `src/domains/rules/sagatree/npc-creature-power/machtgrad.ts`, `src/domains/rules/sagatree/npc-creature-power/profiles.ts`, `src/domains/rules/sagatree/npc-creature-power/types.ts`, `src/domains/world/atlas/atlas-atmosphere.ts`, `src/domains/world/atlas/atlas-biome-brush.ts`, `src/domains/world/atlas/atlas-building-interior.ts`, `src/domains/world/atlas/atlas-canonical-features.ts`, `src/domains/world/atlas/atlas-collab-merge.ts`, `src/domains/world/atlas/atlas-continuous-zoom.ts`, `src/domains/world/atlas/atlas-default-world-blueprints.ts`, `src/domains/world/atlas/atlas-default-world-heightfield.ts`, `src/domains/world/atlas/atlas-default-world-helpers.ts`, `src/domains/world/atlas/atlas-default-world-places.ts`, `src/domains/world/atlas/atlas-default-world.ts`, `src/domains/world/atlas/atlas-diorama-look.ts`, `src/domains/world/atlas/atlas-dungeon-look.ts`, `src/domains/world/atlas/atlas-edit-history.ts`, `src/domains/world/atlas/atlas-geometry-ownership.ts`, `src/domains/world/atlas/atlas-golden-visual.ts`, `src/domains/world/atlas/atlas-heightfield.ts`, `src/domains/world/atlas/atlas-hierarchy-lod.ts`, `src/domains/world/atlas/atlas-hierarchy-nav.ts`, `src/domains/world/atlas/atlas-label-hierarchy.ts`, `src/domains/world/atlas/atlas-map-doc-adapter.ts`, `src/domains/world/atlas/atlas-map-pins.ts`, `src/domains/world/atlas/atlas-perf-budgets.ts`, `src/domains/world/atlas/atlas-persist-state.ts`, `src/domains/world/atlas/atlas-play-objects.ts`, `src/domains/world/atlas/atlas-prefab-core.ts`, `src/domains/world/atlas/atlas-procedural-lod.ts`, `src/domains/world/atlas/atlas-procedural-materials.ts`, `src/domains/world/atlas/atlas-product-camera.ts`, `src/domains/world/atlas/atlas-product-geometry-plan.ts`, `src/domains/world/atlas/atlas-prototype-lod.ts`, `src/domains/world/atlas/atlas-reference-image.ts`, `src/domains/world/atlas/atlas-renderer-target.ts`, `src/domains/world/atlas/atlas-revision-contract.ts`, `src/domains/world/atlas/atlas-road-splines.ts`, `src/domains/world/atlas/atlas-satellite-view.ts`, `src/domains/world/atlas/atlas-scene-scatter.ts`, `src/domains/world/atlas/atlas-selection.ts`, `src/domains/world/atlas/atlas-spatial-containment.ts`, `src/domains/world/atlas/atlas-spatial-edit-prefs.ts`, `src/domains/world/atlas/atlas-spatial-propagation-geometry.ts`, `src/domains/world/atlas/atlas-spatial-propagation-resize.ts`, `src/domains/world/atlas/atlas-spatial-propagation-types.ts`, `src/domains/world/atlas/atlas-spatial-propagation.ts`, `src/domains/world/atlas/atlas-spatial-world-bridge.ts`, `src/domains/world/atlas/atlas-street-props.ts`, `src/domains/world/atlas/atlas-terrain-mesh.ts`, `src/domains/world/atlas/atlas-third-person.ts`, `src/domains/world/atlas/atlas-tile-streaming.ts`, `src/domains/world/atlas/atlas-tool-registry.ts`, `src/domains/world/atlas/atlas-webgl-write-retire.ts`, `src/domains/world/atlas/atlas-workstation-adaptive.ts`, `src/domains/world/atlas/atlas-world-camera.ts`, `src/domains/world/atlas/atlas-world-focus.ts`, `src/domains/world/atlas/atlas-world-operation-history.ts`, `src/domains/world/atlas/atlas-world-scene-plan.ts`, `src/domains/world/atlas/atlas-world-space.ts`, `src/domains/world/atlas/atlas-world-terrain-chunks.ts`, `src/domains/world/atlas/atlas-world-terrain-regions.ts`, `src/domains/world/atlas/atlas-zone-planner.ts`, `src/domains/world/atlas/atlas-zoom-layer-state.ts`, `src/domains/world/atlas/canvas-polygon.ts`, `src/domains/world/atlas/dornhain-golden-hierarchy.ts`, `src/domains/world/atlas/dornhain-golden-reset.ts`, `src/domains/world/atlas/dornhain-unified-starter.ts`, `src/domains/world/atlas/dungeon-forge-workflow.ts`, `src/domains/world/atlas/dungeon-generator.ts`, `src/domains/world/atlas/dungeon-grid.ts`, `src/domains/world/atlas/index.ts`, `src/domains/world/atlas/map-edit-ops.ts`, `src/domains/world/atlas/map-frame.ts`, `src/domains/world/atlas/party-map-projection.ts`, `src/domains/world/atlas/settlement-forge-workflow.ts`, `src/domains/world/atlas/settlement-generator.ts`, `src/domains/world/atlas/terra-cona-building-edits.ts`, `src/domains/world/atlas/unified-canvas-doc.ts`, `src/domains/world/atlas/validate-world-atlas.ts`, `src/domains/world/atlas/webgl-runtime-bridge.ts`, `src/domains/world/atlas/world-atlas.types.ts`, `src/domains/world/atlas/world-rules/ecology-scatter.ts`, `src/domains/world/atlas/world-rules/index.ts`, `src/domains/world/atlas/world-rules/road-features.ts`, `src/domains/world/atlas/world-rules/road-network.ts`, `src/domains/world/atlas/world-rules/types.ts`, `src/domains/world/city-blueprint/auto-layout.ts`, `src/domains/world/city-blueprint/city-3d-compiler.ts`, `src/domains/world/city-blueprint/city-placement-rules.ts`, `src/domains/world/city-blueprint/city-world-carver.ts`, `src/domains/world/city-blueprint/city-world-obb-layout.ts`, `src/domains/world/city-blueprint/codec.ts`, `src/domains/world/city-blueprint/index.ts`, `src/domains/world/city-blueprint/projection.ts`, `src/domains/world/city-blueprint/types.ts`, `src/domains/world/contracts/world.types.ts`, `src/domains/world/hierarchy/create-plan.ts`, `src/domains/world/hierarchy/index.ts`, `src/domains/world/hierarchy/legacy-kind-map.ts`, `src/domains/world/hierarchy/migration-plan.ts`, `src/domains/world/hierarchy/mutations.ts`, `src/domains/world/hierarchy/primary-map-links.ts`, `src/domains/world/hierarchy/world-hierarchy.ts`, `src/domains/world/hierarchy/world-node.types.ts`, `src/domains/world/hierarchy/world-scoped-inventory.ts`, `src/domains/world/map/atlas-camera.ts`, `src/domains/world/map/constants.ts`, `src/domains/world/map/dornhain-starter-map.ts`, `src/domains/world/map/index.ts`, `src/domains/world/map/validate-world-map.ts`, `src/domains/world/map/world-map.types.ts`, `src/domains/world/places/atlas-place-nav.ts`, `src/domains/world/places/atlas-webgl-nav-tree.ts`, `src/domains/world/places/index.ts`, `src/domains/world/places/parse-world-place.ts`, `src/domains/world/places/settlement-presets.ts`, `src/domains/world/places/world-place.types.ts`, `src/domains/world/setting-presets.ts`, `src/domains/world/terra-cona/constants.ts`, `src/domains/world/terra-cona/hierarchy-plan.ts`, `src/domains/world/terra-cona/index.ts`, `src/domains/world/terra-cona/role-placement.ts`, `src/domains/world/terra-cona/terra-cona-asset-metadata.ts`, `src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts`, `src/domains/world/terra-cona/terra-cona-building-interior.ts`, `src/domains/world/terra-cona/terra-cona-canonical-world.ts`, `src/domains/world/terra-cona/terra-cona-cartography-lod.ts`, `src/domains/world/terra-cona/terra-cona-city-3d-assets.ts`, `src/domains/world/terra-cona/terra-cona-city-blueprint-places-data.ts`, `src/domains/world/terra-cona/terra-cona-city-blueprint-places.ts`, `src/domains/world/terra-cona/terra-cona-heightfield-migration.ts`, `src/domains/world/terra-cona/terra-cona-hierarchy-tree.ts`, `src/domains/world/terra-cona/terra-cona-hydrology-data.ts`, `src/domains/world/terra-cona/terra-cona-hydrology.ts`, `src/domains/world/terra-cona/terra-cona-interior-archetypes.ts`, `src/domains/world/terra-cona/terra-cona-interior-rooms.ts`, `src/domains/world/terra-cona/terra-cona-metropolis-profiles.ts`, `src/domains/world/terra-cona/terra-cona-metropolis-spatial.ts`, `src/domains/world/terra-cona/terra-cona-metropolis.ts`, `src/domains/world/terra-cona/terra-cona-political-map.ts`, `src/domains/world/terra-cona/terra-cona-settlement-layout.ts`, `src/domains/world/terra-cona/terra-cona-tiles.ts`, `src/domains/world/terra-cona/terra-cona-v8-relief-data.ts`, `src/domains/world/terra-cona/terra-cona-v8-relief.ts`, `src/domains/world/terra-cona/terra-cona-volcano-relief.ts`, `src/domains/world/terra-cona/terra-cona-world-pois.ts`, `src/domains/world/terra-cona/terra-cona-world-rules.ts`, `src/domains/world/terra-cona/types.ts`, `src/domains/world/worldModuleRegistry.ts`, `src/infrastructure/host/host-library-assets-http.ts`, `src/infrastructure/host/host-library-http-core.ts`, `src/infrastructure/host/host-library-http.ts`, `src/infrastructure/host/host-library-npcs-http.ts`, `src/infrastructure/host/host-library-presets-avatars-http.ts`, `src/infrastructure/host/host-world-http.ts`, `src/infrastructure/media/optimizer/engines/audio/index.ts`, `src/infrastructure/media/optimizer/engines/image/image.worker.ts`, `src/infrastructure/media/optimizer/engines/image/index.ts`, `src/infrastructure/media/optimizer/engines/image/optimize-image.ts`, `src/infrastructure/media/optimizer/engines/image/raster-decode.ts`, `src/infrastructure/media/optimizer/engines/image/resource-limits.ts`, `src/infrastructure/media/optimizer/engines/image/types.ts`, `src/infrastructure/media/optimizer/engines/image/webp-budget.ts`, `src/infrastructure/media/optimizer/engines/image/webp-worker-client.ts`, `src/infrastructure/media/optimizer/engines/model3d/index.ts`, `src/infrastructure/media/optimizer/engines/video/index.ts`, `src/infrastructure/media/optimizer/index.ts`, `src/infrastructure/media/optimizer/media-optimizer.ts`, `src/infrastructure/solavis-engine/actors.ts`, `src/infrastructure/solavis-engine/audio-presets.ts`, `src/infrastructure/solavis-engine/audio-types.ts`, `src/infrastructure/solavis-engine/audio.ts`, `src/infrastructure/solavis-engine/body-hide-mask.ts`, `src/infrastructure/solavis-engine/canvas-mask-compositor.ts`, `src/infrastructure/solavis-engine/character-lod.ts`, `src/infrastructure/solavis-engine/cloth-capsule-colliders.ts`, `src/infrastructure/solavis-engine/cloth-xpbd-solver.ts`, `src/infrastructure/solavis-engine/cloth-xpbd-topology.ts`, `src/infrastructure/solavis-engine/cloud-shadows.ts`, `src/infrastructure/solavis-engine/director.ts`, `src/infrastructure/solavis-engine/dynamic-resolution.ts`, `src/infrastructure/solavis-engine/engine.ts`, `src/infrastructure/solavis-engine/face-aaa-materials.ts`, `src/infrastructure/solavis-engine/hair-material.ts`, `src/infrastructure/solavis-engine/hero-face-transfer-math.ts`, `src/infrastructure/solavis-engine/hero-face-transfer.ts`, `src/infrastructure/solavis-engine/ibl.ts`, `src/infrastructure/solavis-engine/impostor-shaders.ts`, `src/infrastructure/solavis-engine/impostor.ts`, `src/infrastructure/solavis-engine/index.ts`, `src/infrastructure/solavis-engine/layered-garment-hide-mask.ts`, `src/infrastructure/solavis-engine/moods.ts`, `src/infrastructure/solavis-engine/outline.ts`, `src/infrastructure/solavis-engine/pbr.ts`, `src/infrastructure/solavis-engine/postfx-emissive-bloom.ts`, `src/infrastructure/solavis-engine/postfx-grading.ts`, `src/infrastructure/solavis-engine/postfx.ts`, `src/infrastructure/solavis-engine/quality.ts`, `src/infrastructure/solavis-engine/shadows-helpers.ts`, `src/infrastructure/solavis-engine/shadows.ts`, `src/infrastructure/solavis-engine/showcase-materials.ts`, `src/infrastructure/solavis-engine/soft-toon.ts`, `src/infrastructure/solavis-engine/stage.ts`, `src/infrastructure/solavis-engine/telemetry.ts`, `src/infrastructure/solavis-engine/vfx-pool.ts`, `src/infrastructure/solavis-engine/world-atmosphere.ts`, `src/infrastructure/solavis-engine/world-city-surface-shader.ts`, `src/infrastructure/solavis-engine/world-focus-rug.ts`, `src/infrastructure/solavis-engine/world-impostor-forest.ts`, `src/infrastructure/solavis-engine/world-road-spline-preview.ts`, `src/infrastructure/solavis-engine/world-roads.ts`, `src/infrastructure/solavis-engine/world-terrain-contours.ts`, `src/infrastructure/solavis-engine/world-terrain-live-sculpt.ts`, `src/infrastructure/solavis-engine/world-terrain-scree.ts`, `src/infrastructure/solavis-engine/world-third-person-actor.ts`, `src/infrastructure/solavis-engine/world-zone-prop-preview.ts`, `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts`, `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-harness.ts`, `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts`, `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts`, `src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts`, `src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts`, `src/infrastructure/world/atlas-three/atlas-three-camera.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-unified.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-scene-assets.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-scene-runtime.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-scene-terrain.ts`, `src/infrastructure/world/atlas-three/atlas-three-city-world-carver-state.ts`, `src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts`, `src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts`, `src/infrastructure/world/atlas-three/atlas-three-gizmo.ts`, `src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts`, `src/infrastructure/world/atlas-three/atlas-three-ibl.ts`, `src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts`, `src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts`, `src/infrastructure/world/atlas-three/atlas-three-material-kit.ts`, `src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts`, `src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts`, `src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts`, `src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts`, `src/infrastructure/world/atlas-three/atlas-three-multimap.ts`, `src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts`, `src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts`, `src/infrastructure/world/atlas-three/atlas-three-night-lights.ts`, `src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts`, `src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts`, `src/infrastructure/world/atlas-three/atlas-three-picking.ts`, `src/infrastructure/world/atlas-three/atlas-three-play-objects.ts`, `src/infrastructure/world/atlas-three/atlas-three-postfx.ts`, `src/infrastructure/world/atlas-three/atlas-three-prefabs.ts`, `src/infrastructure/world/atlas-three/atlas-three-reference-image.ts`, `src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts`, `src/infrastructure/world/atlas-three/atlas-three-runtime.ts`, `src/infrastructure/world/atlas-three/atlas-three-scene-props.ts`, `src/infrastructure/world/atlas-three/atlas-three-scene-scatter.ts`, `src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts`, `src/infrastructure/world/atlas-three/atlas-three-scene-terrain.ts`, `src/infrastructure/world/atlas-three/atlas-three-scene.ts`, `src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-meshes.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts`, `src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts`, `src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts`, `src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts`, `src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts`, `src/infrastructure/world/atlas-three/atlas-three-third-person.ts`, `src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts`, `src/infrastructure/world/atlas-three/atlas-three-view-curves.ts`, `src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-roads.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-terrain-live-sculpt.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts`, `src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts`, `src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts`, `src/infrastructure/world/atlas-three/atlas-unified-input.ts`, `src/infrastructure/world/atlas-three/index.ts`, `src/infrastructure/world/atlas-three/pbr-textures.ts`, `src/infrastructure/world/city-blueprint/city-blueprint-loader.ts`, `src/infrastructure/world/city-blueprint/index.ts`, `src/infrastructure/world/host-world-adapter.ts`, `src/infrastructure/world/host-world-ports.contract.ts`, `src/infrastructure/world/host-world-read.contract.ts`, `src/infrastructure/world/world-atlas-service.ts`, `src/infrastructure/world/world-map-service.ts`, `src/infrastructure/world/world-place-service.ts`, `src/infrastructure/world/world-profile-service.ts`, `src/lib/hostAuthBridge.ts`.
- Source Contracts: `.qa/intake/edge-infra-contracts/infra-world.md`, `.qa/intake/edge-infra-contracts/source-contracts/infra-world.json`.
- Zielverhalten: Binding product decisions: docs/architecture/migration-owner-decisions-2026-10-23.md; GATE-01 Drizzle+Policy, GATE-02 Cookie-A, GATE-03 Hono+Colyseus, GATE-04 SQLite single-writer. GATE-05 Tauri+sidecar selected; platform release pending..

## Scope

In:


Out:
- production data
- unrelated product flows
- Unaufgeforderte Re-Designs, nicht eingebundene Legacy-Worker oder alternative Architektur-Stacks.

## User Journey

1. Der berechtigte Nutzer startet den bereits vorhandenen SagaTree-Vorgang (keine neuen UX-Flows oder UI-Varianten erfinden).
2. Der bestehende UI-/Service-Adapter erreicht den benannten Host-Use-Case unter unveränderten DTO-/Fehler- und Rollenverträgen.
3. Die UI zeigt denselben fachlichen Zustand und die erlaubte Projektion; Lade-, Fehler-, Reload- und Reconnect-Verhalten bleibt äquivalent.
4. Bei einem Fremdbesitzer, fehlender Membership oder nicht veröffentlichter GM-Information liefert der Host einen nachgewiesenen DENY statt nur versteckter UI.

UI-Parität, soweit betroffen: `src/THEME_GUIDE.md`, `docs/ui-styleguide.md`, `docs/concepts/adaptive-ui-experience-contract.md`, `docs/concepts/conductor-experience-contract.md` und `docs/concepts/imagination-first-visualization-contract.md`.

## Runtime

| Axis | This slice |
| --- | --- |
| Local / Solo | ein Node-Host mit SQLite, keine obligatorische Cloud |
| VPS / Remote Browser | derselbe Node-Host, sichere Cookie-Sitzungen + Hono/Colyseus wenn Auth/Transport betroffen |
| Desktop (später) | derselbe Host als Tauri-Sidecar; kein Desktop-Release-Beleg aus diesem Issue |

## Security & Data

- Der Adapter überträgt einen verifizierbaren Actor-Kontext und übernimmt keine privilegierten Client-Rollen. Serverseitige Policy, Projektion und Asset-Rechte müssen auch bei direkten Requests wirksam bleiben.
- Der Host erzwingt Policies vor Projektionen, HTTP-/WS-Responses, Jobs, Assets oder KI-Kontext; keine Client-Rollen hochstufen.
- Alle Security Findings einschließlich Low/Info dokumentieren; keine NOT RUN-Prüfung als PASS verbuchen.

## Edge Cases

### Fall 1

- Gegeben: Der eingefrorene Quellvertrag für world und isolierte positive/negative Fixtures
- Wenn: Der Nachfolger den dokumentierten Fall für world ausführt
- Dann: Create world/node/maps; edit/rename/reparent/duplicate/archive/delete with consequence preview and reload into DB-backed tree.
- Quelle: `.qa/intake/edge-infra-contracts/infra-world.md`, `.qa/intake/edge-infra-contracts/source-contracts/infra-world.json`

### Fall 2

- Gegeben: Der eingefrorene Quellvertrag für world und isolierte positive/negative Fixtures
- Wenn: Der Nachfolger den dokumentierten Fall für world ausführt
- Dann: Player sees only explicitly revealed map/place projection for the selected saga; owner without GM privileges follows actual per-RPC policy.
- Quelle: `.qa/intake/edge-infra-contracts/infra-world.md`, `.qa/intake/edge-infra-contracts/source-contracts/infra-world.json`

### Fall 3

- Gegeben: Der eingefrorene Quellvertrag für world und isolierte positive/negative Fixtures
- Wenn: Der Nachfolger den dokumentierten Fall für world ausführt
- Dann: Map pin upload uses storage bucket (not a table); every17 RPC dependency and profile CRUD transport ready before facade cutover.
- Quelle: `.qa/intake/edge-infra-contracts/infra-world.md`, `.qa/intake/edge-infra-contracts/source-contracts/infra-world.json`

## Required Tests

Individuell referenzierbare Binding-Tests (1:1 mit Intake `acceptance` / `assertions`). Öffentliche Acceptance-Checkboxen dürfen zusammenfassen; kein Pflichttest darf hier fehlen.

1. Create world/node/maps; edit/rename/reparent/duplicate/archive/delete with consequence preview and reload into DB-backed tree.
2. Player sees only explicitly revealed map/place projection for the selected saga; owner without GM privileges follows actual per-RPC policy.
3. Map pin upload uses storage bucket (not a table); every17 RPC dependency and profile CRUD transport ready before facade cutover.
4. Touched files: zero type escape hatches (typed-strict / Boy Scout).

## Acceptance

- [ ] Create world/node/maps; edit/rename/reparent/duplicate/archive/delete with consequence preview and reload into DB-backed tree.
- [ ] Player sees only explicitly revealed map/place projection for the selected saga; owner without GM privileges follows actual per-RPC policy.
- [ ] Map pin upload uses storage bucket (not a table); every17 RPC dependency and profile CRUD transport ready before facade cutover.
- [ ] Touched files: zero type escape hatches (typed-strict / Boy Scout).

## Acceptance tiers

| Tier | Owner / meaning |
| --- | --- |
| **SLICE DONE** | Isolated deliverable under `src/domains/character/inventory-v2/primitives.ts`, `src/domains/items/definition.ts`, `src/domains/items/pack.ts` with Required Tests / Edge Cases PASS at this issue's acceptance tier. |
| **Acceptance tier** | `isolated-contract` — do not claim a higher tier from lower-tier evidence. |
| **Deferred integration** | TBD by dependency successors: MIG-012/#791, MIG-013/#792, MIG-020/#795, RPC-WORLD-DESTRUCTIVE/#866, RPC-WORLD-CREATE/#864, RPC-WORLD-RESTRUCTURE/#865, RPC-ATLAS-MAPS/#862, RPC-WORLD-MAP/#861, RPC-WORLD-PLACES/#863, MIG-500/#841, MIG-014/#793 |
| **FEATURE VERIFIED** | ATLAS-LIVE-E2E/#770 + MIG-602/#847 |
| **RELEASE APPROVED** | Explicit human approval only (production cutover / Supabase shutdown). Never implied by slice DONE. |

## Blockers

- Depends on #791 (MIG-012)
- Depends on #792 (MIG-013)
- Depends on #795 (MIG-020)

Status: **done**. Ein CLOSED-Issue oder Source-Fingerprint ersetzt keine geprüfte Implementation-Acceptance.

## Runner

- Feature slug: `stack-migration-mig-313`
- Design: `.qa/design/migration-issues/stack-migration-mig-313.md`
- Status: done
- Reihenfolge: 79; Welle: 4
- Labels: `P1`, `migration-wave-4-adapter-ports`, `migration-order-079`, `agent-done`
- Checks: `npm run test-gate`; dokumentierte Integration, Security, negative Canary-Tests und ECC vollständig.

## Design

`.qa/design/migration-issues/stack-migration-mig-313.md`

Source-Verifikation ist keine Implementierungsabnahme; der Owner hat die Produktarchitektur am 2026-10-23 verbindlich gewählt. Ausstehende technische Tests, echte Vorgängerbelege und Release-Gates bleiben separat verpflichtend. Keine produktive Migration oder Supabase-Abschaltung ohne eigene menschliche Freigabe.

## Verification state

- Source: source-verified
- Implementation acceptance: accepted
- Human architecture decision: GATE-01/02/03/04 für Implementierung vom Owner gewählt; GATE-05 Tauri-Ziel gewählt, Plattform- und Release-Abnahme offen.
- Current release approval: **NOT APPROVED** (production cutover and Supabase shutdown independently gated).

## Integration peers

- #805 (MIG-306)

Gemeinsame Ports bleiben stabil, Integrationsabnahme in MIG-600; keine zyklischen Startverbote.

