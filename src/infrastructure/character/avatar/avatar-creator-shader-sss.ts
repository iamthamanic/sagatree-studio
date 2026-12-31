/**
 * avatar-creator-shader-sss — Lightweight backlit subsurface scattering & Fresnel rim
 * for upgraded `MeshPhysicalMaterial` Skin materials (#1429 #6, #9).
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-sss.ts
 *
 * Single-pass `onBeforeCompile` hook (zero extra render targets, SwiftShader-safe).
 * Never attached to MToon materials.
 */
import * as THREE from 'three';

const SKIN_SSS_CACHE_KEY = 'sagatree-skin-sss-v1';

export interface SkinSssUniforms {
  uSagaSssColor: { value: THREE.Color };
  uSagaSssStrength: { value: number };
  uSagaRimStrength: { value: number };
}

type SssMaterialUserData = {
  sagaTreeSkinSss?: SkinSssUniforms;
};

/** Compute hue-preserving subsurface scatter color adapted to light/dark/fantasy skin tones. */
export function computeSkinSubsurfaceColor(baseRgb: [number, number, number]): THREE.Color {
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const warmth = baseRgb[0] - (baseRgb[1] + baseRgb[2]) * 0.5;
  const warmGate = Math.max(0, Math.min(1, (warmth - 4) / 26));
  const scale = 0.25 + 0.75 * Math.min(1, Math.max(0, lum / 0.65));
  const baseR = baseRgb[0] / 255;
  const baseG = baseRgb[1] / 255;
  const baseB = baseRgb[2] / 255;
  // Blend warm hemoglobin shift only on warm skin hues; preserve hue on blue/green/violet fantasy skins.
  const r = Math.min(1, baseR * (0.85 + 0.25 * warmGate) + 0.30 * warmGate * scale);
  const g = Math.min(1, baseG * (0.82 - 0.16 * warmGate) + 0.08 * warmGate * scale + 0.10 * (1 - warmGate) * scale);
  const b = Math.min(1, baseB * (0.85 - 0.22 * warmGate) + 0.04 * warmGate * scale + 0.14 * (1 - warmGate) * scale);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

/** Idempotently attach single-pass backlit SSS wrap + Fresnel scatter to a MeshPhysicalMaterial. */
export function attachSkinSubsurfaceShader(mat: THREE.Material): void {
  if (!(mat instanceof THREE.MeshPhysicalMaterial)) return;
  const ud = mat.userData as SssMaterialUserData;
  if (ud.sagaTreeSkinSss) return;

  const uniforms: SkinSssUniforms = {
    uSagaSssColor: { value: new THREE.Color(0.85, 0.32, 0.20) },
    uSagaSssStrength: { value: 0.24 },
    uSagaRimStrength: { value: 0.14 },
  };
  ud.sagaTreeSkinSss = uniforms;
  mat.customProgramCacheKey = () => SKIN_SSS_CACHE_KEY;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSagaSssColor = uniforms.uSagaSssColor;
    shader.uniforms.uSagaSssStrength = uniforms.uSagaSssStrength;
    shader.uniforms.uSagaRimStrength = uniforms.uSagaRimStrength;

    shader.fragmentShader =
      `uniform vec3 uSagaSssColor;\nuniform float uSagaSssStrength;\nuniform float uSagaRimStrength;\n` +
      shader.fragmentShader;

    const anchor = '#include <opaque_fragment>';
    if (shader.fragmentShader.includes(anchor)) {
      shader.fragmentShader = shader.fragmentShader.replace(
        anchor,
        `
        // CC-04 #1429 #6/#9: soft backlit subsurface scatter + view-dependent Fresnel skin rim
        // Assumes styleLights.key remains directionalLights[0] in scene traversal order.
        vec3 sagaN = length(normal) > 1e-4 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
        vec3 sagaV = length(vViewPosition) > 1e-4 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
        float sagaNoV = clamp(abs(dot(sagaN, sagaV)), 0.0, 1.0);
        float sagaInvNoV = 1.0 - sagaNoV;
        float sagaFresnel = sagaInvNoV * sagaInvNoV * sagaInvNoV;
        float sagaBackWarm = 0.0;
        #if NUM_DIR_LIGHTS > 0
          vec3 sagaKeyDir = length(directionalLights[0].direction) > 1e-4 ? normalize(directionalLights[0].direction) : vec3(0.0, 1.0, 0.0);
          float sagaWrap = clamp((dot(sagaN, sagaKeyDir) + 0.45) / 1.45, 0.0, 1.0);
          float sagaBackDot = max(1e-4, dot(sagaV, -sagaKeyDir));
          float sagaBack = pow(sagaBackDot, 2.2);
          sagaBackWarm = (sagaFresnel * 0.65 + sagaBack * 0.55) * (0.35 + 0.65 * (1.0 - sagaWrap));
        #else
          sagaBackWarm = sagaFresnel * 0.45;
        #endif
        outgoingLight += diffuseColor.rgb * uSagaSssColor * sagaBackWarm * uSagaSssStrength;
        outgoingLight += mix(diffuseColor.rgb, uSagaSssColor, 0.55) * (sagaFresnel * sagaFresnel) * uSagaRimStrength;
        ${anchor}`,
      );
    }
  };
  mat.needsUpdate = true;
}

export function updateSkinSssUniforms(
  mat: THREE.Material,
  baseRgb: [number, number, number],
  metallic: number,
  isPbrMode: boolean,
): void {
  const ud = mat.userData as SssMaterialUserData;
  const uniforms = ud.sagaTreeSkinSss;
  if (!uniforms) return;
  const dielec = Math.max(0, 1 - Math.max(0, Math.min(1, metallic)));
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const rimScale = 0.45 + 0.55 * Math.min(1, lum / 0.55);
  uniforms.uSagaSssColor.value.copy(computeSkinSubsurfaceColor(baseRgb));
  uniforms.uSagaSssStrength.value = (isPbrMode ? 0.36 : 0.20) * dielec;
  uniforms.uSagaRimStrength.value = (isPbrMode ? 0.14 : 0.07) * dielec * rimScale;
}
