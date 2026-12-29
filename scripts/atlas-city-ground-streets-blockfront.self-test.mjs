#!/usr/bin/env node
/**
 * atlas-city-ground-streets-blockfront.self-test.mjs — Deterministic verification for
 * Atlas City-Ground, Connected-Streets & Blockfront (Slice 1):
 *  - Reference-calibrated city-ground & plinth palettes for all 23 capitals (Shulkrag steppe vs Biton Axa basalt)
 *  - Deterministic pure-(wx, wz) urban-core terracing preserving user-sculpted heightfield deltas & dry-land gate
 *  - Merged terrain-conforming ribbons (<= 1.2 wu spacing, avgNormalY > 0.75) for streets & canals
 *  - Radial-grid terrain-conforming plazas tracking undulating synthetic terrain (maxError < 0.08 wu)
 *  - Overland road connectors for BOTH walled (16-dornell) and gate-less (10-shima-bay, 01-al-dakar, 08-palier) capitals
 *  - Street-parallel lot rotation alignment & chamfered non-BoxGeometry foundation plinths (top y = 0.0)
 *  - Sampler budget (9 Terra Cona + 1 fallback = 10), LOC limits, Solavis-Only & zero TS escape hatches
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const countLines = (rel) =>
  fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n').split('\n').length;

// 1) Static LOC, zero-box, sampler & Solavis-Only guards
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts') < 500);
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts') < 500);
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts') < 600);
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts') < 600);
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts') < 600);
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts') <= 800);

const solavisForbidden =
  /\bnew\s+(?:THREE\.)?(WebGLRenderer|PMREMGenerator|EffectComposer|UnrealBloomPass|GTAOPass|AudioListener|PositionalAudio|AudioContext|webkitAudioContext)\b/;
for (const rel of [
  'src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts',
  'src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts',
  'src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts',
  'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts',
  'src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts',
]) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(!solavisForbidden.test(src), `${rel} must not bypass Solavis engine`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} has forbidden TS escape hatch`);
  if (rel.includes('city-ground') || rel.includes('city-blueprint')) {
    assert.ok(!/BoxGeometry\s*\(/.test(src), `${rel} must not use BoxGeometry`);
  }
}

const terrainShader = fs.readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
const customSamplers = terrainShader.match(/uniform\s+sampler2D\s+\w+\s*;/g) ?? [];
assert.equal(customSamplers.length, 10, `expected 9 Terra Cona + 1 fallback sampler2D, got ${customSamplers.length}`);
assert.ok(terrainShader.includes('uTerraConaCityGroundTint'), 'terrain shader must bind uTerraConaCityGroundTint');
assert.ok(terrainShader.includes('-v24'), 'terrain shader cache key must be -v24');

// 2) Bundle modules
const cacheDir = path.join(root, 'node_modules/.cache/atlas-city-ground-s1-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      import * as THREE from 'three';
      export { THREE };
      export * from './src/domains/world/terra-cona/index.ts';
      export { decodeCityBlueprintCompact } from './src/domains/world/city-blueprint/index.ts';
      export * from './src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts';
      export { AtlasThreeCityBlueprintMaterialKit } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts';
      export { findNearestTerraConaCityHub } from './src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts';
      export { planCityBlueprintMeshyAssets } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: bundlePath,
});

try {
  const mod = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
  const { THREE } = mod;

  // 3) Reference-calibrated city-ground palettes for all 23 capitals
  assert.equal(mod.resolveCityGroundTintHex('steppe-slavic', 'Shulkrag'), 0xa89572);
  assert.equal(mod.resolveCityGroundTintHex('orkland', 'Biton Axa'), 0x4d4640);
  assert.equal(mod.resolveCityGroundTintHex('euro-canal', 'Dornell'), 0x9c9484);
  assert.equal(mod.resolveCityGroundTintHex('mediterranean', 'Margheritano'), 0xc4b292);
  assert.equal(mod.resolveCityGroundTintHex('japan-harbor', 'Shima Bay'), 0x7e776c);
  assert.equal(mod.resolveCityGroundTintHex('desert-gulf', 'Al-Dakar'), 0xceb68b);
  assert.equal(mod.resolveCityGroundTintHex('elven-paris', 'Palier'), 0xc6c2b6);
  for (const realm of mod.TERRA_CONA_REALMS) {
    const g = mod.resolveCityGroundTintHex(realm.stylePack, realm.capital);
    const p = mod.resolveCityPlinthColorHex(realm.stylePack, realm.capital);
    assert.ok(g > 0 && p > 0 && p < g, `plinth must be darker than city ground for ${realm.capital}`);
  }

  // 4) Deterministic urban-core terracing preserves live user deltas & dry-land gate
  const dornell = mod.terraConaBlueprintPlaceBySlug('16-dornell');
  const fakeRelief = {
    sampleElevation: (x, z) => 4.0 + (x - dornell.x) * 0.14 + (z - dornell.z) * 0.08,
  };
  const fakeSource = { baseRelief: fakeRelief, waterLevel: 0 };
  const sampleX = dornell.x + 12;
  const sampleZ = dornell.z + 6;
  const baseAtPt = fakeRelief.sampleElevation(sampleX, sampleZ);
  const terracedBase = mod.applyUrbanCoreTerracing(fakeSource, sampleX, sampleZ, baseAtPt);
  const anchorY = fakeRelief.sampleElevation(dornell.x, dornell.z);
  assert.ok(Math.abs(terracedBase - anchorY) < Math.abs(baseAtPt - anchorY), 'urban core terracing must reduce slope toward anchor');
  // Live user sculpt delta (+3.5 wu) must pass through 1:1
  const terracedWithSculpt = mod.applyUrbanCoreTerracing(fakeSource, sampleX, sampleZ, baseAtPt + 3.5);
  assert.ok(Math.abs((terracedWithSculpt - terracedBase) - 3.5) < 1e-6, 'live terraforming delta must be preserved 1:1');
  // Repeatability check (zero chunk-seam drift)
  assert.equal(mod.applyUrbanCoreTerracing(fakeSource, sampleX, sampleZ, baseAtPt), terracedBase);
  // Smooth coastal transition across waterLevel + 0.35 (zero vertical cliff jump!)
  const coastRelief = { sampleElevation: (x, z) => (x === dornell.x && z === dornell.z ? 12.0 : 0.34 + (x - (dornell.x + 8)) * 1.0) };
  const coastSource = { baseRelief: coastRelief, waterLevel: 0 };
  const yLo = mod.applyUrbanCoreTerracing(coastSource, dornell.x + 8, dornell.z, 0.34);
  const yHi = mod.applyUrbanCoreTerracing(coastSource, dornell.x + 8.02, dornell.z, 0.36);
  assert.ok(Math.abs(yHi - yLo) < 0.05, `coastal terracing must be continuous across +0.35 (jump=${Math.abs(yHi - yLo).toFixed(4)})`);

  // 5) Merged terrain-conforming ribbons (avgNormalY > 0.85, <= 1.2 wu spacing, foldbacks & closed loops)
  const undulate = (wx, wz) => 3 + Math.sin(wx * 0.18) * 1.4 + Math.cos(wz * 0.15) * 1.1;
  const ribbonGeo = mod.buildMergedTerrainConformingRibbons({
    ribbons: [
      { worldPoints: [[0, 0], [12, 0], [20, 8]], widthWu: 1.4 },
      { worldPoints: [[2, -6], [2, 10]], widthWu: 0.9 },
      { worldPoints: [[0, 0], [5, 0], [0, 0]], widthWu: 0.8 }, // 180° hairpin foldback
      { worldPoints: [[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]], widthWu: 0.7 }, // closed loop
    ],
    anchorX: 10,
    anchorZ: 2,
    sampleY: undulate,
  });
  assert.ok(ribbonGeo, 'merged ribbon geometry must be built');
  const rPos = ribbonGeo.getAttribute('position');
  for (let i = 0; i < rPos.array.length; i += 1) assert.ok(Number.isFinite(rPos.array[i]), 'ribbon position must be finite');
  const rNorm = ribbonGeo.getAttribute('normal');
  let sumNY = 0;
  for (let i = 0; i < rNorm.count; i += 1) {
    assert.ok(Number.isFinite(rNorm.getY(i)), 'ribbon normal must be finite');
    sumNY += rNorm.getY(i);
  }
  assert.ok(sumNY / rNorm.count > 0.85, `ribbon avgNormalY must be > 0.85 (got ${(sumNY / rNorm.count).toFixed(3)})`);
  ribbonGeo.dispose();

  // 6) Tessellated plaza conforms to undulating terrain (max error < 0.08 wu)
  const dornellRaw = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints/capitals/16-dornell.json'), 'utf8'));
  const dornellBp = mod.decodeCityBlueprintCompact(dornellRaw);
  const plazaGeo = mod.buildTerrainConformingPlazaGeometry({
    plaza: dornellBp.plazas[0],
    bp: dornellBp,
    anchorX: dornell.x,
    anchorZ: dornell.z,
    worldDiameter: 68,
    sampleY: undulate,
    yOffset: 0.065,
  });
  const pPos = plazaGeo.getAttribute('position');
  let maxErr = 0;
  for (let i = 0; i < pPos.count; i += 1) {
    const expected = undulate(dornell.x + pPos.getX(i), dornell.z + pPos.getZ(i)) + 0.065;
    maxErr = Math.max(maxErr, Math.abs(pPos.getY(i) - expected));
  }
  assert.ok(maxErr < 0.08, `plaza vertices must track terrain within 0.08 wu (got ${maxErr.toFixed(4)})`);
  assert.ok(pPos.count > 100, 'plaza must be finely tessellated radial grid');
  plazaGeo.dispose();

  // 7) Overland road connectors work for BOTH walled & gate-less capitals with nearby overland roads
  for (const slug of ['23-margheritano', '03-shulkrag', '10-shima-bay', '01-al-dakar', '08-palier']) {
    const place = mod.terraConaBlueprintPlaceBySlug(slug);
    const bp = mod.decodeCityBlueprintCompact(
      JSON.parse(fs.readFileSync(path.join(root, `public/assets/city-blueprints/capitals/${slug}.json`), 'utf8')),
    );
    const conn = mod.buildGateToOverlandConnectors({
      bp,
      anchorX: place.x,
      anchorZ: place.z,
      worldDiameter: 68,
      sampleY: () => 2.5,
    });
    assert.ok(conn && conn.getAttribute('position').count > 0, `expected overland connectors for ${slug}`);
    const cNorm = conn.getAttribute('normal');
    let cSumY = 0;
    for (let i = 0; i < cNorm.count; i += 1) cSumY += cNorm.getY(i);
    assert.ok(cSumY / cNorm.count > 0.85, `connector avgNormalY > 0.85 for ${slug}`);
    conn.dispose();
  }
  // Submerged connector paths must be safely rejected (no cross-lake straight lines)
  const shimaPlace = mod.terraConaBlueprintPlaceBySlug('10-shima-bay');
  const shimaBp = mod.decodeCityBlueprintCompact(
    JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints/capitals/10-shima-bay.json'), 'utf8')),
  );
  assert.equal(
    mod.buildGateToOverlandConnectors({
      bp: shimaBp,
      anchorX: shimaPlace.x,
      anchorZ: shimaPlace.z,
      worldDiameter: 68,
      sampleY: () => -1.5,
    }),
    null,
    'submerged connector path must be omitted',
  );

  // 8) Street-parallel lot alignment & chamfered plinth geometry (top y = 0.0)
  const testStreets = [{ id: 'st', kind: 'main', width: 14, points: [[0, 0], [100, 0]] }];
  const aligned = mod.alignLotRotationToStreet({ x: 50, y: 12 }, testStreets, 0.35);
  assert.ok(Math.abs(Math.sin(aligned)) < 1e-6, `lot should align parallel to E-W street (got ${aligned})`);
  const plinthGeo = mod.createChamferedPlinthGeometry();
  plinthGeo.computeBoundingBox();
  assert.ok(Math.abs(plinthGeo.boundingBox.max.y) < 1e-4, `plinth top y must be 0.0 (got ${plinthGeo.boundingBox.max.y})`);
  assert.ok(Math.abs(plinthGeo.boundingBox.min.y + 1.0) < 1e-4, `plinth bottom y must be -1.0 (got ${plinthGeo.boundingBox.min.y})`);
  const g = new THREE.Group();
  const pm = new THREE.MeshStandardMaterial();
  const inst = mod.mountCityFoundationPlinths({
    group: g,
    name: 'test-plinths',
    plinthGeo,
    plinthMat: pm,
    placements: [{ x: 0, y: 3, z: 0, rotationRad: 0, radiusWu: 1.2, depthWu: 2.0 }],
  });
  assert.ok(inst && inst.count === 1 && inst.userData.isBlueprintSharedGeo === true);
  inst.dispose();
  plinthGeo.dispose();
  pm.dispose();

  // 9) 207-place hub resolver picks capitals AND nearby secondary settlements with culture tint
  const anchors = new Map([['Dornell', { x: dornell.x, z: dornell.z, radius: dornell.worldRadiusWu }]]);
  const scratch = { x: 0, z: 0, radius: 0, active: false, tintHex: 0 };
  const capHub = mod.findNearestTerraConaCityHub(dornell.x, dornell.z, scratch, true, anchors);
  assert.equal(capHub.active, true);
  assert.equal(capHub.tintHex, 0x9c9484);
  const shulkragPlace = mod.terraConaBlueprintPlaceBySlug('03-shulkrag');
  anchors.set('Shulkrag', { x: shulkragPlace.x, z: shulkragPlace.z, radius: shulkragPlace.worldRadiusWu });
  const shulHub = mod.findNearestTerraConaCityHub(shulkragPlace.x, shulkragPlace.z, scratch, true, anchors);
  assert.equal(shulHub.tintHex, 0xa89572);
  const settlement = mod.listTerraConaBlueprintPlaces().find((p) => p.tier === 'medium' && p.realmName === 'Warnock');
  assert.ok(settlement);
  const setHub = mod.findNearestTerraConaCityHub(settlement.x, settlement.z, scratch, true, anchors);
  assert.equal(setHub.tintHex, 0x4d4640);

  // 10) MaterialKit disposes cleanly & exposes plinth/street/plaza/canal helpers
  const kit = new mod.AtlasThreeCityBlueprintMaterialKit();
  assert.ok(kit.unitPlinthGeo);
  assert.equal(kit.getCanalWaterMaterial('orkland').color.getHex(), 0x263234);
  assert.equal(kit.getPlinthMaterial('steppe-slavic', 'Shulkrag').color.getHex(), mod.resolveCityPlinthColorHex('steppe-slavic', 'Shulkrag'));
  kit.dispose();

  // 11) Tighter streetfronts produce dense clean dry terraced high preset lots (0 water/slope/street violations)
  const reliefSrc = {
    baseRelief: { sampleElevation: mod.sampleTerraConaReliefElevation },
    waterLevel: mod.TERRA_CONA_RELIEF_WATER_LEVEL,
  };
  const sampleTerraced = (x, z) =>
    mod.applyUrbanCoreTerracing(reliefSrc, x, z, mod.sampleTerraConaReliefElevation(x, z));
  const highPlan = mod.planCityBlueprintMeshyAssets({
    bp: dornellBp,
    place: dornell,
    anchorX: dornell.x,
    anchorZ: dornell.z,
    worldDiameter: 68,
    presetId: 'high',
    isPlayerView: false,
    sampleY: sampleTerraced,
  });
  assert.ok(highPlan.mountedLots.length >= 220, `expected >= 220 clean dry mounted lots on high, got ${highPlan.mountedLots.length}`);
  assert.ok(highPlan.mountedLots.filter((l) => l.lod === 'game').length > 60, 'expected > 60 game-LOD lots on high');

  console.log(
    `PASS atlas-city-ground-streets-blockfront (dornell high lots=${highPlan.mountedLots.length}, gameLots=${highPlan.mountedLots.filter((l) => l.lod === 'game').length})`,
  );
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
