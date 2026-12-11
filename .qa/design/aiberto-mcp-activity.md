# Aiberto MCP Activity

## State machine

`received` → `authorized` → (`awaiting_approval`) → `running` → `success` | `error` | `denied` | `cancelled`

Adapter currently persists/publishes `running` then terminal status.

## Storage

Table `aiberto_mcp_activity` — no secrets, no full chat transcripts, summary only.

## Live

SSE `GET /api/v1/ai/aiberto-mcp/activity/stream` (cookie session, owner-scoped hub).

## UI

- External cards (`AibertoMcpExternalActivityCard`) — not Aiberto chat roles.
- Mascot: `mcp-active` + MCP shield only while `activeExternalOps > 0`.
- `prefers-reduced-motion` disables shield raise animation.
