# Aiberto MCP Auth

## Local

- Connection record in `aiberto_mcp_connections` (owner-scoped).
- Token: 32-byte random, shown once; store SHA-256 only.
- Streamable HTTP: `Authorization: Bearer <token>`; loopback Host/Origin checks.
- Actor for tools = connection `owner_user_id` (solo or remote-account shell) — never claimed client vendor string.
- Permissions: `read` | `write` | `write-with-approval` enforced in adapter before `tools.invoke`.
- Revoke: rotates token hash + disables; further calls 401.

## Explicitly not done (yet)

- OS keychain storage of tokens (prefer for Studio packaging).
- OAuth / PKCE remote (Block 6).
- DNS-rebinding beyond loopback host check.
- Approval UI for `write-with-approval` (gate exists; UX pending).

## Cookies

Session cookies stay on Studio↔Host. External MCP clients never receive SagaTree session cookies.
