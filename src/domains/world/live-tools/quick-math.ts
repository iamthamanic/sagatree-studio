/**
 * Quick-Math: Check/Hit probabilities, Encounter balance, No-Fluff Conditions,
 * Dice Roller, Yes/No Oracle & Encumbrance Quick-Check (TOOL-01).
 * Pure domain module — zero LLM, zero React, zero DB/HTTP imports.
 * Uses explicit `.ts` imports for Node `--experimental-strip-types` compatibility.
 * Location: src/domains/world/live-tools/quick-math.ts
 */
import {
  PROBE_GRADES,
  PROBE_SAFETY_BASE,
  probeFlatBonus,
  resolveProbeGrade,
} from '../../rules/sagatree/probe/index.ts';
import {
  carryCapacity,
  exceedsDoubleCarryCapacity,
  isOverloaded,
} from '../../rules/sagatree/items/carry-capacity.ts';
import { machtgradForLevel } from '../../rules/sagatree/npc-creature-power/machtgrad.ts';
import {
  createLiveToolsRng,
  normalizeLiveToolsLocale,
  type LiveToolsLocale,
} from './rng.ts';

export type QuickCheckCircumstances = {
  readonly advantage?: boolean;
  readonly disadvantage?: boolean;
  readonly opportunity?: boolean;
  readonly coverHalf?: boolean;
  readonly coverThreeQuarters?: boolean;
  readonly exhausted?: boolean;
  readonly customModifier?: number;
};

export type QuickCheckMathInput = {
  readonly attribute: number;
  readonly skill: number;
  readonly experienceBonus?: number;
  readonly specialization?: number;
  readonly target: number;
  readonly rulesetKey?: string | null;
  readonly circumstances?: QuickCheckCircumstances | null;
};

export type QuickCheckMathResult = {
  readonly rulesetKey: string;
  readonly effectiveMode: 'normal' | 'advantage' | 'disadvantage';
  readonly flatBonus: number;
  readonly circumstanceDelta: number;
  readonly finalModifier: number;
  readonly target: number;
  readonly successChancePct: number;
  readonly critSuccessChancePct: number;
  readonly critFailureChancePct: number;
  readonly safetyEligible: boolean;
  readonly safetyTotal: number;
  readonly safetySucceeds: boolean;
  readonly breakdown: readonly string[];
};

export type EncounterPartyMember = {
  readonly level: number;
  readonly count?: number;
};

export type EncounterEnemy = {
  readonly name?: string;
  readonly level: number;
  readonly role?: 'standard' | 'elite' | 'boss';
  readonly count?: number;
};

export type EncounterDifficulty = 'easy' | 'balanced' | 'hard' | 'deadly';

export type EncounterBalanceResult = {
  readonly difficulty: EncounterDifficulty;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly partyPower: number;
  readonly enemyPower: number;
  readonly ratio: number;
  readonly recommendationDe: string;
  readonly recommendationEn: string;
  readonly enemyBreakdown: readonly {
    readonly name: string;
    readonly level: number;
    readonly machtgrad: string;
    readonly role: 'standard' | 'elite' | 'boss';
    readonly count: number;
    readonly power: number;
  }[];
};

export type ConditionId =
  | 'prone'
  | 'blinded'
  | 'restrained'
  | 'frightened'
  | 'stunned'
  | 'poisoned'
  | 'exhausted'
  | 'bleeding'
  | 'invisible'
  | 'overloaded';

export type ConditionCheatSheetCard = {
  readonly id: ConditionId;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly bulletsDe: readonly [string, string, string];
  readonly bulletsEn: readonly [string, string, string];
};

export type DiceTermResult = {
  readonly raw: string;
  readonly count: number;
  readonly sides: number;
  readonly keepMode: 'all' | 'kh' | 'kl';
  readonly keepCount: number | null;
  readonly rolls: readonly number[];
  readonly keptRolls: readonly number[];
  readonly subtotal: number;
};

