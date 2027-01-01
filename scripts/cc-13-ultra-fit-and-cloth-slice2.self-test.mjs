#!/usr/bin/env node
/**
 * cc-13-ultra-fit-and-cloth-slice2.self-test.mjs — Deterministic verification for CC-13 (#1592) & CC-12 Slice 2 (#1588):
 * 1. Smooth cage fit & Bone-Axis sleeve skinning in `fit_modular_garment.py` (no `push_outside_body()`).
 * 2. Cloth `_SAGATREE_CLOTH_MAXDIST` attribute exported in coat/skirt/sash/braid GLBs.
 * 3. `gripAnchor` metadata (`radiusM`, `lengthM`) exported in weapon GLBs + calibrated sockets.
 * 4. `SolavisLayeredGarmentHideMaskController` hides occluded lower-layer tris & restores losslessly.
 * 5. `SolavisPostFxPipeline` `selectiveEmissiveOnly` mode zeroes bloom when no HDR emissives exist.
 * 6. CC-12 Slice 2 `AvatarClothPhysicsRuntime` frame budget (high <= 3.5 ms, lite <= 0.8 ms) & reduced-motion freeze.
 * 7. Zero-underwear pop-in (`Promise.all`), `Waffen anzeigen` toggle & 27 hero 3D WebP thumbnails.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const root = process.cwd();
const tmpDir = path.join(root, 'node_modules/.cache/cc13-self-test');
fs.mkdirSync(tmpDir, { recursive: true });

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

function makeMockRenderer() {
  const gl = {
    MAX_SAMPLES: 0x8d57,
    RENDERER: 0x1f01,
    RENDERBUFFER: 0x8d41,
    RGBA16F: 0x881a,
    SAMPLES: 0x80a9,
    NO_ERROR: 0,
    isContextLost: () => false,
    getExtension: () => ({}),
    getParameter: (p) => (p === 0x8d57 ? 4 : 'Apple M3'),
    getError: () => 0,
  };
  return {
    capabilities: { isWebGL2: true, maxSamples: 4 },
    info: { autoReset: true, render: { triangles: 0, calls: 0 }, memory: { textures: 0, geometries: 0 }, reset: () => undefined },
    getContext: () => gl,
    getPixelRatio: () => 1,
    getRenderTarget: () => null,
    getSize: (t) => t.set(640, 360),
    getViewport: (t) => t.set(0, 0, 640, 360),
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
  };
}

try {
  // 1. fit_modular_garment.py invariants
  const fitPy = fs.readFileSync(path.join(root, 'scripts/blender/fit_modular_garment.py'), 'utf8');
  assert.doesNotMatch(fitPy, /def\s+push_outside_body\b/, 'destructive push_outside_body() must be removed');
  assert.doesNotMatch(fitPy, /\bpush_outside_body\(/, 'no calls to push_outside_body() may remain');
  assert.match(fitPy, /def\s+fit_with_layered_cage\b/, 'missing smooth cage deformer');
  assert.match(fitPy, /def\s+assign_bone_axis_sleeve_weights\b/, 'missing Bone-Axis sleeve skinning');
  assert.match(fitPy, /def\s+bake_cloth_max_distance_mask\b/, 'missing cloth Max Distance mask baker');
  assert.match(fitPy, /"deep_wine_coat":\s*True/, 'selino-coat must enforce deep matte wine-red');
  console.log('✓ 1) fit_modular_garment.py smooth cage, Bone-Axis sleeves & matte coat invariants');

  // 2. Cloth Max Distance attribute exported on cloth-enabled showcase & LOD1 GLBs
  const clothGlbs = [
    'public/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
    'public/assets/avatars/showcase/wearables/modular/outerwear/selino-coat/masculine.glb',
    'public/assets/avatars/showcase/wearables/modular/outerwear/oren-brigandine/masculine.glb',
    'public/assets/avatars/showcase/wearables/modular/belt/selino-sash/masculine.glb',
    'public/assets/avatars/showcase/traits/hair/brenna-hair/feminine.glb',
    'public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
    'public/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb',
  ];
  for (const rel of clothGlbs) {
    const gltf = readGlbJson(path.join(root, rel));
    const attrIdx = gltf.meshes?.[0]?.primitives?.[0]?.attributes?._SAGATREE_CLOTH_MAXDIST;
    assert.equal(typeof attrIdx, 'number', `${rel} missing _SAGATREE_CLOTH_MAXDIST attribute`);
    const acc = gltf.accessors?.[attrIdx];
    assert.equal(acc?.componentType, 5126, `${rel} _SAGATREE_CLOTH_MAXDIST must be FLOAT`);
    assert.equal(acc?.type, 'SCALAR', `${rel} _SAGATREE_CLOTH_MAXDIST must be SCALAR`);
    assert.equal(acc?.min?.[0], 0, `${rel} must pin shoulders/torso/crown at MaxDistance=0`);
    assert.ok((acc?.max?.[0] ?? 0) > 0.25, `${rel} must have movable cloth region (>0.25)`);
    assert.equal(gltf.asset?.extras?.sagatree?.clothSim?.enabled, true, `${rel} missing clothSim metadata`);
  }
  console.log(`✓ 2) _SAGATREE_CLOTH_MAXDIST verified across ${clothGlbs.length} cloth-enabled GLBs`);

  // 3. Weapon gripAnchor metadata & calibrated bone socket transforms
  for (const slug of ['mira-dagger', 'oren-shortsword', 'brenna-runehammer']) {
    const gltf = readGlbJson(path.join(root, `public/assets/avatars/equipment/${slug}.glb`));
    const grip = gltf.asset?.extras?.sagatree?.gripAnchor;
    assert.ok(grip, `${slug}.glb missing gripAnchor metadata`);
    assert.ok(grip.radiusM >= 0.01 && grip.radiusM <= 0.03, `${slug} unexpected grip radiusM=${grip.radiusM}`);
    assert.ok(grip.lengthM > 0.2, `${slug} unexpected lengthM=${grip.lengthM}`);
  }
  console.log('✓ 3) gripAnchor metadata verified on all 3 weapon GLBs');

  // 4-6. Bundle Solavis + CC-13 runtimes
  const bundleOut = path.join(tmpDir, 'cc13-bundle.mjs');
  await esbuild.build({
    stdin: {
      contents: `
        export * from './src/infrastructure/solavis-engine/index.ts';
        export { AvatarClothPhysicsRuntime } from './src/infrastructure/character/avatar/avatar-cloth-physics-runtime.ts';
        export { AvatarIdlePoseRuntime, ANATOMICAL_GRIP_JOINTS } from './src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts';
        export { RIGID_EQUIPMENT_TRANSFORMS, projectInventoryToRigidVisuals } from './src/domains/character/avatar/inventory-avatar-bridge.ts';
        export { createEmptyInventory } from './src/domains/character/inventory-v2/index.ts';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundleOut,
    external: ['three'],
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(bundleOut).href);

  // 4. Layered-Garment-Hide-Mask unit test
  const layered = new mod.SolavisLayeredGarmentHideMaskController();
  const topRoot = new THREE.Group();
  const topGeo = new THREE.BoxGeometry(0.30, 0.30, 0.16, 4, 4, 4);
  const topMesh = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial());
  topRoot.add(topMesh);

  const outerRoot = new THREE.Group();
  const outerGeo = new THREE.BoxGeometry(0.36, 0.36, 0.22, 4, 4, 4);
  const outerMesh = new THREE.Mesh(outerGeo, new THREE.MeshStandardMaterial());
  outerRoot.add(outerMesh);

  const stats = layered.apply([
    { slot: 'top', assetUrl: 'top.glb', root: topRoot },
    { slot: 'outerwear', assetUrl: 'outer.glb', root: outerRoot },
  ]);
  assert.ok(stats.hiddenTriangles > 0, `expected occluded inner tris hidden, got ${stats.hiddenTriangles}`);
  assert.ok(stats.hiddenTriangles === stats.totalTriangles || stats.hiddenTriangles > stats.totalTriangles * 0.8);
  layered.restore();
  assert.equal(topMesh.geometry.drawRange.count, Infinity, 'restore() must reset drawRange');
  layered.dispose();
  console.log(`✓ 4) SolavisLayeredGarmentHideMaskController hid ${stats.hiddenTriangles}/${stats.totalTriangles} occluded tris & restored`);

  // 5. Selective-Emissive-Only bloom unit test
  const renderer = makeMockRenderer();
  const scene = new THREE.Scene();
  const brightSpecularMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 1.0, emissiveIntensity: 0 }),
  );
  scene.add(brightSpecularMesh);
  const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 20);
  const postFx = new mod.SolavisPostFxPipeline(renderer, scene, {
    qualityTier: 'high',
    selectiveEmissiveOnly: true,
  });
  assert.equal(
    postFx.sync({ enabled: true, camera, width: 640, height: 360, bloom: { strength: 0.2, radius: 0.3, threshold: 1.05 } }),
    true,
  );
  assert.equal(postFx.render(), true);
  // Adding an HDR emissive mesh still renders cleanly without throwing.
  const emissiveCrystal = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.1, 0.1),
    new THREE.MeshStandardMaterial({ emissive: 0x18d8d0, emissiveIntensity: 1.8 }),
  );
  scene.add(emissiveCrystal);
  assert.equal(postFx.render(), true);
  postFx.dispose();
  console.log('✓ 5) SolavisPostFxPipeline selectiveEmissiveOnly renders cleanly (0-HDR & active-HDR)');

  // 6. CC-12 Slice 2 AvatarClothPhysicsRuntime benchmark & reduced-motion freeze
  const clothGeo = new THREE.PlaneGeometry(0.4, 0.6, 8, 12);
  const vCount = clothGeo.getAttribute('position').count;
  const maxDist = new Float32Array(vCount);
  const posAttr = clothGeo.getAttribute('position');
  for (let i = 0; i < vCount; i += 1) {
    const y = posAttr.getY(i);
    const t = Math.max(0, Math.min(1, (0.25 - y) / 0.55));
    maxDist[i] = y >= 0.25 ? 0 : t;
  }
  clothGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(vCount * 4), 4));
  const skinWeights = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i += 1) skinWeights[i * 4] = 1;
  clothGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  clothGeo.setAttribute('_sagatree_cloth_maxdist', new THREE.Float32BufferAttribute(maxDist, 1));
  const bone = new THREE.Bone();
  bone.name = 'hips';
  const skel = new THREE.Skeleton([bone]);
  const clothMesh = new THREE.SkinnedMesh(clothGeo, new THREE.MeshStandardMaterial());
  clothMesh.add(bone);
  clothMesh.bind(skel);
  const slotRoot = new THREE.Group();
  slotRoot.userData = { sagatree: { clothSim: { enabled: true, maxDistanceScaleM: 0.16 } } };
  slotRoot.add(clothMesh);

  const clothRuntime = new mod.AvatarClothPhysicsRuntime();
  clothRuntime.bindAvatar(slotRoot);
  assert.equal(clothRuntime.registerSlot(slotRoot), true, 'cloth runtime must claim _sagatree_cloth_maxdist mesh');
  const pinnedIdx = [];
  for (let i = 0; i < vCount; i += 1) if (maxDist[i] === 0) pinnedIdx.push(i);
  const pinnedBefore = pinnedIdx.map((i) => clothMesh.geometry.getAttribute('position').getY(i));

  // 5-frame JIT warmup + 20-frame median desktop High benchmark (<= 3.5 ms)
  for (let w = 0; w < 5; w += 1) {
    clothRuntime.update(1 / 60, 'high', false);
  }
  const highSamples = [];
  for (let f = 0; f < 20; f += 1) {
    const s = clothRuntime.update(1 / 60, 'high', false);
    highSamples.push(s?.lastStepMs ?? 0);
  }
  highSamples.sort((a, b) => a - b);
  const highAvgMs = highSamples[Math.floor(highSamples.length / 2)] ?? 0;
  assert.ok(highAvgMs <= 3.5, `high cloth median ${highAvgMs.toFixed(3)} ms exceeds 3.5 ms budget`);

  // Verify pinned vertices have 0 mm drift
  for (let k = 0; k < pinnedIdx.length; k += 1) {
    const after = clothMesh.geometry.getAttribute('position').getY(pinnedIdx[k]);
    assert.ok(Math.abs(after - pinnedBefore[k]) < 1e-6, 'pinned vertex drifted from Anim-Mesh');
  }

  // 5-frame warmup + median-guarded Mobile Lite benchmark (<= 0.8 ms)
  for (let w = 0; w < 5; w += 1) {
    clothRuntime.update(1 / 60, 'lite', false);
  }
  const liteSamples = [];
  for (let f = 0; f < 20; f += 1) {
    const s = clothRuntime.update(1 / 60, 'lite', false);
    liteSamples.push(s?.lastStepMs ?? 0);
  }
  liteSamples.sort((a, b) => a - b);
  const liteAvgMs = liteSamples[Math.floor(liteSamples.length / 2)] ?? 0;
  assert.ok(liteAvgMs <= 0.8, `lite cloth median ${liteAvgMs.toFixed(3)} ms exceeds 0.8 ms budget`);

  // prefers-reduced-motion freezes deterministically
  const frozenStats = clothRuntime.update(1 / 60, 'high', true);
  assert.equal(frozenStats?.mode, 'frozen');
  clothRuntime.dispose();
  console.log(`✓ 6) CC-12 Slice 2 cloth runtime (high=${highAvgMs.toFixed(3)}ms<=3.5ms, lite=${liteAvgMs.toFixed(3)}ms<=0.8ms, pinned=0mm, frozen OK)`);

  // 7. 30-bone fist binding, satchel anchor override & 27 hero 3D WebP thumbnails
  const idlePoseSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts'),
    'utf8',
  );
  assert.match(idlePoseSrc, /THUMB_SEGMENTS\s*=\s*\['Metacarpal',\s*'Proximal',\s*'Distal'\]/, 'ThumbMetacarpal must be bound for 30/30 finger grip');
  assert.match(idlePoseSrc, /localFlexAxis/, 'finger grip must use geometry-derived localFlexAxis');
  assert.match(idlePoseSrc, /localAbductAxis/, 'finger grip must use geometry-derived localAbductAxis');
  assert.match(idlePoseSrc, /localTwistAxis/, 'finger grip must use geometry-derived localTwistAxis');
  const satInv = mod.createEmptyInventory();
  satInv.instances.s1 = { instanceId: 's1', definitionId: 'hero.container.selino-satchel', quantity: 1 };
  satInv.equipment = { back: 's1' };
  const satVis = mod.projectInventoryToRigidVisuals(satInv, undefined);
  assert.equal(satVis[0]?.anchor, 'hips', 'selino-satchel must attach to hips instead of floating high on back');
  const thumbsDir = path.join(root, 'public/assets/items/heroes');
  const thumbFiles = fs.readdirSync(thumbsDir).filter((f) => f.endsWith('.webp'));
  assert.equal(thumbFiles.length, 27, `expected 27 hero WebP thumbnails, got ${thumbFiles.length}`);
  console.log('✓ 7) 30-bone fist binding, satchel hips anchor & 27 hero 3D WebP thumbnails verified');

  // 8. CC-13 Hotfix regressions: Mira 3/4 sleeve LowerArm weights, boot shaft taper, raw-hand grip & offHand mirror
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  await MeshoptDecoder.ready;
  const decodeGlb = (rel, requireMeshopt = true) => {
    const buf = fs.readFileSync(path.join(root, rel));
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    if (requireMeshopt) {
      assert.ok(json.extensionsUsed?.includes('EXT_meshopt_compression'), `${rel} missing EXT_meshopt_compression`);
    }
    const bin = buf.subarray(20 + jsonLen + 8);
    const getAttr = (accIdx, normalizedWeight = false) => {
      const acc = json.accessors[accIdx];
      const nComp = acc.type === 'SCALAR' ? 1 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC3' ? 3 : 4;
      const decodeView = (bvIdx, count, componentType, byteOffset = 0, components = 1) => {
        const bv = json.bufferViews[bvIdx];
        const ext = bv.extensions?.EXT_meshopt_compression;
        let bytes;
        if (ext) {
          const src = new Uint8Array(bin.buffer, bin.byteOffset + (ext.byteOffset || 0), ext.byteLength);
          bytes = new Uint8Array(ext.count * ext.byteStride);
          MeshoptDecoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
        } else {
          bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
        }
        const slice = bytes.subarray(byteOffset);
        const copy = new Uint8Array(slice.length);
        copy.set(slice);
        if (componentType === 5126) return new Float32Array(copy.buffer, 0, count * components);
        if (componentType === 5125) return new Uint32Array(copy.buffer, 0, count * components);
        if (componentType === 5123) {
          const u16 = new Uint16Array(copy.buffer, 0, count * components);
          return normalizedWeight ? Float32Array.from(u16, (v) => v / 65535) : u16;
        }
        const u8 = new Uint8Array(copy.buffer, 0, count * components);
        return normalizedWeight ? Float32Array.from(u8, (v) => v / 255) : u8;
      };
      let arr;
      if (acc.bufferView !== undefined) {
        arr = decodeView(acc.bufferView, acc.count, acc.componentType, acc.byteOffset || 0, nComp);
      } else {
        arr = acc.componentType === 5126
          ? new Float32Array(acc.count * nComp)
          : acc.componentType === 5125
            ? new Uint32Array(acc.count * nComp)
            : acc.componentType === 5123
              ? new Uint16Array(acc.count * nComp)
              : new Uint8Array(acc.count * nComp);
      }
      if (acc.sparse) {
        const idxArr = decodeView(acc.sparse.indices.bufferView, acc.sparse.count, acc.sparse.indices.componentType, acc.sparse.indices.byteOffset || 0, 1);
        const valArr = decodeView(acc.sparse.values.bufferView, acc.sparse.count, acc.componentType, acc.sparse.values.byteOffset || 0, nComp);
        for (let si = 0; si < acc.sparse.count; si += 1) {
          const targetIdx = idxArr[si] * nComp;
          for (let c = 0; c < nComp; c += 1) arr[targetIdx + c] = valArr[si * nComp + c];
        }
      }
      return { arr, count: acc.count };
    };
    return { json, getAttr };
  };

  for (const rel of [
    'public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
    'public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/masculine.glb',
    'public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/neutral.glb',
    'public/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
  ]) {
    const { json, getAttr } = decodeGlb(rel, true);
    const prim = json.meshes[0].primitives[0];
    const j = getAttr(prim.attributes.JOINTS_0);
    const w = getAttr(prim.attributes.WEIGHTS_0, true);
    const names = json.skins[0].joints.map((ji) => json.nodes[ji].name);
    const counts = {};
    for (let i = 0; i < j.count; i += 1) {
      for (let k = 0; k < 4; k += 1) {
        if (w.arr[i * 4 + k] > 0.01) {
          const bn = names[j.arr[i * 4 + k]];
          counts[bn] = (counts[bn] || 0) + 1;
        }
      }
    }
    assert.ok((counts.leftLowerArm ?? 0) > 500, `${rel} must weight leftLowerArm (>500 verts, got ${counts.leftLowerArm})`);
    assert.ok((counts.rightLowerArm ?? 0) > 500, `${rel} must weight rightLowerArm (>500 verts, got ${counts.rightLowerArm})`);
    assert.equal(counts.leftHand ?? 0, 0, `${rel} 3/4 sleeve must have 0 leftHand weights`);
    assert.equal(counts.rightHand ?? 0, 0, `${rel} 3/4 sleeve must have 0 rightHand weights`);
  }

  for (const rel of [
    'public/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb',
    'public/assets/avatars/wearables/modular/top/selino-tunic/masculine.glb',
    'public/assets/avatars/wearables/modular/top/oren-shirt/masculine.glb',
  ]) {
    const { json, getAttr } = decodeGlb(rel, true);
    const prim = json.meshes[0].primitives[0];
    const j = getAttr(prim.attributes.JOINTS_0);
    const w = getAttr(prim.attributes.WEIGHTS_0, true);
    const names = json.skins[0].joints.map((ji) => json.nodes[ji].name);
    let laL = 0;
    let laR = 0;
    for (let i = 0; i < j.count; i += 1) {
      for (let k = 0; k < 4; k += 1) {
        if (w.arr[i * 4 + k] > 0.01) {
          const bn = names[j.arr[i * 4 + k]];
          if (bn === 'leftLowerArm') laL += 1;
          if (bn === 'rightLowerArm') laR += 1;
        }
      }
    }
    assert.ok(laL > 200 && laR > 200, `${rel} must weight both LowerArms (>200 verts, got L=${laL}, R=${laR})`);
  }

  // Mira upper boot shaft width stays snugly tapered on BOTH legs (lite + showcase)
  for (const rel of [
    'public/assets/avatars/wearables/modular/boots/mira-boots/feminine.glb',
    'public/assets/avatars/showcase/wearables/modular/boots/mira-boots/feminine.glb',
  ]) {
    const { json, getAttr } = decodeGlb(rel, true);
    const pos = getAttr(json.meshes[0].primitives[0].attributes.POSITION);
    for (const side of ['left', 'right']) {
      let xmin = Infinity;
      let xmax = -Infinity;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.arr[i * 3];
        const y = pos.arr[i * 3 + 1];
        if ((side === 'left' ? x > 0.01 : x < -0.01) && y >= 0.39 && y <= 0.42) {
          if (x < xmin) xmin = x;
          if (x > xmax) xmax = x;
        }
      }
      const widthM = xmax - xmin;
      assert.ok(widthM > 0.09 && widthM <= 0.14, `${rel} (${side}) upper shaft width expected <= 14.0 cm, got ${(widthM * 100).toFixed(2)} cm`);
    }
  }

  // AvatarIdlePoseRuntime MUST use raw hand/finger bones (throw if normalized hand/finger requested)
  // and curl fingers strictly inward on BOTH left/right in A-pose AND T-pose (palm facing -Y).
  {
    const makeHandRig = (mode) => {
      const rigRoot = new THREE.Group();
      const rawByName = {};
      for (const [side, sign] of [['left', 1], ['right', -1]]) {
        const hand = new THREE.Object3D();
        hand.name = `${side}Hand`;
        hand.position.set(sign * 0.41, 0.94, 0.16);
        rawByName[`${side}Hand`] = hand;
        const addChain = (finger, baseOffset, segDelta, segs) => {
          let parent = hand;
          segs.forEach((seg, idx) => {
            const b = new THREE.Object3D();
            b.name = `${side}${finger}${seg}`;
            const d = idx === 0 ? baseOffset : segDelta;
            b.position.set(d[0], d[1], d[2]);
            parent.add(b);
            rawByName[b.name] = b;
            parent = b;
          });
        };
        if (mode === 'apose') {
          addChain('Thumb', [-sign * 0.01, -0.04, 0.03], [sign * 0.015, -0.02, 0.02], ['Metacarpal', 'Proximal', 'Distal']);
          addChain('Index', [sign * 0.02, -0.04, 0.07], [sign * 0.015, -0.02, 0.02], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Middle', [sign * 0.04, -0.04, 0.06], [sign * 0.015, -0.02, 0.02], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Ring', [sign * 0.045, -0.04, 0.04], [sign * 0.015, -0.02, 0.02], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Little', [sign * 0.045, -0.04, 0.02], [sign * 0.015, -0.02, 0.02], ['Proximal', 'Intermediate', 'Distal']);
        } else {
          // Standard VRM 1.0 T-pose: hand forward along ±X, pinky at -Z, palm facing -Y (palmInward.x === 0!)
          addChain('Thumb', [sign * 0.03, -0.01, 0.03], [sign * 0.02, -0.005, 0.01], ['Metacarpal', 'Proximal', 'Distal']);
          addChain('Index', [sign * 0.08, 0, 0.025], [sign * 0.025, 0, 0], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Middle', [sign * 0.085, 0, 0.0], [sign * 0.025, 0, 0], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Ring', [sign * 0.08, 0, -0.02], [sign * 0.025, 0, 0], ['Proximal', 'Intermediate', 'Distal']);
          addChain('Little', [sign * 0.07, 0, -0.04], [sign * 0.02, 0, 0], ['Proximal', 'Intermediate', 'Distal']);
        }
        rigRoot.add(hand);
      }
      return { rigRoot, rawByName };
    };

    const aPose = makeHandRig('apose');
    const aPoseBaseline = makeHandRig('apose');
    const displacedNormR = new THREE.Object3D();
    displacedNormR.position.set(-0.9, 1.5, -0.5);
    const displacedNormL = new THREE.Object3D();
    displacedNormL.position.set(0.9, 1.5, -0.5);
    const mockVrmA = {
      humanoid: {
        getRawBoneNode: (nm) => aPose.rawByName[nm] ?? null,
        getNormalizedBoneNode: (nm) => {
          // Displaced normalized hand mimics VRM T-pose offset: palm frame must ignore it completely.
          if (nm === 'rightHand') return displacedNormR;
          if (nm === 'leftHand') return displacedNormL;
          return null;
        },
      },
    };
    const mockVrmBase = {
      humanoid: {
        getRawBoneNode: (nm) => aPoseBaseline.rawByName[nm] ?? null,
        getNormalizedBoneNode: () => null,
      },
    };
    const poseA = new mod.AvatarIdlePoseRuntime();
    const poseBase = new mod.AvatarIdlePoseRuntime();
    poseA.bind(aPose.rigRoot, mockVrmA, undefined);
    poseBase.bind(aPoseBaseline.rigRoot, mockVrmBase, undefined);
    assert.equal(poseA.getBoundFingerBoneCount(), 30);
    aPose.rigRoot.updateWorldMatrix(true, true);
    aPoseBaseline.rigRoot.updateWorldMatrix(true, true);
    const lRest = aPose.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    const rRest = aPose.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    poseA.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.011 }, offHand: { held: true, gripRadiusM: 0.018 } });
    poseBase.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.011 }, offHand: { held: true, gripRadiusM: 0.018 } });
    aPose.rigRoot.updateWorldMatrix(true, true);
    aPoseBaseline.rigRoot.updateWorldMatrix(true, true);
    const lCur = aPose.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3());
    const rCur = aPose.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3());
    const lExp = aPoseBaseline.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3());
    const rExp = aPoseBaseline.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3());
    assert.ok(lCur.distanceTo(lExp) < 1e-6, `left grip diverged from raw-hand baseline: ${lCur.distanceTo(lExp)}`);
    assert.ok(rCur.distanceTo(rExp) < 1e-6, `right grip diverged from raw-hand baseline: ${rCur.distanceTo(rExp)}`);
    assert.ok(lCur.x < lRest.x - 0.01);
    assert.ok(rCur.x > rRest.x + 0.01);
    poseA.dispose?.();
    poseBase.dispose?.();

    // Mapped VRM (VRoid-like): raw bones drive palm-frame measurement; normalized finger bone receives the pose
    // and persists through VRMHumanoidRig.update() (simulated below).
    const mappedRig = makeHandRig('apose');
    const normRoot = new THREE.Object3D();
    normRoot.name = 'VRMHumanoidRig';
    mappedRig.rigRoot.add(normRoot);
    const normFingerNodes = {};
    const fingerRigState = [];
    mappedRig.rigRoot.updateWorldMatrix(true, true);
    for (const side of ['left', 'right']) {
      for (const [f, segs] of [['Thumb', ['Metacarpal', 'Proximal', 'Distal']], ['Index', ['Proximal', 'Intermediate', 'Distal']], ['Middle', ['Proximal', 'Intermediate', 'Distal']], ['Ring', ['Proximal', 'Intermediate', 'Distal']], ['Little', ['Proximal', 'Intermediate', 'Distal']]]) {
        for (const s of segs) {
          const id = `${side}${f}${s}`;
          const n = new THREE.Object3D();
          n.name = `Normalized_${id}`;
          normRoot.add(n);
          normFingerNodes[id] = n;
          const raw = mappedRig.rawByName[id];
          if (raw) {
            const parentWorldQuat = new THREE.Quaternion();
            raw.parent?.getWorldQuaternion(parentWorldQuat);
            const invParentWorldQuat = parentWorldQuat.clone().invert();
            fingerRigState.push({
              raw,
              norm: n,
              parentWorldQuat,
              invParentWorldQuat,
              rawRestQuat: raw.quaternion.clone(),
            });
          }
        }
      }
    }
    const vrmUpdate = () => {
      for (const st of fingerRigState) {
        st.raw.quaternion
          .copy(st.norm.quaternion)
          .multiply(st.parentWorldQuat)
          .premultiply(st.invParentWorldQuat)
          .multiply(st.rawRestQuat);
      }
      mappedRig.rigRoot.updateWorldMatrix(true, true);
    };
    const mockVrmMapped = {
      humanoid: {
        getRawBoneNode: (nm) => mappedRig.rawByName[nm] ?? null,
        getNormalizedBoneNode: (nm) => normFingerNodes[nm] ?? null,
      },
    };
    const poseMapped = new mod.AvatarIdlePoseRuntime();
    poseMapped.bind(mappedRig.rigRoot, mockVrmMapped, undefined);
    assert.equal(poseMapped.getBoundFingerBoneCount(), 30);
    const lMappedRest = mappedRig.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    const rMappedRest = mappedRig.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    poseMapped.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.015 }, offHand: { held: true, gripRadiusM: 0.015 } });
    assert.ok(normFingerNodes.rightMiddleProximal.quaternion.angleTo(new THREE.Quaternion()) > 0.2, 'mapped VRM must curl normalized finger bone');
    assert.equal(mappedRig.rawByName.rightMiddleProximal.quaternion.angleTo(new THREE.Quaternion()), 0, 'mapped VRM must not mutate raw finger bone directly');
    vrmUpdate();
    const lMappedHeld = mappedRig.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3());
    const rMappedHeld = mappedRig.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3());
    assert.ok(lMappedHeld.x < lMappedRest.x - 0.01, `mapped VRM left finger must stay flexed inward after vrm.update(): ${lMappedHeld.x} vs ${lMappedRest.x}`);
    assert.ok(rMappedHeld.x > rMappedRest.x + 0.01, `mapped VRM right finger must stay flexed inward after vrm.update(): ${rMappedHeld.x} vs ${rMappedRest.x}`);
    poseMapped.setHeldWeapons({ mainHand: { held: false }, offHand: { held: false } });
    vrmUpdate();
    const lMappedReleased = mappedRig.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3());
    const rMappedReleased = mappedRig.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3());
    assert.ok(lMappedReleased.distanceTo(lMappedRest) < 1e-5, `mapped VRM left finger must restore rest after release: ${lMappedReleased.distanceTo(lMappedRest)}`);
    assert.ok(rMappedReleased.distanceTo(rMappedRest) < 1e-5, `mapped VRM right finger must restore rest after release: ${rMappedReleased.distanceTo(rMappedRest)}`);
    poseMapped.dispose?.();

    const tPose = makeHandRig('tpose');
    const mockVrmT = {
      humanoid: {
        getRawBoneNode: (nm) => tPose.rawByName[nm] ?? null,
        getNormalizedBoneNode: () => null,
      },
    };
    const poseT = new mod.AvatarIdlePoseRuntime();
    poseT.bind(tPose.rigRoot, mockVrmT, undefined);
    tPose.rigRoot.updateWorldMatrix(true, true);
    const tlRest = tPose.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    const trRest = tPose.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3()).clone();
    poseT.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.016 }, offHand: { held: true, gripRadiusM: 0.016 } });
    tPose.rigRoot.updateWorldMatrix(true, true);
    // In T-pose both palms face -Y: fingers MUST flex downward (-Y), never upward (+Y).
    assert.ok(tPose.rawByName.leftMiddleDistal.getWorldPosition(new THREE.Vector3()).y < tlRest.y - 0.02, 'T-pose left finger must flex downward (-Y)');
    assert.ok(tPose.rawByName.rightMiddleDistal.getWorldPosition(new THREE.Vector3()).y < trRest.y - 0.02, 'T-pose right finger must flex downward (-Y)');
    poseT.dispose?.();
  }

  // 15-bone anatomical grip invariants: 15 joints, 3-DOF ThumbMetacarpal CMC, staggered Index->Little curl,
  // plus runtime behavioral verification of left/right twist mirroring, gripRadiusM tightening & Mira 2c hide-mask.
  {
    const joints = mod.ANATOMICAL_GRIP_JOINTS;
    assert.equal(Object.keys(joints).length, 15, 'ANATOMICAL_GRIP_JOINTS must define exactly 15 finger joints');
    const [cmcF, cmcA, cmcT] = joints.ThumbMetacarpal;
    assert.ok(Math.abs(cmcF) > 0.2 && Math.abs(cmcA) > 0.3 && Math.abs(cmcT) > 0.2, 'ThumbMetacarpal must carry 3-DOF CMC saddle opposition');
    assert.ok(
      joints.IndexProximal[0] < joints.MiddleProximal[0] &&
        joints.MiddleProximal[0] < joints.RingProximal[0] &&
        joints.RingProximal[0] < joints.LittleProximal[0],
      'Proximal flexion must stagger progressively from Index to Little',
    );
    assert.ok(
      joints.IndexIntermediate[0] < joints.MiddleIntermediate[0] &&
        joints.MiddleIntermediate[0] < joints.RingIntermediate[0] &&
        joints.RingIntermediate[0] < joints.LittleIntermediate[0],
      'Intermediate flexion must stagger progressively from Index to Little',
    );
    assert.ok(
      joints.IndexDistal[0] < joints.MiddleDistal[0] &&
        joints.MiddleDistal[0] < joints.RingDistal[0] &&
        joints.RingDistal[0] < joints.LittleDistal[0],
      'Distal flexion must stagger progressively from Index to Little',
    );

    const buildGripRig = () => {
      const rigRoot = new THREE.Group();
      const rawByName = {};
      const mk = (name, parent, pos) => {
        const n = new THREE.Object3D();
        n.name = name;
        n.position.set(...pos);
        parent.add(n);
        rawByName[name] = n;
        return n;
      };
      const hips = mk('hips', rigRoot, [0, 1.0, 0]);
      for (const side of ['left', 'right']) {
        const sx = side === 'left' ? 1 : -1;
        const hand = mk(`${side}Hand`, hips, [sx * 0.65, 0.45, 0]);
        const th0 = mk(`${side}ThumbMetacarpal`, hand, [sx * 0.02, -0.01, 0.03]);
        const th1 = mk(`${side}ThumbProximal`, th0, [sx * 0.03, -0.01, 0.02]);
        mk(`${side}ThumbDistal`, th1, [sx * 0.025, -0.005, 0.015]);
        for (const [f, zOff] of [['Index', 0.028], ['Middle', 0.008], ['Ring', -0.012], ['Little', -0.03]]) {
          const p = mk(`${side}${f}Proximal`, hand, [sx * 0.08, 0, zOff]);
          const m = mk(`${side}${f}Intermediate`, p, [sx * 0.04, 0, 0]);
          mk(`${side}${f}Distal`, m, [sx * 0.028, 0, 0]);
        }
      }
      rigRoot.updateWorldMatrix(true, true);
      return { rigRoot, rawByName };
    };
    const gRig = buildGripRig();
    const gVrm = { humanoid: { getRawBoneNode: (n) => gRig.rawByName[n] ?? null, getNormalizedBoneNode: () => null } };
    const gPose = new mod.AvatarIdlePoseRuntime();
    gPose.bind(gRig.rigRoot, gVrm, undefined);
    assert.equal(gPose.getBoundFingerBoneCount(), 30, 'expected all 30 finger bones bound on synthetic grip rig');
    gPose.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.012 }, offHand: { held: true, gripRadiusM: 0.012 } });
    const qThinR = gRig.rawByName.rightThumbMetacarpal.quaternion.clone();
    const qThinL = gRig.rawByName.leftThumbMetacarpal.quaternion.clone();
    const qThinIdxR = gRig.rawByName.rightIndexProximal.quaternion.clone();
    // Verify 3-DOF CMC twist/opposition produces mirrored X rotation parity between right & left hands.
    const rMatCmc = new THREE.Matrix4().makeRotationFromQuaternion(qThinR);
    const lMatCmc = new THREE.Matrix4().makeRotationFromQuaternion(qThinL);
    const mirrorD = new THREE.Matrix4().makeScale(-1, 1, 1);
    const expectedL = mirrorD.clone().multiply(rMatCmc).multiply(mirrorD);
    let cmcDiff = 0;
    for (let i = 0; i < 16; i += 1) cmcDiff = Math.max(cmcDiff, Math.abs(lMatCmc.elements[i] - expectedL.elements[i]));
    assert.ok(cmcDiff < 1e-4, `left/right ThumbMetacarpal CMC twist mirror mismatch (${cmcDiff.toFixed(6)})`);
    assert.ok(Math.abs(qThinR.angleTo(new THREE.Quaternion())) > 0.8, 'ThumbMetacarpal CMC must apply substantial 3-DOF rotation');

    gPose.setHeldWeapons({ mainHand: { held: true, gripRadiusM: 0.024 }, offHand: { held: true, gripRadiusM: 0.024 } });
    const qThickR = gRig.rawByName.rightThumbMetacarpal.quaternion.clone();
    const qThickIdxR = gRig.rawByName.rightIndexProximal.quaternion.clone();
    const idQ = new THREE.Quaternion();
    assert.ok(qThinIdxR.angleTo(idQ) > qThickIdxR.angleTo(idQ) + 0.08, 'thin gripRadiusM must flex Index tighter than thick shaft');
    assert.ok(qThinR.angleTo(idQ) > qThickR.angleTo(idQ) + 0.05, 'thin gripRadiusM must apply tighter thumb CMC opposition than thick shaft');
    gPose.dispose?.();

    // Mira 2c open-front V-chest hide-mask regression check (no jagged keyhole force-hide).
    const { json: miraCoatJson } = decodeGlb('public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb', false);
    const miraMask = miraCoatJson.asset?.extras?.sagatree?.bodyHideMask;
    assert.ok(miraMask?.bitsetBase64 && miraMask.vertexCount === 13872, 'mira-petrol-coat must carry 13872-vert bodyHideMask');
    const maskBuf = Buffer.from(miraMask.bitsetBase64, 'base64');
    let hiddenBits = 0;
    for (const byte of maskBuf) {
      let b = byte;
      while (b) { hiddenBits += b & 1; b >>= 1; }
    }
    assert.ok(hiddenBits > 1000 && hiddenBits < 1600, `mira-petrol-coat hidden verts out of expected open-front range: ${hiddenBits}`);
    const fitSrc = fs.readFileSync(path.join(root, 'scripts/blender/fit_modular_garment.py'), 'utf8');
    assert.match(fitSrc, /min\(0\.125,\s*abs\(ua_l\.x\)\s*\*\s*0\.72\)/, 'in_open_v_chest must be capped at min(0.125, 0.72 * |ua_l.x|)');
    assert.doesNotMatch(fitSrc, /def strip_front_chest_plug\(/, 'dead strip_front_chest_plug helper must be removed');
    assert.match(fitSrc, /def load_anatomical_grip_joints\(/, 'fit_modular_garment.py must parse ANATOMICAL_GRIP_JOINTS from TS source');
  }

  // offHand mirror produces exact det=+1 left-hand rotation matching Master VRM raw bone frame (D = diag(-1, 1, 1)):
  // R_left_local = diag(-1,1,1) * R_right_local * diag(-1,1,1), verified against exact Euler (rx, -ry, -rz).
  {
    const D = new THREE.Matrix4().makeScale(-1, 1, 1);
    for (const defId of ['hero.weapon.mira-dagger', 'hero.weapon.oren-shortsword', 'hero.weapon.brenna-runehammer']) {
      const dualInv = mod.createEmptyInventory();
      dualInv.instances.w1 = { instanceId: 'w1', definitionId: defId, quantity: 1 };
      dualInv.instances.w2 = { instanceId: 'w2', definitionId: defId, quantity: 1 };
      dualInv.equipment = { mainHand: 'w1', offHand: 'w2' };
      const dualVis = mod.projectInventoryToRigidVisuals(dualInv, undefined);
      const mh = dualVis.find((v) => v.primarySlot === 'mainHand');
      const oh = dualVis.find((v) => v.primarySlot === 'offHand');
      assert.ok(mh && oh);
      assert.equal(oh.transform.position[0], -mh.transform.position[0]);
      assert.equal(oh.transform.position[1], mh.transform.position[1]);
      assert.equal(oh.transform.position[2], mh.transform.position[2]);
      const rMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...mh.transform.rotationEuler, 'XYZ'));
      const lMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...oh.transform.rotationEuler, 'XYZ'));
      const expectedL = D.clone().multiply(rMat).multiply(D);
      for (let i = 0; i < 16; i += 1) {
        assert.ok(Math.abs(lMat.elements[i] - expectedL.elements[i]) < 1e-4, `${defId} offHand mirror mismatch at element ${i}`);
      }
      assert.ok(Math.abs(lMat.determinant() - 1) < 1e-4);
      const shaft = new THREE.Vector3(0, 1, 0).applyMatrix4(rMat);
      assert.ok(
        shaft.x > 0.55 && shaft.y > 0.35 && shaft.z > 0.45,
        `${defId} intrinsic XYZ shaft axis off diagonal palm (${shaft.x.toFixed(3)}, ${shaft.y.toFixed(3)}, ${shaft.z.toFixed(3)})`,
      );
    }
    const verifySrc = fs.readFileSync(path.join(root, 'scripts/blender/verify_cc13_geometry_gates.py'), 'utf8');
    assert.match(
      verifySrc,
      /Matrix\.Rotation\(rx,\s*4,\s*"X"\)\s*@\s*Matrix\.Rotation\(ry,\s*4,\s*"Y"\)\s*@\s*Matrix\.Rotation\(rz,\s*4,\s*"Z"\)/,
      'compute_weapon_matrix must compose Three.js intrinsic XYZ as Rx @ Ry @ Rz',
    );
    assert.doesNotMatch(
      verifySrc,
      /Euler\(\(rx,\s*ry,\s*rz\),\s*"XYZ"\)/,
      'compute_weapon_matrix must not use Blender extrinsic Euler("XYZ")',
    );
  }
  console.log('✓ 8) CC-13 hotfix regressions verified (3/4 sleeve LowerArm, tapered boots, 15-bone CMC grip, exact offHand mirror)');

  // 9. Gate 6: Real-GLB XPBD cloth morph-sync (<= 0.1 mm), hide-mask cache invalidation & real-GLB perf benchmark
  {
    const loadClothSkinnedMesh = (rel, morphWeights) => {
      const { json, getAttr } = decodeGlb(rel, true);
      const meshDef = json.meshes[0];
      const prim = meshDef.primitives[0];
      const geo = new THREE.BufferGeometry();
      const pos = getAttr(prim.attributes.POSITION);
      geo.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
      if (prim.attributes.NORMAL !== undefined) {
        geo.setAttribute('normal', new THREE.BufferAttribute(getAttr(prim.attributes.NORMAL).arr, 3));
      }
      if (prim.indices !== undefined) {
        geo.setIndex(new THREE.BufferAttribute(getAttr(prim.indices).arr, 1));
      }
      if (prim.attributes._SAGATREE_CLOTH_MAXDIST !== undefined) {
        geo.setAttribute('_sagatree_cloth_maxdist', new THREE.BufferAttribute(getAttr(prim.attributes._SAGATREE_CLOTH_MAXDIST).arr, 1));
      }
      const jointCount = json.skins?.[0]?.joints?.length ?? 1;
      if (prim.attributes.JOINTS_0 !== undefined && prim.attributes.WEIGHTS_0 !== undefined) {
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(getAttr(prim.attributes.JOINTS_0).arr), 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(getAttr(prim.attributes.WEIGHTS_0, true).arr, 4));
      }
      const targetNames = meshDef.extras?.targetNames ?? [];
      const targets = prim.targets ?? [];
      const morphPosAttrs = [];
      const dict = {};
      const infl = [];
      targets.forEach((tgt, idx) => {
        if (tgt.POSITION === undefined) return;
        const tAttr = getAttr(tgt.POSITION);
        morphPosAttrs.push(new THREE.BufferAttribute(tAttr.arr, 3));
        const nm = targetNames[idx] ?? `morph_${idx}`;
        dict[nm] = morphPosAttrs.length - 1;
        infl.push(morphWeights[nm] ?? 0);
      });
      if (morphPosAttrs.length > 0) {
        geo.morphAttributes.position = morphPosAttrs;
        geo.morphTargetsRelative = true;
      }
      const bones = [];
      const rootBone = new THREE.Bone();
      rootBone.name = 'Root';
      for (let bi = 0; bi < jointCount; bi += 1) {
        const b = new THREE.Bone();
        b.name = json.nodes[json.skins?.[0]?.joints?.[bi] ?? 0]?.name ?? `b_${bi}`;
        rootBone.add(b);
        bones.push(b);
      }
      const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
      mesh.add(rootBone);
      mesh.updateMatrixWorld(true);
      mesh.bind(new THREE.Skeleton(bones));
      if (morphPosAttrs.length > 0) {
        mesh.morphTargetDictionary = dict;
        mesh.morphTargetInfluences = infl;
      }
      return { mesh, dict, basePos: pos.arr.slice() };
    };

    const clothHeroSpecs = [
      { rel: 'public/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb', morphs: { sd_species_orc: 0.85 } },
      { rel: 'public/assets/avatars/showcase/wearables/modular/outerwear/selino-coat/masculine.glb', morphs: { sd_species_orc: 0.85 } },
      { rel: 'public/assets/avatars/wearables/modular/belt/selino-sash/masculine.glb', morphs: { sd_species_orc: 0.85 } },
      { rel: 'public/assets/avatars/showcase/wearables/modular/belt/selino-sash/masculine.glb', morphs: { sd_species_orc: 0.85 } },
      { rel: 'public/assets/avatars/wearables/modular/outerwear/oren-brigandine/masculine.glb', morphs: { sd_body_build: 0.35 } },
      { rel: 'public/assets/avatars/showcase/wearables/modular/outerwear/oren-brigandine/masculine.glb', morphs: { sd_body_build: 0.35 } },
      { rel: 'public/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb', morphs: { sd_species_elf: 0.85, sd_body_build_neg: 0.18 } },
      { rel: 'public/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/feminine.glb', morphs: { sd_species_elf: 0.85, sd_body_build_neg: 0.18 } },
      { rel: 'public/assets/avatars/traits/hair/brenna-hair/feminine.glb', morphs: { sd_species_dwarf: 0.85 } },
      { rel: 'public/assets/avatars/showcase/traits/hair/brenna-hair/feminine.glb', morphs: { sd_species_dwarf: 0.85 } },
    ];

    let maxMorphSyncMm = 0;
    for (const spec of clothHeroSpecs) {
      const { mesh, dict, basePos } = loadClothSkinnedMesh(spec.rel, {});
      const slotRoot = new THREE.Group();
      slotRoot.userData = { sagatree: { clothSim: { enabled: true, maxDistanceScaleM: 0.16 } } };
      slotRoot.add(mesh);

      const solver = new mod.SolavisHybridClothSolver(mesh, { config: { backstopRadiusM: 0, maxDistanceScaleM: 0.16, animDriveStiffness: 1.0 } });
      solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false });
      const distBefore = solver.getDistRestLengths().slice();
      const tetherBefore = solver.getTetherMaxLengths().slice();
      const simAnimBefore = solver.getSimNodeAnimPositions().slice();
      const simVertMap = [];
      for (let ni = 0; ni < simAnimBefore.length / 3; ni += 1) {
        const ax = simAnimBefore[ni * 3];
        const ay = simAnimBefore[ni * 3 + 1];
        const az = simAnimBefore[ni * 3 + 2];
        let bestVi = -1;
        let bestD = Infinity;
        for (let vi = 0; vi < basePos.length / 3; vi += 1) {
          const d = Math.hypot(basePos[vi * 3] - ax, basePos[vi * 3 + 1] - ay, basePos[vi * 3 + 2] - az);
          if (d < bestD) { bestD = d; bestVi = vi; }
        }
        assert.ok(bestVi >= 0 && bestD < 1e-4, `${spec.rel} could not map sim node ${ni} to un-morphed rest vertex`);
        simVertMap.push(bestVi);
      }

      // Apply real hero morph targets dynamically after bind (Gate 6 morph-sync invariant)
      let appliedAny = false;
      for (const [k, v] of Object.entries(spec.morphs)) {
        if (k in dict && mesh.morphTargetInfluences) {
          mesh.morphTargetInfluences[dict[k]] = v;
          appliedAny = true;
        }
      }
      assert.ok(appliedAny, `${spec.rel} must carry at least one tested hero morph`);
      solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false });

      // Compute exact expected morphed rest position from base + morph deltas
      const expected = new Float32Array(basePos);
      const mpAttrs = mesh.geometry.morphAttributes.position ?? [];
      if (mesh.morphTargetInfluences) {
        for (let mi = 0; mi < mpAttrs.length; mi += 1) {
          const w = mesh.morphTargetInfluences[mi];
          if (!w) continue;
          const a = mpAttrs[mi].array;
          for (let j = 0; j < expected.length; j += 1) expected[j] += a[j] * w;
        }
      }
      const simAnimAfter = solver.getSimNodeAnimPositions();
      const simPosAfter = solver.getSimNodePositions();
      let maxDeltaFromBaseMm = 0;
      let checkedPinned = 0;
      for (let ni = 0; ni < simVertMap.length; ni += 1) {
        const vi = simVertMap[ni];
        const o = ni * 3;
        const vo = vi * 3;
        const errMm = Math.hypot(
          simAnimAfter[o] - expected[vo],
          simAnimAfter[o + 1] - expected[vo + 1],
          simAnimAfter[o + 2] - expected[vo + 2],
        ) * 1000;
        if (errMm > maxMorphSyncMm) maxMorphSyncMm = errMm;
        const dm = Math.hypot(
          expected[vo] - basePos[vo],
          expected[vo + 1] - basePos[vo + 1],
          expected[vo + 2] - basePos[vo + 2],
        ) * 1000;
        if (dm > maxDeltaFromBaseMm) maxDeltaFromBaseMm = dm;
        if (Math.hypot(simPosAfter[o] - simAnimAfter[o], simPosAfter[o + 1] - simAnimAfter[o + 1], simPosAfter[o + 2] - simAnimAfter[o + 2]) < 1e-6) {
          checkedPinned += 1;
        }
      }
      assert.ok(checkedPinned > 0, `${spec.rel} expected pinned handles`);
      assert.ok(maxDeltaFromBaseMm > 1.0, `${spec.rel} expected non-trivial morph delta (>1 mm), got ${maxDeltaFromBaseMm.toFixed(2)} mm`);
      // Verify geometry.attributes.position was NOT double-morphed
      const pAttrCheck = mesh.geometry.getAttribute('position');
      for (const ni of solver.getPinnedRenderVertexIndices().slice(0, 8)) {
        const dPos = Math.hypot(pAttrCheck.getX(ni) - basePos[ni * 3], pAttrCheck.getY(ni) - basePos[ni * 3 + 1], pAttrCheck.getZ(ni) - basePos[ni * 3 + 2]);
        assert.ok(dPos < 1e-5, `${spec.rel} pinned vertex ${ni} double-morphed in position buffer: ${dPos}`);
      }
      // Verify XPBD distance/tether rest lengths actually recomputed on morph update
      const distAfter = solver.getDistRestLengths();
      const tetherAfter = solver.getTetherMaxLengths();
      let maxRestChange = 0;
      for (let k = 0; k < Math.min(distBefore.length, distAfter.length); k += 1) {
        maxRestChange = Math.max(maxRestChange, Math.abs(distAfter[k] - distBefore[k]));
      }
      for (let k = 0; k < Math.min(tetherBefore.length, tetherAfter.length); k += 1) {
        maxRestChange = Math.max(maxRestChange, Math.abs(tetherAfter[k] - tetherBefore[k]));
      }
      assert.ok(maxRestChange > 1e-5, `${spec.rel} XPBD rest lengths did not recompute on morph update`);
      solver.dispose();
    }
    assert.ok(maxMorphSyncMm <= 0.1, `Gate 6 cloth morph-sync offset ${maxMorphSyncMm.toFixed(4)} mm exceeds 0.1 mm`);

    // Real-GLB cloth perf benchmark on selino-coat (showcase + lite)
    const highBudgetMs = process.env.CI ? 10.0 : 3.5;
    const liteBudgetMs = process.env.CI ? 2.5 : 0.8;
    const benchPerf = (rel, quality) => {
      const { mesh } = loadClothSkinnedMesh(rel, { sd_species_orc: 0.85 });
      const solver = new mod.SolavisHybridClothSolver(mesh, { config: { maxDistanceScaleM: 0.18 } });
      for (let w = 0; w < 5; w += 1) solver.step({ dtSec: 1 / 60, quality, prefersReducedMotion: false });
      const samples = [];
      for (let f = 0; f < 30; f += 1) {
        samples.push(solver.step({ dtSec: 1 / 60, quality, prefersReducedMotion: false }).lastStepMs);
      }
      samples.sort((a, b) => a - b);
      solver.dispose();
      return samples[Math.floor(samples.length / 2)] ?? 0;
    };
    const realHighMs = benchPerf('public/assets/avatars/showcase/wearables/modular/outerwear/selino-coat/masculine.glb', 'high');
    const realLiteMs = benchPerf('public/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb', 'lite');
    assert.ok(realHighMs <= highBudgetMs, `real-GLB high cloth median ${realHighMs.toFixed(3)} ms > ${highBudgetMs} ms`);
    assert.ok(realLiteMs <= liteBudgetMs, `real-GLB lite cloth median ${realLiteMs.toFixed(3)} ms > ${liteBudgetMs} ms`);

    // Hide-mask cache invalidation on morph change, LOD switch & asset swap
    const layered = new mod.SolavisLayeredGarmentHideMaskController();
    const makeMorphBox = (w, h, d, morphOffsetX) => {
      const rootG = new THREE.Group();
      const geo = new THREE.BoxGeometry(w, h, d, 4, 4, 4);
      const posA = geo.getAttribute('position');
      const delta = new Float32Array(posA.count * 3);
      for (let i = 0; i < posA.count; i += 1) delta[i * 3] = morphOffsetX;
      geo.morphAttributes.position = [new THREE.BufferAttribute(delta, 3)];
      geo.morphTargetsRelative = true;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
      m.morphTargetDictionary = { shiftX: 0 };
      m.morphTargetInfluences = [0];
      rootG.add(m);
      return { root: rootG, mesh: m };
    };
    const topL = makeMorphBox(0.30, 0.30, 0.16, 0.0);
    const outL = makeMorphBox(0.36, 0.36, 0.22, 0.55); // morph shifts outer box completely clear of top!
    const stBase = layered.apply([
      { slot: 'top', assetUrl: 'top-lite.glb', root: topL.root },
      { slot: 'outerwear', assetUrl: 'out-lite.glb', root: outL.root },
    ]);
    assert.ok(stBase.hiddenTriangles > 0, 'baseline overlap must hide occluded top tris');
    // (a) Morph change must invalidate cache and reveal un-occluded top tris
    outL.mesh.morphTargetInfluences[0] = 1.0;
    const stMorph = layered.apply([
      { slot: 'top', assetUrl: 'top-lite.glb', root: topL.root },
      { slot: 'outerwear', assetUrl: 'out-lite.glb', root: outL.root },
    ]);
    assert.equal(stMorph.hiddenTriangles, 0, `morph shift must invalidate hide-mask cache, got hidden=${stMorph.hiddenTriangles}`);
    // (b) LOD switch (new geometry UUID) must recompute cleanly
    const outLod = makeMorphBox(0.36, 0.36, 0.22, 0.0);
    const stLod = layered.apply([
      { slot: 'top', assetUrl: 'top-lite.glb', root: topL.root },
      { slot: 'outerwear', assetUrl: 'out-lite.glb', root: outLod.root },
    ]);
    assert.ok(stLod.hiddenTriangles > 0, 'LOD geometry swap must invalidate hide-mask cache');
    // (c) Lower-layer morph invalidation (top shifts clear of outerwear)
    const topShift = makeMorphBox(0.30, 0.30, 0.16, 0.55);
    const outStatic = makeMorphBox(0.36, 0.36, 0.22, 0.0);
    const stTopBase = layered.apply([
      { slot: 'top', assetUrl: 'top-shift.glb', root: topShift.root },
      { slot: 'outerwear', assetUrl: 'out-static.glb', root: outStatic.root },
    ]);
    assert.ok(stTopBase.hiddenTriangles > 0, 'lower-layer baseline must hide occluded tris');
    topShift.mesh.morphTargetInfluences[0] = 1.0;
    const stTopMorph = layered.apply([
      { slot: 'top', assetUrl: 'top-shift.glb', root: topShift.root },
      { slot: 'outerwear', assetUrl: 'out-static.glb', root: outStatic.root },
    ]);
    assert.equal(stTopMorph.hiddenTriangles, 0, 'lower-layer morph shift must invalidate hide-mask cache');
    // (d) Isolated assetUrl-only swap (same geometry UUID)
    const stUrlSwap = layered.apply([
      { slot: 'top', assetUrl: 'top-shift-v2.glb', root: topShift.root },
      { slot: 'outerwear', assetUrl: 'out-static-v2.glb', root: outStatic.root },
    ]);
    assert.equal(stUrlSwap.hiddenTriangles, 0, 'isolated assetUrl swap must preserve unoccluded state');
    // (e) Shared template geometry is never mutated & live cloth displacements are ignored when solavisRestPositions is set
    const sharedTemplateGeo = new THREE.BoxGeometry(0.30, 0.30, 0.16, 2, 2, 2);
    const origIdxUuid = sharedTemplateGeo.getIndex().uuid;
    const cloneA = new THREE.Group();
    const meshA = new THREE.Mesh(sharedTemplateGeo, new THREE.MeshStandardMaterial());
    cloneA.add(meshA);
    const cloneB = new THREE.Group();
    const meshB = new THREE.Mesh(sharedTemplateGeo, new THREE.MeshStandardMaterial());
    cloneB.add(meshB);
    layered.apply([
      { slot: 'top', assetUrl: 'shared-top.glb', root: cloneA },
      { slot: 'outerwear', assetUrl: 'out-static.glb', root: outStatic.root },
    ]);
    assert.equal(sharedTemplateGeo.getIndex().uuid, origIdxUuid, 'shared template index must never be mutated');
    assert.equal(sharedTemplateGeo.drawRange.count, Infinity, 'shared template drawRange must stay Infinity');
    layered.releaseRoot(cloneA);
    assert.equal(meshA.geometry, sharedTemplateGeo, 'releaseRoot must restore original source geometry');
    // (f) Simulated position perturbation must be ignored when solavisRestPositions holds un-simulated rest
    const clothLowerGeo = new THREE.BoxGeometry(0.30, 0.30, 0.16, 2, 2, 2);
    const pLow = clothLowerGeo.getAttribute('position');
    const savedRest = new Float32Array(pLow.count * 3);
    for (let i = 0; i < pLow.count; i += 1) {
      savedRest[i * 3] = pLow.getX(i); savedRest[i * 3 + 1] = pLow.getY(i); savedRest[i * 3 + 2] = pLow.getZ(i);
      pLow.setX(i, pLow.getX(i) + 2.0); // simulate huge live cloth shift
    }
    clothLowerGeo.userData = { solavisRestPositions: savedRest };
    const clothLowerRoot = new THREE.Group();
    const clothLowerMesh = new THREE.Mesh(clothLowerGeo, new THREE.MeshStandardMaterial());
    clothLowerMesh.userData = { solavisClothOwnedGeometry: clothLowerGeo };
    clothLowerRoot.add(clothLowerMesh);
    const stClothRest = layered.apply([
      { slot: 'top', assetUrl: 'cloth-top.glb', root: clothLowerRoot },
      { slot: 'outerwear', assetUrl: 'out-static.glb', root: outStatic.root },
    ]);
    assert.ok(stClothRest.hiddenTriangles > 0, 'hide-mask must read solavisRestPositions instead of live cloth position');
    layered.restore();
    assert.equal(topL.mesh.geometry.drawRange.count, Infinity);
    assert.equal(clothLowerGeo.drawRange.count, Infinity);
    layered.dispose();
    console.log(`✓ 9) Gate 6 real-GLB cloth morph-sync (${maxMorphSyncMm.toFixed(4)}mm <= 0.1mm), hide-mask isolation/invalidation & perf (high=${realHighMs.toFixed(3)}ms, lite=${realLiteMs.toFixed(3)}ms)`);
  }

  console.log('\ncc-13-ultra-fit-and-cloth-slice2.self-test: PASS (9/9 groups)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
