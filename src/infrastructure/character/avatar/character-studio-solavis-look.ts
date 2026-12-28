/**
 * character-studio-solavis-look — SOLAVIS-06 Soft-Toon + Silhouette Outline & SOLAVIS-05 Telemetry controller.
 * Location: src/infrastructure/character/avatar/character-studio-solavis-look.ts
 *
 * Zero React. Consumes Solavis Engine exclusively via `../../solavis-engine`.
 * - Default look = `palworld-overwatch-soft-real` (`soft-toon` + crisp dark silhouette outline).
 * - Live `soft-toon` <-> `pbr` toggle via `uSoftToonWeight` without material/texture leaks.
 * - Detaches outlines & disposes Soft-Toon hooks BEFORE `VRMUtils.deepDispose` or slot unmount.
 * - Syncs outline hull visibility with hidden meshes (underwear, tusks, outfits, base-face capture).
 */
import * as THREE from 'three';
import {
  SolavisFrameTelemetry,
  SolavisSilhouetteOutlineController,
  applySolavisSoftToonShading,
  disposeSolavisSoftToonShading,
  updateSolavisSoftToonShading,
  type SolavisFrameTelemetrySnapshot,
  type SolavisOutlineStats,
  type SolavisQualityTier,
  type SolavisSoftToonLightingMood,
  type SolavisSoftToonMode,
  type SolavisSoftToonSurfaceKind,
} from '../../solavis-engine';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';

export interface CharacterStudioSolavisLookState {
  readonly mode: SolavisSoftToonMode;
  readonly lightingMood: SolavisSoftToonLightingMood;
  readonly outlineEnabled: boolean;
  readonly outlineStats: SolavisOutlineStats;
  readonly softToonMeshCount: number;
}

const DEFAULT_OUTLINE_OPTIONS = {
  color: '#231917',
  widthFactor: 0.00115,
  minWorldWidth: 0.0008,
  maxWorldWidth: 0.0038,
} as const;

const SKIN_NAME_RE = /(?:skin|lips?|nails?|body_base|face|head_skin|torso)/i;
const METAL_NAME_RE = /(?:metal|steel|iron|gold|bronze|brass|chrome|cyber|plate|armor_plate|optic|jaw_plate|buckle|ring|port|antenna|visor)/i;
const GARMENT_NAME_RE = /(?:underwear|garment|outfit|cloth|fabric|robe|tunic|jacket|coat|cloak|pant|boot|belt|leather|linen|silk|wool|sleeve|collar|wrap)/i;
const HAIR_NAME_RE = /(?:^|[^a-z])(?:hair|beard|eyebrow|eyebrows|brow|brows)(?:$|[^a-z])/i;
const EYE_EXCL_RE = /(?:^|[^a-z])(?:eye|eyes|lefteye|righteye|eyeball|cornea|sclera|iris|pupil|eyelash|eyelashes|lash|lashes|tearline)(?:$|[^a-z])/i;

function toSolavisMood(mode: AvatarLightingModeId): SolavisSoftToonLightingMood {
  if (mode === 'tavern') return 'tavern';
  if (mode === 'cyberpunk_neon') return 'cyberpunk_neon';
  return 'daylight';
}

function classifySurfaceKind(meshName: string, mat: THREE.Material): SolavisSoftToonSurfaceKind | null {
  const matName = mat.name ?? '';
  const combined = `${meshName} ${matName}`;
  if (EYE_EXCL_RE.test(combined)) return null;
  const ud = mat.userData as { solavisHair?: unknown; solavisOutline?: boolean } | undefined;
  if (ud?.solavisHair !== undefined || ud?.solavisOutline === true) return null;
  if (HAIR_NAME_RE.test(combined)) return 'hair';
  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    if (mat.metalness >= 0.45) return 'metal';
  }
  if (METAL_NAME_RE.test(matName) || (METAL_NAME_RE.test(meshName) && !SKIN_NAME_RE.test(matName))) {
    return 'metal';
  }
  if (GARMENT_NAME_RE.test(matName) || GARMENT_NAME_RE.test(meshName)) {
    return 'garment';
  }
  if (SKIN_NAME_RE.test(matName) || SKIN_NAME_RE.test(meshName)) {
    return 'skin';
  }
  return 'garment';
}

function isObjectEffectivelyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Calibrated soft-real daylight tuning so characters read warm & clean like Golden Refs
 * (`human-female-style-ref.png` / `human-male-style-ref.png`), never gray or chalky.
 */
function skinOverridesForMood(mood: SolavisSoftToonLightingMood): {
  shadowTint?: string;
  shadowStrength?: number;
  specColor?: string;
  specStrength?: number;
  specPower?: number;
  rimStrength?: number;
} {
  if (mood === 'tavern') {
    return { shadowTint: '#B97856', shadowStrength: 0.44, specColor: '#FFE8C8', specStrength: 0.22, specPower: 22, rimStrength: 0.34 };
  }
  if (mood === 'cyberpunk_neon') {
    return { shadowTint: '#7C64A8', shadowStrength: 0.44, specColor: '#E8FCFF', specStrength: 0.26, specPower: 26, rimStrength: 0.44 };
  }
  return { shadowTint: '#CE9276', shadowStrength: 0.38, specColor: '#FFF5EB', specStrength: 0.24, specPower: 24, rimStrength: 0.24 };
}