export type DiceRollResult =
  | {
      readonly ok: true;
      readonly expression: string;
      readonly total: number;
      readonly terms: readonly DiceTermResult[];
      readonly flatModifier: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export type OracleOdds = 'very_unlikely' | 'unlikely' | 'even' | 'likely' | 'very_likely';
export type OracleAnswer = 'yes_and' | 'yes' | 'yes_but' | 'no_but' | 'no' | 'no_and';

export type OracleResult = {
  readonly odds: OracleOdds;
  readonly answer: OracleAnswer;
  readonly roll: number;
  readonly threshold: number;
  readonly labelDe: string;
  readonly labelEn: string;
};

export type EncumbranceQuickCheckResult = {
  readonly strength: number;
  readonly currentLoad: number;
  readonly capacity: number;
  readonly doubleCapacity: number;
  readonly utilizationPct: number;
  readonly status: 'normal' | 'overloaded' | 'immobilized';
  readonly labelDe: string;
  readonly labelEn: string;
};

function finiteInt(value: unknown, fallback = 0, min = -100, max = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Exact analytical check/hit probability over all 20 (normal) or 400 (adv/dis) d20 outcomes. */
export function calculateQuickCheckMath(input: QuickCheckMathInput): QuickCheckMathResult {
  const attribute = finiteInt(input.attribute, 0, -10, 30);
  const skill = finiteInt(input.skill, 0, 0, 30);
  const experienceBonus = finiteInt(input.experienceBonus, 0, 0, 20);
  const specialization = finiteInt(input.specialization, 0, 0, 10);
  const target = finiteInt(input.target, 12, -20, 80);
  const rulesetKey =
    typeof input.rulesetKey === 'string' && input.rulesetKey.trim()
      ? input.rulesetKey.trim().slice(0, 64)
      : 'sagatree-core';

  const circ = input.circumstances ?? {};
  const breakdown: string[] = [];
  const flatBonus = probeFlatBonus({ attribute, skill, experienceBonus, specialization });
  const sign = flatBonus >= 0 ? '+' : '';
  breakdown.push(`Base ${sign}${flatBonus} (Attr ${attribute} + Skill ${skill} + Exp ${experienceBonus}${specialization ? ` + Spec ${specialization}` : ''})`);

  let advCount = 0;
  let disCount = 0;
  if (circ.advantage) {
    advCount += 1;
    breakdown.push('Advantage (+1 source)');
  }
  if (circ.opportunity) {
    advCount += 1;
    breakdown.push('Opportunity (+1 advantage source)');
  }
  if (circ.disadvantage) {
    disCount += 1;
    breakdown.push('Disadvantage (+1 source)');
  }
  if (circ.exhausted) {
    disCount += 1;
    breakdown.push('Exhausted (+1 disadvantage source)');
  }

  let circumstanceDelta = 0;
  if (circ.coverThreeQuarters) {
    circumstanceDelta -= 5;
    breakdown.push('Three-quarter cover (-5)');
  } else if (circ.coverHalf) {
    circumstanceDelta -= 2;
    breakdown.push('Half cover (-2)');
  }
  const custom = finiteInt(circ.customModifier, 0, -20, 20);
  if (custom !== 0) {
    circumstanceDelta += custom;
    breakdown.push(`Custom modifier (${custom >= 0 ? `+${custom}` : custom})`);
  }

  // SagaTree §2.5 cancellation rule
  const effectiveMode: 'normal' | 'advantage' | 'disadvantage' =
    advCount > 0 && disCount > 0
      ? 'normal'
      : advCount > 0
        ? 'advantage'
        : disCount > 0
          ? 'disadvantage'
          : 'normal';

  const finalModifier = flatBonus + circumstanceDelta;
  let totalOutcomes = 0;
  let successCount = 0;
  let critSuccessCount = 0;
  let critFailureCount = 0;

  if (effectiveMode === 'normal') {
    totalOutcomes = 20;
    for (let d = 1; d <= 20; d += 1) {
      const grade = resolveProbeGrade(d + finalModifier, target, d);
      if (grade === PROBE_GRADES.SUCCESS || grade === PROBE_GRADES.CRIT_SUCCESS) successCount += 1;
      if (grade === PROBE_GRADES.CRIT_SUCCESS) critSuccessCount += 1;
      if (grade === PROBE_GRADES.CRIT_FAILURE) critFailureCount += 1;
    }
  } else {
    totalOutcomes = 400;
    for (let a = 1; a <= 20; a += 1) {
      for (let b = 1; b <= 20; b += 1) {
        const d = effectiveMode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
        const grade = resolveProbeGrade(d + finalModifier, target, d);
        if (grade === PROBE_GRADES.SUCCESS || grade === PROBE_GRADES.CRIT_SUCCESS) successCount += 1;
        if (grade === PROBE_GRADES.CRIT_SUCCESS) critSuccessCount += 1;
        if (grade === PROBE_GRADES.CRIT_FAILURE) critFailureCount += 1;
      }
    }
  }

  const safetyEligible = skill > 0;
  const safetyTotal = PROBE_SAFETY_BASE + finalModifier;
  const safetyGrade = resolveProbeGrade(safetyTotal, target, null);

  return {
    rulesetKey,
    effectiveMode,
    flatBonus,
    circumstanceDelta,
    finalModifier,
    target,
    successChancePct: Number(((successCount / totalOutcomes) * 100).toFixed(1)),
    critSuccessChancePct: Number(((critSuccessCount / totalOutcomes) * 100).toFixed(1)),
    critFailureChancePct: Number(((critFailureCount / totalOutcomes) * 100).toFixed(1)),
    safetyEligible,
    safetyTotal,
    safetySucceeds:
      safetyEligible &&
      (safetyGrade === PROBE_GRADES.SUCCESS || safetyGrade === PROBE_GRADES.CRIT_SUCCESS),
    breakdown,
  };
}

const ROLE_WEIGHT: Readonly<Record<'standard' | 'elite' | 'boss', number>> = {
  standard: 1.0,
  elite: 1.75,
  boss: 3.0,
};

function unitPowerForLevel(level: number): number {
  const lv = Math.max(1, Math.min(20, Math.round(level)));
  return Math.round(100 * Math.pow(lv, 1.35));
}

export function calculateEncounterBalance(input: {
  readonly party: readonly EncounterPartyMember[];
  readonly enemies: readonly EncounterEnemy[];
}): EncounterBalanceResult {
  let partyPower = 0;
  for (const member of input.party ?? []) {
    const lv = finiteInt(member.level, 1, 1, 20);
    const count = finiteInt(member.count ?? 1, 1, 0, 20);
    partyPower += unitPowerForLevel(lv) * count;
  }

  let enemyPower = 0;
  const enemyBreakdown: {
    name: string;
    level: number;
    machtgrad: string;
    role: 'standard' | 'elite' | 'boss';
    count: number;
    power: number;
  }[] = [];

  for (const enemy of input.enemies ?? []) {
    const lv = finiteInt(enemy.level, 1, 1, 20);
    const count = finiteInt(enemy.count ?? 1, 1, 0, 40);
    const role: 'standard' | 'elite' | 'boss' =
      enemy.role === 'elite' || enemy.role === 'boss' ? enemy.role : 'standard';
    const power = Math.round(unitPowerForLevel(lv) * ROLE_WEIGHT[role] * count);
    enemyPower += power;
    enemyBreakdown.push({
      name: enemy.name?.trim() || `Enemy L${lv}`,
      level: lv,
      machtgrad: machtgradForLevel(lv),
      role,
      count,
      power,
    });
  }

  const ratio = partyPower <= 0 ? (enemyPower > 0 ? 99.99 : 0) : Number((enemyPower / partyPower).toFixed(2));
  let difficulty: EncounterDifficulty = 'balanced';
  let labelDe = 'Ausgewogen';
  let labelEn = 'Balanced';
  let recommendationDe = 'Faire Herausforderung — Ressourcenverbrauch moderat.';
  let recommendationEn = 'Fair challenge — moderate resource drain.';

  if (ratio < 0.6) {
    difficulty = 'easy';
    labelDe = 'Leicht';
    labelEn = 'Easy';
    recommendationDe = 'Kurzes Gefecht zum Aufwärmen oder für Tempo.';
    recommendationEn = 'Quick skirmish ideal for pacing or warm-ups.';
  } else if (ratio <= 1.0) {
    difficulty = 'balanced';
    labelDe = 'Ausgewogen';
    labelEn = 'Balanced';
    recommendationDe = 'Faire Herausforderung — gute Bühne für Taktik.';
    recommendationEn = 'Fair challenge — solid room for tactical play.';
  } else if (ratio < 1.35) {
    difficulty = 'hard';
    labelDe = 'Hart';
    labelEn = 'Hard';
    recommendationDe = 'Spannend und gefährlich — ein bis zwei Ausfälle möglich.';
    recommendationEn = 'Tense and risky — expect heavy pressure or knockouts.';
  } else {
    difficulty = 'deadly';
    labelDe = 'Tödlich';
    labelEn = 'Deadly';
    recommendationDe = 'Rückzugsoption oder Terrain-Vorteil für die Gruppe einplanen!';
    recommendationEn = 'Provide an escape route or terrain leverage for the party!';
  }

  return {
    difficulty,
    labelDe,
    labelEn,
    partyPower,
    enemyPower,
    ratio,
    recommendationDe,
    recommendationEn,
    enemyBreakdown,
  };
}

export const CONDITION_CHEAT_SHEET: readonly ConditionCheatSheetCard[] = [
  {
    id: 'prone',
    labelDe: 'Liegend',
    labelEn: 'Prone',
    bulletsDe: [
      'Nahkampf gegen Ziel im Vorteil; Fernkampf gegen Ziel im Nachteil.',
      'Eigene Angriffe im Nachteil.',
      'Aufstehen kostet die halbe Bewegung.',
    ],
    bulletsEn: [
      'Melee attacks against target have advantage; ranged have disadvantage.',
      'Own attacks suffer disadvantage.',
      'Standing up costs half movement.',
    ],
  },
  {
    id: 'blinded',
    labelDe: 'Geblendet',
    labelEn: 'Blinded',
    bulletsDe: [
      'Sichtabhängige Proben schlagen fehl.',
      'Eigene Angriffe im Nachteil; Angriffe gegen dich im Vorteil.',
      'Endet nach Effekt-Dauer oder passender Heilung/Reinigung.',
    ],
    bulletsEn: [
      'Sight-based checks automatically fail.',
      'Own attacks have disadvantage; attacks against you have advantage.',
      'Ends when duration expires or cleared by remedy.',
    ],
  },
  {
    id: 'restrained',
    labelDe: 'Festgehalten',
    labelEn: 'Restrained',
    bulletsDe: [
      'Bewegung fällt auf 0.',
      'Eigene Angriffe & Reflex-Proben im Nachteil.',
      'Befreien per Aktion (Athletik/Akrobatik) oder Fessel zerstören.',
    ],
    bulletsEn: [
      'Movement speed drops to 0.',
      'Own attacks and reflex checks have disadvantage.',
      'Escape as an action (Athletics/Acrobatics) or break the restraint.',
    ],
  },
  {
    id: 'frightened',
    labelDe: 'Verängstigt',
    labelEn: 'Frightened',
    bulletsDe: [
      'Proben & Angriffe im Nachteil, solange Quelle sichtbar.',
      'Darfst dich der Quelle nicht freiwillig nähern.',
      'Endet bei Sichtverlust oder gelungenem Mut-/Geist-Wurf.',
    ],
    bulletsEn: [
      'Checks and attacks have disadvantage while source is in sight.',
      'Cannot willingly move closer to the source.',
      'Ends on breaking line of sight or succeeding a Mind save.',
    ],
  },
  {
    id: 'stunned',
    labelDe: 'Betäubt',
    labelEn: 'Stunned',
    bulletsDe: [
      'Keine Aktionen oder Reaktionen möglich.',
      'Verteidigung/Reflex stark geschwächt (Angriffe gegen dich im Vorteil).',
      'Endet meist am Ende deines nächsten Zuges.',
    ],
    bulletsEn: [
      'Cannot take actions or reactions.',
      'Defense/Reflex severely compromised (attacks against you have advantage).',
      'Typically clears at the end of your next turn.',
    ],
  },
  {
    id: 'poisoned',
    labelDe: 'Vergiftet',
    labelEn: 'Poisoned',
    bulletsDe: [
      'Körper- & Angriffsproben im Nachteil.',
      'Schwere Gifte verursachen zusätzlich Zugschaden.',
      'Endet durch Gegengift, Ruhe oder Körper-Widerstandswurf.',
    ],
    bulletsEn: [
      'Body and attack checks suffer disadvantage.',
      'Potent toxins may add periodic damage.',
      'Cleared by antidote, rest, or a Body resistance check.',
    ],
  },
  {
    id: 'exhausted',
    labelDe: 'Erschöpft',
    labelEn: 'Exhausted',
    bulletsDe: [
      'Alle Proben im Nachteil bis Erholung.',
      'Bewegung verlangsamt; kein Sprint möglich.',
      'Abgebaut durch kurze/lange Rast + Wasser & Proviant.',
    ],
    bulletsEn: [
      'All checks suffer disadvantage until recovered.',
      'Reduced movement; no sprinting allowed.',
      'Cleared by rest plus water and rations.',
    ],
  },
  {
    id: 'bleeding',
    labelDe: 'Blutend',
    labelEn: 'Bleeding',
    bulletsDe: [
      'Verliert am Rundenende fortlaufend Trefferpunkte.',
      'Wird bei Nichtbehandlung kritisch.',
      'Stoppt durch Erste-Hilfe-Probe, Verband oder Heilung.',
    ],
    bulletsEn: [
      'Loses hit points at the end of each round.',
      'Escalates dangerously if ignored.',
      'Stops with first-aid check, bandage, or healing.',
    ],
  },
  {
    id: 'invisible',
    labelDe: 'Unsichtbar',
    labelEn: 'Invisible',
    bulletsDe: [
      'Angriffe gegen dich im Nachteil; eigene Angriffe im Vorteil.',
      'Schritte/Geräusche können dich weiterhin verraten.',
      'Endet bei Angriff/Zauber oder ablaufender Dauer.',
    ],
    bulletsEn: [
      'Attacks against you have disadvantage; own attacks have advantage.',
      'Noise and tracks can still betray your position.',
      'Usually ends on attacking or when duration expires.',
    ],
  },
  {
    id: 'overloaded',
    labelDe: 'Überladen',
    labelEn: 'Overloaded',
    bulletsDe: [
      'Traglast übersteigt 5 + 2 × Stärke.',
      'Bewegung reduziert; bei > 2× Kapazität bewegungsunfähig.',
      'Behebe durch Ablegen schwerer Gegenstände oder Umladen.',
    ],
    bulletsEn: [
      'Total load exceeds 5 + 2 × Strength.',
      'Movement reduced; immobilized above 2× capacity.',
      'Clear by dropping or redistributing heavy gear.',
    ],
  },
];

export function listConditionCheatSheet(localeInput?: string | null): readonly {
  readonly id: ConditionId;
  readonly label: string;
  readonly bullets: readonly [string, string, string];
}[] {
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(localeInput);
  return CONDITION_CHEAT_SHEET.map((c) => ({
    id: c.id,
    label: locale === 'en' ? c.labelEn : c.labelDe,
    bullets: locale === 'en' ? c.bulletsEn : c.bulletsDe,
  }));
}

export function getConditionCheatSheet(id: string, localeInput?: string | null) {
  const key = id.trim().toLowerCase();
  const card = CONDITION_CHEAT_SHEET.find((c) => c.id === key);
  if (!card) return null;
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(localeInput);
  return {
    id: card.id,
    label: locale === 'en' ? card.labelEn : card.labelDe,
    bullets: locale === 'en' ? card.bulletsEn : card.bulletsDe,
  };
}

const MAX_DICE_COUNT = 50;
const MAX_DICE_SIDES = 1000;
const MAX_EXPRESSION_LEN = 120;
const MAX_TERMS = 12;

/** Zero-eval deterministic dice roller supporting German `W` and English `d`, `kh`/`kl`. */
export function rollDiceExpression(
  expression: string,
  seed?: string | number | null,
): DiceRollResult {
  if (typeof expression !== 'string') {
    return { ok: false, error: 'Dice expression must be a string.' };
  }
  if (expression.length > 512) {
    return { ok: false, error: 'Dice expression is too long.' };
  }
  // Reject whitespace inside tokens (e.g. "1d6 1d6" or "2d6k h1"); only allow spaces around +/- delimiters.
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, error: 'Dice expression is empty or too long.' };
  }
  const cleaned = trimmed.replace(/\s*([+-])\s*/g, '$1');
  if (/\s/.test(cleaned)) {
    return { ok: false, error: 'Invalid whitespace inside dice term (separate terms with + or -).' };
  }
  if (cleaned.length > MAX_EXPRESSION_LEN) {
    return { ok: false, error: 'Dice expression is empty or too long.' };
  }
  if (!/^[+\-\dwWdDkKhHlL0-9]+$/.test(cleaned)) {
    return { ok: false, error: 'Unsupported characters in dice expression.' };
  }

  const tokenRe = /([+-]?)(\d*[dDwW]\d+(?:[kK][hHlL]\d+)?|\d+)/g;
  const matches = [...cleaned.matchAll(tokenRe)];
  if (matches.length === 0 || matches.map((m) => m[0]).join('') !== cleaned) {
    return { ok: false, error: 'Invalid dice notation (expected e.g. 3W6+2 or 2W20kh1).' };
  }
  if (matches.length > MAX_TERMS) {
    return { ok: false, error: `Too many terms (max ${MAX_TERMS}).` };
  }

  const rng = createLiveToolsRng(seed ?? `${cleaned}:dice`);
  let total = 0;
  let flatModifier = 0;
  const terms: DiceTermResult[] = [];

  for (const m of matches) {
    const sign = m[1] === '-' ? -1 : 1;
    const body = m[2]!;
    const diceMatch = /^(\d*)[dDwW](\d+)(?:([kK][hHlL])(\d+))?$/.exec(body);
    if (!diceMatch) {
      const n = Number.parseInt(body, 10);
      if (!Number.isFinite(n) || Math.abs(n) > 10_000) {
        return { ok: false, error: 'Numeric modifier out of range.' };
      }
      flatModifier += sign * n;
      total += sign * n;
      continue;
    }

    const count = diceMatch[1] ? Number.parseInt(diceMatch[1], 10) : 1;
    const sides = Number.parseInt(diceMatch[2]!, 10);
    const keepRaw = diceMatch[3]?.toLowerCase() as 'kh' | 'kl' | undefined;
    const keepCount = diceMatch[4] ? Number.parseInt(diceMatch[4], 10) : null;

    if (!Number.isFinite(count) || count < 1 || count > MAX_DICE_COUNT) {
      return { ok: false, error: `Dice count must be between 1 and ${MAX_DICE_COUNT}.` };
    }
    if (!Number.isFinite(sides) || sides < 2 || sides > MAX_DICE_SIDES) {
      return { ok: false, error: `Dice sides must be between 2 and ${MAX_DICE_SIDES}.` };
    }
    if (keepCount !== null && (!Number.isFinite(keepCount) || keepCount < 1 || keepCount > count)) {
      return { ok: false, error: 'Keep count must be between 1 and the number of rolled dice.' };
    }

    const rolls: number[] = [];
    for (let i = 0; i < count; i += 1) {
      rolls.push(1 + Math.floor(rng() * sides));
    }
    const sorted = [...rolls].sort((a, b) => (keepRaw === 'kl' ? a - b : b - a));
    const keptRolls =
      keepRaw && keepCount !== null ? sorted.slice(0, keepCount) : rolls;
    const rawSum = keptRolls.reduce((acc, v) => acc + v, 0);
    const subtotal = sign * rawSum;
    total += subtotal;

    terms.push({
      raw: `${sign < 0 ? '-' : ''}${body}`,
      count,
      sides,
      keepMode: keepRaw ?? 'all',
      keepCount: keepRaw && keepCount !== null ? keepCount : null,
      rolls,
      keptRolls,
      subtotal,
    });
  }

  return {
    ok: true,
    expression: cleaned,
    total,
    terms,
    flatModifier,
  };
}

