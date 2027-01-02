/**
 * bbb-solavis-compiler.self-test — Verifies all 8 normalized Euro-pilot GLBs
 * (bounding boxes, pivots, sockets, Meshopt, extras, budgets), both Dornell
 * pilot blueprints, and the Solavis InstancedMesh building compiler (#1569).
 * Location: scripts/bbb-solavis-compiler.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);

const bbb = jiti(join(root, 'src/domains/bbb/index.ts'));
const solavis = jiti(join(root, 'src/infrastructure/solavis-engine/index.ts'));

const {
  BBB_EURO_PILOT_ASSET_PATHS,
  BBB_EURO_PILOT_KIT_ID,
  BBB_EURO_PILOT_PIECE_IDS,
  BBB_EURO_PILOT_PIECES,
  DORNELL_PILOT_CANAL_WAREHOUSE_V1,
  DORNELL_PILOT_TOWNHOUSE_V1,
  validateBbbGltfPieceExtrasV1,
  validateBuildingBlueprintV1,
} = bbb;

const {
  SOLAVIS_BBB_COMPILE_BUDGET_MS,
  compileSolavisBbbBuilding,
  disposeSolavisBbbBuilding,
  extractSolavisBbbPieceAsset,
} = solavis;

function readGlbJson(glbPath) {
  const buf = readFileSync(glbPath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `not a GLB: ${glbPath}`);
  const jlen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
}

function expectedGltfBounds(nominalSizeM, pivotRule) {
  const [w, h, d] = nominalSizeM;
  if (pivotRule === 'bottom_center_front_flush') {
    return { min: [-w / 2, 0, -d], max: [w / 2, h, 0] };
  }
  if (pivotRule === 'bottom_corner_min') {
    return { min: [0, 0, 0], max: [w, h, d] };
  }
  return { min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] };
}

function verifyPilotAssets() {
  const kitDir = join(root, 'public/assets/bbb/euro-pilot');
  const manifestPath = join(kitDir, 'manifest.json');
  const provenancePath = join(kitDir, 'PROVENANCE.md');
  assert.ok(existsSync(manifestPath), 'missing euro-pilot/manifest.json');
  assert.ok(existsSync(provenancePath), 'missing euro-pilot/PROVENANCE.md');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.kitId, BBB_EURO_PILOT_KIT_ID);
  assert.equal(manifest.compression, 'EXT_meshopt_compression');
  assert.equal(manifest.pieceCount, 8);
  assert.equal(manifest.totalGlbFiles, 16);

  const specById = new Map(BBB_EURO_PILOT_PIECES.map((p) => [p.pieceId, p]));
  for (const pieceId of BBB_EURO_PILOT_PIECE_IDS) {
    const spec = specById.get(pieceId);
    assert.ok(spec, `missing spec for ${pieceId}`);
    const paths = BBB_EURO_PILOT_ASSET_PATHS[pieceId];
    const exp = expectedGltfBounds(spec.nominalSizeM, spec.pivotRule);

    for (const [tier, relPath, maxBytes] of [
      ['lod0', paths.lod0, 1.5 * 1024 * 1024],
      ['lod1', paths.lod1, 700 * 1024],
    ]) {
      const absPath = join(root, 'public', relPath.replace(/^\/+/, ''));
      assert.ok(existsSync(absPath), `missing ${tier} GLB: ${relPath}`);
      const size = statSync(absPath).size;
      assert.ok(size <= maxBytes, `${pieceId} ${tier} exceeds byte cap: ${size} > ${maxBytes}`);

      const gltf = readGlbJson(absPath);
      assert.ok(
        (gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'),
        `${pieceId} ${tier} missing EXT_meshopt_compression`,
      );
      assert.ok(
        (gltf.extensionsRequired ?? []).includes('EXT_meshopt_compression'),
        `${pieceId} ${tier} missing required EXT_meshopt_compression`,
      );

      const extras = gltf.asset?.extras?.sagatree?.bbb;
      const v = validateBbbGltfPieceExtrasV1(extras);
      assert.equal(v.ok, true, `${pieceId} ${tier} extras invalid: ${JSON.stringify(v)}`);
      assert.ok(extras.measuredMaxErrorMm < 1.0, `${pieceId} ${tier} error >= 1 mm`);
      assert.ok(extras.lods.lod1Tris < extras.lods.lod0Tris, `${pieceId} ${tier} lod1Tris >= lod0Tris`);

      const posAccIdx = gltf.meshes[0].primitives[0].attributes.POSITION;
      const posAcc = gltf.accessors[posAccIdx];
      for (let axis = 0; axis < 3; axis += 1) {
        const errMinMm = Math.abs(posAcc.min[axis] - exp.min[axis]) * 1000;
        const errMaxMm = Math.abs(posAcc.max[axis] - exp.max[axis]) * 1000;
        assert.ok(
          errMinMm < 1.0 && errMaxMm < 1.0,
          `${pieceId} ${tier} axis ${axis} bbox drift: minErr=${errMinMm.toFixed(4)}mm maxErr=${errMaxMm.toFixed(4)}mm`,
        );
      }

      for (const sock of extras.sockets) {
        for (let axis = 0; axis < 3; axis += 1) {
          assert.ok(
            sock.position[axis] >= exp.min[axis] - 0.001 && sock.position[axis] <= exp.max[axis] + 0.001,
            `${pieceId} socket ${sock.id} axis ${axis} outside nominal bounds`,
          );
        }
        const nlen = Math.hypot(sock.normal[0], sock.normal[1], sock.normal[2]);
        assert.ok(Math.abs(nlen - 1.0) < 0.01, `${pieceId} socket ${sock.id} normal not unit length (${nlen})`);
      }
    }
  }
  console.log(
    `[bbb-compiler-test] 16/16 GLBs verified (Meshopt, <1mm bbox/pivot, sockets, ${(manifest.totalBytes / 1048576).toFixed(2)} MiB).`,
  );
}

function buildMockPieceLibrary() {
  const lib = new Map();
  const sharedMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  for (const spec of BBB_EURO_PILOT_PIECES) {
    const [w, h, d] = spec.nominalSizeM;
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, sharedMat);
    if (spec.pivotRule === 'bottom_center_front_flush') {
      mesh.position.set(0, h / 2, -d / 2);
    } else if (spec.pivotRule === 'bottom_corner_min') {
      mesh.position.set(w / 2, h / 2, d / 2);
    } else {
      mesh.position.set(0, h / 2, 0);
    }
    const holder = new THREE.Group();
    holder.add(mesh);
    lib.set(spec.pieceId, extractSolavisBbbPieceAsset(spec.pieceId, holder));
  }
  return lib;
}

function computeCompiledWorldBox(compiled) {
  const box = new THREE.Box3();
  const mat = new THREE.Matrix4();
  const tmp = new THREE.Box3();
  for (const mesh of compiled.instancedMeshes) {
    mesh.geometry.computeBoundingBox();
    const gbox = mesh.geometry.boundingBox;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, mat);
      tmp.copy(gbox).applyMatrix4(mat);
      box.union(tmp);
    }
  }
  return box;
}

function exportInstancesIfRequested(compiled) {
  const idx = process.argv.indexOf('--export-instances');
  if (idx < 0) return;
  const outPath = process.argv[idx + 1];
  assert.ok(outPath, '--export-instances requires a file path');
  const instances = [];
  const mat = new THREE.Matrix4();
  for (const mesh of compiled.instancedMeshes) {
    const meta = mesh.userData.bbb;
    // Strip mock submesh offset: recover pure blueprint piece world transform by checking raw pieces below.
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, mat);
      instances.push({
        pieceId: meta.pieceId,
        layerKey: meta.layerKey,
        storyLevel: meta.storyLevel,
        isRoof: meta.isRoof,
        instanceId: meta.instanceIds[i],
        matrix: mat.toArray(),
      });
    }
  }
  writeFileSync(outPath, `${JSON.stringify({ blueprintId: compiled.blueprintId, instances }, null, 2)}\n`, 'utf8');
  console.log(`[bbb-compiler-test] Exported ${instances.length} instances -> ${outPath}`);
}

function verifyBlueprintsAndCompiler() {
  assert.equal(SOLAVIS_BBB_COMPILE_BUDGET_MS, 30);

  for (const bp of [DORNELL_PILOT_TOWNHOUSE_V1, DORNELL_PILOT_CANAL_WAREHOUSE_V1]) {
    const v = validateBuildingBlueprintV1(bp);
    assert.equal(v.ok, true, `${bp.id} invalid: ${JSON.stringify(v)}`);
    const usedIds = new Set([
      ...bp.stories.flatMap((s) => s.pieces.map((p) => p.pieceId)),
      ...bp.roof.pieces.map((p) => p.pieceId),
    ]);
    assert.equal(usedIds.size, 8, `${bp.id} must use all 8 pilot pieces`);
  }

  const lib = buildMockPieceLibrary();

  // Warm-up + 20-iteration benchmark on Townhouse (47 pieces)
  const thByStory = compileSolavisBbbBuilding({
    blueprint: DORNELL_PILOT_TOWNHOUSE_V1,
    pieceLibrary: lib,
    groupingMode: 'by_story',
  });
  assert.equal(thByStory.stats.totalPlacedPieces, 47);
  assert.equal(thByStory.stats.uniquePieceIds, 8);
  assert.ok(thByStory.stats.compileTimeMs < 30, `townhouse compile ${thByStory.stats.compileTimeMs}ms >= 30ms`);

  const box = computeCompiledWorldBox(thByStory);
  assert.ok(Math.abs(box.min.x - -0.025) < 0.01, `townhouse min.x=${box.min.x}`);
  assert.ok(Math.abs(box.max.x - 4.025) < 0.01, `townhouse max.x=${box.max.x}`);
  assert.ok(Math.abs(box.min.y - 0.0) < 0.005, `townhouse min.y=${box.min.y}`);
  assert.ok(Math.abs(box.max.y - 9.0) < 0.005, `townhouse max.y=${box.max.y}`);
  assert.ok(Math.abs(box.min.z - -0.025) < 0.01, `townhouse min.z=${box.min.z}`);
  assert.ok(Math.abs(box.max.z - 6.025) < 0.01, `townhouse max.z=${box.max.z}`);

  // Cutaway visibility check
  thByStory.setVisibleMaxStory(0, false);
  assert.equal(thByStory.storyGroups.get(-1).visible, true);
  assert.equal(thByStory.storyGroups.get(0).visible, true);
  assert.equal(thByStory.storyGroups.get(1).visible, false);
  assert.equal(thByStory.roofGroup.visible, false);
  thByStory.setVisibleMaxStory(null, true);
  assert.equal(thByStory.storyGroups.get(1).visible, true);
  assert.equal(thByStory.roofGroup.visible, true);

  // Double dispose must be idempotent and safe
  disposeSolavisBbbBuilding(thByStory);
  disposeSolavisBbbBuilding(thByStory);

  // Flat batching: 8 draw calls total for 47 pieces
  const thFlat = compileSolavisBbbBuilding({
    blueprint: DORNELL_PILOT_TOWNHOUSE_V1,
    pieceLibrary: lib,
    groupingMode: 'flat',
  });
  assert.equal(thFlat.stats.drawCalls, 8);
  assert.equal(thFlat.stats.totalPlacedPieces, 47);

  const times = [];
  for (let i = 0; i < 20; i += 1) {
    const c = compileSolavisBbbBuilding({
      blueprint: DORNELL_PILOT_TOWNHOUSE_V1,
      pieceLibrary: lib,
      groupingMode: 'flat',
    });
    times.push(c.stats.compileTimeMs);
    c.dispose();
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  assert.ok(p95 < 30, `townhouse p95 ${p95.toFixed(3)}ms >= 30ms`);
  thFlat.dispose();

  // Export raw unit-pivot transforms for Blender visual proof when requested
  if (process.argv.includes('--export-instances')) {
    const unitLib = new Map();
    const g = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.MeshBasicMaterial();
    for (const id of BBB_EURO_PILOT_PIECE_IDS) {
      unitLib.set(id, { pieceId: id, submeshes: [{ geometry: g, material: m }] });
    }
    const raw = compileSolavisBbbBuilding({
      blueprint: DORNELL_PILOT_TOWNHOUSE_V1,
      pieceLibrary: unitLib,
      groupingMode: 'by_story',
    });
    exportInstancesIfRequested(raw);
    raw.dispose();
  }

  // Second pilot building: Canal Warehouse (72 pieces, 12m peak)
  const wh = compileSolavisBbbBuilding({
    blueprint: DORNELL_PILOT_CANAL_WAREHOUSE_V1,
    pieceLibrary: lib,
    groupingMode: 'flat',
  });
  assert.equal(wh.stats.drawCalls, 8);
  assert.equal(wh.stats.totalPlacedPieces, 72);
  const whBox = computeCompiledWorldBox(wh);
  assert.ok(Math.abs(whBox.max.y - 12.0) < 0.005, `warehouse max.y=${whBox.max.y}`);
  assert.ok(wh.stats.compileTimeMs < 30, `warehouse compile ${wh.stats.compileTimeMs}ms >= 30ms`);
  wh.dispose();

  // 500-piece stress test
  const stressPieces = Array.from({ length: 500 }, (_, i) => ({
    instanceId: `s-${i}`,
    pieceId: BBB_EURO_PILOT_PIECE_IDS[i % BBB_EURO_PILOT_PIECE_IDS.length],
    position: [(i % 25) * 2, Math.floor(i / 25) * 3, 0],
    rotationYDeg: (i % 4) * 90,
  }));
  const stress = compileSolavisBbbBuilding({
    blueprint: {
      schemaVersion: 'BuildingBlueprintV1',
      id: 'stress-500',
      styleKitId: BBB_EURO_PILOT_KIT_ID,
      stories: [{ level: 0, heightM: 3, pieces: stressPieces }],
    },
    pieceLibrary: lib,
    groupingMode: 'flat',
  });
  assert.equal(stress.stats.totalPlacedPieces, 500);
  assert.equal(stress.stats.drawCalls, 8);
  assert.ok(stress.stats.compileTimeMs < 30, `500-piece compile ${stress.stats.compileTimeMs}ms >= 30ms`);
  stress.dispose();

  // Multi-material preservation check (grouped mesh with material array)
  const multiGeo = new THREE.BoxGeometry(1, 1, 1);
  multiGeo.clearGroups();
  multiGeo.addGroup(0, 18, 0);
  multiGeo.addGroup(18, 18, 1);
  const matA = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const matB = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  const multiHolder = new THREE.Group();
  multiHolder.add(new THREE.Mesh(multiGeo, [matA, matB]));
  const multiAsset = extractSolavisBbbPieceAsset('multi-mat-piece', multiHolder);
  assert.ok(Array.isArray(multiAsset.submeshes[0].material), 'material array must be preserved');
  assert.equal(multiAsset.submeshes[0].material.length, 2);
  const multiCompiled = compileSolavisBbbBuilding({
    blueprint: {
      schemaVersion: 'BuildingBlueprintV1',
      id: 'multi-mat-building',
      styleKitId: BBB_EURO_PILOT_KIT_ID,
      stories: [
        {
          level: 0,
          heightM: 3,
          pieces: [{ instanceId: 'mm-1', pieceId: 'multi-mat-piece', position: [0, 0, 0], rotationYDeg: 0 }],
        },
      ],
    },
    pieceLibrary: new Map([['multi-mat-piece', multiAsset]]),
  });
  const compiledMat = multiCompiled.instancedMeshes[0].material;
  assert.ok(Array.isArray(compiledMat) && compiledMat.length === 2, 'compiled InstancedMesh must keep all materials');
  assert.equal(compiledMat[0], matA);
  assert.equal(compiledMat[1], matB);
  assert.equal(multiCompiled.stats.drawCalls, 2, '2-group material array should count 2 draw calls');
  multiCompiled.dispose();
  multiGeo.dispose();
  matA.dispose();
  matB.dispose();

  // Fail-closed negative cases
  assert.throws(() =>
    compileSolavisBbbBuilding({
      blueprint: {
        schemaVersion: 'BuildingBlueprintV1',
        id: 'missing-piece',
        styleKitId: BBB_EURO_PILOT_KIT_ID,
        stories: [{ level: 0, heightM: 3, pieces: [{ instanceId: 'x', pieceId: 'nope', position: [0, 0, 0], rotationYDeg: 0 }] }],
      },
      pieceLibrary: lib,
    }),
  );
  assert.throws(() =>
    compileSolavisBbbBuilding({
      blueprint: { ...DORNELL_PILOT_TOWNHOUSE_V1, schemaVersion: 'BuildingBlueprintV9' },
      pieceLibrary: lib,
    }),
  );
  assert.throws(() =>
    compileSolavisBbbBuilding({
      blueprint: {
        schemaVersion: 'BuildingBlueprintV1',
        id: 'bad-pos',
        styleKitId: BBB_EURO_PILOT_KIT_ID,
        stories: [{ level: 0, heightM: 3, pieces: [{ instanceId: 'x', pieceId: 'euro-plinth-2x1', position: [Number.NaN, 0, 0], rotationYDeg: 0 }] }],
      },
      pieceLibrary: lib,
    }),
  );
  assert.throws(() =>
    compileSolavisBbbBuilding({
      blueprint: {
        schemaVersion: 'BuildingBlueprintV1',
        id: 'reflected-scale',
        styleKitId: BBB_EURO_PILOT_KIT_ID,
        stories: [{ level: 0, heightM: 3, pieces: [{ instanceId: 'x', pieceId: 'euro-plinth-2x1', position: [0, 0, 0], rotationYDeg: 0, scale: [-1, 1, 1] }] }],
      },
      pieceLibrary: lib,
    }),
  );

  console.log(
    `[bbb-compiler-test] PASS: townhouse=47pcs/8dc (p95=${p95.toFixed(3)}ms), warehouse=72pcs/8dc, stress=500pcs/8dc (${stress.stats.compileTimeMs.toFixed(3)}ms < 30ms).`,
  );
}

verifyPilotAssets();
verifyBlueprintsAndCompiler();
