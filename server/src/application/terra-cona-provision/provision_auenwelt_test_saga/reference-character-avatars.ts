/**
 * reference-character-avatars — Starter appearance profiles (CC-11 modular single-piece wardrobe for all 4 heroes) for the 4 canonical Terra Cona heroes.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts
 *
 * All 4 heroes wear removable modular single-piece garments (`creator_style.wardrobe`) over clean base underwear bodies,
 * with zero baked weapons or items. Exact palette matches the `v4 clean` turnaround references:
 * - Mira Kelisan (`tc-ch-mira-kelisan`): Elf, F, 168 cm, hair #C88A52, eyes #5B3A24, skin #E0AF92, elf ears, `mira-hair` + modular wardrobe
 * - Oren Vandark (`tc-ch-oren-vandark`): Human, M, 180 cm, hair #2A1F1A, eyes #5A3B26, skin #DEA98B, `oren-hair` + modular wardrobe
 * - Brenna Steelsong (`tc-ch-brenna-steelsong`): Dwarf, F, 137 cm, hair #261C18 + #7E4FB0, eyes #536C47, skin #E8AB8B, freckles, `brenna-hair` + modular wardrobe
 * - Selino Drae (`tc-ch-selino-drae`): Orc, M, 198 cm, hair #261E20, eyes #BB802E, skin #92915B, orc ears, `selino-hair` + modular wardrobe
 *
 * Zero edits to existing user-customized avatars: provisioner only seeds on create or backfills
 * when `sheet.appearance.avatar` is missing or matches an exact unmodified Slice-2, Slice-3, Slice-4 (CC-09B), or Slice-5 (CC-10A/CC-10B) starter snapshot.
 */

export interface ReferenceSkinLayer {
  readonly id: string;
  readonly kind: 'freckles' | 'rune_tattoo' | 'scar' | 'warpaint' | 'makeup_lips' | 'makeup_eyeshadow' | 'cyberware_seams';
  readonly enabled: boolean;
  readonly color: string;
  readonly opacity: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scale: number;
  readonly rotationDeg: number;
  readonly patternId?: string;
}

export interface ReferenceCharacterAppearance {
  readonly body_size: number;
  readonly height: number;
  readonly face_features: string;
  readonly hair_style: string;
  readonly hair_color: string;
  readonly skin_tone: string;
  readonly clothing: string;
  readonly gender_reading: 'feminine-read' | 'masculine-read';
  readonly avatar: {
    readonly schema_version: 1;
    readonly provider: 'm3-character-studio';
    readonly source: 'sagatree';
    readonly preset: string;
    readonly model_format: 'vrm';
    readonly model_url: string;
    readonly template_id: 'species-template:human' | 'species-template:elf' | 'species-template:dwarf' | 'species-template:orc';
    readonly body_family: 'standard' | 'compact' | 'large';
    readonly anatomy: 'humanoid';
    readonly body_compatibility: 'standard';
    readonly modularity: 'modular-parts';
    readonly traits: {
      readonly head: string;
      readonly ears: string;
      readonly hair: string;
      readonly clothing: string;
      readonly accessory: string;
    };
    readonly colors: {
      readonly hair: string;
      readonly skin: string;
      readonly eyes: string;
    };
    readonly body: {
      readonly height: number;
      readonly size: number;
    };
    readonly morph_contract_version: 'SagaTreeAvatarMorphV1';
    readonly morph: {
      readonly contractVersion: 'SagaTreeAvatarMorphV1';
      readonly body: Record<string, number>;
      readonly face: Record<string, number>;
      readonly colors: {
        readonly skin: string;
        readonly eyes: string;
        readonly hair: string;
      };
      readonly traits: {
        readonly markings: readonly [];
        readonly scars: readonly [];
        readonly cybernetics: readonly [];
      };
      readonly age: number;
    };
    readonly creator_style: {
      readonly contractVersion: 'SagaTreeAvatarCreatorStyleV1';
      readonly heroFacePresetId?: 'mira-kelisan' | 'oren-vandark' | 'brenna-steelsong' | 'selino-drae';
      readonly faceTriangle: {
        readonly enabled: boolean;
        readonly corners: readonly ['heroic', 'noble', 'soft'];
        readonly weights: readonly [number, number, number];
      };
      readonly skin: {
        readonly metallic: number;
        readonly wrinkleIntensity: number;
      };
      readonly eyes: {
        readonly heterochromia: boolean;
        readonly leftIrisColor: string;
        readonly rightIrisColor: string;
        readonly pupilType: 'normal';
        readonly scleraColor: 'white';
        readonly emissiveGlow: number;
      };
      readonly hair: {
        readonly baseColor: string;
        readonly highlightColor: string;
        readonly highlightStrength: number;
        readonly graying: number;
        readonly beardTraitId?: string;
        readonly eyebrowTraitId: string;
        readonly eyebrowColor: string;
      };
      readonly skinLayers: readonly ReferenceSkinLayer[];
      readonly wardrobe?: {
        readonly top?: string;
        readonly outerwear?: string;
        readonly gloves?: string;
        readonly belt?: string;
        readonly bottom?: string;
        readonly boots?: string;
      };
    };
  };
}

