/**
 * impostor — Hemispherical octahedral tree impostor atlas baker & instanced renderer (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/impostor.ts
 *
 * Design:
 * - Maps the upper hemisphere (`y >= 0`) onto a regular `gridSize x gridSize` grid
 *   (including exact zenith `(0, 1, 0)` for diorama / top-down map views).
 * - `SolavisOctahedralImpostorBuilder.bake(...)` renders linear albedo+alpha and linear
 *   normal atlases directly via `target.viewport`/`target.scissor` (immune to `dpr !== 1`).
 * - Saves and restores `sourceObject` world TRS/parent/child-index and `renderer` state in `finally`.
 * - `createSolavisImpostorMaterial(...)` renders thousands of distant instances in `1`
 *   draw call per type with 3-tap barycentric blending, crown wind sway, sun/sky/backlight,
 *   fog, and optional shared `SolavisCloudShadowUniforms`.
 * - Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type { SolavisCloudShadowUniforms } from './cloud-shadows';
import {
  SOLAVIS_IMPOSTOR_FRAGMENT_SHADER,
  SOLAVIS_IMPOSTOR_VERTEX_SHADER,
  createAlphaAwareNormalBakeMaterial,
} from './impostor-shaders';

export interface SolavisOctahedralImpostorBakeOptions {
  readonly gridSize?: number;
  readonly atlasSize?: number;
  readonly padding?: number;
}

export interface SolavisOctahedralImpostorAtlas {
  readonly albedoTexture: THREE.Texture;
  readonly normalTexture: THREE.Texture;
  readonly gridSize: number;
  readonly atlasSize: number;
  readonly cellSize: number;
  readonly boundingRadius: number;
  readonly boundingCenterOffset: THREE.Vector3;
  readonly boundingHeight: number;
  isDisposed(): boolean;
  dispose(): void;
}

export interface SolavisImpostorMaterialOptions {
  /** Vector pointing TOWARD the sun (opposite sign of `shadows.ts` `lightDirection`). */
  readonly sunDirection?: readonly [number, number, number];
  readonly sunColor?: THREE.ColorRepresentation;
  readonly sunIntensity?: number;
  readonly skyColor?: THREE.ColorRepresentation;
  readonly groundColor?: THREE.ColorRepresentation;
  readonly ambientIntensity?: number;
  readonly alphaTest?: number;
  readonly windStrength?: number;
  readonly windSpeed?: number;
  readonly blendFrames?: boolean;
  readonly fogColor?: THREE.ColorRepresentation;
  readonly fogDensity?: number;
  readonly cloudShadows?: SolavisCloudShadowUniforms;
}

export interface SolavisImpostorInstancedResult {
  readonly mesh: THREE.InstancedMesh;
  readonly geometry: THREE.PlaneGeometry;
  readonly material: THREE.ShaderMaterial;
  dispose(): void;
}

function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function setNormalizedVec3(
  target: THREE.Vector3,
  tuple: readonly [number, number, number],
  fallback: readonly [number, number, number],
): void {
  const len = Math.hypot(tuple[0], tuple[1], tuple[2]);
  if (Number.isFinite(len) && len > 1e-5) {
    target.set(tuple[0] / len, tuple[1] / len, tuple[2] / len);
  } else {
    target.set(fallback[0], fallback[1], fallback[2]).normalize();
  }
}

export function encodeSolavisHemiOctahedron(
  dir: THREE.Vector3,
  out: THREE.Vector2 = new THREE.Vector2(),
): THREE.Vector2 {
  const x = dir.x;
  const y = Math.max(0, dir.y);
  const z = dir.z;
  const l1 = Math.abs(x) + y + Math.abs(z);
  if (!Number.isFinite(l1) || l1 < 1e-6) return out.set(0, 0);
  const px = x / l1;
  const pz = z / l1;
  return out.set(px + pz, px - pz);
}

export function decodeSolavisHemiOctahedron(
  u: number,
  v: number,
  out: THREE.Vector3 = new THREE.Vector3(),
): THREE.Vector3 {
  const px = 0.5 * (u + v);
  const pz = 0.5 * (u - v);
  const py = Math.max(0, 1 - Math.abs(px) - Math.abs(pz));
  out.set(px, py, pz);
  if (!Number.isFinite(out.lengthSq()) || out.lengthSq() < 1e-8) return out.set(0, 1, 0);
  return out.normalize();
}

