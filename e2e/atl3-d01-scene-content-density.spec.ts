/**
 * ATL3-D01 (#1327) — Scene Content Density Browser E2E.
 * Location: e2e/atl3-d01-scene-content-density.spec.ts
 *
 * Host-gated against real Host SQLite + Better Auth + Vite proxy (`SAGATREE_BROWSER_E2E_HOST=1`).
 * Covers:
 *  1. Dornhain & Krypta density & preset budget scaling (`high` / `balanced` / `lite`, with
 *     clean legacy `AtlasLite3D` fallback handling when Three.js unmounts on `lite`).
 *  2. Non-persistence of derived scatter (`scat-*`) in persisted `unifiedCanvas` JSON and
 *     2D<->3D canonical parity + canonical picking (`projectFeatureIdToScreen` / `pickAt`).
 *  3. Reload determinism for `scatterInstances` and `isPlayerView` / `playerView=true`
 *     isolation hiding Krypta / GM secrets in Host API, DOM, and `getState().ids`.
 */

import { expect, test, type ConsoleMessage, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { openDornhainAtlas3d, waitAtlas3dReady } from './helpers/atlas-host';
import {
  dashboardReadyLocator,
  E2E_LOCAL_ADMIN_PASSWORD,
  E2E_LOCAL_ADMIN_USER,
  ensureLoggedIn,
} from './helpers/auth';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const GRAPHICS_PRESET_STORAGE_KEY = 'sagatree-atlas-graphics-preset';
const DORNHAIN_CANONICAL_OBJECTS = ['g.plaza-barrel-a', 'g.market-table'] as const;
const KRYPTA_CANONICAL_OBJECTS = ['dtable-1425-hall', 'dbarrel-1425-entry'] as const;

type AtlasGraphicsPresetId = 'lite' | 'balanced' | 'high';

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
  readonly scatterInstances: number;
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
};

type AtlasStreamingSummary = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly withinBudget: boolean;
};

type ProjectedFeature = {
  readonly px: number;
  readonly py: number;
  readonly visible: boolean;
  readonly y: number;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly getMaterialSummary?: () => AtlasMaterialSummary;
  readonly getStreamingSummary?: () => AtlasStreamingSummary;
  readonly projectFeatureIdToScreen?: (featureId: string) => ProjectedFeature | null;
  readonly pickAt?: (px: number, py: number) => string | null;
};

type AtlasWindow = Window & {
  __sagatreeAtlas?: AtlasBridge;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStringField(record: Record<string, unknown>, key: string): string | null {
  const val = record[key];
  return typeof val === 'string' && val.trim().length > 0 ? val : null;
}

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const val = record[key];
  return typeof val === 'string' ? val : null;
}

const MapSnapshotSchema = z.object({
  id: z.string().min(1),
  worldProfileId: z.string().min(1),
  parentMapId: z.string().nullable().optional(),
  kind: z.string().min(1),
  title: z.string().optional(),
  generatorMeta: z.record(z.string(), z.unknown()).optional(),
  revision: z.number().finite(),
});

type MapSnapshot = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly parentMapId: string | null;
  readonly kind: string;
  readonly title: string;
  readonly generatorMeta: Record<string, unknown>;
  readonly revision: number;
};

const WorldSummaryRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  publicId: z.string().min(1),
});
const WorldSummaryResponseSchema = z.object({
  worlds: z.array(z.unknown()).optional(),
});
type WorldSummaryRow = {
  readonly id: string;
  readonly title: string;
  readonly publicId: string;
};

const MapSummaryRowSchema = z.object({
  id: z.string().min(1),
  parentMapId: z.string().nullable().optional(),
  title: z.string().optional(),
});
const MapSummaryResponseSchema = z.object({
  maps: z.array(z.unknown()).optional(),
});
type MapSummaryRow = {
  readonly id: string;
  readonly parentMapId: string | null;
  readonly title: string;
};

