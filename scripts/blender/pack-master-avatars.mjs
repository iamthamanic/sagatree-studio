#!/usr/bin/env node
/**
 * pack-master-avatars — Pack Blender CC-01 raw GLBs into VRM 1.0 + face-anchors + inventory.
 * 0 Meshy credits. Offline authoring only.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { NodeIO } from '@gltf-transform/core';
import { packAvatarVrm1 } from '../lib/avatar-vrm-pack.mjs';
import { encodeGlbFromJsonDocument } from '../lib/gltf-transform-vrm1-extension.mjs';

const ALLOWED_VARIANTS = ['masculine', 'feminine', 'neutral'];

function parseArgs(argv) {
  const args = { workDir: null, outDir: null, variants: [...ALLOWED_VARIANTS] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--work-dir') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('Missing value for --work-dir');
      args.workDir = resolve(val);
    } else if (a === '--out-dir') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('Missing value for --out-dir');
      args.outDir = resolve(val);
    } else if (a === '--variants') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('Missing value for --variants');
      args.variants = val.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  if (!args.workDir || !args.outDir) {
    throw new Error('Usage: node scripts/blender/pack-master-avatars.mjs --work-dir <dir> --out-dir <dir>');
  }
  for (const v of args.variants) {
    if (!ALLOWED_VARIANTS.includes(v)) {
      throw new Error(`Invalid variant "${v}". Allowed: ${ALLOWED_VARIANTS.join(', ')}`);
    }
  }
  return args;
}

const ARKIT_52 = [
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeLookUpLeft', 'eyeLookUpRight', 'eyeSquintLeft', 'eyeSquintRight',
  'eyeWideLeft', 'eyeWideRight',
  'jawForward', 'jawLeft', 'jawOpen', 'jawRight',
  'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight', 'mouthFrownLeft', 'mouthFrownRight',
  'mouthFunnel', 'mouthLeft', 'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight',
  'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthStretchLeft', 'mouthStretchRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight',
  'noseSneerLeft', 'noseSneerRight',
  'tongueOut',
];

function computeClosestTriangleAnchor(positions, indices, target, nodeIdentity, primitiveIndex) {
  let bestTri = 0;
  let bestDistSq = Infinity;
  let bestBary = { u: 1, v: 0, w: 0 };
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(positions.length / 9);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const x0 = positions[i0 * 3], y0 = positions[i0 * 3 + 1], z0 = positions[i0 * 3 + 2];
    const x1 = positions[i1 * 3], y1 = positions[i1 * 3 + 1], z1 = positions[i1 * 3 + 2];
    const x2 = positions[i2 * 3], y2 = positions[i2 * 3 + 1], z2 = positions[i2 * 3 + 2];
    // Test triangle vertices (fast, exact on-surface barycentric anchors)
    const d0 = (x0 - target[0]) ** 2 + (y0 - target[1]) ** 2 + (z0 - target[2]) ** 2;
    if (d0 < bestDistSq) { bestDistSq = d0; bestTri = t; bestBary = { u: 1, v: 0, w: 0 }; }
    const d1 = (x1 - target[0]) ** 2 + (y1 - target[1]) ** 2 + (z1 - target[2]) ** 2;
    if (d1 < bestDistSq) { bestDistSq = d1; bestTri = t; bestBary = { u: 0, v: 1, w: 0 }; }
    const d2 = (x2 - target[0]) ** 2 + (y2 - target[1]) ** 2 + (z2 - target[2]) ** 2;
    if (d2 < bestDistSq) { bestDistSq = d2; bestTri = t; bestBary = { u: 0, v: 0, w: 1 }; }
  }
  return { nodeIdentity, primitiveIndex, triangleIndex: bestTri, barycentric: bestBary };
}

async function buildFaceAnchorsFromGlb(glbPath) {
  const io = new NodeIO();
  const doc = await io.read(glbPath);
  const root = doc.getRoot();
  const mesh = root.listMeshes().find((m) => m.getName() === 'Body_Base') ?? root.listMeshes()[0];
  if (!mesh) throw new Error(`No Body_Base mesh in ${glbPath}`);
  const prims = mesh.listPrimitives();
  // Skin primitive is index 0 (largest vertex count)
  let skinPrimIdx = 0;
  let maxVerts = -1;
  for (let i = 0; i < prims.length; i += 1) {
    const pos = prims[i].getAttribute('POSITION');
    if (pos && pos.getCount() > maxVerts) {
      maxVerts = pos.getCount();
      skinPrimIdx = i;
    }
  }
  const skinPrim = prims[skinPrimIdx];
  const positions = skinPrim.getAttribute('POSITION').getArray();
  const indices = skinPrim.getIndices()?.getArray() ?? null;

  // Estimate head bounding box in glTF Y-up (+Z forward) coordinates
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i + 1] > maxY) maxY = positions[i + 1];
    if (positions[i + 1] < minY) minY = positions[i + 1];
  }
  const h = maxY - minY;
  // Find front-most nose tip point near midline in upper head band
  let noseTip = [0, minY + h * 0.895, 0.14];
  let bestNoseZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (Math.abs(x) < 0.015 && y > minY + h * 0.86 && y < minY + h * 0.93 && z > bestNoseZ) {
      bestNoseZ = z;
      noseTip = [x, y, z];
    }
  }
  const eyeY = noseTip[1] + 0.036;
  const browY = eyeY + 0.024;
  const mouthY = noseTip[1] - 0.042;
  const chinY = mouthY - 0.044;
  const foreheadY = browY + 0.048;
  const zFront = noseTip[2] - 0.015;

  // Note: in glTF Y-up facing +Z, character's LEFT is +X.
  const targets = {
    mouthUpper: [0, mouthY + 0.008, zFront],
    mouthLower: [0, mouthY - 0.01, zFront],
    mouthCornerLeft: [0.026, mouthY, zFront - 0.012],
    mouthCornerRight: [-0.026, mouthY, zFront - 0.012],
    eyeLeftInner: [0.016, eyeY, zFront - 0.01],
    eyeLeftOuter: [0.047, eyeY, zFront - 0.022],
    eyeLeftUpper: [0.032, eyeY + 0.008, zFront - 0.014],
    eyeLeftLower: [0.032, eyeY - 0.007, zFront - 0.014],
    eyeRightInner: [-0.016, eyeY, zFront - 0.01],
    eyeRightOuter: [-0.047, eyeY, zFront - 0.022],
    eyeRightUpper: [-0.032, eyeY + 0.008, zFront - 0.014],
    eyeRightLower: [-0.032, eyeY - 0.007, zFront - 0.014],
    browLeftInner: [0.014, browY, zFront - 0.008],
    browLeftOuter: [0.052, browY - 0.003, zFront - 0.022],
    browLeftCenter: [0.034, browY + 0.004, zFront - 0.012],
    browRightInner: [-0.014, browY, zFront - 0.008],
    browRightOuter: [-0.052, browY - 0.003, zFront - 0.022],
    browRightCenter: [-0.034, browY + 0.004, zFront - 0.012],
    noseTip,
    chin: [0, chinY, zFront - 0.012],
    forehead: [0, foreheadY, zFront - 0.008],
  };

  const anchors = {};
  for (const [key, pt] of Object.entries(targets)) {
    anchors[key] = computeClosestTriangleAnchor(positions, indices, pt, 'Body_Base', skinPrimIdx);
  }
  return {
    contractVersion: 'SagaTreeFaceAnchorsV1',
    anchors,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.outDir, { recursive: true });
  const results = [];

  for (const variant of args.variants) {
    const rawGlb = join(args.workDir, `sagatree-master-${variant}-v1.raw.glb`);
    if (!existsSync(rawGlb)) throw new Error(`Missing raw GLB: ${rawGlb}`);

    // Verify all 52 ARKit morph targets actually exist on Body_Base and enforce alphaMode: MASK on Underwear_Garment.
    const io = new NodeIO();
    const preDoc = await io.readAsJSON(rawGlb);
    const bodyMesh = (preDoc.json.meshes || []).find((m) => m?.name === 'Body_Base');
    const targetNames = new Set(Array.isArray(bodyMesh?.extras?.targetNames) ? bodyMesh.extras.targetNames : []);
    const missingArkit = ARKIT_52.filter((ch) => !targetNames.has(ch));
    if (missingArkit.length > 0) {
      throw new Error(`Missing ARKit targets on Body_Base for ${variant}: ${missingArkit.join(', ')}`);
    }
    let patchedMaterials = false;
    for (const mat of preDoc.json.materials || []) {
      if (mat?.name === 'Underwear_Garment' && (mat.alphaMode && mat.alphaMode !== 'OPAQUE' || mat.alphaCutoff !== undefined)) {
        mat.alphaMode = 'OPAQUE';
        delete mat.alphaCutoff;
        patchedMaterials = true;
      }
      if (mat?.name === 'Eyelashes' && mat.pbrMetallicRoughness?.baseColorTexture) {
        if (mat.alphaMode !== 'MASK' || mat.alphaCutoff !== 0.35 || mat.doubleSided !== true) {
          mat.alphaMode = 'MASK';
          mat.alphaCutoff = 0.35;
          mat.doubleSided = true;
          patchedMaterials = true;
        }
      }
    }
    const preparedGlb = patchedMaterials
      ? join(args.workDir, `sagatree-master-${variant}-v1.prepared.glb`)
      : rawGlb;
    if (patchedMaterials) {
      writeFileSync(preparedGlb, encodeGlbFromJsonDocument(preDoc));
    }

    const inventoryPath = join(args.workDir, `sagatree-master-${variant}-v1.inventory.json`);
    writeFileSync(
      inventoryPath,
      `${JSON.stringify({
        version: 'SagaTreeLiveActFaceInventoryV1',
        profile: 'full-v1',
        input: `sagatree-master-${variant}-v1.raw.glb`,
        structuralPass: true,
        gazeMode: 'bones',
        presentChannels: ARKIT_52,
        supportedChannels: ARKIT_52,
      }, null, 2)}\n`,
    );

    const outVrm = join(args.outDir, `sagatree-master-${variant}-v1.vrm`);
    const packed = await packAvatarVrm1({
      inputGlbPath: preparedGlb,
      inventoryPath,
      outputVrmPath: outVrm,
      metaName: `SagaTree Master ${variant.charAt(0).toUpperCase()}${variant.slice(1)} v1`,
      // VRMMetaLoaderPlugin (@pixiv/three-vrm) requires the VRM 1.0 license URL here;
      // the underlying CC0-1.0 dedication is recorded in otherLicenseUrl + PROVENANCE.md.
      licenseUrl: 'https://vrm.dev/licenses/1.0/',
      metaOverrides: {
        authors: ['SagaTree', 'MakeHuman Community (MPFB2 CC0-1.0)'],
        otherLicenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        avatarPermission: 'everyone',
        commercialUsage: 'corporation',
        creditNotation: 'unnecessary',
        allowRedistribution: true,
        modification: 'allowModificationRedistribution',
        allowExcessivelyViolentUsage: true,
        allowExcessivelySexualUsage: false,
        allowPoliticalOrReligiousUsage: true,
        allowAntisocialOrHateUsage: false,
      },
    });

    const anchors = await buildFaceAnchorsFromGlb(rawGlb);
    const anchorsPath = join(args.outDir, `sagatree-master-${variant}-v1-face-anchors.json`);
    writeFileSync(anchorsPath, `${JSON.stringify(anchors, null, 2)}\n`);

    const vrmBuf = readFileSync(outVrm);
    const sha256 = createHash('sha256').update(vrmBuf).digest('hex');
    results.push({
      variant,
      outputVrmPath: outVrm,
      bytes: vrmBuf.byteLength,
      mb: Number((vrmBuf.byteLength / (1024 * 1024)).toFixed(2)),
      humanoidBoneCount: packed.manifest.humanoidBoneCount,
      expressionPresetCount: packed.manifest.expressionPresetCount,
      expressionCustomCount: packed.manifest.expressionCustomCount,
      gazeMode: packed.manifest.gazeMode,
      sha256,
    });
  }

  console.log(JSON.stringify({ ok: true, results }, null, 2));
}

main().catch((err) => {
  console.error(`pack-master-avatars FAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
