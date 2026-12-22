# ATL2-H04 [GATE H] Atlas V2 Release Acceptance Run Report (#1237)

- **Issue:** [#1237](https://github.com/iamthamanic/sagatree/issues/1237) (`ATL2-H04`, P0)
- **Base `main` SHA:** `38095f46c2f4aa1db6f05d935aa58e0074d5b9ce` (`38095f46c2`)
- **Run Timestamp:** `2026-12-21T23:47:48Z`
- **Verdict:** **`READY`** *(ATL2-H04 Baseline Release; formal ATL3/R05 renderer retirement remains `RETIREMENT_READY_PENDING_R05_1270`)*
- **Measurement Class:** `software-rendering (not a GPU hardware performance claim)`
- **Evidence Manifest:** `.qa/evidence/atl2-h04-release-acceptance/manifest.json` (7 settled, non-blank, SHA-256-unique PNG captures)

---

## 1. Verified Merged Stack on `main`

| Milestone / Gate | Issue | PR | Merge SHA on `main` | Issue State |
| --- | --- | --- | --- | --- |
| ATL2-G05 Gate G | `#1233` | `#1292` | `e11bdaa8d` | `CLOSED` |
| ATL2-H01 Cleanup | `#1234` | `#1304` | `52d80b1ea` | `CLOSED` |
| ATL2-H02 Docs Sync | `#1235` | `#1305` | `07f3c4bc6` | `CLOSED` |
| ATL2-H03 Golden E2E | `#1236` | `#1307` | `1e2c41783` | `CLOSED` |
| ATL3-V01 Visual Contract | `#1295` | `#1302` | `651c90afd` | `CLOSED` |
| ATL3-R01B PoC + ADR-ST-11 | `#1296` | `#1326` | `1490c7854` | `OPEN` *(see `H04-R02`)* |
| ATL3-Q01 / ATL4-Q01 Gates | `#1300` / `#1318` | `#1340` | `708320d3d` | `CLOSED` |
| ATL3-M01 Procedural PBR Materials | `#1297` | `#1349` | `bcab07753` | `CLOSED` |
| ATL3-C01 Synthetic Satellite View | `#1299` | `#1378` | `fb2b0af13` | `CLOSED` |
| ATL3-D01 Scene Content Density | `#1327` | `#1379` | `38095f46c` | `CLOSED` |

---

## 2. Fresh-HEAD Verification Matrix (`38095f46c2`)

### 2.1 Self-Test & Domain/Host Gates

| Suite | Command | Result | Detail |
| --- | --- | --- | --- |
| Gates A–F | `scripts/atl2-[a-f]*.self-test.mjs` (30 scripts) | **PASS** | `a03/a04(CLEAR)`, `b01–b05(CLEAR)`, `c01–c06(CLEAR)`, `d01–d07(CLEAR)`, `e01–e05(CLEAR)`, `f01–f05(OK)` |
| Gate G (G01–G05) | `scripts/atl2-g0{1..5}-*.self-test.mjs` | **PASS** | `g01(OK)`, `g02(OK)`, `g03(OK)`, `g04(6/6 fixtures, 8 baselines)`, `g05(CLEAR)` |
| Gate H (H01–H03) | `scripts/atl2-h0{1,2,3}-*.self-test.mjs` | **PASS** | `h01(1108 src files)`, `h02(88 cited paths, 9 bannered)`, `h03(OK)` |
| ATL3 Visual & R01B | `scripts/atl3-v01-visual-contract.self-test.mjs`, `atl3-r01b-three-poc.self-test.mjs` | **PASS** | V01 `15 checks / 26 criteria (MET=15 PARTIAL=4 GAP=5 NOT_RUN=2)`; R01B `5 checks` |
| ATL3 Feature Track | `node --test scripts/atl3-{m01,c01,d01}-*.self-test.mjs` | **PASS** | **19/19** (`M01` 8/8, `C01` 5/5, `D01` 6/6) |
| ATL3-Q01 / ATL4-Q01 | `scripts/atl3-q01-three-quality-gate.self-test.mjs`, `atl4-q01-worldbuilding-gate.self-test.mjs` | **PASS** | `ATL3-Q01: CLEAR (RETIREMENT_READY_PENDING_R05_1270)`; `ATL4-Q01: CLEAR (scanned=15, maps=23)` |
| ATL2-H04 Self-Test | `node --test scripts/atl2-h04-release-acceptance.self-test.mjs` | **PASS** | Strict Zod-validated reports & manifest, unique SHA-256 PNGs, PNG magic/dims, git ancestors, boundaries, zero escape hatches |
| Full Quality Gate | `npm run lint && npm run typecheck && npm run test-gate` | **PASS** | Includes `vite build`, `#94` architecture boundary check (`0` legacy paths), secrets scan, high+ dep audit |

### 2.2 Sequential Real-Host Browser E2Es (Fresh `38095f46c2`)

| Spec | Command | Result | Duration | Notes |
| --- | --- | --- | --- | --- |
| H03 Golden Journey | `node scripts/browser-e2e-with-host.mjs e2e/atl2-h03-golden-journey.spec.ts` | **4/4 PASS** | `54.8s` | Full forward/back drill, 2D edit → autosave → reload → 3D, undo/redo, AuthZ negatives, mobile/tablet viewports |
| G05 Gate G | `node scripts/browser-e2e-with-host.mjs e2e/atl2-g05-gate-g.spec.ts` | **5/5 PASS** | `54.2s` | Software-rendering `lite3d-fallback` informational p95: Tavern `50.0ms`, Dornhain `83.3ms`, Welt `150.0ms` |
| Slice 7 Quality Gate | `node scripts/browser-e2e-with-host.mjs e2e/atlas-slice7-quality-gate.spec.ts` | **4/4 PASS** | `1.2m` | Multi-level zoom, `playerView=true` API/DOM/3D secret redaction, context-loss/restore & `lite -> balanced`, `AU-*` @ `390×844` & `768×1024` |
| H04 Settled Capture | Real-host settled `balanced` + `lite` Playwright capture (ephemeral script removed post-run) | **1/1 PASS** | `39.2s` | Produced 7 visually inspected, non-blank, SHA-256-unique `38095f46c2` PNGs archived under `.qa/evidence/atl2-h04-release-acceptance/` |

---

## 3. Fresh Browser Screenshot Evidence (`38095f46c2`)

Archived in `.qa/evidence/atl2-h04-release-acceptance/` with SHA-256 checksums in `manifest.json` (every image visually inspected for settled framing, zero loading banners, and actual rendered content):
1. `h04__dornhain__diorama-oblique__38095f46c2__balanced-software-webgl__desktop.png` (313,985 B, `1280×800`, `scatterInstances: 359`, `activeMapCount: 4`)
2. `h04__dornhain__ortho-topdown__38095f46c2__balanced-software-webgl__desktop.png` (309,386 B, `1280×800`, `scatterInstances: 359`, `activeMapCount: 4`)
3. `h04__krypta__diorama-oblique__38095f46c2__balanced-software-webgl__desktop.png` (85,988 B, `1280×800`, `scatterInstances: 56`, `activeMapCount: 6`)
4. `h04__tavern__ortho-topdown__38095f46c2__balanced-software-webgl__desktop.png` (72,174 B, `1280×800`, `scatterInstances: 84`, `activeMapCount: 7`)
5. `h04__dornhain__diorama-oblique__38095f46c2__balanced-software-webgl__tablet.png` (262,359 B, `768×1024`, `scatterInstances: 359`, `activeMapCount: 4`)
6. `h04__dornhain__diorama-oblique__38095f46c2__balanced-software-webgl__phone.png` (134,607 B, `390×844`, `scatterInstances: 359`, `activeMapCount: 4`)
7. `h04__world__ortho-topdown__38095f46c2__lite-software-webgl__desktop.png` (60,954 B, `1280×800`, `AtlasLite3D` Canvas2D fallback)

---

## 4. Duplicate / Dead-Code & `#94` Boundary Audit

| Module / Symbol | Classification | Active Callers / Notes |
| --- | --- | --- |
| `src/app/world/atlas/unified/AtlasNative3dEditor.tsx` | Live product router | Single mount in `UnifiedAtlasEditor.tsx:3605`; selects `AtlasThreeWorkstation` (`high`/`balanced`) vs `AtlasNative3dLegacyHost` (`lite` / `!doc` / `threeFailed`); holds a type-only import of `AtlasThreeWorldMapSource` at `:26` |
| `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` | Live product workstation (`high`/`balanced`) | Mounted by `AtlasNative3dEditor.tsx:491`; zero direct `'three'` imports (clean `#94`) |
| `src/infrastructure/world/atlas-three/**` | Live infra adapter (`high`/`balanced`) | Runtime imports from `AtlasThreeWorkstation.tsx`; `atlas-three-runtime.ts:2187-2380` and `atlas-three-multimap.ts:1085-1269` duplicate scene-plan mounting (`H04-R05`); unreachable `'lite'` branches noted in `H04-R11` |
| `src/infrastructure/world/atlas-three/pbr-textures.ts` (`AtlasPbrTextureLibrary`) | Dead `src/` runtime class | Superseded by `AtlasThreeMaterialKit`; only `type AtlasPbrKind` imported by `atlas-three-scene.ts:43`; still re-exported from `src/infrastructure/world/atlas-three/index.ts:99-102` and instantiated in `scripts/atl3-m01-procedural-pbr.self-test.mjs:552` (`H04-R08`) |
| `src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs` (`AtlasLite3D` / `AtlasGL`) | Live `lite` fallback (`AtlasLite3D`) / dormant error-fallback (`AtlasGL`) | `AtlasLite3D` active on `lite` and WebGL init failure; `AtlasGL` tries `webgl2` or falls back to `webgl` (WebGL1) and is reachable on `high`/`balanced` when `threeFailed === true`; demo `dungeonGenerate()` is still called on mount (`:800`) and `rebuildAll()` (`:1640`) even when `productMap === true`, while only the `generate()` UI action (`:1781`) returns early and `buildDungeonGeometry()` is skipped (`H04-R10`) |
| `src/app/world/atlas/unified/AtlasSpatialViewport.tsx` | Quarantined dead code (`0` `src/` importers) | Direct `import * as THREE` in `src/app/`; retained because `atl2-h01`, `atl3-q01`, `atl2-d01-renderer-decision.self-test.mjs:36`, `atl2-r01-renderer-decision.self-test.mjs:47`, and `world-atlas-editor-check.mjs:58` reference it pending R05 retirement (`H04-R07`) |
| `src/infrastructure/world/atlas-r01b-three-poc/**` | Frozen evidence PoC (`0` product importers) | Verified isolated by `atl3-r01b-three-poc.self-test.mjs` (`H04-R13`) |
| `src/domains/world/atlas/atlas-renderer-target.ts` | Live pure domain presets + governance lock | Presets actively consumed; `ATLAS_PRODUCT_3D_TARGET` (`'custom-webgl-prototype-runtime'`) not read by runtime routing (`H04-R01`); `'unified-three-poc'` unused union member (`H04-R12`) |

---

## 5. All-Severity Residuals Table (Complete — Zero Omissions)

| ID | Severity | Area | Finding | Disposition |
| --- | --- | --- | --- | --- |
| `H04-R01` | **High** | Governance / SoT | `AtlasNative3dEditor.tsx:478` routes `high`/`balanced` to `AtlasThreeWorkstation` while `ATLAS_PRODUCT_3D_TARGET` / `ADR-ST-10` retain `'custom-webgl-prototype-runtime'`; runtime does not read `ATLAS_PRODUCT_3D_TARGET` | Tracked for dedicated formal renderer cutover / R05 retirement PR (`RETIREMENT_READY_PENDING_R05_1270`); non-blocking for ATL2 baseline |
| `H04-R02` | **High** | Governance / Issues | `#1296` (`ATL3-R01B`) remains `OPEN` despite both `ADR-ST-11` gates passed (`2026-11-25`); `#1267–#1270` (`R02–R05`) are closed `NOT_PLANNED` despite `atlas-three/` shipping `#1297–#1301/#1318/#1319/#1327` | Owner issue-tracker reconciliation recommended alongside formal cutover PR |
| `H04-R03` | **Medium** | Docs Sync | `AGENTS.md:133` still states `ADR-ST-11` gates are not passed; `docs/architecture/atlas-v2-architecture.md` has stale sync date (`2026-11-15`) and lists `#1297`/`#1299` as open | Sync in coordinated cutover/docs PR alongside `atl2-h02-docs-sync` |
| `H04-R04` | **Medium** | Guard Coverage | Source headers in `AtlasNative3dEditor.tsx` & `atlas-three/*` conflict with `unified/index.ts`; `atl3-q01` wording scan misses `src/**/*.tsx`; `atl2-h01` misses transitive `'three'` imports via `infrastructure/world/atlas-three` | Align wording & extend guard scope in formal cutover PR |
| `H04-R05` | **Medium** | Duplication | `atlas-three-runtime.ts:2187-2380` and `atlas-three-multimap.ts:1085-1269` duplicate scene-plan mounting (builders, water, doors, scatter, AO discs, terrain, FoW; note smoke/mist/torch `:2322-2370` are runtime-only, not duplicated in multimap); `castShadow` exclusion repeated 4× | Extract shared `mountAtlasScenePlanGroup` helper in post-H04 refactor |
| `H04-R06` | **Medium** | Error Recovery | `threeFailed` (`AtlasNative3dEditor.tsx:473`) and `threeMountFailed` (`UnifiedAtlasEditor.tsx:646`) latch until full remount/reload; post-mount `webglcontextlost` overlay has no manual fallback-to-`lite` button | Add retry / manual fallback action in post-H04 polish |
| `ATL4-M1` | **Medium** | Worldbuilding (`atl4-q01`) | Pre-existing workbench multi-map `spatialHistory` reset & conflict-retry UI edges observed in Slice 7 audit | Preserved unchanged in Slice 7 gate PR (separate hardening item so existing ATL2 durability contracts stay green) |
| `H04-R18` | **Medium** | UI / Layout Overlaps | Observed in settled `38095f46c2` captures: (1) desktop sidebar footer pill `admin@sagatree.local` overlaps the settings gear icon; (2) center floating toolbar overlaps the right edge of the `Ebenen` chip on Krypta/Taverne (`1280×800`) and Dornhain tablet (`768×1024`), and crowds upper-middle viewport on phone (`390×844`) where mobile header email pill also crowds the `SagaTree` wordmark; (3) right-edge `Marktplatz` pin label clips on Taverne desktop; (4) `lite` Welt overview (`100%`) stacks/overlaps world pin labels | Non-blocking for ATL2 baseline release; fix in dedicated Atlas chrome / shell layout polish PR (outside H04 audit scope) |
| `H04-R07` | **Low** | Dead Code | Quarantined `AtlasSpatialViewport.tsx` (308 LOC, `0` `src/` importers) retained for `atl2-h01`/`atl3-q01`, `atl2-d01-renderer-decision.self-test.mjs:36`, `atl2-r01-renderer-decision.self-test.mjs:47`, and `world-atlas-editor-check.mjs:58` checks | Delete in R05 retirement PR |
| `H04-R08` | **Low** | Dead Code | `AtlasPbrTextureLibrary` in `src/infrastructure/world/atlas-three/pbr-textures.ts` has zero `src/` runtime callers (superseded by `AtlasThreeMaterialKit`), but remains re-exported from `src/infrastructure/world/atlas-three/index.ts:99-102` and instantiated in `scripts/atl3-m01-procedural-pbr.self-test.mjs:552` | Move `AtlasPbrKind` type and retire class in cleanup PR |
| `H04-R09` | **Low** | Legacy Parity | `AtlasNative3dEditor` ignores `seedState`, `onPersist`, `activeNodeKind` (`:99,560`), `mapSketchStatus` (`:111,568`), `onNavRename`/`Duplicate`/`Archive`/`Reparent`, `dungeonThemeKey`, `dungeonLookDoc`, `historyKey` on `AtlasThreeWorkstation` branch | Document or wire missing nav/theme hooks if needed |
| `H04-R10` | **Low** | Dormant Legacy | `AtlasGL` (tries `webgl2` or falls back to `webgl`) is reachable only when `threeFailed === true` on `high`/`balanced`; demo `dungeonGenerate()` in `atlas-prototype-runtime.mjs` (221 KB) is still called on mount (`:800`) and `rebuildAll()` (`:1640`) even when `productMap === true`, while only the `generate()` UI action (`:1781`) returns early and `buildDungeonGeometry()` is skipped | Retire `AtlasGL` + demo generator in R05 PR while retaining `AtlasLite3D` fallback |
| `H04-R11` | **Low** | Unreachable Code | `AtlasThreeMaterialKit` delegates to `resolveAtlasMaterialQualityTier(presetId)` (no literal `'lite'` branch); literal `presetId !== 'lite'` branches live in `atlas-three-scene.ts:1483,1539,1834,1843`, `atlas-three-play-objects.ts:159`, `atlas-three-prefabs.ts:122`, and `ATLAS_STREAMING_PRESET_BUDGETS.lite` cannot be reached via UI (UI switches to `AtlasLite3D` on `lite`) | Keep for unit coverage or remove if WebGL-lite mode is permanently declined |
| `H04-R15` | **Low** | Hardware Perf | `C-PERF-01` target-hardware GPU frame-time measurements remain `NOT_RUN` (CI and local verification run SwiftShader software rendering) | Run reference-device GPU suite per `golden-scenes.json` `hardwareBudgets` |
| `H04-R16` | **Low** | Legacy Handoff | Switching `balanced -> lite` while zoomed to tiny Dornhain World-Space span (`~4 wu`) hands off tiny coordinates to `AtlasNative3dLegacyHost` (`12619%` scale until overview restored) | Documented in `#1299` (`atl3-c01`); clamp overview span on `lite` switch in follow-up |
| `H04-R17` | **Low** | Visual / Scatter | Carried-forward minor residuals: `terra-cona` chunk-boundary micro-seam, `atl3-d01` settlement `!elevationSampler` `waterLevel` bypass (Dornhain flat heightfield `-4.0` vs `-3.0`), Krypta `lite` `pillar_stump: 0` | Non-blocking; tracked in respective design specs |
| `ATL4-L1` | **Low** | Worldbuilding (`atl4-q01`) | Chromium CI executes over SwiftShader software WebGL; `webglcontextlost`/`webglcontextrestored` uses synthetic DOM events in headless E2E; pre-existing `ensure-starter` race & metadata ref sync noted | Documented non-blocking caveats alongside hardware evidence in `ADR-ST-11` |
| `H04-R12` | **Info** | Types | `AtlasRendererCandidateId` member `'unified-three-poc'` has zero runtime references | Remove during target contract cleanup |
| `H04-R13` | **Info** | PoC Isolation | `src/infrastructure/world/atlas-r01b-three-poc/**` is cleanly isolated (`0` product importers) as frozen `#1296` evidence | Retain until `#1296` closes |
| `H04-R14` | **Info** | Architecture | `#94` layer boundaries pass cleanly (`0` legacy `src/modules/**` or `src/components/**` paths; `AtlasThreeWorkstation` has zero direct `'three'` imports; `AtlasNative3dEditor.tsx:26` holds only a type-only `AtlasThreeWorldMapSource` import) | Enforced continuously by `architecture-boundary-check.mjs` |