const MIRA_KELISAN_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 48,
  height: 168,
  face_features: 'Elfe mit kupferblondem seitlich gescheiteltem Kurzhaar, schlanken spitzen Ohren und braunen Augen',
  hair_style: 'mira-hair',
  hair_color: '#C88A52',
  skin_tone: '#E0AF92',
  clothing: 'none',
  gender_reading: 'feminine-read',
  avatar: {
    schema_version: 1,
    provider: 'm3-character-studio',
    source: 'sagatree',
    preset: 'elf-feminine',
    model_format: 'vrm',
    model_url: '/assets/avatars/species/sagatree-master-feminine-v1.vrm?v=cc01-master1',
    template_id: 'species-template:elf',
    body_family: 'standard',
    anatomy: 'humanoid',
    body_compatibility: 'standard',
    modularity: 'modular-parts',
    traits: {
      head: 'default',
      ears: 'elf-long',
      hair: 'mira-hair',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#C88A52', skin: '#E0AF92', eyes: '#5B3A24' },
    body: { height: 50, size: 48 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: -0.18,
        muscularity: 0.18,
        muscleDefinition: 0.28,
        absDefinition: 0.36,
        upperArmMuscle: 0.2,
        thighMuscle: 0.22,
      },
      face: {
        browHeight: -0.14,
        lipFullness: -0.22,
        mouthWidth: -0.12,
        eyeSize: 0.16,
        eyeShape: 0.18,
        jawWidth: -0.14,
        cheekbones: 0.16,
        noseWidth: -0.16,
        earPoint: 0.92,
        earSize: 0.28,
        earFlare: 0.22,
      },
      colors: { skin: '#E0AF92', eyes: '#5B3A24', hair: '#C88A52' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.08,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
      heroFacePresetId: 'mira-kelisan',
      faceTriangle: {
        enabled: false,
        corners: ['heroic', 'noble', 'soft'],
        weights: [0.34, 0.33, 0.33],
      },
      skin: { metallic: 0, wrinkleIntensity: 0 },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#5B3A24',
        rightIrisColor: '#5B3A24',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#C88A52',
        highlightColor: '#E6B97D',
        highlightStrength: 0.24,
        graying: 0,
        eyebrowTraitId: 'eyebrow-arched',
        eyebrowColor: '#8B5A32',
      },
      skinLayers: [],
      wardrobe: {
        top: 'mira-corset-top',
        outerwear: 'mira-petrol-coat',
        belt: 'mira-belt',
        bottom: 'mira-trousers-beltless',
        boots: 'mira-boots',
      },
    },
  },
};

