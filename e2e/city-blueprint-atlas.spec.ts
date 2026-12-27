/**
 * CityBlueprintV1 2D Stadtplan & 3D Atlas Host Browser E2E (PR 3).
 * Verifies:
 *  - Seamless toolbar switch: 3D <-> Stadtplan 2D <-> Split
 *  - Retina Canvas2D rendering (3,200 Dornell lots) + Pergament/Nacht theme pixel diff
 *  - Orte im Reich (1 + 3 + 5) quick switching
 *  - Preset-Picker modal (all 207 templates, tier filtering, custom city generation)
 *  - GM / Spieler Zero-Spoiler redaction in DOM & SVG handout export
 *  - Manual + Haus placement with automatic street-snap
 *  - Mobile 390x844 touch targets >= 44px & zero horizontal overflow
 *  - 0 console errors, 0 page errors, 0 HTTP 4xx/5xx responses
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openTerraConaAtlas3d } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe.serial('CityBlueprintV1 — 2D Stadtplan, Split, Preset-Picker, Zero-Spoiler & SVG Export', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('3D/Split/Stadtplan 2D, 1+3+5 switcher, 207 presets, GM/Spieler Zero-Spoiler, +Haus snap & SVG export', async ({
    page,
  }, testInfo) => {
    test.setTimeout(process.env.CI ? 240_000 : 120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const badResponses: string[] = [];

    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);

    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      // Ignore pre-existing React 18 forwardRef warning inside shared src/shared/ui/dialog.tsx
      if (text.includes('DialogOverlay') && text.includes('forwardRef')) return;
      consoleErrors.push(text);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1) Switch 3D -> Stadtplan 2D
    const bpToggle = page.locator('[data-atlas-city-blueprint-toggle]').first();
    await expect(bpToggle).toBeVisible({ timeout: 20_000 });
    expect((await bpToggle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await bpToggle.click();

    const canvas = page.locator('[data-city-blueprint-canvas]').first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await expect(canvas).toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });
    await expect(canvas).toHaveAttribute('data-city-blueprint-lots', '3200');
    await expect(canvas).toHaveAttribute('data-city-blueprint-landmarks', '16');

    // Wait one animation frame for Retina Canvas2D paint & verify Pergament vs Nacht change pixels
    await page.waitForTimeout(250);
    const parchmentShot = await canvas.screenshot();
    await page.screenshot({ path: testInfo.outputPath('city-blueprint-dornell-parchment.png') });

    await page.locator('[data-city-blueprint-theme="dark"]').first().click();
    await page.waitForTimeout(250);
    const darkShot = await canvas.screenshot();
    expect(Buffer.compare(parchmentShot, darkShot), 'Nacht theme must repaint Canvas2D').not.toBe(0);
    await page.screenshot({ path: testInfo.outputPath('city-blueprint-dornell-dark.png') });
    await page.locator('[data-city-blueprint-theme="parchment"]').first().click();

    // 2) Verify Split mode shows BOTH 2D CityBlueprint canvas and 3D WebGL canvas
    await page.locator('[data-atlas-split-toggle]').first().click();
    await expect(page.locator('[data-city-blueprint-canvas]').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]').first()).toBeVisible({
      timeout: 30_000,
    });
    await page.screenshot({ path: testInfo.outputPath('city-blueprint-split-view.png') });
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    await expect(canvas).toBeVisible({ timeout: 15_000 });

    // 3) Orte im Reich (1 + 3 + 5) quick switcher
    const switcher = page.locator('[data-city-blueprint-realm-switcher]').first();
    await expect(switcher).toBeVisible({ timeout: 10_000 });
    await expect(switcher).toContainText('1 + 3 + 5');
    const placeButtons = switcher.locator('[data-city-blueprint-place-btn]');
    await expect(placeButtons).toHaveCount(9); // 1 capital + 3 medium + 5 small
    await placeButtons.nth(1).click();
    await expect(canvas).not.toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });
    await page.locator('[data-city-blueprint-place-btn="16-dornell"]').first().click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });

    // 4) Preset-Picker modal with all 207 templates + custom city generation
    await page.locator('[data-city-blueprint-open-presets]').first().click();
    const dialog = page.locator('[data-city-blueprint-preset-dialog]').first();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(dialog).toHaveAttribute('data-city-blueprint-preset-count', '207', { timeout: 20_000 });

    await dialog.locator('[data-city-blueprint-preset-tier="capital"]').click();
    await expect(dialog.locator('[data-city-blueprint-preset-card]')).toHaveCount(23);
    await dialog.locator('[data-city-blueprint-preset-card="12-durgai"]').click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-slug', '12-durgai', { timeout: 20_000 });

    // Generate a custom world-agnostic procedural city
    await page.locator('[data-city-blueprint-open-presets]').first().click();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await dialog.locator('[data-city-blueprint-custom-name]').fill('Eisenbrück');
    await dialog.locator('[data-city-blueprint-custom-generate]').click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-slug', 'eisenbr-ck', { timeout: 10_000 });

    // Switch back to Dornell for Zero-Spoiler, SVG export & +Haus snap tests
    await page.locator('[data-city-blueprint-open-presets]').first().click();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await dialog.locator('[data-city-blueprint-preset-card="16-dornell"]').click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-slug', '16-dornell', { timeout: 20_000 });

    // 5) GM / Spieler Zero-Spoiler check
    const legend = page.locator('[data-city-blueprint-legend]').first();
    await expect(legend.locator('[data-city-blueprint-legend-item]')).toHaveCount(16);
    const gmOnlyBadges = legend.getByText('GM-ONLY');
    await expect(gmOnlyBadges).toHaveCount(3);
    const secretTexts = await legend
      .locator('[data-city-blueprint-legend-item]')
      .filter({ hasText: 'GM-ONLY' })
      .allTextContents();
    expect(secretTexts.length).toBe(3);
    const secretNames = secretTexts.map((txt) => txt.split('GM-ONLY')[0]!.replace(/^\d+/, '').trim());

    await page.locator('[data-city-blueprint-view-toggle]').first().click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-landmarks', '13');
    await expect(legend.locator('[data-city-blueprint-legend-item]')).toHaveCount(13);
    await expect(legend.getByText('GM-ONLY')).toHaveCount(0);
    const playerLegendText = await legend.innerText();
    for (const sName of secretNames) {
      expect(playerLegendText, `Player legend leaked ${sName}`).not.toContain(sName);
    }

    // 6) SVG handout export in Player mode MUST redact secrets and carry ODbL attribution
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-city-blueprint-export-svg]').first().click();
    const download = await downloadPromise;
    const dlPath = await download.path();
    expect(dlPath).not.toBeNull();
    const svgText = readFileSync(dlPath!, 'utf8');
    expect(svgText).toContain('<svg ');
    expect(svgText).toContain('OpenStreetMap contributors');
    for (const sName of secretNames) {
      expect(svgText, `Player SVG leaked ${sName}`).not.toContain(sName.slice(0, 18));
    }

    // 7) Manual + Haus placement with automatic street-snap (back to GM mode)
    await page.locator('[data-city-blueprint-view-toggle]').first().click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-landmarks', '16');
    const lotsBefore = Number(await canvas.getAttribute('data-city-blueprint-lots'));
    await page.locator('[data-city-blueprint-mode="house"]').first().click();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    await expect(canvas).toHaveAttribute('data-city-blueprint-lots', String(lotsBefore + 1));
    await expect(page.locator('[data-city-blueprint-snap-info]').first()).toBeVisible({ timeout: 5_000 });

    // Regression P1: edits must survive Stadtplan 2D -> 3D -> Stadtplan 2D mode switch
    await page.locator('[data-atlas-mode-3d]').first().click();
    await expect(page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]').first()).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-atlas-city-blueprint-toggle]').first().click();
    await expect(canvas).toHaveAttribute('data-city-blueprint-lots', String(lotsBefore + 1), { timeout: 15_000 });

    // 8) Mobile 390x844 check: zero horizontal overflow & touch target height >= 44px (incl. layer checkboxes!)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow, 'Mobile 390x844 must have zero horizontal overflow').toBe(false);
    expect((await page.locator('[data-city-blueprint-export-svg]').first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Orte im Reich' }).first().click();
    const layerLabels = page.locator('[data-city-blueprint-panel] aside label');
    const labelCount = await layerLabels.count();
    expect(labelCount).toBe(7);
    for (let i = 0; i < labelCount; i += 1) {
      expect((await layerLabels.nth(i).boundingBox())?.height ?? 0, `Layer label ${i} >= 44px`).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole('button', { name: 'Stadtplan 2D' }).last().click();
    await page.screenshot({ path: testInfo.outputPath('city-blueprint-mobile.png') });

    expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(badResponses, `HTTP >=400: ${badResponses.join(' | ')}`).toEqual([]);
  });

  test('Hierarchy Blueprint Modal (>=44px), DE/EN i18n switch & quality tier cycling with 0 shader errors', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 180_000 : 120_000);
    const shaderErrors: string[] = [];
    const pageErrors: string[] = [];

    await page.setViewportSize({ width: 1440, height: 900 });
    await openTerraConaAtlas3d(page);

    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/MAX_TEXTURE_IMAGE_UNITS|WebGLProgram|SHADER_ERROR|GL_INVALID|GTAO/i.test(text)) {
        shaderErrors.push(text);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1) Open Hierarchy Tree & launch Blueprint Modal via >=44px MapTrifold button
    const layersBtn = page.getByRole('button', { name: 'Ebenen', exact: true });
    await layersBtn.click();
    const drawer = page.getByRole('complementary', { name: 'Welthierarchie und Ebenen' });
    const searchInput = drawer.getByRole('textbox', { name: 'Ebenen durchsuchen' });
    await expect(searchInput).toBeVisible({ timeout: 30_000 });
    await searchInput.fill('Dornell');
    const modalBtn = drawer.locator('[data-terra-cona-open-blueprint-modal="16-dornell"]').first();
    await expect(modalBtn).toBeVisible({ timeout: 20_000 });
    expect((await modalBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await modalBtn.click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible({ timeout: 20_000 });
    await expect(modal.locator('[data-city-blueprint-canvas]')).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden({ timeout: 10_000 });
    await layersBtn.click();

    // 2) Cycle quality tiers (balanced -> lite -> balanced) — avoids redundant high SwiftShader stall on CI
    const presetTrigger = page.locator('[data-atlas-graphics-preset-select]').first();
    for (const tier of ['balanced', 'lite', 'balanced'] as const) {
      await expect(presetTrigger).toBeVisible({ timeout: 30_000 });
      await presetTrigger.click();
      const option = page.locator(`[data-atlas-graphics-preset-option="${tier}"]`);
      await expect(option).toBeVisible({ timeout: 20_000 });
      await option.click({ timeout: 20_000 });
      await expect(presetTrigger).toHaveAttribute('data-atlas-graphics-preset-value', tier, {
        timeout: 30_000,
      });
    }

    // 3) Toggle DE -> EN -> DE and verify Atlas HUD translations
    const langBtn = page.locator('[data-shell-language-switch="desktop"]').first();
    await expect(langBtn).toBeVisible({ timeout: 10_000 });
    await langBtn.click();
    await expect(page.getByRole('button', { name: 'Layers', exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Tools', exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-atlas-city-blueprint-toggle]').first()).toContainText('2D City Plan');
    await expect(presetTrigger).toContainText(/High|Balanced/);
    await langBtn.click();
    await expect(page.getByRole('button', { name: 'Ebenen', exact: true })).toBeVisible({ timeout: 10_000 });

    expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(shaderErrors, `WebGL/shader errors: ${shaderErrors.join(' | ')}`).toEqual([]);
  });
});
