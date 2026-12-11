# AUDIT.md — Aiberto + MCP (local worktree)

**Scope:** Read-only audit of `/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-lorekeeper`  
**Branch:** `feat/aiberto-companion-rebuild`  
**HEAD:** `95a3e69119a8bcd71532ef81708c4374dca2c2eb`  
**Overlay:** Substantial **uncommitted** Aiberto ask/tools/fast-path/chat changes (see `GIT-STATE.md`)  
**Rule:** Product sources not modified by this audit. Secrets / `.env` / DB ciphertext not exported.

Companion packages: `TOOL-MATRIX.md`, `PERFORMANCE.md`, `TEST-RESULTS.md`, `GIT-STATE.md`, `SOURCE-MANIFEST.md`, `source/`, `logs/`.

---

## 1. Architecture (as implemented locally)

```
┌─────────────────────────────────────────────────────────────┐
│ FE Shell (Layout)                                           │
│  AibertoCompanion → ChatPanel / Rules / Settings            │
│  Client fast-path → tools.invoke (optional, no LLM)         │
│  else SSE streamAibertoAsk                                  │
└───────────────────────────┬─────────────────────────────────┘
                            │ cookie JSON
┌───────────────────────────▼─────────────────────────────────┐
│ Host Hono                                                   │
│  POST /api/v1/ai/aiberto-ask[/stream]                       │
│  GET/POST /api/v1/ai/aiberto-tools/{capabilities,invoke}    │
│  POST /api/v1/ai/aiberto-transcribe                         │
│  prepareAsk → fast-path → runChatHarness → inferText        │
│  invokeTool → registry dispatcher → Owned ports             │
└───────────────────────────┬─────────────────────────────────┘
                            │
              ┌─────────────┴──────────────┐
              ▼                            ▼
     Text provider (Ollama/BYOK)     SQLite domain modules
```

### Single source of truth for tools

- **Host registry** `server/src/application/aiberto-tools/registry.ts` is authoritative for IDs/schemas/kinds.
- FE `aiberto-tool-catalog.ts` is a **UI mirror** (+ informational MCP group). Drift risk if FE catalog lags registry.
- Ask harness learns tools via `tool-protocol.ts` lean prompt built from registry — not OpenAI native `tools[]`.

### Agent loop

1. Optional **FE fast-path** (instant tools).
2. Host **fast-path** (deterministic create/open/nav/list).
3. Else / hybrid: **JSON text protocol** `{"tool","args"}` parsed from model text; max **5** rounds; no native `tool_calls` API usage found in `text-inference.ts`.

### MCP

**Not implemented** as a Model Context Protocol server/client in this worktree. UI and docs describe “Extern per MCP” as a future/external path. Runtime integration is proprietary HTTP tools + ask harness only. See `TOOL-MATRIX.md`.

---

## 2. Ist-Zustand — features present locally

| Area | Status on dirty tree |
|------|----------------------|
| Companion dock + mascot/hatch | Yes |
| Chat + SSE + tool cards | Yes |
| Client + Host fast-path | Yes (create-first, intent head 480) |
| Hybrid create → model evaluation | Yes (`needsModelEvaluation`) |
| Write tools (character/project/session) | Yes |
| Read tools (library domains) | Yes |
| Navigate allowlist | Yes |
| Local Whisper transcribe | Yes (module + docs) |
| Memory/history localStorage | Yes |
| OpenUI renderer | Yes (tools-off path) |
| MCP server | **No** |
| Lore/Atlas/Inventory write tools | **No** |
| Native provider tool_calls | **No** |

---

## 3. Belegte Befunde (prioritized)

Evidence: code + self-tests + prior session/runtime observations documented in repo/perf notes. No speculative severity inflation.

### P0 — Product / correctness (belegt)

1. **MCP advertised but not shipped**  
   - Evidence: `AiConnectionChoice.tsx` (“noch nicht angeschlossen”); no MCP server package; acceptance harness marks MCP out of scope.  
   - Impact: Users selecting “Extern per MCP” get guidance without a working SagaTree MCP endpoint.

2. **Tool protocol is JSON-in-text, not native tool calling**  
   - Evidence: `tool-protocol.ts` + `parseToolCallFromModelText`; `text-inference.ts` messages without `tools`/`tool_calls`.  
   - Impact: Model may emit invalid JSON; harness recovers with SYSTEM nags — extra rounds/latency. Acceptance explicitly deferred native tools.

