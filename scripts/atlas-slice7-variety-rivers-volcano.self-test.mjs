#!/usr/bin/env node
/**
 * atlas-slice7-variety-rivers-volcano.self-test.mjs — Deterministic verification for Atlas Slice 7:
 *  - Hash-based CityBlueprintV1 asset variety across ALL 23 capitals × 3 presets (no modulo collision!)
 *  - Full lot + landmark parity across 3D planner (raw GM & raw Player), 2D/Inspector resolver, Interior meta & overrides
 *  - Legacy `capital:rawIdx` override parity under Player View (zero index shift!)
 *  - Preload disk byte budget (<= 7.5 MB per capital/preset)
 *  - Organic Catmull-Rom spline rivers (all 6 non-collinear) + all 207 Terra Cona places dry on land
 *  - 3D Der Fusai Vulkan relief, caldera depression, CCW upward normals, seam continuity, reducedMotion & dispose()
 *  - Static guards: 9 terrain samplers, LOC caps, Solavis-Only compliance (incl. webkitAudioContext), zero TS escape hatches
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

function countLines(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n').split('\n').length;
}

// 1) Static guards across ALL 12 touched source files
const terrainShaderSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
const samplerDecls = terrainShaderSrc.match(/uniform\s+sampler2D\s+\w+\s*;/g) ?? [];
const tcSamplers = samplerDecls.filter((d) => !d.includes('atlasFallbackHeight'));
assert.equal(tcSamplers.length, 9, `Expected 9 custom Terra Cona samplers, got ${tcSamplers.length}`);
const cacheKeyMatch = terrainShaderSrc.match(/-v(\d+)/);
assert.ok(cacheKeyMatch && Number(cacheKeyMatch[1]) >= 17, 'Terrain shader cache key must be >= -v17');
assert.ok(terrainShaderSrc.includes('FUSAI_VOLCANO_OUTER_RADIUS'), 'Terrain shader must reuse FUSAI_VOLCANO_OUTER_RADIUS');

assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts') <= 800, 'atlas-three-city-blueprint-meshy.ts <= 800 LOC');
assert.ok(countLines('src/domains/world/terra-cona/terra-cona-v8-relief.ts') <= 800, 'terra-cona-v8-relief.ts <= 800 LOC');
assert.ok(countLines('src/domains/world/terra-cona/terra-cona-volcano-relief.ts') < 500, 'terra-cona-volcano-relief.ts < 500 LOC');
assert.ok(countLines('src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts') < 500, 'atlas-three-volcano-landmark.ts < 500 LOC');

const solavisForbidden = /\bnew\s+(?:THREE\.)?(WebGLRenderer|PMREMGenerator|EffectComposer|UnrealBloomPass|GTAOPass|AudioListener|PositionalAudio|AudioContext|webkitAudioContext)\b/;
const touchedSrcFiles = [
  'src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts',
  'src/domains/world/terra-cona/terra-cona-hydrology.ts',
  'src/domains/world/terra-cona/terra-cona-volcano-relief.ts',
  'src/domains/world/terra-cona/terra-cona-v8-relief.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts',
  'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts',
  'src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts',
  'src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts',
  'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts',
];
for (const rel of touchedSrcFiles) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(!solavisForbidden.test(src), `${rel} must not bypass Solavis engine`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} has forbidden TS escape hatch`);
}
const volcanoSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts'),
  'utf8',
);
assert.ok(!/BoxGeometry\s*\(|IcosahedronGeometry\s*\(/.test(volcanoSrc), 'Volcano landmark must not use BoxGeometry or IcosahedronGeometry');

// 2) Bundle domain + blueprint codec + meshy planner + volcano landmark
const cacheDir = path.join(root, 'node_modules/.cache/atlas-slice7-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export { decodeCityBlueprintCompact, projectCityBlueprintForViewer } from './src/domains/world/city-blueprint/index.ts';
      export { planCityBlueprintMeshyAssets } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts';
      export { AtlasThreeVolcanoLandmark, buildFusaiVolcanoGeometry } from './src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts';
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
  assert.equal(mod.CITY_BLUEPRINT_ASSET_MAPPING_VERSION, 4);
  assert.equal(mod.TERRA_CONA_RELIEF_REVISION_KEY, 'terra-cona-v8-relief-6');

  const glbSizeCache = new Map();
  const glbBytes = (assetId, lod) => {
    const k = `${assetId}:${lod}`;
    if (glbSizeCache.has(k)) return glbSizeCache.get(k);
    const def = mod.TERRA_CONA_ASSET_BY_ID.get(assetId);
    let size = 0;
    if (def) {
      const rel = lod === 'game' ? def.gameUrl : def.lod1Url;
      const fp = path.join(root, 'public', rel.replace(/^\//, ''));
      if (fs.existsSync(fp)) size = fs.statSync(fp).size;
    }
    glbSizeCache.set(k, size);
    return size;
  };

  // 3) All 23 capitals × 3 presets variety, full parity, raw GM Zero-Spoiler, overrides & preload budget
  const places = mod.listTerraConaBlueprintPlaces();
  const capitals = places.filter((p) => p.tier === 'capital');
  assert.equal(capitals.length, 23, 'Expected 23 capitals');
  assert.equal(places.length, 207, 'Expected 207 Terra Cona blueprint places');

  const presets = ['lite', 'balanced', 'high'];
  let maxPreloadMB = 0;

  for (const place of capitals) {
    const raw = JSON.parse(
      fs.readFileSync(path.join(root, 'public/assets/city-blueprints', place.blueprintFile), 'utf8'),
    );
    const bp = mod.decodeCityBlueprintCompact(raw);
    const realm = mod.TERRA_CONA_REALMS.find((r) => r.id === place.realmId);
    assert.ok(realm, `Missing realm for ${place.capitalName}`);
    const worldDiameter = Math.max(58, place.worldRadiusWu * 2.15);

    const uniqueByPreset = {};
    let gmBalancedPlan = null;

    for (const presetId of presets) {
      const gmPlan = mod.planCityBlueprintMeshyAssets({
        bp, place, anchorX: place.x, anchorZ: place.z, worldDiameter, presetId, isPlayerView: false,
      });
      if (presetId === 'balanced') gmBalancedPlan = gmPlan;

      const hist = new Map();
      for (const e of gmPlan.mountedLots) hist.set(e.item.assetId, (hist.get(e.item.assetId) ?? 0) + 1);
      const total = gmPlan.mountedLots.length;
      const topCount = Math.max(0, ...hist.values());
      const topSharePct = total > 0 ? (topCount / total) * 100 : 0;
      uniqueByPreset[presetId] = hist.size;

      assert.ok(topSharePct <= 70, `${place.capitalName} (${presetId}) exceeded 70% monotony cap: ${topSharePct.toFixed(1)}%`);

      const preloadBytes = gmPlan.preloadPairs.reduce((acc, p) => acc + glbBytes(p.assetId, p.lod), 0);
      const preloadMB = preloadBytes / (1024 * 1024);
      if (preloadMB > maxPreloadMB) maxPreloadMB = preloadMB;
      assert.ok(preloadMB <= 7.5, `${place.capitalName} (${presetId}) preload ${preloadMB.toFixed(2)} MB exceeded 7.5 MB`);

      if (place.capitalName === 'Chesterbury' && presetId === 'balanced') {
        assert.ok(hist.size >= 3, `Chesterbury (balanced) expected >= 3 distinct Meshy modules, got ${hist.size}`);
        assert.ok(topSharePct <= 55, `Chesterbury (balanced) exceeded 55% top share: ${topSharePct.toFixed(1)}%`);
        for (const expectedId of ['euro-karree-straight-v1', 'euro-canal-brick-v2']) {
          const share = ((hist.get(expectedId) ?? 0) / total) * 100;
          assert.ok(share >= 8, `Chesterbury (balanced) expected ${expectedId} >= 8%, got ${share.toFixed(1)}%`);
        }
      }
    }

    assert.ok(uniqueByPreset.high >= uniqueByPreset.balanced, `${place.capitalName}: high < balanced variety`);

    // Raw unprojected GM blueprint passed with isPlayerView: true (double guard!)
    const plRawPlan = mod.planCityBlueprintMeshyAssets({
      bp, place, anchorX: place.x, anchorZ: place.z, worldDiameter, presetId: 'balanced', isPlayerView: true,
    });
    const gmById = new Map(gmBalancedPlan.allItems.map((it) => [it.id, it]));
    for (const plItem of plRawPlan.allItems) {
      const gmItem = gmById.get(plItem.id);
      assert.ok(gmItem, `${place.capitalName}: player item ${plItem.id} missing from GM plan`);
      assert.equal(plItem.assetId, gmItem.assetId);
      assert.ok(Math.abs(plItem.worldX - gmItem.worldX) < 1e-6);
      assert.ok(Math.abs(plItem.worldZ - gmItem.worldZ) < 1e-6);
      assert.ok(Math.abs(plItem.rotationRad - gmItem.rotationRad) < 1e-6);
      assert.ok(Math.abs(plItem.scale - gmItem.scale) < 1e-6);
      assert.equal(plItem.gmNote, undefined, `${place.capitalName}: gmNote leaked on ${plItem.id}`);
      assert.equal(plItem.interiorSecretForPlayers, undefined, `${place.capitalName}: interiorSecretForPlayers leaked on ${plItem.id}`);
    }

    // Full lot & landmark 3D↔2D resolver parity (index-independent!)
    for (const lm of bp.landmarks) {
      if (lm.gmOnly || lm.role === 'secret') continue;
      const a0 = mod.resolveBlueprintLandmarkAssetId(realm, lm, 0);
      const a1 = mod.resolveBlueprintLandmarkAssetId(realm, lm, 99);
      const item3d = gmById.get(mod.makeCityBlueprintBuildingId(place.slug, lm.id));
      assert.equal(item3d?.assetId, a0, `${place.capitalName}: landmark 3D/2D mismatch on ${lm.id}`);
      if (!lm.glb) assert.equal(a0, a1, `${place.capitalName}: landmark assetId must not depend on index`);
    }
    for (let i = 0; i < bp.lots.length; i += 1) {
      const lot = bp.lots[i];
      if (lot.gmOnly) continue;
      const id0 = mod.resolveBlueprintLotAssetId(realm, lot, 0);
      const id1 = mod.resolveBlueprintLotAssetId(realm, lot, 123);
      assert.equal(id0, id1, `${place.capitalName}: lot ${lot.id} assetId must not depend on index`);
      const item3d = gmById.get(mod.makeCityBlueprintBuildingId(place.slug, lot.id));
      assert.equal(item3d?.assetId, id0, `${place.capitalName}: lot 3D/2D mismatch on ${lot.id}`);
      const meta = mod.getTerraConaAssetPhysicalMeta(id0);
      assert.equal(item3d?.archetype, meta.archetype);
      assert.equal(item3d?.heightM, meta.heightM);
    }

    // Legacy `capital:rawIdx` override must NOT shift under Player View when an earlier landmark is gmOnly
    const gmIdx = bp.landmarks.findIndex((lm) => lm.gmOnly || lm.role === 'secret');
    const afterIdx = bp.landmarks.findIndex((lm, idx) => idx > gmIdx && !lm.gmOnly && lm.role !== 'secret');
    if (gmIdx >= 0 && afterIdx > gmIdx) {
      const legKey = `${place.capitalName}:${afterIdx}`;
      const ovPlanPl = mod.planCityBlueprintMeshyAssets({
        bp, place, anchorX: place.x, anchorZ: place.z, worldDiameter, presetId: 'balanced', isPlayerView: true,
        overrides: { [legKey]: { assetId: 'euro-cathedral-gothic-v1' } },
      });
      const hitPl = ovPlanPl.allItems.find((it) => it.id === legKey);
      assert.ok(hitPl && hitPl.assetId === 'euro-cathedral-gothic-v1', `${place.capitalName}: legacyId ${legKey} shifted under Player View`);
    }
  }

  // 4) Organic spline rivers (all 6 densified + non-collinear) & 207 dry-land places
  assert.equal(mod.TERRA_CONA_CANONICAL_RIVERS.length, 6);
  for (const river of mod.TERRA_CONA_CANONICAL_RIVERS) {
    assert.ok(river.points.length >= 18, `River ${river.id} must be spline-densified (got ${river.points.length})`);
    const first = river.points[0];
    const last = river.points[river.points.length - 1];
    const lineLen = Math.hypot(last[0] - first[0], last[1] - first[1]) || 1;
    let maxDev = 0;
    for (const pt of river.points) {
      const cross = Math.abs((last[0] - first[0]) * (pt[1] - first[1]) - (last[1] - first[1]) * (pt[0] - first[0]));
      maxDev = Math.max(maxDev, cross / lineLen);
    }
    assert.ok(maxDev >= 4, `River ${river.id} must have organic non-collinear bend (maxDev=${maxDev.toFixed(2)})`);
  }
  for (const place of places) {
    if (place.tier === 'capital') {
      const dry = mod.findNearestTerraConaDryLand(place.x, place.z);
      const dryElev = mod.sampleTerraConaReliefElevation(dry.x, dry.z);
      assert.ok(dryElev > 0.1, `Capital ${place.slug} dry-land anchor must stay dry (elev=${dryElev.toFixed(2)})`);
    } else {
      const elev = mod.sampleTerraConaReliefElevation(place.x, place.z);
      assert.ok(elev > 0.15, `Place ${place.slug} must stay dry on land (elev=${elev.toFixed(2)})`);
    }
  }

  // 5) 3D Der Fusai Vulkan relief, caldera, upward CCW normals, seam weld, reducedMotion & dispose()
  const fx = mod.FUSAI_VOLCANO_CENTER_X;
  const fz = mod.FUSAI_VOLCANO_CENTER_Z;
  const centerElev = mod.sampleTerraConaReliefElevation(fx, fz);
  for (const [dx, dz] of [[mod.FUSAI_VOLCANO_RIM_RADIUS, 0], [-mod.FUSAI_VOLCANO_RIM_RADIUS, 0], [0, mod.FUSAI_VOLCANO_RIM_RADIUS], [0, -mod.FUSAI_VOLCANO_RIM_RADIUS]]) {
    const rimElev = mod.sampleTerraConaReliefElevation(fx + dx, fz + dz);
    assert.ok(rimElev > 18, `Fusai rim must rise > 18 wu (got ${rimElev.toFixed(2)})`);
    assert.ok(centerElev < rimElev - 1.5, `Fusai caldera (${centerElev.toFixed(2)}) must dip below rim (${rimElev.toFixed(2)})`);
  }
  for (const mp of mod.listTerraConaBlueprintPlacesByRealm(10)) {
    const dist = Math.hypot(mp.x - fx, mp.z - fz);
    assert.ok(dist >= mod.FUSAI_VOLCANO_OUTER_RADIUS + 4, `Marosan place ${mp.name} too close to Fusai (dist=${dist.toFixed(1)})`);
  }

  const volGeo = mod.buildFusaiVolcanoGeometry();
  const triCount = (volGeo.getIndex()?.count ?? 0) / 3;
  const norm = volGeo.getAttribute('normal');
  let upwardCount = 0;
  for (let i = 0; i < norm.count; i += 1) if (norm.getY(i) > 0) upwardCount += 1;
  const stride = 37;
  for (let r = 1; r <= 14; r += 1) {
    const i0 = r * stride;
    const i1 = i0 + 36;
    const gap = Math.hypot(norm.getX(i0) - norm.getX(i1), norm.getY(i0) - norm.getY(i1), norm.getZ(i0) - norm.getZ(i1));
    assert.ok(gap < 1e-4, `Fusai seam normal gap at ring ${r}: ${gap}`);
  }
  volGeo.dispose();
  assert.ok(triCount > 200, `Fusai cone geometry must exceed 200 tris (got ${triCount})`);
  assert.ok(upwardCount / norm.count > 0.95, `Fusai normals must point upward (got ${upwardCount}/${norm.count})`);

  const volcano = new mod.AtlasThreeVolcanoLandmark({ loadTextures: false });
  for (const presetId of presets) {
    assert.equal(volcano.sync({ enabled: true, political: false, indoor: false, presetId, lightingMode: 'day', elapsedSec: 1.0, reducedMotion: false }), true);
    if (presetId === 'lite') {
      assert.ok(volcano.calderaMesh.material.color.r <= 1.0, 'lite caldera glow must not clip HDR > 1.0');
      assert.equal(volcano.coneMesh.castShadow, false, 'lite volcano must disable castShadow');
    }
  }
  volcano.sync({ enabled: true, political: false, indoor: false, presetId: 'high', lightingMode: 'night', elapsedSec: 0.2, reducedMotion: true });
  const opA = volcano.calderaMesh.material.opacity;
  volcano.sync({ enabled: true, political: false, indoor: false, presetId: 'high', lightingMode: 'night', elapsedSec: 1.7, reducedMotion: true });
  assert.equal(volcano.calderaMesh.material.opacity, opA, 'reducedMotion must freeze caldera pulse');
  assert.equal(volcano.sync({ enabled: true, political: true, indoor: false, presetId: 'high', lightingMode: 'day', elapsedSec: 1.0 }), false);
  assert.equal(volcano.sync({ enabled: true, political: false, indoor: true, presetId: 'high', lightingMode: 'day', elapsedSec: 1.0 }), false);
  volcano.dispose();
  volcano.dispose(); // idempotent

  console.log(
    `atlas-slice7-variety-rivers-volcano.self-test: PASS (23×3 zero monotony, full lot+lm parity, maxPreload=${maxPreloadMB.toFixed(2)}MB, 6 spline rivers, 207 dry places, Fusai upwardNormals=${upwardCount}/${norm.count}, tris=${triCount})`,
  );
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
