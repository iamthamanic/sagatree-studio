---
title: Ruleset Kernel & D&D 5e (SRD 5.2.1) Package
updated: 2026-12-29
status: active
sources:
  - src/domains/rules/kernel/index.ts
  - src/domains/rules/kernel/registry.ts
  - src/domains/rules/dnd5e/index.ts
  - src/domains/rules/dnd5e/provenance.ts
  - src/domains/rules/dnd5e/abilities.ts
  - src/domains/rules/dnd5e/skills-and-saves.ts
  - src/domains/rules/dnd5e/d20-tests.ts
  - src/domains/rules/dnd5e/package.ts
  - docs/licensing/srd-5.2-attribution.md
  - deployment/Dockerfile.host
---

# Ruleset Kernel & D&D 5e (SRD 5.2.1) Package

Single-source rules layer loaded identically by Node Host (`--experimental-strip-types`) and Vite frontend builds via explicit `.ts` relative imports and pure erasable TypeScript syntax (zero `node:*`, React, HTTP, or `any`).

## Registered Built-In Packages

`defaultRulesetRegistry` (`src/domains/rules/kernel/registry.ts`) pre-registers:

| Key | Display Name | Version | License | Module |
| --- | --- | --- | --- | --- |
| `sagatree-core` | `SagaTree Core` | `1.0.0` | `AGPL-3.0-only` (code) / `ORC` (written rules) | `src/domains/rules/kernel/sagatree-core.ts` |
| `dnd-5.5e` | `D&D 5e (SRD 5.2)` | `5.2.1` | `CC-BY-4.0` | `src/domains/rules/dnd5e/package.ts` |

`src/domains/session/contracts/{shared-rolls,combat-encounter}.ts` dispatch through `defaultRulesetRegistry` without changes to session contracts.

## D&D 5e (SRD 5.2.1) Modules (`src/domains/rules/dnd5e/`)

- **`provenance.ts` (`#1366` / MP-D01):** Canonical `SRD_5_2_ATTRIBUTION_TEXT` (`CC-BY-4.0`, `5.2.1`), `createSrd52Provenance()`, `isValidDnd5eProvenance()`, `assertDnd5eProvenance()`, and `assertAllRowsHaveValidDnd5eProvenance()`. Rejects `open5e`, `ogl`, `spellbook-edge-quarantine`, `srd 5.1`, `2014`, and empty catalogs. Visible in-app via Settings → Profile (`src/app/profile/LicensesAttributionDialog.tsx`, DE/EN `shellHub.licenses.*`) and in repo via [`docs/licensing/srd-5.2-attribution.md`](../../licensing/srd-5.2-attribution.md).
- **`abilities.ts`:** 6 SRD 5.2 abilities (`STR`–`CHA`), `computeDnd5eAbilityModifier` (`floor((score - 10) / 2)`), 20-row `DND5E_PROFICIENCY_BONUS_TABLE`, and `computeDnd5eProficiencyBonus` (`+2` at levels 1–4 up to `+6` at levels 17–20).
- **`skills-and-saves.ts`:** All 18 SRD 5.2 skills, 6 saving throws, proficiency tiers (`none`/`half`/`proficient`/`expertise`), and `computeDnd5ePassiveScore` (`10 + mod`, `±5` for adv/dis).
- **`d20-tests.ts`:** Advantage/disadvantage resolution (any `>= 1` advantage AND `>= 1` disadvantage cancel to `'normal'`, never stacking) and strict SRD 5.2 crit rule: **critical hits (nat 20, auto-hit) and automatic misses (nat 1, auto-miss) apply ONLY to `'attack-roll'`, NEVER to `'ability-check'` or `'saving-throw'`**.
- **`package.ts`:** Provenance-tagged `DND5E_ACTION_SLOTS` (`main`/`free`/`move`/`reaction`, compatible with unchanged `combat-encounter.ts`), 15 official SRD 5.2 `DND5E_CONDITIONS`, `DND_5E_SRD_52_RULESET`, and `getAllDnd5eCatalogRows()` (69 total rows). Negative DEX initiative modifiers are supported (`bonus` clamped `[-10, 40]`), AC does not subtract flat damage on hit, and `'safety'` / SagaTree Drive rerolls fail closed.

## Host Docker Mirror & Tests

- `deployment/Dockerfile.host` copies `src/domains/rules/dnd5e` alongside `src/domains/rules/kernel` so the Node Host container resolves `registry.ts` imports identically.
- Self-tests (wired into `scripts/test-gate.mjs`):
  - `node --experimental-strip-types scripts/mp-d01-srd-52-licensing.self-test.mjs`
  - `node --experimental-strip-types scripts/mp-d02-dnd5e-srd52-kernel-rules.self-test.mjs`
  - `node --experimental-strip-types scripts/mp-r01-ruleset-kernel.self-test.mjs`
