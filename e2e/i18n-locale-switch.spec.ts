/**
 * I18N-01 E2E — live language switching (de ↔ en), persistence across reload, 44px targets & 320px.
 * Location: e2e/i18n-locale-switch.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';

const SCREENSHOT_DIR = process.env.SAGATREE_I18N_SCREENSHOT_DIR || '';

test.describe('I18N-01 locale switching', () => {
  test.describe('de-DE browser default', () => {
    test.use({ locale: 'de-DE' });

    test('switches de ↔ en reactively without reload and persists in localStorage', async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.addInitScript(() => {
        if (!window.sessionStorage.getItem('__i18n_test_cleared')) {
          window.sessionStorage.setItem('__i18n_test_cleared', '1');
          window.localStorage.removeItem('sagatree-locale');
        }
      });
      await ensureLoggedIn(page);
      await page.goto('/settings/language');

      const switcher = page.locator('[data-settings-language-switcher]');
      await expect(switcher).toBeVisible({ timeout: 20_000 });

      const deBtn = page.locator('[data-settings-language-option="de"]');
      const enBtn = page.locator('[data-settings-language-option="en"]');

      await expectMinTouchTargets([deBtn, enBtn], 44);
      await expect(deBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('lang', 'de');
      await expect(page.getByRole('heading', { name: 'Profil & Einstellungen' })).toBeVisible();

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-01-de.png`, fullPage: false });
      }

      // Switch immediately to English without reload.
      await enBtn.click();
      await expect(enBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { name: 'Profile & Settings' })).toBeVisible();
      await expect(page.locator('[data-settings-language-status]')).toContainText(
        'Active language: English',
      );
      const storedEn = await page.evaluate(() => window.localStorage.getItem('sagatree-locale'));
      expect(storedEn).toBe('en');

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-01-en.png`, fullPage: false });
      }

      // Reload and verify persistence without forcing removal.
      await page.reload();
      await expect(page.locator('[data-settings-language-option="en"]')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 20_000 },
      );
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { name: 'Profile & Settings' })).toBeVisible();

      // Switch back to Deutsch and verify persistence.
      await page.locator('[data-settings-language-option="de"]').click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'de');
      await expect(page.getByRole('heading', { name: 'Profil & Einstellungen' })).toBeVisible();
      const storedDe = await page.evaluate(() => window.localStorage.getItem('sagatree-locale'));
      expect(storedDe).toBe('de');
    });
  });

  test.describe('en-US browser auto-detection', () => {
    test.use({ locale: 'en-US' });

    test('falls back to English when storage is empty and navigator.language is en-US', async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.addInitScript(() => {
        if (!window.sessionStorage.getItem('__i18n_en_cleared')) {
          window.sessionStorage.setItem('__i18n_en_cleared', '1');
          window.localStorage.removeItem('sagatree-locale');
        }
      });
      await ensureLoggedIn(page);
      await page.goto('/settings/language');
      await expect(page.locator('[data-settings-language-option="en"]')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 20_000 },
      );
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    });
  });

  test.describe('narrow 320px (de-DE)', () => {
    test.use({ locale: 'de-DE' });

    test('narrow 320px: language switcher renders without horizontal overflow', async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 320, height: 720 });
      await ensureLoggedIn(page);
      await page.goto('/settings/language');
      const switcher = page.locator('[data-settings-language-switcher]');
      await expect(switcher).toBeVisible({ timeout: 20_000 });
      await expectNoHorizontalOverflow(page);
      const deBtn = page.locator('[data-settings-language-option="de"]');
      const enBtn = page.locator('[data-settings-language-option="en"]');
      await expectMinTouchTargets([deBtn, enBtn], 44);

      const switcherBox = await switcher.boundingBox();
      const deBox = await deBtn.boundingBox();
      const enBox = await enBtn.boundingBox();
      expect(switcherBox && deBox && enBox).toBeTruthy();
      expect(deBox!.x + deBox!.width).toBeLessThanOrEqual(switcherBox!.x + switcherBox!.width + 1);
      expect(enBox!.x + enBox!.width).toBeLessThanOrEqual(switcherBox!.x + switcherBox!.width + 1);

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-01-320px.png`, fullPage: false });
      }
    });
  });
});
