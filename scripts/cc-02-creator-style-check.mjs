#!/usr/bin/env node
/**
 * cc-02-creator-style-check — Deterministic unit tests for CC-02 domain contract & boundaries.
 * Location: scripts/cc-02-creator-style-check.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = fs.mkdtempSync(path.join(repoRoot, 'node_modules/.cache/cc02-style-'));
const bundlePath = path.join(cacheDir, 'creator-style-contract.mjs');
await esbuild.build({
  entryPoints: [path.join(repoRoot, 'src/domains/character/avatar/creator-style-contract.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: bundlePath,
  logLevel: 'silent',
});
const {
  CREATOR_STYLE_CONTRACT_VERSION,
  FACE_PRESET_CATALOG,
  MAX_SKIN_LAYERS,
  SKIN_COLOR_PRESETS,
  SKIN_LAYER_KINDS,
  AVATAR_IDLE_POSES,
  AVATAR_LIGHTING_MODES,
  AVATAR_VIEWPORT_OUTFIT_MODES,
  barycentricFromTrianglePoint,
  createDefaultAvatarCreatorStyle,
  createDefaultSkinLayer,
  generateSimilarFaceVariation,
  normalizeTriangleWeights,
  resolveFacePresetTargetWeights,
  trianglePointFromWeights,
  validateAvatarCreatorStyle,
  withAvatarCreatorStyle,
} = await import(pathToFileURL(bundlePath).href);
process.on('exit', () => {
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

// 1. Contract constants & catalog completeness
assert.equal(CREATOR_STYLE_CONTRACT_VERSION, 'SagaTreeAvatarCreatorStyleV1');
assert.equal(FACE_PRESET_CATALOG.length, 8);
assert.equal(FACE_PRESET_CATALOG[0].targetName, 'sd_face_preset_0');
assert.equal(FACE_PRESET_CATALOG[7].targetName, 'sd_face_preset_7');
assert.ok(SKIN_COLOR_PRESETS.some((p) => p.group === 'natural'));
assert.ok(SKIN_COLOR_PRESETS.some((p) => p.group === 'fantasy'));
assert.equal(SKIN_LAYER_KINDS.length, 7);
assert.deepEqual([...AVATAR_LIGHTING_MODES], ['daylight', 'tavern', 'cyberpunk_neon']);
assert.deepEqual([...AVATAR_IDLE_POSES], ['relaxed', 'proud', 'combat_ready', 'stealth', 'arcane']);
assert.deepEqual([...AVATAR_VIEWPORT_OUTFIT_MODES], ['armor', 'casual', 'base_underwear']);

// 2. Barycentric normalization & triangle round-trip
const norm = normalizeTriangleWeights(2, 3, 5);
assert.ok(Math.abs(norm[0] + norm[1] + norm[2] - 1) < 1e-9);
assert.ok(Math.abs(norm[0] - 0.2) < 1e-9);
const fallback = normalizeTriangleWeights(0, -1, Number.NaN);
assert.ok(Math.abs(fallback[0] + fallback[1] + fallback[2] - 1) < 1e-9);

const sampleWeights = normalizeTriangleWeights(0.5, 0.3, 0.2);
const pt = trianglePointFromWeights(sampleWeights);
const back = barycentricFromTrianglePoint(pt.x, pt.y);
for (let i = 0; i < 3; i += 1) {
  assert.ok(Math.abs(back[i] - sampleWeights[i]) < 1e-6, `roundtrip idx ${i}`);
}

// 3. Preset target weight expansion (disabled vs enabled vs duplicate corners)
const off = resolveFacePresetTargetWeights({
  enabled: false,
  corners: ['heroic', 'noble', 'soft'],
  weights: [0.5, 0.3, 0.2],
});
assert.equal(Object.values(off).reduce((s, v) => s + v, 0), 0);

const on = resolveFacePresetTargetWeights({
  enabled: true,
  corners: ['heroic', 'heroic', 'cyber'],
  weights: [0.3, 0.2, 0.5],
});
assert.ok(Math.abs(on.sd_face_preset_0 - 0.5) < 1e-6);
assert.ok(Math.abs(on.sd_face_preset_7 - 0.5) < 1e-6);

// 4. Deterministic similar variation
let seed = 42;
const rng = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const defStyle = createDefaultAvatarCreatorStyle();
const variation = generateSimilarFaceVariation(
  defStyle.faceTriangle,
  { jawWidth: 0.9, noseLength: -0.95 },
  rng,
);
assert.equal(variation.triangle.enabled, true);
assert.ok(
  Math.abs(variation.triangle.weights[0] + variation.triangle.weights[1] + variation.triangle.weights[2] - 1) < 1e-9,
);
assert.ok(variation.faceOverrides.jawWidth >= -1 && variation.faceOverrides.jawWidth <= 1);
assert.ok(variation.faceOverrides.noseLength >= -1 && variation.faceOverrides.noseLength <= 1);

// 5. Validation & clamping & MAX_SKIN_LAYERS enforcement
const valid = validateAvatarCreatorStyle({
  faceTriangle: { enabled: true, corners: ['evil', 'elven', 'cyber'], weights: [1, 1, 2] },
  skin: { metallic: 99, wrinkleIntensity: -3 },
  eyes: {
    heterochromia: true,
    leftIrisColor: '#22d3ee',
    rightIrisColor: 'not-a-hex',
    pupilType: 'cyber',
    scleraColor: 'black',
    emissiveGlow: 5,
  },
  skinLayers: Array.from({ length: 12 }, (_, i) => ({
    ...createDefaultSkinLayer('cyberware_seams', `layer-${i}`),
    scale: 10,
    rotationDeg: 999,
    offsetX: -5,
    offsetY: 5,
  })),
  hair: { baseColor: '#112233', highlightColor: '#abcdef', highlightStrength: 2, graying: -1 },
});
assert.equal(valid.faceTriangle.corners[0], 'heroic');
assert.equal(valid.faceTriangle.corners[1], 'elven');
assert.equal(valid.skin.metallic, 1);
assert.equal(valid.skin.wrinkleIntensity, 0);
assert.equal(valid.eyes.leftIrisColor, '#22D3EE');
assert.equal(valid.eyes.rightIrisColor, '#22D3EE');
assert.equal(valid.eyes.emissiveGlow, 1);
assert.equal(valid.skinLayers.length, MAX_SKIN_LAYERS);
assert.equal(valid.skinLayers[0].scale, 2.5);
assert.equal(valid.skinLayers[0].rotationDeg, 180);
assert.equal(valid.skinLayers[0].offsetX, -1);
assert.equal(valid.skinLayers[0].offsetY, 1);
assert.equal(valid.hair.highlightStrength, 1);
assert.equal(valid.hair.graying, 0);

// 6. Edge-case hardening tests (CC-02 adversarial review regressions)
const maxNorm = normalizeTriangleWeights(Number.MAX_VALUE, Number.MAX_VALUE, 0);
assert.ok(Math.abs(maxNorm[0] - 0.5) < 1e-6 && Math.abs(maxNorm[1] - 0.5) < 1e-6, 'MAX_VALUE overflow');

const tinyNorm = normalizeTriangleWeights(1e-8, 0, 0);
assert.ok(Math.abs(tinyNorm[0] - 1) < 1e-6, 'tiny non-zero weight preserves vertex');

const extB = barycentricFromTrianglePoint(0.1, 1.5);
assert.deepEqual([...extB], [0, 1, 0], 'exterior below vertex B snaps to B');
const extA = barycentricFromTrianglePoint(0.5, -0.5);
assert.deepEqual([...extA], [1, 0, 0], 'exterior above vertex A snaps to A');
const extNaN = barycentricFromTrianglePoint(Number.NaN, 0.5);
assert.ok(Math.abs(extNaN[0] + extNaN[1] + extNaN[2] - 1) < 1e-6, 'NaN point falls back safely');

// Invalid preset IDs & non-array tuples must never credit heroic or throw
const badTuple = resolveFacePresetTargetWeights({
  enabled: true,
  corners: ['evil', 'unknown', 'cyber'],
  weights: [0.5, 0.25, 0.25],
});
assert.equal(badTuple.sd_face_preset_0, 0, 'unknown preset must not map to heroic');
assert.ok(Math.abs(badTuple.sd_face_preset_7 - 0.25) < 1e-6);
assert.equal(
  resolveFacePresetTargetWeights({ enabled: true, corners: null, weights: null }).sd_face_preset_0,
  0,
);

// Duplicate layer IDs must stay unique across validation
const dupLayers = validateAvatarCreatorStyle({
  skinLayers: [
    { ...createDefaultSkinLayer('scar', 'scar-1'), enabled: true },
    { ...createDefaultSkinLayer('scar', 'scar-1'), enabled: 'false' },
    { ...createDefaultSkinLayer('scar', 'scar-1'), enabled: false },
  ],
});
const dupIds = new Set(dupLayers.skinLayers.map((l) => l.id));
assert.equal(dupIds.size, 3, 'duplicate layer IDs must be deduplicated');
assert.equal(dupLayers.skinLayers[1].enabled, true, 'non-boolean enabled coerces to true');
assert.equal(dupLayers.skinLayers[2].enabled, false, 'boolean false preserved');

// generateSimilarFaceVariation must sanitize invalid rng() and strip unknown keys
const safeVar = generateSimilarFaceVariation(
  defStyle.faceTriangle,
  { jawWidth: 0.4, evilKey: 0.9 },
  () => Number.NaN,
);
assert.ok(Number.isFinite(safeVar.faceOverrides.jawWidth), 'NaN rng sanitized');
assert.equal('evilKey' in safeVar.faceOverrides, false, 'unknown key stripped');

// Array / Date passed to validateAvatarCreatorStyle must return defaults
assert.deepEqual(validateAvatarCreatorStyle([]), createDefaultAvatarCreatorStyle());
assert.deepEqual(validateAvatarCreatorStyle(new Date()), createDefaultAvatarCreatorStyle());

// createDefaultSkinLayer deterministic collision-free IDs
const existing = new Set(['scar-0', 'scar-1']);
const freshLayer = createDefaultSkinLayer('scar', '  scar-1  ', existing);
assert.equal(freshLayer.id, 'scar-2');

// withAvatarCreatorStyle round-trip helper + JSON serialization
const attached = withAvatarCreatorStyle({ preset: 'human', traits: {}, colors: {}, body: {} }, {
  skin: { metallic: 0.6, wrinkleIntensity: 0.25 },
});
const roundTripped = validateAvatarCreatorStyle(JSON.parse(JSON.stringify(attached.creator_style)));
assert.equal(roundTripped.skin.metallic, 0.6);
assert.equal(roundTripped.skin.wrinkleIntensity, 0.25);

// 7. Layer & shader hygiene checks (repoRoot-relative via import.meta.url)
const domainSrc = fs.readFileSync(
  path.join(repoRoot, 'src/domains/character/avatar/creator-style-contract.ts'),
  'utf8',
);
assert.ok(
  !/from ['"](three(\/.*)?|react(-dom)?|@pixiv\/three-vrm)['"]|import\(|window\.|document\.|fetch\(|localStorage/.test(
    domainSrc,
  ),
  'domain must be pure (no React/Three/DOM/network)',
);
const shaderSrc = fs.readFileSync(
  path.join(repoRoot, 'src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts'),
  'utf8',
);
assert.ok(!/onBeforeCompile|ShaderMaterial|RawShaderMaterial/.test(shaderSrc), 'zero custom GLSL injection');
assert.ok(/disposeTextures|tex\.dispose|\.dispose\(\)/.test(shaderSrc), 'strict GPU texture disposal');

console.log('cc-02-creator-style-check: PASS');
