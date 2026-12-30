import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

async function waitFrames(page: import('@playwright/test').Page, count = 4): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

test('Terra Cona S4: Werkzeuge Worldbuilding vs Spiel-Modus UX & 54-asset visual thumbnail grid', async ({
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
    if (res.url().includes('/terra-cona/terra-cona-thumbs/') && res.status() >= 400) {
      errors.push(`THUMB ${res.status()}: ${res.url()}`);
    }
  });

  const shotDir = process.env.SAGATREE_CAPTURE_S4_SHOTS_DIR || '';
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

  // 1. Open Werkzeuge drawer & verify Worldbuilding vs. Spiel-Modus structure
  const toolsDrawer = page.locator('#atlas-tools-drawer');
  if (!(await toolsDrawer.isVisible())) {
    await page.getByRole('button', { name: 'Werkzeuge', exact: true }).click();
  }
  await expect(toolsDrawer).toBeVisible({ timeout: 15_000 });

  const worldGroup = toolsDrawer.locator('[data-atlas-tool-group="worldbuilding"]');
  await expect(worldGroup).toBeVisible();
  await expect(worldGroup.getByText('Welt, Landschaft & Städte gestalten')).toBeVisible();

  await toolsDrawer.locator('[data-atlas-drawer-tab="city"]').click();
  await expect(toolsDrawer.locator('[data-atlas-3d-tool="stamp"]')).toContainText('Gebäude & Deko');

  await toolsDrawer.locator('[data-atlas-drawer-tab="play"]').click();
  const playGroup = toolsDrawer.locator('[data-atlas-tool-group="playmode"]');
  await expect(playGroup).toBeVisible();
  await expect(playGroup.getByText('Live-Session am Spieltisch steuern')).toBeVisible();
  await expect(toolsDrawer.locator('[data-atlas-3d-tool="token"]')).toContainText('Spielfiguren');
  await expect(toolsDrawer.locator('[data-atlas-3d-tool="fog"]')).toContainText('Nebel des Krieges');

  await toolsDrawer.locator('[data-atlas-drawer-tab="world"]').click();
  await expect(toolsDrawer.locator('[data-atlas-atmosphere-panel]')).toContainText(
    'Atmosphäre & Wetter',
  );

  // Confirm top-of-drawer screenshot shows crisp Stadt & Bau + 54-asset thumbnail library
  await toolsDrawer.locator('[data-atlas-drawer-tab="city"]').click();
  await page.mouse.move(10, 10);
  await captureShot('s4-02-werkzeuge-tool-groups.png');

  // 2. Scroll to 54-asset visual thumbnail grid & verify deduplicated tiles + images
  const library = toolsDrawer.locator('[data-terra-cona-asset-library]');
  await library.scrollIntoViewIfNeeded();
  await expect(library).toBeVisible();

  const tiles = library.locator('[data-terra-cona-place-asset]');
  await expect(tiles).toHaveCount(54);

  // Ensure visible thumbnails in the grid actually decode (naturalWidth > 0)
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const imgs = [
            ...document.querySelectorAll<HTMLImageElement>(
              '[data-terra-cona-asset-grid] img',
            ),
          ];
          const loaded = imgs.filter((img) => img.complete && img.naturalWidth > 0).length;
          return loaded;
        }),
      { timeout: 15_000, message: 'visible asset thumbnails must decode with naturalWidth > 0' },
    )
    .toBeGreaterThanOrEqual(4);

  // Capture crisp visual thumbnail grid shot with all filters visible
  await library.scrollIntoViewIfNeeded();
  await page.mouse.move(10, 10);
  await captureShot('s4-01-werkzeuge-54-thumbnails.png');

  // 3. Verify all 54 thumbnail URLs return HTTP 200 WebP & no duplicate tile labels exist
  const audit = await page.evaluate(async () => {
    const imgs = [
      ...document.querySelectorAll<HTMLImageElement>('[data-terra-cona-asset-grid] img'),
    ];
    const srcs = imgs.map((i) => i.getAttribute('src') || '');
    const alts = imgs.map((i) => i.getAttribute('alt') || '');
    const uniqueAlts = new Set(alts);
    const checks = await Promise.all(
      srcs.map(async (src) => {
        const res = await fetch(src, { method: 'GET' });
        const ct = res.headers.get('content-type') || '';
        if (res.status !== 200 || !ct.includes('image/webp')) {
          return `${res.status}:${ct}:${src}`;
        }
        return null;
      }),
    );
    return {
      total: srcs.length,
      uniqueSrcs: new Set(srcs).size,
      uniqueAlts: uniqueAlts.size,
      bad: checks.filter((item): item is string => item !== null),
    };
  });
  expect(audit.total).toBe(54);
  expect(audit.uniqueSrcs).toBe(54);
  expect(audit.uniqueAlts).toBe(54);
  expect(audit.bad).toEqual([]);

  // 4. Filter chips (Japan) & search ("Tenshu") + reset
  await library.locator('[data-terra-cona-style-filter="japan"]').click();
  const japanCount = await tiles.count();
  expect(japanCount).toBeGreaterThan(0);
  expect(japanCount).toBeLessThan(54);
  await expect(library.getByText('Burg-Bergfried Tenshu')).toBeVisible();

  await library.locator('[data-terra-cona-asset-search]').fill('Tenshu');
  await expect(tiles).toHaveCount(1);

  // Empty state + reset button
  await library.locator('[data-terra-cona-asset-search]').fill('xyz-nicht-vorhanden');
  await expect(tiles).toHaveCount(0);
  await library.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(tiles).toHaveCount(54);

  expect(errors, `unexpected runtime/network errors:\n${errors.join('\n')}`).toEqual([]);
});
