# Composition Gate — cc-07-golden-ref-mira-oren

- HEAD_SHA: d4c9b29e2241985fcee466a2afe20f197e432d04
- BASE_SHA: 896e32cd67829df3b1aae9d7512aed9e3c596892
- HOP_DIGEST: 9903c92ace88e9d26bba695416faf75ed95cdebbbe9790ac244a41514eda3897
- Date: 2026-12-28
- Verdict: CLEAR
- Acceptance tier: `host-integration-verified`
- Deferred integration: none (starter avatar provisioning, portrait resolver, Solavis look wiring, and Library UI all run live in `e2e/cc-07-golden-ref-mira-oren.spec.ts` and `scripts/auenwelt-provision.self-test.mjs`).

## Event
Starter provisioning (`provision_auenwelt_test_saga`) seeds or non-destructively backfills Golden-Ref `appearance.avatar` profiles for `tc-ch-mira-kell` and `tc-ch-oren-vask`; the Library resolves their `512×512` rendered WebP portraits and opens the Character Editor, where `CharacterStudioRuntime` mounts the opaque 3D-underwear master VRMs, sculpted reference hair/beard GLBs, and `SOLAVIS-06`/`SOLAVIS-05` look & telemetry hooks.

## Hop chain
`reference-character-avatars.ts` defines owner-scoped `SagaTreeAvatarCreatorStyleV1` + `SagaTreeAvatarMorphV1` payloads → `provision_auenwelt_test_saga/index.ts` writes on initial seed or backfills only when `appearance.avatar` is absent (never overwriting user edits to `appearance.avatar`, `name`, or `description`) → `sagatree-native-pregen-portraits.ts` maps `tc-ch-mira-kell`/`tc-ch-oren-vask` with `hasOwnProperty` guard to `public/assets/avatars/thumbs/portraits/{mira-kell,oren-vask}.webp` → `AvatarCanvas.tsx` & `CharacterStudioRuntime` consume `character-studio-solavis-look.ts` (strictly via `../../solavis-engine`) + `avatar-creator-shader-hair.ts` (`upgradedHairRoots` disposal, `matCache` per slot) → `window.__SAGA_STUDIO_TELEMETRY__()` exposes read-only frame/outline telemetry with identity-checked cleanup.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple owners/users each receive their own starter `tc-ch-mira-kell` and `tc-ch-oren-vask` rows without cross-owner writes or shared mutable avatar references. | `provision_auenwelt_test_saga` scopes inserts and non-destructive backfill strictly to the calling `ownerUserId`; `reference-character-avatars.ts` returns fresh cloned payloads per character row (`structuredClone`-safe plain objects). `AvatarCanvas` registers telemetry with identity-checked cleanup (`win.__SAGA_STUDIO_TELEMETRY__ === telemetryFn`). | pass |
| Invalid/missing | Existing character rows whose user deleted or customized `appearance.avatar` or renamed/edited fields must not have user edits clobbered; unknown portrait keys or prototype keys (`__proto__`, `constructor`, `toString`) must never resolve a portrait. | Backfill only attaches `appearance.avatar` when `appearance` is null/empty or lacks `avatar`, preserving `name`/`description` and any customized `appearance.avatar` (verified in `scripts/auenwelt-provision.self-test.mjs`). `sagatree-native-pregen-portraits.ts` uses `Object.prototype.hasOwnProperty.call(...)` (verified in `scripts/cc-07-golden-ref-mira-oren.self-test.mjs`). | pass |
| Two consumers / crash | Running provisioning twice or opening Library + Character Editor concurrently (or unmounting mid-load) must be idempotent with zero duplicated characters, leaked materials/outlines, or stale telemetry globals. | Repeated provisioning is idempotent (`characters: 8` unchanged). `CharacterStudioRuntime.dispose()` / `detachModel()` detaches `solavisLook` before `creatorShaderRuntime.unbind()`, restores/disposes all `upgradedHairRoots`, clears `cc03MaterialSnapshots`, and `AvatarCanvas` clears `__SAGA_STUDIO_TELEMETRY__` only when it matches its own closure. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| contract: `beardTraitId` clean-shaven | flag | `reference-character-avatars.ts` → Character Editor → Look tab | Explicitly setting `beardTraitId: ''` vs omitting could diverge across schema checks. | done: omitted `beardTraitId` on clean-shaven Oren Vask profile; verified in `auenwelt-provision.self-test.mjs`. |
| lifecycle: `MToon` toggle order (`M-4`) | Low | `avatar-modular-traits-runtime.ts` → `onSlotMounted` → `onHairRootMounted` | When legacy MToon toggle (`mtoonStyleEnabled`, default `false`) is enabled before mounting hair, `applyMtoonProfileToModel` runs before `registerAdditionalMaterials`. | tracked as Low follow-up; default path uses `solavisLook` (`mtoonStyleEnabled=false`) and `SOLAVIS-06` Soft-Toon safely skips `solavisHair`. |
| visibility: `mira-04` base-face capture | flag | `character-studio-runtime.ts` → `solavisLook.setCaptureSuspended` | Outline hulls could bleed into base-face capture if unsuspended before `restore*()`. | done: `setCaptureSuspended(false)` runs strictly last after all `restore*()` calls. |

## Skip reason
n/a

## Notes
- Forbidden paths (`src/infrastructure/solavis-engine/**`, `src/app/world/atlas/**`, `src/infrastructure/world/**`, `src-tauri/**`, `.github/workflows/**`): `0` diff lines vs `origin/main`.
- Stop-Rule honored: only `hair/short/masculine.glb`, `hair/short/feminine.glb`, and `beard/beard-full/masculine.glb` carry sculpted 3D strand geometry (`43` `.mhclo` hair + `17` `.mhclo` beards untouched).
- Licensing: `892` assets tracked (`cleared=473`, `uncleared=0`).
- Local gates verified on `39ec28371`: `npm run checks`, `npm run test-gate`, `auenwelt-provision.self-test.mjs`, `cc-07-golden-ref-mira-oren.self-test.mjs` (4/4), `liveact-face-human-repro-check.mjs`.
