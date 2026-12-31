/**
 * E2E Gate: Flicker-free in-place GPU terrain sculpt, giant mountains (> +200 m),
 * live HUD elevation readout, cursor elevation/delta badge, and topographic contour lines.
 *
 * Run with: SAGATREE_BROWSER_E2E_HOST=1 npm run test:e2e -- e2e/atlas-sculpt-mountains-contours.spec.ts
 */
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openTerraConaAtlas3d } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const SHOT_DIR = process.env.SAGATREE_CAPTURE_SCULPT_SHOTS_DIR || '';

type SculptBridge = {
  getState(): {
    readonly contextLost?: boolean;
    readonly camera?: { x: number; z: number; span: number; mode: string };
    readonly terrain?: {
      readonly chunkCount: number;
      readonly chunkDisposeCount?: number;
      readonly liveInPlaceUpdateCount?: number;
    };
  };
  getHeightfieldSummary(): {
    readonly present: boolean;
    readonly maxH: number;
    readonly minH: number;
    readonly chunkCount: number;
    readonly chunkDisposeCount?: number;
    readonly liveInPlaceUpdateCount?: number;
  };
  setView(view: Record<string, unknown>, animate?: boolean): void;
  setQualityPreset?(preset: 'high' | 'balanced' | 'lite'): void;
};

type SculptWindow = Window & { __sagatreeAtlas?: SculptBridge };

async function waitFrames(page: Page, count = 5): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function capture(page: Page, filename: string): Promise<void> {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SHOT_DIR, filename),
    animations: 'disabled',
    timeout: 60_000,
  });
}

