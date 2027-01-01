/**
 * solavis-character-showcase.self-test.mjs — Deterministic self-test for the
 * Solavis Character Showcase Upgrade (Dual-LOD, Physical Shaders, Studio Rig & Mobile-Lite Guard).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const cacheDir = path.join(ROOT, 'node_modules/.cache/solavis-showcase-self-test');
fs.mkdirSync(cacheDir, { recursive: true });

async function bundleAndImport(entryRel, outName) {
  const outfile = path.join(cacheDir, outName);
  await esbuild.build({
    entryPoints: [path.join(ROOT, entryRel)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    external: ['three'],
    logLevel: 'silent',
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 28, `GLB too small: ${filePath}`);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `Invalid GLB magic: ${filePath}`);
  const jlen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
}

async function main() {
  // 1. Validate LOD0 Showcase manifest & all 23 canonical hero GLBs.
  const manifestPath = path.join(ROOT, 'public/assets/avatars/showcase/manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'showcase/manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.qualityTier, 'showcase', 'manifest qualityTier must be showcase');
  assert.equal(manifest.compression, 'EXT_meshopt_compression', 'showcase must use EXT_meshopt_compression');
  assert.equal(manifest.count, 23, 'expected exactly 23 canonical hero showcase GLBs');
  assert.equal(manifest.assets.length, 23, 'manifest assets length must equal 23');

  const maxSingleBytes = 5 * 1024 * 1024;
  const maxTotalBytes = 85 * 1024 * 1024;
  let actualTotal = 0;

  for (const entry of manifest.assets) {
    const abs = path.join(ROOT, 'public', entry.path.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(abs), `missing showcase GLB: ${entry.path}`);
    const stat = fs.statSync(abs);
    assert.equal(stat.size, entry.bytes, `manifest byte mismatch for ${entry.path}`);
    assert.ok(stat.size <= maxSingleBytes, `${entry.path} exceeds 5 MiB (${stat.size})`);
    assert.equal(entry.license, 'Meshy-Generated-Commercial', `unexpected license for ${entry.path}`);
    assert.equal(entry.provenance, 'meshy-generated', `unexpected provenance for ${entry.path}`);
    const gltf = readGlbJson(abs);
    const exts = new Set(gltf.extensionsUsed ?? []);
    assert.ok(exts.has('EXT_meshopt_compression'), `${entry.path} missing EXT_meshopt_compression`);
    assert.ok(exts.has('EXT_texture_webp'), `${entry.path} missing EXT_texture_webp`);
    assert.equal(gltf.asset?.extras?.sagatree?.qualityTier, 'showcase', `${entry.path} missing showcase tag`);
    actualTotal += stat.size;
  }
  assert.equal(actualTotal, manifest.totalBytes, 'manifest totalBytes must match disk sum');
  assert.ok(actualTotal <= maxTotalBytes, `showcase total ${actualTotal} exceeds 85 MiB budget`);

  // Verify LOD1 traits/manifest.json remains untouched at 231 GLBs.
  const lod1Manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/assets/avatars/traits/manifest.json'), 'utf8'),
  );
  assert.equal(lod1Manifest.count, 231, 'LOD1 traits manifest must remain at 231 GLBs');

  // 2. Validate allowlisted Dual-LOD URL resolver.
  const {
    SHOWCASE_HERO_MODULAR_PATHS,
    resolveModularShowcaseGlbUrl,
    isShowcaseModularGlbUrl,
  } = await bundleAndImport(
    'src/infrastructure/character/avatar/trait-asset-allowlist.ts',
    'trait-asset-allowlist.mjs',
  );

  assert.equal(SHOWCASE_HERO_MODULAR_PATHS.size, 23, 'allowlist must hold exactly 23 canonical paths');
  const manifestRelSet = new Set(manifest.assets.map((a) => a.path.replace(/^\/assets\/avatars\/showcase\//, '')));
  assert.deepEqual([...SHOWCASE_HERO_MODULAR_PATHS].sort(), [...manifestRelSet].sort(), 'allowlist and showcase/manifest.json must match 1:1');

  // Orphan GLB check inside public/assets/avatars/showcase/
  const walkGlbs = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkGlbs(full));
      else if (ent.name.endsWith('.glb')) out.push(full);
    }
    return out;
  };
  const diskGlbs = walkGlbs(path.join(ROOT, 'public/assets/avatars/showcase')).sort();
  const manifestDiskGlbs = manifest.assets.map((a) => path.join(ROOT, 'public', a.path.replace(/^\/+/, ''))).sort();
  assert.deepEqual(diskGlbs, manifestDiskGlbs, 'no orphan GLBs permitted in public/assets/avatars/showcase/');

  // Licensing rule regex exact 23-path coverage & uncleared === 0
  const rules = JSON.parse(readText('docs/licensing/asset-classification-rules.json'));
  const showcaseRule = rules.rules.find((r) => r.id === 'avatar-meshy75-hero-showcase-lod0');
  assert.ok(showcaseRule, 'licensing rule avatar-meshy75-hero-showcase-lod0 missing');
  const showcaseRe = new RegExp(showcaseRule.match);
  for (const rel of SHOWCASE_HERO_MODULAR_PATHS) {
    assert.ok(showcaseRe.test(`public/assets/avatars/showcase/${rel}`), `licensing regex misses ${rel}`);
  }
  assert.equal(
    showcaseRe.test('public/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/masculine.glb'),
    false,
    'licensing regex must reject non-canonical cross-variant',
  );
  const licStatus = JSON.parse(readText('docs/licensing/status.json'));
  assert.equal(licStatus.asset_inventory.uncleared, 0, 'licensing status uncleared must be 0');

  for (const rel of SHOWCASE_HERO_MODULAR_PATHS) {
    const lod1 = `/assets/avatars/${rel}`;
    const hi = resolveModularShowcaseGlbUrl(lod1, 'high');
    const bal = resolveModularShowcaseGlbUrl(lod1, 'balanced');
    const lite = resolveModularShowcaseGlbUrl(lod1, 'lite');
    assert.equal(hi, `/assets/avatars/showcase/${rel}`, `high must map to showcase for ${rel}`);
    assert.equal(bal, `/assets/avatars/showcase/${rel}`, `balanced must map to showcase for ${rel}`);
    assert.equal(lite, lod1, `lite must stay on LOD1 for ${rel}`);
    assert.equal(isShowcaseModularGlbUrl(hi), true, `isShowcaseModularGlbUrl true for ${hi}`);
    assert.equal(isShowcaseModularGlbUrl(lite), false, `isShowcaseModularGlbUrl false for ${lite}`);
  }
  // Traversal, query, fragment, cross-worn & CC0 paths must NEVER resolve to showcase (zero 404 probes).
  for (const bad of [
    '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/masculine.glb',
    '/assets/avatars/traits/hair/short/feminine.glb',
    '/assets/avatars/../showcase/traits/hair/mira-hair/feminine.glb',
    '/assets/avatars/traits/hair/mira-hair/feminine.glb?v=1',
    '/assets/avatars/traits/hair/mira-hair/feminine.glb#frag',
    '/assets/avatars/traits/hair/MIRA-HAIR/feminine.glb',
  ]) {
    assert.equal(resolveModularShowcaseGlbUrl(bad, 'high'), bad, `must not rewrite ${bad}`);
  }

  // 3. Validate Solavis-Only boundary, tier resolver & reversible MeshPhysicalMaterial upgrades.
  const solavisIndexSrc = readText('src/infrastructure/solavis-engine/index.ts');
  for (const sym of [
    'applySolavisShowcaseMaterials',
    'restoreSolavisShowcaseMaterials',
    'disposeSolavisShowcaseMaterialResources',
  ]) {
    assert.ok(solavisIndexSrc.includes(sym), `solavis-engine/index.ts must export ${sym}`);
  }
  const adapterSrc = readText('src/infrastructure/character/avatar/avatar-showcase-materials.ts');
  assert.ok(adapterSrc.includes("from '../../solavis-engine'"), 'adapter must import from solavis-engine barrel');
  assert.ok(!adapterSrc.includes('new THREE.MeshPhysicalMaterial'), 'adapter must delegate material construction to Solavis');

  const runtimeSrc = readText('src/infrastructure/character/avatar/character-studio-runtime.ts');
  const engineInitIdx = runtimeSrc.indexOf('this.solavisEngine = createSolavisRenderer(');
  const tierInitIdx = runtimeSrc.indexOf(
    'this.showcaseTier = resolveShowcaseTierForStudio(this.solavisEngine.getQualityTier(), this.controlMode)',
  );
  assert.ok(engineInitIdx > 0 && tierInitIdx > engineInitIdx, 'solavisEngine must initialize before showcaseTier');

  const {
    resolveShowcaseTierForStudio,
    classifyShowcaseSurfaceKind,
    applyShowcaseMaterialsToRoot,
    restoreShowcaseMaterialsFromRoot,
    disposeSharedShowcaseMaterialResources,
  } = await bundleAndImport(
    'src/infrastructure/character/avatar/avatar-showcase-materials.ts',
    'avatar-showcase-materials.mjs',
  );

  for (const tier of ['high', 'balanced', 'lite']) {
    assert.equal(resolveShowcaseTierForStudio(tier, 'editor'), tier, `editor must mirror engineTier=${tier}`);
    assert.equal(resolveShowcaseTierForStudio(tier, 'live'), 'lite', `live must force lite for engineTier=${tier}`);
  }

  const fabricMat = new THREE.MeshStandardMaterial({ name: 'Mat_mira-petrol-coat', roughness: 0.85, metalness: 0 });
  const leatherMat = new THREE.MeshStandardMaterial({ name: 'Mat_mira-boots', roughness: 0.65, metalness: 0 });
  const metalMat = new THREE.MeshStandardMaterial({ name: 'Mat_brenna-chestplate', roughness: 0.35, metalness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ name: 'Mat_mira-hair', roughness: 0.72, metalness: 0 });
  assert.equal(classifyShowcaseSurfaceKind('/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/feminine.glb', fabricMat), 'fabric');
  assert.equal(classifyShowcaseSurfaceKind('/assets/avatars/showcase/wearables/modular/boots/mira-boots/feminine.glb', leatherMat), 'leather');
  assert.equal(classifyShowcaseSurfaceKind('/assets/avatars/showcase/wearables/modular/outerwear/brenna-chestplate/feminine.glb', metalMat), 'metal');
  assert.equal(classifyShowcaseSurfaceKind('/assets/avatars/showcase/traits/hair/mira-hair/feminine.glb', hairMat), 'hair');

  const root = new THREE.Group();
  const mFabric = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), fabricMat);
  const mLeather = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), leatherMat);
  const mMetal = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), metalMat);
  const mHair = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hairMat);
  root.add(mFabric, mLeather, mMetal, mHair);

  // Lite must skip upgrades completely.
  assert.equal(applyShowcaseMaterialsToRoot(root, '/assets/avatars/showcase/wearables/modular/outerwear/mira-petrol-coat/feminine.glb', 'lite'), 0);
  assert.equal(mFabric.material, fabricMat);

  // High must upgrade all 4 to MeshPhysicalMaterial, stay idempotent on re-apply, and restore originals cleanly.
  const upgradedCount = applyShowcaseMaterialsToRoot(root, '/assets/avatars/showcase/', 'high');
  assert.equal(upgradedCount, 4, 'expected 4 showcase material upgrades');
  assert.equal(applyShowcaseMaterialsToRoot(root, '/assets/avatars/showcase/', 'high'), 4, 're-apply must be idempotent');
  assert.ok(mFabric.material instanceof THREE.MeshPhysicalMaterial, 'fabric upgraded');
  assert.ok(mFabric.material.sheen >= 0.05 && mFabric.material.sheen <= 0.25, 'fabric sheen range (CC-13 matte)');
  assert.ok(mLeather.material instanceof THREE.MeshPhysicalMaterial, 'leather upgraded');
  assert.ok(mLeather.material.roughness >= 0.48 && mLeather.material.roughness <= 0.62, 'leather roughness range');
  assert.ok(mMetal.material instanceof THREE.MeshPhysicalMaterial, 'metal upgraded');
  assert.ok(mMetal.material.envMapIntensity >= 0.80 && mMetal.material.envMapIntensity <= 1.05, 'metal envMapIntensity (CC-13 bloom-safe)');
  assert.ok(mHair.material instanceof THREE.MeshPhysicalMaterial, 'hair upgraded');
  assert.equal(mHair.material.anisotropy, 0, 'hair anisotropy disabled (CC-13 glare-free matte)');
  assert.ok(mHair.material.specularIntensity <= 0.25 && mHair.material.envMapIntensity <= 0.35, 'hair specular/env clamped (CC-13 glare-free)');

  // Non-metal strap sub-material inside a weapon/armor URL must classify as leather, not metal.
  const strapMat = new THREE.MeshStandardMaterial({ name: 'Leather_Strap', roughness: 0.62, metalness: 0 });
  assert.equal(classifyShowcaseSurfaceKind('/assets/avatars/equipment/brenna-runehammer.glb', strapMat), 'leather');
  strapMat.dispose();

  restoreShowcaseMaterialsFromRoot(root);
  assert.equal(mFabric.material, fabricMat, 'fabric restored');
  assert.equal(mLeather.material, leatherMat, 'leather restored');
  assert.equal(mMetal.material, metalMat, 'metal restored');
  assert.equal(mHair.material, hairMat, 'hair restored');

  fabricMat.dispose();
  leatherMat.dispose();
  metalMat.dispose();
  hairMat.dispose();
  for (const child of root.children) child.geometry.dispose();
  disposeSharedShowcaseMaterialResources();

  // 4. Static wiring contracts (skin/lip/eye calibration, Dark/Light rig, PostFX lite guard, LOC cap).
  const pbrSrc = readText('src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts');
  assert.ok(pbrSrc.includes('0.66 + grain'), 'body roughness calibrated around 0.66');
  assert.ok(pbrSrc.includes('0.45 * tZone'), 'T-zone roughness calibrated to 0.45');
  assert.ok(pbrSrc.includes('clearcoatRoughness = 0.04'), 'eye cornea clearcoatRoughness 0.04');
  assert.ok(pbrSrc.includes('0.36 : 0.44'), 'lip roughness calibrated to 0.36 in PBR');

  const lightSrc = readText('src/infrastructure/character/avatar/character-studio-lighting.ts');
  assert.ok(lightSrc.includes('#ECE8DF'), 'Light theme backdrop #ECE8DF present');
  assert.ok(lightSrc.includes('#0A1120'), 'Dark theme backdrop #0A1120 present');
  assert.ok(lightSrc.includes('envIntensity: 1.05'), 'Showcase PMREM envIntensity 1.05');

  const mtoonSrc = readText('src/infrastructure/character/avatar/mtoon-style-applier.ts');
  assert.ok(mtoonSrc.includes('THREE.PCFSoftShadowMap'), 'PCFSoftShadowMap enabled');
  assert.ok(mtoonSrc.includes('normalBias = 0.018'), 'normalBias 0.018');

  const postFxSrc = readText('src/infrastructure/character/avatar/character-studio-postfx.ts');
  assert.ok(postFxSrc.includes('params.qualityAllowsPostFx !== false'), 'PostFX respects quality tier lite bypass');

  const canvasLines = readText('src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts').split('\n').length;
  assert.ok(canvasLines <= 800, `avatar-creator-shader-canvas.ts must stay <= 800 LOC (got ${canvasLines})`);

  console.log(
    `[solavis-character-showcase] PASS — 23/23 showcase GLBs (${(actualTotal / 1048576).toFixed(2)} MiB), allowlist, MeshPhysicalMaterial, Dark/Light rig & lite guards verified.`,
  );
}

main().catch((err) => {
  console.error('[solavis-character-showcase] FAIL:', err);
  process.exit(1);
});