const OREN_VANDARK_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 54,
  height: 180,
  face_features: 'Mensch mit dunkelbraunem Fauxhawk, markanten Brauen, warmen braunen Augen, glatt rasiert',
  hair_style: 'oren-hair',
  hair_color: '#2A1F1A',
  skin_tone: '#DEA98B',
  clothing: 'none',
  gender_reading: 'masculine-read',
  avatar: {
    schema_version: 1,
    provider: 'm3-character-studio',
    source: 'sagatree',
    preset: 'human-masculine',
    model_format: 'vrm',
    model_url: '/assets/avatars/species/sagatree-master-masculine-v1.vrm?v=cc01-master1',
    template_id: 'species-template:human',
    body_family: 'standard',
    anatomy: 'humanoid',
    body_compatibility: 'standard',
    modularity: 'modular-parts',
    traits: {
      head: 'default',
      ears: 'none',
      hair: 'oren-hair',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#2A1F1A', skin: '#DEA98B', eyes: '#5A3B26' },
    body: { height: 56, size: 54 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: 0.06,
        muscularity: 0.3,
        muscleDefinition: 0.56,
        chestMuscle: 0.32,
        absDefinition: 0.62,
        shoulderMuscle: 0.38,
        upperArmMuscle: 0.36,
        thighMuscle: 0.34,
      },
      face: {
        browHeight: -0.16,
        lipFullness: -0.28,
        mouthWidth: -0.12,
        eyeSize: 0.1,
        jawWidth: 0.18,
        cheekbones: 0.14,
        noseWidth: -0.14,
      },
      colors: { skin: '#DEA98B', eyes: '#5A3B26', hair: '#2A1F1A' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.1,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
      heroFacePresetId: 'oren-vandark',
      faceTriangle: {
        enabled: false,
        corners: ['heroic', 'noble', 'soft'],
        weights: [0.34, 0.33, 0.33],
      },
      skin: { metallic: 0, wrinkleIntensity: 0 },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#5A3B26',
        rightIrisColor: '#5A3B26',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#2A1F1A',
        highlightColor: '#48352B',
        highlightStrength: 0.16,
        graying: 0,
        eyebrowTraitId: 'eyebrow-thick',
        eyebrowColor: '#2A1F1A',
      },
      skinLayers: [],
      wardrobe: {
        top: 'oren-shirt',
        outerwear: 'oren-brigandine',
        gloves: 'oren-gloves',
        bottom: 'oren-trousers',
        boots: 'oren-boots',
      },
    },
  },
};

const BRENNA_STEELSONG_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 62,
  height: 137,
  face_features: 'Zwergin (137 cm) mit dunkelbraunen Zöpfen, lila Strähnen, grünen Augen, Sommersprossen und Runentattoos an Armen und Hals',
  hair_style: 'brenna-hair',
  hair_color: '#261C18',
  skin_tone: '#E8AB8B',
  clothing: 'none',
  gender_reading: 'feminine-read',
  avatar: {
    schema_version: 1,
    provider: 'm3-character-studio',
    source: 'sagatree',
    preset: 'dwarf-feminine',
    model_format: 'vrm',
    model_url: '/assets/avatars/species/sagatree-master-feminine-v1.vrm?v=cc01-master1',
    template_id: 'species-template:dwarf',
    body_family: 'compact',
    anatomy: 'humanoid',
    body_compatibility: 'standard',
    modularity: 'modular-parts',
    traits: {
      head: 'default',
      ears: 'none',
      hair: 'brenna-hair',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#261C18', skin: '#E8AB8B', eyes: '#536C47' },
    body: { height: 22, size: 62 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: 0.24,
        muscularity: 0.32,
        muscleDefinition: 0.48,
        shoulderWidth: 0.2,
        chestMuscle: 0.24,
        absDefinition: 0.28,
        upperArmMuscle: 0.34,
        forearmMuscle: 0.38,
      },
      face: {
        browHeight: -0.1,
        jawWidth: 0.16,
        cheekbones: 0.2,
        noseWidth: 0.1,
        lipFullness: -0.12,
      },
      colors: { skin: '#E8AB8B', eyes: '#536C47', hair: '#261C18' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.16,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
      heroFacePresetId: 'brenna-steelsong',
      faceTriangle: {
        enabled: false,
        corners: ['heroic', 'noble', 'soft'],
        weights: [0.34, 0.33, 0.33],
      },
      skin: { metallic: 0, wrinkleIntensity: 0 },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#536C47',
        rightIrisColor: '#536C47',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#261C18',
        highlightColor: '#7E4FB0',
        highlightStrength: 0.56,
        graying: 0,
        eyebrowTraitId: 'eyebrow-natural',
        eyebrowColor: '#261C18',
      },
      skinLayers: [
        {
          id: 'brenna-freckles',
          kind: 'freckles',
          enabled: true,
          color: '#A56A4E',
          opacity: 0.55,
          offsetX: 0,
          offsetY: 0,
          scale: 1,
          rotationDeg: 0,
        },
        {
          id: 'brenna-dwarven-runes',
          kind: 'rune_tattoo',
          patternId: 'dwarven-arms-neck',
          enabled: true,
          color: '#222B36',
          opacity: 0.82,
          offsetX: 0,
          offsetY: 0,
          scale: 1,
          rotationDeg: 0,
        },
      ],
      wardrobe: {
        top: 'brenna-doublet',
        outerwear: 'brenna-chestplate',
        bottom: 'brenna-trousers',
        boots: 'brenna-boots',
      },
    },
  },
};

