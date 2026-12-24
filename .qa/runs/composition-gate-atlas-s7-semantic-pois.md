# Composition Gate — atlas-s7-semantic-pois

- Feature slug: `atlas-s7-semantic-pois`
- HEAD_SHA: d0bcacc4423eeef3438f8216b21e031e1ea5ffad
- BASE_SHA: b0eaadd9832c6e78c9cd29598f6d07faabab5477
- Date: 2026-12-24
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `scripts/terra-cona-s7-semantic-pois.self-test.mjs` (PASS — `dungeonPoisVerified: 67`, `secondaryTownsVerified: 72`, `totalBuildingsChecked: 7360`, `coastalChecked: 11`, `mountainChecked: 11`, `reefTempleAsset: "p5-af-adobe-palace"`, `residentialSampleId: "Durgai:2"`, `residentialGmFloors: 4`), all 11 additional Terra Cona self-tests (PASS), `scripts/aiberto-mcp-atlas-tools.self-test.mjs` (PASS), `e2e/terra-cona-s7-semantic-pois.spec.ts` (PASS, 45.3s), `e2e/terra-cona-city-interiors.spec.ts` (PASS, 54.0s), `e2e/terra-cona-world-editor.spec.ts` (PASS, 11.8s), screenshots `s7-01-insel-des-seegeistes-in-water.png`, `s7-02-insel-im-edal-see-in-water.png`, `s7-03-building-interior-dungeon-panel.png` visually inspected via `read_file`
- Deferred integration: None (final PR 3 of the 3-PR Terra Cona S5–S7 visual & logic fix series).

## Event

A GM inspects Terra Cona's canonical POIs (`Insel des Seegeistes`, `Insel im Edal See`, `Unterwasser-Riff-Tempel`, river/coastal/mountain sites), sees them anchored on their topologically correct landform (lake islands surrounded 360° by water with zero capital-house intrusion, ocean coast vs inland rivers/lakes, elevated ridges), edits any building across all 23 capitals (including `Shima Bay`, `Biton Axa`, `Ad Burgum` whose names contain spaces), and opens an enterable multi-floor interior + cellar/dungeon (`level: -1`) on any regular residential building.

## Hop chain

