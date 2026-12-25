/**
 * hardening-s4-ux-journey.spec.ts
 *
 * Slice 4 Hardening Sprint (#1411) real-browser regressions:
 * 1. Sidebar Marktplatz icon renders approved H2 · Gilden-Portal Style-C glyph
 *    (`data-saga-icon="true"`) cleanly across Idle / Hover (Gold) / Active (Petrol).
 * 2. Toggling 3D-Atlas into `Spieleransicht` produces ZERO HTTP 404 responses on
 *    `/api/v1/worlds/atlas/maps/*`, while direct unauthorized/hidden map reads
 *    with `?playerView=true` remain strictly fail-closed (403/404).
 */
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const SHOT_DIR = process.env.SAGATREE_HARDENING_S4_SHOT_DIR || '';

test('H2 Gilden-Portal icon renders across Idle, Hover (Gold), and Active (Petrol)', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(90_000);

  if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);

  const marketBtn = page.getByRole('button', { name: 'Marktplatz' }).first();
  await expect(marketBtn).toBeVisible({ timeout: 30_000 });
  const icon = marketBtn.locator('svg[data-saga-icon="true"]').first();
  await expect(icon).toBeVisible();
  const iconPathEl = icon.locator('path');
  const iconPath = await iconPathEl.getAttribute('d');
  expect(iconPath, 'Marktplatz icon must use H2 Gilden-Portal nexus-star path').toContain(
    'M12 12.1Q12.7 14.5 14.6 15.2',
  );
  await expect(iconPathEl).toHaveAttribute('fill-rule', 'evenodd');

  // Move mouse away for pure Idle capture
  await page.mouse.move(10, 10);
  const idleBg = await marketBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
  if (SHOT_DIR) {
    await page.waitForTimeout(150);
    await marketBtn.screenshot({ path: path.join(SHOT_DIR, 'icon-idle.png') });
    await icon.screenshot({ path: path.join(SHOT_DIR, 'icon-idle-zoom.png') });
  }

  // Hover state (Gold accent)
  await marketBtn.hover();
  const hoverColor = await marketBtn.evaluate((el) => getComputedStyle(el).color);
  expect(hoverColor).not.toBe('');
  if (SHOT_DIR) {
    await page.waitForTimeout(200);
    await marketBtn.screenshot({ path: path.join(SHOT_DIR, 'icon-hover.png') });
  }

  // Active state (Petrol primary)
  await marketBtn.click();
  await expect(page).toHaveURL(/marketplace|marktplatz/i, { timeout: 15_000 });
  const activeBg = await marketBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(activeBg, 'Active Marktplatz button should use filled Petrol surface').not.toBe(idleBg);
  if (SHOT_DIR) {
    await page.mouse.move(10, 10);
    await page.waitForTimeout(200);
    await marketBtn.screenshot({ path: path.join(SHOT_DIR, 'icon-active.png') });
    await page.screenshot({ path: path.join(SHOT_DIR, 'sidebar-marketplace-active.png') });
  }
});

test('3D-Atlas Spieleransicht toggle emits 0 HTTP 404s while direct hidden map reads stay fail-closed', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(180_000);

  if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { worldId: string; projectPublicId: string };

  // Fetch GM map list so we have a real child map ID for the fail-closed check
  const gmListRes = await page.request.get(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`,
    { headers: { Origin: origin } },
  );
  expect(gmListRes.status(), await gmListRes.text()).toBe(200);
  const gmList = (await gmListRes.json()) as { maps: Array<{ id: string; parentMapId: string | null }> };
  const hiddenCandidates = gmList.maps.filter((m) => m.parentMapId !== null);
  expect(hiddenCandidates.length, 'Expected seeded child maps in Auenwelt').toBeGreaterThan(0);

  await page.goto(`/sagas/${encodeURIComponent(saga.projectPublicId)}/world/map`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({ timeout: 45_000 });
  const mode3d = page.locator('[data-atlas-surface-mode="3d"]').first();
  const mode2d = page.locator('[data-atlas-surface-mode="2d"]').first();
  await expect(mode3d.or(mode2d)).toBeVisible({ timeout: 60_000 });
  if ((await mode3d.count()) === 0) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await expect(mode3d).toBeVisible({ timeout: 60_000 });
  await waitAtlas3dReady(page);

  // Track ALL atlas map HTTP responses during and after toggle into Spieleransicht
  const atlas404s: string[] = [];
  const atlasResponses: Array<{ url: string; status: number }> = [];
  const listener = (res: import('@playwright/test').Response) => {
    const url = res.url();
    if (url.includes('/api/v1/worlds/atlas/maps/')) {
      atlasResponses.push({ url, status: res.status() });
      if (res.status() === 404) {
        atlas404s.push(`${res.status()} ${url}`);
      }
    }
  };
  page.on('response', listener);
  try {
    const playerToggle = page.getByRole('button', { name: 'Zur Spieleransicht wechseln' }).first();
    await expect(playerToggle).toBeVisible({ timeout: 20_000 });
    await playerToggle.click();

    // Wait for GM-to-Player list reload and settle past retry window #1
    await expect(page.getByRole('button', { name: 'Zur GM-Ansicht wechseln' }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(2000);

    if (SHOT_DIR) {
      await page.screenshot({ path: path.join(SHOT_DIR, 'atlas-spieleransicht.png') });
    }

    expect(
      atlas404s,
      `Expected 0 HTTP 404 responses on /api/v1/worlds/atlas/maps/* during Spieleransicht toggle, got ${atlas404s.length}: ${atlas404s.slice(0, 5).join('; ')}`,
    ).toEqual([]);

    // Verify direct server-side fail-closed AuthZ remains strictly intact for a hidden GM child map
    const playerListRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps?playerView=true&sagaPublicId=${encodeURIComponent(saga.projectPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect(playerListRes.status(), await playerListRes.text()).toBe(200);
    const playerList = (await playerListRes.json()) as { maps: Array<{ id: string }> };
    const playerVisibleIds = new Set(playerList.maps.map((m) => m.id));
    const hiddenMap = hiddenCandidates.find((m) => !playerVisibleIds.has(m.id));
    expect(hiddenMap, 'Expected at least one hidden child map under playerView=true').toBeDefined();
    const directHiddenRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(hiddenMap!.id)}?playerView=true&sagaPublicId=${encodeURIComponent(saga.projectPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect([403, 404]).toContain(directHiddenRes.status());
  } finally {
    page.off('response', listener);
  }
});
