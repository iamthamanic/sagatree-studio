/**
 * face-aaa-materials — CC-14 AAA face PBR material helpers for Solavis (conflict-free with CC-13).
 * Location: src/infrastructure/solavis-engine/face-aaa-materials.ts
 *
 * Provides:
 * - `createSolavisAaaEyeCanvas(irisHex)`: 512px procedural eye with warm off-white sclera,
 *   curved upper-eyelid AO shadow gradient (kills stark white doll-eye look), radial iris
 *   stroma fibers in the hero's exact bust eye color, dark limbal ring, and deep pupil.
 * - `SolavisAaaFaceMaterialAdapter`: applies/restores baked 2K tangent-space `normalMap`,
 *   `roughnessMap`/`aoMap` ORM, shared Skin+Lips material continuity (kills pink Barbie lips),
 *   calibrated Skin SSS sheen/clearcoat, wet cornea clearcoat, and detailStrength-synced scales.
 */
import * as THREE from 'three';

const HEX_RE = /^#[0-9a-f]{6}$/i;

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const safe = HEX_RE.test(hex) ? hex : '#5A3B26';
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

export interface SolavisHeroEyeProfile {
  readonly irisHex: string;
  readonly scleraHex: string;
  readonly irisRadiusRatio: number;
  readonly pupilRadiusRatio: number;
  readonly lidAoStrength: number;
}

const HERO_EYE_PROFILES: Readonly<Record<string, SolavisHeroEyeProfile>> = {
  'mira-kelisan': {
    irisHex: '#5C3B22',
    scleraHex: '#EFECE6',
    irisRadiusRatio: 0.168,
    pupilRadiusRatio: 0.068,
    lidAoStrength: 0.42,
  },
  'oren-vandark': {
    irisHex: '#382216',
    scleraHex: '#F0ECE6',
    irisRadiusRatio: 0.150,
    pupilRadiusRatio: 0.062,
    lidAoStrength: 0.34,
  },
  'brenna-steelsong': {
    irisHex: '#68432A',
    scleraHex: '#EEEAE3',
    irisRadiusRatio: 0.162,
    pupilRadiusRatio: 0.066,
    lidAoStrength: 0.38,
  },
  'selino-drae': {
    irisHex: '#463923',
    scleraHex: '#E6E1D4',
    irisRadiusRatio: 0.152,
    pupilRadiusRatio: 0.060,
    lidAoStrength: 0.46,
  },
};

export function getSolavisHeroEyeProfile(presetId?: string | null): SolavisHeroEyeProfile | null {
  if (!presetId) return null;
  return HERO_EYE_PROFILES[presetId] ?? null;
}

export interface SolavisAaaFaceMaterialSnapshot {
  material: THREE.MeshStandardMaterial;
  colorHex: number | null;
  normalMap: THREE.Texture | null;
  normalScaleX: number;
  normalScaleY: number;
  roughnessMap: THREE.Texture | null;
  aoMap: THREE.Texture | null;
  aoMapIntensity: number;
  roughness: number;
  metalness: number;
  envMapIntensity: number;
  sheen: number;
  sheenRoughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  specularIntensity: number;
}

export interface SolavisAaaFaceMaps {
  readonly normalMap?: THREE.Texture | null;
  readonly roughnessMap?: THREE.Texture | null;
  readonly detailStrength: number;
}

/**
 * Draw a natural 512px eye texture with warm off-white sclera, curved upper-lid AO shadow,
 * radial iris fibers, dark limbal ring, and crisp deep pupil (UV-centered at 0.5, 0.5).
 */
