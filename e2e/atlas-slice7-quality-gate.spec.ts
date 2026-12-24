/**
 * Slice 7 Quality Gate Host Browser E2E — Atlas 3D Golden Journey, AuthZ/Redaction,
 * WebGL Context Loss/Restore & Quality Preset Fallback, and Adaptive UI (AU-TOUCH / AU-CONTENT-WIDTH / AU-BANDS).
 * Location: e2e/atlas-slice7-quality-gate.spec.ts
 *
 * Runs strictly against real Host SQLite + Better Auth + Vite proxy.
 * Mutating checks snapshot/restore any modified Dornhain maps or saga bindings in `finally`.
 */

import { expect, test, type Page } from '@playwright/test';
import {
  openDornhainAtlas3d,
  selectAtlasGraphicsPreset,
  waitAtlas3dReady,
} from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

type AtlasCameraMode = 'ortho-topdown' | 'diorama-oblique' | 'perspective';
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
  readonly lodTier: 'far' | 'mid' | 'near';
  readonly layersOpen: boolean;
  readonly editMode: 'world-focus' | 'document-edit';
  readonly focusIntent: {
    readonly targetMapId: string;
    readonly targetPlaceId: string | null;
    readonly labelDe: string;
    readonly phase: 'flying' | 'arrived';
  } | null;
  readonly camera: {
    readonly mode: AtlasCameraMode;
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
  readonly zoomLayer: {
    readonly activeMapId: string | null;
    readonly activePlaceId: string | null;
    readonly activeLabelDe: string;
    readonly activeDepth: number;
    readonly isWorldRoot: boolean;
  };
  readonly ids: string[];
};

type AtlasStreamingSummary = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly withinBudget: boolean;
};

type AtlasBridge = {
  readonly getState: () => AtlasBridgeState;
  readonly getStreamingSummary?: () => AtlasStreamingSummary;
  readonly setCameraMode?: (mode: AtlasCameraMode) => void;
  readonly setView?: (
    next: Partial<{
      readonly mode: AtlasCameraMode;
      readonly x: number;
      readonly z: number;
      readonly span: number;
      readonly yawRad: number;
      readonly pitchRad: number;
    }>,
    animate?: boolean,
  ) => void;
};

declare global {
  interface Window {
    __sagatreeAtlas?: AtlasBridge;
  }
}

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

