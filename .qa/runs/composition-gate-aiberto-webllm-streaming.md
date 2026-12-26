# Composition Gate — aiberto-webllm-streaming

- Feature slug: `aiberto-webllm-streaming`
- HEAD_SHA: 6cace726182ada30f8f88df9076f87c280f8b928
- BASE_SHA: 68ef7b09a10eb9698be5d07fbb9a5044b083599d
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run build` (PASS — WebLLM strictly isolated to lazy worker chunk `aiberto-scholar-webgpu.worker-*.js`), `npm run test-gate` (PASS), `npm run check:stack-migration-prep` (PASS — `42/42` + `6/6`, 0 stale), `e2e/aiberto-live-streaming.spec.ts` + `e2e/aiberto-tiers-scholar.spec.ts` (PASS — 6/6 in 29.0s), `e2e/aiberto-tiers-novice.spec.ts` (PASS — 3/3), screenshots `aib-webllm-scholar-ready.png` & `aib-webllm-streaming-de.png` visually inspected.
- Deferred integration: Real multi-turn model weight download smoke testing on physical WebGPU hardware remains manual (CI runs SwiftShader without GPU weights). Optional follow-up: pin `@mlc-ai/web-llm` exact version and document self-host CSP headers (`worker-src 'self'`, `script-src 'wasm-unsafe-eval'`).

## Event

A user opens Aiberto and interacts across all three tiers (`Novize`, `Gelehrter`, `Weiser`):
- In `Gelehrter`, the user confirms the one-time local WebGPU model download, sees real MB/% progress from WebLLM, chats freely (`"hallo"`) without rulebook boilerplate, asks a rule question (`"Wie würfle ich auf Schleichen?"`) receiving live tokens + verified `roll-calculator`/Recharts widgets, aborts mid-stream via Stop preserving partial text, and clears the browser cache cleanly.
- In `Novize`, offline replies stream word-by-word (instant under `prefers-reduced-motion: reduce` or in-app `reduceMotion`).
- In `Weiser`, SSE tokens stream live with an inline cursor and Stop support.

## Hop chain

1. **Domain (`src/domains/ai-providers/aiberto-tier-contract.ts`, `aiberto-tiers.ts`):** Pure `shouldAttachRulebookRag(prompt, locale)` reuses `classifyAibertoIntent` + `STRONG_RULE_TERM_RE` to gate RAG strictly to rules/rolls/sheet/navigation queries.
2. **Infrastructure Hardware Probe (`src/infrastructure/ai/aiberto-hardware-probe.ts`):** Exact verified MLC IDs (`Qwen2.5-1.5B-Instruct-q4f16_1-MLC`, `Qwen2.5-0.5B-Instruct-q4f16_1-MLC`, `Qwen2.5-0.5B-Instruct-q4f32_1-MLC`).
3. **Infrastructure Worker (`src/infrastructure/ai/aiberto-scholar-webgpu.worker.ts`):** Dynamic `import('@mlc-ai/web-llm')` inside the dedicated ES module worker only; `KNOWN_WEBLLM_MODELS` allowlist, serialized `initTail`/`generationTail`, `interruptGenerate()` promise safety, real MB/% `initProgressCallback` parsing (incl. warm cache detection), `<rule_excerpts>` boundary tags, alternating history sanitizer, and `tvmjs-cos-hash-meta` + Cache API + IndexedDB clear.
4. **Infrastructure Runtime & Orchestrator (`aiberto-scholar-webgpu-runtime.ts`, `aiberto-orchestrator.ts`):** Strict correlation IDs, dev/test-only stub guard, `cancelDownload()` worker termination, immediate `onAbort` settlement, 5s cache-clear timeout, history forwarding, and `modeBadge` preservation on aborted Sage streams.
5. **App Streaming UI (`aiberto-novice-stream.ts`, `aiberto-chat-send.ts`, `AibertoChatMessageList.tsx`, `AibertoChatPanel.tsx`, `AibertoScholarConsentCard.tsx`, `AibertoHatchStep3.tsx`):** Chunk streaming for Novice, live token cursor, fixed smart bottom-sticking auto-scroll (`viewport.scrollTop`), quiet SR live region (`aria-live="off"` + `aria-busy`), dark-mode WCAG AA contrast (`dark:text-cyan-300`), and Hugging Face/GitHub download disclosure in DE/EN `aiberto.ts`.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| Worker bundle isolation | `@mlc-ai/web-llm` never enters `index.html`, main, or `vendor-*.js` | Sole dynamic import in `aiberto-scholar-webgpu.worker.ts` | **PASS** (7.6 KB worker chunk; 0 hits in main/vendor) |
| N-actors / isolation | Concurrent chat tabs/users stay isolated in browser-local Web Worker + IndexedDB cache | Worker state is strictly per-tab RAM; zero shared host mutation | **PASS** (self-test + runtime DI) |
| Invalid/missing inputs | Disallowed `modelId`, whitespace-only `prompt`, oversized `ruleFacts`, or omitted `requestId`/`initId` fail closed | `KNOWN_WEBLLM_MODELS` allowlist, strict correlation ID checks, structured `error` events | **PASS** (self-test) |
| Two consumers / crash | Rapid Stop+re-send or worker crash/CSP error must not hang composer or interrupt newer request | Serialized `initTail`/`generationTail`, immediate `onAbort` settlement, `try/catch` around `ensureWorker()`/`postMessage()` | **PASS** (self-test + E2E) |
| Casual vs rule RAG | `"hallo"` skips RAG/widgets; `"Wie würfle ich auf Schleichen?"` attaches `<rule_excerpts>` + roll calculator | `shouldAttachRulebookRag` gates `askScholarHybrid` | **PASS** (self-test + E2E) |
| Live streaming & Stop | Tokens render live with cursor; Stop calls `interruptGenerate()` & preserves partial text | Serialized worker queue + `AbortSignal` immediate settlement | **PASS** (self-test + E2E) |
| Cache clear & cancel | `cancelDownload()` terminates worker; `clearCache()` purges `tvmjs-cos-hash-meta` + `webllm/*` IDB | Worker disposed on cancel; ordered deletion on clear | **PASS** (self-test + E2E) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Security: stub hook + prompt cap + allowlist | Medium/Low | infra/app | Fixed | Gated stub to DEV/test, enforced `KNOWN_WEBLLM_MODELS`, capped prompt/output, `<rule_excerpts>` delimiter |
| Arch: concurrent generate race + abort hang + auto-scroll bug | Medium | infra/app | Fixed | Serialized `initTail`/`generationTail`, settled `onAbort`, fixed `hasNewUserMessage` + direct `viewport.scrollTop` |
| UX/A11y: live-region chatter + dark contrast + in-app `reduceMotion` | High/Medium | app | Fixed | `aria-live="off"` + `aria-busy`, `dark:text-cyan-300`, `readAibertoPrefs().reduceMotion` |
| Stack-migration contracts | Info | qa | Fixed | Refreshed `infra-ai` contracts & `mig-002.json` |
