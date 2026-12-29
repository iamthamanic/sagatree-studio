/**
 * atlas-world-rules.self-test — Deterministic verification of world-agnostic overland roads,
 * stone river bridges, farmland patchwork, sightlines & strict-exclusion ecology scatter.
 * Location: scripts/atlas-world-rules.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const rules = await jiti.import(join(root, 'src/domains/world/atlas/world-rules/index.ts'));
const tcRules = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-rules.ts'));
const hydro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hydrology.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const solavisRoads = await jiti.import(join(root, 'src/infrastructure/solavis-engine/world-roads.ts'));

const net = tcRules.getTerraConaWorldRoadNetwork();
const netAgain = tcRules.getTerraConaWorldRoadNetwork();
assert.equal(net, netAgain, 'getTerraConaWorldRoadNetwork returns cached singleton');

// 1) Road network, river bridges, farmland & sightline coverage
assert.ok(net.roads.length >= 45, `expected >= 45 overland roads, got ${net.roads.length}`);
assert.ok(net.bridges.length >= 2, `expected >= 2 river bridges, got ${net.bridges.length}`);
const tradeCount = net.roads.filter((r) => r.tier === 'imperial_trade').length;
assert.ok(tradeCount >= 3, `expected >= 3 imperial_trade roads, got ${tradeCount}`);
assert.ok(net.farmlands.length >= 30, `expected >= 30 farmland patches, got ${net.farmlands.length}`);
assert.ok(net.sightlines.length >= 25, `expected >= 25 sightline landmarks, got ${net.sightlines.length}`);

// Verify capital imperial_trade degree cap (<= 2 per capital) & final dry-land road grades
const maxSlope = 0.36;
const maxStepGrade = maxSlope * 1.85;
const riverPolylines = hydro.TERRA_CONA_CANONICAL_RIVERS.map((rv) => ({
  points: rv.points,
  halfWidthWu: rv.halfWidthWu,
  mouthWidthFactor: rv.mouthWidthFactor,
}));
const riverNear = (x, z, padWu = 5.2) => {
  for (const rv of riverPolylines) {
    const maxW = rv.halfWidthWu * rv.mouthWidthFactor * 2.2 + padWu;
    const maxWSq = maxW * maxW;
    for (let s = 0; s + 1 < rv.points.length; s += 1) {
      const a = rv.points[s];
      const b = rv.points[s + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
      const ex = x - (a[0] + dx * t);
      const ez = z - (a[1] + dz * t);
      if (ex * ex + ez * ez <= maxWSq) return true;
    }
  }
  return false;
};
const tradeDegree = new Map();
for (const rd of net.roads) {
  assert.ok(rd.points.length >= 2, `road ${rd.id} must have >= 2 points`);
  assert.ok(rd.maxX >= rd.minX && rd.maxZ >= rd.minZ, `road ${rd.id} bounds invalid`);
  for (let i = 0; i < rd.points.length; i += 1) {
    const [x, z] = rd.points[i];
    assert.ok(Number.isFinite(x) && Number.isFinite(z), `road ${rd.id} has non-finite point`);
    if (i + 1 < rd.points.length) {
      const [bx, bz] = rd.points[i + 1];
      const segLen = Math.hypot(bx - x, bz - z);
      const ea = relief.sampleTerraConaReliefElevation(x, z);
      const eb = relief.sampleTerraConaReliefElevation(bx, bz);
      const nra = riverNear(x, z);
      const nrb = riverNear(bx, bz);
      if (segLen >= 0.5 && !nra && !nrb) {
        const grade = Math.abs(eb - ea) / segLen;
        assert.ok(grade <= maxSlope + 1e-4, `road ${rd.id} segment ${i} exceeds maxSlope: ${grade.toFixed(2)}`);
      }
      const subSteps = Math.max(2, Math.ceil(segLen / 2.5));
      const dStep = segLen / subSteps;
      let prevE = ea;
      let prevNear = nra;
      for (let s = 1; s <= subSteps; s += 1) {
        const f = s / subSteps;
        const sx = x + (bx - x) * f;
        const sz = z + (bz - z) * f;
        const se = s === subSteps ? eb : relief.sampleTerraConaReliefElevation(sx, sz);
        const sNear = s === subSteps ? nrb : riverNear(sx, sz);
        if (dStep >= 0.25 && !prevNear && !sNear) {
          const sg = Math.abs(se - prevE) / dStep;
          assert.ok(sg <= maxStepGrade + 1e-4, `road ${rd.id} sub-step exceeds maxStepGrade: ${sg.toFixed(2)}`);
        }
        prevE = se;
        prevNear = sNear;
      }
    }
  }
  if (rd.tier === 'imperial_trade') {
    tradeDegree.set(rd.fromId, (tradeDegree.get(rd.fromId) ?? 0) + 1);
    tradeDegree.set(rd.toId, (tradeDegree.get(rd.toId) ?? 0) + 1);
  }
}
for (const [capId, deg] of tradeDegree) {
  assert.ok(deg <= 2, `capital ${capId} exceeds imperial_trade degree cap: ${deg}`);
}

// Verify every bridge sits close to its river with dry bank abutments, aligned endpoints & reasonable bank grade
for (const br of net.bridges) {
  const d = hydro.distanceToTerraConaRiver(br.riverId, br.x, br.z);
  assert.ok(d <= 4.5, `bridge ${br.id} should sit near ${br.riverId}, dist=${d.toFixed(2)}`);
  assert.ok(br.spanWu >= 6.0, `bridge ${br.id} span too small: ${br.spanWu}`);
  assert.ok(br.widthWu >= 2.0, `bridge ${br.id} width too small: ${br.widthWu}`);
  const ux = Math.cos(br.angleRad);
  const uz = Math.sin(br.angleRad);
  const endAx = br.x - ux * br.spanWu * 0.5;
  const endAz = br.z - uz * br.spanWu * 0.5;
  const endBx = br.x + ux * br.spanWu * 0.5;
  const endBz = br.z + uz * br.spanWu * 0.5;
  const bankA = relief.sampleTerraConaReliefElevation(endAx, endAz);
  const bankB = relief.sampleTerraConaReliefElevation(endBx, endBz);
  assert.ok(Math.min(bankA, bankB) >= 0.05, `bridge ${br.id} has a submerged bank (${bankA.toFixed(2)}, ${bankB.toFixed(2)})`);
  const bankGrade = Math.abs(bankA - bankB) / br.spanWu;
  assert.ok(bankGrade <= 0.35 + 1e-4, `bridge ${br.id} bank grade too steep: ${bankGrade.toFixed(2)}`);
  const roadHitA = rules.queryNearestWorldRoad(net, endAx, endAz);
  const roadHitB = rules.queryNearestWorldRoad(net, endBx, endBz);
  assert.ok(roadHitA.distance <= roadHitA.halfWidth + 0.5, `bridge ${br.id} endpoint A misaligned from road: dist=${roadHitA.distance.toFixed(2)}`);
  assert.ok(roadHitB.distance <= roadHitB.halfWidth + 0.5, `bridge ${br.id} endpoint B misaligned from road: dist=${roadHitB.distance.toFixed(2)}`);
}

// Unit-test asymmetric bank-fitted bridge geometry (e.g. 12.54 vs 5.41)
const asymGroup = solavisRoads.buildSolavisWorldRoadsGroup({
  roads: [],
  bridges: [{ x: 0, z: 0, angleRad: 0, spanWu: 24.72, widthWu: 3.8 }],
  farmlands: [],
  castBridgeShadows: false,
  sampleY: (wx) => (wx < 0 ? 12.54 : 5.41),
});
assert.ok(asymGroup, 'asymmetric bridge group should build');
const bridgeMesh = asymGroup.getObjectByName('solavis:world-river-bridges');
assert.ok(bridgeMesh, 'expected solavis:world-river-bridges mesh');
const bPos = bridgeMesh.geometry.getAttribute('position');
let maxNearBankA = -Infinity;
let maxNearBankB = -Infinity;
for (let i = 0; i < bPos.count; i += 1) {
  const vx = bPos.getX(i);
  const vy = bPos.getY(i);
  if (vx < -10) maxNearBankA = Math.max(maxNearBankA, vy);
  if (vx > 10) maxNearBankB = Math.max(maxNearBankB, vy);
}
assert.ok(maxNearBankA >= 12.54 - 0.1 && maxNearBankA <= 14.5, `high bank A not fitted: ${maxNearBankA.toFixed(2)}`);
assert.ok(maxNearBankB >= 5.41 - 0.1 && maxNearBankB <= 7.5, `low bank B not fitted: ${maxNearBankB.toFixed(2)}`);
solavisRoads.disposeSolavisWorldRoadsGroup(asymGroup);

// Unit-test terrain-conforming farmland patch vertices on curved non-planar terrain
const curvedSample = (wx, wz) => 3.0 + Math.sin(wx * 0.25) * 0.8 + Math.cos(wz * 0.25) * 0.6;
const farmGroup = solavisRoads.buildSolavisWorldRoadsGroup({
  roads: [],
  bridges: [],
  farmlands: [{ x: 10, z: 20, rx: 8, rz: 5, angleRad: 0.4, style: 'wheat' }],
  castBridgeShadows: false,
  sampleY: curvedSample,
});
assert.ok(farmGroup, 'curved farmland group should build');
const farmMesh = farmGroup.getObjectByName('solavis:world-farmland-patches');
assert.ok(farmMesh, 'expected solavis:world-farmland-patches mesh');
const fPos = farmMesh.geometry.getAttribute('position');
assert.ok(fPos.count >= 25, `expected subdivided farmland vertices, got ${fPos.count}`);
for (let i = 0; i < fPos.count; i += 1) {
  const vx = fPos.getX(i);
  const vy = fPos.getY(i);
  const vz = fPos.getZ(i);
  const expectedY = Math.max(0.28, curvedSample(vx, vz)) + 0.14;
  assert.ok(Math.abs(vy - expectedY) < 0.01, `farmland vertex ${i} deviated from terrain: ${vy} vs ${expectedY}`);
  // Verify every rendered farmland vertex lies inside isInsideFarmland's forward (+angleRad) ellipse
  const dx = vx - 10;
  const dz = vz - 20;
  const cos = Math.cos(-0.4);
  const sin = Math.sin(-0.4);
  const lx = (dx * cos - dz * sin) / 8.01;
  const lz = (dx * sin + dz * cos) / 5.01;
  assert.ok(lx * lx + lz * lz <= 1.0, `farmland vertex ${i} rotated outside inverse exclusion ellipse`);
}
solavisRoads.disposeSolavisWorldRoadsGroup(farmGroup);

// Verify every road-river intersection has an accepted bridge (no unbridged river crossings)
for (const rd of net.roads) {
  for (let a = 0; a + 1 < rd.points.length; a += 1) {
    const [ax, az] = rd.points[a];
    const [bx, bz] = rd.points[a + 1];
    for (const rv of hydro.TERRA_CONA_CANONICAL_RIVERS) {
      for (let b = 0; b + 1 < rv.points.length; b += 1) {
        const [cx, cz] = rv.points[b];
        const [dx, dz] = rv.points[b + 1];
        const rX = bx - ax, rZ = bz - az, sX = dx - cx, sZ = dz - cz;
        const denom = rX * sZ - rZ * sX;
        if (Math.abs(denom) < 1e-8) continue;
        const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
        const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const hx = ax + t * rX;
        const hz = az + t * rZ;
        const bridged = net.bridges.some(
          (br) => br.roadId === rd.id && br.riverId === rv.id && Math.hypot(br.x - hx, br.z - hz) < 11.5,
        );
        assert.ok(bridged, `unbridged river crossing on road ${rd.id} over ${rv.id} at (${hx.toFixed(1)}, ${hz.toFixed(1)})`);
      }
    }
  }
}

// Verify zero uncovered wet road samples (every wet point elev < 0.05 lies inside an accepted bridge footprint)
for (const rd of net.roads) {
  for (let i = 0; i + 1 < rd.points.length; i += 1) {
    const [ax, az] = rd.points[i];
    const [bx, bz] = rd.points[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    const subSteps = Math.max(2, Math.ceil(segLen / 2.0));
    for (let s = 0; s < subSteps; s += 1) {
      const f = (s + 0.5) / subSteps;
      const mx = ax + (bx - ax) * f;
      const mz = az + (bz - az) * f;
      const wet = relief.sampleTerraConaReliefElevation(mx, mz) < 0.05;
      if (!wet) continue;
      const covered = net.bridges.some((br) => {
        if (br.roadId !== rd.id) return false;
        const dx = mx - br.x;
        const dz = mz - br.z;
        const ux = Math.cos(br.angleRad);
        const uz = Math.sin(br.angleRad);
        return Math.abs(dx * ux + dz * uz) <= br.spanWu * 0.5 + 0.85 && Math.abs(-dx * uz + dz * ux) <= br.widthWu * 0.5 + 0.85;
      });
      assert.ok(covered, `uncovered wet road sample on ${rd.id} at (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
    }
  }
}

const placesMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-city-blueprint-places.ts'));
const poisMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-pois.ts'));
const allPlaces = placesMod.listTerraConaBlueprintPlaces();
const allSites = poisMod.listTerraConaWorldSites();
for (const rd of net.roads) {
  for (let i = 0; i + 1 < rd.points.length; i += 1) {
    const [ax, az] = rd.points[i];
    const [bx, bz] = rd.points[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    const subSteps = Math.max(2, Math.ceil(segLen / 2.5));
    for (let s = 0; s < subSteps; s += 1) {
      const f = (s + 0.5) / subSteps;
      const mx = ax + (bx - ax) * f;
      const mz = az + (bz - az) * f;
      for (const pl of allPlaces) {
        if (pl.slug === rd.fromId || pl.slug === rd.toId) continue;
        const minD = pl.worldRadiusWu + rd.widthWu * 0.5 + 1.45;
        assert.ok(
          Math.hypot(mx - pl.x, mz - pl.z) >= minD,
          `road ${rd.id} intrudes into intervening settlement ${pl.slug} at (${mx.toFixed(1)}, ${mz.toFixed(1)})`,
        );
      }
      for (const site of allSites) {
        const minD = site.radiusWu + 2.0 + rd.widthWu * 0.5 + 1.45;
        assert.ok(
          Math.hypot(mx - site.x, mz - site.z) >= minD,
          `road ${rd.id} intrudes into world site ${site.id} at (${mx.toFixed(1)}, ${mz.toFixed(1)})`,
        );
      }
    }
  }
}

// Verify zero rocks leak past road exclusions in buildRegionalRocksGroup contract
const natureKitSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts'), 'utf8');
assert.ok(natureKitSrc.includes('input.isBlocked?.(rx, rz)'), 'buildRegionalRocksGroup must honor isBlocked predicate');
const mountSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts'), 'utf8');
assert.ok(mountSrc.includes('queryNearestWorldRoad(roadNetwork, rx, rz)'), 'mount must exclude roads from regional rock scatter');

// Solavis-Only Rule static guard for world roads
const adapterSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-roads.ts'), 'utf8');
assert.ok(adapterSrc.includes("from '../../solavis-engine'"), 'atlas-three-world-roads must import from Solavis barrel');
assert.ok(!/new THREE\.(BufferGeometry|BoxGeometry|CircleGeometry|PlaneGeometry)/.test(adapterSrc), 'adapter must not construct raw geometries');
const solavisSrc = readFileSync(join(root, 'src/infrastructure/solavis-engine/world-roads.ts'), 'utf8');
const solavisImports = solavisSrc.match(/^\s*(?:import|export)\b[^;]*from\s+['"][^'"]+['"]/gm) ?? [];
assert.ok(solavisImports.every((line) => !/(domains\/world|atlas-three|src\/app|server\/|'react')/.test(line)), `solavis world-roads must remain isolated: ${solavisImports.join(', ')}`);

// Verify zero farmland patches overlap roads or world site exclusions
const exclusions = tcRules.getTerraConaEcologyExclusions();
for (const f of net.farmlands) {
  const hit = rules.queryNearestWorldRoad(net, f.x, f.z);
  assert.ok(hit.distance >= hit.halfWidth + Math.max(f.rx, f.rz) + 1.5, `farmland ${f.id} overlaps road`);
  for (const ex of exclusions) {
    assert.ok(Math.hypot(f.x - ex.x, f.z - ex.z) >= ex.radiusWu - 0.05, `farmland ${f.id} overlaps exclusion`);
  }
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
