/**
 * Apply SagaTreeMToonProfileV1 to Three.js scene/materials (no React).
 * Location: src/infrastructure/character/avatar/mtoon-style-applier.ts
 *
 * Prefers existing MToon materials; otherwise applies controlled PBR fallback.
 * Never injects custom shaders or user scripts.
 */
import * as THREE from 'three';
import {
  classifyMtoonMaterialClass,
  createSagaTreeMToonProfileV1,
  resolveMtoonPerformancePreset,
  resolveMtoonRenderPath,
  type MtoonMaterialClass,
  type MtoonPerformancePreset,
  type MtoonStyleCompatibility,
  type SagaTreeMToonProfileV1,
} from '../../../domains/character/avatar/mtoon-profile';

export interface MtoonStyleLights {
  hemisphere: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
}

function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function isMtoonMaterial(material: THREE.Material): boolean {
  const record = material as THREE.Material & {
    isMToonMaterial?: boolean;
    shadeColorFactor?: unknown;
    shadingToonyFactor?: unknown;
  };
  if (record.isMToonMaterial === true) return true;
  if ('shadeColorFactor' in record && 'shadingToonyFactor' in record) return true;
  return material.type === 'MToonMaterial';
}

/** True when albedo/baseColor map is bound — flat hex tint would crush Meshy/import textures. */
function materialHasBaseMap(material: THREE.Material): boolean {
  const record = material as THREE.Material & {
    map?: THREE.Texture | null;
    colorMap?: THREE.Texture | null;
  };
  return Boolean(record.map || record.colorMap);
}

function multiplyHex(hex: string, factor: number): THREE.Color {
  const color = new THREE.Color(hex);
  color.multiplyScalar(Math.max(0, Math.min(1, factor)));
  return color;
}

export function detectHasMtoonMaterials(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((object) => {
    if (found || !(object instanceof THREE.Mesh)) return;
    for (const material of materialsOf(object)) {
      if (isMtoonMaterial(material)) found = true;
    }
  });
  return found;
}

function configureCharacterShadowFrustum(key: THREE.DirectionalLight, mapSize: number, bias: number): void {
  if (key.shadow.mapSize.x !== mapSize || key.shadow.mapSize.y !== mapSize) {
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.map?.dispose();
    key.shadow.map = null;
  }
  key.shadow.bias = bias;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 3.5;
  key.shadow.camera.left = -1.35;
  key.shadow.camera.right = 1.35;
  key.shadow.camera.top = 2.3;
  key.shadow.camera.bottom = -0.2;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 10;
  key.shadow.camera.updateProjectionMatrix();
}

export function createMtoonStyleLights(
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
): MtoonStyleLights {
  const light = profile.light;
  const hemisphere = new THREE.HemisphereLight(
    light.hemisphereSky,
    light.hemisphereGround,
    light.hemisphereIntensity,
  );
  const key = new THREE.DirectionalLight(light.keyColor, light.keyIntensity);
  key.position.set(...light.keyPosition);
  key.castShadow = true;
  configureCharacterShadowFrustum(key, light.shadowMapSize, light.shadowBias);

  const fill = new THREE.DirectionalLight(light.fillColor, light.fillIntensity);
  fill.position.set(...light.fillPosition);

  const rim = new THREE.DirectionalLight(light.rimColor, light.rimIntensity);
  rim.position.set(...light.rimPosition);

  return { hemisphere, key, fill, rim };
}

export function applyMtoonProfileToRenderer(
  renderer: THREE.WebGLRenderer,
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
  performancePreset: MtoonPerformancePreset = resolveMtoonPerformancePreset(),
  maxPixelRatioOverride?: number,
  shadowEnabledOverride?: boolean,
): void {
  const perf = profile.performance[performancePreset];
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.light.exposure;
  renderer.shadowMap.enabled = shadowEnabledOverride ?? renderer.shadowMap.enabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dprCap =
    typeof maxPixelRatioOverride === 'number' && Number.isFinite(maxPixelRatioOverride)
      ? Math.min(perf.maxPixelRatio, maxPixelRatioOverride)
      : perf.maxPixelRatio;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Math.max(0.5, dprCap)));
}

