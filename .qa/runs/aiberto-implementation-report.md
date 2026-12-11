# Aiberto 2.0 — Implementation Report

Stand: 2026-12-09 · lokal `sagatree-lorekeeper` (nicht GitHub `main`)

## Verifizierte Root Causes → Fixes

| Finding | Ursache | Fix |
|---------|---------|-----|
| JSON-in-Prosa/Fence als Tool | `extractJsonObject` zog Fences/`{"tool"` aus Chatter | Strict Ganzantwort / `AIBERTO_TOOL_CALL` |
| Named open Fallback | `pickCharacterFromList` → `rows[0]` bei Miss | Named miss → `null` |
| Analyse → Create | Create-Regex ohne Negation/Analyse-Guard | `hasNegatedCreateIntent` / `hasAnalyzeWithoutCreateIntent` |
| Nav trotz Fehler | ChatPanel navigierte bei jedem `clientAction` | nur `app.navigate` result ok + `terminal==='success'` |
| AIB-05 FAIL | erwartete `renderSafeChatMarkdown` in ChatPanel | OpenUI-Pfad + XSS-Check in `safe-chat-markdown` |
| Doppel-Create | keine Idempotenz | Memory + SQLite `aiberto_tool_idempotency` |
| FE/Host Drift | manuelle Kataloge | Sync-Self-Test + Zod + meta |
| Text-JSON-only | kein natives Tool Calling | OpenAI-compatible native tools + capability detect |
| Welt-Fallback | `project.create` nahm erste Welt | nur bei genau 1 Welt; sonst `worldId` Pflicht |
| Character-Read flach | DTO ohne Sheet | skills/attributes/sheet im DTO |

## Geänderte / neue Dateien (Auswahl)

- `server/src/application/aiberto-ask/tool-protocol.ts`
- `server/src/application/aiberto-ask/chat-fast-path.ts`
- `server/src/application/aiberto-ask/execution-budget.ts`
- `server/src/application/aiberto-ask/index.ts`
- `server/src/application/aiberto-tools/{registry,registry-meta,schemas,idempotency,sqlite-idempotency,index}.ts`
- `server/src/modules/ai/internal/{text-inference,provider-capabilities}.ts`
- `server/src/mcp/aiberto-mcp-adapter.ts`
- `server/migrations/0040_aiberto_tool_idempotency.sql`
- `src/app/ai-assistant/{AibertoChatPanel,aiberto-client-fast-path,aiberto-tool-catalog}.tsx|ts`
- Self-tests unter `scripts/aiberto-*.self-test.mjs`

## Fähigkeiten

| Bereich | Status |
|---------|--------|
| Tool-Parse Safety | **DONE** + Regression |
| Fast-Path Guards | **DONE** + Regression |
| Nav Honesty | **DONE** |
| Idempotent Creates | **DONE** (Memory + SQLite wiring) |
| Unified contracts (Zod/meta/sync) | **DONE** |
| Native tool calls (OpenAI-compat) | **DONE** (capability-gated) |
| Adaptive tool budget | **DONE** (rounds/writes) |
| Lore search/get | **DONE** (read) |
| MCP adapter | **DONE** (in-process + probe; stdio host entry noch dünn) |
| Atlas write tools | **OFFEN** |
| Persistent Run-State DB model | **OFFEN** (UI remount hardening vorhanden) |
| Generative UI expansion | **OFFEN** (bestehendes OpenUI belassen) |
| Perf p95 Messkampagne | **BASELINE fehlt** (siehe Benchmark-Datei) |

## Sicherheit

- Elevated args weiterhin gestrippt
- Writes nur Owned/GM Ports
- Keine Secrets in Previews
- Alle Severities in Reviews listen — hier: Low: Array-Preview-Cap bleibt als ehrliche Truncation; Info: Anthropic native tools noch text-channel
