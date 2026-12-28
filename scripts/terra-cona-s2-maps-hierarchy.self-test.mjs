#!/usr/bin/env node
/**
 * terra-cona-s2-maps-hierarchy.self-test.mjs — Pure domain verification for Slice 2:
 *  - PM metadata counts (6 Inseln, 3 Halbinseln, 14 Festland, Osmokan=groß, 15 geo features)
 *  - Political map RGBA rasterizer determinism, speed (<450ms), all 23 realm fills, borders, lakes/rivers
 *  - Zoom-tier label visibility (all 23 realms at world zoom, all 23 capitals + 15 geo at region zoom)
 *  - Expandable hierarchy tree structure + strict `isPlayerView` secret redaction (incl. POIs & gmNote)
 */
import assert from 'node:assert/strict';
import process from 'node:process';
import esbuild from 'esbuild';

const root = process.cwd();

const built = await esbuild.build({
  stdin: {
    contents: `
      import {
        TERRA_CONA_GEOGRAPHY,
        TERRA_CONA_POLITICAL_MAP_SIZE,
        TERRA_CONA_REALMS,
        buildTerraConaHierarchyTree,
        buildTerraConaPoliticalMapBuffer,
        computeTerraConaZoomTier,
        filterVisibleTerraConaMapLabels,
        getTerraConaRealmPastelColor,
        listTerraConaCanonicalMapLabels,
        listTerraConaWorldSites,
        resolveTerraConaLabelVisibility,
        terraConaRealmByName,
      } from './src/domains/world/terra-cona/index.ts';

      export {
        TERRA_CONA_GEOGRAPHY,
        TERRA_CONA_POLITICAL_MAP_SIZE,
        TERRA_CONA_REALMS,
        buildTerraConaHierarchyTree,
        buildTerraConaPoliticalMapBuffer,
        computeTerraConaZoomTier,
        filterVisibleTerraConaMapLabels,
        getTerraConaRealmPastelColor,
        listTerraConaCanonicalMapLabels,
        listTerraConaWorldSites,
        resolveTerraConaLabelVisibility,
        terraConaRealmByName,
      };
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});

const modUrl = 'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64');
const mod = await import(modUrl);

// 1. PM metadata & geography counts
assert.equal(mod.TERRA_CONA_REALMS.length, 23, 'expected 23 canonical realms');
assert.equal(mod.TERRA_CONA_GEOGRAPHY.length, 15, 'expected 15 final geography features');

const islands = mod.TERRA_CONA_REALMS.filter((r) => r.geoType === 'insel').map((r) => r.name).sort();
assert.deepEqual(
  islands,
  ['Kostalan', 'Leowin', 'Marosan', 'Nimfalas', 'Shadia', 'Terra Lutei'],
  'expected exact 6 islands per PM spec',
);

const peninsulas = mod.TERRA_CONA_REALMS.filter((r) => r.geoType.startsWith('halbinsel'))
  .map((r) => r.name)
  .sort();
assert.deepEqual(peninsulas, ['Elvion', 'Rossa', 'Servania'], 'expected exact 3 peninsulas per PM spec');

const mainlandCount = mod.TERRA_CONA_REALMS.filter((r) => r.geoType === 'festland').length;
assert.equal(mainlandCount, 14, 'expected exact 14 mainland realms per PM spec');

const osmokan = mod.terraConaRealmByName('Osmokan');
assert.equal(osmokan?.size, 'groß', 'Osmokan must be groß per PM spec');
assert.ok((osmokan?.cityRadiusWu ?? 0) >= 38, 'Osmokan cityRadiusWu should reflect groß');

const beonis = mod.terraConaRealmByName('Beonis');
assert.ok(beonis?.styleNote.toLowerCase().includes('hafenstadt'), 'Portabell must note große Hafenstadt');

const valyr = mod.terraConaRealmByName('Valyr');
assert.ok(valyr?.refCity.includes('Berlin'), 'Valyr/Dornell must reference Berlin + Amsterdam');

// 2. Political map buffer determinism, perf, distinct realm colors
const t0 = performance.now();
const bufA = mod.buildTerraConaPoliticalMapBuffer(512);
const ms = performance.now() - t0;
const bufB = mod.buildTerraConaPoliticalMapBuffer(512);
assert.equal(bufA.width, 512);
assert.equal(bufA.height, 512);
assert.equal(bufA.data.length, 512 * 512 * 4);
assert.deepEqual(bufA.data, bufB.data, 'cached buffer must match byte-for-byte');
assert.notEqual(bufA.data, bufB.data, 'cached buffer must return a defensive copy');
assert.ok(ms < 450, `political map build too slow: ${ms.toFixed(1)}ms`);

// NaN size guard
const bufNan = mod.buildTerraConaPoliticalMapBuffer(Number.NaN);
assert.equal(bufNan.width, mod.TERRA_CONA_POLITICAL_MAP_SIZE);
assert.equal(bufNan.height, mod.TERRA_CONA_POLITICAL_MAP_SIZE);
assert.equal(bufNan.data.length, mod.TERRA_CONA_POLITICAL_MAP_SIZE * mod.TERRA_CONA_POLITICAL_MAP_SIZE * 4);

// Verify every realm pastel color is valid RGB and at least 20 distinct colors exist
const colorKeys = new Set();
for (const r of mod.TERRA_CONA_REALMS) {
  const rgb = mod.getTerraConaRealmPastelColor(r.id);
  assert.equal(rgb.length, 3);
  for (const ch of rgb) {
    assert.ok(Number.isInteger(ch) && ch >= 0 && ch <= 255);
  }
  colorKeys.add(rgb.join(','));
}
assert.ok(colorKeys.size >= 20, `expected >= 20 distinct realm colors, got ${colorKeys.size}`);

// Verify non-ocean / non-flat buffer
let opaque = 0;
const sampled = new Set();
for (let i = 0; i < bufA.data.length; i += 64 * 4) {
  assert.equal(bufA.data[i + 3], 255);
  opaque += 1;
  sampled.add(`${bufA.data[i]},${bufA.data[i + 1]},${bufA.data[i + 2]}`);
}
assert.ok(opaque > 100 && sampled.size >= 8, `expected rich political palette, got ${sampled.size} sampled colors`);

// 3. Deterministic zoom-tier labels (ALL 23 realms at world zoom, ALL 23 capitals + 15 geo at region zoom)
assert.equal(mod.computeTerraConaZoomTier(1200), 'world');
assert.equal(mod.computeTerraConaZoomTier(400), 'region');
assert.equal(mod.computeTerraConaZoomTier(80), 'city');

const allLabels = mod.listTerraConaCanonicalMapLabels();
const worldStates = allLabels.filter(
  (l) => l.kind === 'state' && mod.resolveTerraConaLabelVisibility(l.kind, 1200).visible,
);
assert.equal(worldStates.length, 23, 'ALL 23 countries must be visible simultaneously at world zoom');
assert.ok(worldStates.some((l) => l.text === 'Kostalan'), 'Kostalan must NOT vanish at world zoom');

const regionCapitals = allLabels.filter(
  (l) => l.kind === 'capital' && mod.resolveTerraConaLabelVisibility(l.kind, 360).visible,
);
const regionGeo = allLabels.filter(
  (l) => l.kind === 'geography' && mod.resolveTerraConaLabelVisibility(l.kind, 360).visible,
);
assert.equal(regionCapitals.length, 23, 'ALL 23 capitals must be visible at region zoom');
assert.equal(regionGeo.length, 15, 'ALL 15 geography labels must be visible at region zoom');

const citySites = allLabels.filter(
  (l) => l.kind === 'site' && mod.resolveTerraConaLabelVisibility(l.kind, 80).visible,
);
assert.ok(citySites.length >= 40, `expected >= 40 site labels at city zoom, got ${citySites.length}`);

// 4. Hierarchy tree + strict player-view secret redaction (incl. Dungeon POIs, partial overrides & gmNote)
const valyrPoi = mod.listTerraConaWorldSites().find((s) => s.realm === 'Valyr' && s.kind === 'dungeon_poi');
assert.ok(valyrPoi, 'expected at least one dungeon_poi in Valyr');

const edits = {
  overrides: {
    'Dornell:0': {
      id: 'Dornell:0',
      customName: 'Geheime Gruft',
      gmNote: 'ULTRA_SECRET_GM_NOTE_XYZ',
      interiorSecretForPlayers: true,
    },
    'Dornell:1': {
      id: 'Dornell:1',
      interiorUpperFloors: 2,
    },
    [valyrPoi.id]: {
      id: valyrPoi.id,
      gmNote: 'SECRET_POI_NOTE_XYZ',
      interiorSecretForPlayers: true,
    },
  },
  customBuildings: [
    {
      id: 'custom-secret-tower',
      assetId: 'euro-cathedral-gothic-v1',
      x: 424,
      z: 155,
      rotationRad: 0,
      scale: 1,
      capital: 'Dornell',
      realm: 'Valyr',
      landmark: true,
      customName: 'Geheimturm',
      gmNote: 'TOWER_SECRET_NOTE_XYZ',
      interiorSecretForPlayers: true,
    },
    {
      id: 'custom-public-tavern',
      assetId: 'euro-canal-brick-v1',
      x: 422,
      z: 154,
      rotationRad: 0,
      scale: 1,
      capital: 'Dornell',
      realm: 'Valyr',
      landmark: false,
      customName: 'Zur Goldenen Brücke',
    },
  ],
};

const gmTree = mod.buildTerraConaHierarchyTree({ buildingEdits: edits, isPlayerView: false });
const playerTree = mod.buildTerraConaHierarchyTree({ buildingEdits: edits, isPlayerView: true });
const defaultTree = mod.buildTerraConaHierarchyTree({ buildingEdits: edits });
assert.equal(gmTree.realms.length, 23);
assert.equal(gmTree.geography.length, 15);
const gmValyr = gmTree.realms.find((r) => r.name === 'Valyr');
const plValyr = playerTree.realms.find((r) => r.name === 'Valyr');
const defValyr = defaultTree.realms.find((r) => r.name === 'Valyr');
assert.ok(gmValyr && plValyr && defValyr);
assert.ok(gmValyr.capital.buildings.some((b) => b.id === 'Dornell:0' && b.hasSecretInterior === true));
assert.ok(gmValyr.capital.buildings.some((b) => b.id === 'custom-secret-tower' && b.hasSecretInterior === true));
// Partial override on Dornell:1 must preserve canonical assetId & prettified label
const dornell1 = gmValyr.capital.buildings.find((b) => b.id === 'Dornell:1');
assert.equal(dornell1?.assetId, 'euro-rathaus-bavaria-v1');
assert.notEqual(dornell1?.label, 'Dornell:1');
assert.equal(dornell1?.upperFloors, 2);
// Player view redacts secret overrides, custom buildings, dungeon POIs, and all gmNote strings
assert.ok(!plValyr.capital.buildings.some((b) => b.id === 'Dornell:0'), 'secret override must be redacted from players');
assert.ok(!plValyr.capital.buildings.some((b) => b.id === 'custom-secret-tower'), 'secret custom building must be redacted from players');
assert.ok(!plValyr.dungeonPois.some((p) => p.id === valyrPoi.id), 'secret dungeon POI must be redacted from players');
assert.ok(!defValyr.capital.buildings.some((b) => b.id === 'Dornell:0'), 'default view must fail closed as player view');
assert.ok(plValyr.capital.buildings.some((b) => b.id === 'custom-public-tavern'), 'public custom building stays visible to players');
const plJson = JSON.stringify(playerTree);
assert.ok(!plJson.includes('ULTRA_SECRET_GM_NOTE_XYZ'));
assert.ok(!plJson.includes('TOWER_SECRET_NOTE_XYZ'));
assert.ok(!plJson.includes('SECRET_POI_NOTE_XYZ'));
assert.ok(!plJson.includes('Geheimturm'));
// Map labels must also hide secret dungeon POI for players
const filteredPlLabels = mod.filterVisibleTerraConaMapLabels(allLabels, edits, true);
assert.ok(!filteredPlLabels.some((l) => l.id === `tc-site-${valyrPoi.id}`), 'secret POI label must be hidden from players');

console.log(
  JSON.stringify({
    ok: true,
    realms: 23,
    islands: islands.length,
    peninsulas: peninsulas.length,
    mainland: mainlandCount,
    geography: 15,
    politicalBuildMs: Math.round(ms * 10) / 10,
    distinctRealmColors: colorKeys.size,
    worldVisibleCountries: worldStates.length,
    regionVisibleCapitals: regionCapitals.length,
    regionVisibleGeo: regionGeo.length,
    citySites: citySites.length,
    gmValyrBuildings: gmValyr.capital.buildings.length,
    playerValyrBuildings: plValyr.capital.buildings.length,
  }),
);
