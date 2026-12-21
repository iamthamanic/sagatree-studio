#!/usr/bin/env node
/**
 * atl3-d01-scene-content-density.self-test — #1327 (ATL3-D01)
 * Deterministic scene scatter, exclusion & slope clamps, preset budgets,
 * player-view secret isolation, Golden content expansion + Host parity +
 * idempotent upgrade signatures, and source/contract invariants.
 *
 * Location: scripts/atl3-d01-scene-content-density.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const scatter = jiti(join(root, 'src/domains/world/atlas/atlas-scene-scatter.ts'));
const defaultWorld = jiti(join(root, 'src/domains/world/atlas/atlas-default-world.ts'));
const perfBudgets = jiti(join(root, 'src/domains/world/atlas/atlas-perf-budgets.ts'));
const target = jiti(join(root, 'src/domains/world/atlas/atlas-renderer-target.ts'));
const canvasDocMod = jiti(join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'));
const heightfieldMod = jiti(join(root, 'src/domains/world/atlas/atlas-heightfield.ts'));
const mirror = jiti(join(root, 'server/src/bootstrap/dornhain-default-world-mirror.ts'));
const kryptaForgeMirror = jiti(join(root, 'server/src/bootstrap/dornhain-golden-krypta-forge.ts'));
const goldenUpgrade = jiti(join(root, 'server/src/bootstrap/dornhain-golden-content-upgrade.ts'));

const WORLD_SEED = 'dornhain.unified.v4';
const DORNHAIN_SEED = 'dornhain.map.place.dornhain';
const CRYPT_SEED = 'dornhain.map.loc.crypt';

const worldBundle = defaultWorld.buildCalibratedDefaultWorld();
const worldDoc = worldBundle.rootDoc;
const dornhainDoc = worldBundle.maps.find((m) => m.seedKey === DORNHAIN_SEED).buildCanvas();
const cryptDoc = worldBundle.maps.find((m) => m.seedKey === CRYPT_SEED).buildCanvas();

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function pointInRectOrPoly(x, y, room) {
  const pts =
    room.points && room.points.length >= 3
      ? room.points
      : [
          [room.x, room.y],
          [room.x + room.w, room.y],
          [room.x + room.w, room.y + room.h],
          [room.x, room.y + room.h],
        ];
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function makeSteepCliffHeightfield(slope = 0.85, baseElev = 8) {
  const cols = 41;
  const rows = 33;
  const cellSize = 20;
  const originX = 100;
  const originZ = 180;
  const heights = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      heights.push(Math.round((baseElev + c * cellSize * slope) * 100) / 100);
    }
  }
  return {
    format: heightfieldMod.ATLAS_HEIGHTFIELD_FORMAT,
    version: heightfieldMod.ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { kind: 'inline', version: heightfieldMod.ATLAS_HEIGHTFIELD_VERSION },
    originX,
    originZ,
    cellSize,
    cols,
    rows,
    heights,
    waterLevel: -3,
  };
}

function makeHalfCliffHeightfield(cliffSlope = 0.85) {
  const cols = 41;
  const rows = 33;
  const cellSize = 20;
  const originX = 100;
  const originZ = 180;
  const heights = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = originX + c * cellSize;
      // Flat plateau on x <= 500, steep cliff rising for x > 500
      const h = x <= 500 ? 6 : 6 + (x - 500) * cliffSlope;
      heights.push(Math.round(h * 100) / 100);
    }
  }
  return {
    format: heightfieldMod.ATLAS_HEIGHTFIELD_FORMAT,
    version: heightfieldMod.ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { kind: 'inline', version: heightfieldMod.ATLAS_HEIGHTFIELD_VERSION },
    originX,
    originZ,
    cellSize,
    cols,
    rows,
    heights,
    waterLevel: -3,
  };
}

function slopeFromHf(hf, x, y) {
  const e = (px, py) => {
    const s = heightfieldMod.sampleHeightfield(hf, px, py);
    return s !== null && Number.isFinite(s) ? s : 0;
  };
  return Math.hypot(e(x + 8, y) - e(x - 8, y), e(x, y + 8) - e(x, y - 8)) / 16;
}

// 1) Determinism across world, settlement (Dornhain), and interior (Krypta)
test('1) determinism: identical seed + doc produces byte-identical scatter plans across scales', () => {
  const cases = [
    { label: 'world', doc: worldDoc, seed: WORLD_SEED, mapScale: 'world', presetId: 'high' },
    { label: 'settlement (Dornhain)', doc: dornhainDoc, seed: DORNHAIN_SEED, mapScale: 'settlement', presetId: 'high' },
    { label: 'interior (Krypta)', doc: cryptDoc, seed: CRYPT_SEED, mapScale: 'interior', presetId: 'high' },
  ];

  for (const c of cases) {
    const runA = scatter.buildAtlasSceneScatter({
      doc: c.doc,
      seed: c.seed,
      mapScale: c.mapScale,
      presetId: c.presetId,
    });
    const runB = scatter.buildAtlasSceneScatter({
      doc: c.doc,
      seed: c.seed,
      mapScale: c.mapScale,
      presetId: c.presetId,
    });
    assert.equal(runA.format, 'atl3-d01-scatter-plan-v1', `${c.label}: expected scatter plan format`);
    assert.ok(runA.instances.length > 0, `${c.label}: expected non-empty scatter plan`);
    assert.equal(
      JSON.stringify(runA),
      JSON.stringify(runB),
      `${c.label}: repeated calls with same seed + doc must be byte-identical`,
    );

    const runOtherSeed = scatter.buildAtlasSceneScatter({
      doc: c.doc,
      seed: `${c.seed}.alt`,
      mapScale: c.mapScale,
      presetId: c.presetId,
    });
    assert.notEqual(
      JSON.stringify(runA.instances),
      JSON.stringify(runOtherSeed.instances),
      `${c.label}: different seed should alter scatter layout`,
    );
  }
});

// 2) Zero exclusion violations & slope clamps
test('2) zero exclusion violations (Dornhain + Krypta) and steep cliff slope clamps', () => {
  const dornhainExclusions = [
    { minX: 160, minY: 220, maxX: 250, maxY: 310 },
    {
      minX: 600,
      minY: 540,
      maxX: 740,
      maxY: 680,
      oriented: {
        centerX: 670,
        centerY: 610,
        extentX: 45,
        extentY: 35,
        rotationRad: 0.45,
      },
    },
  ];

  const dornhainPlan = scatter.buildAtlasSceneScatter({
    doc: dornhainDoc,
    seed: DORNHAIN_SEED,
    mapScale: 'settlement',
    presetId: 'high',
    exclusionRects: dornhainExclusions,
  });
  const dornhainMetrics = scatter.computeAtlasSceneDensityMetrics({
    doc: dornhainDoc,
    plan: dornhainPlan,
    exclusionRects: dornhainExclusions,
    mapScale: 'settlement',
  });
  assert.equal(
    dornhainMetrics.exclusionViolations,
    0,
    'Dornhain must have zero exclusion violations (including axis-aligned and oriented exclusionRects)',
  );

  // Verify Dornhain scatter stays off roads, buildings, water, and paved plazas
  const roadStrokes = dornhainDoc.strokes.filter((s) => s.material === 'pflaster' || s.id === 'g.street');
  const buildings = dornhainDoc.objects.filter((o) => o.type === 'haus' || o.type === 'turm');
  const waterRooms = dornhainDoc.rooms.filter(
    (r) => r.id !== 'g.ocean' && r.id !== 'w.ocean' && (r.material === 'wasser' || r.material === 'water'),
  );
  const pavedRooms = dornhainDoc.rooms.filter(
    (r) => r.material === 'pflaster' || r.material === 'paving' || r.material === 'holz' || r.material === 'wood',
  );
  const hf = dornhainDoc.heightfield;
  assert.ok(hf, 'Dornhain must carry a heightfield');

  for (const inst of dornhainPlan.instances) {
    for (const s of roadStrokes) {
      for (let i = 0; i + 1 < s.points.length; i += 1) {
        const d = distToSegment(inst.x, inst.y, s.points[i][0], s.points[i][1], s.points[i + 1][0], s.points[i + 1][1]);
        assert.ok(d >= s.width * 0.5, `inst ${inst.id} intrudes onto road ${s.id} (dist=${d.toFixed(2)})`);
      }
    }
    for (const b of buildings) {
      const footprint = Math.max(32, b.size * 55);
      const d = Math.hypot(inst.x - b.x, inst.y - b.y);
      assert.ok(d >= footprint - 6, `inst ${inst.id} intrudes inside building ${b.id} (dist=${d.toFixed(2)})`);
    }
    for (const wr of waterRooms) {
      assert.equal(pointInRectOrPoly(inst.x, inst.y, wr), false, `inst ${inst.id} inside water room ${wr.id}`);
    }
    if (inst.kind !== 'barrel' && inst.kind !== 'crate') {
      for (const pr of pavedRooms) {
        assert.equal(pointInRectOrPoly(inst.x, inst.y, pr), false, `inst ${inst.id} (${inst.kind}) inside paved room ${pr.id}`);
      }
    }
    const elev = heightfieldMod.sampleHeightfield(hf, inst.x, inst.y);
    assert.ok(elev === null || Number.isFinite(elev), `inst ${inst.id} heightfield sample must be finite`);
    assert.equal(
      scatter.atlasScatterExclusionContains(dornhainExclusions, inst.x, inst.y, 0),
      false,
      `inst ${inst.id} falls inside exclusionRect`,
    );
  }

  // Krypta: zero violations against doc.doors and dcorr-* corridors
  assert.ok((cryptDoc.doors ?? []).length > 0, 'Krypta must define doc.doors');
  assert.ok(
    cryptDoc.rooms.some((r) => r.id.startsWith('dcorr-')),
    'Krypta must define dcorr-* corridor rooms',
  );
  const cryptPlan = scatter.buildAtlasSceneScatter({
    doc: cryptDoc,
    seed: CRYPT_SEED,
    mapScale: 'interior',
    presetId: 'high',
  });
  const cryptMetrics = scatter.computeAtlasSceneDensityMetrics({
    doc: cryptDoc,
    plan: cryptPlan,
    mapScale: 'interior',
  });
  assert.equal(
    cryptMetrics.exclusionViolations,
    0,
    'Krypta must have zero violations against doc.doors and dcorr-* corridors',
  );

  // Synthetic steep cliff heightfield skips all trees/bushes/flowers (slope > 0.35 / 0.40)
  const allCliffDoc = {
    ...canvasDocMod.emptyUnifiedCanvasDoc(false),
    rooms: [{ id: 'cliff.land', material: 'gras', x: 100, y: 180, w: 800, h: 640 }],
    heightfield: makeSteepCliffHeightfield(0.85, 8),
  };
  const treeKinds = new Set(['oak', 'birch', 'pine']);
  const bushFlowerKinds = new Set(['bush', 'flower']);

  for (const mapScale of ['settlement', 'world']) {
    const cliffPlan = scatter.buildAtlasSceneScatter({
      doc: allCliffDoc,
      seed: `cliff.${mapScale}`,
      mapScale,
      presetId: 'high',
    });
    const cliffTrees = cliffPlan.instances.filter((i) => treeKinds.has(i.kind));
    const cliffBushes = cliffPlan.instances.filter((i) => bushFlowerKinds.has(i.kind));
    assert.equal(
      cliffTrees.length,
      0,
      `${mapScale}: steep cliff (slope 0.85 > 0.35) must emit zero trees`,
    );
    assert.equal(
      cliffBushes.length,
      0,
      `${mapScale}: steep cliff (slope 0.85 > 0.40) must emit zero bushes/flowers`,
    );
  }

  // Half-cliff check: plateau allows vegetation, steep side enforces slope <= 0.35 (trees) / <= 0.40 (bushes/flowers)
  const halfCliffHf = makeHalfCliffHeightfield(0.85);
  const halfCliffDoc = {
    ...canvasDocMod.emptyUnifiedCanvasDoc(false),
    rooms: [{ id: 'half.land', material: 'gras', x: 100, y: 180, w: 800, h: 640 }],
    heightfield: halfCliffHf,
  };
  const halfPlan = scatter.buildAtlasSceneScatter({
    doc: halfCliffDoc,
    seed: 'half.cliff.settlement',
    mapScale: 'settlement',
    presetId: 'high',
  });
  assert.ok(
    halfPlan.instances.some((i) => treeKinds.has(i.kind)),
    'half-cliff plateau must still allow trees',
  );
  for (const inst of halfPlan.instances) {
    const s = slopeFromHf(halfCliffHf, inst.x, inst.y);
    if (treeKinds.has(inst.kind)) {
      assert.ok(s <= 0.35 + 1e-6, `tree ${inst.id} placed on excessive slope ${s.toFixed(3)} > 0.35`);
    } else if (bushFlowerKinds.has(inst.kind)) {
      assert.ok(s <= 0.4 + 1e-6, `${inst.kind} ${inst.id} placed on excessive slope ${s.toFixed(3)} > 0.40`);
    }
  }
});

// 3) Budget ceilings & authority mix
test('3) preset budget ceilings, Krypta crypt decor variety, and authority mix', () => {
  const highPlan = scatter.buildAtlasSceneScatter({
    doc: dornhainDoc,
    seed: DORNHAIN_SEED,
    mapScale: 'settlement',
    presetId: 'high',
  });
  const balancedPlan = scatter.buildAtlasSceneScatter({
    doc: dornhainDoc,
    seed: DORNHAIN_SEED,
    mapScale: 'settlement',
    presetId: 'balanced',
  });
  const litePlan = scatter.buildAtlasSceneScatter({
    doc: dornhainDoc,
    seed: DORNHAIN_SEED,
    mapScale: 'settlement',
    presetId: 'lite',
  });

  assert.equal(perfBudgets.resolveAtlasPerfBudgetMaxInstances('high'), 2048);
  assert.equal(perfBudgets.resolveAtlasPerfBudgetMaxInstances('balanced'), 1024);
  assert.equal(perfBudgets.resolveAtlasPerfBudgetMaxInstances('lite'), 256);

  assert.ok(highPlan.maxBudget <= 2048 && highPlan.instances.length <= 2048, 'high ceiling <= 2048');
  assert.ok(balancedPlan.maxBudget <= 1024 && balancedPlan.instances.length <= 1024, 'balanced ceiling <= 1024');
  assert.ok(litePlan.maxBudget <= 256 && litePlan.instances.length <= 256, 'lite ceiling <= 256');
  assert.ok(
    litePlan.instances.length < balancedPlan.instances.length &&
      balancedPlan.instances.length < highPlan.instances.length,
    'expected strict density progression lite < balanced < high',
  );

  for (const plan of [highPlan, balancedPlan, litePlan]) {
    const metrics = scatter.computeAtlasSceneDensityMetrics({ doc: dornhainDoc, plan });
    assert.ok(metrics.budgetUtilization <= 1, `${plan.presetId}: budgetUtilization must be <= 1`);
    assert.equal(
      metrics.byAuthority.suggestive + metrics.byAuthority.atmospheric,
      metrics.totalInstances,
      `${plan.presetId}: authority counts must sum to totalInstances`,
    );
    assert.ok(metrics.byAuthority.suggestive > 0, `${plan.presetId}: expected suggestive scatter`);
    assert.ok(metrics.byAuthority.atmospheric > 0, `${plan.presetId}: expected atmospheric scatter`);
    for (const inst of plan.instances) {
      assert.ok(
        inst.authority === 'suggestive' || inst.authority === 'atmospheric',
        `instance ${inst.id} has invalid authority ${inst.authority}`,
      );
      assert.notEqual(inst.authority, 'canonical', `scatter instance ${inst.id} must never be canonical`);
    }
  }

  // Krypta emits non-rubble crypt decor (bone_pile, urn, pillar_stump) alongside rubble
  const cryptPlan = scatter.buildAtlasSceneScatter({
    doc: cryptDoc,
    seed: CRYPT_SEED,
    mapScale: 'interior',
    presetId: 'high',
  });
  const cryptMetrics = scatter.computeAtlasSceneDensityMetrics({ doc: cryptDoc, plan: cryptPlan });
  assert.ok(cryptMetrics.budgetUtilization <= 1, 'Krypta budgetUtilization must be <= 1');
  assert.ok((cryptMetrics.byKind.rubble ?? 0) > 0, 'Krypta must emit rubble');
  assert.ok((cryptMetrics.byKind.bone_pile ?? 0) > 0, 'Krypta must emit bone_pile');
  assert.ok((cryptMetrics.byKind.urn ?? 0) > 0, 'Krypta must emit urn');
  assert.ok((cryptMetrics.byKind.pillar_stump ?? 0) > 0, 'Krypta must emit pillar_stump');
  assert.ok(cryptMetrics.byAuthority.suggestive > 0, 'Krypta must include suggestive authority');
  assert.ok(cryptMetrics.byAuthority.atmospheric > 0, 'Krypta must include atmospheric authority');
  for (const inst of cryptPlan.instances) {
    assert.ok(
      inst.authority === 'suggestive' || inst.authority === 'atmospheric',
      `Krypta instance ${inst.id} must be suggestive or atmospheric`,
    );
    assert.notEqual(inst.authority, 'canonical', 'Krypta scatter must never be canonical');
  }
});

// 4) isPlayerView === true secret isolation
test('4) isPlayerView secret isolation: zero scatter inside secret geometry & zero revealing voids', () => {
  const baseInteriorDoc = {
    ...canvasDocMod.emptyUnifiedCanvasDoc(false),
    rooms: [{ id: 'room.public', material: 'stein', x: 200, y: 200, w: 220, h: 220 }],
    walls: [
      { id: 'wall.pub.n', x1: 200, y1: 200, x2: 420, y2: 200, width: 10 },
      { id: 'wall.pub.s', x1: 200, y1: 420, x2: 420, y2: 420, width: 10 },
    ],
    doors: [{ id: 'door.pub.1', wallId: 'wall.pub.s', t: 0.5, width: 24 }],
    objects: [{ id: 'obj.pub.chest', type: 'kiste', x: 260, y: 260, size: 0.4 }],
  };

  const secretChamber = { id: 'room.secret', material: 'stein', x: 520, y: 200, w: 180, h: 180, secret: true };
  const secretWall = { id: 'wall.secret', x1: 520, y1: 200, x2: 700, y2: 200, width: 10, secret: true };
  const secretDoor = { id: 'door.secret', wallId: 'wall.secret', t: 0.5, width: 24, secret: true };
  const secretObj = { id: 'obj.secret.relic', type: 'kiste', x: 610, y: 290, size: 0.5, secret: true };

  const interiorWithSecret = {
    ...baseInteriorDoc,
    rooms: [...baseInteriorDoc.rooms, secretChamber],
    walls: [...baseInteriorDoc.walls, secretWall],
    doors: [...baseInteriorDoc.doors, secretDoor],
    objects: [...baseInteriorDoc.objects, secretObj],
  };

  const playerWithSecret = scatter.buildAtlasSceneScatter({
    doc: interiorWithSecret,
    seed: 'secret.isolation.interior',
    mapScale: 'interior',
    presetId: 'high',
    isPlayerView: true,
  });
  const playerWithoutSecret = scatter.buildAtlasSceneScatter({
    doc: baseInteriorDoc,
    seed: 'secret.isolation.interior',
    mapScale: 'interior',
    presetId: 'high',
    isPlayerView: true,
  });

  // Exact match proves zero RNG drift & zero revealing voids outside secret chamber
  assert.equal(
    JSON.stringify(playerWithSecret),
    JSON.stringify(playerWithoutSecret),
    'player view with secret room/object/wall/door must be byte-identical to map without secret entities',
  );

  // Zero scatter inside secret geometry
  const playerMetrics = scatter.computeAtlasSceneDensityMetrics({
    doc: interiorWithSecret,
    plan: playerWithSecret,
    isPlayerView: true,
    mapScale: 'interior',
  });
  assert.equal(playerMetrics.exclusionViolations, 0, 'player view must have zero secret geometry violations');
  for (const inst of playerWithSecret.instances) {
    assert.equal(pointInRectOrPoly(inst.x, inst.y, secretChamber), false, `inst ${inst.id} inside secret room`);
    assert.ok(Math.hypot(inst.x - secretObj.x, inst.y - secretObj.y) >= 14, `inst ${inst.id} overlaps secret object`);
    assert.ok(
      distToSegment(inst.x, inst.y, secretWall.x1, secretWall.y1, secretWall.x2, secretWall.y2) >= 10,
      `inst ${inst.id} overlaps secret wall`,
    );
    const doorX = (secretWall.x1 + secretWall.x2) * 0.5;
    const doorY = (secretWall.y1 + secretWall.y2) * 0.5;
    assert.ok(Math.hypot(inst.x - doorX, inst.y - doorY) >= 12, `inst ${inst.id} overlaps secret door`);
  }

  // GM view sees the secret room normally
  const gmWithSecret = scatter.buildAtlasSceneScatter({
    doc: interiorWithSecret,
    seed: 'secret.isolation.interior',
    mapScale: 'interior',
    presetId: 'high',
    isPlayerView: false,
  });
  assert.ok(
    gmWithSecret.instances.some((inst) => pointInRectOrPoly(inst.x, inst.y, secretChamber)),
    'GM view (isPlayerView: false) should still populate the secret room',
  );

  // Settlement open-meadow test: secret building leaves NO revealing blank void in player view
  const baseSettlement = {
    ...canvasDocMod.emptyUnifiedCanvasDoc(false),
    rooms: [{ id: 'meadow', material: 'gras', x: 100, y: 150, w: 800, h: 700 }],
  };
  const settlementWithSecret = {
    ...baseSettlement,
    objects: [{ id: 'secret.shrine', type: 'haus', x: 420, y: 480, size: 0.9, secret: true }],
  };
  const settlePlayerWith = scatter.buildAtlasSceneScatter({
    doc: settlementWithSecret,
    seed: 'secret.void.settlement',
    mapScale: 'settlement',
    presetId: 'high',
    isPlayerView: true,
  });
  const settlePlayerWithout = scatter.buildAtlasSceneScatter({
    doc: baseSettlement,
    seed: 'secret.void.settlement',
    mapScale: 'settlement',
    presetId: 'high',
    isPlayerView: true,
  });
  assert.equal(
    JSON.stringify(settlePlayerWith),
    JSON.stringify(settlePlayerWithout),
    'settlement player view must match map with secret building removed (zero revealing blank void)',
  );
});

// 5) Golden content expansion, Host seed parity & idempotent upgrade
test('5) Golden content expansion, FE/Host parity & pinned legacy upgrade signatures', () => {
  const originalDornhainIds = [
    'g.tavern',
    'g.market',
    'g.watch',
    'g.crypt',
    'g.oak-a',
    'g.oak-b',
    'g.pine-a',
    'g.outcrop',
  ];
  const newDornhainIds = [
    'g.plaza-barrel-a',
    'g.plaza-crate-a',
    'g.plaza-lamp-a',
    'g.plaza-lamp-b',
    'g.market-table',
    'g.tavern-bench',
    'g.block-b-barrel',
    'g.watch-crate',
  ];
  const originalCryptIds = ['dlamp-1425-entrance', 'dchest-1425-boss'];
  const newCryptIds = [
    'dlamp-1425-boss-a',
    'dlamp-1425-boss-b',
    'dtable-1425-hall',
    'dbarrel-1425-entry',
    'dcrate-1425-entry',
    'dcrate-1425-storage-b',
    'dchest-1425-west',
    'dlamp-1425-west',
  ];

  const feDornhainIds = dornhainDoc.objects.map((o) => o.id);
  const feCryptIds = cryptDoc.objects.map((o) => o.id);
  assert.ok(feDornhainIds.length >= 16, `Dornhain must have >= 16 objects (got ${feDornhainIds.length})`);
  assert.ok(feCryptIds.length >= 10, `Krypta must have >= 10 objects (got ${feCryptIds.length})`);

  for (const id of [...originalDornhainIds, ...newDornhainIds]) {
    assert.ok(feDornhainIds.includes(id), `FE Dornhain missing canonical object ${id}`);
  }
  for (const id of [...originalCryptIds, ...newCryptIds]) {
    assert.ok(feCryptIds.includes(id), `FE Krypta missing canonical object ${id}`);
  }

  // Host mirror parity (dornhain-default-world-mirror.ts + dornhain-golden-krypta-forge.ts)
  const mirrorDornhain = mirror.DEFAULT_WORLD_MAP_DATA.find((m) => m.seedKey === DORNHAIN_SEED);
  const mirrorCrypt = mirror.DEFAULT_WORLD_MAP_DATA.find((m) => m.seedKey === CRYPT_SEED);
  assert.ok(mirrorDornhain, 'Host mirror missing Dornhain entry');
  assert.ok(mirrorCrypt, 'Host mirror missing Krypta entry');

  const hostDornhainIds = mirrorDornhain.canvas.objects.map((o) => o.id);
  const hostCryptIds = mirrorCrypt.canvas.objects.map((o) => o.id);
  const forgeCryptIds = kryptaForgeMirror.GOLDEN_KRYPTA_FORGE_FEATURES.objects.map((o) => o.id);

  assert.deepEqual([...hostDornhainIds].sort(), [...feDornhainIds].sort(), 'Host/FE Dornhain object IDs must match');
  assert.equal(hostDornhainIds.length, feDornhainIds.length, 'Host/FE Dornhain object counts must match');
  assert.deepEqual([...hostCryptIds].sort(), [...feCryptIds].sort(), 'Host/FE Krypta object IDs must match');
  assert.equal(hostCryptIds.length, feCryptIds.length, 'Host/FE Krypta object counts must match');
  assert.deepEqual([...forgeCryptIds].sort(), [...feCryptIds].sort(), 'Krypta forge mirror/FE object IDs must match');

  // Pinned legacy signatures for idempotent upgrade
  const cryptSigs = goldenUpgrade.DORNHAIN_GOLDEN_LEGACY_SIGNATURES[CRYPT_SEED] ?? [];
  const dornhainSigs = goldenUpgrade.DORNHAIN_GOLDEN_LEGACY_SIGNATURES[DORNHAIN_SEED] ?? [];
  assert.ok(
    cryptSigs.includes('bc8f7f644657b47e557a3fa14753024a'),
    'DORNHAIN_GOLDEN_LEGACY_SIGNATURES must pin Krypta V01 signature bc8f7f644657b47e557a3fa14753024a',
  );
  assert.ok(
    dornhainSigs.includes('f5667b14668bea4e04f1c2e2e1a9c322'),
    'DORNHAIN_GOLDEN_LEGACY_SIGNATURES must pin Dornhain signature f5667b14668bea4e04f1c2e2e1a9c322',
  );
  assert.ok(
    dornhainSigs.includes('2b71e7db36f16f1ab8677141812c236e'),
    'DORNHAIN_GOLDEN_LEGACY_SIGNATURES must pin Dornhain signature 2b71e7db36f16f1ab8677141812c236e',
  );

  // Idempotent upgrade guard behavior
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(CRYPT_SEED, cryptDoc, cryptDoc),
    false,
    'current Krypta canvas must not trigger re-upgrade (idempotent)',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(DORNHAIN_SEED, dornhainDoc, dornhainDoc),
    false,
    'current Dornhain canvas must not trigger re-upgrade (idempotent)',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      CRYPT_SEED,
      goldenUpgrade.DORNHAIN_GOLDEN_CRYPT_V1_CANVAS,
      cryptDoc,
    ),
    true,
    'untouched pre-V01 Krypta canvas remains eligible for upgrade',
  );
  const { heightfield: _unusedHf, ...flatCurrentDornhain } = dornhainDoc;
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(DORNHAIN_SEED, flatCurrentDornhain, dornhainDoc),
    false,
    'removing heightfield from current 16-object Dornhain must be treated as user edit (never overwritten)',
  );
  const shipped8ObjFlatDornhain = {
    ...flatCurrentDornhain,
    objects: dornhainDoc.objects.slice(0, 8),
  };
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(DORNHAIN_SEED, shipped8ObjFlatDornhain, dornhainDoc),
    true,
    'untouched shipped 8-object flat Dornhain canvas remains eligible for upgrade',
  );
  const shipped8ObjHfDornhain = {
    ...dornhainDoc,
    objects: dornhainDoc.objects.slice(0, 8),
  };
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(DORNHAIN_SEED, shipped8ObjHfDornhain, dornhainDoc),
    true,
    'untouched shipped 8-object heightfield Dornhain canvas remains eligible for upgrade',
  );
  const userEditedDornhain = {
    ...shipped8ObjFlatDornhain,
    objects: [...shipped8ObjFlatDornhain.objects, { id: 'user.note', type: 'lampe', x: 300, y: 300, size: 0.3 }],
  };
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(DORNHAIN_SEED, userEditedDornhain, dornhainDoc),
    false,
    'user-edited canvas must never be overwritten by golden upgrade',
  );

  // Codex P1 (PR #1379): non-signature user state (tokens, fogOfWar, secret flags, custom room geometry)
  // MUST block automatic Golden upgrade so IV-07 secrecy & gameplay state are never wiped.
  const v1Crypt = goldenUpgrade.DORNHAIN_GOLDEN_CRYPT_V1_CANVAS;
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      CRYPT_SEED,
      { ...v1Crypt, tokens: [{ id: 'tok-1', x: 300, y: 300 }] },
      cryptDoc,
    ),
    false,
    'legacy crypt with tokens must never be overwritten',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      CRYPT_SEED,
      { ...v1Crypt, fogOfWar: { revealed: [{ x: 240, y: 240, r: 40 }] } },
      cryptDoc,
    ),
    false,
    'legacy crypt with fogOfWar must never be overwritten',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      CRYPT_SEED,
      { ...v1Crypt, walls: [{ ...v1Crypt.walls[0], secret: true }, ...v1Crypt.walls.slice(1)] },
      cryptDoc,
    ),
    false,
    'legacy crypt with wall.secret === true must never be overwritten (IV-07)',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      DORNHAIN_SEED,
      { ...shipped8ObjHfDornhain, fogOfWar: { enabled: true } },
      dornhainDoc,
    ),
    false,
    'legacy Dornhain with fogOfWar must never be overwritten',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      DORNHAIN_SEED,
      { ...shipped8ObjHfDornhain, rooms: shipped8ObjHfDornhain.rooms.map((r, i) => (i === 1 ? { ...r, secret: true } : r)) },
      dornhainDoc,
    ),
    false,
    'legacy Dornhain with room.secret === true must never be overwritten (IV-07)',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(
      DORNHAIN_SEED,
      { ...shipped8ObjHfDornhain, strokes: shipped8ObjHfDornhain.strokes.map((s) => ({ ...s, secret: true })) },
      dornhainDoc,
    ),
    false,
    'legacy Dornhain with stroke.secret === true must never be overwritten (IV-07)',
  );
  // Shipped V01 Krypta carries 27 doors + the 2 original objects (pinned hash bc8f7f644657b47e557a3fa14753024a).
  // Testing door.secret / wall.floorLevel / door.openingKind on this canvas proves the non-signature
  // guard fires while goldenCanvasContentSignature stays identical (non-vacuous).
  const shippedV01Krypta = {
    ...cryptDoc,
    objects: cryptDoc.objects.slice(0, 2),
  };
  const shippedV01CryptSig = goldenUpgrade.goldenCanvasContentSignature(shippedV01Krypta);
  assert.equal(
    shippedV01CryptSig,
    'bc8f7f644657b47e557a3fa14753024a',
    'shippedV01Krypta matches pinned legacy V01 crypt signature',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(CRYPT_SEED, shippedV01Krypta, cryptDoc),
    true,
    'untouched shipped V01 Krypta remains eligible for upgrade',
  );
  const doorSecretV01Krypta = {
    ...shippedV01Krypta,
    doors: shippedV01Krypta.doors.map((d, i) => (i === 0 ? { ...d, secret: true } : d)),
  };
  assert.equal(
    goldenUpgrade.goldenCanvasContentSignature(doorSecretV01Krypta),
    shippedV01CryptSig,
    'door.secret does not alter goldenCanvasContentSignature (proves guard is non-vacuous)',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(CRYPT_SEED, doorSecretV01Krypta, cryptDoc),
    false,
    'shipped V01 Krypta with door.secret === true must never be overwritten (IV-07)',
  );
  const wallFloorV01Krypta = {
    ...shippedV01Krypta,
    walls: shippedV01Krypta.walls.map((w, i) => (i === 0 ? { ...w, floorLevel: 1 } : w)),
  };
  assert.equal(
    goldenUpgrade.goldenCanvasContentSignature(wallFloorV01Krypta),
    shippedV01CryptSig,
    'wall.floorLevel does not alter goldenCanvasContentSignature',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(CRYPT_SEED, wallFloorV01Krypta, cryptDoc),
    false,
    'shipped V01 Krypta with wall.floorLevel !== 0 must never be overwritten',
  );
  const doorOpeningV01Krypta = {
    ...shippedV01Krypta,
    doors: shippedV01Krypta.doors.map((d, i) => (i === 0 ? { ...d, openingKind: 'arch' } : d)),
  };
  assert.equal(
    goldenUpgrade.goldenCanvasContentSignature(doorOpeningV01Krypta),
    shippedV01CryptSig,
    'door.openingKind does not alter goldenCanvasContentSignature',
  );
  assert.equal(
    goldenUpgrade.isUntouchedLegacyGoldenCanvas(CRYPT_SEED, doorOpeningV01Krypta, cryptDoc),
    false,
    'shipped V01 Krypta with door.openingKind set must never be overwritten',
  );
});

// 6) Source & contract invariants
test('6) source & contract invariants (escape hatches, domain purity, renderer target, docs)', () => {
  const escapeHatchRe = new RegExp(
    [
      '\\bas\\s+' + 'any\\b',
      'as\\s+' + 'unknown\\s+' + 'as',
      ':\\s*' + 'any\\b',
      '<\\s*' + 'any\\s*>',
      'any' + '\\[\\]',
      '@' + 'ts-ignore',
      '@' + 'ts-expect-error',
      '@' + 'ts-nocheck',
      'eslint' + '-disable',
      'lucide' + '-react',
    ].join('|'),
  );
  const forbiddenWordingRe = new RegExp(
    'Three\\.js\\s+(?:is|ist)\\s+(?:the\\s+)?(?:productive|produktiv)',
    'i',
  );

  const codeFiles = [
    'src/domains/world/atlas/atlas-scene-scatter.ts',
    'src/infrastructure/world/atlas-three/atlas-three-scene.ts',
    'src/infrastructure/world/atlas-three/atlas-three-runtime.ts',
    'src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
    'scripts/atl3-d01-scene-content-density.self-test.mjs',
  ];
  const e2eRel = 'e2e/atl3-d01-scene-content-density.spec.ts';
  if (existsSync(join(root, e2eRel))) {
    codeFiles.push(e2eRel);
  }
  for (const rel of codeFiles) {
    const src = read(rel);
    assert.equal(escapeHatchRe.test(src), false, `${rel}: zero type escape hatches / banned icon imports`);
  }

  // Domain purity: no React, Three.js, DOM, Host SDK, fetch, or storage globals in atlas-scene-scatter.ts
  const domainSrc = read('src/domains/world/atlas/atlas-scene-scatter.ts');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(domainSrc), false, 'no react import');
  assert.equal(/(?:from|import)\s+['"]three(?:\/|['"])/.test(domainSrc), false, 'no three import');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(domainSrc), false, 'no server import');
  assert.equal(/(?:from|import)\s+['"]hono(?:\/|['"])/.test(domainSrc), false, 'no hono import');
  assert.equal(/(?:from|import)\s+['"]@supabase(?:\/|['"])/.test(domainSrc), false, 'no supabase import');
  assert.equal(/(?:from|import)\s+['"]better-auth(?:\/|['"])/.test(domainSrc), false, 'no better-auth import');
  assert.equal(
    /\b(?:window|document|HTMLElement|CanvasRenderingContext2D|navigator|fetch|localStorage|sessionStorage|WebGLRenderingContext|THREE)\b/.test(
      domainSrc,
    ),
    false,
    'no DOM/network/WebGL globals',
  );

  // ATLAS_PRODUCT_3D_TARGET unchanged
  assert.equal(
    target.ATLAS_PRODUCT_3D_TARGET,
    'custom-webgl-prototype-runtime',
    'ATLAS_PRODUCT_3D_TARGET remains custom-webgl-prototype-runtime',
  );
  const targetSrc = read('src/domains/world/atlas/atlas-renderer-target.ts');
  assert.equal(
    /ATLAS_PRODUCT_3D_TARGET\s*:\s*AtlasRendererCandidateId\s*=\s*'custom-webgl-prototype-runtime'/.test(targetSrc),
    true,
    'atlas-renderer-target.ts source keeps custom-webgl-prototype-runtime',
  );

  // Forbidden wording guard in design/acceptance docs if present
  for (const docRel of [
    '.qa/design/atl3-d01-scene-content-density.md',
    '.qa/acceptance/atl3-d01-scene-content-density.md',
  ]) {
    if (existsSync(join(root, docRel))) {
      const docSrc = read(docRel);
      assert.equal(
        forbiddenWordingRe.test(docSrc),
        false,
        `${docRel}: zero forbidden productive-Three.js claim`,
      );
    }
  }
});
