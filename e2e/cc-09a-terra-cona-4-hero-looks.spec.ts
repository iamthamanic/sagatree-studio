/**
 * CC-09A E2E — Terra Cona 4 Canonical Heroes Hair-Cards, Body Tattoos & Species Looks.
 * - Verifies Mira Kelisan, Oren Vandark, Brenna Steelsong, and Selino Drae all load cleanly
 *   on base underwear bodies with Solavis hair/outline/telemetry active and zero console/HTTP errors.
 * - When `CC09A_CAPTURE_PORTRAITS=1`, captures full-body turnarounds (0°, 45°, 90°, 180°),
 *   face close-ups, and clean portrait canvases for WebP conversion into
 *   `public/assets/avatars/thumbs/portraits/{mira-kelisan,oren-vandark,brenna-steelsong,selino-drae}.webp`.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR =
  process.env.CC09A_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-09a-qa');
const CAPTURE_FULL = process.env.CC09A_CAPTURE_PORTRAITS === '1';

const HEROES = [
  { name: 'Mira Kelisan', slug: 'mira-kelisan', faceZoomOut: 2 },
  { name: 'Oren Vandark', slug: 'oren-vandark', faceZoomOut: 2 },
  { name: 'Brenna Steelsong', slug: 'brenna-steelsong', faceZoomOut: 2 },
  { name: 'Selino Drae', slug: 'selino-drae', faceZoomOut: 3 },
] as const;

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

async function zoomOutCanvas(page: Page, ticks: number) {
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

async function frameFull(page: Page) {
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
}

async function frameFace(page: Page, zoomOutTicks: number) {
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  if (zoomOutTicks > 0) await zoomOutCanvas(page, zoomOutTicks);
  await waitForReadyCanvas(page);
}

async function openHeroByName(page: Page, targetName: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(targetName).first()).toBeVisible({ timeout: 30_000 });
  const opened = await page.evaluate((name) => {
    const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
    for (const btn of btns) {
      let cur: HTMLElement | null = btn.parentElement;
      let card: HTMLElement | null = null;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('[data-library-character-open]').length === 1) card = cur;
        else break;
        cur = cur.parentElement;
      }
      if (card?.textContent?.includes(name)) {
        btn.click();
        return true;
      }
    }
    return false;
  }, targetName);
  expect(opened, `open button missing for ${targetName}`).toBe(true);
  await expect(page.locator('#name')).toHaveValue(targetName, { timeout: 30_000 });
  await page.getByRole('tab', { name: /^(Aussehen|Look)$/i }).click();
  const canvas = await waitForReadyCanvas(page);
  // Allow async hair GLBs & body tattoo mask to load & composite cleanly
  await page.waitForTimeout(CAPTURE_FULL ? 2600 : 1400);
  await waitForReadyCanvas(page);
  return canvas;
}

test('CC-09A all 4 Terra Cona heroes render hair cards, tattoos, species looks & portraits cleanly', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const httpErrors: string[] = [];

  await ensureLoggedIn(page);
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  const asset200 = new Set<string>();
  page.on('response', (res) => {
    const url = res.url();
    if (res.status() >= 400 && !url.includes('/favicon')) {
      httpErrors.push(`${res.status()} ${url}`);
    } else if (res.status() === 200 || res.status() === 304) {
      asset200.add(url);
    }
  });

  // Check all 4 canonical Library portraits finish loading & decoding cleanly
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  for (const hero of HEROES) {
    await expect(page.getByText(hero.name).first()).toBeVisible({ timeout: 30_000 });
  }
  for (const hero of HEROES) {
    const img = page.locator(`img[src*="/assets/avatars/thumbs/portraits/${hero.slug}.webp"]`).first();
    await expect(img, `expected Library portrait img for ${hero.slug}`).toBeVisible({ timeout: 20_000 });
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(
        () => img.evaluate((el) => {
          const i = el as HTMLImageElement;
          return i.complete ? i.naturalWidth : -1;
        }),
        { timeout: 20_000, message: `portrait ${hero.slug}.webp failed to load` },
      )
      .toBeGreaterThanOrEqual(128);
  }
  if (CAPTURE_FULL) {
    await page.screenshot({ path: path.join(OUT_DIR, 'library-player-characters.png') });
  }

  for (const hero of HEROES) {
    const canvas = await openHeroByName(page, hero.name);
    const telem = await page.evaluate(() => {
      const fn = (window as unknown as { __SAGA_STUDIO_TELEMETRY__?: () => { telemetry?: { triangles?: number; drawCalls?: number } } }).__SAGA_STUDIO_TELEMETRY__;
      return typeof fn === 'function' ? fn() : null;
    });
    expect(telem?.telemetry?.triangles ?? 0, `${hero.name} triangles`).toBeGreaterThan(1000);

    if (CAPTURE_FULL) {
      // Capture true 0° frontal portrait FIRST before any orbit drag!
      await frameFace(page, hero.faceZoomOut);
      await canvas.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-face-000.png`) });

      await orbitHorizontally(page, 95);
      await canvas.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-face-045.png`) });
      await orbitHorizontally(page, 95);
      await canvas.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-face-090.png`) });

      // Reload hero view cleanly to guarantee exact 0° full-body reset
      const canvasFull = await openHeroByName(page, hero.name);
      await frameFull(page);
      await canvasFull.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-full-000.png`) });

      await orbitHorizontally(page, 190);
      await canvasFull.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-full-090.png`) });

      await orbitHorizontally(page, 190);
      await canvasFull.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-full-180.png`) });
    } else {
      await frameFace(page, hero.faceZoomOut);
    }
  }

  const urlsLoaded = Array.from(asset200);
  for (const expectedAsset of [
    '/assets/avatars/traits/hair/mira-hair/feminine.glb',
    '/assets/avatars/traits/hair/oren-hair/masculine.glb',
    '/assets/avatars/traits/hair/brenna-hair/feminine.glb',
    '/assets/avatars/traits/hair/selino-hair/masculine.glb',
    '/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png',
  ]) {
    expect(urlsLoaded.some((u) => u.includes(expectedAsset)), `expected asset fetched HTTP 200: ${expectedAsset}`).toBe(true);
  }

  const relevantConsoleErrors = consoleErrors.filter(
    (msg) => !(msg.includes('validateDOMNesting') && msg.includes('ArchetypeSkillChoice')),
  );
  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(httpErrors, `httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
  expect(relevantConsoleErrors, `consoleErrors: ${relevantConsoleErrors.join('\n')}`).toEqual([]);
});
