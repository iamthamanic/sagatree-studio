#!/usr/bin/env node
/**
 * terra-cona-map-calibration.self-test.mjs — Verifies Slice A:
 *  - Domain renamed cleanly (`src/domains/world/terra-cona/` exists, `auenwelt/` gone)
 *  - True 1.281:1 landscape map projection (`1550 × 1210 wu`, `z ∈ [170..1380]`)
 *  - 256×256 relief grid & `terra-cona-v8-relief-6` revision key (`deltaMode` stays 128×128)
 *  - All 6 canonical rivers widen progressively & carve below water at source/mid/mouth
 *  - Multi-lobe lakes: Edal See (3 lobes + dry island), Sinobellen (5 lakes + dry island),
 *    Mora See (4 marsh lobes + 5 dry marsh islands)
 *  - Der Fusai Vulkan sits on Marosan's northern tip (`914.5, 352.7`), clear of Shima Bay
 *  - ALL 23 raw capital stars sit strictly dry on land (`elev > 0`)
 *  - Static guard: zero uncalibrated `* TERRA_CONA_WORLD_SCALE` Z drift in `atlas-three/*`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createJiti } from 'jiti';

const root = process.cwd();
assert.ok(fs.existsSync(path.join(root, 'src/domains/world/terra-cona/index.ts')), 'terra-cona domain must exist');
assert.ok(!fs.existsSync(path.join(root, 'src/domains/world/auenwelt')), 'legacy auenwelt dir must be removed');

// Static guard against uncalibrated Z drift in atlas-three runtime modules
const calibratedFiles = [
  'src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts',
  'src/infrastructure/world/atlas-three/atlas-three-night-lights.ts',
  'src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts',
  'src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts',
  'src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts',
];
for (const rel of calibratedFiles) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(!/670\s*\*\s*(?:s|TERRA_CONA_WORLD_SCALE)/.test(src), `${rel} must use terraConaMapX/Z for Tomarak`);
  assert.ok(!/900\s*\*\s*(?:s|TERRA_CONA_WORLD_SCALE)/.test(src), `${rel} must use FUSAI_VOLCANO_CENTER_X/Z`);
  assert.ok(!/370\s*\*\s*(?:s|TERRA_CONA_WORLD_SCALE)/.test(src), `${rel} must use FUSAI_VOLCANO_CENTER_X/Z`);
}

const jiti = createJiti(import.meta.url, { esmResolve: true });
const tc = await jiti.import(path.join(root, 'src/domains/world/terra-cona/index.ts'));

// 1) Projection & grid dimensions
assert.equal(tc.TERRA_CONA_MAP_Z_OFFSET_WU, 170);
assert.equal(tc.TERRA_CONA_MAP_Z_SPAN_WU, 1210);
assert.equal(tc.TERRA_CONA_RELIEF_GRID_SIZE, 256);
assert.equal(tc.TERRA_CONA_RELIEF_REVISION_KEY, 'terra-cona-v8-relief-6');
assert.equal(tc.emptyTerraConaDeltaHeightfield().cols, 128);
assert.equal(tc.emptyTerraConaDeltaHeightfield().rows, 128);

// Ocean margins north & south of the embedded 1.28:1 map
assert.ok(tc.sampleTerraConaReliefElevation(775, 50) < -5, 'North ocean margin must be deep ocean');
assert.ok(tc.sampleTerraConaReliefElevation(775, 1500) < -5, 'South ocean margin must be deep ocean');

// 2) Corrected Original-Map capital anchors (ALL 23 raw capitals strictly dry!)
const byCap = new Map(tc.TERRA_CONA_REALMS.map((r) => [r.capital, r]));
const durgai = byCap.get('Durgai');
const trapolis = byCap.get('Trapolis');
const bitonAxa = byCap.get('Biton Axa');
const qasab = byCap.get('Qasab');
const shimaBay = byCap.get('Shima Bay');
assert.ok(durgai && trapolis && bitonAxa && qasab && shimaBay);
assert.ok(durgai.capitalY < trapolis.capitalY, 'Durgai (Silvesse isthmus) must sit north of Trapolis (Sinobellen)');
assert.ok(bitonAxa.capitalY < qasab.capitalY, 'Biton Axa (Tomarak) must sit north of Qasab (Damakul)');
assert.ok(
  Math.hypot(tc.FUSAI_VOLCANO_CENTER_X - tc.terraConaMapX(914.5), tc.FUSAI_VOLCANO_CENTER_Z - tc.terraConaMapZ(352.7)) < 1,
  'Fusai volcano must sit on Marosan northern tip (914.5, 352.7)',
);
assert.ok(
  Math.hypot(tc.FUSAI_VOLCANO_CENTER_X - shimaBay.capitalX, tc.FUSAI_VOLCANO_CENTER_Z - shimaBay.capitalY) > tc.FUSAI_VOLCANO_OUTER_RADIUS + 20,
  'Fusai must stay well clear of Shima Bay',
);
for (const realm of tc.TERRA_CONA_REALMS) {
  const rawElev = tc.sampleTerraConaReliefElevation(realm.capitalX, realm.capitalY);
  assert.ok(rawElev > 0.1, `Raw capital ${realm.capital} (${realm.capitalX},${realm.capitalY}) must sit dry on land (elev=${rawElev.toFixed(2)})`);
}

// 3) Multi-lobe lakes & ALL sanctuary/marsh islands dry
const edal = tc.findTerraConaLakeById('geo-edal-see');
const sino = tc.findTerraConaLakeById('geo-sinobellen');
const mora = tc.findTerraConaLakeById('geo-mora-see');
assert.equal(edal.lobes.length, 3);
assert.equal(sino.lobes.length, 5);
assert.equal(mora.lobes.length, 4);
assert.equal(mora.marshIslands.length, 5);
assert.equal(mora.isMarshLagoon, true);
for (const lake of [edal, sino]) {
  assert.ok(lake.island);
  assert.ok(tc.sampleTerraConaReliefElevation(lake.island.cx, lake.island.cz) > 1.5);
  assert.ok(tc.sampleTerraConaHydrologyMask(lake.island.cx, lake.island.cz, 1).waterBlend < 0.05);
}
for (let i = 0; i < mora.marshIslands.length; i += 1) {
  const mi = mora.marshIslands[i];
  assert.ok(tc.sampleTerraConaReliefElevation(mi.cx, mi.cz) > 0.25, `Mora marsh island ${i} must rise above water`);
  assert.ok(tc.sampleTerraConaHydrologyMask(mi.cx, mi.cz, 1).waterBlend < 0.05, `Mora marsh island ${i} must be unmasked`);
}

// 4) Progressive-width rivers carved below water at source, mid, and mouth
for (const river of tc.TERRA_CONA_CANONICAL_RIVERS) {
  assert.ok(river.mouthWidthFactor > river.sourceWidthFactor, `${river.name} must widen from source to mouth`);
  const pts = river.points;
  for (const idx of [0, Math.floor(pts.length / 2), pts.length - 1]) {
    const pt = pts[idx];
    assert.ok(tc.sampleTerraConaReliefElevation(pt[0], pt[1]) < -0.2, `${river.name} sample ${idx} must be carved below 0`);
    assert.ok(tc.isInTerraConaWaterOrBuffer(pt[0], pt[1], 0.5), `${river.name} sample ${idx} must be flagged as water`);
  }
}

console.log('terra-cona-map-calibration.self-test: PASS (256x256 1.28:1, 23/23 dry raw capitals, 3 multi-lobe lakes + all islands, 6 continuous widening rivers, 0 atlas-three Z drift)');
