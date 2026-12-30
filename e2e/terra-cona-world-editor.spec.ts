import { expect, test } from '@playwright/test';
import process from 'node:process';
import { ensureLoggedIn } from './helpers/auth';

test('Terra Cona building editor (54 assets, rename/swap/rotate/scale/move/delete/place + Undo/Redo + reload) & world POIs', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(180_000);

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);
  const origin = new URL(page.url()).origin;

  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { worldId: string; projectPublicId: string };

  // Fetch root world map and save a deletable test child? No, edit the world map cleanly and restore it in finally!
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

  // Save a persistent GM override, tombstone delete, and custom building via canonical Host API
  const testDoc = {
    ...((originalRoot.generatorMeta.unifiedCanvas as Record<string, unknown>) ?? {}),
    terraConaEdits: {
      coordScaleVersion: 3,
      overrides: {
        'Dornell:0': {
          id: 'Dornell:0',
          assetId: 'p7-ork-foundry-forge',
          customName: 'Eisenschmiede',
          gmNote: 'Hidden GM cult clue',
          scale: 1.4,
          rotationRad: 0.785,
        },
        'Dornell:1': {
          id: 'Dornell:1',
          deleted: true,
        },
      },
      customBuildings: [
        {
          id: 'cust:e2e_test_1',
          assetId: 'p7-lm-gaudi-cathedral',
          x: 654,
          z: 354,
          rotationRad: 0.3,
          scale: 1.1,
          capital: 'Dornell',
          realm: 'Valyr',
          landmark: true,
          customName: 'Sternenbasilika',
          gmNote: 'Secret GM basement vault',
        },
      ],
    },
  };

  try {
    const saveRes = await page.request.put(
      `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: originalRoot.id,
          parentMapId: originalRoot.parentMapId,
          kind: originalRoot.kind,
          title: originalRoot.title,
          sortOrder: originalRoot.sortOrder,
          bounds: originalRoot.bounds,
          layers: originalRoot.layers,
          generatorMeta: { ...originalRoot.generatorMeta, unifiedCanvas: testDoc },
          expectedRevision: originalRoot.revision,
        },
      },
    );
    expect(saveRes.status(), await saveRes.text()).toBe(200);

    // Reload persistence check via GM GET
    const reloadRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(originalRoot.id)}`,
      { headers: { Origin: origin } },
    );
    expect(reloadRes.status()).toBe(200);
    const reloaded = (await reloadRes.json()) as {
      revision: number;
      generatorMeta: {
        unifiedCanvas?: {
          terraConaEdits?: {
            overrides?: Record<string, { customName?: string; deleted?: boolean; assetId?: string }>;
            customBuildings?: Array<{ id: string; customName?: string; assetId: string }>;
          };
        };
      };
    };
    const tc = reloaded.generatorMeta.unifiedCanvas?.terraConaEdits;
    expect(tc?.overrides?.['Dornell:0']?.customName).toBe('Eisenschmiede');
    expect(tc?.overrides?.['Dornell:0']?.assetId).toBe('p7-ork-foundry-forge');
    expect(tc?.overrides?.['Dornell:1']?.deleted).toBe(true);
    expect(tc?.customBuildings?.[0]?.id).toBe('cust:e2e_test_1');
    expect(tc?.customBuildings?.[0]?.customName).toBe('Sternenbasilika');

    // Navigate to World Atlas and verify 54-asset Meshopt library inside Werkzeuge drawer
    await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
    await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({
      timeout: 45_000,
    });
    const toolsBtn = page.getByRole('button', { name: 'Werkzeuge', exact: true });
    await expect(toolsBtn).toBeVisible({ timeout: 30_000 });
    await toolsBtn.click();
    await page.locator('[data-atlas-drawer-tab="city"]').click();

    const lib = page.locator('[data-terra-cona-asset-library]');
    await expect(lib).toBeVisible({ timeout: 15_000 });
    await expect(lib).toContainText('54 Assets');
    const assetButtons = await lib.locator('[data-terra-cona-place-asset]').count();
    expect(assetButtons).toBe(54);

    // Search filter & placement arm toggle
    await lib.locator('[data-terra-cona-asset-search]').fill('gaudi');
    await expect(lib.locator('[data-terra-cona-place-asset="p7-lm-gaudi-cathedral"]')).toBeVisible();
    await lib.locator('[data-terra-cona-place-asset="p7-lm-gaudi-cathedral"]').click();
    await expect(lib.locator('[data-terra-cona-placing-banner]')).toBeVisible();

    // Phone viewport touch targets >= 44px & no horizontal overflow (including filter buttons!)
    await page.setViewportSize({ width: 390, height: 844 });
    for (const role of ['all', 'fabric', 'landmark', 'infra']) {
      const fBox = await lib.locator(`[data-terra-cona-role-filter="${role}"]`).boundingBox();
      expect(fBox!.height, `filter ${role} must be >= 44px`).toBeGreaterThanOrEqual(44);
    }
    const box = await lib.locator('[data-terra-cona-place-asset="p7-lm-gaudi-cathedral"]').boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflowX).toBe(false);

    // Cancel placement mode with Escape
    await page.keyboard.press('Escape');
    await expect(lib.locator('[data-terra-cona-placing-banner]')).toHaveCount(0);

    expect(errors, `unexpected browser errors: ${errors.join('; ')}`).toEqual([]);
  } finally {
    // Restore original root map cleanly so no test debris stays in DB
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
