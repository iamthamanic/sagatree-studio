# SagaTree Wiki Log

Append-only chronological record. Tags: `ingest`, `decision`, `fix`, `lint`.

## [2026-12-25] ingest | Bootstrap Project Wiki from main @ b3a09dc60
- Updated: `docs/wiki/index.md`, `docs/wiki/architecture/atlas-3d-stack.md`, `docs/wiki/architecture/character-cc-pipeline.md`, `docs/wiki/architecture/aiberto-and-i18n.md`, `docs/wiki/decisions/design-tief-obsidian-and-style-c.md`, `docs/wiki/pitfalls/ci-and-testing.md`
- Source: `origin/main` @ `b3a09dc60` (PR `#1434`, Atlas S9 audit bugfixes)
- Note: Initialized project wiki alongside slimmed `AGENTS.md` (< 12 KB) to cut agent context load and keep cross-session architecture/pitfall context grounded in exact paths.

## [2026-12-25] fix | Sequential WebGL contexts in atlas-product.spec.ts & docs-only E2E fast-path
- Updated: `docs/wiki/pitfalls/ci-and-testing.md`
- Source: `scripts/stack-migration-db/atlas-product.spec.ts`, `scripts/ci-docs-only-check.mjs`, `.github/workflows/verify.yml`
- Note: Eliminated SwiftShader GPU contention between `ownerContext` and `playerContext` and added a fail-closed docs-only fast-path skipping the 8 Browser E2E shards on pure Markdown PRs.

## [2026-12-25] ingest | Calendar v10 (#1014) & safe dependency bumps
- Updated: `src/shared/ui/calendar.tsx`, `vite.config.ts`, `package.json`, `package-lock.json`
- Source: PR `#1442` (`eed846bad`)
- Note: Migrated Calendar to `react-day-picker` v10 (`^10.0.2`), removed stale v8 alias, bumped Tailwind `4.3.5` and `react-hook-form` `7.94.0`.

## [2026-12-25] ingest | Tauri 2 Desktop Alpha scaffold (#788)
- Updated: `docs/wiki/index.md`, `docs/wiki/architecture/desktop-tauri-alpha.md`
- Source: branch `feat/tauri-desktop-alpha-788` (`src-tauri/*`, `.github/workflows/desktop-release.yml`, `scripts/desktop-product-tauri.self-test.mjs`)
- Note: Added Tauri 2 3-OS desktop packaging, loopback Node/Hono sidecar, strict CSP, Ed25519 GitHub Releases updater config, and fail-closed Alpha Draft Release workflow; standalone `externalBin` host bundling tracked as `#788` follow-up.

## [2026-12-25] fix | Post-Feature 4-Skill Hardening Sprint (#1411, PRs #1438–#1440 + S4)
- Updated: `docs/wiki/architecture/atlas-3d-stack.md`, `docs/wiki/decisions/design-tief-obsidian-and-style-c.md`, `docs/wiki/pitfalls/ci-and-testing.md`
- Source: PR `#1438` (`099b4b58d`, `#667` closed), PR `#1439` (`08617f6a8`, `#1328` updated), PR `#1440` (`317585101`), Slice 4 (`feat/hardening-s4-e2e-ux-finish`)
- Note: Completed McCandless 7 security hardening, decomposed all 6 >2,000 LOC god-files under 2,000 LOC + removed 54 MB unreferenced assets, cut initial `index.js` by 60.6% (3,662 → 1,440 kB) and fixed 13 WebGL/media leaks, replaced `SagaMarketplaceIcon` with `H2 · Gilden-Portal`, eliminated the 46× HTTP 404 storm on 3D-Atlas `Spieleransicht` toggle via `isListScopeSynced` gating + non-retryable 403/404 handling, and verified end-to-end flows + Host Parity `#568` against Node/SQLite.

