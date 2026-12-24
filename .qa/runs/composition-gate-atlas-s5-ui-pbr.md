# Composition Gate — atlas-s5-ui-pbr

- Feature slug: `atlas-s5-ui-pbr`
- HEAD_SHA: bca8fbe9ae540b28a04f963c4ff0175083b6e7e1
- BASE_SHA: 0b442de26267eab7b2e94db424c1dcfe534f9851
- Date: 2026-12-24
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `scripts/terra-cona-s5-ui-pbr.self-test.mjs` (PASS — `maxPeak=81.7`, `karteSize=1024`, `karteBuildMs=309.6`, `dornellRadiusWu=47`), all 9 additional Terra Cona self-tests (PASS), `e2e/terra-cona-s5-ui-pbr.spec.ts` (1/1 PASS, 20.1s), `e2e/terra-cona-maps-hierarchy.spec.ts` (1/1 PASS, 18.4s), `e2e/atl3-c01-satellite-view.spec.ts` (3/3 PASS, 1.2m), `e2e/atlas-slice7-quality-gate.spec.ts` (4/4 PASS, 1.3m incl. Phone 390×844 & Tablet 768×1024 AU-TOUCH), 4 refreshed screenshots visually inspected via `read_file`
- Deferred integration: PR 2 (`feat/atlas-s6-zero-untextured-boxes`) eliminates untextured `lod2` boxes / blue selection-ring clipping / biome mismatches; PR 3 (`feat/atlas-s7-semantic-pois-and-interiors`) fixes island/lake/river/mountain POI topology & semantics and guarantees enterable interiors + cellar/dungeon layers on every building.

## Event

A GM opens the Terra Cona 3D Atlas workstation, inspects/changes the graphics quality preset via the Radix `<Select>` toolbar control, verifies PBR is the default style, switches between smooth anti-aliased `Karte` (`1024×1024`) and `Satellit`, and zooms over the carved lakes (`Edal See`, `Sinobellen Seenplatte`, `Mora See`), rivers (`Die Silvesse`, etc.), ridged 3D mountains, and regional forests.

## Hop chain

1. **UI Toolbar (`UnifiedAtlasEditor.tsx`):** Native `<select>` replaced by Radix `<Select>` (`h-11 lg:h-9`, no `size="sm"` specificity trap so Phone/Tablet keep `44px` touch targets), preserving `data-atlas-graphics-preset-select`, `data-atlas-graphics-preset-value`, `data-atlas-graphics-preset-option`, and Escape focus restoration.
2. **Domain Hydrology & Relief (`terra-cona-hydrology.ts`, `terra-cona-v8-relief.ts`):** Canonical 3 lakes (2 with `ownerRealmId`-tagged sanctuary islands surrounded by water) and 6 carved rivers drive both 3D Catmull-Rom + ridged-multifractal relief (`TERRA_CONA_RELIEF_REVISION_KEY = 'terra-cona-v8-relief-3'`, peak `81.7 wu`) and the political map buffer.
3. **Domain Political Map (`terra-cona-political-map.ts`):** `1024×1024` buffer with exact full-res BFS island isolation, smoothstep AA coastlines, `d2 - d1` country borders, rich `WATER_FEATURE` blue lakes/rivers evaluated before ocean early-exit, owning-realm pastel fills on lake sanctuary islands, and defensive-copy caching keyed by relief revision.
4. **Domain City Decompression (`terra-cona-metropolis.ts`):** Scaled-down `terraConaCityWorldRadius` (Dornell `47 wu`) gives cities realistic coastal and mountain breathing room while preserving organic asymmetry.
5. **Infrastructure Terrain/Water/Forests (`atlas-three-world-terrain.ts`, `atlas-three-runtime.ts`, `atlas-three-terra-cona.ts`):** Rotated domain-warped FBM (`ATLAS_ROT`) removes square tile grids; view-space normal perturbation (`mat3(viewMatrix)`) gated on `enableDetailShader && terraCona` (zero undeclared-uniform GLSL errors on non-Terra-Cona maps); per-biome roughness; `LinearMipmapLinearFilter` + anisotropy 4; smooth water overview blend + political ocean early-return; radial slope-guarded regional 3D forest clusters with deterministic `hashTreeId` yaw/tints and cached dry-land capital exclusions.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| Graphics preset UX (Desktop/Tablet/Phone) | Compact `36px` desktop Radix `<Select>`, `>=44px` touch targets on `<1024px`, Escape restores focus | `h-11 ... lg:h-9` (no `size="sm"`), verified in `s5-01` & `atlas-slice7-quality-gate` | **PASS** |
| Non-Terra-Cona terrain GLSL | Zero WebGL shader compile errors on Dornhain / settlement maps | Entire `#include <normal_fragment_maps>` block omitted when `!terraCona` | **PASS** (`atl3-c01` 3/3) |
| Lake sanctuary islands & rivers in `Karte` | Crisp blue water rings & rivers, owning-realm pastel on islands, byte-deterministic defensive copy | Exact `WATER_FEATURE` & `getTerraConaRealmPastelColor(ownerRealmId)` assertions | **PASS** (`terra-cona-s5-ui-pbr.self-test`) |
| Regional forests | Slope-guarded, dry-land capital exclusions, radially sorted from camera, deterministic yaw/tints, disposed cleanly | `disposeForests()` + `syncRegionalForests()` verified in `s5-03` (`>80` trees) | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| `if (false)` GLSL undeclared `uTerraConaSpan` | High | infra | Fixed | Wrapped entire GLSL normal-perturb block inside `${enableDetailShader && terraCona ? ... : ''}` (caught by `atl3-c01`) |
| `SelectTrigger size="sm"` overrides `h-11` | High | ui | Fixed | Dropped `size="sm"`, used `h-11 ... lg:h-9` (`atlas-slice7-quality-gate` 4/4) |
| View-space normal perturbation | High | infra | Fixed | Transformed world XZ gradient via `mat3(viewMatrix)` |
| `Karte` hydrology early-exit & coarse BFS | High | domain | Fixed | Sampled hydrology before `e <= -0.95` exit; full-res `1024×1024` BFS |
| `Tomarak Vulkangebirge` snow cap | Low | infra | Noted | Vertex-color `isPaintedSnow` still leaves white cap on Tomarak; visual non-blocker, noted in PR body |
| `Perspektive` ~2px edge touch on wide realm badge | Low | ui | Noted | Unclipped with `Shadia` (`s5-01`), barely touches pill edge when `Ebenen` reads `Raudanor` (`s5-03b`) |
| Stack-migration contracts | Info | qa | Fixed | Refreshed `infra-world`, `mig-002.json`, and rendered issue contracts |
