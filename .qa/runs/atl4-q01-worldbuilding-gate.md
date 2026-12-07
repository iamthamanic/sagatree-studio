# ATL4-Q01 — Worldbuilding Quality Gate

- Issue: #1318
- HEAD: `30130ed35885810c2b8b81f395aa9569298a1b37`
- Date: 2026-12-07
- Verdict: **CLEAR**

## 1. Domain & Streaming Budgets

- Dornhain hierarchy invariants: **PASS** (calibrated maps: 22)
- LRU caps (`maxEntries <= 40`, `maxBytes <= 48 MiB`): **PASS** (default: 40 entries / 50331648 bytes)
- Terrain chunk invariants: **PASS** (active settlement chunks: 17)
- `buildAtlasStreamingAuthScopeKey` scope isolation: **PASS**

## 2. Ephemeral Host SQLite + Better Auth HTTP Integration

- World publicId: `WO-J29CL`
- Saga publicId: `SA-A862D`
- Owner map count: **23**
- Golden save/reload round-trip: map `dh-map-place-dornhain__81838a4e490c` rev `1` -> `2`, element ID parity: **PASS**
- Stale-revision conflict: status **409** (missing revision status: **422**)
- Unauthenticated HTTP deny: list **401**, get **401**, put **401**
- Outsider HTTP deny: list **403**, get **403**, put **403**
- Unrevealed `Krypta` player GET status: **404**
- `playerView=1` redaction: **PASS**
- Active player `Krypta` redaction: **PASS**

## 3. Escape-Hatch Scan

- Files scanned: **14**
- Matches: **0**
