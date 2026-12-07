/**
 * Slice 4 Host Browser E2E — #1312 Parametric Prefab Core +
 * #1313 Searchable 3D Prefab Library & Placement Editor.
 * Location: e2e/atlas-slice4-prefabs.spec.ts
 *
 * Runs against real Host SQLite + Better Auth + Vite proxy (`openDornhainAtlas3d`).
 * Restores Dornhain map snapshot cleanly in `finally`.
 */

import { expect, test, type Page } from '@playwright/test';
import { openDornhainAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtlasPrefabSummary = {
  readonly totalObjects: number;
  readonly prefabCount: number;
  readonly instances: ReadonlyArray<{
    readonly id: string;
    readonly type: string;
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly angle: number;
    readonly secret: boolean;
    readonly prefabId: string | null;
    readonly prefabVersion: number | null;
    readonly variantId: string | null;
    readonly seed: number | null;
    readonly roofStyle: string | null;
    readonly heightScale: number | null;
  }>;
};

type AtlasBridgeState = {
  readonly mode: string;
  readonly renderer: string;
  readonly editMode: 'world-focus' | 'document-edit';
  readonly clearRootCount: number;
  readonly lodTier: 'far' | 'mid' | 'near';
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly focusIntent: { readonly phase: string } | null;
  readonly multiMap: { readonly activeEditorMapId: string | null };
  readonly zoomLayer: { readonly activeMapId: string | null };
  readonly ids: string[];
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly getPrefabSummary: () => AtlasPrefabSummary;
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

async function getPrefabSummary(page: Page): Promise<AtlasPrefabSummary> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.getPrefabSummary();
  });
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

