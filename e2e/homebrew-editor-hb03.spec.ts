/**
 * HB-03 Homebrew Editor E2E — Core catalog details, AbilityEmblem icons, zero raw dev IDs,
 * detail modal copy flow, sticky desktop sidebars, zero native <select>, balance bar,
 * rule chips, stepper, Radix selectors, Dark/Light/Mobile & EN locale.
 * Location: e2e/homebrew-editor-hb03.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

test.describe('Homebrew Editor HB-03', () => {
  test.use({ locale: 'de-DE' });

  test('v2 polish: catalog details & emblems → detail modal copy → sticky sidebars → Wolfsbiss → Light/Dark/Mobile/EN', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);

    // 1. Navigate to /library/homebrew (Browser) & verify zero native <select>
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-homebrew-browser]')).toContainText('150/150');
    await expect(page.locator('select')).toHaveCount(0);

    // Verify full ability details, AbilityEmblem & zero raw developer IDs on Core catalog cards
    const precisionCard = page.locator('[data-homebrew-catalog-card="f-precision"]');
    await expect(precisionCard).toBeVisible();
    await expect(precisionCard.locator('[data-ability-emblem]')).toBeVisible();
    await expect(precisionCard.locator('[data-homebrew-rule-chips]')).toContainText('1d6+2');
    await expect(precisionCard.locator('[data-homebrew-catalog-effect]')).toContainText('1d6+2');
    await expect(precisionCard).toContainText('Kämpfer · Rang I · Ab St. 1');
    const precisionText = await precisionCard.innerText();
    expect(precisionText).not.toContain('f-precision');

    const catalogCardsText = await page.locator('[data-homebrew-catalog-card]').allInnerTexts();
    const combinedCatalogText = catalogCardsText.join('\n');
    expect(combinedCatalogText).not.toContain('f-precision');
    expect(combinedCatalogText).not.toContain('f-bodyguard');
    expect(combinedCatalogText).not.toContain('f-manoeuvre');

    // Verify non-fallback woodcut AbilityIcon renders for pilot ability t-plan ("Planungsschritt")
    await page.locator('[data-homebrew-search]').fill('Planungsschritt');
    const tPlanCard = page.locator('[data-homebrew-catalog-card="t-plan"]');
    await expect(tPlanCard).toBeVisible();
    await expect(
      tPlanCard.locator('[data-ability-icon="t-plan"]:not([data-ability-icon-fallback])'),
    ).toBeVisible();
    await tPlanCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: testInfo.outputPath('hb03-catalog-tplan-dark.png'),
      fullPage: false,
    });
    await page.locator('[data-homebrew-search]').fill('');
    await expect(precisionCard).toBeVisible();

    // Scroll cleanly to Core Catalog grid & capture Dark (Tief-Obsidian)
    await precisionCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: testInfo.outputPath('hb03-catalog-dark.png'),
      fullPage: false,
    });

    // Capture Core Catalog Desktop Light (Warmes Papier)
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('hb03-catalog-light.png'),
      fullPage: false,
    });

    // Restore dark mode & inspect Core Catalog Detail Modal ("Gezielter Treffer")
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(200);
    await precisionCard.locator('[data-homebrew-catalog-details="f-precision"]').click();
    const detailDialog = page.locator('[data-homebrew-catalog-detail-dialog]');
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.locator('[data-ability-emblem]')).toBeVisible();
    await expect(detailDialog).toContainText('Gezielter Treffer');
    await expect(detailDialog).toContainText('1d6+2 kinetischer Schaden');
    await expect(detailDialog).toContainText('Kein Effekt');
    await expect(detailDialog).toContainText('Klingenschlag');
    await expect(detailDialog).toContainText('Präzisionsschlag');
    await expect(detailDialog).toContainText('Erstellt eine bearbeitbare Kopie');
    await expect(detailDialog.locator('[data-homebrew-detail-copy-template="f-precision"]')).toBeVisible();
    await expect(detailDialog).toHaveCSS('opacity', '1');
    await page.waitForTimeout(400);
    await page.screenshot({
      path: testInfo.outputPath('hb03-catalog-detail-modal.png'),
      fullPage: false,
      animations: 'disabled',
    });

    // Copy directly from Detail Modal and verify new pack opens with editable copy & AbilityEmblem
    await detailDialog.locator('[data-homebrew-detail-copy-template="f-precision"]').click();
    await expect(page).toHaveURL(/\/library\/homebrew\/HB-[A-Z0-9]+\/edit/);
    await expect(page.locator('[data-homebrew-editor-screen]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-entry-name-input]')).toHaveValue('Gezielter Treffer (Kopie)');
    await expect(page.locator('[data-homebrew-entry-list-pane] [data-ability-emblem]')).toBeVisible();
    await expect(page.locator('[data-homebrew-editor-pane] [data-ability-emblem]')).toBeVisible();
    await expect(page.locator('[data-homebrew-action-card] [data-ability-emblem]')).toBeVisible();

    // Navigate back to browser for Mobile screenshot & Geisterjäger E2E flow
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 15_000 });

    // Capture Browser Mobile (390x844) in dark mode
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

    // 5b. Verify desktop sidebars stay sticky when scrolled far down into Steps 4–6
    await page.evaluate(() => {
      const target = document.getElementById('hb-step-effects');
      if (!target) throw new Error('Missing #hb-step-effects element');
      target.scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await page.waitForTimeout(250);
    const stickyMetrics = await page.evaluate(() => {
      const main = document.querySelector('main[data-adaptive-main]');
      const list = document.querySelector('[data-homebrew-entry-list-pane]');
      const preview = document.querySelector('[data-homebrew-preview-pane]');
      const effects = document.getElementById('hb-step-effects');
      const listRect = list?.getBoundingClientRect();
      const previewRect = preview?.getBoundingClientRect();
      const effectsRect = effects?.getBoundingClientRect();
      return {
        scrollTop: main ? main.scrollTop : 0,
        listPos: list ? getComputedStyle(list).position : '',
        previewPos: preview ? getComputedStyle(preview).position : '',
        listY: listRect?.y ?? -999,
        listH: listRect?.height ?? 0,
        previewY: previewRect?.y ?? -999,
        previewH: previewRect?.height ?? 0,
        effectsTop: effectsRect?.top ?? -999,
        viewportH: window.innerHeight,
      };
    });
    expect(stickyMetrics.scrollTop).toBeGreaterThan(800);
    expect(stickyMetrics.effectsTop).toBeGreaterThanOrEqual(0);
    expect(stickyMetrics.effectsTop).toBeLessThan(stickyMetrics.viewportH);
    expect(stickyMetrics.listPos).toBe('sticky');
    expect(stickyMetrics.previewPos).toBe('sticky');
    expect(stickyMetrics.listY).toBeGreaterThanOrEqual(0);
    expect(stickyMetrics.listY).toBeLessThanOrEqual(64);
    expect(stickyMetrics.listH).toBeGreaterThan(200);
    expect(stickyMetrics.previewY).toBeGreaterThanOrEqual(0);
    expect(stickyMetrics.previewY).toBeLessThanOrEqual(64);
    expect(stickyMetrics.previewH).toBeGreaterThan(200);

    // Capture sticky scrolled editor in Desktop Dark (Tief-Obsidian)
    await page.screenshot({
      path: testInfo.outputPath('hb03-editor-sticky-dark.png'),
      fullPage: false,
    });

    // Capture sticky scrolled editor in Desktop Light (Warmes Papier)
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('hb03-editor-sticky-light.png'),
      fullPage: false,
    });

    // Restore dark mode & reset simulated uses before checking Radix world profile magic lock
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(200);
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

    // 7. Mobile 390x844 — Editor & Preview tabs, non-sticky stacked panes, touch targets & zero overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('[data-homebrew-mobile-tabs]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const mobileListPos = await page.locator('[data-homebrew-entry-list-pane]').evaluate(
      (el) => getComputedStyle(el).position,
    );
    expect(mobileListPos).not.toBe('sticky');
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
    const mobilePreviewPos = await page.locator('[data-homebrew-preview-pane]').evaluate(
      (el) => getComputedStyle(el).position,
    );
    expect(mobilePreviewPos).not.toBe('sticky');
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath('hb03-mobile-preview.png'),
      fullPage: false,
    });

    // 8. Switch to EN locale and verify localized UI incl. target group labels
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
