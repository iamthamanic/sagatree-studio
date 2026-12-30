import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR = path.join(process.cwd(), '.qa/evidence/atlas-zone-planner-s2');

test('Atlas zone planner (#1500/#1485 Slice 2): road -> zone -> style switch -> street props -> mobile QA', async ({
  page,
}) => {
  test.skip(process.env.SAGATREE_BROWSER_E2E_HOST !== '1', 'Requires isolated host (npm run test:e2e)');
  test.setTimeout(240_000);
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

  await page.getByRole('button', { name: /Werkzeuge/i }).first().click();

  const canvas = page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Zoom in closer (~120–160 WE) onto dry meadow west of Der Mora See so Meshy buildings & props read clearly
  await page.mouse.move(box!.x + box!.width * 0.25, box!.y + box!.height * 0.50);
  for (let i = 0; i < 11; i += 1) {
    await page.mouse.wheel(0, -260);
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(450);

  // 1) Draw & commit a spline road on dry land (under Landschaft tab)
  await page.locator('[data-atlas-drawer-tab="landscape"]').click();
  await page.locator('[data-atlas-3d-tool="road"]').click();
  const roadPanel = page.locator('[data-atlas-road-panel]');
  await expect(roadPanel).toBeVisible({ timeout: 10_000 });
  await page.mouse.click(box!.x + box!.width * 0.16, box!.y + box!.height * 0.52);
  await page.mouse.click(box!.x + box!.width * 0.42, box!.y + box!.height * 0.52);
  await roadPanel.locator('[data-atlas-road-commit]').click();
  await page.waitForTimeout(550);

  // 2) Open Zone Planner (under Stadt & Bau tab), draw road_strip zone, capture live preview, commit & restyle to japan-harbor
  await page.locator('[data-atlas-drawer-tab="city"]').click();
  const zoneToolBtn = page.locator('[data-atlas-3d-tool="zone"]');
  await expect(zoneToolBtn).toBeVisible({ timeout: 10_000 });
  expect((await zoneToolBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await zoneToolBtn.click();

  const zonePanel = page.locator('[data-atlas-zone-panel]');
  await expect(zonePanel).toBeVisible({ timeout: 10_000 });
  await zonePanel.locator('[data-atlas-zone-style]').selectOption('euro-canal');
  await page.mouse.click(box!.x + box!.width * 0.18, box!.y + box!.height * 0.53);
  await page.mouse.move(box!.x + box!.width * 0.40, box!.y + box!.height * 0.53);
  await page.waitForTimeout(350);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-zone-preview.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  await page.mouse.click(box!.x + box!.width * 0.40, box!.y + box!.height * 0.53);
  await zonePanel.locator('[data-atlas-zone-commit]').click();
  await expect(zonePanel.locator('[data-atlas-zone-feedback]')).toBeVisible({ timeout: 10_000 });

  // Restyle freshly committed unedited zone -> MUST report `geschützt: 0` (regression guard for normalizeAngleRad bug!)
  const firstZoneItem = zonePanel.locator('[data-atlas-zone-item]').first();
  if (await firstZoneItem.count()) {
    const restyleSel = firstZoneItem.locator('[data-atlas-zone-restyle-select]').first();
    await restyleSel.selectOption('japan-harbor');
    await firstZoneItem.locator('[data-atlas-zone-restyle]').first().click();
    await expect(zonePanel.locator('[data-atlas-zone-feedback]')).toContainText(/Umgestylt: \d+ \(geschützt: 0\)|Restyled: \d+ \(protected: 0\)/);
  }
  await page.waitForTimeout(1600);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-zone-restyled.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  // 3) Switch to Props tool -> feedback MUST NOT show stale zone error; populate lanterns + fountain + bench + tree
  const propToolBtn = page.locator('[data-atlas-3d-tool="prop"]');
  expect((await propToolBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await propToolBtn.click();

  const propPanel = page.locator('[data-atlas-prop-panel]');
  await expect(propPanel).toBeVisible({ timeout: 10_000 });
  await expect(propPanel.locator('[data-atlas-prop-feedback]')).toHaveCount(0);
  await propPanel.locator('[data-atlas-prop-kind="lantern"]').click();
  await propPanel.locator('[data-atlas-prop-line-commit]').click();
  await expect(propPanel.locator('[data-atlas-prop-feedback]')).toBeVisible({ timeout: 10_000 });

  await propPanel.locator('[data-atlas-prop-kind="fountain"]').click();
  await page.mouse.click(box!.x + box!.width * 0.28, box!.y + box!.height * 0.48);
  await page.waitForTimeout(250);

  await propPanel.locator('[data-atlas-prop-kind="roadside_tree"]').click();
  await page.mouse.click(box!.x + box!.width * 0.22, box!.y + box!.height * 0.48);
  await page.waitForTimeout(800);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-props-placed.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  // 4) Mobile 390×844 touch-target & zero horizontal overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await propPanel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  for (const kind of ['lantern', 'fountain', 'bench', 'market_stall', 'roadside_tree', 'hedge']) {
    const b = await propPanel.locator(`[data-atlas-prop-kind="${kind}"]`).boundingBox();
    expect(b, `prop ${kind}`).not.toBeNull();
    expect(b!.height, `prop ${kind} height >= 44px`).toBeGreaterThanOrEqual(44);
  }
  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(hasOverflow, 'mobile must have zero horizontal overflow').toBe(false);
  await page.screenshot({ path: path.join(OUT_DIR, 'mobile-props-panel.png'), fullPage: false, animations: 'disabled', timeout: 60_000 });

  expect(errors, errors.join('\n')).toEqual([]);
});
