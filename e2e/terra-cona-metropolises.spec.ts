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
    readonly presetId?: string;
    readonly camera: CameraView;
    readonly terraCona?: {
      readonly enabled: boolean;
      readonly visibleCities: number;
      readonly instanceCount: number;
      readonly roadCount: number;
      readonly treeCount: number;
      readonly loadedAssets: number;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
  setPreset?(presetId: 'lite' | 'balanced' | 'high'): void;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function waitFrames(page: import('@playwright/test').Page, count = 2): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function waitForCityInstances(
  page: import('@playwright/test').Page,
  minInstances: number,
  timeoutMs = 25_000,
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let count = 0;
  while (Date.now() < deadline) {
    count = await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      return b?.getState().terraCona?.instanceCount ?? 0;
    });
    if (count >= minInstances) return count;
    await waitFrames(page, 4);
  }
  return count;
}

test('Terra Cona S3: dense organic 3D metropolises (Dornell, Uson, Shima Bay, Biton Axa) + picking', async ({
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

  const shotDir = process.env.SAGATREE_CAPTURE_S3_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, 2);
    await page.screenshot({ path: path.join(shotDir, name), timeout: 30_000, animations: 'disabled' });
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

  // Canonical capitals + oblique establishing angles matching reference sheets
  // (S6: thresholds reflect honestly-counted 100%-textured Meshy game+lod1 instances, zero untextured lod2 boxes)
  const capitals = [
    { name: 'Dornell', x: 653.64, z: 354.28, span: 124, yaw: 0.35, pitch: 0.78, shot: 's3-01-dornell-metropolis.png', min: 130 },
    { name: 'Dornell Closeup', x: 653.64, z: 354.28, span: 50, yaw: 0.4, pitch: 0.72, shot: 's3-01b-dornell-closeup.png', min: 130 },
    { name: 'Uson', x: 801.97, z: 1051.85, span: 124, yaw: -0.45, pitch: 0.76, shot: 's3-02-uson-metropolis.png', min: 130 },
    { name: 'Shima Bay', x: 1445.38, z: 695.26, span: 102, yaw: 0.55, pitch: 0.72, shot: 's3-03-shima-bay-metropolis.png', min: 100 },
    { name: 'Biton Axa', x: 938.68, z: 657.15, span: 113, yaw: -0.35, pitch: 0.72, shot: 's3-04-biton-axa-metropolis.png', min: 120 },
  ] as const;

  for (const cap of capitals) {
    await page.evaluate((c) => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: c.x, z: c.z, span: c.span, mode: 'diorama-oblique', yawRad: c.yaw, pitchRad: c.pitch },
        false,
      );
    }, cap);
    await waitFrames(page, 3);
    const count = await waitForCityInstances(page, cap.min, 35_000);
    expect(count, `${cap.name} must render dense metropolis instances`).toBeGreaterThanOrEqual(cap.min);
    await captureShot(cap.shot);
  }

  // Confirm bounded LRU GLB cache prevents unbounded VRAM buildup across continents
  // (S6 MAX_CACHED_ASSETS = 28 + live in-use lod1 world sites naturally hold ~24–38 active cache keys).
  const loadedAssets = await page.evaluate(
    () => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona?.loadedAssets ?? 0,
  );
  expect(loadedAssets, `LRU cache should stay bounded, got ${loadedAssets}`).toBeLessThanOrEqual(42);

  // Verify picking via Ebenen hierarchy selects a building inside the dense metropolis & opens Werkzeuge
  const layersBtn = page.locator('[data-atlas-panel-fold="layers"]');
  if ((await layersBtn.getAttribute('aria-expanded')) !== 'true') {
    await layersBtn.click();
  }
  const tree = page.locator('[data-terra-cona-hierarchy-tree]');
  await expect(tree).toBeVisible();
  await tree.locator('[data-terra-cona-tree-toggle="tc-realm-19"]').click(); // Warnock
  await tree.locator('[data-terra-cona-tree-toggle="tc-capital-19"]').click(); // Biton Axa
  const firstBldg = tree.locator('[data-terra-cona-tree-building^="Biton Axa:"]').first();
  await expect(firstBldg).toBeVisible();
  await firstBldg.click();
  await waitFrames(page, 6);
  await expect(page.locator('#atlas-tools-drawer')).toBeVisible();

  expect(errors).toEqual([]);
});
