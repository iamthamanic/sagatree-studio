import { expect, test } from '@playwright/test';
import process from 'node:process';
import { ensureLoggedIn } from './helpers/auth';

// Valid 1x1 PNG bytes
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('ATL2-P01 optional non-canonical reference map image: upload validation, persist, redaction & UI panel', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(120_000);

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

  // Reject SVG upload (security: no active SVG script payloads)
  const svgRes = await page.request.post(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/assets`,
    {
      headers: { Origin: origin },
      multipart: {
        purpose: 'reference-image',
        file: {
          name: 'bad.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        },
      },
    },
  );
  expect(svgRes.status(), 'SVG must be rejected').toBe(400);

  // Reject spoofed MIME (PNG bytes claiming image/jpeg)
  const spoofRes = await page.request.post(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/assets`,
    {
      headers: { Origin: origin },
      multipart: {
        purpose: 'reference-image',
        file: {
          name: 'spoof.jpg',
          mimeType: 'image/jpeg',
          buffer: TINY_PNG,
        },
      },
    },
  );
  expect(spoofRes.status(), 'MIME mismatch must be rejected').toBe(400);

  // Reject SVG MIME claiming PNG bytes (strict declared MIME match)
  const svgSpoofRes = await page.request.post(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/assets`,
    {
      headers: { Origin: origin },
      multipart: {
        purpose: 'reference-image',
        file: {
          name: 'spoof.svg',
          mimeType: 'image/svg+xml',
          buffer: TINY_PNG,
        },
      },
    },
  );
  expect(svgSpoofRes.status(), 'SVG declared MIME with PNG bytes must be rejected').toBe(400);

  // Upload valid PNG via owner-scoped Host world assets
  const upRes = await page.request.post(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/assets`,
    {
      headers: { Origin: origin },
      multipart: {
        purpose: 'reference-image',
        file: {
          name: 'ref-map.png',
          mimeType: 'image/png',
          buffer: TINY_PNG,
        },
      },
    },
  );
  expect([200, 201], await upRes.text()).toContain(upRes.status());
  const uploaded = (await upRes.json()) as { storagePath: string };
  expect(uploaded.storagePath).toBeTruthy();

  // Save referenceImage (playerVisible: false) on a deletable child map without mutating objects
  const listRes = await page.request.get(
    `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`,
    { headers: { Origin: origin } },
  );
  const listBody = (await listRes.json()) as {
    maps?: Array<{ id: string; parentMapId: string | null }>;
  };
  const rootMap = (listBody.maps ?? []).find((m) => m.parentMapId === null) ?? listBody.maps?.[0];
  expect(rootMap).toBeDefined();

  let createdMapId: string | null = null;
  try {
    const createRes = await page.request.put(
      `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps`,
      {
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        data: {
          mapId: null,
          parentMapId: rootMap!.id,
          kind: 'scene',
          title: 'ATL2-P01 Ref Test',
          sortOrder: 98,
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
              objects: [{ id: 'keep-obj', type: 'baum', x: 100, y: 100, size: 1 }],
              rooms: [],
              walls: [],
              doors: [],
              referenceImage: {
                authority: 'reference_non_canonical',
                storagePath: uploaded.storagePath,
                mimeType: 'image/png',
                fileName: 'ref-map.png',
                visible: true,
                playerVisible: false,
                x: 500,
                y: 500,
                scale: 1.2,
                rotationDeg: 15,
                opacity: 0.5,
                sourceKind: 'ai_generated',
                sourceNote: 'Concept sketch',
                licenseNote: 'Own test asset',
                consentConfirmed: true,
              },
            },
          },
          expectedRevision: null,
        },
      },
    );
    expect(createRes.status(), await createRes.text()).toBe(200);
    const created = (await createRes.json()) as {
      id: string;
      generatorMeta: {
        unifiedCanvas?: {
          objects?: Array<{ id: string }>;
          referenceImage?: { authority: string; storagePath: string; playerVisible: boolean };
        };
      };
    };
    createdMapId = created.id;
    expect(created.generatorMeta.unifiedCanvas?.objects?.map((o) => o.id)).toEqual(['keep-obj']);
    expect(created.generatorMeta.unifiedCanvas?.referenceImage?.authority).toBe(
      'reference_non_canonical',
    );
    expect(created.generatorMeta.unifiedCanvas?.referenceImage?.playerVisible).toBe(false);

    // Reload persistence via subsequent GM GET
    const getRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(createdMapId)}`,
      { headers: { Origin: origin } },
    );
    expect(getRes.status(), await getRes.text()).toBe(200);
    const reloaded = (await getRes.json()) as {
      generatorMeta: {
        unifiedCanvas?: {
          objects?: Array<{ id: string }>;
          referenceImage?: { storagePath: string; playerVisible: boolean; sourceNote?: string };
        };
      };
    };
    expect(reloaded.generatorMeta.unifiedCanvas?.referenceImage?.storagePath).toBe(
      uploaded.storagePath,
    );
    expect(reloaded.generatorMeta.unifiedCanvas?.referenceImage?.playerVisible).toBe(false);
    expect(reloaded.generatorMeta.unifiedCanvas?.objects?.map((o) => o.id)).toEqual(['keep-obj']);

    // Unrevealed player GET fails closed (403/404)
    const pvRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(createdMapId)}?playerView=true&sagaPublicId=${encodeURIComponent(saga.projectPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect([403, 404]).toContain(pvRes.status());

    // Open Werkzeuge drawer and confirm reference image panel renders with >=44px touch targets
    await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
    await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({
      timeout: 45_000,
    });
    const toolsBtn = page.getByRole('button', { name: 'Werkzeuge', exact: true });
    await expect(toolsBtn).toBeVisible({ timeout: 30_000 });
    await toolsBtn.click();
    await page.locator('[data-atlas-drawer-tab="world"]').click();
    const panel = page.locator('[data-atlas-reference-image-panel]');
    await expect(panel).toBeVisible({ timeout: 10_000 });
    await expect(panel).toContainText('Nicht-kanonisch');
    const uploadBox = await panel.locator('[data-atlas-reference-upload]').boundingBox();
    expect(uploadBox!.height).toBeGreaterThanOrEqual(44);
    expect(errors, `unexpected browser errors: ${errors.join('; ')}`).toEqual([]);
  } finally {
    if (createdMapId) {
      const delRes = await page.request.delete(
        `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps/${encodeURIComponent(createdMapId)}`,
        { headers: { Origin: origin } },
      );
      expect([200, 204], await delRes.text()).toContain(delRes.status());
    }
  }
});
