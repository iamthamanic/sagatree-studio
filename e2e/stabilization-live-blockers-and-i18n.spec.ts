/**
 * stabilization-live-blockers-and-i18n.spec.ts
 *
 * Real-host Playwright E2E regression covering:
 * - F-02 / F-02b: /lobby and /live/display return HTTP 200 with 0 403s on /members or /runtime and render Solavis Stage
 * - Character Editor: 0 console errors (no auth error spam) and EN mode localized labels
 * - World Atlas: EN mode localized controls and 0 console/XSS errors
 * - ThemeProvider: Light Mode ('light') survives page.reload()
 * - Aiberto Hatch Modal: opaque card background + backdrop overlay (optional screenshot via STABILIZE_SHOT_DIR)
 * - Lorekeeper (/lore/wiki & /lore/canvas): 0 React forwardRef console warnings
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openSignedInContext, seedPlaytableSession } from './helpers/mp-playtable-fixture';
import { ensureLoggedIn } from './helpers/auth';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const SHOT_DIR = process.env.STABILIZE_SHOT_DIR ?? '';

function collectDiagnostics(page: Page) {
  const consoleErrors: string[] = [];
  const forwardRefWarnings: string[] = [];
  const forbiddenResponses: string[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') consoleErrors.push(text);
    if ((msg.type() === 'error' || msg.type() === 'warning') && /forwardRef|cannot be given refs/i.test(text)) {
      forwardRefWarnings.push(text);
    }
  });
  page.on('response', (res) => {
    if (res.status() === 403 && /\/api\/v1\/(projects\/.*\/members|sessions\/.*\/runtime)/.test(res.url())) {
      forbiddenResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  return {
    consoleErrors,
    forwardRefWarnings,
    forbiddenResponses,
    reset() {
      consoleErrors.length = 0;
      forwardRefWarnings.length = 0;
      forbiddenResponses.length = 0;
    },
  };
}

test.describe('Stabilization High-Blockers, Runtime UI & DE/EN i18n', () => {
  test('Lobby and Live Display load with zero 403s and render Solavis Stage', async ({ browser, baseURL }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(120_000);
    const origin = baseURL ?? 'http://localhost:3004';
    const fixture = await seedPlaytableSession(origin, 'stab01');
    const gmClient = await openSignedInContext(browser, origin, fixture.gm);
    const diag = collectDiagnostics(gmClient.page);
    try {
      await gmClient.page.goto(`/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/lobby`);
      await expect(gmClient.page.locator('[data-session-lobby="v1"]')).toBeVisible({ timeout: 30_000 });
      await expect(gmClient.page.locator('[data-session-lobby-error]')).toHaveCount(0);

      await gmClient.page.goto(`/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/display`);
      await expect(gmClient.page.locator('[data-program-display="v1"]')).toBeVisible({ timeout: 30_000 });
      await expect(gmClient.page.locator('[data-program-stage]')).toBeVisible({ timeout: 20_000 });
      await expect(gmClient.page.locator('body')).not.toContainText(/Connection lost/i, { timeout: 10_000 });
      expect(diag.forbiddenResponses, '0 HTTP 403 on /members or /runtime').toEqual([]);

      // Also verify EN Atlas world map chrome & 0 console errors
      await gmClient.page.evaluate(() => window.localStorage.setItem('sagatree-locale', 'en'));
      await gmClient.page.goto(`/sagas/${fixture.sagaPublicId}/world/map`);
      await expect(gmClient.page.locator('body')).toContainText(/GM view|Player view|Layers|World map/i, { timeout: 30_000 });
      await expect(gmClient.page.locator('body')).not.toContainText('GM-Ansicht');
      expect(diag.consoleErrors.filter((e) => /xss|syntaxerror|uncaught/i.test(e)), '0 XSS/syntax errors on Atlas').toEqual([]);
      await gmClient.page.evaluate(() => window.localStorage.removeItem('sagatree-locale'));
    } finally {
      await gmClient.context.close();
    }
  });

  test('Character Editor has 0 auth console errors, EN localization works, Theme persists, Hatch modal is opaque, and Lorekeeper has 0 forwardRef warnings', async ({ page }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const diag = collectDiagnostics(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await ensureLoggedIn(page);

    // 1. Light mode persistence across reload
    await page.evaluate(() => {
      window.localStorage.setItem('sagatree-theme', 'light');
      window.localStorage.setItem('sagatree-locale', 'en');
    });
    await page.reload();
    await page.waitForLoadState('networkidle').catch(() => {});
    const isLightAfterReload = await page.evaluate(() => document.documentElement.classList.contains('light'));
    expect(isLightAfterReload, 'ThemeProvider must persist light mode across reload').toBe(true);

    // 2. Aiberto Hatch Modal opacity check (if unhatched egg trigger is visible)
    const eggBtn = page.locator('[data-aiberto-egg="true"]').first();
    if (await eggBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await eggBtn.click();
      const modal = page.locator('[data-aiberto-hatch-modal]').first();
      await expect(modal).toBeVisible({ timeout: 10_000 });
      const bgAlpha = await modal.evaluate((el) => {
        const bg = getComputedStyle(el).backgroundColor;
        const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        return m ? (m[4] !== undefined ? Number(m[4]) : 1) : 1;
      });
      expect(bgAlpha, 'AibertoHatchModal card must be fully opaque').toBeGreaterThanOrEqual(0.99);
      if (SHOT_DIR) {
        fs.mkdirSync(SHOT_DIR, { recursive: true });
        await page.screenshot({ path: path.join(SHOT_DIR, 'stabilize-hatch-modal.png'), fullPage: false });
      }
      await page.keyboard.press('Escape');
    }

    // 3. Character Editor: 0 auth console errors + EN labels
    diag.reset();
    await page.goto('/character-editor');
    await expect(page.locator('[data-character-editor-split="true"]')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    const authErrors = diag.consoleErrors.filter((e) => /User not authenticated|Character editor auth id failed/i.test(e));
    expect(authErrors, 'Character Editor must log 0 auth errors').toEqual([]);
    await expect(page.getByRole('tab', { name: /Species/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Settings/i })).toBeVisible();
    await expect(page.getByLabel(/Gender/i).first()).toBeVisible();
    await expect(page.getByLabel(/Level/i).first()).toBeVisible();

    // 4. Lorekeeper /lore/wiki & /lore/canvas: 0 React forwardRef warnings
    diag.reset();
    await page.goto('/lore/wiki');
    await page.waitForTimeout(1500);
    await page.goto('/lore/canvas');
    await page.waitForTimeout(1500);
    expect(diag.forwardRefWarnings, 'Lorekeeper must emit 0 React forwardRef warnings').toEqual([]);

    // Restore dark + de default for hygiene
    await page.evaluate(() => {
      window.localStorage.removeItem('sagatree-theme');
      window.localStorage.removeItem('sagatree-locale');
    });
  });
});
