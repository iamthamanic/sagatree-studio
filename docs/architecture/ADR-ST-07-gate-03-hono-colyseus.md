# ADR-ST-07 — GATE-03: Hono HTTP + Colyseus Realtime

- **Status:** APPROVED for implementation, not production release
- **Decision date:** 2026-10-23
- **Human source:** [#786 owner decision (delegated transcription)](https://github.com/iamthamanic/sagatree/issues/786#issuecomment-6364773133)
- **Related:** [Owner decision register](migration-owner-decisions-2026-10-23.md), GATE-03 PoC report, GATE-02 / ADR-ST-06, GATE-01 / ADR-ST-05, GATE-04 / ADR-ST-08

## Decision
Use **one Node host process** that mounts **Hono** for typed HTTP commands/queries and **Colyseus** for realtime rooms and WebSocket transport. Both share the same authenticated actor, current Better Auth cookie session, Policy Service and application/use-case operations. Never implement a command twice for HTTP and WS.

## Evidence / qualification
The isolated GATE-03 PoC executed and passed 10/10 local routing, auth parity and overlapping reconnection/HTTP cases; the candidate Hono and minimal Colyseus approaches were measured. This approval is a **product design choice**. It does not assert public TLS, deployed proxies, capacity, distributed rooms, or integrated release readiness. MIG-020 and MIG-021 must provide genuine integrated HTTP/WS/browser tests.

## Binding acceptance
1. Auth and policy parity across transport adapters, including deny by default, current session, actor, host, project membership and GM/Owner separation.
2. Hono has typed command/query DTOs, validated inputs and structured 401/403/409/422 errors; no client-controlled elevated identity.
3. A recoverable HTTP request error does not terminate existing Colyseus rooms; no state mutation occurs for invalid auth, origin or revision.
4. Revision, idempotency and transaction semantics are the same application-use-case contract for both protocols (GATE-04).
5. One Node bootstrap/composition root; common logging/health/metrics and no duplicated business logic.
6. Real browser/Node integration and negative regression canaries required before shipping.

## Non-decisions
No cutover, production deployment, TLS/proxy sign-off, platform performance SLO, or GATE-05 approval.

## Addendum 2026-12-20 — Phase 1 realtime transport: SSE + REST commands (MP-A03)

- **Status of ADR-ST-07 after this addendum:** remains **APPROVED**; the Hono + Colyseus target architecture is unchanged. Only the **Phase-1 transport choice** for multiplayer sessions is narrowed: Colyseus is **deferred**, not rejected.
- **Decision date:** 2026-12-20
- **Human source:** owner approval by Ben (Tha Manic), 2026-12-20, recorded in [#1353](https://github.com/iamthamanic/sagatree-studio/issues/1353) as part of [#1351 MP-EPIC](https://github.com/iamthamanic/sagatree-studio/issues/1351).
- **Related:** [#1352 MP-A01](https://github.com/iamthamanic/sagatree-studio/issues/1352) (role-filtered runtime snapshot), [#1355 MP-A02](https://github.com/iamthamanic/sagatree-studio/issues/1355) (filtered SSE stream, implements this addendum), ADR-ST-08 / GATE-04.

### Decision
In Phase 1 the multiplayer session realtime path is **server-sent events (SSE) for server→client state + the existing typed Hono REST commands for client→server mutations**. No Colyseus room and no WebSocket transport are introduced in Phase 1. The SSE stream is implemented in MP-A02 (#1355).

### Rationale
1. **Commands, revision and idempotency already exist** as one application-use-case contract (ADR-ST-08 / GATE-04); REST commands use them unchanged.
2. **`server/src/realtime/index.ts` (MIG-021)** already provides transport-neutral `RealtimeSessionRooms` use-cases (join, sync, fan-out); SSE is a thin adapter over them.
3. **Projection exists:** `projectSessionSnapshot` with role filtering (#1352 MP-A01) defines what each member may see; the SSE stream only emits these projections.
4. **No new dependency** is added in Phase 1 (no `colyseus` package, no WS server).

### Criteria for adding the Colyseus adapter
A Colyseus adapter is added on top of the **same `RealtimeSessionRooms` use-cases** (no forked logic) once at least one of these is planned for delivery:
- high-frequency board interaction (e.g. live token/board dragging with intermediate positions),
- Atlas live updates streamed to multiple members,
- high tick rates or collaborative real-time cursors/presence,
- bidirectional low-latency traffic where SSE + REST measurably fails latency or fan-out needs.

Adding it requires a follow-up addendum to this ADR and the binding acceptance above (auth/policy parity, integrated tests).

### Still binding
- **Never implement a command twice for HTTP and WS.** All mutations stay single application use-cases; any later WS/Colyseus adapter calls the same use-cases as HTTP.
- Binding acceptance items 1–6 above apply to the SSE adapter as they would to Colyseus.

### Non-decisions
No SSE implementation details (see #1355), no Colyseus installation, no production/TLS/proxy sign-off.
