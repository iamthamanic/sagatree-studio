import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { selectAtlasGraphicsPreset, waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

type CameraView = {
  readonly x: number;
  readonly z: number;
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly mode: 'ortho-topdown' | 'diorama-oblique' | 'perspective';
};

type AtlasBridgeState = {
  readonly renderer?: string;
  readonly terraCona?: {
    readonly enabled: boolean;
    readonly mapStyle?: 'political' | 'satellite';
    readonly treeCount?: number;
    readonly instanceCount?: number;
  };
};

type AtlasWindow = Window & {
  __sagatreeAtlas?: {
    getState(): AtlasBridgeState;
    setView(view: Partial<CameraView>, animate?: boolean): void;
  };
};

async function waitFrames(page: Page, count = 8): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function setToolsDrawerExpanded(page: Page, expanded: boolean): Promise<void> {
  const toggle = page.locator('[data-atlas-panel-fold="tools"]');
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  const isExpanded = (await toggle.getAttribute('aria-expanded')) === 'true';
  if (isExpanded !== expanded) {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', String(expanded), { timeout: 10_000 });
  }
}

test('Atlas World-Rules & Solavis-07: impostors, focus rug, Karte sharpness, presets & lighting', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(360_000);

  const consoleErrors: string[] = [];
  const httpErrors: string[] = [];
  let loggedIn = false;

  // Attach strict 0-error listeners before login; allow only pre-login GET /api/whoami 401 probe.
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (!loggedIn && /401\s*\(Unauthorized\)/i.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() < 400) return;
    if (
      !loggedIn &&
      res.status() === 401 &&
      res.request().method() === 'GET' &&
      /\/api\/whoami(?:\?|$)/.test(res.url())
    ) {
      return;
    }
    httpErrors.push(`${res.status()} ${res.url()}`);
  });

  const shotDir = process.env.ATLAS_VISUAL_QA_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (name: string, frames = 8): Promise<void> => {
    if (!shotDir) return;
    await waitFrames(page, frames);
    await page.screenshot({ path: path.join(shotDir, name), timeout: 35_000 });
  };

  const setViewAndWait = async (view: Partial<CameraView>, requireCities = false): Promise<void> => {
    await page.evaluate((v) => {
      (window as AtlasWindow).__sagatreeAtlas?.setView(v, false);
    }, view);
    if (requireCities) {
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const tc = (window as AtlasWindow).__sagatreeAtlas?.getState().terraCona;
              return (tc?.instanceCount ?? 0) > 0;
            }),
          { timeout: 60_000 },
        )
        .toBe(true);
    }
    await waitFrames(page, 10);
  };

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);
  loggedIn = true;

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { projectPublicId: string };

  await page.goto(`/sagas/${encodeURIComponent(saga.projectPublicId)}/world/map`, {
    waitUntil: 'domcontentloaded',
  });
  await waitAtlas3dReady(page);
  await page.mouse.move(10, 10);

  // 1) Genuine graphics switch to `high` (`Hoch`) and continental overview
  await selectAtlasGraphicsPreset(page, 'high');
  await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({
    timeout: 60_000,
  });
  await waitAtlas3dReady(page);
  await setViewAndWait({
    x: 820,
    z: 620,
    span: 780,
    yawRad: 0,
    pitchRad: 1.05,
    mode: 'diorama-oblique',
  });
  await captureShot('01-overview-high.png', 10);

  // 2) Political `Karte` (zero oblique aerial haze, zero trees)
  const karteBtn = page.locator('[data-terra-cona-map-style="political"]');
  await karteBtn.click();
  await expect(karteBtn).toHaveAttribute('aria-pressed', 'true');
  await setViewAndWait({
    x: 820,
    z: 620,
    span: 1260,
    yawRad: 0,
    pitchRad: Math.PI / 2,
    mode: 'ortho-topdown',
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as AtlasWindow).__sagatreeAtlas?.getState().terraCona?.mapStyle),
    )
    .toBe('political');
  await captureShot('02-karte-political.png', 8);

  // 3) Return to `Satellit`, inspect Dornell + Edal See + Silvesse road/bridge + impostors + Focus Rug
  const satBtn = page.locator('[data-terra-cona-map-style="satellite"]');
  await satBtn.click();
  await expect(satBtn).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() =>
      page.evaluate(() => (window as AtlasWindow).__sagatreeAtlas?.getState().terraCona?.mapStyle),
    )
    .toBe('satellite');
  await setViewAndWait(
    { x: 653.6, z: 354.3, span: 185, yawRad: 0.12, pitchRad: 0.72, mode: 'diorama-oblique' },
    true,
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as AtlasWindow).__sagatreeAtlas?.getState().terraCona?.treeCount ?? 0,
        ),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  await captureShot('03-dornell-silvesse-high.png', 10);

  // Near-zoom Focus Rug around Dornell (span < 165 activates Focus Rug)
  await setViewAndWait(
    { x: 690, z: 385, span: 95, yawRad: 0.25, pitchRad: 0.56, mode: 'diorama-oblique' },
    true,
  );
  await captureShot('04-dornell-focus-rug-high.png', 10);

  // 4) Real UI preset switching: `Ausgewogen` & `Sparsam`
  await setViewAndWait(
    { x: 653.6, z: 354.3, span: 185, yawRad: 0.12, pitchRad: 0.72, mode: 'diorama-oblique' },
    true,
  );
  await selectAtlasGraphicsPreset(page, 'balanced');
  await waitAtlas3dReady(page);
  await captureShot('05-dornell-balanced.png', 8);

  await selectAtlasGraphicsPreset(page, 'lite');
  await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.locator('[data-atlas-three-workstation]')).toHaveCount(0);
  await waitAtlas3dReady(page);
  await captureShot('06-dornell-lite.png', 8);

  // Returning from `lite` (native host) remounts Three.js — wait for Three workstation & bridge.
  await selectAtlasGraphicsPreset(page, 'high');
  await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.locator('[data-atlas-native-3d-host]')).toHaveCount(0);
  await waitAtlas3dReady(page);
  await expect
    .poll(() => page.evaluate(() => (window as AtlasWindow).__sagatreeAtlas?.getState().renderer), {
      timeout: 30_000,
    })
    .toBe('three-js');
  await setViewAndWait(
    { x: 653.6, z: 354.3, span: 185, yawRad: 0.12, pitchRad: 0.72, mode: 'diorama-oblique' },
    true,
  );

  // 5) Real UI lighting mode switching: `Abend` -> `Nacht` -> `Tag` (under Welt & Licht tab)
  await setToolsDrawerExpanded(page, true);
  await page.locator('[data-atlas-drawer-tab="world"]').click();
  const eveningBtn = page.locator('[data-atlas-lighting-mode="evening"]');
  await expect(eveningBtn).toBeVisible({ timeout: 15_000 });
  await eveningBtn.click();
  await expect(eveningBtn).toHaveAttribute('aria-pressed', 'true');
  await captureShot('07-dornell-evening.png', 8);

  const nightBtn = page.locator('[data-atlas-lighting-mode="night"]');
  await nightBtn.click();
  await expect(nightBtn).toHaveAttribute('aria-pressed', 'true');
  await captureShot('08-dornell-night.png', 8);

  const dayBtn = page.locator('[data-atlas-lighting-mode="day"]');
  await dayBtn.click();
  await expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
  await setToolsDrawerExpanded(page, false);

  // 6) Final visual comparison gallery (when ATLAS_VISUAL_QA_DIR is set)
  if (shotDir) {
    // Wide Edal See + Raudanor shot on `Hoch` confirms zero floating L0 ocean-bridge trapezoid
    await setViewAndWait({
      x: 653.6,
      z: 365,
      span: 340,
      yawRad: 0.08,
      pitchRad: 0.85,
      mode: 'diorama-oblique',
    });
    await captureShot('09-edal-see.png', 8);

    await setViewAndWait(
      { x: 847.2, z: 762.3, span: 210, yawRad: 0.14, pitchRad: 0.74, mode: 'diorama-oblique' },
      true,
    );
    await captureShot('10-deburis-zinn.png', 8);

    await setViewAndWait(
      { x: 332.8, z: 967.8, span: 220, yawRad: -0.15, pitchRad: 0.74, mode: 'diorama-oblique' },
      true,
    );
    await captureShot('11-palier.png', 8);

    await setViewAndWait(
      { x: 1210.6, z: 1051.6, span: 220, yawRad: -0.22, pitchRad: 0.72, mode: 'diorama-oblique' },
      true,
    );
    await captureShot('12-al-dakar.png', 8);

    await setViewAndWait(
      { x: 1435, z: 655, span: 240, yawRad: 0.12, pitchRad: 0.74, mode: 'diorama-oblique' },
      true,
    );
    await captureShot('13-shima-bay-fusai.png', 8);
  }

  expect(consoleErrors, `unexpected console/page errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  expect(httpErrors, `unexpected HTTP >=400 errors: ${httpErrors.join(' | ')}`).toEqual([]);
});
