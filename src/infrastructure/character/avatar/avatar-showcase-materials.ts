/**
 * avatar-showcase-materials — Reversible `MeshPhysicalMaterial` showcase upgrades
 * for canonical hero modular clothing, leather, metal, runic crystal emissive, and Meshy hair.
 * Location: src/infrastructure/character/avatar/avatar-showcase-materials.ts
 *
 * Strictly zero React. Skipped completely in `lite` quality tier (#1552).
 * Every material upgrade captures a clean swap record so unmount / tier switch restores
 * original GLB materials and disposes all created GPU wrappers without leaks.
 */

import * as THREE from 'three';
import {
  detectMobileDeviceSignals,
  readSolavisQualityPreference,
  resolveSolavisQualityTier,
  type SolavisQualityTier,
} from '../../solavis-engine';
import { isMeshyHairMaterial } from './avatar-creator-shader-hair';

export function resolveShowcaseTierForStudio(
  controlMode: 'editor' | 'live',
): SolavisQualityTier {
  if (controlMode === 'live') return 'lite';
  return resolveSolavisQualityTier({
    requested: 'high',
    userOverride: readSolavisQualityPreference(),
    mobileDevice: detectMobileDeviceSignals(),
  });
}

type ShowcaseSurfaceKind = 'fabric' | 'leather' | 'metal' | 'hair' | 'default';

const FABRIC_RE =
  /(?:mira-petrol-coat|oren-shirt|brenna-doublet|selino-tunic|selino-coat|selino-sash|linen|tunika|cloak|coat|robe|shirt|sash)/i;
const LEATHER_RE =
  /(?:mira-corset-top|mira-belt|mira-trousers|mira-boots|oren-brigandine|oren-gloves|oren-trousers|oren-boots|brenna-trousers|brenna-boots|selino-trousers|selino-boots|selino-satchel|traveler-backpack|leather|belt|boot|glove|trouser|corset|brigandine)/i;
const METAL_RE =
  /(?:brenna-chestplate|brenna-runehammer|brenna-runegauntlet|mira-dagger|oren-shortsword|selino-amulet|chestplate|plate|sword|dagger|hammer|amulet|steel|iron|brass|gold|metal)/i;
const RUNE_CRYSTAL_RE = /brenna-runegauntlet/i;

interface SwapEntry {
  mesh: THREE.Mesh;
  slotIndex: number;
  original: THREE.Material;
  created: THREE.MeshPhysicalMaterial;
  ownedTextures: THREE.Texture[];
}

const rootSwaps = new WeakMap<THREE.Object3D, SwapEntry[]>();
let sharedWeaveTexture: THREE.DataTexture | null = null;