## [2026-12-25] fix | Character Quality Rescue PR 1 — Golden-Ref masters, pivot-safe species & 768px split UI
- Updated: `docs/wiki/architecture/character-cc-pipeline.md`
- Source: `fix/character-golden-ref-rescue-p1` (`scripts/blender/build-master-avatar.py`, `scripts/blender/build-avatar-content-pack.py`, `src/domains/character/avatar/mtoon-profile.ts`, `src/infrastructure/character/avatar/*`, `src/app/character/edit/CharacterEditor.tsx`)
- Note: Replaced vertical vertex morphs with pivot-safe species morphs + uniform `modelContainer.scale` stature scaling (0.00 mm eye-bone error, 113 shape keys, zero Dwarf/Halfling ribcage tearing), baked matte gray Golden-Ref underwear with aligned front sports-bra `neck_w`, sRGB skin-derived natural lips, and lower-lip orc tusks, tuned soft-real MToon / FOV 35 / 3-point studio lighting / relaxed hero idle pose, hardened `verify_cc0_mhclo()`, and shipped `@[768px]/editor:` 56/44 split-pane editor layout. Rebuilt 3 master VRMs (4.85–5.20 MiB) + 141 CC-03 GLBs (26.90 MiB).

## [2026-12-26] fix | Character Quality Rescue PR 2 — Hair/beard alpha strands, 7-species head k-NN & multi-zone CC0 PBR outfits
- Updated: `docs/wiki/architecture/character-cc-pipeline.md`
- Source: `fix/character-hair-outfits-rescue-p2` (`scripts/blender/prepare-cc03-textures.py`, `scripts/blender/build-avatar-content-pack.py`, `scripts/blender/compact-cc03-glbs.mjs`, `src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts`)
- Note: Added CC0-1.0 hair/beard alpha-strand pipeline (`alphaMode="MASK"`, `alphaCutoff=0.42`, numeric tangent-space normal validation rejecting `wild`/`buzz-undercut`/`zero-g-float` object-space maps, live sRGB tinting anchored so `Hair_Neon_Accent*`/`Beard_Gold_Ring`/`Beard_Cyber_LED` keep authored finishes, 9 opaque JPEG hair GLBs), upgraded `transfer_shape_keys_knn` to smooth `k=12` head-surface + long-tip bbox-affine blend (`sd_species_orc` present on 100% of hair/beard GLBs; rigid hair/beard accessories & procedural head-props use `head_affine_only`), replaced flat single-color outfits with multi-zone CC0 PBR `image/jpeg` `baseColorTexture` + `normalTexture` + scalar `metallicFactor`/`roughnessFactor` (`0` `metallicRoughnessTexture` maps), removed all detached floating waist torus rings, hardened path/symlink/atomic-write/fallback-alignment checks in pipeline scripts, and rebuilt & compacted 141 GLBs (`39.50 MiB` / `41,415,876 B`, max `672.20 KiB` <= `700 KiB`, `0` Meshy credits, `uncleared=0`).

## [2026-12-26] ingest | Deep-Clean Slice 1 — Remove ~394 MiB legacy avatars & migrate LiveAct checks
- Updated: `docs/wiki/architecture/character-cc-pipeline.md`, `public/assets/avatars/species/PROVENANCE.md`, `docs/licensing/asset-inventory.json`
- Source: `chore/deep-clean-s1-legacy-avatars` (`e2e/liveact-face-setup-e2e.spec.ts`, `scripts/liveact-face-*-check.mjs`, `scripts/species-template-gender-model-preview-check.mjs`, `scripts/test-gate.mjs`)
- Note: Deleted 19 legacy `human-*-quality-20260921-*` / `human-preview-lod-v1*` files (`public/` `504.00 MiB` → `110.35 MiB`), 5 `scripts/liveact-423-*` scripts, and `scripts/toonlab-compatibility-spike-check.mjs`; migrated LiveAct checks and the stripped-GLB E2E fallback test to CC-01 master VRMs (`uncleared=0`, `584` tracked media assets).

## [2026-12-26] ingest | Deep-Clean Slice 2 — Dornhain bootstrap cutover & `auenwelt` → `terra-cona` folder rename
- Updated: `docs/wiki/pitfalls/ci-and-testing.md`, `server/src/bootstrap/create-host.ts`, `server/src/application/project-infra/index.ts`, `scripts/stack-migration-db/{product-run.mjs,atlas-product.spec.ts}`, `e2e/helpers/atlas-host.ts`, `e2e/atl4-l01-atmosphere.spec.ts`, `scripts/browser-e2e-shard.mjs`, `scripts/test-gate.mjs`
- Source: `chore/deep-clean-s2-dornhain-cutover` (PR `#1447`, `3dd4f9f48`)
- Note: Renamed `public/auenwelt/` → `public/terra-cona/` (178 files, `40.95 MiB`) and `server/src/application/auenwelt-provision/` → `server/src/application/terra-cona-provision/`; deleted `dornhain-default-world-mirror.ts` (20,027 LOC), Dornhain bootstrap seeders, 24 superseded Dornhain E2E specs (+ snapshots), and 21 superseded ATL2/ATL3/Dornhain scripts; switched `ensure-starter` fallback and `atlas-product.spec.ts` to Terra Cona.

