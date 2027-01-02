#!/usr/bin/env node
/**
 * capture-cc14-solavis-pilot.mjs — Renders real Solavis WebGL Live-3D proof screenshots
 * (480x480 exact, 0.0% stretch) for CC-14 v2 pilot heroes (mira-kelisan, oren-vandark)
 * using headless Playwright Chromium + SwiftShader WebGL and the REAL Solavis engine modules.
 *
 * Output: /tmp/cc14-aaa-all4/solavis/{mira,oren}_solavis_{front,34,blink,jaw}.png
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const WORK_DIR = '/tmp/cc14-aaa-all4';
const OUT_DIR = path.join(WORK_DIR, 'solavis');
const PORT = 4179;
const TMP_HTML = path.join(ROOT, '.cc14-pilot-capture.html');

const HERO_CONFIGS = [
  {
    key: 'mira',
    slug: 'mira-kelisan',
    variant: 'feminine',
    species: 'sd_species_elf',
    skinHex: '#E0AF92',
    lashHex: '#5E402E',
    hairUrl: '/assets/avatars/showcase/traits/hair/mira-hair/feminine.glb',
    vrmUrl: '/assets/avatars/species/sagatree-master-feminine-v1.vrm',
    deltaUrl: '/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json',
    albedoUrl: '/assets/avatars/species/hero-faces/mira-kelisan-face-albedo.webp',
  },
  {
    key: 'oren',
    slug: 'oren-vandark',
    variant: 'masculine',
    species: null,
    skinHex: '#DEA98B',
    lashHex: '#4B3528',
    hairUrl: '/assets/avatars/showcase/traits/hair/oren-hair/masculine.glb',
    vrmUrl: '/assets/avatars/species/sagatree-master-masculine-v1.vrm',
    deltaUrl: '/assets/avatars/species/hero-faces/oren-vandark-face-delta.json',
    albedoUrl: '/assets/avatars/species/hero-faces/oren-vandark-face-albedo.webp',
  },
];

const HARNESS_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#12151a;overflow:hidden;}</style></head>
<body>
<canvas id="c" width="480" height="480"></canvas>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import {
  SolavisEngine,
  SolavisHeroFaceController,
  createSolavisNeutralStudioIbl,
  getSolavisHeroEyeProfile,
} from '/src/infrastructure/solavis-engine/index.ts';
import {
  EYE_LEFT_UV_CENTER,
  EYE_RIGHT_UV_CENTER,
  EYE_SIZE,
  drawEyeTexture,
} from '/src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts';

const HAIR_MORPH_PREFIXES = ['sd_species_', 'sd_face_preset_', 'sd_body_headSize', 'sd_face_forehead', 'sd_face_headDepth'];

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(new Error('Failed image load: ' + url));
    img.src = url;
  });
}

function makeSkinCompositeTex(skinHex, overlayImg) {
  const cv = document.createElement('canvas');
  cv.width = 2048;
  cv.height = 2048;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.drawImage(overlayImg, 0, 0, 2048, 2048);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeEyeTex(center, irisHex, profile) {
  const cv = document.createElement('canvas');
  cv.width = EYE_SIZE;
  cv.height = EYE_SIZE;
  const ctx = cv.getContext('2d');
  drawEyeTexture(ctx, center.u, center.v, irisHex, 'normal', profile.scleraHex, 0, profile);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applyMorphs(obj, species, faceDict, extraArkit) {
  const dict = obj.morphTargetDictionary;
  const inf = obj.morphTargetInfluences;
  if (!dict || !inf) return;
  for (let i = 0; i < inf.length; i += 1) inf[i] = 0;
  if (species && species in dict) inf[dict[species]] = 1;
  for (const [k, v] of Object.entries(faceDict || {})) {
    const val = Number(v) || 0;
    const kn = val >= 0 ? 'sd_face_' + k : 'sd_face_' + k + '_neg';
    if (kn in dict) inf[dict[kn]] = Math.abs(val);
  }
  for (const [k, v] of Object.entries(extraArkit || {})) {
    if (k in dict) inf[dict[k]] = Number(v) || 0;
  }
}

function applyHairMorphs(obj, species, faceDict) {
  const dict = obj.morphTargetDictionary;
  const inf = obj.morphTargetInfluences;
  if (!dict || !inf) return;
  for (let i = 0; i < inf.length; i += 1) inf[i] = 0;
  for (const [name, idx] of Object.entries(dict)) {
    if (!HAIR_MORPH_PREFIXES.some((p) => name.startsWith(p))) continue;
    if (species && name === species) inf[idx] = 1;
    else if (name.startsWith('sd_face_')) {
      for (const [k, v] of Object.entries(faceDict || {})) {
        const val = Number(v) || 0;
        const expected = val >= 0 ? 'sd_face_' + k : 'sd_face_' + k + '_neg';
        if (name === expected) inf[idx] = Math.abs(val);
      }
    }
  }
}

window.__captureHero = async (cfg, framing, deltaPayload) => {
  const canvas = document.getElementById('c');
  const engine = new SolavisEngine({
    canvas,
    qualityTier: 'high',
    forceQualityTier: true,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    toneMappingExposure: 1.05,
    maxPixelRatio: 1,
  });
  const renderer = engine.renderer;
  renderer.setSize(480, 480, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#25282E');
  const ibl = createSolavisNeutralStudioIbl(renderer, scene, 0.48);

  const target = new THREE.Vector3(framing.headTargetGl[0], framing.headTargetGl[1], framing.headTargetGl[2]);
  const hemi = new THREE.HemisphereLight('#FFF8F2', '#6B5C54', 1.15);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#FFF5EB', 1.55);
  key.position.set(target.x + 0.62, target.y + 0.36, target.z + 0.95);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#E8F0FF', 1.10);
  fill.position.set(target.x - 1.05, target.y + 0.22, target.z + 0.65);
  scene.add(fill);
  const rim = new THREE.DirectionalLight('#FFF8F2', 0.95);
  rim.position.set(target.x + 0.05, target.y + 0.56, target.z - 0.85);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(framing.fovDeg, 1, 0.02, 25);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => new VRMLoaderPlugin(parser));

  const gltf = await loader.loadAsync(cfg.vrmUrl);
  const vrm = gltf.userData.vrm;
  const root = vrm ? vrm.scene : gltf.scene;
  scene.add(root);

  const faceDict = deltaPayload.solvedFaceMorphs || {};
  const skinOverlay = await loadImg(cfg.albedoUrl);
  const skinTex = makeSkinCompositeTex(cfg.skinHex, skinOverlay);
  const eyeProfile = getSolavisHeroEyeProfile(cfg.slug);
  const eyeLeftTex = makeEyeTex(EYE_LEFT_UV_CENTER, eyeProfile.irisHex, eyeProfile);
  const eyeRightTex = makeEyeTex(EYE_RIGHT_UV_CENTER, eyeProfile.irisHex, eyeProfile);

  const morphMeshes = [];
  let skinMat = null;
  const eyeMats = [];
  let headBone = null;

  root.traverse((obj) => {
    if (obj.isBone && obj.name.toLowerCase() === 'head' && !headBone) headBone = obj;
    if (!obj.isMesh) return;
    const oname = (obj.name || '').toLowerCase();
    const mname = ((obj.material && !Array.isArray(obj.material) ? obj.material.name : '') || '').toLowerCase();
    const isSelino = cfg.key === 'selino';
    if (oname.includes('underwear') || (!isSelino && (oname.includes('orc_tusks') || mname.includes('tusk')))) {
      obj.visible = false;
      return;
    }
    morphMeshes.push(obj);
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;
    const phys = new THREE.MeshPhysicalMaterial({
      name: mat.name,
      color: new THREE.Color('#FFFFFF'),
      roughness: 0.56,
      metalness: 0,
      side: mat.side,
    });
    if (mname.includes('skin')) {
      phys.map = skinTex;
      skinMat = phys;
      obj.material = phys;
    } else if (mname.includes('lips')) {
      phys.map = skinTex;
      phys.roughness = 0.46;
      obj.material = phys;
    } else if (mname.includes('eye_left')) {
      phys.map = eyeLeftTex;
      phys.roughness = 0.04;
      phys.clearcoat = 1.0;
      phys.clearcoatRoughness = 0.03;
      phys.envMapIntensity = 0.42;
      eyeMats.push(phys);
      obj.material = phys;
    } else if (mname.includes('eye_right')) {
      phys.map = eyeRightTex;
      phys.roughness = 0.04;
      phys.clearcoat = 1.0;
      phys.clearcoatRoughness = 0.03;
      phys.envMapIntensity = 0.42;
      eyeMats.push(phys);
      obj.material = phys;
    } else if (mname.includes('teeth')) {
      phys.color = new THREE.Color('#EAE5DC');
      phys.roughness = 0.24;
      obj.material = phys;
    } else if (mname.includes('tongue')) {
      phys.color = new THREE.Color('#9A5656');
      phys.roughness = 0.42;
      obj.material = phys;
    } else if (mname.includes('eyelash')) {
      mat.color = new THREE.Color(cfg.lashHex);
      mat.roughness = 0.72;
      mat.needsUpdate = true;
    }
  });

  // Apply morphs FIRST so companion/base caches match neutral hero pose
  for (const m of morphMeshes) applyMorphs(m, cfg.species, faceDict, {});

  // Bind REAL SolavisHeroFaceController using getRawBoneNode (matches avatar-creator-shader-runtime.ts) & FAIL FAST
  const ctrl = new SolavisHeroFaceController();
  const eyeBones = vrm?.humanoid ? {
    left: vrm.humanoid.getRawBoneNode('leftEye'),
    right: vrm.humanoid.getRawBoneNode('rightEye'),
  } : undefined;
  if (!eyeBones?.left || !eyeBones?.right) {
    throw new Error('Missing raw eye bones for ' + cfg.key);
  }
  ctrl.bind(root, eyeBones);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout loading delta JSON for ' + cfg.key)), 10000);
    ctrl.applyUrl(cfg.deltaUrl, () => { clearTimeout(timer); resolve(); });
  });
  // Poll for async 2K normal & ORM texture decode — FAIL FAST on timeout
  const t0 = performance.now();
  while (performance.now() - t0 < 10000) {
    if (skinMat && skinMat.normalMap && skinMat.roughnessMap) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!skinMat || !skinMat.normalMap || !skinMat.roughnessMap) {
    throw new Error('Missing decoded 2K normal/roughness map for ' + cfg.key);
  }
  ctrl.setDetailStrength(1.0);
  ctrl.applyAaaMaterialOverrides();
  if (vrm?.update) vrm.update(1 / 60);

  // Mount real Showcase hair GLB
  const hairGltf = await loader.loadAsync(cfg.hairUrl);
  const hairRoot = hairGltf.scene;
  hairRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    applyHairMorphs(obj, cfg.species, faceDict);
    if (obj.material && !Array.isArray(obj.material)) {
      obj.material.roughness = 0.80;
      obj.material.metalness = 0.0;
      obj.material.needsUpdate = true;
    }
  });
  root.add(hairRoot);
  if (headBone) {
    const vrmBones = {};
    root.traverse((o) => { if (o.isBone) vrmBones[o.name] = o; });
    hairRoot.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) {
        o.skeleton.bones = o.skeleton.bones.map((b) => vrmBones[b.name] || b);
      }
    });
  }

  root.updateMatrixWorld(true);

  const setCam = (dist, yawDeg, pitchDeg) => {
    const ry = THREE.MathUtils.degToRad(yawDeg);
    const rx = THREE.MathUtils.degToRad(pitchDeg);
    const ox = Math.sin(ry) * Math.cos(rx) * dist;
    const oy = Math.sin(rx) * dist;
    const oz = Math.cos(ry) * Math.cos(rx) * dist;
    camera.position.set(target.x + ox, target.y + oy, target.z + oz);
    camera.lookAt(target);
  };

  const renderShot = (dist, yawDeg, pitchDeg, arkit) => {
    if (vrm?.update) vrm.update(1 / 60);
    for (const m of morphMeshes) applyMorphs(m, cfg.species, faceDict, arkit);
    root.updateMatrixWorld(true);
    setCam(dist, yawDeg, pitchDeg);
    renderer.render(scene, camera);
    return canvas.toDataURL('image/png');
  };

  const shots = {
    front: renderShot(framing.distMain, 0, 2, {}),
    '34': renderShot(framing.distMain, 42, 3, {}),
    blink: renderShot(framing.distExpr * 0.72, 0, 1.5, { eyeBlinkLeft: 1.0, eyeBlinkRight: 1.0 }),
    jaw: renderShot(framing.distExpr * 0.72, 0, 1.5, { jawOpen: 0.70 }),
  };

  const diag = {
    hasNormalMap: Boolean(skinMat?.normalMap),
    hasRoughnessMap: Boolean(skinMat?.roughnessMap),
    eyeCount: eyeMats.length,
  };
  if (!diag.hasNormalMap || !diag.hasRoughnessMap || diag.eyeCount !== 2) {
    throw new Error('Pilot verification failed for ' + cfg.key + ': ' + JSON.stringify(diag));
  }

  ctrl.dispose();
  ibl.dispose();
  engine.dispose();
  return { shots, diag };
};
</script>
</body>
</html>`;

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite server did not start at ${url} within ${timeoutMs} ms`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(TMP_HTML, HARNESS_HTML, 'utf8');
  const framings = JSON.parse(fs.readFileSync(path.join(WORK_DIR, 'pilot-v2-framing.json'), 'utf8'));

  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser = null;
  try {
    await waitForServer(`http://localhost:${PORT}/.cc14-pilot-capture.html`);
    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-sandbox',
      ],
    });
    const page = await browser.newPage({ viewport: { width: 480, height: 480 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    for (const cfg of HERO_CONFIGS) {
      await page.goto(`http://localhost:${PORT}/.cc14-pilot-capture.html`, { waitUntil: 'networkidle' });
      const deltaPayload = JSON.parse(
        fs.readFileSync(path.join(ROOT, `public/assets/avatars/species/hero-faces/${cfg.slug}-face-delta.json`), 'utf8'),
      );
      const framing = framings[cfg.key];
      if (!framing) throw new Error(`Missing framing entry for ${cfg.key}`);
      const { shots, diag } = await page.evaluate(
        ([c, f, d]) => window.__captureHero(c, f, d),
        [cfg, framing, deltaPayload],
      );
      console.log(`[solavis-pilot] ${cfg.key} diag=${JSON.stringify(diag)}`);
      for (const [tag, dataUrl] of Object.entries(shots)) {
        const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
        const buf = Buffer.from(b64, 'base64');
        if (buf.length < 4096) throw new Error(`Captured PNG too small (${buf.length} B): ${cfg.key}_${tag}`);
        const outP = path.join(OUT_DIR, `${cfg.key}_solavis_${tag}.png`);
        fs.writeFileSync(outP, buf);
        console.log(`  SAVED ${outP} (${Math.round(buf.length / 1024)} KB)`);
      }
    }
    if (errors.length > 0) {
      throw new Error(`Solavis capture console/page errors:\n${errors.join('\n')}`);
    }
  } finally {
    if (browser) await browser.close();
    vite.kill('SIGTERM');
    if (fs.existsSync(TMP_HTML)) fs.unlinkSync(TMP_HTML);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
