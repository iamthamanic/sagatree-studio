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
      readonly visibleCities: number;
      readonly instanceCount: number;
      readonly treeCount?: number;
      readonly lod: string;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
  setQualityPreset?(preset: 'high' | 'balanced' | 'lite'): void;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function waitFrames(page: import('@playwright/test').Page, count = 4): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

test('Terra Cona S1: expanded 3D ocean relief, live height raise island, biome paint & reload persistence', async ({
  page,
}, testInfo) => {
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

  const shotDir = process.env.SAGATREE_CAPTURE_S1_SHOTS_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const captureShot = async (filename: string) => {
    const outPath = shotDir ? path.join(shotDir, filename) : testInfo.outputPath(filename);
    await page.screenshot({ path: outPath, timeout: 30_000 });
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

  // Snapshot root world map for clean restoration in finally
  const mapsRes = await page.request.get(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`,
    { headers: { Origin: origin } },
  );
  expect(mapsRes.status()).toBe(200);
  const mapsBody = (await mapsRes.json()) as {
    maps: Array<{ id: string; parentMapId: string | null }>;
  };
  const rootSummary = mapsBody.maps.find((m) => m.parentMapId === null) ?? mapsBody.maps[0];
  expect(rootSummary).toBeDefined();

  const rootGetRes = await page.request.get(
    `/api/v1/worlds/atlas/maps/${encodeURIComponent(rootSummary!.id)}`,
    { headers: { Origin: origin } },
  );
  expect(rootGetRes.status()).toBe(200);
  const originalRoot = (await rootGetRes.json()) as {
    id: string;
    parentMapId: string | null;
    kind: string;
    title: string;
    sortOrder: number;
    bounds: unknown;
    layers: unknown;
    generatorMeta: Record<string, unknown>;
    revision: number;
  };
  const originalMetaJson = JSON.stringify(originalRoot.generatorMeta);

  try {
    await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
    const surface3d = page.locator('[data-atlas-surface-mode="3d"]');
    await expect(surface3d.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({
      timeout: 60_000,
    });
    if (!(await surface3d.count())) {
      await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
    }
    await waitAtlas3dReady(page);
    await waitFrames(page, 6);

    // 1) Wide world overview in expanded 3D ocean (continent fills ~65% of canvas, zero baked 2D poster)
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setQualityPreset?.('high');
      b?.setView(
        { x: 500, z: 500, span: 560, mode: 'diorama-oblique', yawRad: 0.25, pitchRad: 0.92 },
        false,
      );
    });
    await waitFrames(page, 8);
    await captureShot('s1-01-world-ocean-relief.png');

    // Verify camera allows zooming out past legacy 2400 limit on expanded 3400x3400 world
    const wideSpan = await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView({ x: 500, z: 500, span: 2800 }, false);
      return b?.getState().camera.span ?? 0;
    });
    expect(wideSpan).toBeGreaterThanOrEqual(2700);

    // 2) Dramatic 3D mountain/volcano relief (Ledir/Fusai massif)
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: 675, z: 365, span: 240, mode: 'diorama-oblique', yawRad: 0.55, pitchRad: 0.72 },
        false,
      );
    });
    await waitFrames(page, 8);
    await captureShot('s1-02-mountains-volcano-3d.png');

    // 3) Dornell close-up: pure PBR ground + stylized multi-part 3D trees
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: 421.7, z: 152.3, span: 52, mode: 'diorama-oblique', yawRad: 0.45, pitchRad: 0.68 },
        false,
      );
    });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const st = (window as TerraAtlasWindow).__sagatreeAtlas?.getState();
            return (st?.terraCona?.visibleCities ?? 0) > 0 && (st?.terraCona?.instanceCount ?? 0) > 0;
          }),
        { timeout: 30_000 },
      )
      .toBe(true);
    await page.waitForTimeout(800);
    await waitFrames(page, 8);
    await captureShot('s1-03-dornell-trees-pbr.png');

    // 4) Live sculpt a NEW island out of deep west ocean (-350, 480) + paint sand biome
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: -350, z: 480, span: 420, mode: 'ortho-topdown', yawRad: 0, pitchRad: Math.PI / 2 },
        false,
      );
    });
    await waitFrames(page, 6);

    const toolsBtn = page.getByRole('button', { name: 'Werkzeuge', exact: true });
    await toolsBtn.click();
    const heightToolBtn = page.locator('[data-atlas-3d-tool="height"]');
    await expect(heightToolBtn).toBeVisible({ timeout: 15_000 });
    await heightToolBtn.click();
    await page.locator('[data-atlas-sculpt-mode="raise"]').click();

    // Widen radius slider to large world brush so island is bold & visible
    const radiusSlider = page.locator('label', { hasText: 'Radius:' }).locator('input[type="range"]');
    await radiusSlider.fill('240');
    const strengthSlider = page.locator('label', { hasText: 'Stärke:' }).locator('input[type="range"]');
    await strengthSlider.fill('10');

    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.42;
    const cy = box!.y + box!.height * 0.5;

    for (let i = 0; i < 6; i += 1) {
      await page.mouse.move(cx + (i - 2) * 4, cy + (i % 2) * 4);
      await page.mouse.down();
      await page.mouse.move(cx + 8, cy + 4, { steps: 3 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    }

    // Paint sand biome onto the freshly raised island
    await page.locator('[data-atlas-3d-tool="biome"]').click();
    await page.locator('[data-atlas-biome-mode="mask"]').click();
    await page.locator('[data-atlas-biome-mask-btn="sand"]').click();
    const bioRadiusSlider = page.locator('label', { hasText: 'Biom-Radius:' }).locator('input[type="range"]');
    await bioRadiusSlider.fill('220');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 12, cy + 6, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(200);

    // Close drawer for clean oblique visual inspection screenshot of raised island + biome
    await toolsBtn.click();
    const saveBtn = page.locator('[data-atlas-explicit-save]');
    if (await saveBtn.isVisible().catch(() => false)) {
      await saveBtn.click();
    }
    await page.evaluate(() => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      b?.setView(
        { x: -350, z: 480, span: 360, mode: 'diorama-oblique', yawRad: 0.4, pitchRad: 0.72 },
        false,
      );
    });
    await waitFrames(page, 10);
    await captureShot('s1-04-sculpted-island-biome.png');

    // Wait for autosave PUT and assert persistence in SQLite
    await expect
      .poll(
        async () => {
          const r = await page.request.get(
            `/api/v1/worlds/atlas/maps/${encodeURIComponent(originalRoot.id)}`,
            { headers: { Origin: origin } },
          );
          if (!r.ok()) return { ok: false, maxDelta: 0, hasBiome: false };
          const body = (await r.json()) as {
            generatorMeta?: {
              unifiedCanvas?: {
                heightfield?: {
                  deltaMode?: boolean;
                  heights?: number[];
                  biomeMask?: number[];
                };
              };
            };
          };
          const hf = body.generatorMeta?.unifiedCanvas?.heightfield;
          const maxDelta = Math.max(0, ...(hf?.heights ?? [0]));
          const hasBiome = (hf?.biomeMask ?? []).some((c) => c > 0);
          return { ok: hf?.deltaMode === true && maxDelta > 10 && hasBiome, maxDelta, hasBiome };
        },
        { timeout: 25_000, intervals: [500, 1000, 1500] },
      )
      .toMatchObject({ ok: true });

    // Reload persistence proof
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitAtlas3dReady(page);
    const afterReload = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(originalRoot.id)}`,
      { headers: { Origin: origin } },
    );
    expect(afterReload.status()).toBe(200);
    const reloadedBody = (await afterReload.json()) as {
      generatorMeta?: {
        unifiedCanvas?: {
          heightfield?: {
            deltaMode?: boolean;
            heights?: number[];
            biomeMask?: number[];
          };
        };
      };
    };
    const rHf = reloadedBody.generatorMeta?.unifiedCanvas?.heightfield;
    expect(rHf?.deltaMode).toBe(true);
    expect(Math.max(0, ...(rHf?.heights ?? [0]))).toBeGreaterThan(10);
    expect((rHf?.biomeMask ?? []).some((c) => c > 0)).toBe(true);

    expect(errors, `unexpected browser errors: ${errors.join('; ')}`).toEqual([]);
  } finally {
    const curGet = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(originalRoot.id)}`,
      { headers: { Origin: origin } },
    );
    if (curGet.ok()) {
      const cur = (await curGet.json()) as { revision: number };
      await page.request.put(`/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`, {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: originalRoot.id,
          parentMapId: originalRoot.parentMapId,
          kind: originalRoot.kind,
          title: originalRoot.title,
          sortOrder: originalRoot.sortOrder,
          bounds: originalRoot.bounds,
          layers: originalRoot.layers,
          generatorMeta: JSON.parse(originalMetaJson),
          expectedRevision: cur.revision,
        },
      });
    }
  }
});
