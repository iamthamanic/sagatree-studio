#!/usr/bin/env node
/**
 * Duration-balanced Playwright shard runner for Browser E2E CI.
 * Location: scripts/browser-e2e-shard.mjs
 *
 * Playwright's built-in `--shard=k/N` slices specs contiguously in alphabetical
 * order, which clusters all heavy 3D Atlas suites (`atl*` / `atlas-slice*`) into
 * a single shard (>30m while other shards finish in 2-3m).
 *
 * This wrapper discovers 100% of runnable specs from `playwright.config.ts` via
 * `playwright test --list --reporter=json`, assigns spec files deterministically
 * using LPT (Longest Processing Time first) greedy bin-packing, and delegates
 * execution to `scripts/browser-e2e-with-host.mjs` with zero dropped tests.
 */
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Estimated spec weights in seconds from measured CI runs (run 51314896394, plus
 * headroom for retries on heavy WebGL specs).
 * Unlisted / newly added specs are still automatically discovered from
 * Playwright `--list` and weighted by `Math.max(10, testCount * 12)`.
 */
export const SPEC_WEIGHT_SECONDS = Object.freeze({
  'cc-11-s3-13slot-equipment-posture-bridge.spec.ts': 360,
  'cc-09b-terra-cona-4-starter-outfits.spec.ts': 340,
  'cc-11-s2-modular-brenna-selino.spec.ts': 320,
  'character-editor.spec.ts': 320,
  'cc-11-s1-modular-mira-oren.spec.ts': 300,
  'atlas-blueprint-3d-city.spec.ts': 240,
  'atlas-unified-world-ux-thirdperson.spec.ts': 200,
  'atlas-sculpt-mountains-contours.spec.ts': 180,
  'cc-06-hair-fix-ui-prototype.spec.ts': 240,
  'atlas-p0-terrain-persistence.spec.ts': 240,
  'atlas-spline-roads.spec.ts': 290,
  'atlas-world-rules-solavis.spec.ts': 290,
  'cc-01-master-avatar-species-morphs.spec.ts': 220,
  'cc-02-creator-shaders-triangle-stage.spec.ts': 220,
  'cc-03-modular-hair-outfits-cyberware.spec.ts': 220,
  'atlas-zone-planner.spec.ts': 210,
  'cc-08a-hair-cards-stylized-base.spec.ts': 210,
  'atl4-l01-atmosphere.spec.ts': 180,
  'solavis-character-showcase.spec.ts': 180,
  'terra-cona-terrain-sculpt.spec.ts': 240,
  'validate-character-editor-rules-ux.spec.ts': 340,
  'cc-09a-terra-cona-4-hero-looks.spec.ts': 160,
  'terra-cona-world-editor.spec.ts': 150,
  'cc-07b-anatomy-muscle-sculptor.spec.ts': 150,
  'cc-08b-muscle-visibility-bra-i18n.spec.ts': 150,
  'ce-01-character-avatar-defaults.spec.ts': 150,
  'terra-cona-3d-overhaul-shots.spec.ts': 150,
  'liveact-face-setup-e2e.spec.ts': 140,
  'cc-05a-full-sculptor-and-metrics.spec.ts': 130,
  'cc-07-golden-ref-mira-oren.spec.ts': 250,
  'terra-cona-city-interiors.spec.ts': 220,
  'cc-05c-3d-hair-eyebrows-outfits-thumbs.spec.ts': 120,
  'hardening-s4-ux-journey.spec.ts': 120,
  'atlas-tools-drawer-ux.spec.ts': 120,
  'terra-cona-metropolises.spec.ts': 120,
  'cc-08c-ears-horns-piercings-fitrange.spec.ts': 120,
  'cc-10a-meshy75-mira-oren.spec.ts': 120,
  'cc-10b-meshy75-brenna-selino.spec.ts': 120,
  'terra-cona-thumbnails-ux.spec.ts': 90,
  'terra-cona-s5-ui-pbr.spec.ts': 90,
  'terra-cona-s6-zero-boxes.spec.ts': 90,
  'terra-cona-s7-semantic-pois.spec.ts': 90,
  'terra-cona-product-acceptance.spec.ts': 90,
  'golden-mobile-journeys.spec.ts': 90,
  'atl4-c01-collab-worldbuilding.spec.ts': 90,
  'stabilization-live-blockers-and-i18n.spec.ts': 90,
  'mp-1479-timer-optimistic-board.spec.ts': 90,
  'atl2-p01-reference-map-layer.spec.ts': 80,
  'city-blueprint-atlas.spec.ts': 75,
  'adaptive-ui-quality.spec.ts': 60,
  'perf-interaction-probe.spec.ts': 60,
  'liveact-face-fidelity.spec.ts': 55,
  'liveact-personal-calibration-v2.spec.ts': 55,
  'liveact-viewport-smoke.spec.ts': 55,
});

