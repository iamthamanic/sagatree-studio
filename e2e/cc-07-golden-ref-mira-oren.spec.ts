/**
 * CC-07 E2E — Golden-Ref Calibration for Mira Kell & Oren Vask.
 * - Verifies Solavis Soft-Toon + Silhouette Outline + Hair Material + Telemetry live on Mira & Oren.
 * - Captures 360° turnaround (0°, 50°, 90°, 180°), face close-up, ARKit speech pose,
 *   Daylight & Tavern lighting, Oren's optional 3D-strand beard close-up, and /library/player-characters.
 * - When `CC07_CAPTURE_PORTRAITS=1`, saves raw portrait PNGs for WebP conversion into
 *   `public/assets/avatars/thumbs/portraits/{mira-kelisan,oren-vandark}.webp`.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';
import { openAvatarPreviewLiveActSettings } from './helpers/character-editor';

const OUT_DIR =
  process.env.CC07_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-07');
const CAPTURE_PORTRAITS = process.env.CC07_CAPTURE_PORTRAITS === '1';
const FULL_CAPTURE =
  process.env.CI !== 'true' ||
  process.env.CC07_FULL_TURNAROUND === '1' ||
  CAPTURE_PORTRAITS ||
  Boolean(process.env.CC07_OUT_DIR);

test.use({
  viewport: { width: 1440, height: 960 },
  contextOptions: { permissions: ['camera'] },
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

type StudioTelemetryDump = {
  telemetry: {
    fps: number;
    avgFrameTimeMs: number;
    triangles: number;
    drawCalls: number;
    activeSamples: number;
    sampleCount: number;
  };
  look: {
    mode: string;
    lightingMood: string;
    outlineEnabled: boolean;
    softToonMeshCount: number;
    outlineStats?: {
      attachedCount?: number;
      activeDrawCalls?: number;
      enabled?: boolean;
      qualityTier?: string;
      disposed?: boolean;
    };
  };
};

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

async function readTelemetry(page: Page): Promise<StudioTelemetryDump | null> {
  return page.evaluate(() => {
    const fn = (window as unknown as { __SAGA_STUDIO_TELEMETRY__?: () => StudioTelemetryDump })
      .__SAGA_STUDIO_TELEMETRY__;
    return typeof fn === 'function' ? fn() : null;
  });
}

async function orbitHorizontally(page: Page, deltaX: number) {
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
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
}

async function zoomOutCanvas(page: Page, ticks = 2) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  for (let i = 0; i < ticks; i += 1) {
    await page.mouse.wheel(0, 160);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
}

async function frameFace(page: Page, zoomOutTicks = 2) {
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  if (zoomOutTicks > 0) await zoomOutCanvas(page, zoomOutTicks);
  await waitForReadyCanvas(page);
}

async function frameFull(page: Page) {
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
}

async function setLighting(page: Page, mode: 'daylight' | 'tavern') {
  const btn = page.locator(`[data-lighting-mode="${mode}"]`).first();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
}

async function shotViewport(page: Page, filename: string) {
  await page.waitForTimeout(220);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
    path: path.join(OUT_DIR, filename),
  });
}

async function openLibraryCharacter(page: Page, displayName: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(displayName).first()).toBeVisible({ timeout: 30_000 });
  const clicked = await page.evaluate((targetName) => {
    const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
    for (const btn of btns) {
      let cur: HTMLElement | null = btn.parentElement;
      let card: HTMLElement | null = null;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('[data-library-character-open]').length === 1) {
          card = cur;
        } else {
          break;
        }
        cur = cur.parentElement;
      }
      if (card?.textContent?.includes(targetName)) {
        btn.click();
        return true;
      }
    }
    return false;
  }, displayName);
  expect(clicked, `Could not find unique library card button for ${displayName}`).toBe(true);
  await expect(page.getByRole('heading', { name: 'Charakter Editor' }).first()).toBeVisible({ timeout: 20_000 });
  const appearanceTab = page.getByRole('tab', { name: /Aussehen/i }).first();
  if (await appearanceTab.count()) {
    await appearanceTab.click();
  }
  await waitForReadyCanvas(page);
  await page.waitForTimeout(1200);
  await waitForReadyCanvas(page);
}

async function capturePortraitFrame(page: Page, outPngName: string) {
  await frameFace(page, 2);
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
  const dataUrl = await page.evaluate(() => {
    const canvas = document.querySelector('[data-avatar-surface="sheet"] canvas') as HTMLCanvasElement | null;
    if (!canvas) return null;
    const size = 512;
    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const sw = canvas.width;
    const sh = canvas.height;
    const side = Math.min(sw, sh) * 0.92;
    const sx = (sw - side) * 0.5;
    const sy = Math.max(0, (sh - side) * 0.25);
    ctx.drawImage(canvas, sx, sy, side, side, 0, 0, size, size);
    return out.toDataURL('image/png');
  });
  if (!dataUrl) throw new Error(`Failed to capture portrait canvas for ${outPngName}`);
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(path.join(OUT_DIR, outPngName), Buffer.from(b64, 'base64'));
}

async function driveAndShootSpeechPose(page: Page, filename: string) {
  await frameFace(page, 2);
  await openAvatarPreviewLiveActSettings(page);
  const trackingToggle = page.getByTestId('liveact-tracking-toggle');
  await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
  await trackingToggle.click();
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Boolean((window as unknown as { __SAGA_LIVEACT_E2E__?: unknown }).__SAGA_LIVEACT_E2E__),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const win = window as unknown as {
      __SAGA_LIVEACT_E2E__?: { ingestSample: (sample: Record<string, unknown>, ts: number) => void };
      __cc07SpeechTimer?: number;
    };
    const push = (t: number) => {
      win.__SAGA_LIVEACT_E2E__?.ingestSample(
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
            jawOpen: 0.72,
            browInnerUp: 0.65,
            browOuterUpLeft: 0.55,
            browOuterUpRight: 0.55,
            mouthSmileLeft: 0.3,
            mouthSmileRight: 0.3,
          },
          faceIndex: 0,
          faceCount: 1,
        },
        t,
      );
    };
    let ts = performance.now() - 300;
    for (let i = 0; i < 12; i += 1) {
      ts += 25;
      push(ts);
    }
    if (win.__cc07SpeechTimer !== undefined) window.clearInterval(win.__cc07SpeechTimer);
    win.__cc07SpeechTimer = window.setInterval(() => push(performance.now()), 120);
  });
  try {
    await shotViewport(page, filename);
  } finally {
    await page.evaluate(() => {
      const win = window as unknown as { __cc07SpeechTimer?: number };
      if (win.__cc07SpeechTimer !== undefined) {
        window.clearInterval(win.__cc07SpeechTimer);
        delete win.__cc07SpeechTimer;
      }
    });
  }
}

test('CC-07 Golden-Ref calibration captures Mira Kell, Oren Vask, telemetry, and Library portraits', async ({ page }) => {
  test.setTimeout(360_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__SAGA_ENABLE_LIVEACT_E2E__ = true;
  });

  await ensureLoggedIn(page);

  // --- Mira Kelisan (feminine) ---
  await openLibraryCharacter(page, 'Mira Kelisan');
  const miraTelemetry = await readTelemetry(page);
  expect(miraTelemetry, 'Mira telemetry hook missing').not.toBeNull();
  expect(miraTelemetry?.look.mode).toBe('soft-toon');
  expect(miraTelemetry?.look.outlineEnabled).toBe(true);
  expect(miraTelemetry?.look.softToonMeshCount).toBeGreaterThan(0);

  await frameFull(page);
  await shotViewport(page, 'mira-00-full-0deg-daylight.png');
  if (FULL_CAPTURE) {
    await orbitHorizontally(page, 105);
    await shotViewport(page, 'mira-01-full-50deg-daylight.png');
    await orbitHorizontally(page, 85);
    await shotViewport(page, 'mira-02-full-90deg-daylight.png');
    await orbitHorizontally(page, 190);
    await shotViewport(page, 'mira-03-full-180deg-daylight.png');
  }

  await frameFace(page, 2);
  await page.waitForTimeout(350);
  await shotViewport(page, 'mira-04-face-daylight.png');
  if (CAPTURE_PORTRAITS) {
    await capturePortraitFrame(page, 'portrait-mira-kell.png');
  }

  await setLighting(page, 'tavern');
  await frameFace(page, 2);
  await shotViewport(page, 'mira-05-face-tavern.png');

  await setLighting(page, 'daylight');
  await driveAndShootSpeechPose(page, 'mira-06-speech-arkit-daylight.png');

  // --- Oren Vandark (masculine) ---
  await openLibraryCharacter(page, 'Oren Vandark');
  const orenTelemetry = await readTelemetry(page);
  expect(orenTelemetry, 'Oren telemetry hook missing').not.toBeNull();
  expect(orenTelemetry?.look.mode).toBe('soft-toon');
  expect(orenTelemetry?.look.outlineEnabled).toBe(true);
  expect(orenTelemetry?.look.softToonMeshCount).toBeGreaterThan(0);

  await frameFull(page);
  await shotViewport(page, 'oren-00-full-0deg-daylight.png');
  if (FULL_CAPTURE) {
    await orbitHorizontally(page, 105);
    await shotViewport(page, 'oren-01-full-50deg-daylight.png');
    await orbitHorizontally(page, 85);
    await shotViewport(page, 'oren-02-full-90deg-daylight.png');
    await orbitHorizontally(page, 190);
    await shotViewport(page, 'oren-03-full-180deg-daylight.png');
  }

  await frameFace(page, 2);
  await page.waitForTimeout(350);
  await shotViewport(page, 'oren-04-face-clean-daylight.png');
  if (CAPTURE_PORTRAITS) {
    await capturePortraitFrame(page, 'portrait-oren-vask.png');
  }

  // Test selectable 3D-strand beard on Oren Vask (open the Look tab where Hair/Beard/Brows live)
  const lookTab = page.getByRole('tab', { name: /^Look$/i }).first();
  if ((await page.locator('[data-trait-group="beard"] [data-trait-id="beard-full"]').count()) === 0 && (await lookTab.count())) {
    await lookTab.click();
    await page.waitForTimeout(300);
  }
  const beardCard = page.locator('[data-trait-group="beard"] [data-trait-id="beard-full"]').first();
  await expect(beardCard, 'Oren beard-full trait card must be visible').toBeVisible({ timeout: 15_000 });
  await beardCard.scrollIntoViewIfNeeded();
  await beardCard.click();
  await expect(beardCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-trait-group="beard"]').getByText(/Lade …/i)).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(800);
  await waitForReadyCanvas(page);
  await frameFace(page, 2);
  await shotViewport(page, 'oren-05-face-beard-daylight.png');

  await setLighting(page, 'tavern');
  await frameFace(page, 2);
  await shotViewport(page, 'oren-06-face-tavern.png');

  if (FULL_CAPTURE) {
    await setLighting(page, 'daylight');
    await driveAndShootSpeechPose(page, 'oren-07-speech-arkit-daylight.png');
  }

  // --- Library portrait check ---
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Mira Kelisan').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Oren Vandark').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  if (!CAPTURE_PORTRAITS) {
    for (const [name, expectedSrc] of [
      ['Mira Kelisan', '/assets/avatars/thumbs/portraits/mira-kelisan.webp'],
      ['Oren Vandark', '/assets/avatars/thumbs/portraits/oren-vandark.webp'],
    ] as const) {
      const loaded = await page.evaluate(({ targetName, src }) => {
        const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
        for (const btn of btns) {
          let cur: HTMLElement | null = btn.parentElement;
          let card: HTMLElement | null = null;
          while (cur && cur !== document.body) {
            if (cur.querySelectorAll('[data-library-character-open]').length === 1) card = cur;
            else break;
            cur = cur.parentElement;
          }
          if (card?.textContent?.includes(targetName)) {
            const img = Array.from(card.querySelectorAll('img')).find((el) =>
              el.getAttribute('src')?.includes(src),
            );
            return img
              ? { found: true, complete: img.complete, naturalWidth: img.naturalWidth }
              : { found: false, complete: false, naturalWidth: 0 };
          }
        }
        return { found: false, complete: false, naturalWidth: 0 };
      }, { targetName: name, src: expectedSrc });
      expect(loaded.found, `${name} portrait img not found in card for ${expectedSrc}`).toBe(true);
      expect(loaded.complete && loaded.naturalWidth > 0, `${name} portrait img failed to load`).toBe(true);
    }
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'library-player-characters.png'), fullPage: false });

  fs.writeFileSync(
    path.join(OUT_DIR, 'cc07-telemetry.json'),
    JSON.stringify(
      {
        mira: miraTelemetry,
        oren: orenTelemetry,
        consoleErrors,
        httpErrors,
        pageErrors,
      },
      null,
      2,
    ),
  );

  const relevantConsoleErrors = consoleErrors.filter(
    (msg) =>
      !/status of 401 \(Unauthorized\)/.test(msg) &&
      !/^INFO:\s*Created TensorFlow Lite XNNPACK delegate/i.test(msg),
  );
  const relevantHttpErrors = httpErrors.filter((msg) => !/^401\s+\S*\/api\/whoami(?:\?|$)/.test(msg));
  expect(
    relevantConsoleErrors,
    `console errors: ${relevantConsoleErrors.join(' | ')} | http errors: ${relevantHttpErrors.join(' | ')}`,
  ).toHaveLength(0);
  expect(relevantHttpErrors, `http errors: ${relevantHttpErrors.join(' | ')}`).toHaveLength(0);
  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toHaveLength(0);
});
