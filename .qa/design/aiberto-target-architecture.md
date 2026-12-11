# Aiberto 2.0 — Target Architecture

Stand: 2026-12-09 · Worktree `sagatree-lorekeeper` · Branch `feat/aiberto-companion-rebuild`

## Alte Architektur (Ist vor diesem Auftrag)

```
Chat UI → host aiberto-ask (SSE)
            ├─ fast-path regex → tools.invoke
            └─ LLM text → parseToolCallFromModelText (JSON-in-prose/fences)
                 └─ aiberto-tools dispatcher → domain ports
FE catalog (hand-synced) ≠ host registry risk of drift
MCP: UI label only
```

## Neue Architektur (Ziel, teilweise umgesetzt)

```
                    ┌─────────────────────────────┐
                    │  Unified Tool Contracts     │
                    │  registry + Zod schemas +   │
                    │  registry-meta (risk/idem)  │
                    └─────────────┬───────────────┘
          ┌───────────────────────┼───────────────────────┐
          ▼                       ▼                       ▼
   In-app Agent            MCP Adapter              FE Catalog
   (aiberto-ask)           (stdio MCP)              (sync-gated)
          │                       │
          └───────────┬───────────┘
                      ▼
              tools.invoke (Owned/Policy)
                      ▼
           character / lore / world / …
```

### Ausführungsarten

| Modus | Wann | Implementierung |
|-------|------|-----------------|
| Deterministic | eindeutige Nav/List/Open | `chat-fast-path` / client fast-path |
| Single-step Agent | eine Tool-Entscheidung | Harness 1 Round + native/text tools |
| Multi-step Agent | Lore→Create→Verify | Adaptive Budget + Schreib-Cap |

### Tool-Calling

- **Native OpenAI tools** wenn Provider `openai-compatible` (nicht Anthropic).
- **Strict text channel** sonst: nur Ganzantwort-JSON oder `AIBERTO_TOOL_CALL` — Fences/Prosa inert.
- Ollama: default text; `AIBERTO_NATIVE_TOOLS=1` opt-in.

### Persistenz

- Create-Writes: `aiberto_tool_idempotency` (Migration 0040) + Memory-Store in Tests.
- Run-State getrennt vom React-Panel: **teilweise** (Abort-on-unmount entfernt, deferred nav); vollständiges Run-Modell noch offen.
