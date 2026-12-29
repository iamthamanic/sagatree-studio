/**
 * HB-03 Homebrew Editor E2E (Desktop Dark/Light, EN locale, Mobile AU).
 * Location: e2e/homebrew-editor-hb03.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

test.describe('Homebrew Editor HB-03', () => {
  test.use({ locale: 'de-DE' });

  test('copy template → Wolfsbiss → save → reload → deterministic roll → magic lock → EN → Mobile', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);

    // 1. Navigate to /library/homebrew
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-homebrew-browser]')).toContainText('150/150');

    // 2. Create a new blank pack "Geisterjäger E2E"
    await page.locator('[data-homebrew-create-pack]').click();
    await page.locator('#hb-create-name').fill('Geisterjäger E2E');
    await page.getByRole('button', { name: 'Erstellen' }).click();

    await expect(page).toHaveURL(/\/library\/homebrew\/HB-[A-Z0-9]+\/edit/);
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });

    // 3. Open template modal, search Tiergeist-Ruf (s-animal), copy it
    await page.locator('[data-homebrew-open-template-modal]').click();
    await page.locator('[data-homebrew-template-search]').fill('Tiergeist-Ruf');
    await expect(page.locator('[data-homebrew-copy-template="s-animal"]')).toBeVisible();
    await page.locator('[data-homebrew-copy-template="s-animal"]').click();

    // 4. Rename copied entry to Wolfsbiss and capture stable entry ID
    const entryId = (await page.locator('[data-homebrew-entry-id]').textContent())?.trim() ?? '';
    expect(entryId.length).toBeGreaterThan(3);
    await expect(page.locator('[data-homebrew-origin-info]')).toContainText('Tiergeist-Ruf');

    await page.locator('[data-homebrew-entry-name-input]').fill('Wolfsbiss');
    await page.locator('[data-homebrew-save-btn]').click();
    await expect(page.locator('[data-homebrew-save-status]')).toContainText('Gespeichert', { timeout: 15_000 });

    // 5. Reload and verify stable ID, name, and origin persisted
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-entry-id]')).toHaveText(entryId);
    await expect(page.locator('[data-homebrew-entry-name-input]')).toHaveValue('Wolfsbiss');
    await expect(page.locator('[data-homebrew-origin-info]')).toContainText('Tiergeist-Ruf');

    // 6. Verify deterministic test roll (Mira lvl 6, d20=9 -> 14 vs 14)
    await page.locator('[data-homebrew-preview-d20]').fill('9');
    await expect(page.locator('[data-homebrew-roll-total]')).toContainText('14 vs 14');

    // Regression (Codex P2 5088692104): executing the last scene use keeps completed roll visible alongside exhausted banner
    await page.locator('[data-homebrew-run-roll]').click();
    await expect(page.locator('[data-homebrew-preview-result]')).toBeVisible();
    await expect(page.locator('[data-homebrew-roll-total]')).toContainText('14 vs 14');
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeVisible();

    // Capture Desktop Dark screenshot
    await page.screenshot({
      path: testInfo.outputPath('hb03-desktop-dark.png'),
      fullPage: false,
    });

    // Reset simulated uses before checking world profile magic lock
    await page.getByRole('button', { name: 'Nutzungen zurücksetzen' }).click();
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeHidden();

    // 7. Switch world profile to "Gegenwart ohne Magie" -> blocked
    await page.locator('[data-homebrew-preview-world]').selectOption('gegenwart_no_magic');
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeVisible();
    await expect(page.locator('[data-homebrew-preview-blocked]')).toContainText('Magiestufe 0');

    // Switch back to Fantasy for clean preview
    await page.locator('[data-homebrew-preview-world]').selectOption('fantasy');
    await expect(page.locator('[data-homebrew-preview-result]')).toBeVisible();

    // 8. Check Light mode (Warmes Papier) after color transitions settle
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('hb03-desktop-light.png'),
      fullPage: false,
    });

    // Restore dark mode
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(350);

    // 9. Switch viewport to Mobile (390x844) -> verify tabbed switcher & touch targets & no overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('[data-homebrew-mobile-tabs]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectMinTouchTargets(
      [
        page.locator('[data-homebrew-mobile-tab="content"]'),
        page.locator('[data-homebrew-mobile-tab="edit"]'),
        page.locator('[data-homebrew-mobile-tab="test"]'),
        page.locator('[data-homebrew-save-btn]'),
      ],
      44,
    );

    await page.locator('[data-homebrew-mobile-tab="test"]').click();
    await expect(page.locator('[data-homebrew-preview-pane]')).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('hb03-mobile-test.png'),
      fullPage: false,
    });

    // 10. Switch to EN locale and verify UI text switches cleanly
    await page.evaluate(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-save-btn]')).toContainText('Save');
    await expect(page.locator('[data-homebrew-run-roll]')).toContainText('Run test roll');
    await expect(page.locator('[data-homebrew-preview-pane]')).toContainText('Test mode');
  });
});
