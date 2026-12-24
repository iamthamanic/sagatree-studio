# Composition Gate — aib-t3-sage-orchestrator (AIB-T3)

- HEAD_SHA: e5dcca5ae199dccfdcc63a128f161688292e8878
- BASE_SHA: f2b9448238f3a0482f24dd059597dc59511f6265
- Date: 2026-12-24
- Verdict: CLEAR
- Note: Delivers Slice 4 (**AIB-T3** — central 3-tier orchestrator uniting `Novize`, `Gelehrter`, and `Weiser`, optional `de`/`en` locale forwarding to Host `aiberto-ask`, presentation-only fail-closed dynamic KI-widgets via `ui.render_widget` for `chart`/`table`/`comparison`, Gold `Weiser · <Provider/Modell>` badge, honest Smart-Fallback to `Novize · Fallback` exclusively on genuine provider unavailability, and comprehensive 3-tier Playwright E2E acceptance). Zero changes to forbidden Atlas paths or database schema. Migration contracts regenerated (`0 stale`).

## Event

User sends a prompt from `AibertoChatPanel` across any of the 3 tiers (`Novize`, `Gelehrter`, `Weiser`). Requests route through `runAibertoOrchestrator`, forwarding active app locale (`de`/`en`) to `Weiser` (`POST /api/v1/ai/aiberto-ask/stream`), streaming text while hiding incomplete ```` ```aiberto-widget ```` JSON fences, validating any structured `ui.render_widget` blocks fail-closed via `aiberto-widget-contract.ts`, rendering Recharts/table/comparison widgets safely, and falling back to `Novize · Fallback` only when the AI provider is genuinely unavailable.

## Hop chain

1. Producer (UI): `AibertoChatPanel.tsx` routes chat sends through `runAibertoOrchestrator` (keeping `streamAibertoAsk` imported and passed via `streamAskFn`), guards `abortRef.current === controller` inside `try/catch/finally`, restores focus via `composerRef`, cancels active streams on tier switch, and sanitizes untrusted drag-drop/filename inputs.
2. Infrastructure facade (`src/infrastructure/ai/`):
   - `aiberto-orchestrator.ts`: routes `novice` → `runAibertoNoviceEngine`, `scholar` → `scholarRuntime.askScholarHybrid`, `sage` → `streamAibertoAsk` (with `locale`, `onMeta` streaming badge, prose kept outside 4,000-char markdown-block cap, fail-closed `extractDynamicWidgetsFromText`, explicit `unanswered` / `disabled` / non-retryable `400/401/403/429` handling, and Smart-Fallback).
   - `aiberto-ask-service.ts`: normalizes optional `locale` (`de`/`en`), maps HTTP error codes (`400/413/415` → `INVALID_REQUEST`, `401/403` → `AUTH_DENIED`, `429` → `RATE_LIMITED`, `504` → `TIMEOUT`), preserves `httpStatus`, handles `\r\n\r\n` SSE delimiters + `256 KiB` buffer cap, and checks `signal.aborted` during error body reads.
3. Host use-case: `server/src/application/aiberto-ask/index.ts` — strict BCP-47 `parseLocale` (defaults to `'de'` for AIB-04 compatibility), localized system prompt with `<evidence>` / `<question>` untrusted-data delimiters and optional `ui.render_widget` JSON fence protocol, and `textInferenceErrorContainsSecrets` check via `safeProviderMessage`.
4. Domain validator: `src/domains/ai-providers/aiberto-widget-contract.ts` (re-exported via `aiberto-tiers.ts`) — linear-time line-by-line fence scanner (`extractDynamicWidgetsFromText` + `stripStreamingWidgetFences`), strict `ui.render_widget` envelope check, duplicate `table` `col.key` rejection, `comparison` block validation, max 4 blocks / 16 KiB JSON cap, fail-closed XSS/HTML rejection.
5. Consumer (UI): `AibertoWidgetRenderer.tsx` renders accessible `ComparisonWidget` (`role="region"`, `<caption>`, `sr-only` metric header, `break-words`, no forced 320px overflow), multi-series Recharts `<Legend />`, expanded `stripMarkdownEmphasis`, and Light/Dark WCAG AA tokens; `AibertoTierHeader.tsx` visually separates neutral `novice-fallback` from Gold `sage` badge.

## Simulations

### N-actors
- All 3 tiers exercised end-to-end against real host (`e2e/aiberto-tiers-e2e.spec.ts`, `chromium`, **3 passed (19.3s)**):
  - `Novize` offline roll-calculator + upgrade CTA to `Weiser`
  - `Weiser` mocked SSE returning Gold badge (`Weiser · ollama · qwen2.5:7b`) + dynamic `ui.render_widget` Recharts `line` chart + `Waffenvergleich` comparison table + Smart-Fallback (`Novize · Fallback` with `KI-Einstellungen öffnen` shortcut)
  - `Gelehrter` stub via central orchestrator (consent → ready → Hybrid-RAG Recharts reply)
  - Live `de ↔ en` switch via `/settings/language` + potato hardware (`navigator.gpu = undefined`)

### Invalid/missing
- Malformed JSON, `tool: 'inventory.add'`, disallowed `upgrade-card` type, XSS `<script>`, mismatched comparison row lengths, extra envelope keys, duplicate `table` `col.key`, and unclosed trailing widget fences all fail closed (`blocks.length === 0`).
- >4,000-char Sage story prose preserved cleanly outside `markdown`-block limit.
- Dropped-only malicious widget never leaks raw JSON (`droppedWidgetCount: 1`).
- Non-retryable `401 AUTH_DENIED`, `429 RATE_LIMITED`, `400 INVALID_REQUEST`, and `FLAG_DISABLED` never fake `novice-fallback`.
- `unanswered` discards unverified streamed tokens and returns `data.message`.

### Two consumers / crash
- `stop()` during active streaming cleans partial widget fences, prevents hijacking a subsequent request's `AbortController` (`abortRef.current === controller`), and restores focus.
- Tier switch aborts active stream cleanly.
- `scholar` abort returns `blocks: []` and keeps `scholar` badge; `try/catch/finally` prevents permanent `busy === true` UI lock on thrown transport errors.

## Flags

- Acceptance tier: real-host-browser-e2e + self-test + contract-verification
- Deferred integration: Live paid cloud/Ollama inference and real WebLLM/Transformers model weight downloads are intentionally not invoked in CI/tests (covered via deterministic mocked SSE and worker stub).
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (UX/A11y `ef8f6928`, Security `dd20d24a`, Architecture `7b468301`).
- All-severity disclosure & resolution:
  - Critical (UX/A11y): resolved — live streaming & abort widget-fence stripping via `stripStreamingWidgetFences` + `buildingWidget` indicator.
  - High: resolved — Sage prose kept outside 4,000-char `markdown`-block limit; dropped-only widgets & `unanswered` never leak raw/hallucinated text; `400/401/403/429`/`disabled` excluded from Smart-Fallback; `try/catch/finally` + `abortRef.current === controller` race guard; `ComparisonWidget` a11y + 320px width; composer `focus-within` ring & focus restoration; Light-mode citation hover & upgrade icon contrast.
  - Medium: resolved — linear-time fence scan & pre-encode byte check; abort guard during `!response.ok` `response.json()` & orchestrator callbacks; `<evidence>`/`<question>` delimiters + `textInferenceErrorContainsSecrets` check; drag-drop/filename sanitization & `askBody` cap; `onMeta` streaming badge; `novice-fallback` vs Gold `sage` badge separation; dismissible banner without duplicate fallback text; multi-series Recharts `<Legend />`; `prefers-reduced-motion` scroll; attachment-only fallback guard.
  - Low / Info: duplicate `table` `col.key` rejection, strict envelope keys, BCP-47 `parseLocale`, normalized case-insensitive citation dedup, expanded `stripMarkdownEmphasis`, `<li aria-hidden ref={bottomRef} />`, `statusMessage` / `scholar-pending` dead code removed, `aiberto-t3-sage-orchestrator.self-test.mjs` expanded; minor pre-existing hardcoded German strings in legacy `AibertoChatPanel.tsx` attachment/tool paths and server `prepareAsk`/`finalizeAnswer` static messages left as non-blocking follow-ups.
