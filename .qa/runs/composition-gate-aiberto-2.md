# Composition Gate — aiberto-2

- HEAD_SHA: WORKTREE (uncommitted Aiberto 2.0 + Local-First MCP on `feat/aiberto-companion-rebuild` @ 95a3e691…)
- Date: 2026-12-10
- Verdict: CLEAR

## Event

User asks Aiberto to open / analyze / create / host a SagaTree entity; composed effect is exactly the intended Owned/GM write and/or one validated ClientAction navigate — never a silent retarget or prose-JSON write. External MCP clients share the same registry with explicit connection permissions and observable activity.

## Hop chain

Chat utterance **or** MCP Client
→ FE client fast-path **or** host `aiberto-ask` (SSE) **or** `/mcp` Bearer session
→ intent detect / LLM (native tool_calls **or** strict text JSON channel) **or** MCP tool call
→ `tools.invoke` (Zod validate → strip elevated args → dispatcher → domain ports / idempotency ledger)
→ SSE `tool` result (+ optional `clientAction`) **or** MCP activity event
→ ChatPanel: navigate **only if** `app.navigate` result ok **and** stream `terminal===success`; MCP shield only while external ops active
→ shell History route label / Activity feed

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| 1 event, N actors | One user → one navigate / ≤ budget writes | Actor from session/connection only; no tenant fan-out; write budget caps creates | pass |
| invalid / missing | Named miss / prose `character.create` / bad args / foreign CH / bad MCP token | Named → null; fence/prose JSON inert; Zod INVALID_ARGS; Owned miss FORBIDDEN; MCP 401 | pass |
| 2 consumers / crash | Double create with same idempotencyKey; two MCP clients | Ledger returns stored result; remount does not abort in-flight ask; revoke stops MCP | pass |

## Flags

none open

## Skip reason

n/a
