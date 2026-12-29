#!/usr/bin/env node
/**
 * Self-test: Issue #1498 Slice 3 — Octahedral impostor forests, near-zoom grass tufts,
 * continuous view curves + diorama tilt-shift, dedicated Post-PostFX overlay pass, and
 * SolavisDynamicResolutionController integration.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createJiti } from 'jiti';

const root = process.cwd();
const jiti = createJiti(import.meta.url, { esmResolve: true });

// 1) LOC & static architecture guards
const grassPath = path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts');
const octPath = path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts');
const curvesPath = path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-view-curves.ts');
const fxPath = path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts');
const loopPath = path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts');

const grassSrc = fs.readFileSync(grassPath, 'utf8');
const octSrc = fs.readFileSync(octPath, 'utf8');
const fxSrc = fs.readFileSync(fxPath, 'utf8');
const loopSrc = fs.readFileSync(loopPath, 'utf8');

const grassLines = grassSrc.split('\n').length;
const octLines = octSrc.split('\n').length;
assert.ok(grassLines < 400, `atlas-three-grass-tufts.ts must stay < 400 LOC (got ${grassLines})`);
assert.ok(octLines < 500, `atlas-three-octahedral-forest.ts must stay < 500 LOC (got ${octLines})`);
for (const [rel, maxLoc] of [
  ['src/infrastructure/world/atlas-three/atlas-three-runtime.ts', 941],
  ['src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts', 976],
  ['src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts', 800],
]) {
  const n = fs.readFileSync(path.join(root, rel), 'utf8').split('\n').length;
  assert.ok(n <= maxLoc, `${rel} exceeded ratchet ${maxLoc} (got ${n})`);
}

// 2) View curves & diorama tilt-shift gating
const curvesMod = await jiti.import(curvesPath);
const { evaluateAtlasViewCurves, applyViewCurvesToColorGrading } = curvesMod;

for (const bad of [
  { presetId: 'high', viewSpan: 95, pitchRad: Math.PI / 2, political: false, topDown: true, indoor: false },
  { presetId: 'high', viewSpan: 95, pitchRad: 0.6, political: true, topDown: false, indoor: false },
  { presetId: 'high', viewSpan: 95, pitchRad: 0.6, political: false, topDown: false, indoor: true },
  { presetId: 'lite', viewSpan: 95, pitchRad: 0.6, political: false, topDown: false, indoor: false },
  { presetId: 'high', viewSpan: 95, pitchRad: 0.6, political: false, topDown: false, indoor: false, reducedMotion: true },
]) {
  const c = evaluateAtlasViewCurves(bad);
  assert.equal(c.tiltShiftStrength, 0, `tiltShiftStrength must be 0 for ${JSON.stringify(bad)}`);
}

const nearHigh = evaluateAtlasViewCurves({ presetId: 'high', viewSpan: 95, pitchRad: 0.56, political: false, topDown: false, indoor: false });
const nearBalanced = evaluateAtlasViewCurves({ presetId: 'balanced', viewSpan: 95, pitchRad: 0.56, political: false, topDown: false, indoor: false });
const midHigh = evaluateAtlasViewCurves({ presetId: 'high', viewSpan: 320, pitchRad: 0.62, political: false, topDown: false, indoor: false });
const farHigh = evaluateAtlasViewCurves({ presetId: 'high', viewSpan: 1100, pitchRad: 0.72, political: false, topDown: false, indoor: false });
assert.ok(nearHigh.tiltShiftStrength > 0.15 && nearHigh.tiltShiftStrength <= 0.30, `expected subtle near high tilt-shift <= 0.30, got ${nearHigh.tiltShiftStrength}`);
assert.ok(nearBalanced.tiltShiftStrength > 0.1 && nearBalanced.tiltShiftStrength <= 0.20, `expected subtle near balanced tilt-shift <= 0.20, got ${nearBalanced.tiltShiftStrength}`);
assert.ok(nearHigh.tiltShiftStrength > midHigh.tiltShiftStrength && midHigh.tiltShiftStrength > farHigh.tiltShiftStrength, 'tilt-shift must fade smoothly with zoom');
assert.ok(nearHigh.shadowFade > farHigh.shadowFade, 'shadowFade must fade smoothly with zoom');
assert.ok(nearHigh.cloudShadowFade > farHigh.cloudShadowFade, 'cloudShadowFade must fade smoothly with zoom');
assert.ok(nearHigh.impostorOpacity > farHigh.impostorOpacity, 'impostorOpacity must fade smoothly in overview');
assert.equal(farHigh.tiltShiftStrength, 0, 'tilt-shift must be 0 at wide overview');
for (const nonFinite of [NaN, Infinity, -Infinity]) {
  const nf = evaluateAtlasViewCurves({ presetId: 'high', viewSpan: nonFinite, pitchRad: 0.6, political: true, topDown: false, indoor: false });
  assert.equal(nf.shadowFade, 0, `non-finite viewSpan (${nonFinite}) must yield shadowFade=0`);
  assert.equal(nf.hazeFade, 0);
  assert.equal(nf.tiltShiftStrength, 0);
  assert.equal(nf.impostorOpacity, 0);
}

const graded = applyViewCurvesToColorGrading(
  { enabled: true, contrast: 1.1, saturation: 1.16, warmth: 0.1, exposureBias: 0.02, shadowLift: 0.04, tiltShiftStrength: 0 },
  nearHigh,
);
assert.equal(graded.enabled, true);
assert.equal(graded.tiltShiftStrength, nearHigh.tiltShiftStrength);
const neutralPolitical = applyViewCurvesToColorGrading(
  { enabled: true, contrast: 1.1, saturation: 1.16, warmth: 0.1, exposureBias: 0.02, shadowLift: 0.04, tiltShiftStrength: 0.3 },
  evaluateAtlasViewCurves({ presetId: 'high', viewSpan: 95, pitchRad: 0.6, political: true, topDown: false, indoor: false }),
);
assert.equal(neutralPolitical.enabled, false);
assert.equal(neutralPolitical.tiltShiftStrength, 0);

// 3) Grass tufts strict biome/slope/exclusion rules + budgets + wind + dispose
const grassMod = await jiti.import(grassPath);
const tcRules = await jiti.import(path.join(root, 'src/domains/world/terra-cona/terra-cona-world-rules.ts'));
const { ATLAS_GRASS_TUFT_CAPS, AtlasThreeGrassTufts, isGrassTuftPlacementAllowed } = grassMod;
assert.deepEqual(ATLAS_GRASS_TUFT_CAPS, { high: 2600, balanced: 1300, lite: 0 });
const exclusions = tcRules.getTerraConaEcologyExclusions();
const network = tcRules.getTerraConaWorldRoadNetwork();
for (const forbiddenBiome of [0, 3, 4, 5, 6, 7]) {
  assert.equal(
    isGrassTuftPlacementAllowed({ x: 690, z: 385, biome: forbiddenBiome, elev: 4, slope: 0.05, exclusions, network }),
    false,
    `biome ${forbiddenBiome} must never spawn grass tufts`,
  );
}
assert.equal(
  isGrassTuftPlacementAllowed({ x: 690, z: 385, biome: 1, elev: 4, slope: 0.45, exclusions, network }),
  false,
  'steep cliffs must never spawn grass tufts',
);
assert.equal(
  isGrassTuftPlacementAllowed({ x: 690, z: 385, biome: 1, elev: 0.2, slope: 0.05, exclusions, network }),
  false,
  'submerged/shoreline cells must never spawn grass tufts',
);
const reliefMod = await jiti.import(path.join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
assert.equal(
  isGrassTuftPlacementAllowed({ x: 20, z: 20, biome: 1, elev: reliefMod.sampleTerraConaReliefElevation(20, 20), slope: 0.05, exclusions, network }),
  false,
  'ocean must never spawn grass tufts',
);
const tufts = new AtlasThreeGrassTufts();
assert.equal(
  tufts.sync({ enabled: true, political: false, indoor: false, topDown: false, qualityTier: 'lite', viewSpan: 80, focusX: 695, focusZ: 392, elapsedSec: 1 }),
  0,
  'lite tier must spawn 0 grass tufts',
);
assert.equal(
  tufts.sync({ enabled: true, political: false, indoor: false, topDown: false, qualityTier: 'high', viewSpan: 240, focusX: 695, focusZ: 392, elapsedSec: 1 }),
  0,
  'far zoom must spawn 0 grass tufts',
);
const nearPlaced = tufts.sync({ enabled: true, political: false, indoor: false, topDown: false, qualityTier: 'high', viewSpan: 95, focusX: 695, focusZ: 392, elapsedSec: 1 });
assert.ok(nearPlaced > 0 && nearPlaced <= 2600, `expected 1..2600 grass tufts around Dornell meadow, got ${nearPlaced}`);
tufts.dispose();
tufts.dispose(); // idempotent
assert.equal(tufts.getStats().disposed, true);

// 4) Octahedral forest & grass contracts (Solavis-Only barrel, postFx double-gamma guard, listener dedup, zoom ramp)
assert.ok(octSrc.includes("from '../../solavis-engine'"), 'octahedral forest must import from solavis-engine barrel');
assert.ok(octSrc.includes('SolavisOctahedralImpostorBuilder'), 'must use SolavisOctahedralImpostorBuilder');
assert.ok(octSrc.includes('createSolavisImpostorInstancedMesh'), 'must use createSolavisImpostorInstancedMesh');
assert.ok(octSrc.includes('uPostFxActive < 0.5'), 'must guard tonemapping/colorspace under PostFX');
assert.ok(octSrc.includes('setPostFxActive('), 'must expose setPostFxActive for fallback path');
assert.ok(octSrc.includes('boundImgTargets') && octSrc.includes("'error'"), 'must dedupe image load listeners and handle error');
assert.ok(!octSrc.includes('createFoliageMaterial('), 'bake template must use static non-swaying material');
assert.ok(octSrc.includes('replaceChecked('), 'shader patch anchors must be asserted');
assert.ok(octSrc.includes('uBubbleOuterR') && octSrc.includes('uImpostorOpacity'), 'must include smooth bubble & opacity cutout');
assert.ok(octSrc.includes('handleContextRestored') && octSrc.includes('disposeLayers'), 'must support context restore & dispose');
assert.ok(grassSrc.includes('uZoomFade'), 'grass tufts must ramp smoothly via uZoomFade instead of popping at max span');
assert.equal(
  isGrassTuftPlacementAllowed({ x: 690, z: 385, biome: 1, elev: NaN, slope: 0.05, exclusions, network }),
  false,
  'NaN elevation must be rejected',
);
assert.equal(
  isGrassTuftPlacementAllowed({ x: 690, z: 385, biome: 1, elev: 4, slope: NaN, exclusions, network }),
  false,
  'NaN slope must be rejected',
);

// 5) Runtime FX Post-PostFX overlay pass + grid colorspace + Dynamic Resolution gating
const shadersSrc = fs.readFileSync(path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts'), 'utf8');
const envRigSrc = fs.readFileSync(path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts'), 'utf8');
assert.ok(shadersSrc.includes('GRID_FRAGMENT') && shadersSrc.includes('uniform float uPostFxActive;') && shadersSrc.match(/GRID_FRAGMENT[\s\S]*colorspace_fragment/), 'GRID_FRAGMENT must guard tonemapping/colorspace behind uPostFxActive');
assert.ok(envRigSrc.match(/gridMat[\s\S]*uPostFxActive/), 'gridMat must declare uPostFxActive uniform');
assert.ok(fxSrc.includes('renderPostFxWithSharpOverlays'), 'must render overlays in a dedicated Post-PostFX pass');
assert.ok(fxSrc.includes('gridInOverlayPass = topDown') && fxSrc.includes('addDepthFreeLeaves'), 'Post-PostFX pass must preserve oblique depth occlusion');
assert.ok(fxSrc.includes('clearDepth()') && fxSrc.includes('node.layers.set(1)'), 'Post-PostFX pass must use layer 1 + clearDepth');
assert.ok(fxSrc.includes('savedBackground = this.scene.background') && fxSrc.includes('this.scene.background = null;') && fxSrc.includes('this.scene.background = savedBackground;'), 'Post-PostFX pass must suppress and restore scene.background');
assert.ok(fxSrc.includes('finally {') && fxSrc.includes('camera.layers.mask = savedCamMask'), 'must restore layers & autoClear in finally');
assert.ok(fxSrc.includes('octahedralForest.setPostFxActive(active)'), 'setPostFxShaderFlag must update octahedralForest');
assert.ok(fxSrc.includes('SolavisDynamicResolutionController') && fxSrc.includes('enabled: false,'), 'dynRes must construct disabled');
assert.ok(fxSrc.includes('!params.indoor') && fxSrc.includes('this.dynRes.reset()'), 'dynRes must disable indoors and reset on re-enable');
assert.ok(loopSrc.includes('noteNonFullRateFrame()') && loopSrc.includes('ctx.fx.recordFrameTime(dt, now, needsFullRate && !resized)'), 'must feed only consecutive full-rate non-resize frames into dynRes');

console.log(
  `[atlas-1498-s3-impostors-grass-overlays] PASS ` +
    `(grassLoc=${grassLines}<400, nearTufts=${nearPlaced}, tiltNear=${nearHigh.tiltShiftStrength}, mid=${midHigh.tiltShiftStrength}, far=${farHigh.tiltShiftStrength})`,
);
