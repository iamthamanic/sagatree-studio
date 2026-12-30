import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

type CameraView = {
  readonly x: number;
  readonly z: number;
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly mode: 'ortho-topdown' | 'diorama-oblique' | 'perspective';
};

type TerraAtlasBridge = {
  getState(): {
    readonly renderer: string;
    readonly styleMode?: string;
    readonly terraCona?: {
      readonly enabled: boolean;
      readonly mapStyle?: 'political' | 'satellite';
      readonly treeCount?: number;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function waitFrames(page: import('@playwright/test').Page, count = 8): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

test('Terra Cona S5: Radix graphics Select, smooth 1024px Karte, PBR mountains/rivers/forests', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(180_000);

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      errors.push(`API ${res.status()}: ${res.url()}`);
    }
  });

  const shotDir = process.env.SAGATREE_CAPTURE_S5_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(shotDir, name), timeout: 35_000 });
  };

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { worldId: string; projectPublicId: string };

  await page.goto(`/sagas/${encodeURIComponent(saga.projectPublicId)}/world/map`, {
    waitUntil: 'domcontentloaded',
  });
  await waitAtlas3dReady(page);

  // 1) Verify Radix `<Select>` replaces broken native `<select>` cleanly (h-9 = 36px on desktop)
  const trigger = page.locator('[data-atlas-graphics-preset-select]').first();
  await expect(trigger).toBeVisible({ timeout: 20_000 });
  const box = await trigger.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height, 'desktop Radix SelectTrigger should be compact h-9 (36px)').toBeGreaterThanOrEqual(34);
  expect(box!.height, 'desktop Radix SelectTrigger must not blow up like native select').toBeLessThanOrEqual(44);
  await trigger.click();
  await expect(page.locator('[data-atlas-graphics-preset-option="balanced"]').first()).toBeVisible();
  await expect(page.locator('[data-atlas-graphics-preset-option="high"]').first()).toBeVisible();
  await expect(page.locator('[data-atlas-graphics-preset-option="lite"]').first()).toBeVisible();
  await captureShot('s5-01-toolbar-select-dropdown.png');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();

  // 2) Confirm PBR default via Werkzeuge drawer UI (Welt & Licht tab) + smooth 1024px anti-aliased `Karte` overview
  const toolsFold = page.locator('[data-atlas-panel-fold="tools"]');
  await toolsFold.click();
  await page.locator('[data-atlas-drawer-tab="world"]').click();
  await expect(page.locator('[data-atlas-style-mode="pbr"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-atlas-style-mode="cel"]')).toHaveAttribute('aria-pressed', 'false');
  await toolsFold.click();
  const karteBtn = page.locator('[data-terra-cona-map-style="political"]');
  await karteBtn.click();
  await expect(karteBtn).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 775, z: 775, span: 1060, mode: 'ortho-topdown', yawRad: 0, pitchRad: Math.PI / 2 },
      false,
    );
  });
  await page.mouse.move(10, 10);
  await captureShot('s5-02-karte-smooth-overview.png');

  // 3) `Satellit` oblique zoom on Edal See (lake + island), Die Silvesse (carved river), ridges & regional forests
  const satBtn = page.locator('[data-terra-cona-map-style="satellite"]');
  await satBtn.click();
  await expect(satBtn).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 617, z: 287, span: 295, mode: 'diorama-oblique', yawRad: 0.42, pitchRad: 0.62 },
      false,
    );
  });
  await expect
    .poll(
      async () =>
        page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona?.treeCount ?? 0),
      { timeout: 30_000, message: 'regional forests + city trees should mount in satellite zoom' },
    )
    .toBeGreaterThan(80);
  await page.mouse.move(10, 10);
  await captureShot('s5-03-satellit-mountains-river-forest.png');

  // 4) Extra mountain ridge check (Alpalan Gebirge + coastline + Raudanor badge clearance)
  if (shotDir) {
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: 380, z: 349, span: 357, mode: 'diorama-oblique', yawRad: -0.35, pitchRad: 0.56 },
        false,
      );
    });
    await captureShot('s5-03b-satellit-alpalan-peaks.png');
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: 1132, z: 574, span: 326, mode: 'diorama-oblique', yawRad: 0.35, pitchRad: 0.56 },
        false,
      );
    });
    await captureShot('s8-01-tomarak-no-snow.png');
  }

  expect(errors, `unexpected runtime/network errors:\n${errors.join('\n')}`).toEqual([]);
});
