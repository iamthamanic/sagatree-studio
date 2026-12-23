/**
 * shared-rolls — Session roll command inputs + lastRoll projection (#299, #1356).
 * Location: src/domains/session/contracts/shared-rolls.ts
 * Hides: which payload keys clients may send vs server-owned result fields.
 * Decoupled from specific rulesets via RulesetPackage / RulesetRegistry.
 * Never imports React or Supabase.
 */
import {
  defaultRulesetRegistry,
  type RulesetKey,
  type RulesetProbeGrade,
  type RulesetProbeMode,
  type RulesetProbeOutcome,
  type RulesetRegistry,
} from '../../rules/kernel/index.ts';

const DEFAULT_SESSION_RULESET_KEY: RulesetKey = 'sagatree-core';

/** Client-forged result keys — server must strip before resolve. */
export const FORGED_ROLL_RESULT_KEYS = [
  'total',
  'grade',
  'natural',
  'naturals',
  'dice',
  'result',
  'outcome',
  'keptNatural',
  'flatBonus',
  'attributeValue',
  'skillRank',
  'experienceBonus',
  'specialization',
  'driveSpent',
  'driveRemaining',
  'authoritative',
  'critKind',
  'redacted',
  'isSecret',
  'rng',
  'seed',
  'rulesetKey',
  'ruleset_key',
  'gmOnlyDetails',
  'gmOnlyTarget',
] as const;

export const MAX_ROLL_FEED_ENTRIES = 50 as const;

export type RollMode = Exclude<RulesetProbeMode, 'safety'>;

export type RollCritKind = 'nat20' | 'nat1' | null;

export interface CheckInput {
  readonly rulesetKey: RulesetKey;
  readonly skill: string;
  readonly mode: RollMode;
  readonly useDrive?: boolean;
  readonly characterPublicId?: string | null;
  readonly characterId?: string | null;
  readonly promptId?: string | null;
  readonly target?: number | null;
  readonly gmOnly?: boolean;
}

export interface CheckResult {
  readonly rulesetKey: RulesetKey;
  readonly skill: string;
  readonly mode: RollMode;
  readonly target: number;
  readonly natural: number | null;
  readonly naturals: readonly number[];
  readonly flatBonus: number;
  readonly total: number;
  readonly grade: RulesetProbeGrade;
  readonly critKind: RollCritKind;
  readonly useDrive: boolean;
  readonly driveSpent: number;
  readonly characterPublicId: string | null;
  readonly actorUserId: string | null;
  readonly authoritative: true;
}

export type SharedRollFeedEntryKind =
  | 'check'
  | 'dice'
  | 'damage'
  | 'group-check-prompt'
  | 'secret-hint';

export interface SharedRollFeedEntry {
  readonly id: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly actorUserId: string | null;
  readonly kind: SharedRollFeedEntryKind;
  readonly rulesetKey: RulesetKey | null;
  readonly skill: string | null;
  readonly skillLabel: string | null;
  readonly formula: string | null;
  readonly mode: RollMode | null;
  readonly target: number | null;
  readonly natural: number | null;
  readonly naturals: readonly number[];
  readonly keptRolls?: readonly number[];
  readonly flatBonus: number | null;
  readonly total: number | null;
  readonly grade: RulesetProbeGrade | null;
  readonly critKind: RollCritKind;
  readonly useDrive: boolean;
  readonly driveSpent: number;
  readonly characterPublicId: string | null;
  readonly characterName: string | null;
  readonly promptId: string | null;
  readonly followUpToRollId?: string | null;
  readonly note: string | null;
  readonly label: string | null;
  readonly isSecret: boolean;
  readonly redacted: boolean;
  readonly authoritative: true;
}

export interface GroupCheckPrompt {
  readonly id: string;
  readonly skill: string;
  readonly skillLabel: string;
  readonly rulesetKey: RulesetKey;
  readonly mode: RollMode;
  readonly note: string | null;
  /** Only present for GM or after resolution on individual feed entries. */
  readonly target: number | null;
  readonly createdAt: string;
  readonly createdByUserId: string | null;
  readonly responses: Readonly<
    Record<
      string,
      {
        readonly rollId: string;
        readonly total: number;
        readonly grade: RulesetProbeGrade;
        readonly characterName: string | null;
      }
    >
  >;
}

export interface SharedRollCommandInput {
  skill: string;
  characterPublicId: string | null;
  characterId: string | null;
  mode: RollMode;
  useDrive: boolean;
  /** GM may publish; players' values are ignored server-side. */
  target: number | null;
  resistance: number | null;
  intent: 'standard-check';
}