type WebglPixelMetrics = {
  readonly width: number;
  readonly height: number;
  readonly distinctColors: number;
  readonly lumaStdDev: number;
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

function readNumberField(record: Record<string, unknown>, key: string): number | null {
  const val = record[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function parseMapSnapshot(raw: unknown): MapSnapshot {
  if (!isRecord(raw)) throw new Error('MapSnapshot response is not an object');
  const id = readStringField(raw, 'id');
  const worldProfileId = readStringField(raw, 'worldProfileId');
  const kind = readStringField(raw, 'kind');
  const title = readOptionalString(raw, 'title') ?? '';
  const revision = readNumberField(raw, 'revision');
  if (!id || !worldProfileId || !kind || revision === null) {
    throw new Error('MapSnapshot missing required fields');
  }
  const generatorMetaRaw = raw.generatorMeta;
  const generatorMeta = isRecord(generatorMetaRaw) ? generatorMetaRaw : {};
  return {
    id,
    worldProfileId,
    parentMapId: readOptionalString(raw, 'parentMapId'),
    kind,
    title,
    sortOrder: readNumberField(raw, 'sortOrder') ?? 0,
    bounds: raw.bounds,
    layers: raw.layers,
    basemapStoragePath: readOptionalString(raw, 'basemapStoragePath'),
    azgaarMapStoragePath: readOptionalString(raw, 'azgaarMapStoragePath'),
    generatorMeta,
    revision,
  };
}

function parseWorldRows(
  raw: unknown,
): ReadonlyArray<{ readonly id: string; readonly title: string; readonly publicId: string }> {
  if (!isRecord(raw) || !Array.isArray(raw.worlds)) return [];
  const out: Array<{ id: string; title: string; publicId: string }> = [];
  for (const item of raw.worlds) {
    if (!isRecord(item)) continue;
    const id = readStringField(item, 'id');
    const title = readOptionalString(item, 'title') ?? '';
    const publicId = readStringField(item, 'publicId');
    if (id && publicId) out.push({ id, title, publicId });
  }
  return out;
}

function parseMapSummaryRows(
  raw: unknown,
): ReadonlyArray<{ readonly id: string; readonly parentMapId: string | null; readonly title: string }> {
  if (!isRecord(raw) || !Array.isArray(raw.maps)) return [];
  const out: Array<{ id: string; parentMapId: string | null; title: string }> = [];
  for (const item of raw.maps) {
    if (!isRecord(item)) continue;
    const id = readStringField(item, 'id');
    if (!id) continue;
    out.push({
      id,
      parentMapId: readOptionalString(item, 'parentMapId'),
      title: readOptionalString(item, 'title') ?? '',
    });
  }
  return out;
}

function parseBindingsRows(raw: unknown): ReadonlyArray<{
  readonly id: string;
  readonly assetKind: string | null;
  readonly assetId: string | null;
  readonly worldPlaceId: string | null;
  readonly label: string | null;
  readonly reveal: string;
}> {
  if (!isRecord(raw) || !Array.isArray(raw.bindings)) return [];
  const out: Array<{
    id: string;
    assetKind: string | null;
    assetId: string | null;
    worldPlaceId: string | null;
    label: string | null;
    reveal: string;
  }> = [];
  for (const item of raw.bindings) {
    if (!isRecord(item)) continue;
    const id = readStringField(item, 'id');
    if (!id) continue;
    out.push({
      id,
      assetKind: readOptionalString(item, 'assetKind'),
      assetId: readOptionalString(item, 'assetId'),
      worldPlaceId: readOptionalString(item, 'worldPlaceId'),
      label: readOptionalString(item, 'label'),
      reveal: readOptionalString(item, 'reveal') ?? 'gm',
    });
  }
  return out;
}

async function getBridgeState(page: Page): Promise<AtlasBridgeState> {
  return page.evaluate(() => {
    const bridge = window.__sagatreeAtlas;
    if (!bridge) throw new Error('window.__sagatreeAtlas bridge missing');
    return bridge.getState();
  });
}

async function waitRaf(page: Page, frames = 12): Promise<void> {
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
  const drawer = page.locator('aside[aria-label="Welthierarchie und Ebenen"]').first();
  if (await drawer.isVisible().catch(() => false)) return;
  await page.locator('[data-atlas-panel-fold="layers"]').first().click();
  await expect(drawer).toBeVisible({ timeout: 10_000 });
}

async function ensureToolsOpen(page: Page): Promise<void> {
  const drawer = page.locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]').first();
  if (await drawer.isVisible().catch(() => false)) return;
  await page.locator('[data-atlas-panel-fold="tools"]').first().click();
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
  const navButtons = page.locator(
    'aside[aria-label="Welthierarchie und Ebenen"] button[data-atlas-nav-node]',
  );
  const btn = navButtons.filter({ hasText: label }).first();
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
      { timeout: 15_000, message: `focus arrived at ${label}` },
    )
    .toBe(1);
  await waitRaf(page, 12);
  return getBridgeState(page);
}

async function sampleWebglCanvasMetrics(page: Page): Promise<WebglPixelMetrics> {
  return page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-atlas-three-workstation] canvas',
    );
    if (!canvas) throw new Error('Three.js WebGL canvas missing');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (gl?.isContextLost()) {
      throw new Error('Cannot sample WebGL pixels while context is lost');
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
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      luma[i] = y;
      sum += y;
      colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
    }
    const mean = sum / n;
    let varSum = 0;
    for (let i = 0; i < n; i += 1) {
      varSum += (luma[i] - mean) ** 2;
    }
    return {
      width,
      height,
      distinctColors: colors.size,
      lumaStdDev: Math.round(Math.sqrt(varSum / n) * 100) / 100,
    };
  });
}

