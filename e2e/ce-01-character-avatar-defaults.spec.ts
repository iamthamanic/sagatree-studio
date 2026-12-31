/**
 * CE-01 E2E — Character Editor 3D avatar defaults, honest fallback badge, dev-UI gating,
 * deferred load toasts, and HTML SPA-fallback pre-check before GLTFLoader.
 * Location: e2e/ce-01-character-avatar-defaults.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const EVIDENCE = '.qa/test-results/ce-01';

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
});

async function waitForCanvasReady(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  const canvas = viewer.locator('canvas').first();
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  const box = await canvas.boundingBox();
  expect(box && box.width > 100 && box.height > 100).toBeTruthy();
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await expect(page.getByText(/VITE_AVATAR_ASSET_BASE_URL/)).toHaveCount(0);

  // Confirm the WebGL canvas actually rendered non-uniform pixels (not a blank clear).
  const isPainted = await canvas.evaluate((el) => {
    const src = el as HTMLCanvasElement;
    if (src.width === 0 || src.height === 0) return false;
    const probe = document.createElement('canvas');
    probe.width = 32;
    probe.height = 32;
    const ctx = probe.getContext('2d');
    if (!ctx) return true;
    ctx.drawImage(src, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    let minLuma = 255;
    let maxLuma = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luma = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
    }
    return maxLuma - minLuma > 10;
  });
  expect(isPainted, 'expected WebGL canvas to contain rendered avatar pixels').toBe(true);
}

test('CE-01: new character without gender, divers, male, female, and all fallback species render 3D preview without dev UI', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await openBlankCharacterEditor(page);

  // Attach error listeners inside Character Editor (excluding pre-editor login probe warnings).
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  // 1) New character without gender reading → preview VRM loads immediately.
  await waitForCanvasReady(page);
  await expect(page.getByTestId('base-body-morph-fixture')).toHaveCount(0);
  await expect(page.getByTestId('human-liveact-mesh-variant-select')).toHaveCount(0);
  await expect(page.getByTestId('avatar-species-fallback-badge')).toHaveCount(0);
  await expect(page.getByText(/Vorlage .* geladen/i)).toHaveCount(0);
  await page.screenshot({
    path: path.join(EVIDENCE, '01-new-character-no-gender.png'),
    fullPage: true,
  });

  // 2) Divers, Männlich, Weiblich all keep a visible 3D avatar.
  for (const [labelPattern, shotName] of [
    [/Divers/i, '02-human-diverse.png'],
    [/Männlich( gelesen)?/i, null],
    [/Weiblich( gelesen)?/i, null],
  ] as const) {
    await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
    await page.getByRole('option', { name: labelPattern }).click();
    await waitForCanvasReady(page);
    await expect(page.getByTestId('avatar-species-fallback-badge')).toHaveCount(0);
    if (shotName) {
      await page.screenshot({
        path: path.join(EVIDENCE, shotName),
        fullPage: true,
      });
    }
  }

  // No duplicate left-column species template picker or Alien body-base selector on default Human.
  await expect(page.locator('[data-avatar-template-picker]')).toHaveCount(0);
  await expect(page.getByTestId('alien-body-base-selector')).toHaveCount(0);

  // 3) All 6 non-human species now resolve natively on the CC-01 master rig (no fallback badge!).
  for (const [speciesId, shotName] of [
    ['elf', '03-elf-native.png'],
    ['dwarf', null],
    ['halfling', null],
    ['orc', '04-orc-native.png'],
    ['cyborg', null],
    ['alien', null],
  ] as const) {
    await page.locator(`[data-species-dot="${speciesId}"]`).click();
    await waitForCanvasReady(page);
    await expect(page.getByTestId('avatar-species-fallback-badge')).toHaveCount(0);
    if (speciesId === 'alien') {
      const baseSelector = page.getByTestId('alien-body-base-selector');
      await expect(baseSelector).toBeVisible();
      for (const family of ['compact', 'heavy', 'standard'] as const) {
        const optionBtn = baseSelector.locator(`[data-alien-body-base="${family}"]`);
        await optionBtn.click();
        await expect(optionBtn).toHaveAttribute('aria-checked', 'true');
      }
    } else {
      await expect(page.getByTestId('alien-body-base-selector')).toHaveCount(0);
    }
    if (shotName) {
      await page.screenshot({
        path: path.join(EVIDENCE, shotName),
        fullPage: true,
      });
    }
  }

  // Switching back to Mensch clears the fallback badge, hides Alien selector, and keeps dev tools hidden.
  await page.locator('[data-species-dot="human"]').click();
  await waitForCanvasReady(page);
  await expect(page.getByTestId('alien-body-base-selector')).toHaveCount(0);
  await expect(page.getByTestId('avatar-species-fallback-badge')).toHaveCount(0);
  await expect(page.getByTestId('base-body-morph-fixture')).toHaveCount(0);
  await expect(page.getByTestId('human-liveact-mesh-variant-select')).toHaveCount(0);
  await expect(page.getByTestId('human-mesh-variant-slot')).toHaveCount(0);

  // Verify custom B2-Opt species trait icons & sub-option dropdown icons (trigger + open list).
  expect(await page.locator('[data-species-trait-icon]').count()).toBeGreaterThan(0);
  await expect(page.locator('[data-species-trait-icon-fallback="true"]')).toHaveCount(0);
  const sharpenedSenseBtn = page.getByRole('button', { name: /Geschärfter Sinn/i }).first();
  await sharpenedSenseBtn.click();
  const subOptionTrigger = page.getByRole('combobox', { name: /Geschärfter Sinn:/i }).first();
  await expect(subOptionTrigger).toBeVisible();
  await subOptionTrigger.click();
  const openListEmblems = page.locator('[role="listbox"] [data-species-trait-option-emblem]');
  expect(await openListEmblems.count()).toBeGreaterThan(0);
  await page.getByRole('option', { name: /Sehen/i }).click();
  const triggerEmblem = subOptionTrigger.locator('[data-species-trait-option-emblem]');
  await expect(triggerEmblem).toHaveCount(1);
  // Re-open dropdown and verify SelectTrigger CSS does NOT rotate/shrink/desaturate the trait icon.
  // Use the trigger's DOM id because Radix marks background controls aria-hidden while the listbox is open.
  const triggerId = await subOptionTrigger.getAttribute('id');
  expect(triggerId).toBeTruthy();
  const triggerById = page.locator(`#${triggerId}`);
  await subOptionTrigger.click();
  await expect(triggerById).toHaveAttribute('data-state', 'open');
  const triggerSvg = triggerById.locator('[data-species-trait-option-emblem] svg');
  const svgStyles = await triggerSvg.evaluate((el) => {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return { transform: cs.transform, width: rect.width, height: rect.height };
  });
  expect(svgStyles.transform, 'selected trait icon in open SelectTrigger must not rotate').toBe('none');
  expect(svgStyles.width, 'selected trait icon must stay >= 17.5px wide').toBeGreaterThanOrEqual(17.5);
  expect(svgStyles.height, 'selected trait icon must stay >= 17.5px high').toBeGreaterThanOrEqual(17.5);
  await page.keyboard.press('Escape');

  expect(pageErrors, `unexpected page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `unexpected console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});

test('CE-01: ?devAvatarTools=1 enables dev tools with themed Select, rejects HTML SPA fallback, and retry recovers', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await openBlankCharacterEditor(page);
  const devUrl = new URL(page.url());
  devUrl.searchParams.set('devAvatarTools', '1');
  await page.goto(devUrl.toString());
  await expect(page.getByRole('heading', { name: 'Charakter Editor' }).first()).toBeVisible({
    timeout: 15_000,
  });

  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  // Dev fixture is now visible (collapsed by default).
  await expect(page.getByTestId('base-body-morph-fixture')).toBeVisible({ timeout: 15_000 });

  // Human is default: themed Radix Select is immediately visible under dev tools (no picker click needed).
  const variantSelect = page.getByTestId('human-liveact-mesh-variant-select');
  await expect(variantSelect).toBeVisible({ timeout: 15_000 });
  // Switching to Elf hides the Human-only variant select; switching back to Human restores it.
  await page.locator('[data-species-dot="elf"]').click();
  await expect(variantSelect).toHaveCount(0);
  await page.locator('[data-species-dot="human"]').click();
  await expect(variantSelect).toBeVisible({ timeout: 15_000 });
  const tagName = await variantSelect.evaluate((el) => el.tagName.toLowerCase());
  expect(tagName).not.toBe('select');
  expect(await variantSelect.getAttribute('role')).toBe('combobox');
  const triggerBox = await variantSelect.boundingBox();
  expect(triggerBox && triggerBox.height >= 44).toBeTruthy();

  // Simulate Vite SPA HTML fallback for the Reference VRM path.
  let serveHtmlFallback = true;
  const methodsSeen: string[] = [];
  await page.route('**/assets/avatars/reference/valid-white-m1-default.vrm*', async (route) => {
    methodsSeen.push(route.request().method());
    if (serveHtmlFallback) {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!DOCTYPE html><html><body>SPA fallback</body></html>',
      });
      return;
    }
    await route.continue();
  });

  await variantSelect.click();
  await page.getByRole('option', { name: /Reference VRM/i }).click();

  const errorBox = page.getByTestId('avatar-canvas-error');
  await expect(errorBox).toBeVisible({ timeout: 20_000 });
  await expect(errorBox).not.toContainText('VITE_AVATAR_ASSET_BASE_URL');
  const retryBtn = page.getByTestId('avatar-canvas-retry');
  await expect(retryBtn).toBeVisible();
  const retryBox = await retryBtn.boundingBox();
  expect(retryBox && retryBox.height >= 44).toBeTruthy();
  await expect(page.getByText('Reference VRM konnte nicht geladen werden')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText('Reference VRM geladen')).toHaveCount(0);
  await expect(page.getByText(/Unexpected token/i)).toHaveCount(0);
  // Pre-check stopped on HEAD before GLTFLoader tried to download the HTML body.
  expect(methodsSeen).toContain('HEAD');
  expect(methodsSeen).not.toContain('GET');

  await page.screenshot({
    path: path.join(EVIDENCE, '05-html-fallback-error-ui.png'),
    fullPage: true,
  });

  // Switching back to SagaTree Human clears the error and renders the preview again.
  serveHtmlFallback = false;
  await variantSelect.click();
  await page.getByRole('option', { name: /SagaTree Human/i }).click();
  await waitForCanvasReady(page);
  expect(pageErrors, `unexpected page errors: ${pageErrors.join('\n')}`).toEqual([]);
});
