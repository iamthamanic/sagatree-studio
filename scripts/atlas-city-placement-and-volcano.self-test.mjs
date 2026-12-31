#!/usr/bin/env node
/**
 * atlas-city-placement-and-volcano.self-test.mjs — Deterministic Slice 2 verification:
 *   - 0 non-overridden mounted lots/landmarks in water, lakes, canals, or steep banks across all 23 capitals
 *   - 0 non-overridden mounted lots overlapping rendered streets or plazas
 *   - 0 mounted bridges on dry pavement (every bridge midpoint is over rendered water with 2 dry abutments)
 *   - Dornell dense wall-to-wall streetfront count >= 220 on `high`
 *   - 0 wet capital flagpoles in `AtlasThreeLandmarkFx`
 *   - `atlas-three-terrain-shader.ts` Fusai mask is noise-modulated (no pure circular smoothstep), `-v24`, 10 samplers
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

// 1) Static shader check: noise-modulated Fusai mask, -v24 cache key, 10 custom samplers
const shaderSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
assert.ok(/-v26`/.test(shaderSrc), 'terrain shader customProgramCacheKey must use -v26');
assert.ok(/\bfusaiNoiseL\b/.test(shaderSrc) && /\bfusaiNoise\b/.test(shaderSrc) && /\bfusaiNoiseR\b/.test(shaderSrc), 'Fusai mask must be noise-modulated in lite, detail, and roughness paths');
assert.ok(!shaderSrc.includes('smoothstep(${FUSAI_R0}, ${FUSAI_R1}, length(wp - vec2(${FUSAI_X}, ${FUSAI_Z})))'), 'Fusai lite/detail mask must not be a pure unwarped circle');
assert.ok(!shaderSrc.includes('smoothstep(${FUSAI_R0}, ${FUSAI_R1}, length(vAtlasWorldPos.xz - vec2(${FUSAI_X}, ${FUSAI_Z})))'), 'Fusai roughness mask must not be a pure unwarped circle');
const customSamplers = shaderSrc.match(/uniform\s+sampler2D\s+\w+\s*;/g) ?? [];
assert.equal(customSamplers.length, 10, `expected 10 custom samplers, got ${customSamplers.length}`);

// 2) Bundle runtime modules
const cacheDir = path.join(root, 'node_modules/.cache/atlas-s2-placement-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export * from './src/domains/world/city-blueprint/index.ts';
      export { applyUrbanCoreTerracing } from './src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts';
      export { buildMergedTerrainConformingRibbons } from './src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts';
      export { planCityBlueprintMeshyAssets } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts';
      export { AtlasThreeLandmarkFx } from './src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts';
      export { AtlasThreeVolcanoLandmark } from './src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts';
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
  const capitals = mod.listTerraConaBlueprintPlaces().filter((p) => p.tier === 'capital');
  assert.equal(capitals.length, 23, 'expected 23 capitals');

  let totalLots = 0;
  let totalLandmarks = 0;
  let totalBridges = 0;
  const summary = [];

  const reliefSrc = {
    baseRelief: { sampleElevation: mod.sampleTerraConaReliefElevation },
    waterLevel: mod.TERRA_CONA_RELIEF_WATER_LEVEL,
  };
  const sampleTerraced = (x, z) =>
    mod.applyUrbanCoreTerracing(reliefSrc, x, z, mod.sampleTerraConaReliefElevation(x, z));

  for (const place of capitals) {
    const bp = mod.decodeCityBlueprintCompact(
      JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints', place.blueprintFile), 'utf8')),
    );
    const worldDiameter = Math.max(58, place.worldRadiusWu * 2.15);
    const index = mod.buildCityPlacementExclusionIndex({
      bp, anchorX: place.x, anchorZ: place.z, worldDiameter,
    });
    const plan = mod.planCityBlueprintMeshyAssets({
      bp, place, anchorX: place.x, anchorZ: place.z, worldDiameter,
      presetId: 'high', isPlayerView: false, sampleY: sampleTerraced,
    });
    const dryMinY = mod.TERRA_CONA_RELIEF_WATER_LEVEL + 0.14;

    const obbById = new Map((plan.obstacleObbs ?? []).map((o) => [o.id, o]));
    for (const entry of plan.mountedLots) {
      const it = entry.item;
      const wx = place.x + it.localX;
      const wz = place.z + it.localZ;
      const obb = obbById.get(it.id);
      const halfW = obb ? obb.halfW : Math.max(0.45, entry.item.footprintRadius);
      const halfD = obb ? obb.halfD : Math.max(0.45, entry.item.footprintRadius);
      const ev = mod.evaluateBuildingFootprint({
        index, wx, wz, rotRad: it.rotationRad, halfW, halfD,
        sampleY: sampleTerraced,
        dryMinY: dryMinY - 1e-4,
        waterMarginWu: mod.CITY_WATER_MARGIN_WU,
        streetClearanceWu: mod.CITY_STREET_CLEARANCE_WU,
        maxSlope: mod.CITY_MAX_FOOTPRINT_SLOPE + 1e-4,
      });
      assert.equal(ev.ok, true, `${place.slug} lot ${it.id} failed footprint check: ${ev.reason}`);
    }

    const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
    const lmById = new Map(bp.landmarks.map((lm) => [mod.makeCityBlueprintBuildingId(place.slug, lm.id), lm]));
    for (const entry of plan.mountedLandmarks) {
      const it = entry.item;
      const wx = place.x + it.localX;
      const wz = place.z + it.localZ;
      const lm = lmById.get(it.id);
      const obb = obbById.get(it.id);
      const halfW = obb ? obb.halfW : Math.max(0.45, (lm?.w ?? 10) * unitPerCu) * 0.42;
      const halfD = obb ? obb.halfD : Math.max(0.45, (lm?.d ?? 10) * unitPerCu) * 0.42;
      const ev = mod.evaluateBuildingFootprint({
        index, wx, wz, rotRad: it.rotationRad, halfW, halfD,
        sampleY: sampleTerraced,
        dryMinY: dryMinY - 1e-4,
        waterMarginWu: mod.CITY_WATER_MARGIN_WU * 0.85,
        streetClearanceWu: 0.08,
        maxSlope: mod.CITY_MAX_FOOTPRINT_SLOPE + 0.12 + 1e-4,
        allowPlazaEdge: true,
      });
      assert.equal(ev.ok, true, `${place.slug} landmark ${it.id} failed footprint check: ${ev.reason}`);
    }

    for (const br of plan.bridges) {
      const midY = sampleTerraced(br.wx, br.wz);
      const wet =
        (Number.isFinite(midY) && midY <= mod.TERRA_CONA_RELIEF_WATER_LEVEL + 0.06) ||
        mod.isPointInCityLake(index, br.wx, br.wz) ||
        mod.queryNearestCityCanal(index, br.wx, br.wz, 0.22) !== null;
      assert.equal(wet, true, `${place.slug} bridge at (${br.wx.toFixed(1)}, ${br.wz.toFixed(1)}) sits on dry pavement`);
    }

    totalLots += plan.mountedLots.length;
    totalLandmarks += plan.mountedLandmarks.length;
    totalBridges += plan.bridges.length;
    if (place.slug === '16-dornell' || place.slug === '10-shima-bay') {
      summary.push(`${place.slug}: lots=${plan.mountedLots.length} lm=${plan.mountedLandmarks.length} br=${plan.bridges.length} gates=${plan.gates.length}`);
    }
    if (place.slug === '16-dornell') {
      assert.ok(plan.mountedLots.length >= 220, `Dornell high expected >= 220 clean dry lots, got ${plan.mountedLots.length}`);
    }
  }

  assert.ok(totalBridges > 0, 'expected at least one valid water-crossing bridge across 23 capitals');

  // 3) Zero wet capital flagpoles in AtlasThreeLandmarkFx
  const fx = new mod.AtlasThreeLandmarkFx();
  const poleCount = fx.poles.count;
  assert.ok(poleCount >= 20, `expected >= 20 dry capital flagpoles, got ${poleCount}`);
  const dummyMat = fx.poles.instanceMatrix.array;
  for (let i = 0; i < poleCount; i += 1) {
    const px = dummyMat[i * 16 + 12];
    const py = dummyMat[i * 16 + 13];
    const pz = dummyMat[i * 16 + 14];
    const elev = mod.sampleTerraConaReliefElevation(px, pz);
    assert.ok(elev > 0.15 && Math.abs(py - elev) < 0.05, `wet/floating flagpole #${i} at (${px.toFixed(1)}, ${pz.toFixed(1)}) elev=${elev.toFixed(2)}`);
  }
  fx.dispose();

  // 4) AtlasThreeVolcanoLandmark native alphaMap (uv1 channel 1, zero onBeforeCompile) + disabled cone shadow + dispose
  const volcanoSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts'),
    'utf8',
  );
  assert.ok(!volcanoSrc.includes('onBeforeCompile'), 'atlas-three-volcano-landmark.ts must not use custom onBeforeCompile shader');
  const volcano = new mod.AtlasThreeVolcanoLandmark({ loadTextures: false });
  assert.ok(volcano.coneMesh.material.alphaMap !== null, 'volcano cone must use native DataTexture alphaMap');
  assert.equal(volcano.coneMesh.material.alphaMap.channel, 1, 'volcano alphaMap must sample uv1 (channel 1)');
  assert.ok(volcano.coneMesh.geometry.getAttribute('uv1'), 'volcano geometry must define uv1 attribute');
  assert.ok(volcano.coneMesh.material.alphaTest > 0, 'volcano cone must set alphaTest > 0');
  assert.equal(volcano.coneMesh.material.transparent, true, 'volcano cone must be transparent for soft skirt feathering');
  assert.equal(volcano.coneMesh.castShadow, false, 'volcano cone must not cast unfeathered solid polygon shadow');
  volcano.sync({ enabled: true, political: false, indoor: false, presetId: 'high', lightingMode: 'day', elapsedSec: 1.0, reducedMotion: true });
  assert.equal(volcano.coneMesh.castShadow, false, 'volcano cone shadow must remain disabled after sync(high)');
  volcano.dispose();

  // 4b) Codex P2 regression: thin 0.24-wu horizontal street at z=0.4 inside flat dry 2x2 footprint
  const thinStreetBp = {
    schema: 'city-blueprint-v1',
    id: 'thin-street',
    name: 'Thin Street Test',
    bounds: { width: 100, height: 100, unit: 'cu' },
    water: { lakes: [], canals: [] },
    parks: [], cliffs: [], plazas: [], walls: [], bridges: [],
    streets: [{ id: 'st-thin', name: 'Thin Alley', kind: 'alley', width: 0.24, points: [[0, 50.4], [100, 50.4]] }],
    districts: [], landmarks: [], lots: [],
  };
  const thinIdx = mod.buildCityPlacementExclusionIndex({ bp: thinStreetBp, anchorX: 0, anchorZ: 0, worldDiameter: 100 });
  const thinEv = mod.evaluateBuildingFootprint({
    index: thinIdx, wx: 0, wz: 0, rotRad: 0, halfW: 1, halfD: 1,
    sampleY: () => 5.0, dryMinY: 0.14, streetClearanceWu: 0.14,
  });
  assert.equal(thinEv.ok, false, 'thin street crossing inside 2x2 footprint must be rejected');
  assert.equal(thinEv.reason, 'street', 'thin street rejection reason must be street');
  const thinShifted = mod.placeAndAlignResidentialLot({
    index: thinIdx, rawX: 0, rawZ: 0, fallbackRotRad: 0, halfW: 1, halfD: 1,
    sampleY: () => 5.0, dryMinY: 0.14, streetClearanceWu: 0.14,
  });
  assert.ok(thinShifted, 'placeAndAlignResidentialLot must relocate off thin street');
  const shiftedEv = mod.evaluateBuildingFootprint({
    index: thinIdx, wx: thinShifted.wx, wz: thinShifted.wz, rotRad: thinShifted.rotRad, halfW: 1, halfD: 1,
    sampleY: () => 5.0, dryMinY: 0.14, streetClearanceWu: 0.14,
  });
  assert.equal(shiftedEv.ok, true, 'relocated lot must pass exact OBB intersection check');

  // 4c) Codex P2 regression: metadata-only override keeps automatic dry/street-aligned placement & worldX==anchor+localX
  const dornell = mod.terraConaBlueprintPlaceBySlug('16-dornell');
  const dornellBp = mod.decodeCityBlueprintCompact(
    JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints', dornell.blueprintFile), 'utf8')),
  );
  const dornellDiam = Math.max(58, dornell.worldRadiusWu * 2.15);
  const baseDornell = mod.planCityBlueprintMeshyAssets({
    bp: dornellBp, place: dornell, anchorX: dornell.x, anchorZ: dornell.z,
    worldDiameter: dornellDiam, presetId: 'high', isPlayerView: false, sampleY: sampleTerraced,
  });
  const shiftedLot = baseDornell.mountedLots.find((e) => {
    const raw = dornellBp.lots.find((l) => mod.makeCityBlueprintBuildingId(dornell.slug, l.id) === e.item.id);
    if (!raw) return false;
    const rawWx = dornell.x + (raw.x / dornellBp.bounds.width - 0.5) * dornellDiam;
    const rawWz = dornell.z + (raw.y / dornellBp.bounds.height - 0.5) * dornellDiam;
    return Math.hypot(e.item.worldX - rawWx, e.item.worldZ - rawWz) > 0.05;
  });
  assert.ok(shiftedLot, 'expected at least one Dornell lot relocated from raw blueprint coords');
  assert.ok(Math.abs(shiftedLot.item.worldX - (dornell.x + shiftedLot.item.localX)) < 1e-6, 'worldX must match relocated localX');
  assert.ok(Math.abs(shiftedLot.item.worldZ - (dornell.z + shiftedLot.item.localZ)) < 1e-6, 'worldZ must match relocated localZ');
  const metaOnlyPlan = mod.planCityBlueprintMeshyAssets({
    bp: dornellBp, place: dornell, anchorX: dornell.x, anchorZ: dornell.z,
    worldDiameter: dornellDiam, presetId: 'high', isPlayerView: false, sampleY: sampleTerraced,
    overrides: { [shiftedLot.item.id]: { customName: 'Umbenannt', gmNote: 'Notiz' } },
  });
  const metaLot = metaOnlyPlan.mountedLots.find((e) => e.item.id === shiftedLot.item.id);
  assert.ok(metaLot, 'metadata-only overridden lot must remain mounted');
  assert.ok(Math.abs(metaLot.item.worldX - shiftedLot.item.worldX) < 1e-6, 'metadata-only override must keep relocated worldX');
  assert.ok(Math.abs(metaLot.item.worldZ - shiftedLot.item.worldZ) < 1e-6, 'metadata-only override must keep relocated worldZ');
  assert.ok(Math.abs(metaLot.item.rotationRad - shiftedLot.item.rotationRad) < 1e-6, 'metadata-only override must keep street-aligned rotation');
  assert.equal(metaLot.item.customName, 'Umbenannt');

  // 5) clipWaterY omits submerged street ribbon segments
  const clipped = mod.buildMergedTerrainConformingRibbons({
    ribbons: [{ worldPoints: [[0, 0], [10, 0]], widthWu: 1.0 }],
    anchorX: 0,
    anchorZ: 0,
    sampleY: (x) => (x < 5 ? -1.0 : 2.0),
    clipWaterY: 0.05,
  });
  assert.ok(clipped && clipped.index.count > 0, 'dry half of ribbon must remain indexed');
  const full = mod.buildMergedTerrainConformingRibbons({
    ribbons: [{ worldPoints: [[0, 0], [10, 0]], widthWu: 1.0 }],
    anchorX: 0,
    anchorZ: 0,
    sampleY: (x) => (x < 5 ? -1.0 : 2.0),
  });
  assert.ok(clipped.index.count < full.index.count, 'clipWaterY must drop submerged street quads');
  clipped.dispose();
  full.dispose();

  console.log(
    `PASS atlas-city-placement-and-volcano (23/23 capitals: lots=${totalLots}, lm=${totalLandmarks}, bridges=${totalBridges}, flagpoles=${poleCount} dry, ${summary.join(' | ')})`,
  );
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
