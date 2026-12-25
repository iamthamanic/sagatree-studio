/**
 * Slice 5 Host Browser E2E — #1316 (ATL4-X01) 3D Play Objects, Token Interaction & Fog-of-War.
 * Location: e2e/atlas-slice5-play-fog.spec.ts
 *
 * Runs against real Host SQLite + Better Auth + Vite proxy (`openDornhainAtlas3d`).
 * Enters `Taverne Zum Flüstern` (interior with real walls/doors) in edit mode and restores map snapshot in `finally`.
 */

import { expect, test, type Page } from '@playwright/test';
import {
  openDornhainAtlas3d,
  selectAtlasGraphicsPreset,
  waitAtlas3dReady,
} from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtlasPlayStateSummary = {
  readonly tokenCount: number;
  readonly tokens: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly kind: 'pc' | 'npc' | 'creature' | 'marker';
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly angle: number;
    readonly floorLevel: number;
    readonly secret: boolean;
  }>;
  readonly doorCount: number;
  readonly doors: ReadonlyArray<{
    readonly id: string;
    readonly wallId: string;
    readonly doorState: 'closed' | 'open' | 'locked';
    readonly secret: boolean;
  }>;
  readonly fogEnabled: boolean;
  readonly defaultHidden: boolean;
  readonly revealedZoneCount: number;
  readonly isPlayerView: boolean;
};

type AtlasBridgeState = {
  readonly mode: string;
  readonly renderer: string;
  readonly editMode: 'world-focus' | 'document-edit';
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly focusIntent: { readonly phase: string } | null;
  readonly multiMap: { readonly activeEditorMapId: string | null };
  readonly zoomLayer: { readonly activeMapId: string | null };
  readonly ids: string[];
};

type ProjectedPoint = {
  readonly px: number;
  readonly py: number;
  readonly visible: boolean;
  readonly y: number;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly getPlayStateSummary: () => AtlasPlayStateSummary;
  readonly projectFeatureIdToScreen: (featureId: string) => ProjectedPoint | null;
};

type MapSnapshot = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly parentMapId: string | null;
  readonly kind: string;
  readonly title: string;
  readonly sortOrder: number;
  readonly bounds: unknown;
  readonly layers: unknown;
  readonly basemapStoragePath: string | null;
  readonly azgaarMapStoragePath: string | null;
  readonly generatorMeta: Record<string, unknown>;
  readonly revision: number;
};

async function getBridgeState(page: Page): Promise<AtlasBridgeState> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.getState();
  });
}

async function getPlaySummary(page: Page): Promise<AtlasPlayStateSummary> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.getPlayStateSummary();
  });
}

async function projectFeature(page: Page, featureId: string): Promise<ProjectedPoint | null> {
  return page.evaluate((id) => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.projectFeatureIdToScreen(id);
  }, featureId);
}

async function ensureLayersOpen(page: Page): Promise<void> {
  const aside = page.locator('aside[aria-label="Welthierarchie und Ebenen"]');
  if (!(await aside.isVisible().catch(() => false))) {
    await page.locator('[data-atlas-panel-fold="layers"]').click();
    await expect(aside).toBeVisible({ timeout: 10_000 });
  }
}

async function ensureToolsOpen(page: Page): Promise<void> {
  const aside = page.locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]');
  if (!(await aside.isVisible().catch(() => false))) {
    await page.locator('[data-atlas-panel-fold="tools"]').click();
    await expect(aside).toBeVisible({ timeout: 10_000 });
  }
}

async function enterSchankraumEditMode(page: Page): Promise<string> {
  await ensureLayersOpen(page);
  const navButtons = page.locator(
    'aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]',
  );
  await navButtons.filter({ hasText: 'Taverne Zum Flüstern' }).first().click();
  await expect
    .poll(async () => (await getBridgeState(page)).focusIntent?.phase, { timeout: 15_000 })
    .toBe('arrived');

  await navButtons.filter({ hasText: 'Schankraum' }).first().click();
  await expect
    .poll(async () => (await getBridgeState(page)).focusIntent?.phase, { timeout: 15_000 })
    .toBe('arrived');

  const focusedState = await getBridgeState(page);
  const mapId =
    focusedState.multiMap.activeEditorMapId ?? focusedState.zoomLayer.activeMapId;
  expect(mapId).toBeTruthy();

  const editBtn = page.locator('[data-atlas-open-edit-focused]').first();
  await expect(editBtn).toBeVisible({ timeout: 10_000 });
  await editBtn.click();
  await expect
    .poll(async () => (await getBridgeState(page)).editMode, { timeout: 15_000 })
    .toBe('document-edit');
  return mapId!;
}

