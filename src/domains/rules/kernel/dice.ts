/**
 * Ruleset Kernel Dice — Strict dice formula parser & roller with fixed crit detection (#1354).
 * Location: src/domains/rules/kernel/dice.ts
 *
 * Ported from server/src/modules/session/internal/dm-tools-quarantine.ts with:
 * - Explicit upper/lower bounds on dice count, sides, keep count, and modifier
 * - Rejection of unbounded formulas (e.g. 1000d6) and invalid die sides (d0, d1, d10000)
 * - Fixed critical success / failure detection: inspects the actually kept decisive d20 die,
 *   never blindly checking rolls[0] regardless of keep-highest / keep-lowest / roll order.
 */
import { createCryptoRng } from './rng.ts';
import type {
  DiceRollLimits,
  DiceRollMode,
  DiceRollOptions,
  DiceRollResult,
  ParsedDiceFormula,
  RngFunction,
} from './types.ts';

export const MAX_DICE_COUNT = 100;
export const MIN_DICE_SIDES = 2;
export const MAX_DICE_SIDES = 1000;
export const MAX_MODIFIER_ABS = 10000;
export const MAX_DICE_FORMULA_LENGTH = 128;

export const DEFAULT_DICE_ROLL_LIMITS: DiceRollLimits = Object.freeze({
  maxDiceCount: MAX_DICE_COUNT,
  minSides: MIN_DICE_SIDES,
  maxSides: MAX_DICE_SIDES,
  maxModifierAbs: MAX_MODIFIER_ABS,
});

export type DiceFormulaErrorCode =
  | 'empty_formula'
  | 'formula_too_long'
  | 'invalid_syntax'
  | 'invalid_dice_count'
  | 'invalid_dice_sides'
  | 'invalid_keep_selector'
  | 'invalid_modifier'
  | 'invalid_mode'
  | 'invalid_rng_output';

export class DiceFormulaError extends Error {
  readonly code: DiceFormulaErrorCode;
  readonly formula: string;

  constructor(code: DiceFormulaErrorCode, formula: string, message: string) {
    super(message);
    this.name = 'DiceFormulaError';
    this.code = code;
    this.formula = formula;
  }
}

function resolveLimits(overrides?: Partial<DiceRollLimits>): DiceRollLimits {
  return {
    maxDiceCount: overrides?.maxDiceCount ?? DEFAULT_DICE_ROLL_LIMITS.maxDiceCount,
    minSides: overrides?.minSides ?? DEFAULT_DICE_ROLL_LIMITS.minSides,
    maxSides: overrides?.maxSides ?? DEFAULT_DICE_ROLL_LIMITS.maxSides,
    maxModifierAbs: overrides?.maxModifierAbs ?? DEFAULT_DICE_ROLL_LIMITS.maxModifierAbs,
  };
}

/**
 * Supports:
 *   [N]dS
 *   [N]dS[khK | klK][+/-M]
 *   [N]dS[+/-M][khK | klK]
 * Whitespace around the formula is ignored.
 */
const DICE_FORMULA_PATTERN =
  /^(\d+)?d(\d+)(?:(kh|kl)(\d+))?([+-]\d+)?(?:(kh|kl)(\d+))?$/i;

