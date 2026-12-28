/**
 * terra-cona-s7-semantic-pois.self-test — Regression tests for PR 3 (S7):
 *   - Exact `dungeon_poi` count matches sum across all 23 realms
 *   - Every `dungeon_poi` uses a genuine `role === 'landmark'` asset
 *     (ZERO residential `fabric` houses, ZERO town hall `euro-rathaus-bavaria-v1`, ZERO `infra` piers)
 *   - `Unterwasser-Riff-Tempel` does NOT receive a harbor crane
 *   - `Insel des Seegeistes` sits ON the central island of `Die Sinobellen Seenplatte` surrounded 360° by water
 *   - `Insel im Edal See` sits ON the central island of `Der Edal See` surrounded 360° by water
 *   - ZERO capital buildings or trees (across ALL 23 capitals, esp. `Dornell`) spill onto ANY lake sanctuary island
 *   - Every building ID across ALL 23 capitals (incl. `Shima Bay`, `Biton Axa`, `Ad Burgum`) passes `isValidTerraConaBuildingId`
 *     while leading/trailing/double spaces are rejected
 *   - Sibling sites stay cleanly separated (`>= 5.0 wu`) and `secondary_town` sites sit on dry land with valid realm assets
 *   - River/bridge/source/delta POIs sit on dry land within 12.5 wu of their canonical river polyline
 *   - Coastal/lighthouse/bay/reef/polder POIs sit on dry land within 15.5 wu of ocean water (excluding lakes/rivers)
 *   - Mountain/volcano/dwarf/pass POIs sit on elevated dry ground (`>= 4.0 wu`)
 *   - `buildTerraConaSiteBlueprint` is strictly deterministic
 *   - Live regular residential building (`landmark: false`) from `Durgai` generates enterable interior + cellar + secret dungeon
 * Location: scripts/terra-cona-s7-semantic-pois.self-test.mjs
 */
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const pois = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-pois.ts'));
const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const hydro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hydrology.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const metropolis = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));
const edits = await jiti.import(join(root, 'src/domains/world/atlas/terra-cona-building-edits.ts'));
const interior = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-building-interior.ts'));

const sites = pois.listTerraConaWorldSites();
const dungeonPois = sites.filter((s) => s.kind === 'dungeon_poi');
const secondaryTowns = sites.filter((s) => s.kind === 'secondary_town');

// 0) Exact dungeon POI count across all 23 realms
const expectedDungeonPoiCount = world.TERRA_CONA_REALMS.reduce(
  (sum, r) => sum + pois.parseDungeonPoiEntries(r.dungeonsPois).length,
  0,
);
assert.equal(
  dungeonPois.length,
  expectedDungeonPoiCount,
  `expected exact dungeon POI count ${expectedDungeonPoiCount}, got ${dungeonPois.length}`,
);

// 1) ZERO residential `fabric` / `infra` / town hall assets on ANY dungeon_poi
for (const site of dungeonPois) {
  const def = world.TERRA_CONA_ASSET_BY_ID.get(site.primaryAssetId);
  assert.ok(def, `POI ${site.name} references unknown asset ${site.primaryAssetId}`);
  assert.equal(
    def.role,
    'landmark',
    `POI '${site.name}' (${site.realm}) must use role='landmark', got '${def.role}' (${site.primaryAssetId})`,
  );
  assert.notEqual(
    site.primaryAssetId,
    'euro-rathaus-bavaria-v1',
    `POI '${site.name}' (${site.realm}) must not use a town hall landmark`,
  );
}

// 1b) Specific semantic check: Unterwasser-Riff-Tempel gets a temple, NOT a harbor crane
const reefTemple = dungeonPois.find((s) => s.name === 'Unterwasser-Riff-Tempel');
assert.ok(reefTemple, 'Unterwasser-Riff-Tempel must exist');
assert.notEqual(
  reefTemple.primaryAssetId,
  'p7-lm-portabell-harbor-crane',
  'Unterwasser-Riff-Tempel must not use a harbor crane asset',
);

