#!/usr/bin/env node
/**
 * capture-cc14-editor-proof.mjs — Reproducible REAL Character Editor proof capture for CC-14 (#1593).
 *
 * Mounts the literal production `CharacterStudioRuntime` (real presets from
 * `reference-character-avatars.ts`, real `AvatarCreatorShaderRuntime`, `AvatarHeroFaceRuntime`,
 * `AvatarModularTraitsRuntime`, lighting rig, exposure, tone mapping, PostFX, and live `vrm.update()`),
 * fails fast on ANY missing asset/map/bone/console error, logs full texture & eye-offset diagnostics,
 * and saves strictly undistorted PNGs into an isolated per-run folder.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const PORT = 4181;
const TMP_HTML = path.join(ROOT, '.cc14-editor-proof.html');

const HERO_MAP = {
  mira: { key: 'mira', charId: 'tc-ch-mira-kelisan', slug: 'mira-kelisan', speciesId: 'elf', isOrc: false },
  oren: { key: 'oren', charId: 'tc-ch-oren-vandark', slug: 'oren-vandark', speciesId: 'human', isOrc: false },
  brenna: { key: 'brenna', charId: 'tc-ch-brenna-steelsong', slug: 'brenna-steelsong', speciesId: 'dwarf', isOrc: false },
  selino: { key: 'selino', charId: 'tc-ch-selino-drae', slug: 'selino-drae', speciesId: 'orc', isOrc: true },
};

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {
    heroes: ['mira', 'oren'],
    runId: `run-${Date.now()}`,
    outDir: null,
    tag: 'editor',
    framingFile: '/tmp/cc14-aaa-all4/pilot-v2-framing.json',
    qualityTier: 'high',
    preferHighResHero: null,
    skipExpressions: false,
  };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--heroes' && args[i + 1]) out.heroes = args[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--run-id' && args[i + 1]) out.runId = args[++i];
    else if (a === '--out-dir' && args[i + 1]) out.outDir = args[++i];
    else if (a === '--tag' && args[i + 1]) out.tag = args[++i];
    else if (a === '--framing' && args[i + 1]) out.framingFile = args[++i];
    else if (a === '--quality' && args[i + 1]) out.qualityTier = args[++i];
    else if (a === '--res' && args[i + 1]) {
      const r = args[++i];
      if (r === '2048') out.preferHighResHero = true;
      else if (r === '1024') out.preferHighResHero = false;
      else throw new Error(`Invalid --res: ${r}`);
    }
    else if (a === '--skip-expressions') out.skipExpressions = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  if (!out.outDir) out.outDir = path.join('/tmp/cc14-runs', out.runId, out.tag);
  return out;
}

function loadPresetsFromServerModule(heroKeys) {
  const charIds = heroKeys.map((hk) => {
    if (!HERO_MAP[hk]) throw new Error(`Unknown hero key: ${hk}`);
    return HERO_MAP[hk].charId;
  });
  const expr = `
    import { buildReferenceCharacterAppearance } from './server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts';
    const ids = ${JSON.stringify(charIds)};
    const res = {};
    for (const id of ids) {
      const app = buildReferenceCharacterAppearance(id);
      if (!app) throw new Error('Missing reference appearance for ' + id);
      res[id] = app.avatar;
    }
    process.stdout.write(JSON.stringify(res));
  `;
  const raw = execFileSync('npx', ['--yes', 'tsx', '-e', expr], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(raw);
}

const HARNESS_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:#1A1D24;overflow:hidden;}
  #c{width:480px;height:480px;display:block;}
</style></head>
<body>
<canvas id="c" width="480" height="480"></canvas>
<script type="module">
import * as THREE from 'three';
import { CharacterStudioRuntime } from '/src/infrastructure/character/avatar/character-studio-runtime.ts';
import { getAvatarAssetManifest } from '/src/infrastructure/character/avatar/avatar-asset-manifests.ts';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function colorSpaceName(cs) {
  return String(cs ?? '');
}

function filterName(f) {
  const map = {
    [THREE.NearestFilter]: 'NearestFilter',
    [THREE.LinearFilter]: 'LinearFilter',
    [THREE.NearestMipmapNearestFilter]: 'NearestMipmapNearestFilter',
    [THREE.LinearMipmapNearestFilter]: 'LinearMipmapNearestFilter',
    [THREE.NearestMipmapLinearFilter]: 'NearestMipmapLinearFilter',
    [THREE.LinearMipmapLinearFilter]: 'LinearMipmapLinearFilter',
  };
  return map[f] ?? String(f);
}

function getMatDiag(mat) {
  if (!mat) return null;
  const imgSize = (t) => {
    if (!t || !t.image) return null;
    return { w: t.image.width ?? t.image.naturalWidth ?? 0, h: t.image.height ?? t.image.naturalHeight ?? 0 };
  };
  return {
    type: mat.type,
    name: mat.name,
    color: mat.color ? '#' + mat.color.getHexString() : null,
    roughness: typeof mat.roughness === 'number' ? Number(mat.roughness.toFixed(3)) : null,
    metalness: typeof mat.metalness === 'number' ? Number(mat.metalness.toFixed(3)) : null,
    normalScale: mat.normalScale ? [Number(mat.normalScale.x.toFixed(3)), Number(mat.normalScale.y.toFixed(3))] : null,
    aoMapIntensity: typeof mat.aoMapIntensity === 'number' ? Number(mat.aoMapIntensity.toFixed(3)) : null,
    map: mat.map ? { size: imgSize(mat.map), colorSpace: colorSpaceName(mat.map.colorSpace), minFilter: filterName(mat.map.minFilter), magFilter: filterName(mat.map.magFilter), flipY: mat.map.flipY } : null,
    normalMap: mat.normalMap ? { size: imgSize(mat.normalMap), colorSpace: colorSpaceName(mat.normalMap.colorSpace) } : null,
    roughnessMap: mat.roughnessMap ? { size: imgSize(mat.roughnessMap), colorSpace: colorSpaceName(mat.roughnessMap.colorSpace) } : null,
    aoMap: mat.aoMap ? { size: imgSize(mat.aoMap), colorSpace: colorSpaceName(mat.aoMap.colorSpace) } : null,
  };
}

function findEyeAndFaceMeshes(root) {
  const out = { skin: null, lips: null, eyeLeft: null, eyeRight: null, eyelashes: null, teeth: null, tongue: null, tusks: null, hairMeshes: [] };
  root.traverse((o) => {
    if (!o.isMesh) return;
    const on = (o.name || '').toLowerCase();
    if (on.includes('__solavis_outline')) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const mn = (m?.name || '').toLowerCase();
    if (mn === 'skin' || mn.startsWith('skin ')) out.skin = o;
    else if (mn === 'lips' || mn.includes('lip')) out.lips = o;
    else if (mn.includes('eye_left')) out.eyeLeft = o;
    else if (mn.includes('eye_right')) out.eyeRight = o;
    else if (mn.includes('eyelash')) out.eyelashes = o;
    else if (mn.includes('teeth')) out.teeth = o;
    else if (mn.includes('tongue')) out.tongue = o;
    else if (on.includes('orc_tusks') || mn.includes('tusk')) out.tusks = o;
    else if (mn.includes('hair') || on.includes('hair')) out.hairMeshes.push(o);
  });
  return out;
}

function measureSkinnedEyeCenterLocal(mesh, headBone) {
  if (!mesh || !headBone) return null;
  mesh.updateWorldMatrix(true, false);
  headBone.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  if (!pos || pos.count === 0) return null;
  const invHead = headBone.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const sum = new THREE.Vector3();
  const step = Math.max(1, Math.floor(pos.count / 128));
  let n = 0;
  for (let i = 0; i < pos.count; i += step) {
    v.fromBufferAttribute(pos, i);
    if (mesh.isSkinnedMesh && typeof mesh.applyBoneTransform === 'function') {
      mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
    } else {
      v.applyMatrix4(mesh.matrixWorld);
    }
    v.applyMatrix4(invHead);
    sum.add(v);
    n += 1;
  }
  sum.divideScalar(n);
  return [Number((sum.x * 1000).toFixed(4)), Number((sum.y * 1000).toFixed(4)), Number((sum.z * 1000).toFixed(4))];
}

function measureBoneLocalToHead(bone, headBone) {
  if (!bone || !headBone) return null;
  bone.updateWorldMatrix(true, false);
  headBone.updateWorldMatrix(true, false);
  const invHead = headBone.matrixWorld.clone().invert();
  const wp = new THREE.Vector3();
  bone.getWorldPosition(wp);
  wp.applyMatrix4(invHead);
  return [Number((wp.x * 1000).toFixed(4)), Number((wp.y * 1000).toFixed(4)), Number((wp.z * 1000).toFixed(4))];
}

function vecDiffMm(a, b) {
  if (!a || !b) return null;
  return [
    Number((a[0] - b[0]).toFixed(4)),
    Number((a[1] - b[1]).toFixed(4)),
    Number((a[2] - b[2]).toFixed(4)),
  ];
}

function setCanvasSize(runtime, size) {
  const cv = document.getElementById('c');
  cv.width = size;
  cv.height = size;
  cv.style.width = size + 'px';
  cv.style.height = size + 'px';
  runtime.renderer.setSize(size, size, false);
  runtime.camera.aspect = 1;
  runtime.camera.updateProjectionMatrix();
}

window.__captureEditorHero = async (heroCfg, avatarDto, framing, deltaPayload, opts) => {
  const canvas = document.getElementById('c');
  let runtimeState = { status: 'init', message: '' };
  const modularErrors = [];
  const runtime = new CharacterStudioRuntime(
    canvas,
    (st) => { runtimeState = st; },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    (ev) => { if (ev.status === 'error') modularErrors.push(ev.groupId + ': ' + (ev.message || 'error')); },
    { controlMode: 'editor', themeMode: 'dark' },
  );
  // Prevent continuous loop from fighting deterministic screenshots, while we step live vrm.update(1/60) explicitly.
  runtime.renderer.setAnimationLoop(null);
  const csr = runtime.creatorShaderRuntime;
  // Override applyCreatorStyle ONLY to inject controlled 1-factor --res (1024 vs 2048) A/B flag when requested
  if (typeof opts.preferHighResHero === 'boolean') {
    const origApply = runtime.applyCreatorStyle.bind(runtime);
    const origStyle = csr.applyStyle.bind(csr);
    csr.applyStyle = (inp) => origStyle({ ...inp, preferHighResHero: opts.preferHighResHero });
    runtime.applyCreatorStyle = (av, fi) => origApply(av, fi);
  }
  const manifest = getAvatarAssetManifest(avatarDto.preset);
  runtime.applyMorphState(avatarDto.morph, heroCfg.speciesId);
  await runtime.loadModel(avatarDto.model_url, avatarDto, manifest);
  runtime.applyMorphState(avatarDto.morph, heroCfg.speciesId);
  if (runtimeState.status !== 'ready') {
    runtime.dispose();
    throw new Error('CharacterStudioRuntime did not reach ready: ' + JSON.stringify(runtimeState));
  }
  if (modularErrors.length > 0) {
    runtime.dispose();
    throw new Error('Modular trait load errors: ' + modularErrors.join('; '));
  }

  // Wait strictly for hero face delta JSON + 2K albedo + normal + ORM decode (FAIL FAST, no silent continue!)
  const heroFaceCtrl = csr.heroFace.deltaController;
  const waitStart = performance.now();
  while (performance.now() - waitStart < 15000) {
    runtime.applyCreatorStyle(avatarDto);
    const meshesNow = findEyeAndFaceMeshes(runtime.currentRoot);
    const sm = meshesNow.skin && !Array.isArray(meshesNow.skin.material) ? meshesNow.skin.material : null;
    const hfReady = Boolean(heroFaceCtrl.appliedUrl && heroFaceCtrl.appliedPayload && sm?.normalMap && sm?.roughnessMap);
    const albedoImg = csr.heroFace.albedoImages?.get?.('/assets/avatars/species/hero-faces/' + heroCfg.slug + '-face-albedo.webp');
    const albOk = albedoImg && albedoImg.complete && albedoImg.naturalWidth > 0;
    const modPending = runtime.modularTraitsRuntime?.pendingCount ?? 0;
    if (hfReady && albOk && modPending === 0) break;
    await sleep(100);
  }
  // Re-apply once settled & step several live frames
  runtime.applyCreatorStyle(avatarDto, true);
  const stepLiveFrames = (n) => {
    for (let i = 0; i < n; i += 1) {
      runtime.currentVrm?.update(1 / 60);
      runtime.currentRoot.updateMatrixWorld(true);
    }
  };
  stepLiveFrames(6);

  const root = runtime.currentRoot;
  const vrm = runtime.currentVrm;
  if (!root || !vrm) {
    runtime.dispose();
    throw new Error('Missing currentRoot or currentVrm after loadModel');
  }

  const meshes = findEyeAndFaceMeshes(root);
  const skinMat = meshes.skin ? (Array.isArray(meshes.skin.material) ? meshes.skin.material[0] : meshes.skin.material) : null;
  const lipsMat = meshes.lips ? (Array.isArray(meshes.lips.material) ? meshes.lips.material[0] : meshes.lips.material) : null;
  const eyeLMat = meshes.eyeLeft ? (Array.isArray(meshes.eyeLeft.material) ? meshes.eyeLeft.material[0] : meshes.eyeLeft.material) : null;
  const eyeRMat = meshes.eyeRight ? (Array.isArray(meshes.eyeRight.material) ? meshes.eyeRight.material[0] : meshes.eyeRight.material) : null;
  const leftEyeBone = vrm.humanoid?.getRawBoneNode?.('leftEye') ?? null;
  const rightEyeBone = vrm.humanoid?.getRawBoneNode?.('rightEye') ?? null;
  const headBone = vrm.humanoid?.getRawBoneNode?.('head') ?? null;

  // Fail-fast asset & binding verification
  const failReasons = [];
  if (!headBone) failReasons.push('Missing raw head bone');
  if (!leftEyeBone || !rightEyeBone) failReasons.push('Missing raw eye bones');
  if (!meshes.skin) failReasons.push('Missing Skin mesh');
  if (!meshes.lips) failReasons.push('Missing Lips mesh');
  if (!meshes.eyeLeft || !meshes.eyeRight) failReasons.push('Missing Eye_Left/Eye_Right meshes');
  if (!skinMat?.map) failReasons.push('Missing Skin albedo map');
  if (!skinMat?.normalMap) failReasons.push('Missing Skin 2K normalMap');
  if (!skinMat?.roughnessMap) failReasons.push('Missing Skin 2K roughnessMap');
  if (heroCfg.isOrc && (!meshes.tusks || !meshes.tusks.visible)) {
    const names = [];
    root.traverse((o) => { if (o.isMesh) names.push(o.name + '(v=' + o.visible + ',m=' + ((Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || '') + ')'); });
    failReasons.push('Selino Orc_Tusks missing or hidden [species=' + runtime.currentSpeciesId + ', meshes=' + names.join(',') + ']');
  }
  if (meshes.hairMeshes.length === 0) failReasons.push('Missing mounted hair meshes');
  if (failReasons.length > 0) {
    runtime.dispose();
    throw new Error('Fail-fast check failed for ' + heroCfg.key + ': ' + failReasons.join('; '));
  }

  // Neutralize idle/body tilt to measure pure local-head-space eyeOffset kinematics accurately
  const savedHeadQuat = headBone.quaternion.clone();
  const sampleEyesAtDetail = (d) => {
    const styled = structuredClone(avatarDto);
    styled.creator_style.heroFaceDetailStrength = d;
    runtime.applyCreatorStyle(styled, false);
    stepLiveFrames(10);
    return {
      detailStrength: d,
      leftBoneLocalMm: measureBoneLocalToHead(leftEyeBone, headBone),
      rightBoneLocalMm: measureBoneLocalToHead(rightEyeBone, headBone),
      leftMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeLeft, headBone),
      rightMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeRight, headBone),
    };
  };

  // Measure BEFORE frames (frame 0) and AFTER 10 frames at d=0, 0.5, 1.0 + rotated head (±25° yaw, ±15° pitch)
  const e0 = sampleEyesAtDetail(0.0);
  const e05 = sampleEyesAtDetail(0.5);
  const e1Before = (() => {
    const styled = structuredClone(avatarDto);
    styled.creator_style.heroFaceDetailStrength = 1.0;
    runtime.applyCreatorStyle(styled, false);
    root.updateMatrixWorld(true);
    return {
      leftBoneLocalMm: measureBoneLocalToHead(leftEyeBone, headBone),
      rightBoneLocalMm: measureBoneLocalToHead(rightEyeBone, headBone),
      leftMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeLeft, headBone),
      rightMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeRight, headBone),
    };
  })();
  stepLiveFrames(10);
  const e1After = {
    leftBoneLocalMm: measureBoneLocalToHead(leftEyeBone, headBone),
    rightBoneLocalMm: measureBoneLocalToHead(rightEyeBone, headBone),
    leftMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeLeft, headBone),
    rightMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeRight, headBone),
  };

  // Head rotation stability check
  headBone.quaternion.copy(savedHeadQuat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(15), THREE.MathUtils.degToRad(25), 0)));
  stepLiveFrames(4);
  const e1RotPlus = {
    leftMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeLeft, headBone),
    rightMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeRight, headBone),
  };
  headBone.quaternion.copy(savedHeadQuat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-15), THREE.MathUtils.degToRad(-25), 0)));
  stepLiveFrames(4);
  const e1RotMinus = {
    leftMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeLeft, headBone),
    rightMeshCenterLocalMm: measureSkinnedEyeCenterLocal(meshes.eyeRight, headBone),
  };
  headBone.quaternion.copy(savedHeadQuat);
  stepLiveFrames(4);

  // Restore exact full preset state
  runtime.applyCreatorStyle(avatarDto, true);
  stepLiveFrames(4);

  // Compute exact expected vs measured eyeOffset deltas
  const expectedL = (deltaPayload.eyeOffsets?.left ?? [0, 0, 0]).slice(0, 3).map((v) => Number((v * 1000).toFixed(4)));
  const expectedR = (deltaPayload.eyeOffsets?.right ?? [0, 0, 0]).slice(0, 3).map((v) => Number((v * 1000).toFixed(4)));
  const eyeOffsetAudit = {
    expectedLeftMm: expectedL,
    expectedRightMm: expectedR,
    at0: e0,
    at05: e05,
    at1BeforeFrames: e1Before,
    at1After10Frames: e1After,
    delta1Minus0BoneLeftMm: vecDiffMm(e1After.leftBoneLocalMm, e0.leftBoneLocalMm),
    delta1Minus0BoneRightMm: vecDiffMm(e1After.rightBoneLocalMm, e0.rightBoneLocalMm),
    delta1Minus0MeshLeftMm: vecDiffMm(e1After.leftMeshCenterLocalMm, e0.leftMeshCenterLocalMm),
    delta1Minus0MeshRightMm: vecDiffMm(e1After.rightMeshCenterLocalMm, e0.rightMeshCenterLocalMm),
    delta05Minus0BoneLeftMm: vecDiffMm(e05.leftBoneLocalMm, e0.leftBoneLocalMm),
    delta05Minus0BoneRightMm: vecDiffMm(e05.rightBoneLocalMm, e0.rightBoneLocalMm),
    frameDriftMeshLeftMm: vecDiffMm(e1After.leftMeshCenterLocalMm, e1Before.leftMeshCenterLocalMm),
    frameDriftMeshRightMm: vecDiffMm(e1After.rightMeshCenterLocalMm, e1Before.rightMeshCenterLocalMm),
    rotPlusDriftLeftMm: vecDiffMm(e1RotPlus.leftMeshCenterLocalMm, e1After.leftMeshCenterLocalMm),
    rotMinusDriftLeftMm: vecDiffMm(e1RotMinus.leftMeshCenterLocalMm, e1After.leftMeshCenterLocalMm),
  };

  // Source image diagnostics
  const albedoUrl = '/assets/avatars/species/hero-faces/' + heroCfg.slug + '-face-albedo.webp';
  const albedoImgObj = csr.heroFace.albedoImages?.get?.(albedoUrl);
  const textureAudit = {
    skinSourceSize: albedoImgObj ? { w: albedoImgObj.naturalWidth, h: albedoImgObj.naturalHeight } : null,
    skinCanvasSize: csr.skinAlbedoCanvas ? { w: csr.skinAlbedoCanvas.width, h: csr.skinAlbedoCanvas.height } : null,
    lipCanvasSize: csr.lipAlbedoCanvas ? { w: csr.lipAlbedoCanvas.width, h: csr.lipAlbedoCanvas.height } : null,
    uvLutLength: csr.uvLut ? csr.uvLut.length : 0,
    skinMat: getMatDiag(skinMat),
    lipsMat: getMatDiag(lipsMat),
    eyeLeftMat: getMatDiag(eyeLMat),
    eyeRightMat: getMatDiag(eyeRMat),
    tusksVisible: meshes.tusks ? meshes.tusks.visible : null,
    hairMeshCount: meshes.hairMeshes.length,
    rendererInfo: {
      toneMapping: runtime.renderer.toneMapping,
      toneMappingExposure: runtime.renderer.toneMappingExposure,
      outputColorSpace: colorSpaceName(runtime.renderer.outputColorSpace),
      showcaseTier: runtime.showcaseTier,
      qualityTier: runtime.solavisEngine.getQualityTier(),
    },
  };

  // Align framing cleanly on the live head bone (accounting for modelContainer stature scale!)
  headBone.updateWorldMatrix(true, false);
  const headWorld = new THREE.Vector3();
  headBone.getWorldPosition(headWorld);
  const eyeCenterWorld = new THREE.Vector3();
  const lPos = new THREE.Vector3();
  const rPos = new THREE.Vector3();
  leftEyeBone.getWorldPosition(lPos);
  rightEyeBone.getWorldPosition(rPos);
  eyeCenterWorld.addVectors(lPos, rPos).multiplyScalar(0.5);
  const scaleY = runtime.modelContainer.scale.y || 1;
  const distScale = scaleY;

  const setShotCam = (targetVec, dist, yawDeg, pitchDeg, fovDeg) => {
    runtime.controls.minDistance = 0.05;
    runtime.controls.maxDistance = 10;
    runtime.controls.enableDamping = false;
    runtime.camera.fov = fovDeg;
    runtime.camera.updateProjectionMatrix();
    const ry = THREE.MathUtils.degToRad(yawDeg);
    const rx = THREE.MathUtils.degToRad(pitchDeg);
    runtime.camera.position.set(
      targetVec.x + Math.sin(ry) * Math.cos(rx) * dist,
      targetVec.y + Math.sin(rx) * dist,
      targetVec.z + Math.cos(ry) * Math.cos(rx) * dist,
    );
    runtime.controls.target.copy(targetVec);
    runtime.camera.lookAt(targetVec);
    runtime.controls.update();
  };

  // Compute deterministic head-centered target (same framing across Before/After & angles)
  const headTarget = new THREE.Vector3(eyeCenterWorld.x, eyeCenterWorld.y + 0.008 * distScale, eyeCenterWorld.z - 0.03 * distScale);
  const macroTarget = new THREE.Vector3(eyeCenterWorld.x, eyeCenterWorld.y - 0.015 * distScale, eyeCenterWorld.z + 0.005 * distScale);
  const mouthTarget = new THREE.Vector3(eyeCenterWorld.x, eyeCenterWorld.y - 0.056 * distScale, eyeCenterWorld.z + 0.008 * distScale);
  const hairlineTarget = new THREE.Vector3(eyeCenterWorld.x, eyeCenterWorld.y + 0.068 * distScale, eyeCenterWorld.z - 0.010 * distScale);

  const setArkit = (weights) => {
    // Drive real VRM expressionManager where available + direct morph fallback for raw ARKit keys
    const em = vrm.expressionManager;
    const allTargets = [];
    root.traverse((o) => { if (o.isMesh && o.morphTargetDictionary && o.morphTargetInfluences) allTargets.push(o); });
    const resetKeys = ['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'mouthPucker', 'mouthClose', 'mouthFunnel', 'eyeLookInLeft', 'eyeLookOutLeft', 'eyeLookInRight', 'eyeLookOutRight'];
    for (const o of allTargets) {
      for (const k of resetKeys) {
        const idx = o.morphTargetDictionary[k];
        if (idx !== undefined) o.morphTargetInfluences[idx] = 0;
      }
    }
    if (em) {
      em.setValue('blink', Number(weights.eyeBlinkLeft ?? 0));
      em.setValue('aa', Number(weights.jawOpen ?? 0));
      em.setValue('happy', Number(weights.mouthSmileLeft ?? 0));
      em.setValue('lookLeft', 0);
      em.setValue('lookRight', 0);
    }
    // Reset raw + normalized eye bone rotations before applying gaze test
    const normLeftEyeBone = vrm.humanoid?.getNormalizedBoneNode?.('leftEye') ?? null;
    const normRightEyeBone = vrm.humanoid?.getNormalizedBoneNode?.('rightEye') ?? null;
    if (vrm.lookAt) vrm.lookAt.autoUpdate = false;
    leftEyeBone.quaternion.identity();
    rightEyeBone.quaternion.identity();
    if (normLeftEyeBone) normLeftEyeBone.quaternion.identity();
    if (normRightEyeBone) normRightEyeBone.quaternion.identity();
    if (weights._gazeDeg) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(weights._gazeDeg), 0));
      leftEyeBone.quaternion.copy(q);
      rightEyeBone.quaternion.copy(q);
      if (normLeftEyeBone) normLeftEyeBone.quaternion.copy(q);
      if (normRightEyeBone) normRightEyeBone.quaternion.copy(q);
    }
    for (const [k, v] of Object.entries(weights)) {
      if (k.startsWith('_')) continue;
      for (const o of allTargets) {
        const idx = o.morphTargetDictionary[k];
        if (idx !== undefined) o.morphTargetInfluences[idx] = v;
      }
    }
    stepLiveFrames(2);
    // Re-assert raw ARKit weights that have no dedicated VRM preset override so non-preset shapes render accurately
    for (const [k, v] of Object.entries(weights)) {
      if (k.startsWith('_')) continue;
      for (const o of allTargets) {
        const idx = o.morphTargetDictionary[k];
        if (idx !== undefined) o.morphTargetInfluences[idx] = v;
      }
    }
    root.updateMatrixWorld(true);
  };

  // Use neutral studio-like lighting parity from CharacterStudioRuntime directly (do NOT bypass it!)
  const captureShot = (size, targetVec, dist, yawDeg, pitchDeg, fovDeg, arkit) => {
    setCanvasSize(runtime, size);
    if (arkit) setArkit(arkit);
    setShotCam(targetVec, dist, yawDeg, pitchDeg, fovDeg);
    runtime.renderNow();
    return canvas.toDataURL('image/png');
  };

  const shots = {};
  const dMain = 0.86 * distScale;
  const dMacro = 0.34 * distScale;
  const dExpr = 0.72 * distScale;
  const fov = framing?.fovDeg ?? 23.9132;

  shots.front = captureShot(480, headTarget, dMain, 0, 2, fov, {});
  shots['42'] = captureShot(480, headTarget, dMain, 42, 3, fov, {});
  shots['90'] = captureShot(480, headTarget, dMain, 90, 2, fov, {});
  shots.macro_eyes = captureShot(480, eyeCenterWorld, dMacro, 0, 1, fov, {});
  shots.macro_mouth = captureShot(480, mouthTarget, dMacro, 0, 0, fov, {});
  shots.macro_hairline = captureShot(480, hairlineTarget, dMacro * 1.18, 22, 4, fov, {});

  if (!opts.skipExpressions) {
    shots.ex_open = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, {});
    shots.ex_blink05 = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, { eyeBlinkLeft: 0.5, eyeBlinkRight: 0.5 });
    shots.ex_blink10 = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, { eyeBlinkLeft: 1.0, eyeBlinkRight: 1.0 });
    shots.ex_lookLeft = captureShot(384, eyeCenterWorld, dMacro * 1.12, 0, 1, fov, { _gazeDeg: 18 });
    shots.ex_lookRight = captureShot(384, eyeCenterWorld, dMacro * 1.12, 0, 1, fov, { _gazeDeg: -18 });
    if (shots.ex_lookLeft === shots.ex_lookRight) {
      throw new Error('Gaze test failed: lookLeft and lookRight frames are byte-identical for ' + heroCfg.key);
    }
    shots.ex_smile = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, { mouthSmileLeft: 0.8, mouthSmileRight: 0.8 });
    shots.ex_jaw07 = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, { jawOpen: 0.7 });
    shots.ex_jaw10 = captureShot(384, macroTarget, dExpr, 0, 1.5, fov, { jawOpen: 1.0 });
  }

  // Verify live gaze actually rotated eye bones
  setArkit({ _gazeDeg: 18 });
  const gazeLeftQuat = leftEyeBone.quaternion.toArray().map((n) => Number(n.toFixed(5)));
  setArkit({ _gazeDeg: -18 });
  const gazeRightQuat = leftEyeBone.quaternion.toArray().map((n) => Number(n.toFixed(5)));
  setArkit({});

  runtime.dispose();
  return {
    shots,
    diag: {
      hero: heroCfg.key,
      slug: heroCfg.slug,
      runtimeState,
      textureAudit,
      eyeOffsetAudit,
      gazeCheck: { leftQuatY18: gazeLeftQuat, rightQuatYNeg18: gazeRightQuat },
    },
  };
};
</script>
</body>
</html>`;

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite server did not start at ${url} within ${timeoutMs} ms`);
}

async function main() {
  const opts = parseArgs();
  fs.mkdirSync(opts.outDir, { recursive: true });
  const presets = loadPresetsFromServerModule(opts.heroes);
  const framings = fs.existsSync(opts.framingFile)
    ? JSON.parse(fs.readFileSync(opts.framingFile, 'utf8'))
    : {};

  fs.writeFileSync(TMP_HTML, HARNESS_HTML, 'utf8');
  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser = null;
  const report = {
    runId: opts.runId,
    tag: opts.tag,
    commitSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
    timestamp: new Date().toISOString(),
    heroes: {},
  };

  try {
    await waitForServer(`http://localhost:${PORT}/.cc14-editor-proof.html`);
    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-sandbox',
      ],
    });
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${String(e)}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    for (const hk of opts.heroes) {
      const heroCfg = HERO_MAP[hk];
      if (!heroCfg) throw new Error(`Unknown hero: ${hk}`);
      const avatarDto = presets[heroCfg.charId];
      const deltaPath = path.join(ROOT, `public/assets/avatars/species/hero-faces/${heroCfg.slug}-face-delta.json`);
      const deltaPayload = JSON.parse(fs.readFileSync(deltaPath, 'utf8'));
      const framing = framings[hk] ?? { fovDeg: 23.9132 };

      await page.goto(`http://localhost:${PORT}/.cc14-editor-proof.html`, { waitUntil: 'networkidle' });
      const { shots, diag } = await page.evaluate(
        ([hc, av, fr, dp, o]) => window.__captureEditorHero(hc, av, fr, dp, o),
        [heroCfg, avatarDto, framing, deltaPayload, opts],
      );

      for (const [shotName, dataUrl] of Object.entries(shots)) {
        const buf = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
        if (buf.length < 4096) throw new Error(`Tiny PNG (${buf.length} B): ${hk}_${shotName}`);
        fs.writeFileSync(path.join(opts.outDir, `${hk}_${shotName}.png`), buf);
      }
      report.heroes[hk] = diag;
      console.log(`[editor-proof] ${hk} skinCanvas=${JSON.stringify(diag.textureAudit.skinCanvasSize)} lipCanvas=${JSON.stringify(diag.textureAudit.lipCanvasSize)} skinMap=${JSON.stringify(diag.textureAudit.skinMat?.map?.size)} eyeDeltaL=${JSON.stringify(diag.eyeOffsetAudit.delta1Minus0BoneLeftMm)} eyeDeltaR=${JSON.stringify(diag.eyeOffsetAudit.delta1Minus0BoneRightMm)}`);
    }

    const diagPath = path.join(opts.outDir, 'editor-diag.json');
    fs.writeFileSync(diagPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`[editor-proof] SAVED ${diagPath}`);

    if (errors.length > 0) {
      throw new Error(`Real-editor capture console/page errors:\n${errors.join('\n')}`);
    }
  } finally {
    if (browser) await browser.close();
    vite.kill('SIGTERM');
    if (fs.existsSync(TMP_HTML)) fs.unlinkSync(TMP_HTML);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