const ORACLE_THRESHOLDS: Readonly<Record<OracleOdds, number>> = {
  very_unlikely: 20,
  unlikely: 35,
  even: 50,
  likely: 65,
  very_likely: 80,
};

const ORACLE_LABELS: Readonly<Record<OracleAnswer, { readonly de: string; readonly en: string }>> = {
  yes_and: { de: 'Ja, und sogar besser!', en: 'Yes, and even better!' },
  yes: { de: 'Ja', en: 'Yes' },
  yes_but: { de: 'Ja, aber mit Haken', en: 'Yes, but with a catch' },
  no_but: { de: 'Nein, aber ein kleiner Vorteil', en: 'No, but with a silver lining' },
  no: { de: 'Nein', en: 'No' },
  no_and: { de: 'Nein, und es kommt schlimmer!', en: 'No, and it gets worse!' },
};

export function consultOracle(
  oddsInput?: OracleOdds | string | null,
  seed?: string | number | null,
): OracleResult {
  const raw = typeof oddsInput === 'string' ? oddsInput.trim().toLowerCase() : 'even';
  const odds: OracleOdds =
    raw === 'very_unlikely' || raw === 'unlikely' || raw === 'even' || raw === 'likely' || raw === 'very_likely'
      ? raw
      : 'even';
  const threshold = ORACLE_THRESHOLDS[odds];
  const rng = createLiveToolsRng(seed ?? `${odds}:oracle`);
  const roll = 1 + Math.floor(rng() * 100);

  let answer: OracleAnswer;
  if (roll <= Math.max(5, Math.floor(threshold * 0.2))) answer = 'yes_and';
  else if (roll <= threshold - 10) answer = 'yes';
  else if (roll <= threshold) answer = 'yes_but';
  else if (roll <= Math.min(95, threshold + 10)) answer = 'no_but';
  else if (roll <= Math.min(95, 100 - Math.max(5, Math.floor((100 - threshold) * 0.2)))) answer = 'no';
  else answer = 'no_and';

  return {
    odds,
    answer,
    roll,
    threshold,
    labelDe: ORACLE_LABELS[answer].de,
    labelEn: ORACLE_LABELS[answer].en,
  };
}

