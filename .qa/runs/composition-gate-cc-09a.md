# Composition Gate — cc-09a

- HEAD_SHA: 532db73b458ae8e86434e4827d4de6148f10e777
- BASE_SHA: 035eac06d790b964663604da5fc036ad69ad83ab
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + visual QA against all 4 `v4 clean` turnaround references)
- Deferred integration: None for CC-09A scope (starter outfits as removable 3D wearables follow in Slice 4 `feat/cc-09b-terra-cona-4-starter-outfits-wearables`; male master VRM upper-chest profile & forward orc tusks tracked as Low/Info master-VRM follow-up)

## Event
CC-09A baut die 4 charakteristischen Terra-Cona-Frisuren als mehrlagige 2K-CC0-Hair-Cards (`short/feminine`, `buzz-undercut/*`, `dwarf-braids/*`, `topknot/*`) mit glattem Polar-Dome-Scalp-Cap und abgerundeten 6-seitigen Zopf-Kernen, bäckt die symmetrischen zwergischen Arm- & Halsrunen (`dwarven-arms-neck-mask.png`, `1024×1024`, `CC0-1.0`), verdrahtet Streak-Tinting & Body-Tattoo-Compositing (`AvatarBodyTattooCache`, `RuneTattooPatternSelect`), ersetzt die alten Porträts durch 4 frische `512×512`-WebP-Porträts (`mira-kelisan`, `oren-vandark`, `brenna-steelsong`, `selino-drae`) und aktualisiert `reference-character-avatars.ts` inkl. zerstörungsfreiem Slice-2-Backfill.

