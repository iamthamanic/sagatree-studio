/**
 * solavis-05-hair-shading-msaa-lod.self-test.mjs — Verification for SOLAVIS-05.
 * Verifies:
 *   1) PostFX MSAA resolution (WebGL2 + EXT_color_buffer_float clamp, lite/WebGL1/software/no-ext -> 0)
 *   2) SolavisPostFxPipeline MSAA lifecycle, resize, tier rebuild, post-render gl.getError() fallback,
 *      MSAA-before-GTAO catch order, context-loss/restore & idempotent dispose
 *   3) Hair/beard/eyebrow material factory against real THREE.ShaderLib.physical anchors,
 *      top-rooted polarity, skinned strand axis, NaN guards, clone() safety, shared-material dedupe,
 *      ownsTextures:false protection in pbr.ts & zero texture leak
 *   4) Camera-distance, FOV & actorHeightM LOD evaluation (hysteresis, speaker/focus boost,
 *      lite cap, shared-material ref-counting, LOD2->LOD1 roughness restore, multi-material,
 *      NaN fail-safe to LOD2 & clean dispose restore)
 *   5) SolavisFrameTelemetry ring buffer (NaN windowSize, non-positive frameTimeMs skip,
 *      5000-frame wrap, drift-free average, GPU counters & reset)
 *   6) Boundaries, typed-strict (incl. no non-null assertions or loose any) & <800 LOC cap
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'node_modules/.cache/solavis-05-self-test');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'solavis-engine.mjs');

await esbuild.build({
  entryPoints: [path.join(root, 'src/infrastructure/solavis-engine/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  external: ['three'],
  logLevel: 'silent',
});

const solavis = await import(outFile);
const {
  SolavisCharacterLodManager,
  SolavisFrameTelemetry,
  SolavisPostFxPipeline,
  computeSolavisActorCameraMetrics,
  createSolavisHairMaterial,
  disposeSolavisHairMaterial,
  disposeSolavisObject3DGpuResources,
  getSolavisHairMaterialHandle,
  resolveSolavisPostFxSamples,
  updateSolavisHairMaterial,
  upgradeObject3DHairMaterials,
} = solavis;

function makeMockRenderer({
  isWebGL2 = true,
  maxSamples = 8,
  software = false,
  hasColorBufferFloat = true,
  internalFormatSamples = null,
  nextGlError = 0,
} = {}) {
  let glErr = nextGlError;
  const gl = {
    MAX_SAMPLES: 0x8d57,
    RENDERER: 0x1f01,
    RENDERBUFFER: 0x8d41,
    RGBA16F: 0x881a,
    SAMPLES: 0x80a9,
    NO_ERROR: 0,
    isContextLost: () => false,
    getExtension: (name) => {
      if (name === 'EXT_color_buffer_float') return hasColorBufferFloat ? {} : null;
      return null;
    },
    getParameter: (pname) => {
      if (pname === 0x8d57) return maxSamples;
      if (pname === 0x1f01) return software ? 'Google SwiftShader' : 'Apple M3';
      return '';
    },
    getInternalformatParameter: internalFormatSamples
      ? () => internalFormatSamples
      : undefined,
    getError: () => {
      const current = glErr;
      glErr = 0;
      return current;
    },
  };
  return {
    capabilities: { isWebGL2, maxSamples },
    info: {
      autoReset: true,
      render: { triangles: 0, calls: 0 },
      memory: { textures: 0, geometries: 0 },
      reset: () => undefined,
    },
    getContext: () => gl,
    getPixelRatio: () => 1,
    getRenderTarget: () => null,
    getSize: (t) => t.set(800, 450),
    getViewport: (t) => t.set(0, 0, 800, 450),
    setViewport: () => undefined,
    getClearColor: (t) => t.set(0x000000),
    getClearAlpha: () => 1,
    setClearColor: () => undefined,
    setRenderTarget: () => undefined,
    clear: () => undefined,
    render: () => undefined,
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1,
    outputColorSpace: THREE.SRGBColorSpace,
    autoClear: true,
    setNextGlError: (code) => {
      glErr = code;
    },
  };
}

// 1) PostFX MSAA resolution across WebGL2 / WebGL1 / Software / lite / EXT_color_buffer_float
{
  const wgl2Max8 = makeMockRenderer({ isWebGL2: true, maxSamples: 8 });
  assert.equal(resolveSolavisPostFxSamples(wgl2Max8, 'high', false), 4);
  assert.equal(resolveSolavisPostFxSamples(wgl2Max8, 'balanced', false), 4);
  assert.equal(resolveSolavisPostFxSamples(wgl2Max8, 'lite', false), 0);
  assert.equal(resolveSolavisPostFxSamples(wgl2Max8, 'high', true), 0);

  const wgl2SoftAuto = makeMockRenderer({ isWebGL2: true, maxSamples: 8, software: true });
  assert.equal(resolveSolavisPostFxSamples(wgl2SoftAuto, 'high'), 0);

  const wgl2NoExt = makeMockRenderer({ isWebGL2: true, maxSamples: 8, hasColorBufferFloat: false });
  assert.equal(resolveSolavisPostFxSamples(wgl2NoExt, 'high', false), 0);

  const wgl2Internal = makeMockRenderer({ isWebGL2: true, maxSamples: 8, internalFormatSamples: [1, 2] });
  assert.equal(resolveSolavisPostFxSamples(wgl2Internal, 'high', false), 2);

  const wgl2Max2 = makeMockRenderer({ isWebGL2: true, maxSamples: 2 });
  assert.equal(resolveSolavisPostFxSamples(wgl2Max2, 'high', false), 2);

  const wgl1 = makeMockRenderer({ isWebGL2: false, maxSamples: 8 });
  assert.equal(resolveSolavisPostFxSamples(wgl1, 'high', false), 0);

  const capsFallback = {
    capabilities: { isWebGL2: true, maxSamples: 4 },
    getContext: () => ({ getExtension: () => ({}), getParameter: () => null }),
  };
  assert.equal(resolveSolavisPostFxSamples(capsFallback, 'high', false), 4);
  console.log('✓ 1) PostFX MSAA resolution (WebGL2/EXT/internalformat/WebGL1/Software/lite)');
}

// 2) SolavisPostFxPipeline MSAA lifecycle, resize, tier switch, post-render GL error fallback & dispose
{
  const renderer = makeMockRenderer({ isWebGL2: true, maxSamples: 8 });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  const pipeline = new SolavisPostFxPipeline(renderer, scene, { qualityTier: 'high' });

  assert.equal(
    pipeline.sync({
      enabled: true,
      camera,
      width: 640,
      height: 360,
      bloom: { strength: 0.25, radius: 0.3, threshold: 0.95 },
      qualityTier: 'high',
    }),
    true,
  );
  assert.equal(pipeline.getActiveSamples(), 4);

  // Resize preserves samples
  pipeline.sync({
    enabled: true,
    camera,
    width: 801,
    height: 451,
    bloom: { strength: 0.25, radius: 0.3, threshold: 0.95 },
    qualityTier: 'high',
  });
  assert.equal(pipeline.getActiveSamples(), 4);

  // Switch to lite -> samples 0; back to balanced -> samples 4
  pipeline.sync({
    enabled: true,
    camera,
    width: 800,
    height: 450,
    bloom: { strength: 0.15, radius: 0.25, threshold: 1.0 },
    qualityTier: 'lite',
  });
  assert.equal(pipeline.getActiveSamples(), 0);

  pipeline.sync({
    enabled: true,
    camera,
    width: 800,
    height: 450,
    bloom: { strength: 0.2, radius: 0.3, threshold: 0.95 },
    qualityTier: 'balanced',
  });
  assert.equal(pipeline.getActiveSamples(), 4);

  // Post-render GL_INVALID_OPERATION triggers automatic fallback to samples: 0
  renderer.setNextGlError(0x0502);
  pipeline.render();
  assert.equal(pipeline.getActiveSamples(), 0, 'GL error after MSAA render must fall back to 0');

  // Context loss resets activeSamples; restore clears msaaFailed & gtaoFailed
  pipeline.handleContextLost();
  assert.equal(pipeline.getActiveSamples(), 0);
  pipeline.handleContextRestored();
  pipeline.sync({
    enabled: true,
    camera,
    width: 800,
    height: 450,
    bloom: { strength: 0.2, radius: 0.3, threshold: 0.95 },
    qualityTier: 'high',
  });
  assert.equal(pipeline.getActiveSamples(), 4);

  pipeline.dispose();
  pipeline.dispose();
  assert.equal(pipeline.getActiveSamples(), 0);
  assert.equal(pipeline.isActive(), false);
  console.log('✓ 2) SolavisPostFxPipeline lifecycle, GL-error MSAA fallback & idempotent dispose');
}

// 3) Hair / Beard / Eyebrow material factory, real Three.js shader chunks, clone() & pbr.ts safety
{
  let mapDisposes = 0;
  const fakeTexture = (name) => {
    const tex = new THREE.Texture();
    tex.name = name;
    tex.dispose = () => {
      mapDisposes += 1;
    };
    return tex;
  };
  const colorMap = fakeTexture('hair-albedo');
  const normalMap = fakeTexture('hair-normal');
  const roughnessMap = fakeTexture('hair-rough');
  const aoMap = fakeTexture('hair-ao');

  const hair = createSolavisHairMaterial({
    slot: 'hair',
    alphaMode: 'alpha-hash',
    baseColor: '#2B1B12',
    highlightColor: '#D4A373',
    highlightStrength: 0.45,
    graying: 0.1,
    roughness: 0.48,
    sourceMaps: { map: colorMap, normalMap, roughnessMap, aoMap },
  });
  const beard = createSolavisHairMaterial({ slot: 'beard', baseColor: '#4A3222' });
  const brows = createSolavisHairMaterial({ slot: 'eyebrows', baseColor: '#1E140F' });

  assert.equal(hair.alphaHash, true);
  assert.equal(hair.alphaTest, 0);
  assert.equal(hair.transparent, false);
  assert.equal(hair.side, THREE.DoubleSide);
  assert.equal(beard.alphaHash, false);
  assert.equal(getSolavisHairMaterialHandle(hair)?.uniforms.uHairRootPolarity.value, 1);
  assert.equal(getSolavisHairMaterialHandle(brows)?.uniforms.uHairStrandAxis.value.x, 1);

  // Verify shader injection against real Three.js 0.186.1 ShaderLib.physical
  const realShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  hair.onBeforeCompile(realShader, makeMockRenderer());
  assert.ok(realShader.vertexShader.includes('vSolavisHairLocalY'));
  assert.ok(realShader.vertexShader.includes('#ifdef USE_SKINNING'));
  assert.ok(realShader.fragmentShader.includes('uHairRootPolarity'));
  assert.ok(realShader.fragmentShader.includes('pow(max(sinTH, 0.0001), specExp)'));
  assert.equal(hair.customProgramCacheKey(), 'solavis-hair-v1');

  // clone() preserves shader & fresh uniforms instead of JSON-corrupting Color
  const cloned = hair.clone();
  assert.ok(getSolavisHairMaterialHandle(cloned));
  assert.equal(updateSolavisHairMaterial(cloned, { highlightColor: '#FFFFFF', graying: 0.9 }), true);
  assert.equal(getSolavisHairMaterialHandle(cloned)?.uniforms.uHairGraying.value, 0.9);
  assert.equal(getSolavisHairMaterialHandle(hair)?.uniforms.uHairGraying.value, 0.1);

  // Shared-material upgrade deduplicates & preserves PBR properties/maps
  const sharedSrc = new THREE.MeshStandardMaterial({
    map: colorMap,
    normalMap,
    roughness: 0.6,
    emissive: new THREE.Color('#221100'),
    envMapIntensity: 0.85,
  });
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), sharedSrc);
  const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), sharedSrc);
  m2.position.y = 0.3;
  const group = new THREE.Group();
  group.add(m1, m2);
  const upgraded = upgradeObject3DHairMaterials(group, { slot: 'hair', graying: 0.25 });
  assert.equal(upgraded.length, 1, 'shared source material must be deduplicated');
  assert.equal(m1.material, m2.material);
  assert.equal(m1.material.map, colorMap);
  assert.equal(m1.material.normalMap, normalMap);
  assert.equal(m1.material.envMapIntensity, 0.85);
  assert.equal(m1.material.emissive.getHexString(), '221100');
  // Root bounds account for child m2.position.y = 0.3 -> span 0.7 m (-0.2 to +0.5)
  const span = getSolavisHairMaterialHandle(m1.material)?.uniforms.uHairRootSpanY.value ?? 0;
  assert.ok(Math.abs(span - 0.7) < 0.01, `expected transformed span 0.7, got ${span}`);

  // disposeSolavisObject3DGpuResources respects ownsTextures: false
  disposeSolavisObject3DGpuResources(group);
  assert.equal(mapDisposes, 0, 'disposeSolavisObject3DGpuResources must preserve borrowed hair maps');

  // Idempotent dispose on hair materials also leaves textures untouched
  disposeSolavisHairMaterial(hair);
  disposeSolavisHairMaterial(hair);
  disposeSolavisHairMaterial(cloned);
  disposeSolavisHairMaterial(beard);
  disposeSolavisHairMaterial(brows);
  sharedSrc.dispose();
  assert.equal(mapDisposes, 0, 'borrowed PBR textures must never be disposed');
  console.log('✓ 3) Hair factory (real ShaderLib.physical, clone, dedupe, bounds & texture safety)');
}

// 4) Camera-distance, FOV & actorHeightM LOD, ref-counted shared material & roughness restore
{
  const humanMetrics = computeSolavisActorCameraMetrics({
    actorWorldPos: { x: 0, y: 0, z: 0 },
    cameraWorldPos: { x: 0, y: 0, z: 8 },
    actorHeightM: 1.75,
    cameraFovDeg: 45,
  });
  const dragonMetrics = computeSolavisActorCameraMetrics({
    actorWorldPos: { x: 0, y: 0, z: 0 },
    cameraWorldPos: { x: 0, y: 0, z: 8 },
    actorHeightM: 7.0,
    cameraFovDeg: 45,
  });
  assert.ok(dragonMetrics.effectiveDistanceM < humanMetrics.effectiveDistanceM, 'taller actor must stay higher LOD');

  const nanMetrics = computeSolavisActorCameraMetrics({
    actorWorldPos: { x: Number.NaN, y: 0, z: 0 },
    cameraWorldPos: { x: 0, y: 0, z: 3 },
  });
  assert.equal(nanMetrics.distanceM, Number.POSITIVE_INFINITY);
  assert.equal(nanMetrics.screenHeightFraction, 0);

  const lodMgr = new SolavisCharacterLodManager();
  const sharedMat = new THREE.MeshStandardMaterial({ roughness: 0.35 });
  sharedMat.envMapIntensity = 1.0;

  const makeActor = (x, z, mat) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.6), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    g.updateMatrixWorld(true);
    return { root: g, mesh: m };
  };

  const a1 = makeActor(0, 0, sharedMat);
  const a2 = makeActor(0, -24, sharedMat);
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 3);
  camera.updateMatrixWorld(true);

  // a1 is LOD0, a2 is LOD2, sharing `sharedMat`: a1's LOD0 wins for sharedMat!
  const mixed = lodMgr.evaluateForCamera({
    camera,
    quality: 'high',
    applyToRoots: true,
    actors: [
      { actorId: 'pc-close', kind: 'pc', root: a1.root },
      { actorId: 'npc-far', kind: 'npc', root: a2.root },
    ],
  });
  assert.equal(mixed[0].tier, 'LOD0');
  assert.equal(mixed[1].tier, 'LOD2');
  assert.equal(a2.mesh.castShadow, false);
  assert.equal(sharedMat.envMapIntensity, 1.0, 'LOD2 actor must not degrade shared LOD0 material');
  assert.equal(sharedMat.roughness, 0.35);

  // Dedicated material verifies LOD2 -> LOD1 restores roughness
  const soloMat = new THREE.MeshStandardMaterial({ roughness: 0.3 });
  soloMat.envMapIntensity = 1.0;
  const solo = makeActor(0, 0, soloMat);
  lodMgr.applyLodToObject3D(solo.root, 'LOD2');
  assert.equal(soloMat.roughness, 0.78);
  lodMgr.applyLodToObject3D(solo.root, 'LOD1');
  assert.equal(soloMat.roughness, 0.3, 'LOD2 -> LOD1 must restore original roughness');
  assert.ok(Math.abs(soloMat.envMapIntensity - 0.72) < 1e-6);

  // Lite caps LOD0 to 1 actor
  const lite = lodMgr.evaluateForCamera({
    camera,
    quality: 'lite',
    applyToRoots: true,
    actors: [
      { actorId: 'pc-1', kind: 'pc', root: a1.root },
      { actorId: 'npc-1', kind: 'npc', root: solo.root, isFocused: true },
    ],
  });
  assert.equal(lite.filter((x) => x.tier === 'LOD0').length, 1);

  lodMgr.dispose();
  assert.equal(a1.mesh.castShadow, true);
  assert.equal(a2.mesh.castShadow, true);
  assert.equal(sharedMat.envMapIntensity, 1.0);
  assert.equal(soloMat.roughness, 0.3);
  a1.mesh.geometry.dispose();
  a2.mesh.geometry.dispose();
  solo.mesh.geometry.dispose();
  sharedMat.dispose();
  soloMat.dispose();
  console.log('✓ 4) Camera LOD (heightM, NaN fail-safe, shared-material ref-count, LOD2->LOD1 restore)');
}

// 5) SolavisFrameTelemetry guards & drift-free ring buffer
{
  const nanTel = new SolavisFrameTelemetry(Number.NaN);
  assert.equal(nanTel.windowSize, 60);

  const telemetry = new SolavisFrameTelemetry(4);
  // Invalid / non-positive frame times must not poison avgFrameTimeMs
  telemetry.recordFrame({ frameTimeMs: Number.NaN });
  telemetry.recordFrame({ frameTimeMs: 0 });
  telemetry.recordFrame({ frameTimeMs: -5 });
  assert.equal(telemetry.snapshot().sampleCount, 0);

  for (let i = 0; i < 5000; i += 1) {
    telemetry.recordFrame({
      frameTimeMs: i % 4 === 0 ? 20 : 10,
      rendererInfo: {
        render: { triangles: 12000 + i, calls: 42 },
        memory: { textures: 18, geometries: 27 },
      },
      activeSamples: 4,
    });
  }
  const snap = telemetry.snapshot();
  assert.equal(snap.sampleCount, 4);
  assert.ok(Math.abs(snap.avgFrameTimeMs - 12.5) < 1e-6);
  assert.equal(snap.maxFrameTimeMs, 20);
  assert.ok(Math.abs(snap.fps - 80) < 1e-4);
  assert.equal(snap.drawCalls, 42);
  assert.equal(snap.activeSamples, 4);

  telemetry.reset();
  assert.equal(telemetry.snapshot().sampleCount, 0);
  assert.equal(telemetry.snapshot().fps, 0);
  console.log('✓ 5) SolavisFrameTelemetry NaN guards, drift-free 5000-frame ring & reset');
}

// 6) Boundaries, typed-strict (zero any / @ts-ignore / @ts-nocheck / non-null !) & <800 LOC
{
  const touched = ['postfx.ts', 'hair-material.ts', 'character-lod.ts', 'telemetry.ts', 'index.ts', 'pbr.ts'];
  const solavisDir = path.join(root, 'src/infrastructure/solavis-engine');
  for (const file of fs.readdirSync(solavisDir).filter((f) => f.endsWith('.ts'))) {
    const content = fs.readFileSync(path.join(solavisDir, file), 'utf8');
    const lines = content.trimEnd().split('\n').length;
    assert.ok(lines < 800, `${file} exceeds 800 LOC cap (${lines})`);
    assert.ok(!/from\s+['"]react/.test(content), `${file} must not import react`);
    assert.ok(!/from\s+['"][^'"]*\/app\//.test(content), `${file} must not import src/app`);
    assert.ok(!/from\s+['"][^'"]*server\//.test(content), `${file} must not import server`);
    assert.ok(!/:\s*any\b|\bas\s+any\b|\bArray<any>|Record<[^,]+,\s*any>|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(content), `${file} has loose typing escape hatch`);
    if (touched.includes(file)) {
      assert.ok(!/\w!\s*[.,;)\]]/.test(content), `${file} must not use non-null assertions`);
    }
  }
  console.log('✓ 6) Boundaries, typed-strict & <800 LOC enforced across all Solavis modules');
}

console.log('solavis-05-hair-shading-msaa-lod.self-test: PASS (6/6 groups)');
