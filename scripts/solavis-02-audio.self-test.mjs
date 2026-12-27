#!/usr/bin/env node
/**
 * solavis-02-audio.self-test.mjs — Deterministic verification for SOLAVIS-02 (#1462):
 * - Hard 4-layer budget (1 base + 2 env + 1 focal; oldest env eviction; focal replacement)
 * - Crossfade & LiveKit voice-activity ducking (4-6 dB drop, release recovery, LiveKit untouched)
 * - Autoplay unlock without uncaught exceptions on rejected/suspended AudioContext
 * - Lowpass occlusion toggle (open 20 kHz <-> occluded 550 Hz)
 * - 4 synthetic room acoustic presets + lite/reduced-motion bypass + equalpower fallback
 * - Procedural buffer generators bounded in [-1, 1] and non-silent (0 KB external CDN)
 * - Idempotent dispose() stops/disconnects all nodes and closes AudioContext
 * - `checkSolavisEngineBoundaries` passes real repo AND rejects AudioListener/PositionalAudio leaks
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { checkSolavisEngineBoundaries } from './architecture-boundary-check.mjs';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'solavis-02-test-'));

function createMockParam(initial = 0) {
  return {
    value: initial,
    events: [],
    setValueAtTime(value, startTime) {
      this.events.push({ kind: 'set', value, t: startTime });
    },
    linearRampToValueAtTime(value, endTime) {
      this.events.push({ kind: 'ramp', value, t: endTime });
    },
    cancelScheduledValues(t) {
      this.events.push({ kind: 'cancel', t });
    },
  };
}

function createMockAudioContext(options = {}) {
  const nodes = [];
  let closed = false;
  let resumeCalls = 0;
  const ctx = {
    sampleRate: 24000,
    currentTime: 0,
    state: options.initialState ?? 'suspended',
    destination: { connect() {}, disconnect() {} },
    nodes,
    isClosed: () => closed,
    getResumeCalls: () => resumeCalls,
    createBuffer(channels, length, sampleRate) {
      const channelData = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(ch) {
          return channelData[ch];
        },
      };
    },
    createGain() {
      const node = {
        kind: 'gain',
        gain: createMockParam(1),
        connectedTo: [],
        disconnected: false,
        connect(dest) {
          this.connectedTo.push(dest);
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        kind: 'filter',
        type: 'lowpass',
        frequency: createMockParam(20000),
        Q: createMockParam(1),
        disconnected: false,
        connect(dest) {
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    },
    createPanner() {
      const node = {
        kind: 'panner',
        panningModel: 'HRTF',
        distanceModel: 'inverse',
        refDistance: 1,
        maxDistance: 1000,
        rolloffFactor: 1,
        position: [0, 0, 0],
        disconnected: false,
        setPosition(x, y, z) {
          this.position = [x, y, z];
        },
        connect(dest) {
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    },
    createConvolver() {
      const node = {
        kind: 'convolver',
        buffer: null,
        disconnected: false,
        connect(dest) {
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    },
    createBufferSource() {
      const node = {
        kind: 'source',
        buffer: null,
        loop: false,
        onended: null,
        started: false,
        stopped: false,
        disconnected: false,
        connect(dest) {
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      nodes.push(node);
      return node;
    },
    async resume() {
      resumeCalls += 1;
      if (options.rejectResume) {
        throw new Error('Autoplay blocked');
      }
      ctx.state = options.staySuspended ? 'suspended' : 'running';
    },
    async close() {
      closed = true;
      ctx.state = 'closed';
    },
  };
  return ctx;
}

try {
  const outfile = path.join(tmpDir, 'solavis-engine.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/solavis-engine/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile,
    logLevel: 'silent',
  });
  const solavis = await import(pathToFileURL(outfile).href);

  // 1. Hard 4-layer budget (1 base + 2 env + 1 focal)
  const mockCtx = createMockAudioContext({ initialState: 'running' });
  const audio = new solavis.SolavisAudio({
    qualityTier: 'high',
    acousticPreset: 'wood_tavern',
    muted: false,
    muteOnHidden: false,
    prefersReducedMotion: false,
    createAudioContext: () => mockCtx,
  });
  assert.equal(audio.setBaseAmbience({ id: 'base-1', sound: 'tavern_hearth' }), true);
  assert.equal(audio.setEnvironmentalLayer({ id: 'env-1', sound: 'rain' }), true);
  assert.equal(audio.setEnvironmentalLayer({ id: 'env-2', sound: 'wind' }), true);
  assert.equal(audio.playFocalEvent({ id: 'focal-1', sound: 'door_creak', position: [3, 0, -2] }), true);
  let state = audio.getState();
  assert.equal(state.layerCounts.base, 1);
  assert.equal(state.layerCounts.env, 2);
  assert.equal(state.layerCounts.focal, 1);
  assert.equal(state.layerCounts.total, 4);

  // Adding 3rd env evicts oldest ('env-1'), total stays <= 4
  assert.equal(audio.setEnvironmentalLayer({ id: 'env-3', sound: 'ocean' }), true);
  assert.equal(audio.playFocalEvent({ id: 'focal-2', sound: 'thunder_rumble' }), true);
  state = audio.getState();
  assert.deepEqual(state.activeEnvIds, ['env-2', 'env-3']);
  assert.equal(state.activeFocalId, 'focal-2');
  assert.equal(state.layerCounts.total, 4);
  // Natural completion of non-looping base & env layers must clear their slots for replay.
  const endedCtx = createMockAudioContext({ initialState: 'running' });
  const endedAudio = new solavis.SolavisAudio({
    muted: false,
    muteOnHidden: false,
    createAudioContext: () => endedCtx,
  });
  endedAudio.setBaseAmbience({ id: 'oneshot-base', sound: 'thunder_rumble', loop: false });
  endedAudio.setEnvironmentalLayer({ id: 'oneshot-env', sound: 'door_creak', loop: false });
  const endedSources = endedCtx.nodes.filter((n) => n.kind === 'source');
  for (const s of endedSources) s.onended?.();
  assert.equal(endedAudio.getState().activeBaseId, null, 'ended base slot cleared');
  assert.deepEqual(endedAudio.getState().activeEnvIds, [], 'ended env slot cleared');
  assert.equal(endedAudio.setBaseAmbience({ id: 'oneshot-base', sound: 'thunder_rumble', loop: false }), true);
  assert.equal(endedAudio.setEnvironmentalLayer({ id: 'oneshot-env', sound: 'door_creak', loop: false }), true);
  assert.equal(endedCtx.nodes.filter((n) => n.kind === 'source').length, 4, 'ended layers replay with fresh sources');
  endedAudio.dispose();
  console.log('✓ hard 4-layer sound budget enforced deterministically');

  // 2. LiveKit voice-activity ducking (4-6 dB drop, release recovery, LiveKit untouched)
  const duckedGain = audio.setVoiceActivity(true);
  const expectedMin = solavis.dbToLinearGain(-6);
  const expectedMax = solavis.dbToLinearGain(-4);
  assert.ok(duckedGain >= expectedMin - 1e-4 && duckedGain <= expectedMax + 1e-4, `duckedGain=${duckedGain}`);
  assert.equal(audio.getState().duckingActive, true);
  const restoredGain = audio.setVoiceActivity(false);
  assert.equal(restoredGain, 1);
  assert.equal(audio.getState().duckingActive, false);
  const livekitSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/session/media/livekit-media-plane-adapter.ts'),
    'utf8',
  );
  assert.ok(!/solavis-engine|SolavisAudio/i.test(livekitSrc), 'LiveKit stays strictly outside Solavis');
  console.log('✓ LiveKit voice-activity ducking (4–6 dB) and strict transport separation');

  // 3. Lowpass occlusion toggle
  assert.equal(solavis.resolveSolavisOcclusionCutoffHz(false), 20000);
  assert.equal(solavis.resolveSolavisOcclusionCutoffHz(true), 550);
  assert.equal(audio.setLayerOccluded('focal-2', true), true);
  assert.equal(audio.getState().occlusionByLayerId['focal-2'], true);
  const filterNodes = mockCtx.nodes.filter((n) => n.kind === 'filter');
  assert.ok(
    filterNodes.some((f) => f.frequency.events.some((e) => e.kind === 'ramp' && e.value === 550)),
    'filter cutoff schedules ramp to 550 Hz without immediate value jump',
  );
  assert.ok(
    filterNodes.every((f) => f.frequency.value !== 550),
    'real Web Audio ramp must not overwrite param.value immediately',
  );
  assert.equal(audio.setLayerOccluded('focal-2', false), true);
  assert.equal(audio.getState().occlusionByLayerId['focal-2'], false);
  const posBus = audio.createPositionalBus([2, 1, -3]);
  assert.ok(posBus && posBus.panner, 'createPositionalBus uses owned context');
  console.log('✓ lowpass occlusion ramp & owned positional bus verified');

  // 4. Acoustic presets & lite / reduced-motion bypass
  for (const presetId of ['open_sky', 'wood_tavern', 'stone_crypt', 'cyber_hall']) {
    audio.setAcousticPreset(presetId);
    assert.equal(audio.getState().acousticPreset, presetId);
    assert.equal(audio.getState().reverbActive, true);
    const ir = solavis.generateSolavisImpulseResponse(mockCtx, presetId);
    assert.equal(ir.numberOfChannels, 2);
    const hasEnergy = ir.getChannelData(0).some((v) => Math.abs(v) > 1e-4);
    assert.equal(hasEnergy, true, `IR for ${presetId} must be non-silent`);
  }
  audio.setQualityTier('lite');
  assert.equal(audio.getState().reverbActive, false, 'lite disables reverb');
  assert.equal(audio.getState().pannerModel, 'equalpower', 'lite uses equalpower panner');
  console.log('✓ 4 synthetic acoustic presets & lite tier bypass');

  // 5. All procedural generators bounded in [-1, 1] and non-silent
  const sounds = [
    'wind', 'rain', 'fire', 'ocean', 'crypt_drone',
    'tavern_hearth', 'cyber_hum', 'thunder_rumble', 'chains_distant', 'door_creak',
  ];
  for (const soundId of sounds) {
    const buf = solavis.generateSolavisProceduralBuffer(mockCtx, soundId);
    const data = buf.getChannelData(0);
    let maxAbs = 0;
    for (let i = 0; i < data.length; i += 1) {
      assert.ok(Number.isFinite(data[i]) && data[i] >= -1 && data[i] <= 1, `${soundId} out of bounds`);
      if (Math.abs(data[i]) > maxAbs) maxAbs = Math.abs(data[i]);
    }
    assert.ok(maxAbs > 0.01, `${soundId} buffer must be non-silent (max=${maxAbs})`);
  }
  console.log('✓ 10 procedural audio generators bounded and non-silent (0 KB CDN)');

  // 6. Autoplay unlock without uncaught exceptions
  const blockedCtx = createMockAudioContext({ initialState: 'suspended', rejectResume: true });
  const blockedAudio = new solavis.SolavisAudio({
    muted: true,
    muteOnHidden: false,
    createAudioContext: () => blockedCtx,
  });
  assert.equal(await blockedAudio.unlock(), false, 'rejected resume returns false cleanly');
  assert.equal(blockedAudio.getState().unlocked, false);
  blockedAudio.dispose();

  const okCtx = createMockAudioContext({ initialState: 'suspended' });
  const okAudio = new solavis.SolavisAudio({
    muted: true,
    muteOnHidden: false,
    createAudioContext: () => okCtx,
  });
  assert.equal(await okAudio.unlock(), true, 'resolved resume unlocks cleanly');
  assert.equal(okAudio.getState().unlocked, true);
  okAudio.dispose();
  console.log('✓ autoplay unlock handles blocked & allowed AudioContext safely');

  // 7. Idempotent dispose() cleans all nodes and closes AudioContext
  audio.dispose();
  audio.dispose(); // idempotent
  assert.equal(audio.getState().disposed, true);
  assert.equal(audio.getState().layerCounts.total, 0);
  assert.equal(mockCtx.isClosed(), true, 'AudioContext closed on dispose');
  assert.ok(
    mockCtx.nodes.filter((n) => n.kind === 'source').every((s) => s.stopped && s.disconnected),
    'all source nodes stopped and disconnected',
  );
  assert.equal(posBus.panner.disconnected, true, 'positional bus disconnected on dispose');
  const uiSrc = fs.readFileSync(
    path.join(root, 'src/app/world/atlas/unified/AtlasThreeAtmosphereAndSearch.tsx'),
    'utf8',
  );
  assert.match(uiSrc, /runtimeRef\.current\?\.getAudioState\(\)/, 'UI hydrates audio state on drawer reopen');
  console.log('✓ idempotent dispose() stops/disconnects nodes, positional buses, and closes AudioContext');

  // 8. Boundary gate passes real repo and rejects raw AudioListener / PositionalAudio
  const realViolations = checkSolavisEngineBoundaries(root, path.join(root, 'src'));
  assert.equal(realViolations.length, 0, `unexpected violations: ${JSON.stringify(realViolations)}`);
  const synRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'solavis-audio-boundary-'));
  try {
    fs.mkdirSync(path.join(synRoot, 'src/infrastructure/solavis-engine'), { recursive: true });
    fs.mkdirSync(path.join(synRoot, 'src/app/demo'), { recursive: true });
    fs.writeFileSync(
      path.join(synRoot, 'src/app/demo/bad-audio.ts'),
      'const l = new THREE.AudioListener();\nconst p = new THREE.PositionalAudio(l);\n',
    );
    const caught = checkSolavisEngineBoundaries(synRoot, path.join(synRoot, 'src'));
    assert.ok(caught.some((v) => v.rule.includes('AudioListener')), 'catches raw AudioListener');
    assert.ok(caught.some((v) => v.rule.includes('PositionalAudio')), 'catches raw PositionalAudio');
  } finally {
    fs.rmSync(synRoot, { recursive: true, force: true });
  }
  console.log('✓ boundary gate rejects raw AudioListener/PositionalAudio outside solavis-engine');

  console.log('PASS: solavis-02-audio.self-test');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
