# Aiberto 2.0 Local-First MCP — Folgeauftrag Status Matrix

Date: 2026-12-10 · Worktree: `sagatree-lorekeeper` · Branch: `feat/aiberto-companion-rebuild` @ `95a3e691` + dirty overlay

**Formal ECC READY: not claimed** (no merge/PR ship in this turn). Gates below are green.

## Release gates

| Gate | Result |
|------|--------|
| `npm run test-gate` | **EXIT 0** (`Test Gate passed.` / high audit=0) |
| ATL2-R01 hang | Fixed + `atl2-r01-exit-regression: PASS` |
| Composition `aiberto-local-first-mcp` | **CLEAR** |
| ECC READY banner | **Not issued** |

## Requirement matrix

| # | Requirement | Status |
|---|-------------|--------|
| 1 | Diagnose/fix test-gate hang after ATL2-R01 | **Implementiert und getestet** |
| 2 | Packaging without global Node | **Implementiert und getestet** (bundled runtime + launcher); Tauri product shell **Blockiert** (`src-tauri/` absent) |
| 3 | ≥2 real MCP clients | **Implementiert und getestet** — Claude Code + Gemini CLI config; interactive in-app tool roundtrip **Implementiert, nicht getestet**; Codex **Nicht getestet** |
| 4 | MCP activity + Aiberto shield live | **Implementiert und getestet** (live-host activity + UI self-test + Playwright screenshots) |
| 5 | Cloud/ChatGPT remote | **Teilweise implementiert** — foundations default-off; live ChatGPT **Blockiert** (relay/OAuth) |
| 6 | Final QA + status matrix | **Implementiert und getestet** (this file) |

## Evidence paths

- Hang fix: `scripts/atl2-r01-renderer-decision.self-test.mjs`, `scripts/atl2-r01-exit-regression.self-test.mjs`
- Bundle: `scripts/pack-sagatree-mcp-studio-bundle.mjs` + packaging self-test
- Real clients: `.qa/evidence/aiberto-mcp-real-clients/results.json`
- UI: `.qa/evidence/aiberto-mcp-ui/{shield-chain.json,shield-raised.png,shield-lowered.png}`
- Cloud: `.qa/design/aiberto-mcp-cloud-remote.md`, `server/src/application/aiberto-mcp/remote-access.ts`
- Composition: `.qa/runs/composition-gate-aiberto-local-first-mcp.md`

## Notes

- Zod bumped to `^4.6.7` (+ override) to clear npm audit high on MCP SDK→zod advisory; MCP adapter/local-first smoke PASS.
- No commits/pushes/merges performed (per order).
