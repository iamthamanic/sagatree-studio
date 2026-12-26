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
    readonly camera: CameraView;
    readonly terraCona?: {
      readonly enabled: boolean;
      readonly mapStyle?: 'political' | 'satellite';
      readonly visibleCities: number;
      readonly instanceCount: number;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
  setTerraConaMapStyle?(style: 'political' | 'satellite'): void;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function waitFrames(page: import('@playwright/test').Page, count = 6): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

test('Terra Cona S2: Karte↔Satellit toggle, 23 stable country labels, region capitals/geo & expandable Ebenen tree', async ({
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

  const shotDir = process.env.SAGATREE_CAPTURE_S2_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(shotDir, name), timeout: 30_000 });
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

  // Confirm top-left Karte/Satellit toggle sits cleanly separated from camera angle
  const karteBtn = page.locator('[data-terra-cona-map-style="political"]');
  const satBtn = page.locator('[data-terra-cona-map-style="satellite"]');
  await expect(karteBtn).toBeVisible({ timeout: 20_000 });
  await expect(satBtn).toBeVisible();
  await expect(page.locator('[data-atlas-camera-mode="ortho-topdown"]')).toHaveText('Draufsicht');

  // Frame full continent tightly in top-down overview so all 23 countries pop cleanly
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 775, z: 775, span: 1060, mode: 'ortho-topdown', yawRad: 0, pitchRad: Math.PI / 2 },
      false,
    );
  });
  await waitFrames(page, 8);

  // 1. Switch to Karte (political) mode & assert ALL 23 country labels visible simultaneously (incl. Kostalan)
  await karteBtn.click();
  await expect(karteBtn).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(10, 10); // Move pointer off button so screenshot shows active Cyan state
  await waitFrames(page, 8);
  const stateCounts = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-terra-cona-label-kind="state"]')];
    const names = nodes.map((el) => el.getAttribute('data-terra-cona-label') || '');
    return {
      count: nodes.length,
      hasKostalan: names.includes('Kostalan'),
      hasValyr: names.includes('Valyr'),
      mapStyle: (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona?.mapStyle,
    };
  });
  expect(stateCounts.mapStyle).toBe('political');
  expect(stateCounts.count).toBe(23);
  expect(stateCounts.hasKostalan).toBe(true);
  expect(stateCounts.hasValyr).toBe(true);
  await captureShot('s2-01-world-karte-mode.png');

  // 2. Switch back to Satellit (3D relief) mode
  await satBtn.click();
  await expect(satBtn).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(10, 10);
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 775, z: 775, span: 1060, mode: 'diorama-oblique', yawRad: 0.25, pitchRad: 0.95 },
      false,
    );
  });
  await waitFrames(page, 10);
  await captureShot('s2-02-world-satellit-mode.png');

  // 3. Region tier: capitals + geography labels visible simultaneously
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 651, z: 403, span: 558, mode: 'diorama-oblique', yawRad: 0.15, pitchRad: 0.9 },
      false,
    );
  });
  await waitFrames(page, 10);
  const regionLabels = await page.evaluate(() => ({
    capitals: document.querySelectorAll('[data-terra-cona-label-kind="capital"]').length,
    geo: document.querySelectorAll('[data-terra-cona-label-kind="geography"]').length,
  }));
  expect(regionLabels.capitals).toBeGreaterThanOrEqual(4);
  expect(regionLabels.geo).toBeGreaterThanOrEqual(3);
  await captureShot('s2-03-region-capitals-geo.png');

  // 4. Expandable Ebenen hierarchy tree: Terra Cona -> Valyr -> Dornell -> Building -> click selects in Werkzeuge
  const layersBtn = page.locator('[data-atlas-panel-fold="layers"]');
  if ((await layersBtn.getAttribute('aria-expanded')) !== 'true') {
    await layersBtn.click();
  }
  const tree = page.locator('[data-terra-cona-hierarchy-tree]');
  await expect(tree).toBeVisible();
  await expect(tree.locator('[data-terra-cona-tree-realm]')).toHaveCount(23);

  await tree.locator('[data-terra-cona-tree-toggle="tc-realm-16"]').click();
  await tree.locator('[data-terra-cona-tree-toggle="tc-capital-16"]').click();
  const firstBldg = tree.locator('[data-terra-cona-tree-building^="Dornell:"]').first();
  await expect(firstBldg).toBeVisible();
  await captureShot('s2-04-ebenen-hierarchy-tree.png');

  await firstBldg.click();
  await waitFrames(page, 8);
  await expect(page.locator('#atlas-tools-drawer')).toBeVisible();
  expect(errors).toEqual([]);
});
