#!/usr/bin/env node
/**
 * decode-glb-meshopt.mjs — Lossless EXT_meshopt_compression GLB decoder for Blender 5.0 verification.
 * Uses installed `meshoptimizer` (`MeshoptDecoder`) — zero network, zero extra deps.
 * Preserves 100% of glTF JSON (`extras.sagatree`, skins, morph targets, materials) as standard uncompressed GLB.
 *
 * Usage:
 *   node scripts/blender/decode-glb-meshopt.mjs <input.glb> <output.glb>
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('Usage: decode-glb-meshopt.mjs <input.glb> <output.glb>');
  process.exit(2);
}

await MeshoptDecoder.ready;

const buf = fs.readFileSync(inPath);
if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) {
  throw new Error(`Not a valid GLB file: ${inPath}`);
}
if (buf.readUInt32LE(4) !== 2) {
  throw new Error(`Unsupported glTF version in ${inPath}`);
}
const jsonLen = buf.readUInt32LE(12);
if (buf.readUInt32LE(16) !== 0x4e4f534a || 20 + jsonLen > buf.length) {
  throw new Error(`Invalid JSON chunk in ${inPath}`);
}
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binHeaderOff = 20 + jsonLen;
let srcBin = Buffer.alloc(0);
if (binHeaderOff < buf.length) {
  if (binHeaderOff + 8 > buf.length || buf.readUInt32LE(binHeaderOff + 4) !== 0x004e4942) {
    throw new Error(`Invalid BIN chunk in ${inPath}`);
  }
  const binLen = buf.readUInt32LE(binHeaderOff);
  const binDataStart = binHeaderOff + 8;
  if (binDataStart + binLen > buf.length) {
    throw new Error(`Truncated BIN chunk in ${inPath}`);
  }
  srcBin = buf.subarray(binDataStart, binDataStart + binLen);
}

const hasMeshopt = (json.bufferViews ?? []).some(
  (bv) => bv?.extensions?.EXT_meshopt_compression,
);
if (!hasMeshopt) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
  process.exit(0);
}

const chunks = [];
let cursor = 0;

for (const bv of json.bufferViews ?? []) {
  const ext = bv?.extensions?.EXT_meshopt_compression;
  if (ext) {
    if ((ext.buffer ?? 0) !== 0) {
      throw new Error(`Unsupported external buffer index ${ext.buffer} in EXT_meshopt_compression`);
    }
    const src = new Uint8Array(
      srcBin.buffer,
      srcBin.byteOffset + (ext.byteOffset ?? 0),
      ext.byteLength,
    );
    const decoded = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      decoded,
      ext.count,
      ext.byteStride,
      src,
      ext.mode,
      ext.filter ?? 'NONE',
    );
    const pad = (4 - (decoded.byteLength % 4)) % 4;
    bv.buffer = 0;
    bv.byteOffset = cursor;
    bv.byteLength = decoded.byteLength;
    delete bv.extensions.EXT_meshopt_compression;
    if (Object.keys(bv.extensions).length === 0) delete bv.extensions;
    chunks.push(Buffer.from(decoded.buffer, decoded.byteOffset, decoded.byteLength));
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    cursor += decoded.byteLength + pad;
  } else {
    if ((bv.buffer ?? 0) !== 0) {
      throw new Error(`Unsupported external buffer index ${bv.buffer} in bufferView`);
    }
    const raw = srcBin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const pad = (4 - (raw.byteLength % 4)) % 4;
    bv.buffer = 0;
    bv.byteOffset = cursor;
    chunks.push(Buffer.from(raw));
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    cursor += raw.byteLength + pad;
  }
}

for (const key of ['extensionsUsed', 'extensionsRequired']) {
  if (Array.isArray(json[key])) {
    json[key] = json[key].filter((e) => e !== 'EXT_meshopt_compression');
    if (json[key].length === 0) delete json[key];
  }
}

const outBin = Buffer.concat(chunks);
if (!Array.isArray(json.buffers) || json.buffers.length === 0) {
  json.buffers = [{ byteLength: outBin.byteLength }];
} else {
  json.buffers[0] = { byteLength: outBin.byteLength };
}

let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
const jPad = (4 - (jsonBuf.byteLength % 4)) % 4;
if (jPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + outBin.byteLength;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);

const jHdr = Buffer.alloc(8);
jHdr.writeUInt32LE(jsonBuf.byteLength, 0);
jHdr.writeUInt32LE(0x4e4f534a, 4);

const bHdr = Buffer.alloc(8);
bHdr.writeUInt32LE(outBin.byteLength, 0);
bHdr.writeUInt32LE(0x004e4942, 4);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, Buffer.concat([header, jHdr, jsonBuf, bHdr, outBin]));
