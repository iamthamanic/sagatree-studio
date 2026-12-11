# Composition Gate — aiberto-tool-registry

- HEAD_SHA: WORKTREE (uncommitted aiberto registry/fast-path expansion on `feat/aiberto-companion-rebuild`)
- Date: 2026-12-09
- Verdict: CLEAR

## Event

User asks Aiberto to open / create / host a SagaTree surface; composed effect is exactly one ClientAction navigate and/or one Owned/GM port write.

## Hop chain

Chat utterance → fast-path detect (or LLM tool JSON) → `POST /api/v1/ai/aiberto-tools/invoke` → registry dispatcher (Owned/GM ports + navigate allowlist) → optional `clientAction{type:app.navigate,path}` → FE ChatPanel applies History API + PopState → shell route label.

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| 1 event, N actors | One user → one navigate / one create | Dispatcher uses session actor only; no fan-out to other tenants | pass |
| invalid / missing | Bad route / foreign CH-/SA- / missing title | Allowlist INVALID_ARGS or Owned miss FORBIDDEN; no silent retarget | pass |
| 2 consumers / crash | Double invoke of same create | Two explicit writes if user/LLM asks twice (no outbox); navigate idempotent | pass |

## Flags

| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `silent-fallback:` sheet wipe on update | blocker | character.update → sheet store | Partial `sheet` would replace entire JSON | done — merge skills/attributes/sheet onto current |
| `identity:` SA/CH public ids | flag | navigate / write resolve | History IDs vs library | done — listOwned + publicId resolve; archived SA denied on navigate |
| `cardinality:` host session | note | host-session-live | Could create session every time | done — reuse open SE- when present; create only if none |

## Skip reason

n/a
