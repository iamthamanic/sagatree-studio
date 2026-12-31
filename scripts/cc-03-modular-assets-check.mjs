#!/usr/bin/env node
/**
 * cc-03-modular-assets-check — deterministic tests for CC-03 0-credit modular CC0-1.0 assets.
 * Location: scripts/cc-03-modular-assets-check.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const ROOT = process.cwd();
const CACHE_OUT = path.join(ROOT, 'node_modules/.cache/cc-03-modular-assets-check/allowlist.mjs');
fs.mkdirSync(path.dirname(CACHE_OUT), { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts')],
  outfile: CACHE_OUT,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
});
const {
  listAllShippedModularAssetSpecs,
  resolveInventoryArmorOutfitId,
  resolveModularBodyVariantFromModelUrl,
  resolveModularTraitAssetSpec,
  resolveModularTraitGlbUrl,
} = await import(`${pathToFileURL(CACHE_OUT).href}?t=${Date.now()}`);

const MANIFEST_PATH = path.join(ROOT, 'public/assets/avatars/traits/manifest.json');
const PROVENANCE_PATH = path.join(ROOT, 'public/assets/avatars/traits/PROVENANCE.md');
const VARIANTS = ['masculine', 'feminine', 'neutral'];
const MAX_GLB_BYTES = 700 * 1024; // <= 700 KB per CC0 asset after EXT_meshopt_compression
const MAX_MESHY_GLB_BYTES = 3 * 1024 * 1024; // <= 3 MiB per meshy-generated hero asset
const ALLOWED_MESHY_PATHS = new Set([
  '/assets/avatars/traits/hair/short/feminine.glb',
  '/assets/avatars/traits/hair/buzz-undercut/feminine.glb',
  '/assets/avatars/traits/hair/buzz-undercut/masculine.glb',
  '/assets/avatars/traits/hair/buzz-undercut/neutral.glb',
  '/assets/avatars/traits/hair/dwarf-braids/feminine.glb',
  '/assets/avatars/traits/hair/dwarf-braids/masculine.glb',
  '/assets/avatars/traits/hair/dwarf-braids/neutral.glb',
  '/assets/avatars/traits/hair/topknot/feminine.glb',
  '/assets/avatars/traits/hair/topknot/masculine.glb',
  '/assets/avatars/traits/hair/topknot/neutral.glb',
  '/assets/avatars/traits/hair/mira-hair/feminine.glb',
  '/assets/avatars/traits/hair/mira-hair/masculine.glb',
  '/assets/avatars/traits/hair/mira-hair/neutral.glb',
  '/assets/avatars/traits/hair/oren-hair/feminine.glb',
  '/assets/avatars/traits/hair/oren-hair/masculine.glb',
  '/assets/avatars/traits/hair/oren-hair/neutral.glb',
  '/assets/avatars/wearables/modular/top/mira-corset-top/feminine.glb',
  '/assets/avatars/wearables/modular/top/mira-corset-top/masculine.glb',
  '/assets/avatars/wearables/modular/top/mira-corset-top/neutral.glb',
  '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
  '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/masculine.glb',
  '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/neutral.glb',
  '/assets/avatars/wearables/modular/belt/mira-belt/feminine.glb',
  '/assets/avatars/wearables/modular/belt/mira-belt/masculine.glb',
  '/assets/avatars/wearables/modular/belt/mira-belt/neutral.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers-beltless/feminine.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers-beltless/masculine.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers-beltless/neutral.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers/feminine.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers/masculine.glb',
  '/assets/avatars/wearables/modular/bottom/mira-trousers/neutral.glb',
  '/assets/avatars/wearables/modular/boots/mira-boots/feminine.glb',
  '/assets/avatars/wearables/modular/boots/mira-boots/masculine.glb',
  '/assets/avatars/wearables/modular/boots/mira-boots/neutral.glb',
  '/assets/avatars/wearables/modular/top/oren-shirt/feminine.glb',
  '/assets/avatars/wearables/modular/top/oren-shirt/masculine.glb',
  '/assets/avatars/wearables/modular/top/oren-shirt/neutral.glb',
  '/assets/avatars/wearables/modular/outerwear/oren-brigandine/feminine.glb',
  '/assets/avatars/wearables/modular/outerwear/oren-brigandine/masculine.glb',
  '/assets/avatars/wearables/modular/outerwear/oren-brigandine/neutral.glb',
  '/assets/avatars/wearables/modular/gloves/oren-gloves/feminine.glb',
  '/assets/avatars/wearables/modular/gloves/oren-gloves/masculine.glb',
  '/assets/avatars/wearables/modular/gloves/oren-gloves/neutral.glb',
  '/assets/avatars/wearables/modular/bottom/oren-trousers/feminine.glb',
  '/assets/avatars/wearables/modular/bottom/oren-trousers/masculine.glb',
  '/assets/avatars/wearables/modular/bottom/oren-trousers/neutral.glb',
  '/assets/avatars/wearables/modular/boots/oren-boots/feminine.glb',
  '/assets/avatars/wearables/modular/boots/oren-boots/masculine.glb',
  '/assets/avatars/wearables/modular/boots/oren-boots/neutral.glb',
  '/assets/avatars/traits/hair/brenna-hair/feminine.glb',
  '/assets/avatars/traits/hair/brenna-hair/masculine.glb',
  '/assets/avatars/traits/hair/brenna-hair/neutral.glb',
  '/assets/avatars/wearables/modular/top/brenna-doublet/feminine.glb',
  '/assets/avatars/wearables/modular/top/brenna-doublet/masculine.glb',
  '/assets/avatars/wearables/modular/top/brenna-doublet/neutral.glb',
  '/assets/avatars/wearables/modular/outerwear/brenna-chestplate/feminine.glb',
  '/assets/avatars/wearables/modular/outerwear/brenna-chestplate/masculine.glb',
  '/assets/avatars/wearables/modular/outerwear/brenna-chestplate/neutral.glb',
  '/assets/avatars/wearables/modular/bottom/brenna-trousers/feminine.glb',
  '/assets/avatars/wearables/modular/bottom/brenna-trousers/masculine.glb',
  '/assets/avatars/wearables/modular/bottom/brenna-trousers/neutral.glb',
  '/assets/avatars/wearables/modular/boots/brenna-boots/feminine.glb',
  '/assets/avatars/wearables/modular/boots/brenna-boots/masculine.glb',
  '/assets/avatars/wearables/modular/boots/brenna-boots/neutral.glb',
  '/assets/avatars/traits/hair/selino-hair/feminine.glb',
  '/assets/avatars/traits/hair/selino-hair/masculine.glb',
  '/assets/avatars/traits/hair/selino-hair/neutral.glb',
  '/assets/avatars/wearables/modular/top/selino-tunic/feminine.glb',
  '/assets/avatars/wearables/modular/top/selino-tunic/masculine.glb',
  '/assets/avatars/wearables/modular/top/selino-tunic/neutral.glb',
  '/assets/avatars/wearables/modular/outerwear/selino-coat/feminine.glb',
  '/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb',
  '/assets/avatars/wearables/modular/outerwear/selino-coat/neutral.glb',
  '/assets/avatars/wearables/modular/belt/selino-sash/feminine.glb',
  '/assets/avatars/wearables/modular/belt/selino-sash/masculine.glb',
  '/assets/avatars/wearables/modular/belt/selino-sash/neutral.glb',
  '/assets/avatars/wearables/modular/bottom/selino-trousers/feminine.glb',
  '/assets/avatars/wearables/modular/bottom/selino-trousers/masculine.glb',
  '/assets/avatars/wearables/modular/bottom/selino-trousers/neutral.glb',
  '/assets/avatars/wearables/modular/boots/selino-boots/feminine.glb',
  '/assets/avatars/wearables/modular/boots/selino-boots/masculine.glb',
  '/assets/avatars/wearables/modular/boots/selino-boots/neutral.glb',
]);

function readGlbJson(absPath) {
  const buf = fs.readFileSync(absPath);
  assert.ok(buf.length > 1024, `GLB unexpectedly small: ${absPath} (${buf.length} B)`);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `invalid GLB magic: ${absPath}`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  return { buf, gltf };
}

function collectGlbsRecursive(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectGlbsRecursive(full, out);
    else if (entry.isFile() && entry.name.endsWith('.glb')) out.push(full);
  }
  return out;
}

assert.ok(fs.existsSync(MANIFEST_PATH), 'manifest.json must exist');
assert.ok(fs.existsSync(PROVENANCE_PATH), 'PROVENANCE.md must exist');

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
assert.ok(
  manifest.license === 'CC0-1.0' || manifest.license === 'CC0-1.0 + Meshy-Generated-Commercial',
  `unexpected manifest license: ${manifest.license}`,
);
assert.equal(manifest.meshyCreditsUsed, 0, 'CC-03 base pack must use 0 Meshy credits');
assert.ok(manifest.count >= 141, `expected >= 141 modular GLBs, got ${manifest.count}`);
assert.equal(manifest.assets.length, manifest.count, 'manifest.count must match manifest.assets.length');

const provenance = fs.readFileSync(PROVENANCE_PATH, 'utf8');
assert.match(provenance, /CC0-1\.0/, 'PROVENANCE.md must document CC0-1\.0');
assert.match(provenance, /Meshy credits used \(CC-03 base pack\):\*\*\s*`0`/, 'PROVENANCE.md must document 0 Meshy credits for CC-03 base pack');

// Load node names from the 3 CC-01 master VRMs for exact joint parity validation
const masterNodeNamesByVariant = new Map();
for (const variant of VARIANTS) {
  const masterAbs = path.join(
    ROOT,
    `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`,
  );
  assert.ok(fs.existsSync(masterAbs), `missing CC-01 master VRM: ${masterAbs}`);
  const { gltf: masterGltf } = readGlbJson(masterAbs);
  const names = new Set(
    (masterGltf.nodes ?? []).map((n) => n?.name).filter((n) => typeof n === 'string' && n.length > 0),
  );
  masterNodeNamesByVariant.set(variant, names);
}

// Verify 1:1 manifest <-> disk parity (zero orphans, zero missing, every entry CC0-1.0 or meshy-generated)
const manifestPaths = new Set();
const manifestByPath = new Map();
const uniqueSources = new Set();
for (const entry of manifest.assets) {
  const relNorm = `/${entry.path.replace(/^\/+/, '')}`;
  const isMeshy = entry.provenance === 'meshy-generated';
  if (isMeshy) {
    assert.ok(ALLOWED_MESHY_PATHS.has(relNorm), `unapproved meshy-generated path: ${relNorm}`);
    assert.equal(entry.license, 'Meshy-Generated-Commercial', `meshy entry license mismatch: ${entry.path}`);
  } else {
    assert.ok(!ALLOWED_MESHY_PATHS.has(relNorm), `allowlisted meshy path missing provenance=meshy-generated: ${relNorm}`);
    assert.equal(entry.license, 'CC0-1.0', `manifest entry must be CC0-1.0: ${entry.path}`);
  }
  assert.ok(!manifestPaths.has(relNorm), `duplicate manifest path: ${relNorm}`);
  manifestPaths.add(relNorm);
  manifestByPath.set(relNorm, entry);
  const abs = path.join(ROOT, 'public', relNorm.slice(1));
  assert.ok(fs.existsSync(abs), `manifest GLB missing on disk: ${relNorm}`);
  for (const src of entry.sources ?? []) {
    if (src) uniqueSources.add(src);
  }
}

for (const src of uniqueSources) {
  assert.ok(
    provenance.includes(src),
    `PROVENANCE.md missing source cited in manifest.json: ${src}`,
  );
}

const diskGlbs = [
  ...collectGlbsRecursive(path.join(ROOT, 'public/assets/avatars/traits')),
  ...collectGlbsRecursive(path.join(ROOT, 'public/assets/avatars/wearables')),
];
const diskRelPaths = new Set(
  diskGlbs.map((abs) => `/${path.relative(path.join(ROOT, 'public'), abs).replace(/\\/g, '/')}`),
);
for (const rel of diskRelPaths) {
  assert.ok(manifestPaths.has(rel), `orphan GLB on disk not listed in manifest.json: ${rel}`);
}
assert.equal(diskRelPaths.size, manifestPaths.size, 'manifest and disk GLB counts must match 1:1');

const specs = listAllShippedModularAssetSpecs();
assert.ok(specs.length >= 47, `expected >= 47 modular asset specs, got ${specs.length}`);

let checkedFiles = 0;
const allowlistPaths = new Set();
for (const spec of specs) {
  for (const variant of VARIANTS) {
    const relUrl = resolveModularTraitGlbUrl(spec, variant);
    allowlistPaths.add(relUrl);
    const abs = path.join(ROOT, 'public', relUrl.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(abs), `missing GLB on disk: ${relUrl}`);
    const { buf, gltf } = readGlbJson(abs);
    const mEntry = manifestByPath.get(relUrl);
    const isMeshy = mEntry?.provenance === 'meshy-generated';
    const sizeLimit = isMeshy ? MAX_MESHY_GLB_BYTES : MAX_GLB_BYTES;
    assert.ok(
      buf.length <= sizeLimit,
      `GLB exceeds ${sizeLimit} B budget: ${relUrl} (${buf.length} B)`,
    );
    const extraNode = (gltf.nodes ?? []).find((n) => n?.extras?.sagatree);
    const sagatreeMeta = extraNode?.extras?.sagatree ?? gltf.asset?.extras?.sagatree;
    assert.ok(sagatreeMeta, `missing extras.sagatree in ${relUrl}`);
    if (isMeshy) {
      assert.equal(
        gltf.asset?.extras?.sagatree?.provenance,
        'meshy-generated',
        `GLB asset.extras.sagatree.provenance mismatch in ${relUrl}`,
      );
    }
    assert.equal(
      sagatreeMeta.contractVersion,
      'SagaTreeModularAvatarGlbV1',
      `invalid contractVersion in ${relUrl}`,
    );

    // hideRegions parity between extras.sagatree and allowlist spec per variant
    const expectedHideRegions = [
      ...(spec.hideRegionsByVariant?.[variant] ?? spec.hideRegions),
    ].sort();
    const actualHideRegions = [...(sagatreeMeta.hideRegions ?? [])].sort();
    assert.deepEqual(
      actualHideRegions,
      expectedHideRegions,
      `hideRegions mismatch between allowlist and GLB metadata in ${relUrl}`,
    );

    assert.ok(
      Array.isArray(gltf.skins) && gltf.skins.length >= 1,
      `modular GLB must carry skinning for master rig rebind: ${relUrl}`,
    );

    // Verify every joint name referenced by skin[0].joints exists on the matching CC-01 master VRM
    const masterNames = masterNodeNamesByVariant.get(variant);
    for (const jointIdx of gltf.skins[0].joints ?? []) {
      const jointName = gltf.nodes?.[jointIdx]?.name;
      assert.ok(
        jointName && masterNames.has(jointName),
        `joint "${jointName}" in ${relUrl} missing from CC-01 master VRM (${variant})`,
      );
    }
    checkedFiles += 1;
  }
}

// Static earring GLBs retired in CC-08C (superseded by live vertex-anchored AvatarPiercingRuntime).
const RETIRED_ALLOWLIST_PATHS = new Set([
  '/assets/avatars/traits/head-props/earring/masculine.glb',
  '/assets/avatars/traits/head-props/earring/feminine.glb',
  '/assets/avatars/traits/head-props/earring/neutral.glb',
]);
for (const retiredPath of RETIRED_ALLOWLIST_PATHS) {
  assert.ok(manifestPaths.has(retiredPath), `retired path missing from manifest.json: ${retiredPath}`);
  assert.ok(!allowlistPaths.has(retiredPath), `retired path must stay removed from allowlist: ${retiredPath}`);
}
assert.equal(
  allowlistPaths.size + RETIRED_ALLOWLIST_PATHS.size,
  manifestPaths.size,
  'allowlist URL set + retired CC-08C paths must match manifest.json 1:1',
);

// Verify allowlist helpers & variant resolution
assert.equal(
  resolveModularBodyVariantFromModelUrl('/assets/avatars/species/sagatree-master-feminine-v1.vrm'),
  'feminine',
);
assert.equal(
  resolveModularBodyVariantFromModelUrl('/assets/avatars/species/sagatree-master-neutral-v1.vrm'),
  'neutral',
);
assert.equal(
  resolveModularBodyVariantFromModelUrl('/assets/avatars/species/sagatree-master-masculine-v1.vrm'),
  'masculine',
);
assert.equal(resolveModularTraitAssetSpec('hair', 'bald'), null);
assert.equal(resolveModularTraitAssetSpec('clothing', 'unknown-xyz'), null);

// Verify Inventory-v2 armor visual resolver (including core IDs & false-positive guards)
assert.equal(resolveInventoryArmorOutfitId({ id: 'core.armor.light' }), 'leather');
assert.equal(resolveInventoryArmorOutfitId({ id: 'core.armor.medium' }), 'armor');
assert.equal(resolveInventoryArmorOutfitId({ id: 'core.armor.heavy' }), 'armor');
assert.equal(resolveInventoryArmorOutfitId({ id: 'core.armor.robe' }), 'robe');
assert.equal(resolveInventoryArmorOutfitId({ name: 'Plattenrüstung', category: 'armor' }), 'armor');
assert.equal(resolveInventoryArmorOutfitId({ name: 'Marine Exo Armor', category: 'armor' }), 'marine-armor');
assert.equal(resolveInventoryArmorOutfitId({ name: 'Lederwams', category: 'armor' }), 'leather');
assert.equal(resolveInventoryArmorOutfitId({ name: 'Magierrobe', category: 'armor' }), 'robe');
assert.equal(resolveInventoryArmorOutfitId({ name: 'Heiltrank', category: 'consumable' }), null);
assert.equal(resolveInventoryArmorOutfitId({ id: 'core.weapon.armor-piercing', name: 'Panzerbrecher', category: 'weapon' }), null);
assert.equal(resolveInventoryArmorOutfitId({ name: 'Heiltrank der Felle', category: 'consumable' }), null);
assert.equal(resolveInventoryArmorOutfitId({ name: 'Eisenschwert', category: 'weapon' }), null);

// Verify hideRegions runtime reversibility contract in source
const runtimeSrc = fs.readFileSync(
  path.join(ROOT, 'src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts'),
  'utf8',
);
assert.match(runtimeSrc, /restoreBodyAndUnderwear/, 'must restore Body_Base & Underwear_Base on unequip/base mode');
assert.match(runtimeSrc, /setMeshoptDecoder\(MeshoptDecoder\)/, 'must register MeshoptDecoder');
assert.match(runtimeSrc, /text\/html/, 'must reject Vite HTML fallback content-type');
assert.match(runtimeSrc, /0x46546c67/, 'must verify glTF binary magic header');
assert.match(runtimeSrc, /onHairRootMounted/, 'must notify CreatorShaderRuntime for live hair tinting');

// Verify no remote URLs crept into trait-asset-allowlist.ts
const allowlistSrc = fs.readFileSync(
  path.join(ROOT, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts'),
  'utf8',
);
assert.doesNotMatch(allowlistSrc, /https?:\/\//, 'trait-asset-allowlist.ts must not contain remote URLs');

// --- CC-03 follow-up deterministic checks ---
// 1) MToon <-> PBR snapshot round-trip on mock cc03-* subtree preserves bespoke authored colors.
const MTOON_OUT = path.join(ROOT, 'node_modules/.cache/cc-03-modular-assets-check/mtoon.mjs');
await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/infrastructure/character/avatar/mtoon-style-applier.ts')],
  outfile: MTOON_OUT,
  bundle: true,
  external: ['three'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
});
const THREE = await import('three');
const {
  applyMtoonProfileToModel,
  captureMaterialStyleSnapshots,
  restoreMaterialStyleSnapshots,
} = await import(`${pathToFileURL(MTOON_OUT).href}?t=${Date.now()}`);

const cc03Root = new THREE.Group();
cc03Root.name = 'cc03-clothing-robe';
const robeMat = new THREE.MeshStandardMaterial({
  name: 'cloth_robe',
  color: new THREE.Color('#0a7385'),
  roughness: 0.42,
  metalness: 0.12,
});
const robeMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), robeMat);
robeMesh.name = 'Robe_Body';
cc03Root.add(robeMesh);

// Non-cc03 sibling mesh must still receive MToon profile tint + roughness override and restore cleanly
const baseRoot = new THREE.Group();
baseRoot.name = 'BaseBodyRoot';
const baseMat = new THREE.MeshStandardMaterial({
  name: 'cloth_base',
  color: new THREE.Color('#223344'),
  roughness: 0.35,
  metalness: 0.08,
});
const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), baseMat);
baseMesh.name = 'Base_Garment';
baseRoot.add(baseMesh);
baseRoot.add(cc03Root);

const snaps = captureMaterialStyleSnapshots(baseRoot);
assert.equal(snaps.length, 2, 'expected 2 deduplicated snapshots (base + cc03-clothing-robe)');
for (let round = 0; round < 2; round += 1) {
  applyMtoonProfileToModel({
    root: baseRoot,
    isImportModel: false,
    colors: { clothing: '#ff00ff' },
  });
  assert.equal(
    `#${robeMat.color.getHexString()}`,
    '#0a7385',
    'MToon apply must preserve bespoke authored color on cc03-* PBR meshes',
  );
  assert.ok(
    Math.abs(robeMat.roughness - 0.42) < 1e-6 && Math.abs(robeMat.metalness - 0.12) < 1e-6,
    'MToon apply must preserve authored PBR roughness/metalness on cc03-* meshes',
  );
  assert.equal(
    `#${baseMat.color.getHexString()}`,
    '#ff00ff',
    'MToon apply must still tint non-cc03 base meshes',
  );
  restoreMaterialStyleSnapshots(snaps);
  assert.equal(`#${robeMat.color.getHexString()}`, '#0a7385', 'restore must keep exact cc03 color');
  assert.equal(`#${baseMat.color.getHexString()}`, '#223344', 'restore must recover exact base color');
  assert.ok(Math.abs(baseMat.roughness - 0.35) < 1e-6, 'restore must recover exact base roughness');
  assert.ok(Math.abs(baseMat.metalness - 0.08) < 1e-6, 'restore must recover exact base metalness');
}
robeMesh.geometry.dispose();
robeMat.dispose();
baseMesh.geometry.dispose();
baseMat.dispose();

// 2) Live GLB load/error/retry wiring (no fake 120ms timeout simulation)
const pickerSrc = fs.readFileSync(
  path.join(ROOT, 'src/app/character/avatar/TraitCardPicker.tsx'),
  'utf8',
);
assert.doesNotMatch(pickerSrc, /setTimeout/, 'TraitCardPicker must not simulate async load with setTimeout');
assert.match(pickerSrc, /runtimeLoadStates/, 'TraitCardPicker must consume live runtimeLoadStates');
assert.match(pickerSrc, /clearLocalError/, 'TraitCardPicker must expose clearLocalError');
assert.match(runtimeSrc, /onSlotLoadStateChange/, 'runtime must emit live slot load state events');
assert.match(runtimeSrc, /clearSlotDesiredUrl/, 'runtime must expose clearSlotDesiredUrl for retry');
assert.match(runtimeSrc, /slotAbortControllers/, 'runtime must use per-slot AbortControllers');
assert.match(runtimeSrc, /failedUrls/, 'runtime must track failedUrls to prevent retry storms');
assert.equal(
  (runtimeSrc.match(/this\.activeDesiredUrls\.delete\(item\.slotKey\)/g) ?? []).length >= 2,
  true,
  'runtime must clear activeDesiredUrls on BOTH rebind failure and fetch/parse failure',
);

const studioSrc = fs.readFileSync(
  path.join(ROOT, 'src/infrastructure/character/avatar/character-studio-runtime.ts'),
  'utf8',
);
assert.match(studioSrc, /cc03MaterialSnapshots/, 'studio runtime must track cc03MaterialSnapshots');
assert.match(studioSrc, /retryModularTraitLoad/, 'studio runtime must expose retryModularTraitLoad');

// 3) Personal/World custom item catalog lookup wired into CharacterEditor
const editorSrc =
  fs.readFileSync(path.join(ROOT, 'src/app/character/edit/CharacterEditor.tsx'), 'utf8') +
  '\n' +
  fs.readFileSync(path.join(ROOT, 'src/app/character/edit/useInventoryAvatarBridge.ts'), 'utf8');
assert.match(editorSrc, /loadCharacterItemCatalog/, 'CharacterEditor must lazily load character item catalog');
assert.match(editorSrc, /onCatalogLookupChange/, 'CharacterEditor must sync lookup from CharacterInventoryV2Panel');
assert.match(
  editorSrc,
  /itemCatalogLookup\?\.\(inst\.definitionId\)\s*\?\?\s*(?:getCoreItemDefinition|coreAndHeroLookup)/,
  'equippedArmorOutfitId must check custom catalog lookup before core fallback',
);

console.log(`cc-03-modular-assets-check PASS (${checkedFiles} GLBs validated, 1:1 manifest/disk/master-bone parity, MToon/live-status/catalog verified, 0 Meshy credits)`);
