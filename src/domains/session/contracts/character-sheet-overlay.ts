/**
 * character-sheet-overlay — Pure ruleset-driven view model for MP-U04 FullCharacterSheetOverlay (#1363).
 * Location: src/domains/session/contracts/character-sheet-overlay.ts
 *
 * Computes all derived vitals (HP, Defense/RK, Initiative bonus, Movement,
 * Experience Bonus, Passive Perception, Resistances) STRICTLY via the SagaTree
 * rules kernel — never hardcoded in React components.
 */
import type { CharacterAttributesDto } from '../../character/domain/character.entity';
import {
  getSagaTreeSkill,
  sagaTreeAttributeDefinitions,
  sagaTreeSkillDefinitions,
  type SagaTreeAttributeKey,
  type SagaTreeSkillKey,
} from '../../rules/sagatree/character-creation';
import { computeSagaTreeDerivedStats } from '../../rules/sagatree/derived-stats';
import {
  getSagaTreeAppliedExperienceBonus,
  getSagaTreeExperienceBonus,
  type SagaTreeSkillRankMap,
} from '../../rules/sagatree/skill-progression';

export interface CharacterSheetOverlayInput {
  readonly id: string;
  readonly publicId: string | null;
  readonly name: string;
  readonly level: number;
  readonly portraitUrl?: string | null;
  readonly sheet: Record<string, unknown>;
  readonly resources?: {
    readonly tempHp?: number;
    readonly drive?: number | null;
    readonly driveMax?: number;
    readonly lastRest?: string | null;
  };
  readonly encounterHp?: { readonly hpCurrent: number; readonly hpMax: number } | null;
  readonly gmNotes?: string;
}