function getOrCreateFabricWeaveNormalMap(): THREE.DataTexture {
  if (sharedWeaveTexture) return sharedWeaveTexture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const warp = Math.sin((x / size) * Math.PI * 16);
      const weft = Math.sin((y / size) * Math.PI * 16);
      const cell = ((x >> 2) + (y >> 2)) & 1;
      const nx = Math.max(-0.4, Math.min(0.4, (cell ? warp : warp * 0.55) * 0.16));
      const ny = Math.max(-0.4, Math.min(0.4, (cell ? weft * 0.55 : weft) * 0.16));
      const nz = Math.sqrt(Math.max(0.2, 1 - nx * nx - ny * ny));
      const p = (y * size + x) * 4;
      data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[p + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sharedWeaveTexture = tex;
  return tex;
}

export function classifyShowcaseSurfaceKind(
  assetUrl: string | undefined,
  mat: THREE.Material,
): ShowcaseSurfaceKind {
  if (isMeshyHairMaterial(mat)) return 'hair';
  const name = mat.name ?? '';
  if (/lining_/i.test(name)) return 'fabric';
  if (mat instanceof THREE.MeshStandardMaterial && mat.metalness >= 0.45 && !mat.metalnessMap) {
    return 'metal';
  }
  // Check explicit material name first so straps/grips inside armor/weapon GLBs don't turn metallic.
  if (FABRIC_RE.test(name)) return 'fabric';
  if (LEATHER_RE.test(name)) return 'leather';
  if (METAL_RE.test(name)) return 'metal';
  const url = assetUrl ?? '';
  if (FABRIC_RE.test(url)) return 'fabric';
  if (LEATHER_RE.test(url)) return 'leather';
  if (METAL_RE.test(url)) return 'metal';
  return 'default';
}

function copyStandardPropsToPhysical(
  src: THREE.MeshStandardMaterial,
  dst: THREE.MeshPhysicalMaterial,
): void {
  dst.name = src.name;
  dst.color.copy(src.color);
  dst.roughness = src.roughness;
  dst.metalness = src.metalness;
  dst.map = src.map;
  dst.normalMap = src.normalMap;
  dst.normalMapType = src.normalMapType;
  dst.normalScale.copy(src.normalScale);
  dst.roughnessMap = src.roughnessMap;
  dst.metalnessMap = src.metalnessMap;
  dst.aoMap = src.aoMap;
  dst.aoMapIntensity = src.aoMapIntensity;
  dst.emissive.copy(src.emissive);
  dst.emissiveMap = src.emissiveMap;
  dst.emissiveIntensity = src.emissiveIntensity;
  dst.alphaMap = src.alphaMap;
  dst.alphaTest = src.alphaTest;
  dst.alphaHash = src.alphaHash;
  dst.transparent = src.transparent;
  dst.opacity = src.opacity;
  dst.depthWrite = src.depthWrite;
  dst.side = src.side;
  dst.flatShading = src.flatShading;
  dst.toneMapped = src.toneMapped;
  dst.fog = src.fog;
  dst.visible = src.visible;
  dst.vertexColors = src.vertexColors;
  dst.envMapIntensity = src.envMapIntensity;
  dst.userData = { ...src.userData };
}

function attachFabricWeaveDetail(mat: THREE.MeshPhysicalMaterial): void {
  // Keep baked 2K Meshy normal maps pure in tangent space; apply tileable weave normal only when unmapped.
  if (!mat.normalMap) {
    mat.normalMap = getOrCreateFabricWeaveNormalMap();
    mat.normalScale.set(0.28, 0.28);
    return;
  }
  const boost = Math.min(1.12, Math.max(mat.normalScale.x, mat.normalScale.y) * 1.08);
  mat.normalScale.set(boost, boost);
}

function createTurquoiseCrystalEmissiveMap(baseMap: THREE.Texture | null): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || !baseMap?.image) return null;
  const img = baseMap.image as { width?: number; height?: number } & CanvasImageSource;
  const w = img.width ?? 0;
  const h = img.height ?? 0;
  if (w < 8 || h < 8) return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    const frame = ctx.getImageData(0, 0, size, size);
    const d = frame.data;
    let litPixels = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255;
      const g = d[i + 1] / 255;
      const b = d[i + 2] / 255;
      const isTurquoise = g > r + 0.08 && b > r + 0.08 && g > 0.30 && b > 0.28;
      if (isTurquoise) {
        litPixels += 1;
        d[i] = 24;
        d[i + 1] = 216;
        d[i + 2] = 208;
        d[i + 3] = 255;
      } else {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 255;
      }
    }
    if (litPixels < 12) return null;
    ctx.putImageData(frame, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = baseMap.flipY;
    tex.wrapS = baseMap.wrapS;
    tex.wrapT = baseMap.wrapT;
    tex.repeat.copy(baseMap.repeat);
    tex.offset.copy(baseMap.offset);
    tex.channel = baseMap.channel;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

export function applyShowcaseMaterialsToRoot(
  root: THREE.Object3D,
  assetUrl: string | undefined,
  qualityTier: SolavisQualityTier,
): number {
  restoreShowcaseMaterialsFromRoot(root);
  if (qualityTier === 'lite') return 0;

  const isShowcaseTier = qualityTier === 'high';
  const entries: SwapEntry[] = [];
  const matCache = new Map<THREE.Material, { mat: THREE.MeshPhysicalMaterial; owned: THREE.Texture[] }>();
  const runeMapCache = new Map<THREE.Texture, THREE.CanvasTexture | null>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isArray = Array.isArray(obj.material);
    const mats = isArray ? (obj.material as THREE.Material[]) : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const orig = mats[i];
      if (!(orig instanceof THREE.MeshStandardMaterial)) continue;
      if (orig.transparent || orig.alphaTest > 0) continue;
      const ud = orig.userData as { solavisHair?: unknown; solavisOutline?: boolean } | undefined;
      if (ud?.solavisOutline || ud?.solavisHair) continue;
      const kind = classifyShowcaseSurfaceKind(assetUrl, orig);
      if (kind === 'default') continue;

      let cached = matCache.get(orig);
      if (!cached) {
        const next = new THREE.MeshPhysicalMaterial();
        const owned: THREE.Texture[] = [];
        copyStandardPropsToPhysical(orig, next);

        if (kind === 'fabric') {
          next.sheen = isShowcaseTier ? 0.45 : 0.34;
          next.sheenRoughness = 0.72;
          next.sheenColor = new THREE.Color('#efe7dc');
          next.envMapIntensity = 0.85;
          if (!next.roughnessMap) next.roughness = 0.82;
          if (isShowcaseTier) attachFabricWeaveDetail(next);
        } else if (kind === 'leather') {
          next.envMapIntensity = 0.92;
          next.clearcoat = 0.08;
          next.clearcoatRoughness = 0.56;
          if (!next.roughnessMap) next.roughness = 0.54;
        } else if (kind === 'metal') {
          next.envMapIntensity = isShowcaseTier ? 1.18 : 1.15;
          if (!next.metalnessMap) next.metalness = Math.max(next.metalness, 0.78);
          if (!next.roughnessMap) next.roughness = Math.min(next.roughness, 0.36);
          if (assetUrl && RUNE_CRYSTAL_RE.test(assetUrl) && next.map) {
            let runeMap = runeMapCache.get(next.map);
            if (runeMap === undefined) {
              runeMap = createTurquoiseCrystalEmissiveMap(next.map);
              runeMapCache.set(next.map, runeMap);
            }
            if (runeMap) {
              owned.push(runeMap);
              next.emissive.set('#18D8D0');
              next.emissiveMap = runeMap;
              next.emissiveIntensity = isShowcaseTier ? 1.65 : 1.15;
            }
          }
        } else if (kind === 'hair') {
          next.anisotropy = isShowcaseTier ? 0.55 : 0.32;
          next.anisotropyRotation = Math.PI * 0.5;
          next.sheen = 0.28;
          next.sheenRoughness = 0.62;
          next.sheenColor = new THREE.Color('#d8cab8');
          next.envMapIntensity = 0.96;
          if (!next.roughnessMap) next.roughness = 0.68;
          next.side = THREE.DoubleSide;
        }

        next.needsUpdate = true;
        cached = { mat: next, owned };
        matCache.set(orig, cached);
      }

      if (isArray) (obj.material as THREE.Material[])[i] = cached.mat;
      else obj.material = cached.mat;
      entries.push({
        mesh: obj,
        slotIndex: isArray ? i : -1,
        original: orig,
        created: cached.mat,
        ownedTextures: cached.owned,
      });
    }
  });

  if (entries.length > 0) rootSwaps.set(root, entries);
  return entries.length;
}

export function restoreShowcaseMaterialsFromRoot(root: THREE.Object3D): void {
  const entries = rootSwaps.get(root);
  if (!entries || entries.length === 0) return;
  const matsToDispose = new Set<THREE.MeshPhysicalMaterial>();
  const texToDispose = new Set<THREE.Texture>();
  for (const e of entries) {
    if (e.slotIndex >= 0 && Array.isArray(e.mesh.material)) {
      e.mesh.material[e.slotIndex] = e.original;
    } else {
      e.mesh.material = e.original;
    }
    matsToDispose.add(e.created);
    for (const t of e.ownedTextures) texToDispose.add(t);
  }
  rootSwaps.delete(root);
  for (const t of texToDispose) t.dispose();
  for (const m of matsToDispose) m.dispose();
}

export function disposeSharedShowcaseMaterialResources(): void {
  if (sharedWeaveTexture) {
    sharedWeaveTexture.dispose();
    sharedWeaveTexture = null;
  }
}
