import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR = path.join(process.cwd(), '.qa/evidence/atlas-spline-roads-s1');

test('Atlas spline roads (#1500/#1485 Slice 1): 3D road tool, live ghost preview, commit, mobile touch targets', async ({
  page,
}) => {
  test.skip(process.env.SAGATREE_BROWSER_E2E_HOST !== '1', 'Requires isolated host (npm run test:e2e)');
  test.setTimeout(360_000);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) errors.push(`HTTP ${res.status()}: ${res.url()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);
  // Attach console.error listener post-login so pre-login /api/auth/session 401 does not trip QA.
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { readonly projectPublicId: string };

  await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
  const surface3d = page.locator('[data-atlas-surface-mode="3d"]');
  await expect(surface3d.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({ timeout: 60_000 });
  if (!(await surface3d.count())) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await waitAtlas3dReady(page);

  // Open Werkzeuge drawer & activate Road tool
  await page.getByRole('button', { name: /Werkzeuge/i }).first().click();
  const roadBtn = page.locator('[data-atlas-3d-tool="road"]');
  await expect(roadBtn).toBeVisible({ timeout: 15_000 });
  const roadBox = await roadBtn.boundingBox();
  expect(roadBox!.height).toBeGreaterThanOrEqual(44);
  await roadBtn.click();

  const panel = page.locator('[data-atlas-road-panel]');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel.locator('[data-atlas-road-kind="alley"]')).toBeVisible();
  await expect(panel.locator('[data-atlas-road-kind="street"]')).toBeVisible();
  await expect(panel.locator('[data-atlas-road-kind="avenue"]')).toBeVisible();
  await panel.locator('[data-atlas-road-kind="avenue"]').click();

  // Place 3 control points on dry green meadow (east/south of Kapontano, avoiding Der Mora See) + hover for 90° snap guide
  const canvas = page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  // Zoom in gently toward central continent so road width, verge & alley trees are clearly legible
  await page.mouse.move(box!.x + box!.width * 0.44, box!.y + box!.height * 0.56);
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(300);
  await page.mouse.click(box!.x + box!.width * 0.16, box!.y + box!.height * 0.48);
  await page.mouse.move(box!.x + box!.width * 0.28, box!.y + box!.height * 0.48);
  await page.mouse.click(box!.x + box!.width * 0.28, box!.y + box!.height * 0.48);
  await page.mouse.move(box!.x + box!.width * 0.282, box!.y + box!.height * 0.34); // triggers 90° ortho snap guide!
  await page.waitForTimeout(350);

  const hud = panel.locator('[data-atlas-road-preview-hud]');
  await expect(hud).toBeVisible({ timeout: 10_000 });
  await expect(hud).toContainText('m');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-preview.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  // Click third point and commit spline road
  await page.mouse.click(box!.x + box!.width * 0.282, box!.y + box!.height * 0.34);
  const commitBtn = panel.locator('[data-atlas-road-commit]');
  await expect(commitBtn).toBeEnabled();
  await commitBtn.click();
  await expect(commitBtn).toBeHidden({ timeout: 5_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-committed.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  // Mobile 390×844 touch-target & overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await expect(panel).toBeVisible();
  for (const sel of ['[data-atlas-road-kind="alley"]', '[data-atlas-road-kind="street"]', '[data-atlas-road-kind="avenue"]', '[data-atlas-road-curve="curve"]', '[data-atlas-road-snap="ortho"]']) {
    const b = await panel.locator(sel).boundingBox();
    expect(b, sel).not.toBeNull();
    expect(b!.height, `${sel} height >= 44px`).toBeGreaterThanOrEqual(44);
  }
  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(hasOverflow, 'mobile must have zero horizontal overflow').toBe(false);
  await page.screenshot({ path: path.join(OUT_DIR, 'mobile-panel.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  expect(errors, errors.join('\n')).toEqual([]);
});
