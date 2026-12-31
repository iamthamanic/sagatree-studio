/**
 * CC-11 Slice 3 E2E (#1518) — 13-Slot Equipment, Back Container, Rigid Socket Equipment,
 * Live Inventory ↔ 3D Equip/Unequip Bridge, Eye Visibility Toggle & Clothed New Characters.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR = process.env.CC11S3_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-11-s3-qa');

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

async function flushFrames(page: Page) {
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(450);
  await flushFrames(page);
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
  for (let i = 1; i <= 4; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / 4, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  await flushFrames(page);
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
  await page.waitForTimeout(2200);
  await flushFrames(page);
}

async function attachErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedUrls: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/favicon')) {
      failedUrls.push(`${res.status()} ${res.url()}`);
    }
  });
  return { consoleErrors, pageErrors, failedUrls };
}

test('CC-11 S3 (1/4): Mira modular outfit, dagger grip & Look eye toggle', async ({ page }) => {
  test.setTimeout(180_000);
  await ensureLoggedIn(page);
  const { consoleErrors, pageErrors, failedUrls } = await attachErrorCollectors(page);

  await openHeroInEditor(page, 'Mira Kelisan');
  await page.screenshot({ path: path.join(OUT_DIR, 'mira_front.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'mira_left.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'mira_back.png'), fullPage: false });

  await page.getByRole('tab', { name: /^(Aussehen|Look)$/i }).click();
  const eyeBtn = page.getByTestId('modular-wardrobe-eye-torsoOuter');
  await expect(eyeBtn).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('modular-wardrobe-inventory-badge-outerwear')).toBeVisible({ timeout: 10_000 });
  await eyeBtn.click();
  await expect(eyeBtn).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await flushFrames(page);
  await page.screenshot({ path: path.join(OUT_DIR, 'mira_eye_hidden_outerwear.png'), fullPage: false });
  await eyeBtn.click();
  await expect(eyeBtn).toHaveAttribute('aria-pressed', 'false');

  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});

test('CC-11 S3 (2/4): Oren modular outfit & dual-wield shortswords', async ({ page }) => {
  test.setTimeout(180_000);
  await ensureLoggedIn(page);
  const { consoleErrors, pageErrors, failedUrls } = await attachErrorCollectors(page);

  await openHeroInEditor(page, 'Oren Vandark');
  await page.screenshot({ path: path.join(OUT_DIR, 'oren_front.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'oren_left.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'oren_back.png'), fullPage: false });

  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});

test('CC-11 S3 (3/4): Brenna modular armor, runehammer & rune tattoos', async ({ page }) => {
  test.setTimeout(180_000);
  await ensureLoggedIn(page);
  const { consoleErrors, pageErrors, failedUrls } = await attachErrorCollectors(page);

  await openHeroInEditor(page, 'Brenna Steelsong');
  await page.screenshot({ path: path.join(OUT_DIR, 'brenna_front.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'brenna_left.png'), fullPage: false });
  await orbitHorizontally(page, 180);
  await page.screenshot({ path: path.join(OUT_DIR, 'brenna_back.png'), fullPage: false });

  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});

test('CC-11 S3 (4/5): Selino 13-slot inventory & back container', async ({ page }) => {
  test.setTimeout(240_000);
  await ensureLoggedIn(page);
  const { consoleErrors, pageErrors, failedUrls } = await attachErrorCollectors(page);

  await openHeroInEditor(page, 'Selino Drae');
  await page.screenshot({ path: path.join(OUT_DIR, 'selino_front.png'), fullPage: false });
  await page.getByRole('tab', { name: /Inventar|Inventory/i }).click();
  await expect(page.getByRole('listitem', { name: /Gürtel|Belt/i })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('listitem', { name: /Rücken|Back/i })).toBeVisible({ timeout: 10_000 });
  const satchelBadge = page.locator('[data-equipment-container-badge="back"]:visible').first();
  await expect(satchelBadge).toBeVisible({ timeout: 10_000 });
  await expect(satchelBadge).toContainText('1/4');
  // Capture both inventory base grid + stacked 13-slot equipment panel cleanly
  await page.screenshot({ path: path.join(OUT_DIR, 'selino_inventory_13slots.png'), fullPage: false });
  await satchelBadge.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'selino_equipment_13slots.png'), fullPage: false });
  await satchelBadge.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, 'selino_satchel_open.png'), fullPage: false });

  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});

test('CC-11 S3 (5/5): New character draft starts clothed', async ({ page }) => {
  test.setTimeout(180_000);
  await ensureLoggedIn(page);
  const { consoleErrors, pageErrors, failedUrls } = await attachErrorCollectors(page);

  await page.goto('/character-editor', { waitUntil: 'domcontentloaded' });
  await waitForReadyCanvas(page);
  await page.waitForTimeout(2200);
  await flushFrames(page);
  await page.screenshot({ path: path.join(OUT_DIR, 'new_character_clothed.png'), fullPage: false });

  expect(pageErrors, `page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(failedUrls, `HTTP >=400: ${failedUrls.join('\n')}`).toEqual([]);
});
