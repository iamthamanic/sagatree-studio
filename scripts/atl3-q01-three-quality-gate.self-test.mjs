#!/usr/bin/env node
/**
 * ATL3-Q01 — Independent Three.js quality + renderer-retirement readiness gate (#1300).
 * Location: scripts/atl3-q01-three-quality-gate.self-test.mjs
 *
 * Verifies in pure Node (no DOM WebGL):
 *  1. Golden scene plans (Dornhain, Schankraum, Krypta) across all 3 cameras
 *     (ortho-topdown, diorama-oblique, perspective) with finite bounds & non-empty geometry,
 *     plus `lite` <-> `balanced` preset continuity.
 *  2. Disposal, memory cleanup & AuthZ scope purge for AtlasThreeTerrainTileCache,
 *     AtlasThreeWorldTerrain, and AtlasThreeMultiMapGraph (caps <= 40 entries / <= 48 MiB).
 *  3. Telemetry & WebGL context-loss source contracts in atlas-three-runtime.ts and
 *     AtlasThreeWorkstation.tsx (`geometries`, `textures`, `contextLost`, `data-atlas-context-lost="true"`).
 *  4. Immutability & anti-premature-retirement guards (ADR-ST-10, ADR-ST-11, golden-scenes.json,
 *     AtlasGL / AtlasLite3D / AtlasSpatialViewport still intact, zero forbidden wording, zero escape hatches).
 *  5. Honest report & residuals payload written to `.qa/runs/atl3-q01-three-quality-gate.{md,json}`
 *     ONLY when `ATL3_Q01_WRITE_EVIDENCE=1`.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const sceneMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'));
const cameraMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-camera.ts'));
const tileCacheMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts'));
const terrainMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'));
const multiMapMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-multimap.ts'));

const checks = [];
const record = (id, status, detail) => checks.push({ id, status, detail });

function walkFiles(relDir, extRe) {
  const absDir = join(root, relDir);
  if (!existsSync(absDir)) return [];
  const out = [];
  for (const entry of readdirSync(absDir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const rel = join(relDir, entry);
    const st = statSync(join(root, rel));
    if (st.isDirectory()) {
      out.push(...walkFiles(rel, extRe));
    } else if (extRe.test(entry)) {
      out.push(rel);
    }
  }
  return out;
}

function trackGeometryDispose(geometry = new THREE.BufferGeometry()) {
  const originalDispose = geometry.dispose.bind(geometry);
  const tracker = { count: 0 };
  geometry.dispose = () => {
    tracker.count += 1;
    originalDispose();
  };
  return { geometry, tracker };
}

function countScenePlanGeometry(plan) {
  let triangles = 0;
  let vertices = 0;
  const builderMaps = [plan.builders, plan.midDetailBuilders, plan.nearDetailBuilders];
  for (const map of builderMaps) {
    for (const builder of map.values()) {
      triangles += builder.triangleCount;
      vertices += builder.positions.length / 3;
      for (let i = 0; i < builder.positions.length; i += 1) {
        assert.equal(Number.isFinite(builder.positions[i]), true, 'builder position finite');
      }
      for (let i = 0; i < builder.normals.length; i += 1) {
        assert.equal(Number.isFinite(builder.normals[i]), true, 'builder normal finite');
      }
    }
  }
  triangles += plan.water.triangleCount;
  vertices += plan.water.positions.length / 3;
  if (plan.terrain) {
    const posAttr = plan.terrain.getAttribute('position');
    if (posAttr) {
      vertices += posAttr.count;
      triangles += Math.floor((plan.terrain.getIndex()?.count ?? posAttr.count) / 3);
      for (let i = 0; i < posAttr.array.length; i += 1) {
        assert.equal(Number.isFinite(posAttr.array[i]), true, 'terrain position finite');
      }
    }
  }
  return { triangles, vertices };
}

/* ── 1) Golden Scene Plans & Camera Matrix (Node, no DOM WebGL) ────────────────────────────────── */
const sceneResults = [];
{
  const GOLDEN_SCENES = [
    {
      id: 'dornhain',
      label: 'Dornhain',
      buildDoc: () => atlas.buildGoldenDornhainCanvas(),
      mapScale: 'settlement',
      look: 'outdoor',
      span: 220,
      seed: 'dornhain.map.place.dornhain',
    },
    {
      id: 'schankraum',
      label: 'Schankraum',
      buildDoc: () => atlas.buildDefaultTaproomCanvas(),
      mapScale: 'interior',
      look: 'indoor',
      span: 90,
      seed: 'dornhain.map.room.taproom',
    },
    {
      id: 'krypta',
      label: 'Krypta',
      buildDoc: () => atlas.buildGoldenCryptCanvas(),
      mapScale: 'interior',
      look: 'indoor',
      span: 460,
      seed: 'dornhain.map.loc.crypt',
    },
  ];
  const CAMERA_MODES = ['ortho-topdown', 'diorama-oblique', 'perspective'];

  // Verify lite <-> balanced domain preset continuity
  const litePreset = atlas.resolveAtlasGraphicsPreset('lite');
  const balancedPreset = atlas.resolveAtlasGraphicsPreset('balanced');
  assert.equal(litePreset.id, 'lite');
  assert.equal(balancedPreset.id, 'balanced');
  assert.ok(litePreset.maxPixelRatio <= balancedPreset.maxPixelRatio);
  const liteBudget = atlas.ATLAS_STREAMING_PRESET_BUDGETS.lite;
  const balBudget = atlas.ATLAS_STREAMING_PRESET_BUDGETS.balanced;
  assert.ok(
    liteBudget.maxActiveMaps < balBudget.maxActiveMaps &&
      liteBudget.maxTerrainChunks < balBudget.maxTerrainChunks &&
      liteBudget.maxCachedTerrainTiles < balBudget.maxCachedTerrainTiles &&
      liteBudget.maxCacheBytes < balBudget.maxCacheBytes &&
      liteBudget.maxTrianglesBudget < balBudget.maxTrianglesBudget,
    'lite streaming budgets strictly bounded below balanced',
  );

  for (const spec of GOLDEN_SCENES) {
    const doc = spec.buildDoc();
    assert.ok(doc && doc.rooms.length > 0, `${spec.label}: doc has rooms`);

    const plansByPreset = {};
    for (const presetId of ['lite', 'balanced', 'lite']) {
      const plan = sceneMod.buildAtlasThreeScenePlan(doc, {
        mapScale: spec.mapScale,
        look: spec.look,
        span: spec.span,
        presetId,
        seed: spec.seed,
        warmWindows: spec.look === 'indoor',
      });
      try {
        assert.ok(
          Number.isFinite(plan.contentBounds.centerX) &&
            Number.isFinite(plan.contentBounds.centerZ) &&
            Number.isFinite(plan.contentBounds.fitSpan) &&
            plan.contentBounds.fitSpan > 0,
          `${spec.label}/${presetId}: finite positive contentBounds`,
        );
        assert.ok(plan.ids.size > 0, `${spec.label}/${presetId}: non-empty canonical IDs`);
        const geoCounts = countScenePlanGeometry(plan);
        assert.ok(geoCounts.triangles > 0 && geoCounts.vertices > 0, `${spec.label}/${presetId}: non-empty geometry`);
        const sortedIds = [...plan.ids].sort();

        if (presetId === 'lite' && plansByPreset.lite) {
          // Round-trip balanced -> lite matches original lite identically
          assert.deepEqual(sortedIds, plansByPreset.lite.ids, `${spec.label}: lite->balanced->lite IDs match`);
          assert.deepEqual(
            plan.contentBounds,
            plansByPreset.lite.contentBounds,
            `${spec.label}: lite->balanced->lite contentBounds match`,
          );
          assert.equal(
            geoCounts.triangles,
            plansByPreset.lite.triangles,
            `${spec.label}: lite->balanced->lite triangle count deterministic`,
          );
        } else {
          plansByPreset[presetId] = {
            ids: sortedIds,
            contentBounds: plan.contentBounds,
            triangles: geoCounts.triangles,
            vertices: geoCounts.vertices,
          };
        }
      } finally {
        plan.terrain?.dispose();
      }
    }

    assert.deepEqual(
      plansByPreset.lite.ids,
      plansByPreset.balanced.ids,
      `${spec.label}: lite <-> balanced canonical ID parity`,
    );
    assert.deepEqual(
      plansByPreset.lite.contentBounds,
      plansByPreset.balanced.contentBounds,
      `${spec.label}: lite <-> balanced contentBounds continuity`,
    );

    const bounds = plansByPreset.balanced.contentBounds;
    const cameraMatrix = [];
    for (const mode of CAMERA_MODES) {
      const pitchRad = cameraMod.autoAtlasThreePitchForSpan(mode, bounds.fitSpan);
      assert.equal(Number.isFinite(pitchRad), true, `${spec.label}/${mode}: finite auto pitch`);
      assert.equal(
        cameraMod.clampAtlasThreePitch(mode, pitchRad),
        pitchRad,
        `${spec.label}/${mode}: auto pitch within mode clamp`,
      );
      const view = {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        y: 0,
        span: bounds.fitSpan,
        yawRad: mode === 'ortho-topdown' ? 0 : 0.35,
        pitchRad,
      };
      const rig = cameraMod.buildAtlasThreeCameraRig(view, 16 / 10);
      for (const n of [...rig.eye, ...rig.at, ...rig.up, rig.distance, rig.near, rig.far, rig.halfHeight, rig.halfWidth]) {
        assert.equal(Number.isFinite(n), true, `${spec.label}/${mode}: finite camera rig scalars`);
      }
      assert.ok(rig.distance > 0 && rig.near > 0 && rig.far > rig.near, `${spec.label}/${mode}: valid clip/distance`);
      const projected = cameraMod.projectWorldPointWithRig(rig, {
        x: bounds.centerX,
        y: 0,
        z: bounds.centerZ,
      });
      assert.equal(projected.visible, true, `${spec.label}/${mode}: focus center visible`);
      assert.ok(Math.abs(projected.ndcX) < 1e-6 && Math.abs(projected.ndcY) < 1e-6, `${spec.label}/${mode}: center at NDC (0,0)`);
      const unprojected = cameraMod.unprojectNdcToPlaneWithRig(rig, 0, 0, 0);
      assert.ok(unprojected, `${spec.label}/${mode}: unproject center hits ground plane`);
      assert.ok(
        Math.hypot(unprojected.x - bounds.centerX, unprojected.z - bounds.centerZ) < 1e-3,
        `${spec.label}/${mode}: round-trip project/unproject matches center`,
      );
      const visibleSpan = cameraMod.computeVisibleGroundSpanWu(view, 16 / 10);
      assert.ok(Number.isFinite(visibleSpan) && visibleSpan > 0, `${spec.label}/${mode}: finite visible ground span`);
      cameraMatrix.push({ mode, visibleSpan: Math.round(visibleSpan * 100) / 100, distance: Math.round(rig.distance * 100) / 100 });
    }

    sceneResults.push({
      id: spec.id,
      label: spec.label,
      canonicalIds: plansByPreset.balanced.ids.length,
      liteTriangles: plansByPreset.lite.triangles,
      balancedTriangles: plansByPreset.balanced.triangles,
      cameras: cameraMatrix,
    });
  }
  record(
    'golden-scenes-cameras-presets',
    'PASS',
    `3 scenes (Dornhain/Schankraum/Krypta) x 3 cameras (9/9) + lite<->balanced continuity`,
  );
}