export function computeSolavisOctahedralGridDirections(gridSize: number): THREE.Vector3[] {
  const n = Number.isFinite(gridSize) ? Math.max(4, Math.min(16, Math.round(gridSize))) : 8;
  const dirs: THREE.Vector3[] = [];
  for (let iy = 0; iy < n; iy += 1) {
    const v = (iy / (n - 1)) * 2 - 1;
    for (let ix = 0; ix < n; ix += 1) {
      const u = (ix / (n - 1)) * 2 - 1;
      dirs.push(decodeSolavisHemiOctahedron(u, v));
    }
  }
  return dirs;
}

const NORMAL_CLEAR_COLOR = new THREE.Color().setRGB(0.5, 0.5, 1.0, THREE.LinearSRGBColorSpace);

export class SolavisOctahedralImpostorBuilder {
  bake(
    renderer: THREE.WebGLRenderer,
    sourceObject: THREE.Object3D,
    options: SolavisOctahedralImpostorBakeOptions = {},
  ): SolavisOctahedralImpostorAtlas {
    const gridSize = Math.max(4, Math.min(16, Math.round(clamp(options.gridSize, 4, 16, 8))));
    const atlasSize = Math.max(256, Math.min(2048, Math.round(clamp(options.atlasSize, 256, 2048, 1024))));
    const cellSize = Math.floor(atlasSize / gridSize);
    const effectiveAtlasSize = cellSize * gridSize;
    const padding = clamp(options.padding, 0, 0.25, 0.06);

    sourceObject.updateWorldMatrix(true, true);
    const savedWorldPos = new THREE.Vector3();
    const savedWorldQuat = new THREE.Quaternion();
    const savedWorldScale = new THREE.Vector3();
    sourceObject.matrixWorld.decompose(savedWorldPos, savedWorldQuat, savedWorldScale);

    const bbox = new THREE.Box3().setFromObject(sourceObject);
    if (bbox.isEmpty()) {
      bbox.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    }
    const sphere = bbox.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(0.25, sphere.radius * (1 + padding));
    const boundingHeight = Math.max(0.5, bbox.max.y - bbox.min.y);
    const centerOffset = sphere.center.clone().sub(savedWorldPos);

    // WebGLRenderTarget writes linear RGB directly -> LinearSRGBColorSpace avoids double-linearization.
    const albedoTarget = new THREE.WebGLRenderTarget(effectiveAtlasSize, effectiveAtlasSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    albedoTarget.texture.colorSpace = THREE.LinearSRGBColorSpace;
    albedoTarget.texture.name = 'solavis-impostor-albedo-atlas';

    const normalTarget = new THREE.WebGLRenderTarget(effectiveAtlasSize, effectiveAtlasSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    normalTarget.texture.colorSpace = THREE.NoColorSpace;
    normalTarget.texture.name = 'solavis-impostor-normal-atlas';

    const bakeScene = new THREE.Scene();
    const bakePivot = new THREE.Group();
    const bakeHemi = new THREE.HemisphereLight('#FFFFFF', '#9CA3AF', 1.4);
    const bakeAmbient = new THREE.AmbientLight('#FFFFFF', 0.85);
    const bakeWhiteTex = createWhitePixelTexture();
    const savedMaterials: Array<{ readonly mesh: THREE.Mesh; readonly material: THREE.Material | THREE.Material[] }> = [];
    const tempNormalMats: THREE.Material[] = [];
    const normalMatCache = new Map<THREE.Material, THREE.ShaderMaterial>();
    bakeScene.add(bakeHemi, bakeAmbient, bakePivot);

    const orthoCam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, radius * 6);
    const dirs = computeSolavisOctahedralGridDirections(gridSize);

    const savedParent = sourceObject.parent;
    const savedChildIndex = savedParent ? savedParent.children.indexOf(sourceObject) : -1;
    const savedPos = sourceObject.position.clone();
    const savedQuat = sourceObject.quaternion.clone();
    const savedScale = sourceObject.scale.clone();
    const savedLocalMatrix = sourceObject.matrix.clone();
    const savedVisible = sourceObject.visible;
    const savedAutoUpdate = sourceObject.matrixAutoUpdate;

    const savedTarget = renderer.getRenderTarget();
    const savedCubeFace = renderer.getActiveCubeFace?.() ?? 0;
    const savedMipLevel = renderer.getActiveMipmapLevel?.() ?? 0;
    const savedClearColor = renderer.getClearColor(new THREE.Color());
    const savedClearAlpha = renderer.getClearAlpha();
    const savedAutoClear = renderer.autoClear;
    const savedToneMapping = renderer.toneMapping;
    const savedShadowEnabled = renderer.shadowMap.enabled;
    const savedClippingPlanes = renderer.clippingPlanes;
    const savedLocalClipping = renderer.localClippingEnabled;
    const savedInfoAutoReset = renderer.info.autoReset;
    const xr = renderer.xr;
    const savedXrEnabled = xr ? xr.enabled : false;

    try {
      sourceObject.matrixAutoUpdate = true;
      sourceObject.visible = true;
      bakePivot.add(sourceObject);
      // Preserve world orientation/scale when reparenting away from a transformed parent.
      sourceObject.position.copy(savedWorldPos).sub(sphere.center);
      sourceObject.quaternion.copy(savedWorldQuat);
      sourceObject.scale.copy(savedWorldScale);
      sourceObject.updateMatrixWorld(true);

      renderer.autoClear = false;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.shadowMap.enabled = false;
      renderer.clippingPlanes = [];
      renderer.localClippingEnabled = false;
      renderer.info.autoReset = false;
      if (xr) xr.enabled = false;

      const getNormalMat = (src: THREE.Material): THREE.ShaderMaterial => {
        const cached = normalMatCache.get(src);
        if (cached) return cached;
        const created = createAlphaAwareNormalBakeMaterial(src, bakeWhiteTex);
        normalMatCache.set(src, created);
        tempNormalMats.push(created);
        return created;
      };

      const swapToNormalMaterials = (): void => {
        bakePivot.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          savedMaterials.push({ mesh: obj, material: obj.material });
          obj.material = Array.isArray(obj.material)
            ? obj.material.map((m) => getNormalMat(m))
            : getNormalMat(obj.material);
        });
      };

      const restoreSourceMaterials = (): void => {
        for (const entry of savedMaterials) {
          entry.mesh.material = entry.material;
        }
        savedMaterials.length = 0;
      };

      const renderAtlas = (target: THREE.WebGLRenderTarget, useNormals: boolean): void => {
        target.viewport.set(0, 0, effectiveAtlasSize, effectiveAtlasSize);
        target.scissor.set(0, 0, effectiveAtlasSize, effectiveAtlasSize);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
        renderer.setClearColor(useNormals ? NORMAL_CLEAR_COLOR : 0x000000, 0);
        renderer.clear(true, true, false);

        if (useNormals) swapToNormalMaterials();
        bakeHemi.visible = !useNormals;
        bakeAmbient.visible = !useNormals;

        try {
          for (let iy = 0; iy < gridSize; iy += 1) {
            for (let ix = 0; ix < gridSize; ix += 1) {
              const dir = dirs[iy * gridSize + ix];
              const dist = radius * 3;
              orthoCam.position.set(dir.x * dist, dir.y * dist, dir.z * dist);
              orthoCam.up.set(0, Math.abs(dir.y) > 0.999 ? 0 : 1, Math.abs(dir.y) > 0.999 ? -1 : 0);
              orthoCam.lookAt(0, 0, 0);
              orthoCam.updateMatrixWorld(true);

              // Use renderTarget viewport/scissor directly to bypass renderer `_pixelRatio` scaling.
              const vx = ix * cellSize;
              const vy = iy * cellSize;
              target.viewport.set(vx, vy, cellSize, cellSize);
              target.scissor.set(vx, vy, cellSize, cellSize);
              renderer.setRenderTarget(target);
              renderer.clear(false, true, false);
              renderer.render(bakeScene, orthoCam);
            }
          }
        } finally {
          if (useNormals) restoreSourceMaterials();
        }
      };

      renderAtlas(albedoTarget, false);
      renderAtlas(normalTarget, true);
    } catch (err) {
      albedoTarget.dispose();
      normalTarget.dispose();
      throw err;
    } finally {
      bakePivot.remove(sourceObject);
      if (savedParent) {
        savedParent.add(sourceObject);
        if (savedChildIndex >= 0 && savedChildIndex < savedParent.children.length - 1) {
          const idx = savedParent.children.indexOf(sourceObject);
          if (idx >= 0) {
            savedParent.children.splice(idx, 1);
            savedParent.children.splice(savedChildIndex, 0, sourceObject);
          }
        }
      }
      sourceObject.position.copy(savedPos);
      sourceObject.quaternion.copy(savedQuat);
      sourceObject.scale.copy(savedScale);
      sourceObject.matrix.copy(savedLocalMatrix);
      sourceObject.visible = savedVisible;
      sourceObject.matrixAutoUpdate = savedAutoUpdate;
      sourceObject.updateMatrixWorld(true);

      for (const m of tempNormalMats) m.dispose();
      bakeWhiteTex.dispose();
      bakeHemi.dispose();
      bakeAmbient.dispose();

      renderer.setRenderTarget(savedTarget, savedCubeFace, savedMipLevel);
      renderer.setClearColor(savedClearColor, savedClearAlpha);
      renderer.autoClear = savedAutoClear;
      renderer.toneMapping = savedToneMapping;
      renderer.shadowMap.enabled = savedShadowEnabled;
      renderer.clippingPlanes = savedClippingPlanes;
      renderer.localClippingEnabled = savedLocalClipping;
      renderer.info.autoReset = savedInfoAutoReset;
      if (xr) xr.enabled = savedXrEnabled;
    }

