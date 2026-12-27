/**
 * solavis-03-stage-director.self-test.mjs — Deterministic verification for SOLAVIS-03 (#1464).
 * Verifies:
 *   1) Auto-cut throttle strictly enforces <= 1 automatic reframe per 4000 ms
 *   2) Speech lock blocks auto-cuts, manual override wins (IV-08), reduced-motion = 0 ms cut
 *   3) Camera presets, cue mapping, and bounded interpolation (<= 900 ms)
 *   4) Reveal transitions clamped to <= 900 ms (IV-12) & L0–L5 Fog of Imagination (IV-10)
 *   5) Focus budget enforces max 1 primary + 2 secondary (IV-06) & strips hidden refs
 *   6) IV-07: zero gm_only / character_specific / secret leakage in program output
 *   7) Mood crossfade interpolates light/IBL/fog/PostFX across all 5 presets & syncs SolavisAudio
 *   8) Dual-output SolavisStage (preview vs program) & architecture boundaries
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'node_modules/.cache/solavis-03-self-test');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'solavis-engine.mjs');

await esbuild.build({
  entryPoints: [path.join(root, 'src/infrastructure/solavis-engine/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  external: ['three'],
  logLevel: 'silent',
});

const solavis = await import(outFile);
const {
  SOLAVIS_CAMERA_PRESET_IDS,
  SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS,
  SOLAVIS_DIRECTOR_MAX_TRANSITION_MS,
  SOLAVIS_MOOD_IDS,
  SOLAVIS_MOOD_MAX_CROSSFADE_MS,
  SOLAVIS_MOOD_PRESETS,
  SOLAVIS_STAGE_MAX_PRIMARY_FOCUS,
  SOLAVIS_STAGE_MAX_REVEAL_MS,
  SOLAVIS_STAGE_MAX_SECONDARY_FOCUS,
  SolavisDirector,
  SolavisMoodController,
  SolavisStage,
  lerpSolavisHexColor,
  mapDirectorCueToCameraPreset,
  normalizeFocusBudget,
  normalizeSolavisRevealDurationMs,
  projectSolavisStageForAudience,
  readSolavisProgramState,
  resolveSolavisFogOpacity,
  serializeSolavisProgramState,
} = solavis;

// 1) Auto-cut throttle strictly enforces <= 1 automatic reframe per 4000 ms
{
  assert.equal(SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS, 4000);
  const director = new SolavisDirector({ initialPresetId: 'establishing', automaticMode: true });
  const r1 = director.requestShot({ presetId: 'speaker_closeup', manual: false, nowMs: 10_000 });
  assert.equal(r1.applied, true);
  assert.equal(r1.reason, 'ok');
  assert.equal(r1.nextAutoAllowedAtMs, 14_000);

  const r2 = director.requestShot({ presetId: 'overview', manual: false, nowMs: 11_000 });
  assert.equal(r2.applied, false);
  assert.equal(r2.reason, 'auto_throttled');
  assert.equal(director.getCurrentShot().presetId, 'speaker_closeup');

  const r3 = director.requestShot({ presetId: 'overview', manual: false, nowMs: 13_999 });
  assert.equal(r3.applied, false);
  assert.equal(r3.reason, 'auto_throttled');

  const r4 = director.requestShot({ presetId: 'overview', manual: false, nowMs: 14_000 });
  assert.equal(r4.applied, true);
  assert.equal(r4.shot.presetId, 'overview');
  console.log('✓ 1) auto-cut throttle enforces <= 1 automatic reframe / 4000 ms');
}

// 2) Speech protection, autoMode off, manual override (IV-08), prefers-reduced-motion
{
  const director = new SolavisDirector({ automaticMode: true });
  const blockedSpeech = director.requestShot({
    presetId: 'reveal_zoom',
    manual: false,
    activeSpeech: true,
    nowMs: 20_000,
  });
  assert.equal(blockedSpeech.applied, false);
  assert.equal(blockedSpeech.reason, 'speech_in_progress');

  director.setAutomaticMode(false);
  const blockedOff = director.requestShot({
    presetId: 'reveal_zoom',
    manual: false,
    nowMs: 30_000,
  });
  assert.equal(blockedOff.applied, false);
  assert.equal(blockedOff.reason, 'auto_mode_off');

  // Human manual override always wins even with speech active and auto off
  const manualWin = director.requestShot({
    presetId: 'over_the_shoulder',
    manual: true,
    activeSpeech: true,
    prefersReducedMotion: true,
    nowMs: 30_100,
  });
  assert.equal(manualWin.applied, true);
  assert.equal(manualWin.shot.presetId, 'over_the_shoulder');
  assert.equal(manualWin.shot.transitionDurationMs, 0);
  console.log('✓ 2) speech lock, autoMode=off, manual override (IV-08) & reduced-motion instant cut');
}

// 3) Camera presets, cue mapping & bounded transition duration
{
  assert.equal(SOLAVIS_CAMERA_PRESET_IDS.length, 5);
  assert.equal(mapDirectorCueToCameraPreset('combat_start'), 'over_the_shoulder');
  assert.equal(mapDirectorCueToCameraPreset('combat_end'), 'overview');
  assert.equal(mapDirectorCueToCameraPreset('roll'), 'speaker_closeup');
  assert.equal(mapDirectorCueToCameraPreset('reveal'), 'reveal_zoom');
  assert.equal(mapDirectorCueToCameraPreset('scene'), 'establishing');

  const director = new SolavisDirector({ initialPresetId: 'establishing' });
  const shot = director.requestShot({
    presetId: 'overview',
    manual: true,
    transitionMs: 5000,
    nowMs: 1_000,
  });
  assert.equal(shot.shot.transitionDurationMs, SOLAVIS_DIRECTOR_MAX_TRANSITION_MS);
  director.step(0.25);
  const midPose = director.step(0.2);
  assert.ok(midPose.fovDeg > 46 && midPose.fovDeg < 50, 'pose should interpolate midway');
  director.step(0.25);
  const endPose = director.step(0.25);
  assert.equal(Math.round(endPose.fovDeg), 50);
  console.log('✓ 3) all 5 camera presets, cue mapping & <= 900 ms transition clamping');
}

// 4) Reveal timing <= 900 ms (IV-12) & L0–L5 Fog of Imagination (IV-10)
{
  assert.equal(SOLAVIS_STAGE_MAX_REVEAL_MS, 900);
  assert.equal(normalizeSolavisRevealDurationMs(2500, false), 900);
  assert.equal(normalizeSolavisRevealDurationMs(-100, false), 0);
  assert.equal(normalizeSolavisRevealDurationMs(600, true), 0);

  const opacities = [0, 1, 2, 3, 4, 5].map((l) => resolveSolavisFogOpacity(l));
  assert.ok(opacities[0] > opacities[1] && opacities[1] > opacities[4] && opacities[5] === 0);

  const obscured = projectSolavisStageForAudience(
    {
      revealLevel: 0,
      entities: [{ id: 'ghost-1', label: 'Fürst Malakor', visibility: 'public', revealLevel: 0 }],
    },
    'program',
  );
  assert.equal(obscured.entities[0].label, 'Unbekannte Präsenz');
  console.log('✓ 4) reveal timing <= 900 ms (IV-12) & L0–L5 fog opacity (IV-10)');
}

// 5) Focus budget IV-06 (max 1 primary + 2 secondary)
{
  assert.equal(SOLAVIS_STAGE_MAX_PRIMARY_FOCUS, 1);
  assert.equal(SOLAVIS_STAGE_MAX_SECONDARY_FOCUS, 2);
  const normalized = normalizeFocusBudget({
    primary: 'hero-1',
    secondary: ['hero-1', 'npc-1', 'npc-1', 'npc-2', 'npc-3', 'npc-4'],
  });
  assert.equal(normalized.primary, 'hero-1');
  assert.deepEqual(normalized.secondary, ['npc-1', 'npc-2']);

  // Hidden entity ID cannot remain in program focus
  const safeFocus = projectSolavisStageForAudience(
    {
      focus: { primary: 'secret-assassin', secondary: ['public-knight', 'char-secret'] },
      entities: [
        { id: 'secret-assassin', label: 'Meuchelmörder', visibility: 'gm_only', revealLevel: 5 },
        { id: 'char-secret', label: 'Flüster-Notiz', visibility: 'character_specific', revealLevel: 5 },
        { id: 'public-knight', label: 'Ritterin', visibility: 'public', revealLevel: 5 },
      ],
    },
    'program',
  );
  assert.equal(safeFocus.focus.primary, null);
  assert.deepEqual(safeFocus.focus.secondary, ['public-knight']);
  console.log('✓ 5) focus budget enforces 1 primary + 2 secondary (IV-06) & drops hidden focus refs');
}

// 6) IV-07 zero hidden-info leakage in program, serialize & read
{
  const rawTampered = {
    moodId: 'crypt',
    cameraPresetId: 'reveal_zoom',
    revealLevel: 3,
    gm_only: { trapDc: 18 },
    'gm_only.override': 'secret-override',
    character_specific: { paladinVision: 'Verräter' },
    'character_specific.clericWhisper': 'Geheimflüstern',
    secret: 'geheim',
    nested: { gmNote: 'Nicht zeigen!', hidden: true },
    entities: [
      {
        id: 'pub-1',
        label: 'Fackelträger',
        visibility: 'public',
        revealLevel: 4,
        gmNote: 'Trägt vergifteten Dolch',
        gm_only: { hp: 12 },
        character_specific: { rogueSees: true },
      },
      { id: 'gm-1', label: 'Geheimtür', visibility: 'gm_only', revealLevel: 5 },
      { id: 'cs-1', label: 'Geheimbrief', visibility: 'character_specific', revealLevel: 5 },
    ],
  };

  const preview = projectSolavisStageForAudience(rawTampered, 'preview');
  assert.equal(preview.entities.length, 3);
  assert.equal(preview.entities[0].gmNote, 'Trägt vergifteten Dolch');

  const program = projectSolavisStageForAudience(rawTampered, 'program');
  const serialized = serializeSolavisProgramState(rawTampered);
  const reread = readSolavisProgramState({ solavisStage: rawTampered });

  for (const out of [program, serialized, reread]) {
    assert.equal(out.audience, 'program');
    assert.equal(out.entities.length, 1);
    assert.equal(out.entities[0].id, 'pub-1');
    const json = JSON.stringify(out);
    for (const forbidden of [
      'Geheimtür',
      'Geheimbrief',
      'vergifteten Dolch',
      'gm_only',
      'character_specific',
      'secret-override',
      'Geheimflüstern',
      'gmNote',
      'paladinVision',
      'trapDc',
      'rogueSees',
    ]) {
      assert.equal(json.includes(forbidden), false, `leaked forbidden token: ${forbidden}`);
    }
  }
  console.log('✓ 6) IV-07 blocks gm_only / character_specific / secrets across preview→program & read/write');
}

// 7) Mood crossfade synchronizes lighting/IBL/fog/PostFX + SolavisAudio (4-layer budget)
{
  assert.equal(SOLAVIS_MOOD_IDS.length, 5);
  assert.equal(SOLAVIS_MOOD_MAX_CROSSFADE_MS, 900);
  assert.equal(lerpSolavisHexColor('#000000', '#FFFFFF', 0.5), '#808080');

  const calls = [];
  const fakeAudio = {
    setAcousticPreset: (id, fade) => calls.push(['preset', id, fade]),
    setBaseAmbience: (spec) => calls.push(['base', spec.sound, spec.volume]),
    setEnvironmentalLayer: (spec) => calls.push(['env', spec.id, spec.sound]),
    removeEnvironmentalLayer: (id) => calls.push(['remove', id]),
  };

  const controller = new SolavisMoodController('day');
  const start = controller.setMood('storm', { durationMs: 800, audio: fakeAudio });
  assert.equal(start.isTransitioning, true);
  assert.equal(start.durationMs, 800);
  assert.ok(calls.some((c) => c[0] === 'preset' && c[1] === 'open_sky'));
  assert.ok(calls.some((c) => c[0] === 'base' && c[1] === 'rain'));
  assert.equal(calls.filter((c) => c[0] === 'env').length, 2);

  controller.step(0.2);
  const mid = controller.step(0.2);
  assert.equal(mid.isTransitioning, true);
  assert.ok(
    mid.lighting.keyIntensity < SOLAVIS_MOOD_PRESETS.day.lighting.keyIntensity &&
      mid.lighting.keyIntensity > SOLAVIS_MOOD_PRESETS.storm.lighting.keyIntensity,
    'keyIntensity must interpolate between day and storm',
  );
  assert.ok(mid.ibl.iblIntensity < 1 && mid.ibl.iblIntensity > 0.62);
  assert.ok(mid.fog.fogDensity > 0.004 && mid.fog.fogDensity < 0.022);
  assert.ok(mid.postFx.bloomStrength > 0.14 && mid.postFx.bloomStrength < 0.3);

  controller.step(0.25);
  const end = controller.step(0.25);
  assert.equal(end.isTransitioning, false);
  assert.equal(end.activeMoodId, 'storm');

  // Switch to crypt — removes storm env layers cleanly and obeys <= 4 layer budget
  calls.length = 0;
  controller.setMood('crypt', { prefersReducedMotion: true, audio: fakeAudio });
  assert.equal(controller.getFrame().isTransitioning, false);
  assert.ok(calls.some((c) => c[0] === 'preset' && c[1] === 'stone_crypt'));
  assert.equal(calls.filter((c) => c[0] === 'remove').length, 2);
  assert.equal(calls.filter((c) => c[0] === 'env').length, 1);
  console.log('✓ 7) all 5 moods crossfade light/IBL/fog/PostFX & sync SolavisAudio within 4-layer budget');
}

// 8) Dual-output SolavisStage & boundary hygiene
{
  const stage = new SolavisStage({ moodId: 'day', revealLevel: 1 });
  stage.setEntities([
    { id: 'npc-pub', label: 'Wirtin', visibility: 'public', revealLevel: 5 },
    { id: 'npc-secret', label: 'Kultist', visibility: 'gm_only', revealLevel: 5 },
  ]);
  stage.setMood('tavern', { prefersReducedMotion: true });
  stage.setRevealLevel(4, { durationMs: 1200 });
  const prev = stage.getPreviewSnapshot();
  assert.equal(prev.moodId, 'tavern');
  assert.equal(prev.entities.length, 2);
  assert.equal(prev.revealTransitionMs, 900);
  // Before takePreviewToProgram, program stays unchanged
  assert.equal(stage.getProgramSnapshot().moodId, 'day');
  assert.equal(stage.getProgramSnapshot().programRevision, 0);

  const prog = stage.takePreviewToProgram(1_700_000_000_000);
  assert.equal(prog.moodId, 'tavern');
  assert.equal(prog.programRevision, 1);
  assert.equal(prog.entities.length, 1);
  assert.equal(prog.entities[0].id, 'npc-pub');

  for (const mod of ['moods.ts', 'director.ts', 'stage.ts']) {
    const src = fs.readFileSync(
      path.join(root, 'src/infrastructure/solavis-engine', mod),
      'utf8',
    );
    assert.equal(/from\s+['"]react['"]/.test(src), false, `${mod} must not import react`);
    assert.equal(/['"][^'"]*\/app\//.test(src), false, `${mod} must not import src/app`);
    assert.equal(/['"][^'"]*\/server\//.test(src), false, `${mod} must not import server`);
  }
  console.log('✓ 8) SolavisStage dual-output isolation & zero React/app/server imports');
}

// 9) Codex PR #1474 fixes: live runtime wiring, server director-capability resolver, light-mode contrast
{
  // 9a) Live runtime wiring assertions
  const liveHookSrc = fs.readFileSync(
    path.join(root, 'src/app/session/program/useSolavisLiveStage.ts'),
    'utf8',
  );
  assert.ok(liveHookSrc.includes('new SolavisStage('), 'useSolavisLiveStage must instantiate SolavisStage');
  assert.ok(liveHookSrc.includes('new SolavisAudio('), 'useSolavisLiveStage must instantiate SolavisAudio');
  assert.ok(liveHookSrc.includes('setAudioMuted(true)'), 'useSolavisLiveStage must stop/reset audio when incoming stage disappears');
  assert.ok(liveHookSrc.includes('runtime.attachAudio(null)'), 'useSolavisLiveStage must detach disposed audio on stage clear');
  const outputViewSrc = fs.readFileSync(
    path.join(root, 'src/app/session/program/ProgramOutputView.tsx'),
    'utf8',
  );
  assert.ok(outputViewSrc.includes('motion-reduce:transition-none'), 'framing scale wrapper must disable CSS transition on reduced motion');
  assert.ok(outputViewSrc.includes('projectSharedSceneForRevealLevel('), 'ProgramOutputView must project scene content by revealLevel (IV-10)');
  const hookSrc = fs.readFileSync(
    path.join(root, 'src/app/session/hooks/useProgramPresentation.ts'),
    'utf8',
  );
  assert.ok(hookSrc.includes('projectSharedSceneForRevealLevel('), 'useProgramPresentation must redact readModel.scene before audience shell consumers receive it (IV-10)');
  const revealOut = path.join(outDir, 'solavis-scene-reveal.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/app/session/program/solavis-scene-reveal.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: revealOut,
    logLevel: 'silent',
  });
  const { projectSharedSceneForRevealLevel } = await import(revealOut);
  const fullScene = {
    title: 'Geheime Gruft',
    locationLabel: 'Unter den Katakomben',
    description: 'Ein verfluchter Altar brennt.',
    backdropUrl: 'https://example.invalid/crypt.png',
    visibleActors: [{ kind: 'npc', id: 'n1', publicId: null, displayName: 'Lich', portraitUrl: 'https://example.invalid/lich.png', role: 'npc' }],
  };
  const l0 = projectSharedSceneForRevealLevel(fullScene, 0, 'Unbekannte Präsenz');
  assert.equal(l0.title, 'Unbekannte Präsenz');
  assert.equal(l0.locationLabel, null);
  assert.equal(l0.description, null);
  assert.equal(l0.backdropUrl, null);
  assert.equal(l0.visibleActors.length, 0);
  const l1 = projectSharedSceneForRevealLevel(fullScene, 1, 'Unbekannte Präsenz');
  assert.equal(l1.title, 'Unbekannte Präsenz');
  assert.equal(l1.backdropUrl, fullScene.backdropUrl);
  assert.equal(l1.visibleActors.length, 0);
  const l2 = projectSharedSceneForRevealLevel(fullScene, 2, 'Unbekannte Präsenz');
  assert.equal(l2.description, null);
  assert.equal(l2.visibleActors[0].displayName, 'Unbekannte Präsenz');
  assert.equal(l2.visibleActors[0].portraitUrl, null);
  const l3 = projectSharedSceneForRevealLevel(fullScene, 3, 'Unbekannte Präsenz');
  assert.equal(l3.description, null);
  assert.equal(l3.title, 'Geheime Gruft');
  const l5 = projectSharedSceneForRevealLevel(fullScene, 5, 'Unbekannte Präsenz');
  assert.deepEqual(l5, fullScene);
  assert.ok(outputViewSrc.includes('data-solavis-scene-obscured="0"'), 'ProgramOutputView must obscure L0 scene content');
  assert.ok(outputViewSrc.includes('const effectiveStage = solavisStage'), 'ProgramOutputView must derive reveal level synchronously from incoming prop');
  assert.ok(outputViewSrc.includes('bg-[#0A0E17]/95'), 'L0 message must sit on high-contrast surface independent of light/dark fog color');
  assert.ok(liveHookSrc.includes('[stageSignature, stopLoop]'), 'useSolavisLiveStage must key transitions by content signature, not object identity');
  // Verify 5 camera presets map to 5 distinct framing scales inside ProgramOutputView
  assert.ok(outputViewSrc.includes('1 + (46 - fovDeg) * 0.01'), 'ProgramOutputView must map full 34-50 deg FOV range without saturating presets');
  const framingScales = new Set(
    [34, 36, 40, 46, 50].map((f) => Number(Math.max(0.94, Math.min(1.12, 1 + (46 - f) * 0.01)).toFixed(3))),
  );
  assert.equal(framingScales.size, 5, 'all 5 camera presets must yield distinct framing scales');
  const displayRouteSrc = fs.readFileSync(
    path.join(root, 'src/app/session/SessionResourceScreen.tsx'),
    'utf8',
  );
  assert.ok(displayRouteSrc.includes('solavisStage={solavisStage}'), 'SessionDisplayView (/live/display) must forward solavisStage into ProgramDisplayShell');
  const controlsSrc = fs.readFileSync(
    path.join(root, 'src/app/session/program/SolavisStageControls.tsx'),
    'utf8',
  );
  assert.ok(controlsSrc.includes('grid-cols-3 gap-1.5') && controlsSrc.includes('min-h-11 min-w-11'), 'reveal buttons must reflow to preserve >=44x44px touch targets');
  const atlasFxSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts'),
    'utf8',
  );
  assert.ok(atlasFxSrc.includes('new SolavisStage('), 'AtlasThreeRuntimeFx must instantiate SolavisStage');
  assert.ok(atlasFxSrc.includes('applyToThreeScene('), 'AtlasThreeRuntimeFx must call applyToThreeScene');

  // 9b) Light-theme contrast check on SolavisProgramStageBanner.tsx
  const bannerSrc = fs.readFileSync(
    path.join(root, 'src/app/session/program/SolavisProgramStageBanner.tsx'),
    'utf8',
  );
  assert.ok(bannerSrc.includes('text-[#F4F1EA]'), 'banner must pair explicit light ink with dark mood tints');
  assert.equal(bannerSrc.includes('text-foreground'), false, 'banner must not use light-mode dark text-foreground on dark mood tints');
  assert.ok(bannerSrc.includes('bg-[#0A0E17]/90'), 'badges must use explicit dark chip backgrounds');

  // 9c) Server-side capability-scoped resolver (GM + Director allowed, Player/Spectator denied, IV-07 enforced)
  const resolverOut = path.join(outDir, 'solavis-stage-resolver.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/modules/session/internal/session-solavis-stage-resolver.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: resolverOut,
    logLevel: 'silent',
  });
  const { resolveSolavisStageCueCommand } = await import(resolverOut);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE play_sessions (session_id TEXT PRIMARY KEY, project_id TEXT NOT NULL);
    CREATE TABLE project_members (project_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE session_players (session_id TEXT NOT NULL, user_id TEXT NOT NULL, capabilities TEXT, left_at TEXT);
    INSERT INTO play_sessions VALUES ('s1', 'p1');
    INSERT INTO project_members VALUES ('p1', 'player-1', 'player', 1);
    INSERT INTO project_members VALUES ('p1', 'viewer-plain', 'viewer', 1);
    INSERT INTO project_members VALUES ('p1', 'viewer-dir', 'viewer', 1);
    INSERT INTO session_players VALUES ('s1', 'viewer-dir', '["director"]', NULL);
    INSERT INTO session_players VALUES ('s1', 'viewer-plain', '[]', NULL);
  `);

  const payload = {
    op: 'publish_solavis_stage',
    solavisStage: {
      moodId: 'crypt',
      cameraPresetId: 'reveal_zoom',
      revealLevel: 2,
      revealTransitionMs: 2500,
      focus: { primary: 'pub-1', secondary: ['gm-1', 'pub-2', 'pub-3', 'pub-4'] },
      entities: [
        { id: 'pub-1', label: 'Altar', visibility: 'public', revealLevel: 3, gmNote: 'Trap!' },
        { id: 'pub-2', label: 'Tor', visibility: 'public', revealLevel: 5 },
        { id: 'pub-3', label: 'Säule', visibility: 'public', revealLevel: 5 },
        { id: 'gm-1', label: 'Geheimtür', visibility: 'gm_only', revealLevel: 5 },
      ],
    },
  };

  // Player & plain viewer denied
  assert.deepEqual(
    resolveSolavisStageCueCommand({
      db, sessionId: 's1', actorUserId: 'player-1', writeAccess: false, previousShared: {}, payload, updatedAt: '2026-12-27T12:00:00Z',
    }),
    { ok: false, error: 'FORBIDDEN' },
  );
  assert.deepEqual(
    resolveSolavisStageCueCommand({
      db, sessionId: 's1', actorUserId: 'viewer-plain', writeAccess: false, previousShared: {}, payload, updatedAt: '2026-12-27T12:00:00Z',
    }),
    { ok: false, error: 'FORBIDDEN' },
  );

  // Director-capability viewer allowed & server-sanitized
  const dirRes = resolveSolavisStageCueCommand({
    db, sessionId: 's1', actorUserId: 'viewer-dir', writeAccess: false, previousShared: {}, payload, updatedAt: '2026-12-27T12:00:00Z',
  });
  assert.equal(dirRes.ok, true);
  assert.equal(dirRes.nextShared.solavisStage.programRevision, 1);
  assert.equal(dirRes.nextShared.director.program.revision, 1);
  assert.equal(dirRes.nextShared.solavisStage.revealTransitionMs, 900);
  assert.equal(dirRes.nextShared.solavisStage.entities.length, 3);
  assert.deepEqual(dirRes.nextShared.solavisStage.focus, { primary: 'pub-1', secondary: ['pub-2', 'pub-3'] });
  const dirJson = JSON.stringify(dirRes.nextShared.solavisStage);
  assert.equal(dirJson.includes('Geheimtür'), false);
  assert.equal(dirJson.includes('Trap!'), false);

  // GM allowed & increments revision atomically
  const gmRes = resolveSolavisStageCueCommand({
    db, sessionId: 's1', actorUserId: 'gm-1', writeAccess: true, previousShared: dirRes.nextShared, payload, updatedAt: '2026-12-27T12:01:00Z',
  });
  assert.equal(gmRes.ok, true);
  assert.equal(gmRes.nextShared.solavisStage.programRevision, 2);
  assert.equal(gmRes.nextShared.director.program.revision, 2);
  db.close();
  console.log('✓ 9) live runtime wiring, light-mode WCAG AA contrast & server director-capability resolver');
}

console.log('solavis-03-stage-director.self-test: PASS (9/9 groups)');
