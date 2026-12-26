#!/usr/bin/env node
/**
 * liveact-face-human-repro-check — CC-01 master VRM full-v1 + anatomy QA.
 * Location: scripts/liveact-face-human-repro-check.mjs
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { validateLiveActFaceAsset } from './lib/liveact-face-asset-validate.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function check(cond, msg) {
  if (!cond) {
    console.error(`liveact-face-human-repro-check FAIL: ${msg}`);
    process.exit(1);
  }
}

const MASTERS = [
  {
    id: 'masculine',
    vrm: 'public/assets/avatars/species/sagatree-master-masculine-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-masculine-v1-face-anchors.json',
    pack: 'public/assets/avatars/species/sagatree-master-masculine-v1.pack.json',
  },
  {
    id: 'feminine',
    vrm: 'public/assets/avatars/species/sagatree-master-feminine-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-feminine-v1-face-anchors.json',
    pack: 'public/assets/avatars/species/sagatree-master-feminine-v1.pack.json',
  },
  {
    id: 'neutral',
    vrm: 'public/assets/avatars/species/sagatree-master-neutral-v1.vrm',
    anchors: 'public/assets/avatars/species/sagatree-master-neutral-v1-face-anchors.json',
    pack: 'public/assets/avatars/species/sagatree-master-neutral-v1.pack.json',
  },
];

const REMOVED_LEGACY = [
  'public/assets/avatars/species/human-male-quality-20260921-m5.glb',
  'public/assets/avatars/species/human-female-quality-20260921-f5.glb',
  'public/assets/avatars/species/human-male-quality-20260921-m5-face3.vrm',
  'public/assets/avatars/species/human-female-quality-20260921-f5-face3.vrm',
  'public/assets/avatars/species/human-preview-lod-v1.vrm',
];

const domain = readFileSync(
  join(root, 'src/domains/character/avatar/species-template-models-v1.ts'),
  'utf8',
);
check(
  /sagatree-master-masculine-v1\.vrm/.test(domain) &&
    /sagatree-master-feminine-v1\.vrm/.test(domain) &&
    /sagatree-master-neutral-v1\.vrm/.test(domain),
  'CC-01 canonical master templates wired as VRM primary',
);
check(
  /liveact-face-human-repro-check/.test(readFileSync(join(root, 'scripts/test-gate.mjs'), 'utf8')),
  'test-gate wiring',
);

for (const legacy of REMOVED_LEGACY) {
  check(!existsSync(join(root, legacy)), `legacy avatar must stay removed: ${legacy}`);
}

const outDir = join(root, '.qa/runs/liveact-face-master-repro');
mkdirSync(outDir, { recursive: true });

for (const master of MASTERS) {
  check(existsSync(join(root, master.vrm)), `${master.id} master VRM exists`);
  check(existsSync(join(root, master.anchors)), `${master.id} face-anchors sidecar exists`);
  check(existsSync(join(root, master.pack)), `${master.id} pack manifest exists`);
  const packRaw = readFileSync(join(root, master.pack), 'utf8');
  const packJson = JSON.parse(packRaw);
  check(
    typeof packJson?.outputVrmPath === 'string' && packJson.outputVrmPath.length > 0,
    `${master.id} pack outputVrmPath`,
  );
  check(!/\/Users\/|\/home\/|C:\\/i.test(packRaw), `${master.id} pack free of absolute dev paths`);

  const outPath = join(outDir, `${master.id}-inventory.json`);
  const result = await validateLiveActFaceAsset({
    inputPath: join(root, master.vrm),
    baselinePath: join(root, master.vrm),
    profile: 'full-v1',
    anchorsPath: join(root, master.anchors),
    gazeOwner: 'bones',
    functionalMode: 'diagnostic',
    outPath,
  });

  check(
    result.inventory.structuralPass === true,
    `${master.id} structural gate (${JSON.stringify(result.inventory.sagaTree?.errors || [])}; khronosErrors=${result.inventory.khronos?.numErrors})`,
  );
  check(
    result.inventory.semanticQa?.skipped !== true,
    `${master.id} semantic QA ran with anchors`,
  );
  check(
    result.inventory.faceAnchorAnatomyQa?.pass === true,
    `${master.id} face anchor anatomy PASS (${(result.inventory.faceAnchorAnatomyQa?.violations || []).join('; ')})`,
  );
  check(
    result.inventory.semanticQa?.pass === true,
    `${master.id} semantic QA V2 pass (${(result.inventory.semanticQa?.violations || []).slice(0, 6).join('; ')})`,
  );
  check(
    result.inventory.semanticQa?.contractVersion === 'SagaTreeLiveActFaceSemanticQaV2',
    `${master.id} semantic contract V2`,
  );
  console.log(`liveact-face-human-repro-check: ${master.id} structural/anatomy/semantic PASS`);
}

console.log('liveact-face-human-repro-check OK');
