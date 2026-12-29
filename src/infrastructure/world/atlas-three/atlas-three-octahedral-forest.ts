/**
 * atlas-three-octahedral-forest — 4-archetype hemispherical octahedral impostor forests
 * built on `SolavisOctahedralImpostorBuilder` (#1498 Slice 3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts
 *
 * - Bakes real 3D biome tree templates (`broadleaf`, `pine`, `cypress`, `cherry`) lazily
 *   into 4 octahedral atlases (4 draw calls total, accurate in BOTH oblique AND top-down!).
 * - Patches the returned Solavis `ShaderMaterial` outside `solavis-engine/**` to:
 *   1) guard `#include <tonemapping_fragment>` / `#include <colorspace_fragment>` behind
 *      `uPostFxActive < 0.5` (zero double-gamma when PostFX `OutputPass` runs), and
 *   2) add smooth screen-dithered `uBubbleCenter` / `uBubbleInnerR` / `uBubbleOuterR` /
 *      `uImpostorOpacity` cutout so distant impostors seamlessly hand off to 3D trees.
 */
import * as THREE from 'three';
import {
  SOLAVIS_WORLD_IMPOSTOR_CAPS,
  SolavisOctahedralImpostorBuilder,
  createSolavisImpostorInstancedMesh,
  detectPrefersReducedMotion,
  detectSoftwareWebGlRenderer,
  updateSolavisImpostorMaterial,
  type SolavisImpostorInstancedResult,
  type SolavisImpostorTreeSample,
  type SolavisOctahedralImpostorAtlas,
  type SolavisQualityTier,
} from '../../solavis-engine';
import {
  buildBranchedTreeTrunk,
  buildFoliageCardCrown,
  loadFoliageTexture,
} from './atlas-three-nature-kit';
import type { MountedForestBubbleState } from './atlas-three-terra-cona-world-foliage';

type ArchetypeKey = 'broadleaf' | 'pine' | 'cypress' | 'cherry';

const ARCHETYPES: readonly {
  readonly key: ArchetypeKey;
  readonly tintHex: number;
  readonly matchTint: (tintHex: number) => boolean;
}[] = [
  { key: 'broadleaf', tintHex: 0x5c8c42, matchTint: (t) => t === 0x5c8c42 },
  { key: 'pine', tintHex: 0x3f7035, matchTint: (t) => t === 0x3f7035 || t === 0x6b7f48 },
  { key: 'cypress', tintHex: 0x587246, matchTint: (t) => t === 0x587246 },
  { key: 'cherry', tintHex: 0xdf98b0, matchTint: (t) => t === 0xdf98b0 },
];

type BakedLayer = {
  readonly key: ArchetypeKey;
  readonly atlas: SolavisOctahedralImpostorAtlas;
  readonly instanced: SolavisImpostorInstancedResult;
  readonly uniforms: {
    readonly uPostFxActive: { value: number };
    readonly uBubbleCenter: { value: THREE.Vector2 };
    readonly uBubbleInnerR: { value: number };
    readonly uBubbleOuterR: { value: number };
    readonly uImpostorOpacity: { value: number };
  };
};

function replaceChecked(src: string, needle: string, replacement: string, label: string): string {
  if (!src.includes(needle)) {
    throw new Error(`[octahedral-forest] missing shader patch anchor: ${label}`);
  }
  return src.replace(needle, replacement);
}

function patchImpostorMaterialForAtlas(mat: THREE.ShaderMaterial): BakedLayer['uniforms'] {
  const extra = {
    uPostFxActive: { value: 0 },
    uBubbleCenter: { value: new THREE.Vector2(0, 0) },
    uBubbleInnerR: { value: 0 },
    uBubbleOuterR: { value: 0 },
    uImpostorOpacity: { value: 1 },
  };
  Object.assign(mat.uniforms, extra);
  let frag = mat.fragmentShader;
  frag = replaceChecked(
    frag,
    'uniform float uAlphaTest;',
    `uniform float uAlphaTest;
uniform float uPostFxActive;
uniform vec2 uBubbleCenter;
uniform float uBubbleInnerR;
uniform float uBubbleOuterR;
uniform float uImpostorOpacity;`,
    'uAlphaTest',
  );
  frag = replaceChecked(
    frag,
    'if (cov < uAlphaTest) discard;',
    `if (cov < uAlphaTest) discard;
  if (uImpostorOpacity <= 0.002) discard;
  if (uBubbleOuterR > 0.0) {
    float tcImpDist = length(vWorldPos.xz - uBubbleCenter);
    float tcImpKeep = smoothstep(uBubbleInnerR, max(uBubbleInnerR + 1.0, uBubbleOuterR), tcImpDist) * uImpostorOpacity;
    float tcImpDither = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
    if (tcImpKeep <= tcImpDither) discard;
  } else if (uImpostorOpacity < 0.998) {
    float tcImpDither = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
    if (uImpostorOpacity <= tcImpDither) discard;
  }`,
    'alphaTest discard',
  );
  frag = replaceChecked(
    frag,
    '#include <tonemapping_fragment>',
    `if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>`,
    'tonemapping_fragment',
  );
  frag = replaceChecked(
    frag,
    '#include <colorspace_fragment>',
    `  #include <colorspace_fragment>
  }`,
    'colorspace_fragment',
  );
  mat.fragmentShader = frag;
  mat.needsUpdate = true;
  return extra;
}

