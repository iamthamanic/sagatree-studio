/**
 * ATL4-L01 (#1317): Dynamic time-of-day, fog, rain & lighting profile self-test.
 * Location: scripts/atl4-l01-atmosphere.self-test.mjs
 *
 * Verifies:
 * 1. Deterministic seed-driven atmosphere resolution (zero Math.random).
 * 2. Explicit Low / Balanced / High resource budgets (0 / 360 / 900 rain particles).
 * 3. Indoor & ortho-topdown satellite contracts (0 rain indoors, zero blanket fog in top-down).
 * 4. UnifiedCanvasDoc parse/serialize round-trip & legacy-doc compatibility.
 * 5. FE & Host party-map-projection secret redaction parity (unknown GM keys stripped).
 * 6. AtlasThreeRainSystem GPU lifecycle & disposal invariants.
 * 7. Source & architecture invariants (zero escape hatches, zero lucide-react, domain purity).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const {
  ATLAS_ATMOSPHERE_AUTHORITY,
  ATLAS_ATMOSPHERE_BUDGETS,
  defaultAtlasAtmosphereState,
  normalizeAtlasAtmosphere,
  parseAtlasAtmosphere,
  resolveAtlasAtmosphereRenderSpec,
} = jiti(join(root, 'src/domains/world/atlas/atlas-atmosphere.ts'));
const {
  emptyUnifiedCanvasDoc,
  parseUnifiedCanvasDoc,
  serializeUnifiedCanvasDoc,
} = jiti(join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'));
const {
  partyPayloadLeaksSecrets: feLeaks,
  redactUnifiedCanvasForParty: feRedact,
} = jiti(join(root, 'src/domains/world/atlas/party-map-projection.ts'));
const {
  partyPayloadLeaksSecrets: hostLeaks,
  redactUnifiedCanvasForParty: hostRedact,
} = jiti(join(root, 'server/src/modules/world/internal/party-map-projection.ts'));
const { AtlasThreeRainSystem } = jiti(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts'),
);

test('1) deterministic seed-driven render spec across time-of-day, fog & weather', () => {
  const state = normalizeAtlasAtmosphere({
    timeOfDay: 'night',
    fogPreset: 'dense',
    fogDensity: 0.85,
    weather: 'storm',
    rainIntensity: 0.9,
  });
  assert.equal(state.authority, ATLAS_ATMOSPHERE_AUTHORITY);

  const a = resolveAtlasAtmosphereRenderSpec({
    state,
    presetId: 'high',
    sceneSeed: 'dornhain.unified.v4',
    indoor: false,
  });
  const b = resolveAtlasAtmosphereRenderSpec({
    state,
    presetId: 'high',
    sceneSeed: 'dornhain.unified.v4',
    indoor: false,
  });
  assert.deepEqual(a, b, 'identical seed + state must yield identical render spec');

  const c = resolveAtlasAtmosphereRenderSpec({
    state,
    presetId: 'high',
    sceneSeed: 'other-scene-seed',
    indoor: false,
  });
  assert.notEqual(a.effectiveSeed, c.effectiveSeed, 'different scene seeds must diverge');
});

test('2) explicit Low / Balanced / High budgets & indoor / top-down guards', () => {
  const storm = normalizeAtlasAtmosphere({
    timeOfDay: 'evening',
    fogPreset: 'dense',
    fogDensity: 0.9,
    weather: 'storm',
    rainIntensity: 1.0,
  });

  const low = resolveAtlasAtmosphereRenderSpec({ state: storm, presetId: 'lite', indoor: false });
  const balanced = resolveAtlasAtmosphereRenderSpec({ state: storm, presetId: 'balanced', indoor: false });
  const high = resolveAtlasAtmosphereRenderSpec({ state: storm, presetId: 'high', indoor: false });

  assert.equal(low.budgetTier, 'low');
  assert.equal(low.rainParticleCount, 0);
  assert.equal(low.enableAnimatedRain, false);
  assert.ok(low.fogDensityMultiplier <= balanced.fogDensityMultiplier);

  assert.equal(balanced.budgetTier, 'balanced');
  assert.ok(balanced.rainParticleCount > 0 && balanced.rainParticleCount <= ATLAS_ATMOSPHERE_BUDGETS.balanced.maxRainParticles);

  assert.equal(high.budgetTier, 'high');
  assert.ok(high.rainParticleCount > balanced.rainParticleCount);
  assert.ok(high.rainParticleCount <= ATLAS_ATMOSPHERE_BUDGETS.high.maxRainParticles);

  const indoor = resolveAtlasAtmosphereRenderSpec({ state: storm, presetId: 'high', indoor: true });
  assert.equal(indoor.rainParticleCount, 0, 'rain must never render indoors');
  assert.equal(indoor.fogMinExpDensity, 0, 'fog must not drown indoor rooms');
  assert.equal(indoor.sunIntensityScale, 1.0);

  const topDown = resolveAtlasAtmosphereRenderSpec({
    state: storm,
    presetId: 'high',
    indoor: false,
    isTopDown: true,
  });
  assert.equal(topDown.fogDensityMultiplier, 1.0, 'top-down satellite fog must stay readable');
  assert.equal(topDown.fogMinExpDensity, 0);
  assert.equal(topDown.fogTintBlend, 0);
});

test('3) UnifiedCanvasDoc parse/serialize round-trip & legacy compatibility', () => {
  const legacy = emptyUnifiedCanvasDoc(false);
  const parsedLegacy = parseUnifiedCanvasDoc(legacy);
  assert.ok(parsedLegacy);
  assert.equal(parsedLegacy.atmosphere, undefined, 'legacy docs remain without atmosphere field');

  const withAtm = {
    ...legacy,
    atmosphere: normalizeAtlasAtmosphere({
      timeOfDay: 'night',
      fogPreset: 'mist',
      fogDensity: 0.45,
      weather: 'rain',
      rainIntensity: 0.6,
      seed: 4242,
    }),
  };
  const roundTripped = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(withAtm));
  assert.ok(roundTripped);
  assert.deepEqual(roundTripped.atmosphere, {
    timeOfDay: 'night',
    fogPreset: 'mist',
    fogDensity: 0.45,
    weather: 'rain',
    rainIntensity: 0.6,
    seed: 4242,
    authority: 'atmospheric',
  });
  assert.equal(parseAtlasAtmosphere({ timeOfDay: 'noon', fogPreset: 'none', weather: 'clear' }), null);
  assert.equal(parseAtlasAtmosphere({ timeOfDay: 'day', fogPreset: 'none', weather: 'clear', fogDensity: Number.NaN }), null);
});

test('4) FE & Host party-map-projection strip GM secrets from atmosphere identically', () => {
  const leaky = {
    ...emptyUnifiedCanvasDoc(false),
    atmosphere: {
      ...defaultAtlasAtmosphereState(),
      timeOfDay: 'night',
      fogPreset: 'mist',
      fogDensity: 0.5,
      weather: 'rain',
      rainIntensity: 0.55,
      gmSecretNote: 'HIDDEN_AMBUSH_TRIGGER',
      secret: true,
    },
  };
  assert.equal(feLeaks({ generatorMeta: { unifiedCanvas: leaky } }), true);
  assert.equal(hostLeaks({ generatorMeta: { unifiedCanvas: leaky } }), true);

  const feOut = feRedact(leaky);
  const hostOut = hostRedact(leaky);
  assert.deepEqual(feOut.atmosphere, hostOut.atmosphere, 'FE and Host redaction must match 1:1');
  assert.equal('gmSecretNote' in feOut.atmosphere, false);
  assert.equal('secret' in feOut.atmosphere, false);
  assert.equal(feOut.atmosphere.authority, 'atmospheric');
  assert.equal(feLeaks({ generatorMeta: { unifiedCanvas: feOut } }), false);
  assert.equal(hostLeaks({ generatorMeta: { unifiedCanvas: hostOut } }), false);

  // Forged authority / invalid enum values must fail closed in partyPayloadLeaksSecrets
  assert.equal(
    feLeaks({
      generatorMeta: {
        unifiedCanvas: {
          ...emptyUnifiedCanvasDoc(false),
          atmosphere: {
            timeOfDay: 'day',
            fogPreset: 'none',
            fogDensity: 0,
            weather: 'clear',
            rainIntensity: 0,
            authority: 'canonical',
          },
        },
      },
    }),
    true,
  );
  assert.equal(
    hostLeaks({
      generatorMeta: {
        unifiedCanvas: {
          ...emptyUnifiedCanvasDoc(false),
          atmosphere: {
            timeOfDay: 'SECRET_AMBUSH',
            fogPreset: 'none',
            fogDensity: 0,
            weather: 'clear',
            rainIntensity: 0,
            authority: 'atmospheric',
          },
        },
      },
    }),
    true,
  );

  // Non-object malformed atmosphere must be omitted cleanly without `{ atmosphere: undefined }`
  const malformedRedacted = feRedact({ ...emptyUnifiedCanvasDoc(false), atmosphere: 'bad' });
  assert.equal('atmosphere' in malformedRedacted, false);

  // Invalid atmosphere on UnifiedCanvasDoc must NOT wipe the map
  const docWithRooms = {
    ...emptyUnifiedCanvasDoc(false),
    rooms: [{ id: 'r.keep', x: 1, y: 2, w: 30, h: 40, material: 'stein' }],
    atmosphere: { timeOfDay: 'invalid_time' },
  };
  const parsedRecovered = parseUnifiedCanvasDoc(docWithRooms);
  assert.ok(parsedRecovered, 'map must still load when optional atmosphere is invalid');
  assert.equal(parsedRecovered.rooms.length, 1);
  assert.equal(parsedRecovered.atmosphere, undefined);

  // Low budget mist multiplier must never undercut 1.0
  const lowMist = resolveAtlasAtmosphereRenderSpec({
    state: normalizeAtlasAtmosphere({ timeOfDay: 'day', fogPreset: 'mist', fogDensity: 0.15, weather: 'clear', rainIntensity: 0 }),
    presetId: 'lite',
    indoor: false,
  });
  assert.ok(lowMist.fogDensityMultiplier >= 1.0, `expected >= 1.0, got ${lowMist.fogDensityMultiplier}`);
});

test('5) AtlasThreeRainSystem builds, updates, clears on context loss & disposes cleanly', () => {
  const scene = new THREE.Scene();
  const rain = new AtlasThreeRainSystem(scene);
  const stormSpec = resolveAtlasAtmosphereRenderSpec({
    state: normalizeAtlasAtmosphere({ timeOfDay: 'night', fogPreset: 'dense', weather: 'storm', rainIntensity: 0.9 }),
    presetId: 'balanced',
    sceneSeed: 'dornhain',
    indoor: false,
  });

  rain.sync(stormSpec);
  assert.equal(rain.getStats().active, true);
  assert.equal(rain.getStats().particleCount, stormSpec.rainParticleCount);
  assert.equal(scene.children.length, 1);

  rain.update(1.25, new THREE.Vector3(100, 0, 100), 120, stormSpec);

  const clearSpec = resolveAtlasAtmosphereRenderSpec({
    state: defaultAtlasAtmosphereState(),
    presetId: 'balanced',
    sceneSeed: 'dornhain',
    indoor: false,
  });
  rain.sync(clearSpec);
  assert.equal(rain.getStats().active, false);
  assert.equal(rain.getStats().particleCount, 0);
  assert.equal(scene.children.length, 0);
  assert.equal(rain.getStats().disposedCount, 1);

  rain.sync(stormSpec);
  assert.equal(rain.getStats().active, true);
  // Switching timeOfDay during active rain must update material color in place without rebuilding geometry
  const nightRain = resolveAtlasAtmosphereRenderSpec({
    state: normalizeAtlasAtmosphere({ timeOfDay: 'night', fogPreset: 'dense', weather: 'storm', rainIntensity: 0.9 }),
    presetId: 'balanced',
    sceneSeed: 'dornhain',
    indoor: false,
  });
  const dayRain = { ...nightRain, timeOfDay: 'day' };
  rain.sync(dayRain);
  assert.equal(rain.getStats().disposedCount, 1, 'timeOfDay tint change must update in place');
  rain.handleContextLost();
  assert.equal(scene.children.length, 0);
  assert.equal(rain.getStats().particleCount, 0, 'particleCount must reset on context loss');
  assert.equal(rain.getStats().disposedCount, 2);

  // Non-finite inputs must fail safe without throwing
  rain.sync({ ...stormSpec, rainParticleCount: Number.NaN });
  assert.equal(rain.getStats().active, false);

  rain.sync(stormSpec);
  assert.equal(rain.getStats().active, true);
  rain.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(rain.getStats().active, false);
  assert.equal(rain.getStats().disposedCount, 3);
});

test('6) domain purity & zero escape hatches in touched ATL4-L01 files', () => {
  const domainSrc = read('src/domains/world/atlas/atlas-atmosphere.ts');
  assert.doesNotMatch(domainSrc, /from ['"](react|three|.*infrastructure|.*server)/);
  assert.doesNotMatch(domainSrc, /Math\.random\s*\(/);

  for (const rel of [
    'src/domains/world/atlas/atlas-atmosphere.ts',
    'src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\bas\s+any\b/);
    assert.doesNotMatch(src, /@ts-ignore/);
    assert.doesNotMatch(src, /lucide-react/);
  }
});