const SELINO_DRAE_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 68,
  height: 198,
  face_features: 'Ork (198 cm) mit olivgrüner Haut, bernsteinfarbenen Augen, kurzen Hauern und schwarzem Topknot',
  hair_style: 'selino-hair',
  hair_color: '#261E20',
  skin_tone: '#92915B',
  clothing: 'none',
  gender_reading: 'masculine-read',
  avatar: {
    schema_version: 1,
    provider: 'm3-character-studio',
    source: 'sagatree',
    preset: 'orc-masculine',
    model_format: 'vrm',
    model_url: '/assets/avatars/species/sagatree-master-masculine-v1.vrm?v=cc01-master1',
    template_id: 'species-template:orc',
    body_family: 'large',
    anatomy: 'humanoid',
    body_compatibility: 'standard',
    modularity: 'modular-parts',
    traits: {
      head: 'default',
      ears: 'orc-pointed',
      hair: 'selino-hair',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#261E20', skin: '#92915B', eyes: '#BB802E' },
    body: { height: 82, size: 68 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: 0.2,
        muscularity: 0.34,
        muscleDefinition: 0.46,
        shoulderWidth: 0.24,
        chestMuscle: 0.22,
        absDefinition: 0.28,
        upperArmMuscle: 0.32,
        backMuscle: 0.26,
      },
      face: {
        browHeight: -0.22,
        jawWidth: 0.32,
        chinPrognathism: 0.24,
        cheekbones: 0.2,
        lipFullness: -0.18,
        earPoint: 0.55,
      },
      colors: { skin: '#92915B', eyes: '#BB802E', hair: '#261E20' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.18,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
      heroFacePresetId: 'selino-drae',
      faceTriangle: {
        enabled: false,
        corners: ['heroic', 'noble', 'soft'],
        weights: [0.34, 0.33, 0.33],
      },
      skin: { metallic: 0, wrinkleIntensity: 0 },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#BB802E',
        rightIrisColor: '#BB802E',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#261E20',
        highlightColor: '#3C3235',
        highlightStrength: 0.14,
        graying: 0,
        eyebrowTraitId: 'eyebrow-thick',
        eyebrowColor: '#261E20',
      },
      skinLayers: [],
      wardrobe: {
        top: 'selino-tunic',
        outerwear: 'selino-coat',
        belt: 'selino-sash',
        bottom: 'selino-trousers',
        boots: 'selino-boots',
      },
    },
  },
};

export function buildReferenceCharacterAppearance(
  sourceId: string,
): ReferenceCharacterAppearance | undefined {
  switch (sourceId) {
    case 'tc-ch-mira-kelisan':
      return structuredClone(MIRA_KELISAN_APPEARANCE);
    case 'tc-ch-oren-vandark':
      return structuredClone(OREN_VANDARK_APPEARANCE);
    case 'tc-ch-brenna-steelsong':
      return structuredClone(BRENNA_STEELSONG_APPEARANCE);
    case 'tc-ch-selino-drae':
      return structuredClone(SELINO_DRAE_APPEARANCE);
    default:
      return undefined;
  }
}

import { createHash } from 'node:crypto';

function canonicalJson(value: unknown, seen = new WeakSet<object>()): string {
  if (value === null || value === undefined || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (seen.has(value)) return '"[Circular]"';
  seen.add(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item, seen)).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k], seen)}`).join(',')}}`;
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Frozen SHA-256 digests of exact historical Slice-2 (base underwear, pre-CC-09A) and Slice-3
 * (base underwear, CC-09A looks) canonical avatar payloads. Decoupled from live Slice-4 constants
 * so future starter changes never mutate historical signatures or overwrite user-edited avatars.
 */
