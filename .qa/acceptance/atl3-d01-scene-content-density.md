# Acceptance — ATL3-D01 Scene Content Density (#1327)

<!-- atlas-v2-epic: #1294; slice: ATL3-D01; slug: atl3-d01-scene-content-density -->

**Design:** [`.qa/design/atl3-d01-scene-content-density.md`](../design/atl3-d01-scene-content-density.md) · **V01 Oracle:** [`.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`](../fixtures/atl3-v01-visual-contract/golden-scenes.json)

## Intent

Raise Golden Dornhain and Krypta scene content density past the `atlas-v8-reference.html` benchmark (`citySeed`: 33, `dungeonSeed`: 12) through enriched canonical fixtures plus deterministic, non-persisted `suggestive` / `atmospheric` scatter (`src/domains/world/atlas/atlas-scene-scatter.ts`), while preserving `#94` layer boundaries, `IV-01`/`IV-02`/`IV-07`/`IV-09`/`IV-14`/`IV-18` visual authority rules, `C-SEC-01` player-view redaction with zero revealing voids, idempotent Golden upgrades (`DORNHAIN_GOLDEN_LEGACY_SIGNATURES`), and `ADR-ST-10` / `ADR-ST-11` / `#1270` non-deletion boundaries.

## Preconditions

- `ATL3-V01` (`#1295`) visual contract and `golden-scenes.json` present on `main`
- `ADR-ST-11` (`#1296`) conditional GO accepted on `main`; `ATLAS_PRODUCT_3D_TARGET` remains `'custom-webgl-prototype-runtime'`
- `ATL3-M01` (`#1297`, commit `bcab07753` / PR `#1349`) procedural PBR material kit merged on `main`
- `ATL3-G01` (`#1298`) procedural geometry & LOD contract present
- `ATL3-C01` (`#1299`, commit `fb2b0af13` / PR `#1378`) synthetic satellite top-down view merged on `main`
- Pure domain SoT `src/domains/world/atlas/atlas-scene-scatter.ts` (barrel-exported via `src/domains/world/atlas/index.ts`) present

## Acceptance Criteria

### 1. Architecture & Non-Deletion Boundaries (#94)

- [x] `src/domains/world/atlas/atlas-scene-scatter.ts` contains zero React, Three.js, DOM, or Host SDK imports and is re-exported via `src/domains/world/atlas/index.ts`
- [x] `src/infrastructure/world/atlas-three/atlas-three-scene.ts` consumes `buildAtlasSceneScatter`, skips macro scatter when `sharedTerrain && opts.mapScale === 'world'`, and keeps `scat-*` IDs out of canonical pickable `ids`
- [x] `src/infrastructure/world/atlas-three/atlas-three-runtime.ts` renders scatter via `InstancedMesh` grouped by `(kind, minLodTier, part)` and keys scene cache on `p${this.isPlayerView ? 1 : 0}` + `streamingAuthScopeKey`
- [x] `docs/architecture/ADR-ST-10*`, `docs/architecture/ADR-ST-11*`, and `docs/architecture/atlas-v2-architecture.md` remain unmodified (`.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` deliberately updated for Golden fingerprints & `D-DEN-01`/`K-DEN-01`)
- [x] Zero `as any`, `@ts-ignore`, `@ts-expect-error`, or `lucide-react` introduced in `ATL3-D01` docs/domain

### 2. Reference Density Comparison (`D-DEN-01`, `K-DEN-01`)

- [x] **`D-DEN-01` (Dornhain):** Golden Dornhain carries **16 canonical objects** (`g.tavern`, `g.market`, `g.watch`, `g.crypt`, `g.oak-a`, `g.oak-b`, `g.pine-a`, `g.outcrop`, `g.plaza-barrel-a`, `g.plaza-crate-a`, `g.plaza-lamp-a`, `g.plaza-lamp-b`, `g.market-table`, `g.tavern-bench`, `g.block-b-barrel`, `g.watch-crate`) + deterministic scatter exceeding V8 `citySeed` (**33** entries: `tree: 17, pine: 8, house: 6, tavern: 1, tower: 1`) across all presets:
  - `high` (`maxBudget: 720`): **567** scatter (`suggestive: 523, atmospheric: 44`, `9.26 / 1000 wu²`, `exclusionViolations: 0`)
  - `balanced` (`maxBudget: 460`): **358** scatter (`suggestive: 327, atmospheric: 31`, `5.85 / 1000 wu²`, `exclusionViolations: 0`)
  - `lite` (`maxBudget: 120`): **97** scatter (`suggestive: 85, atmospheric: 12`, `1.58 / 1000 wu²`, `exclusionViolations: 0`)
