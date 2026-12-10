# Terra Cona product acceptance after Atlas Slice 7

## Scope

- Slice 7 is merged on `main` at `708320d3d` ([PR #1340](https://github.com/iamthamanic/sagatree-studio/pull/1340)). Its Dornhain and Krypta suites remain regression fixtures.
- Product verification uses the opt-in Auenwelt fixture and the Terra Cona → Vlonvhel → Herberge (Demo) → Gastraum journey on the existing Three.js Workstation (SETUP).
- The run covers **IV-09** (picking follows the rendered terrain) and **IV-13** (refined geography appears while coarse coverage remains available). The scope does not alter authored data, interaction targets, or adaptive layout.
- This run covers the Terra Cona journey and the Vlonvhel LOD regression. The separate Atlas release gate [#1237](https://github.com/iamthamanic/sagatree-studio/issues/1237) has broader requirements.

## Reproduce

Run on a desktop with native WebGL. Use the existing host runner with a temporary SQLite database.

```sh
terra_evidence=$(mktemp -d /tmp/sagatree-terra-product-acceptance.XXXXXX)
SAGATREE_TERRA_CONA_ACCEPTANCE=1 PLAYWRIGHT_HARDWARE_WEBGL=1 \
  npm run test:e2e -- e2e/terra-cona-product-acceptance.spec.ts --project=chromium \
  --workers=1 --retries=0 --output="$terra_evidence"
```

The test provisions twice, verifies stable world and saga IDs, opens the production route, follows the layer navigation, and records the four camera stops. It checks Vlonvhel building picking and both terrain probes in the reverse view. The camera-stop frame budget is one 30 FPS interval at p95, rounded for the measured timestamps. Playwright writes the five PNGs and attaches the measurements.

## Result

- **Technical acceptance: PASS** on 2026-12-10, Apple M4 Pro / Chromium Metal, Balanced preset, on the isolated renderer change based on `main` at `670c11ac`. Provision is idempotent and all stops render through Three.js without a root reset, browser exception or WebGL error.
- **Vlonvhel regression: PASS.** Before the fix, the LOD-0 surface covered houses and streets. Clipping every overlapping fragment uncovered them but also exposed an ocean-colored gap on the reverse view. The final height-aware rule leaves lower fallback terrain in place. The former gap is no longer visible, all four sampled buildings resolve to surfaces, and both reverse-view rays resolve to terrain.
- **Settled frame times: PASS.** The isolated run measured 16.7 / 16.7 / 16.8 / 16.7 ms p95 with 60 frame intervals after arrival at each stop. These measurements do not measure navigation-flight latency. The local evidence bundle is under `/tmp/sagatree-vlonvhel-hardware.j8lUVS`.
- **Static checks: PASS.** Changed-source lint and typecheck passed on the isolated branch. The terrain chunk self-test passed all five cases, including coarse fallback visibility and material eviction.
- **Atlas Browser E2E: PASS.** All four H03 Golden tests and four Slice 7 tests passed against an isolated host on Chromium with software WebGL. Coverage includes save/reload and Undo/Redo, owner/player isolation, context recovery and adaptive controls.

| Severity | Residual |
| --- | --- |
| Critical | None observed within this test scope. |
| High | None observed within this test scope. |
| Medium | None observed within this test scope. |
| Low | A sharp LOD seam remains visible on the Vlonvhel hillside, most clearly in the oblique reverse view. The close Gastraum framing remains a separate visual review point. |
| Info | The release gate, renderer retirement, and separate materials/camera feature issues retain their own acceptance. |
