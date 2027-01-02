# Composition Gate — aiberto-novice-2-0

- Feature slug: `aiberto-novice-2-0`
- HEAD_SHA: b6dd9feca5852e9be444c242c5f5fa4047133d8a
- BASE_SHA: d5fc87ce59c07243569ee2c0167bac48e6ff51ca
- Date: 2027-01-02
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run build` (PASS in 11.84s), `scripts/aiberto-novice-2-0.self-test.mjs` (PASS — 28 guides × 5 FAQs = 140 FAQs, 0 invalid citations, 752 docs, 34/34 = 100% Top-1, 4.53 ms avg), `tool-02`, `aiberto-t1/t2/t3`, `aiberto-aib-01/02/04/05`, `i18n-01/02`, `i18n-parity-and-audit-check` (4,845 DE/EN keys, 0 missing/hardcoded), `architecture-boundary-check` (PASS, loc-ratchet 56/56), edge/infra contracts (0 stale, 42/42 validation tests), Playwright E2E `aiberto-novice-2-0.spec.ts` + `aiberto-tiers-novice.spec.ts` + `aiberto-phase-a.spec.ts` + `tool-02-live-toolbox-and-setup-shortcuts.spec.ts` (12/12 PASS, screenshots visually verified).
- Deferred integration: Optional follow-ups from adversarial reviews (Low/Info): pre-existing hardcoded German strings in older `AibertoChatPanel.tsx` media/tool handlers, `AibertoChatContextBar.tsx`, and `AibertoChatMessageList.tsx:169` audio fallback; pre-existing `AibertoCompanion.tsx:363` tablet resize handle `w-2`, `TabsList` fixed `h-11`, `AibertoToggleButton` dual `aria-pressed`+`aria-expanded`, `Textarea` `role="combobox"` outside sagas; German-only Core ability catalog descriptions when locale is EN; minor `rollD20`/`TOOLTIP_STYLE`/`signed` deduplication; cross-field duplicate-key/float checks in validators; `host-runtime.mjs` uses `--minify-whitespace` as a generated bundle artifact (source files stay readable and unminified).

## Event

A user opens the Character Editor and/or AIberto Companion in German or English (#1566):
- Legacy duplicate `CharacterAssistantButton` / `CharacterAssistantDrawer` are removed from `CharacterEditor.tsx`.
- `usePublishAibertoLiveCharacter` publishes the active hero into `aiberto-live-character-store` (owner-token cleanup, memoized deps) via the `src/app/ai-assistant/index.ts` barrel.
- In `character-build` mode AIberto shows 3 live tools: `Regeln & FAQ` (`char-rule`), `Proben-Rechner` (`char-probe`), and `Build-Check` (`char-build`).
- Free-text questions search all 5 sources (752 docs: 28 visual guides, 140 FAQs, 204 rulebook sections, 155 Core abilities, 14 species traits + 29 sub-options, 182 items) in < 5 ms with zero raw markdown fences.

## Hop chain

1. **Producer:** `docs/sagatree core rules.md` → `sagatree-core.json` + curated `visual-rule-guides.json` + `catalog-v01.data.json` + `species-trait-options` + `inventory-v2` / `items/packs`.
2. **Domain Index & Synthesizer:** `src/domains/rulebook/{excerpt-sanitizer,visual-rule-guides,hybrid-search,knowledge}.ts` → `src/domains/ai-providers/{aiberto-novice-widgets,aiberto-novice-synthesizer,aiberto-widget-contract,aiberto-novice-engine}.ts`.
3. **Live Character Bridge:** `CharacterEditor.tsx` → `usePublishAibertoLiveCharacter.ts` → `setAibertoLiveCharacter` (`src/app/ai-assistant/index.ts`) → `useAibertoLiveCharacter()`.
4. **Consumer UI:** `AibertoCompanion.tsx`, `RulebookBrowser.tsx`, `VisualRuleLexiconView.tsx`, `AibertoChatPanel.tsx`, `VisualRuleGuideCard.tsx`, `InteractiveRollCalculatorWidget.tsx`, `BuildCheckWidget.tsx`.

## Verification matrix

| Surface | Check | Result |
| --- | --- | --- |
| Visual Guides & FAQs | 28 guides × exact 5 FAQs (140 total), 100% verified § citations | pass |
| Unified Hybrid Search | 752 docs, 34/34 Top-1 (100%), avg 4.53 ms | pass |
| Live Character Bridge | `Kaelen Eisenwacht` live in Roll-Calc, Build-Check & Lexicon | pass |
| Legacy Assistant Removal | Zero `CharacterAssistantButton` / `Assistent öffnen` refs | pass |
| Conflict-Free Boundaries | Zero diffs in `solavis-engine`, shaders, `src/domains/bbb` | pass |
| E2E & Visual QA | 12/12 specs passed; screenshots verified | pass |

## Simulations

- **N-actors:** Multiple characters switching in `CharacterEditor` are isolated via `ownerRef` symbol tokens in `aiberto-live-character-store.ts`; an older editor unmount cannot clear a newer editor's published hero.
- **Invalid/missing:** Malformed/oversized widget payloads, HTML/script/BiDi/control chars, missing `§` citations, `NaN` levels/loads/quantities, and unclosed markdown fences fail closed cleanly (validated by `validateBuildCheckBlock`, `validateInteractiveRollConfig`, `validateVisualRuleGuideBlock`, linear `excerpt-sanitizer.ts` / `safe-chat-markdown.tsx`, and `aiberto-novice-2-0.self-test.mjs`).
- **Two consumers / crash:** `VisualRuleLexiconView`, `VisualRuleGuideCard`, `InteractiveRollCalculatorWidget`, `BuildCheckWidget`, and `AibertoChatPanel` all read the single `useAibertoLiveCharacter()` source; clearing/unmounting gracefully falls back to the clearly labeled example hero without crashing.

## Flags

- Zero new feature flags; respects existing `VITE_AIBERTO_COMPANION_ENABLED` and `VITE_AIBERTO_CHAT_ENABLED` flags.
- Zero changes to `solavis-engine`, `avatar-creator-shader-*`, or `src/domains/bbb/**`.
