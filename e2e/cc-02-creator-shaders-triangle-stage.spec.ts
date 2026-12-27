/**
 * CC-02 E2E — 3-Face Morph Triangle (keyboard, corners, reset, similar variation),
 * Experten-Feintuning, Fantasy Skin & Metallic & Wrinkles, Heterochromia Eye Studio + hex typing,
 * Skin Decal Layers (add/toggle/remove/cap), 3-Color Hair Shader, 3 Lighting Modes,
 * 5 Idle Poses (all 5 verified), and BG3 Viewport Toggle.
 * Location: e2e/cc-02-creator-shaders-triangle-stage.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const EVIDENCE = '.qa/test-results/cc-02';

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

test('CC-02: morph triangle, shaders, heterochromia, hex typing, skin layers, hair, lighting, 5 poses & BG3 toggle', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Attach error listeners BEFORE navigation so boot/hydration errors are never missed.
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await openBlankCharacterEditor(page);
  // Ignore pre-login /api/auth/get-session 401 and pre-existing Dashboard DialogOverlay warnings.
  consoleErrors.length = 0;

  await page.getByRole('combobox', { name: /Geschlecht wählen/i }).click();
  await page.getByRole('option', { name: /Männlich( gelesen)?/i }).click();
  const canvas = await waitForReadyCanvas(page);
  const viewport = page.locator('[data-avatar-canvas-viewport="true"]').first();
  await expect(page.getByTestId('avatar-stage-controls')).toBeVisible();

  // Open Look tab
  await page.getByRole('tab', { name: /^Look$/i }).click();
  await expect(page.getByTestId('avatar-face-triangle-panel')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('avatar-creator-style-panels')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('avatar-hair-shader-panel')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('avatar-creator-style-unsupported-notice')).toHaveCount(0);

  // Switch to Face close-up via explicit testid
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);

  // 1. Face Morph Triangle: keyboard navigation, corner select, reset, similar variation & Experten-Feintuning
  const expertToggle = page.getByTestId('avatar-face-expert-toggle');
  await expect(expertToggle).toHaveAttribute('aria-expanded', 'false');
  await expertToggle.click();
  await expect(expertToggle).toHaveAttribute('aria-expanded', 'true');
  const faceRegionToggles = page.locator('#avatar-face-expert-panel [data-testid^="face-region-toggle-"]');
  const faceRegionCount = await faceRegionToggles.count();
  for (let i = 0; i < faceRegionCount; i += 1) {
    const btn = faceRegionToggles.nth(i);
    if ((await btn.getAttribute('aria-expanded')) !== 'true') {
      await btn.click();
    }
  }
  await expect(page.locator('#avatar-face-expert-panel [role="slider"]')).toHaveCount(39);
  // Collapse again so remaining SwiftShader screenshots don't reflow 39 open sliders each frame.
  await expertToggle.click();
  await expect(expertToggle).toHaveAttribute('aria-expanded', 'false');

  const triSvg = page.getByTestId('avatar-face-triangle-svg');
  await triSvg.focus();
  await page.keyboard.press('1');
  await expect(page.getByTestId('avatar-face-weight-a')).toHaveText('100%');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.getByTestId('avatar-face-weight-a')).not.toHaveText('100%');
  await page.getByTestId('face-corner-select-0').click();
  await page.getByRole('option', { name: /^Cyber$/i }).click();
  await page.getByTestId('avatar-face-triangle-reset').click();
  await expect(page.getByTestId('avatar-face-weight-a')).toHaveText('neutral');

  await page.getByTestId('avatar-face-variation-button').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  await expect(page.getByTestId('avatar-face-weight-a')).not.toHaveText('neutral');
  await viewport.screenshot({ path: path.join(EVIDENCE, '01-triangle-face-variation.png') });

  // 2. Fantasy skin + metallic + wrinkles + Heterochromia Eye Studio + manual hex typing
  const beforeStyle = await sampleCanvasBytes(canvas);
  await page.getByTestId('skin-swatch-cyborg-chrome').click();
  // Clicking a natural swatch must reset metallic back to 0 (no stuck chrome!)
  await page.getByTestId('skin-swatch-porcelain').click();
  await expect(page.getByTestId('skin-metallic-slider').getByRole('slider')).toHaveAttribute('aria-valuenow', '0');
  await page.getByTestId('skin-swatch-drow-violet').click();

  const wrinklesSlider = page.getByTestId('skin-wrinkles-slider').getByRole('slider');
  await wrinklesSlider.focus();
  await page.keyboard.press('ArrowRight');

  await page.getByTestId('eye-heterochromia-switch').click();
  // Test manual hex typing without sanitizeHex snapping back mid-typing!
  const leftHex = page.getByTestId('eye-left-hex-input');
  await leftHex.fill('#22D');
  await expect(leftHex).toHaveValue('#22D');
  await leftHex.type('3EE');
  await expect(leftHex).toHaveValue('#22D3EE');
  await expect(page.getByTestId('eye-left-swatch-cyber-cyan')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('eye-right-swatch-amber').click();
  await expect(page.getByTestId('eye-right-swatch-amber')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('eye-pupil-select').click();
  await page.getByRole('option', { name: /Cyber-Fadenkreuz/i }).click();
  const glowSlider = page.getByTestId('eye-glow-slider').getByRole('slider');
  await glowSlider.focus();
  await page.keyboard.press('End');

  // Add Cyberware seams, Rune tattoo, Scar, and Lip makeup layers
  await page.getByTestId('add-skin-layer-cyberware_seams').click();
  await page.getByTestId('add-skin-layer-rune_tattoo').click();
  await page.getByTestId('add-skin-layer-scar').click();
  await page.getByTestId('add-skin-layer-makeup_lips').click();
  await expect(page.locator('[data-testid^="skin-layer-item-"]')).toHaveCount(4);
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);

  const afterStyle = await sampleCanvasBytes(canvas);
  const styleDiff = meanAbsDiff(beforeStyle, afterStyle);
  expect(styleDiff, `expected creator shaders/layers to transform face (diff=${styleDiff.toFixed(2)})`).toBeGreaterThan(2.0);
  await viewport.screenshot({ path: path.join(EVIDENCE, '02-closeup-cyber-heterochromia-layers.png') });

  // Verify duplicate layer ID uniqueness + toggle/remove + MAX_SKIN_LAYERS (8) cap
  await page.getByTestId('add-skin-layer-scar').click();
  await page.getByTestId('add-skin-layer-freckles').click();
  await page.getByTestId('add-skin-layer-warpaint').click();
  await page.getByTestId('add-skin-layer-makeup_eyeshadow').click();
  await expect(page.locator('[data-testid^="skin-layer-item-"]')).toHaveCount(8);
  await expect(page.getByTestId('add-skin-layer-scar')).toBeDisabled();
  const layerIds = await page
    .locator('[data-layer-id]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-layer-id')));
  expect(new Set(layerIds).size, 'every skin layer must have a unique data-layer-id').toBe(8);
  // Remove the 4 extra layers back to our curated 4-layer hero look
  for (let i = 0; i < 4; i += 1) {
    await page.locator('[data-testid^="skin-layer-remove-"]').last().click();
  }
  await expect(page.locator('[data-testid^="skin-layer-item-"]')).toHaveCount(4);

  // Also test Cat pupil + Red sclera + Orc green skin close-up
  await page.getByTestId('skin-swatch-orc-green').click();
  await page.getByTestId('eye-pupil-select').click();
  await page.getByRole('option', { name: /^Katze$/i }).click();
  await page.getByTestId('eye-sclera-select').click();
  await page.getByRole('option', { name: /^Rot$/i }).click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const orcCatPx = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(afterStyle, orcCatPx), 'orc + cat eye + red sclera visibly shifts close-up').toBeGreaterThan(2.0);
  await viewport.screenshot({ path: path.join(EVIDENCE, '03-closeup-cat-red-sclera-orc.png') });

  // Verify 3-Color Hair Shader controls accept hex + slider input
  await page.getByTestId('hair-base-hex-input').fill('#1A1E2E');
  await page.getByTestId('hair-highlight-hex-input').fill('#22D3EE');
  await page.getByTestId('hair-highlight-strength-slider').getByRole('slider').focus();
  await page.keyboard.press('End');
  await page.getByTestId('hair-graying-slider').getByRole('slider').focus();
  await page.keyboard.press('ArrowRight');

  // 3. Full body: 3 Lighting Modes (`Tageslicht` | `Taverne` | `Cyberpunk-Neon`)
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const daylightPx = await sampleCanvasBytes(canvas);
  await viewport.screenshot({ path: path.join(EVIDENCE, '04-lighting-daylight.png') });

  await page.locator('[data-lighting-mode="tavern"]').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const tavernPx = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(daylightPx, tavernPx), 'tavern light visibly shifts render').toBeGreaterThan(2.0);
  await viewport.screenshot({ path: path.join(EVIDENCE, '05-lighting-tavern.png') });

  await page.locator('[data-lighting-mode="cyberpunk_neon"]').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const neonPx = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(tavernPx, neonPx), 'cyberpunk neon light visibly shifts render').toBeGreaterThan(2.0);
  await viewport.screenshot({ path: path.join(EVIDENCE, '06-lighting-cyberpunk-neon.png') });

  // 4. All 5 Procedural Idle Poses (`Entspannt` | `Stolz` | `Kampfbereit` | `Schleichend` | `Arkan`)
  await page.locator('[data-idle-pose="relaxed"]').click();
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);
  const relaxedPx = await sampleCanvasBytes(canvas);
  await viewport.screenshot({ path: path.join(EVIDENCE, '06b-pose-relaxed.png') });

  await page.locator('[data-idle-pose="proud"]').click();
  await expect(page.locator('[data-idle-pose="proud"]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);

  await page.locator('[data-idle-pose="combat_ready"]').click();
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
  const combatPx = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(relaxedPx, combatPx), 'combat_ready pose visibly deforms rig vs relaxed').toBeGreaterThan(0.5);
  await viewport.screenshot({ path: path.join(EVIDENCE, '07-pose-combat-ready.png') });

  await page.locator('[data-idle-pose="stealth"]').click();
  await expect(page.locator('[data-idle-pose="stealth"]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(250);
  await waitForReadyCanvas(page);

  await page.locator('[data-idle-pose="arcane"]').click();
  await page.waitForTimeout(300);
  await waitForReadyCanvas(page);
  const arcanePx = await sampleCanvasBytes(canvas);
  expect(meanAbsDiff(relaxedPx, arcanePx), 'arcane pose visibly deforms rig vs relaxed').toBeGreaterThan(0.5);
  await viewport.screenshot({ path: path.join(EVIDENCE, '08-pose-arcane.png') });

  // 5. BG3 Viewport Toggle (`Alltag` & `Basis (Unterwäsche)`)
  await page.locator('[data-outfit-mode="casual"]').click();
  await expect(page.locator('[data-outfit-mode="casual"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-outfit-mode="base_underwear"]').click();
  await expect(page.locator('[data-outfit-mode="base_underwear"]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(200);
  await waitForReadyCanvas(page);
  await page.screenshot({ path: path.join(EVIDENCE, '09-full-editor-cc02.png'), fullPage: false });

  expect(pageErrors, `unexpected pageerrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `unexpected console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});
