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
- Source: `chore/deep-clean-s2-dornhain-cutover`
- Note: Renamed `public/auenwelt/` → `public/terra-cona/` (178 files, `40.95 MiB`) and `server/src/application/auenwelt-provision/` → `server/src/application/terra-cona-provision/`; deleted `dornhain-default-world-mirror.ts` (20,027 LOC), Dornhain bootstrap seeders, 24 superseded Dornhain E2E specs (+ snapshots), and 21 superseded ATL2/ATL3/Dornhain scripts; switched `ensure-starter` fallback and `atlas-product.spec.ts` to Terra Cona.
