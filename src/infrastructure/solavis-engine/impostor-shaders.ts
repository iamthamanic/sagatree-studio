/**
 * impostor-shaders — GLSL vertex/fragment shaders for hemispherical octahedral impostors (`SOLAVIS-07`).
 * Location: src/infrastructure/solavis-engine/impostor-shaders.ts
 *
 * Uses 3-tap barycentric triangle blending across the octahedral grid with per-cell
 * world-space normal bases and fragment-space clamped reprojected UVs.
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';

export const SOLAVIS_IMPOSTOR_VERTEX_SHADER = /* glsl */ `
uniform float uGridSize;
uniform float uRadius;
uniform vec3 uCenterOffset;
uniform float uTime;
uniform float uWindStrength;
uniform float uWindSpeed;
uniform float uBlendFrames;

varying vec2 vLocalUv0;
varying vec2 vLocalUv1;
varying vec2 vLocalUv2;
varying vec2 vCell0;
varying vec2 vCell1;
varying vec2 vCell2;
varying vec3 vBlendWeights;
varying vec3 vWorldPos;
varying vec3 vRight0;
varying vec3 vUp0;
varying vec3 vFwd0;
varying vec3 vRight1;
varying vec3 vUp1;
varying vec3 vFwd1;
varying vec3 vRight2;
varying vec3 vUp2;
varying vec3 vFwd2;
varying vec3 vInstanceColor;

vec2 encodeHemiOct(vec3 d) {
  vec3 h = vec3(d.x, max(0.0, d.y), d.z);
  float l1 = max(1e-5, abs(h.x) + h.y + abs(h.z));
  vec2 p = h.xz / l1;
  return vec2(p.x + p.y, p.x - p.y);
}

vec3 decodeHemiOct(vec2 oct) {
  float px = 0.5 * (oct.x + oct.y);
  float pz = 0.5 * (oct.x - oct.y);
  float py = max(0.0, 1.0 - abs(px) - abs(pz));
  vec3 v = vec3(px, py, pz);
  float len = length(v);
  return len > 1e-5 ? v / len : vec3(0.0, 1.0, 0.0);
}

void buildCellBasis(vec2 cellIdx, float maxCell, out vec3 right, out vec3 up, out vec3 fwd) {
  vec2 oct = (cellIdx / maxCell) * 2.0 - 1.0;
  fwd = decodeHemiOct(oct);
  vec3 refUp = abs(fwd.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
  right = normalize(cross(refUp, fwd));
  up = cross(fwd, right);
}

void main() {
  mat4 instMat = mat4(1.0);
  #ifdef USE_INSTANCING
    instMat = instanceMatrix;
  #endif

  #ifdef USE_INSTANCING_COLOR
    vInstanceColor = instanceColor;
  #else
    vInstanceColor = vec3(1.0);
  #endif

  vec3 originWorld = (modelMatrix * instMat * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axisX = (modelMatrix * instMat * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
  vec3 axisY = (modelMatrix * instMat * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec3 axisZ = (modelMatrix * instMat * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
  float scaleX = max(1e-5, length(axisX));
  float scaleY = max(1e-5, length(axisY));
  float scaleZ = max(1e-5, length(axisZ));
  float instScale = max(0.01, (scaleX + scaleY + scaleZ) / 3.0);
  mat3 instRot = mat3(axisX / scaleX, axisY / scaleY, axisZ / scaleZ);

  vec3 centerWorld = (modelMatrix * instMat * vec4(uCenterOffset, 1.0)).xyz;
  vec3 rawView = isOrthographic
    ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
    : (cameraPosition - centerWorld);
  float camLen = length(rawView);
  vec3 viewDirWorld = camLen > 1e-5 ? rawView / camLen : vec3(0.0, 1.0, 0.0);
  vec3 viewDirLocal = vec3(
    dot(instRot[0], viewDirWorld),
    dot(instRot[1], viewDirWorld),
    dot(instRot[2], viewDirWorld)
  );

  vec3 upRef = abs(viewDirWorld.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(upRef, viewDirWorld));
  vec3 up = cross(viewDirWorld, right);

  // Subtle world-seeded wind sway on crown only.
  float swayMask = smoothstep(0.12, 0.9, uv.y);
  float seedPhase = originWorld.x * 0.17 + originWorld.z * 0.23;
  float sway = sin(uTime * uWindSpeed + seedPhase) * uWindStrength * swayMask * instScale;

  vec3 localBillboard = right * (position.x * instScale + sway) + up * (position.y * instScale);
  vec3 worldPos = centerWorld + localBillboard;
  vWorldPos = worldPos;

  vec2 oct = encodeHemiOct(viewDirLocal);
  float maxCell = max(1.0, uGridSize - 1.0);
  vec2 gridF = clamp((oct * 0.5 + 0.5) * maxCell, vec2(0.0), vec2(maxCell));
  vec2 cell0 = floor(gridF + 0.5);
  vec2 cell1 = cell0;
  vec2 cell2 = cell0;
  vec3 weights = vec3(1.0, 0.0, 0.0);

  if (uBlendFrames > 0.5) {
    vec2 base = clamp(floor(gridF), vec2(0.0), vec2(max(0.0, maxCell - 1.0)));
    vec2 frac = clamp(gridF - base, vec2(0.0), vec2(1.0));
    cell0 = base;
    cell2 = clamp(base + vec2(1.0, 1.0), vec2(0.0), vec2(maxCell));
    if (frac.x >= frac.y) {
      cell1 = clamp(base + vec2(1.0, 0.0), vec2(0.0), vec2(maxCell));
      weights = vec3(1.0 - frac.x, frac.x - frac.y, frac.y);
    } else {
      cell1 = clamp(base + vec2(0.0, 1.0), vec2(0.0), vec2(maxCell));
      weights = vec3(1.0 - frac.y, frac.y - frac.x, frac.x);
    }
  }

  vec3 r0L, u0L, f0L, r1L, u1L, f1L, r2L, u2L, f2L;
  buildCellBasis(cell0, maxCell, r0L, u0L, f0L);
  buildCellBasis(cell1, maxCell, r1L, u1L, f1L);
  buildCellBasis(cell2, maxCell, r2L, u2L, f2L);

  // Interpolate unclamped projected UVs and clamp per-cell in the fragment shader
  // to avoid triangle-dependent UV distortion on rotated instances.
  vec3 bRightLocal = vec3(dot(instRot[0], right), dot(instRot[1], right), dot(instRot[2], right));
  vec3 bUpLocal = vec3(dot(instRot[0], up), dot(instRot[1], up), dot(instRot[2], up));
  vec3 localBillboardOffset = bRightLocal * position.x + bUpLocal * position.y;
  float invDiam = 1.0 / max(1e-5, uRadius * 2.0);
  vLocalUv0 = vec2(dot(localBillboardOffset, r0L), dot(localBillboardOffset, u0L)) * invDiam + 0.5;
  vLocalUv1 = vec2(dot(localBillboardOffset, r1L), dot(localBillboardOffset, u1L)) * invDiam + 0.5;
  vLocalUv2 = vec2(dot(localBillboardOffset, r2L), dot(localBillboardOffset, u2L)) * invDiam + 0.5;
  vCell0 = cell0;
  vCell1 = cell1;
  vCell2 = cell2;
  vBlendWeights = weights;

  vRight0 = instRot * r0L; vUp0 = instRot * u0L; vFwd0 = instRot * f0L;
  vRight1 = instRot * r1L; vUp1 = instRot * u1L; vFwd1 = instRot * f1L;
  vRight2 = instRot * r2L; vUp2 = instRot * u2L; vFwd2 = instRot * f2L;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}`;

