# Composition Gate — aiberto-mcp-atlas-tools (Atlas Tool-Pack over AIBERTO_TOOL_REGISTRY & MCP)

- HEAD_SHA: ac948bd0b918cb0ffa9c472fbc868fd5136e166b
- BASE_SHA: 6603b2ada813ac4568090a9651a249de281e7a34
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Registers the Atlas Tool-Pack (3 read tools: `atlas.list_maps`, `atlas.get_map`, `atlas.list_places`; 4 reversible proposal/confirm write tools: `atlas.upsert_map_metadata`, `atlas.update_fog_of_war`, `atlas.upsert_building_override`, `atlas.add_pin_or_poi`) in the exact same `AIBERTO_TOOL_REGISTRY` and MCP facade (`POST /api/v1/mcp`), strictly over public `WorldPorts` (`server/src/modules/world/index.ts`), with zero changes to forbidden Atlas UI/3D paths (`src/app/world/atlas/**`, `src/infrastructure/world/atlas-three/**`, `src/domains/world/auenwelt/**`, `scripts/browser-e2e-shard.mjs`), zero `world/internal` imports, zero direct SQLite access, and zero new migrations.

## Event

External MCP client (`POST /api/v1/mcp` with scoped `st_mcp_...` Bearer token) or in-app Aiberto tool invocation calls Atlas read tools (`atlas.list_maps`, `atlas.get_map`, `atlas.list_places`) or Atlas write-proposal tools (`atlas.upsert_map_metadata`, `atlas.update_fog_of_war`, `atlas.upsert_building_override`, `atlas.add_pin_or_poi`). Feature flags `SAGATREE_MCP_ENABLED`, `AIBERTO_TOOLS_READ_ENABLED`, `AIBERTO_TOOLS_WRITE_ENABLED`, and `AIBERTO_TOOLS_WRITE_ALLOWLIST` all default OFF.

## Hop chain

1. Producer: External MCP client (or `scripts/sagatree-mcp-bridge.mjs`) sends `POST /api/v1/mcp` with `Authorization: Bearer st_mcp_...`, or authenticated owner invokes `/api/v1/ai/aiberto-tools/*`.
2. Transport: `server/src/api/mcp-routes.ts` / `server/src/api/ai-routes.ts` gates feature flags, enforces auth & rate limits, and routes MCP read calls through `aibertoTools.invoke(..., { channel: 'mcp' })` and write calls strictly through `aibertoTools.propose(...)` (withholding plaintext confirmation `nonce`).
3. Service: `server/src/application/aiberto-tools/index.ts` checks `hasForbiddenKeyRecursive` before `JSON.stringify` / `stripElevatedArgs`, dispatches Atlas reads to `atlas-tools.ts:dispatchAtlasReadTool`, and returns `409 CONFIRMATION_REQUIRED` for direct write invokes. `atlas-tools.ts` + `write-handlers.ts` validate arguments against Atlas domain bounds, enforce strict unknown-key rejection matching MCP `additionalProperties: false` + `anyOf`/`oneOf` JSON Schemas, enforce strict world-owner write access and `canonical`-only defense-in-depth on `atlas.list_places`, preserve all unrelated map fields on `upsertWorldAtlasMap`, record `world_atlas_map` audit rows, and guard commits via CAS `expectedRevision`.
4. Persistence: Reuses `server/src/modules/world/index.ts` (`WorldPorts`) and existing `aiberto_write_proposals` / `aiberto_tool_audit_log` SQLite tables — zero new tables/migrations and zero `world/internal` imports.
5. Consumer: MCP JSON-RPC 2.0 response (`tools/list`, `tools/call`) or in-app proposal/confirm DTO.

## Simulations

### N-actors
- World owner sees full maps (incl. secret/undiscovered pins, secret floor `-1`, fog-hidden objects, `azgaarMapStoragePath`, GM override notes) and all 3 non-archived places.
- Active Player member (even passing `playerView: false`) sees strictly redacted payloads: zero secret/undiscovered pins, secret floors, fog-hidden objects, `azgaarMapStoragePath`, GM notes, or prematurely party-bound `draft` places; omitting `sagaPublicId` yields `[]`; foreign `sagaPublicId` yields `403 FORBIDDEN`.
- Stranger denied across all 7 tools (`403 FORBIDDEN`); cross-world `mapId` IDOR denied with identical non-disclosing `403 FORBIDDEN`; narrow token denied (`SCOPE_DENIED`); MCP actor cannot confirm proposals (`403 FORBIDDEN`).

