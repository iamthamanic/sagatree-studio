#!/usr/bin/env node
/**
 * solavis-01-engine.self-test.mjs — Deterministic verification for SOLAVIS-01 (#1461):
 * - Barrel exports and quality profiles (`high` / `balanced` / `lite`)
 * - Software WebGL & mobile/reduced-motion tier resolution
 * - SolavisTextureCache get/create/delete/disposeAll lifecycle
 * - Solavis material snapshot/restore roundtrip
 * - SolavisPostFxPipeline software/disabled bypass
 * - `checkSolavisEngineBoundaries` passes on real repo AND catches synthetic violations
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';
import { checkSolavisEngineBoundaries } from './architecture-boundary-check.mjs';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'solavis-01-test-'));

try {
  // 1. Bundle & import barrel
  const outfile = path.join(tmpDir, 'solavis-engine.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/solavis-engine/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile,
    logLevel: 'silent',
  });
  const solavis = await import(pathToFileURL(outfile).href);

  // 2. Quality profiles & resolution
  assert.equal(solavis.SOLAVIS_QUALITY_PROFILES.high.shadowMapSize, 2048);
  assert.equal(solavis.SOLAVIS_QUALITY_PROFILES.balanced.enablePostFx, true);
  assert.equal(solavis.SOLAVIS_QUALITY_PROFILES.lite.enablePostFx, false);
  assert.equal(solavis.SOLAVIS_QUALITY_PROFILES.lite.antialias, false);
  assert.equal(solavis.getSolavisQualityProfile('high').labelDe, 'Hoch');
  assert.equal(solavis.getSolavisQualityProfile('balanced').labelDe, 'Ausgewogen');
  assert.equal(solavis.getSolavisQualityProfile('lite').labelDe, 'Sparsam');

  assert.equal(
    solavis.resolveSolavisQualityTier({ requested: 'high', isSoftwareWebGl: true }),
    'lite',
    'software WebGL downgrades to lite',
  );
  assert.equal(
    solavis.resolveSolavisQualityTier({ requested: 'high', maxTouchPoints: 5 }),
    'balanced',
    'touch devices cap high -> balanced',
  );
  assert.equal(
    solavis.resolveSolavisQualityTier({ requested: 'high', prefersReducedMotion: true }),
    'balanced',
    'reduced motion caps high -> balanced',
  );
  assert.equal(
    solavis.resolveSolavisQualityTier({ requested: 'high' }),
    'high',
  );
  assert.equal(
    solavis.resolveSolavisQualityTier({ requested: 'lite' }),
    'lite',
  );
  console.log('✓ quality profiles & tier resolution');

  // 3. SolavisTextureCache lifecycle
  const cache = new solavis.SolavisTextureCache();
  let disposedCount = 0;
  const mkTex = () => {
    const t = new THREE.Texture();
    const orig = t.dispose.bind(t);
    t.dispose = () => {
      disposedCount += 1;
      orig();
    };
    return t;
  };
  const t1 = cache.getOrCreate('a', mkTex);
  const t1Again = cache.getOrCreate('a', mkTex);
  assert.equal(t1, t1Again);
  assert.equal(cache.size, 1);
  cache.getOrCreate('b', mkTex);
  assert.equal(cache.delete('a'), true);
  assert.equal(cache.delete('missing'), false);
  assert.equal(disposedCount, 1);
  cache.disposeAll();
  assert.equal(cache.size, 0);
  assert.equal(disposedCount, 2);
  console.log('✓ SolavisTextureCache lifecycle');

  // 4. Material snapshot / restore roundtrip
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#123456', roughness: 0.4, metalness: 0.2 }),
  );
  mesh.material.envMapIntensity = 0.75;
  const snaps = solavis.captureSolavisMaterialSnapshots(mesh);
  assert.equal(snaps.length, 1);
  mesh.material.color.set('#ffffff');
  mesh.material.roughness = 0.99;
  mesh.material.metalness = 0.9;
  mesh.material.envMapIntensity = 2.0;
  solavis.restoreSolavisMaterialSnapshots(snaps);
  assert.equal(mesh.material.color.getHexString(), '123456');
  assert.equal(mesh.material.roughness, 0.4);
  assert.equal(mesh.material.metalness, 0.2);
  assert.equal(mesh.material.envMapIntensity, 0.75);
  solavis.disposeSolavisObject3DGpuResources(mesh);
  console.log('✓ material snapshot/restore & disposal');

  // 5. SolavisPostFxPipeline disabled bypass
  const fakeRenderer = { getPixelRatio: () => 1, info: { autoReset: true, reset: () => {} } };
  const pipeline = new solavis.SolavisPostFxPipeline(fakeRenderer, new THREE.Scene());
  assert.equal(pipeline.isActive(), false);
  assert.equal(
    pipeline.sync({
      enabled: false,
      camera: new THREE.PerspectiveCamera(),
      width: 320,
      height: 240,
      bloom: { strength: 0.2, radius: 0.3, threshold: 0.95 },
    }),
    false,
  );
  assert.equal(pipeline.render(), false);
  pipeline.dispose();
  console.log('✓ SolavisPostFxPipeline bypass & dispose');

  // 6. Real repo passes boundary check
  const realViolations = checkSolavisEngineBoundaries(root, path.join(root, 'src'));
  assert.deepEqual(realViolations, [], `expected 0 solavis boundary violations, got: ${JSON.stringify(realViolations)}`);
  console.log('✓ real repo passes checkSolavisEngineBoundaries');

  // 7. Synthetic violations are caught fail-closed
  const synRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'solavis-boundary-'));
  try {
    fs.mkdirSync(path.join(synRoot, 'src/infrastructure/solavis-engine'), { recursive: true });
    fs.mkdirSync(path.join(synRoot, 'src/app/demo'), { recursive: true });
    fs.writeFileSync(
      path.join(synRoot, 'src/app/demo/bad.ts'),
      [
        "import { SolavisEngine } from '../../infrastructure/solavis-engine/engine';",
        'const r = new THREE.WebGLRenderer();',
        'const p = new THREE.PMREMGenerator(r);',
        'const c = new EffectComposer(r);',
      ].join('\n'),
    );
    fs.writeFileSync(
      path.join(synRoot, 'src/infrastructure/solavis-engine/bad-internal.ts'),
      "import React from 'react';\nimport { foo } from '../../app/demo/bad';\n",
    );
    const caught = checkSolavisEngineBoundaries(synRoot, path.join(synRoot, 'src'));
    assert.ok(caught.some((v) => v.rule.includes('new WebGLRenderer')), 'catches raw WebGLRenderer');
    assert.ok(caught.some((v) => v.rule.includes('new PMREMGenerator')), 'catches raw PMREMGenerator');
    assert.ok(caught.some((v) => v.rule.includes('new EffectComposer')), 'catches raw EffectComposer');
    assert.ok(caught.some((v) => v.rule.includes('private solavis-engine sub-import')), 'catches private sub-import');
    assert.ok(caught.some((v) => v.rule.includes('forbidden React/app/server import')), 'catches forbidden react/app import');
  } finally {
    fs.rmSync(synRoot, { recursive: true, force: true });
  }
  console.log('✓ synthetic violations rejected fail-closed');

  // 8. WebGL context-restoration forwarding across Atlas PostFX & Item Preview IBL (PR #1468)
  const atlasPostFxSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-postfx.ts'),
    'utf8',
  );
  const atlasRuntimeFxSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts'),
    'utf8',
  );
  const itemPreviewSrc = fs.readFileSync(
    path.join(root, 'src/app/items/workbench/ItemModelPreviewRuntime.ts'),
    'utf8',
  );
  assert.match(
    atlasPostFxSrc,
    /handleContextRestored\(\):\s*void\s*\{\s*this\.pipeline\.handleContextRestored\(\);\s*\}/,
    'AtlasThreePostFx must forward handleContextRestored() to SolavisPostFxPipeline',
  );
  assert.match(
    atlasRuntimeFxSrc,
    /handleContextRestored\(onReady: \(\) => void\):\s*void\s*\{[\s\S]*?this\.postFx\.handleContextRestored\(\);/,
    'AtlasThreeRuntimeFx.handleContextRestored() must call this.postFx.handleContextRestored()',
  );
  assert.match(
    itemPreviewSrc,
    /onContextLost:\s*\(\)\s*=>[\s\S]*?this\.studioIbl\?\.handleContextLost\(\)/,
    'ItemModelPreviewRuntime must forward onContextLost to studioIbl.handleContextLost()',
  );
  assert.match(
    itemPreviewSrc,
    /onContextRestored:\s*\(\)\s*=>[\s\S]*?this\.studioIbl\?\.handleContextRestored\(\)/,
    'ItemModelPreviewRuntime must forward onContextRestored to studioIbl.handleContextRestored()',
  );
  console.log('✓ context-restoration forwarded to Atlas PostFX and Item Preview IBL');

  // 9. Software WebGL shadow/DPR guard in SolavisEngine + Character Studio
  const engineSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/solavis-engine/engine.ts'),
    'utf8',
  );
  const charRuntimeSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/character-studio-runtime.ts'),
    'utf8',
  );
  assert.match(engineSrc, /applySoftwareShadowGuard\(/, 'SolavisEngine defines applySoftwareShadowGuard');
  assert.match(
    charRuntimeSrc,
    /this\.solavisEngine\.applySoftwareShadowGuard\(this\.styleLights\.key\)/,
    'CharacterStudioRuntime invokes applySoftwareShadowGuard',
  );
  assert.doesNotMatch(
    charRuntimeSrc,
    /createSolavisRenderer\(\{[\s\S]*?qualityTier:\s*'high'/,
    'CharacterStudioRuntime lets SolavisEngine auto-resolve quality tier on software WebGL',
  );
  assert.match(engineSrc, /shouldRenderContinuousFrame\(/, 'SolavisEngine defines frame pacer');
  assert.match(engineSrc, /requestImmediateFrame\(/, 'SolavisEngine defines requestImmediateFrame');
  assert.match(engineSrc, /noteRenderedFrame\(/, 'SolavisEngine defines noteRenderedFrame');
  assert.match(
    charRuntimeSrc,
    /this\.solavisEngine\.shouldRenderContinuousFrame\(\)/,
    'CharacterStudioRuntime paces continuous software-WebGL frames',
  );
  assert.match(
    charRuntimeSrc,
    /this\.solavisEngine\.requestImmediateFrame\(\)/,
    'CharacterStudioRuntime requests immediate frame after morph updates',
  );
  assert.match(
    charRuntimeSrc,
    /this\.solavisEngine\.noteRenderedFrame\(\)/,
    'CharacterStudioRuntime notes rendered frames in renderNow()',
  );
  console.log('✓ software WebGL shadow/DPR guard & frame pacer wired in CharacterStudioRuntime');

  // 10. stepSolavisClampedDelta preserves elapsed simulation time across paced frames
  const steps = [];
  solavis.stepSolavisClampedDelta(0.133, (dt) => steps.push(dt));
  assert.equal(steps.length, 2, '0.133s splits into 2 bounded substeps');
  assert.ok(Math.abs(steps[0] - 0.1) < 1e-6, `first substep=${steps[0]}`);
  assert.ok(Math.abs(steps[1] - 0.033) < 1e-6, `second substep=${steps[1]}`);
  assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - 0.133) < 1e-6, 'total elapsed preserved');
  const clampedSteps = [];
  solavis.stepSolavisClampedDelta(2.5, (dt) => clampedSteps.push(dt));
  assert.ok(Math.abs(clampedSteps.reduce((a, b) => a + b, 0) - 0.5) < 1e-6, '2.5s clamped to 0.5s');
  const zeroSteps = [];
  solavis.stepSolavisClampedDelta(0, (dt) => zeroSteps.push(dt));
  solavis.stepSolavisClampedDelta(Number.NaN, (dt) => zeroSteps.push(dt));
  assert.deepEqual(zeroSteps, [0, 0], 'zero/NaN invoke single 0s step');
  assert.match(charRuntimeSrc, /stepSolavisClampedDelta\(/, 'CharacterStudioRuntime uses stepSolavisClampedDelta');
  console.log('✓ stepSolavisClampedDelta preserves real-time delta with bounded substeps');

  console.log('PASS: solavis-01-engine.self-test');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
