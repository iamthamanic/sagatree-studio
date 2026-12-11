# TEST-RESULTS.md

Executed during read-only audit on local worktree `feat/aiberto-companion-rebuild` @ `95a3e69119a8bcd71532ef81708c4374dca2c2eb` **plus dirty tree**.  
Logs (stdout only): `logs/aiberto-audit-st-*.txt`.

## Executed (non-destructive self-tests)

| Command | Result | Notes |
|---------|--------|-------|
| `node scripts/aiberto-chat-fast-path.self-test.mjs` | **PASS** | Intent/create/needsModelEvaluation |
| `node scripts/aiberto-aib-06-tools-read.self-test.mjs` | **PASS** | Unknown tool, invalid args, cross-owner |
| `node scripts/aiberto-harness-tool-loop.self-test.mjs` | **PASS** | Harness protocol |
| `node scripts/aiberto-aib-04-ask-host.self-test.mjs` | **PASS** | Auth/unanswered/flag/secret scrub |
| `node scripts/aiberto-openui-detect.self-test.mjs` | **PASS** | OpenUI detect |
| `node scripts/aiberto-companion-chat-mode.self-test.mjs` | **PASS** | Chat mode without evidence gate |
| `node scripts/aiberto-transcribe-local.self-test.mjs` | **PASS** | Transcribe module |
| `node scripts/aiberto-aib-02-companion-ui.self-test.mjs` | **PASS** | Structural UI |
| `node scripts/aiberto-aib-05-chat-ui.self-test.mjs` | **FAIL** | `FAIL: safe markdown renderer` — see log |

### AIB-05 failure (observed)

```
AIB-05: static surface + safe markdown + host client…
FAIL: safe markdown renderer
```

Expected: self-test PASS for safe markdown surface.  
Actual: FAIL (assertion inside script; no product code changed during audit).  
**Code locus:** `scripts/aiberto-aib-05-chat-ui.self-test.mjs` + markdown helper under AI assistant / shared UI (investigate when fixing — out of audit scope).

## Not executed (explicitly NICHT GETESTET)

| Scenario | Why skipped |
|----------|-------------|
| Authenticated live SSE ask (lore + create) | Requires session cookie + LLM spend; not automated safely here |
| Browser E2E `e2e/aiberto-phase-a.spec.ts` | Needs Playwright + seeded app; not run in this pass |
| Stream abort mid-navigate | Code path reviewed only |
| Provider forced outage | Would disrupt local host; not induced |
| Permission deny with real user roles | Partial via AIB-06 synthetic actor; no multi-user E2E |
| Resume after abort | No resume protocol implemented/tested |
| MCP client round-trip | No MCP server exists |
| `npm run test-gate` full | Destructive/long; out of scope for focused audit |

## Manual / runtime probes (limited)

| Probe | Result |
|-------|--------|
| `GET /health` :8788 | ready=true |
| `GET` Ollama `/api/tags` | model list returned |
| `POST` Ollama chat `model=glm-4b` (earlier session evidence) | `model 'glm-4b' not found` — not re-run this audit minute |

## Coverage map (tests ↔ features)

| Feature | Test signal |
|---------|-------------|
| Fast-path intents / create-first | chat-fast-path PASS |
| Tools deny unknown / bad args / cross-owner | AIB-06 PASS |
| Ask prepare/auth/flag | AIB-04 PASS |
| Harness JSON tool protocol | harness PASS |
| Chat UI markdown | AIB-05 **FAIL** |
| Transcribe | local PASS |
| Companion shell structure | AIB-02 PASS |
| Live create+lore+traits E2E | **NICHT GETESTET** |