## [2026-12-26] refactor | Deep-Clean Slice 3 — 800-LOC Ratchet Gate & split 32 god-files under 1,000 LOC
- Updated: `.qa/loc-ratchet.json`, `scripts/loc-ratchet-check.mjs`, `scripts/loc-ratchet.self-test.mjs`, `scripts/architecture-boundary-check.mjs`, `src/**`, `server/src/**`
- Source: PR `#1448` (`88b0b5547`)
- Note: Enforced hard `800` LOC cap for new product files under `src/` and `server/src/` (`.qa/loc-ratchet.json`: `65` pinned files, `>1,000`: `52 → 20`, `>1,200`: `35 → 3` generated/retiring only, `0` handwritten `>1,200`). Decomposed all 32 handwritten product files `>1,200` LOC into 118 sibling files (`<=739` LOC), updated 29 literal-probe scripts, and refreshed `mig-002.json` / `stack-migration-issue-contracts`.

## [2026-12-26] chore | Deep-Clean Slice 4 — Align merge-gate with Ruleset `25743850` & close `#1328`
- Updated: `.qa/merge-gate.yaml`, `.github/workflows/{ecc-merge-gate,stack-migration-baseline,stack-migration-pocs}.yml`, `scripts/test-gate.mjs`, `scripts/mig-602-ci-quality-gates.self-test.mjs`, `docs/wiki/pitfalls/ci-and-testing.md`
- Source: PR `#1449` (`c839f6085`), Issue `#1328` (`CLOSED`)
- Note: Removed `Actual RLS regression canary` and `RPC source regeneration and migration contracts` from `.qa/merge-gate.yaml` (`8` required checks remain), removed `rls-canary` job, deleted `stack-migration-contracts.yml` and 5 pure legacy-Supabase scripts (`+12 / -461` LOC), re-wired `gate-04/check.mjs --check` into `stack-migration-pocs.yml`, and documented read-only retention of `archive/supabase-legacy/` (`1.58 MiB`, zero `src/`/`server/` runtime refs, still fixture for `GATE-01`/`GATE-04`/`PostgreSQL baseline`/licensing/102 `test-gate` scripts).

## [2026-12-26] docs | Deep-Clean Slice 5 — Wiki sync & local worktree audit
- Updated: `docs/wiki/index.md`, `docs/wiki/log.md`, `docs/wiki/architecture/atlas-3d-stack.md`, `docs/wiki/architecture/character-cc-pipeline.md`, `docs/wiki/pitfalls/ci-and-testing.md`
- Source: `docs/deep-clean-s5-wiki-and-hygiene`
- Note: Synced exact post-Deep-Clean metrics (`public/` `110.35 MiB`, `public/assets/avatars/` `54.83 MiB`, `public/terra-cona/` `40.95 MiB`, `archive/supabase-legacy/` `1.58 MiB`, 44 `atlas-three/*` modules / `18,729` LOC, `.qa/loc-ratchet.json` `65` pinned / `20 > 1,000` / `3 > 1,200`). Audited all 6 non-main local worktrees — preserved all 6 (`sagatree-auenwelt`: 9 ahead; `sagatree-lorekeeper`: 29 ahead; `sagatree-wt-hub-embed`: 13 dirty; `sagatree-wt-mig001`: 25 ahead + 1 dirty; `sagatree-wt-preview-atlas` & `sagatree-wt-preview-main`: active preview worktrees with dirty data).

