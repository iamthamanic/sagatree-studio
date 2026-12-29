/**
 * CC-06 E2E — Block A (scalp-cap clearance, face-preset forwarding, unified Hair/Beard/Brow UI,
 * independent colors, + Custom tattoo button, centered noble.webp, AA underwear straps)
 * + Block B (1-figure stylized RPG prototype: 360° turnaround, ARKit speech pose,
 * Daylight + Tavern lighting, and real WebGL telemetry).
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openAvatarPreviewLiveActSettings, openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR =
  process.env.CC06_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-06');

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
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function installWebGlTelemetry(page: Page) {
  await page.addInitScript(() => {
    const stats = {
      frameDraws: 0,
      frameTris: 0,
      lastDrawCalls: 0,
      lastTris: 0,
      rafDeltas: [] as number[],
      lastRafTs: 0,
      installed: false,
    };
    (window as unknown as Record<string, unknown>).__cc06WebglTelemetry = stats;

    const wrapProto = (proto: Record<string, unknown> | undefined) => {
      if (!proto || proto.__cc06Wrapped) return;
      proto.__cc06Wrapped = true;
      const origDE = proto.drawElements as ((...a: unknown[]) => unknown) | undefined;
      if (typeof origDE === 'function') {
        proto.drawElements = function (this: WebGLRenderingContext, mode: number, count: number, type: number, offset: number) {
          stats.frameDraws += 1;
          if (mode === 4) stats.frameTris += Math.floor(count / 3); // TRIANGLES
          return origDE.call(this, mode, count, type, offset);
        };
      }
      const origDA = proto.drawArrays as ((...a: unknown[]) => unknown) | undefined;
      if (typeof origDA === 'function') {
        proto.drawArrays = function (this: WebGLRenderingContext, mode: number, first: number, count: number) {
          stats.frameDraws += 1;
          if (mode === 4) stats.frameTris += Math.floor(count / 3);
          return origDA.call(this, mode, first, count);
        };
      }
    };
    if (typeof WebGL2RenderingContext !== 'undefined') wrapProto(WebGL2RenderingContext.prototype as unknown as Record<string, unknown>);
    if (typeof WebGLRenderingContext !== 'undefined') wrapProto(WebGLRenderingContext.prototype as unknown as Record<string, unknown>);

    const origRAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      origRAF((ts) => {
        if (stats.lastRafTs > 0) {
          const dt = ts - stats.lastRafTs;
          if (dt > 0 && dt < 5000) {
            stats.rafDeltas.push(dt);
            if (stats.rafDeltas.length > 30) stats.rafDeltas.shift();
          }
        }
        stats.lastRafTs = ts;
        stats.frameDraws = 0;
        stats.frameTris = 0;
        const r = cb(ts);
        if (stats.frameDraws > 0) {
          stats.lastDrawCalls = stats.frameDraws;
          stats.lastTris = stats.frameTris;
        }
        return r;
      });
    stats.installed = true;
  });
}

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
  return viewer.locator('canvas').first();
}

async function zoomOutCanvas(page: Page, ticks = 3) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  for (let i = 0; i < ticks; i += 1) {
    await page.mouse.wheel(0, 180);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
}

async function framePrototypeFace(page: Page) {
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await zoomOutCanvas(page, 3);
}

async function orbitCanvasHorizontally(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  const sx = box.x + box.width * 0.5;
  const sy = box.y + box.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / steps, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(350);
  await waitForReadyCanvas(page);
}

async function clickTraitCard(page: Page, group: string, id: string) {
  const card = page.locator(`[data-trait-group="${group}"] [data-trait-id="${id}"]`).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-trait-group="${group}"]`).getByText(/Lade …/i)).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.waitForTimeout(550);
}

async function selectGender(page: Page, labelRe: RegExp) {
  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  await page.getByRole('option', { name: labelRe }).click();
  await page.waitForTimeout(500);
  await waitForReadyCanvas(page);
}

async function screenshotStage(page: Page, fileName: string) {
  const viewport = page.locator('[data-avatar-canvas-viewport="true"]').first();
  await viewport.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await viewport.screenshot({ path: path.join(OUT_DIR, fileName) });
}

test('CC-06: Block A fixes + Block B 1-figure stylized RPG prototype turnaround & telemetry', async ({
  page,
}) => {
  test.setTimeout(480_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__SAGA_ENABLE_LIVEACT_E2E__ = true;
  });
  await installWebGlTelemetry(page);

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const loadedGlbs: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      // Benign MediaPipe WASM informational log emitted via stderr/console.error
      if (/^INFO:\s*Created TensorFlow Lite/i.test(txt)) return;
      consoleErrors.push(txt);
    }
  });
  page.on('response', (res) => {
    const u = res.url();
    if (/\.(glb|vrm)(\?|$)/i.test(u) && res.status() < 400) {
      loadedGlbs.push(u.replace(/^https?:\/\/[^/]+/, ''));
    }
  });

  await openBlankCharacterEditor(page);
  consoleErrors.length = 0;

  // --- BLOCK A.4 & A.1: Neutral & Feminine scalp-cap clearance + AA underwear ---
  await selectGender(page, /Divers|Non-binary/i);
  await page.getByTestId('avatar-viewport-outfit-base_underwear').click().catch(() => {});
  await page.waitForTimeout(300);
  await screenshotStage(page, 'blocka-04-neutral-underwear-straps.png');

  await page.getByRole('tab', { name: /^Look$/i }).click();
  await expect(page.getByTestId('avatar-hair-shader-panel')).toBeVisible({ timeout: 30_000 });
  // Confirm NO duplicate hair color picker exists inside AvatarTraitPanels
  await expect(page.locator('#trait-hair-color')).toHaveCount(0);
  // Confirm + Custom tattoo upload button is visible in AvatarSkinLayersPanel
  const customBtn = page.getByTestId('add-skin-layer-custom-upload');
  await customBtn.scrollIntoViewIfNeeded();
  await expect(customBtn).toBeVisible();
  await page.getByTestId('avatar-skin-layers-panel').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'blocka-06-ui-skin-layers-custom.png'), fullPage: false });

  // Fixed Edel thumbnail in face triangle
  const triPanel = page.getByTestId('avatar-face-triangle-panel');
  await triPanel.scrollIntoViewIfNeeded();
  await expect(triPanel).toBeVisible();
  await triPanel.screenshot({ path: path.join(OUT_DIR, 'blocka-07-ui-face-triangle-noble.png') });

  // Neutral rest hair check (forehead/eye clearance)
  await clickTraitCard(page, 'hair', 'short');
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await screenshotStage(page, 'blocka-01-neutral-rest-hair.png');

  // Feminine rest & 33% Heroic / 67% Noble mix
  await selectGender(page, /Weiblich/i);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await clickTraitCard(page, 'hair', 'long');
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await screenshotStage(page, 'blocka-02-feminine-rest-hair.png');

  // Apply ~33% Heroic / 67% Noble via barycentric drag near B/A edge
  const triSvg = page.getByTestId('avatar-face-triangle-svg');
  await triSvg.scrollIntoViewIfNeeded();
  await triSvg.focus();
  await page.keyboard.press('2'); // 100% Noble (corner B)
  await page.keyboard.press('Shift+ArrowUp'); // blend toward Heroic (~33% Heroic / 67% Noble)
  await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(450);
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await screenshotStage(page, 'blocka-03-feminine-33-67-hair.png');

  // --- BLOCK B: 1-Figure Stylized RPG Prototype (masculine + short + beard-full + eyebrow-natural + horns-curved) ---
  await selectGender(page, /Männlich/i);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  // Reset face triangle to neutral for crisp reference turnaround
  const resetTri = page.getByTestId('avatar-face-triangle-reset');
  if (await resetTri.isEnabled()) await resetTri.click();

  // Equip prototype set
  await clickTraitCard(page, 'hair', 'short');
  await clickTraitCard(page, 'beard', 'beard-full');
  await clickTraitCard(page, 'eyebrows', 'eyebrow-natural');
  await page.getByTestId('horn-equip-horns-curved').scrollIntoViewIfNeeded();
  await page.getByTestId('horn-equip-horns-curved').click();

  // Test independent beard & eyebrow colors + capture unified UI panel
  const hairPanel = page.getByTestId('avatar-hair-shader-panel');
  await hairPanel.scrollIntoViewIfNeeded();
  await page.getByTestId('hair-base-hex-input').fill('#4A2E1B');
  await page.getByTestId('hair-base-hex-input').blur();
  await page.getByTestId('beard-color-match-hair-toggle').click();
  await expect(page.getByTestId('beard-color-hex-input')).toBeVisible();
  await page.getByTestId('beard-color-hex-input').fill('#6E3B23');
  await page.getByTestId('beard-color-hex-input').blur();
  await page.getByTestId('eyebrow-color-match-hair-toggle').click();
  await expect(page.getByTestId('eyebrow-color-hex-input')).toBeVisible();
  await page.getByTestId('eyebrow-color-hex-input').fill('#2E1C12');
  await page.getByTestId('eyebrow-color-hex-input').blur();
  await page.waitForTimeout(300);
  await hairPanel.screenshot({ path: path.join(OUT_DIR, 'blocka-05-ui-unified-hair-studio.png') });

  // Switch to warm natural RPG skin & hair tint for the reference turnaround
  const skinHex = page.getByTestId('skin-hex-input');
  await skinHex.scrollIntoViewIfNeeded();
  await skinHex.fill('#DDA984');
  await skinHex.blur();
  await page.getByTestId('beard-color-match-hair-toggle').scrollIntoViewIfNeeded();
  await page.getByTestId('beard-color-match-hair-toggle').click();
  await page.getByTestId('eyebrow-color-match-hair-toggle').click();
  await page.waitForTimeout(400);

  // Frame face cleanly at 0° Frontal (Daylight) with room for full horn tips + beard
  await framePrototypeFace(page);
  await screenshotStage(page, 'proto-00-front-daylight.png');

  // Capture real WebGL telemetry after prototype is rendered
  const telemetry = await page.evaluate(() => {
    const s = (window as unknown as Record<string, {
      lastDrawCalls: number;
      lastTris: number;
      rafDeltas: number[];
    }>).__cc06WebglTelemetry;
    const avgMs = s && s.rafDeltas.length > 0 ? s.rafDeltas.reduce((a, b) => a + b, 0) / s.rafDeltas.length : 0;
    return {
      drawCalls: s?.lastDrawCalls ?? 0,
      visibleTriangles: s?.lastTris ?? 0,
      avgFrameTimeMs: Number(avgMs.toFixed(2)),
      fpsEstimate: avgMs > 0 ? Number((1000 / avgMs).toFixed(1)) : 0,
    };
  });

  // 50° 3/4 view
  await orbitCanvasHorizontally(page, 105);
  await screenshotStage(page, 'proto-01-50deg-daylight.png');

  // 90° Profile
  await orbitCanvasHorizontally(page, 85);
  await screenshotStage(page, 'proto-02-90deg-profile-daylight.png');

  // 180° Back
  await orbitCanvasHorizontally(page, 190);
  await screenshotStage(page, 'proto-03-180deg-back-daylight.png');

  // Reset back to 0° Frontal for real ARKit speech/brow pose via LiveAct E2E bridge
  await framePrototypeFace(page);
  await openAvatarPreviewLiveActSettings(page);
  const trackingToggle = page.getByTestId('liveact-tracking-toggle');
  await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
  await trackingToggle.click();
  await expect
    .poll(
      () => page.evaluate(() => Boolean((window as unknown as { __SAGA_LIVEACT_E2E__?: unknown }).__SAGA_LIVEACT_E2E__)),
      { timeout: 30_000 },
    )
    .toBe(true);
  const arkitResult = await page.evaluate(() => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: {
        ingestSample: (sample: Record<string, unknown>, ts: number) => void;
        getDiagnosticsV2: () => {
          trackingLost?: boolean;
          stages: { applied: Record<string, { status?: string; value?: number } | undefined> };
        } | null;
      };
    };
    const api = win.__SAGA_LIVEACT_E2E__;
    if (!api) return { ok: false, jawOpen: 0, browInnerUp: 0 };
    const sample = {
      presence: 1,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      eyeLeftX: 0,
      eyeLeftY: 0,
      eyeRightX: 0,
      eyeRightY: 0,
      face: {
        jawOpen: 0.75,
        browInnerUp: 0.65,
        browOuterUpLeft: 0.55,
        browOuterUpRight: 0.55,
        mouthSmileLeft: 0.30,
        mouthSmileRight: 0.30,
      },
      faceIndex: 0,
      faceCount: 1,
    };
    let ts = performance.now() - 300;
    for (let i = 0; i < 12; i += 1) {
      ts += 50;
      api.ingestSample(sample, ts);
    }
    const d2 = api.getDiagnosticsV2();
    const jawOpen = d2?.stages.applied['face.jawOpen']?.value ?? 0;
    const browInnerUp = d2?.stages.applied['face.browInnerUp']?.value ?? 0;
    return { ok: !d2?.trackingLost && jawOpen > 0.4 && browInnerUp > 0.3, jawOpen, browInnerUp };
  });
  expect(arkitResult.jawOpen, 'ARKit jawOpen must be applied > 0.4').toBeGreaterThan(0.4);
  expect(arkitResult.browInnerUp, 'ARKit browInnerUp must be applied > 0.3').toBeGreaterThan(0.3);
  await page.keyboard.press('Escape');
  // Hold the ARKit speech/brow pose continuously so the fake black webcam never resets it to LOST during capture.
  await page.evaluate(() => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: { ingestSample: (sample: Record<string, unknown>, ts: number) => void };
      __cc06SpeechTimer?: number;
    };
    const push = () => {
      const api = win.__SAGA_LIVEACT_E2E__;
      if (!api) return;
      api.ingestSample(
        {
          presence: 1,
          headYaw: 0,
          headPitch: 0,
          headRoll: 0,
          eyeLeftX: 0,
          eyeLeftY: 0,
          eyeRightX: 0,
          eyeRightY: 0,
          face: {
            jawOpen: 0.78,
            browInnerUp: 0.72,
            browOuterUpLeft: 0.65,
            browOuterUpRight: 0.65,
            mouthSmileLeft: 0.35,
            mouthSmileRight: 0.35,
          },
          faceIndex: 0,
          faceCount: 1,
        },
        performance.now(),
      );
    };
    if (win.__cc06SpeechTimer !== undefined) window.clearInterval(win.__cc06SpeechTimer);
    let ts = performance.now() - 300;
    const api = win.__SAGA_LIVEACT_E2E__;
    if (api) {
      for (let i = 0; i < 12; i += 1) {
        ts += 25;
        api.ingestSample(
          {
            presence: 1,
            headYaw: 0,
            headPitch: 0,
            headRoll: 0,
            eyeLeftX: 0,
            eyeLeftY: 0,
            eyeRightX: 0,
            eyeRightY: 0,
            face: {
              jawOpen: 0.78,
              browInnerUp: 0.72,
              browOuterUpLeft: 0.65,
              browOuterUpRight: 0.65,
              mouthSmileLeft: 0.35,
              mouthSmileRight: 0.35,
            },
            faceIndex: 0,
            faceCount: 1,
          },
          ts,
        );
      }
    }
    win.__cc06SpeechTimer = window.setInterval(push, 25);
  });
  try {
    await page.waitForTimeout(120);
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
      path: path.join(OUT_DIR, 'proto-04-speech-arkit-daylight.png'),
    });
  } finally {
    await page.evaluate(() => {
      const win = window as unknown as { __cc06SpeechTimer?: number };
      if (win.__cc06SpeechTimer !== undefined) {
        window.clearInterval(win.__cc06SpeechTimer);
        delete win.__cc06SpeechTimer;
      }
    });
  }

  // Toggle LiveAct tracking back off cleanly for Tavern lighting shot
  await openAvatarPreviewLiveActSettings(page);
  await trackingToggle.click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // Switch lighting mode to Tavern
  await page.locator('[data-lighting-mode="tavern"]').first().click();
  await page.waitForTimeout(500);
  await waitForReadyCanvas(page);
  await screenshotStage(page, 'proto-05-front-tavern.png');

  // Write telemetry report
  const report = {
    ...telemetry,
    arkitSpeechPose: arkitResult,
    consoleErrorCount: consoleErrors.length,
    pageErrorCount: pageErrors.length,
    consoleErrors,
    pageErrors,
    prototypeAssetsLoaded: [...new Set(loadedGlbs)].filter((u) =>
      /(short\/masculine|beard-full\/masculine|eyebrow-natural\/masculine|horns-curved\/masculine)/.test(u),
    ),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'proto-telemetry.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('CC-06 telemetry:', JSON.stringify(report));

  expect(report.consoleErrorCount, `console errors: ${consoleErrors.join('; ')}`).toBe(0);
  expect(report.pageErrorCount, `page errors: ${pageErrors.join('; ')}`).toBe(0);
  expect(report.prototypeAssetsLoaded.length, 'all 4 prototype GLBs must load').toBeGreaterThanOrEqual(4);
});