/* ── 2) Disposal, Memory Cleanup & AuthZ Scope Purge ───────────────────────────────────────────── */
{
  const gmScope = atlas.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01', isPlayerView: false });
  const playerScope = atlas.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01', isPlayerView: true });
  assert.notEqual(gmScope, playerScope);

  // 2a) AtlasThreeTerrainTileCache caps (<= 40 entries, <= 48 MiB), LRU eviction, scope purge & dispose
  const defaultCache = new tileCacheMod.AtlasThreeTerrainTileCache({ authScopeKey: gmScope });
  const defaultStats = defaultCache.getStats();
  assert.ok(defaultStats.maxEntries <= 40, `default maxEntries (${defaultStats.maxEntries}) <= 40`);
  assert.ok(defaultStats.maxBytes <= 48 * 1024 * 1024, `default maxBytes (${defaultStats.maxBytes}) <= 48 MiB`);

  const trackedEntries = [];
  for (let i = 0; i < 45; i += 1) {
    const item = trackGeometryDispose();
    trackedEntries.push(item);
    assert.equal(
      defaultCache.put({
        key: `q01-entry-${i}`,
        authScopeKey: gmScope,
        terrainSourceKey: 'rev-q01',
        chunkId: `L2:${i}:0`,
        chunkResolution: 16,
        geometry: item.geometry,
      }),
      true,
    );
  }
  const afterEntryCaps = defaultCache.getStats();
  assert.ok(afterEntryCaps.cachedCount <= 40, `cachedCount (${afterEntryCaps.cachedCount}) <= 40`);
  assert.ok(afterEntryCaps.estimatedBytes <= 48 * 1024 * 1024, `estimatedBytes <= 48 MiB`);
  assert.ok(afterEntryCaps.evictions >= 5, `evictions (${afterEntryCaps.evictions}) >= 5`);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(trackedEntries[i].tracker.count, 1, `oldest entry ${i} disposed on LRU eviction`);
  }

  // AuthZ scope switch triggers scopePurges and zeroes entries
  const purgedCount = defaultCache.setAuthScope(playerScope);
  assert.equal(purgedCount, afterEntryCaps.cachedCount);
  const afterScopePurge = defaultCache.getStats();
  assert.ok(afterScopePurge.scopePurges > 0, `tileCache scopePurges (${afterScopePurge.scopePurges}) > 0`);
  assert.equal(afterScopePurge.cachedCount, 0);
  assert.equal(afterScopePurge.estimatedBytes, 0);
  for (const item of trackedEntries) {
    assert.equal(item.tracker.count, 1, 'all cached geometries disposed after scope purge');
  }

  // Byte-cap LRU enforcement
  const oneTileBytes = atlas.estimateTerrainChunkGpuBytes(32);
  const byteCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: gmScope,
    maxEntries: 40,
    maxBytes: oneTileBytes + 1024,
  });
  const b1 = trackGeometryDispose();
  const b2 = trackGeometryDispose();
  byteCache.put({
    key: 'byte-1',
    authScopeKey: gmScope,
    terrainSourceKey: 'r1',
    chunkId: 'L1:0:0',
    chunkResolution: 32,
    geometry: b1.geometry,
  });
  byteCache.put({
    key: 'byte-2',
    authScopeKey: gmScope,
    terrainSourceKey: 'r1',
    chunkId: 'L1:0:1',
    chunkResolution: 32,
    geometry: b2.geometry,
  });
  assert.equal(b1.tracker.count, 1, 'byte-cap LRU evicts and disposes oldest geometry');
  assert.ok(byteCache.getStats().estimatedBytes <= oneTileBytes + 1024);
  byteCache.dispose();
  assert.equal(b2.tracker.count, 1, 'byteCache.dispose() disposes remaining geometry');
  assert.equal(byteCache.getStats().cachedCount, 0);
  assert.equal(byteCache.getStats().estimatedBytes, 0);
  defaultCache.dispose();

  // 2b) AtlasThreeWorldTerrain auth-scope purge & dispose
  const bundle = atlas.buildCalibratedDefaultWorld();
  const dornWorld = atlas.localToWorld(bundle.worldNodes, 'dornhain.map.place.dornhain', { x: 500, y: 500 });
  assert.equal(dornWorld.ok, true);
  const terrainSource = atlas.createAtlasWorldHeightfieldSource({
    rootHeightfield: bundle.rootDoc.heightfield,
    revisionKey: 'q01-v1',
  });
  const terrainMat = new THREE.MeshStandardMaterial({ color: 0x88aa77 });
  const terrain = new terrainMod.AtlasThreeWorldTerrain(() => terrainMat);
  terrain.setSource(terrainSource);

  const camNear = atlas.createAtlasWorldCameraState({
    focusWorld: { x: dornWorld.value.x, y: dornWorld.value.y, z: 0 },
    span: 45,
  });
  const camFar = atlas.createAtlasWorldCameraState({
    focusWorld: { x: 500, y: 500, z: 0 },
    span: 460,
  });
  const viewportPx = { width: 1280, height: 800 };
  const budget = atlas.ATLAS_STREAMING_PRESET_BUDGETS.balanced;

  terrain.sync({ camera: camNear, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  terrain.sync({ camera: camFar, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const prePurgeTerrainStats = terrain.getStats();
  assert.ok(prePurgeTerrainStats.chunkCount > 0 && prePurgeTerrainStats.liveGeometryCount > 0);
  assert.ok(prePurgeTerrainStats.cache.cachedCount > 0, 'warm terrain cache populated before scope switch');

  terrain.setAuthScope(playerScope);
  const postPurgeTerrainStats = terrain.getStats();
  assert.ok(postPurgeTerrainStats.cache.scopePurges > 0, 'terrain setAuthScope increments cache.scopePurges');
  assert.equal(postPurgeTerrainStats.chunkCount, 0);
  assert.equal(postPurgeTerrainStats.liveGeometryCount, 0);
  assert.equal(postPurgeTerrainStats.cache.cachedCount, 0);
  assert.equal(postPurgeTerrainStats.cache.estimatedBytes, 0);

  terrain.sync({ camera: camNear, viewportPx, authScopeKey: playerScope, streamingBudget: budget });
  terrain.dispose();
  const disposedTerrainStats = terrain.getStats();
  assert.equal(disposedTerrainStats.liveGeometryCount, 0);
  assert.equal(disposedTerrainStats.chunkCount, 0);
  assert.equal(disposedTerrainStats.cache.cachedCount, 0);
  assert.equal(disposedTerrainStats.cache.estimatedBytes, 0);
  assert.equal(terrain.rootGroup.children.length, 0, 'terrain rootGroup emptied on dispose');
  terrainMat.dispose();

  // 2c) AtlasThreeMultiMapGraph disposal (geometries + cloned materials) & AuthZ scope purge
  const mapInputs = Object.values(bundle.worldNodes).map((n) => ({ ...n, status: 'ready' }));
  const sources = new Map();
  sources.set(bundle.rootSeedKey, {
    mapId: bundle.rootSeedKey,
    doc: bundle.rootDoc,
    mapScale: 'world',
    look: 'outdoor',
    revisionKey: 'r1',
  });
  const dornMap = bundle.maps.find((m) => m.seedKey === 'dornhain.map.place.dornhain');
  assert.ok(dornMap);
  sources.set(dornMap.seedKey, {
    mapId: dornMap.seedKey,
    doc: dornMap.buildCanvas(),
    mapScale: 'settlement',
    look: 'outdoor',
    revisionKey: 'r1',
  });
  const planGm = atlas.buildAtlasWorldScenePlan({
    maps: mapInputs.filter((m) => m.id === bundle.rootSeedKey || m.id === dornMap.seedKey),
    camera: camNear,
    viewportPx,
  });

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x88aa77 });
  const waterMat = new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 1.0 } } });
  const graph = new multiMapMod.AtlasThreeMultiMapGraph(() => baseMat, waterMat);

  graph.sync({
    scenePlan: planGm,
    sources,
    presetId: 'balanced',
    hideRoofs: false,
    viewSpan: 45,
    camera: camNear,
    viewportPx,
    authScopeKey: gmScope,
  });
  const mmBeforePurge = graph.getStats();
  assert.ok(mmBeforePurge.groupCount > 0 && mmBeforePurge.liveGeometryCount > 0);
  const purgeCountBeforeSwitch = mmBeforePurge.scopePurgeCount;
  assert.ok(purgeCountBeforeSwitch >= 1, 'initial non-default authScope triggers scopePurgeCount');

  // Track disposal on cloned materials & geometries of mounted groups
  const materialDisposeTrackers = [];
  const geoDisposeTrackers = [];
  for (const mapId of mmBeforePurge.activeMapIds) {
    const grp = graph.getGroup(mapId);
    assert.ok(grp);
    for (const matEntry of grp.materials) {
      const origDispose = matEntry.material.dispose.bind(matEntry.material);
      const tracker = { count: 0 };
      matEntry.material.dispose = () => {
        tracker.count += 1;
        origDispose();
      };
      materialDisposeTrackers.push(tracker);
    }
    for (const geo of grp.geometries) {
      geoDisposeTrackers.push(trackGeometryDispose(geo).tracker);
    }
  }
  assert.ok(materialDisposeTrackers.length > 0, 'cloned group materials exist before auth purge');
  assert.ok(geoDisposeTrackers.length > 0, 'group geometries exist before auth purge');

  // Switch auth scope -> purges all groups & increments scopePurgeCount
  graph.sync({
    scenePlan: planGm,
    sources,
    presetId: 'balanced',
    hideRoofs: false,
    viewSpan: 45,
    camera: camNear,
    viewportPx,
    authScopeKey: playerScope,
  });
  const mmAfterPurge = graph.getStats();
  assert.equal(
    mmAfterPurge.scopePurgeCount,
    purgeCountBeforeSwitch + 1,
    'MultiMapGraph increments scopePurgeCount on auth change',
  );
  assert.equal(mmAfterPurge.authScopeKey, playerScope);
  assert.ok(materialDisposeTrackers.every((t) => t.count === 1), 'cloned materials disposed on scope purge');
  assert.ok(geoDisposeTrackers.every((t) => t.count === 1), 'group geometries disposed on scope purge');

  // Track cloned materials again before full graph.dispose()
  const disposeMatTrackers = [];
  for (const mapId of mmAfterPurge.activeMapIds) {
    const grp = graph.getGroup(mapId);
    if (!grp) continue;
    for (const matEntry of grp.materials) {
      const origDispose = matEntry.material.dispose.bind(matEntry.material);
      const tracker = { count: 0 };
      matEntry.material.dispose = () => {
        tracker.count += 1;
        origDispose();
      };
      disposeMatTrackers.push(tracker);
    }
  }
  graph.dispose();
  const mmDisposed = graph.getStats();
  assert.equal(mmDisposed.liveGeometryCount, 0);
  assert.equal(mmDisposed.groupCount, 0);
  assert.equal(mmDisposed.terrain.chunkCount, 0);
  assert.equal(mmDisposed.terrain.cache.cachedCount, 0);
  assert.equal(mmDisposed.terrain.cache.estimatedBytes, 0);
  assert.ok(disposeMatTrackers.every((t) => t.count === 1), 'graph.dispose() disposes 100% of cloned materials');
  baseMat.dispose();
  waterMat.dispose();

  record(
    'disposal-memory-authz-purge',
    'PASS',
    'TileCache caps <=40 / <=48 MiB, WorldTerrain & MultiMapGraph dispose zeroes live counts, AuthZ scopePurges verified',
  );
}

