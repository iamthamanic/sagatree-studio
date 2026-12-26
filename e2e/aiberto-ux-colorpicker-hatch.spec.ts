/**
 * PR 1 E2E — Compact Aiberto tier header (<= 40px), In-DOM Popover colorpicker
 * inside Radix settings dialog, and 3-step guided Hatch Wizard with screenshots.
 * Location: e2e/aiberto-ux-colorpicker-hatch.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR = process.env.SAGATREE_AIB_SCREENSHOT_DIR || '';

test.describe('Aiberto PR 1: compact tier header, In-DOM colorpicker & 3-step hatch wizard', () => {
  test.use({ locale: 'de-DE', reducedMotion: 'reduce' });

  test('compact tier selector and In-DOM colorpicker work inside settings modal', async ({ page }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
    });
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();

    const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true });
    await expect(toggle.first()).toBeVisible({ timeout: 20_000 });
    await toggle.first().click();
    await expect(page.locator('[data-aiberto-chat]')).toBeVisible({ timeout: 15_000 });

    // Compact tier header <= 40px high + keyboard switching via Enter/Space (pinOnClick={false})
    const selector = page.locator('[data-aiberto-tier-selector]');
    await expect(selector).toBeVisible();
    const box = await selector.boundingBox();
    expect(box && box.height <= 40).toBeTruthy();

    const scholarBtn = page.locator('[data-aiberto-tier="scholar"]');
    await scholarBtn.focus();
    await page.keyboard.press('Enter');
    await expect(scholarBtn).toHaveAttribute('aria-pressed', 'true');
    const noviceBtn = page.locator('[data-aiberto-tier="novice"]');
    await noviceBtn.focus();
    await page.keyboard.press('Space');
    await expect(noviceBtn).toHaveAttribute('aria-pressed', 'true');

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-pr1-compact-tier-header.png` });
    }

    // Open Aiberto settings gear modal
    await page.locator('[data-aiberto-settings]').click();
    const modal = page.locator('[data-aiberto-settings-modal]');
    await expect(modal).toBeVisible();

    // Confirm zero native <input type="color"> inside appearance settings
    await expect(modal.locator('input[type="color"]')).toHaveCount(0);

    // Open In-DOM Popover ColorPicker for Body
    await modal.locator('[data-colorpicker-trigger="aiberto-body"]').click();
    const popover = page.locator('[data-colorpicker-popover="aiberto-body"]');
    await expect(popover).toBeVisible();
    await expect(popover.locator('[data-colorpicker-sv]')).toBeVisible();
    await expect(popover.locator('[data-colorpicker-hue]')).toBeVisible();

    // Select Gold preset (#DBA038) and verify synced HEX field
    await popover.locator('[data-colorpicker-preset="#DBA038"]').click();
    await expect(popover.locator('[data-colorpicker-hex="aiberto-body"]')).toHaveValue('#DBA038');

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-pr1-colorpicker-open.png` });
    }

    // Drag across SV square & confirm HEX stays valid 6-digit hex
    const svBox = await popover.locator('[data-colorpicker-sv]').boundingBox();
    expect(svBox).toBeTruthy();
    if (svBox) {
      await page.mouse.move(svBox.x + svBox.width * 0.8, svBox.y + svBox.height * 0.2);
      await page.mouse.down();
      await page.mouse.move(svBox.x + svBox.width * 0.5, svBox.y + svBox.height * 0.3);
      await page.mouse.up();
    }
    const hexAfterDrag = await popover.locator('[data-colorpicker-hex="aiberto-body"]').inputValue();
    expect(hexAfterDrag).toMatch(/^#[0-9A-F]{6}$/);

    // Close popover & verify name persistence
    await page.keyboard.press('Escape');
    const nameInput = modal.locator('[data-aiberto-name-input]');
    await nameInput.fill('Berto');
    await nameInput.blur();
    await expect(page.locator('[data-aiberto-companion="dock"]')).toContainText('Berto');
  });

  test('guided 3-step hatch wizard works end-to-end and persists name & tier', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
      window.localStorage.setItem(
        'sagatree-aiberto-prefs',
        JSON.stringify({
          open: false,
          widthPx: 380,
          hatched: false,
          customName: 'Aiberto',
          colorVariant: 'custom',
          customHex: '#06B6D4',
          hatHex: null,
          bandHex: null,
          starHex: null,
          eyeHex: null,
          playfulGestures: true,
          mouseFollow: true,
          reduceMotion: true,
          tier: 'novice',
        }),
      );
    });
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();

    const eggBtn = page.locator('[data-aiberto-egg="true"]').filter({ visible: true }).first();
    await expect(eggBtn).toBeVisible({ timeout: 20_000 });
    await eggBtn.click();

    const modal = page.locator('[data-aiberto-hatch-modal]');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('data-aiberto-hatch-step', 'question');
    await expect(modal.locator('[data-aiberto-hatch-question]')).toContainText('aus dem Ei geholt');
    await modal.locator('[data-aiberto-hatch-yes]').click();
    await expect(modal).toHaveAttribute('data-aiberto-hatch-step', '1');
    await expect(modal.locator('[data-aiberto-hatch-yes-reply]')).toBeVisible();

    // Step 1: set optional name & verify all 5 live color pickers exist
    await modal.locator('[data-aiberto-hatch-name]').fill('AibertoPrime');
    for (const key of ['hatch-body', 'hatch-hat', 'hatch-band', 'hatch-star', 'hatch-eye']) {
      await expect(modal.locator(`[data-colorpicker-trigger="${key}"]`)).toBeVisible();
    }
    await modal.locator('[data-colorpicker-trigger="hatch-body"]').click();
    const hatchPopover = page.locator('[data-colorpicker-popover="hatch-body"]');
    await expect(hatchPopover).toBeVisible();
    await hatchPopover.locator('[data-colorpicker-preset="#097D92"]').click();
    await page.keyboard.press('Escape');

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-pr1-hatch-step1.png` });
    }

    // Advance to Step 2 (tier comparison cards)
    await modal.locator('[data-aiberto-hatch-next]').click();
    await expect(modal).toHaveAttribute('data-aiberto-hatch-step', '2');
    await expect(modal.locator('[data-aiberto-hatch-tier="novice"]')).toBeVisible();
    await expect(modal.locator('[data-aiberto-hatch-tier="scholar"]')).toBeVisible();
    await expect(modal.locator('[data-aiberto-hatch-tier="sage"]')).toBeVisible();

    // Select Scholar & screenshot (radiogroup aria-checked)
    await modal.locator('[data-aiberto-hatch-tier="scholar"]').click();
    await expect(modal.locator('[data-aiberto-hatch-tier="scholar"]')).toHaveAttribute('aria-checked', 'true');
    await expect(modal.locator('[data-aiberto-hatch-tier="novice"]')).toHaveAttribute('aria-checked', 'false');
    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-pr1-hatch-step2.png` });
    }

    // Advance to Step 3 (quick check for Scholar; technical details start collapsed)
    await modal.locator('[data-aiberto-hatch-next]').click();
    await expect(modal).toHaveAttribute('data-aiberto-hatch-step', '3');
    await expect(modal.locator('[data-aiberto-hatch-quickcheck="scholar"]')).toBeVisible();
    const scholarDetails = modal.locator('[data-aiberto-hatch-scholar-details]');
    await expect(scholarDetails).toBeVisible();
    await expect(scholarDetails).not.toHaveJSProperty('open', true);
    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-pr1-hatch-step3.png` });
    }

    // Finish hatch and confirm persistence
    await modal.locator('[data-aiberto-hatch-finish]').click();
    await expect(modal).toBeHidden({ timeout: 10_000 });
    const stored = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('sagatree-aiberto-prefs') || '{}'),
    );
    expect(stored.hatched).toBe(true);
    expect(stored.tier).toBe('scholar');
    expect(stored.customName).toBe('AibertoPrime');
    expect(stored.customHex).toBe('#097D92');
  });
});
