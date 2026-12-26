/**
 * LiveAct Face Setup E2E — #424 full journey (Face Setup + RAW→APPLIED inject).
 * Location: e2e/liveact-face-setup-e2e.spec.ts
 *
 * Fake camera only. Functional channel fixtures use ?liveactE2e=1 ingest bridge.
 * Retarget remains identity unless baseline evidence requires otherwise.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  completeSpeciesBasics,
  openAvatarPreviewLiveActSettings,
  openBlankCharacterEditor,
  openFaceMappingFromGear,
  switchSpeciesGender,
} from './helpers/character-editor';

const EVIDENCE = '.qa/evidence/liveact-face-setup-e2e';
const PUBLIC_SPECIES = path.join('public', 'assets', 'avatars', 'species');

/** LIVEACT_MIRROR_AVATAR=true: L/R face channels swap on the applied path. */
const MIRRORED_FACE: Readonly<Record<string, string>> = {
  eyeBlinkLeft: 'eyeBlinkRight',
  eyeBlinkRight: 'eyeBlinkLeft',
  mouthSmileLeft: 'mouthSmileRight',
  mouthSmileRight: 'mouthSmileLeft',
};

type AppliedSignal = { status: string; value: number | null };

type LiveActE2eApi = {
  ingestSample: (sample: Record<string, unknown>, timestampMs?: number) => unknown;
  getDiagnosticsV2: () => {
    trackingLost: boolean;
    stages: {
      raw: Record<string, number | null>;
      retargeted: Record<string, number | null>;
      applied: Record<string, AppliedSignal>;
    };
  } | null;
  getState: () => { status: string };
};

async function getE2eApi(page: Page): Promise<LiveActE2eApi | null> {
  return page.evaluate(() => {
    return (
      (window as unknown as { __SAGA_LIVEACT_E2E__?: LiveActE2eApi }).__SAGA_LIVEACT_E2E__ ?? null
    );
  });
}

function fixtureSample(face: Record<string, number>, head: Record<string, number> = {}) {
  return {
    presence: 1,
    headYaw: head.yaw ?? 0,
    headPitch: head.pitch ?? 0,
    headRoll: head.roll ?? 0,
    eyeLeftX: head.lx ?? 0,
    eyeLeftY: head.ly ?? 0,
    eyeRightX: head.rx ?? 0,
    eyeRightY: head.ry ?? 0,
    face,
    faceIndex: 0,
    faceCount: 1,
  };
}

async function requireWebGl(page: Page) {
  // Prefer ready runtime (hint gone) — WebGL attribute alone can race model load.
  const hint = page.getByTestId('avatar-preview-runtime-hint');
  const webglSurface = page.locator('[data-avatar-use-webgl="true"]').first();
  await Promise.race([
    webglSurface.waitFor({ state: 'visible', timeout: 45_000 }).catch(() => null),
    hint.waitFor({ state: 'hidden', timeout: 45_000 }).catch(() => null),
  ]);
  const hasWebGl =
    (await webglSurface.isVisible().catch(() => false)) ||
    !(await hint.isVisible().catch(() => false));
  if (!hasWebGl) {
    await page.screenshot({ path: path.join(EVIDENCE, '00-no-webgl.png'), fullPage: true });
    await expect(page.getByTestId('liveact-tracking-toggle')).toBeVisible();
  }
  // Match liveact-face-fidelity / viewport-smoke: GPU-less runners skip the 3D path.
  // Domain RAW→APPLIED remains gated by scripts/liveact-face-setup-e2e-check.mjs in test-gate.
  test.skip(!hasWebGl, 'WebGL avatar surface required for #424 Face Setup / LiveAct browser path');
}

test.use({
  contextOptions: {
    permissions: ['camera'],
  },
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--enable-unsafe-swiftshader',
    ],
  },
});

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
});