    let disposed = false;
    return {
      albedoTexture: albedoTarget.texture,
      normalTexture: normalTarget.texture,
      gridSize,
      atlasSize: effectiveAtlasSize,
      cellSize,
      boundingRadius: radius,
      boundingCenterOffset: centerOffset,
      boundingHeight,
      isDisposed: () => disposed,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        albedoTarget.dispose();
        normalTarget.dispose();
      },
    };
  }
}

const DEFAULT_SUN_DIR: readonly [number, number, number] = [0.48, 0.78, 0.4];

function createWhitePixelTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createSolavisImpostorMaterial(
  atlas: SolavisOctahedralImpostorAtlas,
  options: SolavisImpostorMaterialOptions = {},
): THREE.ShaderMaterial {
  const sunVec = new THREE.Vector3();
  setNormalizedVec3(sunVec, options.sunDirection ?? DEFAULT_SUN_DIR, DEFAULT_SUN_DIR);
  const cs = options.cloudShadows;
  const ownedFallbackTex = cs ? null : createWhitePixelTexture();

  const material = new THREE.ShaderMaterial({
    name: 'solavis-octahedral-impostor-material',
    vertexShader: SOLAVIS_IMPOSTOR_VERTEX_SHADER,
    fragmentShader: SOLAVIS_IMPOSTOR_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    depthWrite: true,
    transparent: false,
    uniforms: {
      uAlbedoAtlas: { value: atlas.albedoTexture },
      uNormalAtlas: { value: atlas.normalTexture },
      uGridSize: { value: atlas.gridSize },
      uCellHalfTexel: { value: 0.5 / Math.max(1, atlas.cellSize) },
      uRadius: { value: atlas.boundingRadius },
      uCenterOffset: { value: atlas.boundingCenterOffset.clone() },
      uTime: { value: 0 },
      uWindStrength: { value: clamp(options.windStrength, 0, 1.5, 0.06) },
      uWindSpeed: { value: clamp(options.windSpeed, 0, 8, 1.2) },
      uBlendFrames: { value: options.blendFrames === false ? 0 : 1 },
      uAlphaTest: { value: clamp(options.alphaTest, 0.05, 0.95, 0.45) },
      uSunDirection: { value: sunVec },
      uSunColor: { value: new THREE.Color(options.sunColor ?? '#FFF2D6') },
      uSunIntensity: { value: clamp(options.sunIntensity, 0, 10, 1.8) },
      uSkyColor: { value: new THREE.Color(options.skyColor ?? '#B8D4F0') },
      uGroundColor: { value: new THREE.Color(options.groundColor ?? '#5A6150') },
      uAmbientIntensity: { value: clamp(options.ambientIntensity, 0, 4, 0.85) },
      uFogColor: { value: new THREE.Color(options.fogColor ?? '#B8C9DB') },
      uFogDensity: { value: clamp(options.fogDensity, 0, 0.1, 0) },
      uUseCloudShadows: { value: cs ? 1 : 0 },
      uCloudShadowMap: cs ? cs.uCloudShadowMap : { value: ownedFallbackTex },
      uCloudShadowOffset: cs ? cs.uCloudShadowOffset : { value: new THREE.Vector2(0, 0) },
      uCloudShadowScale: cs ? cs.uCloudShadowScale : { value: 0.0025 },
      uCloudShadowIntensity: cs ? cs.uCloudShadowIntensity : { value: 0 },
      uCloudShadowZoomFade: cs ? cs.uCloudShadowZoomFade : { value: 1 },
      uCloudShadowSoftness: cs ? cs.uCloudShadowSoftness : { value: 1 },
      uCloudShadowTint: cs ? cs.uCloudShadowTint : { value: new THREE.Color('#C8D6E8') },
    },
  });

  if (ownedFallbackTex) {
    const origDispose = material.dispose.bind(material);
    let fallbackDisposed = false;
    material.dispose = (): void => {
      if (!fallbackDisposed) {
        fallbackDisposed = true;
        ownedFallbackTex.dispose();
      }
      origDispose();
    };
  }
  return material;
}

