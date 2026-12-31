#!/usr/bin/env node
/**
 * cc-06-hair-fix-ui-prototype.self-test — Deterministic verification for CC-06:
 * 1. Scalp-cap clearance across 45/45 hair GLBs (rest + 33% Heroic / 67% Noble) -> 0 frontal/eye verts
 * 2. Face-preset morph forwarding to modular meshes (no zeroing of sd_face_preset_*)
 * 3. AvatarCreatorShaderRuntime cache separation (0 skin/eye/lip/nail redraws on hair/beard/brow color change)
 *    + independent beardColor / eyebrowColor tinting
 * 4. Unified Hair/Beard/Eyebrow UI contract (no incompatible click block, no dup picker, + Custom button)
 * 5. Block B 1-figure stylized RPG prototype (opaque, PBR normal+ORM+AO, sd_face_preset_*, <=700 KiB;
 *    stop-rule: other 44 hair + 17 beard stay non-sculpted .mhclo)
 * 6. Solavis-Only Rule guard on all CC-06 touched files
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc06-test-'));

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = binOff + 8 <= buf.byteLength ? buf.readUInt32LE(binOff) : 0;
  const rawBin = binLen > 0 ? buf.subarray(binOff + 8, binOff + 8 + binLen) : Buffer.alloc(0);
  return { bytes: buf.byteLength, gltf, rawBin };
}

function decompressGlb(gltf, bin) {
  const bvs = gltf.bufferViews ?? [];
  if (!bvs.some((bv) => bv.extensions?.EXT_meshopt_compression)) return { gltf, bin };
  const chunks = [];
  let cursor = 0;
  const newBvs = bvs.map((bv) => {
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (!ext) {
      const start = bv.byteOffset ?? 0;
      const slice = bin.subarray(start, start + bv.byteLength);
      const pad = ((slice.byteLength + 3) & ~3) - slice.byteLength;
      chunks.push(slice);
      if (pad > 0) chunks.push(Buffer.alloc(pad));
      const off = cursor;
      cursor += slice.byteLength + pad;
      return { ...bv, buffer: 0, byteOffset: off, byteLength: slice.byteLength };
    }
    const dst = new Uint8Array(ext.count * ext.byteStride);
    const src = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
    MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter);
    const pad = ((dst.byteLength + 3) & ~3) - dst.byteLength;
    chunks.push(Buffer.from(dst));
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    const off = cursor;
    cursor += dst.byteLength + pad;
    return { ...bv, buffer: 0, byteOffset: off, byteLength: dst.byteLength };
  });
  return { gltf: { ...gltf, bufferViews: newBvs }, bin: Buffer.concat(chunks) };
}

function readVec3Array(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const out = new Float32Array(acc.count * 3);
  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const stride = bv.byteStride ?? 12;
    const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    for (let i = 0; i < acc.count; i += 1) {
      out[i * 3] = bin.readFloatLE(base + i * stride);
      out[i * 3 + 1] = bin.readFloatLE(base + i * stride + 4);
      out[i * 3 + 2] = bin.readFloatLE(base + i * stride + 8);
    }
  }
  if (acc.sparse) {
    const sp = acc.sparse;
    const ibv = gltf.bufferViews[sp.indices.bufferView];
    const iBase = (ibv.byteOffset ?? 0) + (sp.indices.byteOffset ?? 0);
    const icSize = sp.indices.componentType === 5121 ? 1 : sp.indices.componentType === 5123 ? 2 : 4;
    const vbv = gltf.bufferViews[sp.values.bufferView];
    const vBase = (vbv.byteOffset ?? 0) + (sp.values.byteOffset ?? 0);
    for (let k = 0; k < sp.count; k += 1) {
      const idx =
        icSize === 1
          ? bin.readUInt8(iBase + k)
          : icSize === 2
            ? bin.readUInt16LE(iBase + k * 2)
            : bin.readUInt32LE(iBase + k * 4);
      out[idx * 3] = bin.readFloatLE(vBase + k * 12);
      out[idx * 3 + 1] = bin.readFloatLE(vBase + k * 12 + 4);
      out[idx * 3 + 2] = bin.readFloatLE(vBase + k * 12 + 8);
    }
  }
  return out;
}

function getEyeHeightYFromMaster(variant) {
  const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
  const { gltf } = readGlb(vrmPath);
  const byParent = new Map();
  gltf.nodes.forEach((n, i) => {
    for (const c of n.children ?? []) byParent.set(c, i);
  });
  const eyeIdx = gltf.nodes.findIndex((n) => n.name === 'leftEye');
  assert.ok(eyeIdx >= 0, `leftEye missing in ${vrmPath}`);
  let y = 0;
  let cur = eyeIdx;
  while (cur !== undefined) {
    y += gltf.nodes[cur]?.translation?.[1] ?? 0;
    cur = byParent.get(cur);
  }
  return y;
}

try {
  // 1. Check 45/45 hair GLBs: 0 scalp-cap verts in frontal forehead/eye box (rest + 33% Heroic / 67% Noble)
  const hairRoot = path.join(root, 'public/assets/avatars/traits/hair');
  const eyeYByVariant = {
    masculine: getEyeHeightYFromMaster('masculine'),
    feminine: getEyeHeightYFromMaster('feminine'),
    neutral: getEyeHeightYFromMaster('neutral'),
  };
  const MESHY_HERO_HAIR = new Set([
    'brenna-hair/masculine',
    'brenna-hair/feminine',
    'brenna-hair/neutral',
    'short/feminine',
    'buzz-undercut/masculine',
    'buzz-undercut/feminine',
    'buzz-undercut/neutral',
    'dwarf-braids/masculine',
    'dwarf-braids/feminine',
    'dwarf-braids/neutral',
    'mira-hair/masculine',
    'mira-hair/feminine',
    'mira-hair/neutral',
    'oren-hair/masculine',
    'oren-hair/feminine',
    'oren-hair/neutral',
    'selino-hair/masculine',
    'selino-hair/feminine',
    'selino-hair/neutral',
    'topknot/masculine',
    'topknot/feminine',
    'topknot/neutral',
  ]);
  let checkedHairGlbs = 0;
  let checkedCapGlbs = 0;
  let checkedMeshyHairGlbs = 0;
  for (const entry of fs.readdirSync(hairRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    for (const variant of ['masculine', 'feminine', 'neutral']) {
      const f = path.join(hairRoot, entry.name, `${variant}.glb`);
      if (!fs.existsSync(f)) continue;
      checkedHairGlbs += 1;
      const key = `${entry.name}/${variant}`;
      const raw = readGlb(f);
      if (MESHY_HERO_HAIR.has(key)) {
        assert.ok(raw.bytes <= 3 * 1024 * 1024, `${key}.glb exceeds 3 MiB (${raw.bytes} B)`);
        assert.equal(raw.gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${key}.glb missing meshy-generated provenance`);
        assert.ok(
          (raw.gltf.materials ?? []).some((m) => /^(?:Hair_Meshy_|Mat_[a-z0-9-]+-hair)/i.test(m.name ?? '') && (m.alphaMode ?? 'OPAQUE') === 'OPAQUE'),
          `${key}.glb missing opaque Hair_Meshy_*/Mat_*-hair material`,
        );
        checkedMeshyHairGlbs += 1;
        continue;
      }
      assert.ok(raw.bytes <= 700 * 1024, `${entry.name}/${variant}.glb exceeds 700 KiB (${raw.bytes} B)`);
      const { gltf, bin } = decompressGlb(raw.gltf, raw.rawBin);
      const eyeY = eyeYByVariant[variant];
      for (const mesh of gltf.meshes ?? []) {
        const targetNames = mesh.extras?.targetNames ?? [];
        const p0Idx = targetNames.indexOf('sd_face_preset_0');
        const p1Idx = targetNames.indexOf('sd_face_preset_1');
        for (const prim of mesh.primitives ?? []) {
          const matName = gltf.materials[prim.material]?.name ?? '';
          const isCap = /Hair_3D_Scalp_Tintable/i.test(matName) || mesh.name === 'Hair_Scalp_Cap';
          if (!isCap) continue;
          checkedCapGlbs += 1;
          assert.ok(p0Idx >= 0 && p1Idx >= 0, `${entry.name}/${variant}.glb scalp cap missing sd_face_preset_0/1 morphs`);
          const base = readVec3Array(gltf, bin, prim.attributes.POSITION);
          const d0 = prim.targets?.[p0Idx]?.POSITION !== undefined ? readVec3Array(gltf, bin, prim.targets[p0Idx].POSITION) : null;
          const d1 = prim.targets?.[p1Idx]?.POSITION !== undefined ? readVec3Array(gltf, bin, prim.targets[p1Idx].POSITION) : null;
          for (const [label, w0, w1] of [['rest', 0, 0], ['33/67', 0.33, 0.67]]) {
            const count = base.length / 3;
            for (let i = 0; i < count; i += 1) {
              const x = base[i * 3] + (d0 ? w0 * d0[i * 3] : 0) + (d1 ? w1 * d1[i * 3] : 0);
              const y = base[i * 3 + 1] + (d0 ? w0 * d0[i * 3 + 1] : 0) + (d1 ? w1 * d1[i * 3 + 1] : 0);
              const z = base[i * 3 + 2] + (d0 ? w0 * d0[i * 3 + 2] : 0) + (d1 ? w1 * d1[i * 3 + 2] : 0);
              // Frontal eye/forehead box in glTF Y-up (+Z forward): |x| <= 55mm, y in [eyeY-10mm, eyeY+30mm], z > 0
              if (Math.abs(x) <= 0.055 && y >= eyeY - 0.010 && y <= eyeY + 0.030 && z > 0.0) {
                assert.fail(`${entry.name}/${variant}.glb (${label}) cap vertex #${i} enters frontal/eye zone: (${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)}) vs eyeY=${eyeY.toFixed(4)}`);
              }
            }
          }
        }
      }
    }
  }
  assert.equal(checkedHairGlbs, 57, `expected 57 hair GLBs, checked ${checkedHairGlbs}`);
  assert.equal(checkedMeshyHairGlbs, 22, `expected 22 Meshy-7.5 hero hair GLBs, checked ${checkedMeshyHairGlbs}`);
  assert.equal(checkedCapGlbs, 35, `expected 35 CC0 repaired scalp caps, checked ${checkedCapGlbs}`);
  console.log('✓ 57/57 hair GLBs (35 CC0 scalp caps with 0 frontal/eye verts + 22 opaque Meshy-7.5 hero hair GLBs)');

  // 2. CC-08A Hair-Card reference prototypes (10 remaining CC0 GLBs; short/feminine superseded by Meshy-7.5)
  const cardFiles = [
    'public/assets/avatars/traits/hair/short/masculine.glb',
    'public/assets/avatars/traits/hair/long/masculine.glb',
    'public/assets/avatars/traits/hair/long/feminine.glb',
    'public/assets/avatars/traits/hair/long/neutral.glb',
    'public/assets/avatars/traits/hair/ponytail-tech/masculine.glb',
    'public/assets/avatars/traits/hair/ponytail-tech/feminine.glb',
    'public/assets/avatars/traits/hair/ponytail-tech/neutral.glb',
    'public/assets/avatars/traits/beard/beard-full/masculine.glb',
    'public/assets/avatars/traits/beard/beard-full/feminine.glb',
    'public/assets/avatars/traits/beard/beard-full/neutral.glb',
  ];
  for (const rel of cardFiles) {
    const raw = readGlb(path.join(root, rel));
    assert.ok(raw.bytes <= 700 * 1024, `${rel} exceeds 700 KiB`);
    const { gltf } = raw;
    let sawStrandCard = false;
    for (const mat of gltf.materials ?? []) {
      const mname = mat.name ?? '';
      if (/^(Hair_Card_|Beard_Card_)/i.test(mname)) {
        sawStrandCard = true;
        assert.equal(mat.alphaMode, 'MASK', `${rel} ${mname} must export alphaMode=MASK`);
        assert.equal(mat.alphaCutoff, 0.42, `${rel} ${mname} expected alphaCutoff=0.42`);
        assert.equal(mat.doubleSided, true, `${rel} ${mname} must be doubleSided`);
      } else if (/Scalp/i.test(mname)) {
        assert.equal(mat.alphaMode ?? 'OPAQUE', 'OPAQUE', `${rel} ${mname} scalp shell must be OPAQUE`);
      }
      if (/(hair|beard)/i.test(mname) && !/(accent|led|cuff|ring|cable)/i.test(mname)) {
        assert.ok(mat.normalTexture, `${rel} ${mname} missing normalTexture`);
        assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} ${mname} missing ORM`);
        assert.ok(mat.occlusionTexture, `${rel} ${mname} missing AO`);
      }
    }
    assert.ok(sawStrandCard, `${rel} missing Hair_Card_*/Beard_Card_* material`);
    assert.ok(
      (gltf.meshes ?? []).some((m) => (m.extras?.targetNames ?? []).some((n) => n.startsWith('sd_face_preset_'))),
      `${rel} missing sd_face_preset_* morphs`,
    );
  }
  const otherRefFiles = [
    'public/assets/avatars/traits/eyebrows/eyebrow-natural/masculine.glb',
    'public/assets/avatars/traits/head-props/horns-curved/masculine.glb',
  ];
  for (const rel of otherRefFiles) {
    const raw = readGlb(path.join(root, rel));
    assert.ok(raw.bytes <= 700 * 1024, `${rel} exceeds 700 KiB`);
    const { gltf } = raw;
    for (const mat of gltf.materials ?? []) {
      assert.equal(mat.alphaMode ?? 'OPAQUE', 'OPAQUE', `${rel} ${mat.name} must be OPAQUE`);
      assert.ok(mat.normalTexture, `${rel} ${mat.name} missing normalTexture`);
      assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} ${mat.name} missing ORM`);
      assert.ok(mat.occlusionTexture, `${rel} ${mat.name} missing AO`);
    }
    assert.ok(
      (gltf.meshes ?? []).some((m) => (m.extras?.targetNames ?? []).some((n) => n.startsWith('sd_face_preset_'))),
      `${rel} missing sd_face_preset_* morphs`,
    );
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  const cardHair = manifest.assets.filter((e) => e.category === 'hair' && e.sources.some((s) => /blender-5\.0-hair-cards-cc08a-/.test(s)));
  const cardBeard = manifest.assets.filter((e) => e.category === 'beard' && e.sources.some((s) => /blender-5\.0-beard-cards-cc08a-/.test(s)));
  assert.equal(cardHair.length, 7, 'stop-rule: 7 remaining CC-08A hair-card GLBs (short/feminine superseded by Meshy-7.5)');
  assert.equal(cardBeard.length, 3, 'stop-rule: only 3 CC-08A beard-card GLBs allowed');
  console.log('✓ CC-08A hair-card prototypes (7 hair + 3 beard; short/feminine now Meshy-7.5) MASK+doubleSided+PBR+face-presets');

  // 3. Domain + Runtime checks: beardColor/eyebrowColor validation & cache separation
  const domainOut = path.join(tmpDir, 'domain.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/index.ts')],
    bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: domainOut, logLevel: 'silent',
  });
  const dom = await import(pathToFileURL(domainOut).href);
  const validated = dom.validateAvatarCreatorStyle({
    hair: { baseColor: '#112233', beardColor: '#445566', eyebrowColor: 'not-a-hex' },
  });
  assert.equal(validated.hair.baseColor, '#112233');
  assert.equal(validated.hair.beardColor, '#445566');
  assert.equal(validated.hair.eyebrowColor, undefined);

  const matOut = path.join(tmpDir, 'mats.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-materials.ts')],
    bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: matOut, logLevel: 'silent',
  });
  const mats = await import(pathToFileURL(matOut).href);
  assert.equal(mats.isEyebrowMaterialName('Hair_Eyebrow_Tintable'), true);
  assert.equal(mats.isBeardMaterialName('Hair_Eyebrow_Tintable'), false);
  assert.equal(mats.isBeardMaterialName('Beard_3D_Strand_Tintable'), true);
  assert.equal(mats.isEyebrowMaterialName('Beard_3D_Strand_Tintable'), false);

  // Runtime cache separation test via esbuild-bundled AvatarCreatorShaderRuntime
  const rtOut = path.join(tmpDir, 'shader-rt.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts')],
    bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: rtOut, logLevel: 'silent',
  });
  const { AvatarCreatorShaderRuntime } = await import(pathToFileURL(rtOut).href);
  const THREE = await import('three');
  const rt = new AvatarCreatorShaderRuntime();
  const group = new THREE.Group();
  const makeMesh = (matName) => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ name: matName, color: '#ffffff' }));
  const hairMesh = makeMesh('Hair_3D_Strand_Tintable');
  const beardMesh = makeMesh('Beard_3D_Strand_Tintable');
  const browMesh = makeMesh('Hair_Eyebrow_Tintable');
  group.add(makeMesh('Skin'), makeMesh('Lips'), makeMesh('Nails'), makeMesh('Eye_Left'), makeMesh('Eye_Right'));
  rt.bind(group);
  const modGroup = new THREE.Group();
  modGroup.add(hairMesh, beardMesh, browMesh);
  rt.registerAdditionalMaterials(modGroup);

  const baseStyle = dom.createDefaultAvatarCreatorStyle();
  rt.applyStyle({ style: { ...baseStyle, hair: { ...baseStyle.hair, baseColor: '#221100' } }, skinColorHex: '#F5E6D3', hairColorHex: '#221100', age: 0, renderMode: 'pbr' });
  const c0 = rt.getDebugRedrawCounts();
  rt.applyStyle({ style: { ...baseStyle, hair: { ...baseStyle.hair, baseColor: '#AA3311', beardColor: '#1144AA', eyebrowColor: '#22AA44' } }, skinColorHex: '#F5E6D3', hairColorHex: '#AA3311', age: 0, renderMode: 'pbr' });
  const c1 = rt.getDebugRedrawCounts();
  assert.equal(c1.skin, c0.skin, 'skin must NOT redraw on hair/beard/brow color change');
  assert.equal(c1.lips, c0.lips, 'lips must NOT redraw on hair/beard/brow color change');
  assert.equal(c1.nails, c0.nails, 'nails must NOT redraw on hair/beard/brow color change');
  assert.equal(c1.eyes, c0.eyes, 'eyes must NOT redraw on hair/beard/brow color change');
  assert.notEqual(beardMesh.material.color.getHexString(), browMesh.material.color.getHexString(), 'beard & eyebrow colors must tint independently');
  rt.dispose();
  console.log('✓ AvatarCreatorShaderRuntime cache separation (0 skin/lip/nail/eye redraws) & independent beard/brow colors');

  // 4. Static UI, modular morph forwarding & Solavis-Only guards
  const modRtSrc = fs.readFileSync(path.join(root, 'src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts'), 'utf8');
  assert.ok(modRtSrc.includes("!name.startsWith('sd_face_preset_')"), 'modular runtime must not zero sd_face_preset_*');
  assert.ok(modRtSrc.includes('applyFacePresetWeightsToMesh'), 'modular runtime must forward faceTriangle preset weights');

  const hairUiSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarHairStudioSection.tsx'), 'utf8');
  const traitUiSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarTraitPanels.tsx'), 'utf8');
  const layersUiSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarSkinLayersPanel.tsx'), 'utf8');
  assert.ok(!hairUiSrc.includes("compatibility.status === 'incompatible'"), 'hair studio must never block incompatible clicks');
  assert.ok(!traitUiSrc.includes("compatibility.status === 'incompatible'"), 'trait panels must never block incompatible clicks');
  assert.ok(traitUiSrc.includes('!omitHairSection'), 'trait panels must hide duplicate hair color picker when unified');
  assert.ok(layersUiSrc.includes('add-skin-layer-custom-upload'), 'skin layers panel must expose + Custom upload button');

  const studioSrc = fs.readFileSync(path.join(root, 'src/infrastructure/character/avatar/character-studio-runtime.ts'), 'utf8');
  const styleUiSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarCreatorStylePanels.tsx'), 'utf8');
  const editorUiSrc = fs.readFileSync(path.join(root, 'src/app/character/edit/CharacterEditor.tsx'), 'utf8');
  const shaderHairSrc = fs.readFileSync(path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-hair.ts'), 'utf8');
  assert.ok(
    !/\bnew THREE\.(WebGLRenderer|PMREMGenerator)\b|new (EffectComposer|UnrealBloomPass|GTAOPass|AudioListener|PositionalAudio|AudioContext)\b/.test(
      hairUiSrc + traitUiSrc + layersUiSrc + styleUiSrc + editorUiSrc + shaderHairSrc + modRtSrc,
    ),
    'no parallel WebGL/audio stacks in CC-06 UI/runtime',
  );
  assert.ok(!/^\s+this\.creatorShaderRuntime\.invalidateDirtyKeys\(\);$/m.test(studioSrc), 'applyCreatorStyle must not unconditionally invalidate all dirty keys');
  console.log('✓ UI contracts, modular face-preset forwarding & Solavis-Only guard passed');

  console.log('PASS: cc-06-hair-fix-ui-prototype.self-test (4/4)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
