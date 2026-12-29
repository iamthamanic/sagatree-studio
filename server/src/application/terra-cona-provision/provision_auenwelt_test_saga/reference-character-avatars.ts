/**
 * reference-character-avatars — Base-underwear starter appearance profiles for the 4 canonical Terra Cona heroes.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts
 *
 * All 4 heroes start on base underwear bodies (`traits.clothing: 'none'`, `traits.accessory: 'none'`),
 * with zero baked weapons or items. Exact palette matches the `v4 clean` turnaround references:
 * - Mira Kelisan (`tc-ch-mira-kelisan`): Elf, F, 168 cm, hair #C88A52, eyes #5B3A24, skin #E0AF92, elf ears
 * - Oren Vandark (`tc-ch-oren-vandark`): Human, M, 180 cm, hair #2A1F1A, eyes #5A3B26, skin #DEA98B
 * - Brenna Steelsong (`tc-ch-brenna-steelsong`): Dwarf, F, 137 cm, hair #261C18 + #7E4FB0, eyes #536C47, skin #E8AB8B, freckles
 * - Selino Drae (`tc-ch-selino-drae`): Orc, M, 198 cm, hair #261E20, eyes #BB802E, skin #92915B, orc ears
 *
 * Zero edits to existing user-customized avatars: provisioner only seeds on create or backfills
 * when `sheet.appearance.avatar` is missing.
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
    };
  };
}

const MIRA_KELISAN_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 48,
  height: 168,
  face_features: 'Elfe mit kupferblondem seitlich gescheiteltem Kurzhaar, schlanken spitzen Ohren und braunen Augen',
  hair_style: 'short',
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
      hair: 'short',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#C88A52', skin: '#E0AF92', eyes: '#5B3A24' },
    body: { height: 50, size: 48 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: -0.06,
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
        earPoint: 0.85,
        earSize: 0.18,
      },
      colors: { skin: '#E0AF92', eyes: '#5B3A24', hair: '#C88A52' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.08,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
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
        highlightColor: '#E3B078',
        highlightStrength: 0.22,
        graying: 0,
        eyebrowTraitId: 'eyebrow-arched',
        eyebrowColor: '#8B5A32',
      },
      skinLayers: [],
    },
  },
};

const OREN_VANDARK_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 54,
  height: 180,
  face_features: 'Mensch mit dunkelbraunem Fauxhawk, markanten Brauen, warmen braunen Augen, glatt rasiert',
  hair_style: 'short',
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
      hair: 'short',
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
        muscularity: 0.36,
        muscleDefinition: 0.62,
        chestMuscle: 0.72,
        absDefinition: 0.78,
        shoulderMuscle: 0.52,
        upperArmMuscle: 0.48,
        thighMuscle: 0.42,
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
    },
  },
};

const BRENNA_STEELSONG_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 62,
  height: 137,
  face_features: 'Zwergin (137 cm) mit dunkelbraunem Haar, lila Strähnen, grünen Augen und Sommersprossen',
  hair_style: 'short',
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
      hair: 'short',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#261C18', skin: '#E8AB8B', eyes: '#536C47' },
    body: { height: 22, size: 62 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: 0.34,
        muscularity: 0.44,
        muscleDefinition: 0.52,
        shoulderWidth: 0.28,
        chestMuscle: 0.32,
        absDefinition: 0.34,
        upperArmMuscle: 0.42,
        forearmMuscle: 0.48,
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
        highlightStrength: 0.48,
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
      ],
    },
  },
};

const SELINO_DRAE_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 68,
  height: 198,
  face_features: 'Ork (198 cm) mit olivgrüner Haut, bernsteinfarbenen Augen, kurzen Hauern und schwarzem Topknot',
  hair_style: 'short',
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
      hair: 'short',
      clothing: 'none',
      accessory: 'none',
    },
    colors: { hair: '#261E20', skin: '#92915B', eyes: '#BB802E' },
    body: { height: 82, size: 68 },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: 0.28,
        muscularity: 0.48,
        muscleDefinition: 0.5,
        shoulderWidth: 0.34,
        chestMuscle: 0.48,
        absDefinition: 0.38,
        upperArmMuscle: 0.44,
        backMuscle: 0.4,
      },
      face: {
        browHeight: -0.22,
        jawWidth: 0.32,
        chinPrognathism: 0.24,
        cheekbones: 0.2,
        lipFullness: -0.18,
        earPoint: 0.65,
      },
      colors: { skin: '#92915B', eyes: '#BB802E', hair: '#261E20' },
      traits: { markings: [], scars: [], cybernetics: [] },
      age: 0.18,
    },
    creator_style: {
      contractVersion: 'SagaTreeAvatarCreatorStyleV1',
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

export function isUnmodifiedLegacyReferenceAvatar(
  _sourceId: string,
  _existingAvatar: unknown,
): boolean {
  return false;
}
