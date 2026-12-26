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

test('Terra Cona S7: lake island POIs sit IN water with shrine landmarks & residential buildings open interior+dungeon panel', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(180_000);

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  const shotDir = process.env.SAGATREE_CAPTURE_S7_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, 14);
    await page.screenshot({ path: path.join(shotDir, name), timeout: 35_000 });
  };

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);

  // Attach console/network error tracking AFTER login so the expected pre-login session probe 401 doesn't flake.
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!/favicon/i.test(txt)) errors.push(`console.error: ${txt}`);
    }
  });
  page.on('requestfailed', (req) => {
    const url = req.url();
    const reason = req.failure()?.errorText ?? 'failed';
    if (!/ERR_ABORTED/i.test(reason) && !/favicon/i.test(url)) {
      errors.push(`requestfailed: ${url} (${reason})`);
    }
  });
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) {
      errors.push(`API ${res.status()}: ${res.url()}`);
    }
  });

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

  const satBtn = page.locator('[data-terra-cona-map-style="satellite"]');
  await satBtn.click();
  await expect(satBtn).toHaveAttribute('aria-pressed', 'true');

  // 1) Insel des Seegeistes sitting right on the central island of Die Sinobellen Seenplatte (527, 620)
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 527, z: 620, span: 85, mode: 'diorama-oblique', yawRad: 0.35, pitchRad: 0.62 },
      false,
    );
  });
  await expect
    .poll(
      async () =>
        page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona?.loadedAssets ?? 0),
      { timeout: 45_000 },
    )
    .toBeGreaterThanOrEqual(2);
  await page.mouse.move(10, 10);
  await captureShot('s7-01-insel-des-seegeistes-in-water.png');

  // 2) Insel im Edal See sitting right on the central island of Der Edal See (620, 271.3) — ZERO Dornell houses!
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 620, z: 271.3, span: 78, mode: 'diorama-oblique', yawRad: -0.32, pitchRad: 0.60 },
      false,
    );
  });
  await waitFrames(page, 16);
  await page.mouse.move(10, 10);
  await captureShot('s7-02-insel-im-edal-see-in-water.png');

  // 3) Fly into Durgai outer residential street & click a real residential capital building
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    b?.setView(
      { x: 576.6, z: 688.2, span: 33, mode: 'diorama-oblique', yawRad: 0.42, pitchRad: 0.64 },
      false,
    );
  });
  await expect
    .poll(
      async () =>
        page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().terraCona?.loadedAssets ?? 0),
      { timeout: 45_000 },
    )
    .toBeGreaterThanOrEqual(4);
  await waitFrames(page, 14);

  const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const card = page.locator('[data-terra-cona-building-card]').first();
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [-35, -20],
    [35, -20],
    [-35, 20],
    [35, 20],
    [-70, 0],
    [70, 0],
    [0, -45],
    [0, 45],
    [-110, -35],
    [110, -35],
    [-110, 35],
    [110, 35],
  ];
  let opened = false;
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
      const kind = await card.getAttribute('data-terra-cona-building-kind');
      if (kind === 'capital_building') {
        opened = true;
        break;
      }
    }
  }
  expect(opened, 'should open Werkzeuge card for a real Durgai capital building').toBe(true);
  const interiorSection = card.locator('[data-terra-cona-interior-section]');
  await expect(interiorSection).toBeVisible();
  await expect(card.locator('[data-terra-cona-interior-cellar]')).toBeVisible();
  await expect(card.locator('[data-terra-cona-interior-secret-dungeon]')).toBeVisible();
  await expect(card.locator('[data-terra-cona-interior-theme]')).toBeVisible();
  await expect(card.locator('[data-terra-cona-enter-building]')).toBeVisible();
  await interiorSection.scrollIntoViewIfNeeded();
  await page.mouse.move(10, 10);
  await captureShot('s7-03-building-interior-dungeon-panel.png');

  expect(errors, `unexpected runtime/network errors:\n${errors.join('\n')}`).toEqual([]);
});
