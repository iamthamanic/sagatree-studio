/**
 * generate-terra-cona-thumbnails — Reproducible studio thumbnail renderer for all 54 unique
 * Terra Cona Meshopt `game` GLBs -> `public/terra-cona/terra-cona-thumbs/<assetId>.webp`.
 * Also writes an optional 9×6 contact sheet if `--contact-sheet <path>` is passed.
 *
 * Usage:
 *   node scripts/generate-terra-cona-thumbnails.mjs [--contact-sheet /path/to/sheet.png]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { chromium } from 'playwright';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'terra-cona', 'terra-cona-thumbs');
const jiti = createJiti(import.meta.url, { esmResolve: true });
const world = await jiti.import(path.join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const assets = world.TERRA_CONA_ASSET_CATALOG;

const sheetFlagIdx = process.argv.indexOf('--contact-sheet');
const contactSheetPath = sheetFlagIdx >= 0 ? process.argv[sheetFlagIdx + 1] : null;

const THUMB_SIZE = 192;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      if (reqUrl === '/' || reqUrl === '/render.html') {
        const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<script type="importmap">
{
  "imports": {
    "three": "/nm/three/build/three.module.js",
    "three/addons/": "/nm/three/examples/jsm/"
  }
}
</script>
<style>html,body{margin:0;background:#1E293B;overflow:hidden;}</style>
</head>
<body>
<canvas id="c" width="${THUMB_SIZE}" height="${THUMB_SIZE}"></canvas>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setSize(${THUMB_SIZE}, ${THUMB_SIZE}, false);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1E293B');

// Soft studio floor disc for visual grounding
const floorGeo = new THREE.CircleGeometry(1.65, 32);
floorGeo.rotateX(-Math.PI / 2);
const floorMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.96, metalness: 0.0 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.position.y = -0.004;
scene.add(floor);

// Studio 3-point lighting: crisp warm key + cool fill + soft rim + hemisphere
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.95));
const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
keyLight.position.set(4.5, 6.2, 5.2);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
fillLight.position.set(-4.5, 2.6, 3.0);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xfde68a, 0.65);
rimLight.position.set(-2.5, 3.5, -5.0);
scene.add(rimLight);

const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function dequantizeGeometryToFloat32(geometry) {
  for (const key of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(key);
    if (!attr || !('array' in attr)) continue;
    if (attr.array instanceof Float32Array && !attr.normalized) continue;
    const out = new Float32Array(attr.count * attr.itemSize);
    for (let i = 0; i < attr.count; i += 1) {
      if (attr.itemSize >= 1) out[i * attr.itemSize] = attr.getX(i);
      if (attr.itemSize >= 2) out[i * attr.itemSize + 1] = attr.getY(i);
      if (attr.itemSize >= 3) out[i * attr.itemSize + 2] = attr.getZ(i);
      if (attr.itemSize >= 4) out[i * attr.itemSize + 3] = attr.getW(i);
    }
    geometry.setAttribute(key, new THREE.BufferAttribute(out, attr.itemSize, false));
  }
}

window.__renderThumb = async (url) => {
  const gltf = await loader.loadAsync(url);
  const group = new THREE.Group();
  const geos = [];
  const mats = [];
  const texs = new Set();
  gltf.scene.updateWorldMatrix(true, true);
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry.clone();
    dequantizeGeometryToFloat32(geo);
    geo.applyMatrix4(obj.matrixWorld);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const mat = rawMat ? rawMat.clone() : new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
    if (mat instanceof THREE.MeshStandardMaterial) {
      mat.side = THREE.DoubleSide;
      mat.roughness = Math.max(0.58, Math.min(0.95, mat.roughness));
      if (mat.map) texs.add(mat.map);
      if (mat.normalMap) texs.add(mat.normalMap);
      if (mat.roughnessMap) texs.add(mat.roughnessMap);
      if (mat.metalnessMap) texs.add(mat.metalnessMap);
    }
    geos.push(geo);
    mats.push(mat);
    group.add(new THREE.Mesh(geo, mat));
  });

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const s = 1.9 / maxDim;
  group.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  group.scale.setScalar(s);

  const normBox = new THREE.Box3().setFromObject(group);
  const normSize = new THREE.Vector3();
  const normCenter = new THREE.Vector3();
  normBox.getSize(normSize);
  normBox.getCenter(normCenter);
  const sphereR = Math.max(0.55, Math.hypot(normSize.x, normSize.y, normSize.z) * 0.5);
  const dist = sphereR / Math.sin(THREE.MathUtils.degToRad(34 * 0.5)) * 1.06;

  // Classic crisp 3/4 isometric studio view
  const yaw = THREE.MathUtils.degToRad(38);
  const pitch = THREE.MathUtils.degToRad(26);
  camera.position.set(
    normCenter.x + Math.cos(pitch) * Math.sin(yaw) * dist,
    normCenter.y + Math.sin(pitch) * dist,
    normCenter.z + Math.cos(pitch) * Math.cos(yaw) * dist,
  );
  camera.lookAt(normCenter);

  scene.add(group);
  renderer.render(scene, camera);
  const dataUrl = canvas.toDataURL('image/webp', 0.88);
  scene.remove(group);

  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of texs) t.dispose();
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry?.dispose?.();
    const m = obj.material;
    if (Array.isArray(m)) m.forEach((x) => x?.dispose?.());
    else m?.dispose?.();
  });
  return { dataUrl, size: [normSize.x, normSize.y, normSize.z] };
};
window.__ready = true;
</script>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      let decodedUrl = '';
      try {
        decodedUrl = decodeURIComponent(reqUrl);
      } catch {
        res.writeHead(400);
        res.end('Bad request');
        return;
      }
      const isNm = decodedUrl.startsWith('/nm/');
      const baseDir = path.resolve(root, isNm ? 'node_modules' : 'public');
      const relPart = (isNm ? decodedUrl.slice(4) : decodedUrl).replace(/^\/+/, '');
      const filePath = path.resolve(baseDir, relPart);
      if (
        !filePath.startsWith(baseDir + path.sep) ||
        !fs.existsSync(filePath) ||
        fs.statSync(filePath).isDirectory()
      ) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isValidWebp(buf) {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

fs.mkdirSync(outDir, { recursive: true });
const { server, port } = await startServer();
const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

try {
  const page = await browser.newPage({ viewport: { width: THUMB_SIZE, height: THUMB_SIZE } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[browser]', msg.text());
  });
  await page.goto(`http://127.0.0.1:${port}/render.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20_000 });

  const thumbs = [];
  for (let i = 0; i < assets.length; i += 1) {
    const def = assets[i];
    try {
      const { dataUrl } = await page.evaluate((u) => window.__renderThumb(u), def.gameUrl);
      const prefix = 'data:image/webp;base64,';
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) {
        throw new Error(`Expected WebP data URL for ${def.id}, got ${String(dataUrl).slice(0, 32)}`);
      }
      const buf = Buffer.from(dataUrl.slice(prefix.length), 'base64');
      if (!isValidWebp(buf)) {
        throw new Error(`Invalid RIFF/WEBP header for ${def.id}`);
      }
      if (buf.length < 1000) {
        throw new Error(`Thumbnail too small for ${def.id}: ${buf.length} bytes`);
      }
      const outPath = path.join(outDir, `${def.id}.webp`);
      const tmpPath = `${outPath}.tmp`;
      fs.writeFileSync(tmpPath, buf);
      fs.renameSync(tmpPath, outPath);
      thumbs.push({ id: def.id, labelDe: def.labelDe, dataUrl, bytes: buf.length });
      console.log(`[${String(i + 1).padStart(2, '0')}/${assets.length}] ${def.id}.webp (${buf.length} B)`);
    } catch (err) {
      throw new Error(`Thumbnail generation failed for ${def.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (contactSheetPath) {
    fs.mkdirSync(path.dirname(contactSheetPath), { recursive: true });
    await page.setViewportSize({ width: 9 * 144, height: 6 * 168 });
    await page.setContent(`<!doctype html><html><body style="margin:0;padding:8px;background:#0F172A;font-family:sans-serif;color:#E2E8F0;display:grid;grid-template-columns:repeat(9,1fr);gap:6px;">
      ${thumbs
        .map(
          (t) =>
            `<div style="background:#1E293B;border:1px solid #334155;border-radius:8px;padding:4px;text-align:center;">
              <img src="${t.dataUrl}" style="width:128px;height:128px;border-radius:4px;display:block;margin:0 auto;" />
              <div style="font-size:9px;margin-top:3px;line-height:1.2;height:22px;overflow:hidden;">${escapeHtml(t.labelDe)}</div>
            </div>`,
        )
        .join('')}
    </body></html>`);
    await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll('img')];
      await Promise.all(imgs.map((img) => img.decode()));
    });
    await page.screenshot({ path: contactSheetPath, fullPage: true });
    console.log(`WROTE contact sheet: ${contactSheetPath}`);
  }

  console.log(`DONE: generated ${thumbs.length} unique WebP thumbnails in ${outDir}`);
} finally {
  await browser.close();
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(() => resolve()));
}