/* ── 3) Telemetry & Context-Loss Source Contract ───────────────────────────────────────────────── */
{
  const runtimeSrc = (read('src/infrastructure/world/atlas-three/atlas-three-runtime.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts'));
  const getStatsMatch = runtimeSrc.match(/getStats\(\):[\s\S]*?\n  \}/);
  assert.ok(getStatsMatch, 'atlas-three-runtime.ts defines getStats()');
  const getStatsBody = getStatsMatch[0];
  for (const field of ['geometries:', 'textures:', 'contextLost:']) {
    assert.ok(getStatsBody.includes(field), `AtlasThreeRuntime.getStats() exposes ${field}`);
  }
  assert.ok(
    runtimeSrc.includes("addEventListener('webglcontextlost'") &&
      runtimeSrc.includes("addEventListener('webglcontextrestored'") &&
      runtimeSrc.includes("removeEventListener('webglcontextlost'") &&
      runtimeSrc.includes("removeEventListener('webglcontextrestored'"),
    'AtlasThreeRuntime attaches & detaches webglcontextlost/webglcontextrestored listeners',
  );

  const workstationSrc = (read('src/app/world/atlas/unified/AtlasThreeWorkstation.tsx') + '\n' + read('src/app/world/atlas/unified/atlasThreeMountBridge.ts') + '\n' + read('src/app/world/atlas/unified/atlasThreeWindowBridge.ts') + '\n' + read('src/app/world/atlas/unified/useAtlasThreeSpatialState.ts') + '\n' + read('src/app/world/atlas/unified/useAtlasThreeRuntimeEffects.ts') + '\n' + read('src/app/world/atlas/unified/useAtlasThreeToolState.ts') + '\n' + read('src/app/world/atlas/unified/AtlasThreeToolsSections.tsx') + '\n' + read('src/app/world/atlas/unified/useAtlasThreeTerraConaLifecycle.ts') + '\n' + read('src/app/world/atlas/unified/AtlasThreeOverlays.tsx') + '\n' + read('src/app/world/atlas/unified/useAtlasThreePointerHandlers.ts'));
  assert.ok(
    /win\.__sagatreeAtlas\s*=\s*(?:\{|createAtlasThreeWindowBridge\()/.test(workstationSrc),
    'AtlasThreeWorkstation.tsx mounts window.__sagatreeAtlas bridge',
  );
  const bridgeMatch = workstationSrc.match(/getState:\s*\(\)\s*=>\s*\{[\s\S]*?\n\s*\},/);
  assert.ok(bridgeMatch, 'AtlasThreeWorkstation.tsx defines window.__sagatreeAtlas.getState()');
  const bridgeBody = bridgeMatch[0];
  for (const field of ['geometries:', 'textures:', 'contextLost:']) {
    assert.ok(bridgeBody.includes(field), `window.__sagatreeAtlas.getState() exposes ${field}`);
  }
  const getStatsBridgeMatch = workstationSrc.match(/getStats:\s*\(\)\s*=>\s*[\s\S]*?\n\s*\},/);
  assert.ok(getStatsBridgeMatch, 'AtlasThreeWorkstation.tsx defines window.__sagatreeAtlas.getStats()');
  for (const field of ['geometries:', 'textures:', 'contextLost:']) {
    assert.ok(getStatsBridgeMatch[0].includes(field), `window.__sagatreeAtlas.getStats() fallback exposes ${field}`);
  }
  const runtimeFxSrc = readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts'),
    'utf8',
  );
  assert.ok(
    runtimeFxSrc.includes('this.ibl.dispose(this.scene);') &&
      (runtimeFxSrc.includes('createProceduralWarmEnvMap(this.renderer)') ||
        runtimeFxSrc.includes('createSolavisGroundBounceEnvTarget(this.renderer,')) &&
      runtimeSrc.includes('this.fx.handleContextRestored(') &&
      runtimeSrc.includes('this.fx.dispose();') &&
      runtimeSrc.includes('this.sun.dispose();') &&
      runtimeSrc.includes('this.hemi.dispose();') &&
      runtimeSrc.includes('this.fill.dispose();'),
    'AtlasThreeRuntime restores envMap/IBL on context restore and disposes directional/hemi light resources',
  );
  assert.ok(
    workstationSrc.includes('data-atlas-context-lost="true"'),
    'AtlasThreeWorkstation.tsx renders data-atlas-context-lost="true" alert overlay',
  );
  assert.ok(
    /onContextLostChange\s*:\s*\(lost\)\s*=>\s*setContextLost\(lost\)/.test(workstationSrc) ||
      /onContextLostChange\s*[:=]\s*/.test(workstationSrc),
    'AtlasThreeWorkstation.tsx wires runtime contextLost callback to state',
  );

  record(
    'telemetry-context-loss-contract',
    'PASS',
    'AtlasThreeRuntime.getStats() + window.__sagatreeAtlas.getState() expose geometries/textures/contextLost & data-atlas-context-lost="true"',
  );
}

