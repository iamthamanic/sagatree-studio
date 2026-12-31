/**
 * E2E & Visual QA: Atlas Unified World, Cobblestone Ground, Solavis Water,
 * Auto-City `Stadtplan` (Kapontano), Clean `Moraport`, `Spaziergang` (Third-Person),
 * and Simplified Top-Bar + Werkzeuge (`1440×900`, Dark Tief-Obsidian & Light Warmes Papier).
 */
import { expect, test } from '@playwright/test';
import { openTerraConaAtlas3d } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe.serial('Atlas Unified World, UX Overhaul & Third-Person Walk', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');
  test.setTimeout(360_000);

  test('captures & verifies Dornell, Kapontano->Stadtplan, Moraport, Spaziergang, Top-Bar & Werkzeuge (Dark & Light)', async ({
    page,
  }, testInfo) => {
    const captureAllShots = !process.env.CI;
    await page.setViewportSize({ width: 1440, height: 900 });
    const consoleErrors: string[] = [];
    const badResponses: string[] = [];
    const showcaseRequests: string[] = [];

    await openTerraConaAtlas3d(page);
    await page.waitForTimeout(800);

    // Attach response/console listeners after login so pre-login /api/whoami probe is excluded.
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (text.includes('DialogOverlay') && text.includes('forwardRef')) return;
      consoleErrors.push(text);
    });
    page.on('response', (res) => {
      const url = res.url();
      if (url.includes('/showcase/')) showcaseRequests.push(url);
      if (res.status() >= 400 && !url.includes('favicon')) {
        badResponses.push(`${res.status()} ${url}`);
      }
    });

    // 1) Top-Bar assertions: strictly `3D | Stadtplan` & `Übersicht | Draufsicht | Spaziergang`
    await expect(page.locator('[data-atlas-mode-3d]').first()).toBeVisible();
    await expect(page.locator('[data-atlas-city-blueprint-toggle]').first()).toContainText('Stadtplan');
    await expect(page.locator('[data-atlas-city-3d-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-atlas-camera-mode="diorama-oblique"]').first()).toContainText('Übersicht');
    await expect(page.locator('[data-atlas-camera-mode="ortho-topdown"]').first()).toContainText('Draufsicht');
    await expect(page.locator('[data-atlas-camera-mode="third-person"]').first()).toContainText('Spaziergang');

    // 2) Dornell directly in unified 3D world map: overview + street-level grazing zoom
    await page.evaluate(() => window.__sagatreeAtlas?.focusTerraConaBlueprintPlace('16-dornell', 74));
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats()?.activeSlug ?? null), {
        timeout: 60_000,
      })
      .toBe('16-dornell');
    await page.waitForTimeout(800);
    await page.screenshot({ path: testInfo.outputPath('01-dornell-3d-overview-dark.png'), animations: 'disabled', timeout: 90_000 });

    await page.evaluate(() => {
      const st = window.__sagatreeAtlas?.getState();
      if (!st) return;
      window.__sagatreeAtlas?.setView({ x: st.camera.x, z: st.camera.z + 6, span: 14, pitchRad: 0.36, yawRad: 0.35 }, false);
    });
    await page.waitForTimeout(600);
    if (captureAllShots) {
      await page.screenshot({ path: testInfo.outputPath('02-dornell-3d-street-dark.png'), animations: 'disabled', timeout: 90_000 });
    }

    // 3) Third-Person `Spaziergang` directly on Dornell street
    await page.locator('[data-atlas-camera-mode="third-person"]').first().click();
    await expect(page.locator('[data-atlas-third-person-hud]').first()).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getState()?.thirdPerson?.active ?? false))
      .toBe(true);
    const startTp = await page.evaluate(() => window.__sagatreeAtlas?.getState()?.thirdPerson ?? null);
    expect(startTp).not.toBeNull();
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getState()?.thirdPerson?.vrmLoaded ?? false), {
        timeout: 25_000,
      })
      .toBe(true);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await page.waitForTimeout(400);
    await page.screenshot({ path: testInfo.outputPath('03-dornell-spaziergang-start.png'), animations: 'disabled', timeout: 90_000 });

    const measureWalkDist = () =>
      page.evaluate(
        (origin) => {
          const cur = window.__sagatreeAtlas?.getState()?.thirdPerson ?? null;
          if (!cur || !origin) return 0;
          return Math.hypot(cur.x - origin.x, cur.z - origin.z);
        },
        startTp,
      );
    let movedDist = 0;
    await page.keyboard.down('ShiftLeft');
    try {
      for (const key of ['KeyS', 'KeyA', 'KeyD', 'KeyW'] as const) {
        await page.keyboard.down(key);
        try {
          const deadline = Date.now() + 12_000;
          while (Date.now() < deadline) {
            await page.waitForTimeout(250);
            movedDist = await measureWalkDist();
            if (movedDist > 0.5) break;
          }
        } finally {
          await page.keyboard.up(key);
        }
        if (movedDist > 0.5) break;
      }
    } finally {
      await page.keyboard.up('ShiftLeft');
    }
    expect(movedDist, `WASD walk must move actor cleanly (moved ${movedDist.toFixed(2)} wu)`).toBeGreaterThan(0.5);
    if (captureAllShots) {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      await page.waitForTimeout(300);
      await page.screenshot({ path: testInfo.outputPath('04-dornell-spaziergang-walked.png'), animations: 'disabled', timeout: 90_000 });
    }

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-atlas-third-person-hud]')).toHaveCount(0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));

    // 4) Open Werkzeuge drawer (Dark & Light) to visually verify Maus-Modus vs Bereiche
    await page.locator('[data-atlas-panel-fold="tools"]').first().click({ timeout: 45_000 });
    await expect(page.locator('[data-atlas-drawer-sticky-header]').first()).toBeVisible();
    await page.waitForTimeout(500);
    if (captureAllShots) {
      await page.screenshot({ path: testInfo.outputPath('05-topbar-werkzeuge-dark.png'), animations: 'disabled', timeout: 90_000 });
    }

    // Toggle Light Theme (`Warmes Papier`) deterministically (matches atlas-tools-drawer-ux.spec.ts)
    const setThemeMode = async (mode: 'dark' | 'light') => {
      await page.evaluate((m) => {
        window.localStorage.setItem('sagatree-theme', m);
        document.documentElement.classList.remove('dark', 'light');
        document.documentElement.classList.add(m);
      }, mode);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    };
    await setThemeMode('light');
    await page.waitForTimeout(400);
    if (captureAllShots) {
      await page.screenshot({ path: testInfo.outputPath('06-topbar-werkzeuge-light.png'), animations: 'disabled', timeout: 90_000 });
    }
    await setThemeMode('dark');
    await page.locator('[data-atlas-panel-fold="tools"]').first().click({ timeout: 45_000 });

    // 5) Moraport clean secondary harbor/village layout (wait for activeSlug === 'fon-moraport')
    await page.evaluate(() => window.__sagatreeAtlas?.focusTerraConaBlueprintPlace('fon-moraport', 48));
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats()?.activeSlug ?? null), {
        timeout: 45_000,
      })
      .toBe('fon-moraport');
    await page.waitForTimeout(500);
    if (captureAllShots) {
      await page.screenshot({ path: testInfo.outputPath('07-moraport-clean-layout.png'), animations: 'disabled', timeout: 90_000 });
    }

    // 6) Kapontano -> click `Stadtplan` -> auto-detects `18-kapontano` in Split!
    await page.evaluate(() => window.__sagatreeAtlas?.focusTerraConaBlueprintPlace('18-kapontano', 80));
    await expect
      .poll(() => page.evaluate(() => window.__sagatreeAtlas?.getCityBlueprintStats()?.activeSlug ?? null), {
        timeout: 45_000,
      })
      .toBe('18-kapontano');
    await page.waitForTimeout(400);
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    const bp2d = page.locator('[data-city-blueprint-canvas]').first();
    await expect(bp2d).toBeVisible({ timeout: 25_000 });
    await expect(bp2d).toHaveAttribute('data-city-blueprint-slug', '18-kapontano', { timeout: 20_000 });
    if (captureAllShots) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: testInfo.outputPath('08-kapontano-auto-stadtplan-split.png'), animations: 'disabled', timeout: 90_000 });
    }

    expect(showcaseRequests, 'Zero showcase/ GLB requests allowed (#1552)').toEqual([]);
    expect(badResponses, `HTTP >=400 responses: ${badResponses.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });
});