export const SOLAVIS_IMPOSTOR_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAlbedoAtlas;
uniform sampler2D uNormalAtlas;
uniform float uGridSize;
uniform float uCellHalfTexel;
uniform float uAlphaTest;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform float uAmbientIntensity;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uUseCloudShadows;
uniform sampler2D uCloudShadowMap;
uniform vec2 uCloudShadowOffset;
uniform float uCloudShadowScale;
uniform float uCloudShadowIntensity;
uniform float uCloudShadowZoomFade;
uniform float uCloudShadowSoftness;
uniform vec3 uCloudShadowTint;

varying vec2 vLocalUv0;
varying vec2 vLocalUv1;
varying vec2 vLocalUv2;
varying vec2 vCell0;
varying vec2 vCell1;
varying vec2 vCell2;
varying vec3 vBlendWeights;
varying vec3 vWorldPos;
varying vec3 vRight0;
varying vec3 vUp0;
varying vec3 vFwd0;
varying vec3 vRight1;
varying vec3 vUp1;
varying vec3 vFwd1;
varying vec3 vRight2;
varying vec3 vUp2;
varying vec3 vFwd2;
varying vec3 vInstanceColor;

vec2 cellCoordToAtlasUv(vec2 cellIdx, vec2 localUv, float gs, float halfTexel) {
  vec2 safeUv = clamp(localUv, vec2(halfTexel), vec2(1.0 - halfTexel));
  return (cellIdx + safeUv) / gs;
}

