/**
 * Allowlisted trait & wearable asset keys — Infrastructure only (CC-03).
 * Location: src/infrastructure/character/avatar/trait-asset-allowlist.ts
 *
 * Maps logical trait ids to opaque keys (`trait:<group>:<id>`) and shipped
 * self-hosted CC0-1.0 GLB assets under `/assets/avatars/traits/` and
 * `/assets/avatars/wearables/`. Zero remote URLs, zero Meshy credits.
 */

import {
  MODULAR_WARDROBE_PIECES,
  getTraitOption,
  isAllowedModularWardrobePieceId,
  isAllowedTraitId,
  type AvatarTraitGroupId,
  type EquipmentHideRegion,
  type ModularWardrobeSlot,
} from '../../../domains/character/avatar';

/** Opaque allowlisted key — never a free-form https URL. */
export type TraitAssetKey = `trait:${AvatarTraitGroupId}:${string}`;

export type ModularBodyVariant = 'masculine' | 'feminine' | 'neutral';

export type ModularAssetLayerKind =
  | 'hair'
  | 'beard'
  | 'eyebrows'
  | 'outfit'
  | 'armor'
  | 'head-prop'
  | 'cyberware'
  | 'modular-top'
  | 'modular-outerwear'
  | 'modular-gloves'
  | 'modular-belt'
  | 'modular-bottom'
  | 'modular-boots';

export interface ModularTraitAssetSpec {
  readonly id: string;
  readonly groupId: AvatarTraitGroupId;
  readonly layerKind: ModularAssetLayerKind;
  readonly pathTemplate: string;
  readonly hideRegions: readonly EquipmentHideRegion[];
  readonly hideRegionsByVariant?: Partial<Record<ModularBodyVariant, readonly EquipmentHideRegion[]>>;
  readonly isArmor?: boolean;
}

const HAIR_IDS = [
  'short',
  'long',
  'braided',
  'wild',
  'topknot',
  'silver-cascade',
  'warrior-mohawk',
  'dwarf-braids',
  'mage-hood-hair',
  'buzz-undercut',
  'neon-spikes',
  'data-cables',
  'zero-g-float',
  'crew-cut',
  'ponytail-tech',
  'mira-hair',
  'oren-hair',
  'brenna-hair',
  'selino-hair',
] as const;

const BEARD_IDS = [
  'beard-short',
  'beard-full',
  'beard-braided',
  'goatee',
  'stubble-cyber',
  'mustache-thin',
] as const;

const EYEBROW_IDS = [
  'eyebrow-natural',
  'eyebrow-thick',
  'eyebrow-arched',
  'eyebrow-sharp',
  'eyebrow-scarred',
  'eyebrow-noble',
] as const;

const OUTFIT_SPECS: Readonly<
  Record<
    string,
    {
      hideRegions: readonly EquipmentHideRegion[];
      hideRegionsByVariant?: Partial<Record<ModularBodyVariant, readonly EquipmentHideRegion[]>>;
      isArmor?: boolean;
    }
  >
> = {
  robe: { hideRegions: ['torso', 'arms', 'legs'] },
  armor: { hideRegions: ['torso', 'legs', 'feet'], isArmor: true },
  leather: { hideRegions: ['torso', 'legs', 'feet'] },
  noble: {
    hideRegions: ['torso', 'arms', 'feet'],
    hideRegionsByVariant: { masculine: ['torso', 'arms', 'legs', 'feet'] },
  },
  'ranger-cloak': { hideRegions: ['torso', 'arms', 'legs'] },
  'monk-wraps': { hideRegions: ['torso', 'arms', 'legs'] },
  casual: {
    hideRegions: ['torso', 'arms', 'legs', 'feet'],
    hideRegionsByVariant: {
      feminine: ['torso', 'legs', 'feet'],
      neutral: ['torso', 'legs', 'feet'],
    },
  },
  'flight-suit': { hideRegions: ['torso', 'arms', 'legs', 'feet'] },
  'corpo-suit': { hideRegions: ['torso', 'arms', 'legs', 'feet'] },
  'street-synth': { hideRegions: ['torso', 'arms', 'legs', 'feet'] },
  'marine-armor': { hideRegions: ['torso', 'legs', 'feet'], isArmor: true },
  'lab-coat': { hideRegions: ['torso', 'arms', 'legs', 'feet'] },
  'void-cloak': { hideRegions: ['torso', 'legs', 'feet'] },
};

const HEAD_PROP_IDS = ['horns-curved', 'horns-small', 'horns-ram', 'antennae'] as const;
const ACCESSORY_PROP_IDS = ['tiara', 'eyepatch', 'goggles', 'amulet'] as const;
const CYBERWARE_IDS = [
  'optic-implant',
  'jaw-plate',
  'cranial-ports',
  'hud-lens',
  'neural-lace',
] as const;