1. **Domain Metropolis Sanctuary Exclusion (`terra-cona-metropolis.ts`):** Added `isOnLakeSanctuaryIsland(wx, wz, extraPad)` excluding `TERRA_CONA_CANONICAL_LAKES` sanctuary islands (`radius + 3.0`) inside `onDryLand`, preventing all 25 `Dornell` residential houses/roads/trees from spilling onto `Insel im Edal See`.
2. **Domain Topological & Semantic POIs (`terra-cona-world-pois.ts`):** Classified all 67 `dungeon_poi`s into `lake_island` / `river` / `mountain_volcano` / `coastal` / `inland`; ordered sacred/temple/dungeon assets before harbor/reef (`Unterwasser-Riff-Tempel` -> `p5-af-adobe-palace`, zero harbor cranes); strictly enforced `role === 'landmark'` (zero `fabric` / `infra` / `euro-rathaus-bavaria-v1`); reused `distanceToTerraConaRiver`; excluded inland lakes & rivers from `isNearCoastlineWu`; added `Beonis` mountain fallback; raised dry-land check radius (`2.0`/`1.6`) and river source search (`24` directions).
3. **Domain / AI / MCP Space-Safe Building IDs (`terra-cona-building-edits.ts`, `server/src/application/aiberto-tools/atlas-tools.ts`, `server/src/application/mcp/index.ts`):** Allowed single internal spaces in `TERRA_CONA_BUILDING_ID_RE` / JSON Schema pattern (`Shima Bay`, `Biton Axa`, `Ad Burgum` — 960/7,360 buildings no longer silently drop overrides/notes/deletions/secret flags).
4. **Domain Hierarchy + UI Workstation (`terra-cona-hierarchy-tree.ts`, `AtlasThreeWorkstation.tsx`):** Carried `landmark: boolean` on `TerraConaHierarchyBuildingNode` so `onFocusBuilding` never fabricates `landmark: true` for unmounted residential buildings.
5. **Security / Player Redaction (`party-map-projection.ts`):** Intentionally kept **strictly fail-closed** — `terraConaBuildingKey` / `terraConaBuilding` / `gmNote` / `interior*` remain stripped in `playerView` so zero secret floor/dungeon metadata can leak.
6. **Tests & CI Sharding (`scripts/terra-cona-s7-semantic-pois.self-test.mjs`, `e2e/terra-cona-s7-semantic-pois.spec.ts`, `scripts/test-gate.mjs`, `scripts/browser-e2e-shard.mjs`):** Exact POI count (67), all-23-capital building ID validity (7,360), zero capital-on-lake-island, sibling overlap, secondary town dry-land, determinism, live residential interior+cellar+dungeon checks, and real-host E2E (`90s` weight).

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| Lake sanctuary islands | Both `Insel des Seegeistes` & `Insel im Edal See` surrounded 360° by water, 0 capital houses on island | `isOnLakeSanctuaryIsland` (`radius + 3.0`) + direct lake-island anchor | **PASS** (`s7-01`, `s7-02`, self-test) |
| Semantic POI assets | 67/67 `dungeon_poi`s use `role === 'landmark'`; `Unterwasser-Riff-Tempel` not harbor crane | Reordered sacred/temple before harbor/reef | **PASS** (`reefTempleAsset: "p5-af-adobe-palace"`) |
| Space-safe building IDs | All 7,360 buildings (incl. `Shima Bay`, `Biton Axa`, `Ad Burgum`) persist edits/AI/MCP | Single-internal-space regex + JSON Schema parity | **PASS** (self-test + `aiberto-mcp-atlas-tools`) |
| Residential interior + cellar/dungeon | Clicking a regular house opens `Innenraum & Dungeon` panel with cellar & secret dungeon (`level: -1`) | Verified on `Durgai` `Wohnhaus #156` (`s7-03`) + `city-interiors` E2E | **PASS** (45.3s / 54.0s) |
| Fail-closed player redaction | Zero `terraConaBuildingKey` / `gmNote` / `level: -2` leaks in `playerView` | `party-map-projection.ts` untouched (strictly fail-closed) | **PASS** (`city-interiors` + `world-editor`) |
| N-actors (GM + Player) | GM edits all 7,360 buildings (incl. space-bearing capitals); Player sees zero secret floors/notes | Verified via `city-interiors`, `world-editor`, `aiberto-mcp-atlas-tools` | **PASS** |
| Invalid/missing | Leading/trailing/double spaces, `cust:*`, invalid `assetId`, empty patch, invalid building keys rejected | Rejected across domain, AI tool (`atlas-tools.ts`), MCP JSON Schema (`mcp/index.ts`), SQLite store | **PASS** |
| Two consumers / crash | Same canonical hydrology & building ID regex across FE, AI tools, MCP & Host; lazy interior creation is idempotent on reload | `distanceToTerraConaRiver`, shared regex parity, SQLite lazy-save idempotency verified | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| 25 `Dornell` houses on `Insel im Edal See` | Critical | domain | Fixed | Added `isOnLakeSanctuaryIsland` exclusion (`radius + 3.0`) in `terra-cona-metropolis.ts` |
| Space-bearing capital IDs dropped (`Shima Bay`, `Biton Axa`, `Ad Burgum`, 960/7,360) | High | domain+server+mcp | Fixed | Updated regex/JSON Schema in `terra-cona-building-edits.ts`, `atlas-tools.ts`, and `mcp/index.ts` |
| `isNearCoastlineWu()` counted inland rivers/lakes as coast | High | domain | Fixed | Excluded `TERRA_CONA_CANONICAL_LAKES` & `TERRA_CONA_CANONICAL_RIVERS` water samples |
| Self-test blind spots (no capital overlap / sibling / secondary / determinism / live ref) | High | qa | Fixed | Expanded `scripts/terra-cona-s7-semantic-pois.self-test.mjs` |
| Player entry into persisted non-secret buildings blocked by redaction | High | security | Accepted (Fail-Closed) | Intentional GM-only authoring until explicit revealed-building projection ticket; zero secret leak |
| `Unterwasser-Riff-Tempel` got harbor crane | Medium | domain | Fixed | Moved temple/dungeon branch before harbor/reef |
| `Astrom-Quellheiligtum` fell through / `Beonis` mountain fallback / `klippen` typo / dry-land `1.4` | Medium | domain | Fixed | Expanded source search (`24` dirs), added `Beonis -> geo-alpalan`, fixed typo, bumped dry-land radius `2.0`/`1.6` |
| `onFocusBuilding` hardcoded `landmark: true` | Medium | domain+ui | Fixed | Added `landmark` field on `TerraConaHierarchyBuildingNode` |
| Duplicated river distance helper | Low | domain | Fixed | Delegated to `distanceToTerraConaRiver` |
| E2E pre-login `401` console listener & `s7-03` scroll | Low | e2e | Fixed | Attached listener post-login; scrolled `[data-terra-cona-interior-section]` into view |
| Cross-realm POI distance / cachedSites reset / `EG · 1–1. OG` cosmetic label | Low/Info | domain+ui | Noted | Non-blocking, documented transparently |
| Stack-migration contracts | Info | qa | Fixed | Refreshed `infra-world`, `mig-002.json`, and rendered issue contracts |
