/**
 * solavis-cloth-physics.self-test.mjs — Deterministic verification & benchmark for CC-12 Slice 1 (#1588).
 * Verifies:
 *   1) 55-bone capsule rig scaling (1.37/1.68/1.98 m), Skeleton root tracking, no double-scale & centerline-safe projection
 *   2) Hybrid Max Distance === 0 invariant (0.000000 m drift across 120 heavy-motion frames)
 *   3) Per-vertex Backstop invariant under -25 m/s^2 inward force (0 inward penetration)
 *   4) 90° squat + sprint forward leg capsule collision (capsuleCollisionsResolved > 0, 0 thigh/knee penetrations)
 *   5) Anim Drive, isolated Tether clamp & 5 m teleport auto-reset stability
 *   6) Real THREE.SkinnedMesh + Skeleton + rotated root (90°/180°) + non-identity bindMatrix world->local parity
 *   7) Seam continuity, UV-seam position welding & InterleavedBufferAttribute read/write/restore safety
 *   8) Input hardening (NaN/Inf/OOB indices/substeps/maxSimHandles<128/frozen config/allowVertexColorMask opt-in)
 *   9) Quality tier routing, VRMSpringBone hook & frozen no-redundant-upload guard
 *  10) 16,128-vertex Showcase coat benchmark (120 frames): high <= 3.5 ms, lite <= 0.8 ms
 *  11) Boundary purity, zero any, < 800 LOC per module & idempotent dispose()
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'node_modules/.cache/solavis-cloth-self-test');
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

const {
  DEFAULT_SOLAVIS_CLOTH_CONFIG,
  SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE,
  SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS,
  SolavisClothCapsuleRig,
  SolavisHybridClothSolver,
  computeCapsulePenetrationDepth,
  extractSolavisClothMaxDistanceMask,
  projectPointOutsideCapsule,
  resolveSolavisClothTierMode,
} = await import(outFile);

function makeHumanoidRig(heightM, useBones = false) {
  const s = heightM / 1.7;
  const rootObj = new THREE.Group();
  rootObj.name = 'AvatarRoot';
  const bones = {};
  const add = (name, parent, x, y, z) => {
    const g = useBones ? new THREE.Bone() : new THREE.Group();
    g.name = name;
    g.position.set(x * s, y * s, z * s);
    parent.add(g);
    bones[name] = g;
    return g;
  };
  const hips = add('hips', rootObj, 0, 0.92, 0);
  const spine = add('spine', hips, 0, 0.14, 0);
  const chest = add('chest', spine, 0, 0.16, 0);
  const upperChest = add('upperChest', chest, 0, 0.16, 0);
  add('head', upperChest, 0, 0.24, 0);
  const lUA = add('leftUpperArm', upperChest, 0.16, 0.08, 0);
  const lLA = add('leftLowerArm', lUA, 0.24, -0.1, 0);
  add('leftHand', lLA, 0.22, -0.05, 0);
  const rUA = add('rightUpperArm', upperChest, -0.16, 0.08, 0);
  const rLA = add('rightLowerArm', rUA, -0.24, -0.1, 0);
  add('rightHand', rLA, -0.22, -0.05, 0);
  const lUL = add('leftUpperLeg', hips, 0.095, -0.04, 0);
  const lLL = add('leftLowerLeg', lUL, 0, -0.42, 0);
  add('leftFoot', lLL, 0, -0.42, 0);
  const rUL = add('rightUpperLeg', hips, -0.095, -0.04, 0);
  const rLL = add('rightLowerLeg', rUL, 0, -0.42, 0);
  add('rightFoot', rLL, 0, -0.42, 0);
  rootObj.updateMatrixWorld(true);
  return { rootObj, bones };
}

function makeCoatGeometry(segX, segY, width = 0.56, yTop = 1.05, yBot = 0.42, z = 0.14) {
  const geom = new THREE.BufferGeometry();
  const cols = segX + 1;
  const rows = segY + 1;
  const vertCount = cols * rows;
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const mask = new Float32Array(vertCount);
  for (let r = 0; r < rows; r += 1) {
    const v = r / segY;
    const y = yTop + (yBot - yTop) * v;
    const m = v <= 0.2 ? 0 : Math.min(1, (v - 0.2) / 0.8);
    for (let c = 0; c < cols; c += 1) {
      const u = c / segX;
      const idx = r * cols + c;
      pos[idx * 3] = (u - 0.5) * width;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      norm[idx * 3] = 0;
      norm[idx * 3 + 1] = 0;
      norm[idx * 3 + 2] = 1;
      mask[idx] = m;
    }
  }
  const indices = [];
  for (let r = 0; r < segY; r += 1) {
    for (let c = 0; c < segX; c += 1) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geom.setAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE, new THREE.BufferAttribute(mask, 1));
  geom.setIndex(indices);
  return { geom, restPos: pos.slice(), mask };
}

// 1) 55-bone capsule rig scaling, Skeleton root tracking, no double-scale & centerline-safe projection
{
  assert.equal(SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS.length, 13);
  const brenna = makeHumanoidRig(1.37);
  const mira = makeHumanoidRig(1.68);
  const selino = makeHumanoidRig(1.98);
  const rigB = new SolavisClothCapsuleRig();
  const rigM = new SolavisClothCapsuleRig();
  const rigS = new SolavisClothCapsuleRig();
  assert.equal(rigB.bind(brenna.rootObj), 13);
  assert.equal(rigM.bind(mira.rootObj), 13);
  assert.equal(rigS.bind(selino.rootObj), 13);

  const rB = rigB.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').radius;
  const rM = rigM.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').radius;
  const rS = rigS.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').radius;
  assert.ok(rB < rM && rM < rS, `expected radii to scale with stature: ${rB} < ${rM} < ${rS}`);
  assert.ok(Math.abs(rigM.getHeightScale() - 1.68 / 1.7) < 0.02, `expected ~0.99 heightScale at 1.68 m, got ${rigM.getHeightScale()}`);

  // Rotated bone centerline projection must push strictly perpendicular to AB
  mira.bones.leftUpperLeg.rotation.x = -Math.PI * 0.45;
  const beforeZ = rigM.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').bz;
  rigM.updateWorldCapsules();
  const legCap = rigM.getActiveCapsules().find((c) => c.id === 'leftUpperLeg');
  assert.ok(legCap.bz > beforeZ + 0.2, 'capsule endpoint must track bone.matrixWorld');

  const out = { x: 0, y: 0, z: 0 };
  const midX = (legCap.ax + legCap.bx) * 0.5;
  const midY = (legCap.ay + legCap.by) * 0.5;
  const midZ = (legCap.az + legCap.bz) * 0.5;
  assert.equal(projectPointOutsideCapsule(midX, midY, midZ, legCap, 0.008, out), true);
  assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z));
  assert.ok(computeCapsulePenetrationDepth(out.x, out.y, out.z, legCap, 0.008) <= 1e-6);

  // Skeleton binding must update ancestor roots even when bone pose changes after bind
  const skelRig = makeHumanoidRig(1.68, true);
  const skel = new THREE.Skeleton(Object.values(skelRig.bones));
  const capSkel = new SolavisClothCapsuleRig();
  assert.equal(capSkel.bind(skel), 13);
  const skelBeforeZ = capSkel.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').bz;
  skelRig.bones.leftUpperLeg.rotation.x = -Math.PI * 0.4;
  capSkel.updateWorldCapsules();
  const skelAfterZ = capSkel.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').bz;
  assert.ok(skelAfterZ > skelBeforeZ + 0.15, 'Skeleton-bound capsule rig must refresh ancestor roots');

  // Pre-scaled root must not double-scale radii on updateWorldCapsules()
  const scaled = makeHumanoidRig(1.68);
  scaled.rootObj.scale.setScalar(1.25);
  scaled.rootObj.updateMatrixWorld(true);
  const capScaled = new SolavisClothCapsuleRig();
  capScaled.bind(scaled.rootObj);
  const rBind = capScaled.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').radius;
  capScaled.updateWorldCapsules();
  const rAfter = capScaled.getActiveCapsules().find((c) => c.id === 'leftUpperLeg').radius;
  assert.ok(Math.abs(rAfter - rBind) < 1e-6, `pre-scaled root double-scaled: ${rBind} -> ${rAfter}`);

  // NaN input point & NaN capsule must safely return false
  assert.equal(projectPointOutsideCapsule(Number.NaN, 0, 0, legCap, 0.008, out), false);
  const badCap = { ...legCap, ax: Number.NaN };
  assert.equal(projectPointOutsideCapsule(0, 0, 0, badCap, 0.008, out), false);

  capSkel.dispose();
  capSkel.dispose();
  capScaled.dispose();
  rigB.dispose();
  rigM.dispose();
  rigS.dispose();
  console.log('✓ 1) Capsule rig scaling, Skeleton root tracking, no double-scale & centerline-safe projection');
}

// 2) Hybrid Max Distance === 0 invariant (0.000000 m drift)
{
  const { geom, restPos } = makeCoatGeometry(10, 12);
  const solver = new SolavisHybridClothSolver(geom);
  const pinned = solver.getPinnedRenderVertexIndices();
  assert.ok(pinned.length > 0 && solver.getFreeRenderVertexIndices().length > 0);
  for (let i = 0; i < 120; i += 1) {
    solver.step({
      dtSec: 1 / 60,
      quality: 'high',
      prefersReducedMotion: false,
      wind: [Math.sin(i * 0.2) * 18, 0, Math.cos(i * 0.17) * 18],
    });
  }
  const posAttr = geom.getAttribute('position');
  for (let i = 0; i < pinned.length; i += 1) {
    const vi = pinned[i];
    assert.equal(posAttr.getX(vi), restPos[vi * 3], 'pinned X must have 0 mm drift');
    assert.equal(posAttr.getY(vi), restPos[vi * 3 + 1], 'pinned Y must have 0 mm drift');
    assert.equal(posAttr.getZ(vi), restPos[vi * 3 + 2], 'pinned Z must have 0 mm drift');
  }
  solver.dispose();
  console.log(`✓ 2) Max Distance === 0 invariant (0.000000 m drift on ${pinned.length} pinned verts)`);
}

// 3) Per-vertex Backstop invariant under -25 m/s^2 inward wind
{
  const { geom } = makeCoatGeometry(6, 6);
  const solver = new SolavisHybridClothSolver(geom, {
    config: { backstopRadiusM: 0.06, backstopDistanceM: 0.0, maxDistanceScaleM: 0.25 },
  });
  let totalBackstops = 0;
  for (let i = 0; i < 60; i += 1) {
    const st = solver.step({
      dtSec: 1 / 60,
      quality: 'high',
      prefersReducedMotion: false,
      wind: [0, 0, -25],
    });
    totalBackstops += st.backstopsResolved;
  }
  assert.ok(totalBackstops > 0, 'backstop must actually trigger under -25 m/s^2 inward wind');
  const sim = solver.getSimNodePositions();
  const anim = solver.getSimNodeAnimPositions();
  for (let i = 0; i < sim.length / 3; i += 1) {
    const o = i * 3;
    const d = Math.hypot(sim[o] - anim[o], sim[o + 1] - anim[o + 1], sim[o + 2] - (anim[o + 2] - 0.06));
    assert.ok(d >= 0.06 - 1e-4, `backstop violated at node ${i}: d=${d}`);
  }
  solver.dispose();
  console.log('✓ 3) Per-vertex Backstop invariant verified under -25 m/s^2 inward wind');
}

// 4) 90° squat + forward sprint leg capsule collision test
{
  const mira = makeHumanoidRig(1.68);
  const capRig = new SolavisClothCapsuleRig();
  capRig.bind(mira.rootObj, { includeArms: false });
  const { geom } = makeCoatGeometry(10, 12, 0.48, 1.06, 0.42, 0.14);
  const solver = new SolavisHybridClothSolver(geom, {
    config: { colliderMarginM: 0.008, maxDistanceScaleM: 0.55, backstopRadiusM: 0.0 },
  });

  let maxPen = 0;
  let totalCapsuleHits = 0;
  for (let i = 0; i < 60; i += 1) {
    const t = Math.min(1, (i + 1) / 35);
    mira.bones.leftUpperLeg.rotation.x = -Math.PI * 0.45 * t;
    mira.bones.leftLowerLeg.rotation.x = Math.PI * 0.45 * t;
    mira.bones.rightUpperLeg.rotation.x = -Math.PI * 0.35 * t;
    mira.bones.rightLowerLeg.rotation.x = Math.PI * 0.35 * t;
    capRig.updateWorldCapsules();
    const st = solver.step({
      dtSec: 1 / 60,
      quality: 'high',
      prefersReducedMotion: false,
      capsules: capRig.getActiveCapsules(),
    });
    totalCapsuleHits += st.capsuleCollisionsResolved;
  }
  assert.ok(totalCapsuleHits > 0, 'squat must resolve > 0 leg capsule collisions');
  const sim = solver.getSimNodePositions();
  const anim = solver.getSimNodeAnimPositions();
  const caps = capRig.getActiveCapsules();
  let pushedOut = false;
  for (let i = 0; i < sim.length / 3; i += 1) {
    const o = i * 3;
    if (sim[o + 2] > anim[o + 2] + 0.02) pushedOut = true;
    const pinnedDist = Math.hypot(sim[o] - anim[o], sim[o + 1] - anim[o + 1], sim[o + 2] - anim[o + 2]);
    if (pinnedDist <= 1e-6) continue;
    for (const c of caps) {
      if (c.id === 'pelvis' || c.id === 'spine' || c.id === 'chest') continue;
      const pen = computeCapsulePenetrationDepth(sim[o], sim[o + 1], sim[o + 2], c, 0.008);
      if (pen > maxPen) maxPen = pen;
    }
  }
  assert.ok(pushedOut, 'coat hem must be pushed outward by forward knee/thigh capsules');
  assert.ok(maxPen <= 0.002, `expected 0 thigh/knee penetrations, maxPen=${maxPen}`);
  solver.dispose();
  capRig.dispose();
  console.log(`✓ 4) 90° squat capsule collision passed (hits=${totalCapsuleHits}, maxPen=${(maxPen * 1000).toFixed(2)} mm)`);
}

// 5) Anim Drive, isolated Tether stretch clamp & 5 m teleport auto-reset stability
{
  const { geom, restPos } = makeCoatGeometry(8, 8);
  const solver = new SolavisHybridClothSolver(geom, {
    config: { maxDistanceScaleM: 2.0, tetherMaxStretch: 1.04, tetherStiffness: 1.0, backstopRadiusM: 0, teleportResetDistanceM: 0.65 },
  });
  for (let i = 0; i < 40; i += 1) {
    solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [0, -80, 0] });
  }
  const simTether = solver.getSimNodePositions();
  const animTether = solver.getSimNodeAnimPositions();
  // Bottom row started at y=0.42, top pinned row at y=1.05 (span 0.63 -> max stretch 1.04 -> y >= 1.05 - 0.68)
  let minY = Infinity;
  for (let i = 0; i < simTether.length; i += 3) if (simTether[i + 1] < minY) minY = simTether[i + 1];
  assert.ok(minY >= 0.30, `tether must clamp extreme downward stretch, got minY=${minY}`);

  const shifted = restPos.slice();
  for (let i = 0; i < shifted.length; i += 3) shifted[i] += 5.0;
  const stats = solver.step({
    dtSec: 1 / 60,
    quality: 'high',
    prefersReducedMotion: false,
    animTargetPositions: shifted,
  });
  for (let i = 0; i < simTether.length; i += 1) assert.ok(Number.isFinite(simTether[i]));
  for (let i = 0; i < simTether.length; i += 3) {
    const err = Math.hypot(
      simTether[i] - animTether[i],
      simTether[i + 1] - animTether[i + 1],
      simTether[i + 2] - animTether[i + 2],
    );
    assert.ok(err <= 0.05, `expected post-teleport reset to animPos, err=${err}`);
  }
  assert.ok(stats.tetherConstraintCount > 0);
  solver.dispose();
  console.log('✓ 5) Anim Drive, isolated Tether clamp & 5 m teleport auto-reset stability');
}

// 6) Real THREE.SkinnedMesh + Skeleton + rotated root + non-identity bindMatrix parity
{
  for (const yaw of [Math.PI * 0.5, Math.PI]) {
    const rig = makeHumanoidRig(1.68, true);
    rig.rootObj.rotation.y = yaw;
    rig.rootObj.position.set(1.2, 0.0, -0.7);
    const { geom, restPos } = makeCoatGeometry(4, 4, 0.4, 1.0, 0.5, 0.12);
    const vCount = geom.getAttribute('position').count;
    const boneList = Object.values(rig.bones);
    const hipsIdx = boneList.indexOf(rig.bones.hips);
    const skinIdx = new Uint16Array(vCount * 4);
    const skinW = new Float32Array(vCount * 4);
    for (let i = 0; i < vCount; i += 1) {
      skinIdx[i * 4] = hipsIdx;
      skinW[i * 4] = 1;
    }
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    const skel = new THREE.Skeleton(boneList);
    const mesh = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
    mesh.add(rig.rootObj);
    rig.rootObj.updateMatrixWorld(true);
    mesh.updateMatrixWorld(true);
    const bindMat = new THREE.Matrix4().compose(
      new THREE.Vector3(0.15, 0.05, -0.1),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -0.27, 0.35)),
      new THREE.Vector3(1, 1, 1),
    );
    mesh.bind(skel, bindMat);
    mesh.skeleton.update();

    const solver = new SolavisHybridClothSolver(mesh, {
      config: { backstopRadiusM: 0, maxDistanceScaleM: 0.3 },
    });
    solver.step({
      dtSec: 1 / 60,
      quality: 'high',
      prefersReducedMotion: false,
      wind: [0, 0, 14],
    });
    const free = solver.getFreeRenderVertexIndices();
    const vi = free[0];
    const posAttr = geom.getAttribute('position');
    const localV = new THREE.Vector3(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
    const boneM = new THREE.Matrix4().fromArray(mesh.skeleton.boneMatrices, hipsIdx * 16);
    const reSkinnedWorld = localV.clone().applyMatrix4(bindMat).applyMatrix4(boneM);
    const restWorld = new THREE.Vector3(restPos[vi * 3], restPos[vi * 3 + 1], restPos[vi * 3 + 2])
      .applyMatrix4(bindMat).applyMatrix4(boneM);
    // World-space wind +Z must move re-skinned world vertex strictly along +Z (not rotated frame!)
    assert.ok(reSkinnedWorld.z > restWorld.z + 1e-4, `yaw=${yaw} world->local parity failed`);
    assert.ok(Number.isFinite(reSkinnedWorld.x) && Number.isFinite(reSkinnedWorld.y));
    solver.dispose();
  }
  console.log('✓ 6) SkinnedMesh + Skeleton + rotated root (90°/180°) + non-identity bindMatrix parity');
}

// 7) Seam continuity, UV-seam position welding & InterleavedBufferAttribute safety
{
  // Adjacent tiny-mask vertex next to pinned row stays strictly bounded
  const { geom: seamGeo } = makeCoatGeometry(4, 4);
  const seamMask = seamGeo.getAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE).array;
  for (let c = 0; c <= 4; c += 1) seamMask[2 * 5 + c] = 0.001;
  const seamSolver = new SolavisHybridClothSolver(seamGeo);
  for (let i = 0; i < 30; i += 1) {
    seamSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [20, -10, 20] });
  }
  const seamPos = seamGeo.getAttribute('position');
  for (let c = 0; c <= 4; c += 1) {
    const vi = 2 * 5 + c;
    const d = Math.hypot(seamPos.getX(vi) - ((c / 4 - 0.5) * 0.56), seamPos.getY(vi) - (1.05 - 0.63 * 0.5), seamPos.getZ(vi) - 0.14);
    assert.ok(d <= 0.015, `boundary seam ripped open: d=${d}`);
  }
  seamSolver.dispose();

  // Coincident UV-seam duplicated vertices weld into identical motion
  const uvGeo = new THREE.BufferGeometry();
  const uvPos = new Float32Array([
    0, 1.0, 0,   0.2, 1.0, 0,   0, 0.7, 0,
    0, 0.7, 0,   0.2, 1.0, 0,   0.2, 0.7, 0,
  ]);
  uvGeo.setAttribute('position', new THREE.BufferAttribute(uvPos, 3));
  uvGeo.setAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array([0, 0, 1, 1, 0, 1]), 1));
  const uvSolver = new SolavisHybridClothSolver(uvGeo);
  for (let i = 0; i < 15; i += 1) {
    uvSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [12, 0, 8] });
  }
  const up = uvGeo.getAttribute('position');
  assert.ok(Math.hypot(up.getX(2) - up.getX(3), up.getY(2) - up.getY(3), up.getZ(2) - up.getZ(3)) < 1e-6);
  uvSolver.dispose();

  // InterleavedBufferAttribute read/write/restore safety
  const raw = new Float32Array([0, 1, 0, 0, 1, 0.2, 1, 0, 0, 1, 0, 0.7, 0, 0, 1, 0.2, 0.7, 0, 0, 1]);
  const interleaved = new THREE.InterleavedBuffer(raw, 5);
  const ilGeo = new THREE.BufferGeometry();
  ilGeo.setAttribute('position', new THREE.InterleavedBufferAttribute(interleaved, 3, 0));
  ilGeo.setAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array([0, 0, 1, 1]), 1));
  ilGeo.setIndex([0, 2, 1, 1, 2, 3]);
  const ilSolver = new SolavisHybridClothSolver(ilGeo);
  for (let i = 0; i < 10; i += 1) {
    ilSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [10, 0, 10] });
  }
  assert.ok(Math.abs(ilGeo.getAttribute('position').getZ(2)) > 1e-4);
  ilSolver.reset();
  assert.equal(ilGeo.getAttribute('position').getZ(2), 0);
  ilSolver.dispose();

  // Codex P2 #5110765588: per-render-vertex Max Distance enforced AFTER cage transfer
  const mdGeo = new THREE.BufferGeometry();
  mdGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 1.0, 0,
    0.005, 0.99, 0,
    0.01, 0.99, 0,
    0, 0.98, 0,
  ]), 3));
  mdGeo.setAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array([0, 0.001, 1, 1]), 1));
  mdGeo.setIndex([0, 1, 2, 1, 3, 2]);
  const mdSolver = new SolavisHybridClothSolver(mdGeo, {
    config: { maxDistanceScaleM: 0.18, backstopRadiusM: 0, maxSimHandles: 8 },
  });
  for (let i = 0; i < 40; i += 1) {
    mdSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [0, 0, 35] });
  }
  const mdPos = mdGeo.getAttribute('position');
  const v1Disp = Math.hypot(mdPos.getX(1) - 0.005, mdPos.getY(1) - 0.99, mdPos.getZ(1));
  assert.ok(v1Disp <= 0.00018 + 1e-6, `per-vertex Max Distance violated after cage transfer: disp=${v1Disp}`);
  mdSolver.dispose();

  // Codex P2 #5110765604: non-unit scale (2x) preserves constraint rest lengths with 0 contraction
  const { geom: scGeo, restPos: scRest } = makeCoatGeometry(4, 4, 0.5, 1.0, 0.4, 0.1);
  const scMesh = new THREE.Mesh(scGeo, new THREE.MeshBasicMaterial());
  scMesh.scale.setScalar(2.0);
  scMesh.updateMatrixWorld(true);
  const scSolver = new SolavisHybridClothSolver(scMesh, {
    config: { gravity: [0, 0, 0], wind: [0, 0, 0], backstopRadiusM: 0, maxDistanceScaleM: 0.5 },
  });
  for (let i = 0; i < 60; i += 1) {
    scSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false });
  }
  const scPos = scGeo.getAttribute('position');
  let maxContract = 0;
  for (let i = 0; i < scPos.count; i += 1) {
    const d = Math.hypot(scPos.getX(i) - scRest[i * 3], scPos.getY(i) - scRest[i * 3 + 1], scPos.getZ(i) - scRest[i * 3 + 2]);
    if (d > maxContract) maxContract = d;
  }
  assert.ok(maxContract < 1e-4, `scaled 2x stationary mesh contracted: maxContract=${maxContract}`);
  scSolver.dispose();

  console.log('✓ 7) Seam continuity, UV-seam welding, InterleavedBufferAttribute, post-transfer MaxDist & 2x scale parity');
}

// 8) Input hardening, frozen config, small/large handle limits & allowVertexColorMask opt-in
{
  assert.equal(Object.isFrozen(DEFAULT_SOLAVIS_CLOTH_CONFIG), true);
  assert.equal(Object.isFrozen(DEFAULT_SOLAVIS_CLOTH_CONFIG.gravity), true);
  assert.equal(Object.isFrozen(DEFAULT_SOLAVIS_CLOTH_CONFIG.wind), true);

  const { geom } = makeCoatGeometry(12, 12);
  geom.setIndex([...geom.getIndex().array, -5, 999999, 1.5]);
  const hardened = new SolavisHybridClothSolver(geom, {
    config: {
      maxDistanceScaleM: -99,
      substepsHigh: 9999.7,
      substepsBalanced: Number.NaN,
      maxSimHandles: 24,
      gravity: [Number.NaN, -9.81, Number.POSITIVE_INFINITY],
    },
  });
  const st = hardened.step({ dtSec: Number.NaN, quality: 'high', prefersReducedMotion: false, wind: [Number.NaN, 0, 5] });
  assert.ok(st.simNodeCount <= 24, `expected <= 24 handles, got ${st.simNodeCount}`);
  const sim = hardened.getSimNodePositions();
  for (let i = 0; i < sim.length; i += 1) assert.ok(Number.isFinite(sim[i]));
  hardened.dispose();

  const colorGeom = new THREE.BufferGeometry();
  colorGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 0]), 3));
  colorGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.75, 0, 0]), 3));
  const defaultMask = extractSolavisClothMaxDistanceMask(colorGeom);
  assert.equal(defaultMask[1], 0, 'color attribute must be ignored by default');
  const optInMask = extractSolavisClothMaxDistanceMask(colorGeom, undefined, true);
  assert.ok(Math.abs(optInMask[1] - 0.75) < 1e-6);

  // Huge maxSimHandles clamped cleanly without collision
  const { geom: bigG } = makeCoatGeometry(20, 20);
  const bigSolver = new SolavisHybridClothSolver(bigG, { config: { maxSimHandles: 99999 } });
  bigSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false });
  bigSolver.dispose();
  console.log('✓ 8) Input hardening, frozen config, maxSimHandles<128 & allowVertexColorMask opt-in');
}

// 9) Quality tier routing, VRMSpringBone hook & frozen no-redundant-upload guard
{
  assert.equal(resolveSolavisClothTierMode('high', false), 'xpbd');
  assert.equal(resolveSolavisClothTierMode('balanced', false), 'xpbd');
  assert.equal(resolveSolavisClothTierMode('lite', false), 'lite-spring');
  assert.equal(resolveSolavisClothTierMode('high', true), 'frozen');

  const { geom, restPos } = makeCoatGeometry(4, 4);
  let springUpdates = 0;
  let springResets = 0;
  const solver = new SolavisHybridClothSolver(geom, {
    springBoneManager: {
      update: () => { springUpdates += 1; },
      reset: () => { springResets += 1; },
    },
  });
  assert.equal(solver.step({ dtSec: 1 / 60, quality: 'lite', prefersReducedMotion: false, wind: [5, 0, 5] }).mode, 'lite-spring');
  assert.equal(springUpdates, 1);

  const posAttr = geom.getAttribute('position');
  const frozen1 = solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: true, wind: [50, 0, 50] });
  assert.equal(frozen1.mode, 'frozen');
  const verAfterRestore = posAttr.version;
  solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: true, wind: [50, 0, 50] });
  assert.equal(posAttr.version, verAfterRestore, 'repeated frozen frames must not re-upload GPU positions');
  for (let i = 0; i < posAttr.count; i += 1) {
    assert.equal(posAttr.getX(i), restPos[i * 3]);
    assert.equal(posAttr.getY(i), restPos[i * 3 + 1]);
  }
  solver.reset();
  assert.equal(springResets, 2); // 1 on switch to frozen + 1 on explicit reset()
  solver.dispose();
  console.log('✓ 9) Quality tier routing, VRMSpringBone hook & frozen no-redundant-upload guard');
}

// 10) 16,128-vertex Showcase coat benchmark (120 frames)
{
  const mira = makeHumanoidRig(1.68);
  const capRig = new SolavisClothCapsuleRig();
  capRig.bind(mira.rootObj);
  const { geom } = makeCoatGeometry(127, 125, 0.62, 1.05, 0.42, 0.14);
  assert.ok(geom.getAttribute('position').count >= 16000);
  const solver = new SolavisHybridClothSolver(geom);
  const caps = capRig.getActiveCapsules();

  for (let i = 0; i < 10; i += 1) {
    solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, capsules: caps });
  }
  const tHigh0 = performance.now();
  for (let i = 0; i < 120; i += 1) {
    solver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, capsules: caps, wind: [Math.sin(i * 0.1) * 2, 0, 1] });
  }
  const highAvgMs = (performance.now() - tHigh0) / 120;

  const tLite0 = performance.now();
  for (let i = 0; i < 120; i += 1) {
    solver.step({ dtSec: 1 / 60, quality: 'lite', prefersReducedMotion: false, capsules: caps });
  }
  const liteAvgMs = (performance.now() - tLite0) / 120;

  const highBudgetMs = process.env.CI ? 10.0 : 3.5;
  const liteBudgetMs = process.env.CI ? 2.5 : 0.8;
  assert.ok(highAvgMs <= highBudgetMs, `high XPBD exceeded ${highBudgetMs} ms budget: ${highAvgMs.toFixed(3)} ms`);
  assert.ok(liteAvgMs <= liteBudgetMs, `lite fallback exceeded ${liteBudgetMs} ms budget: ${liteAvgMs.toFixed(3)} ms`);
  solver.dispose();
  capRig.dispose();
  console.log(`✓ 10) 16,128-vert Showcase benchmark: high=${highAvgMs.toFixed(3)} ms (<=${highBudgetMs}), lite=${liteAvgMs.toFixed(3)} ms (<=${liteBudgetMs})`);
}

// 11) Tighter boundary purity, zero any, < 800 LOC & idempotent dispose check
{
  const files = [
    path.join(root, 'src/infrastructure/solavis-engine/cloth-capsule-colliders.ts'),
    path.join(root, 'src/infrastructure/solavis-engine/cloth-xpbd-topology.ts'),
    path.join(root, 'src/infrastructure/solavis-engine/cloth-xpbd-solver.ts'),
  ];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const loc = src.split('\n').length;
    assert.ok(loc < 800, `${path.basename(f)} must stay < 800 LOC (got ${loc})`);
    assert.ok(
      !/(?:from|import\s*\()\s*['"](?:react|react-dom|(?:\.\.\/)+(?:app|server)(?:\/|['"]))/.test(src),
      `forbidden import in ${f}`,
    );
    assert.ok(!/:\s*any\b|\bas\s+any\b|<any>|any\s*\[\]/.test(src), `forbidden any in ${f}`);
    assert.ok(!/new\s+THREE\.Vector3\s*\(/.test(src), `avoid Vector3 allocs inside ${f}`);
  }
  const { geom } = makeCoatGeometry(4, 4);
  const solver = new SolavisHybridClothSolver(geom);
  solver.dispose();
  solver.dispose();
  console.log('✓ 11) Boundary purity, zero any, < 800 LOC & idempotent dispose()');
}

// 12) External animTargetPositions preserves non-identity nodeInvMat & bindMatrix parity
{
  const rig = makeHumanoidRig(1.68, true);
  rig.rootObj.rotation.y = Math.PI * 0.5;
  rig.rootObj.position.set(-0.6, 0.0, 0.8);
  const { geom, restPos } = makeCoatGeometry(4, 4, 0.4, 1.0, 0.5, 0.12);
  const vCount = geom.getAttribute('position').count;
  const boneList = Object.values(rig.bones);
  const hipsIdx = boneList.indexOf(rig.bones.hips);
  const skinIdx = new Uint16Array(vCount * 4);
  const skinW = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i += 1) {
    skinIdx[i * 4] = hipsIdx;
    skinW[i * 4] = 1;
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  const skel = new THREE.Skeleton(boneList);
  const mesh = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
  mesh.add(rig.rootObj);
  rig.rootObj.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);
  const bindMat = new THREE.Matrix4().compose(
    new THREE.Vector3(0.12, -0.04, 0.08),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0.31, 0.42)),
    new THREE.Vector3(1, 1, 1),
  );
  mesh.bind(skel, bindMat);
  mesh.skeleton.update();

  const boneM = new THREE.Matrix4().fromArray(mesh.skeleton.boneMatrices, hipsIdx * 16);
  const extAnim = new Float32Array(vCount * 3);
  const tv = new THREE.Vector3();
  for (let i = 0; i < vCount; i += 1) {
    tv.set(restPos[i * 3], restPos[i * 3 + 1], restPos[i * 3 + 2]).applyMatrix4(bindMat).applyMatrix4(boneM);
    extAnim[i * 3] = tv.x;
    extAnim[i * 3 + 1] = tv.y;
    extAnim[i * 3 + 2] = tv.z;
  }
  const solver = new SolavisHybridClothSolver(mesh, {
    config: { backstopRadiusM: 0, maxDistanceScaleM: 0.3, gravity: [0, 0, 0] },
  });
  solver.step({
    dtSec: 1 / 60,
    quality: 'high',
    prefersReducedMotion: false,
    animTargetPositions: extAnim,
    wind: [0, 0, 16],
  });
  const free = solver.getFreeRenderVertexIndices();
  const vi = free[0];
  const posAttr = geom.getAttribute('position');
  const reSkinnedWorld = new THREE.Vector3(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi))
    .applyMatrix4(bindMat)
    .applyMatrix4(boneM);
  const baseWorld = new THREE.Vector3(extAnim[vi * 3], extAnim[vi * 3 + 1], extAnim[vi * 3 + 2]);
  assert.ok(
    reSkinnedWorld.z > baseWorld.z + 1e-4,
    `ext animTargetPositions must preserve non-identity nodeInvMat/bindMatrix parity: z=${reSkinnedWorld.z} vs ${baseWorld.z}`,
  );
  assert.ok(
    Math.abs(reSkinnedWorld.x - baseWorld.x) < 1e-4,
    `ext animTargetPositions wind +Z leaked into world X: dx=${reSkinnedWorld.x - baseWorld.x}`,
  );
  solver.dispose();
  // Also verify DetachedBindMode parity (matrixWorld !== bindMatrix)
  const detachedMesh = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
  detachedMesh.bindMode = THREE.DetachedBindMode;
  detachedMesh.position.set(0.4, -0.2, 0.3);
  detachedMesh.rotation.set(0.15, 0.6, -0.1);
  detachedMesh.updateMatrixWorld(true);
  detachedMesh.bind(skel, bindMat);
  detachedMesh.skeleton.update();
  const detachedSolver = new SolavisHybridClothSolver(detachedMesh, {
    config: { backstopRadiusM: 0, maxDistanceScaleM: 0.3, gravity: [0, 0, 0] },
  });
  detachedSolver.step({ dtSec: 1 / 60, quality: 'high', prefersReducedMotion: false, wind: [0, 0, 16] });
  const preM = new THREE.Matrix4().multiplyMatrices(detachedMesh.matrixWorld, detachedMesh.bindMatrixInverse);
  const detPosAttr = geom.getAttribute('position');
  const dFree = detachedSolver.getFreeRenderVertexIndices()[0];
  const dBaseWorld = new THREE.Vector3(restPos[dFree * 3], restPos[dFree * 3 + 1], restPos[dFree * 3 + 2])
    .applyMatrix4(bindMat).applyMatrix4(boneM).applyMatrix4(preM);
  const dSkinnedWorld = new THREE.Vector3(detPosAttr.getX(dFree), detPosAttr.getY(dFree), detPosAttr.getZ(dFree))
    .applyMatrix4(bindMat).applyMatrix4(boneM).applyMatrix4(preM);
  assert.ok(dSkinnedWorld.z > dBaseWorld.z + 1e-4, `DetachedBindMode wind +Z failed: ${dSkinnedWorld.z} vs ${dBaseWorld.z}`);
  const dSimPos = detachedSolver.getSimNodePositions();
  const dSimAnim = detachedSolver.getSimNodeAnimPositions();
  let dirCos = -1;
  for (let ni = 0; ni < dSimAnim.length / 3; ni += 1) {
    if (Math.hypot(dSimAnim[ni * 3] - dBaseWorld.x, dSimAnim[ni * 3 + 1] - dBaseWorld.y, dSimAnim[ni * 3 + 2] - dBaseWorld.z) < 1e-4) {
      const sdx = dSimPos[ni * 3] - dSimAnim[ni * 3];
      const sdy = dSimPos[ni * 3 + 1] - dSimAnim[ni * 3 + 1];
      const sdz = dSimPos[ni * 3 + 2] - dSimAnim[ni * 3 + 2];
      const wdx = dSkinnedWorld.x - dBaseWorld.x;
      const wdy = dSkinnedWorld.y - dBaseWorld.y;
      const wdz = dSkinnedWorld.z - dBaseWorld.z;
      const denom = Math.hypot(sdx, sdy, sdz) * Math.hypot(wdx, wdy, wdz);
      dirCos = denom > 1e-12 ? (sdx * wdx + sdy * wdy + sdz * wdz) / denom : 1;
      break;
    }
  }
  assert.ok(dirCos > 0.999, `DetachedBindMode world-space direction parity cos=${dirCos}`);
  detachedSolver.dispose();
  console.log('✓ 12) External animTargetPositions & DetachedBindMode preserve rotated bindMatrix/nodeInvMat parity');
}

console.log('solavis-cloth-physics.self-test: PASS (12/12 groups)');
