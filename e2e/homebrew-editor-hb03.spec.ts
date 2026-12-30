/**
 * HB-03 Homebrew Editor E2E — Visual UI/UX overhaul, zero native <select>,
 * balance bar, rule chips, stepper, Radix selectors, Dark/Light/Mobile & EN locale.
 * Location: e2e/homebrew-editor-hb03.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

test.describe('Homebrew Editor HB-03', () => {
  test.use({ locale: 'de-DE' });

  test('UI/UX overhaul: browser → copy → Wolfsbiss → pickers → balance → Radix preview → Light/Dark/Mobile/EN', async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);

    // 1. Navigate to /library/homebrew (Browser) & verify zero native <select>
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-homebrew-browser]')).toContainText('150/150');
    await expect(page.locator('select')).toHaveCount(0);

    // Capture Browser Desktop Dark (Tief-Obsidian)
    await page.screenshot({
      path: testInfo.outputPath('hb03-browser-dark.png'),
      fullPage: false,
    });

    // Capture Browser Desktop Light (Warmes Papier)
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('hb03-browser-light.png'),
      fullPage: false,
    });

    // Capture Browser Mobile (390x844) in dark mode
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath('hb03-mobile-browser.png'),
      fullPage: false,
    });

    // Restore Desktop 1280x800
    await page.setViewportSize({ width: 1280, height: 800 });

    // 2. Create a new blank pack "Geisterjäger E2E" via visual StarterPackPicker modal
    await page.locator('[data-homebrew-create-pack]').click();
    await expect(page.locator('[data-homebrew-starter-option="blank"]')).toBeVisible();
    await expect(page.locator('select')).toHaveCount(0);
    await page.locator('#hb-create-name').fill('Geisterjäger E2E');
    await page.getByRole('button', { name: 'Erstellen' }).click();

    await expect(page).toHaveURL(/\/library\/homebrew\/HB-[A-Z0-9]+\/edit/);
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('select')).toHaveCount(0);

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

    // Verify localized target groups & zero raw snake_case strings in visible UI text
    await expect(page.locator('[data-homebrew-target-option="hostile_or_object"]')).toContainText('Feind / Objekt');
    await expect(page.locator('[data-homebrew-target-option="self_or_trigger"]')).toContainText('Selbst / Auslöser');
    await expect(page.locator('[data-homebrew-target-option="declared_plausible_target"]')).toContainText('Freies Ziel');
    const editorText = await page.locator('[data-homebrew-editor-pane]').innerText();
    expect(editorText).not.toContain('hostile_or_object');
    expect(editorText).not.toContain('self_or_trigger');
    expect(editorText).not.toContain('declared_plausible_target');

    // Verify visual Rank Tier picker (II -> St. 5, then restore I -> St. 1)
    await page.locator('[data-homebrew-rank-option="2"]').click();
    await expect(page.locator('#hb-entry-min-level')).toHaveValue('5');
    await page.locator('[data-homebrew-rank-option="1"]').click();
    await expect(page.locator('#hb-entry-min-level')).toHaveValue('1');

    // Verify Core §12.6 visual balance bar (ok on 1d6+2 [5.5] -> warning on 2d4+2 [7.0] -> outlier on 2d6+2 [9.0] -> restore 1d6+2)
    await expect(page.locator('[data-homebrew-balance-bar]')).toHaveAttribute('data-homebrew-balance-status', 'ok');
    await page.locator('[data-homebrew-effect-formula="0"]').fill('2d4+2');
    await expect(page.locator('[data-homebrew-balance-bar]')).toHaveAttribute('data-homebrew-balance-status', 'warning');
    await page.locator('[data-homebrew-effect-formula="0"]').fill('2d6+2');
    await expect(page.locator('[data-homebrew-balance-bar]')).toHaveAttribute('data-homebrew-balance-status', 'outlier');
    await page.locator('[data-homebrew-effect-formula="0"]').fill('1d6+2');
    await expect(page.locator('[data-homebrew-balance-bar]')).toHaveAttribute('data-homebrew-balance-status', 'ok');

    // Verify rule chips appear in both Editor and Live Preview Card (with full symbolic check modifiers)
    await expect(page.locator('[data-homebrew-editor-pane] [data-homebrew-rule-chips]')).toContainText('EB (global)');
    await expect(page.locator('[data-homebrew-action-card] [data-homebrew-rule-chips]')).toContainText('EB (global)');

    // Verify clickable 6-step visual stepper
    await expect(page.locator('[data-homebrew-rule-stepper]')).toBeVisible();
    await page.locator('[data-homebrew-stepper-btn="effects"]').click();

    // Save & Reload
    await page.locator('[data-homebrew-save-btn]').click();
    await expect(page.locator('[data-homebrew-save-status]')).toContainText('Gespeichert', { timeout: 15_000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-entry-id]')).toHaveText(entryId);
    await expect(page.locator('[data-homebrew-entry-name-input]')).toHaveValue('Wolfsbiss');
    await expect(page.locator('[data-homebrew-origin-info]')).toContainText('Tiergeist-Ruf');

    // 5. Verify deterministic test roll (Mira lvl 6, d20=9 -> 14 vs 14) & completed roll kept after last use
    await page.locator('[data-homebrew-preview-d20]').fill('9');
    await expect(page.locator('[data-homebrew-roll-total]')).toContainText('14 vs 14');
    await page.locator('[data-homebrew-run-roll]').click();
    await expect(page.locator('[data-homebrew-preview-result]')).toBeVisible();
    await expect(page.locator('[data-homebrew-roll-total]')).toContainText('14 vs 14');
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeVisible();

    // Also capture a crisp scrolled balance-gauge + rule-stepper screenshot in Desktop Dark
    await page.locator('[data-homebrew-balance-bar]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({
      path: testInfo.outputPath('hb03-editor-dark.png'),
      fullPage: false,
    });

    // Reset simulated uses before checking Radix world profile magic lock
    await page.getByRole('button', { name: 'Nutzungen zurücksetzen' }).click();
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeHidden();

    // 6. Switch world profile via styled Radix Select
    await page.locator('[data-homebrew-preview-world]').click();
    await page.locator('[data-homebrew-preview-world-option="gegenwart_no_magic"]').click();
    await expect(page.locator('[data-homebrew-preview-blocked]')).toBeVisible();
    await expect(page.locator('[data-homebrew-preview-blocked]')).toContainText('Magiestufe 0');

    await page.locator('[data-homebrew-preview-world]').click();
    await page.locator('[data-homebrew-preview-world-option="fantasy"]').click();
    await expect(page.locator('[data-homebrew-preview-result]')).toBeVisible();

    // 7. Capture Editor Desktop Light (Warmes Papier) scrolled cleanly to top header
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
      document.querySelector('main')?.scrollTo({ top: 0 });
    });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('hb03-editor-light.png'),
      fullPage: false,
    });

    // Restore dark mode
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(300);

    // 8. Mobile 390x844 — Editor & Preview tabs, touch targets & zero overflow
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

    await page.locator('[data-homebrew-mobile-tab="edit"]').click();
    await expect(page.locator('[data-homebrew-editor-pane]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath('hb03-mobile-editor.png'),
      fullPage: false,
    });

    await page.locator('[data-homebrew-mobile-tab="test"]').click();
    await expect(page.locator('[data-homebrew-preview-pane]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath('hb03-mobile-preview.png'),
      fullPage: false,
    });

    // 9. Switch to EN locale and verify localized UI incl. target group labels
    await page.evaluate(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-save-btn]')).toContainText('Save');
    await expect(page.locator('[data-homebrew-run-roll]')).toContainText('Run test roll');
    await expect(page.locator('[data-homebrew-preview-pane]')).toContainText('Test mode');
    await expect(page.locator('[data-homebrew-target-option="hostile_or_object"]')).toContainText('Hostile / Object');
  });
});
