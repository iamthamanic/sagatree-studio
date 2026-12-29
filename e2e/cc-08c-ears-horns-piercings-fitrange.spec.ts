import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR = process.env.CC08C_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-08c-qa');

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

async function dragCanvasYaw(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.45;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + deltaX, cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(350);
}

test('CC-08C: decoupled horns, inline ear sliders, vertex-anchored multi-slot piercings, fit-range disarm & DE/EN', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1360, height: 900 });

  await openBlankCharacterEditor(page);

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await waitForReadyCanvas(page);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(300);

  // 1. Ears section: horns/antennae filtered out; elf-long preset + inline ear morph sliders present
  const earsGroup = page.locator('[data-trait-group="ears"]').first();
  await earsGroup.scrollIntoViewIfNeeded();
  await expect(earsGroup.getByRole('button', { name: /Gebogene Hörner/i })).toHaveCount(0);
  await expect(earsGroup.getByRole('button', { name: /Kleine Hörner/i })).toHaveCount(0);
  await expect(earsGroup.getByRole('button', { name: /Antennen/i })).toHaveCount(0);
  await earsGroup.getByRole('button', { name: /Elfenohren/i }).click();
  await page.waitForTimeout(300);

  const earsSubpanel = page.getByTestId('avatar-ears-morph-subpanel');
  await expect(earsSubpanel).toBeVisible();
  await expect(earsSubpanel.locator('[role="slider"]')).toHaveCount(5);
  await page.getByTestId('ears-panel-unit-pct').click();
  await expect(page.getByTestId('ears-panel-unit-pct')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ears-panel-unit-cm').click();
  await expect(page.getByTestId('ears-panel-unit-cm')).toHaveAttribute('aria-pressed', 'true');
  const earSizeInput = page.getByTestId('ears-panel-input-earSize');
  await expect(earSizeInput).toBeVisible();
  await earSizeInput.fill('6.2');
  await earSizeInput.press('Enter');

  // Accessory section: legacy static earring card hidden
  const accessoryGroup = page.locator('[data-trait-group="accessory"]').first();
  await expect(accessoryGroup.getByRole('button', { name: /^Ohrring$/i })).toHaveCount(0);

  // 2. Horns & Head Traits: decoupled from ears; equip horns-ram + adjust tilt while keeping elf-long!
  const hornPanel = page.getByTestId('avatar-horn-studio-panel');
  await hornPanel.scrollIntoViewIfNeeded();
  await expect(hornPanel).toContainText(/Hörner & Kopf-Traits/i);
  await expect(page.getByTestId('horn-equip-horns-ram')).toBeVisible();
  await expect(page.getByTestId('horn-equip-antennae')).toBeVisible();
  await expect(page.getByTestId('horn-style-reset')).toBeDisabled();
  await page.getByTestId('horn-equip-horns-ram').click();
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('horn-shape-select')).toBeDisabled();
  await expect(page.getByTestId('horn-style-reset')).toBeEnabled();
  await page.getByTestId('horn-color-gold-bronze').click();
  await expect(page.getByTestId('horn-tilt-slider')).toBeVisible();
  await page.getByTestId('horn-tilt-slider').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  // Elf ears remain pressed/active simultaneously with horns!
  await expect(earsGroup.getByRole('button', { name: /Elfenohren/i })).toHaveAttribute('aria-pressed', 'true');

  // 3. Piercing Studio: stack 5 simultaneous ear & face piercings
  const piercingPanel = page.getByTestId('avatar-piercing-studio-panel');
  await piercingPanel.scrollIntoViewIfNeeded();
  await page.getByTestId('piercing-add-ear_lobe').click();
  await page.getByTestId('piercing-add-ear_helix').click();
  await page.getByTestId('piercing-add-nose_septum').click();
  await page.getByTestId('piercing-add-eyebrow').click();
  await page.getByTestId('piercing-add-lip_snakebites').click();
  await expect(piercingPanel.locator('[data-testid^="piercing-item-"]')).toHaveCount(5);

  // Duplicate-slot stacking & removal
  await page.getByTestId('piercing-add-ear_lobe').click();
  await expect(piercingPanel.locator('[data-testid^="piercing-item-"]')).toHaveCount(6);
  await piercingPanel.locator('[data-testid^="piercing-remove-ear_lobe-"]').last().click();
  await expect(piercingPanel.locator('[data-testid^="piercing-item-"]')).toHaveCount(5);

  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-elf-horns-piercings-front.png') });

  await dragCanvasYaw(page, 85);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-elf-horns-piercings-34.png') });

  await dragCanvasYaw(page, 60);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-elf-horns-piercings-ear-closeup.png') });

  await piercingPanel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-ears-horns-piercing-ui-de.png') });

  // 4. Max body sliders → 0 red Fit-Range notices
  const morphEditor = page.getByTestId('avatar-morph-editor');
  await morphEditor.scrollIntoViewIfNeeded();
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(300);
  for (const label of ['Brust', 'Taille', 'Hüfte', 'Schulter']) {
    const regionBtn = morphEditor.locator('button').filter({ hasText: new RegExp(label, 'i') }).first();
    if ((await regionBtn.count()) > 0 && (await regionBtn.getAttribute('aria-expanded')) === 'false') {
      await regionBtn.click();
    }
  }
  const sliders = morphEditor.locator('[role="slider"]');
  const count = await sliders.count();
  for (let i = 0; i < Math.min(count, 6); i += 1) {
    await sliders.nth(i).focus();
    await page.keyboard.press('End');
  }
  await page.waitForTimeout(400);
  await expect(page.getByTestId('avatar-fit-range-notice')).toHaveCount(0);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-max-sliders-no-fitrange-banner.png') });

  // Verify horn reset preserves ram shape & unequip disables reset
  await page.getByTestId('avatar-horn-studio-panel').scrollIntoViewIfNeeded();
  await page.getByTestId('horn-style-reset').click();
  await expect(page.getByTestId('horn-equip-horns-ram')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('horn-shape-select')).toBeDisabled();
  await page.getByTestId('horn-equip-none').click();
  await expect(page.getByTestId('horn-style-reset')).toBeDisabled();

  // 5. Switch to EN locale and verify DE-free UI strings
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-locale', 'en');
  });
  await page.reload();
  await waitForReadyCanvas(page);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(300);
  await page.getByTestId('avatar-horn-studio-panel').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('avatar-horn-studio-panel')).toContainText(/Horns & Head Traits/i);
  await expect(page.getByTestId('avatar-piercing-studio-panel')).toContainText(/Earring & Piercing Studio/i);
  await page.getByTestId('avatar-ears-morph-subpanel').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('avatar-ears-morph-subpanel')).toContainText(/Ear Fine-Tuning/i);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc08c-ui-en.png') });

  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
});
