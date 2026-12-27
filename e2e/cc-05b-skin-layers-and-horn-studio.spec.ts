import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR = process.env.CC05B_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-05b');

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

test('CC-05B: rune pad + upload, metallic lip patterns, eyeshadow auto-close eyes, 20 cyberware seams & skull-socketed horns', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await openBlankCharacterEditor(page);
  consoleErrors.length = 0;
  await waitForReadyCanvas(page);

  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(300);

  // 1. Freestyle Rune Tattoo drawing pad + thumbnail + 3D face glow
  const addRuneBtn = page.getByTestId('add-skin-layer-rune_tattoo');
  await addRuneBtn.scrollIntoViewIfNeeded();
  await addRuneBtn.click();
  await expect(page.getByTestId('skin-layer-item-rune_tattoo')).toBeVisible();
  await page.getByTestId('open-rune-pad-btn').click();
  const padCanvas = page.getByTestId('rune-pad-canvas');
  await padCanvas.scrollIntoViewIfNeeded();
  await expect(padCanvas).toBeVisible();
  const box = await padCanvas.boundingBox();
  expect(box, 'rune pad canvas bounding box').toBeTruthy();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55, { steps: 6 });
    await page.mouse.move(box.x + box.width * 0.32, box.y + box.height * 0.78, { steps: 6 });
    await page.mouse.up();
  }
  const applyBtn = page.getByTestId('rune-pad-apply');
  await applyBtn.scrollIntoViewIfNeeded();
  await applyBtn.click();
  const runeThumb = page.getByTestId('skin-layer-custom-thumb-rune_tattoo');
  await expect(runeThumb).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05b-rune-pad-and-upload.png'), fullPage: false });
  // Remove rune layer so next screenshots stay uncluttered
  await page.getByTestId('skin-layer-item-rune_tattoo').locator('[data-testid^="skin-layer-remove-"]').click();

  // 2. Lip makeup patterns, metallic slider & randomizer
  const addLipsBtn = page.getByTestId('add-skin-layer-makeup_lips');
  await addLipsBtn.scrollIntoViewIfNeeded();
  await addLipsBtn.click();
  await expect(page.getByTestId('skin-layer-item-makeup_lips')).toBeVisible();
  await page.getByTestId('lip-pattern-select').click();
  await page.getByRole('option', { name: /Ombré/i }).click();
  const lipMetSlider = page.getByTestId('lip-metallic-slider');
  await expect(lipMetSlider).toBeVisible();
  await page.getByTestId('lip-randomizer-btn').click();
  await page.waitForTimeout(500);
  await page.getByTestId('skin-layer-item-makeup_lips').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05b-lips-metallic-pattern.png'), fullPage: false });
  await page.getByTestId('skin-layer-item-makeup_lips').locator('[data-testid^="skin-layer-remove-"]').click();

  // 3. Eyeshadow auto-close eyes preview toggle
  const addEyeShadowBtn = page.getByTestId('add-skin-layer-makeup_eyeshadow');
  await addEyeShadowBtn.scrollIntoViewIfNeeded();
  await addEyeShadowBtn.click();
  const eyesToggle = page.getByTestId('eyeshadow-eyes-toggle');
  await expect(eyesToggle).toBeVisible();
  await expect(eyesToggle).toContainText(/Augen öffnen/i);
  await page.waitForTimeout(600);
  await page.getByTestId('skin-layer-item-makeup_eyeshadow').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05b-eyeshadow-eyes-closed.png'), fullPage: false });
  // Release eyes-closed preview cleanly by toggling off then removing
  await eyesToggle.click();
  await expect(eyesToggle).toContainText(/Augen schließen/i);
  await page.getByTestId('skin-layer-item-makeup_eyeshadow').locator('[data-testid^="skin-layer-remove-"]').click();

  // 4. 20 curated cyberware face-seam patterns + skull-socketed horns studio
  const addCyberBtn = page.getByTestId('add-skin-layer-cyberware_seams');
  await addCyberBtn.scrollIntoViewIfNeeded();
  await addCyberBtn.click();
  await page.getByTestId('cyberware-seam-pattern-select').click();
  const seamOptions = page.getByRole('option');
  await expect(seamOptions).toHaveCount(20);
  await page.getByRole('option', { name: /Tränen-Spuren/i }).click();

  const hornPanel = page.getByTestId('avatar-horn-studio-panel');
  await hornPanel.scrollIntoViewIfNeeded();
  await page.getByTestId('horn-equip-horns-curved').click();
  await page.waitForTimeout(1200);
  await page.getByTestId('horn-shape-select').click();
  await page.getByRole('option', { name: /Widder/i }).click();
  await page.getByTestId('horn-color-crimson').click();
  await page.waitForTimeout(700);
  await hornPanel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05b-cyberware-20-and-horns.png'), fullPage: false });

  expect(pageErrors, `pageerror(s): ${pageErrors.join('; ')}`).toEqual([]);
  expect(consoleErrors, `console.error(s): ${consoleErrors.join('; ')}`).toEqual([]);
});