const BindingSummaryRowSchema = z.object({
  id: z.string().min(1),
  assetKind: z.string().nullable().optional(),
  worldPlaceId: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
  reveal: z.string().optional(),
});
const BindingsResponseSchema = z.object({
  bindings: z.array(z.unknown()).optional(),
});
type BindingSummaryRow = {
  readonly id: string;
  readonly assetKind: string | null;
  readonly worldPlaceId: string | null;
  readonly label: string | null;
  readonly reveal: string;
};

function parseMapSnapshot(raw: unknown): MapSnapshot {
  const parsed = MapSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`MapSnapshot invalid: ${parsed.error.message}`);
  }
  const data = parsed.data;
  return {
    id: data.id,
    worldProfileId: data.worldProfileId,
    parentMapId: data.parentMapId ?? null,
    kind: data.kind,
    title: data.title ?? '',
    generatorMeta: data.generatorMeta ?? {},
    revision: data.revision,
  };
}

function parseWorldRows(raw: unknown): readonly WorldSummaryRow[] {
  const outer = WorldSummaryResponseSchema.safeParse(raw);
  if (!outer.success || !outer.data.worlds) return [];
  const out: WorldSummaryRow[] = [];
  for (const item of outer.data.worlds) {
    const parsed = WorldSummaryRowSchema.safeParse(item);
    if (parsed.success) {
      out.push({
        id: parsed.data.id,
        title: parsed.data.title ?? '',
        publicId: parsed.data.publicId,
      });
    }
  }
  return out;
}

function parseMapSummaryRows(raw: unknown): readonly MapSummaryRow[] {
  const outer = MapSummaryResponseSchema.safeParse(raw);
  if (!outer.success || !outer.data.maps) return [];
  const out: MapSummaryRow[] = [];
  for (const item of outer.data.maps) {
    const parsed = MapSummaryRowSchema.safeParse(item);
    if (parsed.success) {
      out.push({
        id: parsed.data.id,
        parentMapId: parsed.data.parentMapId ?? null,
        title: parsed.data.title ?? '',
      });
    }
  }
  return out;
}

function parseBindingsRows(raw: unknown): readonly BindingSummaryRow[] {
  const outer = BindingsResponseSchema.safeParse(raw);
  if (!outer.success || !outer.data.bindings) return [];
  const out: BindingSummaryRow[] = [];
  for (const item of outer.data.bindings) {
    const parsed = BindingSummaryRowSchema.safeParse(item);
    if (parsed.success) {
      out.push({
        id: parsed.data.id,
        assetKind: parsed.data.assetKind ?? null,
        worldPlaceId: parsed.data.worldPlaceId ?? null,
        label: parsed.data.label ?? null,
        reveal: parsed.data.reveal ?? 'gm',
      });
    }
  }
  return out;
}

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

function canonicalFeatureIds(ids: readonly string[]): string[] {
  return [...ids].filter((id) => !id.startsWith('__')).sort();
}

function findScatterIdsInUnifiedCanvas(unifiedCanvas: Record<string, unknown>): string[] {
  const hits = new Set<string>();
  const collections = ['rooms', 'walls', 'doors', 'objects', 'strokes'] as const;
  for (const key of collections) {
    const value = unifiedCanvas[key];
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (!isRecord(item)) continue;
      const id = readOptionalString(item, 'id');
      if (id && id.startsWith('scat-')) {
        hits.add(`${key}:${id}`);
      }
    }
  }
  const serialized = JSON.stringify(unifiedCanvas);
  const rawMatches = serialized.match(/"scat-[^"]*"/gi);
  if (rawMatches) {
    for (const match of rawMatches) {
      hits.add(`json:${match}`);
    }
  }
  return [...hits].sort();
}

