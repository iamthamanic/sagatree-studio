# Composition Gate — aib-t2-scholar-webgpu (AIB-T2)

- HEAD_SHA: 02680506d5da32268cb3cfb6712ed075649fdc9c
- BASE_SHA: 136cae283b34f5ac0321867cd8f7f315a254ca32
- Date: 2026-12-24
- Verdict: CLEAR
- Note: Delivers Slice 3 (**AIB-T2** — cached async hardware probe + strictly lazy WebGPU `Gelehrter`/`Scholar` Web Worker runtime with explicit download consent, progress 0–100 %, abort/cancel, cache-clear, and Hybrid-RAG coupling to `Novize` rules/widgets). Zero changes to forbidden Atlas paths or backend persistence. Regenerates `.qa/intake/edge-infra-contracts/{source-contracts/infra-ai.json,infra-ai.md,inventory.json}`, `.qa/evidence/stack-migration-prep/completion/mig-002.json`, `.qa/design/migration-issues/stack-migration-mig-301.md`, `.qa/evidence/stack-migration-prep/issue-publish-plan.json`, and `.qa/intake/local-first-stack-migration-issues.json` (`0 stale`).

## Event

User opens Aiberto companion (or `/settings/ai`), inspects live hardware diagnostics (`novice`: always `ready`; `scholar`: `ready` / `limited` / `unsupported` with explicit reason; `sage`: `ready` / `setup-required`), selects **Gelehrter / Scholar**, explicitly confirms model initialization (`Herunterladen & starten` / `Download & start`) with honest preview disclosure, watches progress `0–100 %`, asks a rule/check question receiving a Hybrid-RAG reply (`Gelehrter · Lokal (WebGPU)`) with verified `Novize` rule citations & Recharts widgets, and can cancel mid-init or clear the browser cache (`Browser-Cache leeren`).

## Hop chain

1. Producer (UI): `AibertoTierSelector` (`AibertoChatPanel.tsx`), `AibertoHardwarePopover.tsx` (`AibertoCompanion.tsx`), `AibertoHardwareDiagnosticCard` (`OllamaOrganizePanel.tsx`, resets probe cache on save), and `AibertoScholarConsentCard.tsx` (explicit consent, `checking`/`downloading`/`compiling` status, cancel, clear-cache, fallback CTAs, `previewNote`).
2. Probe & Runtime (`src/infrastructure/ai/`):
   - `aiberto-hardware-probe.ts`: cached (60s TTL, resettable) probe of `navigator.gpu`, `requestAdapter()`, software-fallback detection (`isFallbackAdapter` / SwiftShader), `shader-f16`, `navigator.deviceMemory`, and Sage provider readiness.
   - `aiberto-scholar-webgpu-runtime.ts`: strictly lazy worker factory (zero worker spawned before consent), validated E2E stub hook (`isValidWorkerLike`), `initId`/`requestId` correlation, `error`/`messageerror` listeners, `cancelDownload()`, `cancelActiveAsk()`, `clearCache()` awaiting `cache-cleared` ack with 1.5s timeout fallback before `disposeWorker()`, and `askScholarHybrid()` calling `runAibertoNoviceEngine()` for grounded facts/widgets/citations.
3. Worker: `src/infrastructure/ai/aiberto-scholar-webgpu.worker.ts` — strict `postMessage` payload validation, `activeInitSeq`/`abortedInitSeq` race guard preventing aborted cache writes, `await sleep(0)` per token chunk for abort preemption, bounded `abortedRequests` (64), honest local rules-grounded preview synthesis (no hidden 950 MB download).
4. Consumer (UI): `AibertoChatPanel.tsx` renders streamed tokens, verified `AibertoWidgetRenderer` Recharts widgets, deduplicated citation chips, opaque single-row `data-aiberto-scholar-ready` bar (`relative z-10 bg-card`), and `<ScrollArea className="... overflow-hidden">` preventing scroll bleed-through.

