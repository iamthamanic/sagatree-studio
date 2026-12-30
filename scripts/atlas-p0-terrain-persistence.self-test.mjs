#!/usr/bin/env node
/**
 * P0 Regression Self-Test: 3D Terra Cona terrain must never disappear on
 * setSource(null) / setCatalog(null), auth-scope purges, or child-map edit mode
 * (`worldMaps.length === 0`).
 *
 * Run: node scripts/atlas-p0-terrain-persistence.self-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, { moduleCache: false });

const { AtlasThreeWorldTerrain } = await jiti.import(
  '../src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts',
);
const { AtlasThreeMultiMapGraph } = await jiti.import(
  '../src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
);
const { hasRuntimeSharedWorldTerrain } = await jiti.import(
  '../src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts',
);
const { applyRuntimeTerraConaWorldOverride, updateRuntimeStreamingAuthScopeKey } = await jiti.import(
  '../src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts',
);
const { buildTerraConaWorldHeightfieldSource } = await jiti.import(
  '../src/domains/world/terra-cona/index.ts',
);
const { createAtlasWorldCameraState } = await jiti.import(
  '../src/domains/world/atlas/index.ts',
);

// 1) setSource(null) & setCatalog(null) must release scene resources WITHOUT setting disposed=true
{
  const terrain = new AtlasThreeWorldTerrain(
    () => new THREE.MeshStandardMaterial({ color: 0x557744 }),
  );
  const srcA = buildTerraConaWorldHeightfieldSource(null);
  terrain.setSource(srcA);
  assert.equal(terrain.getStats().enabled, true, 'initial setSource enables terrain');

  terrain.setSource(null);
  assert.equal(terrain.getStats().enabled, false, 'setSource(null) clears active source');
  assert.equal(terrain.getStats().chunkCount, 0, 'setSource(null) releases mounted chunks');
  assert.equal(terrain.disposed, false, 'setSource(null) must NOT permanently set disposed=true');

  // Re-hydrate with Terra Cona source after setSource(null)
  terrain.setSource(srcA);
  const planA = terrain.sync({
    camera: createAtlasWorldCameraState({
      focusWorld: { x: 775, y: 775, z: 0 },
      span: 868,
      yawRad: 0.42,
      pitchRad: 1.0,
      projection: 'diorama-oblique',
    }),
    viewportPx: { width: 1280, height: 800 },
  });
  assert.ok(planA && planA.chunks.length > 0, 'terrain sync produces chunks after setSource(null)');
  assert.ok(terrain.getStats().chunkCount > 0, 'mounted chunkCount > 0 after re-hydration');

  // setCatalog(null) also must NOT permanently set disposed=true
  terrain.setCatalog(null);
  assert.equal(terrain.disposed, false, 'setCatalog(null) must NOT permanently set disposed=true');
  assert.equal(terrain.getStats().cache.cachedCount, 0, 'releaseTerrainSceneResources flushes tileCache');
  terrain.setSource(srcA);
  assert.equal(terrain.getStats().enabled, true, 'terrain re-enables cleanly after setCatalog(null)');

  // setAuthScope clears heightTex while preserving source when clearSources is false (default)
  terrain.setAuthScope('w=world-b|r=player|s=none', true);
  assert.equal(terrain.getSource(), srcA, 'default setAuthScope preserves source for scoped sync callers');
  assert.equal(terrain.getHeightFieldTexture().texture, null, 'setAuthScope clears stale heightTex');
  // sync with new authScopeKey rebuilds heightTex and mounts chunks without crashing
  const scopedPlan = terrain.sync({
    camera: createAtlasWorldCameraState({
      focusWorld: { x: 775, y: 775, z: 0 },
      span: 868,
      yawRad: 0.42,
      pitchRad: 1.0,
      projection: 'diorama-oblique',
    }),
    viewportPx: { width: 1280, height: 800 },
    authScopeKey: 'w=scope-a|r=gm|s=none',
  });
  assert.ok(scopedPlan && scopedPlan.chunks.length > 0, 'scoped sync mounts chunks after auth scope switch');
  assert.ok(terrain.getStats().chunkCount > 0, 'mounted chunkCount > 0 after scoped sync');
  assert.ok(terrain.getHeightFieldTexture().texture, 'scoped sync rebuilds heightTex');

  // setAuthScope(..., clearSources = true) clears source/heightTex so re-hydrating with same revisionKey rebuilds cleanly
  terrain.setAuthScope('w=world-c|r=player|s=none', true, true);
  assert.equal(terrain.getSource(), null, 'setAuthScope(clearSources=true) clears active source');
  assert.equal(terrain.getHeightFieldTexture().texture, null, 'setAuthScope(clearSources=true) clears stale heightTex');
  terrain.setSource(srcA);
  assert.ok(terrain.getHeightFieldTexture().texture, 'setSource after setAuthScope rebuilds heightTex');

  terrain.dispose();
  assert.equal(terrain.disposed, true, 'explicit dispose() still marks disposed=true');
  terrain.setSource(srcA);
  assert.equal(terrain.getSource(), null, 'post-dispose setSource is ignored');
  terrain.setCatalog(null);
  terrain.releaseSceneResources();
}

// 2) hasRuntimeSharedWorldTerrain handles Terra Cona world scale even with worldMaps.length === 0
{
  assert.equal(
    hasRuntimeSharedWorldTerrain({
      worldMaps: [],
      terraConaEnabled: true,
      mapScale: 'world',
      look: 'outdoor',
      deepIndoorFocus: false,
    }),
    true,
    'standalone Terra Cona world keeps shared terrain active',
  );
  assert.equal(
    hasRuntimeSharedWorldTerrain({
      worldMaps: [],
      terraConaEnabled: true,
      mapScale: 'interior',
      look: 'indoor',
      deepIndoorFocus: false,
    }),
    false,
    'interior map disables shared world terrain',
  );
  assert.equal(
    hasRuntimeSharedWorldTerrain({
      worldMaps: [],
      terraConaEnabled: true,
      mapScale: 'settlement',
      look: 'outdoor',
      deepIndoorFocus: false,
    }),
    false,
    'settlement map disables standalone Terra Cona world terrain',
  );
  assert.equal(
    hasRuntimeSharedWorldTerrain({
      worldMaps: [],
      terraConaEnabled: false,
      mapScale: 'world',
      look: 'outdoor',
      deepIndoorFocus: false,
    }),
    false,
    'non-Terra-Cona standalone world disables shared world terrain',
  );
  assert.equal(
    hasRuntimeSharedWorldTerrain({
      worldMaps: [],
      terraConaEnabled: true,
      mapScale: 'world',
      look: 'outdoor',
      deepIndoorFocus: true,
    }),
    false,
    'deepIndoorFocus suspends shared world terrain',
  );
}

// 3) AtlasThreeMultiMapGraph.syncStandaloneWorldTerrain streams chunks without multi-map groups
{
  const graph = new AtlasThreeMultiMapGraph(
    () => new THREE.MeshStandardMaterial({ color: 0x557744 }),
    new THREE.MeshBasicMaterial({ color: 0x226688 }),
  );
  const src = buildTerraConaWorldHeightfieldSource(null);
  graph.setTerraConaHeightfieldOverride(src, null);
  graph.syncStandaloneWorldTerrain({
    camera: createAtlasWorldCameraState({
      focusWorld: { x: 775, y: 775, z: 0 },
      span: 868,
      yawRad: 0.42,
      pitchRad: 1.0,
      projection: 'diorama-oblique',
    }),
    viewportPx: { width: 1280, height: 800 },
  });
  assert.equal(graph.worldTerrain.rootGroup.visible, true, 'standalone terrain root visible');
  assert.ok(graph.worldTerrain.getStats().chunkCount > 0, 'standalone terrain mounted chunks > 0');

  // releaseGroupsOnly preserves shared world terrain
  graph.releaseGroupsOnly();
  assert.ok(graph.worldTerrain.getStats().chunkCount > 0, 'releaseGroupsOnly keeps worldTerrain chunks');

  // MultiMap setAuthScope passes clearSources=true to worldTerrain
  graph.setAuthScope('w=scope-b|r=player|s=none');
  assert.equal(graph.worldTerrain.getSource(), null, 'multiMap.setAuthScope clears worldTerrain source');
  graph.dispose();
}

// 4) updateRuntimeStreamingAuthScopeKey defers override reapply until fresh doc arrives
{
  let reapplyCalls = 0;
  let setAuthScopeCalls = 0;
  const ctx = {
    worldId: 'world-b',
    ownerId: 'owner-1',
    sagaPublicId: null,
    isPlayerView: false,
    streamingAuthScopeKey: 'w=world-a|r=gm|s=none',
    terraConaEnabled: true,
    mapScale: 'world',
    look: 'outdoor',
    deepIndoorFocus: false,
    needReapplyTerraConaOverride: false,
    lastAppliedStyleMode: 'pbr',
    sceneKey: 'prev',
    renderDirty: false,
    materialKit: { setAuthScope: () => false },
    multiMap: {
      setAuthScope: () => {
        setAuthScopeCalls += 1;
      },
    },
    applyTerraConaWorldOverride: () => {
      reapplyCalls += 1;
    },
    clearRoot: () => {},
  };
  updateRuntimeStreamingAuthScopeKey(ctx);
  assert.equal(setAuthScopeCalls, 1, 'auth scope purge triggered on scope change');
  assert.equal(reapplyCalls, 0, 'override reapply is deferred until fresh doc/scene arrives');
  assert.equal(ctx.needReapplyTerraConaOverride, true, 'reapply flag armed after auth scope purge');
}

// 5) applyRuntimeTerraConaWorldOverride preserves override while temporarily focused indoors
{
  const graph = new AtlasThreeMultiMapGraph(
    () => new THREE.MeshStandardMaterial({ color: 0x557744 }),
    new THREE.MeshBasicMaterial({ color: 0x226688 }),
  );
  const src = buildTerraConaWorldHeightfieldSource(null);
  graph.setTerraConaHeightfieldOverride(src, null);
  graph.worldTerrain.setSource(src);
  const ctx = {
    disposed: false,
    terraConaEnabled: true,
    mapScale: 'world',
    look: 'outdoor',
    deepIndoorFocus: true,
    doc: null,
    terraConaMapStyle: 'satellite',
    renderDirty: false,
    multiMap: graph,
  };
  applyRuntimeTerraConaWorldOverride(ctx);
  assert.ok(graph.worldTerrain.getSource(), 'worldTerrain source preserved while deepIndoorFocus=true');
  assert.equal(graph.worldTerrain.getStats().enabled, true, 'worldTerrain remains enabled while deepIndoorFocus=true');
  assert.equal(
    graph.worldTerrain.terraConaUniforms.active.value,
    1,
    'Terra Cona override remains active while deepIndoorFocus=true',
  );
  graph.dispose();
}

console.log('atlas-p0-terrain-persistence.self-test: OK');
