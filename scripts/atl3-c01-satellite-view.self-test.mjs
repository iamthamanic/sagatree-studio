#!/usr/bin/env node
/**
 * atl3-c01-satellite-view.self-test — #1299 (ATL3-C01)
 * Synthetic Satellite Top-Down View: calibrated ground-span presets,
 * render profile formulas, camera rig / fog / truthful scale HUD,
 * cross-mode parity evaluation, and source/contract invariants.
 *
 * Location: scripts/atl3-c01-satellite-view.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const sat = jiti(join(root, 'src/domains/world/atlas/atlas-satellite-view.ts'));
const cam = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-camera.ts'));
const target = jiti(join(root, 'src/domains/world/atlas/atlas-renderer-target.ts'));

function makeFeature(id, authority = 'canonical', gmOnly = false) {
  return { id, authority, gmOnly };
}

function makeSnapshot(overrides = {}) {
  return {
    mode: 'ortho-topdown',
    focusX: 120,
    focusZ: -45,
    yawRad: 0.35,
    span: 100,
    pitchRad: Math.PI / 2,
    clearRootCount: 0,
    features: [
      makeFeature('room-1', 'canonical', false),
      makeFeature('wall-1', 'canonical', false),
      makeFeature('door-1', 'canonical', false),
      makeFeature('scat-tree-1', 'suggestive', false),
      makeFeature('mist-1', 'atmospheric', false),
    ],
    ...overrides,
  };
}

// 1) Calibrated presets & resolveAtlasSatelliteSpanForMeters
test('1) ATLAS_SATELLITE_CALIBRATED_PRESETS & resolveAtlasSatelliteSpanForMeters', () => {
  assert.equal(sat.ATLAS_SATELLITE_CALIBRATED_PRESETS.length, 3);
  assert.deepEqual(
    sat.ATLAS_SATELLITE_CALIBRATED_PRESETS.map((p) => ({
      id: p.id,
      targetGroundMeters: p.targetGroundMeters,
      labelDe: p.labelDe,
      fallbackSpanWu: p.fallbackSpanWu,
    })),
    [
      { id: 'sat-1000m', targetGroundMeters: 1000, labelDe: '1000 m', fallbackSpanWu: 500 },
      { id: 'sat-200m', targetGroundMeters: 200, labelDe: '200 m', fallbackSpanWu: 100 },
      { id: 'sat-30m', targetGroundMeters: 30, labelDe: '30 m', fallbackSpanWu: 15 },
    ],
  );

  // Calibrated resolution: exact 2 * spanWu * metersPerUnit === targetGroundMeters
  for (const preset of sat.ATLAS_SATELLITE_CALIBRATED_PRESETS) {
    for (const metersPerUnit of [0.5, 1, 2.5, 10]) {
      const res = sat.resolveAtlasSatelliteSpanForMeters(
        preset.targetGroundMeters,
        metersPerUnit,
        preset.fallbackSpanWu,
      );
      assert.equal(res.calibrated, true);
      assert.equal(res.fallbackReason, 'none');
      assert.ok(
        Math.abs(2 * res.spanWu * metersPerUnit - preset.targetGroundMeters) < 1e-9,
        `${preset.id} @ ${metersPerUnit} m/u exact ground span`,
      );
      assert.ok(
        Math.abs(res.groundMeters - preset.targetGroundMeters) < 1e-9,
        `${preset.id} @ ${metersPerUnit} m/u groundMeters matches target`,
      );
    }
  }

  // Clamping behavior stays honest with computed groundMeters
  const clampedHigh = sat.resolveAtlasSatelliteSpanForMeters(100000, 1, 500);
  assert.equal(clampedHigh.calibrated, true);
  assert.equal(clampedHigh.spanWu, 2400);
  assert.equal(clampedHigh.groundMeters, 4800);
  assert.equal(clampedHigh.fallbackReason, 'none');

  const clampedLow = sat.resolveAtlasSatelliteSpanForMeters(0.01, 10, 15);
  assert.equal(clampedLow.calibrated, true);
  assert.equal(clampedLow.spanWu, 0.08);
  assert.equal(clampedLow.groundMeters, 1.6);
  assert.equal(clampedLow.fallbackReason, 'none');

  // Uncalibrated fallbacks: NEVER invent meters
  for (const badMpu of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const res = sat.resolveAtlasSatelliteSpanForMeters(200, badMpu, 123);
    assert.equal(res.calibrated, false, `mpu=${String(badMpu)} must be uncalibrated`);
    assert.equal(res.groundMeters, null, `mpu=${String(badMpu)} must not invent meters`);
    assert.equal(res.fallbackReason, 'uncalibrated');
    assert.equal(res.spanWu, 123);
  }

  // Default fallback span when omitted
  const defaultFallback = sat.resolveAtlasSatelliteSpanForMeters(200, null);
  assert.equal(defaultFallback.calibrated, false);
  assert.equal(defaultFallback.groundMeters, null);
  assert.equal(defaultFallback.spanWu, 200);
  assert.equal(defaultFallback.fallbackReason, 'uncalibrated');

  // Invalid targets
  for (const badTarget of [0, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
    const res = sat.resolveAtlasSatelliteSpanForMeters(badTarget, 2, 77);
    assert.equal(res.calibrated, false, `target=${String(badTarget)} must be uncalibrated`);
    assert.equal(res.groundMeters, null, `target=${String(badTarget)} must return null groundMeters`);
    assert.equal(res.fallbackReason, 'invalid-target');
    assert.equal(res.spanWu, 77);
  }

  // Non-finite / out-of-range fallbackSpanWu is clamped safely (NaN uses default 200, +Infinity uses max)
  assert.equal(sat.resolveAtlasSatelliteSpanForMeters(200, null, 99999).spanWu, 2400);
  assert.equal(sat.resolveAtlasSatelliteSpanForMeters(200, null, -5).spanWu, 0.08);
  assert.equal(sat.resolveAtlasSatelliteSpanForMeters(200, null, Number.NaN).spanWu, 200);
  assert.equal(sat.resolveAtlasSatelliteSpanForMeters(200, null, Number.POSITIVE_INFINITY).spanWu, 200);
  // Overflow safety: tiny positive metersPerUnit does not invert to 0.08; huge metersPerUnit rejects non-finite groundMeters
  const tinyMpu = sat.resolveAtlasSatelliteSpanForMeters(1000, 1e-308, 200);
  assert.equal(tinyMpu.spanWu, 2400);
  const hugeMpu = sat.resolveAtlasSatelliteSpanForMeters(1000, 1e308, 200);
  assert.equal(hugeMpu.calibrated, false);
  assert.equal(hugeMpu.groundMeters, null);
  assert.equal(hugeMpu.fallbackReason, 'invalid-target');
});

// 2) resolveAtlasSatelliteRenderProfile
test('2) resolveAtlasSatelliteRenderProfile top-down vs legacy oblique/perspective formulas', () => {
  // Top-down outdoor & indoor fog and surface factors
  for (const distance of [40, 300, 1200]) {
    const d = Math.max(80, distance);
    const outdoor = sat.resolveAtlasSatelliteRenderProfile({
      mode: 'ortho-topdown',
      span: 100,
      aspect: 1.6,
      distance,
      indoor: false,
      maxTerrainElevation: 28,
      mapScale: 'world',
    });
    assert.equal(outdoor.isTopDown, true);
    assert.equal(outdoor.waterTopDownFactor, 1);
    assert.equal(outdoor.meadowTopDownFactor, 1);
    assert.ok(Math.abs(outdoor.fogExpDensity - 0.015 / d) < 1e-12);
    assert.ok(Math.abs(outdoor.fogNear - d * 1.1) < 1e-9);
    assert.ok(Math.abs(outdoor.fogFar - d * 7.0) < 1e-9);

    const indoor = sat.resolveAtlasSatelliteRenderProfile({
      mode: 'ortho-topdown',
      span: 15,
      aspect: 1.6,
      distance,
      indoor: true,
      maxTerrainElevation: 0,
      mapScale: 'interior',
    });
    assert.equal(indoor.isTopDown, true);
    assert.equal(indoor.waterTopDownFactor, 1);
    assert.equal(indoor.meadowTopDownFactor, 1);
    assert.ok(Math.abs(indoor.fogExpDensity - 0.04 / d) < 1e-12);
    assert.ok(Math.abs(indoor.fogNear - d * 1.15) < 1e-9);
    assert.ok(Math.abs(indoor.fogFar - d * 4.2) < 1e-9);
  }

  // Diagonal aspect-aware shadowHalf >= hypot(span, span * aspect) across 16:10, 16:9, and portrait
  const maxTerrainElevation = 28;
  for (const aspect of [0.462, 1.6, 16 / 9]) {
    for (const span of [15, 100, 500]) {
      const profile = sat.resolveAtlasSatelliteRenderProfile({
        mode: 'ortho-topdown',
        span,
        aspect,
        distance: span * 3,
        indoor: false,
        maxTerrainElevation,
        mapScale: 'world',
      });
      const expectedHalf = Math.min(1600, Math.hypot(span, span * aspect) * 1.05);
      assert.ok(
        profile.shadowHalf >= Math.hypot(span, span * aspect),
        `span=${span} aspect=${aspect.toFixed(4)} shadowHalf (${profile.shadowHalf}) >= hypot (${Math.hypot(span, span * aspect)})`,
      );
      assert.ok(Math.abs(profile.shadowHalf - expectedHalf) < 1e-9);
      assert.ok(
        profile.sunDist >= maxTerrainElevation * 3 + 40,
        `sunDist (${profile.sunDist}) covers maxTerrainElevation=${maxTerrainElevation}`,
      );
      assert.ok(
        profile.shadowFar >= profile.sunDist * 3.2 + maxTerrainElevation * 2,
        `shadowFar (${profile.shadowFar}) covers sunDist & maxTerrainElevation=${maxTerrainElevation}`,
      );
      assert.ok(profile.shadowFar > profile.sunDist + maxTerrainElevation);
      assert.ok(
        profile.shadowNormalBias >= 0.002 && profile.shadowNormalBias <= 0.028,
        `shadowNormalBias (${profile.shadowNormalBias}) in [0.002, 0.028]`,
      );
      assert.ok(
        profile.gridElevationY > maxTerrainElevation,
        `gridElevationY (${profile.gridElevationY}) clears maxTerrainElevation=${maxTerrainElevation}`,
      );
    }
  }

  // Settlement scale grid also clears maxTerrainElevation and focusElevation
  const settlementProfile = sat.resolveAtlasSatelliteRenderProfile({
    mode: 'ortho-topdown',
    span: 100,
    aspect: 1.6,
    distance: 300,
    indoor: false,
    maxTerrainElevation: 28,
    focusElevation: 32,
    mapScale: 'settlement',
  });
  assert.ok(settlementProfile.gridElevationY >= 32 + 0.5);
  assert.ok(settlementProfile.gridElevationY > 28);

  // Indoor shadowHalf caps at 78
  const indoorWide = sat.resolveAtlasSatelliteRenderProfile({
    mode: 'ortho-topdown',
    span: 100,
    aspect: 16 / 9,
    distance: 300,
    indoor: true,
  });
  assert.equal(indoorWide.shadowHalf, 78);

  // Legacy formulas for diorama-oblique & perspective
  for (const mode of ['diorama-oblique', 'perspective']) {
    for (const indoor of [false, true]) {
      for (const span of [15, 100, 500]) {
        const distance = span * 3;
        const d = Math.max(80, distance);
        const profile = sat.resolveAtlasSatelliteRenderProfile({
          mode,
          span,
          aspect: 16 / 9,
          distance,
          indoor,
          maxTerrainElevation: 28,
          focusElevation: 1,
          mapScale: indoor ? 'interior' : 'world',
        });
        assert.equal(profile.isTopDown, false);
        assert.equal(profile.waterTopDownFactor, 0);
        assert.equal(profile.meadowTopDownFactor, 0);
        const expectedFog = indoor ? 0.2 / d : 0.155 / d;
        assert.ok(
          Math.abs(profile.fogExpDensity - expectedFog) < 1e-12,
          `${mode} indoor=${indoor} fogExpDensity matches legacy formula`,
        );
        const expectedShadowHalf = Math.min(indoor ? 78 : 680, Math.max(1.4, span * 1.55));
        assert.ok(
          Math.abs(profile.shadowHalf - expectedShadowHalf) < 1e-9,
          `${mode} indoor=${indoor} span=${span} shadowHalf matches legacy formula`,
        );
        const expectedSunDist = Math.max(12, expectedShadowHalf * 2.1);
        assert.ok(Math.abs(profile.sunDist - expectedSunDist) < 1e-9);
        assert.ok(Math.abs(profile.shadowNear - Math.max(0.5, expectedSunDist * 0.08)) < 1e-9);
        assert.ok(Math.abs(profile.shadowFar - Math.max(40, expectedSunDist * 3.0)) < 1e-9);
      }
    }
  }
});

// 3) Camera rig, visible ground span, truthful scale HUD & fog band
test('3) buildAtlasThreeCameraRig, computeVisibleGroundSpanWu, formatAtlasTruthfulScaleHud & buildAtlasThreeFogBand', () => {
  // ortho-topdown always yields pitchRad === Math.PI / 2 and visibleGroundWu === 2 * span
  assert.equal(cam.defaultAtlasThreePitch('ortho-topdown'), Math.PI / 2);
  for (const rawPitch of [0, 0.4, 0.96, 1.2, 2.0]) {
    assert.equal(cam.clampAtlasThreePitch('ortho-topdown', rawPitch), Math.PI / 2);
  }
  for (const span of [0.2, 15, 100, 500, 1200]) {
    assert.equal(cam.autoAtlasThreePitchForSpan('ortho-topdown', span), Math.PI / 2);
    assert.equal(
      cam.computeVisibleGroundSpanWu({ mode: 'ortho-topdown', span, pitchRad: 0.7 }, 16 / 9),
      2 * span,
    );
  }

  // Mode switches preserve focusWorld, yawRad, and span
  const focus = { x: 42.5, y: 3.25, z: -88.75 };
  const yawRad = 0.63;
  const span = 100;
  const aspect = 16 / 10;
  const rigs = ['ortho-topdown', 'diorama-oblique', 'perspective'].map((mode) => ({
    mode,
    rig: cam.buildAtlasThreeCameraRig(
      {
        mode,
        x: focus.x,
        y: focus.y,
        z: focus.z,
        span,
        yawRad,
        pitchRad: cam.defaultAtlasThreePitch(mode),
      },
      aspect,
    ),
  }));

  const topDownRig = rigs[0].rig;
  assert.equal(topDownRig.perspective, false);
  assert.equal(topDownRig.eye[0], focus.x);
  assert.equal(topDownRig.eye[2], focus.z);
  assert.equal(topDownRig.eye[1], focus.y + topDownRig.distance);
  assert.deepEqual([...topDownRig.up], [-Math.sin(yawRad), 0, -Math.cos(yawRad)]);

  for (const { mode, rig } of rigs) {
    assert.deepEqual([...rig.at], [focus.x, focus.y, focus.z], `${mode} preserves focusWorld`);
    assert.equal(rig.halfHeight, span, `${mode} preserves span`);
    assert.ok(Math.abs(rig.halfWidth - span * aspect) < 1e-9, `${mode} preserves aspect-scaled halfWidth`);
  }

  // Yaw preserved across switches (up vector in top-down encodes yaw; horizontal eye offset in oblique/perspective encodes yaw)
  for (const { mode, rig } of rigs.slice(1)) {
    const dx = rig.eye[0] - rig.at[0];
    const dz = rig.eye[2] - rig.at[2];
    const derivedYaw = Math.atan2(dx, dz);
    assert.ok(Math.abs(derivedYaw - yawRad) < 1e-9, `${mode} preserves yawRad`);
  }

  // buildAtlasThreeFogBand attenuates outdoor & indoor density in ortho-topdown vs diorama-oblique
  const outdoorTopDownFog = cam.buildAtlasThreeFogBand(topDownRig, 'outdoor', 'ortho-topdown');
  const outdoorObliqueFog = cam.buildAtlasThreeFogBand(rigs[1].rig, 'outdoor', 'diorama-oblique');
  const outdoorPerspFog = cam.buildAtlasThreeFogBand(rigs[2].rig, 'outdoor', 'perspective');
  const d = Math.max(80, topDownRig.distance);
  assert.ok(
    Math.abs(outdoorTopDownFog.expDensity - 0.015 / d) < 1e-12,
    'outdoor ortho-topdown fog density is 0.015 / d',
  );
  assert.ok(
    outdoorTopDownFog.expDensity < outdoorObliqueFog.expDensity,
    'ortho-topdown outdoor fog density is attenuated vs diorama-oblique',
  );
  assert.ok(
    Math.abs(outdoorObliqueFog.expDensity - 0.155 / Math.max(80, rigs[1].rig.distance)) < 1e-12,
    'outdoor diorama-oblique fog density remains 0.155 / d',
  );
  assert.ok(
    Math.abs(outdoorPerspFog.expDensity - 0.155 / Math.max(80, rigs[2].rig.distance)) < 1e-12,
    'outdoor perspective fog density remains 0.155 / d',
  );

  const indoorTopDownFog = cam.buildAtlasThreeFogBand(topDownRig, 'indoor', 'ortho-topdown');
  const indoorObliqueFog = cam.buildAtlasThreeFogBand(rigs[1].rig, 'indoor', 'diorama-oblique');
  assert.ok(
    Math.abs(indoorTopDownFog.expDensity - 0.04 / d) < 1e-12,
    'indoor ortho-topdown fog density is 0.04 / d',
  );
  assert.ok(
    indoorTopDownFog.expDensity < indoorObliqueFog.expDensity,
    'ortho-topdown indoor fog density is attenuated vs diorama-oblique',
  );

  // formatAtlasTruthfulScaleHud never emits meters/km when metersPerUnit is null/invalid
  for (const mpu of [null, undefined, 0, -2]) {
    const hud = cam.formatAtlasTruthfulScaleHud(100, {
      mode: 'ortho-topdown',
      metersPerUnit: mpu,
    });
    assert.equal(hud.calibrated, false);
    assert.equal(hud.visibleMeters, null);
    assert.equal(hud.visibleGroundWu, 200);
    assert.equal(/\b(?:m|km|meter|kilometer)\b/i.test(hud.shortLabel), false, `shortLabel leaks metric unit: ${hud.shortLabel}`);
    assert.equal(/\b(?:m|km|meter|kilometer)\b/i.test(hud.detailTitleDe), false, `detailTitleDe leaks metric unit: ${hud.detailTitleDe}`);
    assert.ok(hud.shortLabel.includes('WE'));
    assert.ok(hud.detailTitleDe.includes('unkalibriert'));
  }

  // Calibrated HUD matches preset targets exactly
  for (const preset of sat.ATLAS_SATELLITE_CALIBRATED_PRESETS) {
    const resolved = sat.resolveAtlasSatelliteSpanForMeters(preset.targetGroundMeters, 2, preset.fallbackSpanWu);
    const hud = cam.formatAtlasTruthfulScaleHud(resolved.spanWu, {
      mode: 'ortho-topdown',
      metersPerUnit: 2,
    });
    assert.equal(hud.calibrated, true);
    assert.ok(Math.abs(hud.visibleGroundWu - 2 * resolved.spanWu) < 1e-9);
    assert.ok(Math.abs(hud.visibleMeters - preset.targetGroundMeters) < 1e-9);
    assert.equal(/\b(?:m|km)\b/.test(hud.shortLabel), true);
  }
});

// 4) evaluateAtlasSatelliteModeParity
test('4) evaluateAtlasSatelliteModeParity detects deltas, leaks, promotions, drift & pitch violations', () => {
  const ref = makeSnapshot({ mode: 'ortho-topdown' });
  const obliqueOk = makeSnapshot({
    mode: 'diorama-oblique',
    pitchRad: 0.96,
    yawRad: ref.yawRad + Math.PI * 2, // exact wrap-around equivalence
  });
  const perspOk = makeSnapshot({
    mode: 'perspective',
    pitchRad: 0.82,
    focusX: ref.focusX + 0.01,
    focusZ: ref.focusZ - 0.01,
    span: ref.span + 0.01,
    features: [
      ...ref.features.slice(0, 3),
      makeFeature('extra-atm', 'atmospheric', false), // non-canonical ignored for canonical parity
    ],
  });

  const clean = sat.evaluateAtlasSatelliteModeParity({
    reference: ref,
    candidates: [obliqueOk, perspOk],
    isPlayerView: true,
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.deltaCount, 0);
  assert.deepEqual(clean.missingCanonicalIds, []);
  assert.deepEqual(clean.extraCanonicalIds, []);
  assert.equal(clean.clearRootViolations, 0);
  assert.deepEqual(clean.unauthorizedGmLeaks, []);
  assert.deepEqual(clean.nonCanonicalPromotions, []);
  assert.deepEqual(clean.cameraDriftModes, []);
  assert.deepEqual(clean.topDownPitchViolations, []);

  // Missing and extra canonical IDs
  const missingExtra = sat.evaluateAtlasSatelliteModeParity({
    reference: ref,
    candidates: [
      makeSnapshot({
        mode: 'diorama-oblique',
        pitchRad: 0.96,
        features: [
          makeFeature('room-1', 'canonical'),
          makeFeature('wall-1', 'canonical'),
          makeFeature('extra-room-9', 'canonical'),
        ],
      }),
    ],
    isPlayerView: true,
  });
  assert.equal(missingExtra.ok, false);
  assert.deepEqual(missingExtra.missingCanonicalIds, ['door-1']);
  assert.deepEqual(missingExtra.extraCanonicalIds, ['extra-room-9']);
  assert.equal(missingExtra.deltaCount, 2);

  // clearRootCount > 0 sums total resets across reference and candidates
  const clearRootFail = sat.evaluateAtlasSatelliteModeParity({
    reference: makeSnapshot({ clearRootCount: 1 }),
    candidates: [makeSnapshot({ mode: 'perspective', pitchRad: 0.82, clearRootCount: 2 })],
    isPlayerView: false,
  });
  assert.equal(clearRootFail.ok, false);
  assert.equal(clearRootFail.clearRootViolations, 3);

  // Non-finite camera, pitch & clearRootCount values fail closed
  const nanReport = sat.evaluateAtlasSatelliteModeParity({
    reference: makeSnapshot({ mode: 'ortho-topdown', pitchRad: Number.NaN, clearRootCount: Number.NaN }),
    candidates: [makeSnapshot({ mode: 'diorama-oblique', pitchRad: 0.96, focusX: Number.NaN, yawRad: Number.POSITIVE_INFINITY })],
    isPlayerView: true,
  });
  assert.equal(nanReport.ok, false);
  assert.ok(nanReport.clearRootViolations >= 1);
  assert.deepEqual(nanReport.topDownPitchViolations, ['ortho-topdown']);
  assert.deepEqual(nanReport.cameraDriftModes, ['diorama-oblique']);

  // gmOnly leak when isPlayerView === true vs allowed when isPlayerView === false
  const withSecretRef = makeSnapshot({
    features: [...ref.features, makeFeature('secret-vault', 'canonical', true)],
  });
  const withSecretCand = makeSnapshot({
    mode: 'perspective',
    pitchRad: 0.82,
    features: [...ref.features, makeFeature('secret-vault', 'canonical', true)],
  });
  const gmLeak = sat.evaluateAtlasSatelliteModeParity({
    reference: withSecretRef,
    candidates: [withSecretCand],
    isPlayerView: true,
  });
  assert.equal(gmLeak.ok, false);
  assert.deepEqual(gmLeak.unauthorizedGmLeaks, ['secret-vault']);

  const gmAllowed = sat.evaluateAtlasSatelliteModeParity({
    reference: withSecretRef,
    candidates: [withSecretCand],
    isPlayerView: false,
  });
  assert.equal(gmAllowed.ok, true);
  assert.deepEqual(gmAllowed.unauthorizedGmLeaks, []);

  // scat-* promoted to canonical
  const scatterPromo = sat.evaluateAtlasSatelliteModeParity({
    reference: makeSnapshot({
      features: [...ref.features, makeFeature('scat-bush-7', 'canonical', false)],
    }),
    candidates: [
      makeSnapshot({
        mode: 'diorama-oblique',
        pitchRad: 0.96,
        features: [...ref.features, makeFeature('scat-bush-7', 'canonical', false)],
      }),
    ],
    isPlayerView: true,
  });
  assert.equal(scatterPromo.ok, false);
  assert.deepEqual(scatterPromo.nonCanonicalPromotions, ['scat-bush-7']);

  // Camera drift detection (focusX, focusZ, span, yawRad)
  const driftReport = sat.evaluateAtlasSatelliteModeParity({
    reference: ref,
    candidates: [
      makeSnapshot({ mode: 'diorama-oblique', pitchRad: 0.96, focusX: ref.focusX + 2 }),
      makeSnapshot({ mode: 'perspective', pitchRad: 0.82, yawRad: ref.yawRad + 0.1 }),
      makeSnapshot({ mode: 'diorama-oblique', pitchRad: 0.96, span: ref.span + 5 }),
      makeSnapshot({ mode: 'perspective', pitchRad: 0.82, focusZ: ref.focusZ - 1 }),
    ],
    isPlayerView: true,
  });
  assert.equal(driftReport.ok, false);
  assert.deepEqual(driftReport.cameraDriftModes, ['diorama-oblique', 'perspective']);

  // Non-pi/2 top-down pitch violation
  const badPitch = sat.evaluateAtlasSatelliteModeParity({
    reference: makeSnapshot({ mode: 'ortho-topdown', pitchRad: 1.2 }),
    candidates: [obliqueOk],
    isPlayerView: true,
  });
  assert.equal(badPitch.ok, false);
  assert.deepEqual(badPitch.topDownPitchViolations, ['ortho-topdown']);
});

// 5) Source & contract invariants
test('5) source & contract invariants (escape hatches, purity, target, docs, navRestoreView)', () => {
  const escapeHatchRe = new RegExp(
    [
      '\\bas\\s+' + 'any\\b',
      'as\\s+' + 'unknown\\s+' + 'as',
      ':\\s*' + 'any\\b',
      '<\\s*' + 'any\\s*>',
      'any' + '\\[\\]',
      '@' + 'ts-ignore',
      '@' + 'ts-expect-error',
      '@' + 'ts-nocheck',
      'eslint' + '-disable',
      'lucide' + '-react',
    ].join('|'),
  );
  const forbiddenWordingRe = new RegExp(
    'Three\\.js\\s+(?:is|ist)\\s+(?:the\\s+)?(?:productive|produktiv)',
    'i',
  );

  const codeFiles = [
    'src/domains/world/atlas/atlas-satellite-view.ts',
    'src/domains/world/atlas/index.ts',
    'src/infrastructure/world/atlas-three/atlas-three-camera.ts',
    'src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
    'src/infrastructure/world/atlas-three/atlas-three-runtime.ts',
    'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx',
    'scripts/atl3-c01-satellite-view.self-test.mjs',
  ];
  const e2eRel = 'e2e/atl3-c01-satellite-view.spec.ts';
  if (existsSync(join(root, e2eRel))) {
    codeFiles.push(e2eRel);
  }
  for (const rel of codeFiles) {
    const src = read(rel);
    assert.equal(escapeHatchRe.test(src), false, `${rel}: zero type escape hatches / banned icon imports`);
  }

  // Domain purity: no React, Three.js, DOM, Host SDK, fetch, or storage globals
  const domainSrc = read('src/domains/world/atlas/atlas-satellite-view.ts');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(domainSrc), false, 'no react import');
  assert.equal(/(?:from|import)\s+['"]three(?:\/|['"])/.test(domainSrc), false, 'no three import');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(domainSrc), false, 'no server import');
  assert.equal(/(?:from|import)\s+['"]hono(?:\/|['"])/.test(domainSrc), false, 'no hono import');
  assert.equal(/(?:from|import)\s+['"]@supabase(?:\/|['"])/.test(domainSrc), false, 'no supabase import');
  assert.equal(/(?:from|import)\s+['"]better-auth(?:\/|['"])/.test(domainSrc), false, 'no better-auth import');
  assert.equal(/\b(?:window|document|HTMLElement|CanvasRenderingContext2D|navigator|fetch|localStorage|sessionStorage|WebGLRenderingContext|THREE)\b/.test(domainSrc), false, 'no DOM/network/WebGL globals');

  // ATLAS_PRODUCT_3D_TARGET unchanged
  assert.equal(
    target.ATLAS_PRODUCT_3D_TARGET,
    'custom-webgl-prototype-runtime',
    'ATLAS_PRODUCT_3D_TARGET remains custom-webgl-prototype-runtime',
  );
  const targetSrc = read('src/domains/world/atlas/atlas-renderer-target.ts');
  assert.equal(
    /ATLAS_PRODUCT_3D_TARGET\s*:\s*AtlasRendererCandidateId\s*=\s*'custom-webgl-prototype-runtime'/.test(targetSrc),
    true,
    'atlas-renderer-target.ts source keeps custom-webgl-prototype-runtime',
  );

  // Forbidden wording guard in design/acceptance docs if present
  for (const docRel of [
    '.qa/design/atl3-c01-synthetic-satellite-view.md',
    '.qa/acceptance/atl3-c01-synthetic-satellite-view.md',
  ]) {
    if (existsSync(join(root, docRel))) {
      const docSrc = read(docRel);
      assert.equal(
        forbiddenWordingRe.test(docSrc),
        false,
        `${docRel}: zero forbidden productive-Three.js claim`,
      );
    }
  }

  // AtlasThreeWorkstation.tsx navRestoreView preserves 'ortho-topdown'
  const wsRel = 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx';
  const wsSrc = read(wsRel);
  const navRestoreMatch = wsSrc.match(/navRestoreView\.mode\s*===[\s\S]{0,220}/);
  assert.ok(navRestoreMatch, `${wsRel}: navRestoreView.mode branch exists`);
  assert.equal(
    /navRestoreView\.mode\s*===\s*'ortho-topdown'/.test(navRestoreMatch[0]),
    true,
    `${wsRel}: navRestoreView preserves 'ortho-topdown'`,
  );
});
