# TOOL-MATRIX — Aiberto Host Registry (local working tree)

Source of truth: `server/src/application/aiberto-tools/registry.ts` + dispatcher `index.ts`.  
Capabilities advertise tools; they are **not** authorization grants. Policy: `aiberto.tools` (+ `world.read` for world.get). Flag: `AIBERTO_TOOLS_READ_ENABLED` (default on) gates the whole catalog including writes.

## Legend

| Column | Meaning |
|--------|---------|
| R/W/N | read / write / nav |
| Port | Domain port used in dispatcher |
| Side effects | Observable mutation / navigation |
| Impl | Implemented in dispatcher on this worktree |
| Tests | Covered by local self-tests (name) |

## Matrix

| Tool-ID | Schema (args) | R/W/N | Permissions | Domain port | Side effects | Error cases (dispatcher) | Impl | Tests |
|---------|---------------|-------|-------------|-------------|--------------|--------------------------|------|-------|
| `rulebook.search` | `query:string`, `limit:number?` | R | `aiberto.tools` | rulebook host search API | none | INVALID_ARGS | yes | AIB-06 |
| `rulebook.get_section` | `sectionId:string` | R | `aiberto.tools` | rulebook get | none | INVALID_ARGS / not found | yes | AIB-06 |
| `character.list` | `{}` | R | `aiberto.tools` | `character.listOwnedCharacters` | none | INTERNAL | yes | AIB-06, fast-path |
| `character.get` | `characterId:string` | R | `aiberto.tools` | `character.getOwnedCharacter` | none | FORBIDDEN (cross-owner/miss), INTERNAL | yes | AIB-06 |
| `character.create` | `name:string`, `description?`, `level?`, `sheet?` | W | `aiberto.tools` | `character.createOwnedCharacter` | DB insert; `clientAction` → `/characters/CH-…` | INVALID_ARGS (name), INTERNAL | yes | harness / fast-path (unit) |
| `character.update` | `characterId`, optional name/description/level/skills/attributes/sheet/sheetStatus | W | `aiberto.tools` | `getOwned` + `updateOwnedCharacter` (merge) | DB patch owned sheet | INVALID_ARGS, FORBIDDEN, INTERNAL | yes | partial (code paths) |
| `inventory.list` | `characterId:string` | R | `aiberto.tools` | character ownership + `inventory.getOwnedInventory` | none | FORBIDDEN, INTERNAL | yes | AIB-06 |
| `item.list` | `query?`, `worldProfileId?` | R | `aiberto.tools` | `inventory.listCatalog` | none | INTERNAL | yes | AIB-06 |
| `item.get` | `definitionId:string` | R | `aiberto.tools` | `inventory.getDefinition` | none | FORBIDDEN/not found, INTERNAL | yes | AIB-06 |
| `npc.list` | `scope?`, `worldProfileId?` | R | `aiberto.tools` | `npcCreature.listDefinitions` | none | UNAVAILABLE if port null | yes | AIB-06 |
| `npc.get` | `definitionId:string` | R | `aiberto.tools` | `npcCreature.getDefinition` | none | UNAVAILABLE / FORBIDDEN | yes | AIB-06 |
| `look.list` | `{}` | R | `aiberto.tools` | `look.listProfiles` | none | UNAVAILABLE | yes | AIB-06 |
| `look.get` | `profileId:string` | R | `aiberto.tools` | `look.getProfileById` | none | UNAVAILABLE / FORBIDDEN | yes | AIB-06 |
| `world.list` | `{}` | R | `aiberto.tools` | `world.read.listOwnedWorlds` | none | INTERNAL | yes | AIB-06 |
| `world.get` | `worldId?` xor `publicId?` | R | `aiberto.tools` + `world.read` | `getWorld` / `getWorldByPublicId` | none | INVALID_ARGS, FORBIDDEN | yes | AIB-06 |
| `project.list` | `{}` | R | `aiberto.tools` | `project.listOwnedProjects` | none | UNAVAILABLE | yes | fast-path |
| `project.create` | `title:string`, `worldId?`, `description?` | W | `aiberto.tools` | `project.createBlank` (+ world list) | DB create; navigate overview | INVALID_ARGS, INTERNAL | yes | code present; limited dedicated test |
| `project.update` | `projectId`, title?/description?/status? | W | `aiberto.tools` (GM path via updateOwned) | `project.updateOwned` | DB patch | FORBIDDEN, INVALID_ARGS | yes | limited |
| `session.list` | `projectId?` | R | `aiberto.tools` | `session.lifecycle.listAccessiblePlaySessions` | none | UNAVAILABLE | yes | fast-path host-session |
| `session.get_state` | `sessionId:string` | R | `aiberto.tools` + membership | `session.queries.getSnapshot` + membership | none | FORBIDDEN, UNAVAILABLE | yes | AIB-06 |
| `session.create` | `projectId`, `name?`, `openLive?` | W | `aiberto.tools` (GM) | `session.lifecycle.createProjectSession` | DB session; navigate live/prepare | INVALID_ARGS, FORBIDDEN | yes | fast-path host-session |
| `app.navigate` | `route:string`, `sagaPublicId?` | N | `aiberto.tools` | allowlist + optional project resolve | `clientAction` path only (FE navigates) | DENY off-allowlist | yes | AIB-06, fast-path |

## Domain services present but **not** exposed as Aiberto tools

| Domain / application module | Available in host | Aiberto coverage |
|-----------------------------|-------------------|------------------|
| Lorekeeper (articles, notes, canvas, quests, …) | `lorekeeper` module + FE | **None** (no lore.* tools) |
| World Atlas / maps / places | `world-atlas`, world-places, … | **None** beyond `world.list/get` |
| Character lore AI generate | `character-lore` | **None** |
| Look reference analysis | `look-reference-analysis` | **None** |
| Character avatar Meshy | `character-avatar-meshy` | **None** |
| Item thumbnail / model3d | item-thumbnail, item-model3d | **None** |
| Marketplace | marketplace module | Navigate-only (allowlist), no marketplace.* tools |
| Rulesets | rulesets module | Rulebook Core search only; no ruleset CRUD tools |
| Media / LiveKit | session-media-token, media | **None** |
| Saga definition authoring | saga-infra / saga-authoring | Navigate to saga screens only |
| NPC write / instances | npc-creature | list/get only |
| Inventory write / equip | inventory | list/get catalog only |
| Look write | look | list/get only |

## FE tool catalog vs host

`src/app/ai-assistant/aiberto-tool-catalog.ts` mirrors host tools for Capabilities UI and adds an informational group **`mcp`** (“MCP (extern)”) — **not** a host tool, not invoked.

## MCP vs proprietary tool API

| Aspect | Local reality |
|--------|---------------|
| MCP server (stdio/SSE/HTTP MCP) | **Not implemented** |
| MCP resources / prompts | **Not implemented** |
| MCP OAuth / transport | **Not implemented** |
| Product path | Proprietary Host HTTP: `/api/v1/ai/aiberto-tools/*` + ask harness JSON tool protocol |
| UI copy | “Extern per MCP” / Settings AI & MCP describes future external clients; `AiConnectionChoice` states MCP interface **not connected** |
| Docs | `docs/concepts/aiberto-llm-subscription-auth.md`, `FEATURE_COMPARISON.md` (HTTP statt MCP) |

**Conclusion:** Treat Aiberto tools as a **proprietary SagaTree tool API**, not MCP-conformant. MCP is product intent / UX placeholder only on this worktree.