- [x] **`K-DEN-01` (Krypta):** Golden Krypta carries **10 canonical objects** (`dlamp-1425-entrance`, `dchest-1425-boss`, `dlamp-1425-boss-a`, `dlamp-1425-boss-b`, `dtable-1425-hall`, `dbarrel-1425-entry`, `dcrate-1425-entry`, `dcrate-1425-storage-b`, `dchest-1425-west`, `dlamp-1425-west`) + deterministic multi-kind scatter (`rubble`, `bone_pile`, `urn`, `pillar_stump`) exceeding V8 `dungeonSeed` (**12** entries: `torch: 6, table: 3, chest: 1, crystal: 2`) across all presets:
  - `high` (target `48`): **48** scatter (`rubble: 25, bone_pile: 11, urn: 9, pillar_stump: 3`, `suggestive: 12, atmospheric: 36`, `exclusionViolations: 0`)
  - `balanced` (target `28`): **28** scatter (`rubble: 12, bone_pile: 8, urn: 7, pillar_stump: 1`, `suggestive: 8, atmospheric: 20`, `exclusionViolations: 0`)
  - `lite` (target `12`): **12** scatter (`rubble: 6, bone_pile: 3, urn: 3, pillar_stump: 0`, `suggestive: 3, atmospheric: 9`, `exclusionViolations: 0`)
- [x] `golden-scenes.json` updated with new Golden fingerprints (`4473d0326b7cb586`, `96d32913a77f565f`) and machine-verified `D-DEN-01` / `K-DEN-01` evidence rules

### 3. Exclusion, Clearance & Slope Rules

- [x] `doc.doors` clearance enforced via `buildDoorZones` (radius `max(12, d.width * 0.85)` + context pad `8..14`)
- [x] `dcorr-*` corridors excluded via `isCorridorRoom` + AABB/polygon/rectangle pad (`4..6`)
- [x] Roads/strokes (`isNearStroke`), buildings/objects (`isNearObject`), water (`isWaterMaterial` + `waterLevel` offsets), paved/interior floors (`isPavedOrInteriorMaterial`), and walls (`isNearWall`) enforced
- [x] Oriented `exclusionRects` supported in `atlasScatterExclusionContains` with conservative broad-phase pad `pad * (|cos θ| + |sin θ|)`
- [x] Vegetation `slopeAt` clamps enforced: **trees `<= 0.35`**, **bushes/flowers `<= 0.40`**, slope scree `> 0.22`
- [x] World ridge mountain `inExclusionRect(x, y, 16)` and settlement barrel/crate `waterPolys` checks added

### 4. Authority, Non-Persistence & AuthZ Redaction (`IV-01`, `IV-02`, `IV-07`, `IV-09`, `IV-14`, `IV-18`, `C-SEC-01`)

- [x] Every generated instance carries `authority: 'suggestive' | 'atmospheric'` and ID prefix `scat-`
- [x] Zero `scat-*` IDs are persisted to `UnifiedCanvasDoc`, DB payloads, or Host seed mirrors; scatter meshes are not pickable as canon
- [x] When `isPlayerView === true`, `buildAtlasSceneScatter` filters `secret === true` rooms, walls, objects, strokes, and doors **before** constructing scatter & exclusion zones (no revealing voids)
- [x] `computeAtlasSceneDensityMetrics` filters `corridorRects` on `room.secret !== true` when `isPlayerView === true` and forbids scatter inside `secretRooms` on `interior` scale (while deliberately keeping `secretObjects` inside visible rooms/meadows scatter-eligible so hidden objects do not reveal blank voids)

### 5. Golden Upgrade Idempotency & Host Mirror Parity

- [x] `DORNHAIN_GOLDEN_LEGACY_SIGNATURES` pins:
  - `dornhain.map.loc.crypt`: `bccaf84b4a1049ee145cf5230d306207`, `bc8f7f644657b47e557a3fa14753024a` (+ dynamic `DORNHAIN_GOLDEN_CRYPT_V1_CANVAS`)
  - `dornhain.map.place.dornhain`: `f5667b14668bea4e04f1c2e2e1a9c322`, `2b71e7db36f16f1ab8677141812c236e` (+ dynamic flat pre-heightfield Dornhain)
