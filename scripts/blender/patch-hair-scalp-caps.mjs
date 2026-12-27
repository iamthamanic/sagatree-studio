#!/usr/bin/env node
/**
 * patch-hair-scalp-caps.mjs — CC-06 Block A.1 surgical scalp-cap repair (pure Node + meshoptimizer).
 *
 * Opens the 44 non-prototype hair GLBs (skips `short/masculine.glb`), keeps the MakeHuman
 * artist hair primitive (and any data-cables extra) untouched, removes the old broken
 * `Hair_3D_Scalp_Tintable` primitive that covered foreheads/eyes, and appends the clean
 * repaired `Hair_Scalp_Cap` SkinnedMesh node bound to the target GLB's existing `head` joint
 * (reusing the target GLB's existing `Hair_3D_Scalp_Tintable` material index — zero texture bloat!).
 *
 * Run `node scripts/blender/compact-cc03-glbs.mjs` right after to re-compress and sync manifest/PROVENANCE.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';

const root = process.cwd();
const argv = process.argv.slice(2);
const capsIdx = argv.indexOf('--caps-dir');
if (capsIdx === -1 || !argv[capsIdx + 1]) {
  throw new Error('Usage: node scripts/blender/patch-hair-scalp-caps.mjs --caps-dir <dir>');
}
const capsDir = path.resolve(argv[capsIdx + 1]);
const hairRoot = path.join(root, 'public/assets/avatars/traits/hair');
const SHAVED_IDS = new Set(['warrior-mohawk', 'buzz-undercut']);
const SKIP_REL = new Set(['short/masculine.glb']);

const COMP_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_CNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const align4 = (n) => (n + 3) & ~3;

await MeshoptDecoder.ready;

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error(`Invalid GLB magic in ${filePath}`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = binOff + 8 <= buf.byteLength ? buf.readUInt32LE(binOff) : 0;
  const bin = binLen > 0 ? buf.subarray(binOff + 8, binOff + 8 + binLen) : Buffer.alloc(0);
  return { gltf, bin };
}

function writeGlb(filePath, gltf, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(jsonBuf.byteLength);
  const binPad = align4(bin.byteLength);
  const total = 12 + 8 + jsonPad + 8 + binPad;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonPad, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  for (let i = jsonBuf.byteLength; i < jsonPad; i += 1) out[20 + i] = 0x20;
  const bh = 20 + jsonPad;
  out.writeUInt32LE(binPad, bh);
  out.writeUInt32LE(0x004e4942, bh + 4);
  bin.copy(out, bh + 8);
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, filePath);
  return out.byteLength;
}

/** Decode EXT_meshopt_compression bufferViews into a clean uncompressed BIN buffer. */
function decompressGlb(gltf, bin) {
  const bvs = gltf.bufferViews ?? [];
  const hasMeshopt = bvs.some((bv) => bv.extensions?.EXT_meshopt_compression);
  if (!hasMeshopt) return { gltf, bin: Buffer.from(bin) };
  const chunks = [];
  let cursor = 0;
  const newBvs = bvs.map((bv) => {
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (!ext) {
      const start = bv.byteOffset ?? 0;
      const slice = bin.subarray(start, start + bv.byteLength);
      const off = cursor;
      const pad = align4(slice.byteLength) - slice.byteLength;
      chunks.push(slice);
      if (pad > 0) chunks.push(Buffer.alloc(pad));
      cursor += slice.byteLength + pad;
      const next = { ...bv, buffer: 0, byteOffset: off, byteLength: slice.byteLength };
      return next;
    }
    const target = new Uint8Array(ext.count * ext.byteStride);
    const src = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
    MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride, src, ext.mode, ext.filter);
    const off = cursor;
    const pad = align4(target.byteLength) - target.byteLength;
    chunks.push(Buffer.from(target));
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    cursor += target.byteLength + pad;
    const { extensions, ...rest } = bv;
    const nextExt = { ...extensions };
    delete nextExt.EXT_meshopt_compression;
    const next = { ...rest, buffer: 0, byteOffset: off, byteLength: target.byteLength };
    if (Object.keys(nextExt).length > 0) next.extensions = nextExt;
    return next;
  });
  const nextGltf = { ...gltf, bufferViews: newBvs, buffers: [{ byteLength: cursor }] };
  if (nextGltf.extensionsUsed) {
    nextGltf.extensionsUsed = nextGltf.extensionsUsed.filter((e) => e !== 'EXT_meshopt_compression');
    if (nextGltf.extensionsUsed.length === 0) delete nextGltf.extensionsUsed;
  }
  if (nextGltf.extensionsRequired) {
    nextGltf.extensionsRequired = nextGltf.extensionsRequired.filter((e) => e !== 'EXT_meshopt_compression');
    if (nextGltf.extensionsRequired.length === 0) delete nextGltf.extensionsRequired;
  }
  return { gltf: nextGltf, bin: Buffer.concat(chunks) };
}

