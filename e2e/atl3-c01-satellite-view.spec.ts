/**
 * ATL3-C01 (#1299) — Synthetic Satellite Top-Down View Browser E2E.
 * Location: e2e/atl3-c01-satellite-view.spec.ts
 *
 * Host-gated against real Host SQLite + Better Auth + Vite proxy (`SAGATREE_BROWSER_E2E_HOST=1`).
 * Covers:
 *  1. Single-scene mode parity (`ortho-topdown` "Satellit", `diorama-oblique` "Diorama",
 *     `perspective` "Perspektive") over Dornhain: canonical feature parity (Δ = 0), zero root
 *     resets, exact top-down pitch, preserved focus/span/yaw, attenuated fog in top-down,
 *     aspect-aware shadow frustum coverage, and distinct non-empty canvas frames across all 3 modes.
 *  2. Multi-scale zoom (`~500 / 100 / 15` wu in `ortho-topdown`), truthful scale HUD without fake
 *     `%`, `high` / `balanced` / `lite` preset transitions, reload continuity, rapid mode toggling,
 *     and picking/selection responsiveness.
 *  3. AU touch target (`>= 44px`), `aria-pressed` toggling, zero horizontal overflow on Phone
 *     (`390×844`) & Tablet (`768×1024`), and WebGL context loss/restore via `WEBGL_lose_context`.
 */

