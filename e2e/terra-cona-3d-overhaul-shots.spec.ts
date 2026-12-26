/**
 * verify-terra-cona-visuals — Captures 6 real Playwright screenshots of Terra Cona v8
 * on the isolated real host so Ben and the agent can visually verify all 4 overhaul fixes:
 *   1) 01-world-overview-1400wu.png       — ONE continuous 3D ocean, zero poster border
 *   2) 02-region-ledir-volcano-400wu.png  — unified 3D relief, zero poking green lump
 *   3) 03a-city-dornell-90wu.png          — structured town w/ plaza, streets, trees, dry land
 *   4) 03b-city-deburis-90wu.png          — structured town w/ plaza, streets, trees, dry land
 *   5) 04a-street-dornell-30wu.png        — crisp PBR ground + cobblestone + clean GLB houses
 *   6) 04b-street-deburis-30wu.png        — crisp PBR ground + cobblestone + clean GLB houses
 *
 * Run via:
 *   SAGATREE_BROWSER_E2E_HOST=1 node scripts/browser-e2e-with-host.mjs ...
 * or directly with `node scripts/verify-terra-cona-visuals.mjs` (wraps host automatically).
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { waitAtlas3dReady } from '../e2e/helpers/atlas-host';
import { ensureLoggedIn } from '../e2e/helpers/auth';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.qa/runs/terra-cona-3d-overhaul-shots');

test('Terra Cona 3D overhaul visual verification screenshots', async ({ page }) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1' ||
      process.env.SAGATREE_TERRA_CONA_VISUAL_SHOTS !== '1',
    'Opt-in visual verification screenshots (requires isolated host + SAGATREE_TERRA_CONA_VISUAL_SHOTS=1)',
  );
  test.setTimeout(180_000);
  mkdirSync(outDir, { recursive: true });

  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[browser:${msg.type()}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('sagatree-atlas-graphics-preset', 'high');
  });
  await ensureLoggedIn(page);

  const origin = new URL(page.url()).origin;
  const prov = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await prov.text()).toContain(prov.status());
  const saga = await prov.json();

  await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
  const surface = page.locator('[data-atlas-surface-mode="3d"]');
  await expect(surface.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({
    timeout: 60_000,
  });
  if (!(await surface.count())) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await waitAtlas3dReady(page);
  await page.waitForTimeout(1500);

  const shoot = async (name, view, waitMs = 1800, requireCities = false) => {
    await page.evaluate((v) => {
      const b = window.__sagatreeAtlas;
      b?.setView(v, false);
    }, view);
    if (requireCities) {
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const tc = window.__sagatreeAtlas?.getState().terraCona;
              return (tc?.visibleCities ?? 0) > 0 && (tc?.instanceCount ?? 0) > 0;
            }),
          { timeout: 30_000, message: `wait cities for ${name}` },
        )
        .toBe(true);
      // Wait for async GLB loading to settle so newly entered capitals (e.g. Dornell) never snap mid-load
      let prevAssets = -1;
      let stableChecks = 0;
      for (let i = 0; i < 20 && stableChecks < 3; i += 1) {
        const cur = await page.evaluate(() => {
          const tc = window.__sagatreeAtlas?.getState().terraCona;
          return {
            loaded: tc?.loadedAssets ?? 0,
            instances: tc?.instanceCount ?? 0,
          };
        });
        if (cur.loaded > 0 && cur.loaded === prevAssets && cur.instances > 0) {
          stableChecks += 1;
        } else {
          stableChecks = 0;
          prevAssets = cur.loaded;
        }
        await page.waitForTimeout(450);
      }
    }
    await page.waitForTimeout(waitMs);
    await page.screenshot({ path: join(outDir, name) });
  };

  // 1) World overview (~1400 wu visible span) — ONE continuous 3D ocean, ZERO poster edge
  await shoot(
    '01-world-overview-1400wu.png',
    { x: 775, z: 775, span: 806, yawRad: 0, pitchRad: 0.92, mode: 'diorama-oblique' },
    2200,
    false,
  );

  // 2) Region / mid-zoom (~400 wu visible span, eastern volcano & Ledir area) — unified 3D relief
  await shoot(
    '02-region-ledir-volcano-400wu.png',
    { x: 1023, z: 589, span: 240, yawRad: 0.18, pitchRad: 0.72, mode: 'diorama-oblique' },
    1800,
    false,
  );

  // 3a) City overview (~90 wu visible span, Dornell) — plaza, streets, trees, dry land
  await shoot(
    '03a-city-dornell-90wu.png',
    { x: 654, z: 242, span: 52, yawRad: 0.25, pitchRad: 0.78, mode: 'diorama-oblique' },
    2600,
    true,
  );

  // 3b) City overview (~90 wu visible span, Deburis)
  await shoot(
    '03b-city-deburis-90wu.png',
    { x: 846, z: 760, span: 52, yawRad: -0.22, pitchRad: 0.78, mode: 'diorama-oblique' },
    2600,
    true,
  );

  // 4a) Street close-up (~30 wu visible span, Dornell) — sharp PBR ground + cobblestone + clean GLBs
  await shoot(
    '04a-street-dornell-30wu.png',
    { x: 654, z: 242, span: 19, yawRad: 0.35, pitchRad: 0.62, mode: 'diorama-oblique' },
    2400,
    true,
  );

  // 4b) Street close-up (~30 wu visible span, Deburis)
  await shoot(
    '04b-street-deburis-30wu.png',
    { x: 846, z: 760, span: 19, yawRad: -0.35, pitchRad: 0.62, mode: 'diorama-oblique' },
    2400,
    true,
  );
});
