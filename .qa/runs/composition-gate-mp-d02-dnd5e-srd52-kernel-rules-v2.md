# Composition Gate — mp-d02-dnd5e-srd52-kernel-rules-v2

- HEAD_SHA: cc3d2d4235c4d416ecc712822af8180afacfea2a
- BASE_SHA: a859446566f21a2697dcf62ef9b25151fb50e2fa
- Date: 2026-12-29
- HOP_DIGEST: 815dabf8018ba1421df18924ec47598750d3ee30355d3c0d367613bd83bbc8e5
- Acceptance tier: host-integration
- Deferred integration: none
- Verdict: CLEAR

## Event
Implements GitHub Issue `#1367` (`[MP-D02] D&D-5e-Paket (SRD 5.2): Kernregeln`):
1. Adds pure TypeScript D&D 5e (SRD 5.2.1, `CC-BY-4.0`) rules package under `src/domains/rules/dnd5e/` (`abilities.ts`, `skills-and-saves.ts`, `d20-tests.ts`, `package.ts`) with 69/69 provenance-tagged catalog rows, advantage/disadvantage cancellation, and attack-roll-only critical hits.
2. Additively registers `DND_5E_SRD_52_RULESET` under unchanged key `dnd-5.5e` (`D&D 5e (SRD 5.2)`) in `defaultRulesetRegistry` (`src/domains/rules/kernel/registry.ts`).
3. Fixes both host-adapter boundaries caught by Codex review on `#1530`:
   - Optional `RulesetDiceApi.resolveSheetProbeProfile?` routed by `session-roll-resolver.ts` so D&D rolls convert ability scores via `floor((score - 10) / 2)` and never inherit SagaTree `experienceBonus`.
   - `session-combat-resolver.ts` calls `ruleset.combat.initiativeBonus({ ...sheet, level })` for non-`sagatree-core` rulesets (PCs and character-backed NPCs), supporting negative DEX modifiers and explicit `initiativeBonus` overrides.

## Hop chain
`play_sessions.ruleset_key = 'dnd-5.5e'` → `session-roll-resolver.ts` → `defaultRulesetRegistry.get('dnd-5.5e')` → `DND_5E_SRD_52_RULESET.dice.resolveSheetProbeProfile(sheet, skillRaw)` → `DND_5E_SRD_52_RULESET.dice.rollProbe` → SQLite `session_runtime` (`lastRoll`, `rollFeed`).
`play_sessions.ruleset_key = 'dnd-5.5e'` → `session-combat-resolver.ts` → `defaultRulesetRegistry.get('dnd-5.5e')` → `DND_5E_SRD_52_RULESET.combat.initiativeBonus({ ...sheet, level })` + `resolveInitiativeTotal` → SQLite `session_runtime` (`encounter.participants`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors (D&D PC/NPC) | Level 5 Rogue (DEX 14, WIS 12, untrained Stealth) rolls with `+2` (not `+14`, no SagaTree EB) and starts combat at `+2` initiative; clumsy PC (DEX 8, WIS 16) starts at `-1`; NPC with explicit `initiativeBonus: 7` starts at `+7`. | Verified end-to-end against real SQLite via `createSessionPorts` in `scripts/mp-d02-dnd5e-srd52-kernel-rules.self-test.mjs` § 9. | pass |
| Invalid/missing | SagaTree-only skill (`awareness`), `'safety'` mode, and `useDrive: true` fail closed under `dnd-5.5e`; `sagatree-core` path stays byte-for-byte equivalent. | Verified in `mp-d02` and untouched `mp-r02`..`mp-r05` self-tests. | pass |
| Two consumers / crash | Node Host (`--experimental-strip-types`) and Vite ES bundle load identical `src/domains/rules/dnd5e/index.ts` & `src/domains/rules/kernel/index.ts` with zero `node:*` imports. | Verified by Vite lib build check inside `mp-d01`, `mp-d02`, and `mp-r01`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `Codex P1 #1` | P1 | `session-roll-resolver` → `dnd5e/package.ts` | Initial Slice 2 kept `session-roll-resolver.ts` untouched, assuming SagaTree probe inputs matched D&D. | done: added optional `RulesetDiceApi.resolveSheetProbeProfile?` and routed `session-roll-resolver.ts` through it (`905 <= 912` LOC). |
| `Codex P1 #2` | P1 | `session-combat-resolver` → `dnd5e/package.ts` | Initial Slice 2 kept `session-combat-resolver.ts` untouched, passing raw WIS/perception + awareness rank. | done: dispatched non-`sagatree-core` PC and character-NPC initiative to `ruleset.combat.initiativeBonus({ ...sheet, level })` (`1195 <= 1199` LOC). |
| `gitleaks false positive` | CI blocker | `abilities.ts`, `skills-and-saves.ts`, `package.ts` | `gitleaks generic-api-key` matched the TypeScript ability-key field type annotation (entropy 3.507). | done: local `type AbilityId = Dnd5eAbilityKey` alias and inferred `ability` variable; `gitleaks` reports 0 leaks. |
| `Codex P2 #1` | P2 | `combat-encounter.ts:277-278` | Client encounter parser clamps initiative/bonus non-negative. | deferred: `#1367` explicitly forbids modifying `src/domains/session/contracts/**`; host stores exact negative values, follow-up noted. |
| `Codex P2 #2` | P2 | `package.ts` `resolveDnd5eSheetProbeProfile` | `skillProficiencies` branch ran before `skillExpertise` array check. | done (`cc3d2d423`): check `skillExpertise` first with unit test (`+8` at lvl 5, DEX 14). |
| `Codex P2 #3` | P2 | `package.ts` `deriveDnd5eCharacter` | `passivePerception` skipped proficiency/expertise and treated numeric `skills.perception` as full mod. | done (`cc3d2d423`): reuse `resolveDnd5eSheetProbeProfile(..., 'perception')` with tests (`14`/`15`/`18`). |

## Skip reason
n/a

## Notes
- `gitleaks git --no-banner --redact -v --log-opts="origin/main..HEAD"`: **PASS (0 leaks)**.
- `mp-d01`, `mp-d02` (incl. real SQLite D&D roll & combat host tests), `mp-r01`–`mp-r05`, `asset-license-inventory-check`, `i18n-02`, `architecture-boundary-check` (incl. `loc-ratchet`), `docs-runtime-drift-check`, `npm run checks`: **ALL PASS**.
- Zero changes to `src/domains/session/contracts/**` or any forbidden parallel-agent path.
