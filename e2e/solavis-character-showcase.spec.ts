/**
 * Solavis Character Showcase Visual & Mobile-Lite E2E Verification.
 * Captures Desktop 1440x900 (Dark + Light theme, Full-Body + 3/4 + Face close-up for all 4 heroes)
 * and verifies Mobile Lite 390x844 budget (#1552: 0 showcase requests, pixelRatio<=1, PostFX off).
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR = process.env.SHOWCASE_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/solavis-showcase-qa');

test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    args: [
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

async function flushFrames(page: Page, count = 3) {
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let i = 0;
        const step = () => {
          if (++i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(1600);
  await flushFrames(page, 4);
}

async function openHeroInEditor(page: Page, name: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-library-character-open]').first()).toBeVisible({ timeout: 30_000 });
  const opened = await page.evaluate((targetName) => {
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
        btn.click();
        return true;
      }
    }
    return false;
  }, name);
  expect(opened, `open button missing for ${name}`).toBe(true);
  await expect(page.locator('#name')).toHaveValue(name, { timeout: 60_000 });
  await waitForReadyCanvas(page);
  await page.waitForTimeout(2400);
  await flushFrames(page, 4);
}

async function orbitHorizontally(page: Page, deltaX: number) {
  const box = await page.locator('[data-avatar-surface="sheet"] canvas').first().boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  const sx = box.x + box.width * 0.5;
  const sy = box.y + box.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let i = 1; i <= 5; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / 5, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(250);
  await flushFrames(page, 3);
}

async function clickFaceFrame(page: Page) {
  const btn = page.getByRole('button', { name: /^(Gesicht|Face)$/i }).first();
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.click();
  await page.waitForTimeout(750);
  await flushFrames(page, 4);
}

async function captureTelemetry(page: Page) {
  return page.evaluate(() => {
    const fn = (window as unknown as { __SAGA_STUDIO_TELEMETRY__?: () => unknown }).__SAGA_STUDIO_TELEMETRY__;
    return fn ? fn() : null;
  });
}

test('Desktop Showcase (1440x900 Dark + Light): SwiftShader lite guard, 23 LOD0 GLBs served HTTP 200 & telemetry', async ({ page }) => {
  test.setTimeout(480_000);
  await ensureLoggedIn(page);
  await page.evaluate(() => localStorage.setItem('sagatree-theme', 'dark'));

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedUrls: string[] = [];
  const showcaseRequests: string[] = [];
  const failedNetwork: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('requestfailed', (req) => {
    if (req.url().includes('/assets/avatars/showcase/')) {
      failedNetwork.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
    }
  });
  page.on('response', (res) => {
    if (res.url().includes('/assets/avatars/showcase/')) {
      showcaseRequests.push(`${res.status()} ${new URL(res.url()).pathname}`);
    }
    if (res.status() >= 400 && !res.url().includes('/favicon')) {
      failedUrls.push(`${res.status()} ${res.url()}`);
    }
  });

  const heroes = [
    { name: 'Mira Kelisan', slug: 'mira' },
    { name: 'Oren Vandark', slug: 'oren' },
    { name: 'Brenna Steelsong', slug: 'brenna' },
    { name: 'Selino Drae', slug: 'selino' },
  ];

  const darkHeroes = process.env.SHOWCASE_ALL_HEROES === '1' ? heroes : heroes.slice(0, 1);
  const lightHeroes = process.env.SHOWCASE_ALL_HEROES === '1' ? heroes.slice(0, 2) : heroes.slice(1, 2);
  const telemetryReport: Record<string, unknown> = {};

  for (const h of darkHeroes) {
    await openHeroInEditor(page, h.name);
    const canvas = page.locator('[data-avatar-surface="sheet"]').first();
    await canvas.screenshot({ path: path.join(OUT_DIR, `dark_${h.slug}_front.png`) });
    await orbitHorizontally(page, 110);
    await canvas.screenshot({ path: path.join(OUT_DIR, `dark_${h.slug}_3q.png`) });
    await orbitHorizontally(page, -110);
    await clickFaceFrame(page);
    await canvas.screenshot({ path: path.join(OUT_DIR, `dark_${h.slug}_face.png`) });
    telemetryReport[`dark_${h.slug}`] = await captureTelemetry(page);
  }

  // Light Theme verification (set once — no addInitScript reset!)
  await page.evaluate(() => localStorage.setItem('sagatree-theme', 'light'));
  for (const h of lightHeroes) {
    await openHeroInEditor(page, h.name);
    const canvas = page.locator('[data-avatar-surface="sheet"]').first();
    await canvas.screenshot({ path: path.join(OUT_DIR, `light_${h.slug}_front.png`) });
    await clickFaceFrame(page);
    await canvas.screenshot({ path: path.join(OUT_DIR, `light_${h.slug}_face.png`) });
    telemetryReport[`light_${h.slug}`] = await captureTelemetry(page);
  }

  // Verify all 23 canonical showcase LOD0 GLBs are actually served HTTP 200 with valid glTF magic.
  const manifest = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public/assets/avatars/showcase/manifest.json'), 'utf8'),
  ) as { assets: Array<{ path: string }> };
  expect(manifest.assets.length).toBe(23);
  const servedChecks: string[] = [];
  for (const asset of manifest.assets) {
    const res = await page.request.get(asset.path);
    const body = await res.body();
    const magic = body.length >= 4 ? body.readUInt32LE(0) : 0;
    expect(res.status(), `Expected HTTP 200 for ${asset.path}`).toBe(200);
    expect(magic, `Expected glTF binary magic for ${asset.path}`).toBe(0x46546c67);
    servedChecks.push(`${res.status()} ${asset.path}`);
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'telemetry.json'),
    JSON.stringify({ servedShowcaseCount: servedChecks.length, showcaseRequests, failedNetwork, telemetryReport, consoleErrors, pageErrors, failedUrls }, null, 2),
  );

  expect(failedNetwork, `failed showcase fetches: ${failedNetwork.join('\n')}`).toEqual([]);
  // Under SwiftShader software WebGL, Solavis forces engine tier and showcase tier to 'lite'.
  expect(showcaseRequests, 'Software WebGL (SwiftShader) must downgrade to LOD1 and skip showcase fetches').toEqual([]);
  const darkEntry = telemetryReport[`dark_${darkHeroes[0].slug}`] as { showcase?: { qualityTier?: string; showcaseTier?: string; themeMode?: string; pixelRatio?: number; postFxEnabled?: boolean } } | null;
  const lightEntry = telemetryReport[`light_${lightHeroes[0].slug}`] as { showcase?: { qualityTier?: string; showcaseTier?: string; themeMode?: string } } | null;
  expect(darkEntry?.showcase?.qualityTier).toBe('lite');
  expect(darkEntry?.showcase?.showcaseTier).toBe('lite');
  expect(darkEntry?.showcase?.pixelRatio ?? 99).toBeLessThanOrEqual(1);
  expect(darkEntry?.showcase?.postFxEnabled).toBe(false);
  expect(darkEntry?.showcase?.themeMode).toBe('dark');
  expect(lightEntry?.showcase?.qualityTier).toBe('lite');
  expect(lightEntry?.showcase?.showcaseTier).toBe('lite');
  expect(lightEntry?.showcase?.themeMode).toBe('light');
  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});

test('Mobile Lite (390x844): 0 showcase requests, pixelRatio<=1, PostFX off', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await ensureLoggedIn(page);
  const showcaseRequests: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedUrls: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/assets/avatars/showcase/')) showcaseRequests.push(req.url());
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/favicon')) {
      failedUrls.push(`${res.status()} ${res.url()}`);
    }
  });
  await openHeroInEditor(page, 'Mira Kelisan');
  await page.screenshot({ path: path.join(OUT_DIR, 'mobile_lite_mira.png') });
  const tel = (await captureTelemetry(page)) as {
    showcase?: {
      showcaseTier?: string;
      pixelRatio?: number;
      shadowMapSize?: number;
      postFxEnabled?: boolean;
    };
  } | null;
  fs.writeFileSync(
    path.join(OUT_DIR, 'mobile_telemetry.json'),
    JSON.stringify({ showcaseRequests, tel, consoleErrors, pageErrors, failedUrls }, null, 2),
  );

  expect(showcaseRequests, 'Mobile Lite must NOT fetch /assets/avatars/showcase/**').toEqual([]);
  expect(tel?.showcase?.showcaseTier).toBe('lite');
  expect(tel?.showcase?.pixelRatio ?? 99).toBeLessThanOrEqual(1);
  expect(tel?.showcase?.shadowMapSize ?? 9999).toBeLessThanOrEqual(1024);
  expect(tel?.showcase?.postFxEnabled).toBe(false);
  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
  await context.close();
});