async function enterDornhainEditMode(page: Page): Promise<string> {
  await ensureLayersOpen(page);
  const navButtons = page.locator(
    'aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]',
  );
  await navButtons.filter({ hasText: 'Dornhain' }).first().click();
  await expect
    .poll(async () => (await getBridgeState(page)).focusIntent?.phase, { timeout: 15_000 })
    .toBe('arrived');

  const focusedState = await getBridgeState(page);
  const dornMapId =
    focusedState.multiMap.activeEditorMapId ?? focusedState.zoomLayer.activeMapId;
  expect(dornMapId).toBeTruthy();

  const editBtn = page.locator('[data-atlas-open-edit-focused]').first();
  await expect(editBtn).toBeVisible({ timeout: 10_000 });
  await editBtn.click();
  await expect
    .poll(async () => (await getBridgeState(page)).editMode, { timeout: 15_000 })
    .toBe('document-edit');
  return dornMapId!;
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

test.describe.serial('Atlas Slice 4 — Parametric Prefabs (#1312) & Searchable 3D Library (#1313)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('#1312/#1313 search & filter prefabs, place Haus/Baum/Mauer/Möbel, inspect/override, Undo/Redo, Split 2D/3D, Save/Reload & Touch', async ({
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
      const dornMapId = await enterDornhainEditMode(page);
      snapshot = await fetchMapSnapshot(page, dornMapId);
      const initialSummary = await getPrefabSummary(page);

      await ensureToolsOpen(page);
      await page.locator('[data-atlas-3d-tool="stamp"]').first().click();

      const library = page.locator('[data-atlas-prefab-library]').first();
      await expect(library).toBeVisible();

      // 1) Verify >=44px touch targets for search, category chips & cards
      const searchInput = page.locator('[data-atlas-prefab-search]').first();
      const catAll = page.locator('[data-atlas-prefab-category="all"]').first();
      const searchBox = await searchInput.boundingBox();
      const catBox = await catAll.boundingBox();
      expect(searchBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(catBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      const cBox = await canvas.boundingBox();
      expect(cBox).toBeTruthy();

      // 2) Filter & place House prefab
      await page.locator('[data-atlas-prefab-category="gebaeude"]').first().click();
      await searchInput.fill('Fachwerk');
      const houseCard = page.locator('[data-atlas-prefab-card="house-fachwerk"]').first();
      await expect(houseCard).toBeVisible();
      const cardBox = await houseCard.boundingBox();
      expect(cardBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      await houseCard.click();
      await page.locator('[data-atlas-prefab-variant]').first().selectOption('schiefer-hoch');
      await page.locator('[data-atlas-prefab-seed-random]').first().click();
      await page.mouse.move(cBox!.x + cBox!.width * 0.44, cBox!.y + cBox!.height * 0.46);
      await page.mouse.click(cBox!.x + cBox!.width * 0.44, cBox!.y + cBox!.height * 0.46);

      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 1);

      // 3) Inspect placed house & tweak variant + roof override + angle
      const inspector = page.locator('[data-atlas-object-inspector]').first();
      await expect(inspector).toBeVisible();
      await page.locator('[data-atlas-inspector-roof-style]').first().selectOption('thatch');
      await page.locator('[data-atlas-inspector-variant]').first().selectOption('reet-bauernhaus');

      // Place Tree prefab
      await searchInput.fill('');
      await page.locator('[data-atlas-prefab-category="natur"]').first().click();
      await page.locator('[data-atlas-prefab-card="tree-oak"]').first().click();
      await page.mouse.click(cBox!.x + cBox!.width * 0.56, cBox!.y + cBox!.height * 0.45);
      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 2);

      // Place Wall prefab
      await page.locator('[data-atlas-prefab-category="mauern"]').first().click();
      await page.locator('[data-atlas-prefab-card="wall-stone-segment"]').first().click();
      await page.mouse.click(cBox!.x + cBox!.width * 0.46, cBox!.y + cBox!.height * 0.58);
      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 3);

      // Place Furniture prefab
      await page.locator('[data-atlas-prefab-category="moebel"]').first().click();
      await page.locator('[data-atlas-prefab-card="furniture-trestle-table"]').first().click();
      await page.mouse.click(cBox!.x + cBox!.width * 0.55, cBox!.y + cBox!.height * 0.58);
      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 4);

      const placedSummary = await getPrefabSummary(page);
      const placedPrefabs = placedSummary.instances.filter((i) => i.prefabId !== null);
      expect(placedPrefabs.map((i) => i.prefabId)).toEqual(
        expect.arrayContaining([
          'house-fachwerk',
          'tree-oak',
          'wall-stone-segment',
          'furniture-trestle-table',
        ]),
      );

      // Verify Undo removes last prefab & Redo restores it
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 3);
      await page.keyboard.press('Control+y');
      await expect
        .poll(async () => (await getPrefabSummary(page)).prefabCount, { timeout: 10_000 })
        .toBe(initialSummary.prefabCount + 4);

      // Verify Split 2D/3D parity renders cleanly alongside 3D
      const splitBtn = page.locator('[data-atlas-split-toggle]').first();
      await splitBtn.click();
      await expect(page.locator('[data-atlas-split-view="true"]').first()).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-atlas-split-2d]').first()).toBeVisible({ timeout: 10_000 });
      await splitBtn.click();
      await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({ timeout: 10_000 });

      // Explicit Save & Reload: verify IDs, variants, seeds & overrides survive reload verbatim
      const finalBeforeSave = await getPrefabSummary(page);
      await saveExplicitChanges(page, dornMapId, snapshot.revision);
      await page.reload();
      await ensure3dModeAfterReload(page);
      await enterDornhainEditMode(page);

      const reloadedSummary = await getPrefabSummary(page);
      expect(reloadedSummary.prefabCount).toBe(finalBeforeSave.prefabCount);
      for (const expectedInst of finalBeforeSave.instances.filter((i) => i.prefabId !== null)) {
        const match = reloadedSummary.instances.find((i) => i.id === expectedInst.id);
        expect(match).toBeTruthy();
        expect(match?.prefabId).toBe(expectedInst.prefabId);
        expect(match?.prefabVersion).toBe(expectedInst.prefabVersion);
        expect(match?.variantId).toBe(expectedInst.variantId);
        expect(match?.seed).toBe(expectedInst.seed);
        expect(match?.roofStyle).toBe(expectedInst.roofStyle);
      }

      // Graphics Preset switch (lite -> balanced) verifies prefab metadata survives lite roundtrip (H-1)
      const presetSel = page.locator('[data-atlas-graphics-preset-select]').first();
      await presetSel.selectOption('lite');
      await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({ timeout: 30_000 });
      await presetSel.selectOption('balanced');
      await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({ timeout: 45_000 });
      await waitAtlas3dReady(page);
      const postLiteSummary = await getPrefabSummary(page);
      expect(postLiteSummary.prefabCount).toBe(finalBeforeSave.prefabCount);

      // Mobile touch viewport + Adaptive UI drawer fit check (390x844)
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
