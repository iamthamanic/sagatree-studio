# SagaTree Wiki Log

Append-only chronological record. Tags: `ingest`, `decision`, `fix`, `lint`.

## [2026-12-25] ingest | Bootstrap Project Wiki from main @ b3a09dc60
- Updated: `docs/wiki/index.md`, `docs/wiki/architecture/atlas-3d-stack.md`, `docs/wiki/architecture/character-cc-pipeline.md`, `docs/wiki/architecture/aiberto-and-i18n.md`, `docs/wiki/decisions/design-tief-obsidian-and-style-c.md`, `docs/wiki/pitfalls/ci-and-testing.md`
- Source: `origin/main` @ `b3a09dc60` (PR `#1434`, Atlas S9 audit bugfixes)
- Note: Initialized project wiki alongside slimmed `AGENTS.md` (< 12 KB) to cut agent context load and keep cross-session architecture/pitfall context grounded in exact paths.

## [2026-12-25] fix | Sequential WebGL contexts in atlas-product.spec.ts & docs-only E2E fast-path
- Updated: `docs/wiki/pitfalls/ci-and-testing.md`
- Source: `scripts/stack-migration-db/atlas-product.spec.ts`, `scripts/ci-docs-only-check.mjs`, `.github/workflows/verify.yml`
- Note: Eliminated SwiftShader GPU contention between `ownerContext` and `playerContext` and added a fail-closed docs-only fast-path skipping the 8 Browser E2E shards on pure Markdown PRs.
