# Composition Gate — npc-label-nsc-retire

- HEAD_SHA: 1f4ea2c9e436653c009253e72cdcf757736e4152
- BASE_SHA: 708320d3d9130fe7825d89e6e9ff11f219cb5b6b
- Date: 2026-12-09
- Verdict: SKIPPED
- Acceptance tier: ui-copy

## Event

User-facing German labels rename NSC → NPC; no persistence or host contract change.

## Hop chain

1. **Producer:** n/a (copy-only)
2. **Persist:** unchanged
3. **Transform:** n/a
4. **Consumer:** Atlas workstation + saga catalog/fixture panels

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| label swap | NPC visible | string constants only | pass |
| domain ids | npc-creature unchanged | no schema edits | pass |

## Flags

| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| (none) | — | — | — | — |

## Skip reason

UI string rename only; no host/domain hop composition risk.
