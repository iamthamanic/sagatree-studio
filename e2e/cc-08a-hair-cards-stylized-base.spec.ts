/**
 * CC-08A E2E — Stylized CC0 Base + Hair-Card System Verification.
 * Captures `hair/long` and `hair/ponytail-tech` on fair (`#E0AF92`) AND violet (`#7B5EA7`)
 * fantasy skin at 0° and 50°/55° (Mira Kell) + `ponytail-tech` & `beard-full` (Oren Vask),
 * verifying zero console/HTTP/page errors across all Hair-Card loads.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR =
  process.env.CC08A_OUT_DIR ?? path.join(process.cwd(), '.qa/test-results/cc-08a');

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
  await expect(page.getByRole('heading', { name: 'Charakter Editor' }).first()).toBeVisible({ timeout: 20_000 });
  const appearanceTab = page.getByRole('tab', { name: /Aussehen/i }).first();
  if (await appearanceTab.count()) await appearanceTab.click();
  await waitForReadyCanvas(page);
  await page.waitForTimeout(900);
}

async function openLookTab(page: Page) {
  const lookTab = page.getByRole('tab', { name: /^Look$/i }).first();
  if ((await page.locator('[data-trait-group="hair"]').count()) === 0 && (await lookTab.count())) {
    await lookTab.click();
    await page.waitForTimeout(300);
  }
}

async function selectTrait(page: Page, group: 'hair' | 'beard', id: string) {
  await openLookTab(page);
  const card = page.locator(`[data-trait-group="${group}"] [data-trait-id="${id}"]`).first();
  await expect(card, `trait ${group}/${id} visible`).toBeVisible({ timeout: 15_000 });
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-trait-group="${group}"]`).getByText(/Lade …/i)).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.waitForTimeout(700);
  await waitForReadyCanvas(page);
}

async function setSkinHex(page: Page, hex: string) {
  await openLookTab(page);
  const input = page.getByTestId('skin-hex-input').first();
  await input.scrollIntoViewIfNeeded();
  await input.fill(hex);
  await input.press('Enter');
  await input.blur();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
}

async function frameFace(page: Page, zoomOutTicks = 2) {
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(400);
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas missing');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  for (let i = 0; i < zoomOutTicks; i += 1) {
    await page.mouse.wheel(0, 160);
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(250);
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
  for (let i = 1; i <= 10; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / 10, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(200);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  await page.locator('[data-avatar-canvas-viewport="true"]').first().screenshot({
    path: path.join(OUT_DIR, name),
  });
}

test('CC-08A hair cards render cleanly across short, long, ponytail-tech, beard-full on fair & violet skin', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await ensureLoggedIn(page);

  // Mira Kell (feminine): long & ponytail-tech on fair + violet skin
  await openLibraryCharacter(page, 'Mira Kelisan');

  await selectTrait(page, 'hair', 'long');
  await setSkinHex(page, '#E0AF92');
  await frameFace(page, 3);
  await shot(page, 'mira-long-fair-0deg.png');
  await orbitHorizontally(page, 105);
  await shot(page, 'mira-long-fair-50deg.png');

  await setSkinHex(page, '#7B5EA7');
  await frameFace(page, 3);
  await shot(page, 'mira-long-violet-0deg.png');
  await orbitHorizontally(page, 105);
  await shot(page, 'mira-long-violet-50deg.png');

  await selectTrait(page, 'hair', 'ponytail-tech');
  await frameFace(page, 3);
  await shot(page, 'mira-ponytail-violet-0deg.png');
  await orbitHorizontally(page, 115);
  await shot(page, 'mira-ponytail-violet-55deg.png');

  await setSkinHex(page, '#E0AF92');
  await frameFace(page, 3);
  await shot(page, 'mira-ponytail-fair-0deg.png');

  // Oren Vask (masculine): ponytail-tech on violet + short & beard-full on fair skin
  await openLibraryCharacter(page, 'Oren Vandark');
  await selectTrait(page, 'hair', 'ponytail-tech');
  await setSkinHex(page, '#7B5EA7');
  await frameFace(page, 3);
  await shot(page, 'oren-ponytail-violet-0deg.png');

  await selectTrait(page, 'hair', 'short');
  await setSkinHex(page, '#E0AF92');
  await selectTrait(page, 'beard', 'beard-full');
  await frameFace(page, 2);
  await shot(page, 'oren-short-beard-fair-0deg.png');
  await orbitHorizontally(page, 105);
  await shot(page, 'oren-short-beard-fair-50deg.png');

  const relevantConsoleErrors = consoleErrors.filter(
    (msg) =>
      !/status of 401 \(Unauthorized\)/.test(msg) &&
      !/^INFO:\s*Created TensorFlow Lite XNNPACK delegate/i.test(msg),
  );
  const relevantHttpErrors = httpErrors.filter((msg) => !/^401\s+\S*\/api\/whoami(?:\?|$)/.test(msg));
  expect(relevantConsoleErrors, `console errors: ${relevantConsoleErrors.join(' | ')}`).toHaveLength(0);
  expect(relevantHttpErrors, `http errors: ${relevantHttpErrors.join(' | ')}`).toHaveLength(0);
  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toHaveLength(0);
});