function readAccessorBytes(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const cSize = COMP_SIZE[acc.componentType];
  const tCnt = TYPE_CNT[acc.type];
  const elemSize = cSize * tCnt;
  const out = Buffer.alloc(acc.count * elemSize);
  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const stride = bv.byteStride ?? elemSize;
    const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    for (let i = 0; i < acc.count; i += 1) {
      bin.copy(out, i * elemSize, base + i * stride, base + i * stride + elemSize);
    }
  }
  if (acc.sparse) {
    const sp = acc.sparse;
    const ibv = gltf.bufferViews[sp.indices.bufferView];
    const icSize = COMP_SIZE[sp.indices.componentType];
    const iBase = (ibv.byteOffset ?? 0) + (sp.indices.byteOffset ?? 0);
    const vbv = gltf.bufferViews[sp.values.bufferView];
    const vBase = (vbv.byteOffset ?? 0) + (sp.values.byteOffset ?? 0);
    for (let k = 0; k < sp.count; k += 1) {
      const targetIdx =
        icSize === 1
          ? bin.readUInt8(iBase + k)
          : icSize === 2
            ? bin.readUInt16LE(iBase + k * 2)
            : bin.readUInt32LE(iBase + k * 4);
      bin.copy(out, targetIdx * elemSize, vBase + k * elemSize, vBase + (k + 1) * elemSize);
    }
  }
  return { acc, bytes: out };
}

function appendAccessor(gltf, chunks, cursorRef, rawBytes, meta) {
  const off = cursorRef.val;
  const pad = align4(rawBytes.byteLength) - rawBytes.byteLength;
  chunks.push(rawBytes);
  if (pad > 0) chunks.push(Buffer.alloc(pad));
  cursorRef.val += rawBytes.byteLength + pad;
  const bvIdx = gltf.bufferViews.length;
  const bv = { buffer: 0, byteOffset: off, byteLength: rawBytes.byteLength };
  if (meta.target) bv.target = meta.target;
  gltf.bufferViews.push(bv);
  const accIdx = gltf.accessors.length;
  const acc = {
    bufferView: bvIdx,
    componentType: meta.componentType,
    count: meta.count,
    type: meta.type,
  };
  if (meta.min) acc.min = meta.min;
  if (meta.max) acc.max = meta.max;
  gltf.accessors.push(acc);
  return accIdx;
}

