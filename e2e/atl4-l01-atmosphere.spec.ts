/**
 * ATL4-L01 Host Browser E2E — #1317 Dynamic Time-of-Day, Fog, Rain & Lighting Profiles.
 * Location: e2e/atl4-l01-atmosphere.spec.ts
 */
import { expect, test, type Page } from '@playwright/test';
import { openTerraConaAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtmosphereStats = {
  readonly timeOfDay: 'day' | 'evening' | 'night';
  readonly fogPreset: 'none' | 'mist' | 'dense';
  readonly weather: 'clear' | 'rain' | 'storm';
  readonly budgetTier: 'low' | 'balanced' | 'high';
  readonly authority: 'atmospheric';
  readonly fogEnabled: boolean;
  readonly fogExpDensity: number;
  readonly rain: {
    readonly active: boolean;
    readonly particleCount: number;
    readonly disposedCount: number;
  };
};

type BridgeState = {
  readonly fogExpDensity: number;
  readonly atmosphere: AtmosphereStats | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly zoomLayer: { readonly activeMapId: string | null };
};

type Bridge = {
  readonly getState: () => BridgeState;
};

async function getBridgeState(page: Page): Promise<BridgeState> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: Bridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.getState();
  });
}

async function ensureToolsOpen(page: Page): Promise<void> {
  const aside = page.locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]');
  if (!(await aside.isVisible().catch(() => false))) {
    await page.locator('[data-atlas-panel-fold="tools"]').first().click();
    await expect(aside).toBeVisible({ timeout: 10_000 });
  }
  const worldTab = aside.locator('[data-atlas-drawer-tab="world"]').first();
  await expect(worldTab).toBeVisible({ timeout: 10_000 });
  await worldTab.click();
}

async function waitForSavedState(page: Page): Promise<void> {
  const saveBtn = page.locator('[data-atlas-explicit-save]').first();
  if (await saveBtn.isVisible().catch(() => false)) {
    await saveBtn.click({ timeout: 5_000 }).catch(() => undefined);
  }
  await expect(page.locator('[data-atlas-explicit-save]')).toHaveCount(0, { timeout: 25_000 });
}

test.describe.serial('ATL4-L01 — Dynamic Time-of-Day, Fog, Rain & Lighting Profiles (#1317)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('GM switches 3 lighting profiles + fog/rain, verifies budgets, Undo/Redo, Save/Reload, context-loss & Touch', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 240_000 : 120_000);
    const POLL_MS = process.env.CI ? 25_000 : 10_000;
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);
    await waitAtlas3dReady(page);
    await ensureToolsOpen(page);

    try {
      const panel = page.locator('[data-atlas-atmosphere-panel]').first();
      await expect(panel).toBeVisible({ timeout: 10_000 });

      // 1) Switch through all 3 lighting profiles: day -> evening -> night
      for (const mode of ['day', 'evening', 'night'] as const) {
        const btn = page.locator(`[data-atlas-lighting-mode="${mode}"]`).first();
        expect((await btn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        await btn.click();
        await expect
          .poll(async () => (await getBridgeState(page)).atmosphere?.timeOfDay, { timeout: POLL_MS })
          .toBe(mode);
        expect((await getBridgeState(page)).atmosphere?.authority).toBe('atmospheric');
      }

      // 2) Enable dense fog, wait for state sync, then enable rain and verify fog + rain GPU particles
      const baseFog = (await getBridgeState(page)).fogExpDensity;
      await page.locator('[data-atlas-fog-preset="dense"]').first().click();
      await expect
        .poll(async () => (await getBridgeState(page)).atmosphere?.fogPreset, { timeout: POLL_MS })
        .toBe('dense');

      await page.locator('[data-atlas-weather-preset="rain"]').first().click();
      await expect
        .poll(async () => (await getBridgeState(page)).atmosphere?.weather, { timeout: POLL_MS })
        .toBe('rain');

      const rainState = (await getBridgeState(page)).atmosphere!;
      expect(rainState.fogExpDensity).toBeGreaterThan(baseFog);
      expect(rainState.fogEnabled).toBe(true);
      expect(rainState.rain.active).toBe(true);
      expect(rainState.rain.particleCount).toBeGreaterThan(0);

      // 3) Undo reverts weather change, Redo restores it
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => (await getBridgeState(page)).atmosphere?.weather, { timeout: POLL_MS })
        .toBe('clear');
      await page.keyboard.press('Control+y');
      await expect
        .poll(async () => (await getBridgeState(page)).atmosphere?.weather, { timeout: POLL_MS })
        .toBe('rain');

      // 4) Save + Reload persistence
      await waitForSavedState(page);
      await page.reload();
      await waitAtlas3dReady(page);
      await expect
        .poll(async () => {
          const atm = (await getBridgeState(page)).atmosphere;
          return `${atm?.timeOfDay}:${atm?.fogPreset}:${atm?.weather}:${atm?.rain.active ? 'rain-on' : 'rain-off'}`;
        }, { timeout: 15_000 })
        .toBe('night:dense:rain:rain-on');

      // 5) WebGL context loss/restore disposes rain GPU resources and recovers cleanly
      const disposedBefore = (await getBridgeState(page)).atmosphere?.rain.disposedCount ?? 0;
      const lostHandled = await page.evaluate(() => {
        const canvas = document.querySelector('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]');
        if (!canvas) return false;
        canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        canvas.dispatchEvent(new Event('webglcontextrestored'));
        return true;
      });
      expect(lostHandled).toBe(true);
      await expect
        .poll(async () => {
          const atm = (await getBridgeState(page)).atmosphere;
          return atm ? atm.rain.active && atm.rain.disposedCount > disposedBefore : false;
        }, { timeout: POLL_MS })
        .toBe(true);

      // 6) Mobile touch check (390x844): all atmosphere buttons >= 44px height & width, no horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await ensureToolsOpen(page);
      await expect(page.locator('[data-atlas-three-workstation] canvas').first()).toHaveClass(/touch-none/);
      for (const sel of [
        '[data-atlas-lighting-mode="day"]',
        '[data-atlas-fog-preset="none"]',
        '[data-atlas-weather-preset="clear"]',
      ]) {
        const box = await page.locator(sel).first().boundingBox();
        expect(box, `${sel} bounding box`).not.toBeNull();
        expect(box!.height, `${sel} height >= 44`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `${sel} width >= 44`).toBeGreaterThanOrEqual(44);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        'phone viewport has no horizontal overflow',
      ).toBe(true);
    } finally {
      // Restore clean default atmosphere on shared Terra Cona world
      await page.setViewportSize({ width: 1280, height: 800 }).catch(() => undefined);
      await ensureToolsOpen(page).catch(() => undefined);
      await page.locator('[data-atlas-lighting-mode="day"]').first().click().catch(() => undefined);
      await page.locator('[data-atlas-fog-preset="none"]').first().click().catch(() => undefined);
      await page.locator('[data-atlas-weather-preset="clear"]').first().click().catch(() => undefined);
      await waitForSavedState(page).catch(() => undefined);
    }

    expect(pageErrors, `unexpected page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
