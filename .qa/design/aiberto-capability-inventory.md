# Aiberto capability inventory (SagaTree surfaces → tools)

Date: 2026-12-09 · Source: shell routes + host ports + companion registry

## Strategy

| Surface class | Agent strategy |
|---------------|----------------|
| Library / settings / create forges / marketplace | `app.navigate` (allowlist) |
| List / inspect owned entities | `*.list` / `*.get` |
| Create / patch owned PCs & GM sagas / host sessions | `character.*` / `project.*` / `session.create` writes |
| Live GM host | `session.create` + `openLive` **or** navigate `…/live/gamemaster` |
| Atlas canvas / pixel edits / media providers | **Out of scope** (no workbench write tools) |

## Allowlist navigation (click-parity)

- Home `/`, Bibliothek tabs, Marketplace
- Character editor `/character-editor`, character `CH-…` (+ `/edit`)
- Saga create `/sagas/new`, saga sections + lore panes + sessions + live views
- Item/Look/NPC create + detail
- Settings: profile, appearance, notifications, audio-video, language, ai, aiberto, providers, account, danger

## Write tools (Owned / GM ports)

| Tool | Effect |
|------|--------|
| `character.create` | PC draft + navigate to `/characters/CH-…` |
| `character.update` | Merge name/level/skills/attributes into owned sheet |
| `project.create` | Blank saga (world auto-pick) + overview navigate |
| `project.update` | GM title/description/status |
| `session.create` | Project session; `openLive` → Live/GM else Prepare |

## Fast-paths (0 LLM)

Open adventure/character, lists, library/settings, create saga/character screens, marketplace, host session (list → live/gm or create).

## Gaps (explicit)

- Inventory item mutations, NPC/Look/Item definition writes, quest/lore wiki edits, world atlas mutations, media generation — not yet in registry (navigate-to-editor only where allowlisted).