function patchOne(hairId, variant, glbPath) {
  const capKind = SHAVED_IDS.has(hairId) ? 'shaved' : 'full';
  const capPath = path.join(capsDir, `${variant}-${capKind}.glb`);
  if (!fs.existsSync(capPath)) throw new Error(`Missing repaired scalp cap: ${capPath}`);

  const rawTarget = readGlb(glbPath);
  const { gltf, bin } = decompressGlb(rawTarget.gltf, rawTarget.bin);
  const cap = readGlb(capPath);

  const skin = gltf.skins?.[0];
  if (!skin) throw new Error(`No skin in ${glbPath}`);
  const headJointIdx = skin.joints.findIndex((nodeIdx) => gltf.nodes[nodeIdx]?.name === 'head');
  if (headJointIdx < 0) throw new Error(`No 'head' joint in ${glbPath}`);

  // Reuse target GLB's existing Hair_3D_Scalp_Tintable material (zero duplicate textures!)
  const scalpMatIdx = (gltf.materials ?? []).findIndex((m) => /Hair_3D_Scalp_Tintable/i.test(m.name ?? ''));
  if (scalpMatIdx < 0) throw new Error(`Missing Hair_3D_Scalp_Tintable material in ${glbPath}`);

  // Remove old broken Hair_3D_Scalp_Tintable primitive(s)
  let removedOldCap = 0;
  for (const mesh of gltf.meshes ?? []) {
    const keep = [];
    for (const prim of mesh.primitives ?? []) {
      const mName = gltf.materials[prim.material]?.name ?? '';
      if (/Hair_3D_Scalp_Tintable/i.test(mName)) {
        removedOldCap += 1;
      } else {
        keep.push(prim);
      }
    }
    mesh.primitives = keep;
  }

  // Remove any previously patched Hair_Scalp_Cap node/mesh (idempotent)
  const capNodeIdxExisting = (gltf.nodes ?? []).findIndex((n) => n.name === 'Hair_Scalp_Cap');
  if (capNodeIdxExisting >= 0) {
    // Detach from parents and clear
    for (const n of gltf.nodes) {
      if (Array.isArray(n.children)) {
        n.children = n.children.filter((c) => c !== capNodeIdxExisting);
      }
    }
    for (const s of gltf.scenes ?? []) {
      if (Array.isArray(s.nodes)) {
        s.nodes = s.nodes.filter((c) => c !== capNodeIdxExisting);
      }
    }
    gltf.nodes[capNodeIdxExisting] = { name: 'Hair_Scalp_Cap_Removed' };
  }

  const capMeshSrc = cap.gltf.meshes[0];
  const capPrimSrc = capMeshSrc.primitives[0];
  const chunks = [bin];
  const pad0 = align4(bin.byteLength) - bin.byteLength;
  if (pad0 > 0) chunks.push(Buffer.alloc(pad0));
  const cursorRef = { val: bin.byteLength + pad0 };

  const newPrim = { attributes: {}, material: scalpMatIdx };
  if (capPrimSrc.mode !== undefined) newPrim.mode = capPrimSrc.mode;
  if (capPrimSrc.indices !== undefined) {
    const { acc, bytes } = readAccessorBytes(cap.gltf, cap.bin, capPrimSrc.indices);
    newPrim.indices = appendAccessor(gltf, chunks, cursorRef, bytes, {
      componentType: acc.componentType,
      count: acc.count,
      type: acc.type,
      target: 34963,
    });
  }

  for (const [sem, srcAccIdx] of Object.entries(capPrimSrc.attributes)) {
    const { acc, bytes } = readAccessorBytes(cap.gltf, cap.bin, srcAccIdx);
    if (sem === 'JOINTS_0') {
      const jBuf = Buffer.alloc(acc.count * 4 * 2);
      for (let i = 0; i < acc.count; i += 1) {
        jBuf.writeUInt16LE(headJointIdx, i * 8);
      }
      newPrim.attributes[sem] = appendAccessor(gltf, chunks, cursorRef, jBuf, {
        componentType: 5123, // UNSIGNED_SHORT
        count: acc.count,
        type: 'VEC4',
        target: 34962,
      });
    } else if (sem === 'WEIGHTS_0') {
      const wBuf = Buffer.alloc(acc.count * 4 * 4);
      for (let i = 0; i < acc.count; i += 1) {
        wBuf.writeFloatLE(1.0, i * 16);
      }
      newPrim.attributes[sem] = appendAccessor(gltf, chunks, cursorRef, wBuf, {
        componentType: 5126, // FLOAT
        count: acc.count,
        type: 'VEC4',
        target: 34962,
      });
    } else {
      newPrim.attributes[sem] = appendAccessor(gltf, chunks, cursorRef, bytes, {
        componentType: acc.componentType,
        count: acc.count,
        type: acc.type,
        min: acc.min,
        max: acc.max,
        target: 34962,
      });
    }
  }

  // Copy all morph targets (HEAD_MORPH_KEYS + sd_face_preset_* + forehead/brow morphs)
  if (Array.isArray(capPrimSrc.targets) && capPrimSrc.targets.length > 0) {
    newPrim.targets = capPrimSrc.targets.map((tObj) => {
      const outT = {};
      for (const [sem, srcAccIdx] of Object.entries(tObj)) {
        const { acc, bytes } = readAccessorBytes(cap.gltf, cap.bin, srcAccIdx);
        outT[sem] = appendAccessor(gltf, chunks, cursorRef, bytes, {
          componentType: acc.componentType,
          count: acc.count,
          type: acc.type,
          min: acc.min,
          max: acc.max,
        });
      }
      return outT;
    });
  }

  const newMeshIdx = gltf.meshes.length;
  const newMesh = {
    name: 'Hair_Scalp_Cap',
    primitives: [newPrim],
  };
  if (capMeshSrc.extras?.targetNames) {
    newMesh.extras = { targetNames: [...capMeshSrc.extras.targetNames] };
  }
  gltf.meshes.push(newMesh);

  const newNodeIdx = gltf.nodes.length;
  gltf.nodes.push({ name: 'Hair_Scalp_Cap', mesh: newMeshIdx, skin: 0 });
  const scene = gltf.scenes[gltf.scene ?? 0];
  const rigNodeIdx = (scene.nodes ?? []).find((idx) => gltf.nodes[idx]?.name === 'SagaTree_Master_Rig');
  if (rigNodeIdx !== undefined) {
    const rigNode = gltf.nodes[rigNodeIdx];
    rigNode.children = [...(rigNode.children ?? []), newNodeIdx];
  } else {
    scene.nodes = [...(scene.nodes ?? []), newNodeIdx];
  }

  const mergedBin = Buffer.concat(chunks);
  gltf.buffers = [{ byteLength: mergedBin.byteLength }];
  const outBytes = writeGlb(glbPath, gltf, mergedBin);
  console.log(`  [patched] ${hairId}/${variant}.glb (${capKind}, removedOld=${removedOldCap}, targets=${newPrim.targets?.length ?? 0}, ${(outBytes / 1024).toFixed(1)} KiB raw)`);
}

let count = 0;
for (const entry of fs.readdirSync(hairRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory()) continue;
  const hairId = entry.name;
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const rel = `${hairId}/${variant}.glb`;
    if (SKIP_REL.has(rel)) {
      console.log(`  [skip]    ${rel} (Block B stylized prototype)`);
      continue;
    }
    const p = path.join(hairRoot, rel);
    if (!fs.existsSync(p)) continue;
    patchOne(hairId, variant, p);
    count += 1;
  }
}
console.log(`Patched ${count} non-prototype hair GLBs with clean high-hairline scalp caps.`);