export class CharacterStudioSolavisLookController {
  private readonly outline: SolavisSilhouetteOutlineController;
  private readonly telemetry = new SolavisFrameTelemetry(60);
  private readonly trackedRoots = new Set<THREE.Object3D>();
  private mode: SolavisSoftToonMode = 'pbr';
  private mood: SolavisSoftToonLightingMood = 'daylight';
  private qualityTier: SolavisQualityTier = 'high';
  private outlineEnabled = false;
  private captureSuspended = false;
  private lastFrameTimestampMs = 0;
  private disposed = false;

  constructor(initialQualityTier: SolavisQualityTier = 'high') {
    this.qualityTier = initialQualityTier;
    this.outline = new SolavisSilhouetteOutlineController({
      ...DEFAULT_OUTLINE_OPTIONS,
      qualityTier: initialQualityTier,
      enabled: true,
    });
  }

  private applySoftToonToSubtree(root: THREE.Object3D): number {
    const mode = this.mode;
    const mood = this.mood;
    const skinTuning = skinOverridesForMood(mood);
    let touched = 0;
    const seen = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || seen.has(mat)) continue;
        seen.add(mat);
        const surfaceKind = classifySurfaceKind(obj.name ?? '', mat);
        if (!surfaceKind || surfaceKind === 'hair') continue;
        if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshPhysicalMaterial)) {
          continue;
        }
        const extra = surfaceKind === 'skin' ? skinTuning : {};
        const res = applySolavisSoftToonShading(mat, {
          mode,
          lightingMood: mood,
          surfaceKind,
          ...extra,
        });
        touched += res.length;
      }
    });

    return touched;
  }

  attachModel(
    root: THREE.Object3D,
    options: {
      readonly enabled: boolean;
      readonly lightingMode: AvatarLightingModeId;
      readonly qualityTier: SolavisQualityTier;
    },
  ): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    this.trackedRoots.add(root);
    this.applySoftToonToSubtree(root);
    this.outline.attach(root, {
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  attachSlot(
    slotRoot: THREE.Object3D,
    options: {
      readonly enabled: boolean;
      readonly lightingMode: AvatarLightingModeId;
      readonly qualityTier: SolavisQualityTier;
    },
  ): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    this.trackedRoots.add(slotRoot);
    this.applySoftToonToSubtree(slotRoot);
    this.outline.attach(slotRoot, {
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  detachSlot(slotRoot: THREE.Object3D): void {
    if (this.disposed) return;
    this.outline.detach(slotRoot);
    disposeSolavisSoftToonShading(slotRoot);
    this.trackedRoots.delete(slotRoot);
  }

  detachModel(root: THREE.Object3D): void {
    if (this.disposed) return;
    this.outline.detach(root);
    disposeSolavisSoftToonShading(root);
    this.trackedRoots.delete(root);
  }

  syncModeAndLighting(options: {
    readonly enabled: boolean;
    readonly lightingMode: AvatarLightingModeId;
    readonly qualityTier: SolavisQualityTier;
  }): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    const skinTuning = skinOverridesForMood(this.mood);

    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const surfaceKind = classifySurfaceKind(obj.name ?? '', mat);
          if (!surfaceKind || surfaceKind === 'hair') continue;
          updateSolavisSoftToonShading(mat, {
            mode: this.mode,
            lightingMood: this.mood,
            ...(surfaceKind === 'skin' ? skinTuning : {}),
          });
        }
      });
    }

    this.outline.update({
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  /** Temporarily hide outline hulls during base-face capture without changing user toggle. */
  setCaptureSuspended(suspended: boolean): void {
    if (this.disposed || this.captureSuspended === suspended) return;
    this.captureSuspended = suspended;
    if (suspended) {
      for (const root of this.trackedRoots) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData?.solavisOutline === true) obj.visible = false;
        });
      }
      return;
    }
    this.syncVisibility();
  }

  /** Hide outline hulls whose source mesh or ancestor group is hidden (underwear, tusks, outfits). */
  syncVisibility(): void {
    if (this.disposed) return;
    if (this.captureSuspended) {
      for (const root of this.trackedRoots) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData?.solavisOutline === true) obj.visible = false;
        });
      }
      return;
    }
    this.outline.update();
    if (!this.outlineEnabled || this.qualityTier === 'lite') return;
    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.userData?.solavisOutline === true && obj.parent) {
          if (!isObjectEffectivelyVisible(obj.parent)) {
            obj.visible = false;
          }
        }
      });
    }
  }

  recordFrame(
    rendererInfo: THREE.WebGLInfo | null | undefined,
    activeSamples: number,
  ): void {
    if (this.disposed) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtMs = this.lastFrameTimestampMs > 0 ? now - this.lastFrameTimestampMs : 16.67;
    this.lastFrameTimestampMs = now;
    this.telemetry.recordFrame({
      frameTimeMs: dtMs > 0 && dtMs < 5000 ? dtMs : 16.67,
      rendererInfo,
      activeSamples,
    });
  }

  getTelemetrySnapshot(): SolavisFrameTelemetrySnapshot {
    return this.telemetry.snapshot();
  }

  getState(): CharacterStudioSolavisLookState {
    let softToonMeshCount = 0;
    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.some((m) => (m?.userData as { solavisSoftToon?: unknown } | undefined)?.solavisSoftToon !== undefined)) {
          softToonMeshCount += 1;
        }
      });
    }
    return {
      mode: this.mode,
      lightingMood: this.mood,
      outlineEnabled: this.outlineEnabled,
      outlineStats: this.outline.getStats(),
      softToonMeshCount,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const root of Array.from(this.trackedRoots)) {
      this.outline.detach(root);
      disposeSolavisSoftToonShading(root);
    }
    this.trackedRoots.clear();
    this.outline.dispose();
    this.telemetry.reset();
  }
}
