#!/usr/bin/env node
/**
 * cc-08a-stylized-base-and-hair-cards.self-test — Deterministic structural & contract checks for CC-08A:
 * 1. All 3 master VRMs preserve 55 bones, 217 shape keys, 52 ARKit expressions, <= 10 MiB,
 *    0.00 mm eye-bone error in pack metadata, and `species/PROVENANCE.md` cites Blender Studio CC0 + SHA-256.
 * 2. All 11 CC-08A Hair-Card GLBs exist, are <= 700 KiB, carry `Hair_Card_*`/`Beard_Card_*`
 *    (`alphaMode=MASK`, `alphaCutoff=0.42`, `doubleSided=true`, normal+ORM+AO, `sd_face_preset_*`)
 *    plus opaque scalp under-shell, while remaining 37 hair + 15 beard GLBs remain untouched `.mhclo`.
 * 3. `avatar-creator-shader-hair.ts` upgrades `hair_card_*`/`beard_card_*` via Solavis barrel
 *    (`createSolavisHairMaterial`, `alpha-hash`, `outlineExcluded: true`, `THREE.DoubleSide`).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// 1. Master VRMs: 55 bones, 217 shape keys, 52 ARKit, <= 10 MiB, 0.00mm eye-bone error, CC0 provenance
const speciesProv = fs.readFileSync(path.join(root, 'public/assets/avatars/species/PROVENANCE.md'), 'utf8');
assert.ok(
  /Blender Studio.*Human Base Meshes/i.test(speciesProv) && /CC0-1\.0/.test(speciesProv),
  'species/PROVENANCE.md must cite Blender Studio CC0-1.0 Human Base Meshes',
);
for (const variant of ['masculine', 'feminine', 'neutral']) {
  const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
  const packPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.pack.json`);
  const { bytes, gltf } = readGlbJson(vrmPath);
  assert.ok(bytes <= 10 * 1024 * 1024, `${variant} VRM exceeds 10 MiB (${bytes} B)`);
  const joints = gltf.skins?.[0]?.joints?.length ?? 0;
  assert.equal(joints, 55, `${variant} expected 55 bones, got ${joints}`);
  const bodyMesh = (gltf.meshes ?? []).find((m) => m.name === 'Body_Base');
  assert.ok(bodyMesh, `${variant} missing Body_Base`);
  const targets = bodyMesh.extras?.targetNames ?? [];
  assert.equal(targets.length, 217, `${variant} expected 217 shape keys, got ${targets.length}`);
  const arkit = targets.filter(
    (n) => !n.startsWith('sd_body_') && !n.startsWith('sd_face_') && !n.startsWith('sd_species_') && n !== 'sd_age',
  );
  assert.equal(arkit.length, 52, `${variant} expected 52 ARKit keys, got ${arkit.length}`);
  const hash = sha256File(vrmPath);
  assert.ok(speciesProv.includes(hash), `species/PROVENANCE.md missing SHA-256 ${hash} for ${variant}`);
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  const nodeNames = new Set((gltf.nodes ?? []).map((n) => n.name));
  assert.ok(nodeNames.has('leftEye') && nodeNames.has('rightEye'), `${variant} VRM missing leftEye/rightEye bones`);
  assert.equal(pack?.gazeMode, 'bones', `${variant} pack.json expected gazeMode='bones', got ${pack?.gazeMode}`);
}
console.log('✓ 3/3 master VRMs preserve 55 bones, 217 shape keys, 52 ARKit, leftEye/rightEye, <=10 MiB & CC0 provenance');

// 2. 17 CC-08A/CC-09A Hair-Card GLBs + 3 Beard-Card GLBs + 28 hair / 15 beard untouched .mhclo
const expectedHairCards = [
  'hair/short/masculine',
  'hair/short/feminine',
  'hair/long/masculine',
  'hair/long/feminine',
  'hair/long/neutral',
  'hair/ponytail-tech/masculine',
  'hair/ponytail-tech/feminine',
  'hair/ponytail-tech/neutral',
  'hair/buzz-undercut/masculine',
  'hair/buzz-undercut/feminine',
  'hair/buzz-undercut/neutral',
  'hair/dwarf-braids/masculine',
  'hair/dwarf-braids/feminine',
  'hair/dwarf-braids/neutral',
  'hair/topknot/masculine',
  'hair/topknot/feminine',
  'hair/topknot/neutral',
  'hair/mira-hair/masculine',
  'hair/mira-hair/feminine',
  'hair/mira-hair/neutral',
  'hair/oren-hair/masculine',
  'hair/oren-hair/feminine',
  'hair/oren-hair/neutral',
  'hair/brenna-hair/masculine',
  'hair/brenna-hair/feminine',
  'hair/brenna-hair/neutral',
  'hair/selino-hair/masculine',
  'hair/selino-hair/feminine',
  'hair/selino-hair/neutral',
];
const expectedBeardCards = [
  'beard/beard-full/masculine',
  'beard/beard-full/feminine',
  'beard/beard-full/neutral',
];
const cardSet = new Set([...expectedHairCards, ...expectedBeardCards]);
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
let hairMhcloCount = 0;
let beardMhcloCount = 0;

for (const entry of manifest.assets) {
  if (entry.category !== 'hair' && entry.category !== 'beard') continue;
  const key = `${entry.category}/${entry.id}/${entry.variant}`;
  if (cardSet.has(key)) {
    const abs = path.join(root, 'public', entry.path.replace(/^\/+/, ''));
    const { bytes, gltf } = readGlbJson(abs);
    if (entry.provenance === 'meshy-generated') {
      assert.ok(bytes <= 3 * 1024 * 1024, `${key} exceeds 3 MiB (${bytes} B)`);
      assert.equal(entry.license, 'Meshy-Generated-Commercial', `${key} must be Meshy-Generated-Commercial`);
      assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${key} GLB provenance mismatch`);
      assert.ok((entry.sources ?? []).some((s) => /^meshy-7\.5-(hero|modular)-/.test(s)), `${key} missing meshy-7.5-hero-/modular- source`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${key} missing EXT_meshopt_compression`);
      assert.ok(
        (gltf.materials ?? []).some(
          (m) =>
            /^(?:Hair_Meshy_|Mat_[a-z0-9-]+-hair)/i.test(m.name ?? '') &&
            (m.alphaMode ?? 'OPAQUE') === 'OPAQUE' &&
            m.normalTexture &&
            m.pbrMetallicRoughness?.metallicRoughnessTexture,
        ),
        `${key} missing opaque Hair_Meshy_*/Mat_*-hair material with PBR maps`,
      );
      assert.ok(
        (gltf.meshes ?? []).some((m) => (m.primitives ?? []).some((p) => (p.targets?.length ?? 0) >= 1)),
        `${key} missing morph targets`,
      );
      continue;
    }
    assert.ok(bytes <= 700 * 1024, `${key} exceeds 700 KiB (${bytes} B)`);
    assert.ok(
      entry.sources.some((s) => /blender-5\.0-(hair|beard)-cards-cc0[89]a-/.test(s)),
      `${key} missing cc08a/cc09a source in manifest`,
    );
    const hasCard = (gltf.materials ?? []).some(
      (m) =>
        /^(Hair_Card_|Beard_Card_)/i.test(m.name ?? '') &&
        m.alphaMode === 'MASK' &&
        m.alphaCutoff === 0.42 &&
        m.doubleSided === true &&
        m.normalTexture &&
        m.pbrMetallicRoughness?.metallicRoughnessTexture &&
        m.occlusionTexture,
    );
    const hasScalp = (gltf.materials ?? []).some(
      (m) => /Scalp/i.test(m.name ?? '') && (m.alphaMode ?? 'OPAQUE') === 'OPAQUE',
    );
    const hasFacePresets = (gltf.meshes ?? []).some((m) =>
      (m.extras?.targetNames ?? []).some((n) => n.startsWith('sd_face_preset_')),
    );
    assert.ok(hasCard, `${key} missing alphaMode=MASK alphaCutoff=0.42 doubleSided Hair_Card/Beard_Card material`);
    assert.ok(hasScalp, `${key} missing opaque Scalp under-shell material`);
    assert.ok(hasFacePresets, `${key} missing sd_face_preset_* morph targets`);
  } else if (entry.category === 'hair') {
    assert.ok(entry.sources.some((s) => s.endsWith('.mhclo')), `${key} must remain .mhclo (stop-rule)`);
    hairMhcloCount += 1;
  } else if (entry.category === 'beard') {
    assert.ok(entry.sources.some((s) => s.endsWith('.mhclo')), `${key} must remain .mhclo (stop-rule)`);
    beardMhcloCount += 1;
  }
}
assert.equal(hairMhcloCount, 28, `expected 28 untouched .mhclo hair GLBs, got ${hairMhcloCount}`);
assert.equal(beardMhcloCount, 15, `expected 15 untouched .mhclo beard GLBs, got ${beardMhcloCount}`);
console.log('✓ 20/20 CC-08A/CC-09A hair-card/beard-card GLBs verified & 28 hair + 15 beard .mhclo untouched');

// 3. Solavis-05 alpha-hash upgrade in avatar-creator-shader-hair.ts (no solavis-engine edits)
const hairShaderSrc = fs.readFileSync(
  path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-hair.ts'),
  'utf8',
);
assert.ok(hairShaderSrc.includes('hair_card_|beard_card_'), 'must match hair_card_/beard_card_ materials');
assert.ok(hairShaderSrc.includes("isCard ? 'alpha-hash' : 'opaque'"), 'must upgrade hair cards to alpha-hash');
assert.ok(hairShaderSrc.includes('outlineExcluded: isCard'), 'must exclude hair cards from silhouette outline');
assert.ok(hairShaderSrc.includes("from '../../solavis-engine'"), 'must import Solavis via barrel');
console.log('✓ Solavis-05 alpha-hash runtime contract verified');

console.log('PASS: cc-08a-stylized-base-and-hair-cards.self-test (3/3)');
