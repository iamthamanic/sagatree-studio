import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import { z } from 'zod';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const ProvisionSagaSchema = z.object({
  created: z.boolean(),
  dryRun: z.literal(false),
  worldId: z.string().min(1),
  worldPublicId: z.string().min(1),
  sagaId: z.string().min(1),
  sagaVersionId: z.string().min(1),
  projectId: z.string().min(1),
  projectPublicId: z.string().min(1),
  counts: z.object({
    created: z.number().int().nonnegative(),
    reused: z.number().int().nonnegative(),
  }),
  journey: z.array(z.string()),
});

const RepeatProvisionSchema = ProvisionSagaSchema.extend({
  created: z.literal(false),
});

test.describe.configure({ retries: 0 });

type CameraView = {
  readonly x: number;
  readonly z: number;
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly mode: 'ortho-topdown' | 'diorama-oblique' | 'perspective';
};

type TerraAtlasBridge = {
  getState(): {
    readonly renderer: string;
    readonly camera: CameraView;
    readonly triangles: number;
    readonly calls: number;
    readonly clearRootCount: number;
    readonly focusIntent: { readonly phase: string; readonly labelDe: string } | null;
  };
  getRendererInfo(): { readonly isSoftwareWebgl: boolean; readonly webglRenderer: string };
  setView(view: Partial<CameraView>, animate: boolean): void;
  projectFeatureIdToScreen(id: string): { readonly px: number; readonly py: number; readonly visible: boolean } | null;
  pickWorldPointAtScreen(x: number, y: number): { readonly hitKind: 'surface' | 'terrain' | 'plane' } | null;
};

type TerraAtlasWindow = Window & { __sagatreeAtlas?: TerraAtlasBridge };

const STOPS = [
  { file: '01-terra-cona', label: 'Terra Cona' },
  { file: '02-vlonvhel', label: 'Vlonvhel' },
  { file: '03-herberge', label: 'Herberge (Demo)' },
  { file: '04-gastraum', label: 'Gastraum' },
] as const;

async function focusAtlasLayer(page: Page, label: string): Promise<void> {
  const layers = page.getByRole('button', { name: 'Ebenen', exact: true });
  await layers.click();
  const drawer = page.getByRole('complementary', { name: 'Welthierarchie und Ebenen' });
  await drawer.getByRole('textbox', { name: 'Ebenen durchsuchen' }).fill(label);
  await drawer.locator('button[data-atlas-nav-node]').filter({ hasText: label }).first().click();
  await expect.poll(
    () => page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().focusIntent),
    { timeout: 20_000, message: `Atlas camera arrives at ${label}` },
  ).toMatchObject({ labelDe: label, phase: 'arrived' });
  await layers.click();
}

