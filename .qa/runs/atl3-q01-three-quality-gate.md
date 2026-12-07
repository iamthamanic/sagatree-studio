# ATL3-Q01 Independent Three.js Quality & Retirement Readiness Gate (#1300)

- **threeProductQualityVerdict:** `CLEAR`
- **atlasGlRetirementStatus:** `RETIREMENT_READY_PENDING_R05_1270`
- **softwareVsHardwareCaveat:** Chromium SwiftShader software WebGL measures CPU rasterization only and is informational (never hardware GPU proof). Node checks verify pure scene/camera/cache/disposal invariants without DOM WebGL; Apple M4 Pro hardware-webgl evidence covers desktop-reference in ADR-ST-11 while tablet-tier hardware validation remains in R05 (#1270).

## Open Prerequisites

| Prerequisite | Status | Scope |
|---|---|---|
| #1297 | open | Procedural materials / texture provenance & hardware V01 MAT/SHD check |
| #1299 | open | Satellite camera / ortho-topdown parity |
| #1270 | pending | R05 acceptance & separate retirement PR for AtlasGL/AtlasLite3D/AtlasSpatialViewport |

## Gate Checks

| Check | Status | Detail |
|---|---|---|
| golden-scenes-cameras-presets | PASS | 3 scenes (Dornhain/Schankraum/Krypta) x 3 cameras (9/9) + lite<->balanced continuity |
| disposal-memory-authz-purge | PASS | TileCache caps <=40 / <=48 MiB, WorldTerrain & MultiMapGraph dispose zeroes live counts, AuthZ scopePurges verified |
| telemetry-context-loss-contract | PASS | AtlasThreeRuntime.getStats() + window.__sagatreeAtlas.getState() expose geometries/textures/contextLost & data-atlas-context-lost="true" |
| immutability-anti-retirement-guards | PASS | ADR-ST-10/11 intact, custom-webgl target unchanged, AtlasGL/AtlasLite3D/AtlasSpatialViewport present, 707 docs/scripts clean, 14 code files zero escape hatches |

## Golden Scene & Camera Matrix (Node)

| Scene | Canonical IDs | Lite Triangles | Balanced Triangles | Cameras |
|---|---|---|---|---|
| Dornhain | 13 | 4648 | 5056 | ortho-topdown(span=394.4), diorama-oblique(span=438.72), perspective(span=477.38) |
| Schankraum | 13 | 948 | 1944 | ortho-topdown(span=330), diorama-oblique(span=369.87), perspective(span=403.71) |
| Krypta | 201 | 2970 | 11022 | ortho-topdown(span=241.92), diorama-oblique(span=275.31), perspective(span=302.34) |

## Residuals (All Severities)

| Severity | Status | Detail |
|---|---|---|
| Critical | none | none |
| High | none | none |
| Medium | none | none |
| Low | open | Chromium CI runs under SwiftShader software WebGL and exercises context-loss/restore via synthetic/WEBGL_lose_context checks rather than native GPU driver eviction; tablet hardware validation remains pending R05 (#1270). |
| Info | recorded | ATL3-Q01 self-test executes in Node without DOM WebGL; open #1297 (procedural materials) and #1299 (satellite camera) remain separate milestones, and AtlasGL / AtlasLite3D / AtlasSpatialViewport intentionally stay intact until R05 (#1270) (RETIREMENT_READY_PENDING_R05_1270). |
