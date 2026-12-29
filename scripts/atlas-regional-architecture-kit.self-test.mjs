#!/usr/bin/env node
/**
 * atlas-regional-architecture-kit.self-test.mjs — Deterministic verification for Slice 2:
 *  - All 20 CC0-1.0 Blender regional kit GLBs (game + lod1) and 192×192 WebP thumbnails exist,
 *    have valid magic bytes (glTF / RIFF+WEBP), and meet compact byte budgets.
 *  - Total catalog contains 74 unique assets (54 Meshy + 20 CC0 Blender).
 *  - All 65 PROTO_GLB_CANDIDATES entries resolve to valid catalog assets.
 *  - All 23 capitals map to their authentic regional modules with 0 cross-culture leaks
 *    (specifically: Biton Axa uses rk-ork-basalt-longhouse and ZERO Slavic izbas/yurts!).
 *  - Licensing rule registered & uncleared=0.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const kitRoot = path.join(root, 'public/assets/atlas/regional-kit');
const manifest = JSON.parse(fs.readFileSync(path.join(kitRoot, 'manifest.json'), 'utf8'));
assert.equal(manifest.license, 'CC0-1.0');
assert.equal(manifest.assets.length, 20, 'expected 20 regional kit modules');

let totalBytes = 0;
for (const entry of manifest.assets) {
  const gamePath = path.join(kitRoot, 'game', `${entry.id}.glb`);
  const lod1Path = path.join(kitRoot, 'lod1', `${entry.id}.glb`);
  const thumbPath = path.join(kitRoot, 'thumbs', `${entry.id}.webp`);
  assert.ok(fs.existsSync(gamePath), `missing game GLB: ${entry.id}`);
  assert.ok(fs.existsSync(lod1Path), `missing lod1 GLB: ${entry.id}`);
  assert.ok(fs.existsSync(thumbPath), `missing thumb WebP: ${entry.id}`);
  assert.ok(
    entry.lod1Tris <= Math.ceil(entry.gameTris * 0.35),
    `LOD1 not sufficiently simplified for ${entry.id}: ${entry.lod1Tris}/${entry.gameTris} tris`,
  );

  const gBuf = fs.readFileSync(gamePath);
  const lBuf = fs.readFileSync(lod1Path);
  const tBuf = fs.readFileSync(thumbPath);
  assert.equal(gBuf.subarray(0, 4).toString('ascii'), 'glTF', `invalid glTF magic: ${entry.id} game`);
  assert.equal(lBuf.subarray(0, 4).toString('ascii'), 'glTF', `invalid glTF magic: ${entry.id} lod1`);
  assert.equal(tBuf.subarray(0, 4).toString('ascii'), 'RIFF', `invalid RIFF magic: ${entry.id} thumb`);
  assert.equal(tBuf.subarray(8, 12).toString('ascii'), 'WEBP', `invalid WEBP magic: ${entry.id} thumb`);
  assert.ok(gBuf.length <= 250 * 1024, `game GLB too large (${gBuf.length} B): ${entry.id}`);
  assert.ok(lBuf.length <= 100 * 1024, `lod1 GLB too large (${lBuf.length} B): ${entry.id}`);
  assert.ok(tBuf.length > 1000, `thumb WebP too small (${tBuf.length} B): ${entry.id}`);
  totalBytes += gBuf.length + lBuf.length + tBuf.length;
}
assert.ok(totalBytes < 4 * 1024 * 1024, `regional kit total must stay < 4 MB (got ${totalBytes} B)`);

// Check PROVENANCE & licensing rule
assert.ok(fs.existsSync(path.join(kitRoot, 'PROVENANCE.md')), 'missing regional-kit PROVENANCE.md');
const rules = JSON.parse(fs.readFileSync(path.join(root, 'docs/licensing/asset-classification-rules.json'), 'utf8'));
const rkRule = rules.rules.find((r) => r.id === 'atlas-regional-architecture-kit-cc0');
assert.ok(rkRule && rkRule.status === 'cleared' && rkRule.license === 'CC0-1.0', 'missing cleared CC0-1.0 rule');

// Bundle domain modules & verify all 65 PROTO_GLB_CANDIDATES + 23 capitals culture isolation
const mapperSrc = fs.readFileSync(path.join(root, 'src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts'), 'utf8');
const protoBlock = mapperSrc.slice(mapperSrc.indexOf('const PROTO_GLB_CANDIDATES'), mapperSrc.indexOf('const allowedCache'));
const protoKeys = [...protoBlock.matchAll(/^\s*'([a-z0-9-]+)':\s*\[/gm)].map((m) => m[1]);
assert.equal(protoKeys.length, 65, `expected 65 PROTO_GLB_CANDIDATES keys, got ${protoKeys.length}`);
const protoTargets = [...protoBlock.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]).filter((id) => !protoKeys.includes(id));

const cacheDir = path.join(root, 'node_modules/.cache/atlas-regional-kit-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export { decodeCityBlueprintCompact } from './src/domains/world/city-blueprint/index.ts';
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
  assert.equal(mod.TERRA_CONA_ASSET_CATALOG.length, 74, 'expected 74 catalog assets (54 Meshy + 20 CC0 Blender)');
  for (const target of new Set(protoTargets)) {
    assert.ok(mod.TERRA_CONA_ASSET_BY_ID.has(target), `PROTO_GLB_CANDIDATES target missing from catalog: ${target}`);
  }

  // Verify regional module presence & zero Slavic leak in Biton Axa
  const realmChecks = [
    ['Dornell', 'rk-euro-canal-gable'],
    ['Dornell', 'rk-euro-berlin-block'],
    ['Chesterbury', 'rk-fachwerk-townhouse'],
    ['Nurgond', 'rk-nordic-timber-hall'],
    ['Margheritano', 'rk-med-terracotta-villa'],
    ['Palier', 'rk-elven-spire-house'],
    ['Al-Dakar', 'rk-desert-courtyard-house'],
    ['Kapontano', 'rk-colonial-balcony-house'],
    ['Shima Bay', 'rk-jp-machiya-row'],
    ['Shulkrag', 'rk-steppe-izba-block'],
    ['Biton Axa', 'rk-ork-basalt-longhouse'],
  ];
  for (const [cap, expectedAsset] of realmChecks) {
    const realm = mod.TERRA_CONA_REALMS.find((r) => r.capital === cap);
    assert.ok(realm && realm.fabricIds.includes(expectedAsset), `${cap} must include ${expectedAsset} in fabricIds`);
  }
  const bitonRealm = mod.TERRA_CONA_REALMS.find((r) => r.capital === 'Biton Axa');
  assert.ok(!bitonRealm.fabricIds.some((id) => id.startsWith('p3-st-')), 'Biton Axa must NOT have Slavic izba/yurt fabric');
  const bitonAllowed = mod.getRealmAllowedMeshyAssetIds(bitonRealm);
  const bitonSlavicLeaks = [...bitonAllowed].filter((id) => id.startsWith('p3-st-'));
  assert.deepEqual(bitonSlavicLeaks, [], `Biton Axa allowlist leaked Slavic assets: ${bitonSlavicLeaks.join(', ')}`);

  // Verify ALL 23 capitals across ALL lots & ALL landmarks:
  // allowlist compliance, zero infra flooding, capped landmarks, rk-* presence & <=55% single-asset share.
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
    let rkCount = 0;
    let landmarkLotCount = 0;
    for (let i = 0; i < bp.lots.length; i += 1) {
      const aid = mod.resolveBlueprintLotAssetId(realm, bp.lots[i], i);
      assert.ok(allowed.has(aid), `${place.slug} lot ${i} resolved disallowed asset ${aid}`);
      const def = mod.TERRA_CONA_ASSET_BY_ID.get(aid);
      assert.ok(def, `${place.slug} lot ${i} missing catalog entry ${aid}`);
      assert.notEqual(def.role, 'infra', `${place.slug} lot ${i} resolved infra asset ${aid}`);
      if (def.role === 'landmark') landmarkLotCount += 1;
      if (aid.startsWith('rk-')) rkCount += 1;
      hist.set(aid, (hist.get(aid) ?? 0) + 1);
    }
    for (let i = 0; i < bp.landmarks.length; i += 1) {
      const aid = mod.resolveBlueprintLandmarkAssetId(realm, bp.landmarks[i], i);
      assert.ok(allowed.has(aid), `${place.slug} landmark ${i} resolved disallowed asset ${aid}`);
    }
    assert.ok(rkCount > 0, `${place.slug} must render regional kit rk-* modules in lots`);
    if (place.capitalName !== 'Biton Axa') {
      const lmShare = bp.lots.length > 0 ? landmarkLotCount / bp.lots.length : 0;
      assert.ok(lmShare <= 0.05, `${place.slug} landmark lot flooding: ${(lmShare * 100).toFixed(1)}% (${landmarkLotCount}/${bp.lots.length})`);
    }
    const topCount = Math.max(0, ...hist.values());
    const topShare = bp.lots.length > 0 ? (topCount / bp.lots.length) * 100 : 0;
    if (topShare > maxTopShare) {
      maxTopShare = topShare;
      maxTopCap = place.slug;
    }
    assert.ok(topShare <= 55, `${place.slug} top asset share ${topShare.toFixed(1)}% exceeded 55%`);
  }

  console.log(
    `PASS atlas-regional-architecture-kit (20 modules, ${(totalBytes / 1024).toFixed(0)} KB total, 74 catalog assets, 65 proto keys, 23/23 capitals full-lot verified, maxTopShare=${maxTopShare.toFixed(1)}% @ ${maxTopCap}, 0 leaks, 0 infra floods)`,
  );
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
