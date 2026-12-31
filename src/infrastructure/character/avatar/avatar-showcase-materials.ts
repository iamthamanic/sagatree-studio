/**
 * avatar-showcase-materials — Thin character adapter delegating reversible `MeshPhysicalMaterial`
 * showcase upgrades to the Solavis Engine barrel (`src/infrastructure/solavis-engine/index.ts`).
 * Location: src/infrastructure/character/avatar/avatar-showcase-materials.ts
 */
import * as THREE from 'three';
import {
  applySolavisShowcaseMaterials,
  disposeSolavisShowcaseMaterialResources,
  restoreSolavisShowcaseMaterials,
  type SolavisQualityTier,
  type SolavisShowcaseSurfaceKind,
} from '../../solavis-engine';
import { isMeshyHairMaterial } from './avatar-creator-shader-hair';

export function resolveShowcaseTierForStudio(
  engineTier: SolavisQualityTier,
  controlMode: 'editor' | 'live',
): SolavisQualityTier {
  return controlMode === 'live' ? 'lite' : engineTier;
}

const FABRIC_RE =
  /(?:mira-petrol-coat|oren-shirt|brenna-doublet|selino-tunic|selino-coat|selino-sash|linen|tunika|cloak|coat|robe|shirt|sash)/i;
const LEATHER_RE =
  /(?:mira-corset-top|mira-belt|mira-trousers|mira-boots|oren-brigandine|oren-gloves|oren-trousers|oren-boots|brenna-trousers|brenna-boots|selino-trousers|selino-boots|selino-satchel|traveler-backpack|leather|belt|boot|glove|trouser|corset|brigandine)/i;
const METAL_RE =
  /(?:brenna-chestplate|brenna-runehammer|brenna-runegauntlet|mira-dagger|oren-shortsword|selino-amulet|chestplate|plate|sword|dagger|hammer|amulet|steel|iron|brass|gold|metal)/i;
const RUNE_CRYSTAL_RE = /brenna-runegauntlet/i;
const isTurquoiseCrystal = (r: number, g: number, b: number): boolean =>
  g > r + 0.08 && b > r + 0.08 && g > 0.30 && b > 0.28;

export function classifyShowcaseSurfaceKind(
  assetUrl: string | undefined,
  mat: THREE.Material,
): SolavisShowcaseSurfaceKind {
  if (isMeshyHairMaterial(mat)) return 'hair';
  const name = mat.name ?? '';
  if (/lining_/i.test(name)) return 'fabric';
  if (mat instanceof THREE.MeshStandardMaterial && mat.metalness >= 0.45 && !mat.metalnessMap) {
    return 'metal';
  }
  // Check explicit material name first so straps/grips inside armor/weapon GLBs stay non-metallic.
  if (FABRIC_RE.test(name)) return 'fabric';
  if (LEATHER_RE.test(name)) return 'leather';
  if (METAL_RE.test(name)) return 'metal';
  const url = assetUrl ?? '';
  if (FABRIC_RE.test(url)) return 'fabric';
  if (LEATHER_RE.test(url)) return 'leather';
  if (METAL_RE.test(url)) return 'metal';
  return 'default';
}

export function applyShowcaseMaterialsToRoot(
  root: THREE.Object3D,
  assetUrl: string | undefined,
  qualityTier: SolavisQualityTier,
): number {
  return applySolavisShowcaseMaterials(root, {
    qualityTier,
    classifySurface: (mat) => classifyShowcaseSurfaceKind(assetUrl, mat),
    enableEmissiveAccent: Boolean(assetUrl && RUNE_CRYSTAL_RE.test(assetUrl)),
    emissiveAccentHex: '#18D8D0',
    emissiveAccentMatcher: isTurquoiseCrystal,
  });
}

export function restoreShowcaseMaterialsFromRoot(root: THREE.Object3D): void {
  restoreSolavisShowcaseMaterials(root);
}

export function disposeSharedShowcaseMaterialResources(): void {
  disposeSolavisShowcaseMaterialResources();
}
