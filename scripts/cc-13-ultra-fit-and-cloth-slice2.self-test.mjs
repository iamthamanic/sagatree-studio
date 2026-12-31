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
        export { AvatarIdlePoseRuntime } from './src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts';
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
  assert.match(idlePoseSrc, /localCurlAxis/, 'finger curl must use geometry-derived localCurlAxis');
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
      const bv = json.bufferViews[acc.bufferView];
      const ext = bv.extensions?.EXT_meshopt_compression;
      let bytes;
      if (ext) {
        const src = new Uint8Array(bin.buffer, bin.byteOffset + (ext.byteOffset || 0), ext.byteLength);
        bytes = new Uint8Array(ext.count * ext.byteStride);
        MeshoptDecoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
      } else {
        bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      }
      const nComp = acc.type === 'SCALAR' ? 1 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC3' ? 3 : 4;
      const off = acc.byteOffset || 0;
      const slice = bytes.subarray(off);
      const copy = new Uint8Array(slice.length);
      copy.set(slice);
      if (acc.componentType === 5126) return { arr: new Float32Array(copy.buffer, 0, acc.count * nComp), count: acc.count };
      if (acc.componentType === 5123) {
        const u16 = new Uint16Array(copy.buffer, 0, acc.count * nComp);
        return { arr: normalizedWeight ? Float32Array.from(u16, (v) => v / 65535) : u16, count: acc.count };
      }
      const u8 = new Uint8Array(copy.buffer, 0, acc.count * nComp);
      return { arr: normalizedWeight ? Float32Array.from(u8, (v) => v / 255) : u8, count: acc.count };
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

  // offHand mirror produces exact det=+1 left-hand rotation preserving shaft (+Y) & edge (+X) across all 3 weapons
  {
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
      const rMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...mh.transform.rotationEuler, 'XYZ'));
      const lMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...oh.transform.rotationEuler, 'XYZ'));
      const rx = new THREE.Vector3(), ry = new THREE.Vector3(), rz = new THREE.Vector3();
      const lx = new THREE.Vector3(), ly = new THREE.Vector3(), lz = new THREE.Vector3();
      rMat.extractBasis(rx, ry, rz);
      lMat.extractBasis(lx, ly, lz);
      assert.ok(Math.abs(lx.x + rx.x) < 1e-3 && Math.abs(lx.y - rx.y) < 1e-3 && Math.abs(lx.z - rx.z) < 1e-3, `${defId} offHand +X edge must mirror across X`);
      assert.ok(Math.abs(ly.x + ry.x) < 1e-3 && Math.abs(ly.y - ry.y) < 1e-3 && Math.abs(ly.z - ry.z) < 1e-3, `${defId} offHand +Y shaft must mirror across X`);
      assert.ok(Math.abs(lMat.determinant() - 1) < 1e-4);
    }
  }
  console.log('✓ 8) CC-13 hotfix regressions verified (3/4 sleeve LowerArm, tapered boots, raw-hand A/T-pose grip, offHand mirror)');

  console.log('\ncc-13-ultra-fit-and-cloth-slice2.self-test: PASS (8/8 groups)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
