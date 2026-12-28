/**
 * reference-character-avatars — CC-07 / CC-07C Golden-Ref starter appearance profiles for Mira Kell & Oren Vask.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts
 *
 * Matches:
 * - Mira Kell (`tc-ch-mira-kell`) <-> `assets/species-3d/human/golden/human-female-style-ref.png`
 * - Oren Vask (`tc-ch-oren-vask`) <-> `assets/species-3d/human/golden/human-male-style-ref.png`
 *
 * Zero edits to existing user-customized avatars: provisioner only seeds on create or backfills
 * when `sheet.appearance.avatar` is missing OR matches the exact unmodified CC-07 starter defaults.
 */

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
    readonly template_id: 'species-template:human';
    readonly body_family: 'standard';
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
      readonly skinLayers: readonly [];
    };
  };
}

const MIRA_KELL_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 50,
  height: 168,
  face_features: 'Schlanker dunkler Kurzhaarschnitt, dunkle geschwungene Brauen, warme braune Augen',
  hair_style: 'short',
  hair_color: '#2B201B',
  skin_tone: '#E0AF92',
  clothing: 'none',
  gender_reading: 'feminine-read',
  avatar: {
    schema_version: 1,
    provider: 'm3-character-studio',
    source: 'sagatree',
    preset: 'human-feminine',
    model_format: 'vrm',
    model_url: '/assets/avatars/species/sagatree-master-feminine-v1.vrm?v=cc01-master1',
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
    colors: {
      hair: '#2B201B',
      skin: '#E0AF92',
      eyes: '#5B3A24',
    },
    body: {
      height: 50,
      size: 48,
    },
    morph_contract_version: 'SagaTreeAvatarMorphV1',
    morph: {
      contractVersion: 'SagaTreeAvatarMorphV1',
      body: {
        build: -0.06,
        muscularity: 0.18,
        muscleDefinition: 0.28,
        absDefinition: 0.38,
        upperArmMuscle: 0.20,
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
      },
      colors: { skin: '#E0AF92', eyes: '#5B3A24', hair: '#2B201B' },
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
      skin: {
        metallic: 0,
        wrinkleIntensity: 0,
      },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#5B3A24',
        rightIrisColor: '#5B3A24',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#2B201B',
        highlightColor: '#4A362C',
        highlightStrength: 0.16,
        graying: 0,
        eyebrowTraitId: 'eyebrow-arched',
        eyebrowColor: '#33251E',
      },
      skinLayers: [],
    },
  },
};

const OREN_VASK_APPEARANCE: ReferenceCharacterAppearance = {
  body_size: 54,
  height: 180,
  face_features: 'Dichter dunkler Kurzhaarschnitt, markante dunkle Brauen, warme braune Augen, glatt rasiert',
  hair_style: 'short',
  hair_color: '#28201C',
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
    colors: {
      hair: '#28201C',
      skin: '#DEA98B',
      eyes: '#5A3B26',
    },
    body: {
      height: 56,
      size: 54,
    },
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
        eyeSize: 0.10,
        jawWidth: 0.18,
        cheekbones: 0.14,
        noseWidth: -0.14,
      },
      colors: { skin: '#DEA98B', eyes: '#5A3B26', hair: '#28201C' },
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
      skin: {
        metallic: 0,
        wrinkleIntensity: 0,
      },
      eyes: {
        heterochromia: false,
        leftIrisColor: '#5A3B26',
        rightIrisColor: '#5A3B26',
        pupilType: 'normal',
        scleraColor: 'white',
        emissiveGlow: 0,
      },
      hair: {
        baseColor: '#28201C',
        highlightColor: '#48352B',
        highlightStrength: 0.14,
        graying: 0,
        eyebrowTraitId: 'eyebrow-thick',
        eyebrowColor: '#33251E',
      },
      skinLayers: [],
    },
  },
};

export function buildReferenceCharacterAppearance(
  sourceId: string,
): ReferenceCharacterAppearance | undefined {
  if (sourceId === 'tc-ch-mira-kell') {
    return structuredClone(MIRA_KELL_APPEARANCE);
  }
  if (sourceId === 'tc-ch-oren-vask') {
    return structuredClone(OREN_VASK_APPEARANCE);
  }
  return undefined;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepEqualJson(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (typeof actual !== typeof expected || actual === null || expected === null) return false;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    for (let i = 0; i < expected.length; i += 1) {
      if (!deepEqualJson(actual[i], expected[i])) return false;
    }
    return true;
  }
  if (!isPlainRecord(actual) || !isPlainRecord(expected)) return false;
  const actKeys = Object.keys(actual);
  const expKeys = Object.keys(expected);
  if (actKeys.length !== expKeys.length) return false;
  for (const k of expKeys) {
    if (!Object.prototype.hasOwnProperty.call(actual, k)) return false;
    if (!deepEqualJson(actual[k], expected[k])) return false;
  }
  return true;
}

