/**
 * atlas-world-rules.self-test — Deterministic verification of world-agnostic overland roads,
 * stone river bridges, farmland patchwork, sightlines & strict-exclusion ecology scatter.
 * Location: scripts/atlas-world-rules.self-test.mjs
 */
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const rules = await jiti.import(join(root, 'src/domains/world/atlas/world-rules/index.ts'));
const tcRules = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-rules.ts'));
const hydro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hydrology.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));

const net = tcRules.getTerraConaWorldRoadNetwork();
const netAgain = tcRules.getTerraConaWorldRoadNetwork();
assert.equal(net, netAgain, 'getTerraConaWorldRoadNetwork returns cached singleton');

// 1) Road network, river bridges, farmland & sightline coverage
assert.ok(net.roads.length >= 130, `expected >= 130 overland roads, got ${net.roads.length}`);
assert.ok(net.bridges.length >= 5, `expected >= 5 river bridges, got ${net.bridges.length}`);
assert.ok(net.farmlands.length >= 30, `expected >= 30 farmland patches, got ${net.farmlands.length}`);
assert.ok(net.sightlines.length >= 25, `expected >= 25 sightline landmarks, got ${net.sightlines.length}`);

// Verify capital imperial_trade degree cap (<= 2 per capital)
const tradeDegree = new Map();
for (const rd of net.roads) {
  assert.ok(rd.points.length >= 2, `road ${rd.id} must have >= 2 points`);
  assert.ok(rd.maxX >= rd.minX && rd.maxZ >= rd.minZ, `road ${rd.id} bounds invalid`);
  for (const [x, z] of rd.points) {
    assert.ok(Number.isFinite(x) && Number.isFinite(z), `road ${rd.id} has non-finite point`);
  }
  if (rd.tier === 'imperial_trade') {
    tradeDegree.set(rd.fromId, (tradeDegree.get(rd.fromId) ?? 0) + 1);
    tradeDegree.set(rd.toId, (tradeDegree.get(rd.toId) ?? 0) + 1);
  }
}
for (const [capId, deg] of tradeDegree) {
  assert.ok(deg <= 2, `capital ${capId} exceeds imperial_trade degree cap: ${deg}`);
}

// Verify every bridge sits close to its river with at least one dry bank abutment
for (const br of net.bridges) {
  const d = hydro.distanceToTerraConaRiver(br.riverId, br.x, br.z);
  assert.ok(d <= 3.0, `bridge ${br.id} should sit on ${br.riverId}, dist=${d.toFixed(2)}`);
  assert.ok(br.spanWu >= 8.5, `bridge ${br.id} span too small: ${br.spanWu}`);
  assert.ok(br.widthWu >= 2.0, `bridge ${br.id} width too small: ${br.widthWu}`);
  const ux = Math.cos(br.angleRad);
  const uz = Math.sin(br.angleRad);
  const bankA = relief.sampleTerraConaReliefElevation(br.x - ux * br.spanWu * 0.5, br.z - uz * br.spanWu * 0.5);
  const bankB = relief.sampleTerraConaReliefElevation(br.x + ux * br.spanWu * 0.5, br.z + uz * br.spanWu * 0.5);
  assert.ok(Math.max(bankA, bankB) >= 0.05, `bridge ${br.id} has both banks submerged (${bankA.toFixed(2)}, ${bankB.toFixed(2)})`);
}

// Verify zero farmland patches overlap roads or settlement centers
const exclusions = tcRules.getTerraConaEcologyExclusions();
for (const f of net.farmlands) {
  const hit = rules.queryNearestWorldRoad(net, f.x, f.z);
  assert.ok(hit.distance >= hit.halfWidth + Math.max(f.rx, f.rz) + 1.5, `farmland ${f.id} overlaps road`);
}

// 2) Strict ecology scatter invariants across 6 diverse regions
const regions = [
  { name: 'Dornell/Silvesse', x: 653.6, z: 354.3 },
  { name: 'Edal See', x: hydro.terraConaMapX(510), z: hydro.terraConaMapZ(285) },
  { name: 'Palier', x: 332.8, z: 967.8 },
  { name: 'Al-Dakar', x: 1210.6, z: 1051.6 },
  { name: 'Shima Bay', x: 1445.4, z: 695.3 },
  { name: 'Mora See', x: hydro.terraConaMapX(245), z: hydro.terraConaMapZ(550) },
];

const eps = 2.0;
let totalTrees = 0;
let totalCore = 0;
let totalEdge = 0;
let totalRoadside = 0;
let totalShrubs = 0;
let coreScaleSum = 0;
let edgeScaleSum = 0;

