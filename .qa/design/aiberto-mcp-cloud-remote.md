# Aiberto MCP — Cloud / ChatGPT Remote (Block 6)

Status: **Foundations only · default OFF · productClaimSupported = false**

## Goal

Optional remote MCP clients (notably ChatGPT) may reach the **local** SagaTree host
tool registry without copying domain data into a second cloud backend.

## Constraints

| Rule | Detail |
|------|--------|
| Local-first | SQLite + Owned ports stay on the host |
| Default off | `SAGATREE_MCP_CLOUD_REMOTE` unset/false |
| No open publish | Non-loopback `/mcp` denied unless remote fully configured |
| No fake support | UI/API must not claim ChatGPT supported until remote E2E |

## Required env (all mandatory when remote enabled)

- `SAGATREE_MCP_CLOUD_REMOTE=1`
- `SAGATREE_MCP_REMOTE_PUBLIC_URL` — HTTPS relay/tunnel base (not raw LAN IP)
- `SAGATREE_MCP_REMOTE_OAUTH_AUTHORIZE_URL`
- `SAGATREE_MCP_REMOTE_OAUTH_TOKEN_URL`
- `SAGATREE_MCP_REMOTE_OAUTH_AUDIENCE`

Incomplete config → remote stays gated (`allowNonLoopbackMcpHttp` false).

## Transport preference

1. Authenticated HTTPS relay / reverse tunnel terminating on loopback host `/mcp`
2. OAuth bearer exchange mapped to `aiberto_mcp_connections` (revoke = token dead)
3. Same permission modes as local (read / write / write-with-approval)

## Cost / ops

- Tunnel/relay vendor cost + OAuth IdP
- Host must stay online; cloud is optional overlay
- Prefer owner-operated tunnel over public SaaS when possible

## Remaining external prerequisites (this environment)

- Public HTTPS endpoint / tunnel credentials
- ChatGPT MCP remote connector + OAuth app registration
- Live ChatGPT tool round-trip proof

Until those exist, `productClaimSupported` remains **false**.

## Code

- `server/src/application/aiberto-mcp/remote-access.ts`
- Wired via `aiberto-mcp-routes` status + non-loopback gate