## [2026-12-26] chore | Post-Deep-Clean Release-Readiness & `@playwright/test` `1.65.1`
- Updated: `package.json`, `package-lock.json`, `src/app/world/atlas/WorldAtlasWorkbench.tsx`, `src/app/world/atlas/unified/useAtlasThreeTerraConaLifecycle.ts`, `docs/wiki/pitfalls/ci-and-testing.md`, `docs/wiki/log.md`
- Source: `chore/post-deep-clean-release-readiness` (PR `#1451`, supersedes PR `#1323`)
- Note: Bumped `@playwright/test` to exact `1.65.1` (`playwright` / `playwright-core` `1.65.1`; `audit high+=0`), fixed the `terra-cona-city-interiors.spec.ts:297` return-to-city building restore race (`editor.map?.id === pendingBuildingRestore.mapId` guard in `WorldAtlasWorkbench.tsx:801` + `150 × 100ms = 15s` poll budget in `useAtlasThreeTerraConaLifecycle.ts:119`), and verified `npm run checks`, `npm run check:docs-runtime-drift`, `npm run test-gate`, and targeted 6-journey isolated-host E2E (`6/6` PASS in `2.0m`, `55ms` sync). `desktop-release-readiness.mjs` reports `ready: true, blockers: []` (0 workflow runs yet; `#788` open pending `externalBin`, 3-OS `dry_run=false` run, Ed25519 keys & owner sign-off).

## [2026-12-26] feat | CityBlueprintV1 Integration (PR `#1452`, PR `#1453`, PR 3)
- Updated: `src/domains/world/city-blueprint/*`, `public/assets/city-blueprints/**`, `src/infrastructure/world/city-blueprint/*`, `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-*.ts`, `src/app/world/atlas/city-blueprint/*`, `src/app/world/atlas/unified/{UnifiedAtlas3dSurfaceControls,UnifiedAtlasEditor}.tsx`, `src/lib/i18n/locales/{de,en}/editors.ts`, `e2e/city-blueprint-atlas.spec.ts`, `docs/wiki/architecture/atlas-3d-stack.md`
- Source: PR `#1452` (`df667eb7e`), PR `#1453` (`b017f2a1e`), branch `feat/city-blueprint-v1-2d-stadtplan-ui`
- Note: Shipped world-agnostic `CityBlueprintV1` domain + 207 compact Terra Cona presets (`7.775 MB`, `ODbL-1.0` cleared, `uncleared=0`), lazy 3D Atlas layer (dry-land placement, lazy PBR `CanvasTexture`s, distance-sorted picking, `handleContextRestored()`), and adaptive 2D Stadtplan UI (`< 500` LOC per file, `UnifiedAtlasEditor.tsx` `925 <= 939` LOC, Retina Canvas2D, `Pergament/Nacht`, `1+3+5` switcher, 207-template Preset-Picker + custom generator, GM/Spieler Zero-Spoiler, `+Haus` street-snap, ODbL SVG export).

## [2026-12-26] feat | Real WebLLM Scholar + live streaming (`#1458`) & Lorekeeper UX overhaul
- Updated: `docs/wiki/architecture/aiberto-and-i18n.md`, `docs/wiki/architecture/lorekeeper.md`, `docs/wiki/index.md`
- Source: PR `#1458` (`34c6d2b1b`), branch `feat/lorekeeper-ux-overhaul-canvas-timeline-notes`
- Note: Shipped real lazy-worker `@mlc-ai/web-llm` inference + live token streaming across all 3 Aiberto tiers (`#1458`). Overhauled Lorekeeper with Radix `<Dialog>` article/event/note modals, zero native `<select>` elements across `src/app/lorekeeper/`, extracted whiteboard Canvas with 8 tools + SVG Bezier arrows + freehand polylines + entity links + undo/redo, always-visible Chronicle timeline axis, full DE/EN `workspace.ts` i18n, host PATCH/DELETE endpoints (split `lorekeeper-routes-canvas.ts`), and pruned `LoreWikiPane.tsx` from `.qa/loc-ratchet.json`.