function readUnifiedCanvasObjectIds(unifiedCanvas: Record<string, unknown>): string[] {
  const objects = unifiedCanvas.objects;
  if (!Array.isArray(objects)) return [];
  const out: string[] = [];
  for (const item of objects) {
    if (!isRecord(item)) continue;
    const id = readStringField(item, 'id');
    if (id) out.push(id);
  }
  return out;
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

async function waitRaf(page: Page, frames = 10): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve, reject) => {
        let i = 0;
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          reject(
            new Error(`waitRaf: animation loop did not advance ${count} frames in time (saw ${i})`),
          );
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

async function ensure3dModeAfterLoad(page: Page): Promise<void> {
  await expect(page.locator('[data-world-atlas-workbench]').first()).toBeVisible({ timeout: 45_000 });
  const mode3d = page.locator('[data-atlas-surface-mode="3d"]').first();
  const mode2d = page.locator('[data-atlas-surface-mode="2d"]').first();
  await expect(mode3d.or(mode2d)).toBeVisible({ timeout: 60_000 });
  if ((await mode3d.count()) === 0) {
    await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  }
  await expect(mode3d).toBeVisible({ timeout: 60_000 });
  await ensureThreeWorkstationReady(page);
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
): Promise<AtlasBridgeState> {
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
  return state;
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

async function selectThreePreset(
  page: Page,
  preset: 'high' | 'balanced',
): Promise<AtlasBridgeState> {
  const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
  await expect(presetSelect).toBeVisible({ timeout: 15_000 });
  await presetSelect.selectOption(preset);
  await expect(presetSelect).toHaveValue(preset, { timeout: 15_000 });
  await ensureThreeWorkstationReady(page);
  await expect
    .poll(async () => (await getMaterialSummary(page))?.presetId ?? null, {
      timeout: 20_000,
      message: `getMaterialSummary().presetId === ${preset}`,
    })
    .toBe(preset);
  await waitRaf(page, 10);
  return getBridgeState(page);
}

async function fetchMapSnapshot(page: Page, mapId: string): Promise<MapSnapshot> {
  const origin = new URL(page.url()).origin;
  const res = await page.request.get(`/api/v1/worlds/atlas/maps/${encodeURIComponent(mapId)}`, {
    headers: { Origin: origin },
  });
  expect(res.ok(), `snapshot GET ${mapId}: ${res.status()}`).toBeTruthy();
  const raw: unknown = await res.json();
  return parseMapSnapshot(raw);
}

async function ensureDornhainMaps(page: Page): Promise<{
  readonly origin: string;
  readonly projectId: string;
  readonly sagaPublicId: string;
  readonly world: WorldSummaryRow;
  readonly maps: readonly MapSummaryRow[];
  readonly dornhainMap: MapSummaryRow;
  readonly kryptaMap: MapSummaryRow;
}> {
  const origin = new URL(page.url()).origin;
  const starterRes = await page.request.post('/api/v1/projects/ensure-starter', {
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    data: { slug: 'dornhain.whisper' },
  });
  expect(starterRes.ok(), await starterRes.text()).toBeTruthy();
  const starterRaw: unknown = await starterRes.json();
  if (!isRecord(starterRaw)) throw new Error('ensure-starter returned non-object');
  const projectId = readStringField(starterRaw, 'id');
  const sagaPublicId = readStringField(starterRaw, 'publicId');
  if (!projectId || !sagaPublicId) {
    throw new Error('Dornhain starter project id/publicId missing');
  }

  const worldsRes = await page.request.get('/api/v1/library/worlds', {
    headers: { Origin: origin },
  });
  expect(worldsRes.ok(), await worldsRes.text()).toBeTruthy();
  const world = parseWorldRows(await worldsRes.json()).find((w) => w.title === 'Dornhain');
  if (!world) throw new Error('Dornhain starter world missing');

  const mapsRes = await page.request.get(
    `/api/v1/worlds/${encodeURIComponent(world.id)}/atlas/maps`,
    { headers: { Origin: origin } },
  );
  expect(mapsRes.ok(), await mapsRes.text()).toBeTruthy();
  const maps = parseMapSummaryRows(await mapsRes.json());
  const dornhainMap = maps.find((m) => m.title === 'Dornhain');
  const kryptaMap = maps.find((m) => /krypta/i.test(m.title));
  expect(dornhainMap, 'Dornhain map in GM list').toBeTruthy();
  expect(kryptaMap, 'Krypta map in GM list').toBeTruthy();
  if (!dornhainMap || !kryptaMap) {
    throw new Error('Expected Dornhain/Krypta maps missing');
  }
  return { origin, projectId, sagaPublicId, world, maps, dornhainMap, kryptaMap };
}

test.describe.serial('ATL3-D01 (#1327) — Scene Content Density (Host E2E)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('1. Dornhain & Krypta density & preset budget scaling', async ({ page }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    await openDornhainSafe(page);
    const tracker = attachRuntimeErrorTracker(page);
    try {
      await ensureThreeWorkstationReady(page);
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      // High preset: expanded canonical objects + rich scatter budget (> 40) + zero scat-* IDs.
      await selectThreePreset(page, 'high');
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);
      const highVerified = await assertThreeCanvasNonBlank(page, 'Dornhain/high');
      expect(highVerified.clearRootCount, 'Dornhain/high clearRootCount === 0').toBe(0);
      expect(highVerified.scatterInstances, 'Dornhain/high scatterInstances > 40').toBeGreaterThan(
        40,
      );
      expect(
        highVerified.ids.some((id) => id.startsWith('scat-')),
        'Dornhain/high zero scat-* IDs in getState().ids',
      ).toBe(false);
      for (const expectedId of DORNHAIN_CANONICAL_OBJECTS) {
        expect(highVerified.ids, `Dornhain/high contains ${expectedId}`).toContain(expectedId);
      }

      // Balanced preset: expanded canonical objects + scatterInstances > 40, <= high budget.
      await selectThreePreset(page, 'balanced');
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);
      const balancedVerified = await assertThreeCanvasNonBlank(page, 'Dornhain/balanced');
      expect(balancedVerified.clearRootCount, 'Dornhain/balanced clearRootCount === 0').toBe(0);
      expect(
        balancedVerified.scatterInstances,
        'Dornhain/balanced scatterInstances > 40',
      ).toBeGreaterThan(40);
      expect(
        highVerified.scatterInstances,
        'high scatter budget >= balanced scatter budget',
      ).toBeGreaterThanOrEqual(balancedVerified.scatterInstances);
      expect(
        balancedVerified.ids.some((id) => id.startsWith('scat-')),
        'Dornhain/balanced zero scat-* IDs in getState().ids',
      ).toBe(false);
      for (const expectedId of DORNHAIN_CANONICAL_OBJECTS) {
        expect(balancedVerified.ids, `Dornhain/balanced contains ${expectedId}`).toContain(
          expectedId,
        );
      }

      // Lite preset: lower scatter budget when Three stays mounted, or clean AtlasLite3D fallback.
      const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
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
        const liteState = await assertThreeCanvasNonBlank(page, 'Dornhain/lite-three');
        expect(liteState.clearRootCount, 'Dornhain/lite clearRootCount === 0').toBe(0);
        expect(
          liteState.ids.some((id) => id.startsWith('scat-')),
          'Dornhain/lite zero scat-* IDs in getState().ids',
        ).toBe(false);
        expect(
          liteState.scatterInstances,
          'lite scatter budget <= balanced scatter budget',
        ).toBeLessThanOrEqual(balancedVerified.scatterInstances);
        if (balancedVerified.scatterInstances > 120) {
          expect(
            liteState.scatterInstances,
            'lite scatter budget strictly < balanced when balanced > 120',
          ).toBeLessThan(balancedVerified.scatterInstances);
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
        expect(litePixels.distinctColors, 'lite fallback distinctColors >= 8').toBeGreaterThanOrEqual(
          8,
        );
        expect(litePixels.lumaStdDev, 'lite fallback lumaStdDev >= 2').toBeGreaterThanOrEqual(2);
      }

      // Restore balanced preset before inspecting Krypta interior density.
      await selectThreePreset(page, 'balanced');

      // Focus Krypta unter dem Hügel: expanded dungeon props + scatterInstances > 0 + zero scat-* IDs.
      await focusNavNode(page, 'Krypta unter dem Hügel', 'Krypta');
      await ensureDrawersCollapsed(page);
      const kryptaState = await assertThreeCanvasNonBlank(page, 'Krypta/balanced');
      expect(kryptaState.clearRootCount, 'Krypta clearRootCount === 0').toBe(0);
      expect(kryptaState.scatterInstances, 'Krypta scatterInstances > 0').toBeGreaterThan(0);
      expect(
        kryptaState.ids.some((id) => id.startsWith('scat-')),
        'Krypta zero scat-* IDs in getState().ids',
      ).toBe(false);
      for (const expectedId of KRYPTA_CANONICAL_OBJECTS) {
        expect(kryptaState.ids, `Krypta contains ${expectedId}`).toContain(expectedId);
      }

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('2. Non-persistence of derived scatter & 2D<->3D canonical parity', async ({ page }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    await openDornhainSafe(page);
    const tracker = attachRuntimeErrorTracker(page);
    try {
      await ensureThreeWorkstationReady(page);
      await selectThreePreset(page, 'balanced');
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const { dornhainMap, kryptaMap } = await ensureDornhainMaps(page);
      const dornhainSnap = await fetchMapSnapshot(page, dornhainMap.id);
      const kryptaSnap = await fetchMapSnapshot(page, kryptaMap.id);

      const dornhainCanvas = dornhainSnap.generatorMeta.unifiedCanvas;
      expect(isRecord(dornhainCanvas), 'Dornhain persisted unifiedCanvas object').toBe(true);
      if (!isRecord(dornhainCanvas)) {
        throw new Error('Dornhain unifiedCanvas missing in persisted map snapshot');
      }
      expect(
        findScatterIdsInUnifiedCanvas(dornhainCanvas),
        'Dornhain persisted unifiedCanvas contains zero scat-* IDs',
      ).toEqual([]);

      const kryptaCanvas = kryptaSnap.generatorMeta.unifiedCanvas;
      expect(isRecord(kryptaCanvas), 'Krypta persisted unifiedCanvas object').toBe(true);
      if (!isRecord(kryptaCanvas)) {
        throw new Error('Krypta unifiedCanvas missing in persisted map snapshot');
      }
      expect(
        findScatterIdsInUnifiedCanvas(kryptaCanvas),
        'Krypta persisted unifiedCanvas contains zero scat-* IDs',
      ).toEqual([]);

      // 2D <-> 3D canonical parity: expanded canonical objects in persisted Dornhain doc exist in live 3D ids.
      const dornhainDocObjectIds = readUnifiedCanvasObjectIds(dornhainCanvas);
      const liveState = await assertThreeCanvasNonBlank(page, 'Dornhain/parity');
      expect(liveState.clearRootCount, 'Dornhain/parity clearRootCount === 0').toBe(0);
      expect(
        liveState.ids.some((id) => id.startsWith('scat-')),
        'Dornhain/parity zero scat-* IDs in live getState().ids',
      ).toBe(false);
      for (const expectedId of DORNHAIN_CANONICAL_OBJECTS) {
        expect(dornhainDocObjectIds, `persisted Dornhain doc contains ${expectedId}`).toContain(
          expectedId,
        );
        expect(liveState.ids, `live 3D getState().ids contains ${expectedId}`).toContain(
          expectedId,
        );
      }

      // Canonical picking: projectFeatureIdToScreen + pickAt must return canonical IDs, never scat-*.
      const pickResult = await page.evaluate((preferredIds: readonly string[]) => {
        const bridge = (window as AtlasWindow).__sagatreeAtlas;
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-atlas-three-workstation] canvas',
        );
        if (!bridge || !canvas) {
          throw new Error('Three.js bridge or canvas missing for picking verification');
        }
        if (!bridge.projectFeatureIdToScreen || !bridge.pickAt) {
          throw new Error('projectFeatureIdToScreen / pickAt bridge methods missing');
        }
        const rect = canvas.getBoundingClientRect();
        const stateIds = bridge.getState().ids.filter((id) => !id.startsWith('__'));
        const candidates = [
          ...preferredIds.filter((id) => stateIds.includes(id)),
          ...stateIds.filter((id) => !preferredIds.includes(id)),
        ];
        const hits: Array<{
          readonly projectedId: string;
          readonly hitId: string;
          readonly clientX: number;
          readonly clientY: number;
        }> = [];
        for (const id of candidates) {
          const proj = bridge.projectFeatureIdToScreen(id);
          if (
            !proj ||
            !proj.visible ||
            proj.px < 8 ||
            proj.px > rect.width - 8 ||
            proj.py < 8 ||
            proj.py > rect.height - 8
          ) {
            continue;
          }
          const hitId = bridge.pickAt(proj.px, proj.py);
          if (hitId) {
            hits.push({
              projectedId: id,
              hitId,
              clientX: rect.left + proj.px,
              clientY: rect.top + proj.py,
            });
            if (hits.length >= 3) break;
          }
        }
        return {
          checkedCandidates: candidates.length,
          hits,
        };
      }, [...DORNHAIN_CANONICAL_OBJECTS]);

      expect(pickResult.checkedCandidates, 'canonical pick candidates > 0').toBeGreaterThan(0);
      expect(pickResult.hits.length, 'at least one canonical pick hit returned').toBeGreaterThan(0);
      for (const hit of pickResult.hits) {
        expect(hit.hitId.startsWith('scat-'), `picked ID ${hit.hitId} must not be scat-*`).toBe(
          false,
        );
        expect(hit.hitId.startsWith('__'), `picked ID ${hit.hitId} must not be internal __*`).toBe(
          false,
        );
      }

      await page.mouse.click(pickResult.hits[0].clientX, pickResult.hits[0].clientY);
      await waitRaf(page, 4);
      const postPickState = await getBridgeState(page);
      expect(postPickState.contextLost, 'post-pick contextLost === false').toBe(false);
      expect(postPickState.clearRootCount, 'post-pick clearRootCount === 0').toBe(0);

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });

  test('3. Reload scatter determinism & Player-View isolation', async ({ page }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    await openDornhainSafe(page);
    const tracker = attachRuntimeErrorTracker(page);
    try {
      await ensureThreeWorkstationReady(page);
      await selectThreePreset(page, 'balanced');
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const beforeReload = await assertThreeCanvasNonBlank(page, 'Dornhain/before-reload');
      const beforeCanonicalIds = canonicalFeatureIds(beforeReload.ids);
      expect(beforeReload.clearRootCount, 'before-reload clearRootCount === 0').toBe(0);
      expect(
        beforeReload.scatterInstances,
        'before-reload scatterInstances > 40',
      ).toBeGreaterThan(40);
      expect(
        beforeReload.ids.some((id) => id.startsWith('scat-')),
        'before-reload zero scat-* IDs',
      ).toBe(false);

      await page.reload();
      await ensureThreeWorkstationReady(page);
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await ensureDrawersCollapsed(page);

      const afterReload = await assertThreeCanvasNonBlank(page, 'Dornhain/after-reload');
      expect(afterReload.clearRootCount, 'after-reload clearRootCount === 0').toBe(0);
      expect(
        afterReload.scatterInstances,
        'scatterInstances deterministic across reload',
      ).toBe(beforeReload.scatterInstances);
      expect(
        canonicalFeatureIds(afterReload.ids),
        'canonical IDs preserved across reload',
      ).toEqual(beforeCanonicalIds);
      expect(
        afterReload.ids.some((id) => id.startsWith('scat-')),
        'after-reload zero scat-* IDs',
      ).toBe(false);

      // Player-View isolation: verify Host API redaction and UI Spieleransicht hide Krypta/GM secrets.
      await ensureLoggedIn(page);
      const { origin, projectId, sagaPublicId, world, kryptaMap } = await ensureDornhainMaps(page);

      const pvMapsRes = await page.request.get(
        `/api/v1/worlds/${encodeURIComponent(world.id)}/atlas/maps?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
        { headers: { Origin: origin } },
      );
      expect(pvMapsRes.ok(), await pvMapsRes.text()).toBeTruthy();
      const pvMapsRaw: unknown = await pvMapsRes.json();
      expect(JSON.stringify(pvMapsRaw)).not.toMatch(/Krypta|crypt|"secret"\s*:\s*true/i);
      const pvMaps = parseMapSummaryRows(pvMapsRaw);

      const pvPlacesRes = await page.request.get(
        `/api/v1/worlds/${encodeURIComponent(world.id)}/places?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
        { headers: { Origin: origin } },
      );
      expect(pvPlacesRes.ok(), await pvPlacesRes.text()).toBeTruthy();
      expect(await pvPlacesRes.text()).not.toMatch(/Krypta|GM-Geheimnis/i);

      const pvKryptaRes = await page.request.get(
        `/api/v1/worlds/atlas/maps/${encodeURIComponent(kryptaMap.id)}?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
        { headers: { Origin: origin } },
      );
      expect([403, 404]).toContain(pvKryptaRes.status());

      await page.goto(`/sagas/${encodeURIComponent(sagaPublicId)}/world/map`);
      await ensure3dModeAfterLoad(page);
      await ensureLayersOpen(page);
      await expect(
        page
          .locator('aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]')
          .filter({ hasText: 'Krypta' })
          .first(),
      ).toBeVisible({ timeout: 15_000 });

      const viewToggleBtn = page.locator('[data-atlas-view-toggle]').first();
      await expect(viewToggleBtn).toBeVisible({ timeout: 15_000 });
      await viewToggleBtn.click();

      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const ws = document.querySelector('[data-atlas-three-workstation]');
              const bridge = (window as AtlasWindow).__sagatreeAtlas;
              const hasAlert = Boolean(document.querySelector('[role="alert"]'));
              const statusText =
                document.querySelector('[data-world-atlas-workbench] [role="status"]')
                  ?.textContent ?? '';
              const unmountedFailClosed =
                !ws && !bridge && (hasAlert || /Noch keine Karte/i.test(statusText));
              const summary = bridge?.getStreamingSummary?.();
              const switchedToPlayer = Boolean(summary && summary.authScopeKey.includes('r=player'));
              return unmountedFailClosed || switchedToPlayer ? 1 : 0;
            }),
          { timeout: 20_000, message: 'Spieleransicht applied without leaking GM state' },
        )
        .toBe(1);

      let revealedBindingToRestore: { readonly id: string; readonly prevReveal: string } | null =
        null;
      let restoreError: string | null = null;
      try {
        const hasMountedPlayerBridge = await page.evaluate(() => {
          const s = (window as AtlasWindow).__sagatreeAtlas?.getStreamingSummary?.();
          return Boolean(s && s.authScopeKey.includes('r=player'));
        });

        if (!hasMountedPlayerBridge && pvMaps.length === 0) {
          const bindingsRes = await page.request.get(
            `/api/v1/sagas/${encodeURIComponent(sagaPublicId)}/bindings`,
            { headers: { Origin: origin } },
          );
          expect(bindingsRes.ok()).toBeTruthy();
          const bindings = parseBindingsRows(await bindingsRes.json());
          const revealCandidate =
            bindings.find(
              (b) =>
                b.assetKind === 'location' &&
                Boolean(b.worldPlaceId) &&
                !/krypta|crypt|gruft/i.test(b.label ?? ''),
            ) ??
            bindings.find(
              (b) => b.assetKind === 'location' && !/krypta|crypt|gruft/i.test(b.label ?? ''),
            );
          if (revealCandidate && revealCandidate.reveal !== 'party') {
            const revRes = await page.request.post(
              `/api/v1/projects/${encodeURIComponent(projectId)}/bindings/${encodeURIComponent(revealCandidate.id)}/reveal`,
              {
                headers: { Origin: origin, 'Content-Type': 'application/json' },
                data: { reveal: 'party' },
              },
            );
            expect(revRes.ok()).toBeTruthy();
            revealedBindingToRestore = {
              id: revealCandidate.id,
              prevReveal: revealCandidate.reveal,
            };

            await viewToggleBtn.click();
            await waitAtlas3dReady(page);
            await viewToggleBtn.click();
          }
        }

        const workbenchText =
          (await page.locator('[data-world-atlas-workbench]').first().textContent()) ?? '';
        expect(workbenchText).not.toMatch(/Krypta|GM-Geheimnis/i);

        if (pvMaps.length > 0 || revealedBindingToRestore) {
          await expect
            .poll(
              async () =>
                page.evaluate(
                  () =>
                    (window as AtlasWindow).__sagatreeAtlas?.getStreamingSummary?.().authScopeKey ??
                    '',
                ),
              { timeout: 20_000, message: 'Three.js authScopeKey switched to r=player' },
            )
            .toContain('r=player');

          const layersBtn = page.locator('[data-atlas-panel-fold="layers"]').first();
          if (await layersBtn.isVisible().catch(() => false)) {
            await ensureLayersOpen(page);
            const drawerText =
              (await page
                .locator('aside[aria-label="Welthierarchie und Ebenen"]')
                .first()
                .textContent()) ?? '';
            expect(drawerText).not.toMatch(/Krypta|GM-Geheimnis/i);
          }

          const pinTexts = await page
            .locator('[data-atlas-3d-pin]')
            .evaluateAll((els) => els.map((e) => e.textContent ?? '').join(' '));
          expect(pinTexts).not.toMatch(/Krypta|GM-Geheimnis/i);

          const playerState = await getBridgeState(page);
          expect(
            playerState.ids.some((id) => /crypt|krypta/i.test(id)),
            'Player-View hides Krypta/crypt IDs in getState().ids',
          ).toBe(false);
          for (const secretPropId of KRYPTA_CANONICAL_OBJECTS) {
            expect(
              playerState.ids,
              `Player-View hides Krypta object ${secretPropId}`,
            ).not.toContain(secretPropId);
          }
          expect(
            playerState.ids.some((id) => id.startsWith('scat-')),
            'Player-View zero scat-* IDs in getState().ids',
          ).toBe(false);
        } else {
          await expect(page.locator('[data-atlas-three-workstation]')).toHaveCount(0);
          const bridgeAbsent = await page.evaluate(
            () => (window as AtlasWindow).__sagatreeAtlas === undefined,
          );
          expect(bridgeAbsent).toBe(true);

          await viewToggleBtn.click();
          await waitAtlas3dReady(page);
          await expect
            .poll(
              async () =>
                page.evaluate(
                  () =>
                    (window as AtlasWindow).__sagatreeAtlas?.getStreamingSummary?.().authScopeKey ??
                    '',
                ),
              { timeout: 20_000, message: 'Three.js authScopeKey restored to r=gm' },
            )
            .toContain('r=gm');
        }
      } finally {
        if (revealedBindingToRestore) {
          const restoreRes = await page.request.post(
            `/api/v1/projects/${encodeURIComponent(projectId)}/bindings/${encodeURIComponent(revealedBindingToRestore.id)}/reveal`,
            {
              headers: { Origin: origin, 'Content-Type': 'application/json' },
              data: { reveal: revealedBindingToRestore.prevReveal },
            },
          );
          if (!restoreRes.ok()) {
            restoreError = `restore reveal failed: ${restoreRes.status()} ${await restoreRes.text()}`;
          }
        }
      }
      expect(restoreError, restoreError ?? '').toBeNull();

      expect(tracker.errors, `Runtime errors: ${tracker.errors.join(' | ')}`).toEqual([]);
    } finally {
      tracker.detach();
    }
  });
});