### Invalid/missing
- Non-boolean `playerView`, unknown typo keys (`revealZones`), `radius: 1e308`, `floorLevel: 15`, duplicate fog zone IDs, 3-tuple polygon points, polygon missing `x`/`y`, `cust:*` buildingId, `scale: 50`, invalid `assetId`, empty patches, invalid `kind`, prototype-pollution keys (`__proto__`, `constructor`), and duplicate `pinId` all rejected.
- Direct `invoke()` on write tools returns `409 CONFIRMATION_REQUIRED`; stale CAS revision returns `409 STALE_REVISION`; `tools/list` hides Atlas write tools when `AIBERTO_TOOLS_WRITE_ENABLED=0`.

### Two consumers / crash
- Repeated confirm with matching `idempotencyKey` returns `idempotentReplay: true` without bumping map revision; `40001` conflict branch checks retention window, re-checks `canEditWorld`, and logs `'replayed'` or `409 PROPOSAL_ALREADY_CONSUMED`.
- `upsertWorldAtlasMap` errors are classified accurately (`42501` → `403 denied`, `store-unavailable` → `503 failed`, other → `500 WRITE_FAILED`); `markApplied === false` records `'failed'` audit row; `dismissProposal` records `world_atlas_map` audit metadata.
- MCP `tools/call` for write tools creates pending proposals only (map untouched, `nonce` withheld).

## Flags

- Acceptance tier: sqlite-integration-self-test (`scripts/aiberto-mcp-atlas-tools.self-test.mjs` + `aib-06`/`aib-07`/`aib-08` + `npm run test-gate` PASS)
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (`27f1191e` AuthZ & Redaction, `beef1775` Data-Loss/CAS/MCP, `bfc1c3dc` Arch/Docs/Tests). Zero Critical findings; all confirmed in-scope High/Medium/Low items fixed prior to push (including `canonical`-only defense-in-depth on `atlas.list_places`, domain-aligned bounds eliminating `radius^2` `Infinity` overflow, unknown-key rejection + `anyOf`/`oneOf` JSON Schema parity, `40001` replay/audit & error classification, `gmToken.record.id` fix, and docs clarification).
- Residuals (all-severity disclosure, deferred/pre-existing outside Slice 3):
  - High (deferred / cross-module): `world.upsertWorldAtlasMap` lacks an optional transactional `afterUpdateUnderLock` callback, so two-step `upsertWorldAtlasMap` + `markApplied` is not single-transaction atomic across concurrent processes (mitigated in-path via CAS + `40001` replay/stale audit + `markApplied === false` audit); `WorldAtlasStore` `parseJsonObject` returns `{}` without a `parseError` flag on corrupt SQLite JSON blobs (sub-object shape checks in `atlas-tools.ts` fail closed with `409`); live owner-only pending-proposal inbox/UI endpoint for confirming MCP-withheld-nonce proposals is tracked as follow-up (documented explicitly in `docs/mcp-setup.md`).
  - Medium (pre-existing in `world/internal`, avoided to stay strictly on public `WorldPorts`): `party-map-projection.ts` forwards `meta.mapFrame.parentAnchor.parentMapId` unredacted and uses a denylist spread in `redactUnifiedCanvasForParty`; `WorldPlacesStore.listPlaces` filters `status <> 'archived'` (mitigated for all Aiberto/MCP callers via `canonical`-only defense-in-depth in `atlas-tools.ts`).
  - Low / Info: `solo-local` MCP tokens store `session_id = NULL`; revoked MCP tokens' pending proposals remain confirmable until TTL (15m) unless dismissed; `stripElevatedArgs` is shallow-only; `AIBERTO_TOOLS_MAX_ARGS_BYTES = 8000` caps large polygon fog payloads before logical `maxItems: 200`; `filterPartyLayers` passes malformed non-object `properties` through; no per-actor pending proposal cap; `server/` has no standalone `tsconfig.json`; untracked `.doop/` excluded from commits; `buildAtlasUpsertPayload` returns `INVALID_ARGS` with `httpStatus: 409` for conflicts; non-atomic `upsertMap` returning `40001` on concurrent delete/reparent maps to `STALE_REVISION`.
- Deferred integration: Optional owner-only pending-proposal inbox/confirm UI (`GET /api/v1/ai/aiberto-tools/proposals`), optional `WorldPorts.upsertWorldAtlasMap({ afterUpdateUnderLock })` + `parseError` flags, and `party-map-projection.ts` `mapFrame`/`unifiedCanvas` allowlist hardening (coordinated separately from the parallel Atlas visual track).