- [x] `isUntouchedLegacyGoldenCanvas` upgrades only untouched superseded Golden canvases, leaves user-edited maps intact, and is idempotent on re-run
- [x] Host mirror regeneration scripts verified: `scripts/sync-default-world-host-seed.mjs` and `scripts/atl3-v01-golden-krypta-forge.mjs --write`

### 6. Pure Metrics Helper & Automated Verification

- [x] `computeAtlasSceneDensityMetrics` computes `totalInstances`, `byKind`, `byAuthority`, `areaWu2`, `instancesPer1000Wu2`, `exclusionViolations`, and `budgetUtilization` purely without React/Three/Host imports
- [x] `scripts/atl3-d01-scene-content-density.self-test.mjs` implemented, passing (6/6), and wired into `scripts/test-gate.mjs`
- [x] Host-backed browser E2E `e2e/atl3-d01-scene-content-density.spec.ts` authored covering preset scaling, zero `scat-*` DB persistence, reload determinism, and player-view isolation

## Contracts Covered

- **`D-DEN-01`, `K-DEN-01`:** Quantitative Dornhain & Krypta canonical + deterministic scatter density vs. V8 reference (`citySeed`: 33, `dungeonSeed`: 12)
- **`C-AUTH-01`, `IV-01`, `IV-02`, `IV-09`, `IV-14`, `IV-18`:** Non-persisted, non-pickable `scat-*` suggestive/atmospheric separation
- **`C-SEC-01`, `IV-07`:** Pre-scatter `secret === true` filtering when `isPlayerView === true` (no revealing voids) + role-scoped runtime scene cache key
- **`C-DET-01`:** Deterministic FNV-1a + `mulberry32` scatter keyed by `atl3-d01|${seed}|${mapScale}`
- **`C-PERF-01`:** Preset instance caps (`high <= 720`, `balanced <= 460`, `lite <= 120`) and `InstancedMesh` batching (hardware benchmark pending)
- **`CE-*`, `AU-*`:** Density scaling preserves Workstation responsiveness across `high`/`balanced`/`lite` presets without changing touch/ARIA controls

## Verification & Acceptance Gate Commands

- **Domain & Mirror Parity Checks:**
  - `node scripts/atl3-v01-golden-krypta-forge.mjs`
  - `node scripts/atl3-v01-round3-visual-fixes.self-test.mjs`
  - `node scripts/atlas-world-focus.self-test.mjs`
  - `node scripts/atlas-three-authoring-lod.self-test.mjs`
  - `node scripts/atlas-three-workstation.self-test.mjs`
  - `node scripts/atlas-terrain-biome-sculpt.self-test.mjs`
  - `node --test scripts/atl3-d01-scene-content-density.self-test.mjs` (PASS 6/6)
- **Host Mirror Regeneration (when Golden builders change):**
  - `node scripts/sync-default-world-host-seed.mjs`
  - `node scripts/atl3-v01-golden-krypta-forge.mjs --write`
- **Architecture & Quality Gates:**
  - `npm run test-gate` (includes `architecture-boundary-check`)
  - `npm run typecheck` and `npm run lint`

## All-Severity Residuals & Risks

| Severity | Finding | Status / Rationale |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None | Clear (`scripts/atl3-d01-scene-content-density.self-test.mjs` implemented & passing) |
| **Medium** | None | Clear (`computeAtlasSceneDensityMetrics` `isPlayerView` secret/corridor filtering, `golden-scenes.json` fingerprints/`D-DEN-01`/`K-DEN-01`, and ridge mountain `inExclusionRect(x, y, 16)` resolved) |
| **Low** | Settlement village clutter ring (`barrel`/`crate`) intentionally allows paved ground near houses and does not check `isNearObject` against non-building props | Non-blocking on current dry-ground Dornhain fixture (`waterPolys` check added) |
| **Low** | Krypta `lite` preset (`targetCount = 12`) emits `pillar_stump: 0` (`rubble: 6, bone_pile: 3, urn: 3`) | Deterministic; `high` and `balanced` include all 4 crypt kinds |
| **Low** | Target-hardware WebGL frame-time benchmarking (`C-PERF-01`) for `568` `high` Dornhain instances remains pending (CI runs SwiftShader) | Covered by `ADR-ST-11` / `ATL3-Q01` `softwareVsHardwareCaveat` |
| **Info** | `ATLAS_PRODUCT_3D_TARGET` remains `'custom-webgl-prototype-runtime'` and legacy renderers remain untouched until separate `R05` (`#1270`) retirement PR | Intentional boundary preserved by `#1327` |