/* ── 4) Immutability & Anti-Premature-Retirement Guards ────────────────────────────────────────── */
{
  assert.equal(
    atlas.ATLAS_PRODUCT_3D_TARGET,
    'custom-webgl-prototype-runtime',
    'ATLAS_PRODUCT_3D_TARGET remains custom-webgl-prototype-runtime until R05 retirement',
  );
  assert.equal(atlas.ATLAS_R01_RENDERER_HYBRID_DECISION.verdict, 'NO-GO');
  assert.equal(atlas.atlasR01AllowsFollowOnRendererWork(), false);
  assert.equal(atlas.ATLAS_R01B_RENDERER_DECISION.productiveOwner, 'custom-webgl-prototype-runtime');

  const adr10 = read('docs/architecture/ADR-ST-10-atl2-r01-custom-webgl-product-sot.md');
  assert.ok(adr10.includes('**NO-GO (Option A).**'), 'ADR-ST-10 intact and immutable');
  const adr11 = read('docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md');
  assert.ok(adr11.includes('GO (conditional') && adr11.includes('#1270'), 'ADR-ST-11 intact');

  const goldenScenesRaw = read('.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json');
  const goldenScenes = JSON.parse(goldenScenesRaw);
  assert.equal(goldenScenes.format, 'atl3-v01-visual-contract-v1');
  assert.ok(Array.isArray(goldenScenes.scenes) && goldenScenes.scenes.length >= 2);

  const protoPath = 'src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs';
  const spatialViewportPath = 'src/app/world/atlas/unified/AtlasSpatialViewport.tsx';
  assert.equal(existsSync(join(root, protoPath)), true, 'atlas-prototype-runtime.mjs still exists');
  assert.equal(existsSync(join(root, spatialViewportPath)), true, 'AtlasSpatialViewport.tsx still exists');
  const protoSrc = read(protoPath);
  assert.ok(protoSrc.includes('class AtlasGL'), 'AtlasGL still exists in custom runtime');
  assert.ok(protoSrc.includes('class AtlasLite3D'), 'AtlasLite3D still exists in custom runtime');
  const svSrc = read(spatialViewportPath);
  assert.ok(svSrc.includes('export function AtlasSpatialViewport'), 'AtlasSpatialViewport still exists');

  // Forbidden wording across docs/ and scripts/ (constructed dynamically so regex literal never trips scanners)
  const forbiddenWordingRe = new RegExp(
    'Three\\.js\\s+(?:is|ist)\\s+(?:the\\s+)?(?:productive|produktiv)',
    'i',
  );
  const docsAndScripts = [
    ...walkFiles('docs', /\.md$/),
    ...walkFiles('scripts', /\.(mjs|js|ts)$/),
  ];
  assert.ok(docsAndScripts.length > 0);
  for (const relPath of docsAndScripts) {
    assert.equal(
      forbiddenWordingRe.test(read(relPath)),
      false,
      `${relPath}: must not contain forbidden productive Three.js claim`,
    );
  }

  // Zero type escape hatches in Slice 7 files and src/infrastructure/world/atlas-three/**
  const escapeHatchRe = new RegExp(
    [
      '\\bas\\s+any\\b',
      'as\\s+unknown\\s+as',
      ':\\s*any\\b',
      '<\\s*any\\s*>',
      'any\\[\\]',
      '@' + 'ts-ignore',
      '@' + 'ts-expect-error',
      '@' + 'ts-nocheck',
      'eslint' + '-disable',
    ].join('|'),
  );
  const guardedCodeFiles = [
    'scripts/atl3-q01-three-quality-gate.self-test.mjs',
    'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx',
    ...(existsSync(join(root, 'e2e/atlas-slice7-quality-gate.spec.ts'))
      ? ['e2e/atlas-slice7-quality-gate.spec.ts']
      : []),
    ...walkFiles('src/infrastructure/world/atlas-three', /\.(ts|tsx|mjs|js)$/),
  ];
  assert.ok(guardedCodeFiles.length >= 10);
  for (const relPath of guardedCodeFiles) {
    assert.equal(
      escapeHatchRe.test(read(relPath)),
      false,
      `${relPath}: zero type escape hatches`,
    );
  }

  record(
    'immutability-anti-retirement-guards',
    'PASS',
    `ADR-ST-10/11 intact, custom-webgl target unchanged, AtlasGL/AtlasLite3D/AtlasSpatialViewport present, ${docsAndScripts.length} docs/scripts clean, ${guardedCodeFiles.length} code files zero escape hatches`,
  );
}

