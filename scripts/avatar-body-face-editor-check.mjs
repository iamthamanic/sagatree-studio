#!/usr/bin/env node
/**
 * avatar-body-face-editor-check — deterministic checks for #215 morph UI.
 * Location: scripts/avatar-body-face-editor-check.mjs
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));

function read(rel) {
  return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

function check(cond, msg) {
  if (!cond) {
    console.error(`avatar-body-face-editor-check FAIL: ${msg}`);
    process.exit(1);
  }
}

const panels = read('src/app/character/avatar/AvatarMorphEditorPanels.tsx');
const editor = [
  read('src/app/character/edit/CharacterEditor.tsx'),
  read('src/app/character/edit/useCharacterAvatarEditor.ts'),
].join('\n');
const runtime = read('src/infrastructure/character/avatar/character-studio-runtime.ts');
const canvas = read('src/app/character/avatar/AvatarCanvas.tsx');
const morph = read('src/domains/character/avatar/morph-contract.ts');

check(/AvatarMorphEditorPanels/.test(panels), 'panels component');
check(/AVATAR_MORPH_BODY_META/.test(panels), 'body meta from #212');
check(/AVATAR_MORPH_FACE_META/.test(panels), 'face meta from #212');
check(/data-testid="avatar-morph-unsupported"/.test(panels), 'unsupported state');
check(/Preset anwenden|editors\.character\.avatar\.applyPreset/.test(panels), 'species apply confirm');
check(/Eigene Werte behalten|editors\.character\.avatar\.keepOwnValues/.test(panels), 'keep own values');
check(/min-h-11/.test(panels), '44px touch targets');
check(/AvatarMorphEditorPanels/.test(editor), 'editor mounts morph panels');
check(/withAvatarMorphState/.test(editor), 'save attaches morph');
check(/morphCapabilities/.test(editor), 'capability gating');
check(/applyMorphState/.test(runtime), 'runtime morph without reload');
check(/applyMorphState/.test(canvas), 'canvas applies morph live');
check(/validateAvatarMorphInput/.test(morph), 'validation still domain');
check(/presentMorphTargetNames/.test(read('src/domains/character/avatar/rig-contract.ts')), 'rig contract carries morph target names');
check(/presentMorphTargetNames/.test(read('src/infrastructure/character/avatar/rig-analyzer.ts')), 'rig analyzer collects morph target names');
check(/presentMorphTargetNames/.test(panels), 'morph editor gates sliders on rig evidence');
check(/avatar-morph-body-unsupported/.test(panels) && /avatar-morph-face-unsupported/.test(panels), 'unsupported morph disclosures');
check(!/<select\b/.test(panels), 'morph editor uses shared UI Select (no native <select>)');
check(/onRigAnalysis/.test(canvas) && /onRigAnalysis/.test(read('src/app/character/avatar/AvatarSurfaceViewer.tsx')), 'rig analysis forwarded to editor');
check(/analysisUnavailable/.test(panels), 'morph editor handles unavailable rig analysis');

// Runtime test for rig-analyzer morph target extraction, influence validation & priority cap.
// Bundle rig-analyzer and THREE together so `instanceof THREE.Mesh` shares a single class identity.
const outDir = join(root, 'node_modules/.cache/avatar-body-face-editor-check');
mkdirSync(outDir, { recursive: true });
const bundleOut = join(outDir, 'rig-test.mjs');
await build({
  stdin: {
    contents: `
      export * as THREE from 'three';
      export { analyzeAvatarRigFromObject3D } from './src/infrastructure/character/avatar/rig-analyzer.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: bundleOut,
  logLevel: 'silent',
});
const { analyzeAvatarRigFromObject3D, THREE } = await import(`${bundleOut}?t=${Date.now()}`);

const group = new THREE.Group();
// Mesh without morphTargetInfluences must NOT expose fake targets.
const brokenMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
brokenMesh.morphTargetDictionary = { sd_body_height: 0 };
brokenMesh.morphTargetInfluences = undefined;
group.add(brokenMesh);

// Nested meshes with >512 non-SagaTree targets + duplicate + late priority target.
const child = new THREE.Group();
const largeMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
const largeDict = {};
const largeInfluences = [];
for (let i = 0; i < 530; i += 1) {
  largeDict[`ext_shape_${i}`] = i;
  largeInfluences.push(0);
}
largeDict.sd_body_height = 530;
largeInfluences.push(0);
largeDict.sd_face_noseWidth = 531;
largeInfluences.push(0);
largeDict.out_of_bounds_target = 999;
largeMesh.morphTargetDictionary = largeDict;
largeMesh.morphTargetInfluences = largeInfluences;
child.add(largeMesh);

const dupMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
dupMesh.morphTargetDictionary = { sd_body_height: 0 };
dupMesh.morphTargetInfluences = [0];
child.add(dupMesh);
group.add(child);

const result = analyzeAvatarRigFromObject3D(group);
const names = result.presentMorphTargetNames ?? [];
check(names.includes('sd_body_height'), 'priority sd_body_height retained past 512 cap');
check(names.includes('sd_face_noseWidth'), 'priority sd_face_noseWidth retained past 512 cap');
check(!names.includes('out_of_bounds_target'), 'out-of-bounds morph index ignored');
check(names.filter((n) => n === 'sd_body_height').length === 1, 'duplicate morph target deduped');
check(
  result.capabilities.limitations.some((l) => /Morph-Target-Liste gekürzt/.test(l)),
  'truncation limitation emitted when >512 non-priority targets',
);

const brokenOnly = new THREE.Group();
brokenOnly.add(brokenMesh.clone());
const brokenResult = analyzeAvatarRigFromObject3D(brokenOnly);
check(
  (brokenResult.presentMorphTargetNames ?? []).length === 0,
  'mesh missing morphTargetInfluences yields zero targets',
);

console.log('avatar-body-face-editor-check PASS');