export function applyMtoonProfileToScene(
  scene: THREE.Scene,
  lights: MtoonStyleLights,
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
  performancePreset: MtoonPerformancePreset = resolveMtoonPerformancePreset(),
  shadowMapSizeOverride?: number,
): void {
  const perf = profile.performance[performancePreset];
  const light = profile.light;
  scene.background = new THREE.Color(profile.background);
  scene.fog = new THREE.Fog(profile.background, profile.fogNear, profile.fogFar);

  lights.hemisphere.color.set(light.hemisphereSky);
  lights.hemisphere.groundColor.set(light.hemisphereGround);
  lights.hemisphere.intensity = light.hemisphereIntensity;

  lights.key.color.set(light.keyColor);
  lights.key.intensity = light.keyIntensity;
  lights.key.position.set(...light.keyPosition);
  const shadowSize =
    typeof shadowMapSizeOverride === 'number' && Number.isFinite(shadowMapSizeOverride)
      ? shadowMapSizeOverride
      : perf.shadowMapSize;
  configureCharacterShadowFrustum(lights.key, shadowSize, -0.0003);

  lights.fill.color.set(light.fillColor);
  lights.fill.intensity = light.fillIntensity * perf.rimIntensityScale;
  lights.fill.position.set(...light.fillPosition);

  lights.rim.color.set(light.rimColor);
  lights.rim.intensity = light.rimIntensity * perf.rimIntensityScale;
  lights.rim.position.set(...light.rimPosition);
}

function applyMtoonClassToMaterial(
  material: THREE.Material,
  classId: MtoonMaterialClass,
  profile: SagaTreeMToonProfileV1,
  perf: SagaTreeMToonProfileV1['performance'][MtoonPerformancePreset],
  baseColorHex?: string,
): void {
  const classProfile = profile.materials[classId];
  const outlineAllowed =
    classProfile.outlineEnabled && !profile.outline.disabledClasses.includes(classId);

  if (isMtoonMaterial(material)) {
    const mtoon = material as THREE.Material & {
      color?: THREE.Color;
      shadeColorFactor?: THREE.Color;
      shadingToonyFactor?: number;
      shadingShiftFactor?: number;
      parametricRimColorFactor?: THREE.Color;
      parametricRimFresnelPowerFactor?: number;
      outlineWidthMode?: string;
      outlineWidthFactor?: number;
      outlineColorFactor?: THREE.Color;
      needsUpdate: boolean;
    };
    const preserveMap = materialHasBaseMap(material);
    if (mtoon.color) {
      if (preserveMap) {
        // Keep albedo map visible (Three multiplies color × map).
        mtoon.color.set('#ffffff');
      } else if (baseColorHex) {
        mtoon.color.set(baseColorHex);
      }
    }
    if (mtoon.shadeColorFactor && mtoon.color) {
      mtoon.shadeColorFactor.copy(mtoon.color).multiplyScalar(classProfile.shadeColorMultiply);
    } else if (mtoon.shadeColorFactor && baseColorHex && !preserveMap) {
      mtoon.shadeColorFactor.copy(multiplyHex(baseColorHex, classProfile.shadeColorMultiply));
    }
    if (typeof mtoon.shadingToonyFactor === 'number') {
      mtoon.shadingToonyFactor = classProfile.shadingToonyFactor;
    }
    if (typeof mtoon.shadingShiftFactor === 'number') {
      mtoon.shadingShiftFactor = classProfile.shadingShiftFactor;
    }
    if (mtoon.parametricRimColorFactor) {
      mtoon.parametricRimColorFactor.set(profile.light.rimColor);
    }
    if (typeof mtoon.parametricRimFresnelPowerFactor === 'number') {
      mtoon.parametricRimFresnelPowerFactor = 2.5 + classProfile.parametricRimStrength * 2;
    }
    if (typeof mtoon.outlineWidthMode === 'string') {
      mtoon.outlineWidthMode = outlineAllowed ? profile.outline.mode : 'none';
    }
    if (typeof mtoon.outlineWidthFactor === 'number') {
      mtoon.outlineWidthFactor = outlineAllowed
        ? classProfile.outlineWidthFactor * perf.outlineWidthScale
        : 0;
    }
    if (mtoon.outlineColorFactor) {
      mtoon.outlineColorFactor.set(profile.outline.color);
    }
    mtoon.needsUpdate = true;
    return;
  }

  // Controlled PBR fallback — no custom shader injection.
  // When albedo/MR maps are present, preserve authored factors (Meshy/species PBR).
  // Only tint + override roughness/metalness for unmapped placeholder materials.
  const preserveMap = materialHasBaseMap(material);
  if ('color' in material && material.color instanceof THREE.Color) {
    if (preserveMap) {
      material.color.set('#ffffff');
    } else if (baseColorHex) {
      material.color.set(baseColorHex);
    }
  }
  if (!preserveMap) {
    if ('roughness' in material && typeof material.roughness === 'number') {
      material.roughness = classProfile.pbrRoughness;
    }
    if ('metalness' in material && typeof material.metalness === 'number') {
      material.metalness = classProfile.pbrMetalness;
    }
  }
  material.needsUpdate = true;
}

