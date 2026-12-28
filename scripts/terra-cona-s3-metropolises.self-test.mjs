/**
 * terra-cona-s3-metropolises.self-test — Regression tests for Atlas V2 Overhaul Slice 3:
 *   - 23 capitals with bespoke morphology profiles (Margheritano & Al-Dakar ONLY planned-grid)
 *   - Spatial-hash non-overlap check, high-preset metropolis density & <1500ms total build
 *   - Zero water buildings/roads/walls/canals/trees across all 23 capitals
 *   - Kremlin/basalt/stone ring walls & urban canals where specified
 *   - Hybrid inner-game / outer-lod1 batching + dirty-bounds guard + full disposal in renderer
 * Location: scripts/terra-cona-s3-metropolises.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const metro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));

const { TERRA_CONA_REALMS } = world;
const { isTerraConaLand } = relief;
const {
  buildTerraConaCityBlueprint,
  getTerraConaCityMorphology,
  terraConaBlueprintIsAsymmetric,
  terraConaCityInstanceBudget,
  terraConaCityWorldRadius,
} = metro;

// 1) Morphology table integrity
const planned = [];
for (const r of TERRA_CONA_REALMS) {
  const morph = getTerraConaCityMorphology(r.capital);
  assert.equal(morph.capital, r.capital);
  if (morph.layoutMode === 'planned-grid') planned.push(r.capital);
}
assert.deepEqual(
  planned.sort(),
  ['Al-Dakar', 'Margheritano'],
  'ONLY Margheritano & Al-Dakar use planned-grid',
);
assert.equal(getTerraConaCityMorphology('Shulkrag').sizeTier, 'large', 'Osmokan/Shulkrag is large');
assert.equal(getTerraConaCityMorphology('Shulkrag').wallStyle, 'kremlin', 'Shulkrag kremlin wall');
assert.equal(getTerraConaCityMorphology('Biton Axa').wallStyle, 'basalt', 'Biton Axa basalt wall');
assert.equal(getTerraConaCityMorphology('Dornell').canalCount >= 1, true, 'Dornell has canal quarter');
assert.equal(getTerraConaCityMorphology('Portabell').harborQuay, true, 'Portabell harbor quay');
assert.ok(
  getTerraConaCityMorphology('Shima Bay').elongation > 1.25,
  'Shima Bay elongated island morphology',
);

// 2) Generate all 23 high-preset metropolises: speed, density, dry-land, zero overlap
const t0 = performance.now();
const counts = {};
for (const r of TERRA_CONA_REALMS) {
  const morph = getTerraConaCityMorphology(r.capital);
  const radius = terraConaCityWorldRadius(r);
  const budget = terraConaCityInstanceBudget('high', morph.sizeTier);
  const bp = buildTerraConaCityBlueprint({
    capital: r.capital,
    radius,
    maxInstances: budget,
  });
  assert.ok(bp, `blueprint for ${r.capital}`);
  counts[r.capital] = bp.instances.length;

  assert.ok(isTerraConaLand(bp.anchorX, bp.anchorZ), `${r.capital} dry anchor`);
  assert.ok(bp.roads.length >= 4, `${r.capital} >= 4 roads (got ${bp.roads.length})`);
  assert.ok(bp.instances.some((i) => i.landmark), `${r.capital} has landmarks`);

  for (const inst of bp.instances) {
    assert.ok(
      isTerraConaLand(bp.anchorX + inst.x, bp.anchorZ + inst.z),
      `${r.capital} building ${inst.id} in water`,
    );
  }
  for (const road of bp.roads) {
    for (const pt of road.points) {
      assert.ok(
        isTerraConaLand(bp.anchorX + pt.x, bp.anchorZ + pt.z),
        `${r.capital} road ${road.id} in water`,
      );
    }
  }
  for (const canal of bp.canals) {
    for (const pt of canal.points) {
      assert.ok(
        isTerraConaLand(bp.anchorX + pt.x, bp.anchorZ + pt.z),
        `${r.capital} canal ${canal.id} outside land`,
      );
    }
  }
  if (bp.ringWall) {
    for (const seg of bp.ringWall.segments) {
      for (const pt of seg.points) {
        assert.ok(
          isTerraConaLand(bp.anchorX + pt.x, bp.anchorZ + pt.z),
          `${r.capital} wall ${seg.id} in water`,
        );
      }
    }
  }
}
const elapsedMs = performance.now() - t0;
assert.ok(elapsedMs < 1500, `all 23 high-preset builds took ${elapsedMs.toFixed(1)}ms (expected <1500ms)`);

// Spot-check hero metropolis density & features (scaled proportionally to decompressed S5 radii)
assert.ok(counts.Uson >= 1300, `Uson >= 1300 buildings, got ${counts.Uson}`);
assert.ok(counts.Shulkrag >= 1100, `Shulkrag >= 1100 buildings, got ${counts.Shulkrag}`);
assert.ok(counts.Dornell >= 850, `Dornell >= 850 buildings, got ${counts.Dornell}`);
assert.ok(counts['Biton Axa'] >= 750, `Biton Axa >= 750 buildings, got ${counts['Biton Axa']}`);
assert.ok(counts['Shima Bay'] >= 400, `Shima Bay >= 400 buildings, got ${counts['Shima Bay']}`);

// Verify organic asymmetry on hero organic capitals
for (const cap of ['Dornell', 'Uson', 'Shulkrag', 'Shima Bay', 'Biton Axa', 'Nurgond']) {
  const r = TERRA_CONA_REALMS.find((x) => x.capital === cap);
  const morph = getTerraConaCityMorphology(cap);
  const bp = buildTerraConaCityBlueprint({
    capital: cap,
    radius: terraConaCityWorldRadius(r),
    maxInstances: terraConaCityInstanceBudget('high', morph.sizeTier),
  });
  assert.ok(terraConaBlueprintIsAsymmetric(bp), `${cap} must be organic asymmetric`);
}

// Verify zero overlaps across ALL 23 high-preset capitals via spatial check
for (const r of TERRA_CONA_REALMS) {
  const morph = getTerraConaCityMorphology(r.capital);
  const bp = buildTerraConaCityBlueprint({
    capital: r.capital,
    radius: terraConaCityWorldRadius(r),
    maxInstances: terraConaCityInstanceBudget('high', morph.sizeTier),
  });
  for (let i = 0; i < bp.instances.length; i += 1) {
    const a = bp.instances[i];
    for (let j = i + 1; j < bp.instances.length; j += 1) {
      const b = bp.instances[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        d >= a.footprintRadius + b.footprintRadius,
        `${r.capital} overlap between ${a.id} and ${b.id}: ${d.toFixed(3)}`,
      );
    }
  }
}

// Verify preset scaling monotonic across ALL size tiers: lite < balanced < high
for (const tier of ['small', 'medium', 'large']) {
  assert.ok(
    terraConaCityInstanceBudget('lite', tier) < terraConaCityInstanceBudget('balanced', tier) &&
      terraConaCityInstanceBudget('balanced', tier) < terraConaCityInstanceBudget('high', tier),
    `budget tiers must scale monotonically for ${tier}`,
  );
}

// Verify renderer hybrid LOD, dirty-bounds skip, and disposal markers
const tcSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'), 'utf8');
assert.ok(tcSrc.includes('terrainDirtyBounds'), 'terrainDirtyBounds skip wired');
assert.ok(tcSrc.includes('buildTerrainConformingWallMesh'), 'ring wall renderer present');
assert.ok(tcSrc.includes('buildTerrainConformingCanalMesh'), 'canal renderer present');
assert.ok(tcSrc.includes('buildTerrainConformingApron'), 'urban apron renderer present');
assert.ok(
  tcSrc.includes('this.mountResolvedInstances(city, heroGameItems') &&
    tcSrc.includes('this.mountResolvedInstances(city, fabricGameItems'),
  'hybrid game hero + fabric batches mounted',
);
assert.ok(tcSrc.includes('this.mountResolvedInstances(city, lod1Items'), 'hybrid lod1 batch mounted');
assert.ok(!tcSrc.includes('mountLod2Massing'), 'untextured lod2 massing removed (S6)');
assert.ok(tcSrc.includes('item.hasOverride'), 'GM-edited overrides promoted to game-glb');
assert.ok(tcSrc.includes('buildTerrainConformingRingGeometry'), 'terrain-conforming selection ring present (S6)');
assert.ok(tcSrc.includes('MAX_CACHED_ASSETS') && tcSrc.includes('evictUnusedCachedAssets'), 'bounded LRU GLB cache active');
assert.ok(tcSrc.includes('HEAVY_FABRIC_SUBSTITUTE_ASSET'), 'heavy fabric substituted with lightweight textured Meshy GLB (S6)');
assert.ok(tcSrc.includes('lod1Items') && tcSrc.includes('userData.terraConaInstances'), 'all mounted Meshy tiers pickable');
assert.ok(tcSrc.includes('dirty.prevRevisionKey === existing.userData.terraRevKey'), 'dirty bounds chain guard active');
assert.ok(tcSrc.includes("'-wall:'") && tcSrc.includes("'-canal:'") && tcSrc.includes("'-apron:'"), 'all urban layers disposed');

// Verify secondary town / POI clearance stays outside expanded metropolis radius across ALL 23 realms
const pois = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-pois.ts'));
for (const site of pois.listTerraConaWorldSites()) {
  if (site.kind !== 'secondary_town') continue;
  const r = TERRA_CONA_REALMS.find((x) => x.capital === site.capital);
  if (!r) continue;
  const worldR = terraConaCityWorldRadius(r);
  const d = Math.hypot(site.x - r.capitalX, site.z - r.capitalY);
  assert.ok(d >= worldR * 0.65, `secondary town ${site.name} too close to ${r.capital} (${d.toFixed(1)})`);
}

console.log(
  JSON.stringify({
    ok: true,
    buildAll23Ms: Math.round(elapsedMs * 10) / 10,
    totalHighBuildings: Object.values(counts).reduce((s, n) => s + n, 0),
    heroCounts: {
      Dornell: counts.Dornell,
      Uson: counts.Uson,
      Shulkrag: counts.Shulkrag,
      'Shima Bay': counts['Shima Bay'],
      'Biton Axa': counts['Biton Axa'],
    },
  }),
);
