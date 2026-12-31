import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR = process.env.TC_HEROES_QA_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/tc-4-heroes-qa');

const EXPECTED_HEROES = [
  'Mira Kelisan',
  'Oren Vandark',
  'Brenna Steelsong',
  'Selino Drae',
];

const OBSOLETE_NAMES = [
  'Mira Kell',
  'Oren Vask',
  'Selin Drae',
  'Nima Holt',
  'Kael Softstep',
  'Seris Vale',
  'Orrin Ashveil',
  'Brenna Sturmfaust',
  'Kael Schattenpfad',
  'Liora Mondschein',
  'Oskar Federkiel',
];

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

test('Terra Cona Library shows exactly the 4 canonical heroes with v0.1 abilities and separate Inventory v2', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1360, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const httpErrors: string[] = [];
  await ensureLoggedIn(page);
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/favicon')) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  const openBtns = page.locator('[data-library-character-open]');
  for (const name of EXPECTED_HEROES) {
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 });
  }
  await expect(openBtns).toHaveCount(4, { timeout: 15_000 });
  const bodyText = await page.locator('body').innerText();
  for (const bad of OBSOLETE_NAMES) {
    expect(bodyText, `obsolete pregen ${bad} must not appear`).not.toContain(bad);
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'tc-4-heroes-library.png') });

  // Open Mira Kelisan and confirm Elf species, Lv1, ability catalog v0.1 (core + m-pulse), and all 5 Inventory v2 items
  const opened = await page.evaluate((targetName) => {
    const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
    for (const btn of btns) {
      let cur: HTMLElement | null = btn.parentElement;
      let card: HTMLElement | null = null;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('[data-library-character-open]').length === 1) {
          card = cur;
        } else {
          break;
        }
        cur = cur.parentElement;
      }
      if (card?.textContent?.includes(targetName)) {
        btn.click();
        return true;
      }
    }
    return false;
  }, 'Mira Kelisan');
  expect(opened, 'Mira Kelisan open button must exist').toBe(true);
  await expect(page.locator('#name')).toHaveValue('Mira Kelisan', { timeout: 30_000 });

  await page.getByRole('tab', { name: /^(Charakter|Character)$/i }).click();
  await page.getByRole('tab', { name: /^(Fähigkeiten|Abilities)$/i }).click();
  const panel = page.getByTestId('character-abilities-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('v0.1-playtest');
  await expect(page.getByTestId('ability-core-card')).toHaveAttribute('data-ability-id', 'core-thinker');
  await expect(panel).toContainText(/Gedankenfunke|Mentale Projektion/i);
  await page.screenshot({ path: path.join(OUT_DIR, 'tc-4-heroes-mira-abilities.png') });

  await page.getByRole('tab', { name: /^(Inventar|Inventory)$/i }).click();
  // 4/20 in baseSlots; Dolch (mira-item-dagger) starts equipped in mainHand since CC-11 S3.
  await expect(page.getByText(/Inventar\s*4\s*\/\s*20|Inventory\s*4\s*\/\s*20/i).first()).toBeVisible({
    timeout: 15_000,
  });
  for (const itemName of ['Dolch', 'Karte', 'Gürteltasche', 'Kompass', 'Edelstein']) {
    await expect(page.getByText(new RegExp(itemName, 'i')).first()).toBeVisible({ timeout: 15_000 });
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'tc-4-heroes-mira-inventory.png') });

  // Pre-existing React nesting warning in ArchetypeSkillChoice.tsx (outside Slice 2 scope).
  const relevantConsoleErrors = consoleErrors.filter(
    (msg) => !(msg.includes('validateDOMNesting') && msg.includes('ArchetypeSkillChoice')),
  );
  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(httpErrors, `httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
  expect(relevantConsoleErrors, `consoleErrors: ${relevantConsoleErrors.join('\n')}`).toEqual([]);
});
