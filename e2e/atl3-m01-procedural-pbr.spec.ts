/**
 * ATL3-M01 (#1297) — Procedural PBR Materials, Quality Presets & Lifecycle Browser E2E.
 * Location: e2e/atl3-m01-procedural-pbr.spec.ts
 *
 * Host-gated against real Host SQLite + Better Auth + Vite proxy (`SAGATREE_BROWSER_E2E_HOST=1`).
 * Covers:
 *  1. Procedural PBR top-down (`ortho-topdown`) vs oblique (`diorama-oblique`) parity & surface richness on Dornhain.
 *  2. `high` / `balanced` / `lite` quality preset transitions & fallback safety.
 *  3. Repeated 2D <-> 3D lifecycle & WebGL context loss/restore via `WEBGL_lose_context`.
 */

import { expect, test, type ConsoleMessage, type Page, type Response } from '@playwright/test';
import { openDornhainAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';
import { dashboardReadyLocator, E2E_LOCAL_ADMIN_PASSWORD, E2E_LOCAL_ADMIN_USER } from './helpers/auth';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const GRAPHICS_PRESET_STORAGE_KEY = 'sagatree-atlas-graphics-preset';

type AtlasCameraMode = 'ortho-topdown' | 'diorama-oblique' | 'perspective';
type AtlasGraphicsPresetId = 'lite' | 'balanced' | 'high';

type AtlasCameraView = {
  readonly mode: AtlasCameraMode;
  readonly x: number;
  readonly z: number;
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
};

type AtlasBridgeState = {
  readonly mode: string;
  readonly renderer: string;
  readonly calls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly contextLost: boolean;
  readonly clearRootCount: number;
  readonly activeMapCount: number;
  readonly camera: AtlasCameraView;
  readonly multiMap: {
    readonly activeMapIds: readonly string[];
    readonly activeEditorMapId: string | null;
  };
  readonly focusIntent: {
    readonly targetMapId: string;
    readonly targetPlaceId: string | null;
    readonly labelDe: string;
    readonly phase: 'flying' | 'arrived';
  } | null;
  readonly zoomLayer: {
    readonly activeMapId: string | null;
    readonly activePlaceId: string | null;
    readonly activeLabelDe: string;
  };
  readonly ids: readonly string[];
};

type AtlasStreamingSummary = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly withinBudget: boolean;
};

type AtlasMaterialSummary = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly fallbackActive: boolean;
  readonly liveTextures: number;
  readonly liveMaterials: number;
  readonly scopePurges: number;
  readonly hits: number;
  readonly misses: number;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly setView?: (next: Partial<AtlasCameraView>, animate?: boolean) => void;
  readonly getStreamingSummary?: () => AtlasStreamingSummary;
  readonly getMaterialSummary?: () => AtlasMaterialSummary;
};

type AtlasWindow = Window & {
  __sagatreeAtlas?: AtlasBridge;
  __atl3M01LoseCtx?: WEBGL_lose_context | null;
};

type CanvasPixelMetrics = {
  readonly width: number;
  readonly height: number;
  readonly distinctColors: number;
  readonly lumaStdDev: number;
  readonly rgbVarianceSum: number;
};

type RuntimeErrorTracker = {
  readonly errors: string[];
  readonly detach: () => void;
};

function attachRuntimeErrorTracker(page: Page): RuntimeErrorTracker {
  const errors: string[] = [];

  const onPageError = (err: Error): void => {
    errors.push(`pageerror: ${err.message}`);
  };

  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/webgl|shader|context lost/i.test(text)) {
      errors.push(`console.error: ${text}`);
    }
  };

  const onResponse = (response: Response): void => {
    const status = response.status();
    if (status < 500) return;
    try {
      const parsed = new URL(response.url());
      if (parsed.pathname.startsWith('/api/')) {
        errors.push(`api ${status}: ${parsed.pathname}`);
      }
    } catch {
      /* ignore non-HTTP URLs */
    }
  };

  page.on('pageerror', onPageError);
  page.on('console', onConsole);
  page.on('response', onResponse);

  return {
    errors,
    detach: () => {
      page.off('pageerror', onPageError);
      page.off('console', onConsole);
      page.off('response', onResponse);
    },
  };
}