const HAIR_SET = new Set<string>(HAIR_IDS);
const BEARD_SET = new Set<string>(BEARD_IDS);
const EYEBROW_SET = new Set<string>(EYEBROW_IDS);
const HEAD_PROP_SET = new Set<string>(HEAD_PROP_IDS);
const ACCESSORY_PROP_SET = new Set<string>(ACCESSORY_PROP_IDS);
const CYBERWARE_SET = new Set<string>(CYBERWARE_IDS);

export const MODULAR_TRAIT_3D_GROUPS: readonly AvatarTraitGroupId[] = [
  'hair',
  'ears',
  'clothing',
  'accessory',
];

const VALID_VARIANTS = new Set<ModularBodyVariant>(['masculine', 'feminine', 'neutral']);
const ALLOWED_GLB_URL_RE =
  /^\/assets\/avatars\/(traits\/(hair|beard|eyebrows|head-props|cyberware)|wearables\/(outfits|modular\/(top|outerwear|gloves|belt|bottom|boots)))\/[a-z0-9-]+\/(masculine|feminine|neutral)\.glb$/;

/**
 * Exact 23 canonical hero modular pieces shipped at LOD0 Showcase (24-32k tris, 2K Base+Normal, 1K ORM, WebP+Meshopt).
 * Only these `(categoryPath/id/variant)` pairs resolve under `/assets/avatars/showcase/`; all other traits,
 * cross-worn variants, and mobile `lite` sessions stay strictly on LOD1 with zero 404 probes.
 */
export const SHOWCASE_HERO_MODULAR_PATHS: ReadonlySet<string> = new Set([
  // Mira Kelisan (feminine, 6 pieces)
  'traits/hair/mira-hair/feminine.glb',
  'wearables/modular/top/mira-corset-top/feminine.glb',
  'wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
  'wearables/modular/belt/mira-belt/feminine.glb',
  'wearables/modular/bottom/mira-trousers-beltless/feminine.glb',
  'wearables/modular/boots/mira-boots/feminine.glb',
  // Oren Vandark (masculine, 6 pieces)
  'traits/hair/oren-hair/masculine.glb',
  'wearables/modular/top/oren-shirt/masculine.glb',
  'wearables/modular/outerwear/oren-brigandine/masculine.glb',
  'wearables/modular/gloves/oren-gloves/masculine.glb',
  'wearables/modular/bottom/oren-trousers/masculine.glb',
  'wearables/modular/boots/oren-boots/masculine.glb',
  // Brenna Steelsong (feminine, 5 pieces)
  'traits/hair/brenna-hair/feminine.glb',
  'wearables/modular/top/brenna-doublet/feminine.glb',
  'wearables/modular/outerwear/brenna-chestplate/feminine.glb',
  'wearables/modular/bottom/brenna-trousers/feminine.glb',
  'wearables/modular/boots/brenna-boots/feminine.glb',
  // Selino Drae (masculine, 6 pieces)
  'traits/hair/selino-hair/masculine.glb',
  'wearables/modular/top/selino-tunic/masculine.glb',
  'wearables/modular/outerwear/selino-coat/masculine.glb',
  'wearables/modular/belt/selino-sash/masculine.glb',
  'wearables/modular/bottom/selino-trousers/masculine.glb',
  'wearables/modular/boots/selino-boots/masculine.glb',
]);

export function resolveModularShowcaseGlbUrl(
  baseLod1Url: string,
  qualityTier: 'high' | 'balanced' | 'lite',
): string {
  if (qualityTier === 'lite') return baseLod1Url;
  const prefix = '/assets/avatars/';
  if (!baseLod1Url.startsWith(prefix)) return baseLod1Url;
  const rel = baseLod1Url.slice(prefix.length);
  if (!SHOWCASE_HERO_MODULAR_PATHS.has(rel)) return baseLod1Url;
  return `${prefix}showcase/${rel}`;
}

export function isShowcaseModularGlbUrl(url: string): boolean {
  const prefix = '/assets/avatars/showcase/';
  if (!url.startsWith(prefix)) return false;
  return SHOWCASE_HERO_MODULAR_PATHS.has(url.slice(prefix.length));
}

const NON_ARMOR_CATEGORIES = new Set([
  'weapon',
  'consumable',
  'tool',
  'container',
  'misc',
  'shield',
]);

const CORE_ARMOR_ID_MAP: Readonly<Record<string, string>> = {
  'core.armor.light': 'leather',
  'core.armor.medium': 'armor',
  'core.armor.heavy': 'armor',
  'core.armor.robe': 'robe',
};

