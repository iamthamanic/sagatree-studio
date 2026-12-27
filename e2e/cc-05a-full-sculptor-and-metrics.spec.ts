import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const OUT_DIR = process.env.CC05A_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-05a');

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

test('CC-05A: 66 anatomical morphs, Age 0–1000, Height D&D bands up to 5m, cm/%, thumbs & tooltips', async ({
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
  // Pre-existing DialogOverlay forwardRef warning from creation modal before editor opens.
  consoleErrors.length = 0;
  await waitForReadyCanvas(page);

  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.waitForTimeout(250);

  // 1. Age 0–1000 years + life-stage badge
  const ageInput = page.getByTestId('avatar-age-years-input');
  await ageInput.fill('420');
  await ageInput.press('Enter');
  await expect(page.getByTestId('avatar-age-stage-badge')).toHaveText(/Uralt/i);

  // 2. Height meters 0.45–5.00 + m/cm toggle + D&D size bands + German comma + clamp sync
  const heightInput = page.getByTestId('avatar-height-input');
  await heightInput.fill('4,50');
  await heightInput.press('Enter');
  await expect(heightInput).toHaveValue('4.50');
  await expect(page.getByTestId('avatar-dnd-size-badge')).toContainText(/Riesig/i);
  await heightInput.fill('99');
  await heightInput.press('Enter');
  await expect(heightInput).toHaveValue('5.00');
  await heightInput.fill('999');
  await heightInput.press('Enter');
  await expect(heightInput).toHaveValue('5.00');
  await page.getByTestId('height-unit-cm').click();
  await expect(heightInput).toHaveValue('500');
  await heightInput.fill('70');
  await heightInput.press('Enter');
  await expect(page.getByTestId('avatar-dnd-size-badge')).toContainText(/Winzig/i);
  await page.getByTestId('height-unit-m').click();
  await heightInput.fill('1,78');
  await heightInput.press('Enter');
  await expect(page.getByTestId('avatar-dnd-size-badge')).toContainText(/Mittel/i);
  await page.waitForTimeout(300);

  await page.screenshot({ path: path.join(OUT_DIR, 'cc05a-age-height-dnd.png'), fullPage: false });

  // 3. Body regions (chest/back/stomach, hips/glutes, arms/hands, legs/feet) + cm/% toggle + direct numeric input
  await page.getByTestId('body-region-toggle-chest_back_stomach').click();
  await expect(page.getByTestId('morph-input-stomach')).toBeVisible();
  await expect(page.getByTestId('morph-input-backWidth')).toBeVisible();
  await expect(page.getByTestId('morph-input-bustSize')).toBeVisible();
  await page.getByTestId('body-unit-pct').click();
  const stomachInput = page.getByTestId('morph-input-stomach');
  await stomachInput.fill('65');
  await stomachInput.press('Enter');
  await expect(stomachInput).toHaveValue('65');
  await page.getByTestId('body-region-toggle-hips_glutes').click();
  await expect(page.getByTestId('morph-input-buttocks')).toBeVisible();
  await page.getByTestId('body-region-toggle-arms_hands').click();
  await expect(page.getByTestId('morph-input-upperArmSize')).toBeVisible();
  await expect(page.getByTestId('morph-input-forearmSize')).toBeVisible();
  await expect(page.getByTestId('morph-input-handSize')).toBeVisible();
  await page.getByTestId('body-region-toggle-legs_feet').click();
  await expect(page.getByTestId('morph-input-thighSize')).toBeVisible();
  await expect(page.getByTestId('morph-input-calfSize')).toBeVisible();
  await expect(page.getByTestId('morph-input-footSize')).toBeVisible();

  await page.getByTestId('body-region-chest_back_stomach').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05a-body-regions.png'), fullPage: false });

  // 4. Face Triangle thumbnails (exactly 1 per trigger, no duplicate img!) + accessible tooltips
  const triPanel = page.getByTestId('avatar-face-triangle-panel');
  await triPanel.scrollIntoViewIfNeeded();
  const triggerImgs = triPanel.locator('[data-testid^="face-corner-select-"] img');
  await expect(triggerImgs).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) {
    const nw = await triggerImgs.nth(i).evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(nw, `face preset thumbnail ${i} must load`).toBeGreaterThan(0);
  }
  const tipBtn = page.getByTestId('face-corner-tooltip-0');
  const tipBox = await tipBtn.boundingBox();
  expect(tipBox && tipBox.width >= 44 && tipBox.height >= 44, 'tooltip touch target >= 44x44').toBe(true);
  await tipBtn.hover();
  await expect(page.getByRole('tooltip')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05a-face-triangle-thumbs.png'), fullPage: false });

  // 5. Face Expert Fine-Tuning regions (nose, eyes, mouth_lips, ears)
  await page.getByTestId('avatar-face-expert-toggle').click();
  await expect(page.getByTestId('face-region-nose')).toBeVisible();
  await expect(page.getByTestId('face-region-eyes')).toBeVisible();
  await expect(page.getByTestId('morph-input-noseHump')).toBeVisible();
  await expect(page.getByTestId('morph-input-eyeDepth')).toBeVisible();
  await page.getByTestId('face-region-toggle-mouth_lips').click();
  await expect(page.getByTestId('morph-input-upperLipSize')).toBeVisible();
  await expect(page.getByTestId('morph-input-lowerLipSize')).toBeVisible();
  await page.getByTestId('face-region-toggle-ears').click();
  await expect(page.getByTestId('morph-input-earPoint')).toBeVisible();
  const earPoint = page.getByTestId('morph-input-earPoint');
  await page.getByTestId('face-unit-pct').click();
  await earPoint.fill('90');
  await earPoint.press('Enter');
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
  await page.getByTestId('face-region-ears').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT_DIR, 'cc05a-face-sculptor-ears.png'), fullPage: false });

  expect(pageErrors, `unexpected pageerrors: ${pageErrors.join('\n')}`).toEqual([]);
  const filteredErrors = consoleErrors.filter((e) => !/favicon\.ico|401|get-session/i.test(e));
  expect(filteredErrors, `unexpected console errors: ${filteredErrors.join('\n')}`).toEqual([]);
});
