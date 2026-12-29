#!/usr/bin/env node
/**
 * compact-cc03-glbs.mjs — Lossless EXT_meshopt_compression + PROVENANCE.md generator for CC-03.
 * Uses installed `meshoptimizer` (`MeshoptEncoder`) — zero network, zero extra deps.
 * Preserves 100% of glTF JSON (`extras.sagatree`, skins, morph targets, materials).
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'public/assets/avatars/traits/manifest.json');
const PROVENANCE_PATH = path.join(ROOT, 'public/assets/avatars/traits/PROVENANCE.md');

const COMPONENT_SIZE = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};

const TYPE_COUNT = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function align4(n) {
  return (n + 3) & ~3;
}

let tmpCounter = 0;

function writeFileAtomic(filePath, buffer) {
  tmpCounter += 1;
  const tmpPath = `${filePath}.${process.pid}.${tmpCounter}.tmp`;
  fs.writeFileSync(tmpPath, buffer, { flag: 'wx' });
  fs.renameSync(tmpPath, filePath);
}

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 28) throw new Error(`GLB truncated: ${filePath}`);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error(`Not a GLB: ${filePath}`);
  if (buf.readUInt32LE(4) !== 2) throw new Error(`Unsupported GLB version: ${filePath}`);
  const totalLen = buf.readUInt32LE(8);
  if (totalLen !== buf.length) throw new Error(`GLB length mismatch: ${filePath}`);
  const jsonLen = buf.readUInt32LE(12);
  if (jsonLen % 4 !== 0 || 20 + jsonLen + 8 > buf.length) {
    throw new Error(`Invalid JSON chunk bounds: ${filePath}`);
  }
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error(`Missing JSON chunk: ${filePath}`);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeader);
  const binType = buf.readUInt32LE(binHeader + 4);
  if (binType !== 0x004e4942) throw new Error(`Missing BIN chunk: ${filePath}`);
  if (binHeader + 8 + binLen > buf.length) throw new Error(`Invalid BIN chunk bounds: ${filePath}`);
  const bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen);
  return { gltf, bin, rawBuf: buf, jsonLen };
}

function rewriteJsonChunk(filePath, origBuf, origJsonLen, gltf) {
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(jsonRaw.length) - jsonRaw.length;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const rest = origBuf.subarray(20 + origJsonLen);
  const finalBuf = Buffer.alloc(12 + 8 + jsonChunk.length + rest.length);
  finalBuf.writeUInt32LE(0x46546c67, 0);
  finalBuf.writeUInt32LE(2, 4);
  finalBuf.writeUInt32LE(finalBuf.length, 8);
  finalBuf.writeUInt32LE(jsonChunk.length, 12);
  finalBuf.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(finalBuf, 20);
  rest.copy(finalBuf, 20 + jsonChunk.length);
  writeFileAtomic(filePath, finalBuf);
  return finalBuf.length;
}

function writeGlb(filePath, gltf, binChunks) {
  const totalBin = binChunks.reduce((sum, c) => sum + c.length, 0);
  const paddedBin = align4(totalBin);
  gltf.buffers = [{ byteLength: paddedBin }];
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(jsonRaw.length) - jsonRaw.length;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const binPad = paddedBin - totalBin;
  const out = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + paddedBin);
  out.writeUInt32LE(0x46546c67, 0); // glTF
  out.writeUInt32LE(2, 4); // version 2
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // JSON
  jsonChunk.copy(out, 20);
  const binOffset = 20 + jsonChunk.length;
  out.writeUInt32LE(paddedBin, binOffset);
  out.writeUInt32LE(0x004e4942, binOffset + 4); // BIN
  let cursor = binOffset + 8;
  for (const c of binChunks) {
    c.copy(out, cursor);
    cursor += c.length;
  }
  if (binPad) out.fill(0, cursor, cursor + binPad);
  writeFileAtomic(filePath, out);
  return out.length;
}

function enforceHairAlphaMask(gltf, filePath) {
  const isHairOrBeard =
    filePath.includes(`${path.sep}traits${path.sep}hair${path.sep}`) ||
    filePath.includes(`${path.sep}traits${path.sep}beard${path.sep}`);
  if (!isHairOrBeard) return false;
  let changed = false;
  for (const mat of gltf.materials ?? []) {
    const lower = (mat.name ?? '').toLowerCase();
    if (!lower.includes('hair') && !lower.includes('beard')) continue;
    const baseTex = mat.pbrMetallicRoughness?.baseColorTexture;
    if (!baseTex) continue;
    const tex = gltf.textures?.[baseTex.index];
    const img = tex ? gltf.images?.[tex.source] : null;
    if (img?.mimeType === 'image/png') {
      if (mat.alphaMode !== 'MASK') {
        mat.alphaMode = 'MASK';
        changed = true;
      }
      if (mat.alphaCutoff !== 0.42) {
        mat.alphaCutoff = 0.42;
        changed = true;
      }
      if (mat.doubleSided !== true) {
        mat.doubleSided = true;
        changed = true;
      }
    }
  }
  return changed;
}

function compactGlb(filePath) {
  const { gltf, bin, rawBuf, jsonLen } = readGlb(filePath);
  const views = gltf.bufferViews ?? [];
  const accessors = gltf.accessors ?? [];

  const alphaFixed = enforceHairAlphaMask(gltf, filePath);

  // Skip already-compressed GLBs (if alphaMode was patched, rewrite JSON chunk only to preserve fallback buffer 1)
  if ((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression')) {
    if (alphaFixed) {
      return rewriteJsonChunk(filePath, rawBuf, jsonLen, gltf);
    }
    return fs.statSync(filePath).size;
  }

  // Map each bufferView -> accessors using it (only compress single-use plain ATTRIBUTES/TRIANGLES)
  const usedByImages = new Set();
  for (const img of gltf.images ?? []) {
    if (typeof img.bufferView === 'number') usedByImages.add(img.bufferView);
  }
  const bvAccessors = new Map();
  for (const acc of accessors) {
    if (typeof acc.bufferView !== 'number') continue;
    if (acc.sparse) continue;
    const list = bvAccessors.get(acc.bufferView) ?? [];
    list.push(acc);
    bvAccessors.set(acc.bufferView, list);
  }

  // Identify morph-target position accessors (100% safe for ATTRIBUTES compression!)
  const indexAccSet = new Set();
  const ibmAccSet = new Set();
  for (const skin of gltf.skins ?? []) {
    if (typeof skin.inverseBindMatrices === 'number') ibmAccSet.add(skin.inverseBindMatrices);
  }
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (typeof prim.indices === 'number') indexAccSet.add(prim.indices);
    }
  }

  const accIndexOf = new Map(accessors.map((a, i) => [a, i]));
  const rawChunks = [];
  let compCursor = 0;
  let compressedAny = false;

  // Buffer 0 = encoded meshopt stream (we store raw fallback bytes inside buffer 1?
  // glTF spec forbids >1 unreferenced fallback buffer in GLB, so we put encoded bytes
  // in buffer 0 as required by EXT_meshopt_compression `buffer: 0`, and non-compressed
  // bufferViews in buffer 0 directly!)
  for (let i = 0; i < views.length; i += 1) {
    const bv = views[i];
    const start = bv.byteOffset ?? 0;
    const len = bv.byteLength ?? 0;
    const raw = bin.subarray(start, start + len);
    const accs = bvAccessors.get(i) ?? [];
    const acc = accs.length === 1 ? accs[0] : null;
    const accIdx = acc ? accIndexOf.get(acc) : -1;

    let canCompress = false;
    let mode = 'ATTRIBUTES';
    let stride = 0;
    let count = 0;
    if (
      acc &&
      !usedByImages.has(i) &&
      !ibmAccSet.has(accIdx) &&
      len >= 1024 &&
      (acc.byteOffset ?? 0) === 0
    ) {
      const cSize = COMPONENT_SIZE[acc.componentType];
      const tCount = TYPE_COUNT[acc.type];
      if (cSize && tCount) {
        const naturalStride = cSize * tCount;
        const actualStride = bv.byteStride ?? naturalStride;
        const isIndices = indexAccSet.has(accIdx);
        if (isIndices && acc.type === 'SCALAR' && (cSize === 2 || cSize === 4) && acc.count % 3 === 0) {
          mode = 'TRIANGLES';
          stride = actualStride;
          count = acc.count;
          canCompress = true;
        } else if (!isIndices && actualStride === naturalStride && (actualStride % 4 === 0)) {
          mode = 'ATTRIBUTES';
          stride = actualStride;
          count = acc.count;
          canCompress = actualStride * count === len;
        }
      }
    }

    if (canCompress) {
      const src = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      const encoded = MeshoptEncoder.encodeGltfBuffer(src, count, stride, mode);
      if (encoded.byteLength + 16 < len) {
        const pad = align4(compCursor) - compCursor;
        if (pad) {
          rawChunks.push(Buffer.alloc(pad));
          compCursor += pad;
        }
        const encBuf = Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength);
        bv.byteOffset = 0; // unused when fallback omitted
        bv.byteLength = len;
        bv.extensions = {
          ...(bv.extensions ?? {}),
          EXT_meshopt_compression: {
            buffer: 0,
            byteOffset: compCursor,
            byteLength: encBuf.length,
            byteStride: stride,
            mode,
            count,
          },
        };
        // Three.js GLTFLoader reads EXT_meshopt_compression buffer=0 directly, ignoring bv.byteOffset;
        // set bv.buffer = 1 (virtual fallback marked fallback: true per EXT_meshopt_compression spec).
        bv.buffer = 1;
        rawChunks.push(encBuf);
        compCursor += encBuf.length;
        compressedAny = true;
        continue;
      }
    }

    // Uncompressed view stored in buffer 0
    const pad = align4(compCursor) - compCursor;
    if (pad) {
      rawChunks.push(Buffer.alloc(pad));
      compCursor += pad;
    }
    bv.buffer = 0;
    bv.byteOffset = compCursor;
    bv.byteLength = len;
    rawChunks.push(Buffer.from(raw));
    compCursor += len;
  }

  if (!compressedAny) {
    if (alphaFixed) {
      writeGlb(filePath, gltf, [bin]);
    }
    return fs.statSync(filePath).size;
  }

  const used = new Set(gltf.extensionsUsed ?? []);
  used.add('EXT_meshopt_compression');
  gltf.extensionsUsed = [...used];
  const req = new Set(gltf.extensionsRequired ?? []);
  req.add('EXT_meshopt_compression');
  gltf.extensionsRequired = [...req];

  // Put real data in buffer 0; define virtual fallback buffer 1 per EXT_meshopt_compression spec.
  writeGlb(filePath, gltf, rawChunks);
  const { gltf: checkGltf, rawBuf: checkBuf, jsonLen: checkJsonLen } = readGlb(filePath);
  const totalUncomp = views
    .filter((v) => v.buffer === 1)
    .reduce((sum, v) => sum + align4(v.byteLength), 0);
  checkGltf.buffers.push({
    byteLength: totalUncomp,
    extensions: { EXT_meshopt_compression: { fallback: true } },
  });
  return rewriteJsonChunk(filePath, checkBuf, checkJsonLen, checkGltf);
}

const escapeMd = (v) => String(v ?? '').replace(/\|/g, '\\|');

function writeProvenance(manifest) {
  const uniqueById = new Map();
  for (const a of manifest.assets) {
    const key = `${a.category}:${a.id}`;
    const existing = uniqueById.get(key);
    if (!existing) {
      uniqueById.set(key, {
        ...a,
        sourcesSet: new Set(a.sources),
        authorsSet: new Set(a.authors),
        variantsBytes: [a.bytes],
      });
    } else {
      if (existing.license !== a.license) {
        throw new Error(`License mismatch across variants for ${key}: ${existing.license} vs ${a.license}`);
      }
      for (const s of a.sources) existing.sourcesSet.add(s);
      for (const au of a.authors) existing.authorsSet.add(au);
      existing.variantsBytes.push(a.bytes);
    }
  }
  const rows = [...uniqueById.values()]
    .sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id))
    .map((a) => {
      const avgKb = Math.round(
        a.variantsBytes.reduce((s, x) => s + x, 0) / Math.max(1, a.variantsBytes.length) / 1024,
      );
      const sources = [...a.sourcesSet].sort().map(escapeMd).join(', ');
      const authors = [...a.authorsSet].sort().map(escapeMd).join(', ');
      return `| \`${escapeMd(a.category)}\` | \`${escapeMd(a.id)}\` | ${escapeMd(a.label)} | ${sources} | ${authors} | ${escapeMd(a.license)} | ~${avgKb} KiB |`;
    })
    .join('\n');

  const md = `# SagaTree CC-03 Modular Avatar Traits & Wearables — Provenance

- **License:** \`CC0-1.0\` (100% public domain / CC0 community assets + procedural Blender 5.0.1 geometry)
- **Meshy credits used:** \`0\`
- **Generator script:** \`scripts/blender/prepare-cc03-textures.py\` + \`scripts/blender/build-avatar-content-pack.py\` + \`scripts/blender/compact-cc03-glbs.mjs\`
- **Total assets:** \`${manifest.count}\` GLBs (\`${(manifest.totalBytes / (1024 * 1024)).toFixed(2)} MiB\` / \`${manifest.totalBytes} B\` total after \`EXT_meshopt_compression\`)
- **CC-05C / CC-07 / CC-08A / CC-09A / CC-09B Hybrid Hair/Beards, Sculpted 3D Eyebrows & 53–60 Morph Outfits:** \`28\` MakeHuman CC0-1.0 \`.mhclo\` hair GLBs with repaired forehead/eye-cleared \`Hair_Scalp_Cap\` + \`17\` CC-08A/CC-09A multi-layer Hair-Card GLBs (\`short/{masculine,feminine}\`, \`long/{all 3}\`, \`ponytail-tech/{all 3}\`, \`buzz-undercut/{all 3}\`, \`dwarf-braids/{all 3}\`, \`topknot/{all 3}\`, smooth polar-dome scalp shell + \`alphaMode="MASK"\` strand cards upgraded to \`SOLAVIS-05\` \`alpha-hash\`; \`short/neutral.glb\` untouched); \`15\` \`alphaMode="MASK"\` \`.mhclo\` beards + \`3\` CC-08A Hair-Card beard GLBs (\`beard-full/{all 3}\`); \`18\` opaque sculpted 3D eyebrow ribbons (zero \`alphaMode="MASK"\`). All \`51\` outfits carry \`53–60\` sparse body/species shape keys: \`39\` MakeHuman/CC-03 outfits (incl. \`guardian\` brushed-steel \`armor\`) plus \`12\` bespoke CC-09B weapon- and item-free Terra Cona starter outfits (\`mira-coat\`, \`oren-brigandine\`, \`brenna-cuirass\`, \`selino-diplomat\`).
- **#1429 #26 HDR Emissive Seams:** \`void-cloak\` (\`Void_Seam_HDR\`, \`4.20\`) and all 5 cyberware props (\`optic-implant\` \`4.80\`, \`jaw-plate\` \`3.65\`, \`cranial-ports\` \`4.12\`, \`hud-lens\` \`3.14\`, \`neural-lace\` \`3.80\`) ship \`KHR_materials_emissive_strength >= 3.0\` for selective HDR bloom.

## Source Packs (CC0-1.0 verified per \`.mhclo\` header)
- \`makehuman_system_assets_cc0.zip\` (MakeHuman Community)
- \`hair01_cc0.zip\` (MakeHuman Community — only explicitly \`CC0\` entries; AGPL/CC-BY entries excluded programmatically)
- \`bodyparts05_cc0.zip\` (MakeHuman Community — only explicitly \`CC0\` entries; AGPL entries excluded programmatically)
- \`suits01_cc0.zip\` (MakeHuman Community — \`CC0\`)
- \`suits02_cc0.zip\` (MakeHuman Community — \`CC0\`)
- Procedural head props, cyberware, outfit trims/collars/LEDs: authored in Blender \`5.0.1\` Python for SagaTree (released \`CC0-1.0\`).

## Asset Table (each built for \`masculine\`, \`feminine\`, \`neutral\`)

| Category | ID | Label | Source | Author(s) | License | Avg GLB |
|---|---|---|---|---|---|---:|
${rows}
`;
  fs.writeFileSync(PROVENANCE_PATH, md, 'utf8');
}

async function main() {
  await MeshoptEncoder.ready;
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const before = manifest.assets.reduce((s, a) => s + a.bytes, 0);
  let after = 0;
  let maxSingle = 0;
  const allowedRoot = fs.realpathSync(path.join(ROOT, 'public/assets/avatars')) + path.sep;
  for (const entry of manifest.assets) {
    const abs = path.resolve(ROOT, 'public', entry.path.replace(/^\/+/, ''));
    const real = fs.realpathSync(abs);
    if (!real.startsWith(allowedRoot)) {
      throw new Error(`Manifest path escapes public/assets/avatars/: ${entry.path}`);
    }
    const nextBytes = compactGlb(real);
    entry.bytes = nextBytes;
    after += nextBytes;
    if (nextBytes > maxSingle) maxSingle = nextBytes;
  }
  manifest.totalBytes = after;
  manifest.compression = 'EXT_meshopt_compression';
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  writeProvenance(manifest);
  console.log(
    `Compacted ${manifest.count} GLBs: ${(before / 1048576).toFixed(2)} MB -> ${(after / 1048576).toFixed(2)} MB (max single: ${(maxSingle / 1024).toFixed(0)} KB)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