import { expect, test, type ConsoleMessage, type Page, type Response } from '@playwright/test';
import { openDornhainAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';
import { dashboardReadyLocator, E2E_LOCAL_ADMIN_PASSWORD, E2E_LOCAL_ADMIN_USER } from './helpers/auth';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const GRAPHICS_PRESET_STORAGE_KEY = 'sagatree-atlas-graphics-preset';
const OUTDOOR_SHADOW_CAP_TOPDOWN = 1600;
const POS_EPSILON = 0.05;
const SPAN_EPSILON = 0.05;
const YAW_EPSILON = 0.01;
const TOPDOWN_PITCH_EPSILON = 1e-3;
const MIN_FRAME_MEAN_RGB_DELTA = 0.5;
const MIN_FRAME_CHANGED_FRACTION = 0.01;
const FRAME_PROBE_SIZE = 64;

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
  readonly fogExpDensity?: number;
  readonly shadowHalf?: number;
  readonly visibleGroundSpanWu?: number;
  readonly pitchRad?: number;
  readonly yawRad?: number;
  readonly cameraMode?: AtlasCameraMode;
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

type ProjectedFeature = {
  readonly px: number;
  readonly py: number;
  readonly visible: boolean;
  readonly y: number;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly setView?: (next: Partial<AtlasCameraView>, animate?: boolean) => void;
  readonly getMaterialSummary?: () => AtlasMaterialSummary;
  readonly projectFeatureIdToScreen?: (featureId: string) => ProjectedFeature | null;
  readonly pickAt?: (px: number, py: number) => string | null;
};

type AtlasWindow = Window & {
  __sagatreeAtlas?: AtlasBridge;
  __atl3C01LoseCtx?: WEBGL_lose_context | null;
};

type CanvasPixelMetrics = {
  readonly width: number;
  readonly height: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly distinctColors: number;
  readonly lumaStdDev: number;
  readonly rgbVarianceSum: number;
  readonly probeRgba: readonly number[];
};

type FrameDiffMetrics = {
  readonly meanAbsRgbDelta: number;
  readonly changedPixelFraction: number;
};

type RuntimeErrorTracker = {
  readonly errors: string[];
  readonly detach: () => void;
};

type ModeCapture = {
  readonly mode: AtlasCameraMode;
  readonly state: AtlasBridgeState;
  readonly canonicalIds: readonly string[];
  readonly pixels: CanvasPixelMetrics;
  readonly aspect: number;
};

function attachRuntimeErrorTracker(page: Page): RuntimeErrorTracker {
  const errors: string[] = [];

  const onPageError = (err: Error): void => {
    errors.push(`pageerror: ${err.message}`);
  };

  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/webgl|shader|context lost|unhandled/i.test(text)) {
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

function readMode(state: AtlasBridgeState): AtlasCameraMode {
  return state.camera.mode ?? state.cameraMode ?? 'diorama-oblique';
}

function readPitchRad(state: AtlasBridgeState): number {
  return state.camera.pitchRad ?? state.pitchRad ?? Number.NaN;
}

function readYawRad(state: AtlasBridgeState): number {
  return state.camera.yawRad ?? state.yawRad ?? Number.NaN;
}

function circularAngleDelta(a: number, b: number): number {
  const tau = Math.PI * 2;
  const raw = Math.abs(a - b) % tau;
  return Math.min(raw, tau - raw);
}

function canonicalFeatureIds(ids: readonly string[]): string[] {
  return [...ids].filter((id) => !id.startsWith('__')).sort();
}

function computeFrameDiff(a: CanvasPixelMetrics, b: CanvasPixelMetrics): FrameDiffMetrics {
  const len = Math.min(a.probeRgba.length, b.probeRgba.length);
  const pixelCount = Math.floor(len / 4);
  if (pixelCount <= 0) {
    return { meanAbsRgbDelta: 0, changedPixelFraction: 0 };
  }
  let sumDelta = 0;
  let changed = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const dr = Math.abs(a.probeRgba[idx] - b.probeRgba[idx]);
    const dg = Math.abs(a.probeRgba[idx + 1] - b.probeRgba[idx + 1]);
    const db = Math.abs(a.probeRgba[idx + 2] - b.probeRgba[idx + 2]);
    const pxDelta = (dr + dg + db) / 3;
    sumDelta += pxDelta;
    if (pxDelta >= 6) changed += 1;
  }
  return {
    meanAbsRgbDelta: Math.round((sumDelta / pixelCount) * 100) / 100,
    changedPixelFraction: Math.round((changed / pixelCount) * 10000) / 10000,
  };
}

async function getBridgeState(page: Page): Promise<AtlasBridgeState> {
  return page.evaluate(() => {
    const bridge = (window as AtlasWindow).__sagatreeAtlas;
    if (!bridge) throw new Error('window.__sagatreeAtlas bridge missing');
    return bridge.getState();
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
      new Promise<void>((resolve, reject) => {
        let i = 0;
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          reject(new Error(`waitRaf: animation loop did not advance ${count} frames in time (saw ${i})`));
        }, Math.max(30_000, count * 3_000));
        const step = (): void => {
          if (done) return;
          i += 1;
          if (i >= count) {
            done = true;
            clearTimeout(timer);
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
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
  probeSize = FRAME_PROBE_SIZE,
): Promise<CanvasPixelMetrics> {
  return page.evaluate(
    async ({ sel, checkWebgl, pSize }) => {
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

      const diffCanvas = document.createElement('canvas');
      diffCanvas.width = pSize;
      diffCanvas.height = pSize;
      const diffCtx = diffCanvas.getContext('2d');
      if (!diffCtx) throw new Error('2D diff probe context unavailable');
      diffCtx.drawImage(canvas, 0, 0, pSize, pSize);
      const diffData = diffCtx.getImageData(0, 0, pSize, pSize).data;

      return {
        width,
        height,
        clientWidth: canvas.clientWidth || width,
        clientHeight: canvas.clientHeight || height,
        distinctColors: colors.size,
        lumaStdDev: Math.round(Math.sqrt(lumaVar / n) * 100) / 100,
        rgbVarianceSum: Math.round(((rVar + gVar + bVar) / n) * 100) / 100,
        probeRgba: Array.from(diffData),
      };
    },
    { sel: selector, checkWebgl: requireWebglActive, pSize: probeSize },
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

async function waitCameraPitchSettled(
  page: Page,
  mode: AtlasCameraMode,
): Promise<AtlasBridgeState> {
  await expect
    .poll(
      async () => {
        const st = await getBridgeState(page);
        if (readMode(st) !== mode) return 0;
        const pitch = readPitchRad(st);
        if (!Number.isFinite(pitch)) return 0;
        if (mode === 'ortho-topdown') {
          return Math.abs(pitch - Math.PI / 2) < TOPDOWN_PITCH_EPSILON ? 1 : 0;
        }
        return Math.abs(pitch - Math.PI / 2) > 0.05 ? 1 : 0;
      },
      { timeout: 15_000, message: `camera settled in mode ${mode}` },
    )
    .toBe(1);

  // Wait deterministically for smooth camera animation to settle between samples; fail if unsettled.
  let settledState: AtlasBridgeState | null = null;
  let prev = await getBridgeState(page);
  await expect
    .poll(
      async () => {
        await waitRaf(page, 4);
        const curr = await getBridgeState(page);
        const dp = Math.abs(readPitchRad(curr) - readPitchRad(prev));
        const dx = Math.abs(curr.camera.x - prev.camera.x);
        const dz = Math.abs(curr.camera.z - prev.camera.z);
        const ds = Math.abs(curr.camera.span - prev.camera.span);
        const dy = Math.abs(readYawRad(curr) - readYawRad(prev));
        prev = curr;
        if (dp < 1e-3 && dx < 1e-3 && dz < 1e-3 && ds < 1e-3 && dy < 1e-3) {
          settledState = curr;
          return 1;
        }
        return 0;
      },
      { timeout: 15_000, message: `camera pose did not settle in mode ${mode}` },
    )
    .toBe(1);
  if (!settledState) {
    throw new Error(`camera pose failed to settle in mode ${mode}`);
  }
  return settledState;
}

async function captureCameraMode(
  page: Page,
  mode: AtlasCameraMode,
  expectedLabel: string,
): Promise<ModeCapture> {
  const modeBtn = page.locator(`[data-atlas-camera-mode="${mode}"]`).first();
  await expect(modeBtn).toBeVisible({ timeout: 15_000 });
  await expect(modeBtn).toHaveText(expectedLabel);
  await modeBtn.click();
  await expect(modeBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

  await waitCameraPitchSettled(page, mode);
  await waitRaf(page, 10);

  const check = await assertThreeCanvasNonBlank(page, `mode/${mode}`);
  const aspect =
    check.pixels.clientHeight > 0 ? check.pixels.clientWidth / check.pixels.clientHeight : 16 / 10;
  return {
    mode,
    state: check.state,
    canonicalIds: canonicalFeatureIds(check.state.ids),
    pixels: check.pixels,
    aspect,
  };
}

function assertShadowHalfCoversAspect(
  state: AtlasBridgeState,
  aspect: number,
  contextLabel: string,
): void {
  if (typeof state.shadowHalf !== 'number' || !Number.isFinite(state.shadowHalf)) {
    return;
  }
  const span = state.camera.span;
  const expectedMin = Math.min(
    OUTDOOR_SHADOW_CAP_TOPDOWN,
    Math.max(span, span * aspect) * 0.99,
  );
  expect(
    state.shadowHalf,
    `${contextLabel}: shadowHalf (${state.shadowHalf}) >= ${expectedMin.toFixed(2)}`,
  ).toBeGreaterThanOrEqual(expectedMin);
  expect(
    state.shadowHalf,
    `${contextLabel}: shadowHalf (${state.shadowHalf}) <= ${OUTDOOR_SHADOW_CAP_TOPDOWN}`,
  ).toBeLessThanOrEqual(OUTDOOR_SHADOW_CAP_TOPDOWN + 1e-3);
}

test.describe.serial('ATL3-C01 (#1299) — Synthetic Satellite Top-Down View (Host E2E)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('1. Single-scene mode parity (ortho-topdown / diorama-oblique / perspective)', async ({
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

      const topdown = await captureCameraMode(page, 'ortho-topdown', 'Satellit');
      expect(topdown.state.clearRootCount, 'ortho-topdown clearRootCount === 0').toBe(0);
      expect(topdown.canonicalIds.length, 'Dornhain canonical features visible').toBeGreaterThan(0);
      expect(
        Math.abs(readPitchRad(topdown.state) - Math.PI / 2),
        'ortho-topdown pitchRad === PI/2',
      ).toBeLessThan(TOPDOWN_PITCH_EPSILON);
      assertShadowHalfCoversAspect(topdown.state, topdown.aspect, 'Dornhain/ortho-topdown');
      if (typeof topdown.state.visibleGroundSpanWu === 'number') {
        expect(topdown.state.visibleGroundSpanWu, 'visibleGroundSpanWu > 0').toBeGreaterThan(0);
      }

      const oblique = await captureCameraMode(page, 'diorama-oblique', 'Diorama');
      expect(oblique.state.clearRootCount, 'diorama-oblique clearRootCount === 0').toBe(0);
      expect(oblique.canonicalIds, 'diorama-oblique canonical ID parity (Δ = 0)').toEqual(
        topdown.canonicalIds,
      );

      const perspective = await captureCameraMode(page, 'perspective', 'Perspektive');
      expect(perspective.state.clearRootCount, 'perspective clearRootCount === 0').toBe(0);
      expect(perspective.canonicalIds, 'perspective canonical ID parity (Δ = 0)').toEqual(
        topdown.canonicalIds,
      );

      // Verify focus, span, and yaw remain preserved across all three modes.
      for (const candidate of [oblique, perspective]) {
        expect(
          Math.abs(candidate.state.camera.x - topdown.state.camera.x),
          `${candidate.mode} focus.x preserved`,
        ).toBeLessThanOrEqual(POS_EPSILON);
        expect(
          Math.abs(candidate.state.camera.z - topdown.state.camera.z),
          `${candidate.mode} focus.z preserved`,
        ).toBeLessThanOrEqual(POS_EPSILON);
        expect(
          Math.abs(candidate.state.camera.span - topdown.state.camera.span),
          `${candidate.mode} span preserved`,
        ).toBeLessThanOrEqual(SPAN_EPSILON);
        expect(
          circularAngleDelta(readYawRad(candidate.state), readYawRad(topdown.state)),
          `${candidate.mode} yawRad preserved`,
        ).toBeLessThanOrEqual(YAW_EPSILON);
      }

      // Verify top-down fog attenuation relative to diorama-oblique when bridge exposes fogExpDensity.
      if (
        typeof topdown.state.fogExpDensity === 'number' &&
        typeof oblique.state.fogExpDensity === 'number' &&
        oblique.state.fogExpDensity > 0
      ) {
        expect(
          topdown.state.fogExpDensity,
          'ortho-topdown fogExpDensity attenuated vs diorama-oblique',
        ).toBeLessThan(oblique.state.fogExpDensity);
      }

      // Verify all three modes produce distinct rendered frames (not identical buffers).
      const diffTopOblique = computeFrameDiff(topdown.pixels, oblique.pixels);
      const diffTopPersp = computeFrameDiff(topdown.pixels, perspective.pixels);
      const diffObliquePersp = computeFrameDiff(oblique.pixels, perspective.pixels);

      for (const [label, diff] of [
        ['ortho-topdown vs diorama-oblique', diffTopOblique],
        ['ortho-topdown vs perspective', diffTopPersp],
        ['diorama-oblique vs perspective', diffObliquePersp],
      ] as const) {
        expect(
          diff.meanAbsRgbDelta >= MIN_FRAME_MEAN_RGB_DELTA ||
            diff.changedPixelFraction >= MIN_FRAME_CHANGED_FRACTION,
          `${label} distinct frames (meanRgbDelta=${diff.meanAbsRgbDelta}, changed=${diff.changedPixelFraction})`,
        ).toBe(true);
      }

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('2. Multi-scale zoom, calibrated HUD, preset/reload continuity & rapid toggle picking', async ({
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

      const satBtn = page.locator('[data-atlas-camera-mode="ortho-topdown"]').first();
      await satBtn.click();
      await expect(satBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
      await waitCameraPitchSettled(page, 'ortho-topdown');

      const hudLocator = page
        .locator('[data-atlas-scale-hud], [data-atlas-scale-readout]')
        .first();
      await expect(hudLocator).toBeVisible({ timeout: 15_000 });

      const targetSpans = [500, 100, 15] as const;
      const zoomSnapshots: Array<{
        readonly targetSpan: number;
        readonly actualSpan: number;
        readonly hudText: string;
        readonly visibleGroundSpanWu: number | null;
      }> = [];

      for (const targetSpan of targetSpans) {
        await setBridgeView(
          page,
          { mode: 'ortho-topdown', span: targetSpan, pitchRad: Math.PI / 2 },
          false,
        );
        await expect
          .poll(
            async () => {
              const st = await getBridgeState(page);
              return readMode(st) === 'ortho-topdown' &&
                Math.abs(readPitchRad(st) - Math.PI / 2) < TOPDOWN_PITCH_EPSILON &&
                st.camera.span > 0
                ? 1
                : 0;
            },
            { timeout: 10_000, message: `zoom span settled near ${targetSpan}` },
          )
          .toBe(1);
        await waitRaf(page, 8);

        const check = await assertThreeCanvasNonBlank(page, `ortho-topdown/span-${targetSpan}`);
        expect(check.state.clearRootCount, `span ${targetSpan} clearRootCount === 0`).toBe(0);

        const aspect =
          check.pixels.clientHeight > 0
            ? check.pixels.clientWidth / check.pixels.clientHeight
            : 16 / 10;
        assertShadowHalfCoversAspect(check.state, aspect, `ortho-topdown/span-${targetSpan}`);

        const hudText = ((await hudLocator.textContent()) ?? '').replace(/\s+/g, ' ').trim();
        expect(hudText.length, `scale HUD non-empty at span ${targetSpan}`).toBeGreaterThan(0);
        expect(hudText, `scale HUD must not display fake "%" at span ${targetSpan}`).not.toContain(
          '%',
        );

        zoomSnapshots.push({
          targetSpan,
          actualSpan: check.state.camera.span,
          hudText,
          visibleGroundSpanWu:
            typeof check.state.visibleGroundSpanWu === 'number'
              ? check.state.visibleGroundSpanWu
              : null,
        });
      }

      // Monotonic zoom progression across 500 -> 100 -> 15 (respecting runtime clamping).
      expect(zoomSnapshots[0].actualSpan).toBeGreaterThan(zoomSnapshots[1].actualSpan);
      expect(zoomSnapshots[1].actualSpan).toBeGreaterThan(zoomSnapshots[2].actualSpan);
      expect(zoomSnapshots[0].hudText).not.toBe(zoomSnapshots[1].hudText);
      expect(zoomSnapshots[1].hudText).not.toBe(zoomSnapshots[2].hudText);

      if (
        zoomSnapshots[0].visibleGroundSpanWu !== null &&
        zoomSnapshots[1].visibleGroundSpanWu !== null &&
        zoomSnapshots[2].visibleGroundSpanWu !== null
      ) {
        expect(zoomSnapshots[0].visibleGroundSpanWu).toBeGreaterThan(
          zoomSnapshots[1].visibleGroundSpanWu,
        );
        expect(zoomSnapshots[1].visibleGroundSpanWu).toBeGreaterThan(
          zoomSnapshots[2].visibleGroundSpanWu,
        );
        expect(zoomSnapshots[2].visibleGroundSpanWu).toBeGreaterThan(0);
      }

      // Quality preset continuity: high -> balanced -> lite -> balanced.
      const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
      await expect(presetSelect).toBeVisible({ timeout: 15_000 });

      for (const preset of ['high', 'balanced'] as const) {
        await presetSelect.selectOption(preset);
        await expect(presetSelect).toHaveValue(preset, { timeout: 15_000 });
        await ensureThreeWorkstationReady(page);
        await expect
          .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
            timeout: 20_000,
            message: `getMaterialSummary().presetId === ${preset}`,
          })
          .toBe(preset);
        const render = await assertThreeCanvasNonBlank(page, `preset/${preset}`);
        expect(render.state.clearRootCount).toBe(0);
      }

      // Restore overview span (430) before switching to lite fallback, matching atl3-m01 E2E.
      await setBridgeView(
        page,
        { mode: 'ortho-topdown', span: 430, pitchRad: Math.PI / 2 },
        false,
      );
      await waitRaf(page, 6);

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
      await waitRaf(page, 8);

      const threeMountedOnLite =
        (await page.locator('[data-atlas-three-workstation]').count()) > 0;
      if (threeMountedOnLite) {
        await assertThreeCanvasNonBlank(page, 'preset/lite-three');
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

      await presetSelect.selectOption('balanced');
      await expect(presetSelect).toHaveValue('balanced', { timeout: 15_000 });
      await ensureThreeWorkstationReady(page);

      // Reload continuity: page restores cleanly with zero fatal errors.
      await page.reload();
      await ensureThreeWorkstationReady(page);
      const afterReload = await assertThreeCanvasNonBlank(page, 'post-reload');
      expect(afterReload.state.clearRootCount, 'post-reload clearRootCount === 0').toBe(0);

      // Rapid toggling: ortho-topdown -> diorama-oblique -> perspective -> ortho-topdown.
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const preToggle = await assertThreeCanvasNonBlank(page, 'pre-rapid-toggle');
      const preToggleCanonical = canonicalFeatureIds(preToggle.state.ids);

      for (const mode of [
        'ortho-topdown',
        'diorama-oblique',
        'perspective',
        'ortho-topdown',
      ] as const) {
        await page.locator(`[data-atlas-camera-mode="${mode}"]`).first().click();
      }
      await waitCameraPitchSettled(page, 'ortho-topdown');
      await waitRaf(page, 10);

      const afterToggle = await assertThreeCanvasNonBlank(page, 'post-rapid-toggle');
      expect(afterToggle.state.clearRootCount, 'post-rapid-toggle clearRootCount === 0').toBe(0);
      expect(
        Math.abs(readPitchRad(afterToggle.state) - Math.PI / 2),
        'post-rapid-toggle pitchRad === PI/2',
      ).toBeLessThan(TOPDOWN_PITCH_EPSILON);
      expect(
        canonicalFeatureIds(afterToggle.state.ids),
        'post-rapid-toggle canonical ID parity (delta === 0)',
      ).toEqual(preToggleCanonical);
      expect(
        Math.abs(afterToggle.state.camera.x - preToggle.state.camera.x),
        'post-rapid-toggle focus x preserved',
      ).toBeLessThanOrEqual(POS_EPSILON);
      expect(
        Math.abs(afterToggle.state.camera.z - preToggle.state.camera.z),
        'post-rapid-toggle focus z preserved',
      ).toBeLessThanOrEqual(POS_EPSILON);
      expect(
        Math.abs(afterToggle.state.camera.span - preToggle.state.camera.span),
        'post-rapid-toggle span preserved',
      ).toBeLessThanOrEqual(SPAN_EPSILON);
      expect(
        circularAngleDelta(readYawRad(afterToggle.state), readYawRad(preToggle.state)),
        'post-rapid-toggle yaw preserved',
      ).toBeLessThanOrEqual(YAW_EPSILON);

      // Picking / projection check on a visible canonical feature.
      const pickProbe = await page.evaluate(() => {
        const bridge = (window as AtlasWindow).__sagatreeAtlas;
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-atlas-three-workstation] canvas',
        );
        if (!bridge || !canvas) return { supported: false as const, hit: null as string | null };
        if (!bridge.projectFeatureIdToScreen || !bridge.pickAt) {
          return { supported: false as const, hit: null as string | null };
        }
        const rect = canvas.getBoundingClientRect();
        const ids = bridge.getState().ids.filter((id) => !id.startsWith('__'));
        for (const id of ids) {
          const proj = bridge.projectFeatureIdToScreen(id);
          if (
            proj &&
            proj.visible &&
            proj.px >= 8 &&
            proj.px <= rect.width - 8 &&
            proj.py >= 8 &&
            proj.py <= rect.height - 8
          ) {
            return {
              supported: true as const,
              featureId: id,
              px: proj.px,
              py: proj.py,
              clientX: rect.left + proj.px,
              clientY: rect.top + proj.py,
              hit: bridge.pickAt(proj.px, proj.py),
            };
          }
        }
        return {
          supported: true as const,
          featureId: null,
          px: rect.width / 2,
          py: rect.height / 2,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
          hit: bridge.pickAt(rect.width / 2, rect.height / 2),
        };
      });

      if (pickProbe.supported && 'clientX' in pickProbe) {
        await page.mouse.click(pickProbe.clientX, pickProbe.clientY);
        await waitRaf(page, 4);
        const postPickState = await getBridgeState(page);
        expect(postPickState.contextLost).toBe(false);
        expect(postPickState.clearRootCount).toBe(0);
      }

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('3. AU touch target, adaptive viewports (phone/tablet) & WebGL context loss/restore', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    const tracker = attachRuntimeErrorTracker(page);
    try {
      const viewports = [
        { label: 'phone', width: 390, height: 844 },
        { label: 'tablet', width: 768, height: 1024 },
      ] as const;

      await page.setViewportSize({ width: viewports[0].width, height: viewports[0].height });
      await openDornhainSafe(page);
      await ensureThreeWorkstationReady(page);

      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await waitRaf(page, 6);
        await ensureDrawersCollapsed(page);

        const satBtn = page.locator('[data-atlas-camera-mode="ortho-topdown"]').first();
        const dioBtn = page.locator('[data-atlas-camera-mode="diorama-oblique"]').first();
        await expect(satBtn, `${vp.label}: Satellit button visible`).toBeVisible({
          timeout: 15_000,
        });

        const box = await satBtn.boundingBox();
        expect(box, `${vp.label}: Satellit button boundingBox`).not.toBeNull();
        expect(box?.height ?? 0, `${vp.label}: touch target height >= 44px`).toBeGreaterThanOrEqual(
          44,
        );
        expect(box?.width ?? 0, `${vp.label}: touch target width >= 44px`).toBeGreaterThanOrEqual(
          44,
        );

        await satBtn.click();
        await expect(satBtn, `${vp.label}: ortho-topdown aria-pressed=true`).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 10_000 },
        );
        await expect(dioBtn, `${vp.label}: diorama-oblique aria-pressed=false`).toHaveAttribute(
          'aria-pressed',
          'false',
          { timeout: 10_000 },
        );

        await dioBtn.click();
        await expect(dioBtn, `${vp.label}: diorama-oblique aria-pressed=true`).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 10_000 },
        );
        await expect(satBtn, `${vp.label}: ortho-topdown aria-pressed=false`).toHaveAttribute(
          'aria-pressed',
          'false',
          { timeout: 10_000 },
        );

        await satBtn.click();
        await expect(satBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
        await waitRaf(page, 6);

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `${vp.label}: no horizontal overflow (${overflow.scrollWidth} <= ${overflow.clientWidth + 2})`,
        ).toBeLessThanOrEqual(overflow.clientWidth + 2);
      }

      // Restore desktop viewport for WebGL context loss / restore cycle.
      await page.setViewportSize({ width: 1280, height: 800 });
      await waitRaf(page, 8);
      await assertThreeCanvasNonBlank(page, 'pre-webgl-context-loss');

      const lossMode = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-atlas-three-workstation] canvas',
        );
        if (!canvas) throw new Error('Three.js WebGL canvas missing');
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        const ext = gl?.getExtension('WEBGL_lose_context') ?? null;
        const win = window as AtlasWindow;
        win.__atl3C01LoseCtx = ext;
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
        if (mode === 'extension' && win.__atl3C01LoseCtx) {
          win.__atl3C01LoseCtx.restoreContext();
          win.__atl3C01LoseCtx = null;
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
      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });
});