export function createSolavisAaaEyeCanvas(irisHex: string, size = 512): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const [ir, ig, ib] = hexToRgb(irisHex);

  // Warm off-white sclera with gentle corner vascularity / rim darkening
  const scl = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.52);
  scl.addColorStop(0.0, '#EDE7DF');
  scl.addColorStop(0.68, '#DDD3C8');
  scl.addColorStop(0.92, '#BFA99E');
  scl.addColorStop(1.0, '#9E857B');
  ctx.fillStyle = scl;
  ctx.fillRect(0, 0, size, size);

  // Iris base + dark limbal ring
  const irisR = size * 0.24;
  const limbal = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, irisR);
  limbal.addColorStop(0.0, `rgb(${Math.min(255, Math.round(ir * 1.25))}, ${Math.min(255, Math.round(ig * 1.2))}, ${Math.min(255, Math.round(ib * 1.15))})`);
  limbal.addColorStop(0.65, `rgb(${ir}, ${ig}, ${ib})`);
  limbal.addColorStop(0.88, `rgb(${Math.round(ir * 0.42)}, ${Math.round(ig * 0.42)}, ${Math.round(ib * 0.42)})`);
  limbal.addColorStop(1.0, 'rgb(20, 18, 16)');
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = limbal;
  ctx.fill();

  // Subtle radial iris stroma fibers (deterministic)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.94, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 72; i += 1) {
    const ang = (i / 72) * Math.PI * 2;
    const tone = i % 3 === 0 ? 1.32 : i % 2 === 0 ? 0.78 : 1.05;
    ctx.strokeStyle = `rgba(${Math.min(255, Math.round(ir * tone))}, ${Math.min(255, Math.round(ig * tone))}, ${Math.min(255, Math.round(ib * tone))}, 0.28)`;
    ctx.lineWidth = Math.max(1, size * 0.004);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * size * 0.075, cy + Math.sin(ang) * size * 0.075);
    ctx.lineTo(cx + Math.cos(ang) * irisR * 0.94, cy + Math.sin(ang) * irisR * 0.94);
    ctx.stroke();
  }
  ctx.restore();

  // Deep pupil
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.095, 0, Math.PI * 2);
  ctx.fillStyle = '#09090B';
  ctx.fill();

  // Strong upper-eyelid AO shadow gradient across top 38% (eliminates stark doll-eye stare!)
  const lidAo = ctx.createLinearGradient(0, cy - size * 0.34, 0, cy + size * 0.04);
  lidAo.addColorStop(0.0, 'rgba(30, 18, 16, 0.72)');
  lidAo.addColorStop(0.42, 'rgba(36, 22, 18, 0.34)');
  lidAo.addColorStop(0.75, 'rgba(42, 26, 22, 0.08)');
  lidAo.addColorStop(1.0, 'rgba(42, 26, 22, 0.0)');
  ctx.fillStyle = lidAo;
  ctx.fillRect(0, 0, size, size);

  return canvas;
}

function captureMat(mat: THREE.MeshStandardMaterial): SolavisAaaFaceMaterialSnapshot {
  const phys = mat as THREE.MeshPhysicalMaterial;
  return {
    material: mat,
    colorHex: mat.color ? mat.color.getHex() : null,
    normalMap: mat.normalMap ?? null,
    normalScaleX: mat.normalScale?.x ?? 1,
    normalScaleY: mat.normalScale?.y ?? 1,
    roughnessMap: mat.roughnessMap ?? null,
    aoMap: mat.aoMap ?? null,
    aoMapIntensity: mat.aoMapIntensity ?? 1,
    roughness: mat.roughness ?? 1,
    metalness: mat.metalness ?? 0,
    envMapIntensity: mat.envMapIntensity ?? 1,
    sheen: typeof phys.sheen === 'number' ? phys.sheen : 0,
    sheenRoughness: typeof phys.sheenRoughness === 'number' ? phys.sheenRoughness : 0.5,
    clearcoat: typeof phys.clearcoat === 'number' ? phys.clearcoat : 0,
    clearcoatRoughness: typeof phys.clearcoatRoughness === 'number' ? phys.clearcoatRoughness : 0,
    specularIntensity: typeof phys.specularIntensity === 'number' ? phys.specularIntensity : 1,
  };
}

function restoreMat(snap: SolavisAaaFaceMaterialSnapshot): void {
  const mat = snap.material;
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (snap.colorHex !== null && mat.color) mat.color.setHex(snap.colorHex);
  mat.normalMap = snap.normalMap;
  if (mat.normalScale) mat.normalScale.set(snap.normalScaleX, snap.normalScaleY);
  mat.roughnessMap = snap.roughnessMap;
  mat.aoMap = snap.aoMap;
  mat.aoMapIntensity = snap.aoMapIntensity;
  mat.roughness = snap.roughness;
  mat.metalness = snap.metalness;
  mat.envMapIntensity = snap.envMapIntensity;
  if ('sheen' in phys) phys.sheen = snap.sheen;
  if ('sheenRoughness' in phys) phys.sheenRoughness = snap.sheenRoughness;
  if ('clearcoat' in phys) phys.clearcoat = snap.clearcoat;
  if ('clearcoatRoughness' in phys) phys.clearcoatRoughness = snap.clearcoatRoughness;
  if ('specularIntensity' in phys) phys.specularIntensity = snap.specularIntensity;
  mat.needsUpdate = true;
}

/**
 * Applies optional baked 2K tangent-space normalMap + ORM roughness/aoMap to Skin AND Lips
 * (so Lips share exact bust tone & micro-sculpture instead of pink plastic!), plus calibrated
 * skin sheen/dual-lobe specular and synchronized `detailStrength` scaling.
 */
export class SolavisAaaFaceMaterialAdapter {
  private readonly snapshots = new Map<THREE.MeshStandardMaterial, SolavisAaaFaceMaterialSnapshot>();

