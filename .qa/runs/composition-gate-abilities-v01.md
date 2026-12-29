# Composition Gate — abilities-v01

- HEAD_SHA: pending-commit
- BASE_SHA: 54735832e
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + visual screenshot QA)
- Deferred integration: Server-side full catalog-ID cross-check against `catalog-v01.data.json` (tracked as Low/Tech-Debt due to `node --experimental-strip-types` JSON/extensionless import constraint); world-setting enforcement & combat action gating deferred to play slices.

## Event
Import des vollständigen SagaTree-Core-Fähigkeitskatalogs `v0.1-playtest` (`5` feste Archetyp-Kernfähigkeiten, `150` wählbare Fähigkeiten, `75` optionale Entwicklungspfade, `450/450` Setting-Varianten für `fantasy` / `modern` / `scifi`) inkl. abwärtskompatibler `SagaTreeProfileDto`-Erweiterung, fail-closed Client-/Host-Validierung und DE/EN-Fortschrittspanel (`CharacterAbilitiesPanel`).

## Hop chain
`src/domains/rules/sagatree/abilities/{catalog-v01.data.json,types.ts,catalog.ts,resolver.ts,index.ts}` (pure domain catalog + eligibility/slot/path resolver, re-exported via `src/domains/rules/sagatree/index.ts`) → `src/domains/character/domain/{character.entity.ts,sagatree-profile.entity.ts}` + `src/domains/character/use-cases/{normalize-character.ts,assert-character-persistence.ts}` (optional backward-compatible fields, fail-closed `assertValidSagaTreeAbilityPersistence`) → `server/src/modules/character/internal/character-sheet-store.ts` (self-contained fail-closed `isValidAbilityBuildShape()` returning `'invalid-ability-build'` → HTTP 400 on malformed version/setting/slot/duplicate IDs) → `src/app/character/progression/{AbilityCatalogCard.tsx,CharacterAbilitiesPanel.tsx,index.ts}` + `src/app/character/edit/{useCharacterAbilityBuild.ts,CharacterEditor.tsx,characterEditorHelpers.ts}` (6th `values` sub-tab `abilities`, `handleRulesetChange` reset, level-downgrade slot pruning, DE/EN i18n `4,150` keys, Phosphor icons, Radix UI, `>=44px` touch targets).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| Catalog integrity & prerequisites | `5` core, `150` selectable (`10×5×3`), `75` paths (`25×3`), `450/450` setting variants, rank prerequisites (`minLvl`/`minLower`), `core-*` counts toward archetype `minLower`. | `scripts/sagatree-abilities-v01.self-test.mjs` (`5/5`). | pass |
| Invalid / legacy / downgrade | Malformed `abilityCatalogVersion`, invalid setting, odd/out-of-range slots, duplicate picks, `NaN`, non-plain objects, level downgrade pruning, ruleset switch reset, legacy profiles with absent ability fields. | `assertValidSagaTreeAbilityPersistence`, `isValidAbilityBuildShape()`, `useCharacterAbilityBuild.ts` slot pruning, `handleRulesetChange` reset. | pass |
| Two locales & browser flow | DE/EN UI parity (`4,150` keys, 0 missing/unused), core card + recommended path apply + slots 2/4/6 + setting toggle (`fantasy`/`modern`/`scifi`) + save/reload persistence + catalog search + zero overlap. | `e2e/sagatree-abilities-v01.spec.ts` against live Node/SQLite host + `i18n-02-parity-drift-check.self-test.mjs`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| host: unvalidated ability build payload | high | `server/src/modules/character/internal/character-sheet-store.ts` | Client-only validation allowed arbitrary JSON in `abilityChoicesByLevel` / `abilitySetting`. | done: Added self-contained `isValidAbilityBuildShape()` in `createOwned` & `updateOwned` returning `'invalid-ability-build'` → HTTP 400. |
| types: numeric `range` in catalog data | high | `src/domains/rules/sagatree/abilities/types.ts` | Raw catalog entries mix string & number ranges. | done: Widened `range` to `string | number`. |
| state: stale slots on level downgrade / ruleset switch | high | `useCharacterAbilityBuild.ts`, `CharacterEditor.tsx` | Lowering level or switching ruleset left obsolete slot picks active. | done: Pruned slots above current level and reset ability build in `handleRulesetChange`. |
| a11y/ui: wrapping, WCAG contrast, focus ring, localized enums | medium | `CharacterAbilitiesPanel.tsx`, `AbilityCatalogCard.tsx` | Narrow containers clipped setting toggles; `opacity-85` reduced contrast; raw DE `actionType` leaked in EN. | done: Flex-wrap badges/toggles, container-query `TabsList`, removed `opacity-85`, added `ring-offset-2`, `ACTION_TYPE_LABEL_KEYS`, semantic `accent` tokens. |
| e2e: global `listbox` selector | low | `e2e/sagatree-abilities-v01.spec.ts` | Permanent `listbox "Species-Vorlagen"` exists on the character editor page. | done: Scoped check to `ability-filter-source` `aria-expanded="false"` and `[data-slot="select-content"]` count `0`. |
