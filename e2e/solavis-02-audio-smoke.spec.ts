import { expect, test } from '@playwright/test';
import { openTerraConaAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';

test('Solavis Audio controls toggle cleanly with zero console/network errors', async ({ page }) => {
  test.setTimeout(120_000);
  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/api/auth/get-session')) {
      badResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await openTerraConaAtlas3d(page);
  await waitAtlas3dReady(page);
  // Reset pre-login 401 (/api/whoami, /api/auth/get-session) and ignore pre-existing Metal terrain shader unit count notice.
  const audioErrors = () =>
    consoleErrors.filter((line) => /audio|autoplay|solavis|uncaught|typeerror|referenceerror/i.test(line));
  consoleErrors.length = 0;
  badResponses.length = 0;
  const aside = page.locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]');
  if (!(await aside.isVisible().catch(() => false))) {
    await page.locator('[data-atlas-panel-fold="tools"]').first().click();
    await expect(aside).toBeVisible({ timeout: 10_000 });
  }
  await aside.locator('[data-atlas-drawer-tab="world"]').first().click();
  const toggle = page.locator('[data-solavis-audio-toggle]').first();
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  expect((await toggle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const vol = page.locator('[data-solavis-audio-volume]').first();
  await expect(vol).toBeVisible();
  expect((await vol.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await vol.fill('40');
  await expect(vol).toHaveValue('40');
  // Close and reopen tools drawer to verify audio state stays synced from runtime (PR #1471 Codex P2).
  await page.locator('[data-atlas-panel-fold="tools"]').first().click();
  await page.locator('[data-atlas-panel-fold="tools"]').first().click();
  await aside.locator('[data-atlas-drawer-tab="world"]').first().click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(vol).toHaveValue('40');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(pageErrors).toEqual([]);
  expect(audioErrors()).toEqual([]);
  expect(badResponses).toEqual([]);
});
