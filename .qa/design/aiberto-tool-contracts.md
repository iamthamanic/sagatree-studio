# Aiberto Tool Contracts

## Single source

| Artefakt | Pfad |
|----------|------|
| IDs + labels | `server/src/application/aiberto-tools/registry.ts` |
| Risk / idempotency / timeout | `server/src/application/aiberto-tools/registry-meta.ts` |
| Zod input schemas | `server/src/application/aiberto-tools/schemas.ts` |
| Dispatcher | `server/src/application/aiberto-tools/index.ts` |
| FE catalog (UI prefs) | `src/app/ai-assistant/aiberto-tool-catalog.ts` |
| Sync gate | `scripts/aiberto-registry-fe-sync.self-test.mjs` |

## Pflichtfelder je Tool

- `id`, `kind` (read|nav|write), `labelDe`, `descriptionDe`, `argsSchema`
- Meta: `riskClass`, `idempotent`, `timeoutMs`, `permission`
- Zod schema in `AIBERTO_TOOL_INPUT_SCHEMAS`
- Invoke path validates via `validateAibertoToolArgs` before dispatch

## Create tools + Idempotency

`character.create`, `project.create`, `session.create` akzeptieren `idempotencyKey` (optional, max 128).

- gleicher Key + gleicher Payload-Hash → gespeichertes Ergebnis
- gleicher Key + anderer Payload → `IDEMPOTENCY_CONFLICT` (409)

## Character DTO

`character.get` / create liefert `skills`, `attributes`, `sheet` (wenn vorhanden), damit Updates nicht blind ersetzen.

`character.update` merged `skills`/`attributes`/`sheet` (kein Full-Replace).

## Lore (neu)

| Tool | Args | Notes |
|------|------|-------|
| `lore.search` | `sagaPublicId`, `query`, `limit?` | Visibility via Lorekeeper |
| `lore.get_article` | `sagaPublicId`, `articleId` | Full markdown body |

## Truncation honesty

`redactSecrets` / list previews markieren `incomplete` / `Anzeige n/total` — keine stillschweigende Vollständigkeit.
