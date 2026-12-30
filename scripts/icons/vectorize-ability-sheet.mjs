#!/usr/bin/env node
/**
 * vectorize-ability-sheet — Reproducible B2-Opt SVG vectorizer & contact-sheet verifier
 * for SagaTree Core ability icons (pure Node.js + ffmpeg/ffprobe + resvg).
 * Location: scripts/icons/vectorize-ability-sheet.mjs
 *
 * Modes:
 *   1. Import already-approved 96x96 SVGs into JSON path map:
 *      node scripts/icons/vectorize-ability-sheet.mjs \
 *        --import-svg-dir <dir> --write-json src/shared/ui/icons/ability-icon-paths.json
 *
 *   2. Slice 3x2 sheet, vectorize to B2-Opt (< 1 KB gz), write SVGs + contact sheet (+ merge JSON):
 *      node scripts/icons/vectorize-ability-sheet.mjs \
 *        --sheet <img.jpg|png> --ids a,b,c,d,e,f --out-dir <dir> \
 *        [--write-json <json>] [--contact-sheet <png>] [--cols 3] [--rows 2] \
 *        [--threshold 160] [--eps 1.6] [--min-area 35] [--force] [--allow-edge-touch]
 *
 *   3. Render contact sheet from existing JSON path map:
 *      node scripts/icons/vectorize-ability-sheet.mjs \
 *        --render-json src/shared/ui/icons/ability-icon-paths.json \
 *        [--ids a,b,...] --contact-sheet <png> [--cols 6]
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const MAX_GZIP_PATH_BYTES = 1024;
const TARGET_GZIP_PATH_BYTES = 960;
const MAX_RAW_SVG_BYTES = 2200;
const MAX_SQUARE_SIDE = 8192;
const NORM_SIZE = 320;
const VIEWBOX_SIZE = 96;
const VIEWBOX_PAD = 2;
const VIEWBOX_INNER = VIEWBOX_SIZE - VIEWBOX_PAD * 2; // 92

export const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const SAFE_PATH_D_RE = /^[mlhvzMLHVZ0-9,\s.-]+$/;
const SVG_HEADER =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="currentColor" fill-rule="evenodd"><path d="';
const SVG_FOOTER = '"/></svg>';

const binCache = new Map();
function resolveBin(name, fallbacks = []) {
  if (binCache.has(name)) return binCache.get(name);
  const pathDirs = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean);
  for (const candidate of [...pathDirs.map((d) => join(d, name)), ...fallbacks]) {
    if (existsSync(candidate)) {
      binCache.set(name, candidate);
      return candidate;
    }
  }
  throw new Error(`Required binary not found: ${name}`);
}

const asciiCompare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function assertSafeId(id) {
  if (!SAFE_ID_RE.test(id)) {
    throw new Error(`Invalid ability icon ID "${id}" (expected ${SAFE_ID_RE})`);
  }
}

function safeJoinOut(outDir, filename) {
  const full = resolve(outDir, filename);
  const base = resolve(outDir) + sep;
  if (!full.startsWith(base)) {
    throw new Error(`Refusing to write outside output dir: ${full}`);
  }
  return full;
}

function parseArgs(argv) {
  const opts = {
    cols: 3,
    rows: 2,
    threshold: 160,
    eps: 1.6,
    minArea: 35,
    trimPct: 0.02,
    padPct: 0.04,
    force: false,
    allowEdgeTouch: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };
    switch (arg) {
      case '--import-svg-dir': opts.importSvgDir = next(); break;
      case '--sheet': opts.sheet = next(); break;
      case '--render-json': opts.renderJson = next(); break;
      case '--ids': opts.ids = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--out-dir': opts.outDir = next(); break;
      case '--write-json': opts.writeJson = next(); break;
      case '--contact-sheet': opts.contactSheet = next(); break;
      case '--cols': opts.cols = Number(next()); break;
      case '--rows': opts.rows = Number(next()); break;
      case '--threshold': opts.threshold = Number(next()); break;
      case '--eps': opts.eps = Number(next()); break;
      case '--min-area': opts.minArea = Number(next()); break;
      case '--trim-pct': opts.trimPct = Number(next()); break;
      case '--pad-pct': opts.padPct = Number(next()); break;
      case '--force': opts.force = true; break;
      case '--allow-edge-touch': opts.allowEdgeTouch = true; break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!Number.isInteger(opts.cols) || opts.cols <= 0) throw new Error(`Invalid --cols: ${opts.cols}`);
  if (!Number.isInteger(opts.rows) || opts.rows <= 0) throw new Error(`Invalid --rows: ${opts.rows}`);
  if (!Number.isFinite(opts.threshold) || opts.threshold < 0 || opts.threshold > 255) {
    throw new Error(`Invalid --threshold: ${opts.threshold}`);
  }
  if (!Number.isFinite(opts.eps) || opts.eps <= 0) throw new Error(`Invalid --eps: ${opts.eps}`);
  if (!Number.isFinite(opts.minArea) || opts.minArea < 0) throw new Error(`Invalid --min-area: ${opts.minArea}`);
  if (!Number.isFinite(opts.trimPct) || opts.trimPct < 0 || opts.trimPct >= 0.5) {
    throw new Error(`Invalid --trim-pct: ${opts.trimPct}`);
  }
  if (!Number.isFinite(opts.padPct) || opts.padPct < 0 || opts.padPct > 0.5) {
    throw new Error(`Invalid --pad-pct: ${opts.padPct}`);
  }
  if (opts.ids) {
    for (const id of opts.ids) assertSafeId(id);
  }
  return opts;
}

export function buildSvgString(pathD) {
  return `${SVG_HEADER}${pathD}${SVG_FOOTER}`;
}

export function measurePathMetrics(pathD) {
  const rawSvg = buildSvgString(pathD);
  return {
    rawD: Buffer.byteLength(pathD, 'utf8'),
    gzD: gzipSync(Buffer.from(pathD, 'utf8')).length,
    rawSvg: Buffer.byteLength(rawSvg, 'utf8'),
    gzSvg: gzipSync(Buffer.from(rawSvg, 'utf8')).length,
  };
}

export function validatePathD(id, pathD) {
  if (!pathD || typeof pathD !== 'string' || pathD.trim().length < 8) {
    throw new Error(`[${id}] Empty or too-short SVG path`);
  }
  if (!SAFE_PATH_D_RE.test(pathD)) {
    throw new Error(`[${id}] Path contains disallowed characters`);
  }
  const metrics = measurePathMetrics(pathD);
  if (metrics.gzD > MAX_GZIP_PATH_BYTES) {
    throw new Error(`[${id}] gzip(pathD)=${metrics.gzD} B exceeds ${MAX_GZIP_PATH_BYTES} B limit`);
  }
  if (metrics.rawSvg > MAX_RAW_SVG_BYTES) {
    throw new Error(`[${id}] rawSvg=${metrics.rawSvg} B exceeds ${MAX_RAW_SVG_BYTES} B limit`);
  }
  return metrics;
}

function readJsonMap(jsonPath) {
  if (!existsSync(jsonPath)) return {};
  const raw = JSON.parse(readFileSync(jsonPath, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${jsonPath} must be a JSON object mapping abilityId -> pathD`);
  }
  return raw;
}

function writeSortedJsonMap(jsonPath, map) {
  mkdirSync(dirname(jsonPath), { recursive: true });
  const keys = Object.keys(map).sort(asciiCompare);
  const lines = keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(map[k])}`);
  const content = lines.length > 0 ? `{\n${lines.join(',\n')}\n}\n` : '{}\n';
  writeFileSync(jsonPath, content, 'utf8');
  return keys.length;
}

function probeImageSize(imgPath) {
  const ffprobe = resolveBin('ffprobe', ['/opt/homebrew/bin/ffprobe']);
  const out = execFileSync(
    ffprobe,
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height',
      '-of', 'csv=p=0:s=x',
      imgPath,
    ],
    { encoding: 'utf8' },
  ).trim();
  const [wStr, hStr] = out.split('x');
  const width = Number(wStr);
  const height = Number(hStr);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`Could not determine dimensions for ${imgPath}: "${out}"`);
  }
  return { width, height };
}

function extractCellGray(imgPath, x, y, w, h) {
  const ffmpeg = resolveBin('ffmpeg', ['/opt/homebrew/bin/ffmpeg']);
  const buf = execFileSync(
    ffmpeg,
    [
      '-v', 'error',
      '-i', imgPath,
      '-vf', `crop=${w}:${h}:${x}:${y}`,
      '-f', 'rawvideo',
      '-pix_fmt', 'gray',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (buf.length !== w * h) {
    throw new Error(`Unexpected raw gray buffer size: got ${buf.length}, expected ${w * h}`);
  }
  return buf;
}

function resizeGrayToNorm(srcBuf, srcSize) {
  const ffmpeg = resolveBin('ffmpeg', ['/opt/homebrew/bin/ffmpeg']);
  const buf = execFileSync(
    ffmpeg,
    [
      '-v', 'error',
      '-f', 'rawvideo',
      '-pix_fmt', 'gray',
      '-s', `${srcSize}x${srcSize}`,
      '-i', 'pipe:0',
      '-vf', `scale=${NORM_SIZE}:${NORM_SIZE}:flags=lanczos`,
      '-f', 'rawvideo',
      '-pix_fmt', 'gray',
      'pipe:1',
    ],
    { input: srcBuf, maxBuffer: 16 * 1024 * 1024 },
  );
  if (buf.length !== NORM_SIZE * NORM_SIZE) {
    throw new Error(`Unexpected normalized buffer size: ${buf.length}`);
  }
  return buf;
}

function normalizeCellTo320(gray, w, h, threshold, padPct) {
  // Find foreground bounding box while ignoring isolated 1px speckles.
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let fgCount = 0;

  // Check border ink touching outer 2px of raw trimmed cell
  let edgeInk = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (gray[y * w + x] >= threshold) continue;
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) {
        edgeInk += 1;
      }
      // Require at least 2 foreground neighbors in 3x3 window to count for tight bbox
      let neighbors = 0;
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(h - 1, y + 1);
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      for (let ny = y0; ny <= y1; ny += 1) {
        for (let nx = x0; nx <= x1; nx += 1) {
          if (ny === y && nx === x) continue;
          if (gray[ny * w + nx] < threshold) neighbors += 1;
        }
      }
      if (neighbors >= 2) {
        fgCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (fgCount === 0 || maxX < minX || maxY < minY) {
    throw new Error('Cell contains no foreground ink after thresholding');
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const side = Math.max(bw, bh);
  const pad = Math.max(4, Math.round(side * padPct));
  const sqSide = side + pad * 2;
  if (sqSide > MAX_SQUARE_SIDE) {
    throw new Error(`Cell square dimension ${sqSide} exceeds MAX_SQUARE_SIDE (${MAX_SQUARE_SIDE})`);
  }
  const offsetX = Math.floor((sqSide - bw) / 2);
  const offsetY = Math.floor((sqSide - bh) / 2);

  const square = Buffer.alloc(sqSide * sqSide, 255);
  for (let y = 0; y < bh; y += 1) {
    const srcStart = (minY + y) * w + minX;
    const dstStart = (offsetY + y) * sqSide + offsetX;
    gray.copy(square, dstStart, srcStart, srcStart + bw);
  }

  const norm = resizeGrayToNorm(square, sqSide);
  const binary = new Uint8Array(NORM_SIZE * NORM_SIZE);
  for (let i = 0; i < binary.length; i += 1) {
    binary[i] = norm[i] < threshold ? 1 : 0;
  }

  return { binary, edgeInk, fgCount, bbox: { minX, minY, bw, bh } };
}

function traceContours(binary, size) {
  const get = (x, y) => (x >= 0 && y >= 0 && x < size && y < size ? binary[y * size + x] : 0);
  // Directed edge packed as: dx, dy direction index
  // 0: right (+1, 0), 1: down (0, +1), 2: left (-1, 0), 3: up (0, -1)
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  const stride = size + 1;
  const outgoing = new Map();

  const addEdge = (x, y, dir) => {
    const key = y * stride + x;
    let list = outgoing.get(key);
    if (!list) {
      list = [];
      outgoing.set(key, list);
    }
    list.push({ x, y, dir, used: false });
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (binary[y * size + x] === 0) continue;
      if (get(x, y - 1) === 0) addEdge(x, y, 0); // top edge: right
      if (get(x + 1, y) === 0) addEdge(x + 1, y, 1); // right edge: down
      if (get(x, y + 1) === 0) addEdge(x + 1, y + 1, 2); // bottom edge: left
      if (get(x - 1, y) === 0) addEdge(x, y + 1, 3); // left edge: up
    }
  }

  const loops = [];
  for (const edges of outgoing.values()) {
    for (const startEdge of edges) {
      if (startEdge.used) continue;
      const pts = [];
      let edge = startEdge;
      while (true) {
        edge.used = true;
        pts.push([edge.x, edge.y]);
        const nx = edge.x + DX[edge.dir];
        const ny = edge.y + DY[edge.dir];
        if (nx === startEdge.x && ny === startEdge.y) break;
        const candidates = outgoing.get(ny * stride + nx);
        if (!candidates) break;
        let nextEdge = null;
        // Prefer keeping foreground on right side: try right turn (+1), straight (0), left turn (+3)
        for (const turn of [1, 0, 3]) {
          const wantDir = (edge.dir + turn) & 3;
          const match = candidates.find((c) => !c.used && c.dir === wantDir);
          if (match) {
            nextEdge = match;
            break;
          }
        }
        if (!nextEdge) {
          nextEdge = candidates.find((c) => !c.used) ?? null;
        }
        if (!nextEdge) break;
        edge = nextEdge;
      }
      if (pts.length >= 4) {
        loops.push(pts);
      }
    }
  }
  return loops;
}

function signedArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function pointSegmentDistSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

function rdpOpen(pts, eps) {
  if (pts.length <= 2) return pts.slice();
  const epsSq = eps * eps;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    if (end - start <= 1) continue;
    const [ax, ay] = pts[start];
    const [bx, by] = pts[end];
    let maxDistSq = -1;
    let maxIdx = start;
    for (let i = start + 1; i < end; i += 1) {
      const dSq = pointSegmentDistSq(pts[i][0], pts[i][1], ax, ay, bx, by);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        maxIdx = i;
      }
    }
    if (maxDistSq > epsSq) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i += 1) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function simplifyClosedLoop(pts, eps) {
  // Split at point farthest from pts[0] so RDP handles closed shapes symmetrically.
  const [sx, sy] = pts[0];
  let farIdx = 1;
  let farDist = -1;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - sx;
    const dy = pts[i][1] - sy;
    const d = dx * dx + dy * dy;
    if (d > farDist) {
      farDist = d;
      farIdx = i;
    }
  }
  const chainA = pts.slice(0, farIdx + 1);
  const chainB = [...pts.slice(farIdx), pts[0]];
  const simpA = rdpOpen(chainA, eps);
  const simpB = rdpOpen(chainB, eps);
  return [...simpA.slice(0, -1), ...simpB.slice(0, -1)];
}

function quantizeAndCleanLoop(pts) {
  const clamp = (v) => Math.max(1, Math.min(VIEWBOX_SIZE - 1, v));
  const scaled = [];
  for (const [x, y] of pts) {
    const qx = clamp(Math.round((x * VIEWBOX_INNER) / NORM_SIZE + VIEWBOX_PAD));
    const qy = clamp(Math.round((y * VIEWBOX_INNER) / NORM_SIZE + VIEWBOX_PAD));
    if (
      scaled.length === 0 ||
      scaled[scaled.length - 1][0] !== qx ||
      scaled[scaled.length - 1][1] !== qy
    ) {
      scaled.push([qx, qy]);
    }
  }
  if (
    scaled.length > 1 &&
    scaled[0][0] === scaled[scaled.length - 1][0] &&
    scaled[0][1] === scaled[scaled.length - 1][1]
  ) {
    scaled.pop();
  }
  // Remove collinear vertices
  let changed = true;
  while (changed && scaled.length >= 3) {
    changed = false;
    for (let i = 0; i < scaled.length; i += 1) {
      const prev = scaled[(i - 1 + scaled.length) % scaled.length];
      const curr = scaled[i];
      const next = scaled[(i + 1) % scaled.length];
      const cross = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
      if (cross === 0) {
        scaled.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  if (scaled.length < 3 || Math.abs(signedArea(scaled)) < 0.5) return null;
  return scaled;
}

function fmtPair(dx, dy, needSpaceBeforeFirst) {
  const first = dx < 0 ? `${dx}` : needSpaceBeforeFirst ? ` ${dx}` : `${dx}`;
  const second = dy < 0 ? `${dy}` : ` ${dy}`;
  return `${first}${second}`;
}

function encodeSubpaths(loops) {
  // Sort subpaths top-left to bottom-right for deterministic & compressible order
  const withBounds = loops.map((pts) => {
    let minX = VIEWBOX_SIZE;
    let minY = VIEWBOX_SIZE;
    for (const [x, y] of pts) {
      if (y < minY || (y === minY && x < minX)) {
        minY = y;
        minX = x;
      }
    }
    return { pts, minX, minY };
  });
  withBounds.sort((a, b) => a.minY - b.minY || a.minX - b.minX);

  let out = '';
  let prevStartX = 0;
  let prevStartY = 0;

  for (const { pts } of withBounds) {
    const start = pts[0];
    const mdx = start[0] - prevStartX;
    const mdy = start[1] - prevStartY;
    out += `m${fmtPair(mdx, mdy, false)}`;

    let cx = start[0];
    let cy = start[1];
    let lastCmd = 'm';

    for (let i = 1; i < pts.length; i += 1) {
      const [nx, ny] = pts[i];
      const dx = nx - cx;
      const dy = ny - cy;
      if (dx === 0 && dy === 0) continue;
      if (dy === 0) {
        out += `h${dx}`;
        lastCmd = 'h';
      } else if (dx === 0) {
        out += `v${dy}`;
        lastCmd = 'v';
      } else if (lastCmd === 'l') {
        out += fmtPair(dx, dy, true);
      } else {
        out += `l${fmtPair(dx, dy, false)}`;
        lastCmd = 'l';
      }
      cx = nx;
      cy = ny;
    }
    out += 'z';
    prevStartX = start[0];
    prevStartY = start[1];
  }
  return out;
}

function vectorizeBinaryAdaptive(binary, baseEps, baseMinArea) {
  const loops = traceContours(binary, NORM_SIZE).map((pts) => ({
    pts,
    area: Math.abs(signedArea(pts)),
  }));

  const schedule = [
    [baseEps, baseMinArea],
    [1.8, Math.max(baseMinArea, 40)],
    [2.0, Math.max(baseMinArea, 48)],
    [2.3, Math.max(baseMinArea, 56)],
    [2.6, Math.max(baseMinArea, 68)],
    [3.0, Math.max(baseMinArea, 80)],
    [3.5, Math.max(baseMinArea, 96)],
    [4.2, Math.max(baseMinArea, 120)],
  ];

  let bestUnderHardCap = null;
  let lastAttempt = null;

  for (const [eps, minArea] of schedule) {
    const cleaned = [];
    for (const loop of loops) {
      if (loop.area < minArea) continue;
      const simp = simplifyClosedLoop(loop.pts, eps);
      const quant = quantizeAndCleanLoop(simp);
      if (quant) cleaned.push(quant);
    }
    if (cleaned.length === 0) continue;
    const pathD = encodeSubpaths(cleaned);
    const metrics = measurePathMetrics(pathD);
    lastAttempt = { pathD, metrics, eps, minArea, subpathCount: cleaned.length };

    if (metrics.gzD <= TARGET_GZIP_PATH_BYTES && metrics.rawSvg <= MAX_RAW_SVG_BYTES) {
      return lastAttempt;
    }
    if (
      !bestUnderHardCap &&
      metrics.gzD <= MAX_GZIP_PATH_BYTES &&
      metrics.rawSvg <= MAX_RAW_SVG_BYTES
    ) {
      bestUnderHardCap = lastAttempt;
    }
  }

  if (bestUnderHardCap) return bestUnderHardCap;
  throw new Error(
    `Could not fit icon inside byte budget (last: gzD=${lastAttempt?.metrics.gzD ?? '?'} B, rawSvg=${lastAttempt?.metrics.rawSvg ?? '?'} B)`,
  );
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderContactSheet(items, outPngPath, cols = 3) {
  mkdirSync(dirname(outPngPath), { recursive: true });
  const cellW = 196;
  const cellH = 190;
  const pad = 20;
  const actualCols = Math.min(cols, Math.max(1, items.length));
  const rows = Math.ceil(items.length / actualCols);
  const width = pad * 2 + actualCols * cellW + (actualCols - 1) * 14;
  const height = pad * 2 + rows * cellH + (rows - 1) * 14;

  const cards = items.map((item, idx) => {
    const col = idx % actualCols;
    const row = Math.floor(idx / actualCols);
    const cx = pad + col * (cellW + 14);
    const cy = pad + row * (cellH + 14);
    const color =
      item.color ?? (idx % 3 === 0 ? '#DBA038' : idx % 3 === 1 ? '#E8EEF5' : '#5CD0E3');
    const badgeStroke = item.metrics.gzD > MAX_GZIP_PATH_BYTES ? '#D44E4A' : '#182233';
    const label = `${item.id}`;
    const sizeText = `${item.metrics.gzD}B gz · ${item.metrics.rawSvg}B raw`;
    return [
      `<g transform="translate(${cx},${cy})">`,
      `  <rect width="${cellW}" height="${cellH}" rx="10" fill="#0A0E17" stroke="${badgeStroke}" stroke-width="1"/>`,
      `  <g transform="translate(${(cellW - 96) / 2},14)" fill="${color}" fill-rule="evenodd">`,
      `    <path d="${escapeXml(item.pathD)}"/>`,
      `  </g>`,
      `  <g transform="translate(${(cellW - 28) / 2},118) scale(${28 / 96})" fill="${color}" fill-rule="evenodd">`,
      `    <path d="${escapeXml(item.pathD)}"/>`,
      `  </g>`,
      `  <text x="${cellW / 2}" y="162" text-anchor="middle" fill="#E8EEF5" font-family="monospace" font-size="11">${escapeXml(label)}</text>`,
      `  <text x="${cellW / 2}" y="178" text-anchor="middle" fill="#7C8CA3" font-family="monospace" font-size="10">${escapeXml(sizeText)}</text>`,
      `</g>`,
    ].join('\n');
  });

  const sheetSvg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="${width}" height="${height}" fill="#030508"/>`,
    cards.join('\n'),
    `</svg>`,
  ].join('\n');

  const tmpSvgPath = `${outPngPath}.tmp.svg`;
  const resvg = resolveBin('resvg', ['/opt/homebrew/bin/resvg']);
  writeFileSync(tmpSvgPath, sheetSvg, 'utf8');
  try {
    execFileSync(resvg, [tmpSvgPath, outPngPath], { stdio: 'inherit' });
  } finally {
    if (existsSync(tmpSvgPath)) unlinkSync(tmpSvgPath);
  }
}

function extractPathDFromSvg(raw) {
  const match = raw.match(/<path\b[^>]*\s+d\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  return match ? (match[1] ?? match[2] ?? '').trim() : null;
}

function runImportSvgDir(opts) {
  const dir = resolve(opts.importSvgDir);
  if (!existsSync(dir)) throw new Error(`SVG dir not found: ${dir}`);
  const files = readdirSync(dir)
    .filter((f) => extname(f).toLowerCase() === '.svg' && !f.endsWith('-preview.svg'))
    .sort(asciiCompare);
  if (files.length === 0) throw new Error(`No .svg files found in ${dir}`);

  const jsonPath = opts.writeJson ? resolve(opts.writeJson) : null;
  const map = jsonPath ? readJsonMap(jsonPath) : {};
  const items = [];

  for (const file of files) {
    const id = basename(file, '.svg');
    assertSafeId(id);
    const raw = readFileSync(join(dir, file), 'utf8');
    if (!/<svg\b[^>]*\bviewBox\s*=\s*["']0 0 96 96["']/i.test(raw)) {
      throw new Error(`[${id}] Expected viewBox="0 0 96 96" in ${file}`);
    }
    const pathD = extractPathDFromSvg(raw);
    if (!pathD) throw new Error(`[${id}] Could not extract <path d="..."> from ${file}`);
    const metrics = validatePathD(id, pathD);
    if (!opts.force && Object.hasOwn(map, id) && map[id] !== pathD) {
      throw new Error(`[${id}] Already exists in ${jsonPath}; pass --force to overwrite`);
    }
    map[id] = pathD;
    items.push({ id, pathD, metrics });
    console.log(
      `IMPORT ${id.padEnd(18)} gzD=${String(metrics.gzD).padStart(4)}B  rawSvg=${String(metrics.rawSvg).padStart(4)}B  gzSvg=${String(metrics.gzSvg).padStart(4)}B`,
    );
  }

  if (jsonPath) {
    const total = writeSortedJsonMap(jsonPath, map);
    console.log(`Wrote ${total} icon path(s) -> ${opts.writeJson}`);
  }
  if (opts.contactSheet) {
    renderContactSheet(items, resolve(opts.contactSheet), opts.cols);
    console.log(`Rendered contact sheet -> ${opts.contactSheet}`);
  }
}

function runRenderJson(opts) {
  const jsonPath = resolve(opts.renderJson);
  const map = readJsonMap(jsonPath);
  const ids = opts.ids && opts.ids.length > 0 ? opts.ids : Object.keys(map).sort(asciiCompare);
  const items = ids.map((id) => {
    const pathD = Object.hasOwn(map, id) ? map[id] : undefined;
    if (!pathD) throw new Error(`ID not found in ${jsonPath}: ${id}`);
    return { id, pathD, metrics: validatePathD(id, pathD) };
  });
  if (!opts.contactSheet) throw new Error('--render-json requires --contact-sheet <png>');
  renderContactSheet(items, resolve(opts.contactSheet), opts.cols);
  const totalGz = items.reduce((s, it) => s + it.metrics.gzD, 0);
  const maxGz = Math.max(...items.map((it) => it.metrics.gzD));
  const minGz = Math.min(...items.map((it) => it.metrics.gzD));
  console.log(
    `Rendered ${items.length} icon(s) -> ${opts.contactSheet} (minGz=${minGz}B, maxGz=${maxGz}B, sumGz=${(totalGz / 1024).toFixed(1)}KB)`,
  );
}

function runVectorizeSheet(opts) {
  if (!opts.ids || opts.ids.length === 0) {
    throw new Error('--sheet requires --ids id1,id2,...');
  }
  const maxCells = opts.cols * opts.rows;
  if (opts.ids.length > maxCells) {
    throw new Error(`Too many IDs (${opts.ids.length}) for ${opts.cols}x${opts.rows} sheet`);
  }
  const sheetPath = resolve(opts.sheet);
  const outDir = opts.outDir ? resolve(opts.outDir) : null;

  const { width, height } = probeImageSize(sheetPath);
  const cellW = Math.floor(width / opts.cols);
  const cellH = Math.floor(height / opts.rows);
  const trimX = Math.floor(cellW * opts.trimPct);
  const trimY = Math.floor(cellH * opts.trimPct);
  const cropW = cellW - trimX * 2;
  const cropH = cellH - trimY * 2;

  const jsonPath = opts.writeJson ? resolve(opts.writeJson) : null;
  const map = jsonPath ? readJsonMap(jsonPath) : {};
  const pendingWrites = [];
  const items = [];
  const failures = [];

  for (let idx = 0; idx < opts.ids.length; idx += 1) {
    const id = opts.ids[idx];
    const col = idx % opts.cols;
    const row = Math.floor(idx / opts.cols);
    const x = col * cellW + trimX;
    const y = row * cellH + trimY;

    try {
      const gray = extractCellGray(sheetPath, x, y, cropW, cropH);
      const { binary, edgeInk } = normalizeCellTo320(gray, cropW, cropH, opts.threshold, opts.padPct);
      if (edgeInk > 12 && !opts.allowEdgeTouch) {
        throw new Error(`EDGE_CLIP: ${edgeInk} dark pixels touch outer 2px border of cell ${idx + 1}`);
      }
      const { pathD, metrics, eps, minArea, subpathCount } = vectorizeBinaryAdaptive(
        binary,
        opts.eps,
        opts.minArea,
      );
      validatePathD(id, pathD);

      if (jsonPath && !opts.force && Object.hasOwn(map, id) && map[id] !== pathD) {
        throw new Error(`Already exists in ${jsonPath}; pass --force to overwrite`);
      }
      if (outDir) {
        pendingWrites.push({ path: safeJoinOut(outDir, `${id}.svg`), content: buildSvgString(pathD) });
      }
      map[id] = pathD;
      items.push({ id, pathD, metrics });
      const edgeWarn = edgeInk > 0 ? ` [edgeInk=${edgeInk}]` : '';
      console.log(
        `OK ${id.padEnd(18)} gzD=${String(metrics.gzD).padStart(4)}B  rawSvg=${String(metrics.rawSvg).padStart(4)}B  eps=${eps} minA=${minArea} paths=${subpathCount}${edgeWarn}`,
      );
    } catch (err) {
      failures.push(`[${id}] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (failures.length > 0) {
    console.error('Vectorization FAILED:');
    for (const msg of failures) console.error(`  - ${msg}`);
    process.exit(1);
  }

  if (outDir && pendingWrites.length > 0) {
    mkdirSync(outDir, { recursive: true });
    for (const w of pendingWrites) writeFileSync(w.path, w.content, 'utf8');
  }

  if (jsonPath) {
    const total = writeSortedJsonMap(jsonPath, map);
    console.log(`Merged ${items.length} icon(s), total=${total} -> ${opts.writeJson}`);
  }
  if (opts.contactSheet) {
    renderContactSheet(items, resolve(opts.contactSheet), opts.cols);
    console.log(`Rendered contact sheet -> ${opts.contactSheet}`);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.importSvgDir) {
    runImportSvgDir(opts);
  } else if (opts.renderJson) {
    runRenderJson(opts);
  } else if (opts.sheet) {
    runVectorizeSheet(opts);
  } else {
    throw new Error('Specify one of: --import-svg-dir, --sheet, or --render-json');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
