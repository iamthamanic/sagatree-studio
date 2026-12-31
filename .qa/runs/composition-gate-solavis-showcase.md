# Composition Gate — solavis-showcase

- HEAD_SHA: 1ef810cb89851f9a0f3c2c1d13629037b02c10c9
- BASE_SHA: d77d1ca3877fff73405dc5adac6e12d692b557b4
- Date: 2026-12-31
- Verdict: CLEAR
- Acceptance tier: product-e2e-and-visual-verified
- Deferred integration: none (remaining Low/Info items documented transparently in PR summary: intentional `softwareWebGl` vs `showcaseTier` split for headless Desktop E2E, `disposeSharedShowcaseMaterialResources` singleton retention, non-chaining `onBeforeCompile` when applied prior to `soft-toon.ts`, `controlMode` mount-time binding, `fit_modular_garment.py` non-atomic export writes)

## Event
A user opens one of the 4 canonical Terra Cona heroes (`Mira Kelisan`, `Oren Vandark`, `Brenna Steelsong`, `Selino Drae`) in the Desktop Character Editor (`Dark` or `Light` theme) or on Mobile (`390×844` `Lite`), or switches `mtoonStyleEnabled` / lighting mode / `system` theme.

## Hop chain
`scripts/blender/fit_modular_garment.py --quality showcase` + `scripts/blender/compact-cc03-glbs.mjs --manifest` → 23 WebP+Meshopt LOD0 GLBs (`public/assets/avatars/showcase/**`, `77.69 MiB` / `81,463,232 B`, max `5,028.7 KiB <= 5 MiB`) → `src/infrastructure/character/avatar/trait-asset-allowlist.ts` (`SHOWCASE_HERO_MODULAR_PATHS`, `resolveModularShowcaseGlbUrl`) → `src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts` (dual-LOD fetch + silent `LOD1` fallback + `desiredUrl`/`assetUrl` cache separation + `failedShowcaseUrls`) → `src/infrastructure/character/avatar/avatar-showcase-materials.ts` (reversible `MeshPhysicalMaterial` upgrades, skipped on `lite`) → `src/infrastructure/character/avatar/character-studio-runtime.ts` + `character-studio-lighting.ts` + `character-studio-postfx.ts` + `mtoon-style-applier.ts` + `avatar-creator-shader-{pbr-maps,sss,canvas}.ts` → `src/app/character/avatar/AvatarCanvas.tsx` (`useTheme()` + `system` listener + non-clobbering telemetry) → `scripts/solavis-character-showcase.self-test.mjs` & `e2e/solavis-character-showcase.spec.ts` & `e2e/cc-11-s3-13slot-equipment-posture-bridge.spec.ts`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Switching heroes, themes (`dark`/`light`/`system`), or `mtoonStyleEnabled` upgrades/restores materials cleanly without leaks or clobbering sibling `AvatarCanvas` telemetry. | `applyShowcaseMaterialsToRoot` snapshots & restores originals per subtree; `AvatarCanvas.tsx` saves/restores prior `window.__SAGA_STUDIO_TELEMETRY__`; `system` theme subscribes to `matchMedia('change')`. | pass |
| Invalid/missing | Failed showcase fetch must fall back silently to `LOD1` without evicting the live `LOD1` template from cache or repeatedly refetching broken URLs; traversal/query/cross-worn URLs must never rewrite to `/assets/avatars/showcase/`. | `MountedSlot` separates `desiredUrl` from `assetUrl` (`loadedUrl`) so `evictCacheIfNeeded()` pins the live `LOD1` template; `failedShowcaseUrls` suppresses retry storms; `SHOWCASE_HERO_MODULAR_PATHS.has(rel)` blocks `..`, `?`, `#`, uppercase, and cross-variant paths (verified in `solavis-character-showcase.self-test.mjs`). | pass |
| Two consumers / crash | Desktop Editor loads 23/23 LOD0 showcase GLBs with Dark (`#0A1120`) & Light (`#ECE8DF`) studio rigs; Mobile `390×844` `Lite` (`#1552`) fetches `0` showcase GLBs with `pixelRatio <= 1`, `shadowMapSize <= 1024`, and `postFxEnabled === false`. | Desktop Playwright verified `23/23` unique HTTP 200 showcase paths, `failedNetwork: []`, `pageErrors: []`, `themeMode: 'dark' | 'light'`, visually inspected PNGs; Mobile `Lite` E2E passed (`32.8s`) with `showcaseRequests: []`, `78,841` tris (−48.4% vs Desktop `152,901`), `pixelRatio: 1`, `shadowMapSize: 512`, `postFxEnabled: false`, `0` errors; `cc-11-s3` E2E passed `5/5` (`3.6m`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| e2e: `addInitScript` reset Light theme | flag | `e2e/solavis-character-showcase.spec.ts` | `addInitScript` re-fired on every `page.goto` inside `openHeroInEditor()`. | done: set `localStorage` once post-login and asserted `themeMode === 'dark'` / `'light'`. |
| cache: fallback `assetUrl` eviction | flag | `avatar-modular-traits-runtime.ts` | Initial code stored `item.url` instead of `loadedUrl` on `MountedSlot`. | done: split `desiredUrl` vs `assetUrl: loadedUrl` and added `failedShowcaseUrls`. |
| shader: weave normal space mismatch & `METAL_RE` precedence | flag | `avatar-showcase-materials.ts` | Initial `onBeforeCompile` mixed tangent-space weave into view-space `normal`; `assetUrl` regex beat material name. | done: kept baked 2K normal pure (tileable weave only when unmapped with `repeat(18,18)`), checked material name before URL, copied full `MeshStandardMaterial` flags, cached `runeMap`, skipped transparent/cutout meshes. |
| budget: `applyAppearance` reset `shadowMapSize` to `2048` on `lite` | flag | `character-studio-runtime.ts` / `mtoon-style-applier.ts` | `applyAppearance()` called `applyMtoonProfileToScene` without `shadowMapSizeOverride`; `applyMtoonProfileToRenderer` forced `shadowMap.enabled = true`. | done: threaded `showcaseTier` through `resize()`, `applyAppearance()`, `applyMtoonProfileToRenderer()`, and `renderStudioFrame()` (`qualityAllowsPostFx`), and disposed `shadow.map` on resize. |
| security: `--manifest` path containment & `PROVENANCE.md` preservation | flag | `scripts/blender/compact-cc03-glbs.mjs` | Added `--manifest` without containment check; hardcoded `writeProvenance` template omitted showcase line. | done: enforced `realpath` containment + `.json`/`.glb` file checks and dynamic showcase bullet preservation. |

## Skip reason
n/a

## Notes
- `public/assets/avatars/showcase/`: `23` GLBs (`77.69 MiB` / `81,463,232 B`, max single `oren-brigandine/masculine.glb` `5,028.7 KiB <= 5 MiB`, `EXT_texture_webp` + `EXT_meshopt_compression`, `0` new Meshy credits). `LOD1` `traits/manifest.json` unchanged at `231` GLBs.
- `docs/licensing/asset-inventory.json`: `1,031` files (`cleared=612`, `uncleared=0`).
- `.qa/intake/edge-infra-contracts/` regenerated (`0 stale`); `.qa/evidence/stack-migration-prep/completion/mig-002.json` re-pinned to `inventory.json` SHA-256 `70973ba3b3349320dddf905ffa3578e1bcfdcfc061e0adff8fe7502a87bafce5`.
- Local gates passed: `lint`, `typecheck`, `vite build`, `architecture-boundary`, `comment-hygiene`, `i18n`, `licensing`, `solavis-character-showcase`, `solavis-06`, `cc-03`, `cc-09a`, `cc-09b`, `cc-10a`, `cc-10b`, `cc-11-s1`, `cc-11-s2`, `cc-11-s3`, Mobile `Lite` E2E (`1/1`), `cc-11-s3` E2E (`5/5`).
