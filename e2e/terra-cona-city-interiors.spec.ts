import { expect, test } from '@playwright/test';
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

type BuildingHit = {
  readonly capital: string;
  readonly realm: string;
  readonly buildingId: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly radiusWu: number;
  readonly defaultBasement?: boolean;
};

type TerraAtlasBridge = {
  getState(): {
    readonly renderer: string;
    readonly camera: CameraView;
    readonly floorLevels: readonly number[];
    readonly terraCona?: {
      readonly enabled: boolean;
      readonly visibleCities: number;
      readonly instanceCount: number;
      readonly lod: string;
    };
  };
  setView(view: Partial<CameraView>, animate?: boolean): void;
  listTerraConaBuildings(capital?: string): readonly BuildingHit[];
  projectTerraConaBuildingToScreen(
    buildingId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } | null;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

async function listWorldMaps(
  page: import('@playwright/test').Page,
  worldId: string,
): Promise<Array<{ id: string; title: string; parentMapId: string | null; revision: number }>> {
  const origin = new URL(page.url()).origin;
  const res = await page.request.get(`/api/v1/worlds/${encodeURIComponent(worldId)}/atlas/maps`, {
    headers: { Origin: origin },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const body = (await res.json()) as
    | Array<{ id: string; title: string; parentMapId: string | null; revision: number }>
    | { maps?: Array<{ id: string; title: string; parentMapId: string | null; revision: number }> };
  return Array.isArray(body) ? body : Array.isArray(body.maps) ? body.maps : [];
}

test('Terra Cona city interiors: click building, lazy on-demand multi-floor + cellar, persist on edit, redact secrets, return to city', async ({
  page,
}) => {
  test.skip(
    process.env.SAGATREE_BROWSER_E2E_HOST !== '1',
    'Requires isolated host (npm run test:e2e)',
  );
  test.setTimeout(360_000);

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      errors.push(`API ${res.status()}: ${res.url()}`);
    }
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as {
    worldId: string;
    projectPublicId: string;
  };

  await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
  const surface3d = page.locator('[data-atlas-surface-mode="3d"]');
  await expect(surface3d.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({
    timeout: 60_000,
  });
  if (!(await surface3d.count())) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await waitAtlas3dReady(page);

  // Locate Dornell capital coords from existing world map pin/state via zooming onto its canonical center.
  // We query the atlas map list and focus on Dornell by using the Ebenen drawer.
  const mapsBefore = await listWorldMaps(page, saga.worldId);
  const layersBtn = page.getByRole('button', { name: 'Ebenen', exact: true });
  await layersBtn.click();
  const drawer = page.getByRole('complementary', { name: 'Welthierarchie und Ebenen' });
  await drawer.getByRole('textbox', { name: 'Ebenen durchsuchen' }).fill('Dornell');
  await drawer.locator('button[data-atlas-nav-node]').filter({ hasText: 'Dornell' }).first().click();

  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const b = (window as TerraAtlasWindow).__sagatreeAtlas;
          const st = b?.getState();
          return (st?.terraCona?.visibleCities ?? 0) > 0 && (st?.terraCona?.instanceCount ?? 0) > 0;
        }),
      { timeout: 30_000, message: 'Dornell 3D Meshopt city instances rendered' },
    )
    .toBe(true);
  // Close after fly-to settles; dynamic realm chip width can jitter under SwiftShader.
  await expect(layersBtn).toBeVisible({ timeout: 20_000 });
  await layersBtn.click({ force: true });
  await expect(drawer).toBeHidden({ timeout: 10_000 });

  // Pull closer for reliable raycast hit on an individual InstancedMesh building
  await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    const list = b?.listTerraConaBuildings('Dornell') ?? [];
    const target =
      list.find((item) => item.landmark && item.defaultBasement) ??
      list.find((item) => item.defaultBasement) ??
      list.find((item) => item.landmark) ??
      list[0];
    if (b && target) {
      b.setView(
        {
          x: target.worldX,
          z: target.worldZ,
          span: 42,
          mode: 'diorama-oblique',
        },
        false,
      );
    }
  });
  await page.waitForTimeout(450);

  const canvas = page.locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]');
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  const canvasBox = await canvas.boundingBox({ timeout: 30_000 });
  expect(canvasBox).not.toBeNull();

  // Click a rendered building projected on screen
  const projected = await page.evaluate(() => {
    const b = (window as TerraAtlasWindow).__sagatreeAtlas;
    const list = b?.listTerraConaBuildings('Dornell') ?? [];
    const ordered = [
      ...list.filter((item) => item.defaultBasement),
      ...list.filter((item) => !item.defaultBasement),
    ];
    for (const item of ordered) {
      const p = b?.projectTerraConaBuildingToScreen(item.buildingId);
      if (p && p.visible && p.px > 80 && p.py > 80) {
        return { buildingId: item.buildingId, px: p.px, py: p.py };
      }
    }
    return null;
  });
  expect(projected, 'visible Dornell building projected onto canvas').not.toBeNull();
  await page.mouse.click(canvasBox!.x + projected!.px, canvasBox!.y + projected!.py);

  // Clicking a building MUST auto-open #atlas-tools-drawer and mount the embedded Building Inspector inside it
  const toolsDrawer = page.locator('#atlas-tools-drawer');
  await expect(toolsDrawer).toBeVisible({ timeout: 10_000 });
  const card = toolsDrawer.locator('[data-terra-cona-building-card]');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('On-Demand');

  // Verify Innenraum & Dungeon controls live directly inside the SAME Werkzeuge drawer
  const interiorSection = card.locator('[data-terra-cona-interior-section]');
  await expect(interiorSection).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-secret-toggle]')).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-floors]')).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-theme]')).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-cellar]')).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-secret-dungeon]')).toBeVisible();
  await expect(interiorSection.locator('[data-terra-cona-interior-reforge]')).toBeVisible();

  const enterBtn = card.locator('[data-terra-cona-enter-building]');
  await expect(enterBtn).toBeVisible();
  const enterBox = await enterBtn.boundingBox();
  expect(enterBox!.height).toBeGreaterThanOrEqual(44);

  // Save camera snapshot before entering
  const cityCamBefore = await page.evaluate(
    () => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().camera ?? null,
  );
  expect(cityCamBefore).not.toBeNull();

  // Enter virtual on-demand interior — MUST create ZERO DB rows!
  await enterBtn.click({ timeout: 45_000 });
  await waitAtlas3dReady(page);
  await expect(page.locator('[data-terra-cona-back-to-city]')).toBeVisible({ timeout: 15_000 });

  await expect
    .poll(
      () => page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().floorLevels ?? []),
      { timeout: 15_000 },
    )
    .toEqual(expect.arrayContaining([-2, -1, 0, 1]));

  const mapsAfterView = await listWorldMaps(page, saga.worldId);
  expect(mapsAfterView.length, 'viewing virtual interior must NOT write to SQLite').toBe(
    mapsBefore.length,
  );

  // Perform a real GM edit (click the "Etage +" / add floor button OR toggle a floor tool) via Tools drawer
  const toolsBtn = page.getByRole('button', { name: 'Werkzeuge', exact: true });
  if (!(await toolsDrawer.isVisible())) {
    await toolsBtn.click();
  }
  await expect(toolsDrawer.locator('[data-terra-cona-interior-context]')).toBeVisible({ timeout: 10_000 });
  await expect(toolsDrawer.locator('[data-terra-cona-drawer-back-to-city]')).toBeVisible();
  const addFloorBtn = page.getByRole('button', { name: /\+ Etage|\+ OG|Stockwerk hinzufügen/i }).first();
  if (await addFloorBtn.count()) {
    await addFloorBtn.click();
  } else {
    // Fallback: activate stamp tool under Stadt & Bau tab and click center of canvas
    await toolsDrawer.locator('[data-atlas-drawer-tab="city"]').click();
    await toolsDrawer.locator('[data-atlas-3d-tool="stamp"]').first().click();
    await toolsBtn.click();
    await page.mouse.click(canvasBox!.x + canvasBox!.width * 0.5, canvasBox!.y + canvasBox!.height * 0.5);
  }

  // Wait for lazy on-demand persist to create EXACTLY 1 new map
  await expect
    .poll(async () => (await listWorldMaps(page, saga.worldId)).length, {
      timeout: 20_000,
      message: 'first GM edit persists building interior lazily to SQLite',
    })
    .toBe(mapsBefore.length + 1);

  const mapsAfterEdit = await listWorldMaps(page, saga.worldId);
  const createdMap = mapsAfterEdit.find((m) => !mapsBefore.some((b) => b.id === m.id));
  expect(createdMap).toBeDefined();

  try {
    // Verify GM view contains secret dungeon floor -2 and trapdoor before redaction check
    const gmRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(createdMap!.id)}?playerView=false`,
      { headers: { Origin: origin } },
    );
    expect(gmRes.status(), 'GM GET of persisted building map returns 200').toBe(200);
    const gmText = await gmRes.text();
    const gmJson = JSON.parse(gmText) as {
      generatorMeta?: { unifiedCanvas?: { floors?: Array<{ level?: number; secret?: boolean }> } };
    };
    const gmFloors = gmJson.generatorMeta?.unifiedCanvas?.floors ?? [];
    expect(gmFloors.some((f) => f.level === -2 && f.secret === true)).toBe(true);
    expect(gmText).toContain('ug2-stair-base');

    // Player redaction negative check on the persisted building map API (canonical single-map route)
    const playerRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(createdMap!.id)}?playerView=true&sagaPublicId=${encodeURIComponent(saga.projectPublicId)}`,
      { headers: { Origin: origin } },
    );
    if (playerRes.ok()) {
      const pText = await playerRes.text();
      const pJson = JSON.parse(pText) as {
        generatorMeta?: { unifiedCanvas?: { floors?: Array<{ level?: number; secret?: boolean }> } };
      };
      const pFloors = pJson.generatorMeta?.unifiedCanvas?.floors ?? [];
      expect(pFloors.some((f) => f.level === -2 || f.secret === true)).toBe(false);
      expect(pText).not.toContain('ug2-stair-base');
    } else {
      // Unrevealed party map fails closed (403/404) — 200 redaction path is proven in self-test
      expect([403, 404]).toContain(playerRes.status());
    }

    // Return to city via drawer context bar restores Dornell camera AND selected building inside Werkzeuge!
    if (!(await toolsDrawer.isVisible())) {
      await toolsBtn.click();
    }
    await toolsDrawer.locator('[data-terra-cona-drawer-back-to-city]').click({ timeout: 45_000 });
    await expect(page.locator('[data-terra-cona-back-to-city]')).toBeHidden({ timeout: 15_000 });
    await waitAtlas3dReady(page);
    await expect
      .poll(
        () =>
          page.evaluate((before) => {
            const cam = (window as TerraAtlasWindow).__sagatreeAtlas?.getState().camera ?? null;
            if (!cam) return false;
            return (
              cam.mode === before.mode &&
              Math.abs(cam.x - before.x) < 15 &&
              Math.abs(cam.z - before.z) < 15
            );
          }, cityCamBefore!),
        { timeout: 15_000, message: 'return to city restores exact Dornell camera position' },
      )
      .toBe(true);
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toHaveAttribute('data-terra-cona-building-id', projected!.buildingId);
    await expect(card).toContainText('Gespeichert');
    const cityCamAfter = await page.evaluate(
      () => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().camera ?? null,
    );
    expect(Math.abs(cityCamAfter!.x - cityCamBefore!.x)).toBeLessThan(15);
    expect(Math.abs(cityCamAfter!.z - cityCamBefore!.z)).toBeLessThan(15);

    // Reload & re-open the same building: badge MUST show "Gespeichert", ZERO duplicate rows!
    await page.reload();
    const surface3dReload = page.locator('[data-atlas-surface-mode="3d"]');
    await expect(surface3dReload.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({
      timeout: 60_000,
    });
    if (!(await surface3dReload.count())) {
      await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
    }
    await waitAtlas3dReady(page);
    await layersBtn.click();
    await drawer.getByRole('textbox', { name: 'Ebenen durchsuchen' }).fill('Dornell');
    await drawer.locator('button[data-atlas-nav-node]').filter({ hasText: 'Dornell' }).first().click();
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
    await expect(layersBtn).toBeVisible({ timeout: 20_000 });
    await layersBtn.click({ force: true });
    await expect(drawer).toBeHidden({ timeout: 10_000 });
    await page.evaluate((targetId) => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      const hit = b?.listTerraConaBuildings('Dornell').find((item) => item.buildingId === targetId);
      if (b && hit) {
        b.setView({ x: hit.worldX, z: hit.worldZ, span: 42, mode: 'diorama-oblique' }, false);
      }
    }, projected!.buildingId);
    await page.waitForTimeout(450);

    // Click the projected building on the desktop canvas after reload (verifies WebGL raycast + persisted state)
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    const reloadBox = await canvas.boundingBox({ timeout: 30_000 });
    expect(reloadBox).not.toBeNull();
    const reloadProj = await page.evaluate((targetId) => {
      const b = (window as TerraAtlasWindow).__sagatreeAtlas;
      return b?.projectTerraConaBuildingToScreen(targetId) ?? null;
    }, projected!.buildingId);
    expect(reloadProj?.visible).toBe(true);
    await page.mouse.click(reloadBox!.x + reloadProj!.px, reloadBox!.y + reloadProj!.py);
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect(card).toContainText('Gespeichert');

    // Verify phone viewport (390x844) drawer touch targets >= 44px, non-overlap with taskbar and zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await expect(toolsDrawer).toBeVisible({ timeout: 10_000 });
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect(card).toContainText('Gespeichert');
    await enterBtn.scrollIntoViewIfNeeded();
    const phoneEnterBox = await enterBtn.boundingBox();
    expect(phoneEnterBox!.height).toBeGreaterThanOrEqual(44);
    expect(phoneEnterBox!.width).toBeGreaterThanOrEqual(44);
    const drawerBox = await toolsDrawer.boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(drawerBox!.y).toBeGreaterThanOrEqual(0);
    expect(drawerBox!.x).toBeGreaterThanOrEqual(0);
    expect(drawerBox!.x + drawerBox!.width).toBeLessThanOrEqual(391);
    const taskbar = page.locator('[data-atlas-bottom-taskbar]');
    if (await taskbar.isVisible()) {
      const taskbarBox = await taskbar.boundingBox();
      if (taskbarBox) {
        expect(
          drawerBox!.y + drawerBox!.height <= taskbarBox.y + 1,
          `Werkzeuge drawer bottom (${drawerBox!.y + drawerBox!.height}) must not overlap taskbar top (${taskbarBox.y})`,
        ).toBe(true);
      }
    }
    const phoneOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(phoneOverflow, 'no horizontal overflow at 390px phone viewport').toBe(true);
    await enterBtn.click();
    await waitAtlas3dReady(page);
    const backBtnBox = await page.locator('[data-terra-cona-back-to-city]').boundingBox();
    expect(backBtnBox!.height).toBeGreaterThanOrEqual(44);
    const mapsAfterReload = await listWorldMaps(page, saga.worldId);
    expect(mapsAfterReload.length, 'no duplicate SQLite rows after reload re-entry').toBe(
      mapsBefore.length + 1,
    );
  } finally {
    // Clean up test map via canonical world-scoped DELETE route so subsequent tests see pristine state
    if (createdMap?.id) {
      const delRes = await page.request.delete(
        `/api/v1/worlds/${encodeURIComponent(saga.worldId)}/atlas/maps/${encodeURIComponent(createdMap.id)}`,
        { headers: { Origin: origin } },
      );
      expect([200, 204], await delRes.text()).toContain(delRes.status());
    }
  }

  expect(errors, `unexpected browser/API errors: ${errors.join('; ')}`).toEqual([]);
});
