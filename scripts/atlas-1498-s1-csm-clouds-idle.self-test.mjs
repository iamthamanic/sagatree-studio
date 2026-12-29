/**
 * Self-test for Issue #1498 Slice 1:
 *  - Solavis-Only imports (zero raw Three.js CSM/PostFX constructors outside solavis-engine)
 *  - Fantasy-diorama color grading presets & political/indoor/lite disablement
 *  - Drifting cloud shadow zoom curve, night precedence & political/top-down/lite disablement
 *  - Dynamic tree & near-zoom city-fabric shadow casting vs 2D contact blobs
 *  - Political CSM mute (zero 3x washout), indoor lighting dir & non-clobbering sun toggle
 *  - Water shader `uHasCloudShadowMap` null-texture guard & idle-loop throttle gating
 *  - Half-res Nahzoom GTAO on `high`
 *  - LOC ratchet caps intact (`atlas-three-runtime.ts <= 941`, `atlas-three-terra-cona.ts <= 976`,
 *    `atlas-three-city-blueprint-meshy.ts <= 800`, `atlas-three-csm-clouds.ts < 500`)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createJiti } from 'jiti';

const root = process.cwd();
const jiti = createJiti(import.meta.url);

const csmMod = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts'),
);
const postFxMod = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-postfx.ts'),
);
const shadersMod = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts'),
);

// 1) Color grading presets & strict disablement on lite / indoor / political
assert.equal(csmMod.resolveAtlasColorGradingParams({ presetId: 'lite', lightingMode: 'day', indoor: false, political: false }).enabled, false);
assert.equal(csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'day', indoor: true, political: false }).enabled, false);
assert.equal(csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'day', indoor: false, political: true }).enabled, false);
const gDay = csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'day', indoor: false, political: false, fog: 'clear' });
const gGolden = csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'evening', indoor: false, political: false });
const gMist = csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'day', indoor: false, political: false, fog: 'mist' });
const gNight = csmMod.resolveAtlasColorGradingParams({ presetId: 'high', lightingMode: 'night', indoor: false, political: false });
assert.equal(gDay.enabled, true);
assert.ok(gDay.warmth > 0 && gDay.shadowLift > 0, 'day preset must be warm with gentle shadowLift');
assert.ok(gGolden.warmth > gDay.warmth, 'golden hour must be warmer than day');
assert.ok(gMist.shadowLift > gDay.shadowLift, 'morning mist must lift valley shadows');
assert.ok(gNight.warmth < 0, 'moonlight preset must be cool so warm city torches pop');

// 2) Cloud shadow zoom curve, night storm precedence & disablement
const cNear = csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 200, lightingMode: 'day' });
const cMid = csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 910, lightingMode: 'day' });
const cFar = csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 1300, lightingMode: 'day' });
const cNightStorm = csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 200, lightingMode: 'night', weather: 'storm' });
assert.equal(cNear.enabled, true);
assert.equal(cNear.zoomFade, 1);
assert.ok(cMid.zoomFade > 0.4 && cMid.zoomFade < 0.6, `expected mid fade ~0.5, got ${cMid.zoomFade}`);
assert.equal(cFar.enabled, false);
assert.equal(cNightStorm.intensity, 0.18, 'night storm must stay dimmed to night level');
assert.equal(csmMod.resolveAtlasCloudShadowParams({ presetId: 'lite', indoor: false, political: false, topDown: false, viewSpan: 200, lightingMode: 'day' }).enabled, false);
assert.equal(csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: true, topDown: false, viewSpan: 200, lightingMode: 'day' }).enabled, false);
assert.equal(csmMod.resolveAtlasCloudShadowParams({ presetId: 'high', indoor: false, political: false, topDown: true, viewSpan: 200, lightingMode: 'day' }).enabled, false);

// 3) Dynamic shadow policy: trees & near-zoom city fabric vs 2D contact blobs
assert.deepEqual(csmMod.resolveAtlasDynamicShadowPolicy({ presetId: 'high', viewSpan: 120, political: false, indoor: false, softwareWebGl: false }), { treeCastShadow: true, treeShadowBlobsVisible: false, cityFabricCastShadow: true, buildingShadowBlobsVisible: false });
assert.deepEqual(csmMod.resolveAtlasDynamicShadowPolicy({ presetId: 'high', viewSpan: 185, political: false, indoor: false, softwareWebGl: false }), { treeCastShadow: true, treeShadowBlobsVisible: false, cityFabricCastShadow: false, buildingShadowBlobsVisible: true });
assert.deepEqual(csmMod.resolveAtlasDynamicShadowPolicy({ presetId: 'balanced', viewSpan: 80, political: false, indoor: false, softwareWebGl: false }), { treeCastShadow: true, treeShadowBlobsVisible: false, cityFabricCastShadow: true, buildingShadowBlobsVisible: false });
assert.deepEqual(csmMod.resolveAtlasDynamicShadowPolicy({ presetId: 'balanced', viewSpan: 300, political: false, indoor: false, softwareWebGl: false }), { treeCastShadow: false, treeShadowBlobsVisible: true, cityFabricCastShadow: false, buildingShadowBlobsVisible: true });
assert.deepEqual(csmMod.resolveAtlasDynamicShadowPolicy({ presetId: 'lite', viewSpan: 80, political: false, indoor: false, softwareWebGl: false }), { treeCastShadow: false, treeShadowBlobsVisible: true, cityFabricCastShadow: false, buildingShadowBlobsVisible: true });

// 4) Half-res GTAO on high Nahzoom
const ao = postFxMod.resolveAtlasContactAoParams({ presetId: 'high', indoor: false, political: false, topDown: false, viewSpan: 140 });
assert.equal(ao.enabled, true);
assert.equal(ao.halfRes, true);

// 5) Sculptural sun elevations (day, golden hour, night lower than legacy)
const elev = (d) => d[1] / Math.hypot(d[0], d[2]);
const dayElev = elev(shadersMod.OUTDOOR_LIGHTING.day.sunDir);
const eveElev = elev(shadersMod.OUTDOOR_LIGHTING.evening.sunDir);
const nightElev = elev(shadersMod.OUTDOOR_LIGHTING.night.sunDir);
assert.ok(dayElev < elev([-12, 16, 10]), 'day sun must be lower than legacy');
assert.ok(eveElev < dayElev, 'golden hour sun must be lower than day');
assert.ok(nightElev < elev([8, 15, -10]), 'moonlight must be lower than legacy');

// 6) Source hygiene, review fixes & LOC caps
const read = (p) => readFileSync(join(root, p), 'utf8');
const lineCount = (p) => read(p).trimEnd().split('\n').length;
const csmSrc = read('src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts');
const fxSrc = read('src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts');
const shaderSrc = read('src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts');
const tcSrc = read('src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts');
const meshySrc = read('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts');

assert.ok(!/three\/addons\/csm\/CSM/.test(csmSrc), 'must import CSM exclusively from solavis-engine');
assert.ok(csmSrc.includes("from '../../solavis-engine'"), 'must consume solavis-engine barrel');
assert.ok(csmSrc.includes('this.setCsmLightsEnabled(false);'), 'political mode must disable CSM lights to prevent 3x washout');
assert.ok(csmSrc.includes("obj.name.startsWith('atlas3:terrain-chunk:')"), 'isTerrain must match terrain chunks specifically');
assert.ok(!csmSrc.includes('followExtent:'), 'must omit explicit followExtent so maxFar resizes follow-fallback');
assert.ok(fxSrc.includes('INDOOR_LIGHTING'), 'indoor scenes must use INDOOR_LIGHTING.sunDir');
assert.ok(fxSrc.includes('params.sun.visible = !csmRes.ownsSunLight;'), 'must toggle legacy sun visibility without clobbering intensity');
assert.ok(fxSrc.includes('!params.indoor && !params.topDown && this.envRig.infiniteOcean.visible'), 'idle ocean animation must stay off indoors and in top-down');
assert.ok(shaderSrc.includes('uHasCloudShadowMap > 0.5'), 'water shader must guard against null cloud shadow texture');
assert.ok(tcSrc.includes("'building-shadow-blob'") && tcSrc.includes('lod1Items, blueprint.ringWall?.towers'), 'lod1/tower contact blobs must stay visible');
assert.ok(meshySrc.includes("first.lod === 'game'"), 'city-blueprint-meshy must tag only game-tier lots as city-fabric');
assert.ok(meshySrc.includes("'tree-shadow-blob'"), 'city-blueprint-meshy park trees must mount tree-shadow-blob meshes');

assert.ok(lineCount('src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts') < 500, 'csm-clouds < 500 LOC');
assert.ok(lineCount('src/infrastructure/world/atlas-three/atlas-three-runtime.ts') <= 941, 'runtime LOC ratchet');
assert.ok(lineCount('src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts') <= 976, 'terra-cona LOC ratchet');
assert.ok(lineCount('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts') <= 800, 'city-blueprint-meshy LOC ratchet');

console.log(
  `atlas-1498-s1-csm-clouds-idle.self-test: PASS (dayElev=${dayElev.toFixed(2)}, eveElev=${eveElev.toFixed(2)}, nightElev=${nightElev.toFixed(2)}, csmCloudsLoc=${lineCount('src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts')}, meshyLoc=${lineCount('src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts')}, 0 violations)`,
);