3. **Provider model identity mismatch risk**  
   - Evidence: DB meta `glm-5.4` + `https://ollama.com/v1`; local tags have `glm-5.1:cloud` not `glm-5.4`; earlier live failure `model 'glm-4b' not found`.  
   - Impact: Ask can fail at inference after tools succeed → user sees provider/stream errors.

### P1 — Reliability (belegt in code / recent fixes; re-test status mixed)

4. **SSE abort on navigate (addressed in dirty tree, live re-test NICHT GETESTET this audit)**  
   - Evidence: ChatPanel previously aborted on unmount; navigate deferred after stream; host `write()` swallows disconnect (`ai-routes.ts` dirty).  
   - Residual risk: Other remounts (phone/desktop sheet swap) still possible.

5. **Long-question limit / stale error copy (addressed)**  
   - Evidence: `AIBERTO_ASK_MAX_QUESTION_CHARS = 120_000`; parse reasons `too_long|empty|missing`.  
   - Prior user-facing bug with “1–2000” while limit already higher — fixed in dirty tree.

6. **Create vs open-strongest intent collision (addressed)**  
   - Evidence: create-first + `createish` guard + tightened `STRONGEST` in `chat-fast-path.ts` / client mirror.  
   - Covered by `aiberto-chat-fast-path.self-test` PASS.

### P2 — Quality / coverage (belegt)

7. **AIB-05 chat UI self-test FAIL**  
   - Evidence: `TEST-RESULTS.md` — `FAIL: safe markdown renderer`.  
   - Impact: Regression signal in chat UI surface; not investigated/fixed (audit read-only).

8. **FE ↔ Host tool catalog duplication**  
   - Evidence: parallel catalogs; MCP group only on FE.  
   - Impact: Drift / incomplete Capabilities UI if registry grows.

9. **Domain capability gap**  
   - Evidence: lorekeeper, atlas, media, marketplace write, NPC/item write modules exist; no Aiberto tools — `TOOL-MATRIX.md`.  
   - Impact: Complex worldbuilding asks fall back to LLM prose or navigate-only.

10. **Idempotency of writes**  
    - Evidence: `character.create` always inserts; no idempotency key in tool args.  
    - Impact: Retry after partial SSE failure can duplicate characters.

### P3 — Hygiene

11. **LS history truncates to 4k while ask can send 120k**  
    - Evidence: `AibertoChatPanel` persist slice; live chat holds fuller text.  
    - Impact: Remount from LS alone loses lore body (live store mitigates in-session).

12. **Ask rate limit 10/min** may throttle iterative tool debugging by power users (constant only; not load-tested).

---

## 4. Unbestätigte Architektur-Risiken (nicht als Defekt gewertet)

| Risk | Why unconfirmed |
|------|-----------------|
| Token cost of hybrid lore+update loops | No live token meter capture this audit |
| Cloud `glm-5.4` availability/SLA | Not probed against ollama.com with auth |
| Race: double Send while busy | UI `busy` gate present; no concurrency stress test |
| Policy gaps for GM vs player on project.update | Code paths exist; multi-role E2E not run |
| OpenUI XSS/markdown edge cases | AIB-05 fail may relate; not bisected |

---

## 5. Security / ownership (summary)

- Tools strip elevated client fields; owned ports for character writes.  
- Cross-owner character.get denied (AIB-06 PASS).  
- Ask/tools require cookie session + policy actions.  
- Rate limits + body size caps present.  
- Secrets scrub tested in AIB-04.  
- Do **not** treat capabilities list as grant.

---

## 6. Offene Fragen

1. Soll MCP als echter Server (stdio/HTTP) kommen, oder bleibt “Extern per MCP” reine UX-Route?  
2. Wann native provider `tools` / `tool_calls` den JSON-Text-Harness ersetzen?  
3. Welche Write-Tools als Nächstes (lore / atlas / inventory) priorisieren?  
4. Soll `character.create` idempotent werden (client request id)?  
5. Welches kanonische Modell-ID-Format (cloud tag vs local tag) gilt in Organize?

---

## 7. How to use this package

1. Read `GIT-STATE.md` before comparing to GitHub.  
2. Use `source/` for full files (not snippets).  
3. Use `TOOL-MATRIX.md` for coverage planning.  
4. Treat `PERFORMANCE.md` missing numbers as **NICHT GETESTET**, not zero.  
5. Re-run failing `aiberto-aib-05-chat-ui.self-test.mjs` when allowed to modify code.
