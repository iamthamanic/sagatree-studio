#!/usr/bin/env node
/**
 * atlas-regional-architecture-kit.self-test.mjs — Fail-closed anti-Python-box & Meshy-purity guard:
 *  - Procedural Blender-Python regional-kit artifacts (`rk-*`) must NOT exist.
 *  - `AGENTS.md` contains the binding ban on procedural Blender-Python 3D geometry (`bmesh`).
 *  - `TERRA_CONA_ASSET_CATALOG` contains strictly the 54 real textured Meshy GLBs (zero `rk-*`).
 *  - All 65 `PROTO_GLB_CANDIDATES` entries resolve to real textured Meshy GLBs (zero `rk-*`).
 *  - All 23 capitals (full lots & landmarks) pass allowlist compliance, 0 infra lot floods,
 *    <= 5% landmark lot share (non-Orkland), and zero `rk-*` assets.
 *  - Uniform residential storey scaling verified on `16-dornell` (`max/min <= 1.40` non-overridden).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

// 1) Deleted untextured Python-box artifacts must never return
for (const forbidden of [
  'public/assets/atlas/regional-kit',
  'scripts/blender/build-regional-city-houses.py',
  'src/domains/world/terra-cona/terra-cona-regional-kit-catalog.ts',
]) {
  assert.equal(fs.existsSync(path.join(root, forbidden)), false, `forbidden procedural box artifact exists: ${forbidden}`);
}

// 2) AGENTS.md must enforce the permanent ban on procedural Blender-Python 3D geometry
const agentsMd = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
assert.ok(/No procedural Python 3D art/i.test(agentsMd) && /bmesh/i.test(agentsMd), 'AGENTS.md missing procedural Python 3D art ban');

// 3) Licensing rules must not keep deleted regional-kit rule
const rules = JSON.parse(fs.readFileSync(path.join(root, 'docs/licensing/asset-classification-rules.json'), 'utf8'));
assert.ok(!rules.rules.some((r) => r.id === 'atlas-regional-architecture-kit-cc0'), 'stale regional-kit licensing rule remains');

// 4) Zero `rk-*` targets in PROTO_GLB_CANDIDATES
const mapperSrc = fs.readFileSync(path.join(root, 'src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts'), 'utf8');
const protoStart = mapperSrc.indexOf('const PROTO_GLB_CANDIDATES');
const protoEnd = mapperSrc.indexOf('const allowedCache', protoStart);
assert.ok(protoStart >= 0 && protoEnd > protoStart, 'PROTO_GLB_CANDIDATES block bounds not found');
const protoBlock = mapperSrc.slice(protoStart, protoEnd);
const protoKeys = [...protoBlock.matchAll(/^\s*'([a-z0-9-]+)':\s*\[/gm)].map((m) => m[1]);
assert.equal(protoKeys.length, 65, `expected 65 PROTO_GLB_CANDIDATES keys, got ${protoKeys.length}`);
const protoTargets = [...protoBlock.matchAll(/:\s*\[([^\]]*)\]/g)].flatMap((m) =>
  [...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((inner) => inner[1]),
);
assert.ok(!protoTargets.some((id) => id.startsWith('rk-')), 'PROTO_GLB_CANDIDATES must not reference rk-* Python boxes');

const cacheDir = path.join(root, 'node_modules/.cache/atlas-meshy-purity-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export {
        LEGACY_REGIONAL_KIT_ASSET_REMAP,
        parseTerraConaBuildingOverride,
        parseTerraConaCustomBuilding,
        remapLegacyTerraConaAssetId,
      } from './src/domains/world/atlas/index.ts';
      export { decodeCityBlueprintCompact } from './src/domains/world/city-blueprint/index.ts';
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
  const mod = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
  assert.equal(mod.TERRA_CONA_ASSET_CATALOG.length, 54, 'expected exactly 54 real textured Meshy assets');
  assert.ok(!mod.TERRA_CONA_ASSET_CATALOG.some((a) => a.id.startsWith('rk-')), 'catalog must contain ZERO rk-* assets');
  for (const target of new Set(protoTargets)) {
    assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(target), `PROTO_GLB_CANDIDATES target missing from catalog: ${target}`);
  }
  for (const realm of mod.TERRA_CONA_REALMS) {
    assert.ok(!realm.fabricIds.some((id) => id.startsWith('rk-')), `${realm.capital} fabricIds contains rk-*`);
    assert.ok(!realm.landmarkIds.some((id) => id.startsWith('rk-')), `${realm.capital} landmarkIds contains rk-*`);
  }

  // 5) Full 23-capital lot & landmark audit
  const capitals = mod.listTerraConaBlueprintPlaces().filter((p) => p.tier === 'capital');
  assert.equal(capitals.length, 23, 'expected 23 capitals');
  let maxTopShare = 0;
  let maxTopCap = '';
  for (const place of capitals) {
    const realm = mod.TERRA_CONA_REALMS.find((r) => r.id === place.realmId);
    const allowed = mod.getRealmAllowedMeshyAssetIds(realm);
    const bp = mod.decodeCityBlueprintCompact(
      JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints', place.blueprintFile), 'utf8')),
    );
    const hist = new Map();
    let landmarkLotCount = 0;
    for (let i = 0; i < bp.lots.length; i += 1) {
      const aid = mod.resolveBlueprintLotAssetId(realm, bp.lots[i], i);
      assert.ok(!aid.startsWith('rk-'), `${place.slug} lot ${i} resolved Python box ${aid}`);
      assert.ok(allowed.has(aid), `${place.slug} lot ${i} resolved disallowed asset ${aid}`);
      const def = mod.TERRA_CONA_ASSET_BY_ID.get(aid);
      assert.ok(def, `${place.slug} lot ${i} missing catalog entry ${aid}`);
      assert.notEqual(def.role, 'infra', `${place.slug} lot ${i} resolved infra asset ${aid}`);
      if (def.role === 'landmark') landmarkLotCount += 1;
      hist.set(aid, (hist.get(aid) ?? 0) + 1);
    }
    const realmHasNonInfraLandmarks = realm.landmarkIds.some(
      (id) => mod.TERRA_CONA_ASSET_BY_ID.get(id)?.role !== 'infra',
    );
    for (let i = 0; i < bp.landmarks.length; i += 1) {
      const lm = bp.landmarks[i];
      const aid = mod.resolveBlueprintLandmarkAssetId(realm, lm, i);
      assert.ok(!aid.startsWith('rk-'), `${place.slug} landmark ${i} resolved Python box ${aid}`);
      assert.ok(allowed.has(aid), `${place.slug} landmark ${i} resolved disallowed asset ${aid}`);
      const lmRole = mod.TERRA_CONA_ASSET_BY_ID.get(aid)?.role;
      const lmLower = (lm.name ?? '').toLowerCase();
      const isHarborOrBridge =
        lm.role === 'harbor' ||
        lmLower.includes('brück') ||
        lmLower.includes('steg') ||
        lmLower.includes('pier') ||
        lmLower.includes('hafen') ||
        lmLower.includes('werft') ||
        lmLower.includes('kran') ||
        lmLower.includes('kai') ||
        lmLower.includes('damm') ||
        lmLower.includes('aquädukt');
      if (realmHasNonInfraLandmarks && !isHarborOrBridge) {
        assert.notEqual(
          lmRole,
          'infra',
          `${place.slug} non-harbor/bridge landmark "${lm.name}" resolved infra asset ${aid}`,
        );
      }
    }
    if (place.capitalName !== 'Biton Axa') {
      const lmShare = bp.lots.length > 0 ? landmarkLotCount / bp.lots.length : 0;
      assert.ok(lmShare <= 0.05, `${place.slug} landmark lot flooding: ${(lmShare * 100).toFixed(1)}%`);
    }
    const topCount = Math.max(0, ...hist.values());
    const topShare = bp.lots.length > 0 ? (topCount / bp.lots.length) * 100 : 0;
    if (topShare > maxTopShare) {
      maxTopShare = topShare;
      maxTopCap = place.slug;
    }
    assert.ok(topShare <= 55, `${place.slug} top asset share ${topShare.toFixed(1)}% exceeded 55%`);
  }

  // 6) Uniform residential storey scaling in Dornell (no half-size mini brick houses vs double-size houses)
  const dornell = mod.terraConaBlueprintPlaceBySlug('16-dornell');
  const dornellBp = mod.decodeCityBlueprintCompact(
    JSON.parse(fs.readFileSync(path.join(root, 'public/assets/city-blueprints', dornell.blueprintFile), 'utf8')),
  );
  const dornellPlan = mod.planCityBlueprintMeshyAssets({
    bp: dornellBp,
    place: dornell,
    anchorX: dornell.x,
    anchorZ: dornell.z,
    worldDiameter: Math.max(58, dornell.worldRadiusWu * 2.15),
    presetId: 'high',
    isPlayerView: false,
  });
  const lotScales = dornellPlan.mountedLots.filter((e) => !e.item.hasOverride).map((e) => e.targetScale);
  assert.ok(lotScales.length > 0, 'Dornell plan must mount at least one non-overridden lot');
  const minS = Math.min(...lotScales);
  const maxS = Math.max(...lotScales);
  const ratio = maxS / minS;
  assert.ok(ratio <= 1.40, `Dornell residential scale ratio ${ratio.toFixed(2)} exceeded 1.40 (min=${minS.toFixed(2)}, max=${maxS.toFixed(2)})`);

  // 7) Edge-case guards: worldDiameter=NaN, ov.scale=0, floors=0 vs floors=1
  const edgeBp = {
    ...dornellBp,
    lots: [
      { ...dornellBp.lots[0], id: 'edge-f0', floors: 0 },
      { ...dornellBp.lots[0], id: 'edge-f1', x: dornellBp.lots[0].x + 120, floors: 1 },
    ],
  };
  const edgeOverrides = {
    [mod.makeCityBlueprintBuildingId(dornell.slug, 'edge-f0')]: { scale: 0 },
  };
  const edgePlan = mod.planCityBlueprintMeshyAssets({
    bp: edgeBp,
    place: dornell,
    anchorX: dornell.x,
    anchorZ: dornell.z,
    worldDiameter: Number.NaN,
    presetId: 'high',
    isPlayerView: false,
    overrides: edgeOverrides,
    sampleY: () => 5.0,
  });
  assert.ok(edgePlan.mountedLots.length > 0, 'edge plan must mount lots');
  for (const e of edgePlan.mountedLots) {
    assert.ok(Number.isFinite(e.targetScale) && e.targetScale > 0, `edge targetScale invalid: ${e.targetScale}`);
  }
  const f0 = edgePlan.mountedLots.find((e) => e.item.id.endsWith('edge-f0'));
  const f1 = edgePlan.mountedLots.find((e) => e.item.id.endsWith('edge-f1'));
  assert.ok(f0 && f1, 'both edge-f0 and edge-f1 must be mounted in edge plan');
  assert.equal(f0.item.hasOverride, true, 'edge-f0 override must be applied');
  assert.equal(f0.item.scale, 1, 'ov.scale=0 must fall back to scale=1');
  assert.ok(f0.targetScale <= f1.targetScale + 1e-9, `floors=0 (${f0.targetScale}) must not exceed floors=1 (${f1.targetScale})`);

  // 8) Legacy persisted `rk-*` IDs migrate transparently to real textured Meshy catalog assets
  const legacyKeys = Object.keys(mod.LEGACY_REGIONAL_KIT_ASSET_REMAP);
  assert.equal(legacyKeys.length, 20, `expected 20 legacy rk-* remaps, got ${legacyKeys.length}`);
  for (const oldId of legacyKeys) {
    const mapped = mod.remapLegacyTerraConaAssetId(oldId);
    assert.ok(!mapped.startsWith('rk-'), `legacy remap ${oldId} must not map to rk-*`);
    assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(mapped), `legacy remap ${oldId} -> ${mapped} missing from catalog`);
    const ov = mod.parseTerraConaBuildingOverride('Dornell:0', {
      id: 'Dornell:0',
      assetId: oldId,
      customName: 'Altes Haus',
      gmNote: 'Geheimnotiz',
      interiorHasCellar: true,
    });
    assert.equal(ov?.assetId, mapped, `override remap failed for ${oldId}`);
    assert.equal(ov?.customName, 'Altes Haus');
    assert.equal(ov?.gmNote, 'Geheimnotiz');
    assert.equal(ov?.interiorHasCellar, true);
    const cb = mod.parseTerraConaCustomBuilding({
      id: 'cust:legacy-1',
      assetId: oldId,
      x: 654,
      z: 354,
      customName: 'Altstadt-Giebel',
      gmNote: 'Keller-Hinweis',
      interiorUpperFloors: 2,
    });
    assert.equal(cb?.assetId, mapped, `custom building remap failed for ${oldId}`);
    assert.equal(cb?.customName, 'Altstadt-Giebel');
    assert.equal(cb?.gmNote, 'Keller-Hinweis');
    assert.equal(cb?.interiorUpperFloors, 2);
  }

  console.log(
    `PASS atlas-meshy-purity (0 rk-* boxes, AGENTS.md ban OK, 54 Meshy GLBs, 65 proto keys, 23/23 capitals full-lot verified, maxTopShare=${maxTopShare.toFixed(1)}% @ ${maxTopCap}, dornellScaleRatio=${ratio.toFixed(2)} [${minS.toFixed(2)}..${maxS.toFixed(2)}])`,
  );
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