## [2026-12-26] feat | Full-App DE/EN i18n Swarm Audit & Parity Gate
- Updated: `src/lib/i18n/locales/{de,en}/{shellHub,libraryItems,sagaSession,worldTools}.ts`, `src/lib/i18n/locales/index.ts`, `src/app/{shell,dashboard,marketplace,download,profile,library,items,look,npc-creature,media,rulesets,saga,project,session}/**`, `src/app/world/{item-catalog,map,npc-creature-catalog,places,profile-editor}/**`, `scripts/i18n-parity-and-audit-check.mjs`, `scripts/test-gate.mjs`, `.qa/loc-ratchet.json`, `e2e/i18n-swarm-en-audit.spec.ts`, `docs/wiki/architecture/aiberto-and-i18n.md`
- Source: branch `feat/i18n-swarm-full-app-audit`
- Note: Audited and localized 4 disjoint scopes (0 edits to `src/domains/**` or parallel-owned `character/`, `world/atlas/`, `ai-assistant/`, `lorekeeper/`), adding 2,580 new DE/EN keys (3,202 total across 10 namespaces). Updated 46 fail-closed contract scripts to resolve `t()` against DE locale dicts, pruned 2 stale LOC-ratchet entries (`NpcCreatureEditorScreen.tsx` 471 LOC, `FullCharacterSheetOverlay.tsx` 649 LOC), added `scripts/i18n-parity-and-audit-check.mjs`, and added visual Playwright EN audit `e2e/i18n-swarm-en-audit.spec.ts`.

## [2026-12-26] feat | CC-04 Real-Time PBR Master Character & CC-03 Fidelity Upgrade
- Updated: `src/domains/character/avatar/mtoon-profile.ts`, `src/infrastructure/character/avatar/{character-studio-lighting,character-studio-scene-ops,character-studio-runtime,mtoon-style-applier,avatar-creator-shader-materials,avatar-creator-shader-canvas,avatar-creator-shader-pbr-maps,avatar-creator-shader-runtime}.ts`, `scripts/blender/{prepare-master-textures.py,build-master-avatar.py,pack-master-avatars.mjs,prepare-cc03-textures.py,build-avatar-content-pack.py,compact-cc03-glbs.mjs}`, `public/assets/avatars/**`, `docs/wiki/architecture/character-cc-pipeline.md`
- Source: branch `feat/cc-04-aaa-character-fidelity` (Phase A `4aa09d32a` + Phase B `95c732796`)
- Note: 100% local `CC0-1.0` / `0` Meshy credits. Phase A added offline PMREM `StudioEnvironmentIblManager` (3 presets, `(0, 1.3, 0)` probe center, `resetForContextRestore()`, zero CDN HDRIs), `2048/1024` shadow frustum + `256×256` ground contact shadow, `MeshPhysicalMaterial` Skin/Lips/Nails/Eye upgrade (`originalMetalnessMap` cleared when `metallic > 0.01`, `opacity`/`normalMapType`/`userData` preserved, restore/disposal on `unbind()`), luminance-adaptive 3-zone facial tinting, and `512×512` Eye Studio v2 with clearcoat cornea & upper-lid AO. Phase B rebuilt all 3 master VRMs (`5.21`/`5.55`/`5.54 MiB`, `13,872` skin / `15,629` `Body_Base` / `16,440`–`17,773` all-mesh verts, `113` shape keys, `55` bones, `0.00 mm` eye error, Cycles 2K AO + exact triangle zone mask incl. `eyelids` + `subsampling=0` ORM + OpenGL `+Y` normal `corr_y > 0`, `512×256` alpha-strand eyelashes) and all 141 CC-03 GLBs (`40.81 MiB` / `42,797,532` B, max `693.75 KiB <= 700 KiB`, OpenGL `+Y` tileable anisotropic procedural normals, `0` white `[1,1,1]` sheen washouts, `align4` fallback bufferLength, `uncleared=0`).