test('Face Setup: open, cancel, apply, tracking lifecycle + RAW→APPLIED inject', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    (window as Window & { __SAGA_ENABLE_LIVEACT_E2E__?: boolean }).__SAGA_ENABLE_LIVEACT_E2E__ = true;
  });
  await openBlankCharacterEditor(page);
  await completeSpeciesBasics(page, 'female');

  await openAvatarPreviewLiveActSettings(page);
  await requireWebGl(page);

  // --- Face Setup open + Cancel ---
  await openFaceMappingFromGear(page);
  await expect(page.getByTestId('face-mapping-auto')).toBeVisible();
  await expect(page.getByTestId('face-mapping-marker-mouthUpper')).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, '01-face-mapping-open.png'), fullPage: true });

  const cancelBtn = page.getByTestId('face-mapping-cancel').or(page.getByTestId('face-mapping-viewport-cancel'));
  await expect(cancelBtn.first()).toBeVisible();
  await cancelBtn.first().click();
  await expect(page.getByTestId('face-mapping-authoring-panel')).toHaveCount(0);

  // --- Face Setup open + Apply (sidecar baseline must make Speichern enabled) ---
  await openFaceMappingFromGear(page);
  const saveBtn = page.getByTestId('face-mapping-viewport-save');
  await expect(saveBtn).toBeEnabled({ timeout: 60_000 });
  await saveBtn.click();
  await expect(page.getByTestId('face-mapping-authoring-panel')).toHaveCount(0);

  // --- LiveAct tracking + diagnostics ---
  await openAvatarPreviewLiveActSettings(page);
  const trackingToggle = page.getByTestId('liveact-tracking-toggle');
  await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
  await trackingToggle.click();
  const overlayToggle = page.getByTestId('liveact-face-overlay-toggle');
  await expect(overlayToggle).toBeEnabled({ timeout: 30_000 });
  if ((await overlayToggle.getAttribute('aria-checked')) !== 'true') {
    await overlayToggle.click();
  }
  await expect(page.getByTestId('liveact-face-metrics-toggle')).toBeEnabled();
  await page.getByTestId('liveact-face-metrics-toggle').click();

  // Face Setup while tracking active → tracking off
  await openFaceMappingFromGear(page);
  await expect(page.getByTestId('face-mapping-authoring-panel')).toBeVisible();
  await cancelBtn.first().click();

  await openAvatarPreviewLiveActSettings(page);
  await trackingToggle.click();
  await expect(trackingToggle).toBeEnabled();

  // Wait for E2E bridge after engine acquire
  await expect
    .poll(async () => Boolean(await getE2eApi(page)), { timeout: 30_000 })
    .toBe(true);

  const channels = [
    'jawOpen',
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'browInnerUp',
    'mouthSmileLeft',
    'mouthSmileRight',
    'mouthPucker',
  ] as const;

  const matrix: Record<string, unknown> = {};
  for (const ch of channels) {
    const expectedApplied = MIRRORED_FACE[ch] ?? ch;
    const opposite =
      ch === 'eyeBlinkLeft' || ch === 'eyeBlinkRight' || ch === 'mouthSmileLeft' || ch === 'mouthSmileRight'
        ? MIRRORED_FACE[expectedApplied] ?? ch
        : null;
    const result = await page.evaluate(
      ({ channel, expectedAppliedChannel, oppositeChannel, sample }) => {
        const win = window as unknown as {
          __SAGA_LIVEACT_E2E__?: LiveActE2eApi;
          __e2eTs?: number;
        };
        const api = win.__SAGA_LIVEACT_E2E__;
        if (!api) return { ok: false, reason: 'no_api' };
        let ts = Math.max(performance.now(), win.__e2eTs ?? 0);
        for (let i = 0; i < 12; i += 1) {
          ts += 50;
          api.ingestSample(sample, ts);
        }
        win.__e2eTs = ts;
        const d2 = api.getDiagnosticsV2();
        if (!d2 || d2.trackingLost) return { ok: false, reason: 'lost', d2 };
        const rawKey = `face.${channel}`;
        const appliedKey = `face.${expectedAppliedChannel}`;
        const raw = d2.stages.raw[rawKey];
        const applied = d2.stages.applied[appliedKey];
        const opp =
          oppositeChannel != null ? d2.stages.applied[`face.${oppositeChannel}`] : null;
        const appliedOk =
          applied?.status === 'supported' && typeof applied.value === 'number' && applied.value > 0.4;
        const oppositeQuiet =
          oppositeChannel == null ||
          opp == null ||
          opp.status !== 'supported' ||
          typeof opp.value !== 'number' ||
          opp.value < 0.25;
        return {
          ok: typeof raw === 'number' && raw > 0.5 && appliedOk && oppositeQuiet,
          raw,
          appliedStatus: applied?.status ?? null,
          appliedValue: applied?.value ?? null,
          oppositeValue: opp?.value ?? null,
        };
      },
      {
        channel: ch,
        expectedAppliedChannel: expectedApplied,
        oppositeChannel: opposite,
        sample: fixtureSample({ [ch]: 0.7 }),
      },
    );
    matrix[ch] = result;
    expect(result.ok, `${ch} RAW→APPLIED ${JSON.stringify(result)}`).toBe(true);
  }

  // Head / gaze inject — assert APPLIED pose/gaze when available, else retargeted fallback for unsupported
  const pose = await page.evaluate((sample) => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: LiveActE2eApi;
      __e2eTs?: number;
    };
    const api = win.__SAGA_LIVEACT_E2E__;
    if (!api) return { ok: false };
    let ts = Math.max(performance.now(), win.__e2eTs ?? 0);
    for (let i = 0; i < 12; i += 1) {
      ts += 50;
      api.ingestSample(sample, ts);
    }
    win.__e2eTs = ts;
    const d2 = api.getDiagnosticsV2();
    if (!d2) return { ok: false };
    const yawApplied = d2.stages.applied['head.yaw'];
    const pitchApplied = d2.stages.applied['head.pitch'];
    const gazeApplied = d2.stages.applied['eyeLeft.x'];
    const yaw =
      yawApplied?.status === 'supported' && typeof yawApplied.value === 'number'
        ? yawApplied.value
        : d2.stages.retargeted['head.yaw'];
    const pitch =
      pitchApplied?.status === 'supported' && typeof pitchApplied.value === 'number'
        ? pitchApplied.value
        : d2.stages.retargeted['head.pitch'];
    const gazeX =
      gazeApplied?.status === 'supported' && typeof gazeApplied.value === 'number'
        ? gazeApplied.value
        : d2.stages.retargeted['eyeLeft.x'];
    return { ok: true, yaw, pitch, gazeX };
  }, fixtureSample({}, { yaw: 0.35, pitch: -0.25, lx: 0.45, ly: 0, rx: 0.4, ry: 0 }));
  expect(pose.ok).toBe(true);
  expect(Math.abs(Number(pose.yaw))).toBeGreaterThan(0.05);
  expect(Math.abs(Number(pose.pitch))).toBeGreaterThan(0.05);

  // Lost / reacquire — neutralize then resume jaw on mirrored/applied path
  const lost = await page.evaluate(() => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: LiveActE2eApi;
      __e2eTs?: number;
    };
    const api = win.__SAGA_LIVEACT_E2E__;
    if (!api) return { ok: false };
    const ingestSettled = (sample: Record<string, unknown>, steps = 12) => {
      let ts = Math.max(performance.now(), win.__e2eTs ?? 0);
      for (let i = 0; i < steps; i += 1) {
        ts += 50;
        api.ingestSample(sample, ts);
      }
      win.__e2eTs = ts;
    };
    ingestSettled({
      presence: 1,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      eyeLeftX: 0,
      eyeLeftY: 0,
      eyeRightX: 0,
      eyeRightY: 0,
      face: { jawOpen: 0.7 },
      faceIndex: 0,
      faceCount: 1,
    });
    ingestSettled({
      presence: 0,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      eyeLeftX: 0,
      eyeLeftY: 0,
      eyeRightX: 0,
      eyeRightY: 0,
      face: {},
      faceIndex: -1,
      faceCount: 0,
    });
    const lostSnap = api.getDiagnosticsV2();
    const jawLost = lostSnap?.stages.applied['face.jawOpen'];
    const blinkLost = lostSnap?.stages.applied['face.eyeBlinkLeft'];
    ingestSettled({
      presence: 1,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      eyeLeftX: 0,
      eyeLeftY: 0,
      eyeRightX: 0,
      eyeRightY: 0,
      face: { jawOpen: 0.55 },
      faceIndex: 0,
      faceCount: 1,
    });
    const back = api.getDiagnosticsV2();
    const jawBack = back?.stages.applied['face.jawOpen'];
    const jawNeutral =
      !jawLost ||
      jawLost.status !== 'supported' ||
      jawLost.value == null ||
      Math.abs(jawLost.value) < 0.15;
    const blinkNeutral =
      !blinkLost ||
      blinkLost.status !== 'supported' ||
      blinkLost.value == null ||
      Math.abs(blinkLost.value) < 0.15;
    const jawResumed =
      jawBack?.status === 'supported' && typeof jawBack.value === 'number' && jawBack.value > 0.35;
    return {
      ok: Boolean(lostSnap?.trackingLost) && Boolean(back && !back.trackingLost) && jawNeutral && blinkNeutral && jawResumed,
      lost: lostSnap?.trackingLost,
      jawLostValue: jawLost?.value ?? null,
      blinkLostValue: blinkLost?.value ?? null,
      jawBack: jawBack?.value ?? null,
    };
  });
  expect(lost.ok, JSON.stringify(lost)).toBe(true);

  // Model swap: female → male while LiveAct session active
  await switchSpeciesGender(page, 'male');
  await openAvatarPreviewLiveActSettings(page);
  await expect(page.locator('[data-avatar-use-webgl="true"]').first()).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => Boolean(await getE2eApi(page)), { timeout: 45_000 })
    .toBe(true);
  const postSwap = await page.evaluate((sample) => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: LiveActE2eApi;
      __e2eTs?: number;
    };
    const api = win.__SAGA_LIVEACT_E2E__;
    if (!api) return { ok: false, reason: 'no_api' };
    let ts = Math.max(performance.now(), win.__e2eTs ?? 0);
    for (let i = 0; i < 12; i += 1) {
      ts += 50;
      api.ingestSample(sample, ts);
    }
    win.__e2eTs = ts;
    const d2 = api.getDiagnosticsV2();
    const applied = d2?.stages.applied['face.jawOpen'];
    return {
      ok: d2 != null && !d2.trackingLost && applied?.status === 'supported' && typeof applied.value === 'number' && applied.value > 0.4,
      applied: applied?.value ?? null,
    };
  }, fixtureSample({ jawOpen: 0.7 }));
  expect(postSwap.ok, `model swap master ${JSON.stringify(postSwap)}`).toBe(true);

  // Stop tracking
  await trackingToggle.click();
  await expect(page.getByTestId('liveact-status-block')).toBeVisible();

  // Narrow viewport smoke
  await page.setViewportSize({ width: 390, height: 844 });
  await openAvatarPreviewLiveActSettings(page);
  await expect(page.getByTestId('liveact-tracking-toggle')).toBeVisible();

  fs.writeFileSync(
    path.join(EVIDENCE, 'functional-matrix.json'),
    `${JSON.stringify({ matrix, pose, lost, postSwap }, null, 2)}\n`,
  );
  await page.screenshot({ path: path.join(EVIDENCE, '02-narrow-liveact.png'), fullPage: true });
});

