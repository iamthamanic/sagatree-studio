# Aiberto 2.0 — Ausführungsplanung (lokal)

Stand: 2026-12-09 · Branch `feat/aiberto-companion-rebuild` + dirty tree.

## Reihenfolge (verbindlich)

| Block | Phasen | Status |
|-------|--------|--------|
| **A** Sicherheit/Korrektheit | 1 (+ Idempotenz/Nav aus 4) | **DONE** |
| **B** Unified Registry | 2 | **DONE** (Zod/meta/sync; FE weiter Spiegel) |
| **C** Agent Runtime | 3 | **DONE** (native OpenAI tools + budgets; kein SDK-Rewrite) |
| **D** Domain Integration | 5 | **TEILWEISE** (Lore read; Atlas writes offen) |
| **E** MCP | 6 + Local-First | **TEILWEISE** (Adapter+HTTP+stdio+CM+Activity+Schild; Cloud/E2E-clients open) |
| **F** Memory/UI/Perf | 7–8 | **OFFEN** (bestehendes OpenUI/Memory belassen) |
| **G** Abnahme | 9–10 | **TEILWEISE** (Self-tests PASS; test-gate/E2E offen) |

## Phase 1 — Root Causes (bestätigt)

1. **Tool-Parser:** `extractJsonObject` / `parseToolCallFromModelText` extrahieren Tool-JSON aus Prosa und Fences → Fehlausführung. Fix: nur Ganzantwort-JSON oder `AIBERTO_TOOL_CALL\n{…}`.
2. **Named open fallback:** `pickCharacterFromList` liefert bei fehlendem Namen `rows[0]` wenn `strongest===false`.
3. **Create vs Analyse:** Create-Regex matcht „Charakter machen“ auch bei Analyse-Wunsch; Negationen fehlen.
4. **AIB-05:** erwartet `renderSafeChatMarkdown` in `AibertoChatPanel`; Render läuft über `AibertoOpenUiMessage`.

## Nicht in Phase 1

Native tool_calls, MCP-Server, volle Registry-Zod-Migration (Phase 2+).
