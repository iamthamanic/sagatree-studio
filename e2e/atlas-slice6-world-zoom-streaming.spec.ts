/**
 * Slice 6 Host Browser E2E — #1319 (ATL4-S02) Continuous World Zoom, Terrain Tile Streaming Cache,
 * Graphics Preset Budget Scaling, Host AuthZ/Party Redaction & Mobile Adaptive UI.
 * Location: e2e/atlas-slice6-world-zoom-streaming.spec.ts
 *
 * Runs strictly against real Host SQLite + Better Auth + Vite proxy (`openDornhainAtlas3d`).
 * Does NOT mutate any persisted Dornhain maps.
 */

import { expect, test, type Page } from '@playwright/test';
import {
  openDornhainAtlas3d,
  selectAtlasGraphicsPreset,
  waitAtlas3dReady,
} from './helpers/atlas-host';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtlasWorldBounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

type AtlasBridgeState = {
  readonly mode: string;
  readonly renderer: string;
  readonly clearRootCount: number;
  readonly layersOpen: boolean;
  readonly editMode: 'world-focus' | 'document-edit';
  readonly focusIntent: {
    readonly targetMapId: string;
    readonly targetPlaceId: string | null;
    readonly labelDe: string;
    readonly phase: 'flying' | 'arrived';
  } | null;
  readonly camera: {
    readonly mode: string;
    readonly x: number;
    readonly z: number;
    readonly span: number;
    readonly yawRad: number;
    readonly pitchRad: number;
  };
  readonly multiMap: {
    readonly activeMapIds: readonly string[];
    readonly activeEditorMapId: string | null;
    readonly ownPerMapTerrainCount: number;
    readonly groupCount: number;
  };
  readonly terrain: {
    readonly enabled: boolean;
    readonly chunkCount: number;
    readonly maxActiveLod: number;
  };
  readonly zoomLayer: {
    readonly activeMapId: string | null;
    readonly activeLabelDe: string;
    readonly activeDepth: number;
    readonly isWorldRoot: boolean;
  };
  readonly ids: string[];
};

type AtlasStreamingSummary = {
  readonly presetId: 'lite' | 'balanced' | 'high';
  readonly authScopeKey: string;
  readonly budget: {
    readonly presetId: 'lite' | 'balanced' | 'high';
    readonly maxActiveMaps: number;
    readonly maxTerrainChunks: number;
    readonly maxTerrainLod: number;
    readonly maxCachedTerrainTiles: number;
    readonly maxCacheBytes: number;
    readonly maxTrianglesBudget: number;
  };
  readonly activeMapCount: number;
  readonly activeChunkCount: number;
  readonly maxActiveLod: number;
  readonly scopePurgeCount: number;
  readonly excludedUnlocatedIds: readonly string[];
  readonly totalTriangles: number;
  readonly terrainCache: {
    readonly authScopeKey: string;
    readonly hits: number;
    readonly misses: number;
    readonly evictions: number;
    readonly scopePurges: number;
    readonly invalidations: number;
    readonly cachedCount: number;
    readonly estimatedBytes: number;
    readonly maxEntries: number;
    readonly maxBytes: number;
  };
  readonly withinBudget: boolean;
  readonly warnings: readonly string[];
};

type AtlasSpatialState = {
  readonly ready: boolean;
  readonly entityCount: number;
  readonly entities: Readonly<
    Record<
      string,
      {
        readonly id: string;
        readonly labelDe: string;
        readonly role: string;
        readonly status: string;
        readonly carrierId: string | null;
        readonly boundsWorld: AtlasWorldBounds;
      }
    >
  >;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly getStreamingSummary: () => AtlasStreamingSummary;
  readonly getSpatialState: () => AtlasSpatialState;
  readonly setFocusTargetMapId?: (mapId: string | null) => void;
  readonly setView: (
    next: Partial<{
      readonly mode: string;
      readonly x: number;
      readonly z: number;
      readonly span: number;
      readonly yawRad: number;
      readonly pitchRad: number;
    }>,
    animate?: boolean,
  ) => void;
  readonly getWorldBoundsForMap?: (mapId: string) => AtlasWorldBounds | null;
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
    if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
    return b.getState();
  });
}

