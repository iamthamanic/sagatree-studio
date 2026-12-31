/**
 * Mobile Performance Budget Gate (Issue #1552 Slice 2).
 * Location: scripts/mobile-performance-budget-check.mjs
 *
 * Deterministically validates after `npm run build`:
 *  1. `build/index.html` does not preload heavy 3D/ML/WASM lazy chunks.
 *  2. Initial entry chunk (`index-*.js`) and key route chunks stay within calibrated raw/gzip budgets.
 *  3. `three-*.js` exists as a separate chunk, `project-*.js` does not statically import `WorldAtlasWorkbench`,
 *     and `profile-*.js` uses the lightweight `quality-*.js` chunk without Three.js runtime code.
 *  4. Solavis `lite` quality profile enforces mobile budgets and auto-detection/override invariants.
 *
 * Run with: node --experimental-strip-types scripts/mobile-performance-budget-check.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import {
  SOLAVIS_QUALITY_PROFILES,
  isMobileOrLowMemoryDevice,
  resolveSolavisQualityTier,
} from '../src/infrastructure/solavis-engine/quality.ts';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUILD_DIR = join(REPO_ROOT, 'build');
const ASSETS_DIR = join(BUILD_DIR, 'assets');
const INDEX_HTML_PATH = join(BUILD_DIR, 'index.html');

// Calibrated from clean build (feat/lan-qr-join-and-mobile-lite-1552) with ~15% ratchet headroom.
// Note: `three-*.js` / `three-vrm-*.js` preload elimination from `index.html` requires splitting
// shared `src/app/character` / `src/app/ai-assistant` barrels in a dedicated follow-up PR.
const BUDGETS = {
  entryIndex: { maxRaw: 3_550_000, maxGzip: 950_000 },
  three: { maxRaw: 960_000, maxGzip: 245_000 },
  threeVrm: { maxRaw: 170_000, maxGzip: 42_000 },
  session: { maxRaw: 680_000, maxGzip: 170_000 },
  profile: { maxRaw: 65_000, maxGzip: 16_000 },
  project: { maxRaw: 235_000, maxGzip: 58_000 },
};

const FORBIDDEN_INDEX_PRELOAD_PATTERNS = [
  /WorldAtlasWorkbench/i,
  /AvatarCanvas/i,
  /AvatarSurfaceViewer/i,
  /mediapipe-vision/i,
  /jsquash-webp/i,
  /gltf-transform/i,
];

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

function checkLiteProfileInvariants() {
  const lite = SOLAVIS_QUALITY_PROFILES.lite;
  assert.ok(lite.maxPixelRatio <= 1.25, `lite.maxPixelRatio must be <= 1.25, got ${lite.maxPixelRatio}`);
  assert.equal(lite.antialias, false, 'lite.antialias must be false');
  assert.equal(lite.enablePostFx, false, 'lite.enablePostFx must be false');
  assert.equal(lite.enableNearGtao, false, 'lite.enableNearGtao must be false');
  assert.equal(lite.enableShadowCascades, false, 'lite.enableShadowCascades must be false');
  assert.ok(lite.maxTextureSize <= 1024, `lite.maxTextureSize must be <= 1024, got ${lite.maxTextureSize}`);
  assert.ok(lite.vramBudgetMb <= 250, `lite.vramBudgetMb must be <= 250, got ${lite.vramBudgetMb}`);

  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 390, coarsePointer: true }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 1440, deviceMemoryGb: 4 }), true);
  assert.equal(
    isMobileOrLowMemoryDevice({ viewportWidth: 1440, coarsePointer: false, deviceMemoryGb: 16, hardwareConcurrency: 8 }),
    false,
  );
  assert.equal(
    resolveSolavisQualityTier({ requested: 'high', mobileDevice: { viewportWidth: 390, coarsePointer: true } }),
    'lite',
  );
  assert.equal(
    resolveSolavisQualityTier({ requested: 'high', userOverride: 'balanced', mobileDevice: { viewportWidth: 390, coarsePointer: true } }),
    'balanced',
  );
  assert.equal(
    resolveSolavisQualityTier({ requested: 'high', isSoftwareWebGl: true, userOverride: 'high' }),
    'lite',
  );
  console.log('✓ Solavis lite profile invariants & mobile auto-detection');
}

function checkBuildBundleBudgets() {
  if (!existsSync(INDEX_HTML_PATH) || !existsSync(ASSETS_DIR)) {
    console.error('Missing build/index.html or build/assets/. Run `npm run build` first.');
    process.exit(1);
  }

  const indexHtml = readFileSync(INDEX_HTML_PATH, 'utf8');
  const preloadHrefs = [...indexHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/gi)].map(
    (m) => m[1],
  );
  for (const href of preloadHrefs) {
    for (const pat of FORBIDDEN_INDEX_PRELOAD_PATTERNS) {
      assert.equal(pat.test(href), false, `index.html must not preload heavy lazy chunk: ${href}`);
    }
  }
  console.log(`✓ index.html preload purity (${preloadHrefs.length} modulepreloads, 0 forbidden lazy chunks)`);

  const scriptMatch = indexHtml.match(/<script[^>]+src="\/assets\/(index-[^"]+\.js)"/i);
  assert.ok(scriptMatch?.[1], 'Could not locate entry index-*.js script tag in build/index.html');
  const entryChunkName = scriptMatch[1];

  const jsAssets = readdirSync(ASSETS_DIR).filter((name) => name.endsWith('.js'));
  const jsAssetSources = new Map(
    jsAssets.map((name) => [name, readFileSync(join(ASSETS_DIR, name), 'utf8')]),
  );
  const findChunk = (regex, label) => {
    const found = jsAssets.find((name) => regex.test(name));
    assert.ok(found, `Expected chunk ${label} missing in build/assets/`);
    return found;
  };

  const findChunkByMarker = (marker, label) => {
    for (const [name, content] of jsAssetSources.entries()) {
      if (content.includes(marker)) return name;
    }
    assert.ok(false, `Expected chunk containing ${label} (${marker}) missing in build/assets/`);
  };

  const measureChunk = (chunkName, budget, label) => {
    const buf = readFileSync(join(ASSETS_DIR, chunkName));
    const gz = gzipSync(buf).length;
    assert.ok(
      buf.length <= budget.maxRaw,
      `${label} (${chunkName}) raw size ${formatKb(buf.length)} exceeds budget ${formatKb(budget.maxRaw)}`,
    );
    assert.ok(
      gz <= budget.maxGzip,
      `${label} (${chunkName}) gzip size ${formatKb(gz)} exceeds budget ${formatKb(budget.maxGzip)}`,
    );
    console.log(
      `✓ ${label} (${chunkName}): raw ${formatKb(buf.length)} / ${formatKb(budget.maxRaw)}, gzip ${formatKb(gz)} / ${formatKb(budget.maxGzip)}`,
    );
    return jsAssetSources.get(chunkName) ?? buf.toString('utf8');
  };

  measureChunk(entryChunkName, BUDGETS.entryIndex, 'entryIndex');
  const threeChunk = findChunk(/^three-[A-Za-z0-9_-]+\.js$/, 'three-*.js');
  measureChunk(threeChunk, BUDGETS.three, 'three');
  const threeVrmChunk = findChunk(/^three-vrm-[A-Za-z0-9_-]+\.js$/, 'three-vrm-*.js');
  measureChunk(threeVrmChunk, BUDGETS.threeVrm, 'threeVrm');
  const sessionChunk = findChunkByMarker('data-session-lan-join-card', 'session');
  assert.notEqual(sessionChunk, entryChunkName, 'session chunk must stay lazy-split from entry chunk');
  measureChunk(sessionChunk, BUDGETS.session, 'session');

  const profileChunk = findChunkByMarker('data-graphics-quality-settings', 'profile');
  assert.notEqual(profileChunk, entryChunkName, 'profile chunk must stay lazy-split from entry chunk');
  const profileSrc = measureChunk(profileChunk, BUDGETS.profile, 'profile');
  assert.equal(/WebGLRenderer|EffectComposer|PCFSoftShadowMap/.test(profileSrc), false, 'profile chunk must not contain Three.js renderer code');

  const qualityChunk = findChunkByMarker('sagatree:graphics-quality', 'graphics-quality');
  const qualitySrc = jsAssetSources.get(qualityChunk) ?? '';
  assert.equal(
    /WebGLRenderer|EffectComposer|PCFSoftShadowMap/.test(qualitySrc),
    false,
    `graphics-quality chunk (${qualityChunk}) must not contain Three.js renderer code`,
  );
  assert.ok(
    profileSrc.includes(qualityChunk) || profileSrc.includes('sagatree:graphics-quality'),
    `profile chunk (${profileChunk}) should consume lightweight graphics-quality chunk (${qualityChunk})`,
  );

  const projectChunk = findChunkByMarker('data-saga-overview', 'project');
  assert.notEqual(projectChunk, entryChunkName, 'project chunk must stay lazy-split from entry chunk');
  const projectSrc = measureChunk(projectChunk, BUDGETS.project, 'project');
  const projectStaticImports = [
    ...projectSrc.matchAll(/import(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)?\s*(?:from)?\s*["']\.\/([^"']+\.js)["']/g),
  ].map((m) => m[1]);
  assert.equal(
    projectStaticImports.some((imp) => /WorldAtlasWorkbench/i.test(imp)),
    false,
    'project chunk must not statically import WorldAtlasWorkbench',
  );
  console.log('✓ Route chunk separation verified (three split, project lazy atlas, profile lightweight quality)');
}

checkLiteProfileInvariants();
checkBuildBundleBudgets();
console.log('mobile-performance-budget-check passed.');
