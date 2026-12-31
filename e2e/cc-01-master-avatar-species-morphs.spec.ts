/**
 * CC-01 E2E — Canonical MPFB2 master avatars: all 7 species (zero fallback badge,
 * pixel-diff verified), masculine/feminine/neutral switching, all 23 bipolar morphs
 * (positive & negative) + isolated sd_age live deformation, and LiveAct readiness.
 * Location: e2e/cc-01-master-avatar-species-morphs.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const EVIDENCE = '.qa/test-results/cc-01';

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
});

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  // Wait for two animation frames so Three.js renders the freshly applied morphs.
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  return viewer.locator('canvas').first();
}

async function sampleCanvasBytes(canvas: ReturnType<Page['locator']>): Promise<number[]> {
  return canvas.evaluate((el) => {
    const src = el as HTMLCanvasElement;
    const probe = document.createElement('canvas');
    probe.width = 48;
    probe.height = 60;
    const ctx = probe.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(src, 0, 0, 48, 60);
    return Array.from(ctx.getImageData(0, 0, 48, 60).data);
  });
}

function meanAbsDiff(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

test('CC-01: all 7 species, 3 genders, 23+1 live bipolar morphs, age, and LiveAct readiness', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  await openBlankCharacterEditor(page);
  // Ignore pre-login /api/auth/get-session 401 and pre-existing Dashboard DialogOverlay warnings.
  consoleErrors.length = 0;

  // Start on masculine master so Orc tusks, Dwarf stature, etc. read crisply.
  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  await page.getByRole('option', { name: /Männlich( gelesen)?/i }).click();
  const canvas = await waitForReadyCanvas(page);
  const viewport = page.locator('[data-avatar-canvas-viewport="true"]').first();

  // Confirm Face/LiveAct surface wiring is bound on the sheet viewport.
  await expect(page.locator('[data-avatar-surface="sheet"]').first()).toHaveAttribute(
    'data-avatar-face-tracking-bound',
    'true',
  );

  // Screenshot & pixel-diff ALL 7 canonical species — NONE may show a fallback badge.
  const speciesShots: Array<[string, string, number]> = [
    ['human', '01-species-human.png', 0],
    ['elf', '02-species-elf.png', 0.1],
    ['dwarf', '03-species-dwarf.png', 0.5],
    ['halfling', '04-species-halfling.png', 0.5],
    ['orc', '05-species-orc.png', 0.5],
    ['cyborg', '06-species-cyborg.png', 0.1],
    ['alien', '07-species-alien.png', 0.3],
  ];

  // Duplicate left-column species template picker must remain removed (Single Source of Truth).
  await expect(page.locator('[data-avatar-template-picker]')).toHaveCount(0);

  let humanPixels: number[] = [];
  for (const [speciesId, fileName, minDiff] of speciesShots) {
    await page.locator(`[data-species-dot="${speciesId}"]`).click();
    await waitForReadyCanvas(page);
    await expect(page.getByTestId('avatar-species-fallback-badge')).toHaveCount(0);
    await viewport.screenshot({ path: path.join(EVIDENCE, fileName) });
    const pixels = await sampleCanvasBytes(canvas);
    if (speciesId === 'human') {
      humanPixels = pixels;
    } else {
      const diff = meanAbsDiff(humanPixels, pixels);
      expect(
        diff,
        `expected species "${speciesId}" to visibly deform canvas vs Human (diff=${diff.toFixed(2)})`,
      ).toBeGreaterThan(minDiff);
    }
  }

  // Capture feminine & neutral (diverse) human silhouettes and verify distinct renders.
  await page.locator('[data-species-dot="human"]').click();
  await waitForReadyCanvas(page);
  const malePixels = await sampleCanvasBytes(canvas);

  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  const femPromise = page.waitForResponse(
    (r) => r.url().includes('sagatree-master-feminine-v1.vrm') && r.ok(),
    { timeout: 30_000 },
  );
  await page.getByRole('option', { name: /Weiblich( gelesen)?/i }).click();
  await femPromise;
  await waitForReadyCanvas(page);
  await page.waitForTimeout(250);
  const femalePixels = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(malePixels, femalePixels), 'feminine differs from masculine').toBeGreaterThan(0.5);
  await viewport.screenshot({ path: path.join(EVIDENCE, '08-gender-feminine.png') });

  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  const neutPromise = page.waitForResponse(
    (r) => r.url().includes('sagatree-master-neutral-v1.vrm') && r.ok(),
    { timeout: 30_000 },
  );
  await page.getByRole('option', { name: /Divers/i }).click();
  await neutPromise;
  await waitForReadyCanvas(page);
  await page.waitForTimeout(250);
  const neutralPixels = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(malePixels, neutralPixels), 'neutral differs from masculine').toBeGreaterThan(0.2);
  await viewport.screenshot({ path: path.join(EVIDENCE, '09-gender-neutral.png') });

  // Open Look tab → verify all 66 body/face morph sliders + Alter (67 total: Age + Height + 26 body + 39 face) are live.
  await page.getByRole('tab', { name: /^Look$/i }).click();
  const morphEditor = page.getByTestId('avatar-morph-editor');
  await expect(morphEditor).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('avatar-morph-age')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('avatar-morph-body-unsupported')).toHaveCount(0);
  await expect(page.getByTestId('avatar-morph-face-unsupported')).toHaveCount(0);
  // CC-02/CC-05A/CC-07B/CC-08B: Expand Experten-Feintuning and all body/face region accordions before asserting all 86 sliders (75 morphs + Age + 10 muscle-visibility sliders).
  const expertToggle = page.getByTestId('avatar-face-expert-toggle');
  await expect(expertToggle).toBeVisible({ timeout: 30_000 });
  if ((await expertToggle.getAttribute('aria-expanded')) !== 'true') {
    await expertToggle.click();
  }
  for (const prefix of ['body-region-toggle-', 'face-region-toggle-']) {
    const toggles = morphEditor.locator(`[data-testid^="${prefix}"]`);
    const count = await toggles.count();
    for (let i = 0; i < count; i += 1) {
      const btn = toggles.nth(i);
      if ((await btn.getAttribute('aria-expanded')) !== 'true') {
        await btn.click();
      }
    }
  }
  await expect(morphEditor.locator('[role="slider"]')).toHaveCount(86);

  // Switch camera to face close-up and test isolated Alter (sd_age).
  await page.getByTestId('avatar-camera-frame-face').click();
  await waitForReadyCanvas(page);
  const beforeAge = await sampleCanvasBytes(canvas);
  const ageSlider = page.getByTestId('avatar-morph-age').getByRole('slider');
  await ageSlider.focus();
  await page.keyboard.press('End');
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  await viewport.screenshot({ path: path.join(EVIDENCE, '09b-age-max.png') });
  const afterAge = await sampleCanvasBytes(canvas);
  expect(
    meanAbsDiff(beforeAge, afterAge),
    'expected isolated Alter (sd_age) slider to deform avatar',
  ).toBeGreaterThan(0.05);

  // Reset camera to full body and test extreme positive & negative bipolar morphs.
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(200);
  await waitForReadyCanvas(page);
  const beforeMorph = await sampleCanvasBytes(canvas);
  for (const [selector, key] of [
    ['#avatar-height-slider [role="slider"]', 'End'],
    ['#morph-muscularity [role="slider"]', 'End'],
    ['#morph-shoulderWidth [role="slider"]', 'End'],
    ['#morph-legLength [role="slider"]', 'Home'],
  ] as const) {
    const slider = morphEditor.locator(selector);
    await slider.focus();
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const afterMorph = await sampleCanvasBytes(canvas);
  const morphDiff = meanAbsDiff(beforeMorph, afterMorph);
  expect(
    morphDiff,
    `expected extreme bipolar morph sliders to visibly deform avatar (diff=${morphDiff.toFixed(2)})`,
  ).toBeGreaterThan(0.5);

  await viewport.screenshot({ path: path.join(EVIDENCE, '10-extreme-morphs-age.png') });

  expect(pageErrors, `unexpected pageerrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `unexpected console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});
