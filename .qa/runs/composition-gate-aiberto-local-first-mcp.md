# Composition Gate — aiberto-local-first-mcp

- HEAD_SHA: 95a3e69119a8bcd71532ef81708c4374dca2c2eb
- BASE_SHA: 708320d3d9130fe7825d89e6e9ff11f219cb5b6b
- Date: 2026-12-10
- Verdict: CLEAR
- Acceptance tier: host-integrated
- Deferred integration: cloud-remote-chatgpt (optional; productClaimSupported=false until public relay + OAuth E2E)

## Event

External MCP client invokes a SagaTree tool; composed effect is exactly one authorized Owned/Policy write-or-read via the shared registry, with one activity event and optional MCP shield — never a second tool implementation or silent retarget.

## Hop chain

MCP Client (stdio launcher or Streamable HTTP / bundled Studio launcher)
→ Bearer connection token → `aiberto_mcp_connections` owner Actor
→ permission gate (read/write) + optional cloud remote gate (default off)
→ `createAibertoMcpServer` → `tools.invoke` (same registry as Aiberto)
→ activity persist + hub SSE
→ Connection Manager / External Activity cards / mascot `mcp-active` shield

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | One connection owner → one tool effect | Actor from connection.ownerUserId only; no tenant fan-out | pass |
| Invalid/missing | Bad token / read+write / non-loopback | 401 / FORBIDDEN / 403 | pass |
| Two consumers / crash | Two MCP clients same token | Same owner Actor; revoke stops both | pass |

## Flags

none open

## Skip reason

n/a

## Proof notes

- Packaging: bundled Node + `bin/sagatree-mcp` (Tauri product shell still blocked / documented)
- Real clients: Claude Code + Gemini CLI config verified (2026-12-10)
- UI: activity/shield self-test + Playwright harness screenshots under `.qa/evidence/aiberto-mcp-ui/`
- Full `npm run test-gate` EXIT 0 on this worktree after ATL2-R01 hang fix + zod audit pin
