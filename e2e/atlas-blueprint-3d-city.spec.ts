/**
 * Unified 3D World Cities E2E (replaces removed extra `3D-Stadt` tab checks).
 * Verifies 1:1 blueprint cities stream directly inside the single world map (`3D`),
 * sync automatically with Split `Stadtplan`, and generalize cleanly to a second city (`07-qasab`).
 */
import { expect, test } from '@playwright/test';
import { openTerraConaAtlas3d } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe.serial('Atlas Unified World — Direct 3D Cities & Auto-Synced Stadtplan', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');
  test.setTimeout(240_000);

  test('streams Dornell & Qasab directly in the single 3D world map and syncs Split Stadtplan', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTerraConaAtlas3d(page);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const badResponses: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (text.includes('DialogOverlay') && text.includes('forwardRef')) return;
      consoleErrors.push(text);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // No separate `3D-Stadt` tab button should exist in the unified top-bar.
    await expect(page.locator('[data-atlas-city-3d-toggle]')).toHaveCount(0);

    // 1) Stream Dornell directly in unified 3D world map
    const okDornell = await page.evaluate(
      () => window.__sagatreeAtlas?.focusTerraConaBlueprintPlace('16-dornell', 72) ?? false,
    );
    expect(okDornell).toBe(true);
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats()?.activeSlug ?? null), {
        timeout: 45_000,
      })
      .toBe('16-dornell');
    await page.waitForTimeout(1500);
    const dornellStats = await page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats() ?? null);
    expect(dornellStats?.loadedLots ?? 0).toBeGreaterThan(200);
    expect(dornellStats?.loadedLandmarks ?? 0).toBeGreaterThanOrEqual(13);
    await page.screenshot({ path: testInfo.outputPath('01-unified-dornell-3d.png'), animations: 'disabled', timeout: 60_000 });

    // 2) Clicking `Stadtplan` opens Split synced directly to Dornell
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    const bp2d = page.locator('[data-city-blueprint-canvas]').first();
    await expect(bp2d).toBeVisible({ timeout: 25_000 });
    await expect(bp2d).toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });
    await page.screenshot({ path: testInfo.outputPath('02-unified-dornell-split.png'), animations: 'disabled', timeout: 60_000 });
    await page.locator('[data-atlas-mode-3d]').first().click();

    // 3) Second capital (`07-qasab`) proves generic unified pipeline
    const okQasab = await page.evaluate(
      () => window.__sagatreeAtlas?.focusTerraConaBlueprintPlace('07-qasab', 72) ?? false,
    );
    expect(okQasab).toBe(true);
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats()?.activeSlug ?? null), {
        timeout: 45_000,
      })
      .toBe('07-qasab');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath('03-unified-qasab-3d.png'), animations: 'disabled', timeout: 60_000 });

    expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(badResponses, `HTTP >=400 responses: ${badResponses.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });
});
