# Acceptance — aiberto-harness-tool-loop

Slug: `aiberto-harness-tool-loop`

## Intent

Aiberto Chat is a **visible SagaTree harness**: freeform chat triggers the Read/Nav tool registry with Cursor-like inline tool-call cards (start → result + preview). `app.navigate` clientActions update the main app. No manual tool buttons. MCP out of scope.

## Preconditions

- Companion chat (`mode: chat`) + Organize/text provider
- AIB-06 tool registry + Policy `aiberto.ask` / `aiberto.tools`
- Tools Read flag on (default)

## Adaptive surface

- Overlay companion dock — **AU-02**, **AU-08**, **AU-09**, **AU-10**, **AU-12**

## Happy Path

- [ ] User message in Chat → host may emit SSE `tool` (start/result) then tokens/`final`
- [ ] Tool cards appear inline in the chat timeline with labelDe, toolId, args/result preview
- [ ] Example path: list characters → get character → optional navigate → skill advice text
- [ ] `app.navigate` result applies `navigateToPath` in the FE and shows “Navigiert zu …”
- [ ] Max 5 tool rounds per turn; then final answer
- [ ] `mode: rulebook` unchanged (no tool loop, evidence gate intact)

## Edge Cases

- [ ] Unknown / forged tool id → error card, no elevated side effects
- [ ] Tool denied (owned ports / Policy) → denied status on card; chat continues or explains
- [ ] No provider → `not-configured`; no fake tool events
- [ ] Budget / rate limit → DE error, fail closed

## Security Coverage

- SC-01: character/inventory tools stay Owned-Ports
- SC-02: only registry ids; client cannot invent tools or elevate via args (`stripElevatedArgs`)
- SC-03: ask rate limit + tools budget unchanged
- SC-06: no secrets/keys in SSE previews; truncated sanitized JSON
- B-01/B-02: session actor only
- B-09: no client-supplied userId for authz
- F-xss: safe markdown for assistant text; tool previews plain text
- P-02: no secrets in logs

## Launch Checklist (SC)

- SC-01, SC-02, SC-03, SC-06 in scope (inline)
- SC-04/05/07 — N/A — not a launch ticket

## Implementation Notes

- Host chat harness loop in `aiberto-ask` (max 5 rounds): prompted JSON `{"tool","args"}` → `aibertoTools.invoke` → SSE `tool` start/result → final text
- Protocol: `server/src/application/aiberto-ask/tool-protocol.ts` (parse, catalog prompt, sanitized previews)
- Bootstrap wires `invokeTool` via ref after AIB-06 tools ports exist
- FE: `onTool` in `aiberto-ask-service`; inline `AibertoToolActivityCard` in chat timeline; `navigateToPath` on clientAction
- Self-test: `scripts/aiberto-harness-tool-loop.self-test.mjs`
- MCP / native OpenAI tools API: out of scope (follow-up)
