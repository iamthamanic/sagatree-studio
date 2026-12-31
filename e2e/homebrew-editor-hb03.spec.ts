/**
 * HB-03 Homebrew Editor & Skilltree E2E — Diablo-inspired 5-rank dual skill tree (§11.2 / §11.4),
 * zero yellow-on-yellow hover washout, Detail Modal "Beschreibung & Aussehen" & "Regeln & Mechanik" tabs,
 * Geisterjäger deduplication, Kartenliste toggle, sticky desktop sidebars, zero native <select>,
 * editor visual description persistence, Light/Dark/Mobile & EN locale.
 * Location: e2e/homebrew-editor-hb03.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

test.describe('Homebrew Editor HB-03', () => {
  test.use({ locale: 'de-DE' });

  test('v3 upgrade: Skilltree §11.4 → hover contrast → Durchbruch tabs → dedup → Kartenliste → sticky editor → Light/Dark/Mobile/EN', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);

    // 1. Navigate to /library/homebrew — Core catalog defaults to Skilltree view
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-homebrew-browser]')).toContainText('150/150');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.locator('[data-homebrew-catalog-view="skilltree"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ability-skilltree]')).toBeVisible();

    // Verify default §11.4 profile header (Paktchampion · Kämpfer × Gebunden) + switching combos
    const banner = page.locator('[data-skilltree-profile-banner]');
    await expect(banner).toContainText('Paktchampion · Kämpfer × Gebunden');
    await page.locator('[data-skilltree-ess-btn="mental"]').click();
    await expect(banner).toContainText('Psionischer Duellant · Kämpfer × Mental');
    await page.locator('[data-skilltree-arch-btn="diplomat"]').click();
    await page.locator('[data-skilltree-ess-btn="bound"]').click();
    await expect(banner).toContainText('Gesandter · Diplomat × Gebunden');
    await page.locator('[data-skilltree-arch-btn="rebel"]').click();
    await page.locator('[data-skilltree-ess-btn="mental"]').click();
    await expect(banner).toContainText('Illusionist / Infiltrator · Rebell × Mental');
    await page.locator('[data-skilltree-arch-btn="fighter"]').click();
    await page.locator('[data-skilltree-ess-btn="bound"]').click();
    await expect(banner).toContainText('Paktchampion · Kämpfer × Gebunden');

    // Verify 5 rank tiers rendered with SVG connectors and Keystone crown on Durchbruch (f-break)
    for (const rank of [1, 2, 3, 4, 5]) {
      await expect(page.locator(`[data-skilltree-column="archetype"] [data-skilltree-rank="${rank}"]`)).toBeVisible();
    }
    const breakNode = page.locator('[data-skilltree-node="f-break"]');
    await expect(breakNode).toBeVisible();
    await expect(breakNode).toHaveAttribute('data-skilltree-keystone', 'true');
    await expect(breakNode.locator('[data-ability-icon="f-break"]:not([data-ability-icon-fallback])')).toBeVisible();

    // Capture Skilltree Desktop Dark (Tief-Obsidian)
    await page.locator('[data-ability-skilltree]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: testInfo.outputPath('hb03-skilltree-dark.png'),
      fullPage: false,
      animations: 'disabled',
    });

    // Hover Durchbruch (f-break) — verify quick-preview popover & NO solid yellow washout behind icon!
    await breakNode.scrollIntoViewIfNeeded();
    await breakNode.hover();
    const breakPopover = page.locator('[data-skilltree-popover="f-break"]');
    await expect(breakPopover).toBeVisible();
    await expect(breakPopover).toContainText('Durchbruch');
    await page.waitForTimeout(200);
    const hoverColors = await breakNode.evaluate((el) => {
      const emblem = el.querySelector('[data-ability-emblem]');
      const innerBase = emblem?.firstElementChild as HTMLElement | null;
      const svg = el.querySelector('[data-ability-icon]') as SVGElement | null;
      return {
        nodeBg: getComputedStyle(el).backgroundColor,
        innerBaseBg: innerBase ? getComputedStyle(innerBase).backgroundColor : '',
        svgColor: svg ? getComputedStyle(svg).color : '',
      };
    });
    // Opaque inner base must NOT be solid accent gold (#DBA038 = rgb(219, 160, 56))
    expect(hoverColors.innerBaseBg).not.toBe('rgb(219, 160, 56)');
    expect(hoverColors.innerBaseBg).not.toBe(hoverColors.svgColor);
    await page.screenshot({
      path: testInfo.outputPath('hb03-skilltree-hover-dark.png'),
      fullPage: false,
      animations: 'disabled',
    });

    // Capture Skilltree Desktop Light (Warmes Papier)
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(300);
    await breakNode.hover();
    await page.waitForTimeout(150);
    const lightHoverColors = await breakNode.evaluate((el) => {
      const emblem = el.querySelector('[data-ability-emblem]');
      const innerBase = emblem?.firstElementChild as HTMLElement | null;
      const svg = el.querySelector('[data-ability-icon]') as SVGElement | null;
      return {
        innerBaseBg: innerBase ? getComputedStyle(innerBase).backgroundColor : '',
        svgColor: svg ? getComputedStyle(svg).color : '',
      };
    });
    expect(lightHoverColors.innerBaseBg).not.toBe('rgb(196, 136, 40)');
    expect(lightHoverColors.innerBaseBg).not.toBe(lightHoverColors.svgColor);
    await page.screenshot({
      path: testInfo.outputPath('hb03-skilltree-light.png'),
      fullPage: false,
      animations: 'disabled',
    });

    // Click Durchbruch -> Detail Modal opens on "Beschreibung & Aussehen" tab
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(150);
    await breakNode.click();
    const detailDialog = page.locator('[data-homebrew-catalog-detail-dialog]');
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.locator('[data-homebrew-detail-tab="appearance"]')).toHaveAttribute('data-state', 'active');
    await expect(detailDialog.locator('[data-homebrew-detail-panel="appearance"]')).toContainText('Schild oder Deckung');
    await expect(detailDialog.locator('[data-homebrew-detail-panel="appearance"]')).toContainText('Schildbrecher');
    await expect(detailDialog.locator('[data-homebrew-detail-panel="appearance"]')).toContainText('Panzerbrecher');
    await expect(detailDialog).toHaveCSS('opacity', '1');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: testInfo.outputPath('hb03-detail-appearance-dark.png'),
      fullPage: false,
      animations: 'disabled',
    });

    // Switch to "Regeln & Mechanik" tab
    await detailDialog.locator('[data-homebrew-detail-tab="rules"]').click();
    await expect(detailDialog.locator('[data-homebrew-detail-panel="rules"]')).toContainText('3d6+3 kinetischer Schaden');
    await expect(detailDialog.locator('[data-homebrew-detail-panel="rules"]')).toContainText('Kein Effekt');
    await expect(detailDialog.locator('[data-homebrew-detail-copy-template="f-break"]')).toBeVisible();
    await page.waitForTimeout(200);
    await page.screenshot({
      path: testInfo.outputPath('hb03-detail-rules-dark.png'),
      fullPage: false,
      animations: 'disabled',
    });
    await page.keyboard.press('Escape');
    await expect(detailDialog).toBeHidden();

    // Mobile 390x844 Skilltree with Archetyp / Essenz switcher & zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-skilltree-mobile-tab="archetype"]').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-skilltree-mobile-tab="archetype"]')).toBeVisible();
    await expect(page.locator('[data-skilltree-mobile-tab="essence"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath('hb03-skilltree-mobile.png'),
      fullPage: false,
      animations: 'disabled',
    });
    await page.locator('[data-skilltree-mobile-tab="essence"]').click();
    await expect(page.locator('[data-skilltree-column="essence"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Switch to Kartenliste and verify full cards + zero raw dev IDs
    await page.locator('[data-homebrew-catalog-view="cards"]').click();
    const precisionCard = page.locator('[data-homebrew-catalog-card="f-precision"]');
    await expect(precisionCard).toBeVisible();
    await expect(precisionCard.locator('[data-homebrew-rule-chips]')).toContainText('1d6+2');
    expect(await precisionCard.innerText()).not.toContain('f-precision');

    // Geisterjäger deduplication check: click starter -> creates once -> back -> button reads "Geisterjäger öffnen" -> opens same pack
    await page.locator('[data-homebrew-create-geisterjaeger]').click();
    await expect(page).toHaveURL(/\/library\/homebrew\/HB-[A-Z0-9]+\/edit/);
    const gjUrl = page.url();
    await page.goto('/library/homebrew', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-browser]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-homebrew-create-geisterjaeger]')).toContainText('Geisterjäger öffnen');
    await page.locator('[data-homebrew-create-geisterjaeger]').click();
    await expect(page).toHaveURL(gjUrl);

    // Editor "Beschreibung & Aussehen" field saves and persists across reload
    const visualInput = page.locator('[data-homebrew-entry-visual-input]');
    await expect(visualInput).toBeVisible();
    await visualInput.fill('Silberner Frostwolf springt lautlos aus dem Schatten.');
    await expect(page.locator('[data-homebrew-preview-visual]')).toContainText('Silberner Frostwolf');
    await page.locator('[data-homebrew-save-btn]').click();
    await expect(page.locator('[data-homebrew-save-status]')).toContainText('Gespeichert', { timeout: 15_000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-entry-visual-input]')).toHaveValue('Silberner Frostwolf springt lautlos aus dem Schatten.');

    // Verify deterministic test roll (Mira lvl 6, d20=9 -> 14 vs 14) & sticky desktop sidebars
    await page.locator('[data-homebrew-preview-d20]').fill('9');
    await expect(page.locator('[data-homebrew-roll-total]')).toContainText('14 vs 14');
    await page.evaluate(() => {
      const target = document.getElementById('hb-step-effects');
      if (target) target.scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await page.waitForTimeout(200);
    const stickyMetrics = await page.evaluate(() => {
      const list = document.querySelector('[data-homebrew-entry-list-pane]');
      const preview = document.querySelector('[data-homebrew-preview-pane]');
      return {
        listPos: list ? getComputedStyle(list).position : '',
        previewPos: preview ? getComputedStyle(preview).position : '',
      };
    });
    expect(stickyMetrics.listPos).toBe('sticky');
    expect(stickyMetrics.previewPos).toBe('sticky');

    // Touch targets & EN locale check
    await page.setViewportSize({ width: 390, height: 844 });
    await expectMinTouchTargets(
      [
        page.locator('[data-homebrew-mobile-tab="content"]'),
        page.locator('[data-homebrew-mobile-tab="edit"]'),
        page.locator('[data-homebrew-mobile-tab="test"]'),
        page.locator('[data-homebrew-save-btn]'),
      ],
      44,
    );
    await expectNoHorizontalOverflow(page);

    await page.evaluate(() => window.localStorage.setItem('sagatree-locale', 'en'));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-homebrew-save-btn]')).toContainText('Save');
    await expect(page.locator('[data-homebrew-editor-pane]')).toContainText('Description & Appearance');
  });
});