export interface SheetVitalStat {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

export interface SheetAttributeRow {
  readonly key: SagaTreeAttributeKey;
  readonly label: string;
  readonly shortLabel: string;
  readonly value: number;
  readonly formatted: string;
}

export interface SheetSkillRow {
  readonly key: SagaTreeSkillKey;
  readonly label: string;
  readonly attributeKey: SagaTreeAttributeKey;
  readonly rank: number;
  readonly appliedBonus: number;
  readonly totalBonus: number;
}

export interface CharacterSheetOverlayModel {
  readonly id: string;
  readonly publicId: string | null;
  readonly name: string;
  readonly classLabel: string;
  readonly raceLabel: string;
  readonly level: number;
  readonly portraitUrl: string | null;
  readonly hpCurrent: number;
  readonly hpMax: number;
  readonly tempHp: number;
  readonly drive: number;
  readonly driveMax: number;
  readonly experienceBonus: number;
  readonly initiativeBonus: number;
  readonly defense: number;
  readonly movementDisplay: string;
  readonly passivePerception: number;
  readonly lastRest: string | null;
  readonly vitals: readonly SheetVitalStat[];
  readonly attributes: readonly SheetAttributeRow[];
  readonly resistances: readonly SheetVitalStat[];
  readonly trainedSkills: readonly SheetSkillRow[];
  readonly allSkills: readonly SheetSkillRow[];
  readonly gmNotes: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readNum(obj: Record<string, unknown>, key: string, fallback = 0): number {
  const val = obj[key];
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) {
    const n = Number.parseInt(val.trim(), 10);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function readString(obj: Record<string, unknown>, keys: readonly string[], fallback = ''): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return fallback;
}

export function buildCharacterSheetOverlayModel(
  input: CharacterSheetOverlayInput,
): CharacterSheetOverlayModel {
  const sheet = input.sheet;
  const rawAttrs = asRecord(sheet.attributes);
  const attributes: CharacterAttributesDto = {
    strength: readNum(rawAttrs, 'strength', 0),
    dexterity: readNum(rawAttrs, 'dexterity', 0),
    endurance: readNum(rawAttrs, 'endurance', 0),
    mind: readNum(rawAttrs, 'mind', readNum(rawAttrs, 'intelligence', 0)),
    perception: readNum(rawAttrs, 'perception', readNum(rawAttrs, 'wisdom', 0)),
    charisma: readNum(rawAttrs, 'charisma', 0),
  };
  const level = Math.max(1, Math.min(20, Math.floor(input.level || 1)));
  const experienceBonus = getSagaTreeExperienceBonus(level);

  const rawSkills = asRecord(sheet.skills);
  const finalSkillRanks = Object.fromEntries(
    sagaTreeSkillDefinitions.map((def) => [def.key, Math.max(0, readNum(rawSkills, def.key, 0))]),
  ) as SagaTreeSkillRankMap;

  const derived = computeSagaTreeDerivedStats({
    attributes,
    finalSkillRanks,
    experienceBonus,
    level,
    overloaded: false,
  });
  const byKey = new Map(derived.map((entry) => [entry.key, entry]));

  const derivedHpMax = Math.max(
    1,
    Number.parseInt(byKey.get('health')?.displayValue ?? '12', 10) || 12,
  );
  const encHpMax =
    input.encounterHp && Number.isFinite(input.encounterHp.hpMax) && input.encounterHp.hpMax > 0
      ? Math.floor(input.encounterHp.hpMax)
      : null;
  const hpMax = encHpMax ?? derivedHpMax;
  const encHpCurrent =
    input.encounterHp && Number.isFinite(input.encounterHp.hpCurrent)
      ? Math.floor(input.encounterHp.hpCurrent)
      : null;
  const hpCurrent =
    encHpCurrent !== null
      ? Math.max(0, Math.min(hpMax, encHpCurrent))
      : Math.max(0, Math.min(hpMax, readNum(sheet, 'hpCurrent', derivedHpMax)));
  const rawDefense = Number.parseInt(byKey.get('defense')?.displayValue ?? '', 10);
  const defense = Number.isFinite(rawDefense) ? rawDefense : 10;
  const movementDisplay = byKey.get('movement')?.displayValue ?? '9 m';

  const awarenessRank = finalSkillRanks.awareness ?? 0;
  const awarenessEb = getSagaTreeAppliedExperienceBonus(awarenessRank, level);
  const initiativeBonus = attributes.perception + awarenessRank + awarenessEb;
  const passivePerception = 10 + initiativeBonus;

  const profileObj = asRecord(
    sheet.sagatreeProfile ??
      sheet.sagaTreeProfile ??
      sheet.sagatree_profile ??
      sheet.profile,
  );
  const driveMax =
    typeof input.resources?.driveMax === 'number' && Number.isFinite(input.resources.driveMax) && input.resources.driveMax >= 1
      ? Math.max(1, Math.min(5, Math.floor(input.resources.driveMax)))
      : 3;
  const driveDefault =
    typeof profileObj.drive === 'number' && Number.isFinite(profileObj.drive)
      ? Math.max(0, Math.min(driveMax, Math.floor(profileObj.drive)))
      : typeof sheet.drive === 'number' && Number.isFinite(sheet.drive)
        ? Math.max(0, Math.min(driveMax, Math.floor(sheet.drive)))
        : driveMax;
  const drive =
    typeof input.resources?.drive === 'number' && Number.isFinite(input.resources.drive)
      ? Math.max(0, Math.min(driveMax, Math.floor(input.resources.drive)))
      : driveDefault;
  const tempHp =
    typeof input.resources?.tempHp === 'number' && Number.isFinite(input.resources.tempHp)
      ? Math.max(0, Math.min(999, Math.floor(input.resources.tempHp)))
      : 0;

  const vitals: SheetVitalStat[] = [
    {
      key: 'hp',
      label: 'Trefferpunkte',
      value: tempHp > 0 ? `${hpCurrent}/${hpMax} (+${tempHp})` : `${hpCurrent}/${hpMax}`,
      hint: byKey.get('health')?.help ?? 'Gesundheit laut Regelwerk',
    },
    {
      key: 'defense',
      label: 'Verteidigung / RK',
      value: String(defense),
      hint: byKey.get('defense')?.help ?? 'Verteidigung laut Regelwerk',
    },
    {
      key: 'initiative',
      label: 'Initiative',
      value: initiativeBonus >= 0 ? `d20 +${initiativeBonus}` : `d20 ${initiativeBonus}`,
      hint: byKey.get('initiative')?.help ?? '1-Klick-Initiative',
    },
    {
      key: 'movement',
      label: 'Bewegung',
      value: movementDisplay,
      hint: byKey.get('movement')?.help ?? 'Standardbewegung',
    },
    {
      key: 'experienceBonus',
      label: 'Erfahrungsbonus',
      value: `+${experienceBonus}`,
      hint: `Übungs-/Erfahrungsbonus auf Stufe ${level}`,
    },
    {
      key: 'passivePerception',
      label: 'Passive Wahrnehmung',
      value: String(passivePerception),
      hint: '10 + Wahrnehmung + Aufmerksamkeit + anwendbarer EB',
    },
  ];

  const resistances: SheetVitalStat[] = (
    [
      'body-resistance',
      'reflex-resistance',
      'mind-resistance',
      'maneuver-resistance',
      'recovery',
    ] as const
  )
    .map((key) => {
      const stat = byKey.get(key);
      if (!stat) return null;
      return {
        key: stat.key,
        label: stat.label,
        value: stat.displayValue,
        hint: stat.help,
      };
    })
    .filter((row): row is SheetVitalStat => row !== null);

  const attrRows: SheetAttributeRow[] = sagaTreeAttributeDefinitions.map((def) => {
    const val = attributes[def.key] ?? 0;
    return {
      key: def.key,
      label: def.label,
      shortLabel: def.shortLabel,
      value: val,
      formatted: val >= 0 ? `+${val}` : String(val),
    };
  });

  const allSkills: SheetSkillRow[] = sagaTreeSkillDefinitions.map((def) => {
    const spec = getSagaTreeSkill(def.key);
    const rank = finalSkillRanks[def.key] ?? 0;
    const appliedBonus = getSagaTreeAppliedExperienceBonus(rank, level);
    const attrVal = attributes[spec.attribute] ?? 0;
    return {
      key: def.key,
      label: spec.label,
      attributeKey: spec.attribute,
      rank,
      appliedBonus,
      totalBonus: attrVal + rank + appliedBonus,
    };
  });

  const trainedSkills = allSkills.filter((row) => row.rank > 0);

  return {
    id: input.id,
    publicId: input.publicId,
    name: input.name || 'Charakter',
    classLabel: readString(sheet, ['classLabel', 'class', 'archetype', 'className'], 'Abenteurer'),
    raceLabel: readString(sheet, ['raceLabel', 'race', 'species'], ''),
    level,
    portraitUrl: input.portraitUrl ?? null,
    hpCurrent,
    hpMax,
    tempHp,
    drive,
    driveMax,
    experienceBonus,
    initiativeBonus,
    defense,
    movementDisplay,
    passivePerception,
    lastRest: input.resources?.lastRest ?? null,
    vitals,
    attributes: attrRows,
    resistances,
    trainedSkills,
    allSkills,
    gmNotes: typeof input.gmNotes === 'string' ? input.gmNotes : '',
  };
}
