/**
 * solavis-06-soft-toon-outline.self-test.mjs — Verification for SOLAVIS-06.
 * Verifies:
 *   1) Soft-Toon shading against real THREE.ShaderLib.physical anchors, NaN guards,
 *      daylight/tavern/cyberpunk_neon mood presets, skin/garment defaults, soft-toon <-> pbr
 *      toggle without texture loss, hook chaining, and idempotent restore/dispose
 *   2) Silhouette Outline controller: SkinnedMesh shares exact skeleton + bindMatrix + geometry,
 *      live morphTargetInfluences sync (incl. array replacement), real THREE.ShaderLib.basic
 *      vertex hook verification (morphtarget + skinning + FLIP_SIDED reversal + distance clamp),
 *      strict eye/cornea/lash/alpha/gizmo exclusion, lite disable (0 draw calls), and idempotent
 *      dispose leaving source geometry & skeleton untouched (incl. pbr.ts skip)
 *   3) hair-material.ts alignment: softToon mood/strength live updates, .clone() preservation,
 *      opaque clumps outlined vs alpha-hash hair cards excluded
 *   4) Exclusive boundaries, typed-strict (zero any/suppressions/non-null !) & <800 LOC
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'node_modules/.cache/solavis-06-self-test');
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
  SOLAVIS_SOFT_TOON_CACHE_KEY,
  SOLAVIS_SOFT_TOON_MOOD_PRESETS,
  SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS,
  SolavisSilhouetteOutlineController,
  applySolavisSoftToonShading,
  createSolavisHairMaterial,
  disposeSolavisHairMaterial,
  disposeSolavisObject3DGpuResources,
  disposeSolavisSoftToonShading,
  getSolavisHairMaterialHandle,
  getSolavisSoftToonHandle,
  isSolavisOutlineExcludedMesh,
  updateSolavisHairMaterial,
  updateSolavisSoftToonShading,
} = solavis;

const mockRenderer = { capabilities: { isWebGL2: true } };

// 1) Soft-Toon shading: real ShaderLib.physical anchors, mood presets, chaining, toggle & restore
{
  let texDisposes = 0;
  const makeTex = (name) => {
    const tex = new THREE.Texture();
    tex.name = name;
    tex.dispose = () => {
      texDisposes += 1;
    };
    return tex;
  };
  const map = makeTex('skin-albedo');
  const normalMap = makeTex('skin-normal');
  const aoMap = makeTex('skin-ao');
  const emissiveMap = makeTex('skin-emissive');

  let prevHookCalls = 0;
  const prevHook = (shader) => {
    prevHookCalls += 1;
    shader.fragmentShader += '\n// prev-hook';
  };
  const prevCacheKey = () => 'custom-prev-key';

  const skinMat = new THREE.MeshPhysicalMaterial({
    name: 'Body_Skin',
    map,
    normalMap,
    aoMap,
    emissiveMap,
    roughness: 0.48,
  });
  skinMat.onBeforeCompile = prevHook;
  skinMat.customProgramCacheKey = prevCacheKey;

  const eyeMat = new THREE.MeshStandardMaterial({ name: 'Eye_Cornea_Mat' });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'Lens', transparent: true, opacity: 0.4 });
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skinMat);
  bodyMesh.name = 'Body_Base';
  const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), eyeMat);
  eyeMesh.name = 'LeftEye';
  const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), glassMat);
  glassMesh.name = 'Visor';
  const rootGroup = new THREE.Group();
  rootGroup.add(bodyMesh, eyeMesh, glassMesh);

  const patched = applySolavisSoftToonShading(rootGroup, {
    mode: 'soft-toon',
    lightingMood: 'daylight',
    surfaceKind: 'skin',
  });
  assert.equal(patched.length, 1, 'eyes and transparent meshes must be excluded');
  assert.equal(patched[0], skinMat);
  assert.equal(getSolavisSoftToonHandle(eyeMat), null);
  assert.equal(getSolavisSoftToonHandle(glassMat), null);

  // Verify shader injection against real Three.js 0.186.1 ShaderLib.physical + hook chaining
  const realShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  skinMat.onBeforeCompile(realShader, mockRenderer);
  assert.equal(prevHookCalls, 1, 'existing onBeforeCompile hook must be chained');
  assert.ok(realShader.fragmentShader.includes('// prev-hook'));
  assert.ok(realShader.fragmentShader.includes('uSoftToonShadowTint'));
  assert.ok(realShader.fragmentShader.includes('pow(stNdotH, max(4.0, uSoftToonSpecPower))'));
  assert.ok(realShader.fragmentShader.includes('pow(max(1.0 - stNdotV, 0.0001)'));
  assert.ok(skinMat.customProgramCacheKey().includes('custom-prev-key'));
  assert.ok(skinMat.customProgramCacheKey().includes('solavis-soft-toon-v1'));

  // Mood switch updates warm shadow tint & rim color live
  updateSolavisSoftToonShading(rootGroup, { lightingMood: 'tavern' });
  assert.equal(
    getSolavisSoftToonHandle(skinMat)?.uniforms.uSoftToonRimColor.value.getHexString(),
    new THREE.Color(SOLAVIS_SOFT_TOON_MOOD_PRESETS.tavern.rimColor).getHexString(),
  );
  updateSolavisSoftToonShading(rootGroup, { lightingMood: 'cyberpunk_neon' });
  assert.equal(
    getSolavisSoftToonHandle(skinMat)?.uniforms.uSoftToonRimColor.value.getHexString(),
    new THREE.Color(SOLAVIS_SOFT_TOON_MOOD_PRESETS.cyberpunk_neon.rimColor).getHexString(),
  );

  // Toggle soft-toon <-> pbr preserves all maps with zero disposal
  updateSolavisSoftToonShading(skinMat, { mode: 'pbr' });
  assert.equal(getSolavisSoftToonHandle(skinMat)?.uniforms.uSoftToonWeight.value, 0);
  updateSolavisSoftToonShading(skinMat, { mode: 'soft-toon' });
  assert.equal(getSolavisSoftToonHandle(skinMat)?.uniforms.uSoftToonWeight.value, 1);
  assert.equal(skinMat.map, map);
  assert.equal(skinMat.normalMap, normalMap);
  assert.equal(skinMat.aoMap, aoMap);
  assert.equal(skinMat.emissiveMap, emissiveMap);
  assert.equal(texDisposes, 0);

  // Idempotent restore brings back original hooks
  assert.equal(disposeSolavisSoftToonShading(rootGroup), 1);
  assert.equal(disposeSolavisSoftToonShading(rootGroup), 0);
  assert.equal(skinMat.onBeforeCompile, prevHook);
  assert.equal(skinMat.customProgramCacheKey, prevCacheKey);
  assert.equal(getSolavisSoftToonHandle(skinMat), null);
  assert.equal(texDisposes, 0);

  // Verify ShaderLib.standard compatibility & garment/hair/metal presets + hair skip + .clone() + default cacheKey
  const defaultMat = new THREE.MeshStandardMaterial({ name: 'Tunic' });
  const defaultKeyBefore = defaultMat.customProgramCacheKey();
  const garmentMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), defaultMat);
  garmentMesh.name = 'Eyebrow_Guard_Tunic';
  const hairSkippedMat = createSolavisHairMaterial({ slot: 'hair', alphaMode: 'opaque', softToon: true });
  const hairSkippedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), hairSkippedMat);
  hairSkippedMesh.name = 'Hair_Main';
  const metalMat = new THREE.MeshStandardMaterial({ name: 'Buckle', metalness: 0.9, roughness: 0.2 });
  const metalMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), metalMat);
  metalMesh.name = 'Belt_Buckle';
  const extraGroup = new THREE.Group();
  extraGroup.add(garmentMesh, hairSkippedMesh, metalMesh);

  const garmentPatched = applySolavisSoftToonShading(garmentMesh, { surfaceKind: 'garment' });
  assert.equal(garmentPatched.length, 1);
  assert.equal(
    getSolavisSoftToonHandle(defaultMat)?.uniforms.uSoftToonSpecStrength.value,
    SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS.garment.specStrength,
  );
  assert.ok(
    defaultMat.customProgramCacheKey().includes(SOLAVIS_SOFT_TOON_CACHE_KEY),
    'default customProgramCacheKey must include soft-toon key to prevent WebGLPrograms collision',
  );
  assert.notEqual(defaultMat.customProgramCacheKey(), defaultKeyBefore);

  const stdShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  defaultMat.onBeforeCompile(stdShader, mockRenderer);
  assert.ok(stdShader.fragmentShader.includes('stLitGate'));
  assert.ok(stdShader.fragmentShader.includes('stNonMetal'));

  const clonedGarmentMat = defaultMat.clone();
  assert.ok(getSolavisSoftToonHandle(clonedGarmentMat), 'cloned soft-toon material must retain handle');
  updateSolavisSoftToonShading(clonedGarmentMat, { mode: 'pbr' });
  assert.equal(getSolavisSoftToonHandle(clonedGarmentMat)?.uniforms.uSoftToonWeight.value, 0);
  assert.equal(getSolavisSoftToonHandle(defaultMat)?.uniforms.uSoftToonWeight.value, 1);

  assert.equal(
    applySolavisSoftToonShading(hairSkippedMesh, { surfaceKind: 'hair' }).length,
    0,
    'applySolavisSoftToonShading must skip solavisHair materials',
  );
  assert.equal(applySolavisSoftToonShading(metalMesh, { surfaceKind: 'metal' }).length, 1);
  assert.equal(
    getSolavisSoftToonHandle(metalMat)?.uniforms.uSoftToonSpecPower.value,
    SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS.metal.specPower,
  );

  // Token-bounded exclusion checks for soft-toon (eyelid/eyebrow/eyewear/eyepads NOT excluded)
  const eyelidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ name: 'Eyelid_Mat' }));
  eyelidMesh.name = 'Upper_Eyelid';
  const globalRe = /secret/g;
  assert.equal(applySolavisSoftToonShading(eyelidMesh, { excludePattern: globalRe }).length, 1);
  assert.equal(applySolavisSoftToonShading(new THREE.Mesh(eyelidMesh.geometry, new THREE.MeshStandardMaterial({ name: 'secret_part' })), { excludePattern: globalRe }).length, 0);

  disposeSolavisSoftToonShading(defaultMat);
  disposeSolavisSoftToonShading(clonedGarmentMat);
  disposeSolavisSoftToonShading(metalMat);
  disposeSolavisSoftToonShading(eyelidMesh.material);
  disposeSolavisHairMaterial(hairSkippedMat);
  garmentMesh.geometry.dispose();
  hairSkippedMesh.geometry.dispose();
  metalMesh.geometry.dispose();
  eyelidMesh.geometry.dispose();
  defaultMat.dispose();
  clonedGarmentMat.dispose();
  metalMat.dispose();
  eyelidMesh.material.dispose();

  bodyMesh.geometry.dispose();
  eyeMesh.geometry.dispose();
  glassMesh.geometry.dispose();
  skinMat.dispose();
  eyeMat.dispose();
  glassMat.dispose();
  console.log('✓ 1) Soft-Toon shading (ShaderLib.physical/standard, presets, clone, cacheKey, hair skip & restore)');
}

// 2) Silhouette Outline: SkinnedMesh + MorphTargets + Exclusions + Lite + Safe Dispose
{
  let geoDisposes = 0;
  let skelDisposes = 0;

  const geo = new THREE.BoxGeometry(0.5, 1.8, 0.3);
  geo.morphAttributes.position = [geo.attributes.position.clone()];
  const origGeoDispose = geo.dispose.bind(geo);
  geo.dispose = () => {
    geoDisposes += 1;
    origGeoDispose();
  };

  const bone0 = new THREE.Bone();
  const bone1 = new THREE.Bone();
  bone0.add(bone1);
  const skeleton = new THREE.Skeleton([bone0, bone1]);
  const origSkelDispose = skeleton.dispose.bind(skeleton);
  skeleton.dispose = () => {
    skelDisposes += 1;
    origSkelDispose();
  };

  const bodyMat = new THREE.MeshStandardMaterial({ name: 'Body_Base_Mat' });
  const skinnedBody = new THREE.SkinnedMesh(geo, bodyMat);
  skinnedBody.name = 'Body_Base';
  skinnedBody.bind(skeleton);
  skinnedBody.morphTargetDictionary = { smile: 0 };
  skinnedBody.morphTargetInfluences = [0.65];

  const eyeMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'Iris_Left' }));
  eyeMesh.name = 'Eye_Left';
  const lashMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'Eyelash_Mat' }));
  lashMesh.name = 'Lashes';
  const cutoutMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));
  cutoutMesh.name = 'Card_Leaves';
  const alphaMapMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ alphaMap: new THREE.Texture() }));
  alphaMapMesh.name = 'Veil';
  const gizmoMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'Debug_Gizmo' }));
  gizmoMesh.name = 'Gizmo_Arrow';

  const avatarRoot = new THREE.Group();
  avatarRoot.add(skinnedBody, eyeMesh, lashMesh, cutoutMesh, alphaMapMesh, gizmoMesh, bone0);

  assert.equal(isSolavisOutlineExcludedMesh(skinnedBody), false);
  assert.equal(isSolavisOutlineExcludedMesh(eyeMesh), true);
  assert.equal(isSolavisOutlineExcludedMesh(lashMesh), true);
  assert.equal(isSolavisOutlineExcludedMesh(cutoutMesh), true);
  assert.equal(isSolavisOutlineExcludedMesh(alphaMapMesh), true);
  assert.equal(isSolavisOutlineExcludedMesh(gizmoMesh), true);

  const outline = new SolavisSilhouetteOutlineController({
    widthFactor: 0.0015,
    color: '#241A18',
    qualityTier: 'high',
  });
  const added = outline.attach(avatarRoot);
  assert.equal(added, 1, 'only opaque non-excluded Body_Base should receive an outline');

  const outlineChild = skinnedBody.children[0];
  assert.ok(outlineChild instanceof THREE.SkinnedMesh, 'SkinnedMesh source must create SkinnedMesh outline');
  assert.equal(outlineChild.geometry, skinnedBody.geometry);
  assert.equal(outlineChild.skeleton, skinnedBody.skeleton);
  assert.equal(outlineChild.morphTargetInfluences, skinnedBody.morphTargetInfluences);
  assert.equal(outlineChild.material.side, THREE.BackSide);
  assert.equal(outlineChild.material.color.getHexString(), '241a18');

  // Verify real Three.js 0.186.1 MeshBasicMaterial vertex shader injection
  const basicShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.basic.vertexShader,
    fragmentShader: THREE.ShaderLib.basic.fragmentShader,
  };
  outline.getOutlineMaterial().onBeforeCompile(basicShader, mockRenderer);
  assert.ok(basicShader.vertexShader.includes('#if 1'), 'normals must be unconditional for morph+skin');
  assert.ok(basicShader.vertexShader.includes('#include <morphtarget_vertex>'));
  assert.ok(basicShader.vertexShader.includes('#include <skinning_vertex>'));
  assert.ok(basicShader.vertexShader.includes('uOutlineWidthFactor'));
  assert.ok(basicShader.vertexShader.includes('outViewNormal = -outViewNormal'));

  // Morph array replacement syncs via update()
  const nextMorphs = [0.25];
  skinnedBody.morphTargetInfluences = nextMorphs;
  outline.update();
  assert.equal(outlineChild.morphTargetInfluences, nextMorphs);

  // Quality tier lite -> 0 active draw calls; balanced -> 1
  outline.setQualityTier('lite');
  assert.equal(outline.getStats().activeDrawCalls, 0);
  assert.equal(outlineChild.visible, false);
  outline.setQualityTier('balanced');
  assert.equal(outline.getStats().activeDrawCalls, 1);
  assert.equal(outlineChild.visible, true);

  // Manual disable -> 0 active draw calls
  outline.setEnabled(false);
  assert.equal(outline.getStats().activeDrawCalls, 0);
  outline.setEnabled(true);
  assert.equal(outline.getStats().activeDrawCalls, 1);

  // Idempotent dispose removes hull and leaves source geometry & skeleton intact
  outline.dispose();
  outline.dispose();
  assert.equal(skinnedBody.children.length, 0);
  assert.equal(geoDisposes, 0, 'outline dispose must never dispose source geometry');
  assert.equal(skelDisposes, 0, 'outline dispose must never dispose source skeleton');

  // Verify pbr.ts skips solavisOutline borrowed geometry/skeleton
  const outline2 = new SolavisSilhouetteOutlineController();
  outline2.attach(avatarRoot);
  const hullOnly = new THREE.Group();
  const borrowedHull = skinnedBody.children[0];
  skinnedBody.remove(borrowedHull);
  hullOnly.add(borrowedHull);
  disposeSolavisObject3DGpuResources(hullOnly);
  assert.equal(geoDisposes, 0, 'pbr.ts must skip solavisOutline borrowed geometry');
  assert.equal(skelDisposes, 0, 'pbr.ts must skip solavisOutline borrowed skeleton');
  outline2.dispose();

  // Token-bounded exclusion checks (keep eyebrow/earring/spring/slash/shadow_cloak/floor_length_cloak)
  const keepNames = ['eyebrow', 'earring', 'spring', 'slash', 'shadow_cloak', 'floor_length_cloak'];
  for (const name of keepNames) {
    const keepMesh = new THREE.Mesh(geo, bodyMat);
    keepMesh.name = name;
    assert.equal(isSolavisOutlineExcludedMesh(keepMesh), false, `${name} must NOT be excluded`);
  }
  const skipNames = ['floor', 'ring', 'shadow', 'vfx', 'eye', 'cornea', 'lash'];
  for (const name of skipNames) {
    const skipMesh = new THREE.Mesh(geo, bodyMat);
    skipMesh.name = name;
    assert.equal(isSolavisOutlineExcludedMesh(skipMesh), true, `${name} MUST be excluded`);
  }
  // Global /g regex safety
  const gExclude = /customskip/g;
  const gMesh = new THREE.Mesh(geo, bodyMat);
  gMesh.name = 'customskip_mesh';
  assert.equal(isSolavisOutlineExcludedMesh(gMesh, gExclude), true);
  assert.equal(isSolavisOutlineExcludedMesh(gMesh, gExclude), true);
  // InstancedMesh, BatchedMesh, and missing normal attribute excluded
  const instanced = new THREE.InstancedMesh(geo, bodyMat, 2);
  instanced.name = 'Props';
  const batched = new THREE.BatchedMesh(4, 100, 100, bodyMat);
  batched.name = 'BatchedProps';
  const noNormalGeo = new THREE.BufferGeometry();
  noNormalGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const noNormalMesh = new THREE.Mesh(noNormalGeo, bodyMat);
  noNormalMesh.name = 'NoNormal';
  assert.equal(isSolavisOutlineExcludedMesh(instanced), true);
  assert.equal(isSolavisOutlineExcludedMesh(batched), true);
  assert.equal(isSolavisOutlineExcludedMesh(noNormalMesh), true);
  batched.dispose();
  noNormalGeo.dispose();

  // minWorldWidth > maxWorldWidth clamped cleanly & detach(root) leaves source untouched
  const outline3 = new SolavisSilhouetteOutlineController({
    minWorldWidth: 0.01,
    maxWorldWidth: 0.002,
  });
  assert.equal(outline3.attach(avatarRoot), 1);
  assert.equal(outline3.detach(avatarRoot), 1);
  assert.equal(skinnedBody.children.length, 0);
  assert.equal(outline3.getStats().attachedCount, 0);
  assert.equal(geoDisposes, 0);
  assert.equal(skelDisposes, 0);
  outline3.dispose();

  // Clean up test fixtures
  alphaMapMesh.material.alphaMap.dispose();
  bodyMat.dispose();
  eyeMesh.material.dispose();
  lashMesh.material.dispose();
  cutoutMesh.material.dispose();
  alphaMapMesh.material.dispose();
  gizmoMesh.material.dispose();
  origGeoDispose();
  origSkelDispose();
  console.log('✓ 2) Silhouette Outline (SkinnedMesh+Morphs, exclusions, Instanced/Batched, detach, lite=0, safe dispose)');
}

// 3) Hair material alignment: softToon mood sync, .clone(), opaque vs alpha-hash outline rules
{
  const opaqueHair = createSolavisHairMaterial({
    slot: 'hair',
    alphaMode: 'opaque',
    softToon: { lightingMood: 'daylight', strength: 0.9 },
  });
  const cardHair = createSolavisHairMaterial({
    slot: 'hair',
    alphaMode: 'alpha-hash',
    softToon: true,
  });

  const geo = new THREE.BoxGeometry(0.2, 0.4, 0.2);
  const opaqueMesh = new THREE.Mesh(geo, opaqueHair);
  opaqueMesh.name = 'Hair_Clumps';
  const cardMesh = new THREE.Mesh(geo, cardHair);
  cardMesh.name = 'Hair_Cards';

  assert.equal(isSolavisOutlineExcludedMesh(opaqueMesh), false, 'opaque 3D hair clumps receive outline');
  assert.equal(isSolavisOutlineExcludedMesh(cardMesh), true, 'alpha-hash hair cards must be excluded');

  // Shader injection includes soft-toon uniforms
  const hairShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  opaqueHair.onBeforeCompile(hairShader, mockRenderer);
  assert.ok(hairShader.fragmentShader.includes('uHairSoftToonStrength'));
  assert.ok(hairShader.fragmentShader.includes('uHairShadowTint'));
  assert.ok(hairShader.fragmentShader.includes('uHairRimColor'));

  // Live mood update + clone preservation
  updateSolavisHairMaterial(opaqueHair, { softToon: { lightingMood: 'cyberpunk_neon' } });
  const clonedHair = opaqueHair.clone();
  assert.equal(
    getSolavisHairMaterialHandle(clonedHair)?.uniforms.uHairRimColor.value.getHexString(),
    new THREE.Color(SOLAVIS_SOFT_TOON_MOOD_PRESETS.cyberpunk_neon.rimColor).getHexString(),
  );
  assert.equal(getSolavisHairMaterialHandle(clonedHair)?.uniforms.uHairSoftToonStrength.value, 0.9);

  // Switching opaque -> alpha-hash automatically marks outlineExcluded & hides live hull on update()
  const hairOutline = new SolavisSilhouetteOutlineController({ qualityTier: 'high' });
  const hairGroup = new THREE.Group();
  hairGroup.add(opaqueMesh);
  assert.equal(hairOutline.attach(hairGroup), 1);
  assert.equal(hairOutline.getStats().activeDrawCalls, 1);
  updateSolavisHairMaterial(opaqueHair, { alphaMode: 'alpha-hash' });
  assert.equal(isSolavisOutlineExcludedMesh(opaqueMesh), true);
  hairOutline.update();
  assert.equal(hairOutline.getStats().activeDrawCalls, 0, 'outline.update() must hide hull after opaque -> alpha-hash');
  hairOutline.dispose();

  // NaN softToon.strength preserves existing value
  updateSolavisHairMaterial(clonedHair, { softToon: { strength: Number.NaN } });
  assert.equal(getSolavisHairMaterialHandle(clonedHair)?.uniforms.uHairSoftToonStrength.value, 0.9);

  disposeSolavisHairMaterial(opaqueHair);
  assert.equal(getSolavisHairMaterialHandle(opaqueHair), null, 'handle must be null after dispose');
  disposeSolavisHairMaterial(cardHair);
  disposeSolavisHairMaterial(clonedHair);
  geo.dispose();
  console.log('✓ 3) Hair material soft-toon alignment, clone preservation, NaN guard & outline rules');
}

// 4) Solavis boundaries, typed-strict (zero any / suppressions / non-null !) & <800 LOC
{
  const touched = ['soft-toon.ts', 'outline.ts', 'hair-material.ts', 'pbr.ts', 'index.ts'];
  const solavisDir = path.join(root, 'src/infrastructure/solavis-engine');
  for (const file of fs.readdirSync(solavisDir).filter((f) => f.endsWith('.ts'))) {
    const content = fs.readFileSync(path.join(solavisDir, file), 'utf8');
    const lines = content.trimEnd().split('\n').length;
    assert.ok(lines < 800, `${file} exceeds 800 LOC cap (${lines})`);
    assert.ok(!/from\s+['"]react/.test(content), `${file} must not import react`);
    assert.ok(!/from\s+['"][^'"]*\/app\//.test(content), `${file} must not import src/app`);
    assert.ok(!/from\s+['"][^'"]*server\//.test(content), `${file} must not import server`);
    assert.ok(
      !/:\s*any\b|\bas\s+any\b|\bArray<any>|Record<[^,]+,\s*any>|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(
        content,
      ),
      `${file} has loose typing escape hatch`,
    );
    if (touched.includes(file)) {
      // Strip comments/strings loosely? Check identifiers followed by `!` not part of `!=` or `!==`.
      assert.ok(!/[A-Za-z0-9_)\]]!(?!=)/.test(content), `${file} must not use non-null assertions`);
    }
  }
  console.log('✓ 4) Boundaries, typed-strict & <800 LOC enforced across all Solavis modules');
}

console.log('solavis-06-soft-toon-outline.self-test: PASS (4/4 groups)');