## Simulations

### N-actors / Hardware matrix
- Capable WebGPU (`shader-f16` + 8 GB RAM) → `scholar: ready` (1.5B q4f16), `novice: ready`.
- Constrained WebGPU (`2 GB RAM` or no `shader-f16`) → `scholar: limited` (0.5B compact model recommendation + warning).
- Potato hardware (`navigator.gpu = undefined`, `requestAdapter() === null`, `isFallbackAdapter: true`, or SwiftShader renderer name) → `scholar: unsupported` with honest reason & 1-click fallback to `Novize` / `Weiser`.
- Real-host Playwright E2E (`e2e/aiberto-tiers-scholar.spec.ts`, `chromium`, **3 passed (12.8s)**): capable stub popover + consent + progress + Hybrid-RAG Recharts reply + cache clear; potato hardware unsupported notice + Novice fallback; `/settings/ai` live diagnostics card.

### Invalid/missing
- Worker never instantiated before `confirmDownload()`.
- Worker `error` event settles pending ask cleanly with `fallbackBlocks`.
- `navigatorLike: null` with `useCache: true` returns `unsupported` cleanly.
- Malformed/unrecognized `postMessage` commands and events ignored fail-closed.

### Two consumers / crash
- Double `confirmDownload()` assigns distinct `initId`s, supersedes first init as `false`, ignores stale `ready`/`progress` events from old `initId`.
- `requestConsent()` during `generating` does not clobber active generation status.
- `cancelDownload()` resolves init `false` and returns to `awaiting-consent`.
- `cancelActiveAsk()` resolves ask as `aborted` and returns runtime to `ready`.
- `clearCache()` on unresponsive worker times out cleanly (40ms in self-test, 1.5s default) and terminates/disposes the worker with status `idle`.

## Flags

- Acceptance tier: real-host-browser-e2e + self-test + contract-verification
- Deferred integration: Real WebLLM/Transformers model weight download remains intentionally deferred behind the honest preview disclosure (zero large downloads in CI/browser tests); central orchestrator & dynamic `ui.render_widget` follow in Slice 4 (`AIB-T3`).
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (Security `bc56942f`, Architecture `8511513f`, UX/A11y `eef6f420`).
- All-severity disclosure & resolution:
  - Critical (UX/A11y): resolved — added honest `aiberto.scholar.previewNote` disclosing local rules-grounded synthesis preview (no hidden 950 MB download).
  - High: resolved — `clearCache()` awaits ack/timeout before terminate + settles all pending promises; `infra-ai.json`/`infra-ai.md`/`inventory.json`/`mig-002.json`/issue contracts regenerated (`0 stale`); double `confirmDownload()` `initId` isolation; WCAG AA `text-foreground/90` on unsupported reason card.
  - Medium: resolved — `isValidWorkerLike` stub guard, full worker/main `postMessage` validation + `error`/`messageerror` listeners, `activeInitSeq`/`abortedInitSeq` guard, `sleep(0)` abort preemption, 60s probe cache TTL + reset on AI settings save, `requestConsent()` guards `generating`/`unsupported`, `cancelActiveAsk()` wired to `stop()`, localized Yes/No + `checking` state + `role="alert"` + `aria-label` on `<Progress>` + `overflow-hidden` ScrollArea + opaque single-row ready bar (visually verified via screenshot).
  - Low / Info: pre-existing sheet close button `<44px` outside slice scope and pre-existing barrel pattern noted as residuals; `aiberto-t2-scholar-webgpu.self-test.mjs` expanded with `initId` isolation, `clearCache` timeout, `requestConsent` during `generating`, `cancelActiveAsk`, worker `error`, `navigatorLike: null` with `useCache`, and static hygiene across chat/companion/settings files.
- Real WebLLM/Transformers model weight download remains intentionally deferred behind the honest preview disclosure (zero large downloads in CI/browser tests).