async function getBridgeState(page: Page): Promise<AtlasBridgeState> {
  return page.evaluate(() => {
    const bridge = (window as AtlasWindow).__sagatreeAtlas;
    if (!bridge) throw new Error('window.__sagatreeAtlas bridge missing');
    return bridge.getState();
  });
}

async function getStreamingSummary(page: Page): Promise<AtlasStreamingSummary | null> {
  return page.evaluate(() => {
    const bridge = (window as AtlasWindow).__sagatreeAtlas;
    return bridge?.getStreamingSummary?.() ?? null;
  });
}

async function getMaterialSummary(page: Page): Promise<AtlasMaterialSummary | null> {
  return page.evaluate(() => {
    const bridge = (window as AtlasWindow).__sagatreeAtlas;
    return bridge?.getMaterialSummary?.() ?? null;
  });
}

async function setBridgeView(
  page: Page,
  next: Partial<AtlasCameraView>,
  animate = false,
): Promise<void> {
  await page.evaluate(
    ({ view, shouldAnimate }) => {
      const bridge = (window as AtlasWindow).__sagatreeAtlas;
      if (!bridge?.setView) {
        throw new Error('window.__sagatreeAtlas.setView missing');
      }
      bridge.setView(view, shouldAnimate);
    },
    { view: next, shouldAnimate: animate },
  );
}

async function waitRaf(page: Page, frames = 10): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let i = 0;
        let sawRaf = false;
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          resolve();
        };
        const step = (): void => {
          sawRaf = true;
          i += 1;
          if (i >= count) finish();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        const armFallback = (): void => {
          if (done) return;
          if (!sawRaf) {
            requestAnimationFrame(armFallback);
            return;
          }
          setTimeout(finish, Math.max(1200, count * 120));
        };
        requestAnimationFrame(armFallback);
      }),
    frames,
  );
}

async function ensureThreeWorkstationReady(page: Page): Promise<void> {
  await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({
    timeout: 90_000,
  });
  await waitAtlas3dReady(page);
  await expect
    .poll(
      async () => {
        const st = await getBridgeState(page);
        return st.renderer === 'three-js' && st.multiMap.activeMapIds.length >= 2 && st.triangles > 0
          ? 1
          : 0;
      },
      { timeout: 30_000, message: 'Three.js workstation hydrated with multi-map geometry' },
    )
    .toBe(1);
  await waitRaf(page, 10);
}

async function ensureLayersOpen(page: Page): Promise<void> {
  const drawer = page.locator('aside[aria-label="Welthierarchie und Ebenen"]').first();
  if (await drawer.isVisible().catch(() => false)) return;
  await page.locator('[data-atlas-panel-fold="layers"]').first().click();
  await expect(drawer).toBeVisible({ timeout: 10_000 });
}

async function ensureDrawersCollapsed(page: Page): Promise<void> {
  const layersFold = page.locator('[data-atlas-panel-fold="layers"]').first();
  if ((await layersFold.getAttribute('aria-expanded')) === 'true') {
    await layersFold.click();
  }
  const toolsFold = page.locator('[data-atlas-panel-fold="tools"]').first();
  if ((await toolsFold.getAttribute('aria-expanded')) === 'true') {
    await toolsFold.click();
  }
  await waitRaf(page, 4);
}

async function focusNavNode(
  page: Page,
  label: string,
  expectedActiveSubstr: string,
): Promise<AtlasBridgeState> {
  await ensureLayersOpen(page);
  const btn = page
    .locator('aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]')
    .filter({ hasText: label })
    .first();
  await expect(btn).toBeVisible({ timeout: 15_000 });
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
      { timeout: 20_000, message: `focus arrived at ${label}` },
    )
    .toBe(1);
  await waitRaf(page, 10);
  return getBridgeState(page);
}