## [2026-12-26] feat | Issue #1429 Character Effects (Selective Bloom, SSS, Secondary Motion, HDR Seams)
- Updated: `src/infrastructure/character/avatar/{character-studio-postfx,avatar-creator-shader-sss,avatar-secondary-motion-runtime,character-studio-scene-ops,character-studio-model-helpers,character-studio-runtime,avatar-modular-traits-runtime,avatar-creator-shader-pbr-maps}.ts`, `src/infrastructure/look/{look-runtime-types.ts,adapters/host-mtoon-look-adapter.ts}`, `scripts/blender/{build-avatar-content-pack.py,compact-cc03-glbs.mjs}`, `scripts/{cc-04-character-effects-check.self-test.mjs,test-gate.mjs}`, `public/assets/avatars/**`, `docs/wiki/architecture/character-cc-pipeline.md`
- Source: branch `feat/cc-04-aaa-character-fidelity`
- Note: Closed `#1429` character effects (`#2, #3, #4, #5, #6, #9, #11, #12, #17, #26`). Added `CharacterStudioPostFx` (`EffectComposer`/`UnrealBloomPass`/`OutputPass`, `setEnabled()`, single-DPR `setPixelRatio`, software/reduced-motion/context-loss bypass) wired into `host-mtoon-look-adapter.ts` (replaced `no-op`), hue-preserving backlit SSS shader + luminance-scaled Fresnel rim (`#6`/`#9`), vertex-shader secondary motion (`#17`, `SkeletonUtils` shared-material uniform reuse, `Void_Seam_HDR` synced, zeroed on `prefers-reduced-motion`), and HDR emissive seams (`#26`, `3.14–4.80`) on `void-cloak` & all 5 cyberware props (`141` GLBs `41.00 MiB` / `42,995,996` B, max `693.75 KiB`). Fixed `measure_landmarks()` depsgraph evaluation (`neural-lace` `-12.0 mm` on all 3 variants), `jaw-plate` LED protrusion (`+5.20 mm`), `void-cloak` KDTree seam snapping, manifold `cranial-ports` rings, and preserved PBR coverage bullet in `compact-cc03-glbs.mjs`.

## [2026-12-26] feat | Solavis Engine v1 (`#1461`) — Shared Web 3D core & boundary enforcement
- Updated: `src/infrastructure/solavis-engine/{index,engine,quality,ibl,postfx,pbr}.ts`, `src/infrastructure/world/atlas-three/{atlas-three-runtime,atlas-three-ibl,atlas-three-postfx,atlas-three-runtime-shaders}.ts`, `src/infrastructure/character/avatar/{character-studio-runtime,character-studio-lighting,character-studio-postfx}.ts`, `src/app/items/workbench/ItemModelPreviewRuntime.ts`, `src/app/world/atlas/unified/AtlasSpatialViewport.tsx`, `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts`, `scripts/architecture-boundary-check.mjs`, `scripts/solavis-01-engine.self-test.mjs`, `AGENTS.md`, `.cursor/rules/sagatree.mdc`, `docs/architecture/solavis-engine.md`, `docs/wiki/{index,architecture/solavis-engine}.md`
- Source: branch `feat/solavis-01-engine-v1` (closes `#1461`)
- Note: Consolidated every `THREE.WebGLRenderer`, `THREE.PMREMGenerator`, and `EffectComposer` instantiation across `src/` into zero-React `src/infrastructure/solavis-engine/` (`index.ts` barrel only). Added `checkSolavisEngineBoundaries` to `architecture-boundary-check.mjs` blocking raw renderer/PMREM/composer constructors outside `solavis-engine`, private sub-imports, and React/app/server imports inside it. Verified `0` Critical/High findings in `.cursor` via `ecc-agentshield`.

## [2026-12-27] feat | Solavis Audio (`#1462`) — 3D spatial 4-layer atmosphere mixer & LiveKit ducking
- Updated: `src/infrastructure/solavis-engine/{audio,audio-presets,audio-types,index}.ts`, `src/infrastructure/world/atlas-three/{atlas-three-runtime-fx,atlas-three-runtime-loop,atlas-three-runtime}.ts`, `src/app/world/atlas/unified/AtlasThreeAtmosphereAndSearch.tsx`, `scripts/{architecture-boundary-check,solavis-02-audio.self-test,test-gate}.mjs`, `docs/architecture/solavis-engine.md`, `docs/wiki/architecture/solavis-engine.md`
- Source: branch `feat/solavis-02-audio` (closes `#1462`)
- Note: Added zero-React `SolavisAudio` enforcing the hard 4-layer sound budget (`1` base + `0–2` env + `0–1` focal, oldest-slot eviction), lazy `THREE.AudioListener`/`THREE.PositionalAudio` ownership, HRTF/`equalpower` panning, lowpass `BiquadFilterNode` occlusion (`20 kHz` ↔ `550 Hz`), 4 offline synthetic IR room acoustics presets bypassed in `lite`/`prefersReducedMotion`, 10 procedural generators (`0 KB` CDN), LiveKit voice-activity ducking (`4–6 dB`) strictly decoupled from `livekit-media-plane-adapter.ts`, autoplay unlock, mute/volume/visibility controls, and idempotent `dispose()`. Extended `checkSolavisEngineBoundaries` to forbid raw `AudioListener`/`PositionalAudio` outside `solavis-engine`.
