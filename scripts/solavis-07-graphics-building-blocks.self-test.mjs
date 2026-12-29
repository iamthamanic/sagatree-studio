/**
 * solavis-07-graphics-building-blocks.self-test.mjs — Verification for SOLAVIS-07.
 * Verifies:
 *   1) postfx-grading.ts & postfx.ts: grading off -> 0 extra pass, grading on -> BEFORE OutputPass
 *      (toneMapped=false, zero double-gamma), NaN clamping, tilt-shift edge guard, FXAA fallback
 *      AFTER OutputPass only when high/balanced & samples===0 (off on lite/software/MSAA>0),
 *      half-res GTAO resize persistence & toggle, MSAA runtime fallback preserves grading & adds FXAA
 *   2) dynamic-resolution.ts: hysteresis + cooldown, slow -> downscale (>= minScale),
 *      fast -> upscale (<= profile.maxPixelRatio), NaN/non-positive skip, inactive on software WebGL
 *   3) shadows.ts: high=3 cascades fade, balanced=2 cascades fade, lite/software=follow-fallback (1 light),
 *      texel-snapped follow shadow invariance, collision-safe hook chaining (soft-toon/cloud + CSM),
 *      idempotent dispose restores material hooks, removes lights, disposes shadow maps & ShaderChunk
 *   4) cloud-shadows.ts: deterministic seamless periodic DataTexture, default intensity=0,
 *      UV wrap [0,1), ShaderLib.standard & physical chaining, unpatch/dispose idempotent
 *   5) impostor.ts: hemisphere octahedral encode/decode round-trip (<1e-5) incl. zenith (0,1,0),
 *      bake() renders gridSize^2 viewports into 2 RTs and restores object & renderer state (incl. on throw),
 *      instanced shader material + cloud shadow sharing + idempotent dispose
 *   6) Exclusive boundaries, zero external packages, typed-strict & LOC caps (<500 new, <800 all)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'node_modules/.cache/solavis-07-self-test');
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
  DEFAULT_SOLAVIS_COLOR_GRADING,
  SOLAVIS_SHADOW_PRESETS,
  SolavisCloudShadowController,
  SolavisCsmController,
  SolavisDynamicResolutionController,
  SolavisOctahedralImpostorBuilder,
  SolavisPostFxPipeline,
  applySolavisSoftShadowPreset,
  applySolavisSoftToonShading,
  computeSolavisOctahedralGridDirections,
  createSolavisCloudShadowTexture,
  createSolavisColorGradingPass,
  createSolavisImpostorInstancedMesh,
  decodeSolavisHemiOctahedron,
  disposeSolavisShaderPass,
  disposeSolavisSoftToonShading,
  encodeSolavisHemiOctahedron,
  updateSolavisColorGradingPass,
  updateSolavisFollowShadowFrustum,
  updateSolavisImpostorMaterial,
} = solavis;

function makeMockRenderer({
  isWebGL2 = true,
  maxSamples = 8,
  software = false,
  hasColorBufferFloat = true,
  pixelRatio = 1,
  nextGlError = 0,
  throwOnRenderCall = -1,
} = {}) {
  let pr = pixelRatio;
  let glErr = nextGlError;
  let renderTarget = null;
  let clearColor = new THREE.Color(0x000000);
  let clearAlpha = 1;
  let viewport = new THREE.Vector4(0, 0, 1280, 720);
  let scissor = new THREE.Vector4(0, 0, 1280, 720);
  let scissorTest = false;
  let renderCalls = 0;
  const viewportsRecorded = [];
  const prHistory = [];

  const gl = {
    MAX_SAMPLES: 0x8d57,
    RENDERER: 0x1f01,
    RENDERBUFFER: 0x8d41,
    RGBA16F: 0x881a,
    SAMPLES: 0x80a9,
    NO_ERROR: 0,
    isContextLost: () => false,
    getExtension: (name) => (name === 'EXT_color_buffer_float' && hasColorBufferFloat ? {} : null),
    getParameter: (pname) => {
      if (pname === 0x8d57) return maxSamples;
      if (pname === 0x1f01) return software ? 'Google SwiftShader' : 'Apple M4 Pro';
      return '';
    },
    getError: () => {
      const e = glErr;
      glErr = 0;
      return e;
    },
  };

  return {
    capabilities: { isWebGL2, maxSamples },
    info: { autoReset: true, reset: () => {} },
    shadowMap: { enabled: true },
    toneMapping: THREE.ACESFilmicToneMapping,
    autoClear: true,
    outputColorSpace: THREE.SRGBColorSpace,
    getContext: () => gl,
    getPixelRatio: () => pr,
    setPixelRatio: (next) => {
      pr = next;
      prHistory.push(next);
    },
    getSize: (t) => t.set(1280, 720),
    getRenderTarget: () => renderTarget,
    setRenderTarget: (rt) => {
      renderTarget = rt;
    },
    getClearColor: (t) => t.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: (c, a = 1) => {
      clearColor.set(c);
      clearAlpha = a;
    },
    getViewport: (t) => t.copy(viewport),
    setViewport: (x, y, w, h) => {
      if (x instanceof THREE.Vector4) viewport.copy(x);
      else viewport.set(x, y, w, h);
      viewportsRecorded.push(viewport.clone());
    },
    getScissor: (t) => t.copy(scissor),
    setScissor: (x, y, w, h) => {
      if (x instanceof THREE.Vector4) scissor.copy(x);
      else scissor.set(x, y, w, h);
    },
    getScissorTest: () => scissorTest,
    setScissorTest: (v) => {
      scissorTest = Boolean(v);
    },
    clear: () => {},
    render: () => {
      renderCalls += 1;
      if (throwOnRenderCall > 0 && renderCalls === throwOnRenderCall) {
        throw new Error('Injected render failure');
      }
    },
    _getState: () => ({
      pr,
      prHistory,
      renderTarget,
      clearColor: clearColor.clone(),
      clearAlpha,
      viewport: viewport.clone(),
      scissor: scissor.clone(),
      scissorTest,
      renderCalls,
      viewportsRecorded,
    }),
  };
}

// 1) Color-Grading, FXAA-Fallback & Half-Res GTAO
{
  assert.equal(DEFAULT_SOLAVIS_COLOR_GRADING.enabled, false);
  const gradingPass = createSolavisColorGradingPass({ enabled: false }, 1280, 720);
  assert.equal(gradingPass.enabled, false);
  assert.equal(gradingPass.material.toneMapped, false, 'grading must stay in linear space');
  assert.ok(gradingPass.material.fragmentShader.includes('uTiltShiftStrength > 0.001'));
  assert.ok(gradingPass.material.fragmentShader.includes('uShadowLift'));
  assert.ok(!/isnan\s*\(\s*c\s*\)|isinf\s*\(\s*c\s*\)|bvec3/.test(gradingPass.material.fragmentShader), 'must not use illegal vector || / ES3-only bvec3');
  assert.ok(gradingPass.material.fragmentShader.includes('sanitizeChannel'));

  updateSolavisColorGradingPass(
    gradingPass,
    {
      enabled: true,
      contrast: 99,
      saturation: Number.NaN,
      warmth: -5,
      exposureBias: 4,
      shadowLift: 1,
      tiltShiftStrength: 2,
    },
    640,
    360,
  );
  assert.equal(gradingPass.enabled, true);
  assert.equal(gradingPass.uniforms.uContrast.value, 1.8);
  assert.equal(gradingPass.uniforms.uSaturation.value, 1.0);
  assert.equal(gradingPass.uniforms.uWarmth.value, -1.0);
  assert.equal(gradingPass.uniforms.uExposureBias.value, 2.0);
  assert.equal(gradingPass.uniforms.uShadowLift.value, 0.25);
  assert.equal(gradingPass.uniforms.uTiltShiftStrength.value, 1.0);
  assert.equal(gradingPass.uniforms.uResolution.value.x, 1 / 640);
  disposeSolavisShaderPass(gradingPass);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 500);
  const bloom = { strength: 0.15, radius: 0.3, threshold: 0.95 };

  // High + MSAA>0 -> FXAA fallback OFF; grading omitted -> 0 extra grading pass
  const msaaPipe = new SolavisPostFxPipeline(makeMockRenderer({ maxSamples: 4 }), scene, { qualityTier: 'high' });
  msaaPipe.sync({ enabled: true, camera: cam, width: 1280, height: 720, bloom });
  assert.equal(msaaPipe.getActiveSamples(), 4);
  assert.equal(msaaPipe.isFxaaFallbackActive(), false);
  assert.equal(msaaPipe.isColorGradingActive(), false);
  assert.equal(msaaPipe.composer.passes.length, 3, 'Render + Bloom + Output only when grading/FXAA off');

  // Enabling grading inserts pass strictly BEFORE OutputPass
  msaaPipe.sync({
    enabled: true,
    camera: cam,
    width: 1280,
    height: 720,
    bloom,
    colorGrading: { enabled: true, contrast: 1.08, saturation: 0.95, warmth: 0.1, shadowLift: 0.03 },
    contactAo: { enabled: true, blendIntensity: 0.6, radius: 1.2, halfRes: true },
  });
  const passes = msaaPipe.composer.passes;
  const gradingIdx = passes.indexOf(msaaPipe.gradingPass);
  const outputIdx = passes.indexOf(msaaPipe.outputPass);
  assert.ok(gradingIdx >= 0 && gradingIdx < outputIdx, 'grading pass must precede OutputPass');
  assert.equal(msaaPipe.isColorGradingActive(), true);
  assert.equal(msaaPipe.isContactAoHalfRes(), true);
  assert.equal(msaaPipe.gtaoPass.width, 640);
  assert.equal(msaaPipe.gtaoPass.height, 360);

  // Resize preserves half-res GTAO dimensions
  msaaPipe.sync({
    enabled: true,
    camera: cam,
    width: 800,
    height: 400,
    bloom,
    colorGrading: { enabled: true, contrast: 1.08 },
    contactAo: { enabled: true, blendIntensity: 0.6, radius: 1.2, halfRes: true },
  });
  assert.equal(msaaPipe.gtaoPass.width, 400);
  assert.equal(msaaPipe.gtaoPass.height, 200);
  assert.equal(msaaPipe.gradingPass.uniforms.uResolution.value.x, 1 / 800);

  // Toggle halfRes off -> full-res GTAO
  msaaPipe.sync({
    enabled: true,
    camera: cam,
    width: 800,
    height: 400,
    bloom,
    contactAo: { enabled: true, blendIntensity: 0.6, radius: 1.2, halfRes: false },
  });
  assert.equal(msaaPipe.isContactAoHalfRes(), false);
  assert.equal(msaaPipe.isColorGradingActive(), false);
  assert.equal(msaaPipe.gtaoPass.width, 800);
  msaaPipe.dispose();
  msaaPipe.dispose();

  // Balanced + samples===0 (no color buffer float) -> FXAA fallback ON strictly AFTER OutputPass
  const fxaaPipe = new SolavisPostFxPipeline(
    makeMockRenderer({ isWebGL2: true, hasColorBufferFloat: false }),
    scene,
    { qualityTier: 'balanced' },
  );
  fxaaPipe.sync({ enabled: true, camera: cam, width: 1000, height: 500, bloom });
  assert.equal(fxaaPipe.getActiveSamples(), 0);
  assert.equal(fxaaPipe.isFxaaFallbackActive(), true);
  assert.ok(
    fxaaPipe.composer.passes.indexOf(fxaaPipe.fxaaPass) > fxaaPipe.composer.passes.indexOf(fxaaPipe.outputPass),
    'FXAA pass must run after OutputPass',
  );
  assert.equal(fxaaPipe.fxaaPass.uniforms.resolution.value.x, 1 / 1000);
  fxaaPipe.dispose();

  // Runtime gl.getError() raised DURING MSAA render falls back to FXAA and preserves grading
  const staleErrPipe = new SolavisPostFxPipeline(
    makeMockRenderer({ maxSamples: 4, nextGlError: 0x0502 }),
    scene,
    { qualityTier: 'high' },
  );
  staleErrPipe.sync({ enabled: true, camera: cam, width: 960, height: 540, bloom });
  assert.equal(staleErrPipe.render(), true);
  assert.equal(staleErrPipe.getActiveSamples(), 4, 'stale pre-existing GL error must NOT disable MSAA');
  staleErrPipe.dispose();

  const errRenderer = makeMockRenderer({ maxSamples: 4 });
  const errPipe = new SolavisPostFxPipeline(errRenderer, scene, { qualityTier: 'high' });
  errPipe.sync({
    enabled: true,
    camera: cam,
    width: 960,
    height: 540,
    bloom,
    colorGrading: { enabled: true, warmth: 0.2 },
  });
  const origComposerRender = errPipe.composer.render.bind(errPipe.composer);
  let injectErr = true;
  errPipe.composer.render = () => {
    origComposerRender();
    if (injectErr) {
      injectErr = false;
      const gl = errRenderer.getContext();
      const origGetErr = gl.getError;
      gl.getError = () => {
        gl.getError = origGetErr;
        return 0x0502;
      };
    }
  };
  assert.equal(errPipe.getActiveSamples(), 4);
  assert.equal(errPipe.render(), true);
  assert.equal(errPipe.getActiveSamples(), 0);
  assert.equal(errPipe.isFxaaFallbackActive(), true);
  assert.equal(errPipe.isColorGradingActive(), true);
  errPipe.dispose();

  // Lite & software WebGL -> FXAA fallback OFF
  const litePipe = new SolavisPostFxPipeline(makeMockRenderer({ software: true }), scene, { qualityTier: 'lite' });
  litePipe.sync({ enabled: true, camera: cam, width: 640, height: 360, bloom });
  assert.equal(litePipe.isFxaaFallbackActive(), false);
  litePipe.dispose();

  console.log('✓ 1) Color-grading (pre-OutputPass, zero double-gamma), FXAA fallback & half-res GTAO');
}

// 2) Dynamic Resolution Controller
{
  const hwRenderer = makeMockRenderer({ pixelRatio: 1.5, software: false });
  const dyn = new SolavisDynamicResolutionController(hwRenderer, {
    qualityTier: 'balanced',
    minScale: 0.72,
    consecutiveFramesRequired: 4,
    cooldownMs: 500,
    isSoftwareWebGl: false,
  });

  // Invalid frames & NaN nowMs skipped
  assert.equal(dyn.recordFrame(Number.NaN, 100), false);
  assert.equal(dyn.recordFrame(-5, 100), false);
  assert.equal(dyn.recordFrame(30, Number.NaN), false);
  assert.equal(dyn.getSnapshot().sampleCount, 0);

  // Single spike mixed with fast frames must NOT trigger downscale (true consecutive gating)
  assert.equal(dyn.recordFrame(10, 900), false);
  assert.equal(dyn.recordFrame(10, 910), false);
  assert.equal(dyn.recordFrame(10, 920), false);
  assert.equal(dyn.recordFrame(250, 930), false);
  dyn.reset();

  // Slow frames trigger downscale only after consecutiveFramesRequired
  assert.equal(dyn.recordFrame(30, 1000), false);
  assert.equal(dyn.recordFrame(30, 1030), false);
  assert.equal(dyn.recordFrame(30, 1060), false);
  assert.equal(dyn.recordFrame(30, 1090), true);
  const afterDown = dyn.getSnapshot().currentPixelRatio;
  // Relative floor: balanced max=1.5, minScale=0.72 -> 1.08
  assert.ok(afterDown < 1.5 && afterDown >= 1.08);

  // Cooldown blocks immediate second adjustment
  for (let i = 0; i < 4; i += 1) {
    assert.equal(dyn.recordFrame(35, 1200 + i * 10), false);
  }

  // Clamp floor at maxPixelRatio * minScale (1.5 * 0.72 = 1.08)
  for (let step = 0; step < 15; step += 1) {
    const baseT = 2000 + step * 700;
    for (let i = 0; i < 4; i += 1) dyn.recordFrame(40, baseT + i * 10);
  }
  assert.ok(Math.abs(dyn.getSnapshot().currentPixelRatio - 1.08) < 1e-6);

  // Sustained fast frames upscale back toward maxPixelRatio (1.5)
  for (let step = 0; step < 25; step += 1) {
    const baseT = 20000 + step * 700;
    for (let i = 0; i < 4; i += 1) dyn.recordFrame(10, baseT + i * 10);
  }
  assert.equal(dyn.getSnapshot().currentPixelRatio, 1.5);
  dyn.dispose();

  // Constructing disabled with out-of-bounds DPR must reconcile renderer DPR when enabled
  const disabledRenderer = makeMockRenderer({ pixelRatio: 2, software: false });
  const disabledDyn = new SolavisDynamicResolutionController(disabledRenderer, {
    qualityTier: 'balanced',
    maxPixelRatio: 1,
    enabled: false,
    isSoftwareWebGl: false,
  });
  assert.equal(disabledRenderer.getPixelRatio(), 2, 'must not touch renderer while disabled');
  disabledDyn.setEnabled(true);
  assert.equal(disabledRenderer.getPixelRatio(), 1, 'setEnabled(true) must clamp out-of-bounds renderer DPR');
  assert.equal(disabledDyn.getSnapshot().currentPixelRatio, 1);
  disabledDyn.dispose();

  // Software WebGL stays strictly inactive
  const swRenderer = makeMockRenderer({ pixelRatio: 1, software: true });
  const swDyn = new SolavisDynamicResolutionController(swRenderer, { qualityTier: 'high' });
  assert.equal(swDyn.getSnapshot().active, false);
  for (let i = 0; i < 16; i += 1) {
    assert.equal(swDyn.recordFrame(50, i * 1000), false);
  }
  assert.equal(swRenderer._getState().prHistory.length, 0);
  swDyn.dispose();
  console.log('✓ 2) Dynamic resolution hysteresis, cooldown, bounds & software-WebGL guard');
}

// 3) CSM Shadows & Texel-Snapped Follow-Shadow Fallback
{
  const origFragBegin = THREE.ShaderChunk.lights_fragment_begin;
  const origParsBegin = THREE.ShaderChunk.lights_pars_begin;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 400);
  cam.position.set(10, 20, 30);
  cam.updateMatrixWorld();

  // High = 3 cascades, fade = true, lightIntensity=0 preserved, surgical ShaderChunk keeps DFG/iridescence
  const csmHigh = new SolavisCsmController({
    camera: cam,
    parent: scene,
    qualityTier: 'high',
    lightIntensity: 0,
    lightDirection: new THREE.Vector3(0, -1, 0), // zenith tilted away safely
  });
  assert.equal(csmHigh.getMode(), 'csm');
  assert.equal(csmHigh.getCascadeCount(), 3);
  assert.equal(csmHigh.getLights().length, 3);
  assert.equal(csmHigh.getLights()[0].intensity, 0, 'lightIntensity=0 must not be replaced by CSM || 3');
  assert.equal(csmHigh.getLights()[0].shadow.radius, SOLAVIS_SHADOW_PRESETS.high.radius);
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('material.dfg'), 'surgical splice preserves DFG');
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('multiScatteringCompensation'));
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('iridescenceF0Dielectric'));
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('max( margin, 0.0001 )'));
  // NaN lightDirection must be ignored without corrupting lights
  csmHigh.setLightDirection(new THREE.Vector3(Number.NaN, 0, 0));
  assert.ok(Number.isFinite(csmHigh.getLights()[0].position.x));

  // Hook chaining: soft-toon -> CSM must preserve BOTH hooks & cache keys
  const mat = new THREE.MeshStandardMaterial({ name: 'Terrain_Mat' });
  applySolavisSoftToonShading(mat, { mode: 'soft-toon', surfaceKind: 'garment' });
  const softKey = mat.customProgramCacheKey();
  const softHook = mat.onBeforeCompile;
  csmHigh.setupMaterial(mat);
  assert.equal(mat.defines.USE_CSM, 1);
  assert.equal(mat.defines.CSM_CASCADES, 3);
  assert.equal('CSM_FADE' in mat.defines, true);
  assert.ok(mat.customProgramCacheKey().includes(softKey));
  assert.ok(mat.customProgramCacheKey().includes('solavis-csm-3-fade'));
  const compiledShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  mat.onBeforeCompile(compiledShader, makeMockRenderer());
  assert.ok(compiledShader.uniforms.uSoftToonWeight, 'soft-toon hook must still execute under CSM');
  assert.ok(compiledShader.uniforms.CSM_cascades, 'CSM hook must execute cleanly');

  // Balanced = 2 cascades, ref-counted ShaderChunk kept active while csmHigh is alive
  const csmBal = new SolavisCsmController({ camera: cam, parent: scene, qualityTier: 'balanced' });
  assert.equal(csmBal.getMode(), 'csm');
  assert.equal(csmBal.getCascadeCount(), 2);

  csmHigh.update();
  csmHigh.dispose();
  csmHigh.dispose();
  assert.equal(mat.onBeforeCompile, softHook, 'CSM dispose must restore prior soft-toon hook');
  assert.equal(mat.defines.USE_CSM, undefined);
  assert.notEqual(THREE.ShaderChunk.lights_fragment_begin, origFragBegin, 'chunks stay active while csmBal alive');
  csmBal.dispose();
  assert.equal(THREE.ShaderChunk.lights_fragment_begin, origFragBegin, 'last CSM dispose restores ShaderChunk');
  assert.equal(THREE.ShaderChunk.lights_pars_begin, origParsBegin);
  disposeSolavisSoftToonShading(mat);
  mat.dispose();

  // Out-of-order dispose: CSM disposed underneath cloud-shadows must no-op cleanly
  const cloudInner = new SolavisCloudShadowController({ intensity: 0.2 });
  const csmUnder = new SolavisCsmController({ camera: cam, parent: scene, qualityTier: 'balanced' });
  const ooMat = new THREE.MeshStandardMaterial({ name: 'OutOfOrder' });
  csmUnder.setupMaterial(ooMat);
  cloudInner.patchMaterial(ooMat);
  csmUnder.dispose();
  const ooShader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  ooMat.onBeforeCompile(ooShader, makeMockRenderer());
  assert.equal(ooShader.uniforms.CSM_cascades, undefined, 'disposed inner CSM must not inject uniforms');
  assert.ok(ooShader.uniforms.uCloudShadowMap, 'outer cloud-shadow hook must remain active');
  cloudInner.dispose();
  ooMat.dispose();

  // Lite & software WebGL -> 1-light texel-snapped follow fallback + maxFar update
  const followScene = new THREE.Scene();
  const csmLite = new SolavisCsmController({
    camera: cam,
    parent: followScene,
    qualityTier: 'lite',
    shadowMapSize: 1024,
  });
  assert.equal(csmLite.getMode(), 'follow-fallback');
  assert.equal(csmLite.getCascadeCount(), 1);
  assert.equal(csmLite.getLights().length, 1);
  csmLite.setShadowPreset({ maxFar: 200 });
  assert.ok(csmLite.getLights()[0].shadow.camera.right > 60, 'maxFar updates fallback frustum');

  const fLight = csmLite.getLights()[0];
  const fDir = new THREE.Vector3(0.4, -0.8, 0.3);
  updateSolavisFollowShadowFrustum(fLight, new THREE.Vector3(10.12, 0, 10.12), fDir, 128);
  const snapA = fLight.target.position.clone();
  // Sub-texel offset (texel = 256 / 1024 = 0.25) must snap to exact same world anchor
  updateSolavisFollowShadowFrustum(fLight, new THREE.Vector3(10.13, 0, 10.13), fDir, 128);
  const snapB = fLight.target.position.clone();
  assert.ok(snapA.distanceTo(snapB) < 1e-6, `sub-texel shift must not move snapped shadow anchor (A=${snapA.toArray()}, B=${snapB.toArray()})`);

  applySolavisSoftShadowPreset(fLight, { radius: 4.2, bias: -0.0004, normalBias: 0.04 });
  assert.equal(fLight.shadow.radius, 4.2);
  csmLite.dispose();
  assert.equal(followScene.children.length, 0, 'fallback dispose must remove light & target');

  const csmSw = new SolavisCsmController({ camera: cam, parent: followScene, qualityTier: 'high', isSoftwareWebGl: true });
  assert.equal(csmSw.getMode(), 'follow-fallback');
  assert.equal(csmSw.getLights()[0].shadow.mapSize.width, 512);
  csmSw.dispose();

  console.log('✓ 3) CSM (high=3/balanced=2/lite+sw=fallback), texel snapping, hook chaining & ShaderChunk restore');
}

// 4) Procedural Cloud Shadows
{
  const texA = createSolavisCloudShadowTexture({ size: 64, seed: 42 });
  const texB = createSolavisCloudShadowTexture({ size: 64, seed: 42 });
  assert.equal(texA.wrapS, THREE.RepeatWrapping);
  assert.equal(texA.wrapT, THREE.RepeatWrapping);
  assert.deepEqual(texA.image.data, texB.image.data, 'cloud texture must be deterministic');

  // Verify non-trivial variance & seamless wrap
  let minV = 255;
  let maxV = 0;
  for (let i = 0; i < texA.image.data.length; i += 4) {
    const v = texA.image.data[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  assert.ok(maxV - minV > 40, 'cloud texture must contain meaningful density contrast');
  let edgeDiffSum = 0;
  for (let y = 0; y < 64; y += 1) {
    edgeDiffSum += Math.abs(texA.image.data[(y * 64 + 0) * 4] - texA.image.data[(y * 64 + 63) * 4]);
  }
  assert.ok(edgeDiffSum / 64 < 40, 'periodic cloud texture edges must stay continuous');
  texA.dispose();
  texB.dispose();

  const cloud = new SolavisCloudShadowController();
  assert.equal(cloud.uniforms.uCloudShadowIntensity.value, 0, 'default intensity must be 0');
  cloud.update(10, { intensity: 0.35, speed: 0.2, windDir: [1, 0] });
  assert.ok(cloud.uniforms.uCloudShadowOffset.value.x >= 0 && cloud.uniforms.uCloudShadowOffset.value.x < 1);
  cloud.update(100); // Wrap check even on huge dt (clamped to 2s)
  assert.ok(cloud.uniforms.uCloudShadowOffset.value.x >= 0 && cloud.uniforms.uCloudShadowOffset.value.x < 1);

  const stdMat = new THREE.MeshStandardMaterial({ name: 'Ground' });
  const physMat = new THREE.MeshPhysicalMaterial({ name: 'Water' });
  const origHook = stdMat.onBeforeCompile;
  assert.equal(cloud.patchMaterial(stdMat), true);
  assert.equal(cloud.patchMaterial(stdMat), false, 'duplicate patch must no-op');
  assert.equal(cloud.patchMaterial(physMat), true);

  for (const [m, lib] of [[stdMat, THREE.ShaderLib.standard], [physMat, THREE.ShaderLib.physical]]) {
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(shader, makeMockRenderer());
    assert.ok(shader.vertexShader.includes('vSolavisCloudWorldPos'));
    assert.ok(shader.fragmentShader.includes('uCloudShadowMap'));
    assert.ok(shader.fragmentShader.includes('uCloudShadowIntensity'));
  }

  cloud.unpatchMaterial(stdMat);
  assert.equal(stdMat.onBeforeCompile, origHook);

  // Unpatching cloud-shadows beneath CSM must deactivate the captured hook without disposing cloud
  const layeredCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 400);
  const csmOverCloud = new SolavisCsmController({ camera: layeredCam, parent: new THREE.Scene(), qualityTier: 'balanced' });
  const layeredMat = new THREE.MeshStandardMaterial({ name: 'Layered' });
  assert.equal(cloud.patchMaterial(layeredMat), true);
  csmOverCloud.setupMaterial(layeredMat);
  assert.equal(cloud.unpatchMaterial(layeredMat), true);
  const layeredShader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  layeredMat.onBeforeCompile(layeredShader, makeMockRenderer());
  assert.equal(layeredShader.uniforms.uCloudShadowMap, undefined, 'unpatched inner cloud hook must no-op');
  assert.ok(layeredShader.uniforms.CSM_cascades, 'outer CSM hook must stay active');
  // Repatching must work cleanly with no duplicate varying declarations
  assert.equal(cloud.patchMaterial(layeredMat), true);
  const repatchShader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  layeredMat.onBeforeCompile(repatchShader, makeMockRenderer());
  assert.equal((repatchShader.vertexShader.match(/varying vec3 vSolavisCloudWorldPos;/g) ?? []).length, 1);
  csmOverCloud.dispose();
  layeredMat.dispose();

  cloud.dispose();
  cloud.dispose();
  assert.equal(cloud.isDisposed(), true);
  stdMat.dispose();
  physMat.dispose();
  console.log('✓ 4) Cloud shadows (deterministic seamless DataTexture, wrap, Standard/Physical chaining & dispose)');
}

// 5) Octahedral Tree Impostor Atlas & Instanced Renderer
{
  // Hemisphere octahedral encode/decode round-trip incl. exact zenith (0, 1, 0)
  const zenithUv = encodeSolavisHemiOctahedron(new THREE.Vector3(0, 1, 0));
  assert.ok(Math.abs(zenithUv.x) < 1e-6 && Math.abs(zenithUv.y) < 1e-6);
  const zenithBack = decodeSolavisHemiOctahedron(0, 0);
  assert.ok(zenithBack.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6);

  const dirs = computeSolavisOctahedralGridDirections(8);
  assert.equal(dirs.length, 64);
  for (const d of dirs) {
    assert.ok(d.y >= -1e-6, 'all directions must lie on upper hemisphere');
    const uv = encodeSolavisHemiOctahedron(d);
    const back = decodeSolavisHemiOctahedron(uv.x, uv.y);
    assert.ok(d.distanceTo(back) < 1e-5, `round-trip error too large for ${d.toArray()}`);
  }

  const parentScene = new THREE.Scene();
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 4, 6), new THREE.MeshStandardMaterial());
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 6), new THREE.MeshStandardMaterial());
  crown.position.y = 3;
  tree.add(trunk, crown);
  tree.position.set(12, 3, -7);
  parentScene.add(tree);

  const builder = new SolavisOctahedralImpostorBuilder();
  // Transformed parent + dpr=2 regression test
  const transformedParent = new THREE.Group();
  transformedParent.position.set(100, 0, -50);
  transformedParent.rotation.y = Math.PI / 3;
  parentScene.add(transformedParent);
  const childTree = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  transformedParent.add(childTree);
  const dpr2Renderer = makeMockRenderer({ pixelRatio: 2 });
  const atlas = builder.bake(dpr2Renderer, tree, { gridSize: 6, atlasSize: 256 });
  assert.equal(atlas.gridSize, 6);
  assert.equal(atlas.albedoTexture.colorSpace, THREE.LinearSRGBColorSpace, 'linear RT avoids double-linearization');
  assert.equal(atlas.normalTexture.colorSpace, THREE.NoColorSpace);
  assert.equal(tree.parent, parentScene, 'sourceObject must be restored to original parent');
  assert.ok(tree.position.distanceTo(new THREE.Vector3(12, 3, -7)) < 1e-6, 'sourceObject position restored');
  assert.equal(dpr2Renderer._getState().renderCalls, 72, '6x6 albedo + 6x6 normal renders');
  // Manual matrixAutoUpdate=false source object must preserve exact local matrix
  const manualMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  manualMesh.matrixAutoUpdate = false;
  manualMesh.matrix.makeRotationY(Math.PI / 4).setPosition(5, 2, -3);
  const savedManualMatrix = manualMesh.matrix.clone();
  const manualAtlas = builder.bake(dpr2Renderer, manualMesh, { gridSize: 4, atlasSize: 256 });
  assert.equal(manualMesh.matrixAutoUpdate, false);
  assert.ok(manualMesh.matrix.equals(savedManualMatrix), 'manual local matrix must be restored verbatim');
  manualAtlas.dispose();
  manualMesh.geometry.dispose();
  manualMesh.material.dispose();

  const childAtlas = builder.bake(dpr2Renderer, childTree, { gridSize: 4, atlasSize: 256 });
  assert.equal(childTree.parent, transformedParent);
  childAtlas.dispose();
  childTree.geometry.dispose();
  childTree.material.dispose();

  // Error path still restores parent & transform cleanly
  const failRenderer = makeMockRenderer({ throwOnRenderCall: 3 });
  assert.throws(() => builder.bake(failRenderer, tree, { gridSize: 4, atlasSize: 256 }), /Injected render failure/);
  assert.equal(tree.parent, parentScene);
  assert.ok(tree.position.distanceTo(new THREE.Vector3(12, 3, -7)) < 1e-6);

  const cloud = new SolavisCloudShadowController({ intensity: 0.25 });
  // Alpha-cutout foliage card preserves alphaTest in normal bake and restores original material
  const cutoutMat = new THREE.MeshStandardMaterial({ alphaTest: 0.45, map: createSolavisCloudShadowTexture({ size: 16 }) });
  const cutoutCard = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cutoutMat);
  let sawAlphaAwareNormal = false;
  const checkRenderer = makeMockRenderer();
  const origCheckRender = checkRenderer.render;
  checkRenderer.render = () => {
    if (cutoutCard.material !== cutoutMat && cutoutCard.material.uniforms?.uAlphaTest?.value === 0.45) {
      sawAlphaAwareNormal = true;
    }
    origCheckRender();
  };
  const cutoutAtlas = builder.bake(checkRenderer, cutoutCard, { gridSize: 4, atlasSize: 256 });
  assert.equal(sawAlphaAwareNormal, true, 'normal bake must preserve foliage alphaTest cutoff');
  assert.equal(cutoutCard.material, cutoutMat, 'source material must be restored after bake');
  cutoutAtlas.dispose();
  cutoutCard.geometry.dispose();
  cutoutMat.map.dispose();
  cutoutMat.dispose();

  const inst = createSolavisImpostorInstancedMesh(atlas, 1000, {
    cloudShadows: cloud.uniforms,
    fogDensity: 0.001,
  });
  assert.equal(inst.mesh.count, 1000);
  assert.equal(inst.material.uniforms.uUseCloudShadows.value, 1);
  assert.ok(inst.material.vertexShader.includes('instRot') && inst.material.vertexShader.includes('viewDirLocal'));
  assert.ok(inst.material.vertexShader.includes('vLocalUv0') && inst.material.fragmentShader.includes('inUnitCell'), 'unclamped UVs must be interpolated and clamped in fragment shader');
  assert.ok(inst.material.fragmentShader.includes('colAcc / max(1e-5, cov)'), 'atlas blending must normalize color by alpha coverage');
  assert.ok(inst.material.vertexShader.includes('isOrthographic') && inst.material.fragmentShader.includes('isOrthographic'));
  assert.ok(inst.material.vertexShader.includes('vec4(uCenterOffset, 1.0)'));
  // Normal-bake shader preserves instancing/batching and per-texture UV transforms
  let sawInstancingNormal = false;
  let sawMapTransform = false;
  const xformTex = createSolavisCloudShadowTexture({ size: 16 });
  xformTex.repeat.set(2, 3);
  xformTex.channel = 1;
  const xformMat = new THREE.MeshStandardMaterial({ alphaTest: 0.4, map: xformTex });
  const instSource = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), xformMat, 2);
  const instCheckRenderer = makeMockRenderer();
  const origInstRender = instCheckRenderer.render;
  instCheckRenderer.render = () => {
    const m = instSource.material;
    if (m !== xformMat && m.vertexShader?.includes('#include <defaultnormal_vertex>') && 'USE_MAP_UV1' in (m.defines ?? {}) && m.side === THREE.FrontSide) {
      sawInstancingNormal = true;
      sawMapTransform = m.uniforms?.uMapTransform?.value instanceof THREE.Matrix3;
    }
    origInstRender();
  };
  const instSrcAtlas = builder.bake(instCheckRenderer, instSource, { gridSize: 4, atlasSize: 256 });
  assert.equal(sawInstancingNormal, true);
  assert.equal(sawMapTransform, true);
  instSrcAtlas.dispose();
  instSource.geometry.dispose();
  xformTex.dispose();
  xformMat.dispose();
  updateSolavisImpostorMaterial(inst.material, { timeSec: 2.5, blendFrames: false });
  assert.equal(inst.material.uniforms.uTime.value, 2.5);
  assert.equal(inst.material.uniforms.uBlendFrames.value, 0);

  inst.dispose();
  inst.dispose();
  atlas.dispose();
  atlas.dispose();
  assert.equal(atlas.isDisposed(), true);
  cloud.dispose();
  trunk.geometry.dispose();
  trunk.material.dispose();
  crown.geometry.dispose();
  crown.material.dispose();
  console.log('✓ 5) Octahedral impostors (round-trip <1e-5, zenith, bake state restore, instanced + cloud shadows)');
}

// 6) Boundaries, typed-strict & LOC caps (<500 new, <800 all)
{
  const newFiles = [
    'postfx-grading.ts',
    'dynamic-resolution.ts',
    'shadows.ts',
    'shadows-helpers.ts',
    'cloud-shadows.ts',
    'impostor.ts',
    'impostor-shaders.ts',
  ];
  const solavisDir = path.join(root, 'src/infrastructure/solavis-engine');
  for (const file of fs.readdirSync(solavisDir).filter((f) => f.endsWith('.ts'))) {
    const content = fs.readFileSync(path.join(solavisDir, file), 'utf8');
    const lines = content.trimEnd().split('\n').length;
    assert.ok(lines < 800, `${file} exceeds 800 LOC cap (${lines})`);
    if (newFiles.includes(file)) {
      assert.ok(lines < 500, `new file ${file} exceeds 500 LOC cap (${lines})`);
    }
    assert.ok(!/from\s+['"]react/.test(content), `${file} must not import react`);
    assert.ok(!/from\s+['"][^'"]*\/app\//.test(content), `${file} must not import src/app`);
    assert.ok(!/from\s+['"][^'"]*server\//.test(content), `${file} must not import server`);
    assert.ok(
      !/:\s*any\b|\bas\s+any\b|\bArray<any>|Record<[^,]+,\s*any>|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(
        content,
      ),
      `${file} has loose typing escape hatch`,
    );
    if (newFiles.includes(file) || file === 'postfx.ts' || file === 'index.ts') {
      assert.ok(!/[A-Za-z0-9_)\]]!(?!=)/.test(content), `${file} must not use non-null assertions`);
    }
  }
  console.log('✓ 6) Boundaries, typed-strict & LOC caps (<500 new, <800 all) verified');
}

console.log('solavis-07-graphics-building-blocks.self-test: PASS (6/6 groups)');
