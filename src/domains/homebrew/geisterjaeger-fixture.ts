/**
 * Canonical "Geisterjäger" reference Core Homebrew pack (HB-02).
 * Location: src/domains/homebrew/geisterjaeger-fixture.ts
 *
 * Includes the 3 end-to-end reference entries from Issue #1502:
 *   1. Wolfsbiss (cloned from Core catalog entry s-animal / Tiergeist-Ruf)
 *   2. Nachtfährte (situational +2 specialization on Überleben)
 *   3. Mondamulett (item rule referencing Wolfsbiss with shared usage counter)
 */
import { computeHomebrewPackChecksum } from './checksum.ts';
import {
  CORE_CATALOG_V01_SOURCE_META,
  cloneCatalogEntryToPack,
} from './catalog/core-catalog-importer.ts';
import { SAGATREE_CORE_CATALOG_V01 } from './catalog/sagatree-core-catalog-v0.1.generated.ts';
import {
  HOMEBREW_PACK_SCHEMA_VERSION,
  type HomebrewEntry,
  type HomebrewPackContent,
  type HomebrewPackManifest,
} from './types.ts';

export const GEISTERJAEGER_IDS = Object.freeze({
  packId: 'pack-geisterjaeger-core',
  wolfsbiss: 'gj-wolfsbiss',
  nachtfaehrte: 'gj-nachtfaehrte',
  mondamulett: 'gj-mondamulett',
});

export function buildGeisterjaegerEntries(): readonly HomebrewEntry[] {
  const tiergeistTemplate = SAGATREE_CORE_CATALOG_V01.entries.find(
    (entry) => entry.id === 's-animal',
  );
  if (!tiergeistTemplate) {
    throw new Error('Core catalog v0.1 is missing template entry "s-animal" (Tiergeist-Ruf).');
  }

  const wolfsbissBase = cloneCatalogEntryToPack(tiergeistTemplate, {
    id: GEISTERJAEGER_IDS.wolfsbiss,
    name: 'Wolfsbiss',
    narrativeText:
      'Ein spektraler Wolf stürzt aus dem Schatten auf das Ziel und reißt an dessen Geist. Eigene Variante von Tiergeist-Ruf.',
    catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
    catalogCommitSha: CORE_CATALOG_V01_SOURCE_META.sourceCommitSha,
  });

  const wolfsbiss: HomebrewEntry = {
    ...wolfsbissBase,
    icon: 'paw-print',
    visualDescription:
      'Kalte Nebelfäden ballen sich zu einem silbergrauen Wolfsschädel mit glühenden Bernsteinaugen. Er schnellt lautlos über den Boden auf das Ziel zu, verbeißt sich einen Herzschlag lang in dessen Schatten und zerstiebt in feinem Frost.',
    cost: {
      ...wolfsbissBase.cost,
      actionType: 'main',
      limitLabel: '1× pro Szene',
      maxUsesPerScene: 1,
      consumeOnFailure: true,
    },
    target: {
      group: 'hostile_or_object',
      count: 1,
      rangeLabel: '6 m',
      rangeMeters: 6,
    },
    gates: {
      ...wolfsbissBase.gates,
      magicMin: 1,
    },
    tags: [...wolfsbissBase.tags, 'geisterjaeger', 'reference'],
  };

  const nachtfaehrte: HomebrewEntry = {
    id: GEISTERJAEGER_IDS.nachtfaehrte,
    kind: 'specialization',
    name: 'Nachtfährte',
    icon: 'compass',
    source: 'überleben',
    sourceType: 'custom',
    rank: 1,
    rankName: 'Novize',
    minimumLevel: 1,
    minimumLowerSourceAbilities: 0,
    readOnlyBuiltin: false,
    origin: {
      kind: 'original',
    },
    visualDescription:
      'Die Figur kniet tief über den feuchten Boden, wischt Laub beiseite und liest im schwachen Mondschein selbst blasse Krallenabdrücke und geknickte Halme sicher ab.',
    narrativeText:
      'Spezialisierung für Tierfährten bei Nacht. Gibt situativ +2 auf passende Überleben-Proben (höchstens eine Spezialisierung pro Probe).',
    failureText: 'Situative Bedingung trifft nicht zu: reguläre Probe ohne +2.',
    scalingText: 'Core-Regel: höchstens eine Spezialisierung (+2) pro Probe.',
    requirements: ['Überleben ≥ 1 (erste Spezialisierung).'],
    tags: ['geisterjaeger', 'specialization', 'survival', 'reference'],
    references: [],
    trigger: {
      phase: 'passive',
      description: 'Beim Lesen von Tierfährten bei Nacht oder schlechter Sicht.',
    },
    cost: {
      actionType: 'passive',
      limitLabel: 'Situativ (+2)',
      maxUsesPerScene: null,
      signature: false,
      consumeOnFailure: false,
      maintained: false,
    },
    target: {
      group: 'self_or_trigger',
      count: 1,
      rangeLabel: 'Selbst',
      rangeMeters: 0,
    },
    check: {
      kind: 'skill',
      attribute: 'Wahrnehmung',
      skill: 'survival',
      resistance: 'target_number',
      targetNumber: 15,
      perTarget: false,
      specializationAllowed: true,
      description: 'W20 + Überleben + Wahrnehmung + anwendbarer EB (+2 situativ)',
    },
    effects: [
      {
        id: `${GEISTERJAEGER_IDS.nachtfaehrte}-fx-1`,
        type: 'modify_probe',
        support: 'gm_decision',
        bonus: 2,
        situational: true,
        skillKey: 'survival',
        conditionLabel: 'Tierfährte bei Nacht',
        summary: '+2 situativ auf Überleben (Tierfährte bei Nacht; Spielleitung bestätigt)',
      },
    ],
    duration: {
      kind: 'passive',
      label: 'Passiv',
    },
    gates: {
      magicMin: 0,
      technologyMin: 0,
      requiresBinding: false,
      extraordinaryBiology: false,
      fictionApproval: false,
    },
    variants: [],
    support: 'gm_decision',
    skillKey: 'survival',
    specializationCondition: 'Tierfährte bei Nacht',
  };

  const mondamulett: HomebrewEntry = {
    id: GEISTERJAEGER_IDS.mondamulett,
    kind: 'item_rule',
    name: 'Mondamulett',
    icon: 'moon',
    source: 'item',
    sourceType: 'item',
    rank: 1,
    rankName: 'Novize',
    minimumLevel: 1,
    minimumLowerSourceAbilities: 0,
    readOnlyBuiltin: false,
    origin: {
      kind: 'original',
    },
    visualDescription:
      'Eine geschwärzte Silberscheibe mit fein eingravierter Mondsichel hängt schwer an einem Lederband. Bei Aktivierung zieht sich fahler Raureif über die Gravur, bevor das Geisterbild des Wolfs hervorbricht.',
    narrativeText:
      'Angelegtes Accessoire als Fokus für Wolfsbiss. Verbraucht denselben Szenen-Zähler wie Wolfsbiss — kein zusätzlicher Einsatz und kein versteckter Zahlenbonus.',
    failureText: 'Nur nutzbar, wenn Wolfsbiss erlernt wurde und das Weltprofil Magie ≥ 1 erlaubt.',
    scalingText: 'Keine eigene Ladung; gemeinsamer Zähler mit der verknüpften Fähigkeit.',
    requirements: ['Wolfsbiss muss erlernt sein.', 'Angelegtes Accessoire.'],
    tags: ['geisterjaeger', 'item', 'reference'],
    references: [GEISTERJAEGER_IDS.wolfsbiss],
    trigger: {
      phase: 'on_equip',
      description: 'Zugriff über das Inventar, solange das Amulett angelegt ist.',
    },
    cost: {
      actionType: 'main',
      limitLabel: 'Teilt Zähler mit Wolfsbiss',
      maxUsesPerScene: 1,
      signature: true,
      consumeOnFailure: true,
      maintained: false,
    },
    target: {
      group: 'hostile_or_object',
      count: 1,
      rangeLabel: '6 m',
      rangeMeters: 6,
    },
    check: {
      kind: 'none',
      perTarget: false,
      specializationAllowed: false,
      description: 'Delegiert Probe vollständig an Wolfsbiss.',
    },
    effects: [
      {
        id: `${GEISTERJAEGER_IDS.mondamulett}-fx-1`,
        type: 'item_ability_ref',
        support: 'auto',
        targetEntryId: GEISTERJAEGER_IDS.wolfsbiss,
        shareUsageCounter: true,
        ownChargeCount: null,
        summary: 'Verweis auf „Wolfsbiss“ (gemeinsamer Szenenzähler, kein Bonus)',
      },
    ],
    duration: {
      kind: 'instant',
      label: 'sofort',
    },
    gates: {
      magicMin: 1,
      technologyMin: 0,
      requiresBinding: false,
      extraordinaryBiology: false,
      fictionApproval: true,
    },
    variants: [],
    support: 'auto',
  };

  return [wolfsbiss, nachtfaehrte, mondamulett];
}

