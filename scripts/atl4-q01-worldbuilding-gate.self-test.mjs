#!/usr/bin/env node
/**
 * ATL4-Q01 — Worldbuilding Quality Gate (#1318).
 * Location: scripts/atl4-q01-worldbuilding-gate.self-test.mjs
 *
 * Verifies:
 *  1) Domain & streaming budgets (Dornhain hierarchy, LRU caps, terrain chunks, AuthZ scope keys)
 *  2) Real ephemeral Host SQLite + Better Auth HTTP integration
 *     (Golden save/reload round-trip ID parity, 409 stale-revision conflict,
 *      401 unauthenticated, 403/404 outsider, active-player & playerView redaction)
 *  3) Escape-hatch scan across this gate, slice7 e2e (if present), and atlas-three/*.ts
 *  4) Evidence writer (.qa/runs/atl4-q01-worldbuilding-gate.{md,json} only when ATL4_Q01_WRITE_EVIDENCE=1)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

function unusedPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('no port'));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on('error', reject);
  });
}

function cookieHeaderFromResponse(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  if (raw.length > 0) return raw.map((c) => c.split(';')[0]).join('; ');
  const single = res.headers.get('set-cookie');
  if (!single) return '';
  return single
    .split(',')
    .map((part) => part.trim().split(';')[0])
    .join('; ');
}

async function httpJson(base, path, { method = 'GET', headers = {}, body, cookie } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (body !== undefined) h['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, text, json, cookie: cookieHeaderFromResponse(res) || cookie || '' };
}

async function signUpOrIn(hostUrl, email, name) {
  const signUp = await httpJson(hostUrl, '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { Origin: hostUrl },
    body: { email, password: '1234', name },
  });
  assert.ok(signUp.res.status < 400, `sign-up ${email} failed: ${signUp.res.status} ${signUp.text}`);
  let cookie = signUp.cookie;
  if (!cookie) {
    const signIn = await httpJson(hostUrl, '/api/auth/sign-in/email', {
      method: 'POST',
      headers: { Origin: hostUrl },
      body: { email, password: '1234' },
    });
    assert.ok(signIn.res.status < 400, `sign-in ${email} failed: ${signIn.res.status}`);
    cookie = signIn.cookie;
  }
  assert.ok(cookie, `missing auth cookie for ${email}`);
  return cookie;
}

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

const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();

const evidence = {
  gate: 'atl4-q01-worldbuilding-gate',
  issue: 1318,
  head,
  date: new Date().toISOString().slice(0, 10),
  domain: {
    dornhainHierarchyVerified: false,
    calibratedMapCount: 0,
    lruCapsVerified: false,
    balancedMaxEntries: 0,
    balancedMaxBytes: 0,
    terrainChunkInvariantsVerified: false,
    terrainChunkCount: 0,
    authScopeIsolationVerified: false,
  },
  host: {
    worldPublicId: null,
    sagaPublicId: null,
    ownerMapCount: 0,
    roundTripMapId: null,
    roundTripRevisionBefore: null,
    roundTripRevisionAfter: null,
    roundTripElementIdsPreserved: false,
    staleRevisionStatus: null,
    missingRevisionStatus: null,
    unauthListStatus: null,
    unauthGetStatus: null,
    unauthPutStatus: null,
    outsiderListStatus: null,
    outsiderGetStatus: null,
    outsiderPutStatus: null,
    unrevealedPlayerCryptStatus: null,
    playerViewRedactionVerified: false,
    activePlayerCryptRedactionVerified: false,
  },
  escapeHatchScan: {
    scannedFiles: [],
    matchCount: 0,
  },
  verdict: 'OPEN',
};

// ─── 1) Domain & Streaming Budgets ────────────────────────────────────────────
const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const streaming = jiti(join(root, 'src/domains/world/atlas/atlas-tile-streaming.ts'));
const golden = jiti(join(root, 'src/domains/world/atlas/dornhain-golden-hierarchy.ts'));
const defaultWorld = jiti(join(root, 'src/domains/world/atlas/atlas-default-world.ts'));
const hierarchy = jiti(join(root, 'src/domains/world/hierarchy/primary-map-links.ts'));
const nav = jiti(join(root, 'src/domains/world/atlas/atlas-hierarchy-nav.ts'));
const mf = jiti(join(root, 'src/domains/world/atlas/map-frame.ts'));
const party = jiti(join(root, 'src/domains/world/atlas/party-map-projection.ts'));
const tileCacheMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts'));

// 1a) Pure domain isolation for atlas-tile-streaming.ts
{
  const streamingSrc = readFileSync(join(root, 'src/domains/world/atlas/atlas-tile-streaming.ts'), 'utf8');
  assert.equal(/(?:from|import)\s+['"]three(?:\/|['"])/.test(streamingSrc), false, 'no three import in domain');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(streamingSrc), false, 'no react import in domain');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(streamingSrc), false, 'no server import in domain');
}

// 1b) Dornhain world / settlement / taverne / krypta hierarchy invariants
const integrity = defaultWorld.verifyDefaultWorldIntegrity();
assert.equal(integrity.ok, true, `default world integrity failed: ${integrity.errors.join('; ')}`);

const bundle = defaultWorld.buildCalibratedDefaultWorld();
assert.equal(bundle.rootSeedKey, 'dornhain.unified.v4');
assert.equal(bundle.rootMetersPerUnit, 250);
assert.equal(hierarchy.ATLAS_HIERARCHY_LEVELS.length, 6);

const mapBySeed = new Map(bundle.maps.map((m) => [m.seedKey, m]));
const requiredSeeds = [
  ['dornhain.map.continent.westmark', 'Kontinent Westmark', null],
  ['dornhain.map.country.westmark', 'Nordreich', 'dornhain.map.continent.westmark'],
  ['dornhain.map.place.dornhain', 'Dornhain', 'dornhain.map.country.westmark'],
  ['dornhain.map.loc.tavern', 'Taverne Zum Flüstern', 'dornhain.map.place.dornhain'],
  ['dornhain.map.room.taproom', 'Schankraum', 'dornhain.map.loc.tavern'],
  ['dornhain.map.loc.crypt', 'Krypta unter dem Hügel', 'dornhain.map.place.dornhain'],
];
for (const [seedKey, title, parentSeed] of requiredSeeds) {
  const spec = mapBySeed.get(seedKey);
  assert.ok(spec, `missing Dornhain calibrated map spec ${seedKey}`);
  assert.equal(spec.title, title, `title mismatch for ${seedKey}`);
  assert.equal(spec.parentMapSeedKey, parentSeed, `parent mismatch for ${seedKey}`);
  assert.equal(golden.isDornhainGoldenMapSeed(seedKey), true, `isDornhainGoldenMapSeed(${seedKey})`);
  const anchorCheck = mf.assertParentSpatialAnchor({
    parentMapId: parentSeed ?? bundle.rootSeedKey,
    centerX: spec.parentAnchor.centerX,
    centerY: spec.parentAnchor.centerY,
    extentX: spec.parentAnchor.extentX,
    extentY: spec.parentAnchor.extentY,
    rotationRad: spec.parentAnchor.rotationRad,
    metersPerUnit: spec.parentAnchor.metersPerUnit,
  });
  assert.equal(anchorCheck.ok, true, `invalid ParentSpatialAnchor on ${seedKey}`);
}

const dornhainCanvas = golden.buildGoldenDornhainCanvas();
const tavernCanvas = golden.buildGoldenTavernCanvas();
const cryptCanvas = golden.buildGoldenCryptCanvas();
const cryptDungeonMeta = golden.buildGoldenCryptDungeonMeta();
assert.ok(dornhainCanvas.rooms.length > 0 || dornhainCanvas.objects.length > 0, 'Dornhain canvas non-empty');
assert.ok(tavernCanvas.rooms.length > 0, 'Taverne canvas non-empty');
assert.ok(cryptCanvas.rooms.length > 0, 'Krypta canvas non-empty');
assert.ok(typeof cryptDungeonMeta.themeKey === 'string' && cryptDungeonMeta.themeKey.length > 0, 'Krypta themeKey');

const syntheticChain = [
  { id: 'm-world', title: 'Welt', parentMapId: null },
  { id: 'm-westmark', title: 'Kontinent Westmark', parentMapId: 'm-world' },
  { id: 'm-nordreich', title: 'Nordreich', parentMapId: 'm-westmark' },
  { id: 'm-dornhain', title: 'Dornhain', parentMapId: 'm-nordreich' },
  { id: 'm-tavern', title: 'Taverne Zum Flüstern', parentMapId: 'm-dornhain' },
  { id: 'm-schank', title: 'Schankraum', parentMapId: 'm-tavern' },
  { id: 'm-crypt', title: 'Krypta unter dem Hügel', parentMapId: 'm-dornhain' },
  { id: 'm-gruft', title: 'Gruftkammer', parentMapId: 'm-crypt' },
];
assert.deepEqual(
  nav.buildMapBreadcrumb(syntheticChain, 'm-schank').map((n) => n.title),
  ['Welt', 'Kontinent Westmark', 'Nordreich', 'Dornhain', 'Taverne Zum Flüstern', 'Schankraum'],
);
assert.deepEqual(
  nav.buildMapBreadcrumb(syntheticChain, 'm-gruft').map((n) => n.title),
  ['Welt', 'Kontinent Westmark', 'Nordreich', 'Dornhain', 'Krypta unter dem Hügel', 'Gruftkammer'],
);

evidence.domain.dornhainHierarchyVerified = true;
evidence.domain.calibratedMapCount = bundle.maps.length;

// 1c) LRU caps (maxEntries <= 40, maxBytes <= 48 * 1024 * 1024) + eviction/disposal
const MAX_LRU_ENTRIES = 40;
const MAX_LRU_BYTES = 48 * 1024 * 1024;
{
  const budgets = streaming.ATLAS_STREAMING_PRESET_BUDGETS;
  for (const field of [
    'maxActiveMaps',
    'maxTerrainChunks',
    'maxCachedTerrainTiles',
    'maxCacheBytes',
    'maxTrianglesBudget',
    'terrainChunkResolution',
  ]) {
    assert.ok(
      budgets.lite[field] < budgets.balanced[field] && budgets.balanced[field] < budgets.high[field],
      `monotonic streaming budget for ${field}`,
    );
  }
  assert.ok(budgets.lite.maxCachedTerrainTiles <= MAX_LRU_ENTRIES);
  assert.ok(budgets.lite.maxCacheBytes <= MAX_LRU_BYTES);
  assert.ok(budgets.balanced.maxCachedTerrainTiles <= MAX_LRU_ENTRIES);
  assert.ok(budgets.balanced.maxCacheBytes <= MAX_LRU_BYTES);

  const defaultCache = new tileCacheMod.AtlasThreeTerrainTileCache();
  const defaultStats = defaultCache.getStats();
  assert.ok(defaultStats.maxEntries <= MAX_LRU_ENTRIES, `default maxEntries <= 40 (got ${defaultStats.maxEntries})`);
  assert.ok(defaultStats.maxBytes <= MAX_LRU_BYTES, `default maxBytes <= 48 MiB (got ${defaultStats.maxBytes})`);
  evidence.domain.balancedMaxEntries = defaultStats.maxEntries;
  evidence.domain.balancedMaxBytes = defaultStats.maxBytes;
  defaultCache.dispose();

  const scope = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-lru', isPlayerView: false });
  const lruEntryCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: scope,
    maxEntries: 2,
    maxBytes: MAX_LRU_BYTES,
  });
  const g1 = trackGeometryDispose();
  const g2 = trackGeometryDispose();
  const g3 = trackGeometryDispose();
  assert.equal(lruEntryCache.put({ key: 'k1', authScopeKey: scope, terrainSourceKey: 'r1', chunkId: 'L1:0:0', chunkResolution: 16, geometry: g1.geometry }), true);
  assert.equal(lruEntryCache.put({ key: 'k2', authScopeKey: scope, terrainSourceKey: 'r1', chunkId: 'L1:0:1', chunkResolution: 16, geometry: g2.geometry }), true);
  assert.equal(lruEntryCache.put({ key: 'k3', authScopeKey: scope, terrainSourceKey: 'r1', chunkId: 'L1:1:0', chunkResolution: 16, geometry: g3.geometry }), true);
  assert.equal(g1.tracker.count, 1, 'LRU entry cap evicts and disposes oldest geometry');
  assert.equal(lruEntryCache.getStats().cachedCount, 2);
  lruEntryCache.dispose();
  assert.equal(g2.tracker.count, 1);
  assert.equal(g3.tracker.count, 1);

  const oneTileBytes = streaming.estimateTerrainChunkGpuBytes(32);
  const lruByteCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: scope,
    maxEntries: MAX_LRU_ENTRIES,
    maxBytes: oneTileBytes + 1024,
  });
  const b1 = trackGeometryDispose();
  const b2 = trackGeometryDispose();
  assert.equal(lruByteCache.put({ key: 'b1', authScopeKey: scope, terrainSourceKey: 'r1', chunkId: 'L2:0:0', chunkResolution: 32, geometry: b1.geometry }), true);
  assert.equal(lruByteCache.put({ key: 'b2', authScopeKey: scope, terrainSourceKey: 'r1', chunkId: 'L2:0:1', chunkResolution: 32, geometry: b2.geometry }), true);
  assert.equal(b1.tracker.count, 1, 'LRU byte cap evicts and disposes oldest geometry');
  assert.ok(lruByteCache.getStats().estimatedBytes <= oneTileBytes + 1024);
  lruByteCache.dispose();
  assert.equal(b2.tracker.count, 1);
  assert.equal(lruByteCache.getStats().cachedCount, 0);
  assert.equal(lruByteCache.getStats().estimatedBytes, 0);

  evidence.domain.lruCapsVerified = true;
}

// 1d) Terrain chunk invariants
{
  const dornWorldRes = atlas.localToWorld(bundle.worldNodes, 'dornhain.map.place.dornhain', { x: 500, y: 500 });
  assert.equal(dornWorldRes.ok, true, 'localToWorld Dornhain center');
  const source = atlas.createAtlasWorldHeightfieldSource({
    rootHeightfield: bundle.rootDoc.heightfield,
    revisionKey: 'atl4-q01-terrain-v1',
  });
  const camSettlement = atlas.createAtlasWorldCameraState({
    focusWorld: { x: dornWorldRes.value.x, y: dornWorldRes.value.y, z: 0 },
    span: 60,
  });
  const budget = streaming.ATLAS_STREAMING_PRESET_BUDGETS.balanced;
  const cfg = {
    maxChunks: budget.maxTerrainChunks,
    maxLodLevel: budget.maxTerrainLod,
    splitScreenPx: budget.terrainSplitScreenPx,
    chunkResolution: budget.terrainChunkResolution,
  };
  const viewportPx = { width: 1280, height: 800 };
  const planA = atlas.planWorldTerrainChunks({ source, camera: camSettlement, viewportPx, config: cfg });
  const planB = atlas.planWorldTerrainChunks({ source, camera: camSettlement, viewportPx, config: cfg });

  assert.equal(planA.format, atlas.ATLAS_WORLD_TERRAIN_CHUNK_FORMAT);
  assert.ok(planA.chunks.length >= 1 && planA.chunks.length <= cfg.maxChunks, `chunk count ${planA.chunks.length} <= ${cfg.maxChunks}`);
  assert.ok(planA.coarseBaseCount >= 1, 'keep-coarse L0 fallback retained');
  assert.ok(planA.chunks.some((c) => c.lodLevel === 0 && c.isCoarseBase), 'L0 coarse base present');
  assert.deepEqual(
    planA.chunks.map((c) => c.chunkId),
    planB.chunks.map((c) => c.chunkId),
    'terrain chunk planning is deterministic',
  );
  for (const chunk of planA.chunks) {
    assert.match(chunk.chunkId, /^L\d+:\d+:\d+$/, `valid chunkId ${chunk.chunkId}`);
    assert.ok(chunk.lodLevel >= 0 && chunk.lodLevel <= cfg.maxLodLevel);
    assert.ok(chunk.boundsWorld.minX < chunk.boundsWorld.maxX);
    assert.ok(chunk.boundsWorld.minZ < chunk.boundsWorld.maxZ);
    assert.equal(chunk.logicalCells, atlas.ATLAS_TERRAIN_CHUNK_LOGICAL_CELLS);
    assert.ok(chunk.resolution > 0);
    if (!chunk.isCoarseBase) {
      assert.equal(atlas.terrainChunkIsFullySubmerged(source, chunk), false, `non-coarse chunk ${chunk.chunkId} not fully submerged`);
    }
  }
  const health = streaming.evaluateAtlasStreamingBudgetHealth({
    budget,
    activeMapCount: 1,
    activeChunkCount: planA.chunks.length,
    cachedTileCount: 0,
    cacheBytes: 0,
    totalTriangles: planA.chunks.length * budget.terrainChunkResolution * budget.terrainChunkResolution * 2,
  });
  assert.equal(health.withinBudget, true, `terrain plan within streaming budget: ${health.warnings.join(',')}`);
  evidence.domain.terrainChunkInvariantsVerified = true;
  evidence.domain.terrainChunkCount = planA.chunks.length;
}

// 1e) AuthZ scope isolation (GM vs Player, distinct sagaPublicId / worldId)
{
  const scopeGmW1 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-1', isPlayerView: false });
  const scopePlayerW1 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-1', isPlayerView: true });
  const scopeGmW1S1 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-1', isPlayerView: false, sagaPublicId: 'SA-Q01A' });
  const scopePlayerW1S1 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-1', isPlayerView: true, sagaPublicId: 'SA-Q01A' });
  const scopePlayerW1S2 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-1', isPlayerView: true, sagaPublicId: 'SA-Q01B' });
  const scopePlayerW2S1 = streaming.buildAtlasStreamingAuthScopeKey({ worldId: 'w-q01-2', isPlayerView: true, sagaPublicId: 'SA-Q01A' });

  const allScopes = [
    scopeGmW1,
    scopePlayerW1,
    scopeGmW1S1,
    scopePlayerW1S1,
    scopePlayerW1S2,
    scopePlayerW2S1,
  ];
  assert.equal(new Set(allScopes).size, allScopes.length, 'GM/player/saga/world AuthZ scope keys strictly isolated');
  assert.notEqual(scopeGmW1S1, scopePlayerW1S1);

  const scopedCache = new tileCacheMod.AtlasThreeTerrainTileCache({
    authScopeKey: scopeGmW1S1,
    maxEntries: 8,
    maxBytes: 4 * 1024 * 1024,
  });
  const gmGeom = trackGeometryDispose();
  const gmKey = tileCacheMod.buildAtlasTerrainTileCacheKey({
    authScopeKey: scopeGmW1S1,
    terrainSourceKey: 'rev-1',
    chunkId: 'L1:0:0',
    chunkResolution: 32,
    edgeStitchMask: 0,
  });
  assert.equal(
    scopedCache.put({
      key: gmKey,
      authScopeKey: scopeGmW1S1,
      terrainSourceKey: 'rev-1',
      chunkId: 'L1:0:0',
      chunkResolution: 32,
      geometry: gmGeom.geometry,
    }),
    true,
  );
  assert.equal(scopedCache.take(gmKey, scopePlayerW1S1), null, 'player scope cannot read GM tile');
  const wrongPut = trackGeometryDispose();
  assert.equal(
    scopedCache.put({
      key: 'wrong-scope',
      authScopeKey: scopePlayerW1S1,
      terrainSourceKey: 'rev-1',
      chunkId: 'L1:0:1',
      chunkResolution: 32,
      geometry: wrongPut.geometry,
    }),
    false,
  );
  assert.equal(wrongPut.tracker.count, 1, 'mismatched scope put disposes immediately');
  assert.equal(scopedCache.setAuthScope(scopePlayerW1S1), 1, 'setAuthScope purges GM tile');
  assert.equal(gmGeom.tracker.count, 1, 'setAuthScope disposes GM tile geometry');
  scopedCache.dispose();

  evidence.domain.authScopeIsolationVerified = true;
}

// ─── 2) Real Ephemeral Host SQLite + Better Auth HTTP Integration ──────────────
const work = mkdtempSync(join(tmpdir(), 'atl4-q01-host-'));
const dataDir = join(work, 'data');
mkdirSync(dataDir);
const { createHost } = await import(pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href);
const { generateAuthSecret } = await import(pathToFileURL(join(root, 'server/src/auth/index.ts')).href);
const port = await unusedPort();
const hostUrl = `http://127.0.0.1:${port}`;
let host;

try {
  host = createHost({
    SAGATREE_DATA_DIR: dataDir,
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
    SAGATREE_ENABLE_HOST_AUTH: '1',
    SAGATREE_BETTER_AUTH_SECRET: generateAuthSecret(),
    SAGATREE_AUTH_BASE_URL: hostUrl,
    SAGATREE_AUTH_TRUSTED_ORIGINS: `${hostUrl},http://localhost:3004`,
    SAGATREE_ALLOW_DEMO_PASSWORDS: '1',
  });
  if ('error' in host) throw new Error(JSON.stringify(host));
  await host.start();

  const ownerCookie = await signUpOrIn(hostUrl, 'gm-atl4-q01@sagatree.test', 'GM Q01');
  const ensure = await httpJson(hostUrl, '/api/v1/projects/ensure-starter', {
    method: 'POST',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: { slug: 'terra-cona' },
  });
  assert.equal(ensure.res.status, 200, `ensure-starter ${ensure.text}`);
  const projectId = ensure.json?.id;
  const sagaPublicId = ensure.json?.publicId;
  assert.ok(typeof projectId === 'string' && projectId.length > 0, 'projectId');
  assert.ok(typeof sagaPublicId === 'string' && sagaPublicId.startsWith('SA-'), 'sagaPublicId');
  evidence.host.sagaPublicId = sagaPublicId;

  // Idempotent ensure-starter check: repeated call returns same projectId/sagaPublicId without duplication
  const ensureAgain = await httpJson(hostUrl, '/api/v1/projects/ensure-starter', {
    method: 'POST',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: { slug: 'terra-cona' },
  });
  assert.equal(ensureAgain.res.status, 200, `repeat ensure-starter ${ensureAgain.text}`);
  assert.equal(ensureAgain.json?.id, projectId, 'repeat ensure-starter keeps identical projectId');
  assert.equal(ensureAgain.json?.publicId, sagaPublicId, 'repeat ensure-starter keeps identical publicId');
  assert.equal(ensureAgain.json?.created, false, 'repeat ensure-starter returns created: false');
  evidence.host.ensureStarterIdempotent = true;

  const worlds = await httpJson(hostUrl, '/api/v1/library/worlds', {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(worlds.res.status, 200, worlds.text);
  const terraWorld = (worlds.json?.worlds ?? []).find((w) => w.title === 'Terra Cona');
  assert.ok(terraWorld?.id, 'Terra Cona world present');
  evidence.host.worldPublicId = terraWorld.publicId ?? null;

  const mapsRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(mapsRes.res.status, 200, mapsRes.text);
  const mapRows = mapsRes.json?.maps ?? [];
  evidence.host.ownerMapCount = mapRows.length;
  assert.ok(mapRows.length >= 6, `expected >= 6 Terra Cona maps, got ${mapRows.length}`);

  for (const requiredTitle of [
    'Terra Cona',
    'Dornell',
    'Herberge (Demo)',
    'Gastraum',
  ]) {
    assert.ok(
      mapRows.some((m) => m.title === requiredTitle),
      `missing Terra Cona map title ${requiredTitle}`,
    );
  }

  // 2a) Terra Cona map save & reload round-trip with stable resource/element ID parity
  const targetSummary = mapRows.find((m) => m.title === 'Dornell');
  assert.ok(targetSummary?.id, 'Dornell map summary');
  const detailBefore = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${targetSummary.id}`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(detailBefore.res.status, 200, detailBefore.text);
  const vmBefore = detailBefore.json?.map ?? detailBefore.json;
  assert.equal(vmBefore.id, targetSummary.id);
  const rev0 = vmBefore.revision;
  assert.equal(typeof rev0, 'number');

  const metaBefore = vmBefore.generatorMeta ?? {};
  const canvasBefore = metaBefore.unifiedCanvas ?? {
    rooms: [],
    objects: [],
    strokes: [],
    walls: [],
    doors: [],
  };
  const origRoomIds = (canvasBefore.rooms ?? []).map((r) => r.id);
  const origObjectIds = (canvasBefore.objects ?? []).map((o) => o.id);
  const layersBefore = vmBefore.layers ?? { type: 'FeatureCollection', features: [] };
  const origFeatures = Array.isArray(layersBefore.features) ? layersBefore.features : [];

  const roundTripObject = { id: 'q01.roundtrip.lantern', type: 'lampe', x: 512, y: 492, size: 18 };
  const roundTripFeature = {
    type: 'Feature',
    properties: { id: 'q01.roundtrip.feature', secret: false, discovered: true },
    geometry: { type: 'Point', coordinates: [512, 492] },
  };
  const updatedCanvas = {
    ...canvasBefore,
    objects: [...(canvasBefore.objects ?? []), roundTripObject],
  };
  const updatedMeta = {
    ...metaBefore,
    unifiedCanvas: updatedCanvas,
  };
  const updatedLayers = {
    type: 'FeatureCollection',
    features: [...origFeatures, roundTripFeature],
  };

  const saveRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: {
      mapId: vmBefore.id,
      parentMapId: vmBefore.parentMapId ?? null,
      kind: vmBefore.kind,
      title: vmBefore.title,
      sortOrder: vmBefore.sortOrder,
      bounds: vmBefore.bounds,
      layers: updatedLayers,
      basemapStoragePath: vmBefore.basemapStoragePath ?? null,
      azgaarMapStoragePath: vmBefore.azgaarMapStoragePath ?? null,
      generatorMeta: updatedMeta,
      expectedRevision: rev0,
    },
  });
  assert.equal(saveRes.res.status, 200, `Golden save failed: ${saveRes.res.status} ${saveRes.text}`);
  const savedVm = saveRes.json?.map ?? saveRes.json;
  assert.equal(savedVm.id, vmBefore.id, 'stable map resource ID after save');
  assert.equal(savedVm.revision, rev0 + 1, 'revision incremented by 1');

  const reloadRes = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${vmBefore.id}`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(reloadRes.res.status, 200, reloadRes.text);
  const reloadedVm = reloadRes.json?.map ?? reloadRes.json;
  assert.equal(reloadedVm.id, vmBefore.id, 'stable map ID on reload');
  assert.equal(reloadedVm.revision, rev0 + 1, 'reloaded revision matches saved revision');
  const reloadedCanvas = reloadedVm.generatorMeta?.unifiedCanvas;
  assert.ok(reloadedCanvas, 'reloaded unifiedCanvas present');
  const reloadedRoomIds = new Set((reloadedCanvas.rooms ?? []).map((r) => r.id));
  const reloadedObjectIds = new Set((reloadedCanvas.objects ?? []).map((o) => o.id));
  for (const id of origRoomIds) {
    assert.equal(reloadedRoomIds.has(id), true, `preserved original room id ${id}`);
  }
  for (const id of origObjectIds) {
    assert.equal(reloadedObjectIds.has(id), true, `preserved original object id ${id}`);
  }
  assert.equal(reloadedObjectIds.has('q01.roundtrip.lantern'), true, 'persisted roundTrip object ID');
  const reloadedFeatureIds = new Set(
    (reloadedVm.layers?.features ?? []).map((f) => f?.properties?.id).filter(Boolean),
  );
  assert.equal(reloadedFeatureIds.has('q01.roundtrip.feature'), true, 'persisted roundTrip feature ID');

  evidence.host.roundTripMapId = vmBefore.id;
  evidence.host.roundTripRevisionBefore = rev0;
  evidence.host.roundTripRevisionAfter = reloadedVm.revision;
  evidence.host.roundTripElementIdsPreserved = true;

  // 2b) Stale-revision conflict protection (409 Conflict, no silent overwrite)
  const staleRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: {
      mapId: vmBefore.id,
      parentMapId: vmBefore.parentMapId ?? null,
      kind: vmBefore.kind,
      title: 'STALE_OVERWRITE_MUST_FAIL',
      sortOrder: vmBefore.sortOrder,
      bounds: vmBefore.bounds,
      layers: updatedLayers,
      basemapStoragePath: vmBefore.basemapStoragePath ?? null,
      azgaarMapStoragePath: vmBefore.azgaarMapStoragePath ?? null,
      generatorMeta: updatedMeta,
      expectedRevision: rev0,
    },
  });
  assert.equal(staleRes.res.status, 409, `expected 409 Conflict on stale revision, got ${staleRes.res.status} ${staleRes.text}`);
  assert.equal(staleRes.json?.error, '40001');
  evidence.host.staleRevisionStatus = staleRes.res.status;

  const missingRevRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: {
      mapId: vmBefore.id,
      parentMapId: vmBefore.parentMapId ?? null,
      kind: vmBefore.kind,
      title: 'NULL_REV_OVERWRITE_MUST_FAIL',
      sortOrder: vmBefore.sortOrder,
      bounds: vmBefore.bounds,
      layers: updatedLayers,
      generatorMeta: updatedMeta,
      expectedRevision: null,
    },
  });
  assert.equal(missingRevRes.res.status, 422, `expected 422 when expectedRevision is null, got ${missingRevRes.res.status}`);
  evidence.host.missingRevisionStatus = missingRevRes.res.status;

  const verifyNoOverwrite = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${vmBefore.id}`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(verifyNoOverwrite.res.status, 200);
  const noOverwriteVm = verifyNoOverwrite.json?.map ?? verifyNoOverwrite.json;
  assert.equal(noOverwriteVm.revision, rev0 + 1);
  assert.equal(noOverwriteVm.title, vmBefore.title, 'stale write did not silently overwrite title');

  // 2c) Unauthenticated -> 401
  const unauthList = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    headers: { Origin: hostUrl },
  });
  assert.equal(unauthList.res.status, 401, `expected 401 unauth list, got ${unauthList.res.status}`);
  const unauthGet = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${vmBefore.id}`, {
    headers: { Origin: hostUrl },
  });
  assert.equal(unauthGet.res.status, 401, `expected 401 unauth get, got ${unauthGet.res.status}`);
  const unauthPut = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    body: { mapId: vmBefore.id, title: 'Unauth', expectedRevision: rev0 + 1 },
  });
  assert.equal(unauthPut.res.status, 401, `expected 401 unauth put, got ${unauthPut.res.status}`);
  evidence.host.unauthListStatus = unauthList.res.status;
  evidence.host.unauthGetStatus = unauthGet.res.status;
  evidence.host.unauthPutStatus = unauthPut.res.status;

  // 2d) Outsider -> 403 / 404
  const outsiderCookie = await signUpOrIn(hostUrl, 'outsider-atl4-q01@sagatree.test', 'Outsider');
  const outsiderList = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    headers: { Origin: hostUrl },
    cookie: outsiderCookie,
  });
  assert.ok([403, 404].includes(outsiderList.res.status), `outsider list expected 403/404, got ${outsiderList.res.status}`);
  const outsiderGet = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${vmBefore.id}`, {
    headers: { Origin: hostUrl },
    cookie: outsiderCookie,
  });
  assert.ok([403, 404].includes(outsiderGet.res.status), `outsider get expected 403/404, got ${outsiderGet.res.status}`);
  const outsiderPut = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: outsiderCookie,
    body: {
      mapId: vmBefore.id,
      parentMapId: vmBefore.parentMapId ?? null,
      kind: vmBefore.kind,
      title: 'HackedByOutsider',
      sortOrder: vmBefore.sortOrder,
      bounds: vmBefore.bounds,
      layers: updatedLayers,
      generatorMeta: updatedMeta,
      expectedRevision: rev0 + 1,
    },
  });
  assert.ok([403, 404].includes(outsiderPut.res.status), `outsider put expected 403/404, got ${outsiderPut.res.status}`);
  evidence.host.outsiderListStatus = outsiderList.res.status;
  evidence.host.outsiderGetStatus = outsiderGet.res.status;
  evidence.host.outsiderPutStatus = outsiderPut.res.status;

  // 2e) Active player & playerView redaction of GM-only / Gastraum / secret content
  const secretMapSummary = mapRows.find((m) => m.title === 'Gastraum');
  const weltSummary = mapRows.find((m) => m.title === 'Terra Cona');
  assert.ok(secretMapSummary?.id, 'Gastraum map summary');
  assert.ok(weltSummary?.id, 'Terra Cona map summary');

  const placesRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/places`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(placesRes.res.status, 200, placesRes.text);
  const placesList = placesRes.json?.places ?? [];
  const gastraumPlace = placesList.find((p) => p.name === 'Gastraum');
  const dornellPlace = placesList.find((p) => p.name === 'Dornell');
  assert.ok(gastraumPlace?.id, 'Gastraum place');
  assert.ok(dornellPlace?.id, 'Dornell place');

  // Seed secret object + GM-only dungeon notes + editorSecret on Gastraum to verify redaction
  const secretMapGmRes = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${secretMapSummary.id}`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(secretMapGmRes.res.status, 200, secretMapGmRes.text);
  const secretMapGm = secretMapGmRes.json?.map ?? secretMapGmRes.json;
  const secretMapMeta = secretMapGm.generatorMeta ?? {};
  const secretMapCanvas = secretMapMeta.unifiedCanvas ?? {
    rooms: [],
    objects: [],
    strokes: [],
    walls: [],
    doors: [],
  };
  const seedSecretRes = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
    body: {
      mapId: secretMapGm.id,
      parentMapId: secretMapGm.parentMapId ?? null,
      kind: secretMapGm.kind,
      title: secretMapGm.title,
      sortOrder: secretMapGm.sortOrder,
      bounds: secretMapGm.bounds,
      layers: secretMapGm.layers ?? { type: 'FeatureCollection', features: [] },
      basemapStoragePath: secretMapGm.basemapStoragePath ?? null,
      azgaarMapStoragePath: secretMapGm.azgaarMapStoragePath ?? null,
      generatorMeta: {
        ...secretMapMeta,
        unifiedCanvas: {
          ...secretMapCanvas,
          objects: [
            ...(secretMapCanvas.objects ?? []),
            { id: 's.obj.crypt', type: 'marker', x: 120, y: 120, size: 16, secret: true },
          ],
        },
        dungeon: {
          themeKey: 'stone_crypt',
          gmOnlyNotes: 'gm-only-secret',
        },
        editorSecret: 'top-secret',
      },
      expectedRevision: secretMapGm.revision,
    },
  });
  assert.equal(seedSecretRes.res.status, 200, `Gastraum secret seed failed: ${seedSecretRes.res.status} ${seedSecretRes.text}`);

  // Verify GM sees Terra Cona world canvas before redaction
  const weltGm = await httpJson(hostUrl, `/api/v1/worlds/atlas/maps/${weltSummary.id}`, {
    headers: { Origin: hostUrl },
    cookie: ownerCookie,
  });
  assert.equal(weltGm.res.status, 200);
  const weltGmCanvas = (weltGm.json?.map ?? weltGm.json)?.generatorMeta?.unifiedCanvas;
  assert.ok(weltGmCanvas, 'Terra Cona GM unifiedCanvas');

  const playerCookie = await signUpOrIn(hostUrl, 'player-atl4-q01@sagatree.test', 'Player Q01');
  const playerSession = await httpJson(hostUrl, '/api/auth/get-session', {
    headers: { Origin: hostUrl },
    cookie: playerCookie,
  });
  const playerUserId =
    playerSession.json?.user?.id ||
    playerSession.json?.session?.userId ||
    playerSession.json?.user?.userId;
  assert.ok(typeof playerUserId === 'string' && playerUserId.length > 0, 'player user id');

  const dbPath = join(dataDir, 'host.sqlite');
  const db = new DatabaseSync(dbPath);
  try {
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO project_members
         (project_id, user_id, role, active, joined_at, id, character_id)
       VALUES (?, ?, 'player', 1, ?, ?, NULL)`,
    ).run(projectId, playerUserId, nowIso, randomUUID());
    // Reveal only Dornell settlement initially — NOT Gastraum
    db.prepare(
      `INSERT INTO saga_asset_bindings
         (id, project_id, asset_kind, asset_id, reveal, label, metadata, world_place_id, updated_at)
       VALUES (?, ?, 'location', ?, 'party', 'Q01 Dornell reveal', '{}', ?, ?)`,
    ).run(randomUUID(), projectId, dornellPlace.id, dornellPlace.id, nowIso);
  } finally {
    db.close();
  }

  // Unrevealed Gastraum must be hidden from active player list & direct GET (and GM playerView=1 list)
  const playerListBefore = await httpJson(
    hostUrl,
    `/api/v1/worlds/${terraWorld.id}/atlas/maps?sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
    { headers: { Origin: hostUrl }, cookie: playerCookie },
  );
  assert.equal(playerListBefore.res.status, 200, playerListBefore.text);
  assert.equal(
    (playerListBefore.json?.maps ?? []).some((m) => m.id === secretMapSummary.id),
    false,
    'unrevealed Gastraum omitted from active player map list',
  );

  const playerCryptBefore = await httpJson(
    hostUrl,
    `/api/v1/worlds/atlas/maps/${secretMapSummary.id}?sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
    { headers: { Origin: hostUrl }, cookie: playerCookie },
  );
  assert.equal(playerCryptBefore.res.status, 404, 'unrevealed Gastraum returns 404 for active player');
  evidence.host.unrevealedPlayerCryptStatus = playerCryptBefore.res.status;

  const gmPlayerViewList = await httpJson(
    hostUrl,
    `/api/v1/worlds/${terraWorld.id}/atlas/maps?playerView=1&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
    { headers: { Origin: hostUrl }, cookie: ownerCookie },
  );
  assert.equal(gmPlayerViewList.res.status, 200, gmPlayerViewList.text);
  assert.equal(
    (gmPlayerViewList.json?.maps ?? []).some((m) => m.id === secretMapSummary.id),
    false,
    'unrevealed Gastraum omitted from GM playerView=1 list',
  );

  // Now reveal Gastraum to party and verify secret entities & dungeon metadata are redacted in both playerView=1 and active player GET
  const dbReveal = new DatabaseSync(dbPath);
  try {
    const nowIso = new Date().toISOString();
    dbReveal
      .prepare(
        `INSERT INTO saga_asset_bindings
           (id, project_id, asset_kind, asset_id, reveal, label, metadata, world_place_id, updated_at)
         VALUES (?, ?, 'location', ?, 'party', 'Q01 Gastraum reveal', '{}', ?, ?)`,
      )
      .run(randomUUID(), projectId, gastraumPlace.id, gastraumPlace.id, nowIso);
  } finally {
    dbReveal.close();
  }

  function assertRedactedCryptResponse(resp, label) {
    assert.equal(resp.res.status, 200, `${label} status ${resp.res.status} ${resp.text.slice(0, 200)}`);
    const vm = resp.json?.map ?? resp.json;
    const meta = vm?.generatorMeta ?? null;
    const canvas = meta?.unifiedCanvas ?? null;
    assert.ok(canvas, `${label} unifiedCanvas present`);
    const leaked = [...(canvas.objects ?? []), ...(canvas.rooms ?? [])].filter(
      (row) => row && (row.secret === true || row.id === 's.obj.crypt' || row.id === 's.crypt'),
    );
    assert.equal(leaked.length, 0, `${label} leaked secrets: ${JSON.stringify(leaked)}`);
    assert.equal(
      party.partyPayloadLeaksSecrets({ layers: vm?.layers ?? {}, generatorMeta: meta }),
      false,
      `${label} partyPayloadLeaksSecrets must be false`,
    );
    assert.ok(meta?.dungeon?.themeKey, `${label} Gastraum dungeon meta must include themeKey`);
    assert.equal(
      Object.keys(meta.dungeon).every((k) => k === 'themeKey'),
      true,
      `${label} dungeon meta must be theme-only: ${JSON.stringify(meta.dungeon)}`,
    );
    assert.equal(meta?.editorSecret, undefined, `${label} editorSecret dropped`);
    assert.equal(vm?.hasAzgaarMap, false, `${label} hasAzgaarMap redacted`);
    assert.equal(vm?.azgaarMapStoragePath ?? null, null, `${label} azgaarMapStoragePath redacted`);
  }

  // Active player cannot write/PUT atlas maps -> 403 Forbidden
  const playerPut = await httpJson(hostUrl, `/api/v1/worlds/${terraWorld.id}/atlas/maps`, {
    method: 'PUT',
    headers: { Origin: hostUrl },
    cookie: playerCookie,
    body: {
      mapId: vmBefore.id,
      parentMapId: vmBefore.parentMapId ?? null,
      kind: vmBefore.kind,
      title: 'PLAYER_WRITE_MUST_FAIL',
      sortOrder: vmBefore.sortOrder,
      bounds: vmBefore.bounds,
      layers: updatedLayers,
      basemapStoragePath: vmBefore.basemapStoragePath ?? null,
      azgaarMapStoragePath: vmBefore.azgaarMapStoragePath ?? null,
      generatorMeta: updatedMeta,
      expectedRevision: rev0 + 1,
    },
  });
  assert.equal(playerPut.res.status, 403, `active player PUT must fail 403, got ${playerPut.res.status}`);
  evidence.host.playerPutStatus = playerPut.res.status;

  const gmPlayerViewCrypt = await httpJson(
    hostUrl,
    `/api/v1/worlds/atlas/maps/${secretMapSummary.id}?playerView=1&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
    { headers: { Origin: hostUrl }, cookie: ownerCookie },
  );
  assertRedactedCryptResponse(gmPlayerViewCrypt, 'GM playerView=1 Gastraum');
  evidence.host.playerViewRedactionVerified = true;

  const activePlayerCrypt = await httpJson(
    hostUrl,
    `/api/v1/worlds/atlas/maps/${secretMapSummary.id}?sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
    { headers: { Origin: hostUrl }, cookie: playerCookie },
  );
  assertRedactedCryptResponse(activePlayerCrypt, 'Active player Gastraum');
  evidence.host.activePlayerCryptRedactionVerified = true;
} finally {
  if (host && typeof host.stop === 'function') {
    try {
      await host.stop();
    } catch {
      /* ignore teardown error */
    }
  }
  rmSync(work, { recursive: true, force: true });
}

