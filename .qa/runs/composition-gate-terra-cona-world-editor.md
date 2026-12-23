# Composition Gate — terra-cona-world-editor

- Feature slug: `terra-cona-world-editor`
- HEAD_SHA: 9df8b0d80ebe8c4e668c85583baaf8d01a4dae75
- BASE_SHA: baacaaa8ea001b353ca55ab32076b2276e655cda
- HOP_DIGEST: c925192fa28ca204c293e1284a9c88142bf85b7aaf10112d6660fd7b1a4b2dc3
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/terra-cona-world-editor.self-test.mjs` (5/5 PASS), `scripts/terra-cona-city-interiors.self-test.mjs` (5/5 PASS), `scripts/atl2-p01-reference-map-layer.self-test.mjs` (5/5 PASS), `scripts/atl2-h01-cleanup.self-test.mjs` (PASS), `scripts/architecture-boundary-check.mjs` (PASS), `scripts/stack-migration-prep-check.mjs` (PASS), `npm run lint` (PASS, 20 files), `npm run typecheck` (PASS, 20 files), `npm run build` (PASS, 5.91s), `npm run test-gate` (PASS on `1ac07163f`), `e2e/terra-cona-world-editor.spec.ts` (1/1 PASS, 14.0s), `e2e/terra-cona-city-interiors.spec.ts` (1/1 PASS, 48.1s)
- Deferred integration: none — makes every building in all 23 Terra Cona capitals plus all 139 dry-land `secondaryTowns` (72) and `dungeonsPois` (67) selectable, movable, rotatable, scalable, asset-swappable (all 54 Meshopt assets), renameable, GM-annotatable, deletable (persistent tombstones), and restorable with Undo/Redo & durable persistence; adds a searchable 54-asset prefab placement library; ensures every building (procedural, edited, custom-placed, or POI) opens its deterministic multi-floor interior + cellar + secret dungeon with strict FE/Host `gmNote` & secret redaction.

## Event

A GM opens a Terra Cona map, selects any procedural capital building, secondary town, dungeon/POI landmark, or newly placed custom building from the 54-asset Meshopt library, customizes it (position, rotation, scale, asset swap, custom name, GM-only note) or deletes/restores it with Undo/Redo, reloads the page to verify persistence, switches to `playerView` to verify `gmNote` and secret-floor redaction, and enters the building's deterministic interior/dungeon.

## Hop chain

1. **Domain (`src/domains/world/atlas/terra-cona-building-edits.ts`, `unified-canvas-doc.ts`):** Validates overrides, tombstones, and custom buildings across all 54 Meshopt assets with modulo `normalizeAngleRad`, prototype-key rejection + `Object.hasOwn`, monotonic non-colliding `cust:` IDs (checked against both `customBuildings` and `overrides`), double-delete tombstone guard, and `\0`-delimited fingerprinting including `gmNote`/`capital`/`realm`.
2. **World POIs & Interiors (`src/domains/world/auenwelt/terra-cona-world-pois.ts`, `terra-cona-building-interior.ts`):** Deterministically places 139 verified dry-land sites (`72` `secondaryTowns` + `67` `dungeonsPois`, `CAPITAL_OVERLAPS=0`) across all 23 realms with biome-matched Meshopt assets and generates multi-floor interiors + secret inner sanctums (`-2`, `secret: true`) for `dungeon_poi`.
3. **Security / Projection (`src/domains/world/atlas/party-map-projection.ts` + byte-identical `server/src/modules/world/internal/party-map-projection.ts`):** Strictly allowlists safe fields, strips `gmNote` & extras, validates primitive value types, guards prototype keys, drops empty no-op overrides after stripping `gmNote`, and detects leaks on `playerView=true`.
4. **3D Runtime (`src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts`, `atlas-three-runtime.ts`):** Applies overrides/tombstones/custom buildings/POIs in canonical world coordinates (`canvasPointToWorld`), scopes `ensureCustomBuildings` by `settlementCapital`, preloads assets before disposing prior groups, finalizes sync state before early returns, tracks Gold/Cyan highlight rings (`hoveredBuildingId`/`selectedBuildingId`), fixes multi-material GLB texture disposal, and clears edits on `dispose()`.
5. **UI & Persistence (`src/app/world/atlas/TerraConaBuildingInspector.tsx`, `AtlasThreeWorkstation.tsx`, `WorldAtlasWorkbench.tsx`):** Keyed inspector card & searchable 54-asset prefab drawer (`min-h-11` `>= 44px` touch targets, `role="group"`, `aria-pressed`, `role="status"`), defensive `canEditRef`/`isPlayerViewRef` guards, edit-rights reset effect, Undo/Redo sync & slider batching, synchronous `docRef.current` update, and persistence through the single canonical writer (`useWorldAtlasEditor`).

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors / AuthZ | Player cannot see `gmNote`, extra fields, secret `-2` floor, or arm edits/placement | FE & Host byte-identical `party-map-projection` strips `gmNote`/extras/invalid types and blocks leaks; `canEditRef`/`isPlayerViewRef` & reset effect enforce GM-only edits | **PASS** (`terra-cona-world-editor.self-test`, `terra-cona-city-interiors.self-test`, `party-map-projection` parity) |
| Invalid/missing IDs, floats & collisions | Huge angles, prototype keys, `cust:` overrides, double deletes, and colliding custom IDs fail safely | Modulo `normalizeAngleRad`, `PARTY_TC_RESERVED_KEYS` + `Object.hasOwn`, monotonic `cust:` ID generation checking both arrays & overrides, `upsertTerraConaBuildingOverride` rejects `cust:` | **PASS** (`terra-cona-world-editor.self-test`) |
| Two consumers / crash & reload recovery | Edits survive reload; Undo/Redo updates 3D immediately; switching settlement capital never leaks prior custom buildings; asset load failure never leaves blank group | `docRef.current` synchronous update, `terraConaSyncAt = 0` on edit, `settlementCapital` in cache key, preload-before-dispose | **PASS** (Real-Host E2E `terra-cona-world-editor.spec.ts` 14.0s + `terra-cona-city-interiors.spec.ts` 48.1s) |
| Phone `390×844` AU-* | Filter buttons & 54-asset buttons `>= 44px`, no horizontal overflow, Escape cancels placement | Verified live on `390×844` viewport inside Real-Host E2E | **PASS** (Real-Host E2E `terra-cona-world-editor.spec.ts` 14.0s) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| `normalizeAngleRad` infinite loop on huge floats (`b63ac5c4 #1`) | High | domain | Fixed | Replaced `while` loop with modulo normalization |
| Custom building ID collision & stale interior hijack (`b63ac5c4 #2`) | High | domain | Fixed | Monotonic non-colliding `cust:` IDs checking both `customBuildings` & `overrides` |
| Settlement vs. world coordinate mismatch (`b63ac5c4 #3`, `7636e2b1 #1`) | High | infra, ui | Fixed | Canonical world-space storage + `canvasPointToWorld` conversion |
| `ensureCustomBuildings` missing `settlementCapital` cache key (`7636e2b1 #2`) | High | infra | Fixed | Added `input.settlementCapital` to cache key |
| Preload-before-dispose & sync state ordering (`7636e2b1 #3`) | High | infra | Fixed | Preload assets before disposing prior group; finalize sync state before early returns |
| `scripts/test-gate.mjs` bogus `{ label }` option (`112e80b5 #1`) | High | qa | Fixed | Restored `{ cwd: root, stdio: 'inherit' }` and wired `terra-cona-world-editor.self-test.mjs` |
| `party-map-projection` missing value-type & prototype-key checks (`112e80b5 #2`) | Medium | domain, server | Fixed | Strict primitive type validation, reserved prototype-key guard, drop empty no-op overrides after stripping `gmNote` |
| `CAPITAL_OVERLAPS` on 139 dry-land sites | Medium | domain | Fixed | Expanded Pass 2/3 regional search & strict all-capital clearance check (`CAPITAL_OVERLAPS=0`) |
| Multi-material GLB texture leak & `dispose()` edit reset | Low | infra | Fixed | Fixed multi-material texture collection/disposal and cleared `terraConaBuildingEdits` in `dispose()` |
| Deferred per-entry collab merge metadata & `UNIFIED_CANVAS_MAX_BYTES` pre-check | Info | domain | Deferred | Whole-map CAS (`expectedRevision`) protects writes; tracked as future enhancement |
| Deferred `slugPart` `:`/`_` ambiguity, `site.id` realm-name slug & non-Standard material texture collection | Info | domain, infra | Deferred | Non-blocking tech debt documented for follow-up |