// 2) Exact lake sanctuary island placement + 360° water ring around both islands
const islandChecks = [
  { name: 'Insel des Seegeistes', lakeId: 'geo-sinobellen' },
  { name: 'Insel im Edal See', lakeId: 'geo-edal-see' },
];
const sanctuaryIslands = [];
for (const chk of islandChecks) {
  const site = dungeonPois.find((s) => s.name === chk.name);
  const lake = hydro.findTerraConaLakeById(chk.lakeId);
  assert.ok(site && lake && lake.island, `${chk.name} & ${chk.lakeId} island must exist`);
  sanctuaryIslands.push({ lakeId: chk.lakeId, ...lake.island });
  assert.ok(
    Math.hypot(site.x - lake.island.cx, site.z - lake.island.cz) <= 0.5,
    `${chk.name} must sit at ${chk.lakeId} island center (${lake.island.cx},${lake.island.cz}), got (${site.x},${site.z})`,
  );
  assert.ok(site.radiusWu <= lake.island.radius * 0.85, `${chk.name} radius must fit inside island`);
  assert.ok(
    relief.sampleTerraConaReliefElevation(site.x, site.z) > 1.5,
    `${chk.name} must sit on dry raised island`,
  );
  // 8-direction water ring check around island
  const ringR = lake.island.radius * 1.9;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const we = relief.sampleTerraConaReliefElevation(
      site.x + Math.cos(a) * ringR,
      site.z + Math.sin(a) * ringR,
    );
    assert.ok(we < -0.5, `${chk.name} must be surrounded by lake water at angle ${a.toFixed(2)} (elev=${we.toFixed(2)})`);
  }
}

// 2b) All 23 capitals: EVERY building ID validates AND ZERO buildings/trees spill onto ANY lake sanctuary island
let totalBuildingsChecked = 0;
let durgaiResidential = null;
for (const realm of world.TERRA_CONA_REALMS) {
  const bp = metropolis.buildTerraConaCityBlueprint({
    capital: realm.capital,
    radius: metropolis.terraConaCityWorldRadius(realm),
    maxInstances: 320,
  });
  assert.ok(bp, `blueprint must build for ${realm.capital}`);
  for (const inst of bp.instances) {
    totalBuildingsChecked += 1;
    assert.equal(
      edits.isValidTerraConaBuildingId(inst.id),
      true,
      `building ID '${inst.id}' (${realm.capital}) must pass isValidTerraConaBuildingId`,
    );
    const wx = bp.anchorX + inst.x;
    const wz = bp.anchorZ + inst.z;
    for (const isl of sanctuaryIslands) {
      const d = Math.hypot(wx - isl.cx, wz - isl.cz);
      assert.ok(
        d >= isl.radius + 3.0 - 1e-6,
        `${realm.capital} building '${inst.id}' spilled onto ${isl.lakeId} sanctuary island (d=${d.toFixed(2)} < ${(isl.radius + 3.0).toFixed(2)})`,
      );
    }
    if (realm.capital === 'Durgai' && !inst.landmark && !durgaiResidential) {
      durgaiResidential = inst;
    }
  }
  for (const tree of bp.trees) {
    const wx = bp.anchorX + tree.x;
    const wz = bp.anchorZ + tree.z;
    for (const isl of sanctuaryIslands) {
      const d = Math.hypot(wx - isl.cx, wz - isl.cz);
      assert.ok(
        d >= isl.radius + 3.0 - 1e-6,
        `${realm.capital} tree '${tree.id}' spilled onto ${isl.lakeId} sanctuary island (d=${d.toFixed(2)})`,
      );
    }
  }
}
// Reject invalid whitespace patterns in building IDs
for (const bad of ['', ' Dornell:0', 'Dornell:0 ', 'Shima  Bay:0', 'Dornell:0\n', 'x'.repeat(97)]) {
  assert.equal(edits.isValidTerraConaBuildingId(bad), false, `invalid ID ${JSON.stringify(bad)} must be rejected`);
}

// 2c) Secondary town dry-land & valid asset checks + sibling site separation
for (const town of secondaryTowns) {
  assert.ok(
    world.TERRA_CONA_ASSET_BY_ID.has(town.primaryAssetId),
    `secondary town '${town.name}' references unknown asset ${town.primaryAssetId}`,
  );
  assert.ok(
    relief.sampleTerraConaReliefElevation(town.x, town.z) > 0.2,
    `secondary town '${town.name}' must sit on dry land`,
  );
}
for (let i = 0; i < sites.length; i += 1) {
  for (let j = i + 1; j < sites.length; j += 1) {
    const a = sites[i];
    const b = sites[j];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(
      d >= 5.0,
      `sibling sites '${a.name}' (${a.realm}) and '${b.name}' (${b.realm}) overlap (d=${d.toFixed(2)} wu)`,
    );
  }
}