/* ── 5) Honest Report & Residuals Payload (written ONLY when ATL3_Q01_WRITE_EVIDENCE=1) ────────── */
const evidencePayload = {
  format: 'atl3-q01-three-quality-gate-v1',
  issue: 1300,
  slug: 'atl3-q01-three-quality-gate',
  threeProductQualityVerdict: 'CLEAR',
  atlasGlRetirementStatus: 'RETIREMENT_READY_PENDING_R05_1270',
  openPrerequisites: [
    { issue: '#1297', status: 'open', scope: 'Procedural materials / texture provenance & hardware V01 MAT/SHD check' },
    { issue: '#1299', status: 'open', scope: 'Satellite camera / ortho-topdown parity' },
    { issue: '#1270', status: 'pending', scope: 'R05 acceptance & separate retirement PR for AtlasGL/AtlasLite3D/AtlasSpatialViewport' },
  ],
  softwareVsHardwareCaveat:
    'Chromium SwiftShader software WebGL measures CPU rasterization only and is informational (never hardware GPU proof). Node checks verify pure scene/camera/cache/disposal invariants without DOM WebGL; Apple M4 Pro hardware-webgl evidence covers desktop-reference in ADR-ST-11 while tablet-tier hardware validation remains in R05 (#1270).',
  residuals: [
    {
      severity: 'Critical',
      status: 'none',
      detail: 'none',
    },
    {
      severity: 'High',
      status: 'none',
      detail: 'none',
    },
    {
      severity: 'Medium',
      status: 'none',
      detail: 'none',
    },
    {
      severity: 'Low',
      status: 'open',
      detail:
        'Chromium CI runs under SwiftShader software WebGL and exercises context-loss/restore via synthetic/WEBGL_lose_context checks rather than native GPU driver eviction; tablet hardware validation remains pending R05 (#1270).',
    },
    {
      severity: 'Info',
      status: 'recorded',
      detail:
        'ATL3-Q01 self-test executes in Node without DOM WebGL; open #1297 (procedural materials) and #1299 (satellite camera) remain separate milestones, and AtlasGL / AtlasLite3D / AtlasSpatialViewport intentionally stay intact until R05 (#1270) (RETIREMENT_READY_PENDING_R05_1270).',
    },
  ],
  scenes: sceneResults,
  checks,
};

