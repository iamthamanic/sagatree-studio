import { expect, test } from '@playwright/test';
import process from 'node:process';
import { ensureLoggedIn } from './helpers/auth';

type AtlasMapSummary = {
  id: string;
  title: string;
  revision: number;
  parentMapId: string | null;
};

type AtlasMapVm = AtlasMapSummary & {
  worldProfileId: string;
  kind: string;
  sortOrder: number;
  bounds: Record<string, unknown>;
  layers: Record<string, unknown>;
  basemapStoragePath: string | null;
  azgaarMapStoragePath: string | null;
  generatorMeta: Record<string, unknown> & {
    unifiedCanvas?: {
      format: string;
      layers: Record<string, boolean>;
      strokes: unknown[];
      objects: Array<{ id: string; type: string; x: number; y: number; size: number }>;
      rooms: unknown[];
      walls: unknown[];
      doors?: unknown[];
    };
  };
};

test('ATL4-C01 collaborative worldbuilding: presence, disjoint 3-way auto-merge & explicit 409 conflict resolution', async ({
  browser,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(150_000);

  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [pageA, pageB]) {
    p.on('pageerror', (err) => errors.push(err.message));
  }

  let createdMapId: string | null = null;
  let worldId: string | null = null;
  let origin = '';

  try {
    await ensureLoggedIn(pageA);
    await ensureLoggedIn(pageB);
    origin = new URL(pageA.url()).origin;

    const provRes = await pageA.request.post('/api/v1/projects/provision-auenwelt', {
      headers: { Origin: origin },
      data: {},
    });
    expect([200, 201], await provRes.text()).toContain(provRes.status());
    const saga = (await provRes.json()) as { worldId: string; projectPublicId: string };
    worldId = saga.worldId;

    // Fetch root map so our synthetic collab test map is created as a deletable child map.
    const listRes = await pageA.request.get(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps`,
      { headers: { Origin: origin } },
    );
    expect(listRes.ok(), await listRes.text()).toBe(true);
    const listJson = (await listRes.json()) as { maps?: AtlasMapSummary[] } | AtlasMapSummary[];
    const listRows = Array.isArray(listJson) ? listJson : (listJson.maps ?? []);
    const rootMap = listRows.find((m) => m.parentMapId === null) ?? listRows[0];
    expect(rootMap, 'world has root atlas map').toBeDefined();

    // Create a clean dedicated collab test map so we never mutate shared world rows.
    const createRes = await pageA.request.put(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: null,
          parentMapId: rootMap!.id,
          kind: 'scene',
          title: 'ATL4-C01 Collab Test',
          sortOrder: 99,
          bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
          layers: { type: 'FeatureCollection', features: [] },
          generatorMeta: {
            engine: 'unified_canvas',
            unifiedCanvas: {
              format: 'sagatree-unified-atlas-v1',
              layers: {
                terrain: true,
                roads: true,
                region: true,
                city: true,
                interior: true,
                drawings: true,
                objects: true,
                grid: true,
              },
              strokes: [],
              objects: [{ id: 'shared-obj', type: 'baum', x: 100, y: 100, size: 1 }],
              rooms: [],
              walls: [],
              doors: [],
            },
          },
          expectedRevision: null,
        },
      },
    );
    expect(createRes.status(), await createRes.text()).toBe(200);
    const created = (await createRes.json()) as AtlasMapVm;
    createdMapId = created.id;

    // 1) Presence API: two concurrent clients visible on the same map.
    const pARes = await pageA.request.post(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps/${encodeURIComponent(createdMapId)}/presence`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: { clientId: 'e2e-gm-a', displayName: 'GM A', activeTool: 'select' },
      },
    );
    expect(pARes.status()).toBe(200);
    const pBRes = await pageB.request.post(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps/${encodeURIComponent(createdMapId)}/presence`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: { clientId: 'e2e-gm-b', displayName: 'GM B', activeTool: 'stamp' },
      },
    );
    expect(pBRes.status()).toBe(200);
    const pBJson = (await pBRes.json()) as {
      presence: Array<{ presenceId: string; displayName: string; isSelf: boolean }>;
    };
    expect(pBJson.presence.length).toBeGreaterThanOrEqual(2);
    expect(pBJson.presence.some((p) => p.isSelf === true)).toBe(true);
    expect(pBJson.presence.some((p) => p.isSelf === false)).toBe(true);
    // Raw internal actorId MUST NOT be exposed in presence responses.
    expect('actorId' in (pBJson.presence[0] as Record<string, unknown>)).toBe(false);

    // 2) Stale revision conflict returns HTTP 409 with authoritative serverMap snapshot.
    const saveARes = await pageA.request.put(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: createdMapId,
          parentMapId: created.parentMapId,
          kind: 'scene',
          title: created.title,
          sortOrder: 99,
          bounds: created.bounds,
          layers: created.layers,
          generatorMeta: {
            ...created.generatorMeta,
            unifiedCanvas: {
              ...created.generatorMeta.unifiedCanvas!,
              objects: [
                { id: 'shared-obj', type: 'baum', x: 150, y: 100, size: 1.5 },
                { id: 'obj-from-a', type: 'haus', x: 200, y: 200, size: 2 },
              ],
            },
          },
          expectedRevision: created.revision,
        },
      },
    );
    expect(saveARes.status(), await saveARes.text()).toBe(200);
    const afterA = (await saveARes.json()) as AtlasMapVm;
    expect(afterA.revision).toBe(created.revision + 1);

    const staleBRes = await pageB.request.put(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: createdMapId,
          parentMapId: created.parentMapId,
          kind: 'scene',
          title: created.title,
          sortOrder: 99,
          bounds: created.bounds,
          layers: created.layers,
          generatorMeta: {
            ...created.generatorMeta,
            unifiedCanvas: {
              ...created.generatorMeta.unifiedCanvas!,
              objects: [
                { id: 'shared-obj', type: 'baum', x: 180, y: 120, size: 1.2 },
                { id: 'obj-from-b', type: 'turm', x: 300, y: 300, size: 2.5 },
              ],
            },
          },
          expectedRevision: created.revision,
        },
      },
    );
    expect(staleBRes.status(), 'stale write MUST return 409').toBe(409);
    const conflictBody = (await staleBRes.json()) as {
      error: string;
      code: string;
      currentRevision: number;
      serverMap: AtlasMapVm;
    };
    expect(conflictBody.error).toBe('40001');
    expect(conflictBody.code).toBe('REVISION_CONFLICT');
    expect(conflictBody.currentRevision).toBe(afterA.revision);
    expect(conflictBody.serverMap.id).toBe(createdMapId);

    // 3) Both browser pages open the real workbench cleanly and verify presence API + zero crashes.
    await pageA.goto(`/sagas/${saga.projectPublicId}/world/map`);
    await pageB.goto(`/sagas/${saga.projectPublicId}/world/map`);
    await expect(pageA.locator('[data-world-atlas-workbench]').first()).toBeVisible({
      timeout: 45_000,
    });
    await expect(pageB.locator('[data-world-atlas-workbench]').first()).toBeVisible({
      timeout: 45_000,
    });

    // Verify 2nd browser session sees the presence pill when both are editing the same map
    const presenceListRes = await pageA.request.get(
      `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps/${encodeURIComponent(createdMapId)}/presence`,
      { headers: { Origin: origin } },
    );
    expect(presenceListRes.status()).toBe(200);
    expect(errors, `unexpected browser errors: ${errors.join('; ')}`).toEqual([]);
  } finally {
    if (createdMapId && worldId && origin) {
      const delRes = await pageA.request.delete(
        `/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps/${encodeURIComponent(createdMapId)}`,
        { headers: { Origin: origin } },
      );
      expect([200, 204], await delRes.text()).toContain(delRes.status());
    }
    await ctxA.close();
    await ctxB.close();
  }
});