bool inUnitCell(vec2 localUv) {
  return localUv.x >= 0.0 && localUv.x <= 1.0 && localUv.y >= 0.0 && localUv.y <= 1.0;
}

vec3 toWorldNormal(vec3 encoded, vec3 r, vec3 u, vec3 f) {
  vec3 vn = encoded * 2.0 - 1.0;
  return r * vn.x + u * vn.y + f * vn.z;
}

void main() {
  float cov = 0.0;
  vec3 colAcc = vec3(0.0);
  vec3 rawW = vec3(0.0);
  if (inUnitCell(vLocalUv0)) {
    vec2 uv0 = cellCoordToAtlasUv(vCell0, vLocalUv0, uGridSize, uCellHalfTexel);
    vec4 a0 = texture2D(uAlbedoAtlas, uv0);
    float w0 = vBlendWeights.x * a0.a;
    cov += w0;
    colAcc += a0.rgb * w0;
    rawW += toWorldNormal(texture2D(uNormalAtlas, uv0).rgb, vRight0, vUp0, vFwd0) * w0;
  }
  if (vBlendWeights.y > 0.001 && inUnitCell(vLocalUv1)) {
    vec2 uv1 = cellCoordToAtlasUv(vCell1, vLocalUv1, uGridSize, uCellHalfTexel);
    vec4 a1 = texture2D(uAlbedoAtlas, uv1);
    float w1 = vBlendWeights.y * a1.a;
    cov += w1;
    colAcc += a1.rgb * w1;
    rawW += toWorldNormal(texture2D(uNormalAtlas, uv1).rgb, vRight1, vUp1, vFwd1) * w1;
  }
  if (vBlendWeights.z > 0.001 && inUnitCell(vLocalUv2)) {
    vec2 uv2 = cellCoordToAtlasUv(vCell2, vLocalUv2, uGridSize, uCellHalfTexel);
    vec4 a2 = texture2D(uAlbedoAtlas, uv2);
    float w2 = vBlendWeights.z * a2.a;
    cov += w2;
    colAcc += a2.rgb * w2;
    rawW += toWorldNormal(texture2D(uNormalAtlas, uv2).rgb, vRight2, vUp2, vFwd2) * w2;
  }
  if (cov < uAlphaTest) discard;

  float wLen = length(rawW);
  vec3 worldN = wLen > 1e-5 ? rawW / wLen : vec3(0.0, 1.0, 0.0);

  float sLen = length(uSunDirection);
  vec3 sunDir = sLen > 1e-5 ? uSunDirection / sLen : normalize(vec3(0.5, 0.8, 0.3));
  float ndotl = max(0.0, dot(worldN, sunDir));
  vec3 hemiCol = mix(uGroundColor, uSkyColor, worldN.y * 0.5 + 0.5);

  vec3 baseCol = (colAcc / max(1e-5, cov)) * vInstanceColor;
  vec3 lit = baseCol * (hemiCol * uAmbientIntensity + uSunColor * uSunIntensity * ndotl);

  // Foliage backlight translucency (guarded pow base).
  vec3 rawViewFrag = isOrthographic
    ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
    : (cameraPosition - vWorldPos);
  float vLen = length(rawViewFrag);
  vec3 vDir = vLen > 1e-5 ? rawViewFrag / vLen : vec3(0.0, 1.0, 0.0);
  float backDot = max(0.0, dot(-vDir, sunDir));
  if (backDot > 0.0001) {
    float backLit = pow(max(0.0001, backDot), 3.0) * 0.25;
    lit += baseCol * uSunColor * backLit * uSunIntensity * 0.4;
  }

  // Optional drifting cloud shadows shared with terrain/water.
  if (uUseCloudShadows > 0.5) {
    float cStr = clamp(uCloudShadowIntensity * uCloudShadowZoomFade, 0.0, 0.85);
    if (cStr > 0.001) {
      vec2 cUv = vWorldPos.xz * uCloudShadowScale + uCloudShadowOffset;
      float cSample = clamp(texture2D(uCloudShadowMap, cUv).r, 0.0, 1.0);
      if (cSample > 0.0001) {
        float cMask = pow(max(0.0001, cSample), max(0.25, uCloudShadowSoftness));
        lit = mix(lit, lit * uCloudShadowTint, cMask * cStr);
      }
    }
  }

  // Optional exponential distance fog.
  if (uFogDensity > 0.00001) {
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    lit = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }

  gl_FragColor = vec4(max(lit, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const SOLAVIS_IMPOSTOR_NORMAL_BAKE_VERTEX = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#ifdef USE_NEED_UV1
  attribute vec2 uv1;
#endif
#ifdef USE_NEED_UV2
  attribute vec2 uv2;
#endif
uniform mat3 uMapTransform;
uniform mat3 uAlphaMapTransform;
varying vec3 vBakeNormal;
varying vec2 vBakeMapUv;
varying vec2 vBakeAlphaUv;
void main() {
  vec2 rawMapUv = uv;
  #ifdef USE_MAP_UV1
    rawMapUv = uv1;
  #elif defined( USE_MAP_UV2 )
    rawMapUv = uv2;
  #endif
  vec2 rawAlphaUv = uv;
  #ifdef USE_ALPHA_UV1
    rawAlphaUv = uv1;
  #elif defined( USE_ALPHA_UV2 )
    rawAlphaUv = uv2;
  #endif
  vBakeMapUv = (uMapTransform * vec3(rawMapUv, 1.0)).xy;
  vBakeAlphaUv = (uAlphaMapTransform * vec3(rawAlphaUv, 1.0)).xy;

  #include <beginnormal_vertex>
  #include <batching_vertex>
  #include <defaultnormal_vertex>
  vBakeNormal = transformedNormal;

  #include <begin_vertex>
  #include <project_vertex>
}`;

export const SOLAVIS_IMPOSTOR_NORMAL_BAKE_FRAGMENT = /* glsl */ `
uniform float uAlphaTest;
uniform float uOpacity;
uniform float uHasMap;
uniform sampler2D uMap;
uniform float uHasAlphaMap;
uniform sampler2D uAlphaMap;
varying vec3 vBakeNormal;
varying vec2 vBakeMapUv;
varying vec2 vBakeAlphaUv;
void main() {
  float alpha = uOpacity;
  if (uHasMap > 0.5) alpha *= texture2D(uMap, vBakeMapUv).a;
  if (uHasAlphaMap > 0.5) alpha *= texture2D(uAlphaMap, vBakeAlphaUv).g;
  if (uAlphaTest > 0.0 && alpha < uAlphaTest) discard;
  vec3 n = vBakeNormal;
  #ifdef DOUBLE_SIDED
    n = gl_FrontFacing ? n : -n;
  #endif
  float len = length(n);
  n = len > 1e-5 ? n / len : vec3(0.0, 0.0, 1.0);
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}`;

function getTextureUvMatrix(tex: THREE.Texture | null): THREE.Matrix3 {
  if (!tex) return new THREE.Matrix3();
  if (tex.matrixAutoUpdate) tex.updateMatrix();
  return tex.matrix.clone();
}

export function createAlphaAwareNormalBakeMaterial(
  src: THREE.Material | undefined,
  fallbackTex: THREE.Texture,
): THREE.ShaderMaterial {
  const mat = src as (THREE.Material & { map?: THREE.Texture | null; alphaMap?: THREE.Texture | null }) | undefined;
  const map = mat?.map ?? null;
  const alphaMap = mat?.alphaMap ?? null;
  const mapMat = new THREE.ShaderMaterial({
    vertexShader: SOLAVIS_IMPOSTOR_NORMAL_BAKE_VERTEX,
    fragmentShader: SOLAVIS_IMPOSTOR_NORMAL_BAKE_FRAGMENT,
    side: src ? src.side : THREE.FrontSide,
    uniforms: {
      uAlphaTest: { value: src && src.alphaTest > 0 ? src.alphaTest : 0 },
      uOpacity: { value: src && Number.isFinite(src.opacity) ? src.opacity : 1 },
      uHasMap: { value: map ? 1 : 0 },
      uMap: { value: map ?? fallbackTex },
      uHasAlphaMap: { value: alphaMap ? 1 : 0 },
      uAlphaMap: { value: alphaMap ?? fallbackTex },
      uMapTransform: { value: getTextureUvMatrix(map) },
      uAlphaMapTransform: { value: getTextureUvMatrix(alphaMap) },
    },
  });
  if (map?.channel === 1) {
    mapMat.defines.USE_MAP_UV1 = '';
    mapMat.defines.USE_NEED_UV1 = '';
  } else if (map?.channel === 2) {
    mapMat.defines.USE_MAP_UV2 = '';
    mapMat.defines.USE_NEED_UV2 = '';
  }
  if (alphaMap?.channel === 1) {
    mapMat.defines.USE_ALPHA_UV1 = '';
    mapMat.defines.USE_NEED_UV1 = '';
  } else if (alphaMap?.channel === 2) {
    mapMat.defines.USE_ALPHA_UV2 = '';
    mapMat.defines.USE_NEED_UV2 = '';
  }
  return mapMat;
}
