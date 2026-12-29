/**
 * postfx-grading — Lightweight linear-HDR color-grading, tilt-shift & FXAA fallback passes (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/postfx-grading.ts
 *
 * Design:
 * - Color-grading pass runs in linear HDR space BEFORE `OutputPass` (`toneMapped: false`,
 *   zero gamma conversion -> zero double-gamma).
 * - Optional diorama tilt-shift blurs top/bottom screen edges only; `0` extra taps when
 *   `tiltShiftStrength <= 0.001` or inside the sharp center band.
 * - FXAA fallback runs AFTER `OutputPass` on tone-mapped sRGB luma when `high`/`balanced`
 *   falls back to `samples === 0` (note: Three.js `0.186.1` `FXAAShader` uses `texture()`).
 * - Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export interface SolavisColorGradingParams {
  readonly enabled: boolean;
  readonly contrast?: number;
  readonly saturation?: number;
  readonly warmth?: number;
  readonly exposureBias?: number;
  readonly shadowLift?: number;
  readonly tiltShiftStrength?: number;
}

export const DEFAULT_SOLAVIS_COLOR_GRADING: Readonly<Required<SolavisColorGradingParams>> = {
  enabled: false,
  contrast: 1.0,
  saturation: 1.0,
  warmth: 0.0,
  exposureBias: 0.0,
  shadowLift: 0.0,
  tiltShiftStrength: 0.0,
};

function clampRange(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function safeInvDimension(dim: number): number {
  const safe = Number.isFinite(dim) && dim > 0 ? Math.max(1, Math.round(dim)) : 1;
  return 1 / safe;
}

export const SOLAVIS_COLOR_GRADING_SHADER = {
  name: 'SolavisColorGradingShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uWarmth: { value: 0.0 },
    uExposureBias: { value: 0.0 },
    uShadowLift: { value: 0.0 },
    uTiltShiftStrength: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uContrast;
uniform float uSaturation;
uniform float uWarmth;
uniform float uExposureBias;
uniform float uShadowLift;
uniform float uTiltShiftStrength;
uniform vec2 uResolution;
varying vec2 vUv;

float sanitizeChannel(float x) {
  return (x >= 0.0 && x <= 65504.0) ? x : 0.0;
}

vec3 sanitizeHdr(vec3 c) {
  return vec3(sanitizeChannel(c.r), sanitizeChannel(c.g), sanitizeChannel(c.b));
}

vec3 sampleClamped(vec2 uv) {
  return sanitizeHdr(texture2D(tDiffuse, clamp(uv, vec2(0.0), vec2(1.0))).rgb);
}

void main() {
  vec4 centerTex = texture2D(tDiffuse, vUv);
  vec3 col = sanitizeHdr(centerTex.rgb);

  // Optional diorama tilt-shift on upper/lower screen edges only.
  if (uTiltShiftStrength > 0.001) {
    float edge = smoothstep(0.24, 0.5, abs(vUv.y - 0.5)) * uTiltShiftStrength;
    if (edge > 0.001) {
      vec2 stepUv = uResolution * (1.5 + edge * 3.5);
      vec3 acc = col * 0.28;
      acc += sampleClamped(vUv + vec2(0.0, stepUv.y)) * 0.18;
      acc += sampleClamped(vUv - vec2(0.0, stepUv.y)) * 0.18;
      acc += sampleClamped(vUv + vec2(stepUv.x, stepUv.y * 0.5)) * 0.09;
      acc += sampleClamped(vUv + vec2(-stepUv.x, -stepUv.y * 0.5)) * 0.09;
      acc += sampleClamped(vUv + vec2(-stepUv.x, stepUv.y * 0.5)) * 0.09;
      acc += sampleClamped(vUv + vec2(stepUv.x, -stepUv.y * 0.5)) * 0.09;
      col = mix(col, acc, clamp(edge, 0.0, 1.0));
    }
  }

  // Linear-space exposure bias (stops).
  col *= exp2(uExposureBias);

  // Gentle shadow lift to prevent crushed dark valleys without washing highlights.
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += vec3(uShadowLift) * (1.0 - smoothstep(0.0, 0.35, luma));

  // Linear red/blue warmth balance.
  col.r *= max(0.0, 1.0 + uWarmth * 0.14);
  col.g *= max(0.0, 1.0 + uWarmth * 0.03);
  col.b *= max(0.0, 1.0 - uWarmth * 0.14);

  // Contrast around 18% linear mid-gray pivot.
  col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

  // Saturation around Rec.709 luminance.
  float luma2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = sanitizeHdr(mix(vec3(luma2), col, uSaturation));

  float outAlpha = clamp(sanitizeChannel(centerTex.a), 0.0, 1.0);
  gl_FragColor = vec4(col, outAlpha);
}`,
};

export function createSolavisColorGradingPass(
  params?: Partial<SolavisColorGradingParams>,
  physWidth = 1280,
  physHeight = 720,
): ShaderPass {
  const pass = new ShaderPass(SOLAVIS_COLOR_GRADING_SHADER);
  pass.material.toneMapped = false;
  pass.enabled = Boolean(params?.enabled);
  updateSolavisColorGradingPass(
    pass,
    { ...DEFAULT_SOLAVIS_COLOR_GRADING, ...params },
    physWidth,
    physHeight,
  );
  return pass;
}

export function updateSolavisColorGradingPass(
  pass: ShaderPass,
  params: SolavisColorGradingParams,
  physWidth: number,
  physHeight: number,
): void {
  const uniforms = pass.uniforms;
  if (uniforms.uContrast) {
    uniforms.uContrast.value = clampRange(
      params.contrast,
      0.5,
      1.8,
      DEFAULT_SOLAVIS_COLOR_GRADING.contrast,
    );
  }
  if (uniforms.uSaturation) {
    uniforms.uSaturation.value = clampRange(
      params.saturation,
      0.0,
      2.0,
      DEFAULT_SOLAVIS_COLOR_GRADING.saturation,
    );
  }
  if (uniforms.uWarmth) {
    uniforms.uWarmth.value = clampRange(
      params.warmth,
      -1.0,
      1.0,
      DEFAULT_SOLAVIS_COLOR_GRADING.warmth,
    );
  }
  if (uniforms.uExposureBias) {
    uniforms.uExposureBias.value = clampRange(
      params.exposureBias,
      -2.0,
      2.0,
      DEFAULT_SOLAVIS_COLOR_GRADING.exposureBias,
    );
  }
  if (uniforms.uShadowLift) {
    uniforms.uShadowLift.value = clampRange(
      params.shadowLift,
      0.0,
      0.25,
      DEFAULT_SOLAVIS_COLOR_GRADING.shadowLift,
    );
  }
  if (uniforms.uTiltShiftStrength) {
    uniforms.uTiltShiftStrength.value = clampRange(
      params.tiltShiftStrength,
      0.0,
      1.0,
      DEFAULT_SOLAVIS_COLOR_GRADING.tiltShiftStrength,
    );
  }
  if (uniforms.uResolution && uniforms.uResolution.value instanceof THREE.Vector2) {
    uniforms.uResolution.value.set(safeInvDimension(physWidth), safeInvDimension(physHeight));
  }
  pass.enabled = Boolean(params.enabled);
}

export function createSolavisFxaaPass(physWidth: number, physHeight: number): ShaderPass {
  const pass = new ShaderPass(FXAAShader);
  pass.material.toneMapped = false;
  updateSolavisFxaaResolution(pass, physWidth, physHeight);
  return pass;
}

export function updateSolavisFxaaResolution(
  pass: ShaderPass,
  physWidth: number,
  physHeight: number,
): void {
  const res = pass.uniforms.resolution;
  if (res && res.value instanceof THREE.Vector2) {
    res.value.set(safeInvDimension(physWidth), safeInvDimension(physHeight));
  }
}

export function disposeSolavisShaderPass(pass: ShaderPass | null | undefined): void {
  if (!pass) return;
  pass.dispose();
}