  private ensureSnapshot(mat: THREE.MeshStandardMaterial): void {
    if (!this.snapshots.has(mat)) {
      this.snapshots.set(mat, captureMat(mat));
    }
  }

  apply(
    skinMesh: THREE.Mesh | null,
    lipsMesh: THREE.Mesh | null,
    eyeMeshes: readonly (THREE.Mesh | null)[],
    maps: SolavisAaaFaceMaps,
    teethMesh?: THREE.Mesh | null,
    tongueMesh?: THREE.Mesh | null,
  ): void {
    const s = clamp01(maps.detailStrength);
    if (s <= 1e-4) {
      this.restore();
      return;
    }

    const applyPbr = (mesh: THREE.Mesh | null, isLips: boolean): void => {
      if (!mesh || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
      const mat = mesh.material;
      this.ensureSnapshot(mat);
      const snap = this.snapshots.get(mat)!;
      if (maps.normalMap) {
        mat.normalMap = maps.normalMap;
        const ns = isLips ? 0.48 * s : 1.0 * s;
        if (mat.normalScale) mat.normalScale.set(ns, ns);
      } else {
        mat.normalMap = snap.normalMap;
        if (mat.normalScale) mat.normalScale.set(snap.normalScaleX, snap.normalScaleY);
      }
      if (maps.roughnessMap) {
        mat.roughnessMap = maps.roughnessMap;
        mat.aoMap = maps.roughnessMap;
        mat.aoMapIntensity = (isLips ? 0.50 : 0.72) * s;
        mat.roughness = isLips ? 0.92 : 1.0;
      } else {
        mat.roughnessMap = snap.roughnessMap;
        mat.aoMap = snap.aoMap;
        mat.aoMapIntensity = snap.aoMapIntensity;
        mat.roughness = isLips ? 0.46 : snap.roughness;
      }
      mat.metalness = 0;
      const phys = mat as THREE.MeshPhysicalMaterial;
      if ('sheen' in phys) phys.sheen = isLips ? 0.08 * s : 0.22 * s;
      if ('sheenRoughness' in phys) phys.sheenRoughness = isLips ? 0.65 : 0.74;
      if ('clearcoat' in phys) phys.clearcoat = isLips ? 0.04 * s : 0.03 * s;
      if ('clearcoatRoughness' in phys) phys.clearcoatRoughness = isLips ? 0.46 : 0.54;
      if ('specularIntensity' in phys) phys.specularIntensity = isLips ? 0.42 : 0.44;
      mat.needsUpdate = true;
    };

    applyPbr(skinMesh, false);
    applyPbr(lipsMesh, true);

    for (const em of eyeMeshes) {
      if (!em || !(em.material instanceof THREE.MeshStandardMaterial)) continue;
      const mat = em.material;
      this.ensureSnapshot(mat);
      mat.roughness = 0.04;
      mat.metalness = 0;
      mat.envMapIntensity = 0.42;
      const phys = mat as THREE.MeshPhysicalMaterial;
      if ('clearcoat' in phys) phys.clearcoat = 1.0;
      if ('clearcoatRoughness' in phys) phys.clearcoatRoughness = 0.03;
      mat.needsUpdate = true;
    }

    // Natural bright ivory enamel Teeth & muted pink-red Tongue (no dark lump at jawOpen=0.7!)
    if (teethMesh && teethMesh.material instanceof THREE.MeshStandardMaterial) {
      const mat = teethMesh.material;
      this.ensureSnapshot(mat);
      if (mat.color) mat.color.set('#EAE5DC');
      mat.roughness = 0.24;
      mat.metalness = 0;
      const phys = mat as THREE.MeshPhysicalMaterial;
      if ('clearcoat' in phys) phys.clearcoat = 0.35;
      if ('clearcoatRoughness' in phys) phys.clearcoatRoughness = 0.18;
      mat.needsUpdate = true;
    }
    if (tongueMesh && tongueMesh.material instanceof THREE.MeshStandardMaterial) {
      const mat = tongueMesh.material;
      this.ensureSnapshot(mat);
      if (mat.color) mat.color.set('#9A5656');
      mat.roughness = 0.42;
      mat.metalness = 0;
      const phys = mat as THREE.MeshPhysicalMaterial;
      if ('clearcoat' in phys) phys.clearcoat = 0.25;
      if ('clearcoatRoughness' in phys) phys.clearcoatRoughness = 0.28;
      mat.needsUpdate = true;
    }
  }

  restore(): void {
    for (const snap of this.snapshots.values()) {
      restoreMat(snap);
    }
    this.snapshots.clear();
  }

  dispose(): void {
    this.restore();
  }
}