export function parseDiceFormula(
  formula: string,
  limits?: Partial<DiceRollLimits>,
): ParsedDiceFormula {
  if (typeof formula !== 'string') {
    throw new DiceFormulaError('empty_formula', String(formula), 'Dice formula must be a string.');
  }

  if (formula.length > MAX_DICE_FORMULA_LENGTH) {
    throw new DiceFormulaError(
      'formula_too_long',
      formula.slice(0, 64),
      `Dice formula length (${formula.length}) exceeds maximum of ${MAX_DICE_FORMULA_LENGTH} characters.`,
    );
  }

  const trimmed = formula.trim();
  if (!trimmed) {
    throw new DiceFormulaError('empty_formula', formula, 'Dice formula must not be empty.');
  }

  const compact = trimmed.replace(/\s+/g, '');
  const match = DICE_FORMULA_PATTERN.exec(compact);
  if (!match) {
    throw new DiceFormulaError(
      'invalid_syntax',
      formula,
      `Invalid dice formula "${formula}". Expected format like "1d20", "2d6+3", "2d20kh1", or "4d6kh3-1".`,
    );
  }

  const resolvedLimits = resolveLimits(limits);

  const countToken = match[1];
  const sidesToken = match[2];
  const keepKindBefore = match[3]?.toLowerCase();
  const keepCountBefore = match[4];
  const modifierToken = match[5];
  const keepKindAfter = match[6]?.toLowerCase();
  const keepCountAfter = match[7];

  if (keepKindBefore && keepKindAfter) {
    throw new DiceFormulaError(
      'invalid_keep_selector',
      formula,
      `Dice formula "${formula}" cannot specify multiple keep selectors.`,
    );
  }

  const count = countToken === undefined ? 1 : Number.parseInt(countToken, 10);
  if (!Number.isSafeInteger(count) || count < 1 || count > resolvedLimits.maxDiceCount) {
    throw new DiceFormulaError(
      'invalid_dice_count',
      formula,
      `Dice count ${count} in "${formula}" must be between 1 and ${resolvedLimits.maxDiceCount}.`,
    );
  }

  const sides = Number.parseInt(sidesToken, 10);
  if (
    !Number.isSafeInteger(sides) ||
    sides < resolvedLimits.minSides ||
    sides > resolvedLimits.maxSides
  ) {
    throw new DiceFormulaError(
      'invalid_dice_sides',
      formula,
      `Die sides d${sides} in "${formula}" must be between ${resolvedLimits.minSides} and ${resolvedLimits.maxSides}.`,
    );
  }

  const modifier = modifierToken === undefined ? 0 : Number.parseInt(modifierToken, 10);
  if (!Number.isSafeInteger(modifier) || Math.abs(modifier) > resolvedLimits.maxModifierAbs) {
    throw new DiceFormulaError(
      'invalid_modifier',
      formula,
      `Modifier ${modifier} in "${formula}" exceeds limit ±${resolvedLimits.maxModifierAbs}.`,
    );
  }

  const keepKind = keepKindBefore ?? keepKindAfter;
  const keepToken = keepCountBefore ?? keepCountAfter;

  let keepHighest: number | undefined;
  let keepLowest: number | undefined;

  if (keepKind && keepToken !== undefined) {
    const keepValue = Number.parseInt(keepToken, 10);
    if (!Number.isSafeInteger(keepValue) || keepValue < 1 || keepValue > count) {
      throw new DiceFormulaError(
        'invalid_keep_selector',
        formula,
        `Keep selector ${keepKind}${keepValue} in "${formula}" must be between 1 and dice count (${count}).`,
      );
    }
    if (keepKind === 'kh') {
      keepHighest = keepValue;
    } else {
      keepLowest = keepValue;
    }
  }

  const keepPart =
    keepHighest !== undefined
      ? `kh${keepHighest}`
      : keepLowest !== undefined
        ? `kl${keepLowest}`
        : '';
  const modPart = modifier > 0 ? `+${modifier}` : modifier < 0 ? `${modifier}` : '';
  const normalizedFormula = `${count}d${sides}${keepPart}${modPart}`;

  return {
    formula: trimmed,
    normalizedFormula,
    count,
    sides,
    modifier,
    keepHighest,
    keepLowest,
  };
}

function rollSingleDie(sides: number, rng: RngFunction, formula: string): number {
  const sample = rng();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
    throw new DiceFormulaError(
      'invalid_rng_output',
      formula,
      `RNG returned out-of-range value ${String(sample)}; expected number in [0, 1).`,
    );
  }
  return Math.floor(sample * sides) + 1;
}

function selectKeptDice(
  rawRolls: readonly number[],
  kind: 'highest' | 'lowest',
  keepCount: number,
): { readonly keptRolls: readonly number[]; readonly droppedRolls: readonly number[] } {
  const indexed = rawRolls.map((value, index) => ({ value, index }));
  indexed.sort((a, b) => {
    const diff = kind === 'highest' ? b.value - a.value : a.value - b.value;
    return diff !== 0 ? diff : a.index - b.index;
  });
  const keptRolls = indexed.slice(0, keepCount).map((entry) => entry.value);
  const droppedRolls = indexed.slice(keepCount).map((entry) => entry.value);
  return { keptRolls, droppedRolls };
}

