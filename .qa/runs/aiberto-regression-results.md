# Aiberto Regression Results

Stand: 2026-12-09 · lokal ausgeführt

## Automatisierte Self-Tests (PASS)

| Script | Fokus |
|--------|--------|
| `aiberto-tool-protocol-safety.self-test.mjs` | Prose/fence `character.create` inert; named miss; analyse/negation |
| `aiberto-harness-tool-loop.self-test.mjs` | Tool loop + fence inert |
| `aiberto-chat-fast-path.self-test.mjs` | Fast-path intents + 0 LLM |
| `aiberto-aib-05-chat-ui.self-test.mjs` | OpenUI markdown + success-only nav |
| `aiberto-aib-06-tools-read.self-test.mjs` | Capabilities / deny / unknown |
| `aiberto-idempotency.self-test.mjs` | Replay + conflict + Zod |
| `aiberto-registry-fe-sync.self-test.mjs` | Host↔FE IDs + schemas/meta |
| `aiberto-provider-capabilities.self-test.mjs` | Native vs text + budgets |
| `aiberto-mcp-adapter.self-test.mjs` | MCP server + probe roundtrip |

## Matrix (Brief Phase 9) — Abdeckung

| Szenario | Abdeckung |
|----------|-----------|
| Öffne existierenden Charakter | Fast-path / pick tests (Unit) |
| Öffne nicht existierenden | Named miss → null (**PASS**) |
| Analysiere ohne Create | Analyse-Guard (**PASS**) |
| Create mit Lore | Hybrid needsModelEvaluation (bestehend) |
| Wiederhole Create | Idempotency (**PASS**) |
| Teilupdate Skills | mergeCharacterSheet (bestehend; kein neuer E2E) |
| JSON-Beispiel im Chat | Protocol safety (**PASS**) |
| Unbekanntes Tool | invalid / TOOL_UNKNOWN (**PASS**) |
| Ungültige Args | Zod (**PASS**) |
| Fremder Character | AIB-06 deny (**PASS**) |
| Provider unavailable | Harness error path (bestehend) |
| Stream abort / Remount | Code-hardening; kein neues E2E hier |
| Atlas suchen/ändern | **NICHT ausgeführt** |
| MCP Discovery/Call | Adapter probe (**PASS**); externes Client-E2E **offen** |

## Nicht ausgeführt

- Vollständiger `npm run test-gate` (nicht in diesem Lauf gestartet)
- E2E Playwright gegen Live-Host
- Kostenpflichtige Cloud-Provider-Läufe
- Atlas-Domain-Invarianten-Suite

Keine PASS-Meldungen für nicht ausgeführte Gates.