const LEGACY_SLICE_SHA256: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'tc-ch-mira-kelisan': Object.freeze([
    '0fa7465d73c8b9f9b6060c897c7818b610fe8e315fe3d563fdd53bacdafd0cdd', // Slice 2
    '42667bd122b64b8933fd95785c3b71ba7b3202744f40946a5f905b6e68754720', // Slice 3
    '1949057a92387d7cb7fb7d8fa3d4a7ba4cdc5a024338227fe9761b2e8cc7d9b7', // Slice 4 (CC-09B)
    '61609ededdb85288bfd134b368c8f70b016248480102116db7f96cb1b8728dda', // Slice 5 (CC-10A)
    'd6ce36340823512869b8ed97feffe9b12faa9f33f002b100334c327d203f0757', // Slice 6 (CC-11 S1/S2)
    '3aaa0d6036e4daeeeb0b159786edc5c9374ab2913afba921d8746b433f4a6a65', // Slice 7 (CC-11 S3)
  ]),
  'tc-ch-oren-vandark': Object.freeze([
    '427d0150736b3d326f58ebb51f3103172e7edd78da5a266b5fe932cb5a6685e8', // Slice 2
    '3c4fd18a29f5be1b9b9665a627c11e5ea34531c41d29f6f4ddbfe0f2e9364627', // Slice 3
    'fd33b1f74a2b93fe041d0f29ba73ad9fdce88095e8a37eacc23273cd8f0980b4', // Slice 4 (CC-09B)
    '71dfc384930da641493d997a5cb5e3e90f87fae05464011a610293c83f2a95b7', // Slice 5 (CC-10A)
    '20adec3ba05c8b96069a7c9b591294a9e51924062e18a3c3af2b66f6ce82dd4d', // Slice 6 (CC-11 S1/S2)
  ]),
  'tc-ch-brenna-steelsong': Object.freeze([
    '500d3cf62423a1a30b58f64d06254ba330fcfdd96d5286a3a4ea9b0b781b57ca', // Slice 2
    '67c11f1e2fe08eed598002d5a615e6c5691c3e7c52da61e5b9f13bae2997939f', // Slice 3
    '37b619a81586ebb961c06a21bf3ba93fbcbc819d98bd94a9a4e4b5f97467309b', // Slice 4 (CC-09B)
    'e4724e198ea074176e9ee10a02494ea72fbe5d5f401c5bb417b653d341516d57', // Slice 5 (CC-10B)
    'd177b7e81479edae13804d70e45525c70af393b1b2cc5100d3d1fe7c30561db9', // Slice 6 (CC-11 S1/S2)
  ]),
  'tc-ch-selino-drae': Object.freeze([
    '729ba099178a5fcea30cfd19c268c68735f80d360f2c8bb8c2ff4d3c4f1bcdef', // Slice 2
    '16da6c6eff36ca7fd0ea2f069f4d94625bf2c7578eb27f1c04b3b220405ed6ed', // Slice 3
    'e535d35e2095edc630310717bcfd8e5324f78352dc908e957f394307ba60be2c', // Slice 4 (CC-09B)
    '9e0b6c9638ac283a2e00eaa5c827f64d78760f140b2e5a4ed8623407fa90f4d2', // Slice 5 (CC-10B)
    '13e3f06e09ab9d87046a7452e07748e1c890012b5b52b27c5f9872dab4658309', // Slice 6 (CC-11 S1/S2)
  ]),
});

export function isUnmodifiedLegacyReferenceAvatar(
  sourceId: string,
  existingAvatar: unknown,
): boolean {
  if (!Object.prototype.hasOwnProperty.call(LEGACY_SLICE_SHA256, sourceId)) return false;
  if (!existingAvatar || typeof existingAvatar !== 'object' || Array.isArray(existingAvatar)) return false;
  const digest = sha256Hex(canonicalJson(existingAvatar));
  return LEGACY_SLICE_SHA256[sourceId].includes(digest);
}
