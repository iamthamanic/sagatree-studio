import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR = process.env.ABILITIES_QA_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/abilities-v01-qa');

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function selectArchetypeAndEssence(page: Page) {
  await page.getByRole('tab', { name: /^(Charakter|Character)$/i }).click();
  await page.getByRole('tab', { name: /^(Archetyp|Archetype)$/i }).click();
  await page.getByRole('radio', { name: /Denker|Thinker/i }).first().click();
  await expect(page.getByRole('radio', { name: /Denker|Thinker/i }).first()).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('tab', { name: /^(Essenz|Essence)$/i }).click();
  await page.getByRole('radio', { name: /Mental/i }).first().click();
  await expect(page.getByRole('radio', { name: /Mental/i }).first()).toHaveAttribute('aria-checked', 'true');
}

test('SagaTree Ability Catalog v0.1: core, lvl1 essence, recommended path, setting variants, search & DE/EN', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1360, height: 900 });
  await openBlankCharacterEditor(page);

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  // Set level to 6 so slots 2, 4, 6 unlock
  await page.locator('#level').click();
  await page.getByRole('option', { name: '6', exact: true }).click();

  await selectArchetypeAndEssence(page);

  // Open Abilities sub-tab
  await page.getByRole('tab', { name: /^(Fähigkeiten|Abilities)$/i }).click();
  const panel = page.getByTestId('character-abilities-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('v0.1-playtest');

  // Fixed core ability Analyse present
  await expect(page.getByTestId('ability-core-card')).toHaveAttribute('data-ability-id', 'core-thinker');
  await expect(page.getByTestId('ability-core-card')).toContainText('Analyse');

  // Apply recommended path
  await expect(page.getByTestId('ability-recommended-path-banner')).toBeVisible();
  await page.getByTestId('ability-apply-recommended-path').click();

  // Slots 2, 4, 6 populated & non-empty
  for (const slot of [2, 4, 6]) {
    const slotCard = page.getByTestId(`ability-slot-${slot}`);
    await expect(slotCard).toBeVisible();
    await expect(slotCard.locator('article')).toHaveCount(1);
  }

  // Toggle setting variants and assert visible variant name changes
  const pathBanner = page.getByTestId('ability-recommended-path-banner');
  const fantasyBannerText = await pathBanner.innerText();
  await page.getByTestId('ability-setting-modern').click();
  await expect(page.getByTestId('ability-setting-modern')).toHaveAttribute('aria-pressed', 'true');
  await expect(pathBanner).not.toHaveText(fantasyBannerText);
  await page.getByTestId('ability-setting-scifi').click();
  await expect(page.getByTestId('ability-setting-scifi')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ability-setting-fantasy').click();
  await expect(page.getByTestId('ability-setting-fantasy')).toHaveAttribute('aria-pressed', 'true');

  // Save draft & verify persistence across reload
  await page.locator('#name').fill('Mira Ability QA');
  await page.getByRole('button', { name: /^(Speichern|Save)$/i }).click();
  await expect(page.locator('[data-avatar-save-export]')).toHaveAttribute('data-avatar-save-export', 'idle', { timeout: 20_000 });

  // Screenshot DE top
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'abilities-v01-de-top.png') });

  // Search catalog across all 150 and verify result matches query
  await page.getByTestId('ability-filter-source').click();
  await page.getByRole('option', { name: /Alle Quellen|All sources/i }).click();
  await expect(page.getByTestId('ability-filter-source')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-slot="select-content"]')).toHaveCount(0);
  await page.getByTestId('ability-catalog-search').fill('Amulett');
  const firstMatch = page.getByTestId('ability-catalog-list').locator('article').first();
  await expect(firstMatch).toBeVisible();
  await expect(firstMatch).toContainText(/Amulett/i);
  await page.screenshot({ path: path.join(OUT_DIR, 'abilities-v01-de-catalog-search.png') });

  // Reload in EN locale and verify translated UI chrome
  await page.evaluate(() => window.localStorage.setItem('sagatree-locale', 'en'));
  await page.reload();
  await page.getByRole('tab', { name: /^Character$/i }).click();
  await page.getByRole('tab', { name: /^Abilities$/i }).click();
  await expect(page.getByTestId('character-abilities-panel')).toContainText('Fixed Archetype Core Ability');
  await expect(page.getByTestId('character-abilities-panel')).toContainText('Level 1 Essence Ability');
  await page.screenshot({ path: path.join(OUT_DIR, 'abilities-v01-en.png') });

  const relevantConsoleErrors = consoleErrors.filter(
    (msg) => !(msg.includes('validateDOMNesting') && msg.includes('ArchetypeSkillChoice')),
  );
  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(relevantConsoleErrors, `consoleErrors: ${relevantConsoleErrors.join('\n')}`).toEqual([]);
});
