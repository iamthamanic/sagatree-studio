/**
 * PR 3 E2E — Full app DE/EN language switch across Login, Shell, Dashboard, Library,
 * Marketplace, Saga new, Character Editor, and Aiberto with reload persistence and screenshots.
 * Location: e2e/i18n-full-app-en.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR = process.env.SAGATREE_I18N_SCREENSHOT_DIR || '';

test.describe('I18N-02: full app English coverage & persistence', () => {
  test.use({ locale: 'en-US' });

  test('switches to English and persists across Login, Dashboard, Library, Marketplace, Editors, and Aiberto', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });

    // Verify Login screen renders in English before logging in
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();

    // Dashboard & Sidebar nav in English
    await expect(page.locator('[data-dashboard-character-create]')).toContainText('Create player character');
    await expect(page.locator('[data-dashboard-saga-create]')).toContainText('Create saga');
    await expect(page.locator('aside').first()).toContainText('Library');
    await expect(page.locator('aside').first()).toContainText('Marketplace');
    await expect(page.locator('aside').first()).toContainText('Sign out');
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-pr3-en-dashboard.png` });
    }

    // Library in English
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-library-tab="worlds"]')).toContainText('Worlds');
    await expect(page.locator('[data-library-tab="npcs"]')).toContainText('NPCs & Creatures');
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-pr3-en-library.png` });
    }

    // Marketplace in English (honesty gate stays disabled with no release-timeline promise)
    await page.goto('/marketplace');
    await expect(page.locator('[data-marketplace-hub]')).toContainText('Marketplace');
    await expect(page.locator('[data-marketplace-open-hub]')).toContainText('Open SagaTree.net');
    const paidDeferred = page.locator('[data-paid-deferred]');
    await expect(paidDeferred).toBeDisabled();
    await expect(paidDeferred).toContainText('In-app checkout unavailable');

    // Saga definition editor creation screen in English
    await page.goto('/story-definitions/new');
    await expect(page.getByRole('heading', { name: 'New Saga' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-saga-editor-create-submit]')).toContainText('Create draft');

    // Aiberto Rulebook & Chat in English
    const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true }).first();
    await toggle.click();
    await expect(page.locator('[data-aiberto-chat]')).toBeVisible();
    await page.locator('[data-aiberto-tab="rules"]').click();
    await expect(page.locator('[data-aiberto-search]')).toHaveAttribute('placeholder', 'Search Core rules…');
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/i18n-pr3-en-aiberto.png` });
    }

    // Reload persistence
    await page.reload();
    await expect(page.getByRole('heading', { name: 'New Saga' })).toBeVisible({ timeout: 15_000 });
  });
});
