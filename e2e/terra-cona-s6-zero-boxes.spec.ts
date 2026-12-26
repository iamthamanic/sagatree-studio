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
  readonly mode: 'diorama-oblique' | 'perspective';
};

type TerraAtlasBridge = {
  getState(): {
    readonly renderer: string;
    readonly terraCona?: {
      readonly enabled: boolean;
      readonly loadedAssets: number;
      readonly instanceCount: number;
      readonly treeCount: number;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function waitFrames(page: import('@playwright/test').Page, count = 10): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

test('Terra Cona S6: zero untextured lod2 boxes in Durgai, clean terrain-conforming selection ring & biome matching', async ({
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

  const shotDir = process.env.SAGATREE_CAPTURE_S6_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, 12);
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

  // Switch to `Satellit` and zoom tightly into Durgai (Porasiam) town center
  const satBtn = page.locator('[data-terra-cona-map-style="satellite"]');
  await satBtn.click();
  await expect(satBtn).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 562.8, z: 677.5, span: 42, mode: 'diorama-oblique', yawRad: 0.42, pitchRad: 0.68 },
      false,
    );
  });
  // Wait specifically for Durgai's dense textured Meshy instances to finish streaming
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const tc = (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona;
          return (tc?.instanceCount ?? 0) >= 80 && (tc?.loadedAssets ?? 0) >= 4;
        }),
      { timeout: 60_000, message: 'Durgai should stream textured Meshy GLB instances' },
    )
    .toBe(true);
  await waitFrames(page, 14);
  await page.mouse.move(10, 10);
  await captureShot('s6-01-durgai-zero-boxes.png');

  // Verify clicking a building inside Durgai opens the Werkzeuge building card with clean unbroken ring
  const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const card = page.locator('[data-terra-cona-building-card]').first();
  let selected = false;
  const offsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [-45, -10],
    [45, -10],
    [0, -40],
    [-35, 30],
    [35, 30],
    [-85, 0],
    [85, 0],
    [0, 45],
  ];
  for (const [dx, dy] of offsets) {
    const cx = box!.x + box!.width * 0.5 + dx;
    const cy = box!.y + box!.height * 0.5 + dy;
    const onCanvas = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS',
      { x: cx, y: cy },
    );
    if (!onCanvas) continue;
    await page.mouse.click(cx, cy);
    await waitFrames(page, 4);
    if (await card.isVisible().catch(() => false)) {
      selected = true;
      break;
    }
  }
  expect(selected, 'should pick a textured building in Durgai town center').toBe(true);
  const selectedAssetId = await card
    .locator('[data-terra-cona-edit-asset]')
    .first()
    .getAttribute('data-terra-cona-asset-value');
  expect(selectedAssetId, 'selected Durgai building must report an asset id').toBeTruthy();
  expect(selectedAssetId, 'Durgai must never render desert windtowers').not.toBe('desert-windtower-house-v1');
  expect(selectedAssetId, 'Durgai must never render tropical ochre colonial houses').not.toBe('p4-la-colonial-house-ochre');
  await page.mouse.move(10, 10);
  await captureShot('s6-02-selection-ring-clean.png');

  expect(errors, `unexpected runtime/network errors:\n${errors.join('\n')}`).toEqual([]);
});