test.describe('Atlas — Flicker-free sculpt, giant mountains & contour lines', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('in-place GPU sculpt raises > +200 m mountain with 0 mid-drag chunk disposes, live H readout, badge & contours', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 240_000 : 150_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openTerraConaAtlas3d(page);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const shaderErrors: string[] = [];
    page.on('console', (msg) => {
      const txt = msg.text();
      if (msg.type() === 'error') {
        if (txt.includes('DialogOverlay') && txt.includes('forwardRef')) return;
        consoleErrors.push(txt);
      } else if (/THREE\.WebGLProgram|Shader Error|INVALID_OPERATION|CONTEXT_LOST/i.test(txt)) {
        shaderErrors.push(txt);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await waitFrames(page, 6);

    // Focus Dornell plains in diorama oblique view so ocean, plain, and future mountain are framed cleanly
    await page.evaluate(() => {
      const b = (window as SculptWindow).__sagatreeAtlas;
      b?.setQualityPreset?.('balanced');
      b?.setView(
        { x: 660, z: 365, span: 280, mode: 'diorama-oblique', yawRad: 0.42, pitchRad: 0.56 },
        false,
      );
    });
    await waitFrames(page, 8);

    const canvas = page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    // 1) Verify bottom taskbar shows live elevation `H ... m`
    const coordsEl = page.locator('[data-atlas-hud-coords]');
    await expect(coordsEl).toBeVisible({ timeout: 15_000 });
    await page.mouse.move(box!.x + box!.width * 0.45, box!.y + box!.height * 0.52);
    await waitFrames(page, 3);
    const hudTextPlain = (await coordsEl.textContent()) ?? '';
    expect(hudTextPlain, `expected HUD H readout, got "${hudTextPlain}"`).toMatch(
      /X -?\d+\.\d · Z -?\d+\.\d · H [+-]?\d+ m/,
    );

    // 2) Open Tools drawer -> Terrain Sculpt -> Gebirge preset -> confirm contours toggle pressed
    await page.getByRole('button', { name: 'Werkzeuge', exact: true }).click();
    const heightBtn = page.locator('[data-atlas-3d-tool="height"]');
    await expect(heightBtn).toBeVisible({ timeout: 15_000 });
    await heightBtn.click();
    await page.locator('[data-atlas-sculpt-mode="raise"]').click();

    const mountainPresetBtn = page.locator('[data-atlas-sculpt-strength-preset="mountain"]');
    await expect(mountainPresetBtn).toBeVisible();
    await mountainPresetBtn.click();
    await expect(mountainPresetBtn).toHaveAttribute('aria-pressed', 'true');

    // Widen brush radius so the raised massif reads as a natural broad alpine mountain
    const radiusSlider = page.locator('label', { hasText: 'Radius:' }).locator('input[type="range"]');
    await radiusSlider.fill('160');

    const contoursToggle = page.locator('[data-atlas-sculpt-contours-toggle]');
    await expect(contoursToggle).toBeVisible();
    await expect(contoursToggle).toHaveAttribute('aria-pressed', 'true');

    // Move brush to open ground slightly left of center (so drawer doesn't obscure the peak)
    const targetX = box!.x + box!.width * 0.36;
    const targetY = box!.y + box!.height * 0.54;
    await page.mouse.move(targetX, targetY);
    await waitFrames(page, 6);
    await capture(page, 'before.png');

    // Check cursor badge on hover
    const badge = page.locator('[data-atlas-sculpt-cursor-badge]');
    await expect(badge).toBeVisible({ timeout: 10_000 });

    // Record chunk dispose count BEFORE sustained drag
    const beforeSummary = await page.evaluate(() => {
      const b = (window as SculptWindow).__sagatreeAtlas;
      const st = b?.getState();
      const hf = b?.getHeightfieldSummary();
      return {
        chunkCount: st?.terrain?.chunkCount ?? 0,
        chunkDisposeCount: st?.terrain?.chunkDisposeCount ?? 0,
        liveInPlaceUpdateCount: st?.terrain?.liveInPlaceUpdateCount ?? 0,
        maxH: hf?.maxH ?? 0,
      };
    });
    expect(beforeSummary.chunkCount).toBeGreaterThan(0);

    // 3) Sustained hold on terrain — MUST keep 0 chunk disposes while pointer is DOWN
    await page.mouse.down();
    await expect
      .poll(
        async () => {
          const val = Number((await badge.getAttribute('data-atlas-sculpt-delta')) ?? '0');
          return Number.isFinite(val) ? val : 0;
        },
        { timeout: 15_000, intervals: [150] },
      )
      .toBeGreaterThan(120);
    const midDragBadgeText = (await badge.textContent()) ?? '';
    const midDragDeltaAttr = Number((await badge.getAttribute('data-atlas-sculpt-delta')) ?? '0');
    const midDragHeightAttr = Number((await badge.getAttribute('data-atlas-sculpt-height')) ?? '0');
    await capture(page, 'after-mountain-mid-drag.png');

    // Slight drag while held exercises stepHeightSculptMove interpolation across vertices/chunks
    await page.mouse.move(targetX + 12, targetY - 6, { steps: 4 });
    await waitFrames(page, 4);

    const midDragSummary = await page.evaluate(() => {
      const b = (window as SculptWindow).__sagatreeAtlas;
      const st = b?.getState();
      return {
        chunkDisposeCount: st?.terrain?.chunkDisposeCount ?? 0,
        liveInPlaceUpdateCount: st?.terrain?.liveInPlaceUpdateCount ?? 0,
      };
    });

    expect(
      midDragSummary.chunkDisposeCount,
      'in-place sculpt must cause 0 chunk disposes during active drag',
    ).toBe(beforeSummary.chunkDisposeCount);
    expect(midDragSummary.liveInPlaceUpdateCount).toBeGreaterThan(
      beforeSummary.liveInPlaceUpdateCount,
    );
    expect(midDragBadgeText).toMatch(/Δ \+\d+ m/);
    expect(midDragDeltaAttr).toBeGreaterThan(100);
    expect(midDragHeightAttr).toBeGreaterThan(100);

    // Release pointer -> single commit + SDF/AO/shadow rebake
    await page.mouse.up();
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const b = (window as SculptWindow).__sagatreeAtlas;
            return b?.getHeightfieldSummary().maxH ?? 0;
          }),
        { timeout: 15_000, intervals: [200] },
      )
      .toBeGreaterThan(200);
    await waitFrames(page, 8);

    const afterSummary = await page.evaluate(() => {
      const b = (window as SculptWindow).__sagatreeAtlas;
      const hf = b?.getHeightfieldSummary();
      return {
        present: Boolean(hf?.present),
        maxH: hf?.maxH ?? 0,
        minH: hf?.minH ?? 0,
        contextLost: Boolean(b?.getState().contextLost),
      };
    });
    expect(afterSummary.present).toBe(true);
    expect(afterSummary.contextLost).toBe(false);
    expect(afterSummary.maxH, `expected peak > +200 m, got ${afterSummary.maxH}`).toBeGreaterThan(200);

    // Verify summit elevation appears numerically in bottom taskbar H readout
    await page.mouse.move(targetX, targetY - 12);
    await waitFrames(page, 4);
    const hudTextAfter = (await coordsEl.textContent()) ?? '';
    const hudMatch = hudTextAfter.match(/H ([+-]?\d+) m/);
    expect(hudMatch, `expected numeric HUD H readout, got "${hudTextAfter}"`).not.toBeNull();
    expect(Number(hudMatch![1]), `expected raised HUD elevation > +50 m, got "${hudTextAfter}"`).toBeGreaterThan(50);
    await capture(page, 'after-mountain.png');

    // 4) Toggle contour lines off and capture comparison shot
    await contoursToggle.click();
    await expect(contoursToggle).toHaveAttribute('aria-pressed', 'false');
    await waitFrames(page, 8);
    await capture(page, 'after-contours-off.png');

    // 5) Re-enable contours & verify single-step Undo reverts the entire stroke
    await contoursToggle.click();
    await expect(contoursToggle).toHaveAttribute('aria-pressed', 'true');
    // Move pointer slightly lower on the peak flank (not off the raised massif) for numeric HUD check
    const beforeUndoMaxH = afterSummary.maxH;
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const b = (window as SculptWindow).__sagatreeAtlas;
            return b?.getHeightfieldSummary().maxH ?? 0;
          }),
        { timeout: 10_000, intervals: [150] },
      )
      .toBeLessThan(beforeUndoMaxH - 100);
    expect(consoleErrors, '0 console errors').toEqual([]);
    expect(pageErrors, '0 page errors').toEqual([]);
    expect(shaderErrors, '0 WebGL/shader errors').toEqual([]);
  });
});
