#!/usr/bin/env node
/**
 * measure-terra-cona.mjs — Reproducible Terra Cona PBR benchmark & screenshot runner (#1522).
 *
 * Boots an ephemeral SagaTree Better Auth host + Vite server, opens Terra Cona in Chromium
 * with quality = "high", and measures for each variant (A today 512 WebP, B Poly Haven 1k/2k
 * WebP & KTX2, C MapSynth 1k/2k WebP & KTX2, C+ Black Stone 1k/2k WebP & KTX2):
 *   - Cold load time until terraCona.pbrReady === true
 *   - Frame time p50 & p95 over 60 frames after 20 warmup frames for Nahzoom & mittlere Kamera
 *     (Pflaster, Fels, Waldboden via window.__sagatreeAtlas.setView)
 *   - Screenshots + side-by-side comparison sheets + JSON & Markdown report
 *
 * Usage (on Mac M4 Pro or Linux box):
 *   npm run texture-workshop:measure
 *   node scripts/texture-workshop/measure-terra-cona.mjs [--out /path/to/out] [--variants A_today_512_webp,...]
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import {
  MAPSYNTH_PINNED_COMMIT,
  TERRA_CONA_VIEWS,
  WORKSHOP_TMP_ROOT,
} from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

function argVal(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : null;
}

const outDir = path.resolve(
  argVal('--out') || path.join(WORKSHOP_TMP_ROOT, `measure-${new Date().toISOString().replace(/[:.]/g, '-')}`),
);
const variantFilter = argVal('--variants')
  ? new Set(argVal('--variants').split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const copySheetsToRepo = process.argv.includes('--sync-sheets');
const warmupFrames = Number(argVal('--warmup') || 20);
const sampleFrames = Number(argVal('--frames') || 60);

const BENCHMARK_VARIANTS = [
  { variantId: 'A_today_512_webp', label: 'A: Heute (512 WebP)', query: '' },
  { variantId: 'B_polyhaven_1k_webp', label: 'B: Poly Haven 1k WebP', query: '?pbrWorkshopDir=/workshop-assets/polyhaven_1k&pbrWorkshopFormat=webp' },
  { variantId: 'B_polyhaven_1k_ktx2', label: 'B: Poly Haven 1k KTX2', query: '?pbrWorkshopDir=/workshop-assets/polyhaven_1k&pbrWorkshopFormat=ktx2' },
  { variantId: 'B_polyhaven_2k_webp', label: 'B: Poly Haven 2k WebP', query: '?pbrWorkshopDir=/workshop-assets/polyhaven_2k&pbrWorkshopFormat=webp' },
  { variantId: 'B_polyhaven_2k_ktx2', label: 'B: Poly Haven 2k KTX2', query: '?pbrWorkshopDir=/workshop-assets/polyhaven_2k&pbrWorkshopFormat=ktx2' },
  { variantId: 'C_mapsynth_1k_webp', label: 'C: MapSynth 1k WebP', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_1k&pbrWorkshopFormat=webp' },
  { variantId: 'C_mapsynth_1k_ktx2', label: 'C: MapSynth 1k KTX2', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_1k&pbrWorkshopFormat=ktx2' },
  { variantId: 'C_mapsynth_2k_webp', label: 'C: MapSynth 2k WebP', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_2k&pbrWorkshopFormat=webp' },
  { variantId: 'C_mapsynth_2k_ktx2', label: 'C: MapSynth 2k KTX2', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_2k&pbrWorkshopFormat=ktx2' },
  { variantId: 'C_blackstone_1k_webp', label: 'C+: Schwarzer Stein 1k WebP', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_1k&pbrWorkshopFormat=webp&pbrWorkshopRockKey=rock_black_stone' },
  { variantId: 'C_blackstone_1k_ktx2', label: 'C+: Schwarzer Stein 1k KTX2', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_1k&pbrWorkshopFormat=ktx2&pbrWorkshopRockKey=rock_black_stone' },
  { variantId: 'C_blackstone_2k_webp', label: 'C+: Schwarzer Stein 2k WebP', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_2k&pbrWorkshopFormat=webp&pbrWorkshopRockKey=rock_black_stone' },
  { variantId: 'C_blackstone_2k_ktx2', label: 'C+: Schwarzer Stein 2k KTX2', query: '?pbrWorkshopDir=/workshop-assets/mapsynth_2k&pbrWorkshopFormat=ktx2&pbrWorkshopRockKey=rock_black_stone' },
];

function unusedPort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('unusedPort failed'));
        return;
      }
      const { port } = addr;
      server.close((err) => (err ? reject(err) : resolvePort(port)));
    });
    server.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function findChromeExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function findPythonWithPil() {
  for (const py of [process.env.PYTHON3 || '', 'python3', '/usr/bin/python3', '/opt/homebrew/bin/python3', '/usr/local/bin/python3'].filter(Boolean)) {
    try {
      execFileSync(py, ['-c', 'import PIL'], { stdio: 'ignore' });
      return py;
    } catch {
      // next
    }
  }
  return null;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

async function ensurePreparedAssets() {
  const summaryPath = path.join(WORKSHOP_TMP_ROOT, 'asset-summary.json');
  if (!fs.existsSync(summaryPath)) {
    console.log('[measure] Prepared assets not found — running prepare-assets.mjs first...');
    execFileSync(process.execPath, [path.join(__dirname, 'prepare-assets.mjs')], {
      cwd: repoRoot,
      stdio: 'inherit',
    });
  }
  return JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
}

async function startHostAndVite() {
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'sagatree-tw-host-'));
  const dataDir = path.join(workDir, 'data');
  const hostPort = await unusedPort();
  const vitePort = await unusedPort();
  const hostBase = `http://127.0.0.1:${hostPort}`;
  const feBase = `http://localhost:${vitePort}`;

  const { createHost } = await import(pathToFileURL(path.join(repoRoot, 'server/src/bootstrap/create-host.ts')).href);
  const { generateAuthSecret } = await import(pathToFileURL(path.join(repoRoot, 'server/src/auth/index.ts')).href);
  const authSecret = generateAuthSecret();

  const host = createHost({
    SAGATREE_DATA_DIR: dataDir,
    SAGATREE_PORT: String(hostPort),
    SAGATREE_HOST: '127.0.0.1',
    SAGATREE_ENABLE_HOST_AUTH: '1',
    SAGATREE_BETTER_AUTH_SECRET: authSecret,
    SAGATREE_AUTH_BASE_URL: hostBase,
    SAGATREE_AUTH_TRUSTED_ORIGINS: `${hostBase},${feBase},http://127.0.0.1:${vitePort}`,
    SAGATREE_ALLOW_DEMO_PASSWORDS: '1',
  });
  if ('error' in host) throw new Error(`host create failed: ${JSON.stringify(host)}`);
  await host.start();
  if (!host.isReady()) throw new Error('host not ready');

  // Seed admin user
  await fetch(`${hostBase}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: hostBase },
    body: JSON.stringify({ email: 'admin@sagatree.local', password: '1234', name: 'Local Admin' }),
  });

  const viteBin = path.join(repoRoot, 'node_modules', '.bin', 'vite');
  const viteProc = spawn(viteBin, ['--host', 'localhost', '--port', String(vitePort), '--strictPort'], {
    cwd: repoRoot,
    env: {
      ...process.env,
      VITE_SAGATREE_HOST_AUTH_URL: 'same-origin',
      SAGATREE_HOST_PROXY_TARGET: hostBase,
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitForHttp(feBase, 60_000);

  return {
    feBase,
    hostBase,
    async stop() {
      if (!viteProc.killed) viteProc.kill('SIGTERM');
      if (host?.stop) await host.stop();
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const shotsDir = path.join(outDir, 'screenshots');
  fs.mkdirSync(shotsDir, { recursive: true });

  const assetSummary = await ensurePreparedAssets();
  const stack = await startHostAndVite();

  const isLinux = process.platform === 'linux';
  const launchArgs = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
    ...(isLinux && !process.env.SAGATREE_USE_HARDWARE_GL
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : []),
  ];

  let browser;
  try {
    const execPath = findChromeExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(execPath ? { executablePath: execPath } : {}),
      args: launchArgs,
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    // Register routes on context so every fresh variant page inherits them cleanly
    const basisDir = path.join(repoRoot, 'node_modules/three/examples/jsm/libs/basis');
    const encodedDir = path.join(WORKSHOP_TMP_ROOT, 'encoded');
    await context.route('**/basis/*', async (route) => {
      const file = path.basename(new URL(route.request().url()).pathname);
      const full = path.join(basisDir, file);
      if (fs.existsSync(full)) {
        const ct = file.endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8';
        await route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(full) });
      } else {
        await route.fulfill({ status: 404, body: 'not found' });
      }
    });
    await context.route('**/workshop-assets/**', async (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^\/workshop-assets\//, '');
      const full = path.resolve(encodedDir, rel);
      if (full.startsWith(encodedDir) && fs.existsSync(full)) {
        const ct = full.endsWith('.ktx2') ? 'image/ktx2' : 'image/webp';
        await route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(full) });
      } else {
        await route.fulfill({ status: 404, body: 'not found' });
      }
    });
    const page = await context.newPage();

    // Sign in via real LoginScreen UI (matches e2e/helpers/auth.ts)
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    await page.goto(stack.feBase, { waitUntil: 'domcontentloaded' });
    const loginTab = page.getByRole('tab', { name: /^(Login|Sign in)$/i });
    await page.locator('#login-identifier').or(page.getByRole('heading', { name: 'Dashboard' })).first().waitFor({ state: 'visible', timeout: 30_000 });
    if (await loginTab.count()) {
      await loginTab.click({ force: true });
      await page.locator('#login-identifier').fill('admin');
      await page.locator('#login-password').fill('1234');
      await page.getByRole('button', { name: /^(Einloggen|Anmelden|Sign in)$/i }).click({ force: true });
    }
    await page
      .getByRole('heading', { name: 'Dashboard' })
      .or(page.getByRole('button', { name: 'Home' }))
      .or(page.getByRole('button', { name: 'Dashboard' }))
      .first()
      .waitFor({ state: 'visible', timeout: 30_000 });

    const provRes = await page.request.post(`${stack.feBase}/api/v1/projects/provision-auenwelt`, {
      headers: { Origin: stack.feBase, 'Content-Type': 'application/json' },
      data: {},
    });
    if (!provRes.ok()) throw new Error(`Provision Terra Cona failed: ${provRes.status()} ${await provRes.text()}`);

    const worldsRes = await page.request.get(`${stack.feBase}/api/v1/library/worlds`, {
      headers: { Origin: stack.feBase },
    });
    const worldsBody = await worldsRes.json();
    const publicId = (worldsBody.worlds || []).find((w) => w.title === 'Terra Cona')?.publicId;
    if (!publicId) throw new Error('Terra Cona world not found after provisioning');

    // Force quality = high on every new page in this context
    await context.addInitScript(() => {
      try {
        localStorage.setItem('sagatree-atlas-graphics-preset', 'high');
      } catch {
        // ignore
      }
    });
    // Keep initial auth page open at about:blank so browser context stays warm

    const variantsToRun = BENCHMARK_VARIANTS.filter((v) => !variantFilter || variantFilter.has(v.variantId));
    const variantResults = [];
    let rendererInfo = null;

    for (const v of variantsToRun) {
      console.log(`[measure] Running ${v.variantId} (${v.label}) (warmup=${warmupFrames}, frames=${sampleFrames})...`);
      const vPage = page;
      try {
      const qp = new URLSearchParams(v.query.replace(/^\?/, ''));
      const overrideObj = qp.get('pbrWorkshopDir')
        ? {
            dir: qp.get('pbrWorkshopDir'),
            format: qp.get('pbrWorkshopFormat') || 'webp',
            rockKey: qp.get('pbrWorkshopRockKey') || 'rock',
            transcoderPath: '/basis/',
          }
        : null;
      await vPage.goto(stack.feBase, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await vPage.evaluate((ov) => {
        if (ov) sessionStorage.setItem('sagatree:pbr-workshop', JSON.stringify(ov));
        else sessionStorage.removeItem('sagatree:pbr-workshop');
      }, overrideObj);
      const navStart = Date.now();
      await vPage.goto(`${stack.feBase}/library/worlds/${publicId}/map`, { waitUntil: 'domcontentloaded', timeout: 60_000 });

      // Ensure 3D surface is active
      await vPage.locator('[data-world-atlas-workbench]').first().waitFor({ state: 'visible', timeout: 90_000 });
      const mode3d = vPage.locator('[data-atlas-surface-mode="3d"]').first();
      const mode2d = vPage.locator('[data-atlas-surface-mode="2d"]').first();
      await mode3d.or(mode2d).waitFor({ state: 'visible', timeout: 120_000 });
      if ((await mode3d.count()) === 0) {
        await vPage.getByRole('button', { name: 'Zur 3D-Ansicht wechseln' }).click();
        await mode3d.waitFor({ state: 'visible', timeout: 120_000 });
      }

      // Wait for webgl bridge + pbrReady === true
      await vPage.waitForFunction(
        () => {
          const b = window.__sagatreeAtlas;
          if (!b) return false;
          const st = b.getState();
          return st?.mode === 'webgl' && st?.terraCona?.pbrReady === true;
        },
        undefined,
        { timeout: 120_000 },
      );
      const pbrReadyWallMs = Date.now() - navStart;
      console.log(`[measure]   pbrReady wall=${pbrReadyWallMs}ms`);
      const stateAfterReady = await vPage.evaluate(() => {
        const b = window.__sagatreeAtlas;
        return {
          pbrReadyAtMs: b.getState()?.terraCona?.pbrReadyAtMs ?? null,
          rendererInfo: b.getRendererInfo?.() ?? null,
          stats: b.getStats?.() ?? null,
        };
      });
      if (!rendererInfo) rendererInfo = stateAfterReady.rendererInfo;

      // Wait until Terra Cona city blueprints are mounted so cobble streets/plazas are visible.
      await vPage.waitForFunction(() => {
        const st = window.__sagatreeAtlas?.getState?.();
        return (st?.terraCona?.cityBlueprint?.loadedLots ?? 0) > 0 || (st?.terraCona?.loadedAssets ?? 0) > 0;
      }, undefined, { timeout: 90_000 }).catch(() => {});
      await vPage.waitForTimeout(2500);

      // Switch to satellite style so PBR ground textures are 100% visible
      await vPage.evaluate(() => {
        window.__sagatreeAtlas?.setTerraConaMapStyle?.('satellite');
      });

      // Pre-warm the Walhaven city blueprint at medium span so the first close-up is not captured before streets mount.
      await vPage.evaluate(() => {
        const b = window.__sagatreeAtlas;
        b?.setTerraConaMapStyle?.('satellite');
        b?.focusTerraConaBlueprintPlace?.('05-walhaven', 16);
      });
      await vPage.waitForTimeout(4000);

      const viewMetrics = {};
      const viewsForVariant = v.variantId.startsWith('C_blackstone_')
        ? TERRA_CONA_VIEWS.filter((vw) => vw.material === 'rock')
        : TERRA_CONA_VIEWS;

      for (const vw of viewsForVariant) {
        console.log(`[measure]   -> setView ${vw.id}`);
        await vPage.evaluate((viewSpec) => {
          const b = window.__sagatreeAtlas;
          if (!b) return;
          b.setTerraConaMapStyle('satellite');
          if (viewSpec.blueprintSlug) {
            b.focusTerraConaBlueprintPlace(viewSpec.blueprintSlug, viewSpec.view.span);
            b.setView({ pitchRad: viewSpec.view.pitchRad, yawRad: viewSpec.view.yawRad }, false);
          } else {
            b.setView(viewSpec.view, false);
          }
        }, vw);
        const cam = await vPage.evaluate(() => window.__sagatreeAtlas?.getState?.()?.camera ?? null);
        console.log(`[measure]   camera ${vw.id}: ${JSON.stringify(cam)}`);

        // Measure warmup + timed frames via requestAnimationFrame
        const frameStats = await vPage.evaluate(async ({ warmup, sample }) => {
          const deltas = [];
          await new Promise((resolve) => {
            let count = 0;
            let prev = performance.now();
            function tick(now) {
              const dt = now - prev;
              prev = now;
              count += 1;
              if (count > warmup) deltas.push(dt);
              if (count >= warmup + sample) {
                resolve();
                return;
              }
              requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          });
          deltas.sort((a, b) => a - b);
          return deltas;
        }, { warmup: warmupFrames, sample: sampleFrames });

        const p50Ms = percentile(frameStats, 50);
        const p95Ms = percentile(frameStats, 95);
        const fpsP50 = p50Ms > 0 ? Number((1000 / p50Ms).toFixed(1)) : 0;

        const shotPath = path.join(shotsDir, `${v.variantId}__${vw.id}.png`);
        await vPage.screenshot({ path: shotPath, animations: 'allow', timeout: 60_000 });

        console.log(`[measure]   view ${vw.id}: p50=${p50Ms}ms p95=${p95Ms}ms fps=${fpsP50}`);
        viewMetrics[vw.id] = {
          labelDe: vw.labelDe,
          p50Ms,
          p95Ms,
          fpsP50,
          screenshot: shotPath,
        };
      }

      const allP50 = Object.values(viewMetrics).map((m) => m.p50Ms).sort((a, b) => a - b);
      const allP95 = Object.values(viewMetrics).map((m) => m.p95Ms).sort((a, b) => a - b);

      variantResults.push({
        variantId: v.variantId,
        label: v.label,
        pbrReadyWallMs,
        pbrReadyPerfMs: stateAfterReady.pbrReadyAtMs ? Math.round(stateAfterReady.pbrReadyAtMs) : null,
        medianP50Ms: percentile(allP50, 50),
        medianP95Ms: percentile(allP95, 50),
        views: viewMetrics,
      });
      } catch (err) {
        console.error(`[measure] Variant ${v.variantId} failed:`, err instanceof Error ? err.message : String(err));
        variantResults.push({
          variantId: v.variantId,
          label: v.label,
          error: err instanceof Error ? err.message : String(err),
          pbrReadyWallMs: null,
          pbrReadyPerfMs: null,
          medianP50Ms: null,
          medianP95Ms: null,
          views: {},
        });
      }
    }

    const report = {
      generatedAt: new Date().toISOString(),
      platform: `${process.platform}/${process.arch}`,
      mapsynthCommit: MAPSYNTH_PINNED_COMMIT,
      rendererInfo,
      isReferenceBoxRun: Boolean(rendererInfo?.isSoftwareWebgl),
      assetSummary,
      variants: variantResults,
    };

    const jsonPath = path.join(outDir, 'benchmark-results.json');
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

    // Stitch side-by-side comparison sheets
    const pyBin = findPythonWithPil();
    if (pyBin) {
      const sheetOut = path.join(outDir, 'sheets');
      execFileSync(pyBin, [
        path.join(__dirname, 'stitch_comparisons.py'),
        '--results-json',
        jsonPath,
        '--out-dir',
        sheetOut,
      ], { stdio: 'inherit' });
      if (copySheetsToRepo) {
        const repoSheets = path.join(repoRoot, 'docs/spikes/1522-mapsynth-assets');
        fs.mkdirSync(repoSheets, { recursive: true });
        for (const f of fs.readdirSync(sheetOut)) {
          if (f.endsWith('.webp')) fs.copyFileSync(path.join(sheetOut, f), path.join(repoSheets, f));
        }
      }
    }

    // Write compact Markdown summary
    const mdLines = [
      '# Terra Cona Textur-Werkstatt Messbericht (#1522)',
      '',
      `- **Zeitpunkt:** ${report.generatedAt}`,
      `- **Plattform:** ${report.platform}`,
      `- **WebGL-Renderer:** ${rendererInfo?.webglRenderer || 'unknown'} (${rendererInfo?.isSoftwareWebgl ? 'Software-WebGL — NUR RICHTWERTE' : 'Hardware-WebGL'})`,
      `- **MapSynth-Commit:** \`${MAPSYNTH_PINNED_COMMIT}\``,
      `- **Messparameter:** Qualität \`high\`, ${warmupFrames} Warmup-Frames + ${sampleFrames} Mess-Frames pro Kameraposition`,
      '',
      '| Variante | Ladezeit bis `pbrReady` (perf ms) | Frame p50 (ms) | Frame p95 (ms) |',
      '| :--- | ---: | ---: | ---: |',
    ];
    for (const vr of variantResults) {
      mdLines.push(`| ${vr.label} | ${vr.pbrReadyPerfMs ?? vr.pbrReadyWallMs} | ${vr.medianP50Ms} | ${vr.medianP95Ms} |`);
    }
    const mdPath = path.join(outDir, 'benchmark-summary.md');
    fs.writeFileSync(mdPath, mdLines.join('\n') + '\n');
    console.log(`[done] JSON: ${jsonPath}`);
    console.log(`[done] Markdown: ${mdPath}`);
  } finally {
    if (browser) await browser.close();
    await stack.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
