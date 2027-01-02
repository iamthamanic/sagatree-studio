#!/usr/bin/env node
/**
 * mapsynth-spike.mjs — Reproducible CLI benchmark for Issue #1522 ("MapSynth als flexible Textur-Werkstatt").
 *
 * Performs, with zero changes to SagaTree runtime sources:
 * 1) Builds/bakes 3 reference materials (`cobblestone_square`, `dark_rock`, `leaves_forest_ground`)
 *    plus 2 custom parameter variants (`dark_rock_wet`, `forest_floor_wet_worn`) via MapSynth CLI
 *    at 512, 1024, and 2048 px, measuring wall-clock generation time.
 * 2) Runs `mapsynth oracle` (2x2 wrap tile + built-in seam metrics) and `mapsynth cards` contact sheets.
 * 3) Converts MapSynth PNG outputs and Poly Haven CC0 JPG/PNG reference scans to WebP (`cwebp -q 82/88/82/85`)
 *    matching `public/assets/atlas/pbr/PROVENANCE.md` and collects exact byte sizes.
 * 4) Serves an ephemeral Vite harness importing the real `three@0.186.1` + `src/infrastructure/solavis-engine/index.ts`
 *    into headless Chromium (`@playwright/test`), measures exact wrap-seam RMSE/MAE, renders Terra Cona
 *    close-up ground patches with grazing sunlight + Solavis Neutral Studio IBL, measures real
 *    `SolavisFrameTelemetry` FPS / frame-time / texture upload time / analytical VRAM footprint, and
 *    exports labeled side-by-side comparison PNGs + `.qa/evidence/mapsynth-spike/metrics.json`.
 *
 * Usage:
 *   node scripts/mapsynth-spike.mjs \
 *     --mapsynth-bin /path/to/mapsynth \
 *     --polyhaven-dir /path/to/polyhaven-refs \
 *     --out .qa/evidence/mapsynth-spike \
 *     --scratch /tmp/mapsynth-spike-work
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function parseArgs(argv) {
  const args = Object.create(null);
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    if (key.startsWith('--')) {
      const name = key.slice(2);
      if (name === '__proto__' || name === 'constructor' || name === 'prototype') continue;
      const val = argv[i + 1];
      if (val && !val.startsWith('--')) {
        args[name] = val;
        i += 1;
      } else {
        args[name] = 'true';
      }
    }
  }
  return args;
}

const args = parseArgs(process.argv);
const mapsynthBin = path.resolve(args['mapsynth-bin'] || '');
const polyhavenDir = path.resolve(args['polyhaven-dir'] || '');
const outDir = path.resolve(args.out || path.join(REPO_ROOT, '.qa/evidence/mapsynth-spike'));
const ownTmpDir = !args.scratch;
const scratchDir = path.resolve(
  args.scratch || fs.mkdtempSync(path.join(os.tmpdir(), 'sagatree-mapsynth-')),
);

if (!args['mapsynth-bin'] || !fs.existsSync(mapsynthBin) || !fs.statSync(mapsynthBin).isFile()) {
  console.error('Missing or invalid --mapsynth-bin (must be an existing file)');
  process.exit(1);
}
if (!args['polyhaven-dir'] || !fs.existsSync(polyhavenDir) || !fs.statSync(polyhavenDir).isDirectory()) {
  console.error('Missing or invalid --polyhaven-dir (must be an existing directory)');
  process.exit(1);
}

const compDir = path.join(outDir, 'comparisons');
const workMaps = path.join(scratchDir, 'baked');
const workWebp = path.join(scratchDir, 'webp');
const workOracle = path.join(scratchDir, 'oracle');
const workCards = path.join(scratchDir, 'cards');
const harnessDir = path.join(scratchDir, 'harness');
for (const d of [compDir, workMaps, workWebp, workOracle, workCards, harnessDir]) {
  fs.mkdirSync(d, { recursive: true });
}

const MATERIALS = [
  { key: 'cobble', label: 'Kopfsteinpflaster', todayPrefix: 'cobble', polyhavenId: 'cobblestone_floor_04', mapsynthPreset: 'cobblestone_square', dispScale: 0.045 },
  { key: 'rock', label: 'Dunkler Fels / Schwarzer Stein', todayPrefix: 'rock', polyhavenId: 'rock_face', mapsynthPreset: 'dark_rock', dispScale: 0.075 },
  { key: 'forest', label: 'Waldboden', todayPrefix: 'forest', polyhavenId: 'forest_leaves_02', mapsynthPreset: 'leaves_forest_ground', dispScale: 0.055 },
];

const VARIANTS = [
  { key: 'dark_rock_wet', baseKey: 'rock', label: 'Schwarzer nasser Stein (Parameter-Variante)', presetFile: path.join(outDir, 'presets/dark_rock_wet.preset'), dispScale: 0.075 },
  { key: 'forest_floor_wet_worn', baseKey: 'forest', label: 'Waldboden nass & abgenutzt (Parameter-Variante)', presetFile: path.join(outDir, 'presets/forest_floor_wet_worn.preset'), dispScale: 0.055 },
];

const SIZES = [512, 1024, 2048];
const WEBP_Q = { diff: 82, nor: 88, rough: 82, disp: 85 };

const EXEC_OPTS = { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 };

function sizeSuffix(sz) {
  return sz >= 1024 ? `${Math.floor(sz / 1024)}k` : `${sz}`;
}

function fileSize(p) {
  return fs.existsSync(p) ? fs.statSync(p).size : 0;
}

function convertWebp(srcPath, destPath, quality) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  execFileSync('cwebp', ['-quiet', '-q', String(quality), srcPath, '-o', destPath], EXEC_OPTS);
  return fileSize(destPath);
}

function runMapSynthPreset(presetArg, size, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const t0 = performance.now();
  const res = execFileSync(
    mapsynthBin,
    ['preset', presetArg, '--size', String(size), '--out', destDir],
    { ...EXEC_OPTS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const wallMs = Math.round(performance.now() - t0);
  return { wallMs, stdout: res.trim() };
}

function parseOracleTable(stdout) {
  const rows = {};
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('| synth ') && !line.startsWith('| scan ')) continue;
    const cols = line.split('|').map((s) => s.trim()).filter(Boolean);
    if (cols.length >= 7) {
      rows[cols[0]] = {
        heightNormal: Number(cols[1]),
        cavityIsHeight: Number(cols[2]),
        bakedLight: Number(cols[3]),
        seamAlbedoXY: cols[4],
        seamHeightXY: cols[5],
        heightLevels: Number(cols[6]),
      };
    }
  }
  return rows;
}

function findPolyhavenFile(assetId, channel, resTag) {
  const dir = path.join(polyhavenDir, assetId);
  for (const ext of ['jpg', 'png']) {
    const p = path.join(dir, `${assetId}_${channel}_${resTag}.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

console.log('1) Baking MapSynth presets & converting WebP maps...');
const bakeMetrics = {};
const sizeMetrics = { today: {}, polyhaven: {}, mapsynth: {}, variants: {} };
const oracleMetrics = {};

for (const m of MATERIALS) {
  const todayBase = path.join(REPO_ROOT, 'public/assets/atlas/pbr');
  sizeMetrics.today[m.key] = {
    diff: fileSize(path.join(todayBase, `${m.todayPrefix}_diff.webp`)),
    nor: fileSize(path.join(todayBase, `${m.todayPrefix}_nor.webp`)),
    rough: fileSize(path.join(todayBase, `${m.todayPrefix}_rough.webp`)),
    disp: 0,
  };
  sizeMetrics.today[m.key].total =
    sizeMetrics.today[m.key].diff + sizeMetrics.today[m.key].nor + sizeMetrics.today[m.key].rough;

  sizeMetrics.polyhaven[m.key] = {};
  for (const resTag of ['1k', '2k']) {
    const raw = {};
    const webp = {};
    for (const [phCh, outCh] of [['diff', 'diff'], ['nor_gl', 'nor'], ['rough', 'rough'], ['disp', 'disp']]) {
      const src = findPolyhavenFile(m.polyhavenId, phCh, resTag);
      if (!src) throw new Error(`Missing Poly Haven file ${m.polyhavenId}_${phCh}_${resTag}`);
      raw[outCh] = fileSize(src);
      const dest = path.join(workWebp, 'polyhaven', m.key, resTag, `${m.key}_${outCh}.webp`);
      webp[outCh] = convertWebp(src, dest, WEBP_Q[outCh]);
    }
    raw.total = raw.diff + raw.nor + raw.rough + raw.disp;
    webp.total = webp.diff + webp.nor + webp.rough + webp.disp;
    sizeMetrics.polyhaven[m.key][resTag] = { raw, webp };
  }

  bakeMetrics[m.key] = {};
  sizeMetrics.mapsynth[m.key] = {};
  for (const sz of SIZES) {
    const suf = sizeSuffix(sz);
    const destDir = path.join(workMaps, m.key, String(sz));
    const { wallMs } = runMapSynthPreset(m.mapsynthPreset, sz, destDir);
    bakeMetrics[m.key][suf] = { size: sz, wallMs };
    const webp = {};
    const pngRaw = {};
    for (const [msCh, outCh] of [['diff', 'diff'], ['nor_gl', 'nor'], ['rough', 'rough'], ['disp', 'disp']]) {
      const srcPng = path.join(destDir, `${m.mapsynthPreset}_${msCh}_${suf}.png`);
      if (!fs.existsSync(srcPng)) throw new Error(`Expected MapSynth PNG missing: ${srcPng}`);
      pngRaw[outCh] = fileSize(srcPng);
      const dest = path.join(workWebp, 'mapsynth', m.key, suf, `${m.key}_${outCh}.webp`);
      webp[outCh] = convertWebp(srcPng, dest, WEBP_Q[outCh]);
    }
    pngRaw.total = pngRaw.diff + pngRaw.nor + pngRaw.rough + pngRaw.disp;
    webp.total = webp.diff + webp.nor + webp.rough + webp.disp;
    sizeMetrics.mapsynth[m.key][suf] = { pngRaw, webp };
  }

  const oracleOut = execFileSync(
    mapsynthBin,
    ['oracle', m.mapsynthPreset, '--size', '1024', '--out', path.join(workOracle, m.key)],
    { ...EXEC_OPTS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  oracleMetrics[m.key] = parseOracleTable(oracleOut);
  if (!oracleMetrics[m.key].synth) throw new Error(`Missing oracle synth row for ${m.mapsynthPreset}`);

  execFileSync(
    mapsynthBin,
    ['cards', m.mapsynthPreset, '--size', '512', '--out', path.join(workCards, m.key)],
    { ...EXEC_OPTS, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  console.log(`  ✓ ${m.key}: baked 512/1k/2k (${bakeMetrics[m.key]['1k'].wallMs} ms @1k), oracle + cards done`);
}

for (const v of VARIANTS) {
  bakeMetrics[v.key] = {};
  sizeMetrics.variants[v.key] = {};
  for (const sz of [512, 1024]) {
    const suf = sizeSuffix(sz);
    const destDir = path.join(workMaps, v.key, String(sz));
    const { wallMs } = runMapSynthPreset(v.presetFile, sz, destDir);
    bakeMetrics[v.key][suf] = { size: sz, wallMs };
    const webp = {};
    for (const [msCh, outCh] of [['diff', 'diff'], ['nor_gl', 'nor'], ['rough', 'rough'], ['disp', 'disp']]) {
      const srcPng = path.join(destDir, `${v.key}_${msCh}_${suf}.png`);
      if (!fs.existsSync(srcPng)) throw new Error(`Expected MapSynth variant PNG missing: ${srcPng}`);
      const dest = path.join(workWebp, 'variants', v.key, suf, `${v.key}_${outCh}.webp`);
      webp[outCh] = convertWebp(srcPng, dest, WEBP_Q[outCh]);
    }
    webp.total = webp.diff + webp.nor + webp.rough + webp.disp;
    sizeMetrics.variants[v.key][suf] = { webp };
  }
  console.log(`  ✓ variant ${v.key}: baked 512/1k (${bakeMetrics[v.key]['1k'].wallMs} ms @1k)`);
}

// Copy raw oracle wrap2x2 and cards PNGs into harness assets for clean compositing
const benchIndexHtml = `<!doctype html>
<html><head><meta charset="utf-8"><title>MapSynth Spike</title>
<style>body{margin:0;background:#0a0e17;color:#f4f1ea;font-family:sans-serif;}</style>
</head><body><script type="module" src="/bench.ts"></script></body></html>`;

const benchTs = `
import * as THREE from 'three';
import {
  SolavisEngine,
  SolavisFrameTelemetry,
  createSolavisNeutralStudioIbl,
} from ${JSON.stringify(path.join(REPO_ROOT, 'src/infrastructure/solavis-engine/index.ts'))};

declare global {
  interface Window {
    __spikeRun?: (cfg: unknown) => Promise<unknown>;
  }
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load ' + url));
    img.src = url;
  });
}

function computeSeamStats(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const { width: w, height: h } = c;
  const data = ctx.getImageData(0, 0, w, h).data;
  let sqX = 0, absX = 0, sqY = 0, absY = 0;
  for (let y = 0; y < h; y += 1) {
    const a = (y * w) * 4;
    const b = (y * w + (w - 1)) * 4;
    for (let ch = 0; ch < 3; ch += 1) {
      const d = data[a + ch] - data[b + ch];
      sqX += d * d; absX += Math.abs(d);
    }
  }
  for (let x = 0; x < w; x += 1) {
    const a = x * 4;
    const b = ((h - 1) * w + x) * 4;
    for (let ch = 0; ch < 3; ch += 1) {
      const d = data[a + ch] - data[b + ch];
      sqY += d * d; absY += Math.abs(d);
    }
  }
  const nX = h * 3;
  const nY = w * 3;
  return {
    width: w,
    height: h,
    rmseX: Number(Math.sqrt(sqX / nX).toFixed(2)),
    rmseY: Number(Math.sqrt(sqY / nY).toFixed(2)),
    maeX: Number((absX / nX).toFixed(2)),
    maeY: Number((absY / nY).toFixed(2)),
  };
}

function mkTex(img: HTMLImageElement, srgb: boolean, repeat: number, aniso: number): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function calcVramBytes(maps: Array<{ width: number; height: number }>): number {
  let total = 0;
  for (const m of maps) total += Math.round(m.width * m.height * 4 * (4 / 3));
  return total;
}

async function renderPatchAndMeasure(
  engine: SolavisEngine,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  urls: { diff: string; nor: string; rough: string; disp?: string },
  opts: { repeat: number; dispScale: number; patchW: number; patchH: number; benchFrames: number; measureSeam: boolean }
) {
  const t0 = performance.now();
  const [diffImg, norImg, roughImg, dispImg] = await Promise.all([
    loadImage(urls.diff),
    loadImage(urls.nor),
    loadImage(urls.rough),
    urls.disp ? loadImage(urls.disp) : Promise.resolve(null),
  ]);
  const decodeMs = performance.now() - t0;

  const seams = opts.measureSeam ? {
    diff: computeSeamStats(diffImg),
    nor: computeSeamStats(norImg),
    rough: computeSeamStats(roughImg),
    disp: dispImg ? computeSeamStats(dispImg) : null,
  } : null;

  const maxAniso = Math.min(8, engine.renderer.capabilities.getMaxAnisotropy());
  const diffTex = mkTex(diffImg, true, opts.repeat, maxAniso);
  const norTex = mkTex(norImg, false, opts.repeat, maxAniso);
  const roughTex = mkTex(roughImg, false, opts.repeat, maxAniso);
  const dispTex = dispImg ? mkTex(dispImg, false, opts.repeat, maxAniso) : null;

  const geo = new THREE.PlaneGeometry(opts.patchW, opts.patchH, dispTex ? 160 : 64, dispTex ? 160 : 64);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    map: diffTex,
    normalMap: norTex,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: roughTex,
    roughness: 1.0,
    metalness: 0.0,
    displacementMap: dispTex ?? undefined,
    displacementScale: dispTex ? opts.dispScale : 0,
    displacementBias: dispTex ? -opts.dispScale * 0.5 : 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);

  const u0 = performance.now();
  engine.renderer.initTexture(diffTex);
  engine.renderer.initTexture(norTex);
  engine.renderer.initTexture(roughTex);
  if (dispTex) engine.renderer.initTexture(dispTex);
  engine.renderer.render(scene, camera);
  const glCtx = engine.renderer.getContext();
  const pxBuf = new Uint8Array(4);
  glCtx.readPixels(0, 0, 1, 1, glCtx.RGBA, glCtx.UNSIGNED_BYTE, pxBuf);
  const uploadMs = performance.now() - u0;

  const dataUrl = engine.canvas.toDataURL('image/png');

  const tel = new SolavisFrameTelemetry(Math.max(10, opts.benchFrames));
  const frameTimes: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    engine.renderer.render(scene, camera);
    glCtx.readPixels(0, 0, 1, 1, glCtx.RGBA, glCtx.UNSIGNED_BYTE, pxBuf);
  }
  for (let i = 0; i < opts.benchFrames; i += 1) {
    camera.position.x = Math.sin(i * 0.25) * 0.14;
    camera.lookAt(0, 0.0, 0);
    const ft0 = performance.now();
    engine.renderer.render(scene, camera);
    glCtx.readPixels(0, 0, 1, 1, glCtx.RGBA, glCtx.UNSIGNED_BYTE, pxBuf);
    const dt = performance.now() - ft0;
    frameTimes.push(dt);
    tel.recordFrame({ frameTimeMs: dt, rendererInfo: engine.renderer.info, activeSamples: 0 });
  }
  const avgFrameMs = frameTimes.reduce((s, v) => s + v, 0) / Math.max(1, frameTimes.length);
  const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
  camera.position.x = 0;
  camera.lookAt(0, 0.0, 0);
  const sorted = [...frameTimes].sort((a, b) => a - b);
  const snap = tel.snapshot();
  const vramImgs = [diffImg, norImg, roughImg, ...(dispImg ? [dispImg] : [])].map((i) => ({ width: i.naturalWidth, height: i.naturalHeight }));

  scene.remove(mesh);
  geo.dispose();
  mat.dispose();
  diffTex.dispose();
  norTex.dispose();
  roughTex.dispose();
  dispTex?.dispose();

  return {
    dataUrl,
    seams,
    decodeMs: Number(decodeMs.toFixed(2)),
    uploadMs: Number(uploadMs.toFixed(2)),
    avgFrameMs: Number(avgFrameMs.toFixed(2)),
    medianFrameMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    p95FrameMs: Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2)),
    fps: Number(avgFps.toFixed(1)),
    triangles: snap.triangles,
    drawCalls: snap.drawCalls,
    vramMiB: Number((calcVramBytes(vramImgs) / (1024 * 1024)).toFixed(2)),
    res: \`\${diffImg.naturalWidth}x\${diffImg.naturalHeight}\`,
    mapCount: vramImgs.length,
  };
}

function makeCompositeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#06090F';
  ctx.fillRect(0, 0, w, h);
  return [c, ctx];
}

function drawPanel(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, title: string, subtitle: string) {
  ctx.drawImage(img, x, y, w, h);
  ctx.fillStyle = 'rgba(6, 9, 15, 0.84)';
  ctx.fillRect(x, y, w, 46);
  ctx.fillStyle = '#097D92';
  ctx.fillRect(x, y + 44, w, 2);
  ctx.fillStyle = '#F4F1EA';
  ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(title, x + 12, y + 21);
  ctx.fillStyle = '#C9D3E0';
  ctx.font = '13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(subtitle, x + 12, y + 38);
}

window.__spikeRun = async (rawCfg: unknown) => {
  const cfg = rawCfg as {
    materials: Array<{ key: string; label: string; tileMeters: number; dispScale: number; sizes: Record<string, Record<string, number>> }>;
    variants: Array<{ key: string; baseKey: string; label: string; tileMeters: number; dispScale: number; sizeTotal: number }>;
  };
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  document.body.appendChild(canvas);

  const engine = new SolavisEngine({
    canvas,
    qualityTier: 'high',
    antialias: true,
    preserveDrawingBuffer: true,
    maxPixelRatio: 1,
    toneMappingExposure: 1.05,
  });
  engine.renderer.setSize(1024, 768, false);
  const gl = engine.renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const webglRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0E1621');
  const ibl = createSolavisNeutralStudioIbl(engine.renderer, scene, 0.55);

  // Terra Cona grazing low sun + cool sky fill
  const sun = new THREE.DirectionalLight('#FFE4C2', 2.8);
  sun.position.set(4.5, 2.2, 2.8);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight('#8EB5D9', '#3B2F25', 0.45);
  scene.add(hemi);

  const camera = new THREE.PerspectiveCamera(38, 512 / 384, 0.05, 50);
  camera.position.set(0, 1.55, 2.15);
  camera.lookAt(0, 0, 0);

  const results: Record<string, unknown> = {};
  const composites: Record<string, string> = {};

  for (const m of cfg.materials) {
    const today = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/today/\${m.key}_diff.webp\`,
      nor: \`/today/\${m.key}_nor.webp\`,
      rough: \`/today/\${m.key}_rough.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 16, measureSeam: true });

    const ph1k = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/polyhaven/\${m.key}/1k/\${m.key}_diff.webp\`,
      nor: \`/webp/polyhaven/\${m.key}/1k/\${m.key}_nor.webp\`,
      rough: \`/webp/polyhaven/\${m.key}/1k/\${m.key}_rough.webp\`,
      disp: \`/webp/polyhaven/\${m.key}/1k/\${m.key}_disp.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 16, measureSeam: true });

    const ph2k = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/polyhaven/\${m.key}/2k/\${m.key}_diff.webp\`,
      nor: \`/webp/polyhaven/\${m.key}/2k/\${m.key}_nor.webp\`,
      rough: \`/webp/polyhaven/\${m.key}/2k/\${m.key}_rough.webp\`,
      disp: \`/webp/polyhaven/\${m.key}/2k/\${m.key}_disp.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 12, measureSeam: false });

    const ms512 = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/mapsynth/\${m.key}/512/\${m.key}_diff.webp\`,
      nor: \`/webp/mapsynth/\${m.key}/512/\${m.key}_nor.webp\`,
      rough: \`/webp/mapsynth/\${m.key}/512/\${m.key}_rough.webp\`,
      disp: \`/webp/mapsynth/\${m.key}/512/\${m.key}_disp.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 12, measureSeam: false });

    const ms1k = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/mapsynth/\${m.key}/1k/\${m.key}_diff.webp\`,
      nor: \`/webp/mapsynth/\${m.key}/1k/\${m.key}_nor.webp\`,
      rough: \`/webp/mapsynth/\${m.key}/1k/\${m.key}_rough.webp\`,
      disp: \`/webp/mapsynth/\${m.key}/1k/\${m.key}_disp.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 16, measureSeam: true });

    const ms2k = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/mapsynth/\${m.key}/2k/\${m.key}_diff.webp\`,
      nor: \`/webp/mapsynth/\${m.key}/2k/\${m.key}_nor.webp\`,
      rough: \`/webp/mapsynth/\${m.key}/2k/\${m.key}_rough.webp\`,
      disp: \`/webp/mapsynth/\${m.key}/2k/\${m.key}_disp.webp\`,
    }, { repeat: 3, dispScale: m.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 12, measureSeam: false });

    const strip = (r: typeof today) => { const { dataUrl: _d, ...rest } = r; return rest; };
    results[m.key] = { today: strip(today), polyhaven1k: strip(ph1k), polyhaven2k: strip(ph2k), mapsynth512: strip(ms512), mapsynth1k: strip(ms1k), mapsynth2k: strip(ms2k) };

    const [c, ctx] = makeCompositeCanvas(1560, 446);
    ctx.fillStyle = '#F4F1EA';
    ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(\`Terra Cona Nahzoom (3x3 Tiling) — \${m.label}\`, 14, 30);
    ctx.fillStyle = '#8CA0BA';
    ctx.font = '13px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(\`Solavis Three.js 0.186.1 | 1024x768 | WebGL: \${webglRenderer}\`, 14, 50);
    const [i1, i2, i3] = await Promise.all([loadImage(today.dataUrl), loadImage(ph1k.dataUrl), loadImage(ms1k.dataUrl)]);
    drawPanel(ctx, i1, 10, 60, 504, 378, '1) Heute: Atlas 512px (3 Maps)', \`\${(m.sizes.today / 1024).toFixed(0)} KiB | \${today.vramMiB} MiB VRAM | \${today.fps.toFixed(1)} FPS\`);
    drawPanel(ctx, i2, 528, 60, 504, 378, '2) Poly Haven 1024px (4 Maps)', \`\${(m.sizes.ph1k / 1024).toFixed(0)} KiB | \${ph1k.vramMiB} MiB VRAM | \${ph1k.fps.toFixed(1)} FPS\`);
    drawPanel(ctx, i3, 1046, 60, 504, 378, '3) MapSynth 1024px (4 Maps)', \`\${(m.sizes.ms1k / 1024).toFixed(0)} KiB | \${ms1k.vramMiB} MiB VRAM | \${ms1k.fps.toFixed(1)} FPS\`);
    composites[\`\${m.key}-comparison.png\`] = c.toDataURL('image/png');
  }

  // Parameter variants sheet
  const [vc, vctx] = makeCompositeCanvas(1054, 446);
  vctx.fillStyle = '#F4F1EA';
  vctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
  vctx.fillText('MapSynth Parameter-Varianten (custom .preset, 1024px WebP)', 14, 30);
  vctx.fillStyle = '#8CA0BA';
  vctx.font = '13px ui-monospace, SFMono-Regular, monospace';
  vctx.fillText('Ohne Code-Änderungen an MapSynth — nur Text-Preset + Seed + Roughness-/Albedo-Kurven', 14, 50);
  const variantResults: Record<string, unknown> = {};
  for (let idx = 0; idx < cfg.variants.length; idx += 1) {
    const v = cfg.variants[idx];
    const r = await renderPatchAndMeasure(engine, scene, camera, {
      diff: \`/webp/variants/\${v.key}/1k/\${v.key}_diff.webp\`,
      nor: \`/webp/variants/\${v.key}/1k/\${v.key}_nor.webp\`,
      rough: \`/webp/variants/\${v.key}/1k/\${v.key}_rough.webp\`,
      disp: \`/webp/variants/\${v.key}/1k/\${v.key}_disp.webp\`,
    }, { repeat: 3, dispScale: v.dispScale, patchW: 4.5, patchH: 4.5, benchFrames: 12, measureSeam: true });
    const img = await loadImage(r.dataUrl);
    drawPanel(vctx, img, 10 + idx * 524, 60, 510, 378, v.label, \`\${(v.sizeTotal / 1024).toFixed(0)} KiB WebP | \${r.vramMiB} MiB VRAM | Seam \${r.seams?.diff.rmseX}/\${r.seams?.diff.rmseY}\`);
    const { dataUrl: _d, ...rest } = r;
    variantResults[v.key] = rest;
  }
  composites['parameter-variants.png'] = vc.toDataURL('image/png');

  // Oracle 2x2 wrap sheet
  const [sc, sctx] = makeCompositeCanvas(1560, 560);
  sctx.fillStyle = '#F4F1EA';
  sctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
  sctx.fillText('MapSynth Oracle 2x2 Wrap-Tile (Streiflicht 20°) — Nahtlosigkeits-Prüfung', 14, 30);
  const wImgs = await Promise.all([
    loadImage('/oracle/cobble/wrap2x2_cobblestone_square.png'),
    loadImage('/oracle/rock/wrap2x2_dark_rock.png'),
    loadImage('/oracle/forest/wrap2x2_leaves_forest_ground.png'),
  ]);
  drawPanel(sctx, wImgs[0], 10, 50, 500, 500, 'cobblestone_square (2x2)', 'Masonry Engine — Kachel-Nahtlosigkeit');
  drawPanel(sctx, wImgs[1], 530, 50, 500, 500, 'dark_rock (2x2)', 'Rock Engine — Kachel-Nahtlosigkeit');
  drawPanel(sctx, wImgs[2], 1050, 50, 500, 500, 'leaves_forest_ground (2x2)', 'Ground Engine — Kachel-Nahtlosigkeit');
  composites['seams-wrap2x2.png'] = sc.toDataURL('image/png');

  // Response cards sheet (dry/damp/puddles/worn/mossy/old, wet)
  const [cc, cctx] = makeCompositeCanvas(1560, 410);
  cctx.fillStyle = '#F4F1EA';
  cctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
  cctx.fillText('MapSynth Response Cards (dry / damp / puddles / worn / mossy / old+wet)', 14, 30);
  const cImgs = await Promise.all([
    loadImage('/cards/cobble/cards_cobblestone_square.png'),
    loadImage('/cards/rock/cards_dark_rock.png'),
    loadImage('/cards/forest/cards_leaves_forest_ground.png'),
  ]);
  drawPanel(cctx, cImgs[0], 10, 50, 500, 348, 'cobblestone_square Cards', 'Fugen saugen Wasser, Pfützen in Mulden');
  drawPanel(cctx, cImgs[1], 530, 50, 500, 348, 'dark_rock Cards', 'Feuchte Risse & dunkler Nass-Glanz');
  drawPanel(cctx, cImgs[2], 1050, 50, 500, 348, 'leaves_forest_ground Cards', 'Laub-/Boden-Antwort auf Nässe & Moos');
  composites['response-cards.png'] = cc.toDataURL('image/png');

  ibl.dispose();
  engine.dispose();
  return { webglRenderer, results, variantResults, composites };
};
`;

fs.writeFileSync(path.join(harnessDir, 'index.html'), benchIndexHtml);
fs.writeFileSync(path.join(harnessDir, 'bench.ts'), benchTs);

function sendStatic(req, res, rootDir, relPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method not allowed');
    return;
  }
  const realRoot = fs.realpathSync(rootDir);
  const candidate = path.resolve(realRoot, relPath.replace(/^\/+/, ''));
  if (!candidate.startsWith(realRoot + path.sep) || !fs.existsSync(candidate)) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }
  const realPath = fs.realpathSync(candidate);
  if (!realPath.startsWith(realRoot + path.sep) || !fs.statSync(realPath).isFile()) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  const ext = path.extname(realPath).toLowerCase();
  const mime = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(realPath));
}

console.log('2) Launching ephemeral Vite + Solavis/Three.js headless Chromium benchmark...');
const server = await createServer({
  root: harnessDir,
  cacheDir: path.join(scratchDir, 'vite-cache'),
  configFile: false,
  logLevel: 'error',
  resolve: {
    alias: [
      { find: /^three\/addons\//, replacement: `${path.join(REPO_ROOT, 'node_modules/three/examples/jsm')}/` },
      { find: /^three\/examples\/jsm\//, replacement: `${path.join(REPO_ROOT, 'node_modules/three/examples/jsm')}/` },
      { find: /^three$/, replacement: path.join(REPO_ROOT, 'node_modules/three/build/three.module.js') },
    ],
  },
  server: {
    port: 0,
    host: '127.0.0.1',
    fs: { allow: [REPO_ROOT, scratchDir] },
  },
  plugins: [
    {
      name: 'spike-static',
      configureServer(srv) {
        srv.middlewares.use((req, res, next) => {
          const url = (req.url || '').split('?')[0];
          if (url.startsWith('/today/')) return sendStatic(req, res, path.join(REPO_ROOT, 'public/assets/atlas/pbr'), url.slice(7));
          if (url.startsWith('/webp/')) return sendStatic(req, res, workWebp, url.slice(6));
          if (url.startsWith('/oracle/')) return sendStatic(req, res, workOracle, url.slice(8));
          if (url.startsWith('/cards/')) return sendStatic(req, res, workCards, url.slice(7));
          next();
        });
      },
    },
  ],
});

await server.listen();
const addr = server.httpServer.address();
const baseUrl = `http://127.0.0.1:${addr.port}`;

let browser;
let benchOut;
try {
  // Headless Chromium requires --enable-unsafe-swiftshader for software WebGL2 without a GPU device.
  browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[browser error]', msg.text());
  });
  page.on('pageerror', (err) => console.error('[page error]', err.message));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.__spikeRun === 'function', { timeout: 30000 });

  benchOut = await page.evaluate(
    (payload) => window.__spikeRun(payload),
    {
      materials: MATERIALS.map((m) => ({
        key: m.key,
        label: m.label,
        tileMeters: m.tileMeters,
        dispScale: m.dispScale,
        sizes: {
          today: sizeMetrics.today[m.key].total,
          ph1k: sizeMetrics.polyhaven[m.key]['1k'].webp.total,
          ms1k: sizeMetrics.mapsynth[m.key]['1k'].webp.total,
        },
      })),
      variants: VARIANTS.map((v) => ({
        key: v.key,
        baseKey: v.baseKey,
        label: v.label,
        tileMeters: v.tileMeters,
        dispScale: v.dispScale,
        sizeTotal: sizeMetrics.variants[v.key]['1k'].webp.total,
      })),
    },
  );
} finally {
  if (browser) await browser.close();
  await server.close();
}

for (const [name, dataUrl] of Object.entries(benchOut.composites)) {
  if (path.basename(name) !== name || !name.endsWith('.png')) throw new Error(`Invalid composite filename: ${name}`);
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const dest = path.join(compDir, name);
  fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
  console.log(`  ✓ saved comparison: ${dest} (${Math.round(fileSize(dest) / 1024)} KiB)`);
}

const fullMetrics = {
  generatedAt: new Date().toISOString(),
  webglRenderer: benchOut.webglRenderer,
  mapsynthBin: '<scratch>/mapsynth-src/target/release/mapsynth',
  materials: MATERIALS.map((m) => ({
    ...m,
    bake: bakeMetrics[m.key],
    sizes: {
      today: sizeMetrics.today[m.key],
      polyhaven: sizeMetrics.polyhaven[m.key],
      mapsynth: sizeMetrics.mapsynth[m.key],
    },
    oracle: oracleMetrics[m.key],
    solavis: benchOut.results[m.key],
  })),
  variants: VARIANTS.map((v) => ({
    ...v,
    presetFile: path.relative(REPO_ROOT, v.presetFile),
    bake: bakeMetrics[v.key],
    sizes: sizeMetrics.variants[v.key],
    solavis: benchOut.variantResults[v.key],
  })),
};

fs.writeFileSync(path.join(outDir, 'metrics.json'), `${JSON.stringify(fullMetrics, null, 2)}\n`);
if (ownTmpDir) fs.rmSync(scratchDir, { recursive: true, force: true });
console.log(`✓ Wrote ${path.join(outDir, 'metrics.json')}`);
console.log(`✓ WebGL renderer: ${benchOut.webglRenderer}`);