const NON_TINTABLE_FACIAL_MATERIAL_RE =
  /(?:^|[\s_-])(?:lips?|teeth|tooth|tongue|nails?|tusks?|eyelash(?:es)?|lash(?:es)?|underwear|garment)(?:$|[\s_-])/i;

function isInsideCc03Subtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('cc03-')) return true;
    cur = cur.parent;
  }
  return false;
}

function isExactSkinMaterial(materialName: string): boolean {
  const lower = materialName.trim().toLowerCase();
  if (!lower || NON_TINTABLE_FACIAL_MATERIAL_RE.test(lower)) return false;
  return lower === 'skin' || lower.includes('skin');
}

export function applyMtoonProfileToModel(input: {
  root: THREE.Object3D;
  profile?: SagaTreeMToonProfileV1;
  performancePreset?: MtoonPerformancePreset;
  isImportModel?: boolean;
  colors?: { skin?: string; hair?: string; clothing?: string; eyes?: string };
}): MtoonStyleCompatibility {
  const profile = input.profile ?? createSagaTreeMToonProfileV1();
  const perfPreset =
    input.performancePreset ??
    resolveMtoonPerformancePreset({
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
    });
  const perf = profile.performance[perfPreset];
  const hasMtoon = detectHasMtoonMaterials(input.root);
  const compatibility = resolveMtoonRenderPath({
    hasMtoonMaterials: hasMtoon,
    isImportModel: input.isImportModel,
  });

  input.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const isCc03Mesh = isInsideCc03Subtree(object);
    for (const material of materialsOf(object)) {
      const matName = material.name ?? '';
      const isNonTintableDetail = NON_TINTABLE_FACIAL_MATERIAL_RE.test(matName);
      // Classify by material name first so `Body_Base Teeth/Lips/Tongue/Nails/Tusks`
      // never match `body` and get overwritten with skin tint.
      const classId =
        matName && isNonTintableDetail
          ? classifyMtoonMaterialClass(matName, profile)
          : classifyMtoonMaterialClass(matName || object.name, profile);
      let baseColor: string | undefined;
      if (isCc03Mesh) {
        // CC-03 modular assets ship bespoke authored multi-material PBR finishes
        // (e.g. petrol robe + gold trim, burgundy skirt, obsidian suit + cyan LEDs).
        // Preserve PBR color/roughness/metalness untouched; only adjust native MToon fields if present.
        if (!isMtoonMaterial(material)) continue;
        baseColor = undefined;
      } else if (isNonTintableDetail) {
        baseColor = undefined;
      } else if (classId === 'skin') {
        baseColor = !matName || isExactSkinMaterial(matName) ? input.colors?.skin : undefined;
      } else if (classId === 'hair') {
        baseColor = input.colors?.hair;
      } else if (classId === 'eyes') {
        baseColor = input.colors?.eyes;
      } else if (classId === 'cloth' || classId === 'leather') {
        baseColor = input.colors?.clothing;
      }
      applyMtoonClassToMaterial(material, classId, profile, perf, baseColor);
    }
  });

  return compatibility;
}

/** Portrait / viewer capture must reuse the same renderer path (no alternate style). */
export function capturePortraitFromRenderer(renderer: THREE.WebGLRenderer): string {
  return renderer.domElement.toDataURL('image/png');
}

