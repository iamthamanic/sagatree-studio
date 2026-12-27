import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR = process.env.CC05C_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-05c');

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
}

async function clickTraitCard(page: Page, group: string, id: string) {
  const card = page.locator(`[data-trait-group="${group}"] [data-trait-id="${id}"]`).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-trait-group="${group}"]`).getByText(/Lade …/i)).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.waitForTimeout(450);
}

test('CC-05C: hybrid hair/beards + 3D eyebrows + guardian plate armor + studio thumbnails + starter gear stats', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const thumb404s: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('response', (res) => {
    if (res.url().includes('/assets/avatars/thumbs/') && res.status() >= 400) {
      thumb404s.push(`${res.status()} ${res.url()}`);
    }
  });

  await openBlankCharacterEditor(page);
  consoleErrors.length = 0;
  await waitForReadyCanvas(page);

  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(300);

  // Confirm status banner mentions Augenbrauen
  await expect(page.getByTestId('avatar-traits-3d-status')).toContainText(/Augenbrauen/i);

  // Confirm real studio WebP thumbnails render on cards (naturalWidth > 0)
  const hairShortThumb = page.locator('[data-trait-group="hair"] [data-trait-id="short"] img').first();
  await hairShortThumb.scrollIntoViewIfNeeded();
  await expect(hairShortThumb).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  const thumbLoaded = await hairShortThumb.evaluate((el) => {
    const img = el as HTMLImageElement;
    return img.complete && img.naturalWidth > 0;
  });
  expect(thumbLoaded, 'hair/short.webp thumbnail must load').toBe(true);

  // 1. Hair + 3D Eyebrows close-up
  await clickTraitCard(page, 'hair', 'short');
  await clickTraitCard(page, 'eyebrows', 'eyebrow-natural');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05c-3d-hair-and-eyebrows.png'), fullPage: false });

  // 2. Dwarf/Orc braided hair + beard, zero clipping
  await page.getByRole('tab', { name: /^Spezies$/i }).click();
  await page.waitForTimeout(250);
  const dwarfBtn = page.getByRole('button', { name: /Zwerg/i }).first();
  await expect(dwarfBtn).toBeVisible({ timeout: 10_000 });
  await dwarfBtn.click();
  await page.waitForTimeout(500);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(250);
  await clickTraitCard(page, 'hair', 'dwarf-braids');
  await clickTraitCard(page, 'beard', 'beard-braided');
  await page.waitForTimeout(600);
  await page.locator('[data-avatar-surface="sheet"]').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05c-3d-beard-and-species.png'), fullPage: false });

  // 3. Guardian plate armor + D&D Beyond starter gear stat chips
  const summary = page.getByTestId('starter-gear-stat-summary');
  await summary.scrollIntoViewIfNeeded();
  await expect(summary).toBeVisible();
  await clickTraitCard(page, 'clothing', 'armor');
  await expect(summary).toContainText('Plattenrüstung');
  await expect(summary).toContainText('RK 16');
  await expect(page.locator('[data-gear-stat-chips="armor"]')).toContainText('RK 16');
  await page.locator('[data-avatar-surface="sheet"]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05c-sculpted-armor-outfit.png'), fullPage: false });

  // 4. Cyberpunk street-synth + neon-spikes + eyebrow-scarred
  await clickTraitCard(page, 'beard', 'none');
  await clickTraitCard(page, 'hair', 'neon-spikes');
  await clickTraitCard(page, 'eyebrows', 'eyebrow-scarred');
  await clickTraitCard(page, 'clothing', 'street-synth');
  const neonBtn = page.locator('[data-lighting-mode="cyberpunk_neon"]').first();
  await expect(neonBtn).toBeVisible({ timeout: 10_000 });
  await neonBtn.click();
  await page.locator('[data-avatar-surface="sheet"]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05c-cyberpunk-street-synth.png'), fullPage: false });

  expect(thumb404s, `thumbnail 404(s): ${thumb404s.join('; ')}`).toEqual([]);
  expect(pageErrors, `pageerror(s): ${pageErrors.join('; ')}`).toEqual([]);
  expect(consoleErrors, `console.error(s): ${consoleErrors.join('; ')}`).toEqual([]);
});
