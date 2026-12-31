/**
 * Deterministic Blueprint-to-3D-City Compiler Host Browser E2E (Slice 2).
 * Verifies:
 *  - Dedicated >=512x512 3D city carved from CityBlueprintV1 (Edal See + 2 islands + Die Silvesse)
 *  - Exact 1:1 bridges (4/4 Dornell), landmarks (16 GM / 13 Player Zero-Spoiler), lots (0 grey boxes)
 *  - Split (2D + 3D-Stadt) single source of truth
 *  - Closeups: Triumph-Brücke + Lindenallee -> Dom von Dornell & Grachtenviertel
 *  - Generic proof on second city (10-shima-bay: 1/1 bridge, 16 landmarks, 0 missing assets)
 *  - 0 console errors, 0 page errors, 0 HTTP 4xx/5xx responses
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { openTerraConaAtlas3d } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const QA_DIR = process.env.ATLAS_CITY3D_QA_DIR || '';

async function saveShot(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo, fileName: string) {
  const outPath = testInfo.outputPath(fileName);
  await page.screenshot({ path: outPath, fullPage: false, animations: 'disabled', timeout: 60_000 });
  if (QA_DIR) {
    mkdirSync(QA_DIR, { recursive: true });
    copyFileSync(outPath, path.join(QA_DIR, fileName));
  }
}

test.describe.serial('Atlas 3D-Stadt — Generic Blueprint-to-3D-City Compiler', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('Dornell 512x512 overview, Split 2D+3D, Triumph-Brücke, Dom/Grachten & Shima Bay', async ({ page }, testInfo) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const badResponses: string[] = [];

    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);
    // Attach listeners right after authenticated host boot so the expected unauthenticated
    // initial session-check 401 during login is not flagged as a runtime error.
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

    // 1) Switch to 3D-Stadt (Dornell pilot)
    const city3dToggle = page.locator('[data-atlas-city-3d-toggle]').first();
    await expect(city3dToggle).toBeVisible({ timeout: 20_000 });
    expect((await city3dToggle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await city3dToggle.click({ timeout: 60_000 });

    const canvas = page.locator('[data-city-blueprint-3d-canvas]').first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-slug', '16-dornell', { timeout: 30_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-ready', 'true', { timeout: 60_000 });

    const dornellStats = await page.evaluate(() => window.__sagatreeCity3d?.getStats() ?? null);
    expect(dornellStats).not.toBeNull();
    expect(dornellStats!.resolution).toBe(512);
    expect(dornellStats!.lakeCells).toBeGreaterThan(1000);
    expect(dornellStats!.canalCells).toBeGreaterThan(500);
    expect(dornellStats!.islandCells).toBeGreaterThan(50);
    expect(dornellStats!.bridgesCompiled).toBe(4);
    expect(dornellStats!.bridgesPlaced).toBe(4);
    expect(dornellStats!.landmarksPlaced).toBe(16);
    expect(dornellStats!.lotsPlaced).toBeGreaterThan(500);
    expect(dornellStats!.missingAssets).toEqual([]);

    // Give SwiftShader a couple frames to finish rendering textures & shadows
    await page.waitForTimeout(800);
    await saveShot(page, testInfo, '01-dornell-3d-overview.png');

    // 2) Split (2D + 3D-Stadt) single source of truth
    const splitToggle = page.locator('[data-atlas-split-toggle]').first();
    await splitToggle.click({ timeout: 60_000 });
    const bp2dCanvas = page.locator('[data-city-blueprint-canvas]').first();
    await expect(bp2dCanvas).toBeVisible({ timeout: 30_000 });
    await expect(bp2dCanvas).toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });
    await page.waitForTimeout(600);
    await saveShot(page, testInfo, '01b-dornell-split-2d-3d.png');
    await splitToggle.click({ timeout: 60_000 });
    await expect(bp2dCanvas).toBeHidden({ timeout: 10_000 });

    // 3) Close-up: Triumph-Brücke (x=518, y=1390 -> wx=-482, wz=+390) over Die Silvesse
    await page.locator('[data-city-3d-preset="bridge"]').first().click({ timeout: 60_000 });
    await page.evaluate(() => {
      window.__sagatreeCity3d?.setCameraAngles({
        targetX: -482,
        targetY: 5,
        targetZ: 390,
        distance: 235,
        yaw: 0.62,
        pitch: 0.42,
      });
    });
    await page.waitForTimeout(700);
    await saveShot(page, testInfo, '02-dornell-triumph-bridge.png');

    // 4) Close-up: Lindenallee -> Dom von Dornell & Grachtenviertel
    await page.evaluate(() => {
      window.__sagatreeCity3d?.setCameraAngles({
        targetX: 60,
        targetY: 14,
        targetZ: -175,
        distance: 420,
        yaw: -0.45,
        pitch: 0.52,
      });
    });
    await page.waitForTimeout(700);
    await saveShot(page, testInfo, '03-dornell-lindenallee-dom-gracht.png');

    // 5) Zero-Spoiler GM -> Player toggle (16 -> 13 pins)
    const playerToggle = page.locator('[data-city-3d-player-toggle]').first();
    await expect(playerToggle).toBeVisible();
    await playerToggle.click({ timeout: 60_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-landmarks', '13', { timeout: 60_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-ready', 'true', { timeout: 60_000 });
    await expect(page.locator('[data-city-3d-pin-gm-only="true"]')).toHaveCount(0);
    const playerStats = await page.evaluate(() => window.__sagatreeCity3d?.getStats() ?? null);
    expect(playerStats?.landmarksPlaced).toBe(13);
    await playerToggle.click({ timeout: 60_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-landmarks', '16', { timeout: 60_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-ready', 'true', { timeout: 60_000 });

    // 6) Second city proof: 10-shima-bay
    const citySelect = page.locator('[data-city-3d-select]').first();
    await citySelect.selectOption('10-shima-bay', { timeout: 60_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-slug', '10-shima-bay', { timeout: 30_000 });
    await expect(canvas).toHaveAttribute('data-city-3d-ready', 'true', { timeout: 60_000 });
    const shimaStats = await page.evaluate(() => window.__sagatreeCity3d?.getStats() ?? null);
    expect(shimaStats).not.toBeNull();
    expect(shimaStats!.bridgesPlaced).toBe(1);
    expect(shimaStats!.landmarksPlaced).toBe(16);
    expect(shimaStats!.lotsPlaced).toBeGreaterThan(300);
    expect(shimaStats!.missingAssets).toEqual([]);
    await page.waitForTimeout(800);
    await saveShot(page, testInfo, '04-shima-bay-3d-overview.png');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(badResponses).toEqual([]);
  });
});