## Hop chain
`scripts/blender/{hair_card_builder,build-avatar-content-pack,bake_body_tattoo_maps}.py` + `scripts/blender/compact-cc03-glbs.mjs` (`17` Hair-Card + `3` Beard-Card GLBs `479.7–624.9 KiB <= 700 KiB`, `28` hair + `15` beard `.mhclo` untouched, total `51.58 MB`; `dwarven-arms-neck-mask.png` `33.7 KB` `CC0-1.0`) → `src/domains/character/{avatar/{creator-style-catalog,creator-style-contract,index}.ts,use-cases/sagatree-native-pregen-portraits.ts}` → `src/infrastructure/solavis-engine/{canvas-mask-compositor,index}.ts` (`SolavisCanvasMaskCache`) → `src/infrastructure/character/avatar/{avatar-creator-shader-body-tattoos,avatar-creator-shader-hair,avatar-creator-shader-runtime}.ts` → `src/app/character/avatar/{AvatarSkinLayersPanel,RuneTattooPatternSelect}.tsx` + `src/lib/i18n/locales/{de,en}/editors.ts` → `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/{reference-character-avatars,index}.ts` (non-destructive Slice-2 backfill overwriting top-level `hair_style`/`face_features` ONLY for exact unmodified Slice-2 snapshots) → Library & Character Editor UI (`public/assets/avatars/thumbs/portraits/{mira-kelisan,oren-vandark,brenna-steelsong,selino-drae}.webp`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple owners each receive independent starter avatars (`short`, `buzz-undercut`, `dwarf-braids` + freckles + `dwarven-arms-neck`, `topknot`, all `clothing: 'none'`) without cross-owner leakage or shared mutable state. | `buildReferenceCharacterAppearance()` returns `structuredClone` payloads scoped to the calling `ownerUserId`; `isUnmodifiedLegacyReferenceAvatar()` checks prototype-safe `hasOwnProperty` against frozen Slice-2 canonical JSON signatures and never overwrites user-customized avatars. | pass |
| Invalid/missing | Invalid/prototype `patternId` values, symlinks, out-of-bounds CLI `--size`, missing portraits, or transient tattoo mask fetch failures must fail safely without corrupting state or permanently disabling rendering. | `validateAvatarCreatorStyle()` strips unknown/`__proto__`/`constructor`/`toString` `patternId`s (`cc-09a` self-test); `bake_body_tattoo_maps.py` rejects symlinks, invalid `--size`, and unknown flags; `AvatarBodyTattooCache` clears `failed` on `reset()`, guards races with `loadToken`, and clears `onload`/`onerror`. | pass |
| Two consumers / crash | `AvatarCreatorShaderRuntime` & `CharacterStudioSolavisLookController` consume `Hair_Card_Streak_Tintable` (tinted) while keeping `Hair_Brass_Ring`/`Hair_Cord_Band` (`OPAQUE`, untinted), syncing `dwarf-braids` cores/bands via `_assign_long_hair_weights()`, and rendering all 4 fresh WebP portraits across both Library and Character Editor without leaking GPU/DOM resources. | `cc-04..cc-09a` (12/12 self-tests), `asset-license-inventory-check` (`uncleared=0`, `913` assets), `server self-test` (3/3), and Playwright E2E (`cc-09a-terra-cona-4-hero-looks.spec.ts` + `terra-cona-4-heroes.spec.ts`, verifying all 4 portrait slugs decoded + HTTP 200 for all 4 hair GLBs & tattoo mask, 0 console/HTTP/page errors) all PASS. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| rig: `dwarf-braids` core/band skinning desync | high | `scripts/blender/hair_card_builder.py:1295` | `_assign_long_hair_weights()` only matched `*_Streaks`, leaving `_braid_cores` and `_braid_bands` rigid on `head`. | done: extended suffix check to `("_Streaks", "_braid_cores", "_braid_bands")` and rebuilt `dwarf-braids/{3}`. |
| licensing: `ERROR:ENOENT` + tattoo mask misclassified | high | `docs/licensing/asset-inventory.json`, `asset-classification-rules.json` | Deleted portraits stayed in git index; `tattoo-maps/` fell through to catch-all Meshy rule. | done: `git rm --cached` deleted portraits, added `species-master-tattoo-maps-cc0` rule, regenerated (`uncleared=0`). |
| backfill: stale top-level `hair_style`/`face_features` | medium | `provision_auenwelt_test_saga/index.ts:332` | `{ ...refAppearance, ...existingApp }` kept old Slice-2 top-level fields over upgraded avatar. | done: spread `{ ...existingApp, ...refAppearance, avatar: refAppearance.avatar }` on exact unmodified Slice-2 match. |
| ui: body tattoo panel showed unused face controls | medium | `AvatarSkinLayersPanel.tsx` | Custom upload/draw pad/transform sliders stayed enabled and focused `'face'` for `dwarven-arms-neck`. | done: gated behind `!isBodyTattoo` and routed opacity focus to `'full'`. |
| i18n: dynamic template key flagged unused | low | `RuneTattooPatternSelect.tsx` | `i18n-02` scans literal `t('...')` keys only. | done: replaced with explicit literal `t(...)` branches. |
| test: portrait timing & assertion gaps | medium | `e2e/cc-09a-terra-cona-4-hero-looks.spec.ts` | Fixed `waitForTimeout` raced image decode and skipped slug/HTTP-200 checks. | done: switched to `expect.poll` per canonical slug + asserted HTTP 200 for all 4 hair GLBs & tattoo mask. |
| boundary: tattoo compositor outside Solavis public API | high (Codex P1 `5082535614`) | `src/infrastructure/solavis-engine/canvas-mask-compositor.ts`, `avatar-creator-shader-body-tattoos.ts` | Reusable 2D alpha-mask loader/compositor was initially written directly inside the character adapter. | done: moved `SolavisCanvasMaskCache` + `SolavisMaskCompositeLayer` into `solavis-engine` exported via `index.ts`; character adapter delegates through the public barrel (`532db73b4`). |

## Skip reason
n/a

## Notes
- 100 % `CC0-1.0`, `0` Meshy credits, `uncleared=0` (`913` assets, `cleared=494`).
- Zero edits under `src/app/world/atlas/**`, `src/infrastructure/world/atlas-three/**`, `src-tauri/**`, or `.github/workflows/**`. `src/infrastructure/solavis-engine/` only adds the reusable `canvas-mask-compositor.ts` helper exported via `index.ts`.
- Known non-blocking pre-existing master-VRM observations (Info/Low, outside Slice 3 hair/tattoo scope): male master VRM upper-chest protrudes in side profile on Oren/Selino (covered by Slice 4 outfits); `Orc_Tusks` sit slightly forward in side profile; `dwarven-arms-neck-mask.png` is baked on `feminine` UV (`fem vs masc iou=0.241` due to thin-line shifts).
