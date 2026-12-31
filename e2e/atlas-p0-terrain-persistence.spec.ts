/**
 * P0 Regression Gate: Terra Cona 3D continent terrain must NEVER disappear
 * when clicking "Bearbeiten" (child-map document edit) or when switching
 * 3D <-> Stadtplan 2D <-> Draufsicht.
 *
 * Run with: SAGATREE_BROWSER_E2E_HOST=1 npm run test:e2e -- e2e/atlas-p0-terrain-persistence.spec.ts
 */
import { expect, test, type Page } from '@playwright/test';
import { openTerraConaAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type TerrainProbe = {
  readonly chunkCount: number;
  readonly terrainEnabled: boolean;
  readonly totalTriangles: number;
  readonly editMode: string | null;
  readonly activeMapCount: number;
  readonly cameraMode: string | null;
  readonly cameraSpan: number | null;
  readonly contextLost: boolean;
  readonly nonOceanRatio: number;
  readonly sampledPixels: number;
  readonly nonOceanPixels: number;
  readonly meanRgb: readonly [number, number, number];
};

async function probeTerrainAndPixels(page: Page, label: string): Promise<TerrainProbe> {
  const result = await page.evaluate(() => {
    const win = window as unknown as {
      __sagatreeAtlas?: {
        getState: () => {
          contextLost?: boolean;
          editMode?: string;
          activeMapCount?: number;
          cameraMode?: string;
          camera?: { span?: number };
          terrain?: { chunkCount?: number; enabled?: boolean; totalTriangles?: number };
        };
      };
    };
    const st = win.__sagatreeAtlas?.getState() ?? null;
    const canvas = document.querySelector<HTMLCanvasElement>(
      'canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]',
    );
    let sampledPixels = 0;
    let nonOceanPixels = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      const off = document.createElement('canvas');
      const sw = 160;
      const sh = 100;
      off.width = sw;
      off.height = sh;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.drawImage(canvas, 0, 0, sw, sh);
        const data = ctx.getImageData(0, 0, sw, sh).data;
        // Sample center viewport region (exclude sky corners / bottom HUD bar)
        for (let y = 18; y < 86; y += 1) {
          for (let x = 16; x < 144; x += 1) {
            const idx = (y * sw + x) * 4;
            const r = data[idx] ?? 0;
            const g = data[idx + 1] ?? 0;
            const b = data[idx + 2] ?? 0;
            sumR += r;
            sumG += g;
            sumB += b;
            sampledPixels += 1;
            // Ocean water / empty sky / clear-blue background dominates in B (b > r + 14)
            // Land (grass, forest, sand, rock, snow, cities) has higher R or G relative to B.
            const isBlueOceanOrSky = b > r + 14 && b > 55;
            const isDeepTealClear = r < 24 && g < 75 && b < 90;
            if (!isBlueOceanOrSky && !isDeepTealClear) {
              nonOceanPixels += 1;
            }
          }
        }
      }
    }
    const denom = Math.max(1, sampledPixels);
    return {
      chunkCount: st?.terrain?.chunkCount ?? 0,
      terrainEnabled: Boolean(st?.terrain?.enabled),
      totalTriangles: st?.terrain?.totalTriangles ?? 0,
      editMode: st?.editMode ?? null,
      activeMapCount: st?.activeMapCount ?? 0,
      cameraMode: st?.cameraMode ?? null,
      cameraSpan: st?.camera?.span ?? null,
      contextLost: Boolean(st?.contextLost),
      nonOceanRatio: nonOceanPixels / denom,
      sampledPixels,
      nonOceanPixels,
      meanRgb: [Math.round(sumR / denom), Math.round(sumG / denom), Math.round(sumB / denom)] as const,
    };
  });
  console.log(`[atlas-p0-probe:${label}]`, JSON.stringify(result));
  return result;
}

function attachStrictMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const badResponses: string[] = [];
  const shaderWarnings: string[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      if (text.includes('DialogOverlay') && text.includes('forwardRef')) return;
      consoleErrors.push(text);
    } else if (/THREE\.WebGLProgram|Shader Error|INVALID_OPERATION|CONTEXT_LOST/i.test(text)) {
      shaderWarnings.push(text);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      badResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  return { consoleErrors, pageErrors, badResponses, shaderWarnings };
}