const LEGACY_MIRA_KELL_CC07_AVATAR = {
  schema_version: 1,
  provider: 'm3-character-studio',
  source: 'sagatree',
  preset: 'human-feminine',
  model_format: 'vrm',
  model_url: '/assets/avatars/species/sagatree-master-feminine-v1.vrm?v=cc01-master1',
  template_id: 'species-template:human',
  body_family: 'standard',
  anatomy: 'humanoid',
  body_compatibility: 'standard',
  modularity: 'modular-parts',
  traits: { head: 'default', ears: 'none', hair: 'short', clothing: 'none', accessory: 'none' },
  colors: { hair: '#2B201B', skin: '#E0AF92', eyes: '#5B3A24' },
  body: { height: 50, size: 48 },
  morph_contract_version: 'SagaTreeAvatarMorphV1',
  morph: {
    contractVersion: 'SagaTreeAvatarMorphV1',
    body: { build: -0.06, muscularity: 0.14 },
    face: {
      browHeight: -0.18,
      lipFullness: -0.20,
      mouthWidth: -0.10,
      eyeSize: 0.12,
      jawWidth: -0.10,
      cheekbones: 0.10,
    },
    colors: { skin: '#E0AF92', eyes: '#5B3A24', hair: '#2B201B' },
    traits: { markings: [], scars: [], cybernetics: [] },
    age: 0.08,
  },
  creator_style: {
    contractVersion: 'SagaTreeAvatarCreatorStyleV1',
    faceTriangle: { enabled: false, corners: ['heroic', 'noble', 'soft'], weights: [0.34, 0.33, 0.33] },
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
      baseColor: '#2B201B',
      highlightColor: '#4A362C',
      highlightStrength: 0.16,
      graying: 0,
      eyebrowTraitId: 'eyebrow-arched',
      eyebrowColor: '#33251E',
    },
    skinLayers: [],
  },
} as const;

const LEGACY_OREN_VASK_CC07_AVATAR = {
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
  traits: { head: 'default', ears: 'none', hair: 'short', clothing: 'none', accessory: 'none' },
  colors: { hair: '#28201C', skin: '#DEA98B', eyes: '#5A3B26' },
  body: { height: 56, size: 54 },
  morph_contract_version: 'SagaTreeAvatarMorphV1',
  morph: {
    contractVersion: 'SagaTreeAvatarMorphV1',
    body: { build: 0.05, muscularity: 0.28 },
    face: {
      browHeight: -0.18,
      lipFullness: -0.22,
      mouthWidth: -0.10,
      eyeSize: 0.10,
      jawWidth: 0.14,
    },
    colors: { skin: '#DEA98B', eyes: '#5A3B26', hair: '#28201C' },
    traits: { markings: [], scars: [], cybernetics: [] },
    age: 0.1,
  },
  creator_style: {
    contractVersion: 'SagaTreeAvatarCreatorStyleV1',
    faceTriangle: { enabled: false, corners: ['heroic', 'noble', 'soft'], weights: [0.34, 0.33, 0.33] },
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
      baseColor: '#28201C',
      highlightColor: '#48352B',
      highlightStrength: 0.14,
      graying: 0,
      eyebrowTraitId: 'eyebrow-thick',
      eyebrowColor: '#33251E',
    },
    skinLayers: [],
  },
} as const;

/**
 * True only when an existing Mira Kell or Oren Vask `appearance.avatar` strictly deep-equals
 * the exact unmodified CC-07 starter snapshot (safe non-destructive backfill to CC-07C values).
 */
export function isUnmodifiedLegacyReferenceAvatar(sourceId: string, existingAvatar: unknown): boolean {
  if (sourceId === 'tc-ch-mira-kell') {
    return deepEqualJson(existingAvatar, LEGACY_MIRA_KELL_CC07_AVATAR);
  }
  if (sourceId === 'tc-ch-oren-vask') {
    return deepEqualJson(existingAvatar, LEGACY_OREN_VASK_CC07_AVATAR);
  }
  return false;
}
