# Performance — Aiberto fast-path / harness prompt

- Date: 2026-12-09
- Mode: Interaction Investigation (A) + white-box timing
- Samples: in-process Node, n=40 warm (see `/tmp/aiberto-perf-samples.json`)

## Ranking

| Priority | Bottleneck | Evidence | Impact |
|----------|------------|----------|--------|
| P0 | LLM tool rounds on open/list/create intents | Fast-path skips LLM entirely for covered phrases | Perceived Ready: tools.invoke + navigate only |
| P1 | Harness prompt size when LLM fallback | Lean catalog prompt ≈ 3659 chars after rewrite | Fewer tokens / faster first tool decision |
| P3 | detect/plan CPU | p50 ≈ 0.001 ms | Negligible |

## Critical path — „öffne meinen stärksten Charakter“

```
utterance → detect (<1ms) → character.list invoke → pick → app.navigate → shell paint
```

Fully Ready includes portrait/assets after route; Perceived Ready = route change after navigate ClientAction.

## Options kept

1. Fast-path for open/list/create/host/marketplace (KEEP)
2. Lean harness prompt (KEEP)
3. Rejected: reflexive useMemo / worker for detect — not on critical path

## Validation

- `node scripts/aiberto-chat-fast-path.self-test.mjs` PASS
- `node scripts/aiberto-aib-06-tools-read.self-test.mjs` PASS