async function captureShot(page: Page, outPath: string): Promise<void> {
  await page.screenshot({
    path: outPath,
    fullPage: false,
    animations: 'disabled',
    timeout: 60_000,
  });
}

test.describe('Atlas P0 — 3D Terrain Persistence (Bearbeiten & 2D<->3D)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('A: Clicking "Bearbeiten" on a Terra Cona realm keeps 3D continent terrain visible', async ({
    page,
  }, testInfo) => {
    test.setTimeout(process.env.CI ? 240_000 : 120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);
    const monitors = attachStrictMonitors(page);
    await page.waitForTimeout(1500);

    const before = await probeTerrainAndPixels(page, 'A-initial');
    expect(before.chunkCount).toBeGreaterThan(0);
    expect(before.terrainEnabled).toBe(true);
    expect(before.nonOceanRatio).toBeGreaterThan(0.12);
    await captureShot(page, testInfo.outputPath('A-initial.png'));

    // Open layers/hierarchy panel and focus a Terra Cona realm/country that has a linked map
    const navRowClicked = await page.evaluate(() => {
      const side = document.querySelector('#side');
      if (side?.getAttribute('data-collapsed') === 'true') {
        side.querySelector<HTMLElement>('[data-atlas-panel-fold]')?.click();
      }
      document
        .querySelectorAll<HTMLElement>('[data-nav-toggle][aria-expanded="false"]')
        .forEach((t) => t.click());
      const rows = [
        ...document.querySelectorAll<HTMLElement>('[data-atlas-nav-source="db"] .nav-focus'),
      ];
      const realm =
        rows.find((r) => (r.getAttribute('data-nav-kind') ?? '') === 'country') ??
        rows.find((r) => (r.getAttribute('data-nav-kind') ?? '') === 'continent') ??
        rows.find((r) => (r.getAttribute('data-nav-kind') ?? '') !== 'world');
      if (!realm) return null;
      const label = (realm.textContent ?? '').trim();
      realm.click();
      return label;
    });
    console.log('[atlas-p0-A] focused nav row:', navRowClicked);
    await page.waitForTimeout(1200);

    const editBtn = page.locator('[data-atlas-open-edit-focused]').first();
    await expect(editBtn).toBeVisible({ timeout: 20_000 });
    await editBtn.click({ timeout: 45_000 });
    await waitAtlas3dReady(page);
    await page.waitForTimeout(1800);

    const inEdit = await probeTerrainAndPixels(page, 'A-after-edit');
    await captureShot(page, testInfo.outputPath('after-edit-mode.png'));
    expect(inEdit.contextLost).toBe(false);
    expect(inEdit.editMode).toBe('document-edit');
    expect(inEdit.chunkCount).toBeGreaterThan(0);
    expect(inEdit.terrainEnabled).toBe(true);
    expect(inEdit.nonOceanRatio).toBeGreaterThan(0.12);
    if (inEdit.cameraSpan !== null && before.cameraSpan !== null && inEdit.cameraSpan <= before.cameraSpan * 1.15) {
      expect(inEdit.nonOceanRatio).toBeGreaterThan(before.nonOceanRatio * 0.6);
    }

    const returnBtn = page.locator('[data-atlas-return-world]').first();
    await expect(returnBtn).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await returnBtn.click({ timeout: 45_000 });
    await waitAtlas3dReady(page);
    await expect
      .poll(async () => (await probeTerrainAndPixels(page, 'A-after-return-world-poll')).editMode, {
        timeout: 20_000,
      })
      .toBe('world-focus');
    await page.waitForTimeout(600);
    const afterReturn = await probeTerrainAndPixels(page, 'A-after-return-world');
    await captureShot(page, testInfo.outputPath('after-return-world.png'));
    expect(afterReturn.contextLost).toBe(false);
    expect(afterReturn.chunkCount).toBeGreaterThan(0);
    expect(afterReturn.nonOceanRatio).toBeGreaterThan(0.12);
    expect(afterReturn.nonOceanRatio).toBeGreaterThan(before.nonOceanRatio * 0.6);

    expect(monitors.consoleErrors, '0 console errors').toEqual([]);
    expect(monitors.pageErrors, '0 page errors').toEqual([]);
    expect(monitors.badResponses, '0 HTTP 4xx/5xx').toEqual([]);
    expect(monitors.shaderWarnings, '0 WebGL/shader errors').toEqual([]);
  });

  test('B: 3D -> Stadtplan 2D -> 3D and 3D -> Stadtplan 2D -> Draufsicht keep 3D terrain visible', async ({
    page,
  }, testInfo) => {
    test.setTimeout(process.env.CI ? 240_000 : 120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);
    const monitors = attachStrictMonitors(page);
    await page.waitForTimeout(1500);

    const initial = await probeTerrainAndPixels(page, 'B-initial');
    expect(initial.chunkCount).toBeGreaterThan(0);
    expect(initial.nonOceanRatio).toBeGreaterThan(0.12);

    // 1) 3D -> Stadtplan 2D (verify hidden 3D ignores 'g' grid shortcut) -> 3D
    expect(initial.cameraSpan).not.toBeNull();
    expect(initial.cameraSpan ?? 0).toBeGreaterThan(0);
    const gridBtn = page.locator('[data-atlas-grid-toggle]').first();
    const gridBefore = await gridBtn.getAttribute('aria-pressed').catch(() => null);
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    await expect(page.locator('[data-city-blueprint-canvas]').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-city-blueprint-expand-2d]').first().click();
    await expect(page.locator('[data-atlas-city-blueprint-mode="true"]').first()).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('g');
    await page.waitForTimeout(300);

    await page.locator('[data-atlas-mode-3d]').first().click();
    await expect(page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]').first()).toBeVisible({
      timeout: 30_000,
    });
    await waitAtlas3dReady(page);
    if (gridBefore !== null) {
      await expect(gridBtn).toHaveAttribute('aria-pressed', gridBefore);
    }
    await page.waitForTimeout(1200);

    const after3d = await probeTerrainAndPixels(page, 'B-after-2d-to-3d');
    await captureShot(page, testInfo.outputPath('after-2d-to-3d.png'));
    expect(after3d.contextLost).toBe(false);
    expect(after3d.chunkCount).toBeGreaterThan(0);
    expect(after3d.terrainEnabled).toBe(true);
    expect(after3d.nonOceanRatio).toBeGreaterThan(0.12);
    expect(after3d.nonOceanRatio).toBeGreaterThan(initial.nonOceanRatio * 0.6);
    expect(after3d.cameraSpan ?? 0).toBeGreaterThan(initial.cameraSpan! * 0.9);
    expect(after3d.cameraSpan ?? 0).toBeLessThan(initial.cameraSpan! * 1.1);

    // 2) Return to Stadtplan 2D -> back to 3D -> Draufsicht (ortho-topdown)
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    await expect(page.locator('[data-city-blueprint-canvas]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);

    await page.locator('[data-atlas-mode-3d]').first().click();
    await expect(page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]').first()).toBeVisible({
      timeout: 30_000,
    });
    await waitAtlas3dReady(page);
    const topDownBtn = page.locator('[data-atlas-camera-mode="ortho-topdown"]').first();
    await expect(topDownBtn).toBeVisible({ timeout: 15_000 });
    await topDownBtn.click();
    await page.waitForTimeout(1800);

    const afterTopDown = await probeTerrainAndPixels(page, 'B-after-2d-to-topdown');
    await captureShot(page, testInfo.outputPath('after-2d-to-topdown.png'));
    expect(afterTopDown.contextLost).toBe(false);
    expect(afterTopDown.chunkCount).toBeGreaterThan(0);
    expect(afterTopDown.terrainEnabled).toBe(true);
    expect(afterTopDown.nonOceanRatio).toBeGreaterThan(0.12);

    expect(monitors.consoleErrors, '0 console errors').toEqual([]);
    expect(monitors.pageErrors, '0 page errors').toEqual([]);
    expect(monitors.badResponses, '0 HTTP 4xx/5xx').toEqual([]);
    expect(monitors.shaderWarnings, '0 WebGL/shader errors').toEqual([]);
  });
});
