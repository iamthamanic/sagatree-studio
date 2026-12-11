# Aiberto MCP Architecture

## Regel

MCP ist ein **Adapter** auf `createAibertoToolsUseCases` — keine zweite Tool-Business-Logic.

```
External MCP Client
        │ stdio (Phase 6 lokal)
        ▼
createAibertoMcpServer (server/src/mcp/aiberto-mcp-adapter.ts)
        │ resolveActor() → echter Host-Actor
        ▼
tools.invoke(actor, { toolId, args })
        ▼
Domain ports (Owned / Policy / Lorekeeper)
```

## SDK

- Dependency: `@modelcontextprotocol/sdk` (official TypeScript SDK)
- `McpServer` + tool registration from Zod shapes (`AIBERTO_TOOL_INPUT_SCHEMAS`)
- Transport: Stdio vorgesehen; Streamable HTTP bewusst noch nicht produktisiert

## Authentifizierung

- Actor kommt **nur** aus `resolveActor()` (Host-Session / solo-local bridge)
- Modell-übergebene Rollen / Owner-IDs / GM-Flags werden in `stripElevatedArgs` verworfen

## Verbindungsstatus (UI)

„Extern per MCP“ darf erst als funktionsfähig gelten nach:

1. Capabilities Discovery (`tools.capabilities`)
2. Erfolgreichem Roundtrip (`probeAibertoMcpRoundtrip` → z. B. `character.list`)

Self-test: `scripts/aiberto-mcp-adapter.self-test.mjs`

## Local-First (2026-12-10)

- Streamable HTTP: `POST/ALL /mcp` (loopback + Bearer) — `aiberto-mcp-routes.ts`
- stdio: `scripts/aiberto-mcp-stdio.mjs` → Host `/mcp` (kein zweites Tool-Core)
- Connections + Activity: migration `0041`, Connection Manager UI, MCP-Schild
- See also: `aiberto-local-first-mcp.md`, `aiberto-mcp-auth.md`, `aiberto-mcp-activity.md`, `aiberto-mcp-client-compatibility.md`

## Offen

- Studio-Installer bundling (kein globales Node)
- Resources/Prompts über Lore/Rules (nur Tools registriert)
- Cloud Remote / OAuth / ChatGPT tunnel (default off, Block 6)
- `write-with-approval` UX + OS keychain for tokens
