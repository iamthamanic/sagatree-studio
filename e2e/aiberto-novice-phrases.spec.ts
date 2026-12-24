/**
 * PR 2 E2E — Lively offline Novice companion (DE & EN greetings, smalltalk, GM tips,
 * unknown query with follow-up chips, anti-repetition across consecutive turns).
 * Location: e2e/aiberto-novice-phrases.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

async function openAibertoChat(page: Page) {
  const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true });
  await expect(toggle.first()).toBeVisible({ timeout: 20_000 });
  await toggle.first().click();
  await expect(page.locator('[data-aiberto-chat]')).toBeVisible({ timeout: 15_000 });
}

async function dismissToastIfPresent(page: Page) {
  const closeBtn = page.locator('[data-sonner-toast] button[aria-label]').first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click().catch(() => {});
  }
}

async function ask(page: Page, prompt: string) {
  await dismissToastIfPresent(page);
  await page.locator('[data-aiberto-chat-input]').fill(prompt);
  await page.locator('[data-aiberto-chat-input]').press('Enter');
}

test.describe('Aiberto PR 2: lively offline Novice phrase engine (DE & EN)', () => {
  test.describe('German (de-DE)', () => {
    test.use({ locale: 'de-DE' });

    test('responds warmly to greetings, gives unique GM tips, and recovers gracefully on unknown queries', async ({ page }) => {
      test.setTimeout(90_000);
      await seedAibertoHatched(page);
      await page.addInitScript(() => {
        window.localStorage.setItem('sagatree-locale', 'de');
      });
      await ensureLoggedIn(page);
      await expect(dashboardReadyLocator(page)).toBeVisible();
      await openAibertoChat(page);

      // 1) Greeting
      await ask(page, 'Hallo!');
      await expect(page.locator('[data-aiberto-mode-badge="novice"]').last()).toBeVisible();
      const firstReply = await page.locator('[data-aiberto-chat-role="assistant"]').last().innerText();
      expect(firstReply.length).toBeGreaterThan(20);

      // 2) Two consecutive GM tips must differ (12-turn anti-repeat)
      await ask(page, 'Gib mir einen SL-Tipp');
      await expect(page.locator('[data-aiberto-chat-role="assistant"]')).toHaveCount(2);
      const tip1 = await page.locator('[data-aiberto-chat-role="assistant"]').last().innerText();

      await ask(page, 'Gib mir einen SL-Tipp');
      await expect(page.locator('[data-aiberto-chat-role="assistant"]')).toHaveCount(3);
      const tip2 = await page.locator('[data-aiberto-chat-role="assistant"]').last().innerText();
      expect(tip2).not.toBe(tip1);

      // 3) Unknown query renders lively reply + follow-up quick-action chips
      await ask(page, 'xyzzyfoobarblarg999');
      await expect(page.locator('[data-aiberto-chat-role="assistant"]')).toHaveCount(4);
      await expect(page.locator('[data-aiberto-widget="quick-actions"]').last()).toBeVisible();
    });
  });

  test.describe('English (en-US)', () => {
    test.use({ locale: 'en-US' });

    test('responds in English offline to greeting and unknown query', async ({ page }) => {
      test.setTimeout(90_000);
      await seedAibertoHatched(page);
      await page.addInitScript(() => {
        window.localStorage.setItem('sagatree-locale', 'en');
      });
      await ensureLoggedIn(page);
      await expect(dashboardReadyLocator(page)).toBeVisible();
      await openAibertoChat(page);

      await ask(page, 'Hello!');
      await expect(page.locator('[data-aiberto-mode-badge="novice"]').last()).toContainText('Novice');
      const reply = await page.locator('[data-aiberto-chat-role="assistant"]').last().innerText();
      expect(reply.length).toBeGreaterThan(20);

      await ask(page, 'xyzzyfoobarblarg999');
      await expect(page.locator('[data-aiberto-widget="quick-actions"]').last()).toBeVisible();
    });
  });
});
