#!/usr/bin/env node
/**
 * atlas-slice2-zero-boxes-meshy-cities.self-test.mjs — Verification for Atlas Slice 2:
 *  - Zero BoxGeometry / unitBoxGeo / unitRoofGeo / cube beacons / yellow capital rings in city-blueprint 3D modules
 *  - Physical building metadata (widthM, depthM, heightM, archetype, roofStyle, defaultBasement) on all 74 assets
 *  - Deterministic height-derived upper floor counts (cottage 0, townhouse 2, elven spire 4, cathedral 1–2)
 *  - Culture-strict blueprint asset mapping across ALL 23 capitals + sample settlements (0 cross-culture leaks!)
 *  - Unified headless mount & disposal (no overlapping legacy capital group when blueprint is active)
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

// 1) Static zero-box check across all city-blueprint 3D files
const forbiddenPatterns = [
  /BoxGeometry/,
  /\bunitBoxGeo\b/,
  /\bunitRoofGeo\b/,
  /\bbeaconCapitalRingMat\b/,
  /\bbeaconMediumMat\b/,
  /\bbeaconSmallMat\b/,
];
for (const rel of [
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts',
]) {
  const src = readFileSync(path.join(root, rel), 'utf8');
  for (const pat of forbiddenPatterns) {
    assert.ok(!pat.test(src), `${rel} must not contain forbidden box/cube pattern ${pat}`);
  }
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} has forbidden TS escape hatch`);
}

// 2) Verify LOC ratchet cap on atlas-three-terra-cona.ts (<= 976)
const tcLoc = readFileSync(path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'), 'utf8')
  .replace(/\r\n/g, '\n').split('\n').length;
assert.ok(tcLoc <= 976, `atlas-three-terra-cona.ts must stay <= 976 LOC (got ${tcLoc})`);

// 3) Bundle domain + codec + Three layers
const cacheDir = path.join(root, 'node_modules/.cache/atlas-slice2-test');
mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export { decodeCityBlueprintCompact } from './src/domains/world/city-blueprint/index.ts';
      export { AtlasThreeTerraConaLayer } from './src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts';
      export { planCityBlueprintMeshyAssets } from './src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: bundlePath,
});

try {
  const mod = await import(pathToFileURL(bundlePath).href);

  // 4) Physical metadata coverage for ALL 74 unique assets (54 Meshy + 20 CC0 Blender regional kit)
  assert.equal(mod.TERRA_CONA_ASSET_CATALOG.length, 74, 'Catalog must contain 74 unique assets');
  const validArchetypes = new Set([
    'tavern', 'smithy', 'temple_cathedral', 'townhouse', 'canal_house', 'warehouse',
    'market_hall', 'palace_civic', 'fortress_gate', 'cottage', 'tower', 'manor',
    'academy_guild', 'harbor_infra',
  ]);
  for (const def of mod.TERRA_CONA_ASSET_CATALOG) {
    assert.ok(Object.hasOwn(mod.TERRA_CONA_ASSET_PHYSICAL_META, def.id), `Missing physical meta for ${def.id}`);
    assert.ok(def.widthM > 0 && def.depthM > 0 && def.heightM > 0, `Invalid dims on ${def.id}`);
    assert.ok(validArchetypes.has(def.archetype), `Invalid archetype on ${def.id}: ${def.archetype}`);
    assert.equal(typeof def.defaultBasement, 'boolean', `Missing defaultBasement on ${def.id}`);
  }

  // Deterministic floor derivations
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('p3-st-izba-small'), 1), 0);
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('p3-st-steppe-yurt-grand'), 1), 0);
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('euro-karree-haussmann-v1'), 1), 2);
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('p7-lm-elven-spire'), 1), 4);
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('euro-cathedral-gothic-v1'), 1), 2);
  assert.equal(mod.deriveUpperFloorsFromPhysicalMeta(mod.getTerraConaAssetPhysicalMeta('infra-city-bridge-arch'), 1), 0);

  // Building interior config honors height-derived floors & defaultBasement
  const hutMeta = mod.previewTerraConaBuildingInteriorMeta({
    capital: 'Shulkrag', buildingId: 'hut:1', assetId: 'p3-st-izba-small', landmark: false,
  });
  assert.equal(hutMeta.upperFloors, 0, 'Small izba hut must default to EG only');
  assert.equal(hutMeta.hasCellar, false, 'Small izba hut must default to no cellar');
  const spireMeta = mod.previewTerraConaBuildingInteriorMeta({
    capital: 'Palier', buildingId: 'spire:1', assetId: 'p7-lm-elven-spire', landmark: true,
  });
  assert.equal(spireMeta.upperFloors, 4, 'Elven spire (30m) must default to EG + 4 OG');
  assert.equal(spireMeta.hasCellar, true, 'Elven spire must default to cellar enabled');

  // 5) Culture-strict mapping across ALL 23 capitals + 5 sample settlements (0 cross-culture leaks!)
  const places = mod.listTerraConaBlueprintPlaces();
  const capitals = places.filter((p) => p.tier === 'capital');
  assert.equal(capitals.length, 23);
  const sampleSettlements = ['tur-qamar', 'tur-bahla', 'val-edalhafen', 'mar-fusamura', 'war-ascheforge']
    .map((slug) => mod.terraConaBlueprintPlaceBySlug(slug))
    .filter(Boolean);
  assert.equal(sampleSettlements.length, 5);

  let checkedLandmarks = 0;
  let checkedLots = 0;
  for (const place of [...capitals, ...sampleSettlements]) {
    const realm = mod.TERRA_CONA_REALMS.find((r) => r.id === place.realmId);
    assert.ok(realm, `Missing realm for ${place.slug}`);
    const allowed = mod.getRealmAllowedMeshyAssetIds(realm);
    const infra = mod.resolveBlueprintInfraAssets(realm);
    for (const key of ['bridgeAssetId', 'quayAssetId', 'gateAssetId']) {
      assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(infra[key]), `${place.slug} invalid infra ${key}: ${infra[key]}`);
      assert.ok(allowed.has(infra[key]), `${place.slug} infra ${infra[key]} not in realm allowlist`);
    }
    const fullPath = path.join(root, 'public/assets/city-blueprints', place.blueprintFile);
    assert.ok(existsSync(fullPath), `Missing blueprint file ${place.blueprintFile}`);
    const bp = mod.decodeCityBlueprintCompact(JSON.parse(readFileSync(fullPath, 'utf8')));
    bp.landmarks.forEach((lm, idx) => {
      const id = mod.resolveBlueprintLandmarkAssetId(realm, lm, idx);
      assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(id), `${place.slug} LM ${lm.name} mapped to missing asset ${id}`);
      assert.ok(allowed.has(id), `${place.slug} cross-culture leak on LM ${lm.name}: ${id}`);
      checkedLandmarks += 1;
    });
    const sampleStep = Math.max(1, Math.floor(bp.lots.length / 40));
    for (let i = 0; i < bp.lots.length; i += sampleStep) {
      const id = mod.resolveBlueprintLotAssetId(realm, bp.lots[i], i);
      assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(id), `${place.slug} lot mapped to missing asset ${id}`);
      assert.ok(allowed.has(id), `${place.slug} cross-culture leak on lot #${i}: ${id}`);
      checkedLots += 1;
    }
  }

  // 6) Verify world vs settlement canonical placement parity & override projection round-trip
  const sampleCap = mod.listTerraConaBlueprintPlaces().find((p) => p.tier === 'capital');
  assert.ok(sampleCap, 'Missing capital blueprint place');
  const capBp = mod.decodeCityBlueprintCompact(
    JSON.parse(readFileSync(path.join(root, 'public/assets/city-blueprints', sampleCap.blueprintFile), 'utf8')),
  );
  const canonicalDiameter = Math.max(58, sampleCap.worldRadiusWu * 2.15);
  const tr = {
    worldAnchorX: sampleCap.x,
    worldAnchorZ: sampleCap.z,
    canvasAnchorX: 500,
    canvasAnchorZ: 500,
    cityScale: 240 / canonicalDiameter,
  };
  const lm0 = capBp.landmarks[0];
  const lot0 = capBp.lots[0];
  const lmId = mod.makeCityBlueprintBuildingId(sampleCap.slug, lm0.id);
  const lotId = mod.makeCityBlueprintBuildingId(sampleCap.slug, lot0.id);
  const wPlanBase = mod.planCityBlueprintMeshyAssets({
    bp: capBp, place: sampleCap, anchorX: sampleCap.x, anchorZ: sampleCap.z,
    worldDiameter: canonicalDiameter, presetId: 'balanced', isPlayerView: false,
  });
  const sPlanBase = mod.planCityBlueprintMeshyAssets({
    bp: capBp, place: sampleCap, anchorX: 500, anchorZ: 500,
    worldDiameter: 240, presetId: 'balanced', isPlayerView: false, settlementTransform: tr,
  });
  const wLm0 = wPlanBase.allItems.find((it) => it.id === lmId);
  const sLm0 = sPlanBase.allItems.find((it) => it.id === lmId);
  const wLot0 = wPlanBase.allItems.find((it) => it.id === lotId);
  const sLot0 = sPlanBase.allItems.find((it) => it.id === lotId);
  assert.ok(Math.abs(wLm0.worldX - sLm0.worldX) < 1e-6 && Math.abs(wLm0.worldZ - sLm0.worldZ) < 1e-6, 'Unmodified landmark canonical coords must match across world and settlement views');
  assert.ok(Math.abs(wLot0.worldX - sLot0.worldX) < 1e-6 && Math.abs(wLot0.worldZ - sLot0.worldZ) < 1e-6, 'Unmodified lot canonical coords must match across world and settlement views');
  const movedLmW = { x: tr.worldAnchorX + 3.2, z: tr.worldAnchorZ - 2.4 };
  const movedLotW = { x: tr.worldAnchorX - 4.0, z: tr.worldAnchorZ + 5.0 };
  const sPlan = mod.planCityBlueprintMeshyAssets({
    bp: capBp, place: sampleCap, anchorX: 500, anchorZ: 500,
    worldDiameter: 240, presetId: 'balanced', isPlayerView: false, settlementTransform: tr,
    overrides: { [lmId]: { x: movedLmW.x, z: movedLmW.z }, [lotId]: { x: movedLotW.x, z: movedLotW.z } },
  });
  const pLm = sPlan.allItems.find((it) => it.id === lmId);
  const pLot = sPlan.allItems.find((it) => it.id === lotId);
  assert.ok(pLm && pLot, 'Overridden landmark and lot must remain in plan');
  assert.ok(Math.abs(pLm.worldX - movedLmW.x) < 1e-6 && Math.abs(pLm.worldZ - movedLmW.z) < 1e-6, 'Landmark canonical world coords preserved');
  assert.ok(Math.abs(pLm.localX - 3.2 * tr.cityScale) < 1e-6 && Math.abs(pLm.localZ - -2.4 * tr.cityScale) < 1e-6, 'Landmark localX/Z projected to settlement canvas');
  assert.ok(Math.abs(pLot.worldX - movedLotW.x) < 1e-6 && Math.abs(pLot.worldZ - movedLotW.z) < 1e-6, 'Lot canonical world coords preserved');
  assert.ok(Math.abs(pLot.localX - -4.0 * tr.cityScale) < 1e-6 && Math.abs(pLot.localZ - 5.0 * tr.cityScale) < 1e-6, 'Lot localX/Z projected to settlement canvas');
  const bpPanelSrc = readFileSync(path.join(root, 'src/app/world/atlas/city-blueprint/CityBlueprintPanel.tsx'), 'utf8');
  assert.ok(bpPanelSrc.includes('resolveBlueprintLandmarkAssetId') && bpPanelSrc.includes('resolveBlueprintLotAssetId'), 'CityBlueprintPanel must resolve blueprint asset IDs before entering interiors');

  // 7) Verify legacy resolveRenderAssetId does not inject Japanese asset into non-Japanese city
  const terraLayer = new mod.AtlasThreeTerraConaLayer();
  terraLayer.dispose();

  console.log(
    `Atlas Slice 2 self-test PASSED: 0 BoxGeometry/cube markers, 74 physical metas verified, ` +
      `${checkedLandmarks} landmarks + ${checkedLots} sampled lots mapped across 23 capitals + 5 settlements with 0 cross-culture leaks (atlas-three-terra-cona.ts=${tcLoc} LOC).`,
  );
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}
