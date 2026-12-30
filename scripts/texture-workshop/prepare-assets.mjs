#!/usr/bin/env node
/**
 * prepare-assets.mjs — Reproducible asset pipeline for #1522 MapSynth Texture Workshop.
 *
 * Builds external MapSynth (xirtus/Mapsynth at pinned commit) in $TMPDIR, renders 1k & 2k
 * PBR maps (cobble, rock, forest + luminance-preserving black stone variant), downloads
 * Poly Haven CC0 1k & 2k references, encodes WebP + KTX2 (via toktx), computes file sizes,
 * GPU memory estimates, and 3x3 seam-check sheets.
 *
 * Usage:
 *   node scripts/texture-workshop/prepare-assets.mjs [--sync-repo] [--skip-download]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  BLACK_STONE_VARIANT,
  CHANNELS,
  estimateGpuMemoryBytes,
  MAPSYNTH_LICENSE,
  MAPSYNTH_PINNED_COMMIT,
  MAPSYNTH_REPO_URL,
  MATERIALS,
  RESOLUTIONS,
  WORKSHOP_TMP_ROOT,
} from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const syncRepo = process.argv.includes('--sync-repo');
const skipDownload = process.argv.includes('--skip-download');

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    ...opts,
  });
}

function findBinary(name, fallbacks = []) {
  for (const candidate of [name, ...fallbacks]) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try next
    }
  }
  return null;
}

function findPythonWithPil() {
  for (const py of [process.env.PYTHON3 || '', 'python3', '/usr/bin/python3', '/opt/homebrew/bin/python3', '/usr/local/bin/python3'].filter(Boolean)) {
    try {
      execFileSync(py, ['-c', 'import PIL, numpy'], { stdio: 'ignore' });
      return py;
    } catch {
      // try next
    }
  }
  throw new Error('python3 with Pillow (PIL) and numpy is required. Install: pip3 install pillow numpy');
}

const PYTHON_BIN = findPythonWithPil();

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function ensureMapSynthBinary() {
  const srcDir = process.env.MAPSYNTH_SRC_DIR || path.join(os.tmpdir(), 'mapsynth-src');
  const targetDir = process.env.MAPSYNTH_TARGET_DIR || path.join(os.tmpdir(), 'mapsynth-target');
  const binPath = path.join(targetDir, 'release', process.platform === 'win32' ? 'mapsynth.exe' : 'mapsynth');

  if (!fs.existsSync(path.join(srcDir, '.git'))) {
    console.log(`[mapsynth] Cloning ${MAPSYNTH_REPO_URL} -> ${srcDir}`);
    run('git', ['clone', '--quiet', MAPSYNTH_REPO_URL, srcDir]);
  }
  const head = run('git', ['-C', srcDir, 'rev-parse', 'HEAD'], { capture: true }).trim();
  if (head !== MAPSYNTH_PINNED_COMMIT) {
    console.log(`[mapsynth] Checking out pinned commit ${MAPSYNTH_PINNED_COMMIT}`);
    run('git', ['-C', srcDir, 'fetch', '--quiet', 'origin', MAPSYNTH_PINNED_COMMIT]);
    run('git', ['-C', srcDir, 'checkout', '--quiet', MAPSYNTH_PINNED_COMMIT]);
  }

  if (!fs.existsSync(binPath)) {
    const cargo = findBinary('cargo', [path.join(os.tmpdir(), 'cargo', 'bin', 'cargo')]);
    if (!cargo) {
      throw new Error('Rust/cargo not found. Install Rust >= 1.95 (e.g. rustup) to build MapSynth.');
    }
    console.log(`[mapsynth] Building release binary (CPU-only) -> ${binPath}`);
    run(cargo, ['build', '--release', '--bin', 'mapsynth'], {
      cwd: srcDir,
      env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    });
  }
  return { srcDir, binPath };
}

function encodeWebp(pngPath, outWebpPath, quality) {
  const cwebp = findBinary('cwebp');
  if (cwebp) {
    run(cwebp, ['-quiet', '-q', String(quality), pngPath, '-o', outWebpPath]);
    return;
  }
  run(PYTHON_BIN, [
    '-c',
    'import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], format="WEBP", quality=int(sys.argv[3]), method=6)',
    pngPath,
    outWebpPath,
    String(quality),
  ]);
}

function encodeKtx2(toktxBin, pngPath, outKtx2Path, isSrgb) {
  const args = [
    '--t2',
    '--encode',
    'uastc',
    '--uastc_quality',
    '2',
    '--uastc_rdo_l',
    '1.5',
    '--zcmp',
    '18',
    '--genmipmap',
    '--assign_oetf',
    isSrgb ? 'srgb' : 'linear',
    outKtx2Path,
    pngPath,
  ];
  run(toktxBin, args, { capture: true });
}

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return;
  const res = await fetch(url, { headers: { 'User-Agent': 'SagaTree-Texture-Workshop/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
}

async function preparePolyHaven(rawRoot, outRoot, toktxBin) {
  const phFiles = {};
  for (const mat of MATERIALS) {
    if (!skipDownload) {
      const apiRes = await fetch(`https://api.polyhaven.com/files/${mat.polyhavenId}`, {
        headers: { 'User-Agent': 'SagaTree-Texture-Workshop/1.0' },
      });
      if (!apiRes.ok) throw new Error(`Poly Haven API failed for ${mat.polyhavenId}: ${apiRes.status}`);
      phFiles[mat.key] = await apiRes.json();
    }
    for (const res of RESOLUTIONS) {
      const dir = path.join(outRoot, `polyhaven_${res.tag}`);
      const rawDir = path.join(rawRoot, 'polyhaven', res.tag, mat.key);
      ensureDir(dir);
      ensureDir(rawDir);

      const channelMap = [
        { ch: 'diff', apiKey: 'Diffuse', q: 84, srgb: true },
        { ch: 'nor', apiKey: 'nor_gl', q: 88, srgb: false },
        { ch: 'rough', apiKey: 'Rough', q: 84, srgb: false },
      ];

      for (const c of channelMap) {
        const pngPath = path.join(rawDir, `${mat.key}_${c.ch}.png`);
        if (!skipDownload) {
          const entry = phFiles[mat.key]?.[c.apiKey]?.[res.tag];
          const url = entry?.png?.url || entry?.jpg?.url;
          if (!url) throw new Error(`Missing Poly Haven ${mat.polyhavenId} ${c.apiKey} ${res.tag}`);
          await downloadFile(url, pngPath);
        }
        const webpPath = path.join(dir, `${mat.key}_${c.ch}.webp`);
        if (!fs.existsSync(webpPath)) encodeWebp(pngPath, webpPath, c.q);
        if (toktxBin) {
          const ktxPath = path.join(dir, `${mat.key}_${c.ch}.ktx2`);
          if (!fs.existsSync(ktxPath)) encodeKtx2(toktxBin, pngPath, ktxPath, c.srgb);
        }
      }
    }
  }
}

function prepareMapSynth(ms, rawRoot, outRoot, toktxBin) {
  const recolorStats = {};
  for (const res of RESOLUTIONS) {
    const dir = path.join(outRoot, `mapsynth_${res.tag}`);
    ensureDir(dir);

    for (const mat of MATERIALS) {
      const rawDir = path.join(rawRoot, 'mapsynth', res.tag, mat.key);
      ensureDir(rawDir);
      const diffPng = path.join(rawDir, `${mat.mapsynthPreset}_diff_${res.tag}.png`);
      const norPng = path.join(rawDir, `${mat.mapsynthPreset}_nor_gl_${res.tag}.png`);
      const roughPng = path.join(rawDir, `${mat.mapsynthPreset}_rough_${res.tag}.png`);

      if (!fs.existsSync(diffPng) || !fs.existsSync(norPng) || !fs.existsSync(roughPng)) {
        console.log(`[mapsynth] Growing ${mat.mapsynthPreset} @ ${res.size}px...`);
        run(ms.binPath, ['preset', mat.mapsynthPreset, '--size', String(res.size), '--seed', String(mat.mapsynthSeed), '--out', rawDir], {
          cwd: ms.srcDir,
        });
      }

      const mapFiles = [
        { ch: 'diff', src: diffPng, q: 84, srgb: true },
        { ch: 'nor', src: norPng, q: 88, srgb: false },
        { ch: 'rough', src: roughPng, q: 84, srgb: false },
      ];
      for (const f of mapFiles) {
        const webpPath = path.join(dir, `${mat.key}_${f.ch}.webp`);
        encodeWebp(f.src, webpPath, f.q);
        if (toktxBin) {
          const ktxPath = path.join(dir, `${mat.key}_${f.ch}.ktx2`);
          encodeKtx2(toktxBin, f.src, ktxPath, f.srgb);
        }
      }

      if (mat.key === BLACK_STONE_VARIANT.baseMaterialKey) {
        const bsRawDir = path.join(rawRoot, 'mapsynth', res.tag, BLACK_STONE_VARIANT.key);
        ensureDir(bsRawDir);
        const bsDiffPng = path.join(bsRawDir, 'rock_black_stone_diff.png');
        const bsRoughPng = path.join(bsRawDir, 'rock_black_stone_rough.png');
        const outJson = run(
          PYTHON_BIN,
          [
            path.join(__dirname, 'recolor_black_stone.py'),
            '--in-diff',
            diffPng,
            '--out-diff',
            bsDiffPng,
            '--in-rough',
            roughPng,
            '--out-rough',
            bsRoughPng,
          ],
          { capture: true },
        ).trim();
        recolorStats[res.tag] = JSON.parse(outJson);

        const bsFiles = [
          { ch: 'diff', src: bsDiffPng, q: 84, srgb: true },
          { ch: 'nor', src: norPng, q: 88, srgb: false },
          { ch: 'rough', src: bsRoughPng, q: 84, srgb: false },
        ];
        for (const f of bsFiles) {
          const webpPath = path.join(dir, `${BLACK_STONE_VARIANT.key}_${f.ch}.webp`);
          encodeWebp(f.src, webpPath, f.q);
          if (toktxBin) {
            const ktxPath = path.join(dir, `${BLACK_STONE_VARIANT.key}_${f.ch}.ktx2`);
            encodeKtx2(toktxBin, f.src, ktxPath, f.srgb);
          }
        }
      }
    }
  }
  return recolorStats;
}

function collectSizeReport(outRoot) {
  const rows = [];
  const addVariant = (variantId, label, sizePx, format, dir, keys) => {
    const ext = format === 'webp' ? 'webp' : 'ktx2';
    const perMaterial = {};
    let totalBytes = 0;
    for (const key of keys) {
      let matBytes = 0;
      const chSizes = {};
      for (const ch of CHANNELS) {
        const p = path.join(dir, `${key}_${ch}.${ext}`);
        const sz = fs.existsSync(p) ? fs.statSync(p).size : 0;
        chSizes[ch] = sz;
        matBytes += sz;
      }
      perMaterial[key] = { ...chSizes, total: matBytes };
      totalBytes += matBytes;
    }
    const gpuPerMaterial = estimateGpuMemoryBytes(sizePx, format === 'webp' ? 'rgba8' : 'ktx2-uastc', 3);
    rows.push({
      variantId,
      label,
      sizePx,
      format,
      totalBytes,
      gpuBytesPerMaterial: gpuPerMaterial,
      gpuBytesTotal: gpuPerMaterial * keys.length,
      perMaterial,
    });
  };

  const baseKeys = MATERIALS.map((m) => m.key);
  addVariant('A_today_512_webp', 'A: Heute (Poly Haven 512 WebP)', 512, 'webp', path.join(repoRoot, 'public/assets/atlas/pbr'), baseKeys);

  for (const res of RESOLUTIONS) {
    addVariant(`B_polyhaven_${res.tag}_webp`, `B: Poly Haven ${res.tag} WebP`, res.size, 'webp', path.join(outRoot, `polyhaven_${res.tag}`), baseKeys);
    addVariant(`B_polyhaven_${res.tag}_ktx2`, `B: Poly Haven ${res.tag} KTX2 (UASTC+Zstd)`, res.size, 'ktx2', path.join(outRoot, `polyhaven_${res.tag}`), baseKeys);
    addVariant(`C_mapsynth_${res.tag}_webp`, `C: MapSynth ${res.tag} WebP`, res.size, 'webp', path.join(outRoot, `mapsynth_${res.tag}`), baseKeys);
    addVariant(`C_mapsynth_${res.tag}_ktx2`, `C: MapSynth ${res.tag} KTX2 (UASTC+Zstd)`, res.size, 'ktx2', path.join(outRoot, `mapsynth_${res.tag}`), baseKeys);
    addVariant(`C_blackstone_${res.tag}_webp`, `C+: MapSynth Schwarzer Stein ${res.tag} WebP`, res.size, 'webp', path.join(outRoot, `mapsynth_${res.tag}`), [BLACK_STONE_VARIANT.key]);
    addVariant(`C_blackstone_${res.tag}_ktx2`, `C+: MapSynth Schwarzer Stein ${res.tag} KTX2 (UASTC+Zstd)`, res.size, 'ktx2', path.join(outRoot, `mapsynth_${res.tag}`), [BLACK_STONE_VARIANT.key]);
  }
  return rows;
}

function runSeamChecks(outRoot) {
  const manifest = [];
  for (const mat of MATERIALS) {
    manifest.push({ group: mat.key, label: `A: Heute 512`, path: path.join(repoRoot, `public/assets/atlas/pbr/${mat.key}_diff.webp`) });
    manifest.push({ group: mat.key, label: `B: Poly Haven 1k`, path: path.join(outRoot, `polyhaven_1k/${mat.key}_diff.webp`) });
    manifest.push({ group: mat.key, label: `C: MapSynth 1k`, path: path.join(outRoot, `mapsynth_1k/${mat.key}_diff.webp`) });
    if (mat.key === 'rock') {
      manifest.push({ group: mat.key, label: `C+: Schwarzstein 1k`, path: path.join(outRoot, `mapsynth_1k/${BLACK_STONE_VARIANT.key}_diff.webp`) });
    }
  }
  const manifestPath = path.join(WORKSHOP_TMP_ROOT, 'seam-manifest.json');
  const outJson = path.join(WORKSHOP_TMP_ROOT, 'seam-report.json');
  const outSheets = path.join(WORKSHOP_TMP_ROOT, 'seam-sheets');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  const raw = run(PYTHON_BIN, [
    path.join(__dirname, 'seam_check.py'),
    '--manifest',
    manifestPath,
    '--out-json',
    outJson,
    '--out-sheet-dir',
    outSheets,
    '--tiles',
    '3',
  ], { capture: true });
  return JSON.parse(raw);
}

function syncRepoMapsynth1k(outRoot) {
  const dst = path.join(repoRoot, 'public/assets/atlas/pbr/mapsynth');
  ensureDir(dst);
  const src1k = path.join(outRoot, 'mapsynth_1k');
  const keys = [...MATERIALS.map((m) => m.key), BLACK_STONE_VARIANT.key];
  let copied = 0;
  let totalBytes = 0;
  for (const k of keys) {
    for (const ch of CHANNELS) {
      for (const ext of ['webp', 'ktx2']) {
        const s = path.join(src1k, `${k}_${ch}.${ext}`);
        if (fs.existsSync(s)) {
          const d = path.join(dst, `${k}_${ch}.${ext}`);
          fs.copyFileSync(s, d);
          copied += 1;
          totalBytes += fs.statSync(d).size;
        }
      }
    }
  }
  // Copy compact 3x3 seam check sheets to docs/spikes/1522-mapsynth-assets/
  const sheetSrc = path.join(WORKSHOP_TMP_ROOT, 'seam-sheets');
  const sheetDst = path.join(repoRoot, 'docs/spikes/1522-mapsynth-assets');
  ensureDir(sheetDst);
  for (const f of fs.readdirSync(sheetSrc)) {
    if (f.endsWith('.webp')) fs.copyFileSync(path.join(sheetSrc, f), path.join(sheetDst, f));
  }
  console.log(`[sync-repo] Copied ${copied} MapSynth 1k files (${(totalBytes / 1024 / 1024).toFixed(2)} MB) to public/assets/atlas/pbr/mapsynth/`);
}

async function main() {
  const rawRoot = path.join(WORKSHOP_TMP_ROOT, 'raw');
  const outRoot = path.join(WORKSHOP_TMP_ROOT, 'encoded');
  ensureDir(rawRoot);
  ensureDir(outRoot);

  const toktxBin = findBinary('toktx', [
    path.join(os.tmpdir(), 'ktx-tools', 'bin', 'toktx'),
    '/opt/homebrew/bin/toktx',
    '/usr/local/bin/toktx',
  ]);
  if (!toktxBin) {
    console.warn('[warn] toktx not found in PATH — KTX2 generation skipped. Install KTX-Software (brew install ktx-software).');
  } else {
    console.log(`[ktx2] Using toktx: ${toktxBin}`);
  }

  const ms = ensureMapSynthBinary();
  console.log(`[mapsynth] Ready: ${ms.binPath} (commit ${MAPSYNTH_PINNED_COMMIT}, ${MAPSYNTH_LICENSE})`);

  const recolorStats = prepareMapSynth(ms, rawRoot, outRoot, toktxBin);
  await preparePolyHaven(rawRoot, outRoot, toktxBin);
  const sizes = collectSizeReport(outRoot);
  const seams = runSeamChecks(outRoot);

  const summary = {
    generatedAt: new Date().toISOString(),
    mapsynthCommit: MAPSYNTH_PINNED_COMMIT,
    mapsynthLicense: MAPSYNTH_LICENSE,
    toktxUsed: Boolean(toktxBin),
    recolorStats,
    sizes,
    seams,
  };
  const summaryPath = path.join(WORKSHOP_TMP_ROOT, 'asset-summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(`[done] Wrote ${summaryPath}`);

  if (syncRepo) {
    syncRepoMapsynth1k(outRoot);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
