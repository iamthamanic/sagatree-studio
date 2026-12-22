# ADR-ST-07a — Phase 1 realtime transport: SSE + REST commands (MP-A03)

- **Status:** APPROVED (Phase 1 addendum to [ADR-ST-07](ADR-ST-07-gate-03-hono-colyseus.md); ADR-ST-07 itself remains APPROVED and unchanged, Colyseus is only deferred for Phase 1)
- **Date:** 2026-12-20
- **Owner approval:** Ben (Tha Manic), 20.12.2026
- **Related:** [ADR-ST-07](ADR-ST-07-gate-03-hono-colyseus.md), ADR-ST-08 / GATE-04, [#1351](https://github.com/iamthamanic/sagatree-studio/issues/1351), [#1352](https://github.com/iamthamanic/sagatree-studio/issues/1352), [#1353](https://github.com/iamthamanic/sagatree-studio/issues/1353), [#1355](https://github.com/iamthamanic/sagatree-studio/issues/1355)

## Decision
In Phase 1 the multiplayer session realtime path is **server-sent events (SSE) for server→client state + the existing typed Hono REST commands for client→server mutations**. No Colyseus room and no WebSocket transport are introduced in Phase 1. The SSE stream is implemented in MP-A02 (#1355).

## Rationale
1. **Commands, revision and idempotency already exist** as one application-use-case contract (ADR-ST-08 / GATE-04); REST commands use them unchanged.
2. **`server/src/realtime/index.ts` (MIG-021)** already provides transport-neutral `RealtimeSessionRooms` use-cases (join, sync, fan-out); SSE is a thin adapter over them.
3. **Projection exists:** `projectSessionSnapshot` with role filtering (#1352 MP-A01) defines what each member may see; the SSE stream only emits these projections.
4. **No new dependency** is added in Phase 1 (no `colyseus` package, no WS server).

## Criteria for adding the Colyseus adapter
A Colyseus adapter is added on top of the **same `RealtimeSessionRooms` use-cases** (no forked logic) once at least one of these is planned for delivery:
- high-frequency board interaction (e.g. live token/board dragging with intermediate positions),
- Atlas live updates streamed to multiple members,
- high tick rates or collaborative real-time cursors/presence,
- bidirectional low-latency traffic where SSE + REST measurably fails latency or fan-out needs.

Adding it requires a follow-up addendum to ADR-ST-07 / this ADR and the binding acceptance above (auth/policy parity, integrated tests).

## Still binding
- **Never implement a command twice for HTTP and WS.** All mutations stay single application use-cases; any later WS/Colyseus adapter calls the same use-cases as HTTP.
- ADR-ST-07 binding acceptance items 1–6 apply to the SSE adapter as they would to Colyseus.

## Non-decisions
No SSE implementation details (see #1355), no Colyseus installation, no production/TLS/proxy sign-off.
