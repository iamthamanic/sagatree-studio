#!/usr/bin/env node
/**
 * cc-04-character-effects-check.self-test — Deterministic verification for CC-04 + #1429
 * character effects (#2, #3, #4, #5, #6, #9, #11, #12, #17, #26).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc04-effects-test-'));

async function bundleAndLoad(entryRel, outName) {
  const outfile = path.join(tmpDir, outName);
  await esbuild.build({
    entryPoints: [path.join(root, entryRel)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile,
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

try {
  // 1. Host MToon Look Adapter PostFX wiring (#11 — no stale 'no-op')
  const lookMod = await bundleAndLoad(
    'src/infrastructure/look/adapters/host-mtoon-look-adapter.ts',
    'host-mtoon-look-adapter.mjs',
  );
  const adapter = lookMod.createHostMtoonLookAdapter();
  const rootObj = new THREE.Group();
  const scene = new THREE.Scene();
  const lights = {
    hemisphere: new THREE.HemisphereLight(0xffffff, 0x222222, 1),
    key: new THREE.DirectionalLight(0xffffff, 1),
    fill: new THREE.DirectionalLight(0xffffff, 0.5),
    rim: new THREE.DirectionalLight(0xffffff, 0.5),
  };
  let lastPostFxEnabled = null;
  const mockPostFx = {
    setEnabled(enabled) {
      lastPostFxEnabled = enabled;
      return { status: 'applied', noticeDe: null };
    },
  };
  const versionWithPostFx = {
    profileId: 'test-look',
    version: 1,
    source: 'preset',
    displayName: 'Test Look',
    references: [],
    capabilities: ['character', 'lighting', 'postFx'],
    executionModes: ['realtime'],
    createdAtIso: '2026-12-26T00:00:00.000Z',
  };
  const applied = adapter.apply({
    version: versionWithPostFx,
    target: {
      root: rootObj,
      scene,
      styleLights: lights,
      materialSnapshots: [],
      postFx: mockPostFx,
      isImportModel: false,
      colors: { skin: '#E5C2A3', hair: '#231D1A', clothing: '#097D92', eyes: '#2B7BBB' },
    },
    executionMode: 'realtime',
  });
  assert.equal(lastPostFxEnabled, true, 'postFx enabled when requested');
  const postFxCap = applied.capabilities.find((c) => c.capability === 'postFx');
  assert.ok(postFxCap, 'postFx capability reported');
  assert.equal(postFxCap.status, 'applied', 'postFx reports applied when controller succeeds');
  assert.ok(!/no-op/i.test(postFxCap.noticeDe ?? ''), 'no stale no-op message');

  const restored = adapter.restoreBaseline({
    root: rootObj,
    scene,
    styleLights: lights,
    materialSnapshots: [],
    postFx: mockPostFx,
    isImportModel: false,
    colors: {},
  });
  assert.equal(restored.status, 'restored');
  assert.equal(lastPostFxEnabled, false, 'restoreBaseline disables postFx');

  // Partial bypass case
  const bypassPostFx = {
    setEnabled(enabled) {
      return enabled
        ? { status: 'partial', noticeDe: 'Selective Bloom auf Software-WebGL umgangen.' }
        : { status: 'applied', noticeDe: null };
    },
  };
  const partialRes = adapter.apply({
    version: versionWithPostFx,
    target: {
      root: rootObj,
      scene,
      styleLights: lights,
      materialSnapshots: [],
      postFx: bypassPostFx,
      isImportModel: false,
      colors: {},
    },
    executionMode: 'realtime',
  });
  assert.equal(partialRes.capabilities.find((c) => c.capability === 'postFx')?.status, 'partial');
  console.log('✓ host-mtoon-look-adapter postFx wiring (applied / partial / restore)');

  // 2. CharacterStudioPostFx software & reduced-motion bypass + dispose (#11)
  const postFxMod = await bundleAndLoad(
    'src/infrastructure/character/avatar/character-studio-postfx.ts',
    'character-studio-postfx.mjs',
  );
  const dummyRenderer = {
    getContext: () => ({
      getExtension: () => null,
      getParameter: () => 'Google SwiftShader',
      RENDERER: 0x1f01,
    }),
    getPixelRatio: () => 1,
    render: () => undefined,
  };
  assert.equal(postFxMod.detectSoftwareWebGlRenderer(dummyRenderer), true, 'detects SwiftShader');
  const postFxSw = new postFxMod.CharacterStudioPostFx(dummyRenderer, scene, true);
  assert.equal(postFxSw.isSoftwareBypassed(), true);
  postFxSw.sync({
    camera: new THREE.PerspectiveCamera(),
    mode: 'cyberpunk_neon',
    prefersReducedMotion: false,
    width: 640,
    height: 480,
  });
  assert.equal(postFxSw.isEnabled(), false, 'software renderer bypasses bloom');
  assert.equal(postFxSw.render(), false, 'render() returns false on bypass');
  assert.equal(postFxSw.setExplicitEnabled(true).status, 'partial');
  postFxSw.dispose();

  const postFxHw = new postFxMod.CharacterStudioPostFx(dummyRenderer, scene, false);
  postFxHw.sync({
    camera: new THREE.PerspectiveCamera(),
    mode: 'cyberpunk_neon',
    prefersReducedMotion: true,
    width: 640,
    height: 480,
  });
  assert.equal(postFxHw.isEnabled(), false, 'reduced-motion bypasses bloom');
  assert.equal(postFxHw.setEnabled(true).status, 'partial');
  // Exercise real CharacterStudioPostFx instance through host-mtoon-look-adapter (no mock blind spot).
  const realViaAdapter = adapter.apply({
    version: versionWithPostFx,
    target: {
      root: rootObj,
      scene,
      styleLights: lights,
      materialSnapshots: [],
      postFx: postFxHw,
      isImportModel: false,
      colors: {},
    },
    executionMode: 'realtime',
  });
  assert.equal(realViaAdapter.capabilities.find((c) => c.capability === 'postFx')?.status, 'partial');
  postFxHw.dispose();
  console.log('✓ CharacterStudioPostFx real adapter wiring, software & reduced-motion bypass + dispose');

  // 3. Backlit SSS shader hook (#6 / #9)
  const sssMod = await bundleAndLoad(
    'src/infrastructure/character/avatar/avatar-creator-shader-sss.ts',
    'avatar-creator-shader-sss.mjs',
  );
  const skinMat = new THREE.MeshPhysicalMaterial({ color: '#E5C2A3' });
  sssMod.attachSkinSubsurfaceShader(skinMat);
  assert.equal(skinMat.customProgramCacheKey(), 'sagatree-skin-sss-v1');
  sssMod.updateSkinSssUniforms(skinMat, [229, 194, 163], 0.0, true);
  assert.ok(skinMat.userData.sagaTreeSkinSss.uSagaSssStrength.value > 0.2);
  sssMod.updateSkinSssUniforms(skinMat, [229, 194, 163], 1.0, true);
  assert.equal(skinMat.userData.sagaTreeSkinSss.uSagaSssStrength.value, 0, 'metallic=1 zeroes SSS');
  assert.equal(skinMat.userData.sagaTreeSkinSss.uSagaRimStrength.value, 0, 'metallic=1 zeroes rim');
  skinMat.dispose();
  console.log('✓ attachSkinSubsurfaceShader hook & metallic scaling');

  // 4. Secondary motion classification & reduced-motion zeroing (#17)
  const motionMod = await bundleAndLoad(
    'src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts',
    'avatar-secondary-motion-runtime.mjs',
  );
  assert.equal(motionMod.classifySecondaryMotionSlot('/assets/avatars/wearables/outfits/robe/masculine.glb'), 'cloth');
  assert.equal(motionMod.classifySecondaryMotionSlot('/assets/avatars/wearables/outfits/void-cloak/feminine.glb'), 'cloth');
  assert.equal(motionMod.classifySecondaryMotionSlot('/assets/avatars/wearables/outfits/ranger-cloak/neutral.glb'), 'cloth');
  assert.equal(motionMod.classifySecondaryMotionSlot('/assets/avatars/traits/hair/long/feminine.glb'), 'hair');
  assert.equal(motionMod.classifySecondaryMotionSlot('/assets/avatars/wearables/outfits/armor/masculine.glb'), null);

  const motion = new motionMod.AvatarSecondaryMotionRuntime();
  const robeGroup = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ name: 'Outfit_robe_main' });
  const ledMat = new THREE.MeshStandardMaterial({ name: 'Void_Seam_HDR' });
  robeGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.2), robeMat));
  robeGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), ledMat));
  assert.equal(motion.registerSlot(robeGroup, '/assets/avatars/wearables/outfits/void-cloak/masculine.glb'), 'cloth');
  assert.equal(robeMat.userData.sagaTreeSecMotionUniforms != null, true, 'cloth material receives sway hook');
  assert.equal(ledMat.userData.sagaTreeSecMotionUniforms != null, true, 'HDR seam rides same sway curve (no gap)');

  motion.update(0.016, false, 0.35);
  motion.update(0.016, true, 0.8);
  const shaderObj = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>',
  };
  robeMat.onBeforeCompile(shaderObj, dummyRenderer);
  assert.equal(shaderObj.uniforms.uSecAmp.value, 0, 'reduced-motion zeroes sway amp');
  assert.equal(shaderObj.uniforms.uSecSwayX.value, 0, 'reduced-motion zeroes sway X');
  motion.unregisterSlot(robeGroup);
  assert.equal(robeMat.userData.sagaTreeSecMotionUniforms.uSecAmp.value, 0, 'unregister zeroes uniforms');
  motion.dispose();
  robeMat.dispose();
  ledMat.dispose();
  console.log('✓ AvatarSecondaryMotionRuntime classification, seam sync, unregister & reduced-motion zeroing');

  // 5. Binary GLB HDR emissive seams (#26) on void-cloak & all 5 cyberware props + manifest/sheen integrity
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'),
  );
  const summed = manifest.assets.reduce((acc, a) => acc + a.bytes, 0);
  assert.equal(summed, manifest.totalBytes, 'manifest totalBytes equals sum of asset bytes');
  const targets = manifest.assets.filter(
    (a) => a.id === 'void-cloak' || a.category === 'cyberware',
  );
  assert.equal(targets.length, 18, 'expected 18 void-cloak + cyberware GLBs');
  for (const asset of targets) {
    const buf = fs.readFileSync(path.join(root, 'public', asset.path.replace(/^\//, '')));
    assert.equal(buf.byteLength, asset.bytes, `${asset.path} matches manifest bytes`);
    assert.equal(buf.readUInt32LE(8), buf.byteLength, `${asset.path} GLB header length matches disk`);
    assert.ok(buf.byteLength <= 716800, `${asset.path} exceeds 700 KiB`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    for (const m of gltf.materials ?? []) {
      const cf = m.extensions?.KHR_materials_sheen?.sheenColorFactor;
      assert.ok(!cf || !(cf[0] === 1 && cf[1] === 1 && cf[2] === 1), `${asset.path} has white sheen`);
    }
    const maxEm = Math.max(
      0,
      ...(gltf.materials ?? []).map(
        (m) => m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 0,
      ),
    );
    assert.ok(maxEm >= 3.0, `${asset.path} HDR emissiveStrength=${maxEm} < 3.0`);
  }
  console.log('✓ 18/18 void-cloak & cyberware GLBs carry HDR KHR_materials_emissive_strength >= 3.0');

  // 6. Disabled makeup_lips layers must not tint or gloss lip materials (Codex P2 regression)
  const pbrMod = await bundleAndLoad(
    'src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts',
    'avatar-creator-shader-pbr-maps.mjs',
  );
  const lipNatural = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF' });
  const lipDisabled = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF' });
  const lipEnabled = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF' });
  const sampleLip = {
    id: 'lips-1',
    kind: 'makeup_lips',
    enabled: false,
    color: '#FF0066',
    opacity: 0.9,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotationDeg: 0,
  };
  pbrMod.applyLipPbrToMaterials([lipNatural], [229, 194, 163], [], null, true);
  pbrMod.applyLipPbrToMaterials([lipDisabled], [229, 194, 163], [sampleLip], null, true);
  pbrMod.applyLipPbrToMaterials([lipEnabled], [229, 194, 163], [{ ...sampleLip, enabled: true }], null, true);
  assert.equal(lipDisabled.color.getHexString(), lipNatural.color.getHexString(), 'disabled lip layer matches natural color');
  assert.equal(lipDisabled.roughness, lipNatural.roughness, 'disabled lip layer matches natural roughness');
  assert.equal(lipDisabled.clearcoat, lipNatural.clearcoat, 'disabled lip layer matches natural clearcoat');
  assert.notEqual(lipEnabled.color.getHexString(), lipNatural.color.getHexString(), 'enabled lip layer tints lips');
  const runtimeSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts'),
    'utf8',
  );
  assert.match(runtimeSrc, /filter\(\(l\)\s*=>\s*l\.enabled\s*&&\s*l\.kind\s*===\s*'makeup_lips'\)/, 'runtime filters enabled makeup_lips');
  lipNatural.dispose();
  lipDisabled.dispose();
  lipEnabled.dispose();
  console.log('✓ disabled makeup_lips layers excluded from lip PBR compositing');

  console.log('PASS: cc-04-character-effects-check.self-test (6/6)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
