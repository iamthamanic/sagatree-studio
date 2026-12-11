# PERFORMANCE.md

Audit date: 2026-12-09 (local worktree).  
Rule: **No invented measurements.** Only repo evidence + commands run during this audit.

## Configured providers (no secrets)

| Source | Provider | Model | Base URL | Notes |
|--------|----------|-------|----------|-------|
| SQLite `user_ai_provider_credentials` (meta only) | `ollama` | `glm-5.4` | `https://ollama.com/v1` | `useCloud=1`; ciphertext length recorded only (118), value not exported |
| Local Ollama `/api/tags` | local daemon | see list | `http://127.0.0.1:11434` | Includes `glm-5.1:cloud`, **not** `glm-5.4` or `glm-4b` |
| Host health | — | — | `:8788` | `{"ready":true,"mode":"solo","auth":"better-auth"}` |

**Mismatch risk (observed, not timed):** UI historically showed `glm-4b`; DB says `glm-5.4` on cloud `/v1`; local tags have `glm-5.1:cloud`. Live LLM latency for the user’s model was **not re-measured** in this audit (would require authenticated ask + spend/credits).

## Evidence already in repo

From `.qa/runs/perf-aiberto-fast-path.md` (2026-12-09, white-box Node n=40):

| Metric | Reported value | Scope |
|--------|----------------|-------|
| Intent detect/plan CPU | p50 ≈ **0.001 ms** | In-process; negligible |
| Lean harness prompt size | ≈ **3659 chars** after rewrite | Prompt size only |
| Fast-path critical path | detect → list/create invoke → navigate | Skips LLM |

Sample file referenced by that doc (`/tmp/aiberto-perf-samples.json`) was **not** present/re-run in this audit package.

## Timeouts (code constants — not measured wall times)

| Path | Constant | Value |
|------|----------|-------|
| `inferText` Ollama / OpenAI-compatible | `AbortSignal.timeout` | **180_000 ms** (local dirty tree) |
| Stream OpenAI-compatible | timeout | **90_000 ms** |
| Anthropic one-shot | timeout | **60_000 ms** (unchanged path) |
| Ask rate limit | default | **10 / 60s** |
| Tools rate limit | default | **30 / 60s** |
| Harness rounds | `AIBERTO_HARNESS_MAX_TOOL_ROUNDS` | **5** |
| Question max | `AIBERTO_ASK_MAX_QUESTION_CHARS` | **120_000** |
| Body max | `AIBERTO_ASK_MAX_REQUEST_BYTES` | **1_500_000** |

## Token / context usage

| Signal | Status |
|--------|--------|
| FE `aiberto-session-metrics.ts` | Estimates tokens client-side for UI; **no audit capture of live session totals** |
| Host token accounting | **Not found** as authoritative billing meter in ask path |
| Prompt budget | Lean catalog when tools on; OpenUI omitted in harness (documented win ~10k chars) |

## Runtime scenarios — measurement status

| Scenario | Status |
|----------|--------|
| Simple navigation latency | **NICHT GETESTET** (E2E/browser) — unit fast-path only |
| Character search/open | **NICHT GETESTET** live; covered by fast-path self-test logic |
| Complex lore Q + create | **NICHT GETESTET** end-to-end in this audit (auth + LLM cost) |
| Stream abort / resume | Code reviewed; **NICHT GETESTET** with live SSE in this audit |
| Provider outage latency | **NICHT GETESTET** |
| Invalid args / unknown tool | Exercised via AIB-06 self-test (correctness, not latency) |

## Host process

During audit: host responded on `127.0.0.1:8788` with health ready. No structured APM/trace backend (Datadog/etc.) found for Aiberto ask in-repo.