test('Terra Cona Three.js product acceptance on hardware WebGL', async ({ page }, testInfo) => {
  test.skip(process.env.SAGATREE_BROWSER_E2E_HOST !== '1' || process.env.SAGATREE_TERRA_CONA_ACCEPTANCE !== '1',
    'Requires the isolated host and opt-in hardware acceptance');
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /webgl|shader|context lost/i.test(message.text())) {
      errors.push(`console.error: ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 500) {
      errors.push(`API ${response.status()}: ${response.url()}`);
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('sagatree-atlas-graphics-preset')) {
      localStorage.setItem('sagatree-atlas-graphics-preset', 'balanced');
    }
  });
  await ensureLoggedIn(page);
  const provision = () => page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: new URL(page.url()).origin },
    data: {},
  });
  const first = await provision();
  expect([200, 201], await first.text()).toContain(first.status());
  const saga = ProvisionSagaSchema.parse(await first.json());
  if (first.status() === 201) {
    expect(saga.created).toBe(true);
    expect(saga.counts.created).toBeGreaterThan(0);
  }
  expect(saga.journey).toEqual(STOPS.map(({ label }) => label));
  const second = await provision();
  expect(second.status(), await second.text()).toBe(200);
  const repeat = RepeatProvisionSchema.parse(await second.json());
  expect(repeat).toMatchObject({
    created: false,
    worldId: saga.worldId,
    worldPublicId: saga.worldPublicId,
    sagaId: saga.sagaId,
    sagaVersionId: saga.sagaVersionId,
    projectId: saga.projectId,
    projectPublicId: saga.projectPublicId,
  });
  expect(repeat.counts.created).toBe(0);
  expect(repeat.counts.reused).toBeGreaterThan(0);

  await page.goto(`/sagas/${saga.projectPublicId}/world/map`);
  const surface = page.locator('[data-atlas-surface-mode="3d"]');
  await expect(surface.or(page.locator('[data-atlas-surface-mode="2d"]')).first()).toBeVisible({ timeout: 60_000 });
  if (!(await surface.count())) await page.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
  await waitAtlas3dReady(page);
  const canvas = page.locator('[data-atlas-three-workstation] canvas').first();
  await expect(canvas).toBeVisible();
  const measurements = [];
  let vlonvhelPicking: { visibleStamps: string[]; reverseTerrainHits: number } | null = null;

  try {
    for (const [index, stop] of STOPS.entries()) {
      if (index > 0) await focusAtlasLayer(page, stop.label);
      const report = await page.evaluate(async () => {
        const bridge = (window as TerraAtlasWindow).__sagatreeAtlas;
        if (!bridge) throw new Error('Atlas Three.js bridge missing');
        const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
        for (let frame = 0; frame < 20; frame += 1) await nextFrame();
        const samples: number[] = [];
        let previous = await nextFrame();
        for (let frame = 0; frame < 60; frame += 1) {
          const now = await nextFrame();
          samples.push(now - previous);
          previous = now;
        }
        if (samples.length !== 60) {
          throw new Error(`Expected 60 frame samples, got ${samples.length}`);
        }
        samples.sort((left, right) => left - right);
        const p95Index = Math.min(samples.length - 1, Math.floor(samples.length * 0.95));
        const state = bridge.getState();
        return {
          ...bridge.getRendererInfo(),
          renderer: state.renderer,
          span: state.camera.span,
          calls: state.calls,
          triangles: state.triangles,
          clearRootCount: state.clearRootCount,
          frameP95Ms: Number(samples[p95Index]!.toFixed(2)),
        };
      });
      measurements.push({ stop: stop.label, ...report });
      await canvas.screenshot({ path: testInfo.outputPath(`${stop.file}.png`), animations: 'disabled' });
      expect(report.renderer, stop.label).toBe('three-js');
      expect(report.isSoftwareWebgl, stop.label).toBe(false);
      expect(report.triangles, stop.label).toBeGreaterThan(0);
      expect(report.clearRootCount, stop.label).toBe(0);
      expect(report.frameP95Ms, stop.label).toBeLessThanOrEqual(33.34);

      if (stop.file === '02-vlonvhel') {
        const visibleStamps = await page.evaluate(() => {
          const bridge = (window as TerraAtlasWindow).__sagatreeAtlas;
          if (!bridge) throw new Error('Atlas Three.js bridge missing');
          return ['v.market', 'v.hall', 'v.herberge', 'v.chapel'].filter((id) => {
            const point = bridge.projectFeatureIdToScreen(id);
            return point?.visible && bridge.pickWorldPointAtScreen(point.px, point.py)?.hitKind === 'surface';
          });
        });
        expect(visibleStamps.length, `Vlonvhel building fronts accessible: ${visibleStamps.join(', ')}`).toBeGreaterThanOrEqual(2);
        const originalView = await page.evaluate(() => (window as TerraAtlasWindow).__sagatreeAtlas?.getState().camera);
        if (!originalView) throw new Error('Vlonvhel camera missing');
        await page.evaluate((view) => {
          (window as TerraAtlasWindow).__sagatreeAtlas?.setView({ ...view, yawRad: view.yawRad + Math.PI }, false);
        }, originalView);
        await canvas.screenshot({ path: testInfo.outputPath('02-vlonvhel-opposite.png'), animations: 'disabled' });
        const fallbackHits = await canvas.evaluate((element) => {
          const bridge = (window as TerraAtlasWindow).__sagatreeAtlas;
          if (!bridge) throw new Error('Atlas Three.js bridge missing');
          return [0.8, 0.9].map((screenY) =>
            bridge.pickWorldPointAtScreen(element.clientWidth * 0.42, element.clientHeight * screenY)?.hitKind);
        });
        expect(fallbackHits, 'Vlonvhel reverse view keeps ground pickable above the ocean plane').toEqual(['terrain', 'terrain']);
        vlonvhelPicking = { visibleStamps, reverseTerrainHits: fallbackHits.length };
        await page.evaluate((view) => (window as TerraAtlasWindow).__sagatreeAtlas?.setView(view, false), originalView);
      }
    }
  } finally {
    const reportPath = testInfo.outputPath('terra-cona-measurements.json');
    await writeFile(reportPath, JSON.stringify({ measurements, vlonvhelPicking, errors }, null, 2));
    await testInfo.attach('terra-cona-measurements', { path: reportPath, contentType: 'application/json' });
  }
  expect(errors).toEqual([]);
});
