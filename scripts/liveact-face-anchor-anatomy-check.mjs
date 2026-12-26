#!/usr/bin/env node
/**
 * liveact-face-anchor-anatomy-check — SagaTreeFaceAnchorAnatomyQaV1 gate.
 * Location: scripts/liveact-face-anchor-anatomy-check.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { NodeIO } from '@gltf-transform/core';
import { authorHeuristicFaceAnchorsManifest } from './lib/liveact-face-anchor-heuristic.mjs';
import {
  evaluateFaceAnchorAnatomy,
  resolveFaceAnchorPositions,
  validateFaceAnchorAnatomyFile,
} from './lib/liveact-face-anchor-anatomy-validate.mjs';
import { FACE_ANCHOR_ANATOMY_QA_CONTRACT_VERSION } from './lib/liveact-face-anchor-anatomy-profile-v1.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function check(cond, msg) {
  if (!cond) {
    console.error(`liveact-face-anchor-anatomy-check FAIL: ${msg}`);
    process.exit(1);
  }
}

check(
  /liveact-face-anchor-anatomy-check/.test(readFileSync(join(root, 'scripts/test-gate.mjs'), 'utf8')),
  'test-gate wiring',
);
check(
  /anatomic-refine|head-normalized|QTMESH_MARKER_TO_ANCHOR/.test(
    readFileSync(join(root, 'scripts/lib/liveact-face-anchor-heuristic.mjs'), 'utf8'),
  ),
  'heuristic uses anatomic authoring (not morph-extremum primary)',
);
check(
  !/function morphSeededVertexOverrides/.test(
    readFileSync(join(root, 'scripts/lib/liveact-face-anchor-heuristic.mjs'), 'utf8'),
  ),
  'morphSeededVertexOverrides removed from heuristic',
);

const masters = [
  {
    id: 'masculine',
    vrm: 'public/assets/avatars/species/sagatree-master-masculine-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-masculine-v1-face-anchors.json',
  },
  {
    id: 'feminine',
    vrm: 'public/assets/avatars/species/sagatree-master-feminine-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-feminine-v1-face-anchors.json',
  },
  {
    id: 'neutral',
    vrm: 'public/assets/avatars/species/sagatree-master-neutral-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-neutral-v1-face-anchors.json',
  },
];

const evidenceDir = join(root, '.qa/runs/face-anchor-anatomy-evidence');
mkdirSync(evidenceDir, { recursive: true });

for (const p of masters) {
  check(existsSync(join(root, p.vrm)), `${p.id} master VRM exists`);
  check(existsSync(join(root, p.anchors)), `${p.id} anchors sidecar exists`);
  const result = await validateFaceAnchorAnatomyFile({
    manifestPath: join(root, p.anchors),
    glbPath: join(root, p.vrm),
  });
  writeFileSync(
    join(evidenceDir, `${p.id}-after.json`),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  check(result.contractVersion === FACE_ANCHOR_ANATOMY_QA_CONTRACT_VERSION, `${p.id} contract`);
  check(result.pass === true, `${p.id} anatomy PASS (${(result.violations || []).join('; ')})`);
  check(result.metrics?.eyeSymRel != null && result.metrics.eyeSymRel < 0.35, `${p.id} eye sym`);
  console.log(`liveact-face-anchor-anatomy-check: ${p.id} PASS`, result.metrics);
}

// Deterministic negative regression: swapped eye/mouth positions must FAIL anatomy QA (no greenwash).
const io = new NodeIO();
const doc = await io.read(join(root, masters[0].vrm));
const masterAnchors = JSON.parse(readFileSync(join(root, masters[0].anchors), 'utf8'));
const validPositions = resolveFaceAnchorPositions(doc, masterAnchors.anchors);
const invertedPositions = {
  ...validPositions,
  eyeLeft: validPositions.mouthLower,
  eyeRight: validPositions.mouthUpper,
  mouthUpper: validPositions.eyeRight,
  mouthLower: validPositions.eyeLeft,
};
const inverted = evaluateFaceAnchorAnatomy(invertedPositions);
check(inverted.pass === false, 'inverted eye/mouth anchors must FAIL anatomy QA');

// Fresh author → anatomy on masculine master VRM
const authored = authorHeuristicFaceAnchorsManifest(doc, {});
const positions = resolveFaceAnchorPositions(doc, authored.anchors);
const fresh = evaluateFaceAnchorAnatomy(positions);
check(fresh.pass === true, `fresh author anatomy PASS (${fresh.violations.join('; ')})`);

console.log('liveact-face-anchor-anatomy-check OK');
