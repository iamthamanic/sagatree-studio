/**
 * CC-07B E2E — Basis Anatomy Sculpt & Per-Part Muscle Sculptor visual verification.
 * Captures:
 * - Oren Vask (`masculine`): full body 0°/50°/90°, torso close-up, absDefinition 0% vs 100%, chestMuscle 0% vs 100%
 * - Mira Kell (`feminine`): full body 0°/50°/90°, torso close-up, muscleDefinition 0% vs 100%
 * - UI screenshot of the expanded "Muskulatur & Definition" region (9 sliders + custom icons)
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR =
  process.env.CC07B_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-07b');

const MUSCLE_KEYS = [
  'muscleDefinition',
  'chestMuscle',
  'absDefinition',
  'shoulderMuscle',
  'backMuscle',
  'upperArmMuscle',
  'forearmMuscle',
  'thighMuscle',
  'calfMuscle',
] as const;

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
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.waitForTimeout(900);
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
  return viewer;
}

async function openLibraryCharacter(page: Page, name: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate((targetName) => {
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
        return;
      }
    }
    throw new Error(`Character card not found: ${targetName}`);
  }, name);
  await expect(page.getByRole('tab', { name: /^Look$/i }).first()).toBeVisible({ timeout: 30_000 });
  await waitForReadyCanvas(page);
  await page.waitForTimeout(250);
}

async function switchToBaseUnderwear(page: Page) {
  const baseBtn = page.locator('[data-outfit-mode="base_underwear"]').first();
  await baseBtn.scrollIntoViewIfNeeded();
  await expect(baseBtn).toBeVisible({ timeout: 10_000 });
  await baseBtn.click({ timeout: 10_000 });
  await expect(baseBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.waitForTimeout(200);
}

async function orbitHorizontally(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const steps = 4;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(cx + (deltaX * i) / steps, cy);
  }
  await page.mouse.up();
  await page.waitForTimeout(150);
}

async function zoomCanvas(page: Page, wheelDeltaY: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.48);
  await page.mouse.wheel(0, wheelDeltaY);
  await page.waitForTimeout(200);
}

async function openMusclesPanel(page: Page) {
  await page.getByRole('tab', { name: /^Look$/i }).first().click();
  const toggle = page.getByTestId('body-region-toggle-muscles');
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
  await page.getByTestId('body-unit-pct').click();
  for (const k of MUSCLE_KEYS) {
    await expect(page.getByTestId(`morph-input-${k}`)).toBeVisible();
  }
}

async function setMusclePct(page: Page, key: string, pct: number) {
  const inp = page.getByTestId(`morph-input-${key}`);
  await inp.fill(String(pct));
  await inp.press('Enter');
  await page.waitForTimeout(250);
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

async function shotStage(page: Page, filename: string) {
  await page.waitForTimeout(120);
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await viewer.screenshot({ path: path.join(OUT_DIR, filename) });
}

test('CC-07B: Basis anatomy sculpt, smooth sports bra & live 9-part muscle sculptor', async ({ page }) => {
  test.setTimeout(360_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (
        !/status of 401 \(Unauthorized\)/.test(txt) &&
        !/^INFO:\s*Created TensorFlow Lite XNNPACK delegate/i.test(txt)
      ) {
        consoleErrors.push(txt);
      }
    }
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  await ensureLoggedIn(page);

  // --- Oren Vask (masculine) ---
  await openLibraryCharacter(page, 'Oren Vandark');
  await switchToBaseUnderwear(page);
  await shotStage(page, 'oren-00-full-0deg.png');
  await orbitHorizontally(page, 105);
  await shotStage(page, 'oren-01-full-50deg.png');
  await orbitHorizontally(page, 85);
  await shotStage(page, 'oren-02-full-90deg.png');
  await orbitHorizontally(page, -190);

  // Open muscle region & capture UI screenshot
  await openMusclesPanel(page);
  await page.getByTestId('body-region-muscles').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT_DIR, 'cc07b-muscles-ui.png'), fullPage: false });

  // Torso zoom for chest & six-pack extreme A/B
  await zoomCanvas(page, -620);
  await setMusclePct(page, 'muscleDefinition', -100);
  await setMusclePct(page, 'absDefinition', -100);
  await setMusclePct(page, 'chestMuscle', -100);
  await shotStage(page, 'oren-torso-smooth-0pct.png');

  await setMusclePct(page, 'absDefinition', 100);
  await shotStage(page, 'oren-torso-abs-100pct.png');

  await setMusclePct(page, 'chestMuscle', 100);
  await setMusclePct(page, 'muscleDefinition', 85);
  await shotStage(page, 'oren-torso-defined-chest-abs-100pct.png');

  // --- Mira Kell (feminine) ---
  await openLibraryCharacter(page, 'Mira Kelisan');
  await switchToBaseUnderwear(page);
  await shotStage(page, 'mira-00-full-0deg.png');
  await orbitHorizontally(page, 105);
  await shotStage(page, 'mira-01-full-50deg.png');
  await orbitHorizontally(page, 85);
  await shotStage(page, 'mira-02-full-90deg.png');
  await orbitHorizontally(page, -190);

  await openMusclesPanel(page);
  await zoomCanvas(page, -620);
  await setMusclePct(page, 'muscleDefinition', -100);
  await shotStage(page, 'mira-torso-smooth-0pct.png');
  await setMusclePct(page, 'muscleDefinition', 50);
  await setMusclePct(page, 'absDefinition', 70);
  await shotStage(page, 'mira-torso-athletic.png');

  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toHaveLength(0);
  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toHaveLength(0);
});
