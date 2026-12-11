# Acceptance — aiberto-local-first-mcp

## Intent

SagaTree ships a Local-First MCP surface over the shared Aiberto tool registry so external MCP clients can use the same authorized tools as in-app Aiberto, with explicit per-connection permissions and observable activity (including Aiberto MCP shield).

## Preconditions

- Host with SQLite (`SAGATREE_DATA_DIR`) and migrations including `0041_aiberto_mcp_connections.sql`.
- User authenticated (cookie) or solo-local host.

## Happy Path

1. User opens Einstellungen → AI & MCP → Connection Manager.
2. Creates a connection (read or write); receives one-time token + manual config.
3. External client connects via Streamable HTTP `http://127.0.0.1:<port>/mcp` with Bearer token **or** stdio launcher with env token.
4. Tool discovery lists registry tools; authorized `character.list` succeeds.
5. Activity event appears in feed; Aiberto shows MCP shield while run is active.
6. Revoke connection → further MCP calls denied.

## Edge Cases

- Non-loopback `/mcp` → 403.
- Missing/invalid token → 401.
- Read-only connection + write tool → FORBIDDEN before domain write.
- Host offline + stdio → launcher exits with clear error (no silent success).
- Claimed client type is label only — UI shows „Externer MCP-Client“ when unverified.

## Security Coverage

- B-owner-scope: actor from connection owner; stripElevatedArgs unchanged.
- No session cookie to MCP clients.
- Token hash-at-rest; revoke rotates hash.

## Composition Gate

See `.qa/runs/composition-gate-aiberto-local-first-mcp.md`.

## Implementation Notes

- Adapter: `server/src/mcp/aiberto-mcp-adapter.ts`
- HTTP: `server/src/api/aiberto-mcp-routes.ts`
- stdio: `scripts/aiberto-mcp-stdio.mjs`
- UI: Connection Manager + Activity Bridge/Feed + MCP shield
- Cloud remote: documented deferred (default off)
