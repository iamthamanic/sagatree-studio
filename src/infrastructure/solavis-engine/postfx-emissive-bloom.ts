/**
 * postfx-emissive-bloom — Strict HDR emissive-only bloom helper for Solavis Engine (CC-13, #1592).
 * Location: src/infrastructure/solavis-engine/postfx-emissive-bloom.ts
 *
 * Prevents hair (Kajiya-Kay), skin, eyes, and metal specular highlights from ever triggering
 * UnrealBloomPass. Only materials with active emissive energy > 1.0 contribute to bloom.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { getSolavisHairMaterialHandle } from './hair-material';

export const SOLAVIS_ADDITIVE_BLOOM_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tEmissiveBloom: { value: null as THREE.Texture | null },
    tEmissiveBase: { value: null as THREE.Texture | null },
    uIntensity: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tEmissiveBloom;
    uniform sampler2D tEmissiveBase;
    uniform float uIntensity;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 bloomOnly = max(
        vec3(0.0),
        texture2D(tEmissiveBloom, vUv).rgb - texture2D(tEmissiveBase, vUv).rgb
      );
      gl_FragColor = vec4(base.rgb + bloomOnly * uIntensity, base.a);
    }
  `,
};

export interface SolavisEmissiveBloomResult {
  readonly bloomTexture: THREE.Texture;
  readonly baseTexture: THREE.Texture;
}

function isObjectChainVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Returns true when at least one visible mesh in `scene` carries active HDR emissive energy > 1.0
 * (either uniform `emissive * emissiveIntensity` or an `emissiveMap` with `emissiveIntensity > 1.0`).
 */
export function hasActiveHdrEmissive(scene: THREE.Scene): boolean {
  let found = false;
  scene.traverse((obj) => {
    if (found || !(obj instanceof THREE.Mesh)) return;
    if (!isObjectChainVisible(obj)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.emissiveIntensity <= 1.0) continue;
      if (mat.emissiveMap) {
        found = true;
        return;
      }
      const peak =
        Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b) * mat.emissiveIntensity;
      if (peak > 1.0) {
        found = true;
        return;
      }
    }
  });
  return found;
}

export class SolavisEmissiveBloomBuffer {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private baseRt: THREE.WebGLRenderTarget | null = null;
  private width = 0;
  private height = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  ensure(
    scene: THREE.Scene,
    camera: THREE.Camera,
    fullPhysW: number,
    fullPhysH: number,
    strength: number,
    radius: number,
    threshold: number,
  ): THREE.Texture | null {
    const w = Math.max(8, Math.round(fullPhysW * 0.5));
    const h = Math.max(8, Math.round(fullPhysH * 0.5));
    if (!this.composer) {
      let rt: THREE.WebGLRenderTarget | null = null;
      try {
        rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
        const comp = new EffectComposer(this.renderer, rt);
        rt = null;
        comp.setPixelRatio(1);
        comp.renderToScreen = false;
        this.renderPass = new RenderPass(scene, camera);
        this.renderPass.clearColor = new THREE.Color(0x000000);
        this.renderPass.clearAlpha = 1;
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(w, h),
          strength,
          radius,
          Math.max(1.0, threshold),
        );
        comp.addPass(this.renderPass);
        comp.addPass(this.bloomPass);
        this.composer = comp;
        this.baseRt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
        this.width = w;
        this.height = h;
      } catch {
        rt?.dispose();
        this.dispose();
        return null;
      }
    } else if (this.width !== w || this.height !== h) {
      this.width = w;
      this.height = h;
      this.composer.renderTarget1.setSize(w, h);
      this.composer.renderTarget2.setSize(w, h);
      this.baseRt?.setSize(w, h);
      this.bloomPass?.setSize(w, h);
    }
    if (this.renderPass) this.renderPass.camera = camera;
    if (this.bloomPass) {
      this.bloomPass.strength = strength;
      this.bloomPass.radius = radius;
      this.bloomPass.threshold = Math.max(1.0, threshold);
    }
    return this.composer.readBuffer.texture;
  }

  /**
   * Render scene with all lights, environment IBL, and Solavis hair Kajiya-Kay specular
   * temporarily zeroed so ONLY genuine emissive > 1.0 pixels enter the bloom mip chain.
   */
  render(scene: THREE.Scene): SolavisEmissiveBloomResult | null {
    if (!this.composer || !this.baseRt || !this.renderPass) return null;
    const savedEnv = scene.environment;
    const savedBg = scene.background;
    const savedTarget = this.renderer.getRenderTarget();
    const savedLights: Array<{ light: THREE.Light; intensity: number }> = [];
    const savedHairUniforms: Array<{
      highlight: { value: number };
      highlightVal: number;
      rim: { value: number };
      rimVal: number;
      toon: { value: number };
      toonVal: number;
    }> = [];
    const seenMats = new Set<THREE.Material>();

    scene.traverse((obj) => {
      if (obj instanceof THREE.Light) {
        savedLights.push({ light: obj, intensity: obj.intensity });
        obj.intensity = 0;
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (seenMats.has(mat)) continue;
        seenMats.add(mat);
        const h = getSolavisHairMaterialHandle(mat);
        if (h) {
          savedHairUniforms.push({
            highlight: h.uniforms.uHairHighlightStrength,
            highlightVal: h.uniforms.uHairHighlightStrength.value,
            rim: h.uniforms.uHairRimStrength,
            rimVal: h.uniforms.uHairRimStrength.value,
            toon: h.uniforms.uHairSoftToonStrength,
            toonVal: h.uniforms.uHairSoftToonStrength.value,
          });
          h.uniforms.uHairHighlightStrength.value = 0;
          h.uniforms.uHairRimStrength.value = 0;
          h.uniforms.uHairSoftToonStrength.value = 0;
        }
      }
    });

    scene.environment = null;
    scene.background = null;
    try {
      this.renderer.setRenderTarget(this.baseRt);
      this.renderer.clear();
      this.renderer.render(scene, this.renderPass.camera);
      this.composer.render();
      return {
        bloomTexture: this.composer.readBuffer.texture,
        baseTexture: this.baseRt.texture,
      };
    } finally {
      this.renderer.setRenderTarget(savedTarget);
      scene.environment = savedEnv;
      scene.background = savedBg;
      for (const entry of savedLights) {
        entry.light.intensity = entry.intensity;
      }
      for (const h of savedHairUniforms) {
        h.highlight.value = h.highlightVal;
        h.rim.value = h.rimVal;
        h.toon.value = h.toonVal;
      }
    }
  }

  dispose(): void {
    if (this.bloomPass) {
      (this.bloomPass as UnrealBloomPass & { materialHighPassFilter?: THREE.Material })
        .materialHighPassFilter?.dispose();
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.renderPass) {
      this.renderPass.dispose?.();
      this.renderPass = null;
    }
    if (this.baseRt) {
      this.baseRt.dispose();
      this.baseRt = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.width = 0;
    this.height = 0;
  }
}

export function createSolavisAdditiveBloomPass(): ShaderPass {
  const pass = new ShaderPass(SOLAVIS_ADDITIVE_BLOOM_SHADER);
  pass.enabled = false;
  return pass;
}
