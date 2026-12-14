# lorekeeper host module

Owns durable Lorekeeper worldbuilding data (wiki, relationships, chronicle, notes,
canvas, quests) for SagaTree Studio.

Contract: [`docs/architecture/host-modular-monolith.md`](../../../../docs/architecture/host-modular-monolith.md)

- Public API: `index.ts`
- Private store: `internal/lorekeeper-store.ts`
- HTTP: `server/src/api/lorekeeper-routes.ts` via bootstrap composition
- Does **not** activate quarantined Edge `lorekeeper` / `quests` workers
- Does **not** touch Atlas tables or renderer paths
