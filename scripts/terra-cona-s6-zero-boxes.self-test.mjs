/**
 * terra-cona-s6-zero-boxes.self-test — Regression tests for PR 2 (S6):
 *   - ZERO untextured `lod2` box/roof massing symbols anywhere in `atlas-three-terra-cona.ts`
 *   - Heavy fabric assets substituted with lightweight textured Meshy GLB (`p2-jp-machiya-narrow`)
 *     only on non-overridden, non-custom JP instances, with matching preload in `ensureWorldSite`
 *   - Terrain-conforming selection/hover rings clamped above water with `polygonOffset` & disposal
 *   - Strict 23-realm biome/culture asset matching (`desert-windtower-house-v1` only in desert-gulf,
 *     no landmark duplicated inside `fabricIds`, all assets exist)
 *   - Organic multi-lobe tree crowns with vertical vertex-color shading & sloped contact-shadow disposal
 * Location: scripts/terra-cona-s6-zero-boxes.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));

// 1) Strict 23-realm biome/culture & role matching
const ALLOWED_GROUPS_BY_STYLE = {
  'desert-gulf': { landmark: ['afrika'], fabric: ['afrika'] },
  'west-africa': { landmark: ['afrika'], fabric: ['afrika'] },
  'euro-civic': { landmark: ['europa'], fabric: ['europa'] },
  'euro-canal': { landmark: ['europa'], fabric: ['europa'] },
  'elven-paris': { landmark: ['europa'], fabric: ['europa'] },
  'nordic-lakes': { landmark: ['europa'], fabric: ['europa'] },
  'mediterranean': { landmark: ['europa', 'mittelmeer'], fabric: ['europa', 'mittelmeer'] },
  'port-harbor': { landmark: ['europa', 'mittelmeer'], fabric: ['europa', 'mittelmeer'] },
  'steppe-slavic': { landmark: ['steppe'], fabric: ['steppe'] },
  'japan-harbor': { landmark: ['japan'], fabric: ['japan'] },
  'latam-colonial': { landmark: ['latam'], fabric: ['latam'] },
  'orkland': { landmark: ['orkland'], fabric: ['orkland'] },
};

assert.equal(world.TERRA_CONA_REALMS.length, 23);
for (const realm of world.TERRA_CONA_REALMS) {
  const allowed = ALLOWED_GROUPS_BY_STYLE[realm.stylePack];
  assert.ok(allowed, `missing allowed styleGroup mapping for stylePack '${realm.stylePack}'`);
  const allAssets = [...realm.landmarkIds, ...realm.fabricIds];
  if (realm.stylePack !== 'desert-gulf') {
    assert.ok(
      !allAssets.includes('desert-windtower-house-v1'),
      `${realm.name} (${realm.capital}, ${realm.stylePack}) must not use desert-windtower-house-v1`,
    );
  }
  assert.equal(new Set(realm.landmarkIds).size, realm.landmarkIds.length, `${realm.name} has duplicate landmarkIds`);
  assert.equal(new Set(realm.fabricIds).size, realm.fabricIds.length, `${realm.name} has duplicate fabricIds`);
  for (const lmId of realm.landmarkIds) {
    assert.ok(
      !realm.fabricIds.includes(lmId),
      `${realm.name} (${realm.capital}) duplicates landmark '${lmId}' inside fabricIds`,
    );
    const lmDef = world.TERRA_CONA_ASSET_BY_ID.get(lmId);
    assert.ok(lmDef, `${realm.name} references unknown landmark assetId ${lmId}`);
    assert.ok(
      allowed.landmark.includes(lmDef.styleGroup),
      `${realm.name} (${realm.capital}, ${realm.stylePack}) landmark '${lmId}' has styleGroup '${lmDef.styleGroup}', allowed: [${allowed.landmark.join(',')}]`,
    );
  }
  for (const fabId of realm.fabricIds) {
    const fabDef = world.TERRA_CONA_ASSET_BY_ID.get(fabId);
    assert.ok(fabDef, `${realm.name} references unknown fabric assetId ${fabId}`);
    assert.ok(
      allowed.fabric.includes(fabDef.styleGroup),
      `${realm.name} (${realm.capital}, ${realm.stylePack}) fabric '${fabId}' has styleGroup '${fabDef.styleGroup}', allowed: [${allowed.fabric.join(',')}]`,
    );
  }
  // Ensure JP heavy fabric assets stay strictly confined to japan-harbor realms
  if (realm.stylePack !== 'japan-harbor') {
    for (const heavyJp of ['p2-jp-machiya-corner', 'p2-jp-teahouse-courtyard']) {
      assert.ok(
        !allAssets.includes(heavyJp),
        `${realm.name} (${realm.stylePack}) must not reference JP asset ${heavyJp}`,
      );
    }
  }
}

const hierarchyTreeMod = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-hierarchy-tree.ts'),
);
const metroMod = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'),
);
const gmTree = hierarchyTreeMod.buildTerraConaHierarchyTree({ isPlayerView: false });
for (const realmNode of gmTree.realms) {
  const bp = metroMod.buildTerraConaCityBlueprint({
    capital: realmNode.capital.name,
    radius: realmNode.capital.radiusWu,
    maxInstances: 60,
  });
  assert.ok(bp, `blueprint must exist for ${realmNode.capital.name}`);
  const lmById = new Map(bp.instances.filter((i) => i.landmark).map((i) => [i.id, i.assetId]));
  for (const bNode of realmNode.capital.buildings) {
    if (lmById.has(bNode.id)) {
      assert.equal(
        bNode.assetId,
        lmById.get(bNode.id),
        `hierarchy-tree landmark ${bNode.id} must match metropolis blueprint asset`,
      );
    }
  }
}

const porasiam = world.terraConaRealmByName('Porasiam');
assert.ok(porasiam, 'Porasiam realm must exist');
assert.ok(
  !porasiam.fabricIds.includes('p4-la-colonial-house-ochre'),
  'Porasiam/Durgai must not use tropical ochre colonial houses',
);
assert.ok(
  !porasiam.fabricIds.includes('desert-windtower-house-v1'),
  'Porasiam/Durgai must not use desert windtower houses',
);
const ledir = world.terraConaRealmByName('Ledir');
assert.ok(ledir && !ledir.fabricIds.includes('p4-la-hillside-house-b'), 'Ledir/Deburis must not use Latin hillside house');
const rossa = world.terraConaRealmByName('Rossa');
assert.ok(rossa && !rossa.fabricIds.includes('desert-windtower-house-v1'), 'Rossa/Adakan must not use desert windtower house');

// 2) Zero untextured `lod2` box massing in renderer
const tcSrc = [
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts',
].map((p) => readFileSync(join(root, p), 'utf8')).join('\n');
for (const forbidden of [
  'mountLod2Massing',
  'lod2WallGeo',
  'lod2WallMat',
  'lod2RoofMat',
  'lod2RoofGeos',
  'buildLod2WallGeometry',
  'buildLod2RoofGeometry',
  'ensureLod2Resources',
  'lod2PaletteForStyle',
  'lod2-massing',
]) {
  assert.ok(!tcSrc.includes(forbidden), `untextured lod2 symbol '${forbidden}' must be removed in S6`);
}

// 3) Lightweight textured Meshy substitution preserves custom & override assets + preload parity
assert.ok(
  tcSrc.includes("const HEAVY_FABRIC_SUBSTITUTE_ASSET = 'p2-jp-machiya-narrow'"),
  'heavy fabric must substitute with lightweight textured Meshy GLB',
);
assert.ok(tcSrc.includes('!item.hasOverride && !item.isCustom'), 'custom buildings & overrides never substituted');
assert.ok(tcSrc.includes('resolveRenderAssetId(inst)'), 'mountResolvedInstances & ensureWorldSite use resolveRenderAssetId');
assert.ok(world.TERRA_CONA_ASSET_BY_ID.has('p2-jp-machiya-narrow'), 'substitute asset must exist in catalog');

// 4) Terrain-conforming selection/hover rings (no flat clipping half-circles)
assert.ok(tcSrc.includes('buildTerrainConformingRingGeometry'), 'terrain-conforming ring helper required');
assert.ok(tcSrc.includes('WATER_RING_FLOOR_Y'), 'selection ring clamped above shared water floor constant');
assert.ok(tcSrc.includes('polygonOffsetFactor: -4'), 'selection ring uses polygonOffset against z-fighting');
assert.ok(!tcSrc.includes('new THREE.RingGeometry('), 'flat RingGeometry must be replaced');

// 5) Multi-lobe organic trees with vertical shading & sloped contact shadows
const natureKitSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts'),
  'utf8',
);
assert.ok(tcSrc.includes('applyCrownVerticalShading'), 'tree crowns use vertical vertex-color shading');
assert.ok(
  natureKitSrc.includes('vertexColors: true') || tcSrc.includes('vertexColors: true'),
  'tree crown materials enable vertex colors',
);
assert.ok(
  /(?:this|ctx)\.treeShadowGeo\.dispose\(\)/.test(tcSrc) && /(?:this|ctx)\.treeShadowMat\.dispose\(\)/.test(tcSrc),
  'tree contact-shadow disc resources disposed cleanly',
);

// 6) Verify live disposal & null-safety on terrain-conforming rings
const { AtlasThreeTerraConaLayer } = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'),
);
const layer = new AtlasThreeTerraConaLayer();
const hit = {
  capital: 'Durgai',
  realm: 'Porasiam',
  buildingId: 'Durgai:test-0',
  assetId: 'euro-cathedral-dome-v1',
  landmark: true,
  kind: 'capital_building',
  rotationRad: 0,
  worldX: 363,
  worldY: 5.5,
  worldZ: 437,
  scale: 1,
  radiusWu: 4.5,
};
layer.setSelectedBuilding(hit);
const disposedAfterFirst = layer.getStats().highlightDisposedCount;
layer.setSelectedBuilding({ ...hit, worldX: 368, worldZ: 440 });
assert.ok(
  layer.getStats().highlightDisposedCount > disposedAfterFirst,
  'updating selected building disposes previous terrain-conforming ring geometry',
);
layer.setHoveredBuilding(hit);
layer.setHoveredBuilding(null);
layer.setSelectedBuilding(null);
layer.dispose();

console.log(
  JSON.stringify({
    ok: true,
    realmsChecked: world.TERRA_CONA_REALMS.length,
    desertWindtowerRealms: world.TERRA_CONA_REALMS.filter((r) =>
      [...r.landmarkIds, ...r.fabricIds].includes('desert-windtower-house-v1'),
    ).map((r) => r.name),
    highlightDisposedAfterDispose: layer.getStats().highlightDisposedCount,
  }),
);
