/**
 * CC-03 E2E — 0-Credit Modular CC0-1.0 Hair, Beards, Outfits, Cyberware,
 * hideRegions & BG3 Viewport Toggle.
 *
 * Saves visual inspection screenshots to `.qa/test-results/cc-03/`.
 * Location: e2e/cc-03-modular-hair-outfits-cyberware.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const EVIDENCE = '.qa/test-results/cc-03';

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
});

async function waitForCanvasSettle(page: Page, ms = 1800) {
  await page.waitForTimeout(ms);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function selectTraitCard(page: Page, groupId: string, traitId: string) {
  const card = page
    .locator(`[data-trait-group="${groupId}"] [data-trait-id="${traitId}"]`)
    .first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
}

async function captureCanvasPng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.querySelector('[data-avatar-canvas-viewport="true"] canvas') as HTMLCanvasElement | null;
    if (!canvas) throw new Error('Avatar canvas not found');
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

test('CC-03: modular Fantasy Hero, Cyberpunk Character, feminine fit & BG3 toggle', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const cc03Warnings: string[] = [];
  const failedAssetUrls: string[] = [];
  const loadedModularGlbUrls: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[CC-03]') || text.includes('GLTFLoader') || text.includes('Meshopt')) {
      console.log('BROWSER:', msg.type(), text);
      if (text.includes('[CC-03]') && (msg.type() === 'warning' || msg.type() === 'error')) {
        cc03Warnings.push(`${msg.type()}: ${text}`);
      }
    }
    if (msg.type() === 'error') {
      if (/401|Failed to load resource:.*401/i.test(text)) return;
      consoleErrors.push(text);
    }
  });
  page.on('requestfailed', (req) => {
    const url = req.url();
    const reason = req.failure()?.errorText ?? 'unknown';
    // Ignore expected stream cancel from HTML-fallback precheck on master VRM loads.
    if (reason === 'net::ERR_ABORTED' && url.includes('/assets/avatars/species/')) return;
    if (url.includes('/assets/avatars/')) {
      failedAssetUrls.push(`FAILED ${reason} ${url}`);
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/assets/avatars/') && res.status() >= 400) {
      failedAssetUrls.push(`${res.status()} ${url}`);
    } else if (
      (url.includes('/assets/avatars/traits/') || url.includes('/assets/avatars/wearables/')) &&
      url.endsWith('.glb') &&
      res.status() === 200
    ) {
      loadedModularGlbUrls.push(url);
    }
  });

  await openBlankCharacterEditor(page);
  // Clear any transient pre-login 401 console noise from initial auth bootstrap
  consoleErrors.length = 0;

  // Wait for default master VRM
  await expect(page.locator('[data-avatar-surface="sheet"]').first()).toHaveAttribute(
    'data-avatar-use-webgl',
    'true',
    { timeout: 35_000 },
  );
  // Switch to Look tab and verify live-3D status banner (CE-02 placeholder replaced!)
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await expect(page.getByTestId('avatar-morph-age')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('avatar-traits-3d-status')).toContainText('3D-Wechsel-Meshes aktiv');
  await waitForCanvasSettle(page, 1800);

  // --- 1) FANTASY HERO: Elf/Tiefling, horns-curved, braided hair (3-color tinted), Mage Robe, heterochromia ---
  const beforeBasePng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '00-base-before-traits.png'), beforeBasePng);

  // Pick Elf species template for pointed ears + tall build
  await page.getByTestId('avatar-morph-species').click();
  await page.getByRole('option', { name: 'Elf' }).click();
  await page.getByTestId('avatar-morph-species-apply').click();
  await page.getByRole('alertdialog').getByRole('button', { name: /Übernehmen|Preset anwenden/i }).click();

  // Apply heterochromia + fantasy silver hair color via visible hex input
  await page.getByTestId('hair-base-hex-input').fill('#C0C8DC');
  await page.getByTestId('hair-base-hex-input').blur();
  await page.getByTestId('eye-heterochromia-switch').click();
  await page.getByTestId('eye-left-swatch-cyber-cyan').click();
  await page.getByTestId('eye-right-swatch-amber').click();

  // Select modular 3D traits: braided hair, curved horns, Mage Robe
  await selectTraitCard(page, 'hair', 'braided');
  await page.getByTestId('horn-equip-horns-curved').scrollIntoViewIfNeeded();
  await page.getByTestId('horn-equip-horns-curved').click();
  await selectTraitCard(page, 'clothing', 'robe');
  await page.getByRole('button', { name: /Ganzkörper|Full/i }).first().click();
  await waitForCanvasSettle(page, 3000);

  const fantasyFullPng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '01-fantasy-hero-full.png'), fantasyFullPng);
  expect(Buffer.compare(beforeBasePng, fantasyFullPng)).not.toBe(0);

  // Test BG3 viewport toggle -> Alltag (casual) and Basis (Unterwäsche)
  await page.locator('[data-outfit-mode="casual"]').click();
  await waitForCanvasSettle(page, 1200);
  const casualPng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '02a-fantasy-toggle-casual.png'), casualPng);
  expect(Buffer.compare(fantasyFullPng, casualPng)).not.toBe(0);

  await page.locator('[data-outfit-mode="base_underwear"]').click();
  await waitForCanvasSettle(page, 1200);
  const underwearPng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '02-fantasy-toggle-underwear.png'), underwearPng);
  expect(Buffer.compare(fantasyFullPng, underwearPng)).not.toBe(0);

  // Switch back to armor/outfit mode & inspect close-up portrait
  await page.locator('[data-outfit-mode="armor"]').click();
  await page.getByRole('button', { name: /Gesicht|Face/i }).first().click();
  await waitForCanvasSettle(page, 1500);
  await page.screenshot({ path: path.join(EVIDENCE, '03-fantasy-hero-closeup-editor.png') });
  fs.writeFileSync(path.join(EVIDENCE, '03-fantasy-hero-closeup.png'), await captureCanvasPng(page));

  // --- 2) FANTASY DWARF WITH PLATE ARMOR & BRAIDED BEARD ---
  await page.getByRole('button', { name: /Ganzkörper|Full/i }).first().click();
  await page.getByTestId('avatar-morph-species').click();
  await page.getByRole('option', { name: 'Zwerg' }).click();
  await page.getByTestId('avatar-morph-species-apply').click();
  await page.getByRole('alertdialog').getByRole('button', { name: /Übernehmen|Preset anwenden/i }).click();
  await selectTraitCard(page, 'beard', 'beard-braided');
  await selectTraitCard(page, 'ears', 'round');
  await selectTraitCard(page, 'clothing', 'armor');
  await page.locator('[data-lighting-mode="tavern"]').click();
  await waitForCanvasSettle(page, 2800);
  const dwarfPng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '04-dwarf-plate-armor-tavern.png'), dwarfPng);
  expect(Buffer.compare(fantasyFullPng, dwarfPng)).not.toBe(0);

  // --- 3) CYBERPUNK CHARACTER: data-cables, optic-implant, street-synth, Neon lighting ---
  await page.getByTestId('avatar-morph-species').click();
  await page.getByRole('option', { name: 'Cyborg' }).click();
  await page.getByTestId('avatar-morph-species-apply').click();
  await page.getByRole('alertdialog').getByRole('button', { name: /Übernehmen|Preset anwenden/i }).click();
  await page.getByTestId('hair-base-hex-input').fill('#1E293B');
  await selectTraitCard(page, 'hair', 'data-cables');
  await page.getByTestId('horn-equip-antennae').scrollIntoViewIfNeeded();
  await page.getByTestId('horn-equip-antennae').click();
  await selectTraitCard(page, 'accessory', 'optic-implant');
  // Also enable CC-02 facial cyberware seams on the Cyberpunk character
  const addCyberLayer = page.getByTestId('add-skin-layer-cyberware_seams');
  await addCyberLayer.scrollIntoViewIfNeeded();
  await expect(addCyberLayer).toBeVisible();
  await addCyberLayer.click();
  await selectTraitCard(page, 'clothing', 'street-synth');
  await page.locator('[data-lighting-mode="cyberpunk_neon"]').click();
  await page.locator('[data-idle-pose="combat_ready"]').click();
  await page.getByRole('button', { name: /Ganzkörper|Full/i }).first().click();
  await waitForCanvasSettle(page, 3000);
  const cyberpunkFullPng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '05-cyberpunk-full-neon.png'), cyberpunkFullPng);
  expect(Buffer.compare(dwarfPng, cyberpunkFullPng)).not.toBe(0);

  await page.getByRole('button', { name: /Gesicht|Face/i }).first().click();
  await waitForCanvasSettle(page, 1500);
  fs.writeFileSync(path.join(EVIDENCE, '06-cyberpunk-closeup-neon.png'), await captureCanvasPng(page));

  // --- 4) FEMININE VARIANT FIT CHECK: silver-cascade, tiara, noble ---
  await page.getByRole('tab', { name: /Spezies/i }).click();
  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  await page.getByRole('option', { name: /Weiblich( gelesen)?/i }).click();
  await waitForCanvasSettle(page, 2500);
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await page.locator('[data-lighting-mode="daylight"]').click();
  await page.locator('[data-idle-pose="relaxed"]').click();
  await page.getByTestId('hair-base-hex-input').fill('#C0C8DC');
  await page.getByTestId('hair-base-hex-input').blur();
  await selectTraitCard(page, 'hair', 'silver-cascade');
  await selectTraitCard(page, 'accessory', 'tiara');
  await selectTraitCard(page, 'clothing', 'noble');
  await page.getByRole('button', { name: /Ganzkörper|Full/i }).first().click();
  await waitForCanvasSettle(page, 3200);
  await page.screenshot({ path: path.join(EVIDENCE, '07-feminine-noble-full-editor.png') });
  const feminineNoblePng = await captureCanvasPng(page);
  fs.writeFileSync(path.join(EVIDENCE, '07-feminine-noble-full.png'), feminineNoblePng);
  expect(Buffer.compare(cyberpunkFullPng, feminineNoblePng)).not.toBe(0);

  expect(loadedModularGlbUrls.length, 'Expected modular CC-03 GLBs to load').toBeGreaterThan(0);
  expect(cc03Warnings, `CC-03 runtime warnings: ${cc03Warnings.join(' | ')}`).toEqual([]);
  expect(failedAssetUrls, `Failed avatar GLB loads: ${failedAssetUrls.join(', ')}`).toEqual([]);
  expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});

test('CC-03 follow-ups: live GLB error/retry recovery & MToon↔PBR toggle on modular traits', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const cc03Warnings: string[] = [];
  const failedAssetUrls: string[] = [];
  const braidedStatuses: number[] = [];
  let robeLoadedOk = false;
  let expectOneStubbedBraided500 = true;

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[CC-03]') && (msg.type() === 'warning' || msg.type() === 'error')) {
      if (expectOneStubbedBraided500 && text.includes('hair/braided/')) return;
      if (text.includes('hair/braided/') && text.includes('HTTP 500')) return;
      cc03Warnings.push(`${msg.type()}: ${text}`);
    }
    if (msg.type() === 'error') {
      if (/401|Failed to load resource:.*401/i.test(text)) return;
      if (expectOneStubbedBraided500 && /Failed to load resource:.*500/i.test(text)) {
        expectOneStubbedBraided500 = false;
        return;
      }
      consoleErrors.push(text);
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/assets/avatars/traits/hair/braided/')) {
      braidedStatuses.push(res.status());
      return;
    }
    if (url.includes('/assets/avatars/wearables/outfits/robe/') && res.status() === 200) {
      robeLoadedOk = true;
      return;
    }
    if (url.includes('/assets/avatars/') && res.status() >= 400) {
      failedAssetUrls.push(`${res.status()} ${url}`);
    }
  });

  await openBlankCharacterEditor(page);
  consoleErrors.length = 0;

  await expect(page.locator('[data-avatar-surface="sheet"]').first()).toHaveAttribute(
    'data-avatar-use-webgl',
    'true',
    { timeout: 35_000 },
  );
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await expect(page.getByTestId('avatar-traits-3d-status')).toBeVisible({ timeout: 60_000 });
  await waitForCanvasSettle(page, 1800);

  // Equip Mage Robe first so MToon↔PBR toggle exercises a cc03-* outfit subtree
  await selectTraitCard(page, 'clothing', 'robe');
  await page.getByRole('button', { name: /Ganzkörper|Full/i }).first().click();
  await waitForCanvasSettle(page, 2500);
  expect(robeLoadedOk, 'Expected Mage Robe GLB to load with HTTP 200').toBe(true);

  // 1) Live GLB error + Retry recovery via route stub (no fake 120ms timeout!)
  const routePattern = '**/assets/avatars/traits/hair/braided/*.glb';
  let failOnce = true;
  await page.route(routePattern, async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({ status: 500, contentType: 'text/plain', body: 'boom' });
      return;
    }
    await route.continue();
  });

  try {
    await selectTraitCard(page, 'hair', 'braided');
    const hairGroup = page.locator('[data-trait-group="hair"]');
    const errorAlert = hairGroup.getByRole('alert');
    await expect(errorAlert).toBeVisible({ timeout: 15_000 });
    await expect(errorAlert).toContainText('3D-Merkmal konnte nicht geladen werden.');

    const retryBtn = errorAlert.getByRole('button', { name: 'Erneut versuchen' });
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();
    await expect(errorAlert).toHaveCount(0, { timeout: 15_000 });
    await waitForCanvasSettle(page, 1500);
  } finally {
    await page.unroute(routePattern);
  }
  expect(braidedStatuses, 'Expected stubbed 500 then recovered 200 for braided hair GLB').toEqual([500, 200]);

  // 2) MToon ↔ PBR toggle round-trip with mounted cc03-* outfit & hair
  await page.getByTestId('avatar-preview-settings').click();
  await page
    .getByTestId('avatar-preview-settings-accordion')
    .getByRole('button', { name: /^Darstellung$/i })
    .click();
  const mtoonSwitch = page.getByTestId('avatar-mtoon-toggle').getByRole('switch');
  await expect(mtoonSwitch).toBeVisible();
  await expect(mtoonSwitch).toHaveAttribute('aria-checked', 'true');
  await mtoonSwitch.click();
  await waitForCanvasSettle(page, 800);
  await expect(mtoonSwitch).toHaveAttribute('aria-checked', 'false');
  await mtoonSwitch.click();
  await waitForCanvasSettle(page, 800);
  await expect(mtoonSwitch).toHaveAttribute('aria-checked', 'true');

  expect(cc03Warnings, `Unexpected CC-03 warnings: ${cc03Warnings.join(' | ')}`).toEqual([]);
  expect(failedAssetUrls, `Failed avatar GLB loads: ${failedAssetUrls.join(', ')}`).toEqual([]);
  expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});