export interface SharedRollResultView {
  skill: string;
  rulesetKey?: RulesetKey | null;
  mode: RollMode;
  target: number;
  natural: number | null;
  naturals: readonly number[];
  flatBonus: number;
  total: number;
  grade: RulesetProbeGrade;
  critKind?: RollCritKind;
  useDrive: boolean;
  driveSpent: number;
  characterPublicId: string | null;
  actorUserId: string | null;
  authoritative: true;
}

export function isRollMode(value: string): value is RollMode {
  return value === 'normal' || value === 'advantage' || value === 'disadvantage';
}

export function stripForgedRollResultKeys(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  for (const key of FORGED_ROLL_RESULT_KEYS) {
    delete next[key];
  }
  return next;
}

export function parseSharedRollCommandInput(
  payload: Record<string, unknown>,
  rulesetKey: RulesetKey = DEFAULT_SESSION_RULESET_KEY,
  registry: RulesetRegistry = defaultRulesetRegistry,
): SharedRollCommandInput {
  const ruleset = registry.get(rulesetKey);
  const sanitized = stripForgedRollResultKeys(payload);
  const skillRaw = sanitized.skill;
  if (typeof skillRaw !== 'string' || !ruleset.character.isSkillKey(skillRaw)) {
    throw new Error('Ungültige Fertigkeit für Session-Check.');
  }
  const modeRaw = typeof sanitized.mode === 'string' ? sanitized.mode : 'normal';
  if (!isProbeModeAllowedForSession(modeRaw, rulesetKey, registry)) {
    throw new Error('Ungültiger Check-Modus (normal/advantage/disadvantage).');
  }
  const target =
    typeof sanitized.target === 'number' && Number.isFinite(sanitized.target)
      ? Math.round(sanitized.target)
      : null;
  const resistance =
    typeof sanitized.resistance === 'number' && Number.isFinite(sanitized.resistance)
      ? Math.round(sanitized.resistance)
      : null;

  return {
    skill: skillRaw,
    characterPublicId:
      typeof sanitized.characterPublicId === 'string' ? sanitized.characterPublicId : null,
    characterId: typeof sanitized.characterId === 'string' ? sanitized.characterId : null,
    mode: modeRaw,
    useDrive: sanitized.useDrive === true,
    target,
    resistance,
    intent: 'standard-check',
  };
}

export function buildSharedRollResultView(input: {
  skill: string;
  mode: RollMode;
  target: number;
  outcome: RulesetProbeOutcome;
  useDrive: boolean;
  driveSpent: number;
  characterPublicId: string | null;
  actorUserId: string | null;
}): SharedRollResultView {
  return {
    skill: input.skill,
    mode: input.mode,
    target: input.target,
    natural: input.outcome.natural,
    naturals: input.outcome.naturals,
    flatBonus: input.outcome.flatBonus,
    total: input.outcome.total,
    grade: input.outcome.grade,
    useDrive: input.useDrive,
    driveSpent: input.driveSpent,
    characterPublicId: input.characterPublicId,
    actorUserId: input.actorUserId,
    authoritative: true,
  };
}

export function readLastSharedRoll(
  shared: Record<string, unknown>,
  rulesetKey: RulesetKey = DEFAULT_SESSION_RULESET_KEY,
  registry: RulesetRegistry = defaultRulesetRegistry,
): SharedRollResultView | null {
  const ruleset = registry.get(rulesetKey);
  const raw = shared.lastRoll;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (row.authoritative !== true) return null;
  const mode =
    typeof row.mode === 'string' && isProbeModeAllowedForSession(row.mode, rulesetKey, registry)
      ? row.mode
      : null;
  const grade =
    typeof row.grade === 'string' && ruleset.dice.isProbeGrade(row.grade) ? row.grade : null;
  if (!mode || !grade) return null;
  if (
    typeof row.skill !== 'string' ||
    typeof row.total !== 'number' ||
    !Number.isFinite(row.total) ||
    typeof row.target !== 'number' ||
    !Number.isFinite(row.target)
  ) {
    return null;
  }
  const naturals = Array.isArray(row.naturals)
    ? row.naturals.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    : [];
  return {
    skill: row.skill,
    mode,
    target: row.target,
    natural: typeof row.natural === 'number' && Number.isFinite(row.natural) ? row.natural : null,
    naturals,
    flatBonus: typeof row.flatBonus === 'number' && Number.isFinite(row.flatBonus) ? row.flatBonus : 0,
    total: row.total,
    grade,
    useDrive: row.useDrive === true,
    driveSpent: typeof row.driveSpent === 'number' && Number.isFinite(row.driveSpent) ? row.driveSpent : 0,
    characterPublicId: typeof row.characterPublicId === 'string' ? row.characterPublicId : null,
    actorUserId: typeof row.actorUserId === 'string' ? row.actorUserId : null,
    ...(typeof row.rulesetKey === 'string' && row.rulesetKey.trim()
      ? { rulesetKey: row.rulesetKey.trim() }
      : {}),
    ...('critKind' in row
      ? {
          critKind:
            row.critKind === 'nat20' && row.natural === 20
              ? ('nat20' as const)
              : row.critKind === 'nat1' && row.natural === 1
                ? ('nat1' as const)
                : null,
        }
      : {}),
    authoritative: true,
  };
}

