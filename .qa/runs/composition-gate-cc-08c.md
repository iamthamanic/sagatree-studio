# Composition Gate — cc-08c

- HEAD_SHA: pending-commit
- BASE_SHA: 9f88f406f
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + fail-closed visual screenshot QA)
- Deferred integration: None for CC-08C scope (completes CC-08A → CC-08B → CC-08C character trilogy)

## Event
CC-08C trennt Hörner & Kopf-Traits (`horns-small`, `horns-curved`, `horns-ram`, `antennae`) vollständig aus dem `ears`-Slot, zeigt die 5 Live-Ohren-Regler direkt unter den Ohren-Presets, ersetzt das statische clippende `earring`-GLB durch ein multi-slot Vertex-/Bone-geankertes Piercing-Studio (12 Ohr-/Gesichts-Slots, max. 16) und entschärft die rote `Fit-Range`-Sperre auf regulären Slider-Werten (`[-1.0, 1.0]`, weiterhin fail-closed bei Versions-Mismatch / `NaN` / OOB / Prototype-Keys).

## Hop chain
`src/domains/character/avatar/{piercing-contract,creator-style-catalog,creator-style-contract,fit-range-contract,starter-wardrobe-manifest-v1,index}.ts` (pure contracts: 12 piercing slots, `MAX_AVATAR_PIERCINGS=16`, prototype-safe IDs, `horns` tilt `[-35, 35]`, `PRIMARY_BOUNDS=[-1, 1]`) → `src/infrastructure/character/avatar/{trait-asset-allowlist,avatar-horn-style-runtime,avatar-modular-traits-runtime,avatar-piercing-runtime,character-studio-model-helpers,character-studio-runtime}.ts` (rest-pose `headRestInv` horn pivot with idempotent double-attach fix + `prepareHornCloneMaterials` before `onSlotMounted`, `Body_Base` deformed-vertex + bone-transform piercing anchors with `restEyeSpan` offsets & in-place GPU buffer diffing, static `earring` GLB retired) → `src/app/character/avatar/{AvatarHornStudioPanel,AvatarPiercingStudioPanel,AvatarEarsMorphSubpanel,AvatarTraitPanels,AvatarCreatorStylePanels,AvatarFitRangeNotice,MorphSliderField}.tsx` + `src/app/character/avatar/icons/{style-slider-icons.ts,LookSliderIcon.tsx}` (`112` valid SVGs, `idPrefix="ears-panel"`, `>=44px` `MorphUnitToggle`, `legacyAccessoryTraitId` forwarding, localized notices) → `src/app/character/edit/{CharacterEditor,useCharacterAvatarEditor,characterAvatarEditorHelpers,characterAvatarEditor.types}.ts` (`handleFaceMorphPatch` functional update, `migrateLegacyHornStyleFromEars`, LOC caps respected: `CharacterEditor.tsx` `979<=981`, `useCharacterAvatarEditor.ts` `920<=928`, `avatar-modular-traits-runtime.ts` `992<=993`, `character-studio-runtime.ts` `990<=991`, `creator-style-contract.ts` `794<=800`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / simultaneous slots | Elfenohren + `horns-ram` (Gold-Bronze, Tilt) + 5 gleichzeitige Ohr-/Gesichts-Piercings (`ear_lobe`, `ear_helix`, `nose_septum`, `eyebrow`, `lip_snakebites`) + Duplikat-Stacking & Entfernen. | `e2e/cc-08c-ears-horns-piercings-fitrange.spec.ts` + visuelle Screenshot-Abnahme (`0` Wangen-Clipping, symmetrische `lip_snakebites`, klares `ear_lobe`/`ear_helix`). | pass |
| Invalid / legacy / missing | Prototype-Keys (`__proto__`, `constructor`), `NaN`, ungültige Slots, >16 Piercings, Legacy `traits.accessory === 'earring'`, Legacy `traits.ears === 'horns-*'`, Versions-Mismatch. | `cc-08c` Self-Test (`5/5`, inkl. echtem `THREE.Bone`-Transform & Horn-Pivot-Lifecycle) + `avatar-fit-range-check.mjs` gegen echtes Domain-Modul. | pass |
| Two consumers / modes | DE & EN Locale, `cm`/`%` Unit-Toggle im Ohren-Subpanel, Max-Body-Slider ohne rote `Fit-Range`-Sperre, Regression `cc-01`/`cc-03`/`cc-05b`/`cc-06`/`cc-08b`/`ce-02`. | `7/7` E2E-Specs + `cc-05b` E2E grün (`0` Console-/Page-Errors), `4,097` DE/EN-Keys (`i18n-02-parity-drift-check`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| horn: double-attach orphan pivot | high | `avatar-horn-style-runtime.ts` | Zweites `attachHornPivotToClone()` entfernte `prev.pivotBone`, fand danach aber `'head'` nicht mehr im ersetzten Skeleton. | done: Frühes Return bei `prev.pivotBone.parent === hostHeadBone`; Restore auf `hostHeadBone` + `origHeadInv` bei Re-Parenting; per Self-Test bewiesen. |
| piercing: legacy earring unforwarded | high | `CharacterEditor.tsx` → `AvatarCreatorStylePanels.tsx` → `AvatarPiercingStudioPanel.tsx` | Prop `legacyAccessoryTraitId` war deklariert, aber nicht durchgereicht. | done: Durchgereicht und über `resolveEffectiveAvatarPiercings()` editier-/entfernbar gemacht. |
| morph: stale closure in ear patch | high | `CharacterEditor.tsx` → `useCharacterAvatarEditor.ts` | Inline-Spread `{ ...avatarMorph, face: ... }` konnte parallele Updates überschreiben. | done: Funktionales `handleFaceMorphPatch()` (`setAvatarMorph((prev) => ...)`). |
| a11y: duplicate DOM IDs & slider labels | high | `AvatarEarsMorphSubpanel.tsx`, `MorphSliderField.tsx`, `AvatarPiercingStudioPanel.tsx` | Ohren-Subpanel teilte `id="morph-ear*"` mit Face-Accordion; 6 Piercing-Slider ohne `aria-label`. | done: `idPrefix="ears-panel"`, `MorphUnitToggle` (`>=44px`), vollständige `aria-label`s auf Slidern, Gruppen, Add-/Remove-Buttons. |
| loc: `useCharacterAvatarEditor.ts` 960 | medium | `useCharacterAvatarEditor.ts` | Neue Handler brachten die Datei über Baseline `928`. | done: `migrateLegacyHornStyleFromEars` ausgelagert & Setter-Map genutzt → `920 <= 928` LOC. |