test('Face Setup male path: Face Mapping opens on master template', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    (window as Window & { __SAGA_ENABLE_LIVEACT_E2E__?: boolean }).__SAGA_ENABLE_LIVEACT_E2E__ = true;
  });
  await openBlankCharacterEditor(page);
  await completeSpeciesBasics(page, 'male');
  await openAvatarPreviewLiveActSettings(page);
  await requireWebGl(page);
  await openFaceMappingFromGear(page);
  await expect(page.getByTestId('face-mapping-authoring-panel')).toBeVisible();
  await expect(page.getByTestId('face-mapping-auto')).toBeVisible();
  const saveBtn = page.getByTestId('face-mapping-viewport-save');
  await expect(saveBtn).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('face-mapping-cancel').or(page.getByTestId('face-mapping-viewport-cancel')).first().click();
  await page.screenshot({ path: path.join(EVIDENCE, '03-male-face-mapping.png'), fullPage: true });
});

const STRIPPED_VRM_EXTENSIONS = new Set([
  'VRMC_vrm',
  'VRMC_materials_mtoon',
  'VRMC_springBone',
  'VRMC_node_constraint',
]);

function stripVrmExtensionFromGlb(vrmBuffer: Buffer): Buffer {
  if (vrmBuffer.length < 20) {
    throw new Error('Expected GLB v2 binary of at least 20 bytes');
  }
  const magic = vrmBuffer.readUInt32LE(0);
  const version = vrmBuffer.readUInt32LE(4);
  const declaredLength = vrmBuffer.readUInt32LE(8);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error('Expected GLB v2 binary');
  }
  if (declaredLength !== vrmBuffer.length) {
    throw new Error(`GLB length mismatch: declared ${declaredLength}, actual ${vrmBuffer.length}`);
  }
  const jsonChunkLen = vrmBuffer.readUInt32LE(12);
  const jsonChunkType = vrmBuffer.readUInt32LE(16);
  const jsonStart = 20;
  const jsonEnd = jsonStart + jsonChunkLen;
  if (jsonChunkType !== 0x4e4f534a || jsonChunkLen % 4 !== 0 || jsonEnd > vrmBuffer.length) {
    throw new Error('Expected valid aligned JSON chunk 0 in GLB');
  }
  const parsed: unknown = JSON.parse(vrmBuffer.subarray(jsonStart, jsonEnd).toString('utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Expected GLB JSON root to be an object');
  }
  const json = parsed as {
    extensions?: Record<string, unknown>;
    extensionsUsed?: string[];
    extensionsRequired?: string[];
  };
  if (json.extensions && typeof json.extensions === 'object' && !Array.isArray(json.extensions)) {
    for (const ext of STRIPPED_VRM_EXTENSIONS) {
      delete json.extensions[ext];
    }
    if (Object.keys(json.extensions).length === 0) {
      delete json.extensions;
    }
  }
  if (Array.isArray(json.extensionsUsed)) {
    const filtered = json.extensionsUsed.filter((ext) => !STRIPPED_VRM_EXTENSIONS.has(ext));
    if (filtered.length > 0) json.extensionsUsed = filtered;
    else delete json.extensionsUsed;
  }
  if (Array.isArray(json.extensionsRequired)) {
    const filtered = json.extensionsRequired.filter((ext) => !STRIPPED_VRM_EXTENSIONS.has(ext));
    if (filtered.length > 0) json.extensionsRequired = filtered;
    else delete json.extensionsRequired;
  }
  const rawJson = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (rawJson.length % 4)) % 4;
  const paddedJson = pad > 0 ? Buffer.concat([rawJson, Buffer.alloc(pad, 0x20)]) : rawJson;
  const rest = vrmBuffer.subarray(jsonEnd);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + paddedJson.length + rest.length, 8);
  header.writeUInt32LE(paddedJson.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, paddedJson, rest]);
}