async function getStreamingSummary(page: Page): Promise<AtlasStreamingSummary> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
    return b.getStreamingSummary();
  });
}

async function getWorldBoundsForMap(page: Page, mapId: string): Promise<AtlasWorldBounds | null> {
  return page.evaluate((id) => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
    const direct = b.getWorldBoundsForMap?.(id);
    if (direct) return direct;
    const sp = b.getSpatialState?.();
    return sp?.entities?.[`map:${id}`]?.boundsWorld ?? null;
  }, mapId);
}

async function getWorldRootBounds(page: Page): Promise<AtlasWorldBounds | null> {
  return page.evaluate(() => {
    const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
    if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
    const st = b.getState();
    const sp = b.getSpatialState?.();
    if (!sp?.ready) return null;
    const worldEntity = Object.values(sp.entities).find(
      (e) => e.carrierId === null && e.role === 'world',
    );
    if (worldEntity) return worldEntity.boundsWorld;
    if (st.zoomLayer.activeMapId) {
      return (
        b.getWorldBoundsForMap?.(st.zoomLayer.activeMapId) ??
        sp.entities[`map:${st.zoomLayer.activeMapId}`]?.boundsWorld ??
        null
      );
    }
    return null;
  });
}

async function waitRaf(page: Page, frames = 15): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let i = 0;
        let sawRaf = false;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        const step = () => {
          sawRaf = true;
          i += 1;
          if (i >= n) finish();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        const armStallEscape = () => {
          if (done) return;
          if (!sawRaf) {
            requestAnimationFrame(armStallEscape);
            return;
          }
          setTimeout(finish, Math.max(1200, n * 120));
        };
        requestAnimationFrame(armStallEscape);
      }),
    frames,
  );
}

async function ensureLayersOpen(page: Page): Promise<void> {
  const drawer = page.locator('aside[aria-label="Welthierarchie und Ebenen"]');
  if (await drawer.isVisible().catch(() => false)) return;
  await page.locator('[data-atlas-panel-fold="layers"]').click({ force: true });
  await expect(drawer).toBeVisible({ timeout: 10_000 });
}

async function focusNavNode(
  page: Page,
  label: string,
  expectedActiveSubstr: string,
): Promise<AtlasBridgeState> {
  await ensureLayersOpen(page);
  const navButtons = page.locator(
    'aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]',
  );
  const btn = navButtons.filter({ hasText: label }).first();
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.click();
  await expect
    .poll(
      async () => {
        const st = await getBridgeState(page);
        return st.focusIntent?.phase === 'arrived' &&
          st.zoomLayer.activeLabelDe.includes(expectedActiveSubstr)
          ? 1
          : 0;
      },
      { timeout: 15_000, message: `focus arrived at ${label}` },
    )
    .toBe(1);
  await waitRaf(page, 15);
  return getBridgeState(page);
}

function assertBoundsFiniteAndInsideWorld(
  label: string,
  bounds: AtlasWorldBounds | null,
  worldBounds: AtlasWorldBounds,
): void {
  expect(bounds, `${label} world bounds present`).not.toBeNull();
  if (!bounds) return;
  expect(Number.isFinite(bounds.minX), `${label} minX finite`).toBe(true);
  expect(Number.isFinite(bounds.minY), `${label} minY finite`).toBe(true);
  expect(Number.isFinite(bounds.maxX), `${label} maxX finite`).toBe(true);
  expect(Number.isFinite(bounds.maxY), `${label} maxY finite`).toBe(true);
  expect(bounds.maxX).toBeGreaterThan(bounds.minX);
  expect(bounds.maxY).toBeGreaterThan(bounds.minY);
  const eps = 1e-3;
  expect(bounds.minX).toBeGreaterThanOrEqual(worldBounds.minX - eps);
  expect(bounds.minY).toBeGreaterThanOrEqual(worldBounds.minY - eps);
  expect(bounds.maxX).toBeLessThanOrEqual(worldBounds.maxX + eps);
  expect(bounds.maxY).toBeLessThanOrEqual(worldBounds.maxY + eps);
}

