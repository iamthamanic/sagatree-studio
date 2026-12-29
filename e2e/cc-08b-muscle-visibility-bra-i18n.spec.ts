/**
 * CC-08B E2E — Stacked Extreme Bust Bra Clearance, 9-Region Independent Muscle Visibility & 100% EN Body/Face Accordion.
 * Saves screenshots to `.qa/runs/cc-08b-qa/` (overridable via `CC08B_OUT_DIR`).
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR =
  process.env.CC08B_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-08b-qa');

test.use({
  viewport: { width: 1440, height: 960 },
  launchOptions: {
    args: [
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--enable-unsafe-swiftshader',
    ],
  },
});

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet|Starting 3D runtime/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …|Loading .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
}

async function openLibraryCharacter(page: Page, displayName: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(displayName).first()).toBeVisible({ timeout: 30_000 });
  const clicked = await page.evaluate((targetName) => {
    const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
    for (const btn of btns) {
      let cur: HTMLElement | null = btn.parentElement;
      let card: HTMLElement | null = null;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('[data-library-character-open]').length === 1) card = cur;
        else break;
        cur = cur.parentElement;
      }
      if (card?.textContent?.includes(targetName)) {
        btn.click();
        return true;
      }
    }
    return false;
  }, displayName);
  expect(clicked, `Could not open ${displayName}`).toBe(true);
  await expect(page.getByRole('heading', { name: /Charakter Editor|Character Editor/i }).first()).toBeVisible({
    timeout: 20_000,
  });
  const lookTab = page.getByRole('tab', { name: /^Look$/i }).first();
  await expect(lookTab).toBeVisible({ timeout: 15_000 });
  await lookTab.click();
  await waitForReadyCanvas(page);
  await expect(page.getByTestId('avatar-morph-editor')).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(400);
}

async function setUnderwearMode(page: Page) {
  const btn = page.locator('[data-outfit-mode="base_underwear"]').first();
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await waitForReadyCanvas(page);
}

async function ensureAccordionOpen(page: Page, prefix: 'body' | 'face', id: string) {
  const container = page.getByTestId(`${prefix}-region-${id}`);
  if ((await container.getAttribute('data-open')) !== 'true') {
    await page.getByTestId(`${prefix}-region-toggle-${id}`).click();
    await expect(container).toHaveAttribute('data-open', 'true');
  }
}

async function setInputValue(page: Page, testId: string, val: string) {
  const input = page.getByTestId(testId).first();
  await input.scrollIntoViewIfNeeded();
  await input.fill(val);
  await input.press('Enter');
  await expect(input).toHaveValue(val);
  await page.waitForTimeout(180);
}

async function frameFull(page: Page, zoomInTicks = 2) {
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(450);
  if (zoomInTicks > 0) {
    const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
    const box = await canvas.boundingBox();
    if (!box) throw new Error('canvas missing');
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    for (let i = 0; i < zoomInTicks; i += 1) {
      await page.mouse.wheel(0, -180);
      await page.waitForTimeout(70);
    }
    await page.waitForTimeout(250);
  }
  await waitForReadyCanvas(page);
}

async function orbitHorizontally(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas missing');
  const sx = box.x + box.width * 0.5;
  const sy = box.y + box.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = Math.max(10, Math.round(Math.abs(deltaX) / 28));
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / steps, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(300);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
    path: path.join(OUT_DIR, name),
  });
}

test('CC-08B stacked extreme bust bra clearance, 9-region muscle visibility & EN accordion', async ({ page }) => {
  test.setTimeout(300_000);
  await ensureLoggedIn(page);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // 1. Mira Kell — Stacked extreme bust bra clipping check (114cm chest + 110cm bust + 29cm height + 100% chestMuscle)
  await openLibraryCharacter(page, 'Mira Kelisan');
  await setUnderwearMode(page);
  await ensureAccordionOpen(page, 'body', 'chest_back_stomach');
  await setInputValue(page, 'morph-input-chest', '114.0');
  await setInputValue(page, 'morph-input-bustSize', '110.0');
  await setInputValue(page, 'morph-input-bustHeight', '29.0');
  await ensureAccordionOpen(page, 'body', 'muscles');
  await setInputValue(page, 'morph-input-chestMuscle', '112.0');
  await page.waitForTimeout(500);
  await frameFull(page, 3);
  await shot(page, 'mira-extreme-bust-front.png');
  await orbitHorizontally(page, 100);
  await shot(page, 'mira-extreme-bust-34.png');

  // 2. Oren Vask — Independent 9-region muscle visibility checks + buffer diff + reset assertions
  await openLibraryCharacter(page, 'Oren Vandark');
  await setUnderwearMode(page);
  await ensureAccordionOpen(page, 'body', 'muscles');
  await expect(page.getByTestId('muscle-visibility-controls')).toBeVisible();

  // Verify inherited visibility reflects Oren's seeded muscle morphs (abs=78% -> 86%), NOT fixed 36% baseline
  const absVisInput = page.getByTestId('muscle-vis-input-absDefinition');
  await expect(absVisInput).toHaveValue('86');
  await setInputValue(page, 'muscle-vis-input-absDefinition', '36');
  const absVisResetBtn = page.locator('[data-muscle-vis-field="absDefinition"] button').first();
  await absVisResetBtn.click();
  await expect(absVisInput).toHaveValue('86');

  // (a) Global 0%, abs=100%, shoulder=100%, upperArm=0%
  await setInputValue(page, 'muscle-vis-input-master', '0');
  await setInputValue(page, 'muscle-vis-input-absDefinition', '100');
  await setInputValue(page, 'muscle-vis-input-shoulderDefinition', '100');
  await setInputValue(page, 'muscle-vis-input-upperArmDefinition', '0');
  await expect(page.getByTestId('muscle-vis-input-shoulderDefinition')).toHaveValue('100');
  await expect(page.getByTestId('muscle-vis-input-upperArmDefinition')).toHaveValue('0');
  await expect(page.getByTestId('muscle-vis-input-absDefinition')).toHaveValue('100');
  await expect(page.getByTestId('body-region-muscles')).toContainText(/15 aktiv|15 active/i);
  // Confirm no-op blur on mixed master does NOT wipe per-region overrides!
  const masterInput = page.getByTestId('muscle-vis-input-master');
  await masterInput.focus();
  await masterInput.blur();
  await expect(page.getByTestId('muscle-vis-input-shoulderDefinition')).toHaveValue('100');
  await expect(page.getByTestId('muscle-vis-input-upperArmDefinition')).toHaveValue('0');
  await page.waitForTimeout(550);
  await frameFull(page, 3);
  const absShoulderBuf = await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
    path: path.join(OUT_DIR, 'oren-muscles-abs-shoulder-only.png'),
  });

  // (b) Global 100%, abs=0%, chest=0% (proves global 100% never locks per-part down to 0%)
  await setInputValue(page, 'muscle-vis-input-master', '100');
  await setInputValue(page, 'muscle-vis-input-absDefinition', '0');
  await setInputValue(page, 'muscle-vis-input-chestDefinition', '0');
  await expect(page.getByTestId('muscle-vis-input-absDefinition')).toHaveValue('0');
  await expect(page.getByTestId('muscle-vis-input-chestDefinition')).toHaveValue('0');
  await expect(page.getByTestId('muscle-vis-input-thighDefinition')).toHaveValue('100');
  await page.waitForTimeout(550);
  await frameFull(page, 3);
  const global100Abs0Buf = await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
    path: path.join(OUT_DIR, 'oren-muscles-global100-abs-chest-0.png'),
  });
  expect(Buffer.compare(absShoulderBuf, global100Abs0Buf), 'Muscle visibility change must visibly update canvas').not.toBe(0);

  // (c) Rear 180° with back=100%, glute=100%
  await setInputValue(page, 'muscle-vis-input-backDefinition', '100');
  await setInputValue(page, 'muscle-vis-input-gluteDefinition', '100');
  await page.waitForTimeout(550);
  await frameFull(page, 3);
  await orbitHorizontally(page, 380);
  await shot(page, 'oren-muscles-rear-back-glute.png');

  // 3. Switch locale to English -> verify 0 German strings across all 7 body + 6 face accordions & aria-labels
  await page.evaluate(() => window.localStorage.setItem('sagatree-locale', 'en'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /Character Editor/i }).first()).toBeVisible({ timeout: 25_000 });
  const lookTabEn = page.getByRole('tab', { name: /^Look$/i }).first();
  await expect(lookTabEn).toBeVisible({ timeout: 15_000 });
  await lookTabEn.click();
  await waitForReadyCanvas(page);
  await expect(page.getByTestId('avatar-morph-editor')).toBeVisible({ timeout: 25_000 });

  for (const id of ['overall', 'muscles', 'neck_shoulders', 'chest_back_stomach', 'hips_glutes', 'arms_hands', 'legs_feet']) {
    await ensureAccordionOpen(page, 'body', id);
  }
  await expect(page.getByTestId('muscle-visibility-controls')).toContainText(/Muscle Visibility/i);
  const expertToggle = page.getByTestId('avatar-face-expert-toggle');
  await expect(expertToggle).toBeVisible({ timeout: 10_000 });
  if ((await expertToggle.getAttribute('aria-expanded')) !== 'true') {
    await expertToggle.click();
    await expect(expertToggle).toHaveAttribute('aria-expanded', 'true');
  }
  for (const id of ['head_brow', 'eyes', 'nose', 'mouth_lips', 'cheeks_jaw_chin', 'ears']) {
    await ensureAccordionOpen(page, 'face', id);
  }

  const morphBundle = await page.getByTestId('avatar-morph-editor').evaluate((el) => {
    const aria = Array.from(el.querySelectorAll('[aria-label]')).map((n) => n.getAttribute('aria-label') ?? '').join(' ');
    return `${(el as HTMLElement).innerText}\n${aria}`;
  });
  expect(morphBundle, 'EN morph editor must contain zero German umlauts/eszett').not.toMatch(/[äöüßÄÖÜ]/);
  for (const token of [
    'Gesamt & Proportionen', 'Brustumfang', 'Oberweite', 'Kopf & Stirn', 'Mund & Lippen',
    'Ohren', 'Waden', ' aktiv', 'zurücksetzen', 'Regler', 'Schnell-Preset', 'Hautrelief',
  ]) {
    expect(morphBundle, `Forbidden German string found in EN mode: "${token}"`).not.toContain(token);
  }

  await page.getByTestId('muscle-visibility-controls').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, 'en-body-accordion-muscles.png') });

  expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
});