export function resolveModularBodyVariantFromModelUrl(
  modelUrl: string | null | undefined,
): ModularBodyVariant {
  if (!modelUrl) return 'masculine';
  const pathname = (modelUrl.split(/[?#]/)[0] ?? '').toLowerCase();
  const match = /(^|\/)assets\/avatars\/species\/sagatree-master-(feminine|neutral|masculine)-v\d+\.vrm$/.exec(
    pathname,
  );
  if (match?.[2] === 'feminine') return 'feminine';
  if (match?.[2] === 'neutral') return 'neutral';
  return 'masculine';
}

export function hasModular3dAsset(
  groupId: AvatarTraitGroupId,
  traitId: string,
): boolean {
  return resolveModularTraitAssetSpec(groupId, traitId) !== null;
}

export function resolveModularTraitAssetSpec(
  groupId: AvatarTraitGroupId,
  traitId: string,
): ModularTraitAssetSpec | null {
  const id = traitId.trim().toLowerCase();
  if (!id || id === 'none' || id === 'bald') return null;

  if (groupId === 'hair') {
    if (HAIR_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'hair',
        pathTemplate: `/assets/avatars/traits/hair/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (BEARD_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'beard',
        pathTemplate: `/assets/avatars/traits/beard/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (EYEBROW_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'eyebrows',
        pathTemplate: `/assets/avatars/traits/eyebrows/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    return null;
  }

  if (groupId === 'clothing') {
    const outfit = Object.prototype.hasOwnProperty.call(OUTFIT_SPECS, id) ? OUTFIT_SPECS[id] : undefined;
    if (!outfit) return null;
    return {
      id,
      groupId,
      layerKind: outfit.isArmor ? 'armor' : 'outfit',
      pathTemplate: `/assets/avatars/wearables/outfits/${id}/{variant}.glb`,
      hideRegions: outfit.hideRegions,
      ...(outfit.hideRegionsByVariant ? { hideRegionsByVariant: outfit.hideRegionsByVariant } : {}),
      isArmor: Boolean(outfit.isArmor),
    };
  }

  if (groupId === 'ears' && HEAD_PROP_SET.has(id)) {
    return resolveModularHornAssetSpec(id);
  }

  if (groupId === 'accessory') {
    if (ACCESSORY_PROP_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'head-prop',
        pathTemplate: `/assets/avatars/traits/head-props/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (CYBERWARE_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'cyberware',
        pathTemplate: `/assets/avatars/traits/cyberware/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
  }

  return null;
}

export function resolveModularHornAssetSpec(
  hornTraitId: string | null | undefined,
): ModularTraitAssetSpec | null {
  const id = hornTraitId?.trim().toLowerCase() ?? '';
  if (!id || id === 'none' || !HEAD_PROP_SET.has(id)) return null;
  const folderId = id === 'horns-ram' ? 'horns-curved' : id;
  return {
    id,
    groupId: 'ears',
    layerKind: 'head-prop',
    pathTemplate: `/assets/avatars/traits/head-props/${folderId}/{variant}.glb`,
    hideRegions: [],
  };
}

const MODULAR_HIDE_REGIONS_BY_SLOT: Readonly<Record<ModularWardrobeSlot, readonly EquipmentHideRegion[]>> = {
  top: ['torso'],
  outerwear: ['arms'],
  gloves: ['hands'],
  belt: [],
  bottom: ['legs'],
  boots: ['feet'],
};

export function resolveModularWardrobePieceSpec(
  slot: ModularWardrobeSlot,
  pieceId: string | null | undefined,
): ModularTraitAssetSpec | null {
  const id = pieceId?.trim().toLowerCase() ?? '';
  if (!id || id === 'none' || !isAllowedModularWardrobePieceId(slot, id)) return null;
  const hideRegions: readonly EquipmentHideRegion[] =
    id === 'oren-brigandine'
      ? ['torso', 'arms']
      : id === 'brenna-chestplate'
        ? ['torso']
        : MODULAR_HIDE_REGIONS_BY_SLOT[slot];
  return {
    id,
    groupId: 'clothing',
    layerKind: `modular-${slot}`,
    pathTemplate: `/assets/avatars/wearables/modular/${slot}/${id}/{variant}.glb`,
    hideRegions,
    isArmor: slot === 'outerwear' && (id === 'oren-brigandine' || id === 'brenna-chestplate'),
  };
}

export function resolveModularTraitGlbUrl(
  spec: ModularTraitAssetSpec,
  variant: ModularBodyVariant,
): string {
  const safeVariant: ModularBodyVariant = VALID_VARIANTS.has(variant) ? variant : 'masculine';
  const resolved = spec.pathTemplate.replace('{variant}', safeVariant);
  if (!ALLOWED_GLB_URL_RE.test(resolved)) {
    throw new Error(`Disallowed modular asset URL: ${resolved}`);
  }
  return resolved;
}

/**
 * Resolve an Inventory-v2 equipped `body` armor item to a shipped CC-03 3D outfit/armor id.
 * Fail-closed on non-armor categories (`weapon`, `consumable`, `tool`, `container`, `misc`, `shield`).
 */
export function resolveInventoryArmorOutfitId(item: {
  id?: string;
  name?: string;
  category?: string;
  tags?: readonly string[];
}): string | null {
  const cat = (item.category ?? '').trim().toLowerCase();
  if (cat && NON_ARMOR_CATEGORIES.has(cat)) return null;

  const exactId = (item.id ?? '').trim().toLowerCase();
  if (exactId.startsWith('hero.')) return null;
  if (exactId && Object.prototype.hasOwnProperty.call(CORE_ARMOR_ID_MAP, exactId)) {
    return CORE_ARMOR_ID_MAP[exactId];
  }

  const hay = [item.id ?? '', item.name ?? '', ...(item.tags ?? [])]
    .join(' ')
    .toLowerCase();
  if (!hay.trim()) return null;

  if (/\b(void[- ]?mantel|void[- ]?cloak)\b/.test(hay)) return 'void-cloak';
  if (/\b(street[- ]?synth)\b/.test(hay)) return 'street-synth';
  if (/\b(corpo[- ]?suit|corpo[- ]?anzug)\b/.test(hay)) return 'corpo-suit';
  if (/\b(flight[- ]?suit|fluganzug)\b/.test(hay)) return 'flight-suit';
  if (/\b(lab[- ]?coat|laborkittel)\b/.test(hay)) return 'lab-coat';
  if (/\b(marine|exo[- ]?armor|power[- ]?armor|sci[- ]?fi[- ]?armor|raumrüstung|panzeranzug)\b/.test(hay)) {
    return 'marine-armor';
  }
  if (/\b(plate|plattenrüstung|platten|kettenhemd|kettenrüstung|ritter|stahlrüstung|cuirass|brustpanzer)\b/.test(hay)) {
    return 'armor';
  }
  if (/\b(leather|lederrüstung|lederwams|leder|brigandine|wams)\b/.test(hay)) {
    return 'leather';
  }
  if (/\b(robe|magierrobe|mantel|cloak|gewand|tunic|tunika)\b/.test(hay)) {
    return 'robe';
  }
  if (cat === 'armor' || /\b(armor|rüstung)\b/.test(hay)) {
    return 'armor';
  }
  return null;
}

export function listAllShippedModularAssetSpecs(): readonly ModularTraitAssetSpec[] {
  const out: ModularTraitAssetSpec[] = [];
  for (const id of HAIR_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of BEARD_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of EYEBROW_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of Object.keys(OUTFIT_SPECS)) {
    const s = resolveModularTraitAssetSpec('clothing', id);
    if (s) out.push(s);
  }
  for (const id of HEAD_PROP_IDS) {
    const s = resolveModularTraitAssetSpec('ears', id);
    if (s) out.push(s);
  }
  for (const id of [...ACCESSORY_PROP_IDS, ...CYBERWARE_IDS]) {
    const s = resolveModularTraitAssetSpec('accessory', id);
    if (s) out.push(s);
  }
  for (const p of MODULAR_WARDROBE_PIECES) {
    const s = resolveModularWardrobePieceSpec(p.slot, p.id);
    if (s) out.push(s);
  }
  return out;
}

export function toTraitAssetKey(
  groupId: AvatarTraitGroupId,
  traitId: string,
): TraitAssetKey | undefined {
  const trimmed = traitId.trim();
  if (!isAllowedTraitId(groupId, trimmed)) return undefined;
  return `trait:${groupId}:${trimmed}`;
}

export function parseTraitAssetKey(
  assetKey: string,
): { groupId: AvatarTraitGroupId; traitId: string } | undefined {
  const match = /^trait:(head|ears|hair|clothing|accessory):([a-z0-9-]+)$/.exec(assetKey.trim());
  if (!match) return undefined;
  const groupId = match[1] as AvatarTraitGroupId;
  const traitId = match[2];
  if (!isAllowedTraitId(groupId, traitId)) return undefined;
  return { groupId, traitId };
}

export type TraitThumbnailGroup = 'hair' | 'beard' | 'eyebrows' | 'ears' | 'clothing' | 'accessory';

export function resolveTraitThumbnailUrl(group: TraitThumbnailGroup, traitId: string): string | null {
  const clean = traitId.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(clean)) return null;
  return `/assets/avatars/thumbs/${group}/${clean}.webp`;
}

export function resolveTraitDisplayName(
  groupId: AvatarTraitGroupId,
  traitId: string,
): string {
  return getTraitOption(groupId, traitId)?.label ?? traitId;
}
