---
title: Lorekeeper Architecture (Wiki, Canvas, Chronicle, Notes & Zero-Spoilers)
updated: 2026-12-26
status: active
sources:
  - server/src/modules/lorekeeper/index.ts
  - server/src/modules/lorekeeper/internal/lorekeeper-chronicle-store.ts
  - server/src/api/lorekeeper-routes.ts
  - server/src/api/lorekeeper-routes-canvas.ts
  - server/src/api/lorekeeper-routes-extras.ts
  - src/infrastructure/lorekeeper/lorekeeper-service.ts
  - src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx
  - src/app/lorekeeper/workspace/LoreWikiPane.tsx
  - src/app/lorekeeper/workspace/LoreCanvasPane.tsx
  - src/app/lorekeeper/workspace/LoreChroniclePane.tsx
  - src/app/lorekeeper/workspace/LoreNotesPane.tsx
---

# Lorekeeper Architecture

Saga-scoped worldbuilding suite mounted under `/api/v1/sagas/:sagaPublicId/lorekeeper` and rendered at `/sagas/:sagaPublicId/lore/:pane`.

## Host Module & HTTP Routes

- **Module:** `server/src/modules/lorekeeper/index.ts` (SQLite store split across `internal/lorekeeper-store-shared.ts`, `lorekeeper-article-store.ts`, `lorekeeper-chronicle-store.ts`).
- **Route files** (each `<= 800` LOC):
  - `server/src/api/lorekeeper-routes.ts` — route mounting & bootstrap/search/mentions.
  - `server/src/api/lorekeeper-routes-articles.ts` — categories, entity types, articles, reveal, relationships.
  - `server/src/api/lorekeeper-routes-canvas.ts` — boards (`GET`/`POST`/`PATCH`), bundle (`GET`), nodes (`POST`/`DELETE` with transactional incident-edge cascade), edges (`POST`/`DELETE`). Archived boards (`archived = 1`) fail closed with `404` on reads and writes.
  - `server/src/api/lorekeeper-routes-extras.ts` — calendars, ages, events (`POST`/`PATCH`/`DELETE`), notes (`GET`/`POST`/`PATCH`), quests, markdown import, proposals, publish preview.
- **Zero-Spoilers:** All reads/lists/searches/mentions filter by `canSee()` (`party` / `gm_only` / `selected_players` / `private`). Event mutations are GM-only; board/node/edge mutations require GM or board owner.

## Layered Frontend (`src/app/lorekeeper/workspace/`)

- **Zero native `<select>` elements:** All dropdowns across Wiki, RelationsCard, Canvas, Chronicle, Notes, WorldSettingsBar, Relationships, and Quests use Radix `<Select>` (`src/shared/ui/select.tsx`).
- **DE/EN i18n:** All labels under `src/lib/i18n/locales/{de,en}/workspace.ts` (`lore.*`), enforced by `scripts/i18n-02-parity-drift-check.self-test.mjs`.
- **Paned Workspace (`LorekeeperWorkspace.tsx`):** Thin Radix `<Tabs>` container mounting:
  - **Wiki (`LoreWikiPane.tsx` + `LoreArticleCreateModal.tsx` + `LoreArticleRelationsCard.tsx`):** 2-column layout (search, category filter chips, List/Cards/Table switcher left; editor, visibility, `@`-mentions, relations mini-graph, backlinks right). New articles open in a Radix `<Dialog>` modal. `LoreWikiPane.tsx` pin removed from `.qa/loc-ratchet.json`.
  - **Canvas (`LoreCanvasPane.tsx` + `LoreCanvasToolbar.tsx` + `LoreCanvasBoardChrome.tsx` + `LoreCanvasNodeCard.tsx` + `LoreCanvasEntityModal.tsx` + `lore-canvas-types.ts`):** Board CRUD (`PATCH`/`archived`), 8 whiteboard tools (`V` select, `H` pan, `T` text, `S` sticky, `C` connect arrow, `F` frame, `P` freehand pen, `L` link SagaTree entity), SVG Bezier arrows with arrowheads, freehand polylines, zoom/fit, grid toggle, undo/redo, selected-node context bar. Tooltips use `pinOnClick={false}` so toolbar clicks activate tools directly.
  - **Chronicle (`LoreChroniclePane.tsx` + `LoreChronicleEventModal.tsx`):** Always-visible visual timeline axis (`data-lorekeeper-timeline-axis`) with dashed epoch markers and inline `+ First event` CTA even at 0 events. Alternating 2-column rail on `@[44rem]+`, Storygraph flow + mini-SVG, GM Event Modal for create/edit/delete.
  - **Notes (`LoreNotesPane.tsx` + `LoreNoteModal.tsx`):** Radix `<Select>` author/time filters, visibility chips (`All` / `Pinned` / `Private` / `Shared` / `GM only`), 1-click pin toggle, Radix `<Dialog>` create/edit/archive modal.

## Verification

- Self-tests: `scripts/lore-01-lorekeeper-upgrade.self-test.mjs`, `scripts/lorekeeper-ux-overhaul.self-test.mjs`.
- E2E: `e2e/lore-01-lorekeeper-upgrade.spec.ts`, `e2e/lorekeeper-ux-overhaul.spec.ts`.