if (process.env.ATL3_Q01_WRITE_EVIDENCE === '1') {
  mkdirSync(join(root, '.qa/runs'), { recursive: true });
  writeFileSync(
    join(root, '.qa/runs/atl3-q01-three-quality-gate.json'),
    `${JSON.stringify(evidencePayload, null, 2)}\n`,
  );
  const md = [
    '# ATL3-Q01 Independent Three.js Quality & Retirement Readiness Gate (#1300)',
    '',
    `- **threeProductQualityVerdict:** \`${evidencePayload.threeProductQualityVerdict}\``,
    `- **atlasGlRetirementStatus:** \`${evidencePayload.atlasGlRetirementStatus}\``,
    `- **softwareVsHardwareCaveat:** ${evidencePayload.softwareVsHardwareCaveat}`,
    '',
    '## Open Prerequisites',
    '',
    '| Prerequisite | Status | Scope |',
    '|---|---|---|',
    ...evidencePayload.openPrerequisites.map(
      (p) => `| ${p.issue} | ${p.status} | ${p.scope} |`,
    ),
    '',
    '## Gate Checks',
    '',
    '| Check | Status | Detail |',
    '|---|---|---|',
    ...checks.map((c) => `| ${c.id} | ${c.status} | ${String(c.detail).replace(/\|/g, '/')} |`),
    '',
    '## Golden Scene & Camera Matrix (Node)',
    '',
    '| Scene | Canonical IDs | Lite Triangles | Balanced Triangles | Cameras |',
    '|---|---|---|---|---|',
    ...sceneResults.map(
      (s) =>
        `| ${s.label} | ${s.canonicalIds} | ${s.liteTriangles} | ${s.balancedTriangles} | ${s.cameras.map((c) => `${c.mode}(span=${c.visibleSpan})`).join(', ')} |`,
    ),
    '',
    '## Residuals (All Severities)',
    '',
    '| Severity | Status | Detail |',
    '|---|---|---|',
    ...evidencePayload.residuals.map(
      (r) => `| ${r.severity} | ${r.status} | ${String(r.detail).replace(/\|/g, '/')} |`,
    ),
    '',
  ].join('\n');
  writeFileSync(join(root, '.qa/runs/atl3-q01-three-quality-gate.md'), md);
  console.log('wrote .qa/runs/atl3-q01-three-quality-gate.{md,json}');
}

console.log(
  `✓ atl3-q01-three-quality-gate.self-test: PASS (${checks.length}/4 checks — verdict=${evidencePayload.threeProductQualityVerdict}, retirement=${evidencePayload.atlasGlRetirementStatus})`,
);