/** Snapshot of style-relevant fields before SagaTree MToon profile mutates materials. */
export interface MaterialStyleSnapshot {
  material: THREE.Material;
  color?: string;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: string;
  clearcoat?: number;
  clearcoatRoughness?: number;
  shadeColorFactor?: string;
  shadingToonyFactor?: number;
  shadingShiftFactor?: number;
  outlineWidthMode?: string;
  outlineWidthFactor?: number;
  outlineColorFactor?: string;
  parametricRimColorFactor?: string;
  parametricRimFresnelPowerFactor?: number;
}

/**
 * Capture material style fields after load, before first profile apply.
 * Used by editor MToon preview toggle to restore raw look.
 */
export function captureMaterialStyleSnapshots(root: THREE.Object3D): MaterialStyleSnapshot[] {
  const snapshots: MaterialStyleSnapshot[] = [];
  const seen = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of materialsOf(object)) {
      if (seen.has(material)) continue;
      seen.add(material);
      const record = material as THREE.Material & {
        color?: THREE.Color;
        roughness?: number;
        metalness?: number;
        envMapIntensity?: number;
        sheen?: number;
        sheenRoughness?: number;
        sheenColor?: THREE.Color;
        clearcoat?: number;
        clearcoatRoughness?: number;
        shadeColorFactor?: THREE.Color;
        shadingToonyFactor?: number;
        shadingShiftFactor?: number;
        outlineWidthMode?: string;
        outlineWidthFactor?: number;
        outlineColorFactor?: THREE.Color;
        parametricRimColorFactor?: THREE.Color;
        parametricRimFresnelPowerFactor?: number;
      };
      snapshots.push({
        material,
        color: record.color instanceof THREE.Color ? `#${record.color.getHexString()}` : undefined,
        roughness: typeof record.roughness === 'number' ? record.roughness : undefined,
        metalness: typeof record.metalness === 'number' ? record.metalness : undefined,
        envMapIntensity:
          typeof record.envMapIntensity === 'number' ? record.envMapIntensity : undefined,
        sheen: typeof record.sheen === 'number' ? record.sheen : undefined,
        sheenRoughness:
          typeof record.sheenRoughness === 'number' ? record.sheenRoughness : undefined,
        sheenColor:
          record.sheenColor instanceof THREE.Color ? `#${record.sheenColor.getHexString()}` : undefined,
        clearcoat: typeof record.clearcoat === 'number' ? record.clearcoat : undefined,
        clearcoatRoughness:
          typeof record.clearcoatRoughness === 'number' ? record.clearcoatRoughness : undefined,
        shadeColorFactor:
          record.shadeColorFactor instanceof THREE.Color
            ? `#${record.shadeColorFactor.getHexString()}`
            : undefined,
        shadingToonyFactor:
          typeof record.shadingToonyFactor === 'number' ? record.shadingToonyFactor : undefined,
        shadingShiftFactor:
          typeof record.shadingShiftFactor === 'number' ? record.shadingShiftFactor : undefined,
        outlineWidthMode:
          typeof record.outlineWidthMode === 'string' ? record.outlineWidthMode : undefined,
        outlineWidthFactor:
          typeof record.outlineWidthFactor === 'number' ? record.outlineWidthFactor : undefined,
        outlineColorFactor:
          record.outlineColorFactor instanceof THREE.Color
            ? `#${record.outlineColorFactor.getHexString()}`
            : undefined,
        parametricRimColorFactor:
          record.parametricRimColorFactor instanceof THREE.Color
            ? `#${record.parametricRimColorFactor.getHexString()}`
            : undefined,
        parametricRimFresnelPowerFactor:
          typeof record.parametricRimFresnelPowerFactor === 'number'
            ? record.parametricRimFresnelPowerFactor
            : undefined,
      });
    }
  });
  return snapshots;
}