export function parseShardSpec(raw) {
  const match = /^(\d+)\/(\d+)$/.exec(String(raw ?? '').trim());
  if (!match) {
    throw new Error(`Invalid --shard value "${raw}": expected <index>/<total> (e.g. 1/8)`);
  }
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 1 || index > total) {
    throw new Error(`Invalid --shard range "${raw}": index must satisfy 1 <= index <= total`);
  }
  return { index, total };
}

export function collectFileCountsFromPlaywrightJson(report) {
  const counts = new Map();
  function walk(suite) {
    for (const spec of suite?.specs ?? []) {
      const normalized = String(spec.file ?? '').replace(/\\/g, '/');
      if (!normalized) continue;
      const n = Array.isArray(spec.tests) && spec.tests.length > 0 ? spec.tests.length : 1;
      counts.set(normalized, (counts.get(normalized) ?? 0) + n);
    }
    for (const child of suite?.suites ?? []) walk(child);
  }
  for (const suite of report?.suites ?? []) walk(suite);
  return counts;
}

export function partitionSpecsIntoShards(fileCounts, totalShards, weights = SPEC_WEIGHT_SECONDS) {
  if (!Number.isInteger(totalShards) || totalShards < 1) {
    throw new Error(`Invalid totalShards: ${totalShards}`);
  }
  const items = [...fileCounts.entries()]
    .map(([file, count]) => {
      const normalizedFile = String(file).replace(/\\/g, '/');
      const baseName = normalizedFile.slice(normalizedFile.lastIndexOf('/') + 1);
      const weight = Object.prototype.hasOwnProperty.call(weights, normalizedFile)
        ? weights[normalizedFile]
        : Object.prototype.hasOwnProperty.call(weights, baseName)
          ? weights[baseName]
          : Math.max(10, count * 12);
      return { file, count, weight };
    })
    .sort((a, b) => (b.weight - a.weight) || a.file.localeCompare(b.file));

  const shards = Array.from({ length: totalShards }, (_, i) => ({
    index: i + 1,
    weight: 0,
    tests: 0,
    files: [],
  }));

  for (const item of items) {
    shards.sort((a, b) => (a.weight - b.weight) || (a.tests - b.tests) || (a.index - b.index));
    shards[0].weight += item.weight;
    shards[0].tests += item.count;
    shards[0].files.push(item.file);
  }

  shards.sort((a, b) => a.index - b.index);
  for (const shard of shards) {
    shard.files.sort((a, b) => a.localeCompare(b));
  }
  return shards;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Playwright matches CLI positional file filters as regexes against the full
 * absolute file path, so leading `^e2e/` matches 0 tests.
 */
export function toExactSpecFilter(relFile) {
  const clean = relFile.replace(/\\/g, '/').replace(/^e2e\//, '');
  return `(?:^|/)e2e/${escapeRegex(clean)}$`;
}

function parseCliArgs(argv) {
  let shardArg = null;
  const forwardArgs = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--shard=')) {
      shardArg = arg.slice('--shard='.length);
    } else if (arg === '--shard') {
      shardArg = argv[i + 1] ?? '';
      i += 1;
    } else {
      forwardArgs.push(arg);
    }
  }
  if (!shardArg) {
    throw new Error('Missing required --shard=<index>/<total> argument');
  }
  return { shard: parseShardSpec(shardArg), forwardArgs };
}

async function main() {
  const { shard, forwardArgs } = parseCliArgs(process.argv.slice(2));
  const playwrightCli = join(root, 'node_modules/@playwright/test/cli.js');
  const rawList = execFileSync(process.execPath, [playwrightCli, 'test', '--list', '--reporter=json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: {
      ...process.env,
      CI: process.env.CI || '1',
      SAGATREE_BROWSER_E2E_HOST: '1',
    },
  });

  const report = JSON.parse(rawList);
  const fileCounts = collectFileCountsFromPlaywrightJson(report);
  if (fileCounts.size === 0) {
    throw new Error('Playwright --list returned 0 spec files — refusing to pass silently');
  }

  const shards = partitionSpecsIntoShards(fileCounts, shard.total);
  const current = shards[shard.index - 1];

  console.log(
    `browser-e2e-shard: shard ${shard.index}/${shard.total} assigned ${current.files.length} spec files (${current.tests} tests, est. ~${(current.weight / 60).toFixed(1)}m): ${current.files.join(', ')}`,
  );

  if (current.files.length === 0) {
    console.log(`browser-e2e-shard: shard ${shard.index}/${shard.total} has 0 assigned files (total files=${fileCounts.size})`);
    return;
  }

  const filters = current.files.map(toExactSpecFilter);
  const child = spawn(
    process.execPath,
    [join(root, 'scripts/browser-e2e-with-host.mjs'), ...filters, ...forwardArgs],
    {
      cwd: root,
      stdio: 'inherit',
      env: process.env,
    },
  );

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      if (!child.killed) child.kill(signal);
    });
  }

  const code = await new Promise((resolveExit, rejectExit) => {
    child.once('error', rejectExit);
    child.once('exit', resolveExit);
  });
  process.exitCode = typeof code === 'number' ? code : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('browser-e2e-shard: FAIL', error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