export function assertNoForgedRollResults(payload: Record<string, unknown>): void {
  for (const key of FORGED_ROLL_RESULT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(payload, key)) {
      throw new Error(`Client darf Check-Ergebnisfeld nicht senden: ${key}`);
    }
  }
}

export function isProbeModeAllowedForSession(
  value: string,
  rulesetKey: RulesetKey = DEFAULT_SESSION_RULESET_KEY,
  registry: RulesetRegistry = defaultRulesetRegistry,
): value is RollMode {
  const ruleset = registry.get(rulesetKey);
  return ruleset.dice.isProbeMode(value) && value !== 'safety';
}

const GENERIC_SECRET_ROLL_LABEL = 'Verdeckter Wurf der Spielleitung';

export function redactSecretRollEntry(entry: SharedRollFeedEntry): SharedRollFeedEntry {
  if (!entry.isSecret && entry.kind !== 'secret-hint') return entry;
  return {
    id: entry.id,
    revision: entry.revision,
    createdAt: entry.createdAt,
    actorUserId: entry.actorUserId,
    kind: 'secret-hint',
    rulesetKey: null,
    skill: null,
    skillLabel: null,
    formula: null,
    mode: null,
    target: null,
    natural: null,
    naturals: [],
    keptRolls: [],
    flatBonus: null,
    total: null,
    grade: null,
    critKind: null,
    useDrive: false,
    driveSpent: 0,
    characterPublicId: null,
    characterName: null,
    promptId: null,
    followUpToRollId: null,
    note: null,
    label: GENERIC_SECRET_ROLL_LABEL,
    isSecret: true,
    redacted: true,
    authoritative: true,
  };
}

export function readRollFeed(
  shared: Record<string, unknown>,
  rulesetKey: RulesetKey = DEFAULT_SESSION_RULESET_KEY,
  registry: RulesetRegistry = defaultRulesetRegistry,
  options?: { readonly allowUnredactedSecrets?: boolean },
): readonly SharedRollFeedEntry[] {
  const allowUnredactedSecrets = options?.allowUnredactedSecrets === true;
  const raw = shared.rollFeed;
  if (!Array.isArray(raw)) return [];
  const out: SharedRollFeedEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (row.authoritative !== true) continue;
    const id = typeof row.id === 'string' ? row.id : '';
    if (!id) continue;
    const isSecret = row.isSecret === true || row.kind === 'secret-hint';
    if (isSecret && (!allowUnredactedSecrets || row.redacted === true)) {
      out.push({
        id,
        revision: typeof row.revision === 'number' && Number.isFinite(row.revision) ? row.revision : 0,
        createdAt: typeof row.createdAt === 'string' ? row.createdAt : '',
        actorUserId: typeof row.actorUserId === 'string' ? row.actorUserId : null,
        kind: 'secret-hint',
        rulesetKey: null,
        skill: null,
        skillLabel: null,
        formula: null,
        mode: null,
        target: null,
        natural: null,
        naturals: [],
        keptRolls: [],
        flatBonus: null,
        total: null,
        grade: null,
        critKind: null,
        useDrive: false,
        driveSpent: 0,
        characterPublicId: null,
        characterName: null,
        promptId: null,
        followUpToRollId: null,
        note: null,
        label: GENERIC_SECRET_ROLL_LABEL,
        isSecret: true,
        redacted: true,
        authoritative: true,
      });
      continue;
    }
    const kindRaw = typeof row.kind === 'string' ? row.kind : 'check';
    const kind: SharedRollFeedEntryKind =
      kindRaw === 'check' ||
      kindRaw === 'dice' ||
      kindRaw === 'damage' ||
      kindRaw === 'group-check-prompt' ||
      kindRaw === 'secret-hint'
        ? kindRaw
        : 'check';
    const rowRulesetKey =
      typeof row.rulesetKey === 'string' && row.rulesetKey.trim()
        ? row.rulesetKey.trim()
        : null;
    const entryRuleset = registry.find(rowRulesetKey ?? rulesetKey);
    const mode = typeof row.mode === 'string' && isRollMode(row.mode) ? row.mode : null;
    const grade =
      typeof row.grade === 'string' && entryRuleset?.dice.isProbeGrade(row.grade)
        ? row.grade
        : null;
    const natural =
      typeof row.natural === 'number' && Number.isFinite(row.natural) ? row.natural : null;
    const critKind: RollCritKind =
      row.critKind === 'nat20' && natural === 20
        ? 'nat20'
        : row.critKind === 'nat1' && natural === 1
          ? 'nat1'
          : null;
    const naturals = Array.isArray(row.naturals)
      ? row.naturals.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [];
    const keptRolls = Array.isArray(row.keptRolls)
      ? row.keptRolls.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [];
    out.push({
      id,
      revision: typeof row.revision === 'number' && Number.isFinite(row.revision) ? row.revision : 0,
      createdAt: typeof row.createdAt === 'string' ? row.createdAt : '',
      actorUserId: typeof row.actorUserId === 'string' ? row.actorUserId : null,
      kind,
      rulesetKey: rowRulesetKey,
      skill: typeof row.skill === 'string' ? row.skill : null,
      skillLabel: typeof row.skillLabel === 'string' ? row.skillLabel : null,
      formula: typeof row.formula === 'string' ? row.formula : null,
      mode,
      target: typeof row.target === 'number' && Number.isFinite(row.target) ? row.target : null,
      natural,
      naturals,
      keptRolls,
      flatBonus:
        typeof row.flatBonus === 'number' && Number.isFinite(row.flatBonus) ? row.flatBonus : null,
      total: typeof row.total === 'number' && Number.isFinite(row.total) ? row.total : null,
      grade,
      critKind,
      useDrive: row.useDrive === true,
      driveSpent:
        typeof row.driveSpent === 'number' && Number.isFinite(row.driveSpent) ? row.driveSpent : 0,
      characterPublicId:
        typeof row.characterPublicId === 'string' ? row.characterPublicId : null,
      characterName: typeof row.characterName === 'string' ? row.characterName : null,
      promptId: typeof row.promptId === 'string' ? row.promptId : null,
      followUpToRollId:
        typeof row.followUpToRollId === 'string' ? row.followUpToRollId : null,
      note: typeof row.note === 'string' ? row.note : null,
      label: typeof row.label === 'string' ? row.label : null,
      isSecret,
      redacted: false,
      authoritative: true,
    });
  }
  return out;
}