for (const reg of regions) {
  const res = tcRules.buildTerraConaEcologyScatter({
    cameraX: reg.x,
    cameraZ: reg.z,
    reachWu: 230,
    maxTrees: 1200,
  });
  const resRepeat = tcRules.buildTerraConaEcologyScatter({
    cameraX: reg.x,
    cameraZ: reg.z,
    reachWu: 230,
    maxTrees: 1200,
  });
  assert.deepEqual(res.trees, resRepeat.trees, `${reg.name}: full deterministic trees array`);
  assert.deepEqual(res.shrubs, resRepeat.shrubs, `${reg.name}: full deterministic shrubs array`);
  assert.deepEqual(res.boulders, resRepeat.boulders, `${reg.name}: full deterministic boulders array`);

  for (let i = 0; i < res.trees.length; i += 1) {
    const t = res.trees[i];
    const elev = relief.sampleTerraConaReliefElevation(t.x, t.z);
    assert.ok(elev >= 0.74, `${reg.name}: tree ${t.id} submerged/low shore elev=${elev.toFixed(2)}`);
    assert.ok(elev <= 18.51, `${reg.name}: tree ${t.id} above treeline elev=${elev.toFixed(2)}`);
    assert.equal(hydro.isInTerraConaWaterOrBuffer(t.x, t.z, 2.0), false, `${reg.name}: tree ${t.id} in water`);
    const roadHit = rules.queryNearestWorldRoad(net, t.x, t.z);
    assert.ok(
      roadHit.distance >= roadHit.halfWidth + 1.8,
      `${reg.name}: tree ${t.id} encroaches road ${roadHit.road?.id}`,
    );
    for (const ex of exclusions) {
      assert.ok(Math.hypot(t.x - ex.x, t.z - ex.z) >= ex.radiusWu - 0.05, `${reg.name}: tree ${t.id} in exclusion`);
    }
    const dx = (relief.sampleTerraConaReliefElevation(t.x + eps, t.z) - relief.sampleTerraConaReliefElevation(t.x - eps, t.z)) / (2 * eps);
    const dz = (relief.sampleTerraConaReliefElevation(t.x, t.z + eps) - relief.sampleTerraConaReliefElevation(t.x, t.z - eps)) / (2 * eps);
    assert.ok(Math.hypot(dx, dz) <= 0.345, `${reg.name}: tree ${t.id} on cliff`);

    if (t.zone === 'core') {
      assert.ok(t.scale >= 1.44 && t.scale <= 2.36, `core scale out of range: ${t.scale}`);
      totalCore += 1;
      coreScaleSum += t.scale;
    } else if (t.zone === 'edge') {
      assert.ok(t.scale >= 0.54 && t.scale <= 0.96, `edge scale out of range: ${t.scale}`);
      totalEdge += 1;
      edgeScaleSum += t.scale;
    } else if (t.zone === 'roadside') {
      totalRoadside += 1;
    }
  }

  for (const s of res.shrubs) {
    assert.equal(hydro.isInTerraConaWaterOrBuffer(s.x, s.z, 2.0), false, `${reg.name}: shrub ${s.id} in water`);
    const rHit = rules.queryNearestWorldRoad(net, s.x, s.z);
    assert.ok(rHit.distance >= rHit.halfWidth + 1.8, `${reg.name}: shrub ${s.id} on road`);
    for (const ex of exclusions) {
      assert.ok(Math.hypot(s.x - ex.x, s.z - ex.z) >= ex.radiusWu - 0.05, `${reg.name}: shrub ${s.id} in exclusion`);
    }
  }
  for (const b of res.boulders) {
    assert.equal(hydro.isInTerraConaWaterOrBuffer(b.x, b.z, 2.0), false, `${reg.name}: boulder ${b.id} in water`);
    for (const ex of exclusions) {
      assert.ok(Math.hypot(b.x - ex.x, b.z - ex.z) >= ex.radiusWu - 0.05, `${reg.name}: boulder ${b.id} in exclusion`);
    }
  }

  for (let i = 0; i < res.trees.length; i += 1) {
    const a = res.trees[i];
    for (let j = i + 1; j < res.trees.length; j += 1) {
      const b = res.trees[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d >= 2.5, `${reg.name}: overlapping tree trunks ${a.id} & ${b.id} dist=${d.toFixed(2)}`);
    }
  }

  totalTrees += res.trees.length;
  totalShrubs += res.shrubs.length;
}

const meanCore = totalCore > 0 ? coreScaleSum / totalCore : 0;
const meanEdge = totalEdge > 0 ? edgeScaleSum / totalEdge : 0;
assert.ok(totalTrees >= 1500, `expected >= 1500 scattered trees, got ${totalTrees}`);
assert.ok(totalCore >= 200, `expected >= 200 core trees, got ${totalCore}`);
assert.ok(totalEdge >= 200, `expected >= 200 edge saplings, got ${totalEdge}`);
assert.ok(totalRoadside >= 15, `expected >= 15 roadside trees, got ${totalRoadside}`);
assert.ok(totalShrubs >= 60, `expected >= 60 shrubs, got ${totalShrubs}`);
assert.ok(meanCore > meanEdge * 1.45, `stratification failed: ${meanCore.toFixed(2)} vs ${meanEdge.toFixed(2)}`);

// 3) Synthetic empty-world edge-case check
const emptyNet = rules.buildWorldRoadNetwork({
  settlements: [],
  rivers: [],
  worldExtentWu: 100,
  sampleElevation: () => 5,
  isWaterOrBuffer: () => false,
});
assert.equal(emptyNet.roads.length, 0);
assert.equal(rules.queryNearestWorldRoad(emptyNet, 50, 50).distance, Infinity);

console.log(
  `atlas-world-rules.self-test: PASS (roads=${net.roads.length}, bridges=${net.bridges.length}, farmlands=${net.farmlands.length}, sightlines=${net.sightlines.length}, trees=${totalTrees} [core=${totalCore} avg=${meanCore.toFixed(2)}x, edge=${totalEdge} avg=${meanEdge.toFixed(2)}x, roadside=${totalRoadside}], shrubs=${totalShrubs}, 0 violations)`,
);
