# SagaTree MCP Facade Setup (`AIB-08` / `#1131`)

SagaTree exposes a **default-off** Model Context Protocol (MCP) JSON-RPC 2.0 facade at `POST /api/v1/mcp` (default host port `8787`). Non-`POST` requests (`GET`, `DELETE`, etc.) return `405 Method Not Allowed`.

It routes every tool call through the **exact same `AIBERTO_TOOL_REGISTRY`** and Policy Service / Owner-scoping dispatcher as the in-app Aiberto assistant — there is no second rulebook and no direct DB bypass.

## Security Model

- **Feature flag default OFF:** Set `SAGATREE_MCP_ENABLED=1` on the host to enable `/api/v1/mcp`.
- **Scoped Personal Delegation Tokens only:** Authenticate strictly with `Authorization: Bearer st_mcp_...`. Browser session cookies are **never** accepted at `/api/v1/mcp` (no cookie passthrough, no solo fallback).
- **Hashed at rest:** Plaintext tokens are returned once on creation and stored only as SHA-256 hex digests in `mcp_delegation_tokens`. Never commit client config files containing plaintext tokens.
- **Token management is Owner-only (cookie/solo loopback):** `/api/v1/mcp/tokens` rejects any `Authorization` header (including MCP Bearer tokens) and returns `Cache-Control: no-store`.
- **Explicit per-tool scopes, cap & expiration:** Every token lists exact allowed registry tool IDs (browser-only `app.navigate` is excluded), max **25 active** non-expired tokens per account, expiring in `1–90` days (default `30`). Revocation takes effect immediately.
- **Rate limits:** Governed by `AIBERTO_TOOLS_RATE_LIMIT_PER_MINUTE` (default `30`/min per token, shared actor cap for tools).
- **Proposal-only writes:** Write tools (`kind: 'write'`) are additionally gated behind `AIBERTO_TOOLS_WRITE_ENABLED=1` + `AIBERTO_TOOLS_WRITE_ALLOWLIST`. Calling a write tool via MCP **only creates a pending proposal** (`requiresConfirmation: true`, confirmation `nonce` withheld from MCP response) — it never mutates state without explicit owner confirmation in the host/in-app UI.

## 1. Enable on the SagaTree Host

```bash
export SAGATREE_MCP_ENABLED=1
# Optional: enable reversible write-proposal tools (still never auto-commit)
# export AIBERTO_TOOLS_WRITE_ENABLED=1
# export AIBERTO_TOOLS_WRITE_ALLOWLIST=inventory.add
```

## 2. Create a Scoped Delegation Token

Use your authenticated browser session (Better Auth cookie) — include `Origin` in remote mode:

```bash
curl -sS -X POST http://127.0.0.1:8787/api/v1/mcp/tokens \
  -H 'Content-Type: application/json' \
  -H 'Origin: http://127.0.0.1:8787' \
  -b cookies.txt \
  -d '{
    "label": "Antigravity Local",
    "scopes": ["rulebook.search", "rulebook.get_section", "character.list", "character.get", "inventory.list"],
    "ttlDays": 30
  }'
```

*(In solo loopback mode without Better Auth configured, omit `-b cookies.txt`.)*

List your tokens (returns dynamic `allowedScopes` and omits hashes) or revoke one immediately:

```bash
curl -sS http://127.0.0.1:8787/api/v1/mcp/tokens \
  -H 'Origin: http://127.0.0.1:8787' -b cookies.txt

curl -sS -X DELETE http://127.0.0.1:8787/api/v1/mcp/tokens/<tokenId> \
  -H 'Origin: http://127.0.0.1:8787' -b cookies.txt
```

## 3. Connect External Clients

> For non-loopback hosts, `scripts/sagatree-mcp-bridge.mjs` enforces `https://` so Bearer tokens are never sent in cleartext.

### Antigravity (stdio bridge)

```json
{
  "mcpServers": {
    "sagatree": {
      "command": "node",
      "args": ["/path/to/sagatree/scripts/sagatree-mcp-bridge.mjs"],
      "env": {
        "SAGATREE_MCP_URL": "http://127.0.0.1:8787/api/v1/mcp",
        "SAGATREE_MCP_TOKEN": "<set-from-secret-env>"
      }
    }
  }
}
```

### Claude Desktop / Claude Code

Add the same `mcpServers.sagatree` entry to `claude_desktop_config.json` (Claude Desktop), or export `SAGATREE_MCP_TOKEN` in your shell/secret manager rather than passing raw secrets on the CLI.

### Grok Build (Streamable HTTP)

Point Grok Build directly to `POST http://127.0.0.1:8787/api/v1/mcp` (or `https://...` in remote deployments) with headers:

```text
Authorization: Bearer st_mcp_<your-token>
Content-Type: application/json
```

## 4. Atlas Tool-Pack (`WorldPorts` over the Same Registry)

All Atlas tools reuse the public `WorldPorts` facade (`server/src/modules/world/index.ts`) — zero direct SQLite access and zero bypass of party redaction:

| Tool ID | Kind | Access & Guarantees |
| --- | --- | --- |
| `atlas.list_maps` | `read` | World-owner sees full world map catalog. Other members/viewers see only party-revealed maps for their active `sagaPublicId` (empty list when omitted, even when passing `playerView: false`). |
| `atlas.get_map` | `read` | World-owner sees full map layers & `generatorMeta`. Other members/viewers receive party-redacted payloads (zero `secret: true` / `discovered: false` pins, secret floors, fog-hidden entities, or `azgaarMapStoragePath`). Missing, unrevealed, and unauthorized IDs all return non-disclosing `403 FORBIDDEN`. |
| `atlas.list_places` | `read` | World-owner sees non-archived world places; party view is filtered strictly to `canonical` places bound with `reveal = 'party'` (empty list when `sagaPublicId` is omitted). |
| `atlas.upsert_map_metadata` | `write` (proposal-only) | World-owner only (non-owner project GMs receive `403 FORBIDDEN`). Updates `title`, `kind`, or `sortOrder` while preserving all unrelated map fields (`bounds`, `layers`, `generatorMeta`, storage paths, `parentMapId`) with CAS `expectedRevision`. |
| `atlas.update_fog_of_war` | `write` (proposal-only) | World-owner only. Updates `generatorMeta.unifiedCanvas.fogOfWar` (validates `circle`/`rect`/`polygon` zones with bounds aligned to the Atlas domain; preserves existing zones if omitted). |
| `atlas.upsert_building_override` | `write` (proposal-only) | World-owner only. Merges reversible Terra-Cona building overrides (soft `deleted: true` only — never destructive map deletion; rejects `cust:*` and `customBuildings` IDs). |
| `atlas.add_pin_or_poi` | `write` (proposal-only) | World-owner only. Appends a GeoJSON `Point` pin/POI with `discovered` and `secret` flags (`pinId` is pinned inside the proposal at propose time; supply an explicit `pinId` for idempotent propose retries; rejects duplicate `pinId`). |

### Zero-AI Live-Tools & Lorekeeper Search (`TOOL-01`)

All 6 tools below are strictly `read`, deterministic (zero LLM), and automatically exposed over MCP under explicit token scopes (`de`/`en` localization applies to the `live_tools.*` generator/recap outputs; `lorekeeper.search` returns stored rows directly):

| Tool | Kind | AuthZ / Scope & behavior |
| --- | --- | --- |
| `live_tools.instant_npc` | `read` | World-owner or saga-member when `worldProfileId` is set. Uses world `settingGenre` + region/world `namingStyleTags` (optional `namingStyleTags` override allowed for flavor) and deduplicates against existing NPC names for world owners. Redacts `secretMotive` and `savePayload.gmSecret` to `null` for non-owners of a specified world or when `playerView: true`. |
| `live_tools.shop_or_loot` | `read` | `mode: 'shop' \| 'loot'`. Scopes item catalog strictly to the requested world's `world` + `standard` items (avoiding cross-world/personal mixing) and uses setting `currencyLabel`, with deterministic genre fallbacks. |
| `live_tools.travel_weather` | `read` | Uses real Atlas place-link coordinates and map scale (`partyOnly = !canEdit \|\| playerView`), or explicit bounded coordinates/biome/mode/pace. Rejects cross-map place pairs (`400`) and returns non-disclosing `403` for unrevealed place IDs. |
| `live_tools.quick_math` | `read` | `mode: 'check' \| 'encounter' \| 'conditions' \| 'dice' \| 'oracle' \| 'encumbrance'`. Optional `characterId` is strictly owner-checked (`403` cross-owner) and uses canonical `computeSagaTreeExperienceBonus(level)`. Zero-`eval`, whitespace-strict bounded dice parser (`W`/`d`, `kh`/`kl`). |
| `live_tools.session_recap` | `read` | Membership-checked 3-point deterministic recap ("Wo waren wir?"). Narrow server-derived GM role filters hidden rolls via fail-closed allowlist, `gm_only` consequences, and non-visible Lorekeeper entries. |
| `lorekeeper.search` | `read` | Saga membership required (`403` outsider). Searches articles, notes, events, and quests with fail-closed server-side `gm_only` / `selected_players` filtering and `visibleToUserIds` redaction. |

> **Current UI note:** MCP intentionally withholds confirmation nonces from external/LLM responses (`requiresConfirmation: true`). A dedicated owner-only pending-proposal inbox endpoint/UI to retrieve and approve MCP-originated proposals out-of-band is tracked as a follow-up (currently `ai-routes.ts` exposes `POST /proposals`, `POST /proposals/:id/confirm`, and `POST /proposals/:id/dismiss`).

> **Note on request-size limits:** `AIBERTO_TOOLS_MAX_ARGS_BYTES` (`8 000` bytes) applies before logical zone counts (`maxItems: 200`), so large polygon fog payloads should be split or kept concise.

Example host env to enable Atlas write proposals (still requires explicit owner confirmation; MCP never auto-commits):

```bash
export SAGATREE_MCP_ENABLED=1
export AIBERTO_TOOLS_WRITE_ENABLED=1
export AIBERTO_TOOLS_WRITE_ALLOWLIST=inventory.add,atlas.upsert_map_metadata,atlas.update_fog_of_war,atlas.upsert_building_override,atlas.add_pin_or_poi
```

Example read + proposal scopes for a GM delegation token:

```json
[
  "atlas.list_maps",
  "atlas.get_map",
  "atlas.list_places",
  "atlas.upsert_map_metadata",
  "atlas.update_fog_of_war",
  "atlas.upsert_building_override",
  "atlas.add_pin_or_poi"
]
```
