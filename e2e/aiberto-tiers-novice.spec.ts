/**
 * AIB-T1 E2E — Novice offline mode (de & en) without API key, Recharts widgets,
 * interactive roll button, upgrade-card CTA, mode badges, and 320px narrow width.
 * Location: e2e/aiberto-tiers-novice.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR = process.env.SAGATREE_AIB_SCREENSHOT_DIR || '';

async function openAibertoChat(page: Page) {
  const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true });
  await expect(toggle.first()).toBeVisible({ timeout: 20_000 });
  await toggle.first().click();
  await expect(page.locator('[data-aiberto-chat]')).toBeVisible({ timeout: 15_000 });
}

test.describe('AIB-T1 tiers, offline Novice & Recharts widgets', () => {
  test.describe('German (de-DE) offline Novice', () => {
    test.use({ locale: 'de-DE' });

    test('renders roll calculator, Recharts bar chart, roll button, and Sage upgrade card without API key', async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await seedAibertoHatched(page);
      await page.addInitScript(() => {
        window.localStorage.setItem('sagatree-locale', 'de');
      });
      await ensureLoggedIn(page);
      await expect(dashboardReadyLocator(page)).toBeVisible();
      await openAibertoChat(page);

      // 3-tier header selector defaults to Novize.
      const noviceBtn = page.locator('[data-aiberto-tier="novice"]');
      await expect(noviceBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-aiberto-tier="scholar"]')).toContainText('Gelehrter');
      await expect(page.locator('[data-aiberto-tier="sage"]')).toContainText('Weiser');

      // Ask a stealth roll question without any API key configured.
      await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
      await page.locator('[data-aiberto-chat-send]').click();

      await expect(page.locator('[data-aiberto-mode-badge="novice"]').first()).toContainText(
        'Novize · Regel-Engine',
      );
      await expect(page.locator('[data-aiberto-widget="roll-calculator"]')).toBeVisible();
      const chartSvg = page.locator('[data-aiberto-chart-container] svg.recharts-surface').first();
      await expect(chartSvg).toBeVisible({ timeout: 15_000 });
      const box = await chartSvg.boundingBox();
      expect(box && box.width > 120 && box.height > 100).toBeTruthy();

      // Click interactive "Direkt würfeln" button.
      await page.locator('[data-aiberto-roll-now]').first().click();
      await expect(page.locator('[data-aiberto-roll-result]').first()).toContainText(/Wurf:/);

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t1-de-roll-widget.png` });
      }

      // Ask for a long story → renders Sage upgrade-card.
      await page
        .locator('[data-aiberto-chat-input]')
        .fill('Schreibe mir eine lange Abenteuergeschichte');
      await page.locator('[data-aiberto-chat-send]').click();
      const upgradeCard = page.locator('[data-aiberto-widget="upgrade-card"]').last();
      await expect(upgradeCard).toBeVisible();
      await expect(upgradeCard).toHaveAttribute('data-aiberto-upgrade-target', 'sage');
      await expect(upgradeCard.locator('[data-aiberto-upgrade-cta="sage"]')).toBeVisible();

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t1-de-upgrade-card.png` });
      }
    });
  });

  test.describe('English (en-US) offline Novice', () => {
    test.use({ locale: 'en-US' });

    test('renders English labels, Novice badge, radar & bar Recharts widgets', async ({ page }) => {
      test.setTimeout(90_000);
      await seedAibertoHatched(page);
      await page.addInitScript(() => {
        window.localStorage.setItem('sagatree-locale', 'en');
      });
      await ensureLoggedIn(page);
      await expect(dashboardReadyLocator(page)).toBeVisible();
      await openAibertoChat(page);

      await expect(page.locator('[data-aiberto-tier="novice"]')).toContainText('Novice');
      await expect(page.locator('[data-aiberto-tier="scholar"]')).toContainText('Scholar');
      await expect(page.locator('[data-aiberto-tier="sage"]')).toContainText('Sage');

      await page.locator('[data-aiberto-chat-input]').fill('How do I roll stealth?');
      await page.locator('[data-aiberto-chat-send]').click();

      await expect(page.locator('[data-aiberto-mode-badge="novice"]').first()).toContainText(
        'Novice · Rules Engine',
      );
      await expect(page.locator('[data-aiberto-widget="roll-calculator"]')).toBeVisible();
      await expect(
        page.locator('[data-aiberto-chart-container] svg.recharts-surface').first(),
      ).toBeVisible({ timeout: 15_000 });

      // Character attribute radar chart.
      await page.locator('[data-aiberto-chat-input]').fill('Show my character attributes');
      await page.locator('[data-aiberto-chat-send]').click();
      await expect(page.locator('[data-aiberto-chart-type="radar"]').last()).toBeVisible();
      await expect(
        page.locator('[data-aiberto-chart-type="radar"] svg.recharts-surface').last(),
      ).toBeVisible({ timeout: 15_000 });

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t1-en-radar-widget.png` });
      }
    });
  });

  test.describe('narrow 320px phone sheet', () => {
    test.use({ locale: 'de-DE' });

    test('tier selector and roll widget fit cleanly without horizontal overflow', async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 320, height: 720 });
      await seedAibertoHatched(page);
      await page.addInitScript(() => {
        window.localStorage.setItem('sagatree-locale', 'de');
      });
      await ensureLoggedIn(page);
      await openAibertoChat(page);

      await expect(page.locator('[data-aiberto-tier-selector]')).toBeVisible();
      await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
      await page.locator('[data-aiberto-chat-send]').click();
      await expect(page.locator('[data-aiberto-widget="roll-calculator"]')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t1-320px.png` });
      }
    });
  });
});