export function readActiveGroupCheck(
  shared: Record<string, unknown>,
  rulesetKey: RulesetKey = DEFAULT_SESSION_RULESET_KEY,
  registry: RulesetRegistry = defaultRulesetRegistry,
  options?: { readonly includeGmTarget?: boolean },
): GroupCheckPrompt | null {
  const raw = shared.groupCheck;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : '';
  const skill = typeof row.skill === 'string' ? row.skill : '';
  if (!id || !skill) return null;
  const rowRulesetKey =
    typeof row.rulesetKey === 'string' && row.rulesetKey.trim()
      ? row.rulesetKey.trim()
      : DEFAULT_SESSION_RULESET_KEY;
  const ruleset = registry.find(rowRulesetKey) ?? registry.find(rulesetKey);
  const mode: RollMode = typeof row.mode === 'string' && isRollMode(row.mode) ? row.mode : 'normal';
  const target =
    options?.includeGmTarget === true
      ? typeof row.target === 'number' && Number.isFinite(row.target)
        ? row.target
        : typeof row.gmOnlyTarget === 'number' && Number.isFinite(row.gmOnlyTarget)
          ? row.gmOnlyTarget
          : null
      : null;
  const responses: Record<
    string,
    {
      rollId: string;
      total: number;
      grade: RulesetProbeGrade;
      characterName: string | null;
    }
  > = {};
  if (row.responses && typeof row.responses === 'object' && !Array.isArray(row.responses)) {
    for (const [key, val] of Object.entries(row.responses as Record<string, unknown>)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const r = val as Record<string, unknown>;
      if (
        typeof r.rollId !== 'string' ||
        typeof r.total !== 'number' ||
        !Number.isFinite(r.total) ||
        typeof r.grade !== 'string' ||
        !ruleset?.dice.isProbeGrade(r.grade)
      ) {
        continue;
      }
      responses[key] = {
        rollId: r.rollId,
        total: r.total,
        grade: r.grade,
        characterName: typeof r.characterName === 'string' ? r.characterName : null,
      };
    }
  }
  return {
    id,
    skill,
    skillLabel: typeof row.skillLabel === 'string' ? row.skillLabel : skill,
    rulesetKey: rowRulesetKey,
    mode,
    note: typeof row.note === 'string' ? row.note : null,
    target,
    createdAt: typeof row.createdAt === 'string' ? row.createdAt : '',
    createdByUserId: typeof row.createdByUserId === 'string' ? row.createdByUserId : null,
    responses,
  };
}