async function sampleCanvasPixelMetrics(
  page: Page,
  selector: string,
  requireWebglActive: boolean,
): Promise<CanvasPixelMetrics> {
  return page.evaluate(
    async ({ sel, checkWebgl }) => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const canvas = document.querySelector<HTMLCanvasElement>(sel);
      if (!canvas) throw new Error(`Canvas missing for selector: ${sel}`);
      if (checkWebgl) {
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        if (gl?.isContextLost()) {
          throw new Error('Cannot sample WebGL pixels while context is lost');
        }
      }
      const width = canvas.width;
      const height = canvas.height;
      if (width <= 0 || height <= 0) {
        throw new Error(`Invalid canvas dimensions: ${width}x${height}`);
      }
      const probe = document.createElement('canvas');
      probe.width = Math.min(256, width);
      probe.height = Math.min(256, height);
      const ctx = probe.getContext('2d');
      if (!ctx) throw new Error('2D probe context unavailable');
      ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
      const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
      const n = probe.width * probe.height;
      const luma = new Float32Array(n);
      const colors = new Set<number>();
      let lumaSum = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (let i = 0; i < n; i += 1) {
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        luma[i] = y;
        lumaSum += y;
        rSum += r;
        gSum += g;
        bSum += b;
        colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
      }
      const lumaMean = lumaSum / n;
      const rMean = rSum / n;
      const gMean = gSum / n;
      const bMean = bSum / n;
      let lumaVar = 0;
      let rVar = 0;
      let gVar = 0;
      let bVar = 0;
      for (let i = 0; i < n; i += 1) {
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        lumaVar += (luma[i] - lumaMean) ** 2;
        rVar += (r - rMean) ** 2;
        gVar += (g - gMean) ** 2;
        bVar += (b - bMean) ** 2;
      }
      return {
        width,
        height,
        distinctColors: colors.size,
        lumaStdDev: Math.round(Math.sqrt(lumaVar / n) * 100) / 100,
        rgbVarianceSum: Math.round(((rVar + gVar + bVar) / n) * 100) / 100,
      };
    },
    { sel: selector, checkWebgl: requireWebglActive },
  );
}

async function assertThreeCanvasNonBlank(
  page: Page,
  contextLabel: string,
): Promise<{ readonly state: AtlasBridgeState; readonly pixels: CanvasPixelMetrics }> {
  const state = await getBridgeState(page);
  expect(state.contextLost, `${contextLabel}: contextLost === false`).toBe(false);
  expect(state.calls, `${contextLabel}: calls > 0`).toBeGreaterThan(0);
  expect(state.triangles, `${contextLabel}: triangles > 0`).toBeGreaterThan(0);
  expect(state.geometries, `${contextLabel}: geometries > 0`).toBeGreaterThan(0);

  const pixels = await sampleCanvasPixelMetrics(
    page,
    '[data-atlas-three-workstation] canvas',
    true,
  );
  expect(pixels.distinctColors, `${contextLabel}: distinctColors >= 16`).toBeGreaterThanOrEqual(16);
  expect(pixels.lumaStdDev, `${contextLabel}: lumaStdDev >= 3`).toBeGreaterThanOrEqual(3);
  expect(pixels.rgbVarianceSum, `${contextLabel}: rgbVarianceSum > 0`).toBeGreaterThan(0);
  return { state, pixels };
}

function canonicalFeatureIds(ids: readonly string[]): string[] {
  return [...ids].filter((id) => !id.startsWith('__')).sort();
}

