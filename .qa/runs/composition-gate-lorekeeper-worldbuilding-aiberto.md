# Composition Gate — lorekeeper-worldbuilding-aiberto

- HEAD_SHA: 545f1688e0460997aa640712a7e7ed2e1aef8f73
- BASE_SHA: 708320d3d9130fe7825d89e6e9ff11f219cb5b6b
- Date: 2026-12-09
- Verdict: CLEAR
- Acceptance tier: host-http + shell-ui
- Deferred integration: subscription OAuth for paid LLM providers (fail-closed)
- Note: tip may include composition-pin-only commits after HEAD_SHA (proofOnlyChangesSince this file); pin covers solo CREDENTIALS_ENCRYPTION_KEY bootstrap under dataDir

## Event

Owner authorizes Lorekeeper CRUD under a saga, and Aiberto hatch/connect flows gate LLM BYOK without inventing elevated origins.

## Hop chain

1. **Producer:** `server/src/modules/lorekeeper` + `server/src/api/lorekeeper-routes.ts` (Policy-authorized saga-scoped CRUD)
2. **Persist:** SQLite tables owned by `lorekeeper` (`TABLE_OWNERSHIP` + migration 0038)
3. **Transform:** `src/infrastructure/lorekeeper/lorekeeper-service.ts` Host HTTP facade
4. **Consumer:** `src/app/lorekeeper/workspace/*` panes (Wiki / Beziehungen / Chronik / Canvas / Notizen)
5. **Side path:** Aiberto hatch → optional LLM connect (`LlmProviderConnectDialog` / Organize) → companion dock/sheet; Edge `/lorekeeper` stays 404

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | owner-scoped saga CRUD only | Policy + service checks; no cross-owner FK | pass |
| Invalid/missing | unauth / flag-off / skip connect | 401/403 / fail-closed OAuth / hatch skip leave | pass |
| Two consumers / crash | Edge lorekeeper vs host module | Edge paths 404; host `/api/v1/sagas/.../lorekeeper` mounts | pass |
| Aiberto Ja | connect prompt before service line | outro `connect-ai` then yesReply | pass |
| Aiberto Nein | silhouette → egg; sidebar slot empty | landing event + hatchOpen hide slot | pass |
| Atlas isolation | atlas paths untouched | no atlas domain/app/infra edits in slice | pass |
| Cutover | lorekeeper host-native in matrix | `lorekeeper.host-http-facade` + cutOwnership[1155] | pass |

## Flags

| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| (none) | — | — | — | — |

## Skip reason

n/a