export function rollDiceFormula(
  formula: string,
  optionsOrRng?: DiceRollOptions | RngFunction,
): DiceRollResult {
  const options: DiceRollOptions =
    typeof optionsOrRng === 'function' ? { rng: optionsOrRng } : (optionsOrRng ?? {});

  const resolvedLimits = resolveLimits(options.limits);
  const parsed = parseDiceFormula(formula, resolvedLimits);
  const extraModifier = options.modifier ?? 0;

  if (!Number.isSafeInteger(extraModifier) || Math.abs(extraModifier) > resolvedLimits.maxModifierAbs) {
    throw new DiceFormulaError(
      'invalid_modifier',
      formula,
      `Extra modifier ${extraModifier} exceeds limit ±${resolvedLimits.maxModifierAbs}.`,
    );
  }

  const rng = options.rng ?? createCryptoRng();
  const mode: DiceRollMode = options.mode ?? 'normal';

  let rawRolls: number[];
  let keptRolls: readonly number[];
  let droppedRolls: readonly number[];

  if (mode === 'adv' || mode === 'dis') {
    if (
      parsed.sides !== 20 ||
      parsed.count !== 1 ||
      parsed.keepHighest !== undefined ||
      parsed.keepLowest !== undefined
    ) {
      throw new DiceFormulaError(
        'invalid_mode',
        formula,
        `Mode "${mode}" is only valid for a single d20 roll without explicit kh/kl selectors (got "${formula}").`,
      );
    }
    rawRolls = [
      rollSingleDie(parsed.sides, rng, parsed.formula),
      rollSingleDie(parsed.sides, rng, parsed.formula),
    ];
    const selected = selectKeptDice(rawRolls, mode === 'adv' ? 'highest' : 'lowest', 1);
    keptRolls = selected.keptRolls;
    droppedRolls = selected.droppedRolls;
  } else {
    rawRolls = Array.from({ length: parsed.count }, () =>
      rollSingleDie(parsed.sides, rng, parsed.formula),
    );
    if (parsed.keepHighest !== undefined) {
      const selected = selectKeptDice(rawRolls, 'highest', parsed.keepHighest);
      keptRolls = selected.keptRolls;
      droppedRolls = selected.droppedRolls;
    } else if (parsed.keepLowest !== undefined) {
      const selected = selectKeptDice(rawRolls, 'lowest', parsed.keepLowest);
      keptRolls = selected.keptRolls;
      droppedRolls = selected.droppedRolls;
    } else {
      keptRolls = [...rawRolls];
      droppedRolls = [];
    }
  }

  const subtotal = keptRolls.reduce((sum, roll) => sum + roll, 0);
  const totalModifier = parsed.modifier + extraModifier;
  const total = subtotal + totalModifier;

  // Decisive d20 crit detection: only when rolling d20 and exactly 1 die is kept.
  // Always inspects keptRolls[0] (the actual kept die after kh/kl/adv/dis), never rawRolls[0].
  const natural = parsed.sides === 20 && keptRolls.length === 1 ? keptRolls[0] : null;
  const isCriticalSuccess = natural === 20;
  const isCriticalFailure = natural === 1;

  const keptText = keptRolls.join(' + ');
  const droppedText = droppedRolls.length > 0 ? ` (dropped: ${droppedRolls.join(', ')})` : '';
  const modText =
    totalModifier > 0
      ? ` + ${totalModifier}`
      : totalModifier < 0
        ? ` - ${Math.abs(totalModifier)}`
        : '';
  const details = `[${keptText}]${droppedText}${modText} = ${total}`;

  return {
    formula: parsed.formula,
    normalizedFormula: parsed.normalizedFormula,
    count: rawRolls.length,
    sides: parsed.sides,
    rawRolls,
    keptRolls,
    droppedRolls,
    formulaModifier: parsed.modifier,
    extraModifier,
    modifier: totalModifier,
    mode,
    subtotal,
    total,
    natural,
    isCriticalSuccess,
    isCriticalFailure,
    details,
  };
}