export function restoreMaterialStyleSnapshots(snapshots: readonly MaterialStyleSnapshot[]): void {
  for (const snap of snapshots) {
    const material = snap.material;
    if (!material) continue;
    const record = material as THREE.Material & {
      color?: THREE.Color;
      roughness?: number;
      metalness?: number;
      envMapIntensity?: number;
      sheen?: number;
      sheenRoughness?: number;
      sheenColor?: THREE.Color;
      clearcoat?: number;
      clearcoatRoughness?: number;
      shadeColorFactor?: THREE.Color;
      shadingToonyFactor?: number;
      shadingShiftFactor?: number;
      outlineWidthMode?: string;
      outlineWidthFactor?: number;
      outlineColorFactor?: THREE.Color;
      parametricRimColorFactor?: THREE.Color;
      parametricRimFresnelPowerFactor?: number;
      needsUpdate: boolean;
    };
    if (snap.color && record.color instanceof THREE.Color) record.color.set(snap.color);
    if (typeof snap.roughness === 'number' && typeof record.roughness === 'number') {
      record.roughness = snap.roughness;
    }
    if (typeof snap.metalness === 'number' && typeof record.metalness === 'number') {
      record.metalness = snap.metalness;
    }
    if (typeof snap.envMapIntensity === 'number' && typeof record.envMapIntensity === 'number') {
      record.envMapIntensity = snap.envMapIntensity;
    }
    if (typeof snap.sheen === 'number' && typeof record.sheen === 'number') {
      record.sheen = snap.sheen;
    }
    if (typeof snap.sheenRoughness === 'number' && typeof record.sheenRoughness === 'number') {
      record.sheenRoughness = snap.sheenRoughness;
    }
    if (snap.sheenColor && record.sheenColor instanceof THREE.Color) {
      record.sheenColor.set(snap.sheenColor);
    }
    if (typeof snap.clearcoat === 'number' && typeof record.clearcoat === 'number') {
      record.clearcoat = snap.clearcoat;
    }
    if (
      typeof snap.clearcoatRoughness === 'number' &&
      typeof record.clearcoatRoughness === 'number'
    ) {
      record.clearcoatRoughness = snap.clearcoatRoughness;
    }
    if (snap.shadeColorFactor && record.shadeColorFactor instanceof THREE.Color) {
      record.shadeColorFactor.set(snap.shadeColorFactor);
    }
    if (typeof snap.shadingToonyFactor === 'number' && typeof record.shadingToonyFactor === 'number') {
      record.shadingToonyFactor = snap.shadingToonyFactor;
    }
    if (typeof snap.shadingShiftFactor === 'number' && typeof record.shadingShiftFactor === 'number') {
      record.shadingShiftFactor = snap.shadingShiftFactor;
    }
    if (typeof snap.outlineWidthMode === 'string' && typeof record.outlineWidthMode === 'string') {
      record.outlineWidthMode = snap.outlineWidthMode;
    }
    if (typeof snap.outlineWidthFactor === 'number' && typeof record.outlineWidthFactor === 'number') {
      record.outlineWidthFactor = snap.outlineWidthFactor;
    }
    if (snap.outlineColorFactor && record.outlineColorFactor instanceof THREE.Color) {
      record.outlineColorFactor.set(snap.outlineColorFactor);
    }
    if (snap.parametricRimColorFactor && record.parametricRimColorFactor instanceof THREE.Color) {
      record.parametricRimColorFactor.set(snap.parametricRimColorFactor);
    }
    if (
      typeof snap.parametricRimFresnelPowerFactor === 'number' &&
      typeof record.parametricRimFresnelPowerFactor === 'number'
    ) {
      record.parametricRimFresnelPowerFactor = snap.parametricRimFresnelPowerFactor;
    }
    record.needsUpdate = true;
  }
}

/** Balanced neutral studio lights for raw PBR compare (calibrated with offline Studio-IBL). */
export function applyNeutralPreviewLights(scene: THREE.Scene, lights: MtoonStyleLights): void {
  const bg = '#10141c';
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 16, 36);
  lights.hemisphere.color.set('#e8eef6');
  lights.hemisphere.groundColor.set('#1c222c');
  lights.hemisphere.intensity = 0.48;
  lights.key.color.set('#fff6ea');
  lights.key.intensity = 1.55;
  lights.key.position.set(2.0, 3.8, 2.6);
  lights.fill.color.set('#d5dde8');
  lights.fill.intensity = 0.55;
  lights.fill.position.set(-2.2, 2.0, 1.8);
  lights.rim.color.set('#c8d0dc');
  lights.rim.intensity = 0.75;
  lights.rim.position.set(-1.0, 2.6, -3.0);
}

