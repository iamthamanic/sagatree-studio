# Aiberto MCP Integration Tests

Date: 2026-12-10

| Test | Result | Evidence |
|------|--------|----------|
| Registry → MCP server create | PASS | `aiberto-mcp-adapter.self-test.mjs` |
| Probe character.list | PASS | same |
| SQLite connections + revoke | PASS | `aiberto-mcp-local-first.self-test.mjs` |
| Permission read blocks write | PASS | same |
| Activity hub fan-out | PASS | same |
| Streamable HTTP live client roundtrip | Nicht getestet | needs running host + MCP Inspector |
| stdio launcher E2E | Nicht getestet | needs host + token |
| Cursor / Claude Desktop live | Nicht getestet | manual client install |
| ChatGPT remote | Nicht unterstützt | Block 6 deferred |