async function assertRenderHealthyAndNonBlank(page: Page, contextLabel: string): Promise<AtlasBridgeState> {
  const st = await getBridgeState(page);
  expect(st.calls, `${contextLabel} calls > 0`).toBeGreaterThan(0);
  expect(st.triangles, `${contextLabel} triangles > 0`).toBeGreaterThan(0);
  expect(st.geometries, `${contextLabel} geometries > 0`).toBeGreaterThan(0);
  expect(st.textures, `${contextLabel} textures >= 0`).toBeGreaterThanOrEqual(0);
  expect(st.contextLost, `${contextLabel} contextLost === false`).toBe(false);

  const pixels = await sampleWebglCanvasMetrics(page);
  expect(pixels.distinctColors, `${contextLabel} non-blank colors`).toBeGreaterThanOrEqual(16);
  expect(pixels.lumaStdDev, `${contextLabel} non-blank contrast`).toBeGreaterThanOrEqual(3);
  return st;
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
  await waitAtlas3dReady(page);
  await expect
    .poll(
      async () => {
        const st = await getBridgeState(page);
        return st.renderer === 'three-js' && st.multiMap.activeMapIds.length >= 2 ? 1 : 0;
      },
      { timeout: 25_000, message: 'Three.js multi-map workstation hydrated' },
    )
    .toBe(1);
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

async function restoreMapSnapshot(
  page: Page,
  snap: MapSnapshot,
  expectedOrigin: string,
): Promise<void> {
  const rawUrl = page.url();
  const origin = rawUrl.startsWith('http') ? new URL(rawUrl).origin : expectedOrigin;
  const onDialog = async (dialog: { accept: () => Promise<void> }): Promise<void> => {
    await dialog.accept().catch(() => undefined);
  };
  page.on('dialog', onDialog);
  try {
    await page.goto('about:blank');
  } finally {
    page.off('dialog', onDialog);
  }
  expect(page.url()).toBe('about:blank');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const curRes = await page.request.get(
      `${origin}/api/v1/worlds/atlas/maps/${encodeURIComponent(snap.id)}`,
      { headers: { Origin: origin } },
    );
    expect(curRes.ok(), `restore GET ${snap.id}: ${curRes.status()} ${await curRes.text()}`).toBeTruthy();
    const curRaw: unknown = await curRes.json();
    const cur = parseMapSnapshot(curRaw);
    const putRes = await page.request.put(
      `${origin}/api/v1/worlds/${encodeURIComponent(snap.worldProfileId)}/atlas/maps`,
      {
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
        },
        data: {
          mapId: snap.id,
          parentMapId: snap.parentMapId,
          kind: snap.kind,
          title: snap.title,
          sortOrder: snap.sortOrder,
          bounds: snap.bounds,
          layers: snap.layers,
          basemapStoragePath: snap.basemapStoragePath,
          azgaarMapStoragePath: snap.azgaarMapStoragePath,
          generatorMeta: snap.generatorMeta,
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
    // Host autosave (1200ms debounce) can finish right as we click and detach the button from DOM.
    await Promise.race([
      saveBtn.click({ timeout: 10_000 }).catch(() => undefined),
      expect(page.locator('[data-atlas-explicit-save]')).toHaveCount(0, { timeout: 10_000 }),
    ]);
  }
  await expect(page.locator('[data-atlas-explicit-save]')).toHaveCount(0, { timeout: 25_000 });
  await expect
    .poll(async () => (await fetchMapSnapshot(page, mapId)).revision, { timeout: 15_000 })
    .toBeGreaterThan(initialRevision);
}

test.describe.serial('Atlas Slice 7 — Quality Gate (Host Browser E2E)', () => {
  test.skip(!HOST, 'Requires SAGATREE_BROWSER_E2E_HOST=1');

  test('1. Golden journey: Dornhain ("Karte · Dornhain"), Taverne/Schankraum, Krypta/Gruftkammer, cameras & edit/save/reload ID parity', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 420_000 : 210_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await ensureLoggedIn(page);

    const origin = new URL(page.url()).origin;
    const starterRes = await page.request.post('/api/v1/projects/ensure-starter', {
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      data: { slug: 'dornhain.whisper' },
    });
    expect(starterRes.ok(), await starterRes.text()).toBeTruthy();
    const starterRaw: unknown = await starterRes.json();
    if (!isRecord(starterRaw)) throw new Error('ensure-starter returned non-object');
    const starterId = readStringField(starterRaw, 'id');
    const starterPublicId = readStringField(starterRaw, 'publicId');
    expect(starterId, 'starter project id').toBeTruthy();
    expect(starterPublicId, 'starter saga publicId').toBeTruthy();

    // Idempotent ensure-starter check: repeated call returns same id/publicId and created: false
    const starterAgainRes = await page.request.post('/api/v1/projects/ensure-starter', {
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      data: { slug: 'dornhain.whisper' },
    });
    expect(starterAgainRes.ok(), await starterAgainRes.text()).toBeTruthy();
    const starterAgainRaw: unknown = await starterAgainRes.json();
    if (!isRecord(starterAgainRaw)) throw new Error('repeat ensure-starter returned non-object');
    expect(readStringField(starterAgainRaw, 'id')).toBe(starterId);
    expect(readStringField(starterAgainRaw, 'publicId')).toBe(starterPublicId);
    expect(starterAgainRaw.created).toBe(false);

    const worldsRes = await page.request.get('/api/v1/library/worlds', {
      headers: { Origin: origin },
    });
    expect(worldsRes.ok(), await worldsRes.text()).toBeTruthy();
    const worlds = parseWorldRows(await worldsRes.json());
    const dornhainWorld = worlds.find((w) => w.title === 'Dornhain');
    expect(dornhainWorld, 'Dornhain starter world in library').toBeTruthy();
    if (!dornhainWorld) throw new Error('Dornhain starter world missing');

    await page.goto(`/library/worlds/${dornhainWorld.publicId}/map`);
    await ensure3dModeAfterLoad(page);
    await waitRaf(page, 14);

    // Verify Dornhain Stadt + all 3 camera modes
    const dornState = await focusNavNode(page, 'Dornhain', 'Dornhain');
    const dornMapId = dornState.multiMap.activeEditorMapId ?? dornState.zoomLayer.activeMapId;
    expect(dornMapId).toBeTruthy();
    if (!dornMapId) throw new Error('Dornhain map id missing');

    const cameraModes: readonly AtlasCameraMode[] = [
      'ortho-topdown',
      'diorama-oblique',
      'perspective',
    ];
    for (const camMode of cameraModes) {
      await page.locator(`[data-atlas-camera-mode="${camMode}"]`).first().click();
      await expect
        .poll(async () => (await getBridgeState(page)).camera.mode, { timeout: 10_000 })
        .toBe(camMode);
      // Wait for camera pitch/span flight (420ms) to settle before pixel sampling
      await page.waitForTimeout(500);
      await waitRaf(page, 6);
      await assertRenderHealthyAndNonBlank(page, `Dornhain/${camMode}`);
    }

    // Navigate Taverne Zum Flüstern -> Schankraum
    await focusNavNode(page, 'Taverne Zum Flüstern', 'Taverne');
    const roomState = await focusNavNode(page, 'Schankraum', 'Schankraum');
    expect(roomState.ids.length).toBeGreaterThan(0);
    await assertRenderHealthyAndNonBlank(page, 'Schankraum');

    // Navigate Krypta unter dem Hügel -> Gruftkammer (room-scale zoom inside Krypta)
    const cryptState = await focusNavNode(page, 'Krypta unter dem Hügel', 'Krypta');
    await assertRenderHealthyAndNonBlank(page, 'Krypta');

    const zoomInBtn = page
      .locator('[data-atlas-bottom-taskbar] button[aria-label="Hineinzoomen"]')
      .first();
    for (let step = 0; step < 3; step += 1) {
      await zoomInBtn.click();
      await waitRaf(page, 6);
    }
    const gruftState = await assertRenderHealthyAndNonBlank(page, 'Krypta/Gruftkammer');
    expect(gruftState.camera.span).toBeLessThan(cryptState.camera.span);

    // Non-destructive edit/save/reload cycle on Dornhain + ID parity across reload
    await focusNavNode(page, 'Dornhain', 'Dornhain');
    const editBtn = page.locator('[data-atlas-open-edit-focused]').first();
    await expect(editBtn).toBeVisible({ timeout: 10_000 });
    await editBtn.click();
    await expect
      .poll(async () => (await getBridgeState(page)).editMode, { timeout: 15_000 })
      .toBe('document-edit');

    const snapshot = await fetchMapSnapshot(page, dornMapId);
    try {
      const beforeIds = new Set((await getBridgeState(page)).ids);
      await ensureToolsOpen(page);
      await page.locator('[data-atlas-3d-tool="stamp"]').first().click();

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      const canvasBox = await canvas.boundingBox();
      expect(canvasBox).not.toBeNull();
      if (!canvasBox) throw new Error('Three.js canvas boundingBox missing');
      await page.mouse.click(
        canvasBox.x + canvasBox.width * 0.42,
        canvasBox.y + canvasBox.height * 0.5,
      );

      let placedId = '';
      await expect
        .poll(
          async () => {
            const ids = (await getBridgeState(page)).ids;
            const added = ids.find((id) => !beforeIds.has(id) && !id.startsWith('__'));
            if (added) placedId = added;
            return placedId;
          },
          { timeout: 10_000, message: 'placed stamp ID visible in getState().ids' },
        )
        .not.toBe('');

      const afterEditIds = [...(await getBridgeState(page)).ids].sort();

      // Switch out of stamp placement tool (q = Hand) before verifying Undo/Redo keyboard shortcuts
      await page.keyboard.press('q');
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(async () => (await getBridgeState(page)).ids.includes(placedId), {
          timeout: 10_000,
          message: 'Undo removes placed stamp ID',
        })
        .toBe(false);
      await page.keyboard.press('ControlOrMeta+y');
      await expect
        .poll(async () => (await getBridgeState(page)).ids.includes(placedId), {
          timeout: 10_000,
          message: 'Redo restores placed stamp ID',
        })
        .toBe(true);

      await saveExplicitChanges(page, dornMapId, snapshot.revision);

      await page.reload();
      await ensure3dModeAfterLoad(page);
      await focusNavNode(page, 'Dornhain', 'Dornhain');
      await expect(page.locator('[data-atlas-open-edit-focused]').first()).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-atlas-open-edit-focused]').first().click();
      await expect
        .poll(async () => (await getBridgeState(page)).editMode, { timeout: 15_000 })
        .toBe('document-edit');
      await waitRaf(page, 12);

      const afterReloadIds = [...(await getBridgeState(page)).ids].sort();
      expect(afterReloadIds).toContain(placedId);
      expect(afterReloadIds).toEqual(afterEditIds);
    } finally {
      await restoreMapSnapshot(page, snapshot, origin);
    }
  });

  test('2. AuthZ & Redaction: unauthenticated 401 and ?playerView=true&sagaPublicId hides Krypta/GM secrets in API, DOM & getState().ids', async ({
    page,
    browser,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await ensureLoggedIn(page);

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
    const dornhainWorld = parseWorldRows(await worldsRes.json()).find((w) => w.title === 'Dornhain');
    if (!dornhainWorld) throw new Error('Dornhain starter world missing');

    const gmMapsRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(dornhainWorld.id)}/atlas/maps`,
      { headers: { Origin: origin } },
    );
    expect(gmMapsRes.ok(), await gmMapsRes.text()).toBeTruthy();
    const gmMaps = parseMapSummaryRows(await gmMapsRes.json());
    const rootWorldMap = gmMaps.find((m) => m.parentMapId === null);
    const dornMap = gmMaps.find((m) => m.title === 'Dornhain');
    const kryptaMap = gmMaps.find((m) => /krypta/i.test(m.title));
    expect(dornMap, 'Dornhain map in GM list').toBeTruthy();
    expect(kryptaMap, 'Krypta map in GM list').toBeTruthy();
    if (!dornMap || !kryptaMap) throw new Error('Expected Dornhain/Krypta maps missing');

    // Unauthenticated Host API requests must return 401
    const anonCtx = await browser.newContext({ baseURL: origin });
    try {
      const unauthMapRes = await anonCtx.request.get(
        `${origin}/api/v1/worlds/atlas/maps/${encodeURIComponent(dornMap.id)}`,
        { headers: { Origin: origin } },
      );
      expect(unauthMapRes.status()).toBe(401);

      const unauthListRes = await anonCtx.request.get(
        `${origin}/api/v1/worlds/${encodeURIComponent(dornhainWorld.id)}/atlas/maps?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
        { headers: { Origin: origin } },
      );
      expect(unauthListRes.status()).toBe(401);
    } finally {
      await anonCtx.close();
    }

    // Authenticated Host API ?playerView=true&sagaPublicId=<publicId> redaction
    const pvMapsRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(dornhainWorld.id)}/atlas/maps?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect(pvMapsRes.ok(), await pvMapsRes.text()).toBeTruthy();
    const pvMapsRaw: unknown = await pvMapsRes.json();
    const pvMapsText = JSON.stringify(pvMapsRaw);
    expect(pvMapsText).not.toMatch(/Krypta|crypt|"secret"\s*:\s*true/i);
    const pvMaps = parseMapSummaryRows(pvMapsRaw);

    const pvPlacesRes = await page.request.get(
      `/api/v1/worlds/${encodeURIComponent(dornhainWorld.id)}/places?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect(pvPlacesRes.ok(), await pvPlacesRes.text()).toBeTruthy();
    const pvPlacesText = await pvPlacesRes.text();
    expect(pvPlacesText).not.toMatch(/Krypta|GM-Geheimnis/i);

    const pvKryptaRes = await page.request.get(
      `/api/v1/worlds/atlas/maps/${encodeURIComponent(kryptaMap.id)}?playerView=true&sagaPublicId=${encodeURIComponent(sagaPublicId)}`,
      { headers: { Origin: origin } },
    );
    expect([403, 404]).toContain(pvKryptaRes.status());

    // UI Spieleransicht (playerView=true & sagaPublicId) redaction in DOM + getState().ids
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
            const bridge = window.__sagatreeAtlas;
            const hasAlert = Boolean(document.querySelector('[role="alert"]'));
            const statusText =
              document.querySelector('[data-world-atlas-workbench] [role="status"]')?.textContent ??
              '';
            const unmountedFailClosed =
              !ws && !bridge && (hasAlert || /Noch keine Karte/i.test(statusText));
            const summary = bridge?.getStreamingSummary?.();
            const switchedToPlayer = Boolean(summary && summary.authScopeKey.includes('r=player'));
            return unmountedFailClosed || switchedToPlayer ? 1 : 0;
          }),
        { timeout: 20_000, message: 'Spieleransicht applied without leaking GM state' },
      )
      .toBe(1);

    // When party maps exist (or a non-secret location binding can be revealed), verify mounted r=player Three.js DOM + getState().ids;
    // otherwise verify fail-closed unmounted Spieleransicht state and clean Vollansicht remount.
    let revealedBindingToRestore: { readonly id: string; readonly prevReveal: string } | null = null;
    try {
      const hasMountedPlayerBridge = await page.evaluate(() => {
        const s = window.__sagatreeAtlas?.getStreamingSummary?.();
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
          revealedBindingToRestore = { id: revealCandidate.id, prevReveal: revealCandidate.reveal };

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
              page.evaluate(() => window.__sagatreeAtlas?.getStreamingSummary?.().authScopeKey ?? ''),
            { timeout: 20_000, message: 'Three.js authScopeKey switched to r=player' },
          )
          .toContain('r=player');

        const bridgePresent = await page.evaluate(() => Boolean(window.__sagatreeAtlas));
        expect(bridgePresent, 'mounted player Three.js bridge required when party maps exist').toBe(
          true,
        );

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

        const playerIds = (await getBridgeState(page)).ids;
        expect(playerIds).not.toContain('s.crypt');
        expect(playerIds).not.toContain('s.obj.crypt');
        expect(playerIds.some((id) => /crypt|krypta/i.test(id))).toBe(false);
      } else {
        // Starter saga has no party-revealed locations yet: fail-closed unmount verified
        await expect(page.locator('[data-atlas-three-workstation]')).toHaveCount(0);
        const bridgeAbsent = await page.evaluate(() => window.__sagatreeAtlas === undefined);
        expect(bridgeAbsent).toBe(true);

        // Toggle back to Vollansicht and confirm clean Three.js GM remount
        await viewToggleBtn.click();
        await waitAtlas3dReady(page);
        await expect
          .poll(
            async () =>
              page.evaluate(() => window.__sagatreeAtlas?.getStreamingSummary?.().authScopeKey ?? ''),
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
        expect(restoreRes.ok(), await restoreRes.text()).toBeTruthy();
      }
    }
  });

  test('3. WebGL Context Loss/Restore & Quality Preset Fallback (lite -> balanced) with zero errors', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await ensureLoggedIn(page);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await openDornhainAtlas3d(page);
    await ensure3dModeAfterLoad(page);
    await waitRaf(page, 12);

    const initial = await getBridgeState(page);
    expect(initial.contextLost).toBe(false);
    expect(initial.calls).toBeGreaterThan(0);
    await expect(page.locator('[data-atlas-context-lost="true"]')).toHaveCount(0);

    // Synthetic cancelable webglcontextlost
    const lostPrevented = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        '[data-atlas-three-workstation] canvas',
      );
      if (!canvas) throw new Error('Three.js WebGL canvas missing');
      const event = new Event('webglcontextlost', { cancelable: true });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(lostPrevented).toBe(true);

    await expect
      .poll(async () => (await getBridgeState(page)).contextLost, { timeout: 10_000 })
      .toBe(true);
    await expect(page.locator('[data-atlas-context-lost="true"]')).toBeVisible({
      timeout: 10_000,
    });

    // Synthetic webglcontextrestored
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        '[data-atlas-three-workstation] canvas',
      );
      if (!canvas) throw new Error('Three.js WebGL canvas missing');
      canvas.dispatchEvent(new Event('webglcontextrestored'));
    });

    await expect
      .poll(async () => (await getBridgeState(page)).contextLost, { timeout: 10_000 })
      .toBe(false);
    await expect(page.locator('[data-atlas-context-lost="true"]')).toHaveCount(0, {
      timeout: 10_000,
    });
    await waitRaf(page, 10);
    await expect
      .poll(async () => (await getBridgeState(page)).calls, { timeout: 15_000 })
      .toBeGreaterThan(0);
    await assertRenderHealthyAndNonBlank(page, 'post-context-restore');

    // Quality preset toggle: balanced -> lite -> balanced
    const presetSelect = page.locator('[data-atlas-graphics-preset-select]').first();
    await expect(presetSelect).toBeVisible({ timeout: 15_000 });
    await selectAtlasGraphicsPreset(page, 'lite');
    await expect(page.locator('[data-atlas-native-3d-host]').first()).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.locator('[data-atlas-three-workstation]')).toHaveCount(0);
    await waitAtlas3dReady(page);
    await waitRaf(page, 8);

    await selectAtlasGraphicsPreset(page, 'balanced');
    await expect(page.locator('[data-atlas-three-workstation]').first()).toBeVisible({
      timeout: 90_000,
    });
    await waitAtlas3dReady(page);
    await waitRaf(page, 12);
    await expect
      .poll(
        async () => {
          const st = await getBridgeState(page);
          return st.renderer === 'three-js' && st.calls > 0 ? 1 : 0;
        },
        { timeout: 30_000, message: 'Three.js workstation restored cleanly on balanced preset' },
      )
      .toBe(1);
    await assertRenderHealthyAndNonBlank(page, 'post-balanced-restore');

    expect(pageErrors, `unexpected pageerrors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `unexpected console.errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('4. Adaptive UI (AU-TOUCH, AU-CONTENT-WIDTH, AU-BANDS) at 390x844 and 768x1024', async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 240_000 : 120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openDornhainAtlas3d(page);
    await ensure3dModeAfterLoad(page);

    const boxesOverlap = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number },
    ): boolean =>
      a.x < b.x + b.width - 1 &&
      a.x + a.width > b.x + 1 &&
      a.y < b.y + b.height - 1 &&
      a.y + a.height > b.y + 1;

    const assertTopChromeNonOverlapping = async (label: string, width: number): Promise<void> => {
      const layersBox = await page.locator('[data-atlas-panel-fold="layers"]').first().boundingBox();
      const toolsBox = await page.locator('[data-atlas-panel-fold="tools"]').first().boundingBox();
      const barBox = await page.locator('[data-atlas-workstation-topbar]').first().boundingBox();
      expect(layersBox, `${label} layers chip box`).not.toBeNull();
      expect(toolsBox, `${label} tools chip box`).not.toBeNull();
      expect(barBox, `${label} topbar box`).not.toBeNull();
      if (layersBox && toolsBox && barBox) {
        expect(boxesOverlap(layersBox, toolsBox), `${label} Ebenen vs Werkzeuge overlap`).toBe(false);
        expect(boxesOverlap(layersBox, barBox), `${label} Ebenen vs topbar overlap`).toBe(false);
        expect(boxesOverlap(toolsBox, barBox), `${label} Werkzeuge vs topbar overlap`).toBe(false);
        expect(layersBox.x, `${label} layers left edge`).toBeGreaterThanOrEqual(-1);
        expect(toolsBox.x + toolsBox.width, `${label} tools right edge`).toBeLessThanOrEqual(width + 1);
        expect(barBox.x, `${label} topbar left edge`).toBeGreaterThanOrEqual(-1);
        expect(barBox.x + barBox.width, `${label} topbar right edge`).toBeLessThanOrEqual(width + 1);
      }
      const pinBoxes = await page.evaluate(() => {
        const stage = document.querySelector('[data-atlas-three-workstation]');
        const stageRect = stage?.getBoundingClientRect();
        if (!stageRect) return [];
        return [...document.querySelectorAll('[data-atlas-3d-pin]')]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => ({ left: r.left - stageRect.left, right: r.right - stageRect.left, stageW: stageRect.width }));
      });
      for (const pb of pinBoxes) {
        expect(pb.left, `${label} pin label clipped left edge`).toBeGreaterThanOrEqual(-2);
        expect(pb.right, `${label} pin label clipped right edge`).toBeLessThanOrEqual(pb.stageW + 2);
      }
    };

    // H04-R18 desktop regression: sidebar user pill must not overlap settings gear, nor Ebenen vs topbar.
    await ensureDrawersCollapsed(page);
    await waitRaf(page, 6);
    const desktopUserPill = await page.locator('[data-shell-user-pill="desktop"]').first().boundingBox();
    const desktopGear = await page.locator('aside button[title="Einstellungen"]').first().boundingBox();
    expect(desktopUserPill, 'desktop user pill box').not.toBeNull();
    expect(desktopGear, 'desktop settings gear box').not.toBeNull();
    if (desktopUserPill && desktopGear) {
      expect(
        boxesOverlap(desktopUserPill, desktopGear),
        'H04-R18: desktop sidebar user pill overlaps settings gear',
      ).toBe(false);
    }
    await assertTopChromeNonOverlapping('desktop-1280', 1280);

    const viewports = [
      { label: 'phone', width: 390, height: 844 },
      { label: 'tablet', width: 768, height: 1024 },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await waitRaf(page, 8);
      await ensureDrawersCollapsed(page);
      await assertTopChromeNonOverlapping(vp.label, vp.width);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `${vp.label} horizontal overflow`).toBe(false);

      const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveClass(/\btouch-none\b/);

      const topBarBox = await page.locator('[data-atlas-workstation-topbar]').first().boundingBox();
      expect(topBarBox, `${vp.label} topbar box`).not.toBeNull();
      if (topBarBox) {
        expect(topBarBox.x).toBeGreaterThanOrEqual(-1);
        expect(topBarBox.x + topBarBox.width).toBeLessThanOrEqual(vp.width + 1);
      }

      const taskBarBox = await page.locator('[data-atlas-bottom-taskbar]').first().boundingBox();
      expect(taskBarBox, `${vp.label} taskbar box`).not.toBeNull();
      if (taskBarBox) {
        expect(taskBarBox.x).toBeGreaterThanOrEqual(-1);
        expect(taskBarBox.x + taskBarBox.width).toBeLessThanOrEqual(vp.width + 1);
      }

      const primaryControls: readonly { sel: string; minW: number; minH?: number }[] = [
        { sel: '[data-atlas-panel-fold="layers"]', minW: 44 },
        { sel: '[data-atlas-panel-fold="tools"]', minW: 44 },
        { sel: '[data-atlas-camera-mode="diorama-oblique"]', minW: 44 },
        { sel: '[data-atlas-camera-mode="ortho-topdown"]', minW: 44 },
        { sel: '[data-atlas-camera-mode="perspective"]', minW: 44 },
        { sel: '[data-atlas-graphics-preset-select]', minW: 44, minH: vp.width >= 1024 ? 36 : 44 },
        { sel: '[data-atlas-bottom-taskbar] button[aria-label="Herauszoomen"]', minW: 44 },
        { sel: '[data-atlas-scale-readout]', minW: 44 },
        { sel: '[data-atlas-bottom-taskbar] button[aria-label="Hineinzoomen"]', minW: 44 },
        { sel: '[data-atlas-grid-toggle]', minW: 44 },
        { sel: '[data-atlas-snap-toggle]', minW: 44 },
        { sel: '[data-atlas-compass-dial]', minW: 44 },
      ];

      for (const ctrl of primaryControls) {
        const loc = page.locator(ctrl.sel).first();
        await expect(loc, `${vp.label} ${ctrl.sel} visible`).toBeVisible();
        const box = await loc.boundingBox();
        expect(box, `${vp.label} ${ctrl.sel} boundingBox`).not.toBeNull();
        if (box) {
          const minH = ctrl.minH ?? 44;
          expect(box.height, `${vp.label} ${ctrl.sel} height >= ${minH}`).toBeGreaterThanOrEqual(minH);
          expect(box.width, `${vp.label} ${ctrl.sel} width >= ${ctrl.minW}`).toBeGreaterThanOrEqual(
            ctrl.minW,
          );
          expect(box.x, `${vp.label} ${ctrl.sel} not clipped left`).toBeGreaterThanOrEqual(-1);
          expect(
            box.x + box.width,
            `${vp.label} ${ctrl.sel} not clipped right`,
          ).toBeLessThanOrEqual(vp.width + 1);
        }
      }

      // Drawers must fit within viewport width without horizontal overflow when opened
      await ensureLayersOpen(page);
      await waitRaf(page, 4);
      const layersBox = await page
        .locator('aside[aria-label="Welthierarchie und Ebenen"]')
        .first()
        .boundingBox();
      expect(layersBox, `${vp.label} layers drawer box`).not.toBeNull();
      if (layersBox) {
        expect(layersBox.x).toBeGreaterThanOrEqual(-1);
        expect(layersBox.x + layersBox.width).toBeLessThanOrEqual(vp.width + 1);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${vp.label} no overflow with layers drawer open`,
      ).toBe(true);
      await page.locator('[data-atlas-panel-fold="layers"]').first().click();

      await ensureToolsOpen(page);
      await waitRaf(page, 4);
      const toolsBox = await page
        .locator('aside[aria-label="Kartenwerkzeuge und Inspektor"]')
        .first()
        .boundingBox();
      expect(toolsBox, `${vp.label} tools drawer box`).not.toBeNull();
      if (toolsBox) {
        expect(toolsBox.x).toBeGreaterThanOrEqual(-1);
        expect(toolsBox.x + toolsBox.width).toBeLessThanOrEqual(vp.width + 1);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${vp.label} no overflow with tools drawer open`,
      ).toBe(true);
      await ensureDrawersCollapsed(page);
    }

    // AU-CONTENT-WIDTH: verify narrow main-pane band recalculates without overflow
    await page.setViewportSize({ width: 540, height: 800 });
    await waitRaf(page, 6);
    await assertTopChromeNonOverlapping('narrow-540', 540);
    const workbenchBand = await page
      .locator('[data-world-atlas-workbench]')
      .first()
      .getAttribute('data-atlas-content-band');
    expect(workbenchBand).toBeTruthy();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'narrow content pane (540px) has no horizontal overflow',
    ).toBe(true);
    const narrowTopBar = await page.locator('[data-atlas-workstation-topbar]').first().boundingBox();
    expect(narrowTopBar).not.toBeNull();
    if (narrowTopBar) {
      expect(narrowTopBar.x).toBeGreaterThanOrEqual(-1);
      expect(narrowTopBar.x + narrowTopBar.width).toBeLessThanOrEqual(541);
    }
  });
});
