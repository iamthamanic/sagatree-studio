# Composition Gate — lorekeeper-ux-overhaul

- Feature slug: `lorekeeper-ux-overhaul`
- HEAD_SHA: 680087027c54fee9a58419ceab2dc9955e8e9b12
- BASE_SHA: f9a6e54a896d8013a6cd6716b1b0025a6d96e460
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run build` (PASS in 10.00s), `npm run test-gate` (PASS — incl. `lorekeeper-ux-overhaul.self-test.mjs`, `lore-01-lorekeeper-upgrade.self-test.mjs`, `lorekeeper-foundation.self-test.mjs`, `i18n-02-parity-drift-check` 835/835 DE/EN keys, `architecture-boundary-check`), `npm run check:stack-migration-prep` (PASS — `42/42` + `6/6`, 0 stale), `e2e/lore-01-lorekeeper-upgrade.spec.ts` + `e2e/lorekeeper-ux-overhaul.spec.ts` (PASS — 2/2 in 22.8s), screenshots visually verified on DE & EN.
- Deferred integration: Optional follow-ups from adversarial reviews (Low/Info): full `LoreRelationshipsPane.tsx` i18n migration, `lore-visual.tsx` `StatusChip` / `RELATION_LABELS` localization, separating `LoreNotesPane` range vs sort controls, persisting `board.viewport` across reloads, and extracting shared Wiki mention/visibility primitives.

## Event

A saga GM or player uses the overhauled Lorekeeper workspace (`/sagas/:sagaPublicId/lore/:pane`) across Wiki, Canvas, Chronicle, and Notes in German or English:
- Wiki opens `+ Neuer Artikel` in a Radix `<Dialog>` modal with category & visibility Radix `<Select>` controls, `@`-mention autocomplete, calm 2-column overview, relations mini-graph, and 1-click reveal.
- Canvas provides board CRUD (`PATCH` / `archived = 1`), 8 whiteboard tools (`V`/`H`/`T`/`S`/`C`/`F`/`P`/`L`), SVG Bezier arrows with arrowheads, freehand polylines, non-overlapping auto-placement grid, linked SagaTree entities, undo/redo with edge restoration, grid toggle, and zoom/fit.
- Chronicle always renders a visual timeline axis (`data-lorekeeper-timeline-axis`) even at 0 events with inline `+ Erstes Ereignis` CTA, offset-encoded negative-year sort keys, and a GM Event Modal supporting 3-state visibility (`party` / `private` / `gm_only`).
- Notes replaces native `<select>` filters with Radix `<Select>`, visibility chips, 1-click pin toggle, and a create/edit/archive modal.

## Hop chain

1. **HTTP Routes (`server/src/api/lorekeeper-routes.ts`, `lorekeeper-routes-canvas.ts`, `lorekeeper-routes-extras.ts`):** CSRF-protected (`allowSameOriginRead: false`) `PATCH/DELETE /events/:id`, `PATCH /canvas/:boardId`, `DELETE /canvas/:boardId/nodes/:nodeId`, `DELETE /canvas/:boardId/edges/:edgeId`; `CANVAS_NODE_KIND_ALLOWLIST`, `EVENT_TYPE_ALLOWLIST`, `sanitizeCanvasMeta`, bounded coordinates/viewports, string/tag length caps, `lk-node-`/`lk-edge-` ID validation.
2. **Store (`server/src/modules/lorekeeper/internal/lorekeeper-chronicle-store.ts`, `lorekeeper-quests-proposals-store.ts`):** `SAVEPOINT`-based node delete cascading incident edges, `archived = 0` enforcement on boards and notes, project-scoped `refId` validation & Zero-Spoilers redaction for linked articles/quests, row limits (`200` boards / `500` nodes / `1000` edges), non-GM `scope` restriction, `visibility` included on `listMentionCandidates`.
3. **Domain & Infra (`src/domains/lorekeeper/contracts/lorekeeper.types.ts`, `src/infrastructure/lorekeeper/lorekeeper-service.ts`):** Extended `LoreMentionCandidate.visibility`, added `updateEvent`, `deleteEvent`, `updateBoard`, `deleteCanvasNode`, `deleteCanvasEdge`, optional `id` on `createCanvasEdge`, and safe `articleExportUrl` null guard.
4. **App UI (`src/app/lorekeeper/workspace/*`, `src/lib/i18n/locales/{de,en}/workspace.ts`):** Zero native `<select>` elements across `src/app/lorekeeper/`, `LoreWikiPane.tsx` pruned from `.qa/loc-ratchet.json`, non-pinning toolbar tooltips (`pinOnClick={false}`), `Cmd/Ctrl/Alt` shortcut guards, `Warmes Papier` + `Tief-Obsidian` WCAG AA contrast tokens, `>=44px` hit targets, and offset-encoded Chronicle sort keys.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors / isolation | Non-GMs cannot mutate events or foreign boards/notes; outsiders get `403` | Route + store `isGm` / `owner` / `project_id` checks verified on real SQLite + Hono | **PASS** (`lorekeeper-ux-overhaul.self-test.mjs`) |
| Invalid/missing inputs | Invalid `kind`, blank `startSortKey`/note `title`, extreme coords, bad viewport, self-loop edges, unsafe `strokeColor`, oversized `strokeWidth` fail closed | Allowlists, finite bounds, `sanitizeCanvasMeta` strip/clamp, `400` responses | **PASS** (self-test) |
| Two consumers / crash | Archived board writes fail closed; node delete atomically cascades incident edges without breaking outer SQLite transactions; concurrent board switches ignore stale loads | `archived = 0` guard, `SAVEPOINT lore_delete_node`, `boardSeqRef` + `cancelled` guards, serialized `syncQueueRef` | **PASS** (self-test + E2E) |
| Zero-Spoilers linking | Linking `gm_only` article/quest onto `party` board blocked; hidden linked refs redacted in `getBoardBundle` | Server `refId` check + `canSee` redaction + `VisibilityChip` in entity modal | **PASS** (self-test + E2E) |
| Negative-year Chronicle sorting | `-500 < -10 < 0 < 100` in SQLite, JS, and modal round-trip without resetting to `0` | Offset-encoded 9-digit sort keys + legacy regex parser | **PASS** (self-test) |
| DE/EN & Zero native `<select>` | All 4 views render cleanly in DE and EN with 0 `<select>` elements and 100% key parity | `i18n-02-parity-drift-check` (835 keys, 0 missing/unused) + Playwright E2E | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Security: `gm_only` entity onto `party` board + `private` event overwrite | Medium | store/app | Fixed | Validated `refId`, redacted on read, 3-state visibility Select in Event Modal |
| Security: client `nodeId` oracle, unbounded `meta`/`strokeColor`/`coords`, raw `BEGIN` | Medium/Low | api/store | Fixed | `lk-node-`/`lk-edge-` validation, `sanitizeCanvasMeta`, finite bounds, `SAVEPOINT` |
| Arch: undo/redo edge loss, negative-year sort, `Cmd/Ctrl` hijack, pointer cancel | Critical/High | app | Fixed | Edge restore w/ ID, offset sort codec, modifier guard, `onStagePointerCancel` |
| UX/A11y: Warmes Papier `#020617` stage mix, dark petrol text contrast, `<44px` hit targets, edge delete trap | Critical/High | app/css | Fixed | `var(--muted)` stage, `dark:text-cyan-300`, `min-h-11`/`min-w-11` targets, separated edge label/delete |
| Codex P2: read-only shared notes, `selected_players` canvas grants, logical undo/redo history, selectable drawing strokes | P2 | store/app | Fixed (`0c79df779`) | Read-only `LoreNoteModal`, `checkArticleAccess` helper, combined `historyRef` + `syncGenRef` sync, SVG stroke hit-targets + E2E/self-test |
| Residual Low/Info follow-ups | Low/Info | app | Deferred | `LoreRelationshipsPane` & `StatusChip` full i18n, viewport persistence, wiki primitive dedup |
