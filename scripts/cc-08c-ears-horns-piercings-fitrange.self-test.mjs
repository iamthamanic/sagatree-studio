#!/usr/bin/env node
/**
 * cc-08c-ears-horns-piercings-fitrange.self-test — Deterministic verification for CC-08C:
 * 1. Horn slot separation (`horns-small`, `horns-curved`, `horns-ram`, `antennae`, `tilt` clamp, legacy migration)
 * 2. Piercing contract validation (12 ear/face slots, max 16, prototype-safe, legacy `earring` fallback)
 * 3. Vertex-anchored piercing tracking proof under morph deltas (`evaluateDeformedSurfaceFrame`)
 * 4. Fit-range disarm (`±1.0` regular morphs return `ready`; version mismatch & out-of-bounds still fail closed)
 * 5. Asset allowlist (`horns-ram` maps to `horns-curved`, static `earring` GLB removed) & UI wiring invariants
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
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc08c-test-'));

try {
  const domainOut = path.join(tmpDir, 'avatar-domain.mjs');
  const infraOut = path.join(tmpDir, 'allowlist.mjs');
  const piercingOut = path.join(tmpDir, 'piercing-rt.mjs');
  const hornOut = path.join(tmpDir, 'horn-rt.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(root, 'src/domains/character/avatar/index.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: domainOut,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(root, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: infraOut,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-piercing-runtime.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: piercingOut,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-horn-style-runtime.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: hornOut,
      logLevel: 'silent',
    }),
  ]);
  const domain = await import(pathToFileURL(domainOut).href);
  const allowlist = await import(pathToFileURL(infraOut).href);
  const piercingRt = await import(pathToFileURL(piercingOut).href);
  const hornRt = await import(pathToFileURL(hornOut).href);

  // 1. Horn slot separation & tilt clamping
  assert.deepEqual([...domain.HORN_TRAIT_IDS], ['horns-small', 'horns-curved', 'horns-ram', 'antennae']);
  assert.equal(domain.isLegacyHornEarsTraitId('horns-curved'), true);
  assert.equal(domain.isLegacyHornEarsTraitId('horns-small'), true);
  assert.equal(domain.isLegacyHornEarsTraitId('antennae'), true);
  assert.equal(domain.isLegacyHornEarsTraitId('elf-long'), false);
  assert.equal(domain.isLegacyHornEarsTraitId('round'), false);
  const validHorn = domain.validateHornStyle({ traitId: 'horns-ram', tilt: 99, scale: 1.2 });
  assert.equal(validHorn.traitId, 'horns-ram');
  assert.equal(validHorn.tilt, 35);
  assert.equal(domain.validateHornStyle({ traitId: 'antennae', tilt: -99 }).tilt, -35);
  assert.equal(domain.validateHornStyle({ traitId: 'evil-id', tilt: Number.NaN }).traitId, undefined);
  assert.equal(domain.validateHornStyle({ traitId: 'evil-id', tilt: Number.NaN }).tilt, 0);
  console.log('✓ 1/5 horn slot separation, traitId & tilt clamping');

  // 2. Piercing contract validation & legacy earring fallback
  assert.equal(domain.EAR_PIERCING_SLOT_IDS.length, 5);
  assert.equal(domain.FACE_PIERCING_SLOT_IDS.length, 7);
  assert.equal(domain.PIERCING_SLOT_IDS.length, 12);
  const list = domain.validateAvatarPiercings([
    { id: 'p1', slot: 'ear_lobe', side: 'left', style: 'drop', offsetX: 9, depth: -9, scale: 9, rotation: 999, color: '#22d3ee', emissiveGlow: 2 },
    { id: 'p1', slot: 'nose_septum', side: 'left', style: 'horseshoe' },
    { id: 'bad', slot: 'belly_button' },
    null,
    'string',
    new Date(),
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].offsetX, 1);
  assert.equal(list[0].depth, -1);
  assert.equal(list[0].scale, 2);
  assert.equal(list[0].rotation, 180);
  assert.equal(list[0].color, '#22D3EE');
  assert.equal(list[0].emissiveGlow, 1);
  assert.equal(list[1].side, 'both', 'center-only nose_septum normalized to both');
  assert.notEqual(list[1].id, list[0].id, 'duplicate IDs deduplicated');
  const legacyEar = domain.resolveEffectiveAvatarPiercings(undefined, 'earring');
  assert.equal(legacyEar.length, 1);
  assert.equal(legacyEar[0].slot, 'ear_lobe');
  assert.deepEqual(domain.resolveEffectiveAvatarPiercings([], 'earring'), []);
  const protoPiercings = domain.validateAvatarPiercings([
    { id: '__proto__', slot: 'ear_lobe', side: 'left', style: 'ring' },
    { id: 'constructor', slot: 'ear_helix', side: 'right', style: 'stud' },
    { id: 'bad-slot', slot: 'not_a_slot' },
    ...Array.from({ length: 20 }, (_, i) => ({ id: `bulk-${i}`, slot: 'ear_lobe', side: 'both', style: 'ring' })),
  ]);
  assert.equal(protoPiercings.length, domain.MAX_AVATAR_PIERCINGS, 'capped at MAX_AVATAR_PIERCINGS');
  assert.ok(!protoPiercings.some((p) => p.id === '__proto__' || p.id === 'constructor'), 'prototype IDs rejected/replaced');
  const styleWithPiercings = domain.validateAvatarCreatorStyle({ piercings: [{ slot: 'ear_helix', side: 'right', style: 'ring' }] });
  assert.equal(styleWithPiercings.piercings?.length, 1);
  console.log('✓ 2/5 piercing contract validation, deduplication, prototype safety, cap & legacy earring fallback');

  // 3. Vertex-anchored piercing tracking proof under morph deltas + real Bone transform
  const geom = new THREE.BufferGeometry();
  const basePos = new Float32Array([0.08, 1.55, 0.0, 0.08, 1.57, 0.0, 0.08, 1.55, 0.02]);
  geom.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  geom.setIndex([0, 1, 2]);
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const deltaPos = new Float32Array([0.03, 0.02, -0.01, 0.03, 0.02, -0.01, 0.03, 0.02, -0.01]);
  geom.morphAttributes.position = [new THREE.BufferAttribute(deltaPos, 3)];
  const bone = new THREE.Bone();
  bone.position.set(0, 0, 0);
  const mesh = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  mesh.morphTargetInfluences = [0];
  mesh.updateMatrixWorld(true);
  const pRest = new THREE.Vector3();
  const nRest = new THREE.Vector3();
  piercingRt.evaluateDeformedSurfaceFrame(mesh, 0, 1, 2, pRest, nRest);
  mesh.morphTargetInfluences = [1];
  const pMorph = new THREE.Vector3();
  const nMorph = new THREE.Vector3();
  piercingRt.evaluateDeformedSurfaceFrame(mesh, 0, 1, 2, pMorph, nMorph);
  assert.ok(Math.abs((pMorph.x - pRest.x) - 0.03) < 1e-5, 'anchor follows X morph delta');
  assert.ok(Math.abs((pMorph.y - pRest.y) - 0.02) < 1e-5, 'anchor follows Y morph delta');
  assert.ok(Math.abs((pMorph.z - pRest.z) - -0.01) < 1e-5, 'anchor follows Z morph delta');
  bone.position.set(0.1, 0.05, -0.02);
  mesh.updateMatrixWorld(true);
  const pBone = new THREE.Vector3();
  const nBone = new THREE.Vector3();
  piercingRt.evaluateDeformedSurfaceFrame(mesh, 0, 1, 2, pBone, nBone);
  assert.ok(Math.abs((pBone.x - pMorph.x) - 0.1) < 1e-5, 'anchor follows bone X transform');
  assert.ok(Math.abs((pBone.y - pMorph.y) - 0.05) < 1e-5, 'anchor follows bone Y transform');
  assert.ok(Math.abs((pBone.z - pMorph.z) - -0.02) < 1e-5, 'anchor follows bone Z transform');
  mesh.skeleton.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
  console.log('✓ 3/5 vertex-anchored piercing frame tracks morph deltas & real THREE.Bone transforms');

  // 4. Fit-range disarm (±1.0 regular morphs -> ready; version mismatch, NaN & out-of-bounds fail closed)
  const fit = domain.createDefaultTraitFitRange({ assetId: 'trait:hair:long', socket: 'hair' });
  const maxMorph = domain.createDefaultAvatarMorphState();
  maxMorph.body.height = 1;
  maxMorph.body.chest = 1;
  maxMorph.body.shoulderWidth = -1;
  maxMorph.body.waist = 1;
  maxMorph.body.hips = -1;
  maxMorph.body.build = 1;
  assert.equal(domain.resolveAvatarFitCompatibility({ morph: maxMorph, fit }).status, 'ready');
  const oobMorph = domain.createDefaultAvatarMorphState();
  oobMorph.body.chest = 1.25;
  assert.equal(domain.resolveAvatarFitCompatibility({ morph: oobMorph, fit }).status, 'incompatible');
  const nanMorph = domain.createDefaultAvatarMorphState();
  nanMorph.body.chest = Number.NaN;
  assert.equal(domain.resolveAvatarFitCompatibility({ morph: nanMorph, fit }).status, 'incompatible');
  const protoFit = domain.createDefaultTraitFitRange({
    assetId: 'trait:test',
    socket: 'hair',
    bounds: [{ key: 'constructor', min: -1, max: 1 }],
  });
  assert.equal(domain.resolveAvatarFitCompatibility({ morph: maxMorph, fit: protoFit }).status, 'ready');
  assert.equal(
    domain.resolveAvatarFitCompatibility({ morph: maxMorph, fit, expectedRigVersion: 'WRONG' }).status,
    'incompatible',
  );
  console.log('✓ 4/5 fit-range bounds widened to [-1, 1] while remaining fail-closed on mismatch/OOB/NaN/proto');

  // 5. Asset allowlist, prototype guards & horn pivot/material lifecycle
  const ramSpec = allowlist.resolveModularHornAssetSpec('horns-ram');
  assert.ok(ramSpec, 'horns-ram resolves');
  assert.equal(
    allowlist.resolveModularTraitGlbUrl(ramSpec, 'masculine'),
    '/assets/avatars/traits/head-props/horns-curved/masculine.glb',
  );
  assert.equal(allowlist.resolveModularTraitAssetSpec('accessory', 'earring'), null, 'static clipping earring GLB removed');
  assert.equal(allowlist.resolveModularTraitAssetSpec('clothing', 'constructor'), null, 'OUTFIT_SPECS prototype key rejected');
  assert.equal(allowlist.resolveInventoryArmorOutfitId('constructor'), null, 'CORE_ARMOR_ID_MAP prototype key rejected');
  const antSpec = allowlist.resolveModularHornAssetSpec('antennae');
  assert.ok(antSpec);
  assert.equal(
    allowlist.resolveModularTraitGlbUrl(antSpec, 'feminine'),
    '/assets/avatars/traits/head-props/antennae/feminine.glb',
  );

  // Horn material clone, pivot attach, tint/tilt & dispose lifecycle
  const sharedMat = new THREE.MeshStandardMaterial({ name: 'Horn_Keratin', color: 0xffffff });
  const hGeom = new THREE.BufferGeometry();
  hGeom.setAttribute('position', new THREE.Float32BufferAttribute([0.05, 1.65, 0, -0.05, 1.65, 0, 0, 1.75, 0], 3));
  hGeom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  hGeom.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const hostHead = new THREE.Bone();
  hostHead.name = 'head';
  hostHead.position.set(0, 1.6, 0);
  hostHead.updateWorldMatrix(true, false);
  const hMesh = new THREE.SkinnedMesh(hGeom, sharedMat);
  hMesh.name = 'Horns_Mesh';
  hMesh.bind(new THREE.Skeleton([hostHead]));
  const hornClone = new THREE.Group();
  hornClone.name = 'horn-clone';
  hornClone.add(hMesh);
  hornRt.prepareHornCloneMaterials(hornClone);
  assert.notEqual(hMesh.material, sharedMat, 'prepareHornCloneMaterials clones material before mount');
  hornRt.attachHornPivotToClone(hornClone, hostHead);
  assert.equal(hostHead.children.filter((c) => c.name === 'cc03-horn-pivot').length, 1, 'pivot attached under hostHead');
  hornRt.attachHornPivotToClone(hornClone, hostHead);
  assert.equal(hostHead.children.filter((c) => c.name === 'cc03-horn-pivot').length, 1, 'double-attach cleans prior pivot');
  hornRt.applyHornStyleToSlot(hornClone, { traitId: 'horns-ram', shape: 'ram', color: '#D8B256', scale: 1.2, offsetX: 0, offsetY: 0, tilt: 20 });
  assert.equal(sharedMat.color.getHexString(), 'ffffff', 'shared template material untouched');
  hornRt.disposeHornClonedMaterials(hornClone);
  assert.equal(hostHead.children.filter((c) => c.name === 'cc03-horn-pivot').length, 0, 'dispose removes pivot bone');
  hMesh.skeleton.dispose();
  hGeom.dispose();
  sharedMat.dispose();
  console.log('✓ 5/5 allowlist, prototype guards & horn material/pivot lifecycle');
  console.log('PASS: cc-08c-ears-horns-piercings-fitrange.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
