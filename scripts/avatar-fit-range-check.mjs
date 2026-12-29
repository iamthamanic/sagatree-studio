#!/usr/bin/env node
/**
 * avatar-fit-range-check — deterministic tests for #216 / CC-08C AvatarFitRangeV1.
 * Location: scripts/avatar-fit-range-check.mjs
 */
import { mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import esbuild from 'esbuild';

function read(rel) {
  return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

function check(cond, msg) {
  if (!cond) {
    console.error(`avatar-fit-range-check FAIL: ${msg}`);
    process.exit(1);
  }
}

const contract = read('src/domains/character/avatar/fit-range-contract.ts');
const notice = read('src/app/character/avatar/AvatarFitRangeNotice.tsx');
const panels = read('src/app/character/avatar/AvatarTraitPanels.tsx');
const index = read('src/domains/character/avatar/index.ts');
const editor = [
  read('src/app/character/edit/CharacterEditor.tsx'),
  read('src/app/character/edit/useCharacterAvatarEditor.ts'),
].join('\n');

check(/FIT_RANGE_CONTRACT_VERSION/.test(contract), 'fit contract version');
check(/resolveAvatarFitCompatibility/.test(contract), 'resolver');
check(/'ready'/.test(contract) && /'needs-review'/.test(contract) && /'incompatible'/.test(contract), 'statuses');
check(/allowClamp/.test(contract), 'clamp flag');
check(!/from ['"]three['"]/.test(contract), 'domain no Three');
check(/data-testid="avatar-fit-range-notice"/.test(notice), 'notice UI');
check(/resolveAvatarFitCompatibility/.test(panels), 'panels consume fit');
check(/morph=\{avatarMorph\}/.test(editor), 'editor passes morph');
check(/export \{[\s\S]*resolveAvatarFitCompatibility/.test(index), 'barrel');

const cacheBase = path.join(process.cwd(), 'node_modules/.cache');
mkdirSync(cacheBase, { recursive: true });
const tmpDir = mkdtempSync(path.join(cacheBase, 'fit-range-check-'));
try {
  const out = path.join(tmpDir, 'avatar-domain.mjs');
  await esbuild.build({
    entryPoints: [path.join(process.cwd(), 'src/domains/character/avatar/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: out,
    logLevel: 'silent',
  });
  const domain = await import(pathToFileURL(out).href);
  const fit = domain.createDefaultTraitFitRange({ assetId: 'trait:hair:long', socket: 'hair' });
  check(fit.bounds.every((b) => b.min === -1 && b.max === 1), 'default bounds are [-1, 1]');

  const inRange = domain.createDefaultAvatarMorphState();
  inRange.body.height = 1;
  inRange.body.chest = -1;
  check(domain.resolveAvatarFitCompatibility({ morph: inRange, fit }).status === 'ready', 'in range at ±1.0');

  const oob = domain.createDefaultAvatarMorphState();
  oob.body.height = 1.2;
  check(domain.resolveAvatarFitCompatibility({ morph: oob, fit }).status === 'incompatible', 'out of range fails closed');

  const clampFit = domain.createDefaultTraitFitRange({ assetId: 'trait:hair:long', socket: 'hair', allowClamp: true });
  check(domain.resolveAvatarFitCompatibility({ morph: oob, fit: clampFit }).status === 'needs-review', 'clamp path');

  check(
    domain.resolveAvatarFitCompatibility({ morph: inRange, fit, expectedRigVersion: 'WRONG' }).status === 'incompatible',
    'version fail-closed',
  );

  const nanMorph = domain.createDefaultAvatarMorphState();
  nanMorph.body.chest = Number.NaN;
  check(domain.resolveAvatarFitCompatibility({ morph: nanMorph, fit }).status === 'incompatible', 'NaN fail-closed');

  const protoFit = domain.createDefaultTraitFitRange({
    assetId: 'trait:test',
    socket: 'hair',
    bounds: [{ key: 'constructor', min: -1, max: 1 }],
  });
  check(domain.resolveAvatarFitCompatibility({ morph: inRange, fit: protoFit }).status === 'ready', 'prototype key safe');
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log('avatar-fit-range-check PASS');
