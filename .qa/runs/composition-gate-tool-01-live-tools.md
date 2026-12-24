# Composition Gate — TOOL-01 (World-Agnostic Zero-AI Live-Tools Domain, Host Tools & MCP Scopes)

- BASE_SHA: 0b442de26267eab7b2e94db424c1dcfe534f9851
- HEAD_SHA: f65d136a01d771ee3c7744275a4acb5ed769e90e
- HOP_DIGEST: 784dae4d986d2f5412640f56d29b67ecea1d4c851aa737473ba9e0ca7ede267d
- Acceptance tier: self-test
- Deferred integration: UI wiring in Slice 3 (TOOL-02)
- Verdict: CLEAR

## Event
- In-app Aiberto (`aibertoTools.invoke`) or scoped external MCP clients (`POST /api/v1/mcp` `tools/call`) invoke one of the 6 new strictly read-only, deterministic, zero-LLM live tools (`live_tools.instant_npc`, `live_tools.shop_or_loot`, `live_tools.travel_weather`, `live_tools.quick_math`, `live_tools.session_recap`, `lorekeeper.search`).

## Hop chain
- Caller (in-app Aiberto / MCP HTTP JSON-RPC route `server/src/api/mcp-routes.ts`)
- → `server/src/application/mcp/index.ts` (dynamic tool registry exposure + hardened JSON Schema bounds)
- → `server/src/application/aiberto-tools/index.ts` & `registry.ts` (flag gate, auth, rate limit, `stripElevatedArgs`, prototype-pollution check)
- → `server/src/application/aiberto-tools/live-tools.ts` (public module port orchestration & role/spoiler projection)
- → Public Host module ports (`world`, `npc-creature`, `inventory`, `character`, `session`, `lorekeeper`) wired in `server/src/bootstrap/create-host.ts`
- → Pure deterministic domain modules (`src/domains/world/live-tools/{rng,instant-npc,shop-loot,travel-weather,quick-math,session-recap,index}.ts`) + canonical rules (`probe/index.ts`, `items/carry-capacity.ts`, `npc-creature-power/machtgrad.ts`, `derived-stats/core-formulas.ts`).

## Simulations
- **N-actors:** GM (`gm-1`), Player A (`player-a`, granted `selected_players` whisper + owns a second private world & personal item), Player B (`player-b`, active member without whisper grant), and Outsider (`outsider-1`) tested end-to-end in `scripts/tool-01-live-tools.self-test.mjs`. GM sees full NPC `secretMotive`, world catalog items, hidden Atlas places, all 6 session rolls, and all 3 Lorekeeper articles. Player A has `secretMotive`/`gmSecret` redacted even with `playerView: false`, never gets their personal/other-world items injected into the requested world shop, receives non-disclosing 403 on unrevealed places & cross-owner `characterId`, sees only 1 public roll and 0 `gm_only` consequences/Lorekeeper entries in `session_recap`, and sees `visibleToUserIds: []` in `lorekeeper.search`. Player B sees only party-visible Lorekeeper entries. Outsider gets 403 across all world/saga/session/lore tools.
- **Invalid/missing:** Non-boolean `playerView`/`includeEvent` return 400; cross-map `fromPlaceId`/`toPlaceId` return 400; prototype-pollution keys (`__proto__`) return 400; malformed/whitespace-fused/excessive/malicious dice expressions return 400; `stockSize: NaN` falls back safely to valid count; untrained `skill: 0` marks `safetyEligible: false, safetySucceeds: false`; ungranted MCP token scopes are denied.
- **Two consumers / crash:** Same pure domain functions (`src/domains/world/live-tools/`) serve both frontend (Vite barrel `src/domains/world/index.ts`) and host/MCP (direct explicit-`.ts` import under Node `--experimental-strip-types`) with zero duplication and seeded determinism (no `Math.random()`). Unbounded coordinate magnitudes and `unitsPerKm` are clamped so outputs never serialize `Infinity` as `null`. `rollsRaw` filtering and `session_recap` highlights/Lorekeeper filters all fail closed with allowlists and deduplicate highlight IDs.

## Flags
- Reuses existing default-off `AIBERTO_TOOLS_READ_ENABLED` and `SAGATREE_MCP_ENABLED` feature flags; no new flags required.
- `node --experimental-strip-types scripts/tool-01-live-tools.self-test.mjs`: PASS.
- `node --experimental-strip-types scripts/aiberto-aib-06-tools-read.self-test.mjs`: PASS.
- `node --experimental-strip-types scripts/aiberto-aib-08-mcp-facade.self-test.mjs`: PASS.
- `node --experimental-strip-types scripts/aiberto-mcp-atlas-tools.self-test.mjs`: PASS.
- `node scripts/stack-migration-prep-check.mjs`: PASS (contracts=90, RPC=57, Edge=25, Infra=13; execution-blocked=0; architecture-approved=5).
- `npm run test-gate`: PASS (exit 0).
- Pre-push adversarial review (3 parallel read-only reviewers): 0 Critical; all confirmed High & Medium findings + key Low findings fixed prior to commit.