async function fetchMapSnapshot(page: Page, mapId: string): Promise<MapSnapshot> {
  const origin = new URL(page.url()).origin;
  const res = await page.request.get(`/api/v1/worlds/atlas/maps/${encodeURIComponent(mapId)}`, {
    headers: { Origin: origin },
  });
  expect(res.ok(), `snapshot GET ${mapId}: ${res.status()}`).toBeTruthy();
  return (await res.json()) as MapSnapshot;
}

test.describe.serial('Atlas Slice 6 — World Zoom Streaming, Budgets, AuthZ & Mobile (#1319)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('#1319 continuous world→land→settlement→building→interior zoom, warm tile cache, preset budgets, AuthZ & 390×844 touch UI', async ({
    page,
    browser,
  }) => {
    test.setTimeout(process.env.CI ? 480_000 : 240_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await openDornhainAtlas3d(page);
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    await waitAtlas3dReady(page);
    await waitRaf(page, 18);

    // Wait for Multi-Map World Scene Graph + SpatialWorldModel hydration
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
            const st = b?.getState();
            const sp = b?.getSpatialState?.();
            return (st?.multiMap.activeMapIds.length ?? 0) >= 2 && sp?.ready ? 1 : 0;
          }),
        { timeout: 20_000, message: 'Multi-Map + SpatialWorldModel hydrated' },
      )
      .toBe(1);

    // ─── 1. Georeferenced Continuous World → Land → Settlement → Building → Interior Zoom ───
    const initialState = await getBridgeState(page);
    if (!initialState.zoomLayer.isWorldRoot) {
      await ensureLayersOpen(page);
      await page.locator('[data-atlas-nav-root]').click();
      await expect
        .poll(async () => (await getBridgeState(page)).zoomLayer.isWorldRoot, { timeout: 10_000 })
        .toBe(true);
      await waitRaf(page, 15);
    }

    const rootState = await getBridgeState(page);
    expect(rootState.renderer).toBe('three-js');
    expect(rootState.clearRootCount).toBe(0);
    expect(rootState.multiMap.ownPerMapTerrainCount).toBe(0);
    expect(rootState.zoomLayer.isWorldRoot).toBe(true);
    expect(rootState.zoomLayer.activeLabelDe).toMatch(/Welt|Donalu|Dornhain/);

    const worldBounds = await getWorldRootBounds(page);
    expect(worldBounds, 'World root bounds present').not.toBeNull();
    if (!worldBounds) throw new Error('World root bounds missing');
    assertBoundsFiniteAndInsideWorld('Welt', worldBounds, worldBounds);

    const westmarkState = await focusNavNode(page, 'Kontinent Westmark', 'Westmark');
    expect(westmarkState.zoomLayer.activeMapId).toBeTruthy();
    assertBoundsFiniteAndInsideWorld(
      'Kontinent Westmark',
      await getWorldBoundsForMap(page, westmarkState.zoomLayer.activeMapId!),
      worldBounds,
    );

    const nordreichState = await focusNavNode(page, 'Nordreich', 'Nordreich');
    expect(nordreichState.zoomLayer.activeMapId).toBeTruthy();
    assertBoundsFiniteAndInsideWorld(
      'Nordreich',
      await getWorldBoundsForMap(page, nordreichState.zoomLayer.activeMapId!),
      worldBounds,
    );

    const dornState = await focusNavNode(page, 'Dornhain', 'Dornhain');
    const dornMapId = dornState.multiMap.activeEditorMapId ?? dornState.zoomLayer.activeMapId;
    expect(dornMapId).toBeTruthy();
    assertBoundsFiniteAndInsideWorld(
      'Dornhain',
      await getWorldBoundsForMap(page, dornMapId!),
      worldBounds,
    );
    const dornWorldPos = { x: dornState.camera.x, z: dornState.camera.z };

    const tavernState = await focusNavNode(page, 'Taverne Zum Flüstern', 'Taverne');
    expect(tavernState.clearRootCount).toBe(0);
    expect(tavernState.multiMap.ownPerMapTerrainCount).toBe(0);

    const roomState = await focusNavNode(page, 'Schankraum', 'Schankraum');
    expect(roomState.ids.length).toBeGreaterThan(0);
    expect(roomState.clearRootCount).toBe(0);
    expect(roomState.multiMap.ownPerMapTerrainCount).toBe(0);

    // ─── 2. Zoom-Out → Zoom-In Warm Terrain Tile Cache & Budget Enforcement ───
    await page.evaluate(
      ({ mapId, x, z }) => {
        const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
        if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
        b.setFocusTargetMapId?.(mapId);
        b.setView({ x, z, span: 32 }, false);
      },
      { mapId: dornMapId!, x: dornWorldPos.x, z: dornWorldPos.z },
    );
    await waitRaf(page, 15);

    const closeState = await getBridgeState(page);
    expect(closeState.camera.span).toBeLessThanOrEqual(40);

    const summaryClose = await getStreamingSummary(page);
    expect(summaryClose.withinBudget).toBe(true);
    expect(summaryClose.authScopeKey).toContain('r=gm');
    expect(summaryClose.budget.presetId).toBe('balanced');
    expect(summaryClose.presetId).toBe('balanced');

    // Zoom out to World overview so Dornhain fine terrain chunks (LOD >= 3) leave wantedIds -> tileCache
    await page.evaluate(() => {
      const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
      if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
      b.setFocusTargetMapId?.(null);
      b.setView({ x: 500, z: 500, span: 420 }, false);
    });
    await waitRaf(page, 15);

    const summaryOverview = await getStreamingSummary(page);
    expect(summaryOverview.withinBudget).toBe(true);
    expect(summaryOverview.terrainCache.cachedCount).toBeGreaterThanOrEqual(1);
    expect(summaryOverview.terrainCache.estimatedBytes).toBeLessThanOrEqual(
      summaryOverview.budget.maxCacheBytes,
    );

    // Zoom back into Dornhain (span = 32) to trigger warm tileCache.take restoration
    await page.evaluate(
      ({ mapId, x, z }) => {
        const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
        if (!b) throw new Error('window.__sagatreeAtlas bridge missing');
        b.setFocusTargetMapId?.(mapId);
        b.setView({ x, z, span: 32 }, false);
      },
      { mapId: dornMapId!, x: dornWorldPos.x, z: dornWorldPos.z },
    );
    await waitRaf(page, 15);

    const summaryRevisit = await getStreamingSummary(page);
    expect(summaryRevisit.terrainCache.estimatedBytes).toBeLessThanOrEqual(
      summaryRevisit.budget.maxCacheBytes,
    );
    expect(summaryRevisit.withinBudget).toBe(true);
    expect(summaryRevisit.terrainCache.hits).toBeGreaterThanOrEqual(1);

    // ─── 3. Graphics Preset Budget Scaling & `lite` Survival ───
    const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
    await expect(presetSelect).toBeVisible({ timeout: 15_000 });
    const presetSelectBox = await presetSelect.boundingBox();
    expect(presetSelectBox).not.toBeNull();
    expect(presetSelectBox!.height).toBeGreaterThanOrEqual(36);

    await selectAtlasGraphicsPreset(page, 'high');
    await expect
      .poll(async () => (await getStreamingSummary(page)).presetId, { timeout: 15_000 })
      .toBe('high');
    await waitRaf(page, 10);
    const summaryHigh = await getStreamingSummary(page);
    expect(summaryHigh.presetId).toBe('high');
    expect(summaryHigh.budget.maxActiveMaps).toBe(14);
    expect(summaryHigh.withinBudget).toBe(true);

    // Switch to `lite` -> verify Custom WebGL / AtlasLite3D mounts cleanly
    await selectAtlasGraphicsPreset(page, 'lite');
    await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.locator('[data-atlas-three-workstation]')).toHaveCount(0);
    await waitAtlas3dReady(page);
    await waitRaf(page, 8);

    // Switch back to `balanced` -> verify Three.js workstation recovers cleanly
    await selectAtlasGraphicsPreset(page, 'balanced');
    await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({
      timeout: 90_000,
    });
    await waitAtlas3dReady(page);
    await waitRaf(page, 15);
    await expect
      .poll(
        async () => {
          const st = await getBridgeState(page);
          return st.renderer === 'three-js' && st.multiMap.activeMapIds.length >= 2 ? 1 : 0;
        },
        { timeout: 30_000, message: 'Three.js workstation restored after lite fallback' },
      )
      .toBe(1);

    const restoredDorn = await focusNavNode(page, 'Dornhain', 'Dornhain');
    expect(restoredDorn.renderer).toBe('three-js');
    expect(restoredDorn.ids.length).toBeGreaterThan(0);
    const summaryBalanced = await getStreamingSummary(page);
    expect(summaryBalanced.presetId).toBe('balanced');
    expect(summaryBalanced.withinBudget).toBe(true);

    // ─── 4. Host AuthZ, Party Redaction API + UI `Spieleransicht` Scope Purge ───
    const origin = new URL(page.url()).origin;
    const gmSnap = await fetchMapSnapshot(page, dornMapId!);
    expect(gmSnap.id).toBe(dornMapId);

    const anonCtx = await browser.newContext();
    try {
      const unauthRes = await anonCtx.request.get(
        `${origin}/api/v1/worlds/atlas/maps/${encodeURIComponent(dornMapId!)}`,
        { headers: { Origin: origin } },
      );
      expect(unauthRes.status()).toBe(401);
    } finally {
      await anonCtx.close();
    }

    const starterRes = await page.request.post('/api/v1/projects/ensure-starter', {
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      data: { slug: 'dornhain.whisper' },
    });
    expect(starterRes.ok()).toBeTruthy();
    const starterBody = (await starterRes.json()) as { id?: string; publicId?: string };
    const dornProjectId = starterBody.id;
    const dornSagaPublicId = starterBody.publicId;
    expect(dornProjectId, 'Dornhain starter project id').toBeTruthy();
    expect(dornSagaPublicId, 'Dornhain starter saga publicId').toBeTruthy();

    const gmListRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(gmSnap.worldProfileId)}/atlas/maps`,
      { headers: { Origin: origin } },
    );
    expect(gmListRes.ok()).toBeTruthy();
    const gmListBody = (await gmListRes.json()) as {
      maps?: Array<{ id: string; parentMapId: string | null; title?: string }>;
    };
    const rootWorldMap = gmListBody.maps?.find((m) => m.parentMapId === null);
    const kryptaMap = gmListBody.maps?.find((m) => /krypta/i.test(m.title ?? ''));

    const pvListRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(gmSnap.worldProfileId)}/atlas/maps?playerView=true&sagaPublicId=${encodeURIComponent(dornSagaPublicId!)}`,
      { headers: { Origin: origin } },
    );
    expect(pvListRes.ok()).toBeTruthy();
    const pvListBodyText = await pvListRes.text();
    expect(pvListBodyText).not.toMatch(/Krypta|crypt|"secret"\s*:\s*true/i);

    if (kryptaMap) {
      const secretRes = await page.request.get(
        `/api/v1/worlds/atlas/maps/${encodeURIComponent(kryptaMap.id)}?playerView=true&sagaPublicId=${encodeURIComponent(dornSagaPublicId!)}`,
        { headers: { Origin: origin } },
      );
      expect([403, 404]).toContain(secretRes.status());
    }

    // Navigate to Saga World Atlas route to verify fail-closed Spieleransicht & live GM <-> Player scope switch
    let ignoreBenignPlayerView404 = false;
    const sagaPageConsoleErrors: string[] = [];
    page.removeAllListeners('console');
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (
        (ignoreBenignPlayerView404 && /status of 404|404 \(Not Found\)/i.test(text)) ||
        /Function components cannot be given refs.*SheetTrigger/is.test(text)
      ) {
        return;
      }
      sagaPageConsoleErrors.push(text);
    });

    await page.goto(`/sagas/${encodeURIComponent(dornSagaPublicId!)}/world/map`);
    await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({
      timeout: 45_000,
    });
    const mode3dBtn = page.locator('[data-atlas-surface-mode="3d"]').first();
    const mode2dBtn = page.locator('[data-atlas-surface-mode="2d"]').first();
    await expect(mode3dBtn.or(mode2dBtn)).toBeVisible({ timeout: 60_000 });
    if ((await mode3dBtn.count()) === 0) {
      await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
    }
    await waitAtlas3dReady(page);
    await waitRaf(page, 12);

    const viewToggleBtn = page.locator('[data-atlas-view-toggle]').first();
    await expect(viewToggleBtn).toBeVisible({ timeout: 20_000 });
    const sagaGmSummary = await getStreamingSummary(page);
    expect(sagaGmSummary.authScopeKey).toContain('r=gm');
    expect(sagaGmSummary.authScopeKey).toContain(dornSagaPublicId!);

    // If unrevealed root map returns P0002 under Spieleransicht, workstation must unmount fail-closed and clear __sagatreeAtlas
    ignoreBenignPlayerView404 = true;
    await viewToggleBtn.click();
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const ws = document.querySelector('[data-atlas-three-workstation]');
            const bridge = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
            const hasAlert = Boolean(document.querySelector('[role="alert"]'));
            const statusText = document.querySelector('[data-world-atlas-workbench] [role="status"]')?.textContent ?? '';
            const unmountedFailClosed =
              !ws && !bridge && (hasAlert || /Noch keine Karte/i.test(statusText));
            const switchedToPlayer = Boolean(
              bridge && bridge.getStreamingSummary().authScopeKey.includes('r=player'),
            );
            return unmountedFailClosed || switchedToPlayer ? 1 : 0;
          }),
        { timeout: 20_000, message: 'Spieleransicht applied fail-closed without leaking GM bridge' },
      )
      .toBe(1);

    const bridgeAfterToggle = await page.evaluate(() => {
      const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
      return b ? b.getStreamingSummary() : null;
    });
    if (bridgeAfterToggle) {
      expect(bridgeAfterToggle.authScopeKey).toContain('r=player');
      expect(bridgeAfterToggle.authScopeKey).toContain(dornSagaPublicId!);
    } else {
      // Unrevealed world in starter saga: verify reveal -> live r=player Three.js mount, then restore reveal
      const bindingsRes = await page.request.get(
        `/api/v1/sagas/${encodeURIComponent(dornSagaPublicId!)}/bindings`,
        { headers: { Origin: origin } },
      );
      expect(bindingsRes.ok()).toBeTruthy();
      const bindingsBody = (await bindingsRes.json()) as {
        bindings?: Array<{ id: string; assetKind?: string; targetId?: string; reveal?: string }>;
      };
      const rootBinding = bindingsBody.bindings?.find(
        (b) => rootWorldMap && b.targetId === rootWorldMap.id,
      );
      if (rootBinding && rootBinding.reveal !== 'party') {
        const prevReveal = rootBinding.reveal ?? 'gm';
        const revRes = await page.request.post(
          `/api/v1/projects/${encodeURIComponent(dornProjectId!)}/bindings/${encodeURIComponent(rootBinding.id)}/reveal`,
          { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: { reveal: 'party' } },
        );
        expect(revRes.ok()).toBeTruthy();
        try {
          // Return to Vollansicht then back to Spieleransicht so the revealed root hydrates under r=player
          await viewToggleBtn.click();
          await waitAtlas3dReady(page);
          await viewToggleBtn.click();
          await expect
            .poll(
              async () =>
                page.evaluate(() => {
                  const b = (window as unknown as { __sagatreeAtlas?: AtlasBridge }).__sagatreeAtlas;
                  return b?.getStreamingSummary().authScopeKey ?? '';
                }),
              { timeout: 20_000, message: 'Three.js streaming authScopeKey switched to r=player' },
            )
            .toContain('r=player');
          const sagaPlayerSummary = await getStreamingSummary(page);
          expect(sagaPlayerSummary.authScopeKey).toContain(dornSagaPublicId!);
          expect(Array.isArray(sagaPlayerSummary.excludedUnlocatedIds)).toBe(true);
        } finally {
          await page.request.post(
            `/api/v1/projects/${encodeURIComponent(dornProjectId!)}/bindings/${encodeURIComponent(rootBinding.id)}/reveal`,
            { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: { reveal: prevReveal } },
          );
        }
      }
    }

    await viewToggleBtn.click();
    await waitAtlas3dReady(page);
    await expect
      .poll(async () => (await getStreamingSummary(page)).authScopeKey, {
        timeout: 20_000,
        message: 'Three.js streaming authScopeKey returned to r=gm',
      })
      .toContain('r=gm');
    await waitRaf(page, 8);
    ignoreBenignPlayerView404 = false;

    // ─── 5. Mobile 390×844 Touch & Adaptive UI Check ───
    await page.setViewportSize({ width: 390, height: 844 });
    await waitRaf(page, 8);

    const layersFoldBtn = page.locator('[data-atlas-panel-fold="layers"]').first();
    const toolsFoldBtn = page.locator('[data-atlas-panel-fold="tools"]').first();
    await expect(layersFoldBtn).toBeVisible();
    await expect(toolsFoldBtn).toBeVisible();

    const layersFoldBox = await layersFoldBtn.boundingBox();
    expect(layersFoldBox).not.toBeNull();
    expect(layersFoldBox!.height).toBeGreaterThanOrEqual(44);
    expect(layersFoldBox!.width).toBeGreaterThanOrEqual(44);

    const toolsFoldBox = await toolsFoldBtn.boundingBox();
    expect(toolsFoldBox).not.toBeNull();
    expect(toolsFoldBox!.height).toBeGreaterThanOrEqual(44);
    expect(toolsFoldBox!.width).toBeGreaterThanOrEqual(44);

    // Ensure both drawers start collapsed before verifying topbar/taskbar bounds
    if ((await layersFoldBtn.getAttribute('aria-expanded')) === 'true') {
      await layersFoldBtn.click({ force: true });
    }
    if ((await toolsFoldBtn.getAttribute('aria-expanded')) === 'true') {
      await toolsFoldBtn.click({ force: true });
    }
    await waitRaf(page, 4);

    const canvas = page
      .locator('canvas[aria-label="Interaktive Three.js 3D-Weltkarte"]')
      .first();
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveClass(/\btouch-none\b/);

    const topBarBox = await page.locator('[data-atlas-workstation-topbar]').first().boundingBox();
    expect(topBarBox).not.toBeNull();
    expect(topBarBox!.x).toBeGreaterThanOrEqual(-0.5);
    expect(topBarBox!.x + topBarBox!.width).toBeLessThanOrEqual(390.5);

    const taskBarBox = await page.locator('[data-atlas-bottom-taskbar]').first().boundingBox();
    expect(taskBarBox).not.toBeNull();
    expect(taskBarBox!.x).toBeGreaterThanOrEqual(-0.5);
    expect(taskBarBox!.x + taskBarBox!.width).toBeLessThanOrEqual(390.5);

    const gridBtnBox = await page.locator('[data-atlas-grid-toggle]').first().boundingBox();
    expect(gridBtnBox).not.toBeNull();
    expect(gridBtnBox!.height).toBeGreaterThanOrEqual(44);
    expect(gridBtnBox!.width).toBeGreaterThanOrEqual(44);

    const compassBox = await page.locator('[data-atlas-compass-dial]').first().boundingBox();
    expect(compassBox).not.toBeNull();
    expect(compassBox!.height).toBeGreaterThanOrEqual(44);
    expect(compassBox!.width).toBeGreaterThanOrEqual(44);

    await ensureLayersOpen(page);
    await waitRaf(page, 4);
    const layersDrawer = page.locator('aside[aria-label="Welthierarchie und Ebenen"]').first();
    await expect(layersDrawer).toBeVisible();
    const drawerBox = await layersDrawer.boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(drawerBox!.width).toBeLessThanOrEqual(390.5);
    expect(drawerBox!.x + drawerBox!.width).toBeLessThanOrEqual(390.5);
    await layersFoldBtn.click({ force: true });

    await toolsFoldBtn.click({ force: true });
    await waitRaf(page, 4);
    const toolsDrawer = page.locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]').first();
    await expect(toolsDrawer).toBeVisible();
    const toolsDrawerBox = await toolsDrawer.boundingBox();
    expect(toolsDrawerBox).not.toBeNull();
    expect(toolsDrawerBox!.width).toBeLessThanOrEqual(390.5);
    expect(toolsDrawerBox!.x + toolsDrawerBox!.width).toBeLessThanOrEqual(390.5);

    const docOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(docOverflow).toBe(false);

    expect(pageErrors, `unexpected pageerrors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `unexpected console.errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(
      sagaPageConsoleErrors,
      `unexpected saga console.errors: ${sagaPageConsoleErrors.join(' | ')}`,
    ).toEqual([]);
  });
});
