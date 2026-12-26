---
title: Aiberto Tiers, WebGPU Worker, MCP Tools & i18n
updated: 2026-12-26
status: active
sources:
  - src/domains/ai-providers/aiberto-tier-contract.ts
  - src/domains/ai-providers/novice-phrase-bank.ts
  - src/infrastructure/ai/aiberto-scholar-webgpu.worker.ts
  - src/infrastructure/ai/aiberto-orchestrator.ts
  - server/src/api/mcp-routes.ts
  - src/lib/i18n/core.ts
  - PR #1404, #1406, #1407, #1410, #1412, #1413, #1421, #1422, #1424, #1425, #1458
---

# Aiberto Tiers, WebGPU Worker, MCP Tools & i18n

## 3-Tier Companion Architecture (PRs `#1410`, `#1412`, `#1413`, `#1422`)

Defined in `src/domains/ai-providers/aiberto-tier-contract.ts` (L8–L94):

| Tier ID | Labels (DE / EN) | Runtime |
| --- | --- | --- |
| `novice` | `Novize` / `Novice` | Deterministic offline engine — zero AI calls, zero network |
| `scholar` | `Gelehrter` / `Scholar` | Local WebGPU worker (lazy-loaded with user consent) |
| `sage` | `Weiser` / `Sage` | Central orchestrator with optional BYOK/Ollama LLM & dynamic widgets |

Key modules:
- **Pure domain:** `src/domains/ai-providers/{aiberto-tier-contract,aiberto-tiers,aiberto-novice-engine,aiberto-widget-contract,novice-phrase-bank}.ts`.
- **Infrastructure:** `src/infrastructure/ai/{aiberto-orchestrator,aiberto-hardware-probe,aiberto-scholar-webgpu-runtime,aiberto-scholar-webgpu.worker,aiberto-ask-service,aiberto-tools-service}.ts`.
- **UI:** `src/app/ai-assistant/{AibertoCompanion,AibertoChatPanel,AibertoTierHeader,AibertoHardwarePopover,AibertoScholarConsentCard,AibertoToolActivityCard,AibertoWriteConfirmationCard,AibertoSetupBarAndMentions}.tsx`, `widgets/AibertoWidgetRenderer.tsx`, `mascot/*` (compact tier header, in-DOM colorpicker, 3-step hatch wizard in `#1422`).

## Offline Bilingual Novice Phrase Engine (PR `#1424`)
- File: `src/domains/ai-providers/novice-phrase-bank.ts` (pure domain: zero React/DOM/HTTP/AI).
- **450 phrases:** `225 DE + 225 EN` across 9 categories (`greeting`, `smalltalk`, `rule_intro`, `no_hit`, `gm_player_tip`, `encouragement_char`, `encouragement_world`, `llm_upgrade_hint`, `context_error`).
- Selection uses avalanche-mixed FNV-1a hashing (`fnv1aHash`, L126) with independent opener (`OPENER_RING_BUFFER_SIZE = 8`) and body (`NOVICE_RING_BUFFER_SIZE = 12`) anti-repetition ring buffers.
- Self-test / E2E: `scripts/aiberto-novice-phrases.self-test.mjs`, `e2e/aiberto-novice-phrases.spec.ts`.

## WebGPU Scholar Worker & Live Streaming (`#1412`, `#1458`)
- `src/infrastructure/ai/aiberto-hardware-probe.ts` checks device capability before consent (`AibertoScholarConsentCard.tsx`) and maps to exact verified MLC IDs (`Qwen2.5-1.5B-Instruct-q4f16_1-MLC`, `Qwen2.5-0.5B-Instruct-q4f16_1-MLC`, `Qwen2.5-0.5B-Instruct-q4f32_1-MLC`).
- `aiberto-scholar-webgpu-runtime.ts` lazily spawns `aiberto-scholar-webgpu.worker.ts`, which dynamically imports `@mlc-ai/web-llm` strictly inside the ES module worker chunk (never in main/vendor bundles), enforces `KNOWN_WEBLLM_MODELS` allowlist, serialized `initTail`/`generationTail`, real MB/% `initProgressCallback` parsing, and `tvmjs-cos-hash-meta` + IndexedDB cache clearing.
- `shouldAttachRulebookRag(prompt, locale)` in `aiberto-tier-contract.ts` keeps casual chat freeform while attaching `<rule_excerpts>` + widgets only on rules/rolls/sheet/navigation queries.
- ChatGPT-style live streaming works across all 3 tiers (`Novize` word-chunk streaming via `aiberto-novice-stream.ts` respecting `prefers-reduced-motion` / in-app `reduceMotion`, `Gelehrter` WebLLM token stream, `Weiser` host SSE stream) with Stop (`AbortController` / `interruptGenerate()`).
- E2E: `e2e/aiberto-live-streaming.spec.ts`, `e2e/aiberto-tiers-scholar.spec.ts`, `e2e/aiberto-tiers-novice.spec.ts`.

## MCP Facade & Host AI Tools (PRs `#1403`, `#1404`, `#1406`, `#1421`)
- Host routes: `server/src/api/mcp-routes.ts`, bridge `scripts/sagatree-mcp-bridge.mjs`.
- Tool registry & packs: `server/src/application/aiberto-tools/{registry,atlas-tools,live-tools,write-handlers,write-proposals,navigate-allowlist,index}.ts`.
  - Confirmed write pilot (`#1403`): `inventory.add` (`server/migrations/0041_aiberto_write_proposals.sql`).
  - MCP delegation tokens: `server/migrations/0042_mcp_delegation_tokens.sql`.
  - Atlas tool-pack (`#1406`), world-agnostic zero-AI live-tools (`#1421`).
- Host AI module: `server/src/modules/ai/` (credential store, rate limiting, Ollama URL policy, `ai-gm-quarantine.ts`, `rulebook-host.ts`).

## Internationalization — `I18N-01`, `I18N-02` & Full-App Swarm Audit (PRs `#1407`, `#1425`)
- Core: `src/lib/i18n/{core,I18nProvider,types,index}.ts` (`useLocale()`, single-brace `{param}` interpolation, fail-closed `satisfies Record<TranslationKey, string>`).
- Namespaces under `src/lib/i18n/locales/{de,en}/` (**10 namespaces, 3,202 DE/EN keys**): `common.ts` (166), `aiberto.ts` (196), `shell.ts` (51), `library.ts` (45), `workspace.ts` (59), `editors.ts` (105), plus the 4 full-app audit namespaces `shellHub.ts` (162), `libraryItems.ts` (745), `sagaSession.ts` (1,483), `worldTools.ts` (190) registered in `src/lib/i18n/locales/index.ts`.
- Gates & E2E: `scripts/i18n-01-core-foundation.self-test.mjs`, `scripts/i18n-02-parity-drift-check.self-test.mjs`, `scripts/i18n-parity-and-audit-check.mjs` (key/placeholder parity, zero `{{double}}`, zero unused swarm keys, zero hardcoded German UI strings across audited TSX scopes; wired into `scripts/test-gate.mjs`), `e2e/i18n-locale-switch.spec.ts`, `e2e/i18n-full-app-en.spec.ts`, `e2e/i18n-swarm-en-audit.spec.ts`.
- Note: Parallel-agent-owned areas (`src/app/character/**`, `src/app/world/atlas/**`, `src/app/ai-assistant/**`, `src/app/lorekeeper/**`) are intentionally excluded from the swarm audit PR and remain follow-up work.