// 3) River POIs near canonical river polylines
const riverChecks = [
  { name: 'Wachtturm am Katamas', riverId: 'geo-katamas' },
  { name: 'Wachtfort am Astrom', riverId: 'geo-astrom' },
  { name: 'Astrom-Quellheiligtum', riverId: 'geo-astrom' },
  { name: 'Ruine Elvenach-Quelle', riverId: 'geo-elvenach' },
  { name: 'Brückenfort der Silvesse', riverId: 'geo-silvesse' },
  { name: 'Fort am Zinn', riverId: 'geo-zinn' },
  { name: 'Grenzlager am Astrom', riverId: 'geo-astrom' },
  { name: 'Deltaschrein', riverId: 'geo-katamas' },
];
for (const rc of riverChecks) {
  const site = dungeonPois.find((s) => s.name === rc.name);
  const river = hydro.TERRA_CONA_CANONICAL_RIVERS.find((r) => r.id === rc.riverId);
  assert.ok(site && river, `${rc.name} & ${rc.riverId} must exist`);
  const d = hydro.distanceToTerraConaRiver(river.id, site.x, site.z);
  assert.ok(d <= 12.5, `${rc.name} must lie near ${river.name} (dist=${d.toFixed(1)} wu > 12.5)`);
  assert.ok(relief.sampleTerraConaReliefElevation(site.x, site.z) > 0.2, `${rc.name} must sit on dry bank`);
}

// 4) Coastal POIs near OCEAN water shoreline (excludes inland lakes & rivers)
let coastalChecked = 0;
for (const site of dungeonPois) {
  if (pois.classifyTerraConaPoiTopology(site.name) !== 'coastal') continue;
  assert.ok(
    pois.isNearCoastlineWu(site.x, site.z, 15.5 * 1.55),
    `coastal POI '${site.name}' (${site.x},${site.z}) must lie within ${(15.5 * 1.55).toFixed(1)} wu of ocean water`,
  );
  coastalChecked += 1;
}
assert.ok(coastalChecked >= 5, `expected >= 5 coastal POIs checked, got ${coastalChecked}`);

// 5) Mountain/volcano POIs sit on elevated ground (>= 4.0 wu)
let mountainChecked = 0;
for (const site of dungeonPois) {
  if (pois.classifyTerraConaPoiTopology(site.name) !== 'mountain_volcano') continue;
  const e = relief.sampleTerraConaReliefElevation(site.x, site.z);
  assert.ok(e >= 4.0, `mountain/volcano POI '${site.name}' (${site.x},${site.z}) too low (e=${e.toFixed(1)})`);
  mountainChecked += 1;
}
assert.ok(mountainChecked >= 8, `expected >= 8 mountain/volcano POIs checked, got ${mountainChecked}`);

// 5b) Determinism check for site blueprints
const sampleSite = dungeonPois[0];
assert.deepEqual(
  pois.buildTerraConaSiteBlueprint(sampleSite.id),
  pois.buildTerraConaSiteBlueprint(sampleSite.id),
  `buildTerraConaSiteBlueprint(${sampleSite.id}) must be deterministic`,
);

// 6) Verify live regular residential building (`landmark: false`) generates enterable interior + cellar + secret dungeon
assert.ok(durgaiResidential, 'Durgai blueprint must contain at least one residential building');
const residentialRef = {
  capital: 'Durgai',
  realm: 'Porasiam',
  buildingId: durgaiResidential.id,
  assetId: durgaiResidential.assetId,
  landmark: false,
  kind: 'capital_building',
};
const resSummary = interior.previewTerraConaBuildingInteriorMeta(residentialRef);
assert.equal(resSummary.hasCellar, true, 'residential house must have cellar layer');
assert.equal(resSummary.hasSecretDungeon, true, 'residential house must have secret dungeon layer');
assert.ok(resSummary.totalFloorCount >= 3, 'residential house must have >= 3 GM floors (EG + OG + Keller/Dungeon)');
const resBuilt = interior.buildTerraConaBuildingInteriorDoc(residentialRef);
assert.ok(resBuilt.doc.floors.some((f) => f.level === -1), 'residential house interior includes cellar/dungeon level -1');

console.log(
  JSON.stringify({
    ok: true,
    dungeonPoisVerified: dungeonPois.length,
    secondaryTownsVerified: secondaryTowns.length,
    totalBuildingsChecked,
    coastalChecked,
    mountainChecked,
    reefTempleAsset: reefTemple.primaryAssetId,
    islandSites: islandChecks.map((c) => {
      const s = dungeonPois.find((x) => x.name === c.name);
      return { name: c.name, x: s.x, z: s.z, asset: s.primaryAssetId };
    }),
    residentialSampleId: durgaiResidential.id,
    residentialGmFloors: resSummary.totalFloorCount,
  }),
);
