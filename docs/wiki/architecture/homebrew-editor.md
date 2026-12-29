---
title: Homebrew Editor Architecture (HB-01..HB-03)
updated: 2026-12-29
status: active
sources:
  - src/domains/homebrew/
  - src/domains/rules/kernel/
  - server/migrations/0044_homebrew_packs.sql
  - server/src/modules/rulesets/internal/homebrew-ports.ts
  - server/src/modules/rulesets/internal/homebrew-store.ts
  - server/src/api/homebrew-routes.ts
  - src/infrastructure/homebrew/homebrew-service.ts
  - src/app/library/homebrew/
  - Issue #1502
---

# Homebrew Editor Architecture (Slice 1: `HB-01`..`HB-03`)

## Overview
Issue `#1502` introduces declarative, ruleset-scoped Homebrew authoring under **Bibliothek → Homebrew** (`/library/homebrew` and `/library/homebrew/:packPublicId/edit`) without introducing a second dice engine or modifying core rulesets in place.

## Layer Boundaries
- **Rules Kernel Extension (`src/domains/rules/kernel/`):** Optional `RulesetContentExtensionApi` attached to `SAGATREE_CORE_RULESET` (`rankMinimumLevels`, `rankMinimumLowerSourceAbilities`, Core §12.6 `rankDamageGuidance`, `maxSpecializationBonus`, valid resistances, `validateDiceFormula`, `validateEntryForRuleset`).
- **Pure Domain (`src/domains/homebrew/`):** Zero React/HTTP/Node imports, erasable TS + explicit `.ts` relative imports (shared identically by Node Host `--experimental-strip-types` and Vite):
  - `types.ts` — Manifest, declarative rule blocks, `auto | gm_decision | unsupported` support tiers.
  - `checksum.ts` — Canonical sorted JSON + pure-TS synchronous SHA-256 checksum.
  - `validation.ts` — Schema/bounds/dice checks, executable script & prototype-key rejection, entry/dependency cycle detection, unresolved `item_ability_ref` checks, Core §12.6 average-damage balance warnings (non-blocking).
  - `execution.ts` — Deterministic preview evaluation using `defaultRulesetRegistry.get(rulesetKey)` (test characters incl. Mira lvl 6, world profiles incl. `gegenwart_no_magic` magic=0 lock, zero live-data mutation).
  - `catalog/` — Reproducible importer (`core-catalog-importer.ts`, `scripts/import-core-ability-catalog.mjs`) converting SagaTree Core v0.1 (`150/150` mechanics, `450/450` setting variants, `75/75` valid example paths, `5` fixed core abilities with `0` duplicates; `auto=91`, `gm_decision=59`, `unsupported=0`).
  - `geisterjaeger-fixture.ts` — Reference Core pack (`Wolfsbiss` copy of `s-animal`/`Tiergeist-Ruf`, `Nachtfährte` situational `+2` specialization, `Mondamulett` `item_ability_ref` sharing usage counter).
- **Host Persistence & API (`server/`):**
  - Migration `0044_homebrew_packs.sql` (`STRICT` tables owned by `rulesets`): `homebrew_packs`, append-only `homebrew_pack_releases`, `homebrew_saga_releases`.
  - `homebrew-ports.ts` — Strict owner-scoped drafts (ignores client `role`/`ownerUserId`), fail-closed release validation, immutable `V1`/`V2` snapshots, optimistic concurrency (`409`), GM-only saga release decisions via `PolicyService` (`session.gm` / `player.project.read`), non-owner GM probing guard.
  - `server/src/api/homebrew-routes.ts` — Mounted inside `create-app.ts` (`Cache-Control: no-store`, `readBoundedRequestText`, `isJsonMediaType`, 60 writes/min rate limit). Zero edits to `server/src/http/route-registry.ts`.
- **Frontend Facade (`src/infrastructure/homebrew/`):** `homebrewService` using `credentials: 'include'`.
- **UI (`src/app/library/homebrew/`):** Modular components (`≤ 443` LOC each), `Tief-Obsidian` / `Warmes Papier` tokens, `@phosphor-icons/react`, DE/EN `homebrew` i18n namespace, `@container/main` + `useAdaptiveContentBand` switching between 3-column desktop and `Inhalt / Bearbeiten / Testen` mobile tabs (`min-h-11` touch targets).

## Slice Boundary
- **Slice 1 (done):** `HB-01` + `HB-02` + `HB-03`.
- **Slice 2 (pending):** `HB-04` (CharacterEditor learning & playtable execution + Mondamulett live verbuchung) and `HB-05` (comparison scenarios) — intentionally deferred to keep parallel branches (`CC-10`, `#1479`, `#1494`) collision-free.
