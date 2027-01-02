#!/usr/bin/env node
/**
 * compact-bbb-glbs.mjs — Lossless EXT_meshopt_compression + manifest/PROVENANCE generator
 * for BBB-Engine modular kit GLBs (#1569).
 * Location: scripts/blender/compact-bbb-glbs.mjs
 *
 * Uses installed `meshoptimizer` (`MeshoptEncoder`) with atomic writes and path confinement.
 * Preserves `asset.extras.sagatree.bbb` and POSITION accessor min/max verbatim.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { MeshoptEncoder } from 'meshoptimizer';

const ROOT = process.cwd();
const DEFAULT_KIT_DIR = path.join(ROOT, 'public/assets/bbb/euro-pilot');

const COMPONENT_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function align4(n) {
  return (n + 3) & ~3;
}

let tmpCounter = 0;

function writeFileAtomic(filePath, buffer) {
  tmpCounter += 1;
  const tmpPath = `${filePath}.${process.pid}.${tmpCounter}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer, { flag: 'wx' });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 28) throw new Error(`GLB truncated: ${filePath}`);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`Not a GLB: ${filePath}`);
  if (buf.readUInt32LE(4) !== 2) throw new Error(`Unsupported GLB version: ${filePath}`);
  if (buf.readUInt32LE(8) !== buf.length) throw new Error(`GLB length mismatch: ${filePath}`);
  const jsonLen = buf.readUInt32LE(12);
  if (jsonLen % 4 !== 0 || 20 + jsonLen + 8 > buf.length) throw new Error(`Invalid JSON chunk: ${filePath}`);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error(`Missing JSON chunk: ${filePath}`);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeader);
  if (buf.readUInt32LE(binHeader + 4) !== 0x004e4942) throw new Error(`Missing BIN chunk: ${filePath}`);
  if (binHeader + 8 + binLen > buf.length) throw new Error(`Invalid BIN chunk: ${filePath}`);
  const bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen);
  return { gltf, bin };
}

function writeGlb(filePath, gltf, binChunks) {
  const totalBin = binChunks.reduce((sum, c) => sum + c.length, 0);
  const paddedBin = align4(totalBin);
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(jsonRaw.length) - jsonRaw.length;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const binPad = paddedBin - totalBin;
  const out = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + paddedBin);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(out, 20);
  const binOffset = 20 + jsonChunk.length;
  out.writeUInt32LE(paddedBin, binOffset);
  out.writeUInt32LE(0x004e4942, binOffset + 4);
  let cursor = binOffset + 8;
  for (const c of binChunks) {
    c.copy(out, cursor);
    cursor += c.length;
  }
  if (binPad) out.fill(0, cursor, cursor + binPad);
  writeFileAtomic(filePath, out);
  return out.length;
}

function compactGlb(filePath) {
  const { gltf, bin } = readGlb(filePath);
  if ((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression')) {
    return { bytes: fs.statSync(filePath).size, extras: gltf.asset?.extras?.sagatree?.bbb };
  }

  const views = gltf.bufferViews ?? [];
  const accessors = gltf.accessors ?? [];
  const usedByImages = new Set(
    (gltf.images ?? []).map((img) => img.bufferView).filter((v) => typeof v === 'number'),
  );
  const bvAccessors = new Map();
  const bvShared = new Set();
  for (const acc of accessors) {
    if (acc.sparse) {
      if (typeof acc.bufferView === 'number') bvShared.add(acc.bufferView);
      continue;
    }
    if (typeof acc.bufferView !== 'number') continue;
    const list = bvAccessors.get(acc.bufferView) ?? [];
    list.push(acc);
    bvAccessors.set(acc.bufferView, list);
  }

  const indexAccSet = new Set();
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (typeof prim.indices === 'number') indexAccSet.add(prim.indices);
    }
  }
  const accIndexOf = new Map(accessors.map((a, i) => [a, i]));
  const rawChunks = [];
  let compCursor = 0;
  let fallbackCursor = 0;
  let compressedAny = false;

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
    if (acc && !bvShared.has(i) && !usedByImages.has(i) && len >= 1024 && (acc.byteOffset ?? 0) === 0) {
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
        } else if (!isIndices && actualStride === naturalStride && actualStride % 4 === 0) {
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
        bv.byteOffset = fallbackCursor;
        bv.byteLength = len;
        fallbackCursor += align4(len);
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
        bv.buffer = 1;
        rawChunks.push(encBuf);
        compCursor += encBuf.length;
        compressedAny = true;
        continue;
      }
    }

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
    return { bytes: fs.statSync(filePath).size, extras: gltf.asset?.extras?.sagatree?.bbb };
  }

  gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), 'EXT_meshopt_compression'])];
  gltf.extensionsRequired = [...new Set([...(gltf.extensionsRequired ?? []), 'EXT_meshopt_compression'])];
  gltf.buffers = [
    { byteLength: compCursor },
    { byteLength: fallbackCursor, extensions: { EXT_meshopt_compression: { fallback: true } } },
  ];
  const bytes = writeGlb(filePath, gltf, rawChunks);
  return { bytes, extras: gltf.asset?.extras?.sagatree?.bbb };
}

function resolveKitDir() {
  const idx = process.argv.indexOf('--kit-dir');
  if (idx < 0) return DEFAULT_KIT_DIR;
  const raw = process.argv[idx + 1];
  if (!raw || raw.startsWith('-')) throw new Error('--kit-dir requires a path under public/assets/bbb/');
  const allowedRoot = fs.realpathSync(path.join(ROOT, 'public/assets/bbb')) + path.sep;
  const resolved = fs.realpathSync(path.resolve(ROOT, raw));
  if (!resolved.startsWith(allowedRoot)) {
    throw new Error(`--kit-dir escapes public/assets/bbb/: ${raw}`);
  }
  return resolved;
}

async function main() {
  await MeshoptEncoder.ready;
  const kitDir = resolveKitDir();
  const allowedRoot = fs.realpathSync(kitDir) + path.sep;
  const lod0Dir = path.join(kitDir, 'lod0');
  const lod1Dir = path.join(kitDir, 'lod1');
  if (!fs.existsSync(lod0Dir) || !fs.existsSync(lod1Dir)) {
    throw new Error(`Missing lod0/ or lod1/ under ${kitDir}`);
  }

  const pieceFiles = fs.readdirSync(lod0Dir).filter((f) => f.endsWith('.glb')).sort();
  if (pieceFiles.length === 0) throw new Error(`No GLB files in ${lod0Dir}`);

  const manifestPath = path.join(kitDir, 'manifest.json');
  const existingCalibration = new Map();
  if (fs.existsSync(manifestPath)) {
    const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const p of prev.pieces ?? []) {
      if (p?.pieceId && p.materialCalibration) {
        existingCalibration.set(p.pieceId, p.materialCalibration);
      }
    }
  }

  const relBase = path.relative(path.join(ROOT, 'public'), kitDir).split(path.sep).join('/');
  const pieces = [];
  let totalBytes = 0;

  for (const file of pieceFiles) {
    const pieceId = file.replace(/\.glb$/, '');
    const p0 = fs.realpathSync(path.join(lod0Dir, file));
    const p1 = fs.realpathSync(path.join(lod1Dir, file));
    if (!p0.startsWith(allowedRoot) || !p1.startsWith(allowedRoot)) {
      throw new Error(`Path escapes kit directory: ${file}`);
    }
    const before0 = fs.statSync(p0).size;
    const before1 = fs.statSync(p1).size;
    const r0 = compactGlb(p0);
    const r1 = compactGlb(p1);
    if (!r0.extras || !r1.extras) {
      throw new Error(`Missing asset.extras.sagatree.bbb in ${file}`);
    }
    const qaPath = path.join(kitDir, `${pieceId}.qa.json`);
    const qa = fs.existsSync(qaPath) ? JSON.parse(fs.readFileSync(qaPath, 'utf8')) : null;
    totalBytes += r0.bytes + r1.bytes;
    pieces.push({
      pieceId,
      kitId: r0.extras.kitId,
      category: r0.extras.category,
      nominalSizeM: r0.extras.nominalSizeM,
      footprintUnits: r0.extras.footprintUnits,
      pivotRule: r0.extras.pivotRule,
      measuredMaxErrorMm: Math.max(r0.extras.measuredMaxErrorMm, r1.extras.measuredMaxErrorMm),
      lod0Path: `/${relBase}/lod0/${file}`,
      lod1Path: `/${relBase}/lod1/${file}`,
      lod0Bytes: r0.bytes,
      lod1Bytes: r1.bytes,
      lod0Tris: r0.extras.lods.lod0Tris,
      lod1Tris: r1.extras.lods.lod1Tris,
      sockets: r0.extras.sockets,
      materialZones: r0.extras.materialZones,
      materialCalibration: qa?.materialCalibration ?? existingCalibration.get(pieceId) ?? null,
      provenance: r0.extras.provenance,
      license: 'Meshy-Generated-Commercial',
    });
    console.log(
      `[bbb-compact] ${pieceId}: lod0 ${(before0 / 1024).toFixed(1)}->${(r0.bytes / 1024).toFixed(1)} KiB, ` +
        `lod1 ${(before1 / 1024).toFixed(1)}->${(r1.bytes / 1024).toFixed(1)} KiB, err=${Math.max(r0.extras.measuredMaxErrorMm, r1.extras.measuredMaxErrorMm).toFixed(4)}mm`,
    );
    if (fs.existsSync(qaPath)) fs.unlinkSync(qaPath);
  }

  const manifest = {
    schemaVersion: 'SagaTreeBbbKitManifestV1',
    kitId: pieces[0].kitId,
    compression: 'EXT_meshopt_compression',
    license: 'Meshy-Generated-Commercial',
    pieceCount: pieces.length,
    totalGlbFiles: pieces.length * 2,
    totalBytes,
    pieces,
  };
  writeFileAtomic(path.join(kitDir, 'manifest.json'), Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));

  const rows = pieces
    .map(
      (p) =>
        `| \`${p.pieceId}\` | \`${p.category}\` | \`${p.nominalSizeM.join('×')} m\` | \`${p.pivotRule}\` | \`${p.measuredMaxErrorMm.toFixed(4)} mm\` | \`${p.lod0Tris}\` / \`${p.lod1Tris}\` | \`${(p.lod0Bytes / 1024).toFixed(1)}\` / \`${(p.lod1Bytes / 1024).toFixed(1)} KiB\` |`,
    )
    .join('\n');
  const provenance = `# BBB-Engine Euro-Pilot Kit — Provenance

- **Kit ID:** \`${manifest.kitId}\`
- **Issue:** \`#1569\` (BBB-Engine Wave 1)
- **License:** \`Meshy-Generated-Commercial\` (pre-generated Meshy 7.5 assets; \`0\` new Meshy credits spent in this PR)
- **Pipeline:** \`scripts/blender/fit_modular_kit_piece.py\` (Blender 5.0.1, \`< 1.0 mm\` snap, matte PBR clamp, dual-LOD export) + \`scripts/blender/compact-bbb-glbs.mjs\` (\`EXT_meshopt_compression\`)
- **Totals:** \`${manifest.pieceCount}\` modular pieces (\`${manifest.totalGlbFiles}\` GLBs: \`lod0\` + \`lod1\`), \`${(totalBytes / 1048576).toFixed(2)} MiB\` (\`${totalBytes}\` B)

| Piece ID | Category | Nominal (W×H×D) | Pivot Rule | Max Error | Tris (LOD0/LOD1) | Size (LOD0/LOD1) |
| --- | --- | --- | --- | ---: | ---: | ---: |
${rows}
`;
  writeFileAtomic(path.join(kitDir, 'PROVENANCE.md'), Buffer.from(provenance, 'utf8'));
  console.log(`[bbb-compact] Wrote manifest.json & PROVENANCE.md (${pieces.length} pieces, ${(totalBytes / 1048576).toFixed(2)} MiB).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
