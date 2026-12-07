# ATL4-Q01 — Worldbuilding Quality Gate

- Issue: #1318
- HEAD: `897085a1924efa8a612e57719c675b633480dbdf`
- Date: 2026-12-07
- Verdict: **CLEAR**

## 1. Domain & Streaming Budgets

- Dornhain hierarchy invariants: **PASS** (calibrated maps: 22)
- LRU caps (`maxEntries <= 40`, `maxBytes <= 48 MiB`): **PASS** (default: 40 entries / 50331648 bytes)
- Terrain chunk invariants: **PASS** (active settlement chunks: 17)
- `buildAtlasStreamingAuthScopeKey` scope isolation: **PASS**

## 2. Ephemeral Host SQLite + Better Auth HTTP Integration

- World publicId: `WO-FZNR8`
- Saga publicId: `SA-MN7DP`
- Owner map count: **23**
- Golden save/reload round-trip: map `dh-map-place-dornhain__d88327c0e7c5` rev `1` -> `2`, element ID parity: **PASS**
- Stale-revision conflict: status **409** (missing revision status: **422**)
- Unauthenticated HTTP deny: list **401**, get **401**, put **401**
- Outsider HTTP deny: list **403**, get **403**, put **403**
- Unrevealed `Krypta` player GET status: **404**
- `playerView=1` redaction: **PASS**
- Active player `Krypta` redaction: **PASS**

## 3. Escape-Hatch Scan

- Files scanned: **14**
- Matches: **0**