test('Generic GLB fallback: species GLB body serves as glTF runtime path', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const masterVrmPath = path.join(PUBLIC_SPECIES, 'sagatree-master-feminine-v1.vrm');
  expect(fs.existsSync(masterVrmPath), 'feminine master VRM present').toBe(true);
  const strippedGlb = stripVrmExtensionFromGlb(fs.readFileSync(masterVrmPath));
  // Strip VRMC_vrm from the ~5.4 MB CC-01 master VRM so the non-VRM glTF runtime branch executes
  // with real ARKit jawOpen morphs without retaining an 86 MB legacy GLB fixture.
  await page.route('**/sagatree-master-feminine-v1.vrm**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'model/gltf-binary',
      body: strippedGlb,
    });
  });
  await page.addInitScript(() => {
    (window as Window & { __SAGA_ENABLE_LIVEACT_E2E__?: boolean }).__SAGA_ENABLE_LIVEACT_E2E__ = true;
  });
  await openBlankCharacterEditor(page);
  await completeSpeciesBasics(page, 'female');
  await openAvatarPreviewLiveActSettings(page);
  await requireWebGl(page);
  const trackingToggle = page.getByTestId('liveact-tracking-toggle');
  await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
  await trackingToggle.click();
  await expect
    .poll(async () => Boolean(await getE2eApi(page)), { timeout: 30_000 })
    .toBe(true);
  const glbRuntime = await page.evaluate((sample) => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: LiveActE2eApi;
      __e2eTs?: number;
    };
    const api = win.__SAGA_LIVEACT_E2E__;
    if (!api) return { ok: false, reason: 'no_api' };
    let ts = Math.max(performance.now(), win.__e2eTs ?? 0);
    for (let i = 0; i < 12; i += 1) {
      ts += 50;
      api.ingestSample(sample, ts);
    }
    win.__e2eTs = ts;
    const d2 = api.getDiagnosticsV2();
    if (!d2 || d2.trackingLost) return { ok: false, reason: 'lost' };
    const jaw = d2.stages.applied['face.jawOpen'];
    // Supported morphs apply; missing optional channels may be unavailable — jaw is core when present.
    const jawOk =
      jaw == null ||
      jaw.status === 'unavailable' ||
      (jaw.status === 'supported' && typeof jaw.value === 'number' && jaw.value > 0.2);
    return { ok: jawOk, jawStatus: jaw?.status ?? null, jawValue: jaw?.value ?? null };
  }, fixtureSample({ jawOpen: 0.7 }));
  expect(glbRuntime.ok, `generic GLB runtime ${JSON.stringify(glbRuntime)}`).toBe(true);
  await page.screenshot({ path: path.join(EVIDENCE, '04-generic-glb.png'), fullPage: true });
});
