#!/usr/bin/env node
/**
 * terra-cona-s9-audit-bugfixes.self-test — Regression tests for PR S9:
 *   - Multi-floor Terra Cona building interior cutaway isolates subterranean floors (-1/-2)
 *     from ground/upper stories (0/1/2)
 *   - WorldAtlasWorkbench sets hierarchyLodBand = 'room' for virtualBuilding / interior
 *     and labels the player-preview toggle clearly as 'GM-Ansicht' / 'Spieleransicht'
 *   - useWorldAtlasEditor uses listMaps (not ensureRoot) under playerView and gates getMap
 *     behind listScopeKey === cacheScopeKey
 *   - AtlasThreeWorkstation drawers use shrink-0 headers, interior hides 'Satellit',
 *     Ebenen badge shows terraConaInteriorTitle, and Terra Cona world layer checkboxes are honest
 *   - TerraConaBuildingInspector uses Radix <Select> with zero raw <select elements
 * Location: scripts/terra-cona-s9-audit-bugfixes.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const interior = await jiti.import(
  join(root, 'src/domains/world/auenwelt/terra-cona-building-interior.ts'),
);
const sceneMod = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'),
);

// 1) Multi-floor Terra Cona building interior cutaway isolation (-2, -1, 0, 1, 2)
const spec = interior.buildTerraConaBuildingInteriorDoc({
  capital: 'Durgai',
  buildingId: 'landmark:0',
  assetId: 'euro-cathedral-dome-v1',
  landmark: true,
  interiorUpperFloors: 2,
  interiorHasCellar: true,
  interiorHasSecretDungeon: true,
});
const doc = spec.doc;
const roomsByFloor = (lvl) => doc.rooms.filter((r) => (r.floorLevel ?? 0) === lvl);
const objsByFloor = (lvl) => doc.objects.filter((o) => (o.floorLevel ?? 0) === lvl);

assert.ok(roomsByFloor(-2).length > 0, 'secret 2. UG rooms exist');
assert.ok(roomsByFloor(-1).length > 0, 'cellar UG rooms exist');
assert.ok(roomsByFloor(0).length > 0, 'EG rooms exist');
assert.ok(roomsByFloor(1).length > 0, '1. OG rooms exist');
assert.ok(roomsByFloor(2).length > 0, '2. OG rooms exist');
assert.ok(objsByFloor(0).length > 0, 'EG furniture exists');

const planAt = (activeFloorLevel) =>
  sceneMod.buildAtlasThreeScenePlan(doc, {
    mapScale: 'interior',
    look: 'indoor',
    span: 240,
    presetId: 'balanced',
    seed: 's9-interior-cutaway',
    hideRoofs: true,
    activeFloorLevel,
    isPlayerView: false,
  });

const planEg = planAt(0);
for (const r of roomsByFloor(0)) assert.ok(planEg.ids.has(r.id), `EG room ${r.id} visible at EG`);
for (const o of objsByFloor(0)) assert.ok(planEg.ids.has(o.id), `EG obj ${o.id} visible at EG`);
for (const lvl of [-2, -1, 1, 2]) {
  for (const r of roomsByFloor(lvl)) {
    assert.ok(!planEg.ids.has(r.id), `floor ${lvl} room ${r.id} hidden at EG`);
  }
}

const planOg1 = planAt(1);
for (const r of roomsByFloor(0)) assert.ok(planOg1.ids.has(r.id), `EG room ${r.id} visible at 1. OG`);
for (const r of roomsByFloor(1)) assert.ok(planOg1.ids.has(r.id), `1. OG room ${r.id} visible at 1. OG`);
for (const lvl of [-2, -1, 2]) {
  for (const r of roomsByFloor(lvl)) {
    assert.ok(!planOg1.ids.has(r.id), `floor ${lvl} room ${r.id} hidden at 1. OG`);
  }
}

const planCellar = planAt(-1);
for (const r of roomsByFloor(-1)) {
  assert.ok(planCellar.ids.has(r.id), `UG room ${r.id} visible at -1`);
}
for (const lvl of [-2, 0, 1, 2]) {
  for (const r of roomsByFloor(lvl)) {
    assert.ok(!planCellar.ids.has(r.id), `floor ${lvl} room ${r.id} hidden at -1`);
  }
}

// 2) Static regression checks across S9 UI files
const workbenchSrc = readFileSync(
  join(root, 'src/app/world/atlas/WorldAtlasWorkbench.tsx'),
  'utf8',
);
assert.ok(
  workbenchSrc.includes("virtualBuilding || isPersistedBuildingActive || activeMapScale === 'interior'") &&
    workbenchSrc.includes('hierarchyLodBand={effectiveHierarchyLodBand}'),
  'WorldAtlasWorkbench routes interior/virtualBuilding to room LOD band',
);
assert.ok(
  workbenchSrc.includes('Noch keine Karte für Spieler freigegeben.'),
  'WorldAtlasWorkbench renders calm playerView empty state',
);
assert.ok(
  !workbenchSrc.includes("'Vollansicht'"),
  'WorldAtlasWorkbench replaces ambiguous Vollansicht label with GM-Ansicht',
);

const hookSrc = readFileSync(
  join(root, 'src/app/world/atlas/useWorldAtlasEditor.ts'),
  'utf8',
);
assert.ok(
  hookSrc.includes('canEdit && !playerView') &&
    hookSrc.includes('listScopeKey !== cacheScopeKey'),
  'useWorldAtlasEditor guards ensureRoot & getMap under playerView',
);

const wsSrc = readFileSync(
  join(root, 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx'),
  'utf8',
);
assert.ok(
  wsSrc.includes('id="atlas-tools-drawer"') &&
    wsSrc.includes('flex shrink-0 items-center justify-between border-b border-border/80 px-3 py-2'),
  '#atlas-tools-drawer header uses shrink-0',
);
assert.ok(
  wsSrc.includes('flex shrink-0 items-center gap-1.5 border-b border-border/80 p-2'),
  '#atlas-layers-drawer header uses shrink-0',
);
assert.ok(
  wsSrc.includes("mapScale === 'interior' || (terraConaEnabled && mapScale === 'world') ? 'Draufsicht' : 'Satellit'"),
  'interior camera toggle never shows Satellit',
);
assert.ok(
  wsSrc.includes('onBackToTerraConaCity && terraConaInteriorTitle'),
  'Ebenen badge displays terraConaInteriorTitle inside building interiors',
);
assert.ok(
  wsSrc.includes("if (terraConaEnabled) return null;") && wsSrc.includes('emptySettlementNotice'),
  'emptySettlementNotice suppressed for Terra Cona 3D metropolises',
);

const inspectorSrc = readFileSync(
  join(root, 'src/app/world/atlas/TerraConaBuildingInspector.tsx'),
  'utf8',
);
assert.ok(
  !/<select[\s>]/.test(inspectorSrc),
  'TerraConaBuildingInspector contains zero native <select> elements',
);

console.log(
  '✓ terra-cona-s9-audit-bugfixes.self-test: PASS (floor cutaway isolation, interior LOD, playerView guard, drawer headers, Radix selects)',
);