export function buildGeisterjaegerReferencePack(options?: {
  readonly packId?: string;
  readonly publicId?: string;
  readonly author?: string;
  readonly name?: string;
}): HomebrewPackContent {
  const entries = buildGeisterjaegerEntries();
  const baseManifest: Omit<HomebrewPackManifest, 'checksum'> = {
    packId: options?.packId ?? GEISTERJAEGER_IDS.packId,
    publicId: options?.publicId ?? 'HB-GJ2K3',
    schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
    contentVersion: 1,
    rulesetKey: 'sagatree-core',
    rulesetVersionRange: '>=1.0.0 <2.0.0',
    name: options?.name ?? 'Geisterjäger',
    description:
      'Referenzpaket für SagaTree Core mit Wolfsbiss (Kopie von Tiergeist-Ruf), Nachtfährte und Mondamulett.',
    author: options?.author ?? 'SagaTree Studio',
    license: 'AGPL-3.0-only',
    attribution: `Basierend auf ${CORE_CATALOG_V01_SOURCE_META.sourceRepo} (${CORE_CATALOG_V01_SOURCE_META.sourceCommitSha.slice(0, 7)}).`,
    origin: {
      kind: 'template_copy',
      sourceId: 's-animal',
      sourceName: 'Tiergeist-Ruf',
      sourceRepo: CORE_CATALOG_V01_SOURCE_META.sourceRepo,
      sourcePath: CORE_CATALOG_V01_SOURCE_META.sourcePath,
      sourceCommitSha: CORE_CATALOG_V01_SOURCE_META.sourceCommitSha,
      sourceBlobSha: CORE_CATALOG_V01_SOURCE_META.sourceBlobSha,
      catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
    },
    dependencies: [],
  };

  return {
    manifest: {
      ...baseManifest,
      checksum: computeHomebrewPackChecksum(baseManifest, entries),
    },
    entries,
  };
}