export function calculateEncumbranceStatus(input: {
  readonly strength: number;
  readonly currentLoad: number;
}): EncumbranceQuickCheckResult {
  const strength = finiteInt(input.strength, 1, 0, 30);
  const rawLoad =
    typeof input.currentLoad === 'number' && Number.isFinite(input.currentLoad)
      ? Math.max(0, input.currentLoad)
      : 0;
  const currentLoad = Number(rawLoad.toFixed(2));
  const capacity = carryCapacity(strength);
  const doubleCapacity = capacity * 2;
  const utilizationPct = capacity <= 0 ? 100 : Math.round((rawLoad / capacity) * 100);
  const immobilized = exceedsDoubleCarryCapacity(rawLoad, strength);
  const overloaded = isOverloaded(rawLoad, strength);

  if (immobilized) {
    return {
      strength,
      currentLoad,
      capacity,
      doubleCapacity,
      utilizationPct,
      status: 'immobilized',
      labelDe: 'Bewegungsunfähig (> 2× Traglast)',
      labelEn: 'Immobilized (> 2× carry capacity)',
    };
  }
  if (overloaded) {
    return {
      strength,
      currentLoad,
      capacity,
      doubleCapacity,
      utilizationPct,
      status: 'overloaded',
      labelDe: 'Überladen (Bewegung reduziert)',
      labelEn: 'Overloaded (movement reduced)',
    };
  }
  return {
    strength,
    currentLoad,
    capacity,
    doubleCapacity,
    utilizationPct,
    status: 'normal',
    labelDe: 'Frei beweglich',
    labelEn: 'Unencumbered',
  };
}
