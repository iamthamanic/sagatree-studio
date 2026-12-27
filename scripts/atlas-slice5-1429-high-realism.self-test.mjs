#!/usr/bin/env node
/**
 * atlas-slice5-1429-high-realism.self-test.mjs
 *
 * Verifies Slice 5 (#1429 High-tier realism effects + WebGL2 16-sampler fix):
 *   1. `atlas-three-terrain-shader.ts` declares <= 10 custom `sampler2D` uniforms
 *      (guarantees total fragment samplers <= 16 on Apple Metal / WebGL2 GPUs).
 *   2. `resolveAtlasContactAoParams` gates GTAO strictly to `high` + Nahzoom
 *      (off in `balanced`, `lite`, `political`, `indoor`, `topDown`, far zoom).
 *   3. `SolavisPostFxPipeline` guards GTAO behind `detectSoftwareWebGlRenderer`
 *      and explicitly disposes `gtaoMaterial` + `blendMaterial`.
 *   4. `AtlasThreeNahzoomFx`: storm cloud dome gated to `high` + `rain`/`storm`,
 *      pooled local particles gated to `high` + Nahzoom, zero throw on sync/dispose.
 *   5. `AtlasThreeLandmarkFx`: animated banners + HDR seams gated to `high` + Nahzoom,
 *      `prefers-reduced-motion` zeroes `uWindStrength`, clean dispose.
 *   6. All new Slice 5 files stay strictly < 500 LOC.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

function countLines(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').split(/\r?\n/).length;
}

// 1. Terrain shader sampler budget check (must fit inside WebGL2 MAX_TEXTURE_IMAGE_UNITS = 16)
const terrainShaderSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
const samplerDecls = terrainShaderSrc.match(/uniform\s+sampler2D\s+\w+\s*;/g) ?? [];
const terraConaSamplers = samplerDecls.filter((d) => !d.includes('atlasFallbackHeight'));
assert.ok(
  terraConaSamplers.length <= 10,
  `Expected <= 10 custom Terra Cona sampler2D uniforms, found ${terraConaSamplers.length}: ${terraConaSamplers.join(', ')}`,
);
assert.equal(terraConaSamplers.length, 9, `Expected 9 custom Terra Cona samplers, got ${terraConaSamplers.length}`);
assert.ok(!terrainShaderSrc.includes('uPbrSnow'), 'Removed uPbrSnow must not appear in shader');
assert.ok(!terrainShaderSrc.includes('uPbrCobbleNor'), 'Removed uPbrCobbleNor must not appear in shader');
assert.ok(!terrainShaderSrc.includes('uPbrRockRough'), 'Removed uPbrRockRough must not appear in shader');
assert.ok(!terrainShaderSrc.includes('uPbrCobbleRough'), 'Removed uPbrCobbleRough must not appear in shader');
assert.ok(/customProgramCacheKey\s*=\s*\(\)\s*=>[\s\S]*?-v1[2-9]\b|-v[2-9]\d\b/.test(terrainShaderSrc), 'customProgramCacheKey must be >= -v12');

// 2. SolavisPostFxPipeline software-WebGL guard & explicit GTAO material disposal
const solavisPostFxSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/solavis-engine/postfx.ts'),
  'utf8',
);
assert.ok(solavisPostFxSrc.includes('detectSoftwareWebGlRenderer'), 'GTAO must guard against software WebGL');
assert.ok(solavisPostFxSrc.includes('gtaoMaterial?.dispose()'), 'GTAO dispose must release gtaoMaterial');
assert.ok(solavisPostFxSrc.includes('blendMaterial?.dispose()'), 'GTAO dispose must release blendMaterial');
assert.ok(solavisPostFxSrc.includes('this.gtaoFailed = true'), 'GTAO runtime error must permanently bypass cleanly');

// 3. LOC budget on new Slice 5 files
for (const rel of [
  'src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts',
  'src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts',
]) {
  const loc = countLines(rel);
  assert.ok(loc < 500, `${rel} must be < 500 LOC (got ${loc})`);
}

// 4. Bundle and runtime-test pure gates + Three.js classes (sync + dispose)
const tmpOut = path.join(root, '.tmp-atlas-slice5-test.mjs');
try {
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/world/atlas-three/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: tmpOut,
    external: ['three', 'three/*'],
  });
  const mod = await import(`${pathToFileURL(tmpOut).href}?t=${Date.now()}`);

  // Contact-AO gating
  const aoHighNear = mod.resolveAtlasContactAoParams({
    presetId: 'high',
    indoor: false,
    political: false,
    topDown: false,
    viewSpan: 120,
  });
  assert.equal(aoHighNear.enabled, true, 'GTAO must enable for high + Nahzoom');
  assert.ok(aoHighNear.blendIntensity >= 0.45 && aoHighNear.blendIntensity <= 0.65);
  for (const offCase of [
    { presetId: 'balanced', indoor: false, political: false, topDown: false, viewSpan: 120 },
    { presetId: 'lite', indoor: false, political: false, topDown: false, viewSpan: 120 },
    { presetId: 'high', indoor: true, political: false, topDown: false, viewSpan: 120 },
    { presetId: 'high', indoor: false, political: true, topDown: false, viewSpan: 120 },
    { presetId: 'high', indoor: false, political: false, topDown: true, viewSpan: 120 },
    { presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 400 },
  ]) {
    assert.equal(
      mod.resolveAtlasContactAoParams(offCase).enabled,
      false,
      `GTAO must be OFF for ${JSON.stringify(offCase)}`,
    );
  }

  // Storm cloud dome gating
  assert.equal(
    mod.resolveStormCloudVisibility({
      enabled: true,
      presetId: 'high',
      political: false,
      indoor: false,
      topDown: false,
      weather: 'storm',
    }),
    true,
  );
  assert.equal(
    mod.resolveStormCloudVisibility({
      enabled: true,
      presetId: 'high',
      political: false,
      indoor: false,
      topDown: false,
      weather: 'rain',
    }),
    true,
  );
  for (const offCloud of [
    { enabled: true, presetId: 'balanced', political: false, indoor: false, topDown: false, weather: 'storm' },
    { enabled: true, presetId: 'lite', political: false, indoor: false, topDown: false, weather: 'storm' },
    { enabled: true, presetId: 'high', political: true, indoor: false, topDown: false, weather: 'storm' },
    { enabled: true, presetId: 'high', political: false, indoor: false, topDown: false, weather: 'clear' },
  ]) {
    assert.equal(
      mod.resolveStormCloudVisibility(offCloud),
      false,
      `Storm cloud dome must be OFF for ${JSON.stringify(offCloud)}`,
    );
  }

  // Local particle gating + biome selection
  const tomarakEmbers = mod.resolveNahzoomParticleBudget({
    enabled: true,
    presetId: 'high',
    political: false,
    indoor: false,
    topDown: false,
    viewSpan: 140,
    focusX: 670 * 1.55,
    focusZ: 362 * 1.55,
  });
  assert.equal(tomarakEmbers.kind, 'ember', 'Tomarak closeup must emit embers');
  assert.ok(tomarakEmbers.count > 0);
  assert.equal(
    mod.resolveNahzoomParticleBudget({
      enabled: true,
      presetId: 'balanced',
      political: false,
      indoor: false,
      topDown: false,
      viewSpan: 140,
      focusX: 670 * 1.55,
      focusZ: 362 * 1.55,
    }).count,
    0,
    'Balanced preset must emit 0 Nahzoom particles',
  );
  assert.equal(
    mod.resolveNahzoomParticleBudget({
      enabled: true,
      presetId: 'high',
      political: false,
      indoor: false,
      topDown: false,
      viewSpan: 600,
      focusX: 670 * 1.55,
      focusZ: 362 * 1.55,
    }).count,
    0,
    'Far zoom must emit 0 Nahzoom particles',
  );

  // Runtime lifecycle: NahzoomFx
  const nahzoomFx = new mod.AtlasThreeNahzoomFx();
  nahzoomFx.sync({
    enabled: true,
    presetId: 'high',
    political: false,
    indoor: false,
    topDown: false,
    lightingMode: 'day',
    weather: 'storm',
    viewSpan: 140,
    focusX: 670 * 1.55,
    focusZ: 362 * 1.55,
    elapsedSec: 1.5,
    reducedMotion: false,
  });
  assert.equal(nahzoomFx.stormDome.visible, true);
  assert.equal(nahzoomFx.particles.visible, true);
  nahzoomFx.sync({
    enabled: true,
    presetId: 'lite',
    political: false,
    indoor: false,
    topDown: false,
    lightingMode: 'day',
    weather: 'storm',
    viewSpan: 140,
    focusX: 670 * 1.55,
    focusZ: 362 * 1.55,
    elapsedSec: 2.0,
    reducedMotion: false,
  });
  assert.equal(nahzoomFx.group.visible, false);
  nahzoomFx.dispose();

  // Runtime lifecycle: LandmarkFx + prefers-reduced-motion zeroes wind
  const landmarkFx = new mod.AtlasThreeLandmarkFx();
  landmarkFx.sync({
    enabled: true,
    presetId: 'high',
    political: false,
    indoor: false,
    lightingMode: 'night',
    weather: 'storm',
    viewSpan: 150,
    elapsedSec: 3.0,
    reducedMotion: false,
  });
  assert.equal(landmarkFx.banners.visible, true);
  assert.equal(landmarkFx.seams.visible, true);
  assert.ok(landmarkFx.getWindStrength() > 1.0, 'Storm wind must animate banners');

  landmarkFx.sync({
    enabled: true,
    presetId: 'high',
    political: false,
    indoor: false,
    lightingMode: 'night',
    weather: 'storm',
    viewSpan: 150,
    elapsedSec: 3.5,
    reducedMotion: true,
  });
  assert.equal(landmarkFx.getWindStrength(), 0, 'prefers-reduced-motion must zero flag wind');

  landmarkFx.sync({
    enabled: true,
    presetId: 'balanced',
    political: false,
    indoor: false,
    lightingMode: 'night',
    weather: 'storm',
    viewSpan: 150,
    elapsedSec: 4.0,
    reducedMotion: false,
  });
  assert.equal(landmarkFx.group.visible, false, 'Balanced preset must hide landmark FX');
  landmarkFx.dispose();

  console.log('atlas-slice5-1429-high-realism.self-test: PASS (9 samplers, GTAO/clouds/particles/flags/seams gated & disposed)');
} finally {
  fs.rmSync(tmpOut, { force: true });
}
