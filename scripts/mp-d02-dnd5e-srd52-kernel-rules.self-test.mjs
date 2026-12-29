#!/usr/bin/env node
/**
 * mp-d02-dnd5e-srd52-kernel-rules.self-test — D&D 5e (SRD 5.2.1) core rules (#1367).
 * Location: scripts/mp-d02-dnd5e-srd52-kernel-rules.self-test.mjs
 *
 * Verifies:
 * 1. Host (--experimental-strip-types) & Vite ES bundle load kernel + dnd5e with zero node:* imports.
 * 2. Registered under unchanged key 'dnd-5.5e' with label 'D&D 5e (SRD 5.2)' (CC-BY-4.0 / 5.2.1).
 * 3. 100% CC-BY-4.0 SRD 5.2.1 provenance on every catalog row.
 * 4. Official SRD 5.2 ability modifiers (1..30) and proficiency bonuses (levels 1..20).
 * 5. All 18 SRD 5.2 skills, 6 saving throws, proficiency tiers, and passive scores.
 * 6. Advantage / disadvantage cancellation & roll-order independence.
 * 7. Critical hits / auto-miss ONLY on attack rolls — NEVER on ability/skill checks or saves.
 * 8. Unchanged session contract interop (shared-rolls.ts & combat-encounter.ts) + negative DEX initiative.
 * 9. Concrete SRD 5.2 character derivation examples and untouched SagaTree Core package.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';

const root = resolve(new URL('..', import.meta.url).pathname);
const kernelPath = join(root, 'src/domains/rules/kernel/index.ts');
const dnd5ePath = join(root, 'src/domains/rules/dnd5e/index.ts');
const hostKernelPath = join(root, 'server/src/modules/rulesets/kernel.ts');
const sharedRollsPath = join(root, 'src/domains/session/contracts/shared-rolls.ts');
const combatEncounterPath = join(root, 'src/domains/session/contracts/combat-encounter.ts');

const kernel = await import(pathToFileURL(kernelPath).href);
const dnd5e = await import(pathToFileURL(dnd5ePath).href);
const hostKernel = await import(pathToFileURL(hostKernelPath).href);
const sharedRolls = await import(pathToFileURL(sharedRollsPath).href);
const combatEncounter = await import(pathToFileURL(combatEncounterPath).href);

const {
  DND_5E_SRD_52_RULESET,
  OFFICIAL_RULESET_DISPLAY_NAMES,
  SAGATREE_CORE_RULESET,
  createSeededRng,
  defaultRulesetRegistry,
  getRuleset,
  hasRuleset,
  listRulesetKeys,
} = kernel;

const {
  DND5E_ABILITIES,
  DND5E_ABILITY_KEYS,
  DND5E_ACTION_SLOTS,
  DND5E_CONDITIONS,
  DND5E_PROFICIENCY_BONUS_TABLE,
  DND5E_SAVING_THROWS,
  DND5E_SKILLS,
  DND5E_SKILL_KEYS,
  assertAllRowsHaveValidDnd5eProvenance,
  computeDnd5eAbilityModifier,
  computeDnd5ePassiveScore,
  computeDnd5eProficiencyBonus,
  computeDnd5eProficiencyContribution,
  computeDnd5eSavingThrowModifier,
  computeDnd5eSkillModifier,
  getAllDnd5eCatalogRows,
  getDnd5eAbility,
  getDnd5eSavingThrow,
  getDnd5eSkill,
  isDnd5eAbilityKey,
  isDnd5eSkillKey,
  resolveDnd5eAbilityCheck,
  resolveDnd5eAttackRoll,
  resolveDnd5eRollMode,
  resolveDnd5eSavingThrow,
  resolveDnd5eSkillCheck,
} = dnd5e;

function makeFixedRollRng(faces, sides) {
  let index = 0;
  return () => {
    const face = faces[index];
    index += 1;
    assert.ok(face !== undefined, `Fixed RNG exhausted after ${index - 1} draws`);
    assert.ok(face >= 1 && face <= sides, `Face ${face} out of range for d${sides}`);
    return (face - 0.5) / sides;
  };
}

// ---------------------------------------------------------------------------
// 1. Registry & identity (Host + Vite single-source bundling)
// ---------------------------------------------------------------------------
assert.equal(hasRuleset('dnd-5.5e'), true);
assert.equal(hasRuleset('sagatree-core'), true);
assert.ok(listRulesetKeys().includes('dnd-5.5e'));
assert.ok(listRulesetKeys().includes('sagatree-core'));

const registered = getRuleset('dnd-5.5e');
assert.equal(registered, DND_5E_SRD_52_RULESET);
assert.equal(hostKernel.DND_5E_SRD_52_RULESET, DND_5E_SRD_52_RULESET);
assert.equal(hostKernel.defaultRulesetRegistry, defaultRulesetRegistry);
assert.equal(registered.key, 'dnd-5.5e');
assert.equal(registered.label, 'D&D 5e (SRD 5.2)');
assert.equal(registered.label, OFFICIAL_RULESET_DISPLAY_NAMES['dnd-5.5e']);
assert.equal(registered.version, '5.2.1');
assert.equal(registered.license, 'CC-BY-4.0');

// Verify SagaTree Core remains registered and untouched
assert.equal(getRuleset('sagatree-core'), SAGATREE_CORE_RULESET);
assert.equal(SAGATREE_CORE_RULESET.key, 'sagatree-core');
assert.equal(SAGATREE_CORE_RULESET.label, 'SagaTree Core');

// Verify Vite bundles dnd5e cleanly with zero node:* built-ins
const viteOutput = await viteBuild({
  root,
  configFile: join(root, 'vite.config.ts'),
  logLevel: 'silent',
  build: {
    write: false,
    minify: false,
    lib: {
      entry: dnd5ePath,
      formats: ['es'],
      fileName: 'dnd5e-srd52-check',
    },
    rollupOptions: {
      output: { manualChunks: undefined },
    },
  },
});
const outputs = Array.isArray(viteOutput) ? viteOutput : [viteOutput];
const chunk = outputs[0]?.output?.find((item) => item.type === 'chunk');
assert.ok(chunk && chunk.type === 'chunk', 'Vite must emit an ES chunk for src/domains/rules/dnd5e/index.ts');
assert.equal(/from ['"]node:|node:crypto|node:fs/.test(chunk.code), false, 'dnd5e bundle must have zero node:* imports');

// ---------------------------------------------------------------------------
// 2. 100% CC-BY-4.0 SRD 5.2.1 provenance across every catalog row
// ---------------------------------------------------------------------------
assertAllRowsHaveValidDnd5eProvenance(DND5E_ABILITIES, 'DND5E_ABILITIES');
assertAllRowsHaveValidDnd5eProvenance(DND5E_PROFICIENCY_BONUS_TABLE, 'DND5E_PROFICIENCY_BONUS_TABLE');
assertAllRowsHaveValidDnd5eProvenance(DND5E_SKILLS, 'DND5E_SKILLS');
assertAllRowsHaveValidDnd5eProvenance(DND5E_SAVING_THROWS, 'DND5E_SAVING_THROWS');
assertAllRowsHaveValidDnd5eProvenance(DND5E_ACTION_SLOTS, 'DND5E_ACTION_SLOTS');
assertAllRowsHaveValidDnd5eProvenance(DND5E_CONDITIONS, 'DND5E_CONDITIONS');

const allRows = getAllDnd5eCatalogRows();
assert.equal(
  allRows.length,
  6 + 20 + 18 + 6 + 4 + 15,
  'Expected exact catalog row count across all 6 tables (69 rows)',
);
assertAllRowsHaveValidDnd5eProvenance(allRows, 'allDnd5eCatalogRows');

// ---------------------------------------------------------------------------
// 3. Official SRD 5.2 ability modifiers (1..30) & proficiency bonus (1..20)
// ---------------------------------------------------------------------------
assert.deepEqual(DND5E_ABILITY_KEYS, [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
]);
assert.equal(isDnd5eAbilityKey('strength'), true);
assert.equal(isDnd5eAbilityKey('endurance'), false);
assert.equal(getDnd5eAbility('dexterity')?.abbreviation, 'DEX');
assert.equal(getDnd5eAbility('wisdom')?.labelDe, 'Weisheit');

const expectedModifiers = [
  [1, -5], [2, -4], [3, -4], [4, -3], [5, -3], [6, -2], [7, -2],
  [8, -1], [9, -1], [10, 0], [11, 0], [12, 1], [13, 1], [14, 2],
  [15, 2], [16, 3], [17, 3], [18, 4], [19, 4], [20, 5], [22, 6],
  [24, 7], [26, 8], [28, 9], [30, 10],
];
for (const [score, expectedMod] of expectedModifiers) {
  assert.equal(
    computeDnd5eAbilityModifier(score),
    expectedMod,
    `Score ${score} must yield modifier ${expectedMod}`,
  );
}
for (const badScore of [Number.NaN, Number.POSITIVE_INFINITY, 10.5, -0.5]) {
  assert.throws(() => computeDnd5eAbilityModifier(badScore), RangeError);
}

const expectedPbByLevel = new Map([
  [1, 2], [2, 2], [3, 2], [4, 2],
  [5, 3], [6, 3], [7, 3], [8, 3],
  [9, 4], [10, 4], [11, 4], [12, 4],
  [13, 5], [14, 5], [15, 5], [16, 5],
  [17, 6], [18, 6], [19, 6], [20, 6],
]);
assert.equal(DND5E_PROFICIENCY_BONUS_TABLE.length, 20);
for (const row of DND5E_PROFICIENCY_BONUS_TABLE) {
  assert.equal(row.bonus, expectedPbByLevel.get(row.level));
  assert.equal(computeDnd5eProficiencyBonus(row.level), expectedPbByLevel.get(row.level));
}
for (const badLevel of [0, 21, -1, 1.5, Number.NaN]) {
  assert.throws(() => computeDnd5eProficiencyBonus(badLevel), RangeError);
}

// ---------------------------------------------------------------------------
// 4. All 18 SRD 5.2 skills, 6 saving throws, proficiency tiers & passive scores
// ---------------------------------------------------------------------------
const expectedSkillAbilities = {
  acrobatics: 'dexterity',
  animal_handling: 'wisdom',
  arcana: 'intelligence',
  athletics: 'strength',
  deception: 'charisma',
  history: 'intelligence',
  insight: 'wisdom',
  intimidation: 'charisma',
  investigation: 'intelligence',
  medicine: 'wisdom',
  nature: 'intelligence',
  perception: 'wisdom',
  performance: 'charisma',
  persuasion: 'charisma',
  religion: 'intelligence',
  sleight_of_hand: 'dexterity',
  stealth: 'dexterity',
  survival: 'wisdom',
};
assert.equal(DND5E_SKILL_KEYS.length, 18);
assert.equal(DND5E_SKILLS.length, 18);
for (const [skillKey, expectedAbility] of Object.entries(expectedSkillAbilities)) {
  assert.equal(isDnd5eSkillKey(skillKey), true);
  assert.equal(registered.character.isSkillKey(skillKey), true);
  assert.equal(getDnd5eSkill(skillKey)?.attribute, expectedAbility);
  assert.equal(registered.character.getSkill(skillKey)?.attribute, expectedAbility);
}
assert.equal(registered.character.isSkillKey('awareness'), false, 'SagaTree-only skill must not exist in dnd-5.5e');

assert.equal(DND5E_SAVING_THROWS.length, 6);
for (const abilityKey of DND5E_ABILITY_KEYS) {
  assert.equal(getDnd5eSavingThrow(abilityKey)?.ability, abilityKey);
}

assert.equal(computeDnd5eProficiencyContribution(5, 'none'), 0);
assert.equal(computeDnd5eProficiencyContribution(5, 'half'), 1); // floor(3/2) = 1
assert.equal(computeDnd5eProficiencyContribution(9, 'half'), 2); // floor(4/2) = 2
assert.equal(computeDnd5eProficiencyContribution(5, 'proficient'), 3);
assert.equal(computeDnd5eProficiencyContribution(5, 'expertise'), 6);

// Level 5 Fighter STR 18 (+4), PB +3, Athletics proficient => +7; Rogue Stealth expertise DEX 18 (+4), PB +3 => +10
assert.equal(computeDnd5eSkillModifier({ abilityScore: 18, level: 5, proficiency: 'proficient' }), 7);
assert.equal(computeDnd5eSkillModifier({ abilityScore: 18, level: 5, proficiency: 'expertise' }), 10);
assert.equal(computeDnd5eSkillModifier({ abilityScore: 10, level: 5, proficiency: 'half' }), 1);
assert.equal(computeDnd5eSavingThrowModifier({ abilityScore: 16, level: 5, proficient: true }), 6);
assert.equal(computeDnd5eSavingThrowModifier({ abilityScore: 8, level: 5, proficient: false }), -1);

// Passive perception: 10 + mod (+5 advantage, -5 disadvantage)
assert.equal(computeDnd5ePassiveScore(4), 14);
assert.equal(computeDnd5ePassiveScore(4, 'advantage'), 19);
assert.equal(computeDnd5ePassiveScore(4, 'disadvantage'), 9);

// ---------------------------------------------------------------------------
// 5. Advantage / Disadvantage cancellation & roll-order independence
// ---------------------------------------------------------------------------
const modeCases = [
  [{}, 'normal'],
  [{ advantageSources: 0, disadvantageSources: 0 }, 'normal'],
  [{ advantageSources: 1 }, 'advantage'],
  [{ advantageSources: 3 }, 'advantage'],
  [{ advantageSources: true }, 'advantage'],
  [{ disadvantageSources: 1 }, 'disadvantage'],
  [{ disadvantageSources: 2 }, 'disadvantage'],
  [{ disadvantageSources: true }, 'disadvantage'],
  [{ advantageSources: 1, disadvantageSources: 1 }, 'normal'],
  [{ advantageSources: 3, disadvantageSources: 1 }, 'normal'],
  [{ advantageSources: 1, disadvantageSources: 4 }, 'normal'],
  [{ mode: 'advantage', disadvantageSources: 1 }, 'normal'],
  [{ mode: 'disadvantage', advantageSources: true }, 'normal'],
];
for (const [input, expected] of modeCases) {
  assert.equal(
    resolveDnd5eRollMode(input),
    expected,
    `resolveDnd5eRollMode(${JSON.stringify(input)}) must be "${expected}"`,
  );
}

for (const order of [[3, 18], [18, 3]]) {
  const adv = resolveDnd5eAbilityCheck({ modifier: 2, target: 15, advantageSources: 2, naturals: order });
  assert.equal(adv.mode, 'advantage');
  assert.equal(adv.natural, 18);
  assert.equal(adv.total, 20);
  assert.equal(adv.succeeded, true);

  const dis = resolveDnd5eAbilityCheck({ modifier: 2, target: 15, disadvantageSources: 2, naturals: order });
  assert.equal(dis.mode, 'disadvantage');
  assert.equal(dis.natural, 3);
  assert.equal(dis.total, 5);
  assert.equal(dis.succeeded, false);
}

const cancelled = resolveDnd5eAttackRoll(
  { modifier: 5, target: 15, advantageSources: 3, disadvantageSources: 1, naturals: [11] },
);
assert.equal(cancelled.mode, 'normal');
assert.equal(cancelled.total, 16);
assert.equal(cancelled.succeeded, true);

// ---------------------------------------------------------------------------
// 6. Strict SRD 5.2 crit rules: ONLY attack rolls crit / auto-miss
// ---------------------------------------------------------------------------
{
  // Attack roll nat 20 auto-hits even when total < AC
  const critHit = resolveDnd5eAttackRoll({ label: 'Longsword', modifier: 2, target: 30, naturals: [20] });
  assert.equal(critHit.total, 22);
  assert.equal(critHit.succeeded, true);
  assert.equal(critHit.grade, 'crit-success');
  assert.equal(critHit.isCriticalHit, true);
  assert.equal(critHit.isCriticalSuccess, true);
  assert.equal(critHit.isAutomaticMiss, false);
  assert.equal(critHit.isCriticalFailure, false);

  // Attack roll nat 1 auto-misses even when total >= AC
  const autoMiss = resolveDnd5eAttackRoll({ label: 'Longsword', modifier: 10, target: 5, naturals: [1] });
  assert.equal(autoMiss.total, 11);
  assert.equal(autoMiss.succeeded, false);
  assert.equal(autoMiss.grade, 'crit-failure');
  assert.equal(autoMiss.isCriticalHit, false);
  assert.equal(autoMiss.isCriticalSuccess, false);
  assert.equal(autoMiss.isAutomaticMiss, true);
  assert.equal(autoMiss.isCriticalFailure, true);

  // Attack roll normal hit (meets AC exactly)
  const exactHit = resolveDnd5eAttackRoll({ modifier: 5, target: 15, naturals: [10] });
  assert.equal(exactHit.succeeded, true);
  assert.equal(exactHit.grade, 'success');
  assert.equal(exactHit.isCriticalHit, false);
  assert.equal(exactHit.isAutomaticMiss, false);

  // Ability check & skill check: nat 20 with total < DC FAILS and NEVER crits
  const skillNat20 = resolveDnd5eSkillCheck({
    skill: 'athletics',
    abilityScore: 10,
    level: 1,
    proficiency: 'proficient',
    target: 25,
    naturals: [20],
  });
  assert.equal(skillNat20.total, 22);
  assert.equal(skillNat20.succeeded, false);
  assert.equal(skillNat20.grade, 'failure');
  assert.equal(skillNat20.isCriticalHit, false);
  assert.equal(skillNat20.isCriticalSuccess, false);

  // Skill check: nat 1 with total >= DC SUCCEEDS and NEVER auto-fails
  const skillNat1 = resolveDnd5eSkillCheck({
    skill: 'stealth',
    abilityScore: 18,
    level: 5,
    proficiency: 'expertise',
    target: 10,
    naturals: [1],
  });
  assert.equal(skillNat1.total, 11);
  assert.equal(skillNat1.succeeded, true);
  assert.equal(skillNat1.grade, 'success');
  assert.equal(skillNat1.isAutomaticMiss, false);
  assert.equal(skillNat1.isCriticalFailure, false);

  // Saving throw: nat 20 with total < DC FAILS and NEVER crits
  const saveNat20 = resolveDnd5eSavingThrow({
    ability: 'constitution',
    abilityScore: 10,
    level: 1,
    proficient: false,
    target: 25,
    naturals: [20],
  });
  assert.equal(saveNat20.total, 20);
  assert.equal(saveNat20.succeeded, false);
  assert.equal(saveNat20.grade, 'failure');
  assert.equal(saveNat20.isCriticalSuccess, false);

  // Saving throw: nat 1 with total >= DC SUCCEEDS and NEVER crits
  const saveNat1 = resolveDnd5eSavingThrow({
    ability: 'dexterity',
    abilityScore: 20,
    level: 17,
    proficient: true,
    miscBonus: 1,
    target: 12,
    naturals: [1],
  });
  assert.equal(saveNat1.total, 13);
  assert.equal(saveNat1.succeeded, true);
  assert.equal(saveNat1.grade, 'success');
  assert.equal(saveNat1.isCriticalFailure, false);

  // RulesetDiceApi.resolveCheck and resolveProbeGrade NEVER emit crits
  const pkgNat20 = registered.dice.resolveCheck(
    { label: 'Persuasion', modifier: 2, target: 25 },
    makeFixedRollRng([20], 20),
  );
  assert.equal(pkgNat20.succeeded, false);
  assert.equal(pkgNat20.grade, 'failure');
  assert.equal(pkgNat20.isCriticalSuccess, false);
  assert.equal(pkgNat20.isCriticalFailure, false);

  const pkgNat1 = registered.dice.resolveCheck(
    { label: 'Persuasion', modifier: 10, target: 10 },
    makeFixedRollRng([1], 20),
  );
  assert.equal(pkgNat1.succeeded, true);
  assert.equal(pkgNat1.grade, 'success');
  assert.equal(pkgNat1.isCriticalSuccess, false);
  assert.equal(pkgNat1.isCriticalFailure, false);

  assert.equal(registered.dice.resolveProbeGrade(19, 20, 20), 'failure');
  assert.equal(registered.dice.resolveProbeGrade(20, 20, 1), 'success');
  assert.equal(registered.dice.isProbeMode('normal'), true);
  assert.equal(registered.dice.isProbeMode('advantage'), true);
  assert.equal(registered.dice.isProbeMode('disadvantage'), true);
  assert.equal(registered.dice.isProbeMode('safety'), false);
  assert.throws(
    () =>
      registered.dice.rollProbe(
        { profile: { attribute: 2, skill: 3, experienceBonus: 0 }, target: 12, mode: 'safety' },
        createSeededRng(7),
      ),
    /safety/,
  );
  assert.throws(
    () =>
      registered.dice.rollProbe(
        { profile: { attribute: 2, skill: 3, experienceBonus: 0 }, target: 12, useDrive: true },
        createSeededRng(7),
      ),
    /Drive/,
  );
}

// ---------------------------------------------------------------------------
// 7. Unchanged session contract interop with 'dnd-5.5e'
// ---------------------------------------------------------------------------
{
  const parsedStealth = sharedRolls.parseSharedRollCommandInput(
    { skill: 'stealth', mode: 'advantage' },
    'dnd-5.5e',
  );
  assert.equal(parsedStealth.skill, 'stealth');
  assert.equal(parsedStealth.mode, 'advantage');

  assert.throws(
    () => sharedRolls.parseSharedRollCommandInput({ skill: 'awareness', mode: 'normal' }, 'dnd-5.5e'),
    /Ungültige Fertigkeit/,
  );
  assert.equal(sharedRolls.isProbeModeAllowedForSession('safety', 'dnd-5.5e'), false);

  assert.deepEqual(combatEncounter.freshActionEconomy('dnd-5.5e'), {
    main: 1,
    move: 1,
    free: 1,
    reaction: 1,
  });
  assert.equal(combatEncounter.resolveInitiativeTotal(10, -2, 'dnd-5.5e'), 8);
  assert.equal(combatEncounter.resolveInitiativeTotal(1, -5, 'dnd-5.5e'), -4);
  assert.equal(registered.combat.conditions.length, 15);
}

// ---------------------------------------------------------------------------
// 8. Concrete SRD 5.2 character derivation & damage application
// ---------------------------------------------------------------------------
{
  const fighter = {
    name: 'Torben',
    level: 5,
    attributes: {
      strength: 18,
      dexterity: 14,
      constitution: 16,
      intelligence: 10,
      wisdom: 12,
      charisma: 8,
    },
    skills: {
      perception: 3,
    },
  };
  assert.equal(registered.character.validate(fighter).valid, true);
  const derived = registered.character.derive(fighter);
  assert.equal(derived.carryCapacity, 270);
  assert.equal(derived.defense, 12); // unarmored: 10 + DEX(+2)
  assert.equal(derived.initiativeBonus, 2);
  assert.equal(derived.extra?.proficiencyBonus, 3);
  assert.equal(derived.extra?.strMod, 4);
  assert.equal(derived.extra?.dexMod, 2);
  assert.equal(derived.extra?.conMod, 3);
  assert.equal(derived.extra?.intMod, 0);
  assert.equal(derived.extra?.wisMod, 1);
  assert.equal(derived.extra?.chaMod, -1);
  assert.equal(derived.extra?.passivePerception, 14); // 10 + WIS(+1) + numeric skill(+3)

  // Passive Perception aligns with resolveSheetProbeProfile for proficiency & expertise
  assert.equal(
    registered.character.derive({
      name: 'Scout',
      level: 5,
      attributes: { wisdom: 14 },
      skillProficiencies: { perception: 'proficient' },
    }).extra?.passivePerception,
    15,
  );
  assert.equal(
    registered.character.derive({
      name: 'Ranger',
      level: 5,
      attributes: { wisdom: 14 },
      skillProficiencies: { perception: 'proficient' },
      skillExpertise: ['perception'],
    }).extra?.passivePerception,
    18,
  );

  const clumsy = {
    name: 'Brog',
    level: 1,
    attributes: { strength: 16, dexterity: 8, constitution: 14 },
  };
  assert.equal(registered.combat.initiativeBonus(clumsy), -1);
  assert.equal(registered.character.derive(clumsy).defense, 9);

  // D&D 5e AC does not subtract flat damage on hit
  const dmg = registered.combat.applyDamage({
    currentHp: 10,
    maxHp: 20,
    amount: 12,
    armor: 18,
  });
  assert.equal(dmg.mitigatedDamage, 0);
  assert.equal(dmg.appliedDamage, 12);
  assert.equal(dmg.remainingHp, 0);
  assert.equal(dmg.unconscious, true);
  assert.deepEqual(dmg.addedConditions, ['unconscious']);

  // Reject invalid attribute scores (0 or 31 or 10.5)
  const badSheet = { name: 'Bad', level: 21, attributes: { strength: 31, dexterity: 10.5 } };
  const validation = registered.character.validate(badSheet);
  assert.equal(validation.valid, false);
  assert.ok(validation.issues.length >= 3);
}

// ---------------------------------------------------------------------------
// 9. Host adapter integration (Codex P1 fixes: sheet-aware roll & DEX init)
// ---------------------------------------------------------------------------
{
  // Unit assertions on resolveSheetProbeProfile
  assert.equal(typeof registered.dice.resolveSheetProbeProfile, 'function');
  const untrained = registered.dice.resolveSheetProbeProfile(
    { level: 1, attributes: { dexterity: 14 }, skills: {} },
    'stealth',
  );
  assert.deepEqual(untrained, { attribute: 2, skill: 0, experienceBonus: 0, specialization: 0 });

  const proficient = registered.dice.resolveSheetProbeProfile(
    { level: 5, attributes: { dexterity: 14 }, skillProficiencies: { stealth: 'proficient' } },
    'stealth',
  );
  assert.deepEqual(proficient, { attribute: 2, skill: 3, experienceBonus: 0, specialization: 0 });

  const expertise = registered.dice.resolveSheetProbeProfile(
    { level: 5, attributes: { dexterity: 14 }, skillExpertise: ['stealth'] },
    'stealth',
  );
  assert.deepEqual(expertise, { attribute: 2, skill: 6, experienceBonus: 0, specialization: 0 });

  // Explicit skillExpertise takes precedence even when skillProficiencies also marks 'proficient'
  const expertiseOverProf = registered.dice.resolveSheetProbeProfile(
    {
      level: 5,
      attributes: { dexterity: 14 },
      skillProficiencies: { stealth: 'proficient' },
      skillExpertise: ['stealth'],
    },
    'stealth',
  );
  assert.deepEqual(expertiseOverProf, {
    attribute: 2,
    skill: 6,
    experienceBonus: 0,
    specialization: 0,
  });

  const clampedNumeric = registered.dice.resolveSheetProbeProfile(
    { level: 1, attributes: { dexterity: 14 }, skills: { stealth: 3 } },
    'stealth',
  );
  assert.deepEqual(clampedNumeric, { attribute: 2, skill: 3, experienceBonus: 0, specialization: 0 });

  // End-to-end SQLite host test with createSessionPorts (dnd-5.5e session)
  const { bootstrapHostPersistence } = await import(
    pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
  );
  const { createSessionPorts } = await import(
    pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href
  );

  const tmpDir = mkdtempSync(join(tmpdir(), 'sagatree-mp-d02-'));
  try {
    const boot = bootstrapHostPersistence({
      dataDir: tmpDir,
      migrationsDir: join(root, 'server/migrations'),
    });
    assert.ok(boot.ok);
    const db = boot.db;
    try {
      const now = '2026-12-29T20:00:00.000Z';
      const gmId = 'gm-dnd-1';
      const p1Id = 'p1-dnd-1';
      const worldId = 'world-dnd-1';
      const projectId = 'proj-dnd-1';
      const sessionId = 'sess-dnd-1';
      db.prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)').run(
        worldId,
        gmId,
        'DND World',
        now,
      );
      db.prepare(
        'INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(projectId, worldId, gmId, 'DND Saga', 'active', now);
      db.prepare(
        `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
         VALUES (?, ?, 'gm', 1, ?), (?, ?, 'player', 1, ?)`,
      ).run(projectId, gmId, now, projectId, p1Id, now);
      db.prepare(
        `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, ruleset_key, created_at)
         VALUES (?, ?, 'SE-DND001', 'CDND0001', 'active', 'dnd-5.5e', ?)`,
      ).run(sessionId, projectId, now);
      db.prepare(
        `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
         VALUES (?, ?, 0, ?, ?)`,
      ).run(
        sessionId,
        projectId,
        JSON.stringify({
          status: 'active',
          roster: [
            { userId: gmId, role: 'gm', characterId: null, isOnline: true },
            { userId: p1Id, role: 'player', characterId: null, isOnline: true },
          ],
          gameplay: { sceneId: 'sc-dnd', combatActive: false, shared: {} },
        }),
        now,
      );
      db.prepare(
        `INSERT INTO session_players (session_id, user_id, is_online, left_at) VALUES (?, ?, 1, NULL), (?, ?, 1, NULL)`,
      ).run(sessionId, gmId, sessionId, p1Id);
      db.prepare(
        `INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 1), (?, ?, 0)`,
      ).run(sessionId, gmId, sessionId, p1Id);

      const insertDndChar = (id, pubId, name, type, level, sheetObj) => {
        db.prepare(
          `INSERT INTO characters (id, public_id, owner_user_id, name, character_type, sheet_status, level, sheet_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'complete', ?, ?, ?, ?)`,
        ).run(id, pubId, type === 'pc' ? p1Id : gmId, name, type, level, JSON.stringify(sheetObj), now, now);
      };

      // Level 5 rogue: DEX 14 (+2), WIS 12 (+1), untrained stealth (+2), no SagaTree EB!
      insertDndChar('pc-rogue', 'CH-DNDROG', 'Vesper', 'pc', 5, {
        ruleset_key: 'dnd-5.5e',
        attributes: { dexterity: 14, wisdom: 12, constitution: 12 },
        skills: {},
        maxHp: 30,
        hp: 30,
      });
      // Level 5 clumsy fighter: DEX 8 (-1), WIS 16 (+3)
      insertDndChar('pc-clumsy', 'CH-DNDCLM', 'Grom', 'pc', 5, {
        ruleset_key: 'dnd-5.5e',
        attributes: { dexterity: 8, wisdom: 16, constitution: 14 },
        skills: {},
        maxHp: 44,
        hp: 44,
      });
      // Level 5 character-backed NPC with explicit initiativeBonus override
      insertDndChar('npc-boss', 'CH-DNDNPC', 'Captain', 'npc', 5, {
        ruleset_key: 'dnd-5.5e',
        attributes: { dexterity: 10, wisdom: 18, constitution: 14 },
        initiativeBonus: 7,
        maxHp: 50,
        hp: 50,
      });

      const ports = createSessionPorts({ db, rng: makeFixedRollRng([12, 10, 10, 10], 20) });
      const gmActor = {
        kind: 'remote-account',
        actorId: gmId,
        sessionId: 'auth-gm-dnd',
        email: 'gm@dnd.test',
        linkedSoloActorIds: [],
      };
      const p1Actor = {
        kind: 'remote-account',
        actorId: p1Id,
        sessionId: 'auth-p1-dnd',
        email: 'p1@dnd.test',
        linkedSoloActorIds: [],
      };

      const rollRes = ports.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: 0,
        idempotencyKey: 'dnd-stealth-1',
        op: { kind: 'roll', payload: { skill: 'stealth', mode: 'normal', characterId: 'pc-rogue' } },
      });
      assert.equal(rollRes.ok, true, `D&D roll failed: ${JSON.stringify(rollRes)}`);
      const lastRoll = rollRes.snapshot.gameplay.shared.lastRoll;
      assert.equal(lastRoll.flatBonus, 2, 'DEX 14 untrained Stealth must have flatBonus=+2 (no raw 14, no SagaTree EB)');
      assert.equal(lastRoll.natural, 12);
      assert.equal(lastRoll.total, 14);

      const combatRes = ports.commands.apply(gmActor, {
        sessionId,
        expectedRevision: rollRes.snapshot.revision,
        idempotencyKey: 'dnd-combat-1',
        op: {
          kind: 'combat',
          payload: {
            action: 'start',
            participants: [
              { kind: 'pc', refId: 'pc-rogue' },
              { kind: 'pc', refId: 'pc-clumsy' },
              { kind: 'npc', refId: 'npc-boss' },
            ],
          },
        },
      });
      assert.equal(combatRes.ok, true, `D&D combat start failed: ${JSON.stringify(combatRes)}`);
      const participants = combatRes.snapshot.gameplay.shared.encounter.participants;
      const byRef = new Map(participants.map((p) => [p.refId, p]));
      assert.equal(byRef.get('pc-rogue').initiativeBonus, 2, 'DEX 14 / WIS 12 must use DEX mod (+2)');
      assert.equal(byRef.get('pc-rogue').initiative, 12);
      assert.equal(byRef.get('pc-clumsy').initiativeBonus, -1, 'DEX 8 / WIS 16 must use DEX mod (-1)');
      assert.equal(byRef.get('pc-clumsy').initiative, 9);
      assert.equal(byRef.get('npc-boss').initiativeBonus, 7, 'Explicit initiativeBonus override must win');
      assert.equal(byRef.get('npc-boss').initiative, 17);
    } finally {
      db.close();
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log('PASS: mp-d02-dnd5e-srd52-kernel-rules.self-test (all #1367 acceptance criteria verified)');
