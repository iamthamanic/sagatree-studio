# Composition Gate — mp-r01-ruleset-kernel-registry (#1354)

- HEAD_SHA: e38dcf079220d8ba6df60dfd42f581a715c7f023
- BASE_SHA: aad8aa87a0db28529fcde06977100973529ce145
- Date: 2026-12-20
- Verdict: CLEAR
- Acceptance tier: `unit-and-build-self-test` (Node `--experimental-strip-types` + Vite programmatic build + full `npm run build` + full `CI=true npm run test-gate`)
- Deferred integration: `dnd-5.5e` Phase 2 ruleset content registration and live multiplayer command routing (tracked in #1351 follow-ups)

## Event

Shared `RulesetPackage` kernel and keyed registry (`src/domains/rules/kernel/*`) added and directly re-exported by Host (`server/src/modules/rulesets/kernel.ts`) with explicit `.ts` imports so Node `--experimental-strip-types` and Vite load the identical source file with zero mirror. `sagatree-core` delegates derived stats and initiative to the canonical `src/domains/rules/sagatree/derived-stats/core-formulas.ts` + `items/carry-capacity.ts` Single Source of Truth, enforces required `attributes` in `character.validate()`, and enforces `MAX_DICE_FORMULA_LENGTH` (128) on raw input before whitespace stripping.

## Hop chain

1. Producer: `src/domains/rules/kernel/{types,rng,dice,sagatree-core,registry,index}.ts` + canonical `src/domains/rules/sagatree/derived-stats/core-formulas.ts` & `items/carry-capacity.ts`
2. Host bridge: `server/src/modules/rulesets/kernel.ts` (pure re-export, zero mirror) + `deployment/Dockerfile.host` (`COPY` for kernel and canonical sagatree rules slices)
3. Frontend consumer: Vite bundle resolves `src/domains/rules/kernel/index.ts` directly (zero Node-only imports; `globalThis.crypto.getRandomValues` CSPRNG)
4. Verification: `scripts/mp-r01-ruleset-kernel.self-test.mjs` wired into `server/package.json` and `scripts/test-gate.mjs`

## Simulations

- **N-actors**: Multiple isolated registries via `createRulesetRegistry()` and concurrent rolls via `createSeededRng()` / `createCryptoRng()` share no mutable per-roll state; `defaultRulesetRegistry` is frozen and cannot be mutated by isolated test registries.
- **Invalid/missing**: Formulas exceeding raw length (`> 128` chars before whitespace stripping) or limits (`1000d6`, `101d6`, `0d6`), invalid sides (`d0`, `d1`, `1d1001`, `1d10000`), invalid keep selectors (`2d20kh3`, `2d20kh1kl1`), malformed strings, out-of-range RNG outputs, missing/empty/non-object `attributes` on character sheets, and unknown/unregistered ruleset keys (`dnd-5.5e`, `unknown-system`) fail closed with typed errors / validation issues.
- **Two consumers / crash**: Both Node Host (`server/src/modules/rulesets/kernel.ts`) and Vite (`src/domains/rules/kernel/index.ts`) load the exact same module with referential identity (`===`) and zero mirrored copies; pure functions hold no persistence state so a crash leaves zero partial writes.

## Flags

(none — `DM_TOOLS_PUBLIC_ACTIVATION_AUTHORIZED` and `RULESETS_PUBLIC_ACTIVATION_AUTHORIZED` remain strictly `false`)
