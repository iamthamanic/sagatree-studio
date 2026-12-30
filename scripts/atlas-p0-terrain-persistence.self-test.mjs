#!/usr/bin/env node
/**
 * P0 Regression Self-Test: 3D Terra Cona terrain must never disappear on
 * setSource(null) / setCatalog(null), auth-scope purges, or child-map edit mode
 * (`worldMaps.length === 0`).
 *
 * Run: node scripts/atlas-p0-terrain-persistence.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
const { pickAtlasThreeWorldPointAtScreen } = await jiti.import(
  '../src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts',
);
const { isAtlasCityBlueprintSurfaceActive } = await jiti.import(
  '../src/app/world/atlas/unified/atlasThreeKeyboard.ts',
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

// 6) pickAtlasThreeWorldPointAtScreen includes standalone activePickables alongside shared terrain
{
  const camera = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 200);
  camera.position.set(0, 100, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const surfaceGeo = new THREE.PlaneGeometry(40, 40);
  surfaceGeo.rotateX(-Math.PI / 2);
  const surfaceMesh = new THREE.Mesh(surfaceGeo, new THREE.MeshBasicMaterial());
  surfaceMesh.position.set(0, 20, 0);
  surfaceMesh.name = 'atlas3:authored-surface';
  surfaceMesh.updateMatrixWorld(true);

  const terrainGeo = new THREE.PlaneGeometry(80, 80);
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMesh = new THREE.Mesh(terrainGeo, new THREE.MeshBasicMaterial());
  terrainMesh.position.set(0, 0, 0);
  terrainMesh.name = 'atlas3:terrain-chunk:L0:0:0';
  terrainMesh.updateMatrixWorld(true);

  const fakeMultiMap = {
    getAllPickables: () => [],
    getActiveEditorElevationY: () => 0,
    worldTerrain: {
      getChunkMeshes: () => [terrainMesh],
      isTerrainHitVisible: () => true,
    },
  };
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  const hitSurface = pickAtlasThreeWorldPointAtScreen({
    px: 50,
    py: 50,
    clientWidth: 100,
    clientHeight: 100,
    raycaster,
    camera,
    groundPlane,
    hasWorldMaps: false,
    hasSharedTerrain: true,
    multiMap: fakeMultiMap,
    activePickables: [surfaceMesh],
  });
  assert.ok(hitSurface, 'ray hits elevated standalone authored surface');
  assert.equal(hitSurface.hitKind, 'surface', 'elevated authored surface wins over terrain chunk');
  assert.ok(Math.abs(hitSurface.y - 20) < 0.01, `expected y≈20, got ${hitSurface.y}`);

  const hitTerrain = pickAtlasThreeWorldPointAtScreen({
    px: 50,
    py: 50,
    clientWidth: 100,
    clientHeight: 100,
    raycaster,
    camera,
    groundPlane,
    hasWorldMaps: false,
    hasSharedTerrain: true,
    multiMap: fakeMultiMap,
    activePickables: [],
  });
  assert.ok(hitTerrain, 'ray falls back to shared terrain chunk when no standalone surface hits');
  assert.equal(hitTerrain.hitKind, 'terrain', 'hitKind is terrain when hitting shared chunk');

  surfaceGeo.dispose();
  surfaceMesh.material.dispose();
  terrainGeo.dispose();
  terrainMesh.material.dispose();
}

// 7) isAtlasCityBlueprintSurfaceActive guards all global keyboard listeners in Stadtplan 2D
{
  const prevDoc = globalThis.document;
  try {
    globalThis.document = { querySelector: () => null };
    assert.equal(isAtlasCityBlueprintSurfaceActive(null), false, 'inactive when no blueprint surface or modal');
    assert.equal(
      isAtlasCityBlueprintSurfaceActive({ closest: (sel) => (sel.includes('[data-city-blueprint-panel]') ? {} : null) }),
      true,
      'active when event target is inside [data-city-blueprint-panel]',
    );
    globalThis.document = {
      querySelector: (sel) => (sel.includes('[data-atlas-city-blueprint-mode="true"]') ? {} : null),
    };
    assert.equal(
      isAtlasCityBlueprintSurfaceActive({ closest: () => null }),
      true,
      'active when [data-atlas-city-blueprint-mode="true"] is mounted',
    );
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  for (const rel of [
    '../src/app/world/atlas/unified/useAtlasThreeRoadSpline.ts',
    '../src/app/world/atlas/unified/unifiedAtlasRoadSplineOps.ts',
    '../src/app/world/atlas/unified/unifiedAtlasKeyboard.ts',
  ]) {
    const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    assert.match(src, /isAtlasCityBlueprintSurfaceActive\(/, `${rel} must guard keydown with isAtlasCityBlueprintSurfaceActive`);
  }
}

console.log('atlas-p0-terrain-persistence.self-test: OK');
