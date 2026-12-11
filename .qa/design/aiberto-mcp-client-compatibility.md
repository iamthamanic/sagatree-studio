# Aiberto MCP Client Compatibility Matrix

Last reviewed: 2026-12-10 · Auto-refreshed by real-clients self-test

| Client | Status | Protocol | Configured | Tool roundtrip | Notes |
|--------|--------|----------|------------|----------------|-------|
| Host / MCP SDK | Verifiziert | yes | n/a | read ok | live-host + protocol probe |
| Claude Code | verified-config | yes | yes | no | Claude Code HTTP MCP registration + get/list. Tool roundtrip requires interactive session — not automated here. |
| Gemini CLI | verified-config | yes | yes | no | Gemini CLI HTTP MCP add/list/remove. Interactive tool call not automated. |
| Codex CLI | not-tested | — | — | — | codex binary missing |
| Cursor | protocol-compatible | yes | no (global mcp.json untouched) | no | Cursor uses mcp.json stdio/HTTP. Global ~/.cursor/mcp.json was not mutated. Streamable HTTP + Bearer matches Cursor remote MCP shape; stdio launcher matches Cursor command/env servers. |
| ChatGPT | Nicht unterstützt | — | — | — | Cloud foundations only; productClaimSupported=false |

Evidence: `.qa/evidence/aiberto-mcp-real-clients/results.json`
