#!/usr/bin/env node
/**
 * atlas-tile-streaming.self-test — #1301 (ATL3-S01) & #1319 (ATL4-S02)
 * Continuous World Zoom, AuthZ-Scoped LRU Tile Cache, Monotonic Preset Budgets,
 * Dirty-Remesh Invalidation (#1311), MultiMap Scope Purge & ADR-ST-12 Integrity.
 *
 * Location: scripts/atlas-tile-streaming.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const streaming = jiti(join(root, 'src/domains/world/atlas/atlas-tile-streaming.ts'));
const tileCacheMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts'));
const terrainMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'));
const mm = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-multimap.ts'));

function trackGeometryDispose() {
  const geometry = new THREE.BufferGeometry();
  const originalDispose = geometry.dispose.bind(geometry);
  const tracker = { count: 0 };
  geometry.dispose = () => {
    tracker.count += 1;
    originalDispose();
  };
  return { geometry, tracker };
}

let passed = 0;

// 1) Pure Domain Isolation (src/domains/world/atlas/atlas-tile-streaming.ts)
{
  const domainPath = join(root, 'src/domains/world/atlas/atlas-tile-streaming.ts');
  assert.equal(existsSync(domainPath), true, 'atlas-tile-streaming.ts exists');
  const src = readFileSync(domainPath, 'utf8');
  assert.equal(/(?:from|import)\s+['"]three(?:\/|['"])/.test(src), false, 'zero three imports in domain');
  assert.equal(/require\s*\(\s*['"]three/.test(src), false, 'zero three requires in domain');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(src), false, 'zero react imports in domain');
  assert.equal(/require\s*\(\s*['"]react/.test(src), false, 'zero react requires in domain');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(src), false, 'zero server imports in domain');
  assert.equal(/\bas\s+any\b/.test(src), false, 'zero `as any` in domain');
  assert.equal(/@ts-ignore/.test(src), false, 'zero `@ts-ignore` in domain');
  assert.equal(/@ts-expect-error/.test(src), false, 'zero `@ts-expect-error` in domain');
  passed += 1;
}

// 2) Decision & Monotonic Preset Budgets
{
  const d = streaming.ATLAS_S01_STREAMING_DECISION;
  assert.equal(d.issue, 1301);
  assert.equal(d.followOnIssue, 1319);
  assert.equal(d.adr, 'ADR-ST-12');
  assert.equal(d.verdict, 'GO');

  const budgets = streaming.ATLAS_STREAMING_PRESET_BUDGETS;
  const monotonicFields = [
    'maxActiveMaps',
    'maxTerrainChunks',
    'maxCachedTerrainTiles',
    'maxCacheBytes',
    'maxTrianglesBudget',
    'terrainChunkResolution',
  ];
  for (const field of monotonicFields) {
    assert.ok(
      budgets.lite[field] < budgets.balanced[field] && budgets.balanced[field] < budgets.high[field],
      `lite < balanced < high strictly monotonic for ${field} (${budgets.lite[field]} < ${budgets.balanced[field]} < ${budgets.high[field]})`,
    );
  }

  const denseHigh = streaming.resolveAtlasStreamingBudget('high', 50);
  assert.ok(denseHigh.maxActiveMaps <= 7, `dense-world cap applies to high preset (got ${denseHigh.maxActiveMaps})`);
  assert.equal(denseHigh.maxActiveMaps, 7);
  assert.equal(streaming.resolveAtlasStreamingBudget('lite', 50).maxActiveMaps, 5);
  assert.equal(streaming.resolveAtlasStreamingBudget('balanced', 10).maxActiveMaps, 10);
  assert.equal(streaming.resolveAtlasStreamingBudget(undefined, 10).presetId, 'balanced');

  const okHealth = streaming.evaluateAtlasStreamingBudgetHealth({
    budget: budgets.balanced,
    activeMapCount: budgets.balanced.maxActiveMaps,
    activeChunkCount: budgets.balanced.maxTerrainChunks,
    cachedTileCount: budgets.balanced.maxCachedTerrainTiles,
    cacheBytes: budgets.balanced.maxCacheBytes,
    totalTriangles: budgets.balanced.maxTrianglesBudget,
  });
  assert.equal(okHealth.withinBudget, true);
  assert.deepEqual(okHealth.warnings, []);

  const badHealth = streaming.evaluateAtlasStreamingBudgetHealth({
    budget: budgets.lite,
    activeMapCount: budgets.lite.maxActiveMaps + 1,
    activeChunkCount: budgets.lite.maxTerrainChunks + 2,
    cachedTileCount: budgets.lite.maxCachedTerrainTiles + 3,
    cacheBytes: budgets.lite.maxCacheBytes + 4,
    totalTriangles: budgets.lite.maxTrianglesBudget + 5,
  });
  assert.equal(badHealth.withinBudget, false);
  assert.deepEqual(badHealth.warnings, [
    `activeMaps=${budgets.lite.maxActiveMaps + 1}>${budgets.lite.maxActiveMaps}`,
    `terrainChunks=${budgets.lite.maxTerrainChunks + 2}>${budgets.lite.maxTerrainChunks}`,
    `cachedTiles=${budgets.lite.maxCachedTerrainTiles + 3}>${budgets.lite.maxCachedTerrainTiles}`,
    `cacheBytes=${budgets.lite.maxCacheBytes + 4}>${budgets.lite.maxCacheBytes}`,
    `triangles=${budgets.lite.maxTrianglesBudget + 5}>${budgets.lite.maxTrianglesBudget}`,
  ]);
  passed += 1;
}

// 3) AuthZ Scope Key & Deterministic Tile/Group Keys
{
  const scopeGm = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w1', isPlayerView: false });
  const scopePlayer = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w1', isPlayerView: true });
  const scopeSaga1 = streaming.buildAtlasStreamingAuthScopeKey({ sagaPublicId: 'SA-1' });
  const scopeSaga2 = streaming.buildAtlasStreamingAuthScopeKey({ sagaPublicId: 'SA-2' });
  const scopeW1Saga1 = streaming.buildAtlasStreamingAuthScopeKey({
    worldId: 'w1',
    isPlayerView: false,
    sagaPublicId: 'SA-1',
  });
  const scopeW1Saga2 = streaming.buildAtlasStreamingAuthScopeKey({
    worldId: 'w1',
    isPlayerView: false,
    sagaPublicId: 'SA-2',
  });

  assert.equal(scopeGm, 'w=w1|r=gm|s=none');
  assert.equal(scopePlayer, 'w=w1|r=player|s=none');
  assert.equal(
    new Set([scopeGm, scopePlayer, scopeSaga1, scopeSaga2]).size,
    4,
    'distinct AuthZ scope keys for gm, player, SA-1, SA-2',
  );
  assert.equal(
    new Set([scopeGm, scopePlayer, scopeW1Saga1, scopeW1Saga2]).size,
    4,
    'distinct AuthZ scope keys within same world w1',
  );

  const baseTile = {
    authScopeKey: scopeGm,
    terrainSourceKey: 'rev-1',
    chunkId: 'L1:0:0',
    chunkResolution: 32,
    edgeStitchMask: 0,
  };
  const tileKeyBase = streaming.buildAtlasTerrainTileCacheKey(baseTile);
  assert.equal(tileKeyBase, streaming.buildAtlasTerrainTileCacheKey({ ...baseTile }), 'terrain tile key deterministic');
  const tileKeyVariants = [
    tileKeyBase,
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, authScopeKey: scopePlayer }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, terrainSourceKey: 'rev-2' }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, chunkId: 'L2:1:0' }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, chunkResolution: 16 }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, edgeStitchMask: 3 }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, terrainSourceKey: 'rev:colon' }),
    streaming.buildAtlasTerrainTileCacheKey({ ...baseTile, chunkId: 'L1:0:0::extra' }),
  ];
  assert.equal(new Set(tileKeyVariants).size, tileKeyVariants.length, 'terrain tile key changes on every differentiating input');

  const nanTileKey = streaming.buildAtlasTerrainTileCacheKey({
    ...baseTile,
    chunkResolution: Number.NaN,
    edgeStitchMask: Number.NaN,
  });
  assert.equal(nanTileKey.includes('NaN'), false, 'NaN chunkResolution/edgeStitchMask guarded cleanly');

  const longPrefix = 'w'.repeat(100);
  const injectiveScopes = [
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: '', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'default', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'world/1', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'world?1', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'world 1', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'world_1', isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: `${longPrefix}A`, isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: `${longPrefix}B`, isPlayerView: false }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w1', isPlayerView: false, sagaPublicId: '' }),
    streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w1', isPlayerView: false, sagaPublicId: 'none' }),
  ];
  assert.equal(
    new Set(injectiveScopes).size,
    injectiveScopes.length,
    'injective AuthZ scope encoding never aliases punctuation, sentinels, or >96-char prefixes',
  );

  const pipeGroupKey1 = streaming.buildAtlasMapGroupCacheKey({
    authScopeKey: scopeGm,
    mapId: 'm|1',
    revisionKey: 'r1',
    mapScale: 'world',
    look: 'outdoor',
    presetId: 'balanced',
    hideRoofs: false,
    hideRoads: false,
    activeFloorSig: 'all',
    cutoutSig: 'c|1',
    terrainSig: 't1',
  });
  const pipeGroupKey2 = streaming.buildAtlasMapGroupCacheKey({
    authScopeKey: scopeGm,
    mapId: 'm',
    revisionKey: '1|r1',
    mapScale: 'world',
    look: 'outdoor',
    presetId: 'balanced',
    hideRoofs: false,
    hideRoads: false,
    activeFloorSig: 'all',
    cutoutSig: 'c',
    terrainSig: '1|t1',
  });
  assert.notEqual(pipeGroupKey1, pipeGroupKey2, 'delimiter escaping prevents pipe-segment aliasing');

  const baseGroup = {
    authScopeKey: scopeGm,
    mapId: 'map-1',
    revisionKey: 'rev-1',
    mapScale: 'settlement',
    look: 'outdoor',
    presetId: 'balanced',
    hideRoofs: false,
    hideRoads: false,
    activeFloorSig: 'all',
    cutoutSig: 'none',
    terrainSig: 't-1',
  };
  const groupKeyBase = streaming.buildAtlasMapGroupCacheKey(baseGroup);
  assert.equal(groupKeyBase, streaming.buildAtlasMapGroupCacheKey({ ...baseGroup }), 'map group key deterministic');
  const groupKeyVariants = [
    groupKeyBase,
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, authScopeKey: scopePlayer }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, mapId: 'map-2' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, revisionKey: 'rev-2' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, mapScale: 'interior' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, look: 'indoor' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, presetId: 'high' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, hideRoofs: true }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, hideRoads: true }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, activeFloorSig: '2' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, cutoutSig: 'cut-1' }),
    streaming.buildAtlasMapGroupCacheKey({ ...baseGroup, terrainSig: 't-2' }),
  ];
  assert.equal(new Set(groupKeyVariants).size, 12, 'map group key changes on every differentiating input');
  passed += 1;
}

// 4) AtlasThreeTerrainTileCache AuthZ Isolation, LRU Eviction, Dirty Invalidation & GPU Disposal
{
  const gmScope = 'w=w1|r=gm|s=none';
  const playerScope = 'w=w1|r=player|s=none';

  // 4a) AuthZ isolation + setAuthScope purge
  const cache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: gmScope,
    maxEntries: 8,
    maxBytes: 4 * 1024 * 1024,
  });
  const gmItem = trackGeometryDispose();
  const gmKey = tileCacheMod.buildAtlasTerrainTileCacheKey({
    authScopeKey: gmScope,
    terrainSourceKey: 'rev-1',
    chunkId: 'L1:0:0',
    chunkResolution: 32,
    edgeStitchMask: 0,
  });
  assert.equal(
    cache.put({
      key: gmKey,
      authScopeKey: gmScope,
      terrainSourceKey: 'rev-1',
      chunkId: 'L1:0:0',
      chunkResolution: 32,
      geometry: gmItem.geometry,
    }),
    true,
  );

  // Lookup with player scope fails closed
  const missBefore = cache.getStats().misses;
  assert.equal(cache.take(gmKey, playerScope), null, 'player lookup of GM tile fails closed');
  assert.equal(cache.getStats().misses, missBefore + 1, 'failed cross-scope take increments misses');
  assert.equal(gmItem.tracker.count, 0, 'GM geometry still intact before scope switch');

  // put() with mismatched scope immediately disposes & returns false
  const mismatchItem = trackGeometryDispose();
  assert.equal(
    cache.put({
      key: 'mismatch-key',
      authScopeKey: playerScope,
      terrainSourceKey: 'rev-1',
      chunkId: 'L1:0:1',
      chunkResolution: 32,
      geometry: mismatchItem.geometry,
    }),
    false,
    'mismatched put() returns false',
  );
  assert.equal(mismatchItem.tracker.count, 1, 'mismatched put() immediately disposes geometry');

  // setAuthScope purges & disposes every GM geometry
  const purged = cache.setAuthScope(playerScope);
  assert.equal(purged, 1);
  assert.equal(gmItem.tracker.count, 1, 'setAuthScope disposes GM cached geometry');
  const afterPurgeStats = cache.getStats();
  assert.ok(afterPurgeStats.scopePurges > 0);
  assert.equal(afterPurgeStats.cachedCount, 0);
  assert.equal(afterPurgeStats.estimatedBytes, 0);
  cache.dispose();

  // 4b) Entry-cap LRU (maxEntries: 2)
  const entryCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: gmScope,
    maxEntries: 2,
    maxBytes: 4 * 1024 * 1024,
  });
  const e1 = trackGeometryDispose();
  const e2 = trackGeometryDispose();
  const e3 = trackGeometryDispose();
  assert.equal(
    entryCache.put({ key: 'k1', authScopeKey: gmScope, terrainSourceKey: 'r1', chunkId: 'L1:0:0', chunkResolution: 16, geometry: e1.geometry }),
    true,
  );
  assert.equal(
    entryCache.put({ key: 'k2', authScopeKey: gmScope, terrainSourceKey: 'r1', chunkId: 'L1:0:1', chunkResolution: 16, geometry: e2.geometry }),
    true,
  );
  assert.equal(
    entryCache.put({ key: 'k3', authScopeKey: gmScope, terrainSourceKey: 'r1', chunkId: 'L1:1:0', chunkResolution: 16, geometry: e3.geometry }),
    true,
  );
  assert.equal(e1.tracker.count, 1, 'oldest entry evicted & disposed at entry cap');
  assert.equal(e2.tracker.count, 0);
  assert.equal(e3.tracker.count, 0);
  assert.ok(entryCache.getStats().evictions > 0);
  assert.equal(entryCache.take('k1', gmScope), null);
  const taken2 = entryCache.take('k2', gmScope);
  const taken3 = entryCache.take('k3', gmScope);
  assert.equal(taken2, e2.geometry);
  assert.equal(taken3, e3.geometry);
  taken2.dispose();
  taken3.dispose();
  entryCache.dispose();

  // 4c) Byte-cap LRU (maxBytes fitting 1 res=32 entry ~87,180 B; clamped min is 64,000 B)
  const oneTileBytes = streaming.estimateTerrainChunkGpuBytes(32);
  const byteCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: gmScope,
    maxEntries: 10,
    maxBytes: oneTileBytes + 1024,
  });
  const b1 = trackGeometryDispose();
  const b2 = trackGeometryDispose();
  assert.equal(
    byteCache.put({ key: 'b1', authScopeKey: gmScope, terrainSourceKey: 'r1', chunkId: 'L2:0:0', chunkResolution: 32, geometry: b1.geometry }),
    true,
  );
  assert.equal(byteCache.getStats().cachedCount, 1);
  assert.equal(
    byteCache.put({ key: 'b2', authScopeKey: gmScope, terrainSourceKey: 'r1', chunkId: 'L2:0:1', chunkResolution: 32, geometry: b2.geometry }),
    true,
  );
  assert.equal(b1.tracker.count, 1, 'byte-cap LRU evicts & disposes oldest geometry');
  assert.equal(b2.tracker.count, 0);
  assert.equal(byteCache.getStats().cachedCount, 1);
  assert.ok(byteCache.getStats().evictions > 0);
  assert.ok(byteCache.getStats().estimatedBytes <= oneTileBytes + 1024);
  byteCache.dispose();
  assert.equal(b2.tracker.count, 1, 'dispose() releases remaining cached geometry');

  // 4d) Dirty invalidation helpers
  const invCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: gmScope,
    maxEntries: 8,
    maxBytes: 4 * 1024 * 1024,
  });
  const i1 = trackGeometryDispose();
  const i2 = trackGeometryDispose();
  const i3 = trackGeometryDispose();
  invCache.put({ key: 'ik1', authScopeKey: gmScope, terrainSourceKey: 'rev-a', chunkId: 'L1:0:0', chunkResolution: 16, geometry: i1.geometry });
  invCache.put({ key: 'ik2', authScopeKey: gmScope, terrainSourceKey: 'rev-a', chunkId: 'L1:0:1', chunkResolution: 16, geometry: i2.geometry });
  invCache.put({ key: 'ik3', authScopeKey: gmScope, terrainSourceKey: 'rev-b', chunkId: 'L1:1:1', chunkResolution: 16, geometry: i3.geometry });

  assert.equal(invCache.invalidateByChunkIds(['L1:0:0']), 1);
  assert.equal(i1.tracker.count, 1, 'invalidateByChunkIds disposes matched chunk');
  assert.equal(i2.tracker.count, 0);
  assert.equal(i3.tracker.count, 0);

  assert.equal(invCache.invalidateByTerrainSourceKeyNot('rev-b'), 1);
  assert.equal(i2.tracker.count, 1, 'invalidateByTerrainSourceKeyNot disposes stale source key');
  assert.equal(i3.tracker.count, 0);
  assert.equal(invCache.getStats().cachedCount, 1);
  invCache.dispose();
  assert.equal(i3.tracker.count, 1);
  assert.equal(invCache.getStats().cachedCount, 0);
  assert.equal(invCache.getStats().estimatedBytes, 0);
  passed += 1;
}

// 5) AtlasThreeWorldTerrain Warm Cache & #1311 Dirty Remesh Invalidation
{
  const bundle = atlas.buildCalibratedDefaultWorld();
  const dornWorldRes = atlas.localToWorld(bundle.worldNodes, 'dornhain.map.place.dornhain', { x: 500, y: 500 });
  assert.equal(dornWorldRes.ok, true);
  const dornWorld = dornWorldRes.value;

  const sourceV1 = atlas.createAtlasWorldHeightfieldSource({
    rootHeightfield: bundle.rootDoc.heightfield,
    revisionKey: 'stream-v1',
  });

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x88aa77 });
  const terrain = new terrainMod.AtlasThreeWorldTerrain(() => baseMat);
  const gmScope = 'w=w1|r=gm|s=none';
  const viewportPx = { width: 1280, height: 800 };
  const budget = streaming.ATLAS_STREAMING_PRESET_BUDGETS.balanced;

  terrain.setSource(sourceV1);
  const camIn = atlas.createAtlasWorldCameraState({
    focusWorld: { x: dornWorld.x, y: dornWorld.y, z: 0 },
    span: 45,
  });
  const camOut = atlas.createAtlasWorldCameraState({
    focusWorld: { x: 500, y: 500, z: 0 },
    span: 460,
  });

  // Zoomed-in -> mounts fine chunks
  terrain.sync({ camera: camIn, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const statsIn = terrain.getStats();
  assert.ok(statsIn.chunkCount > 1, 'zoomed-in sync mounts multiple LOD chunks');

  // Zoomed-out -> fine chunks park into warm tileCache
  terrain.sync({ camera: camOut, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const statsOut = terrain.getStats();
  assert.ok(statsOut.cache.cachedCount > 0, `zoom-out parks evicted fine chunks into warm cache (got ${statsOut.cache.cachedCount})`);

  // Zoom back in -> warm tileCache hits!
  terrain.sync({ camera: camIn, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const statsRevisit = terrain.getStats();
  assert.ok(statsRevisit.cache.hits > 0, `zoom-in revisit hits warm tileCache (hits=${statsRevisit.cache.hits})`);

  // #1311 dirty remesh invalidation: modify source heightfield around Dornhain
  const modifiedHeights = [...bundle.rootDoc.heightfield.heights];
  modifiedHeights[Math.floor(modifiedHeights.length / 2)] += 3.5;
  const sourceV2 = atlas.createAtlasWorldHeightfieldSource({
    rootHeightfield: {
      ...bundle.rootDoc.heightfield,
      heights: modifiedHeights,
    },
    revisionKey: 'stream-v2',
  });
  const dirtyBounds = {
    minX: dornWorld.x - 40,
    minZ: dornWorld.y - 40,
    maxX: dornWorld.x + 40,
    maxZ: dornWorld.y + 40,
  };

  // Park fine chunks once more so both live & cached geometries cover the dirty region
  terrain.sync({ camera: camOut, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const cachedBeforeDirty = terrain.getStats().cache.cachedCount;
  assert.ok(cachedBeforeDirty > 0, 'warm cache populated before dirty source update');
  const hitsBeforeDirty = terrain.getStats().cache.hits;

  terrain.setSource(sourceV2, dirtyBounds);
  terrain.sync({ camera: camIn, viewportPx, authScopeKey: gmScope, streamingBudget: budget });
  const statsAfterDirty = terrain.getStats();
  assert.equal(statsAfterDirty.revisionKey, 'stream-v2');
  assert.ok(statsAfterDirty.dirtyRemeshCount >= 1, `dirty remesh count >= 1 (got ${statsAfterDirty.dirtyRemeshCount})`);
  assert.equal(
    statsAfterDirty.cache.hits,
    hitsBeforeDirty,
    'stale stream-v1 cached tiles must NOT produce cache hits after revision/dirty remesh',
  );

  // Cold-cache setAuthScope (purged === 0 while live chunks mounted) flushes live mounted chunks immediately
  const beforeColdScope = terrain.getStats();
  assert.ok(beforeColdScope.chunkCount > 0, 'live chunks mounted before cold setAuthScope');
  terrain.setAuthScope('w=cold|r=player|s=none');
  assert.equal(terrain.getStats().chunkCount, 0, 'cold setAuthScope flushes live mounted chunks');

  // Verify parked L4 tile invalidation via worldBounds
  const boundsCache = new tileCacheMod.AtlasThreeTerrainTileCache({ authScopeKey: gmScope });
  const parkedL4 = trackGeometryDispose();
  boundsCache.put({
    key: 'parked-l4',
    authScopeKey: gmScope,
    terrainSourceKey: 'stream-v2',
    chunkId: 'L4:3:4',
    chunkResolution: 32,
    geometry: parkedL4.geometry,
    worldBounds: { minX: 480, minZ: 480, maxX: 540, maxZ: 540 },
  });
  const invalidatedParked = boundsCache.invalidateByWorldBounds({ minX: 500, minZ: 500, maxX: 510, maxZ: 510 }, 0.5);
  assert.equal(invalidatedParked, 1, 'invalidateByWorldBounds purges intersecting parked L4 tile');
  assert.equal(parkedL4.tracker.count, 1, 'parked L4 geometry disposed on worldBounds invalidation');
  boundsCache.dispose();

  terrain.dispose();
  const disposedStats = terrain.getStats();
  assert.equal(disposedStats.liveGeometryCount, 0);
  assert.equal(disposedStats.chunkCount, 0);
  assert.equal(disposedStats.cache.cachedCount, 0);
  assert.equal(disposedStats.cache.estimatedBytes, 0);
  baseMat.dispose();
  passed += 1;
}

// 6) AtlasThreeMultiMapGraph Scope Purge & Unlocated Exclusion
{
  const bundle = atlas.buildCalibratedDefaultWorld();
  const mapInputs = Object.values(bundle.worldNodes).map((n) => ({ ...n, status: 'ready' }));
  const sources = new Map();
  sources.set(bundle.rootSeedKey, {
    mapId: bundle.rootSeedKey,
    doc: bundle.rootDoc,
    mapScale: 'world',
    look: 'outdoor',
    revisionKey: 'r1',
  });

  const cam = atlas.createAtlasWorldCameraState({ focusWorld: { x: 500, y: 500, z: 0 }, span: 450 });
  const viewportPx = { width: 1280, height: 800 };
  const basePlan = atlas.buildAtlasWorldScenePlan({
    maps: mapInputs.filter((m) => m.id === bundle.rootSeedKey),
    camera: cam,
    viewportPx,
  });
  const scenePlanWithUnlocated = {
    ...basePlan,
    excluded: [...basePlan.excluded, { mapId: 'unloc-1', reason: 'unlocated' }],
  };

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x88aa77 });
  const waterMat = new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 1.0 } } });
  const graph = new mm.AtlasThreeMultiMapGraph(() => baseMat, waterMat);

  graph.sync({
    scenePlan: scenePlanWithUnlocated,
    sources,
    presetId: 'balanced',
    hideRoofs: false,
    viewSpan: 450,
    camera: cam,
    viewportPx,
    authScopeKey: 'w=default|r=gm|s=none',
  });

  const gmStats = graph.getStats();
  assert.ok(
    gmStats.excludedUnlocatedIds.includes('unloc-1'),
    'getStats().excludedUnlocatedIds includes unloc-1',
  );
  assert.equal(gmStats.scopePurgeCount, 0);

  graph.sync({
    scenePlan: scenePlanWithUnlocated,
    sources,
    presetId: 'balanced',
    hideRoofs: false,
    viewSpan: 450,
    camera: cam,
    viewportPx,
    authScopeKey: 'w=w1|r=player|s=none',
  });

  const playerStats = graph.getStats();
  assert.equal(playerStats.scopePurgeCount, 1, 'scopePurgeCount === 1 after switching to player scope');
  assert.equal(playerStats.authScopeKey, 'w=w1|r=player|s=none');

  graph.dispose();
  const disposedStats = graph.getStats();
  assert.equal(disposedStats.liveGeometryCount, 0);
  assert.equal(disposedStats.groupCount, 0);
  assert.equal(disposedStats.terrain.cache.cachedCount, 0);
  baseMat.dispose();
  waterMat.dispose();
  passed += 1;
}

// 7) ADR-ST-12 & .qa/design/atl3-s01-tile-lod-streaming-spike.md Integrity
{
  const docPaths = [
    join(root, 'docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md'),
    join(root, '.qa/design/atl3-s01-tile-lod-streaming-spike.md'),
  ];
  const forbiddenRe = /Three\.js\s+(?:is|ist)\s+(?:the\s+)?(?:productive|produktiv)/i;

  for (const docPath of docPaths) {
    assert.equal(existsSync(docPath), true, `required doc exists: ${docPath}`);
    const content = readFileSync(docPath, 'utf8');
    assert.match(content, /Option A \(YAGNI\)/, `${docPath} documents Option A (YAGNI)`);
    assert.match(content, /Option B \(`?GO`?\)/, `${docPath} documents Option B (GO)`);
    assert.match(content, /Option C \(`?NO-GO`?\)/, `${docPath} documents Option C (NO-GO)`);
    assert.equal(
      forbiddenRe.test(content),
      false,
      `${docPath} must not contain forbidden Three.js productive/produktiv claim`,
    );
  }
  passed += 1;
}

console.log(`✓ atlas-tile-streaming.self-test: ${passed}/7 (domain isolation, budgets, AuthZ LRU cache, warm hit, #1311 dirty remesh, MultiMap purge, ADR-ST-12 docs)`);