async function ensure3dModeAfterReload(page: Page): Promise<void> {
  await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({ timeout: 45_000 });
  const mode3d = page.locator('[data-atlas-surface-mode="3d"]').first();
  const mode2d = page.locator('[data-atlas-surface-mode="2d"]').first();
  await expect(mode3d.or(mode2d)).toBeVisible({ timeout: 60_000 });
  if ((await mode3d.count()) === 0) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await expect(mode3d).toBeVisible({ timeout: 60_000 });
  await waitAtlas3dReady(page);
}

async function fetchMapSnapshot(page: Page, mapId: string): Promise<MapSnapshot> {
  const origin = new URL(page.url()).origin;
  const res = await page.request.get(`/api/v1/worlds/atlas/maps/${encodeURIComponent(mapId)}`, {
    headers: { Origin: origin },
  });
  expect(res.ok(), `snapshot GET ${mapId}: ${res.status()}`).toBeTruthy();
  return (await res.json()) as MapSnapshot;
}

async function restoreMapSnapshot(page: Page, snap: MapSnapshot): Promise<void> {
  const rawUrl = page.url();
  const origin = rawUrl.startsWith('http') ? new URL(rawUrl).origin : '';
  await page.goto('about:blank').catch(() => undefined);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const curRes = await page.request.get(
      `${origin}/api/v1/worlds/atlas/maps/${encodeURIComponent(snap.id)}`,
      origin ? { headers: { Origin: origin } } : undefined,
    );
    if (!curRes.ok()) return;
    const cur = (await curRes.json()) as MapSnapshot;
    const putRes = await page.request.put(
      `${origin}/api/v1/worlds/${encodeURIComponent(snap.worldProfileId)}/atlas/maps`,
      {
        headers: {
          ...(origin ? { Origin: origin } : {}),
          'Content-Type': 'application/json',
        },
        data: {
          mapId: snap.id,
          parentMapId: snap.parentMapId ?? null,
          kind: snap.kind,
          title: snap.title,
          sortOrder: snap.sortOrder ?? 0,
          bounds: snap.bounds,
          layers: snap.layers,
          basemapStoragePath: snap.basemapStoragePath ?? null,
          azgaarMapStoragePath: snap.azgaarMapStoragePath ?? null,
          generatorMeta: snap.generatorMeta ?? {},
          expectedRevision: cur.revision,
        },
      },
    );
    if (putRes.ok()) return;
    if (attempt === 2) {
      expect(putRes.ok(), `restore PUT ${snap.id}: ${await putRes.text()}`).toBeTruthy();
    }
  }
}

async function saveExplicitChanges(
  page: Page,
  mapId: string,
  initialRevision: number,
): Promise<void> {
  const saveBtn = page.locator('[data-atlas-explicit-save]').first();
  if (await saveBtn.isVisible().catch(() => false)) {
    await saveBtn.click({ timeout: 5_000 }).catch(() => undefined);
  }
  await expect(page.locator('[data-atlas-explicit-save]')).toHaveCount(0, { timeout: 25_000 });
  await expect
    .poll(async () => (await fetchMapSnapshot(page, mapId)).revision, { timeout: 15_000 })
    .toBeGreaterThan(initialRevision);
}

