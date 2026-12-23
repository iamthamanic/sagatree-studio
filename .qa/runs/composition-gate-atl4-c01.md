# Composition Gate — atl4-c01

- Feature slug: `atl4-c01`
- HEAD_SHA: fc05f404fa39e409372111153c0ea2937f5d7dd8
- BASE_SHA: 147d2595d4d396b9e64cf49e1f938c267aa5f49d
- HOP_DIGEST: a6052740911bf386c7c73c98d47a207fdb277c5b1d0cbbc7b5e2930c912e5250
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/atl4-c01-collab-worldbuilding.self-test.mjs` (6/6 PASS), `scripts/stack-migration-prep-check.mjs` (PASS), `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `e2e/atl4-c01-collab-worldbuilding.spec.ts` (Real-Host 2-context Chromium 1/1 PASS, 14.9s)
- Deferred integration: none — adds deterministic 3-way feature merge & conflict detection, authoritative HTTP 409 conflict snapshots, owner/GM-only TTL presence with bounded global/per-actor caps and delete cleanup, shared Radix Dialog + Button conflict resolution UI, and full concurrent-edit guards in `useWorldAtlasEditor`.

## Event

Two concurrent GM sessions edit the same Atlas map: disjoint feature edits auto-merge cleanly via 3-way merge; same-feature divergent edits return HTTP 409 with the authoritative server snapshot and open `AtlasCollabConflictDialog` with zero silent data loss.

## Hop chain

1. **Domain:** `src/domains/world/atlas/atlas-collab-merge.ts` normalizes defaults via `serializeUnifiedCanvasDoc`, merges disjoint entities across collections, 3-way merges `demoSeed`, and detects wall-delete vs concurrent door-add conflicts.
2. **Backend / Persistence:** `WorldAtlasStore.upsertMap` returns `conflict: { currentRevision, currentMap }` on stale revision `40001` after rollback. `AtlasCollabPresenceRegistry` enforces TTL expiry, per-actor/global caps, delete cleanup, and omits raw `actorId`. `world-atlas-routes.ts` authenticates before body parsing and checks `mapBelongsToWorld` via lightweight SQL.
3. **Infrastructure:** `host-world-http.ts` & `world-atlas-service.ts` throw typed `AtlasRevisionConflictError` carrying `currentRevision` and `serverMap`, plus presence heartbeat/list helpers.
4. **UI:** `useWorldAtlasEditor.ts` auto-retries disjoint 409 merges once with `editedDuringSave`, `activeMapIdRef`, `sentLayers`, `dungeonMeta`, `settlementMeta`, and LOD cache invalidation guards; same-feature conflicts open `AtlasCollabConflictDialog.tsx` (shared Radix `Dialog` + `Button`, Cyan focus rings, `<fieldset>/<legend>`, WCAG AA tokens, `>= 44px` touch targets).

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors / AuthZ | Disjoint edits merge; players denied `403` with zero `conflict` snapshot or presence access | 2-context E2E + SQLite `42501` check + opaque `presenceId`/`isSelf` | **PASS** |
| Invalid/missing | Stale revision returns `409` with snapshot; oversized `clientId` rejected `22023`; wall-delete vs door-add conflicts explicitly | `world-atlas-store` + `atl4-c01-collab-worldbuilding.self-test` (6/6) | **PASS** |
| Two consumers / crash recovery | Concurrent edits during 409 retry or resolve never silently dropped; reload restores cleanly without stale LOD cache | `editedDuringSave` + `activeMapIdRef` + `invalidateMapLodCache` + `reloadFromCollabConflict` | **PASS** |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Concurrent edit loss on 409 retry/resolve | Critical | ui | Fixed | Added `editedDuringSave` + `activeMapIdRef` + `collabConflictRef` guards |
| Unbounded presence `#byMap` | High | backend | Fixed | Added `maxMaps=256`, `maxPerActor=4`, cross-map sweep, and `removeMap`/`removeWorld` cleanup |
| Custom modal a11y / focus ring / contrast | High | ui | Fixed | Rebuilt on shared Radix `Dialog` + `Button` with `<fieldset>/<legend>` and semantic tokens |
| Wall-delete vs concurrent door-add | High | domain | Fixed | Emits explicit wall conflict before `pruneOrphanDoors` |
| RPC source contract drift | Info | qa | Fixed | Renewed `semantics.json`, `inventory.json`, RPC docs, `mig-002.json`, edge/issue contracts |
