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

const world = await jiti.import(join(root, 'src/domains/world/auenwelt/terra-cona-canonical-world.ts'));

// 1) Strict 23-realm biome/culture & role matching
assert.equal(world.TERRA_CONA_REALMS.length, 23);
for (const realm of world.TERRA_CONA_REALMS) {
  const allAssets = [...realm.landmarkIds, ...realm.fabricIds];
  if (realm.stylePack !== 'desert-gulf') {
    assert.ok(
      !allAssets.includes('desert-windtower-house-v1'),
      `${realm.name} (${realm.capital}, ${realm.stylePack}) must not use desert-windtower-house-v1`,
    );
  }
  for (const lmId of realm.landmarkIds) {
    assert.ok(
      !realm.fabricIds.includes(lmId),
      `${realm.name} (${realm.capital}) duplicates landmark '${lmId}' inside fabricIds`,
    );
  }
  for (const assetId of allAssets) {
    assert.ok(
      world.TERRA_CONA_ASSET_BY_ID.has(assetId),
      `${realm.name} references unknown assetId ${assetId}`,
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
const tcSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'),
  'utf8',
);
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
assert.ok(tcSrc.includes('applyCrownVerticalShading'), 'tree crowns use vertical vertex-color shading');
assert.ok(tcSrc.includes('vertexColors: true'), 'tree crown materials enable vertex colors');
assert.ok(
  tcSrc.includes('this.treeShadowGeo.dispose()') && tcSrc.includes('this.treeShadowMat.dispose()'),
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
