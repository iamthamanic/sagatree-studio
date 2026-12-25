# Composition Gate — atlas-s8-polish

- Feature slug: `atlas-s8-polish`
- HEAD_SHA: ea059c23f9a81ad5c651390a45daabf5dbf2b312
- BASE_SHA: 9911df9e3e363ee843d7bb63bff151ac15e2d2a1
- Date: 2026-12-25
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), FE/Host `party-map-projection.ts` byte-for-byte parity (PASS), all 12 Terra Cona self-tests + `aiberto-mcp-atlas-tools.self-test.mjs` (PASS), `e2e/terra-cona-s5-ui-pbr.spec.ts` (PASS, 1.6m), `e2e/terra-cona-s6-zero-boxes.spec.ts` (PASS, 26.4s), `e2e/terra-cona-s7-semantic-pois.spec.ts` (PASS, 1.1m), `e2e/terra-cona-city-interiors.spec.ts` (PASS, 1.0m), `e2e/atlas-slice7-quality-gate.spec.ts` (4/4 PASS, 1.2m incl. Phone/Tablet AU-TOUCH), `e2e/atlas-world-zoom-journey.spec.ts` (PASS, 1.5m), screenshots `s8-01-tomarak-no-snow.png`, `s5-03b-satellit-alpalan-peaks.png`, `s7-03-building-interior-dungeon-panel.png` visually inspected via `read_file`
- Deferred integration: None (closes all 5 documented S5–S7 follow-up notes).

## Event

A GM zooms over `Tomarak Vulkangebirge` (matte dark volcanic basalt, zero snow cap) and `Raudanor` / `Alpalan` (crisp alpine snow intact, unclipped `Perspektive` pill), inspects all 23 realms with strict `styleGroup` palette purity and aligned hierarchy landmark IDs, edits a residential building (`EG · 1. OG · Keller`), and reveals a persisted non-secret building interior so players can safely enter the server-redacted map via `partyBuildingKey` while secret/malformed/unrevealed buildings remain strictly blocked (`P0002`).

## Hop chain

