/**
 * showcase-materials — Reversible `MeshPhysicalMaterial` showcase upgrades for Solavis Engine.
 * Location: src/infrastructure/solavis-engine/showcase-materials.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**`, zero domain-specific asset names.
 * Skipped completely in `lite` quality tier (#1552). Every upgrade records a swap entry
 * so unmount / tier switch restores the original GLB materials and disposes owned GPU assets.
 */
import * as THREE from 'three';
import type { SolavisQualityTier } from './quality';

export type SolavisShowcaseSurfaceKind = 'fabric' | 'leather' | 'metal' | 'hair' | 'default';

export interface SolavisShowcaseMaterialOptions {
  readonly classifySurface: (mat: THREE.Material) => SolavisShowcaseSurfaceKind;
  readonly qualityTier: SolavisQualityTier;
  readonly enableEmissiveAccent?: boolean;
  readonly emissiveAccentHex?: string;
  readonly emissiveAccentIntensity?: number;
  readonly emissiveAccentMatcher?: (r: number, g: number, b: number) => boolean;
}

interface SwapEntry {
  readonly mesh: THREE.Mesh;
  readonly slotIndex: number;
  readonly original: THREE.Material;
  readonly created: THREE.MeshPhysicalMaterial;
  readonly ownedTextures: THREE.Texture[];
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
  // Keep baked tangent-space normal maps pure; apply procedural weave only when unmapped.
  if (!mat.normalMap) {
    mat.normalMap = getOrCreateFabricWeaveNormalMap();
    mat.normalScale.set(0.28, 0.28);
    return;
  }
  const boost = Math.min(1.12, Math.max(mat.normalScale.x, mat.normalScale.y) * 1.08);
  mat.normalScale.set(boost, boost);
}

function createAccentEmissiveMap(
  baseMap: THREE.Texture | null,
  accentColor: THREE.Color,
  customMatcher?: (r: number, g: number, b: number) => boolean,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || !baseMap?.image) return null;
  const img = baseMap.image as { width?: number; height?: number } & CanvasImageSource;
  if ((img.width ?? 0) < 8 || (img.height ?? 0) < 8) return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const tr = accentColor.r;
  const tg = accentColor.g;
  const tb = accentColor.b;
  const outR = Math.round(Math.min(1, Math.max(0, tr)) * 255);
  const outG = Math.round(Math.min(1, Math.max(0, tg)) * 255);
  const outB = Math.round(Math.min(1, Math.max(0, tb)) * 255);
  const matcher =
    customMatcher ??
    ((r: number, g: number, b: number) => {
      const dr = r - tr;
      const dg = g - tg;
      const db = b - tb;
      return dr * dr + dg * dg + db * db < 0.09 && Math.max(r, g, b) > 0.28;
    });
  try {
    ctx.drawImage(img, 0, 0, size, size);
    const frame = ctx.getImageData(0, 0, size, size);
    const d = frame.data;
    let litPixels = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (matcher(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255)) {
        litPixels += 1;
        d[i] = outR;
        d[i + 1] = outG;
        d[i + 2] = outB;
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

export function applySolavisShowcaseMaterials(
  root: THREE.Object3D,
  options: SolavisShowcaseMaterialOptions,
): number {
  restoreSolavisShowcaseMaterials(root);
  if (options.qualityTier === 'lite') return 0;

  const isShowcaseTier = options.qualityTier === 'high';
  const accentHex = options.emissiveAccentHex ?? '#18D8D0';
  const accentColor = new THREE.Color(accentHex);
  const accentIntensity = options.emissiveAccentIntensity ?? (isShowcaseTier ? 1.65 : 1.15);
  const entries: SwapEntry[] = [];
  const matCache = new Map<
    THREE.Material,
    { mat: THREE.MeshPhysicalMaterial; owned: THREE.Texture[] }
  >();
  const accentMapCache = new Map<THREE.Texture, THREE.CanvasTexture | null>();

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
      const kind = options.classifySurface(orig);
      if (kind === 'default') continue;

      let cached = matCache.get(orig);
      if (!cached) {
        const next = new THREE.MeshPhysicalMaterial();
        const owned: THREE.Texture[] = [];
        copyStandardPropsToPhysical(orig, next);

        if (kind === 'fabric') {
          next.sheen = isShowcaseTier ? 0.12 : 0.08;
          next.sheenRoughness = 0.88;
          next.sheenColor = new THREE.Color('#6e635c');
          next.envMapIntensity = 0.48;
          next.roughness = next.roughnessMap ? Math.max(next.roughness, 0.94) : 0.86;
          if (isShowcaseTier) attachFabricWeaveDetail(next);
        } else if (kind === 'leather') {
          next.envMapIntensity = 0.78;
          next.clearcoat = 0.05;
          next.clearcoatRoughness = 0.64;
          if (!next.roughnessMap) next.roughness = 0.58;
        } else if (kind === 'metal') {
          next.envMapIntensity = isShowcaseTier ? 0.92 : 0.86;
          next.clearcoat = 0;
          if (!next.metalnessMap) next.metalness = Math.max(next.metalness, 0.78);
          next.roughness = next.roughnessMap ? Math.max(next.roughness, 0.30) : Math.max(Math.min(next.roughness, 0.42), 0.32);
          if (options.enableEmissiveAccent && next.map) {
            let accentMap = accentMapCache.get(next.map);
            if (accentMap === undefined) {
              accentMap = createAccentEmissiveMap(
                next.map,
                accentColor,
                options.emissiveAccentMatcher,
              );
              accentMapCache.set(next.map, accentMap);
            }
            if (accentMap) {
              owned.push(accentMap);
              next.emissive.copy(accentColor);
              next.emissiveMap = accentMap;
              next.emissiveIntensity = accentIntensity;
            }
          }
        } else if (kind === 'hair') {
          next.anisotropy = 0;
          next.specularIntensity = 0.22;
          next.sheen = 0.04;
          next.sheenRoughness = 0.92;
          next.sheenColor = new THREE.Color('#8e8277');
          next.envMapIntensity = 0.30;
          next.roughness = next.roughnessMap ? Math.max(next.roughness, 0.95) : 0.78;
          if (!next.metalnessMap) next.metalness = 0;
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

export function restoreSolavisShowcaseMaterials(root: THREE.Object3D): void {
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

export function disposeSolavisShowcaseMaterialResources(): void {
  if (sharedWeaveTexture) {
    sharedWeaveTexture.dispose();
    sharedWeaveTexture = null;
  }
}
