#!/usr/bin/env node
/**
 * city-blueprint-atlas-3d.self-test.mjs — Verification for PR 2:
 *  - All 207 Terra Cona CityBlueprintV1 places (23 capitals + 69 medium + 115 small)
 *  - Every settlement sits on verified dry land, clear of lakes/islands, capitals & siblings
 *  - CityBlueprintLoader LRU cache, AbortSignal cancellation & fail-closed isPlayerView redaction
 *  - Headless Three.js mounting & disposal for Dornell, Durgai, Margheritano, tur-qamar, tur-bahla
 *  - Space-safe building IDs -> valid TerraConaBuildingInteriorDoc (EG + upper + cellar + dungeon)
 *  - Hierarchy tree exposes all 184 blueprint settlements across 23 realms
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

// Check LOC limits on all new PR 2 files
for (const rel of [
  'src/infrastructure/world/city-blueprint/city-blueprint-loader.ts',
  'src/infrastructure/world/city-blueprint/index.ts',
  'src/domains/world/terra-cona/terra-cona-city-blueprint-places.ts',
  'src/domains/world/terra-cona/terra-cona-city-blueprint-places-data.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts',
]) {
  const txt = readFileSync(path.join(root, rel), 'utf8');
  const loc = txt.replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(loc < 600, `${rel} must be < 600 LOC (got ${loc})`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(txt), `${rel} has forbidden escape hatch`);
}

const cacheDir = path.join(root, 'node_modules/.cache/city-blueprint-atlas-3d-test');
mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export { TERRA_CONA_BUILDING_ID_RE } from './src/domains/world/atlas/terra-cona-building-edits.ts';
      export { CityBlueprintLoader } from './src/infrastructure/world/city-blueprint/index.ts';
      export { AtlasThreeCityBlueprintLayer } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts';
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

const mod = await import(pathToFileURL(bundlePath).href);

console.log('CityBlueprint Atlas 3D: verifying 207 dry-land Terra Cona placements…');
const places = mod.listTerraConaBlueprintPlaces();
const capitals = places.filter((p) => p.tier === 'capital');
const mediums = places.filter((p) => p.tier === 'medium');
const smalls = places.filter((p) => p.tier === 'small');

assert.equal(places.length, 207, `Expected 207 places, got ${places.length}`);
assert.equal(capitals.length, 23, `Expected 23 capitals, got ${capitals.length}`);
assert.equal(mediums.length, 69, `Expected 69 medium settlements, got ${mediums.length}`);
assert.equal(smalls.length, 115, `Expected 115 small settlements, got ${smalls.length}`);

const settlements = [...mediums, ...smalls];
let minSibDist = Infinity;
let minCapMargin = Infinity;

for (const place of places) {
  const fullPath = path.join(root, 'public/assets/city-blueprints', place.blueprintFile);
  assert.ok(existsSync(fullPath), `Missing blueprint file for ${place.slug}: ${place.blueprintFile}`);
  const sampleId = mod.makeCityBlueprintBuildingId(place.slug, 'lot-0001');
  assert.ok(mod.TERRA_CONA_BUILDING_ID_RE.test(sampleId), `Invalid building ID: ${sampleId}`);
  assert.ok(!sampleId.includes(' '), `Building ID must be space-safe: ${sampleId}`);
}

for (const s of settlements) {
  assert.ok(
    mod.isTerraConaLand(s.x, s.z),
    `Settlement ${s.slug} (${s.name}) placed in water at (${s.x}, ${s.z})`,
  );
  const elev = mod.sampleTerraConaReliefElevation(s.x, s.z);
  assert.ok(
    elev > mod.TERRA_CONA_RELIEF_WATER_LEVEL,
    `Settlement ${s.slug} elevation ${elev} <= water level ${mod.TERRA_CONA_RELIEF_WATER_LEVEL}`,
  );
  assert.equal(
    mod.findTerraConaLakeIslandOwner(s.x, s.z),
    null,
    `Settlement ${s.slug} collided with a lake sanctuary island`,
  );
  for (const lake of mod.TERRA_CONA_CANONICAL_LAKES) {
    for (const lb of lake.lobes) {
      const dx = (s.x - lb.cx) / lb.rx;
      const dz = (s.z - lb.cz) / lb.rz;
      assert.ok(dx * dx + dz * dz >= 1, `Settlement ${s.slug} collided with lake ${lake.name}`);
    }
  }
  for (const cap of capitals) {
    const d = Math.hypot(s.x - cap.x, s.z - cap.z);
    minCapMargin = Math.min(minCapMargin, d - cap.worldRadiusWu);
    assert.ok(
      d >= cap.worldRadiusWu + 1.5,
      `Settlement ${s.slug} overlaps capital ${cap.name} (dist=${d.toFixed(2)}, r=${cap.worldRadiusWu})`,
    );
  }
}

for (let i = 0; i < settlements.length; i += 1) {
  for (let j = i + 1; j < settlements.length; j += 1) {
    const a = settlements[i];
    const b = settlements[j];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    minSibDist = Math.min(minSibDist, d);
    assert.ok(
      d >= 4.0,
      `Sibling settlements ${a.slug} and ${b.slug} too close (${d.toFixed(2)} wu)`,
    );
  }
}

// Verify hierarchy tree exposes all 184 blueprint settlements across 23 realms
const tree = mod.buildTerraConaHierarchyTree({ isPlayerView: true });
assert.equal(tree.realms.length, 23);
const treeBpCount = tree.realms.reduce((sum, r) => sum + r.blueprintSettlements.length, 0);
assert.equal(treeBpCount, 184, `Expected 184 hierarchy blueprintSettlements, got ${treeBpCount}`);
assert.equal(
  mod.listTerraConaBlueprintMapLabels().length,
  184,
  'Expected 184 blueprint map labels',
);

// Mock fetch backed by public/assets/city-blueprints/
const originalFetch = globalThis.fetch;
let fetchCount = 0;
globalThis.fetch = async (url, init) => {
  fetchCount += 1;
  const rel = String(url).replace(/^\/assets\/city-blueprints\//, '');
  const full = path.join(root, 'public/assets/city-blueprints', rel);
  if (!existsSync(full)) {
    return new Response('not found', { status: 404 });
  }
  if (init?.signal?.aborted) {
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  }
  const text = readFileSync(full, 'utf8');
  return new Response(text, {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

try {
  console.log('CityBlueprint Atlas 3D: verifying loader caching, abort & Zero-Spoiler…');
  const loader = new mod.CityBlueprintLoader();
  const gmDornell = await loader.loadBlueprintByFile('capitals/16-dornell.json', { isPlayerView: false });
  const playerDornell = await loader.loadBlueprintByFile('capitals/16-dornell.json'); // default fail-closed!
  assert.equal(fetchCount, 1, 'Second load should hit in-memory LRU cache');
  assert.equal(gmDornell.landmarks.length, 16);
  assert.equal(playerDornell.landmarks.length, 13);
  assert.ok(playerDornell.landmarks.every((lm) => !lm.gmOnly && lm.role !== 'secret'));

  // Aborted signal rejects immediately without throwing unhandled error
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    loader.loadBlueprintByFile('capitals/12-durgai.json', { signal: ac.signal }),
    (err) => err instanceof Error && err.name === 'AbortError',
  );

  // Unsafe path traversal rejected
  await assert.rejects(loader.loadBlueprintByFile('../package.json'));

  console.log('CityBlueprint Atlas 3D: mounting Dornell, Durgai, Margheritano, tur-qamar, tur-bahla…');
  const layer = new mod.AtlasThreeCityBlueprintLayer(loader);
  layer.handleContextRestored(); // safe before any detail mount / lazy texture creation
  const targets = [
    { slug: '16-dornell', minLots: 2500, gmLandmarks: 16, playerLandmarks: 13 },
    { slug: '12-durgai', minLots: 2500, gmLandmarks: 16, playerLandmarks: 13 },
    { slug: '23-margheritano', minLots: 2500, gmLandmarks: 16, playerLandmarks: 13 },
    { slug: 'tur-qamar', minLots: 600, gmLandmarks: 8, playerLandmarks: 6 },
    { slug: 'tur-bahla', minLots: 150, gmLandmarks: 5, playerLandmarks: 4 },
  ];

  for (const t of targets) {
    const place = mod.terraConaBlueprintPlaceBySlug(t.slug);
    assert.ok(place, `Missing place ${t.slug}`);

    await layer.sync({
      enabled: true,
      mapScale: 'world',
      span: 40,
      cameraX: place.x,
      cameraZ: place.z,
      presetId: 'balanced',
      settlementCapital: null,
      activeBlueprintSlug: t.slug,
      isPlayerView: false,
      sampleGroundY: () => 2.5,
    });
    const gmStats = layer.getStats();
    assert.equal(gmStats.activeSlug, t.slug);
    assert.equal(gmStats.worldSettlementNodes, 184);
    assert.ok(gmStats.loadedLots >= t.minLots, `${t.slug} lots ${gmStats.loadedLots} < ${t.minLots}`);
    assert.equal(gmStats.loadedLandmarks, t.gmLandmarks, `${t.slug} GM landmarks mismatch`);

    const rendered = layer.listRenderedBuildings();
    assert.ok(rendered.length >= t.minLots + t.gmLandmarks);
    const sampleLot = rendered.find((h) => !h.landmark);
    assert.ok(sampleLot, `${t.slug} must expose pickable residential lot`);
    assert.ok(mod.TERRA_CONA_BUILDING_ID_RE.test(sampleLot.buildingId), `${t.slug} ID invalid: ${sampleLot.buildingId}`);
    const interior = mod.buildTerraConaBuildingInteriorDoc({
      capital: sampleLot.capital,
      buildingId: sampleLot.buildingId,
      assetId: sampleLot.assetId,
      landmark: sampleLot.landmark,
      customName: sampleLot.customName,
      kind: sampleLot.kind,
      siteName: sampleLot.siteName,
    });
    assert.ok(interior.totalFloorCount >= 2, `${t.slug} interior must generate >= 2 floors`);
    assert.ok(interior.key.startsWith('tc-bldg:'), `${t.slug} interior key invalid`);

    // Verify player view redacts gmOnly landmarks from 3D scene & picking metadata
    await layer.sync({
      enabled: true,
      mapScale: 'world',
      span: 40,
      cameraX: place.x,
      cameraZ: place.z,
      presetId: 'balanced',
      settlementCapital: null,
      activeBlueprintSlug: t.slug,
      isPlayerView: true,
      sampleGroundY: () => 2.5,
    });
    const playerStats = layer.getStats();
    assert.equal(playerStats.loadedLandmarks, t.playerLandmarks, `${t.slug} player landmarks leaked gmOnly`);
    assert.ok(
      layer.listRenderedBuildings().every((h) => h.interiorSecretForPlayers !== true && h.gmNote === undefined),
      `${t.slug} player view leaked secret hit metadata`,
    );

    // Regression: ground/water/street/park/wall surfaces must face +Y (overhead camera)
    let surfaceChecks = 0;
    layer.group.traverse((obj) => {
      if (
        obj.isMesh &&
        !obj.isInstancedMesh &&
        typeof obj.name === 'string' &&
        (obj.name.includes('city-bp-park:') ||
          obj.name.includes('city-bp-lake:') ||
          obj.name.includes('city-bp-canal:') ||
          obj.name.includes('city-bp-street:') ||
          obj.name.includes('city-bp-wall:'))
      ) {
        const nAttr = obj.geometry.getAttribute('normal');
        if (nAttr && nAttr.count > 0) {
          let sumY = 0;
          for (let i = 0; i < nAttr.count; i += 1) sumY += nAttr.getY(i);
          assert.ok(sumY / nAttr.count > 0.5, `${obj.name} normal must point +Y (got ${(sumY / nAttr.count).toFixed(2)})`);
          surfaceChecks += 1;
        }
      }
    });
    assert.ok(surfaceChecks > 0, `${t.slug} should have checked >= 1 surface mesh normal`);
  }

  // Regression P1: retained city detail at span in [120, 150) must reproject when switching GM -> Player
  const dornellPlace = mod.terraConaBlueprintPlaceBySlug('16-dornell');
  await layer.sync({
    enabled: true,
    mapScale: 'world',
    span: 40,
    cameraX: dornellPlace.x,
    cameraZ: dornellPlace.z,
    presetId: 'balanced',
    settlementCapital: null,
    isPlayerView: false,
    sampleGroundY: () => 2.5,
  });
  assert.equal(layer.getStats().loadedLandmarks, 16, 'GM view at span=40 should have 16 landmarks');
  await layer.sync({
    enabled: true,
    mapScale: 'world',
    span: 135,
    cameraX: dornellPlace.x,
    cameraZ: dornellPlace.z,
    presetId: 'balanced',
    settlementCapital: null,
    isPlayerView: true,
    sampleGroundY: () => 2.5,
  });
  assert.equal(
    layer.getStats().loadedLandmarks,
    13,
    'Retained detail at span=135 must reproject secret landmarks on GM -> Player switch',
  );
  assert.ok(
    layer.listRenderedBuildings().every((h) => h.interiorSecretForPlayers !== true && h.gmNote === undefined),
    'Retained detail at span=135 must strip secret metadata in player view',
  );

  // Regression P2: building edit deletion & rename must invalidate cached city detail
  const sampleBeforeEdit = layer.listRenderedBuildings().find((h) => !h.landmark);
  assert.ok(sampleBeforeEdit, 'Need sample lot before edit test');
  const countBeforeDelete = layer.getStats().loadedLots;
  await layer.sync({
    enabled: true,
    mapScale: 'world',
    span: 40,
    cameraX: dornellPlace.x,
    cameraZ: dornellPlace.z,
    presetId: 'balanced',
    settlementCapital: null,
    activeBlueprintSlug: '16-dornell',
    isPlayerView: false,
    buildingEdits: {
      overrides: {
        [sampleBeforeEdit.buildingId]: { id: sampleBeforeEdit.buildingId, deleted: true },
      },
      customBuildings: [],
    },
    sampleGroundY: () => 2.5,
  });
  assert.equal(layer.getStats().loadedLots, countBeforeDelete - 1, 'Deleted lot must be removed immediately');
  assert.equal(layer.getBuildingHitById(sampleBeforeEdit.buildingId), null, 'Deleted lot must not stay pickable');

  const sampleForRename = layer.listRenderedBuildings().find((h) => !h.landmark);
  await layer.sync({
    enabled: true,
    mapScale: 'world',
    span: 40,
    cameraX: dornellPlace.x,
    cameraZ: dornellPlace.z,
    presetId: 'balanced',
    settlementCapital: null,
    activeBlueprintSlug: '16-dornell',
    isPlayerView: false,
    buildingEdits: {
      overrides: {
        [sampleForRename.buildingId]: {
          id: sampleForRename.buildingId,
          customName: 'Umbenanntes Kontor',
          gmNote: 'Geheime Notiz',
        },
      },
      customBuildings: [],
    },
    sampleGroundY: () => 2.5,
  });
  const renamedHit = layer.getBuildingHitById(sampleForRename.buildingId);
  assert.equal(renamedHit?.customName, 'Umbenanntes Kontor', 'Renamed lot metadata must refresh immediately');
  assert.equal(renamedHit?.gmNote, 'Geheime Notiz', 'GM note metadata must refresh immediately');

  // Verify handleContextRestored() and pickBuildingWithDistance() after detail mount
  layer.handleContextRestored();
  const THREE = await import('three');
  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(sampleForRename.worldX, sampleForRename.worldY + 40, sampleForRename.worldZ),
    new THREE.Vector3(0, -1, 0),
  );
  const distPick = layer.pickBuildingWithDistance(raycaster);
  assert.ok(distPick, 'pickBuildingWithDistance should hit mounted building directly beneath ray');
  assert.ok(
    Number.isFinite(distPick.distance) && distPick.distance >= 0,
    `Expected finite distance >= 0, got ${distPick.distance}`,
  );
  assert.ok(distPick.hit.buildingId.length > 0, 'Picked hit must carry buildingId');

  // Zoom-out + dispose verification
  const disposedBefore = layer.getStats().disposedCount;
  assert.ok(disposedBefore >= 5, `Expected city switches to dispose prior groups (${disposedBefore})`);
  layer.dispose();
  layer.dispose(); // idempotent
  assert.equal(layer.group.children.length, 0, 'layer.group must be empty after dispose()');
  assert.equal(layer.listRenderedBuildings().length, 0, 'pickable hits must be empty after dispose()');

  console.log(
    `CityBlueprint Atlas 3D self-test PASSED: 207 dry-land places (minSibDist=${minSibDist.toFixed(2)} wu, ` +
      `minCapMargin=${minCapMargin.toFixed(2)} wu), 5 target cities mounted, Zero-Spoiler, interiors & idempotent dispose verified.`,
  );
} finally {
  globalThis.fetch = originalFetch;
  rmSync(cacheDir, { recursive: true, force: true });
}