1. **Terrain GLSL (`atlas-three-world-terrain.ts`):** Radial volcanic mask centered on the true `biome=5` massif centroid `vec2(670.0, 362.0)` (`smoothstep(80.0, 125.0, ...)`) across `lite`, `detail`, `roughnessmap_fragment` (`snowR`), and `vCol` bleed (`0.18 * (1.0 - isVolcZone)`); bumped `customProgramCacheKey` to `-v10`.
2. **Workstation Toolbar & Drawers (`AtlasThreeWorkstation.tsx`):** Raised single-row `flex-nowrap` to `@[68rem]/atlas-stage`, reverted center pill `px-1.5` to `p-1`, kept `hidden lg:flex` when drawers open, replaced drawer `lg:` offset with `@[40rem]/@[68rem]`, updated drawer `maxHeight` (`stageSize.w < 1088 ? 196 : 124`) to clear bottom-left `Vollansicht`, preserved `min-h-11 min-w-11` touch targets and `aria-label={t('editors.atlas.layers')}` compatibility.
3. **23-Realm Palette Purity & Hierarchy Parity (`terra-cona-canonical-world.ts`, `terra-cona-hierarchy-tree.ts`):** Cleaned all 9 remaining realms to strict per-`stylePack` `styleGroup` sets; filtered `WATERFRONT_INFRA_ASSET_IDS` in `terra-cona-hierarchy-tree.ts` to match `terra-cona-metropolis.ts` landmark IDs 1:1 across all 23 realms.
4. **Safe Fail-Closed Player Building Entry (`src/domains/world/atlas/party-map-projection.ts`, `server/src/modules/world/internal/party-map-projection.ts`, `server/src/modules/world/internal/world-atlas-store.ts`, `src/app/world/atlas/WorldAtlasWorkbench.tsx`):** Byte-for-byte identical projection derives `partyBuildingKey` strictly from valid `terraConaBuildingKey` when `!isSecretTerraConaBuildingMeta` (using `Object.hasOwn` and failing closed on non-boolean `interiorSecretForPlayers`). `WorldAtlasStore` strips client-forged `partyBuildingKey` on `upsertMap`, scans all maps containing `terraConaEdits`, supports scoped key matching & explicit `false` revocation, early-returns empty `listMaps`, and parses `generator_meta` once in `getMap`. `WorldAtlasWorkbench` reads `partyBuildingKey` in player mode, `terraConaBuildingKey` only in GM mode, and prefers `world`/`legacy_tiles` for `worldRootSummaryId`.
5. **Inspector Floor Label (`TerraConaBuildingInspector.tsx`):** Singular `'1. OG'` when `upperFloors === 1` (`'1–N. OG'` for `N > 1`).

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors (GM + Player) | GM edits/reveals non-secret building; Player receives `partyBuildingKey` and enters server-redacted map (no `level: -2`/trapdoor/`gmNote`) | `city-interiors` self-test + E2E (`1.0m`) + `atlas-slice7-quality-gate` test 2 (`9.4s`) | **PASS** |
| Invalid/missing | Forged `partyBuildingKey`, degenerate `tc-bldg:-:-`, malformed `interiorSecretForPlayers` (`"true"`, `1`, `{}`), non-root secret `customBuildings` blocked | Stripped on write, omitted from projection, rejected (`P0002`) in `getMap` and hidden in `listMaps` | **PASS** |
| Two consumers / crash | FE & Host `party-map-projection.ts` byte-for-byte identical; `hierarchy-tree.ts` matches `metropolis.ts` IDs; revocation on root unblocks stale child flag cleanly | `diff -u` clean; all 23 realms landmark IDs match; revocation test passes | **PASS** |
| Tomarak basalt vs Alpalan snow | Zero white snow on Tomarak massif; crisp alpine snow preserved on Alpalan | Verified visually in `s8-01-tomarak-no-snow.png` & `s5-03b-satellit-alpalan-peaks.png` | **PASS** |
| Toolbar & AU-TOUCH | Unclipped `Perspektive`, clear `Vollansicht` with open `Ebenen`, `>=44px` touch targets on `390×844` & `768×1024` | Verified visually in `s5-03b`, `s7-03`, and `atlas-slice7-quality-gate` 4/4 | **PASS** |
| Floor label pluralization | `0` -> `EG`, `1` -> `EG · 1. OG`, `2+` -> `EG · 1–N. OG` | Verified visually in `s7-03-building-interior-dungeon-panel.png` | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Tomarak mask centered at label `(730,370)` instead of massif `(670,362)` | High | infra | Fixed | Re-centered `vec2(670.0, 362.0)` `smoothstep(80.0, 125.0)` — 0 snow remaining in `s8-01` |
| Toolbar `Perspektive` clipped at `1024px` (`64rem`) single-row | High | ui | Fixed | Raised `flex-nowrap` to `@[68rem]/atlas-stage`, reverted `px-1.5`->`p-1`, adjusted drawer `maxHeight` (`196`/`124`) |
| `snowR` roughness & `18% vCol` bleed on Tomarak basalt | Medium | infra | Fixed | Gated `snowR` by `(1.0 - isTomarakR)` and `vCol` mix by `(1.0 - isVolcZone)` |
| Hierarchy tree vs metropolis landmark ID shift (`Turia`/`Rossa`/14 realms) | Medium | domain | Fixed | Filtered `WATERFRONT_INFRA_ASSET_IDS` in `terra-cona-hierarchy-tree.ts` |
| Non-boolean `interiorSecretForPlayers` fail-open, non-root `terraConaEdits`, slug collisions, N+1, revocation lock | Medium | security/server | Fixed | Fail-closed boolean check, `Object.hasOwn`, all-map scan, scoped keys + revocation projection, early-return empty `listMaps`, single parse in `getMap` |
| `Ebenen` `aria-label` change broke `exact: true` E2E selectors | Medium | ui/e2e | Fixed | Reverted to `aria-label={t('editors.atlas.layers')}` (tooltip + visible badge retained) |
| `hidden @[68rem]` hid camera pill while `Ebenen` open at `1024px` | Medium | ui/e2e | Fixed | Kept `hidden lg:flex`; drawer `maxHeight` (`196`) avoids `Vollansicht` overlap |
| `role: 'infra'` in `landmarkIds` / cross-culture POI keyword fallbacks | Low | domain | Noted | Excluded from dry plaza landmarks & non-blocking; clean follow-up |
| `DB UNIQUE` index on `terraConaBuildingKey` / `terraConaBuilding` write schema | Low | server | Noted | Non-blocking defense-in-depth note |
| `node_modules` symlink untracked via `.gitignore` trailing slash | Low | hygiene | Noted | Explicitly staged files only; never `git add -A` |
| Hardcoded German strings in `TerraConaBuildingInspector.tsx` | Low | i18n | Noted | Pre-existing, outside S8 scope |
| Stack-migration contracts | Info | qa | Fixed | Refreshed `infra-world`, `mig-002.json`, and rendered issue contracts |