function buildTreeTemplate(key: ArchetypeKey, tintHex: number): {
  readonly group: THREE.Group;
  readonly dispose: () => void;
} {
  const group = new THREE.Group();
  const trunkGeo = buildBranchedTreeTrunk(key);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c4632,
    roughness: 0.94,
    metalness: 0,
  });
  const crownGeo = buildFoliageCardCrown(key);
  // Use a static (non-swaying, non-SSS) PBR material for atlas capture so baked albedo matches unswayed normals.
  const tex = loadFoliageTexture(key);
  const crownMat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: tex ?? undefined,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.72,
  });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  const crown = new THREE.Mesh(crownGeo, crownMat);
  group.add(trunk, crown);
  return {
    group,
    dispose: () => {
      trunkGeo.dispose();
      trunkMat.dispose();
      crownGeo.dispose();
      crownMat.dispose();
    },
  };
}

export type AtlasOctahedralForestStats = {
  readonly ready: boolean;
  readonly drawCalls: number;
  readonly totalInstances: number;
  readonly visible: boolean;
  readonly disposed: boolean;
};

export class AtlasThreeOctahedralForest {
  readonly group = new THREE.Group();
  private readonly builder = new SolavisOctahedralImpostorBuilder();
  private readonly boundImgTargets = new WeakSet<EventTarget>();
  private readonly dummy = new THREE.Object3D();
  private layers: BakedLayer[] = [];
  private lastTier: SolavisQualityTier | null = null;
  private lastRevKey: string | null = null;
  private totalInstances = 0;
  private bakeFailed = false;
  private contextLost = false;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-octahedral-forest';
    this.group.visible = false;
  }

  isReady(): boolean {
    return !this.disposed && !this.bakeFailed && this.layers.length === ARCHETYPES.length;
  }

  setPostFxActive(active: boolean): void {
    const val = active ? 1 : 0;
    for (const layer of this.layers) {
      layer.uniforms.uPostFxActive.value = val;
    }
  }

  hasActiveWindAnimation(): boolean {
    return !this.disposed && !this.contextLost && this.group.visible && this.totalInstances > 0 && !detectPrefersReducedMotion();
  }

  private areFoliageTexturesReady(onReady?: () => void): boolean {
    let pending = false;
    for (const spec of ARCHETYPES) {
      const tex = loadFoliageTexture(spec.key);
      if (!tex) continue;
      const img = tex.image as
        | ({ complete?: boolean; naturalWidth?: number; width?: number } & Partial<EventTarget>)
        | null
        | undefined;
      if (!img) {
        pending = true;
        continue;
      }
      const isComplete = 'complete' in img ? Boolean(img.complete) : true;
      const width = img.naturalWidth ?? img.width ?? 0;
      if (isComplete && width === 0) {
        this.bakeFailed = true;
        return false;
      }
      if (!isComplete || width <= 0) {
        pending = true;
        const target = img as EventTarget;
        if (typeof target.addEventListener === 'function' && !this.boundImgTargets.has(target)) {
          this.boundImgTargets.add(target);
          target.addEventListener('load', () => {
            if (!this.disposed) onReady?.();
          }, { once: true });
          target.addEventListener('error', () => {
            this.bakeFailed = true;
            if (!this.disposed) onReady?.();
          }, { once: true });
        }
      }
    }
    return !pending && !this.bakeFailed;
  }

  private ensureBaked(renderer: THREE.WebGLRenderer, onReady?: () => void): boolean {
    if (this.disposed || this.contextLost || this.bakeFailed) return false;
    if (this.layers.length === ARCHETYPES.length) return true;
    // Skip expensive GPU atlas bake on headless SwiftShader software renderers.
    if (detectSoftwareWebGlRenderer(renderer)) {
      this.bakeFailed = true;
      return false;
    }
    if (!this.areFoliageTexturesReady(onReady)) return false;

    this.disposeLayers();
    try {
      for (const spec of ARCHETYPES) {
        const tpl = buildTreeTemplate(spec.key, spec.tintHex);
        let atlas: SolavisOctahedralImpostorAtlas;
        try {
          atlas = this.builder.bake(renderer, tpl.group, {
            gridSize: 8,
            atlasSize: 512,
            padding: 0.08,
          });
        } finally {
          tpl.dispose();
        }
        const instanced = createSolavisImpostorInstancedMesh(
          atlas,
          Math.max(2048, Math.ceil(SOLAVIS_WORLD_IMPOSTOR_CAPS.high * 0.65)),
          { alphaTest: 0.42, windStrength: 0.06, windSpeed: 1.35, blendFrames: true },
        );
        instanced.mesh.name = `atlas3:terra-cona-octahedral:${spec.key}`;
        instanced.mesh.count = 0;
        const uniforms = patchImpostorMaterialForAtlas(instanced.material);
        this.group.add(instanced.mesh);
        this.layers.push({ key: spec.key, atlas, instanced, uniforms });
      }
      this.lastTier = null;
      return true;
    } catch {
      this.disposeLayers();
      this.bakeFailed = true;
      return false;
    }
  }

  sync(params: {
    readonly renderer: THREE.WebGLRenderer;
    readonly enabled: boolean;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly qualityTier: SolavisQualityTier;
    readonly samples: readonly SolavisImpostorTreeSample[];
    readonly terrainRevKey: string;
    readonly elapsedSec: number;
    readonly sunDirection: readonly [number, number, number];
    readonly sunColor: THREE.ColorRepresentation;
    readonly sunIntensity: number;
    readonly fogColor: THREE.ColorRepresentation;
    readonly fogDensity: number;
    readonly opacity: number;
    readonly postFxActive: boolean;
    readonly bubble: MountedForestBubbleState | null;
    readonly onReady?: () => void;
  }): boolean {
    if (this.disposed || !params.enabled || params.political || params.indoor) {
      this.group.visible = false;
      return false;
    }
    if (!this.ensureBaked(params.renderer, params.onReady)) {
      this.group.visible = false;
      return false;
    }

    const cap = SOLAVIS_WORLD_IMPOSTOR_CAPS[params.qualityTier];
    const shouldRebuild =
      this.lastTier !== params.qualityTier || this.lastRevKey !== params.terrainRevKey;
    if (shouldRebuild) {
      const buckets = new Map<ArchetypeKey, SolavisImpostorTreeSample[]>();
      for (const spec of ARCHETYPES) buckets.set(spec.key, []);
      const count = Math.min(params.samples.length, cap);
      const stride = params.samples.length > count;
      for (let i = 0; i < count; i += 1) {
        const s = params.samples[stride ? Math.floor((i * params.samples.length) / count) : i]!;
        const target = ARCHETYPES.find((a) => a.matchTint(s.tintHex)) ?? ARCHETYPES[0]!;
        buckets.get(target.key)!.push(s);
      }

      let total = 0;
      for (const layer of this.layers) {
        const list = buckets.get(layer.key) ?? [];
        const mesh = layer.instanced.mesh;
        const limit = Math.min(list.length, mesh.instanceMatrix.count);
        for (let i = 0; i < limit; i += 1) {
          const s = list[i]!;
          this.dummy.position.set(s.x, s.y - 0.14, s.z);
          this.dummy.rotation.set(0, s.yawRad, 0);
          this.dummy.scale.setScalar(s.scale * 1.15);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(i, this.dummy.matrix);
        }
        mesh.count = limit;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = limit > 0;
        total += limit;
      }
      this.totalInstances = total;
      this.lastTier = params.qualityTier;
      this.lastRevKey = params.terrainRevKey;
    }

    const reduced = detectPrefersReducedMotion();
    const b = params.bubble;
    for (const layer of this.layers) {
      updateSolavisImpostorMaterial(layer.instanced.material, {
        timeSec: reduced ? 0 : params.elapsedSec,
        windStrength: reduced ? 0 : 0.06,
        sunDirection: params.sunDirection,
        sunColor: params.sunColor,
        sunIntensity: params.sunIntensity,
        fogColor: params.fogColor,
        fogDensity: params.fogDensity,
      });
      layer.uniforms.uPostFxActive.value = params.postFxActive ? 1 : 0;
      layer.uniforms.uImpostorOpacity.value = Math.max(0, Math.min(1, params.opacity));
      if (b && b.active) {
        layer.uniforms.uBubbleCenter.value.set(b.centerX, b.centerZ);
        layer.uniforms.uBubbleInnerR.value = b.innerR;
        layer.uniforms.uBubbleOuterR.value = b.outerR;
      } else {
        layer.uniforms.uBubbleOuterR.value = 0;
      }
    }

    this.group.visible = this.totalInstances > 0 && params.opacity > 0.002;
    return this.group.visible;
  }

  private disposeLayers(): void {
    for (const layer of this.layers) {
      this.group.remove(layer.instanced.mesh);
      layer.instanced.dispose();
      layer.atlas.dispose();
    }
    this.layers = [];
    this.totalInstances = 0;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.group.visible = false;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.contextLost = false;
    this.bakeFailed = false;
    this.disposeLayers();
    this.lastTier = null;
    this.lastRevKey = null;
  }

  getStats(): AtlasOctahedralForestStats {
    return {
      ready: this.isReady(),
      drawCalls: this.layers.filter((l) => l.instanced.mesh.visible && l.instanced.mesh.count > 0).length,
      totalInstances: this.totalInstances,
      visible: this.group.visible,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeLayers();
    this.group.visible = false;
  }
}
