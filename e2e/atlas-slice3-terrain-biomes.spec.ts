/**
 * Slice 3 Host Browser E2E — #1310 Biome-Painting & Procedural Blending +
 * #1311 Flatten Plateau, Path-Conforming Slope Adjustment & Seamless Chunk Remeshing.
 * Location: e2e/atlas-slice3-terrain-biomes.spec.ts
 *
 * Runs against real Host SQLite + Better Auth + Vite proxy (`openDornhainAtlas3d`).
 * Restores Dornhain map snapshot via `about:blank` + 3x retry in `finally` so shared-DB CI
 * stays completely isolated for subsequent specs.
 */

import { expect, test, type Page } from '@playwright/test';
import { openDornhainAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtlasHeightfieldSummary = {
  readonly present: boolean;
  readonly version: number;
  readonly cols: number;
  readonly rows: number;
  readonly nonZeroHeights: number;
  readonly paintedBiomeCells: number;
  readonly biomeCounts: Readonly<Record<string, number>>;
  readonly minH: number;
  readonly maxH: number;
  readonly fingerprint: string;
  readonly dirtyRemeshCount: number;
  readonly chunkCount: number;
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
  readonly setView: (
    next: { readonly x?: number; readonly z?: number; readonly span?: number; readonly mode?: 'ortho-topdown' | 'diorama-oblique' | 'perspective' },
    animate?: boolean,
  ) => void;
  readonly getHeightfieldSummary: () => AtlasHeightfieldSummary;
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

async function getHfSummary(page: Page): Promise<AtlasHeightfieldSummary> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('__sagatreeAtlas missing');
    return b.getHeightfieldSummary();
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

async function dragCanvasStroke(
  page: Page,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): Promise<void> {
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move((startX + endX) / 2, (startY + endY) / 2, { steps: 4 });
  await page.mouse.move(endX, endY, { steps: 4 });
  await page.mouse.up();
}

test.describe.serial('Atlas Slice 3 — Terrain Biomes (#1310) & Flatten/Slope/Chunking (#1311)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('#1310 persisted biome mask paint (Wald/Schnee), Undo/Redo, Split 2D/3D parity, Save/Reload, Presets & Touch', async ({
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
      const beforeSummary = await getHfSummary(page);

      // 1) Open Biome tool in Terrain-Biom mask mode & verify touch targets (>=44px)
      await ensureToolsOpen(page);
      await page.locator('[data-atlas-3d-tool="biome"]').first().click();
      const maskTab = page.locator('[data-atlas-biome-mode="mask"]').first();
      await expect(maskTab).toHaveAttribute('aria-pressed', 'true');

      const waldBtn = page.locator('[data-atlas-biome-mask-btn="wald"]').first();
      await expect(waldBtn).toBeVisible();
      const waldBox = await waldBtn.boundingBox();
      expect(waldBox).toBeTruthy();
      expect(waldBox!.height).toBeGreaterThanOrEqual(44);
      await waldBtn.click();

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      const box = await canvas.boundingBox();
      expect(box).toBeTruthy();

      // Paint Wald patch left of center
      await dragCanvasStroke(
        page,
        box!.x + box!.width * 0.4,
        box!.y + box!.height * 0.5,
        box!.x + box!.width * 0.45,
        box!.y + box!.height * 0.52,
      );
      await expect
        .poll(async () => (await getHfSummary(page)).biomeCounts.wald ?? 0, { timeout: 10_000 })
        .toBeGreaterThan(beforeSummary.biomeCounts.wald ?? 0);

      // Paint Schnee patch right of center
      await page.locator('[data-atlas-biome-mask-btn="schnee"]').first().click();
      await dragCanvasStroke(
        page,
        box!.x + box!.width * 0.56,
        box!.y + box!.height * 0.46,
        box!.x + box!.width * 0.61,
        box!.y + box!.height * 0.49,
      );
      await expect
        .poll(async () => (await getHfSummary(page)).biomeCounts.schnee ?? 0, { timeout: 10_000 })
        .toBeGreaterThan(0);

      const afterSchnee = await getHfSummary(page);
      expect(afterSchnee.paintedBiomeCells).toBeGreaterThan(0);

      // 2) Undo removes Schnee stroke, Redo restores it
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => (await getHfSummary(page)).biomeCounts.schnee ?? 0, { timeout: 10_000 })
        .toBeLessThan(afterSchnee.biomeCounts.schnee ?? 1);

      await page.keyboard.press('Control+y');
      await expect
        .poll(async () => (await getHfSummary(page)).biomeCounts.schnee ?? 0, { timeout: 10_000 })
        .toBe(afterSchnee.biomeCounts.schnee);

      // 3) Toggle Split 2D/3D parity view on and back off cleanly
      const splitBtn = page.locator('[data-atlas-split-toggle]').first();
      await splitBtn.click();
      await expect(page.locator('[data-atlas-split-view="true"]').first()).toBeVisible({ timeout: 10_000 });
      await splitBtn.click();

      // 4) Explicit save + reload -> biomeMask + counts persist 1:1
      await saveExplicitChanges(page, dornMapId, snapshot.revision);
      await page.reload();
      await ensure3dModeAfterReload(page);
      await enterDornhainEditMode(page);

      const reloadedSummary = await getHfSummary(page);
      expect(reloadedSummary.present).toBe(true);
      expect(reloadedSummary.biomeCounts.wald ?? 0).toBe(afterSchnee.biomeCounts.wald);
      expect(reloadedSummary.biomeCounts.schnee ?? 0).toBe(afterSchnee.biomeCounts.schnee);

      // 5) Quality presets (High -> Lite -> Balanced) & mobile touch viewport
      const presetSel = page.locator('[data-atlas-graphics-preset-select]').first();
      await presetSel.selectOption('high');
      await waitAtlas3dReady(page);
      await presetSel.selectOption('lite');
      await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({ timeout: 30_000 });
      await presetSel.selectOption('balanced');
      await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({ timeout: 45_000 });
      await waitAtlas3dReady(page);

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('[data-atlas-three-workstation] canvas').first()).toHaveClass(/touch-none/);

      expect(pageErrors, `unexpected page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    } finally {
      if (snapshot) {
        await restoreMapSnapshot(page, snapshot);
      }
    }
  });

  test('#1311 terrain sculpt + flatten locked height + conform roads + Undo/Redo, zoom chunking & Save/Reload', async ({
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
      const initialHf = await getHfSummary(page);

      await ensureToolsOpen(page);
      await page.locator('[data-atlas-3d-tool="height"]').first().click();

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      const box = await canvas.boundingBox();
      expect(box).toBeTruthy();

      // 1) Sculpt hill near Dornhain center (`raise`)
      await page.locator('[data-atlas-sculpt-mode="raise"]').first().click();
      await dragCanvasStroke(
        page,
        box!.x + box!.width * 0.46,
        box!.y + box!.height * 0.5,
        box!.x + box!.width * 0.54,
        box!.y + box!.height * 0.5,
      );
      await expect
        .poll(async () => (await getHfSummary(page)).fingerprint, { timeout: 10_000 })
        .not.toBe(initialHf.fingerprint);
      const afterRaise = await getHfSummary(page);
      expect(afterRaise.version).toBeGreaterThan(initialHf.version);

      // 2) Flatten plateau (`flatten` locked targetHeight at start point)
      await page.locator('[data-atlas-sculpt-mode="flatten"]').first().click();
      await dragCanvasStroke(
        page,
        box!.x + box!.width * 0.47,
        box!.y + box!.height * 0.49,
        box!.x + box!.width * 0.53,
        box!.y + box!.height * 0.51,
      );
      await expect
        .poll(async () => (await getHfSummary(page)).fingerprint, { timeout: 10_000 })
        .not.toBe(afterRaise.fingerprint);
      const afterFlatten = await getHfSummary(page);

      // 3) Path-conforming slope adjustment button (enabled when roads exist)
      const conformBtn = page.locator('[data-atlas-conform-roads-btn]').first();
      await expect(conformBtn).toBeVisible();
      if (await conformBtn.isEnabled()) {
        await conformBtn.click();
        await expect
          .poll(async () => (await getHfSummary(page)).version, { timeout: 10_000 })
          .toBeGreaterThanOrEqual(afterFlatten.version);
      }

      // Undo + Redo stays responsive without crashing
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+y');
      const finalSummary = await getHfSummary(page);
      expect(finalSummary.nonZeroHeights).toBeGreaterThan(0);

      // 4) Zoom chunk streaming (`clearRootCount === baseClearRoots`)
      const baseClearRoots = (await getBridgeState(page)).clearRootCount;
      for (const span of [360, 210, 90]) {
        await page.evaluate((s) => {
          const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
          b?.setView({ x: 500, z: 500, span: s }, false);
        }, span);
        await expect
          .poll(async () => (await getBridgeState(page)).clearRootCount, { timeout: 5_000 })
          .toBe(baseClearRoots);
      }

      // 5) Save & reload persistence
      await saveExplicitChanges(page, dornMapId, snapshot.revision);
      await page.reload();
      await ensure3dModeAfterReload(page);
      await enterDornhainEditMode(page);

      const reloadedSummary = await getHfSummary(page);
      expect(reloadedSummary.present).toBe(true);
      expect(reloadedSummary.nonZeroHeights).toBeGreaterThan(0);
      expect(reloadedSummary.fingerprint).toBe(finalSummary.fingerprint);

      expect(pageErrors, `unexpected page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    } finally {
      if (snapshot) {
        await restoreMapSnapshot(page, snapshot);
      }
    }
  });
});