test.describe.serial('Atlas Slice 5 — 3D Play Objects, Token Interaction & Fog-of-War (#1316)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('#1316 place & drag tokens, inspect/toggle doors, paint Fog-of-War, Undo/Redo, Split 2D/3D, Save/Reload, lite survival & Touch', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 360_000 : 180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await openDornhainAtlas3d(page);
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    let snapshot: MapSnapshot | null = null;
    try {
      const tavernMapId = await enterSchankraumEditMode(page);
      snapshot = await fetchMapSnapshot(page, tavernMapId);
      const initialPlay = await getPlaySummary(page);

      await ensureToolsOpen(page);

      // 1) Activate Token tool and verify >= 44px touch targets
      const tokenToolBtn = page.locator('[data-atlas-3d-tool="token"]').first();
      await expect(tokenToolBtn).toBeVisible();
      expect((await tokenToolBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await tokenToolBtn.click();

      const tokenPanel = page.locator('[data-atlas-token-panel]').first();
      await expect(tokenPanel).toBeVisible();
      const labelInput = page.locator('[data-atlas-token-label-input]').first();
      expect((await labelInput.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      const cBox = await canvas.boundingBox();
      expect(cBox).toBeTruthy();

      // 2) Place a PC token near center-left of canvas
      await labelInput.fill('Alrik');
      await page.locator('[data-atlas-token-kind-select]').first().click();
      await page.getByRole('option', { name: 'Spielercharakter (Cyan)' }).click();
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await page.locator('[data-atlas-token-ref-input]').first().fill('CH-00012');
      await page.mouse.click(cBox!.x + cBox!.width * 0.45, cBox!.y + cBox!.height * 0.5);

      await expect
        .poll(async () => (await getPlaySummary(page)).tokenCount, { timeout: 10_000 })
        .toBe(initialPlay.tokenCount + 1);

      const afterPc = await getPlaySummary(page);
      const pcToken = afterPc.tokens.find((t) => t.label === 'Alrik');
      expect(pcToken).toBeTruthy();

      // Edit PC token in Token Inspector & verify angle update
      const tokenInspector = page.locator('[data-atlas-token-inspector]').first();
      await expect(tokenInspector).toBeVisible();
      await page.locator('[data-atlas-token-inspector-label]').first().fill('Alrik Sturmfels');
      await expect
        .poll(
          async () =>
            (await getPlaySummary(page)).tokens.find((t) => t.id === pcToken!.id)?.label,
          { timeout: 10_000 },
        )
        .toBe('Alrik Sturmfels');

      // 3) Place a GM-secret Creature token far right of the map
      await labelInput.fill('Schattenkriecher');
      await page.locator('[data-atlas-token-kind-select]').first().click();
      await page.getByRole('option', { name: 'Kreatur / Gegner (Rot)' }).click();
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await page.locator('[data-atlas-token-secret-checkbox]').first().check();
      await page.mouse.click(cBox!.x + cBox!.width * 0.65, cBox!.y + cBox!.height * 0.42);
      await expect
        .poll(async () => (await getPlaySummary(page)).tokenCount, { timeout: 10_000 })
        .toBe(initialPlay.tokenCount + 2);

      // 4) Drag the PC token via 'move' tool and confirm spatial coordinates changed
      await page.locator('[data-atlas-3d-tool="move"]').first().click();
      const pcBeforeDrag = (await getPlaySummary(page)).tokens.find((t) => t.id === pcToken!.id)!;
      const pcScreen = await projectFeature(page, pcToken!.id);
      expect(pcScreen?.visible).toBe(true);
      await page.mouse.move(cBox!.x + pcScreen!.px, cBox!.y + pcScreen!.py);
      await page.mouse.down();
      await page.mouse.move(cBox!.x + pcScreen!.px + 110, cBox!.y + pcScreen!.py + 70, { steps: 10 });
      await page.mouse.up();
      await expect
        .poll(async () => {
          const moved = (await getPlaySummary(page)).tokens.find((t) => t.id === pcToken!.id);
          return moved ? Math.hypot(moved.x - pcBeforeDrag.x, moved.y - pcBeforeDrag.y) : 0;
        }, { timeout: 10_000 })
        .toBeGreaterThan(10);

      // 5) Select a door in Schankraum (zoom out slightly if perimeter wall is outside initial room crop) and toggle closed -> open -> locked
      let toggledDoorId: string | null = null;
      const doors = (await getPlaySummary(page)).doors;
      expect(doors.length).toBeGreaterThan(0);
      await page.locator('[data-atlas-3d-tool="select"]').first().click();
      const zoomOutBtn = page.getByRole('button', { name: 'Herauszoomen' }).first();
      for (let zoomStep = 0; zoomStep < 8 && !toggledDoorId; zoomStep += 1) {
        for (const door of doors) {
          const proj = await projectFeature(page, door.id);
          const clickX = proj && cBox ? cBox.x + proj.px : -1;
          const clickY = proj && cBox ? cBox.y + proj.py : -1;
          const onCanvas =
            proj?.visible &&
            cBox &&
            proj.px > 16 &&
            proj.px < cBox.width - 16 &&
            proj.py > 16 &&
            proj.py < cBox.height - 16
              ? await page.evaluate(
                  ({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS',
                  { x: clickX, y: clickY },
                )
              : false;
          if (onCanvas) {
            await page.mouse.click(clickX, clickY);
            if (await page.locator('[data-atlas-door-inspector]').isVisible().catch(() => false)) {
              toggledDoorId = door.id;
              break;
            }
          }
        }
        if (!toggledDoorId && (await zoomOutBtn.isVisible().catch(() => false))) {
          await zoomOutBtn.click();
          await page.waitForTimeout(350);
        }
      }
      expect(toggledDoorId, 'should pick a visible Tavern door in 3D scene').toBeTruthy();

      const openBtn = page.locator('[data-atlas-door-state="open"]').first();
      const lockedBtn = page.locator('[data-atlas-door-state="locked"]').first();
      expect((await openBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await openBtn.click();
      await expect
        .poll(
          async () =>
            (await getPlaySummary(page)).doors.find((d) => d.id === toggledDoorId)?.doorState,
          { timeout: 10_000 },
        )
        .toBe('open');
      await lockedBtn.click();
      await expect
        .poll(
          async () =>
            (await getPlaySummary(page)).doors.find((d) => d.id === toggledDoorId)?.doorState,
          { timeout: 10_000 },
        )
        .toBe('locked');

      // 6) Activate Fog-of-War tool, toggle fog active, paint circular reveal zone near PC token
      const fogToolBtn = page.locator('[data-atlas-3d-tool="fog"]').first();
      expect((await fogToolBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await fogToolBtn.click();
      await expect(page.locator('[data-atlas-fog-panel]').first()).toBeVisible();
      const fogToggleBtn = page.locator('[data-atlas-fog-toggle]').first();
      expect((await fogToggleBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await fogToggleBtn.click();
      await expect
        .poll(async () => (await getPlaySummary(page)).fogEnabled, { timeout: 10_000 })
        .toBe(true);

      const pcMovedScreen = await projectFeature(page, pcToken!.id);
      expect(pcMovedScreen?.visible).toBe(true);
      await page.mouse.click(cBox!.x + pcMovedScreen!.px, cBox!.y + pcMovedScreen!.py);
      await expect
        .poll(async () => (await getPlaySummary(page)).revealedZoneCount, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(1);

      // 7) Verify Undo removes last fog reveal zone & Redo restores it
      const zonesBeforeUndo = (await getPlaySummary(page)).revealedZoneCount;
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => (await getPlaySummary(page)).revealedZoneCount, { timeout: 10_000 })
        .toBe(zonesBeforeUndo - 1);
      await page.keyboard.press('Control+y');
      await expect
        .poll(async () => (await getPlaySummary(page)).revealedZoneCount, { timeout: 10_000 })
        .toBe(zonesBeforeUndo);

      // 8) Split 2D/3D view parity renders without runtime errors
      const splitBtn = page.locator('[data-atlas-split-toggle]').first();
      await splitBtn.click();
      await expect(page.locator('[data-atlas-split-view="true"]').first()).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-atlas-split-2d]').first()).toBeVisible({ timeout: 10_000 });
      await splitBtn.click();
      await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({ timeout: 10_000 });

      // 9) Explicit Save & Page Reload: verify tokens, locked door & Fog-of-War persist verbatim
      const beforeSave = await getPlaySummary(page);
      await saveExplicitChanges(page, tavernMapId, snapshot.revision);
      await page.reload();
      await ensure3dModeAfterReload(page);
      await enterSchankraumEditMode(page);

      const reloaded = await getPlaySummary(page);
      expect(reloaded.tokenCount).toBe(beforeSave.tokenCount);
      expect(reloaded.fogEnabled).toBe(true);
      expect(reloaded.revealedZoneCount).toBe(beforeSave.revealedZoneCount);
      expect(reloaded.doors.find((d) => d.id === toggledDoorId)?.doorState).toBe('locked');
      const reloadedPc = reloaded.tokens.find((t) => t.id === pcToken!.id);
      expect(reloadedPc?.label).toBe('Alrik Sturmfels');

      // 10) Graphics Preset switch (lite -> balanced) preserves all play-object & fog state
      await selectAtlasGraphicsPreset(page, 'lite');
      await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({ timeout: 30_000 });
      await selectAtlasGraphicsPreset(page, 'balanced');
      await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({ timeout: 45_000 });
      await waitAtlas3dReady(page);
      const postLite = await getPlaySummary(page);
      expect(postLite.tokenCount).toBe(beforeSave.tokenCount);
      expect(postLite.fogEnabled).toBe(true);
      expect(postLite.revealedZoneCount).toBe(beforeSave.revealedZoneCount);
      expect(postLite.doors.find((d) => d.id === toggledDoorId)?.doorState).toBe('locked');

      // 11) Mobile touch viewport + Adaptive UI drawer fit check (390x844)
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('[data-atlas-three-workstation] canvas').first()).toHaveClass(/touch-none/);
      const toolsFoldBtn = page.locator('[data-atlas-panel-fold="tools"]').first();
      if ((await toolsFoldBtn.getAttribute('aria-expanded')) !== 'true') {
        await toolsFoldBtn.click();
      }
      const drawerBox = await page.locator('[data-atlas-three-tools] aside').first().boundingBox();
      expect(drawerBox).not.toBeNull();
      expect(drawerBox!.x).toBeGreaterThanOrEqual(0);
      expect(drawerBox!.x + drawerBox!.width).toBeLessThanOrEqual(390.5);

      expect(pageErrors, `unexpected page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    } finally {
      if (snapshot) {
        await restoreMapSnapshot(page, snapshot);
      }
    }
  });
});