export function updateSolavisImpostorMaterial(
  material: THREE.ShaderMaterial,
  patch: Partial<Omit<SolavisImpostorMaterialOptions, 'cloudShadows'>> & { readonly timeSec?: number },
): void {
  const u = material.uniforms;
  if (patch.timeSec !== undefined && Number.isFinite(patch.timeSec) && u.uTime) u.uTime.value = patch.timeSec;
  if (patch.sunDirection !== undefined && u.uSunDirection?.value instanceof THREE.Vector3) {
    setNormalizedVec3(u.uSunDirection.value, patch.sunDirection, DEFAULT_SUN_DIR);
  }
  if (patch.sunColor !== undefined && u.uSunColor?.value instanceof THREE.Color) u.uSunColor.value.set(patch.sunColor);
  if (patch.sunIntensity !== undefined && u.uSunIntensity) {
    u.uSunIntensity.value = clamp(patch.sunIntensity, 0, 10, u.uSunIntensity.value);
  }
  if (patch.skyColor !== undefined && u.uSkyColor?.value instanceof THREE.Color) u.uSkyColor.value.set(patch.skyColor);
  if (patch.groundColor !== undefined && u.uGroundColor?.value instanceof THREE.Color) {
    u.uGroundColor.value.set(patch.groundColor);
  }
  if (patch.ambientIntensity !== undefined && u.uAmbientIntensity) {
    u.uAmbientIntensity.value = clamp(patch.ambientIntensity, 0, 4, u.uAmbientIntensity.value);
  }
  if (patch.alphaTest !== undefined && u.uAlphaTest) u.uAlphaTest.value = clamp(patch.alphaTest, 0.05, 0.95, u.uAlphaTest.value);
  if (patch.windStrength !== undefined && u.uWindStrength) {
    u.uWindStrength.value = clamp(patch.windStrength, 0, 1.5, u.uWindStrength.value);
  }
  if (patch.windSpeed !== undefined && u.uWindSpeed) u.uWindSpeed.value = clamp(patch.windSpeed, 0, 8, u.uWindSpeed.value);
  if (patch.blendFrames !== undefined && u.uBlendFrames) u.uBlendFrames.value = patch.blendFrames ? 1 : 0;
  if (patch.fogColor !== undefined && u.uFogColor?.value instanceof THREE.Color) u.uFogColor.value.set(patch.fogColor);
  if (patch.fogDensity !== undefined && u.uFogDensity) u.uFogDensity.value = clamp(patch.fogDensity, 0, 0.1, u.uFogDensity.value);
}

export function createSolavisImpostorInstancedMesh(
  atlas: SolavisOctahedralImpostorAtlas,
  maxCount: number,
  options: SolavisImpostorMaterialOptions = {},
): SolavisImpostorInstancedResult {
  const safeCount = Math.max(1, Math.round(clamp(maxCount, 1, 200000, 1)));
  const diameter = atlas.boundingRadius * 2;
  const geometry = new THREE.PlaneGeometry(diameter, diameter, 1, 1);
  const material = createSolavisImpostorMaterial(atlas, options);
  const mesh = new THREE.InstancedMesh(geometry, material, safeCount);
  mesh.name = 'solavis-octahedral-impostor-instanced';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  let disposed = false;
  return {
    mesh,
    geometry,
    material,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