async function openDornhainSafe(page: Page): Promise<void> {
  await page.goto('/');
  const loginTab = page.getByRole('tab', { name: 'Login' });
  const ready = dashboardReadyLocator(page);
  await loginTab.or(ready).first().waitFor({ state: 'visible', timeout: 45_000 });
  if (await loginTab.isVisible()) {
    const idInput = page.locator('#login-identifier');
    const pwInput = page.locator('#login-password');
    await idInput.fill(E2E_LOCAL_ADMIN_USER);
    await expect(idInput).toHaveValue(E2E_LOCAL_ADMIN_USER);
    await pwInput.fill(E2E_LOCAL_ADMIN_PASSWORD);
    await expect(pwInput).toHaveValue(E2E_LOCAL_ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Einloggen' }).click();
    await expect(ready).toBeVisible({ timeout: 45_000 });
  }
  await openDornhainAtlas3d(page);
}

test.describe.serial('ATL3-M01 (#1297) — Procedural PBR Materials, Presets & Lifecycle (Host E2E)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('1. Procedural PBR top-down vs oblique visual parity & surface richness on Dornhain', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    const tracker = attachRuntimeErrorTracker(page);
    try {
      await openDornhainSafe(page);
      await ensureThreeWorkstationReady(page);

      const focusedDorn = await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const baseCam = focusedDorn.camera;

      // 1a) Fixed-camera diorama-oblique (animations disabled)
      await setBridgeView(
        page,
        {
          mode: 'diorama-oblique',
          x: baseCam.x,
          z: baseCam.z,
          span: baseCam.span,
          yawRad: 0.42,
          pitchRad: 0.96,
        },
        false,
      );
      await expect
        .poll(async () => (await getBridgeState(page)).camera.mode, { timeout: 10_000 })
        .toBe('diorama-oblique');
      await waitRaf(page, 10);

      const obliqueCheck = await assertThreeCanvasNonBlank(page, 'Dornhain/diorama-oblique');
      expect(obliqueCheck.state.clearRootCount, 'diorama-oblique clearRootCount === 0').toBe(0);
      const obliqueIds = canonicalFeatureIds(obliqueCheck.state.ids);
      expect(obliqueIds.length, 'Dornhain canonical features visible').toBeGreaterThan(0);

      const obliqueMat = await getMaterialSummary(page);
      expect(
        obliqueMat,
        'window.__sagatreeAtlas.getMaterialSummary() must be wired on Three.js workstation',
      ).not.toBeNull();
      if (!obliqueMat) throw new Error('getMaterialSummary() returned null');
      expect(obliqueMat.fallbackActive, 'diorama-oblique fallbackActive === false').toBe(false);
      expect(['balanced', 'high']).toContain(obliqueMat.presetId);
      expect(obliqueMat.liveTextures, 'liveTextures > 0 on balanced/high').toBeGreaterThan(0);
      expect(obliqueMat.liveMaterials, 'liveMaterials > 0').toBeGreaterThan(0);
      expect(obliqueMat.authScopeKey.trim().length, 'valid authScopeKey').toBeGreaterThan(0);

      // 1b) Fixed-camera ortho-topdown on the exact same Dornhain target (animations disabled)
      await setBridgeView(
        page,
        {
          mode: 'ortho-topdown',
          x: baseCam.x,
          z: baseCam.z,
          span: baseCam.span,
          yawRad: 0,
          pitchRad: Math.PI / 2,
        },
        false,
      );
      await expect
        .poll(async () => (await getBridgeState(page)).camera.mode, { timeout: 10_000 })
        .toBe('ortho-topdown');
      await waitRaf(page, 10);

      const topdownCheck = await assertThreeCanvasNonBlank(page, 'Dornhain/ortho-topdown');
      expect(topdownCheck.state.clearRootCount, 'ortho-topdown clearRootCount === 0').toBe(0);
      const topdownIds = canonicalFeatureIds(topdownCheck.state.ids);
      expect(topdownIds, 'canonical object/feature visibility parity across views').toEqual(
        obliqueIds,
      );

      const topdownMat = await getMaterialSummary(page);
      expect(topdownMat).not.toBeNull();
      if (!topdownMat) throw new Error('getMaterialSummary() returned null in ortho-topdown');
      expect(topdownMat.fallbackActive).toBe(false);
      expect(topdownMat.liveTextures).toBeGreaterThan(0);
      expect(topdownMat.authScopeKey).toBe(obliqueMat.authScopeKey);

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('2. Quality presets (high -> balanced -> lite -> balanced) & fallback safety', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    const tracker = attachRuntimeErrorTracker(page);
    try {
      await openDornhainSafe(page);
      await ensureThreeWorkstationReady(page);
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
      await expect(presetSelect).toBeVisible({ timeout: 15_000 });

      // 2a) Switch to `high`
      await presetSelect.selectOption('high');
      await expect(presetSelect).toHaveValue('high', { timeout: 15_000 });
      await ensureThreeWorkstationReady(page);
      await expect
        .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
          timeout: 20_000,
          message: 'getMaterialSummary().presetId === high',
        })
        .toBe('high');
      await waitRaf(page, 10);

      const highRender = await assertThreeCanvasNonBlank(page, 'preset/high');
      expect(highRender.state.clearRootCount).toBe(0);
      const highMat = await getMaterialSummary(page);
      expect(highMat).not.toBeNull();
      if (!highMat) throw new Error('getMaterialSummary() returned null on high');
      expect(highMat.fallbackActive).toBe(false);
      expect(highMat.liveTextures).toBeGreaterThan(0);
      expect(highMat.liveMaterials).toBeGreaterThan(0);
      expect(highMat.authScopeKey.trim().length).toBeGreaterThan(0);

      // 2b) Switch to `balanced`
      await presetSelect.selectOption('balanced');
      await expect(presetSelect).toHaveValue('balanced', { timeout: 15_000 });
      await ensureThreeWorkstationReady(page);
      await expect
        .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
          timeout: 20_000,
          message: 'getMaterialSummary().presetId === balanced',
        })
        .toBe('balanced');
      await waitRaf(page, 10);

      const balancedRender = await assertThreeCanvasNonBlank(page, 'preset/balanced');
      expect(balancedRender.state.clearRootCount).toBe(0);
      const balancedMat = await getMaterialSummary(page);
      expect(balancedMat).not.toBeNull();
      if (!balancedMat) throw new Error('getMaterialSummary() returned null on balanced');
      expect(balancedMat.fallbackActive).toBe(false);
      expect(balancedMat.liveTextures).toBeGreaterThan(0);
      expect(balancedMat.liveMaterials).toBeGreaterThan(0);

      // 2c) Switch to `lite` — either Three.js lite tier (drops normal/roughness GPU maps) or Custom-WebGL / Lite3D fallback
      await presetSelect.selectOption('lite');
      await expect(presetSelect).toHaveValue('lite', { timeout: 15_000 });
      await expect
        .poll(
          async () =>
            page.evaluate((key) => {
              try {
                return localStorage.getItem(key);
              } catch {
                return null;
              }
            }, GRAPHICS_PRESET_STORAGE_KEY),
          { timeout: 10_000, message: 'graphics preset persisted as lite' },
        )
        .toBe('lite');
      await waitAtlas3dReady(page);
      await waitRaf(page, 10);

      const threeMountedOnLite =
        (await page.locator('[data-atlas-three-workstation]').count()) > 0;
      if (threeMountedOnLite) {
        await expect
          .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
            timeout: 20_000,
            message: 'getMaterialSummary().presetId === lite',
          })
          .toBe('lite');
        const liteRender = await assertThreeCanvasNonBlank(page, 'preset/lite-three');
        expect(liteRender.state.clearRootCount).toBeLessThanOrEqual(1);
        const liteMat = await getMaterialSummary(page);
        expect(liteMat).not.toBeNull();
        if (liteMat) {
          expect(liteMat.liveTextures).toBeLessThan(highMat.liveTextures);
        }
      } else {
        await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({
          timeout: 60_000,
        });
        const litePixels = await sampleCanvasPixelMetrics(
          page,
          '[data-atlas-native-3d-host] canvas:not(.hidden)',
          false,
        );
        expect(litePixels.distinctColors, 'lite fallback non-blank colors').toBeGreaterThanOrEqual(8);
        expect(litePixels.lumaStdDev, 'lite fallback non-blank contrast').toBeGreaterThanOrEqual(2);
      }

      // 2d) Switch back to `balanced` — verify Three.js workstation + procedural PBR recover cleanly
      await presetSelect.selectOption('balanced');
      await expect(presetSelect).toHaveValue('balanced', { timeout: 15_000 });
      await ensureThreeWorkstationReady(page);
      await expect
        .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
          timeout: 20_000,
          message: 'getMaterialSummary().presetId restored to balanced',
        })
        .toBe('balanced');

      const restoredRender = await assertThreeCanvasNonBlank(page, 'preset/restored-balanced');
      expect(restoredRender.state.clearRootCount).toBe(0);
      const restoredStreaming = await getStreamingSummary(page);
      if (restoredStreaming) {
        expect(restoredStreaming.presetId).toBe('balanced');
      }
      const restoredMat = await getMaterialSummary(page);
      expect(restoredMat).not.toBeNull();
      if (!restoredMat) throw new Error('getMaterialSummary() returned null after balanced restore');
      expect(restoredMat.fallbackActive).toBe(false);
      expect(restoredMat.liveTextures).toBeGreaterThan(0);
      expect(restoredMat.authScopeKey).toBe(highMat.authScopeKey);

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('3. Repeated 2D <-> 3D lifecycle & WebGL context loss/restore', async ({ page }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    const tracker = attachRuntimeErrorTracker(page);
    try {
      await openDornhainSafe(page);
      await ensureThreeWorkstationReady(page);
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      // 3a) Repeated Split 2D+3D <-> 3D and Draufsicht <-> 3D toggles on Three.js
      const splitToggle = page.locator('[data-atlas-split-toggle]').first();
      const surfaceToggle = page.locator('[data-atlas-surface-toggle]').first();
      const view3dBtn = page.getByRole('button', { name: '3D', exact: true }).first();
      await expect(splitToggle).toBeVisible({ timeout: 15_000 });
      await expect(surfaceToggle).toBeVisible({ timeout: 15_000 });

      for (let cycle = 0; cycle < 2; cycle += 1) {
        await splitToggle.click();
        await expect(page.locator('[data-atlas-split-2d] canvas').first()).toBeVisible({
          timeout: 15_000,
        });
        await waitRaf(page, 6);
        const split2dMetrics = await sampleCanvasPixelMetrics(
          page,
          '[data-atlas-split-2d] canvas',
          false,
        );
        expect(
          split2dMetrics.distinctColors,
          `cycle ${cycle + 1} split 2D canvas non-blank`,
        ).toBeGreaterThanOrEqual(4);
        await assertThreeCanvasNonBlank(page, `split-cycle-${cycle + 1}`);

        await view3dBtn.click();
        await expect(page.locator('[data-atlas-split-2d]')).toHaveCount(0, { timeout: 10_000 });

        await surfaceToggle.click();
        await expect
          .poll(async () => (await getBridgeState(page)).camera.mode, { timeout: 10_000 })
          .toBe('ortho-topdown');
        await waitRaf(page, 6);
        await assertThreeCanvasNonBlank(page, `draufsicht-cycle-${cycle + 1}`);

        await view3dBtn.click();
        await expect
          .poll(async () => (await getBridgeState(page)).camera.mode, { timeout: 10_000 })
          .toBe('diorama-oblique');
      }

      // 3b) Full 2D surface unmount <-> Three.js 3D remount cycle (via lite 2D Draufsicht -> 3D -> balanced)
      const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
      await presetSelect.selectOption('lite');
      await expect(presetSelect).toHaveValue('lite', { timeout: 15_000 });
      await expect
        .poll(
          async () => {
            const nativeCount = await page.locator('[data-atlas-native-3d-host]').count();
            if (nativeCount > 0) return 'native';
            const summary = await getMaterialSummary(page);
            return summary?.presetId === 'lite' ? 'three-lite' : 'pending';
          },
          { timeout: 90_000, message: 'lite mode settled cleanly before 2D/3D cycle' },
        )
        .not.toBe('pending');
      await waitAtlas3dReady(page);

      for (let cycle = 0; cycle < 2; cycle += 1) {
        await page.locator('[data-atlas-surface-toggle]').first().click();
        await expect(page.locator('[data-atlas-surface-mode="2d"]').first()).toBeVisible({
          timeout: 20_000,
        });
        await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
        await expect(page.locator('[data-atlas-surface-mode="3d"]').first()).toBeVisible({
          timeout: 20_000,
        });
        await waitAtlas3dReady(page);
      }

      await presetSelect.selectOption('balanced');
      await ensureThreeWorkstationReady(page);
      await assertThreeCanvasNonBlank(page, 'post-2d-3d-remount');

      // 3c) Trigger WebGL context loss/restore via WEBGL_lose_context (synthetic fallback if unavailable)
      const lossMode = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-atlas-three-workstation] canvas',
        );
        if (!canvas) throw new Error('Three.js WebGL canvas missing');
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        const ext = gl?.getExtension('WEBGL_lose_context') ?? null;
        const win = window as AtlasWindow;
        win.__atl3M01LoseCtx = ext;
        if (ext) {
          ext.loseContext();
          return 'extension' as const;
        }
        const lostEvent = new Event('webglcontextlost', { cancelable: true });
        canvas.dispatchEvent(lostEvent);
        if (!lostEvent.defaultPrevented) {
          throw new Error('webglcontextlost event was not preventDefault-ed by Three runtime');
        }
        return 'synthetic' as const;
      });

      await expect
        .poll(async () => (await getBridgeState(page)).contextLost, {
          timeout: 15_000,
          message: 'Three runtime enters contextLost === true',
        })
        .toBe(true);
      await expect(page.locator('[data-atlas-context-lost="true"]').first()).toBeVisible({
        timeout: 15_000,
      });

      await page.evaluate((mode) => {
        const win = window as AtlasWindow;
        if (mode === 'extension' && win.__atl3M01LoseCtx) {
          win.__atl3M01LoseCtx.restoreContext();
          win.__atl3M01LoseCtx = null;
          return;
        }
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-atlas-three-workstation] canvas',
        );
        if (!canvas) throw new Error('Three.js WebGL canvas missing on restore');
        canvas.dispatchEvent(new Event('webglcontextrestored'));
      }, lossMode);

      await expect
        .poll(async () => (await getBridgeState(page)).contextLost, {
          timeout: 20_000,
          message: 'Three runtime restores contextLost === false',
        })
        .toBe(false);
      await expect(page.locator('[data-atlas-context-lost="true"]')).toHaveCount(0, {
        timeout: 20_000,
      });

      await waitRaf(page, 12);
      await expect
        .poll(
          async () => {
            const st = await getBridgeState(page);
            return !st.contextLost && st.calls > 0 && st.triangles > 0 ? 1 : 0;
          },
          { timeout: 20_000, message: 'Three runtime resumes rendering after context restore' },
        )
        .toBe(1);

      await assertThreeCanvasNonBlank(page, 'post-webgl-context-restore');
      const restoredMat = await getMaterialSummary(page);
      expect(restoredMat).not.toBeNull();
      if (restoredMat) {
        expect(restoredMat.fallbackActive).toBe(false);
        expect(restoredMat.liveTextures).toBeGreaterThan(0);
      }

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });
});
