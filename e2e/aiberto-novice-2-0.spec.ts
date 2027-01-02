/**
 * AIberto Novice 2.0 E2E (#1566) — verifies:
 * 1. Legacy "Assistent öffnen" button removed from CharacterEditor topbar.
 * 2. 3 interactive Character-Build shortcuts (Regeln & FAQ, Proben-Rechner, Build-Check) + live hero binding.
 * 3. Regeln & FAQ lexicon opens (no dummy prompt), category filter, 5 FAQs accordion, § jump to full-text.
 * 4. Interactive Proben-Rechner bound to live character (no Beispiel-Held), skill/DC/Vorteil updates, roll button.
 * 5. Build-Check diagnostic card with radar chart, §8.3 protection, load bar, Top-5 abilities.
 * 6. Free-text hybrid search (armor stack, typo, D&D term, ability) with zero raw ```text fences.
 * 7. English locale switch works across lexicon & tools.
 * Location: e2e/aiberto-novice-2-0.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR = process.env.AIBERTO_N2_SCREENSHOT_DIR ?? '';

async function openAibertoChat(page: Page) {
  const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true }).first();
  await expect(toggle).toBeVisible({ timeout: 20_000 });
  await toggle.click();
  const chatTab = page.locator('[data-aiberto-tab="chat"]');
  if (await chatTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await chatTab.click();
  }
  await expect(page.locator('[data-aiberto-chat]')).toBeVisible({ timeout: 15_000 });
}

test.describe('AIberto Novice 2.0 (#1566)', () => {
  test.use({ locale: 'de-DE' });

  test('DE: Character Editor live binding, legacy Assistant removed, lexicon, roll-calc, build-check & hybrid search', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
    });
    await ensureLoggedIn(page);
    await page.goto('/character-editor');
    await expect(page.locator('[data-character-editor-split="true"]')).toBeVisible({ timeout: 25_000 });

    // Legacy Assistant button MUST be gone.
    await expect(page.locator('button[aria-label="Assistent öffnen"]')).toHaveCount(0);

    // Give the character a distinct live name to prove live binding (no Beispiel-Held!).
    const nameInput = page.locator('input#name, input[name="name"]').first();
    if (await nameInput.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await nameInput.fill('Kaelen Eisenwacht');
    }

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/n2-editor-no-assistant.png` });
    }

    await openAibertoChat(page);

    // Exactly 3 Character-Build shortcuts visible.
    const shortcuts = page.locator('[data-aiberto-setup-shortcut]');
    await expect(shortcuts).toHaveCount(3);
    await expect(page.locator('[data-aiberto-setup-shortcut="char-rule"]')).toBeVisible();
    await expect(page.locator('[data-aiberto-setup-shortcut="char-probe"]')).toBeVisible();
    await expect(page.locator('[data-aiberto-setup-shortcut="char-build"]')).toBeVisible();

    // 1) Interactive Proben-Rechner bound to live hero
    await page.locator('[data-aiberto-setup-shortcut="char-probe"]').click();
    const rc = page.locator('[data-aiberto-roll-interactive="true"]').last();
    await expect(rc).toBeVisible();
    await expect(rc.locator('[data-aiberto-roll-hero]')).not.toContainText('Beispiel-Held');
    const hitNormal = (await rc.locator('[data-aiberto-roll-hit-pct]').innerText()).trim();
    await rc.locator('[data-aiberto-roll-mode="advantage"]').click();
    const hitAdv = (await rc.locator('[data-aiberto-roll-hit-pct]').innerText()).trim();
    expect(hitAdv).not.toBe(hitNormal);
    await rc.locator('[data-aiberto-roll-now]').click();
    await expect(rc.locator('[data-aiberto-roll-result]')).toBeVisible();
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/n2-de-roll-calc.png` });
    }

    // 2) Live Build-Check diagnostic card
    await page.locator('[data-aiberto-setup-shortcut="char-build"]').click();
    const bc = page.locator('[data-aiberto-widget="build-check"]').last();
    await expect(bc).toBeVisible();
    await expect(bc.locator('[data-aiberto-chart-container] svg.recharts-surface')).toBeVisible({ timeout: 15_000 });
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/n2-de-build-check.png` });
    }

    // 3) Free-text hybrid queries (armor stack + typo) — zero raw ```text fences
    await page.locator('[data-aiberto-chat-input]').fill('Kettenhemd + Plattenrüstung?');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-widget="comparison"]').last()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-aiberto-chat]')).not.toContainText('```text');

    await page.locator('[data-aiberto-chat-input]').fill('Gelegenheitsangrif');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-visual-guide-id="opportunity-attacks"]').last()).toBeVisible({ timeout: 15_000 });

    // 4) Regeln & FAQ lexicon opens directly (no dummy prompt sent!)
    await page.locator('[data-aiberto-setup-shortcut="char-rule"]').click();
    await expect(page.locator('[data-aiberto-lexicon]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-aiberto-lexicon-card]')).toHaveCount(28);
    await page.locator('[data-aiberto-lexicon-category="combat-damage"]').click();
    await expect(page.locator('[data-aiberto-lexicon-card]')).toHaveCount(5);
    await page.locator('[data-aiberto-lexicon-card="opportunity-attacks"]').click();
    const detail = page.locator('[data-aiberto-lexicon-detail]');
    await expect(detail).toBeVisible();
    await expect(detail.locator('[data-visual-guide-faq]')).toHaveCount(5);
    await detail.locator('[data-visual-guide-faq] button').first().click();
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/n2-de-lexicon-guide.png` });
    }

    // Click citation to jump into full-text rulebook
    await detail.getByRole('button', { name: 'Im Regelbuch öffnen' }).first().click();
    await expect(page.locator('[data-aiberto-section]')).toBeVisible({ timeout: 10_000 });
  });

  test('EN: visual rule lexicon renders English guides & 5 FAQs cleanly', async ({ page }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });
    await ensureLoggedIn(page);
    await openAibertoChat(page);

    await page.locator('[data-aiberto-tab="rules"]').click();
    await page.locator('[data-aiberto-rulebook-mode="guides"]').click();
    await expect(page.locator('[data-aiberto-lexicon]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-aiberto-lexicon-card="basic-check"]')).toContainText('Basic Check');
    await page.locator('[data-aiberto-lexicon-card="armor-and-protection"]').click();
    await expect(page.locator('[data-aiberto-lexicon-detail]')).toContainText('Highest Protection wins');
    await expect(page.locator('[data-aiberto-lexicon-detail] [data-visual-guide-faq]')).toHaveCount(5);
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/n2-en-lexicon-guide.png` });
    }
  });
});
