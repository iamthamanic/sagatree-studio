# SagaTree Project Wiki

Lightweight, git-versioned knowledge base (`docs/wiki/`) maintained with the `project-wiki` workflow.
Read this index before broad codebase greps; open only the relevant 1–3 topic pages and verify line claims against live code.

> **Compatibility rule:** Canonical contracts live in [`AGENTS.md`](../../AGENTS.md), [`docs/architecture/atlas-v2-architecture.md`](../architecture/atlas-v2-architecture.md), [`docs/architecture/host-modular-monolith.md`](../architecture/host-modular-monolith.md), and [`src/THEME_GUIDE.md`](../../src/THEME_GUIDE.md). Wiki pages summarize, cross-link, and record lessons learned without contradicting them.

## Architecture

| Page | Summary |
| --- | --- |
| [`architecture/solavis-engine.md`](architecture/solavis-engine.md) | Shared zero-React Three.js core (`engine`, `quality`, `ibl`, `postfx`, `pbr`) owned by `src/infrastructure/solavis-engine/` and enforced by `architecture-boundary-check.mjs` (`#1461`). |
| [`architecture/atlas-3d-stack.md`](architecture/atlas-3d-stack.md) | `WorldAtlasWorkbench`, `UnifiedAtlasEditor`, `AtlasThreeWorkstation`, 44 `atlas-three/*` modules (`18,729` LOC), 800-LOC ratchet, and Terra Cona slices S1–S10. |
| [`architecture/character-cc-pipeline.md`](architecture/character-cc-pipeline.md) | CC-01 MPFB2 CC0-1.0 master VRMs, CC-02 creator shaders/triangle, CC-03 141 modular GLBs (0 Meshy credits), `public/assets/avatars` `54.83 MiB`, and LiveAct bone-gaze pipeline. |
| [`architecture/aiberto-and-i18n.md`](architecture/aiberto-and-i18n.md) | Aiberto 3-tier system (`Novize`/`Gelehrter`/`Weiser`), 450 offline phrases, real WebLLM Scholar worker & live streaming (`#1458`), MCP tools, and DE/EN `I18N-01/02`. |
| [`architecture/session-playtable-runtime.md`](architecture/session-playtable-runtime.md) | Authoritative SSE + REST session runtime, `serverNowMs` clock-offset sync, GM turn timer, optimistic 2D board moves/rollback, and FLIP glide (`#1479`). |
| [`architecture/lorekeeper.md`](architecture/lorekeeper.md) | Host-backed Lorekeeper (Wiki + create modal, whiteboard Canvas w/ SVG arrows & freehand pen, always-visible Chronicle timeline, Notes w/ Radix Select filters & Zero-Spoilers). |
| [`architecture/desktop-tauri-alpha.md`](architecture/desktop-tauri-alpha.md) | Tauri 2 desktop shell (`src-tauri/`), loopback Node/Hono sidecar, Ed25519 GitHub Releases updater, and 3-OS Alpha workflow (#788). |
| [`architecture/homebrew-editor.md`](architecture/homebrew-editor.md) | Issue `#1502` Slice 1 (`HB-01`..`HB-03`): declarative `src/domains/homebrew/`, Core v0.1 catalog (`150/450/75`), SQLite immutable releases, and `/library/homebrew` editor. |
| [`architecture/ruleset-kernel-and-dnd5e-srd52.md`](architecture/ruleset-kernel-and-dnd5e-srd52.md) | Shared `defaultRulesetRegistry` (`sagatree-core` + `dnd-5.5e`), strict CC-BY-4.0 SRD 5.2.1 provenance (`#1366`), and pure D&D 5e core rules (`#1367`). |
| [`architecture/saga-roles-and-host-ownership.md`](architecture/saga-roles-and-host-ownership.md) | GRP-01 (`#1606`): canonical `SagaRole` (`gm`/`co_gm`/`player`/`spectator`), migration `0047`, `host_metadata`, Host ≠ GM policy, role assignment & atomic handover. |
| [`architecture/bbb-engine.md`](architecture/bbb-engine.md) | BBB-Engine (`#1569`): `BuildingBlueprintV1`, `AssetBlueprintV1`, `GarmentBlueprintV1`, `fit_modular_kit_piece.py`, and Wave 1 Euro/Dornell 28-piece BOM. |

## Decisions

| Page | Summary |
| --- | --- |
| [`decisions/design-tief-obsidian-and-style-c.md`](decisions/design-tief-obsidian-and-style-c.md) | `Tief-Obsidian` Dark & `Warmes Papier` Light tokens, full Petrol tabs, matte flat surfaces, and 14 Style-C signature icons. |

## Pitfalls

| Page | Summary |
| --- | --- |
| [`pitfalls/ci-and-testing.md`](pitfalls/ci-and-testing.md) | SwiftShader WebGL contention, `mig-002.json` contract hashes, 800-LOC ratchet gate, worktree isolation (`no --delete-branch`), `test-gate` artifacts, and 8-shard E2E. |

## Chronological Log

- [`log.md`](log.md) — Append-only timeline of ingests, decisions, fixes, and lint passes (`grep "^## \[" docs/wiki/log.md | tail -10`).
