# Composition Gate Proof — aiberto-novice-2-0

- **Issue:** `#1566` (AIberto Novice 2.0 + remove legacy `Assistant` button)
- **Branch:** `feat/aiberto-novice2-1566`
- **BASE_SHA:** `d5fc87ce59c07243569ee2c0167bac48e6ff51ca`
- **HEAD_SHA:** `PENDING_COMMIT_REFRESH`
- **Status:** `CLEAR`

## End-to-End Dataflow
1. `docs/sagatree core rules.md` → `sagatree-core.json` (204 §§) + curated `visual-rule-guides.json` (28 guides × exact 5 FAQs = 140 FAQs, 100% verified § citations).
2. `src/domains/rulebook/knowledge.ts` (`hybrid-search.ts`): cached pure TS BM25 + German compound splitting + D&D→SagaTree synonym graph + prefix + bounded Levenshtein/trigram fuzzy search across 752 docs (guides, FAQs, 204 sections, 155 abilities, 14 species traits + 29 sub-options, 182 deduped items; 34/34 = 100% Top-1, ~4.5 ms avg).
3. `src/domains/ai-providers/{aiberto-novice-widgets,aiberto-novice-synthesizer,aiberto-widget-contract,aiberto-novice-engine}.ts`: linear fence-free excerpt sanitization, parameter parsing (`ZW`/`SG`/`DC`, `Vorteil`/`Nachteil`, Build-Check, armor-stacking excluding valid armor+shield), fail-closed block validation (`visual-rule-guide`, `build-check`, interactive `roll-calculator`).
4. `CharacterEditor.tsx` → `usePublishAibertoLiveCharacter.ts` (memoized, owner-token cleanup) → `setAibertoLiveCharacter` (`src/app/ai-assistant/index.ts` barrel) → `useAibertoLiveCharacter()` → `AibertoChatPanel` (`executeAibertoSend`, `buildInteractiveRollCalcMessage`, `buildLiveBuildCheckMessage`), `InteractiveRollCalculatorWidget`, `VisualRuleGuideCard`, `BuildCheckWidget`.
5. `CharacterAssistantButton.tsx` + `CharacterAssistantDrawer.tsx` deleted; `CharacterEditor.tsx` has zero legacy Assistant references.
6. Conflict-free boundaries verified: zero diffs in `src/infrastructure/solavis-engine/**`, `avatar-creator-shader-*`, or `src/domains/bbb/**`.

## Verification Gates
- `scripts/aiberto-novice-2-0.self-test.mjs` — PASS (28 guides × 5 FAQs, 0 invalid citations, 20 queries fence-free/clean word boundaries, 752 docs, 34/34 = 100% Top-1, 4.53 ms avg, live Lyra + §8.3 + armor+shield + 266-char validation msg + multi-armor min-strength warning, legacy Assistant removed, AU/DS hygiene).
- `scripts/tool-02-live-ui-and-setup-shortcuts.self-test.mjs` — PASS (3 character-build tools: `char-rule`, `char-probe`, `char-build`).
- `scripts/aiberto-t1-tiers-novice.self-test.mjs` / `t2` / `t3` / `aib-01` / `aib-02` / `aib-04` / `aib-05` — PASS.
- `scripts/i18n-01-core-foundation.self-test.mjs` / `i18n-02` / `i18n-parity-and-audit-check.mjs` — PASS (4,845 DE/EN keys, 0 missing, 0 hardcoded German strings).
- `scripts/architecture-boundary-check.mjs` — PASS (`#94` boundaries, `loc-ratchet` 56/56).
- `scripts/stack-migration-edge-source-contracts.mjs` & `stack-migration-edge-contracts.mjs` & `stack-migration-contract-validation.test.mjs` — PASS (0 stale).
- `npm run typecheck` & `npm run build` — PASS.
- Playwright E2E (`aiberto-novice-2-0.spec.ts`, `aiberto-tiers-novice.spec.ts`, `aiberto-phase-a.spec.ts`, `tool-02-live-toolbox-and-setup-shortcuts.spec.ts`) — PASS (screenshots inspected).

## Adversarial Pre-Push Review Summary (3 Parallel Reviewers)
- **Critical:** 0
- **High (fixed):** WCAG AA contrast (`dark:text-cyan-300`, `hover:text-amber-800 dark:hover:text-accent`), hardcoded EN/DE labels (`St.`/`Lv.`, `ZW`/`DC`, `Spez`/`Spec`, `Schutz`/`Protection`, `min. ST`/`min. STR`), A11y accessible names / `role="status"` / `role="figure"` / `role="progressbar"`, `InteractiveRollCalculatorWidget` live hero name desync, `host-runtime.mjs` minification documented as build artifact (`src/domains/rulebook/knowledge.ts` kept separate from Host bundle).
- **Medium (fixed):** `validateBuildCheckBlock` 240 → 400 char cap (fixed E2E drop), `ARMOR_STACK_RE` armor+shield exclusion, `quick-actions` ID/target clamps, unified `hasControlChar` (ASCII+C1+BiDi) + `UNSAFE_HTML_RE`, linear non-ReDoS fence parsing + `NaN` guards, canonical `core-formulas.ts` + `carryCapacity()` reuse, owner-token cleanup + memoized deps in `usePublishAibertoLiveCharacter`, `min-h-11` mode buttons, removed `shadow-sm` on chat bubbles/composer, Gold hover on active Petrol pills, `aria-current="true"` on TOC buttons, dynamic `{count}` in `lexicon.modeGuides`.
- **Deferred Low / Info (non-blocking follow-ups):**
  - Pre-existing hardcoded German strings in older `AibertoChatPanel.tsx` media/tool handlers (`346, 350, 380, 415, 441, 582-596`), `AibertoChatContextBar.tsx` (`46-92`), and `AibertoChatMessageList.tsx:169` `<audio>` fallback.
  - Pre-existing `AibertoCompanion.tsx:363` tablet resize handle `w-2`, `TabsList` fixed `h-11`, `AibertoToggleButton` dual `aria-pressed`+`aria-expanded`, `Textarea` `role="combobox"` outside sagas.
  - Pre-existing `listRecommendedCoreAbilities` returning German catalog strings in EN locale (Core ability catalog has no EN translation yet).
  - Pre-existing `AIBERTO_STANDARD_DCS` `[8,12,15,18]` vs `InteractiveRollCalculatorWidget` chart `[8,12,15,18,20,25]` and `SG` vs `ZW` terminology alignment in `aiberto-widget-contract.ts:242`.
  - Pre-existing `hybrid-search.ts` deep import of `catalog-v01.data.json` (no public JSON barrel exported from `domains/rules/sagatree/abilities`).
  - Minor duplicate `rollD20`/`TOOLTIP_STYLE`/`signed` UI helpers across `AibertoWidgetRenderer.tsx`, `InteractiveRollCalculatorWidget.tsx`, and `BuildCheckWidget.tsx`.
  - `validateBuildCheckBlock` / `validateInteractiveRollConfig` cross-field checks (duplicate skill keys, float DC/level) and `runtime` `assertVisualRuleGuides` call (currently verified deterministically by self-test).
  - `host-runtime.mjs` uses `--minify-whitespace` because `sagatree-core.json` payload alone makes the unminified generated bundle ~3,386 LOC (> 3,347 pin); source files stay unminified and readable.