// ─── 3) Escape-Hatch Scan ─────────────────────────────────────────────────────
{
  // Build regex dynamically so this file does not match its own scan pattern.
  const escapePatterns = [
    `\\b${'as'}\\s+${'any'}\\b`,
    `${'as'}\\s+${'unknown'}\\s+${'as'}`,
    `:\\s*${'any'}\\b`,
    `<\\s*${'any'}\\s*>`,
    `${'any'}\\[\\]`,
    `@${'ts-ignore'}`,
    `@${'ts-expect-error'}`,
    `@${'ts-nocheck'}`,
    `${'eslint'}-disable`,
  ];
  const escapeRe = new RegExp(escapePatterns.join('|'));

  const filesToScan = [
    join(root, 'scripts/atl4-q01-worldbuilding-gate.self-test.mjs'),
    join(root, 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx'),
  ];
  const slice7E2e = join(root, 'e2e/atlas-slice7-quality-gate.spec.ts');
  if (existsSync(slice7E2e)) {
    filesToScan.push(slice7E2e);
  }
  const atlasThreeDir = join(root, 'src/infrastructure/world/atlas-three');
  const atlasThreeTs = readdirSync(atlasThreeDir)
    .filter((f) => f.endsWith('.ts'))
    .sort()
    .map((f) => join(atlasThreeDir, f));
  filesToScan.push(...atlasThreeTs);

  const matches = [];
  for (const absPath of filesToScan) {
    const relPath = absPath.slice(root.length + 1);
    evidence.escapeHatchScan.scannedFiles.push(relPath);
    const src = readFileSync(absPath, 'utf8');
    const hit = escapeRe.exec(src);
    if (hit) {
      matches.push(`${relPath}: ${hit[0]}`);
    }
  }
  evidence.escapeHatchScan.matchCount = matches.length;
  assert.equal(matches.length, 0, `Escape-hatch scan failed: ${matches.join('; ')}`);
}

evidence.verdict = 'CLEAR';

// ─── 4) Evidence Writer (opt-in via ATL4_Q01_WRITE_EVIDENCE=1) ─────────────────
if (process.env.ATL4_Q01_WRITE_EVIDENCE === '1') {
  const outDir = join(root, '.qa/runs');
  mkdirSync(outDir, { recursive: true });
  const mdReport = `# ATL4-Q01 — Worldbuilding Quality Gate

- Issue: #1318
- HEAD: \`${head}\`
- Date: ${evidence.date}
- Verdict: **${evidence.verdict}**

## 1. Domain & Streaming Budgets

- Dornhain hierarchy invariants: **${evidence.domain.dornhainHierarchyVerified ? 'PASS' : 'FAIL'}** (calibrated maps: ${evidence.domain.calibratedMapCount})
- LRU caps (\`maxEntries <= 40\`, \`maxBytes <= 48 MiB\`): **${evidence.domain.lruCapsVerified ? 'PASS' : 'FAIL'}** (default: ${evidence.domain.balancedMaxEntries} entries / ${evidence.domain.balancedMaxBytes} bytes)
- Terrain chunk invariants: **${evidence.domain.terrainChunkInvariantsVerified ? 'PASS' : 'FAIL'}** (active settlement chunks: ${evidence.domain.terrainChunkCount})
- \`buildAtlasStreamingAuthScopeKey\` scope isolation: **${evidence.domain.authScopeIsolationVerified ? 'PASS' : 'FAIL'}**

## 2. Ephemeral Host SQLite + Better Auth HTTP Integration

- World publicId: \`${evidence.host.worldPublicId ?? 'n/a'}\`
- Saga publicId: \`${evidence.host.sagaPublicId ?? 'n/a'}\`
- Owner map count: **${evidence.host.ownerMapCount}**
- Golden save/reload round-trip: map \`${evidence.host.roundTripMapId}\` rev \`${evidence.host.roundTripRevisionBefore}\` -> \`${evidence.host.roundTripRevisionAfter}\`, element ID parity: **${evidence.host.roundTripElementIdsPreserved ? 'PASS' : 'FAIL'}**
- Stale-revision conflict: status **${evidence.host.staleRevisionStatus}** (missing revision status: **${evidence.host.missingRevisionStatus}**)
- Unauthenticated HTTP deny: list **${evidence.host.unauthListStatus}**, get **${evidence.host.unauthGetStatus}**, put **${evidence.host.unauthPutStatus}**
- Outsider HTTP deny: list **${evidence.host.outsiderListStatus}**, get **${evidence.host.outsiderGetStatus}**, put **${evidence.host.outsiderPutStatus}**
- Unrevealed \`Krypta\` player GET status: **${evidence.host.unrevealedPlayerCryptStatus}**
- \`playerView=1\` redaction: **${evidence.host.playerViewRedactionVerified ? 'PASS' : 'FAIL'}**
- Active player \`Krypta\` redaction: **${evidence.host.activePlayerCryptRedactionVerified ? 'PASS' : 'FAIL'}**

## 3. Escape-Hatch Scan

- Files scanned: **${evidence.escapeHatchScan.scannedFiles.length}**
- Matches: **${evidence.escapeHatchScan.matchCount}**
`;
  writeFileSync(join(outDir, 'atl4-q01-worldbuilding-gate.md'), mdReport);
  writeFileSync(join(outDir, 'atl4-q01-worldbuilding-gate.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`wrote evidence to ${outDir}`);
}

console.log(
  `atl4-q01-worldbuilding-gate self-test: PASS (${evidence.verdict}, scanned=${evidence.escapeHatchScan.scannedFiles.length}, maps=${evidence.host.ownerMapCount})`,
);
