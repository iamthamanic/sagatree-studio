#!/usr/bin/env node
/**
 * mp-r01-ruleset-kernel.self-test — Shared RulesetPackage kernel + registry (#1354).
 * Location: scripts/mp-r01-ruleset-kernel.self-test.mjs
 *
 * Verifies all 4 acceptance criteria of #1354 ([MP-R01]):
 * 1. Host (--experimental-strip-types) and Vite bundle load the exact same kernel file
 *    (src/domains/rules/kernel/index.ts) with zero duplicated mirror.
 * 2. Dice formula limits reject unbounded counts (1000d6, 101d6, 0d6) and invalid sides
 *    (d0, d1, d1001, d10000), invalid keep selectors, and malformed syntax.
 * 3. Critical success / failure detection inspects the actual kept decisive d20 die
 *    across normal rolls, adv/dis, and kh/kl regardless of raw roll order ([1, 20] vs [20, 1]).
 * 4. Deterministic unit tests with createSeededRng, plus createCryptoRng, RulesetPackage
 *    contract (dice/character/combat), Registry (sagatree-core, dnd-5.5e), and unchanged
 *    quarantine flags (*_PUBLIC_ACTIVATION_AUTHORIZED === false).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';

const root = resolve(new URL('..', import.meta.url).pathname);
const sharedKernelPath = join(root, 'src/domains/rules/kernel/index.ts');
const hostKernelPath = join(root, 'server/src/modules/rulesets/kernel.ts');
const dmQuarantinePath = join(root, 'server/src/modules/session/internal/dm-tools-quarantine.ts');
const rulesetsQuarantinePath = join(root, 'server/src/modules/rulesets/internal/edge-rulesets-quarantine.ts');

const sharedKernel = await import(pathToFileURL(sharedKernelPath).href);
const hostKernel = await import(pathToFileURL(hostKernelPath).href);
const dmQuarantine = await import(pathToFileURL(dmQuarantinePath).href);
const rulesetsQuarantine = await import(pathToFileURL(rulesetsQuarantinePath).href);

const {
  RULESET_KERNEL_MODULE_ID,
  KNOWN_RULESET_KEYS,
  DEFAULT_DICE_ROLL_LIMITS,
  DiceFormulaError,
  RulesetAlreadyRegisteredError,
  RulesetNotFoundError,
  SAGATREE_CORE_RULESET,
  createCryptoRng,
  createRulesetRegistry,
  createSeededRng,
  defaultRulesetRegistry,
  findRuleset,
  getRuleset,
  hasRuleset,
  listRulesetKeys,
  listRulesets,
  parseDiceFormula,
  rollDiceFormula,
} = sharedKernel;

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
// 1. Identity & single-source verification: Host + Vite load the SAME file
// ---------------------------------------------------------------------------
assert.equal(RULESET_KERNEL_MODULE_ID, 'src/domains/rules/kernel/index.ts');
assert.equal(hostKernel.RULESET_KERNEL_MODULE_ID, sharedKernel.RULESET_KERNEL_MODULE_ID);
assert.equal(hostKernel.defaultRulesetRegistry, sharedKernel.defaultRulesetRegistry);
assert.equal(hostKernel.SAGATREE_CORE_RULESET, sharedKernel.SAGATREE_CORE_RULESET);
assert.equal(hostKernel.parseDiceFormula, sharedKernel.parseDiceFormula);
assert.equal(hostKernel.rollDiceFormula, sharedKernel.rollDiceFormula);
assert.equal(hostKernel.createSeededRng, sharedKernel.createSeededRng);
assert.equal(hostKernel.createCryptoRng, sharedKernel.createCryptoRng);

// Verify host bridge is a pure re-export (no duplicated mirror logic)
const hostBridgeSource = readFileSync(hostKernelPath, 'utf8');
assert.match(
  hostBridgeSource,
  /export\s+\*\s+from\s+['"]\.\.\/\.\.\/\.\.\/\.\.\/src\/domains\/rules\/kernel\/index\.ts['"]/,
  'Host bridge must directly re-export src/domains/rules/kernel/index.ts',
);

// Verify Vite resolves and bundles the exact same shared kernel file with zero Node built-ins
const viteOutput = await viteBuild({
  root,
  configFile: join(root, 'vite.config.ts'),
  logLevel: 'silent',
  build: {
    write: false,
    minify: false,
    lib: {
      entry: sharedKernelPath,
      formats: ['es'],
      fileName: 'ruleset-kernel-check',
    },
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
});

const outputs = Array.isArray(viteOutput) ? viteOutput : [viteOutput];
const chunk = outputs[0]?.output?.find((item) => item.type === 'chunk');
assert.ok(chunk && chunk.type === 'chunk', 'Vite build must emit an ES chunk for the shared kernel');
assert.ok(
  Object.keys(chunk.modules).some((modId) => resolve(modId) === sharedKernelPath),
  'Vite chunk must include the exact src/domains/rules/kernel/index.ts module',
);
assert.ok(
  chunk.code.includes('src/domains/rules/kernel/index.ts'),
  'Vite bundle must contain RULESET_KERNEL_MODULE_ID from the shared kernel',
);
assert.ok(
  !chunk.code.includes('node:crypto'),
  'Shared kernel must not import node:crypto so Vite browser builds stay pure',
);

// ---------------------------------------------------------------------------
// 2. Dice formula parsing & strict limits (1000d6, invalid sides, etc.)
// ---------------------------------------------------------------------------
assert.equal(DEFAULT_DICE_ROLL_LIMITS.maxDiceCount, 100);
assert.equal(DEFAULT_DICE_ROLL_LIMITS.minSides, 2);
assert.equal(DEFAULT_DICE_ROLL_LIMITS.maxSides, 1000);

const rejectedFormulas = [
  ['1000d6', 'invalid_dice_count'],
  ['101d6', 'invalid_dice_count'],
  ['0d6', 'invalid_dice_count'],
  ['1d0', 'invalid_dice_sides'],
  ['d0', 'invalid_dice_sides'],
  ['1d1', 'invalid_dice_sides'],
  ['d1', 'invalid_dice_sides'],
  ['1d1001', 'invalid_dice_sides'],
  ['1d10000', 'invalid_dice_sides'],
  ['-1d6', 'invalid_syntax'],
  ['1d-6', 'invalid_syntax'],
  ['2d20kh3', 'invalid_keep_selector'],
  ['2d20kh0', 'invalid_keep_selector'],
  ['2d20kl0', 'invalid_keep_selector'],
  ['2d20kh1kl1', 'invalid_keep_selector'],
  ['2d20+99999', 'invalid_modifier'],
  ['', 'empty_formula'],
  ['   ', 'empty_formula'],
  ['not-a-roll', 'invalid_syntax'],
  ['d', 'invalid_syntax'],
];

for (const [formula, expectedCode] of rejectedFormulas) {
  assert.throws(
    () => parseDiceFormula(formula),
    (err) => err instanceof DiceFormulaError && err.code === expectedCode,
    `Formula "${formula}" should be rejected with code "${expectedCode}"`,
  );
  assert.throws(
    () => rollDiceFormula(formula, createSeededRng(1)),
    (err) => err instanceof DiceFormulaError && err.code === expectedCode,
    `rollDiceFormula("${formula}") should reject with code "${expectedCode}"`,
  );
}


// Raw formula length limit checked BEFORE whitespace stripping
assert.throws(
  () => parseDiceFormula(' '.repeat(200) + '1d20'),
  (err) => err instanceof DiceFormulaError && err.code === 'formula_too_long',
  'Oversized whitespace-padded formula must be rejected with formula_too_long',
);
assert.throws(
  () => rollDiceFormula('1d20' + ' '.repeat(125), createSeededRng(1)),
  (err) => err instanceof DiceFormulaError && err.code === 'formula_too_long',
  'Formula exceeding MAX_DICE_FORMULA_LENGTH must be rejected with formula_too_long',
);

// Boundary valid formulas
assert.equal(parseDiceFormula('1d2').normalizedFormula, '1d2');
assert.equal(parseDiceFormula('100d6').normalizedFormula, '100d6');
assert.equal(parseDiceFormula('1d1000').normalizedFormula, '1d1000');
assert.equal(parseDiceFormula('d20').normalizedFormula, '1d20');
assert.equal(parseDiceFormula('2d20kh1+5').normalizedFormula, '2d20kh1+5');
assert.equal(parseDiceFormula('2d20+5kh1').normalizedFormula, '2d20kh1+5');
assert.equal(parseDiceFormula(' 4d6kl3 - 2 ').normalizedFormula, '4d6kl3-2');

// Guard against invalid RNG outputs
assert.throws(
  () => rollDiceFormula('1d20', () => 1),
  (err) => err instanceof DiceFormulaError && err.code === 'invalid_rng_output',
);
assert.throws(
  () => rollDiceFormula('1d20', () => -0.01),
  (err) => err instanceof DiceFormulaError && err.code === 'invalid_rng_output',
);

// ---------------------------------------------------------------------------
// 3. Crit detection bugfix: normal, adv/dis, kh/kl independent of roll order
// ---------------------------------------------------------------------------
// Normal d20
{
  const critHit = rollDiceFormula('1d20', makeFixedRollRng([20], 20));
  assert.equal(critHit.natural, 20);
  assert.equal(critHit.isCriticalSuccess, true);
  assert.equal(critHit.isCriticalFailure, false);

  const critFail = rollDiceFormula('d20', makeFixedRollRng([1], 20));
  assert.equal(critFail.natural, 1);
  assert.equal(critFail.isCriticalSuccess, false);
  assert.equal(critFail.isCriticalFailure, true);

  const normal = rollDiceFormula('1d20+3', makeFixedRollRng([12], 20));
  assert.equal(normal.natural, 12);
  assert.equal(normal.total, 15);
  assert.equal(normal.isCriticalSuccess, false);
  assert.equal(normal.isCriticalFailure, false);
}

// Advantage: mode='adv' and 2d20kh1 for BOTH [1, 20] and [20, 1]
for (const order of [[1, 20], [20, 1]]) {
  const advMode = rollDiceFormula('1d20', { mode: 'adv', rng: makeFixedRollRng(order, 20) });
  assert.deepEqual(advMode.rawRolls, order);
  assert.deepEqual(advMode.keptRolls, [20]);
  assert.deepEqual(advMode.droppedRolls, [1]);
  assert.equal(advMode.natural, 20);
  assert.equal(advMode.isCriticalSuccess, true, `adv [mode] order ${order} must be crit success`);
  assert.equal(advMode.isCriticalFailure, false, `adv [mode] order ${order} must not be crit fail`);

  const kh1 = rollDiceFormula('2d20kh1+4', makeFixedRollRng(order, 20));
  assert.deepEqual(kh1.rawRolls, order);
  assert.deepEqual(kh1.keptRolls, [20]);
  assert.deepEqual(kh1.droppedRolls, [1]);
  assert.equal(kh1.natural, 20);
  assert.equal(kh1.total, 24);
  assert.equal(kh1.isCriticalSuccess, true, `2d20kh1 order ${order} must be crit success`);
  assert.equal(kh1.isCriticalFailure, false, `2d20kh1 order ${order} must not be crit fail`);
}

// Disadvantage: mode='dis' and 2d20kl1 for BOTH [1, 20] and [20, 1]
for (const order of [[1, 20], [20, 1]]) {
  const disMode = rollDiceFormula('1d20', { mode: 'dis', rng: makeFixedRollRng(order, 20) });
  assert.deepEqual(disMode.rawRolls, order);
  assert.deepEqual(disMode.keptRolls, [1]);
  assert.deepEqual(disMode.droppedRolls, [20]);
  assert.equal(disMode.natural, 1);
  assert.equal(disMode.isCriticalFailure, true, `dis [mode] order ${order} must be crit fail`);
  assert.equal(disMode.isCriticalSuccess, false, `dis [mode] order ${order} must not be crit success`);

  const kl1 = rollDiceFormula('2d20kl1+4', makeFixedRollRng(order, 20));
  assert.deepEqual(kl1.rawRolls, order);
  assert.deepEqual(kl1.keptRolls, [1]);
  assert.deepEqual(kl1.droppedRolls, [20]);
  assert.equal(kl1.natural, 1);
  assert.equal(kl1.total, 5);
  assert.equal(kl1.isCriticalFailure, true, `2d20kl1 order ${order} must be crit fail`);
  assert.equal(kl1.isCriticalSuccess, false, `2d20kl1 order ${order} must not be crit success`);
}

// General kh/kl & non-single-d20 rolls
{
  const kh3of3 = rollDiceFormula('3d20kh1', makeFixedRollRng([1, 7, 20], 20));
  assert.deepEqual(kh3of3.keptRolls, [20]);
  assert.equal(kh3of3.isCriticalSuccess, true);
  assert.equal(kh3of3.isCriticalFailure, false);

  const kl3of3 = rollDiceFormula('3d20kl1', makeFixedRollRng([20, 7, 1], 20));
  assert.deepEqual(kl3of3.keptRolls, [1]);
  assert.equal(kl3of3.isCriticalFailure, true);
  assert.equal(kl3of3.isCriticalSuccess, false);

  const multiD20 = rollDiceFormula('2d20', makeFixedRollRng([20, 1], 20));
  assert.equal(multiD20.natural, null);
  assert.equal(multiD20.isCriticalSuccess, false);
  assert.equal(multiD20.isCriticalFailure, false);
  assert.equal(multiD20.total, 21);

  const statRoll = rollDiceFormula('4d6kh3', makeFixedRollRng([1, 6, 4, 5], 6));
  assert.deepEqual(statRoll.keptRolls, [6, 5, 4]);
  assert.deepEqual(statRoll.droppedRolls, [1]);
  assert.equal(statRoll.total, 15);
  assert.equal(statRoll.natural, null);
  assert.equal(statRoll.isCriticalSuccess, false);
  assert.equal(statRoll.isCriticalFailure, false);
}

// ---------------------------------------------------------------------------
// 4. Deterministic Seeded RNG + Crypto RNG + RulesetPackage + Registry
// ---------------------------------------------------------------------------
{
  const rngA = createSeededRng(424242);
  const rngB = createSeededRng(424242);
  const rngC = createSeededRng(999999);

  const seqA = Array.from({ length: 12 }, () => rngA());
  const seqB = Array.from({ length: 12 }, () => rngB());
  const seqC = Array.from({ length: 12 }, () => rngC());

  assert.deepEqual(seqA, seqB, 'Identical seeds must yield identical sequences');
  assert.notDeepEqual(seqA, seqC, 'Different seeds must diverge');
  for (const v of seqA) {
    assert.ok(v >= 0 && v < 1, 'Seeded RNG values must stay in [0, 1)');
  }

  const rollA = SAGATREE_CORE_RULESET.dice.rollFormula('3d6+2', createSeededRng(1354));
  const rollB = SAGATREE_CORE_RULESET.dice.rollFormula('3d6+2', createSeededRng(1354));
  assert.deepEqual(rollA, rollB);

  const checkA = SAGATREE_CORE_RULESET.dice.resolveCheck(
    { label: 'Wahrnehmung', modifier: 4, target: 15, mode: 'advantage' },
    createSeededRng(1354),
  );
  const checkB = SAGATREE_CORE_RULESET.dice.resolveCheck(
    { label: 'Wahrnehmung', modifier: 4, target: 15, mode: 'advantage' },
    createSeededRng(1354),
  );
  assert.deepEqual(checkA, checkB);
  assert.equal(checkA.target, 15);
  assert.equal(checkA.margin, checkA.total - 15);

  // Crypto RNG smoke check on Host
  const cryptoRng = createCryptoRng();
  for (let i = 0; i < 32; i += 1) {
    const sample = cryptoRng();
    assert.ok(Number.isFinite(sample) && sample >= 0 && sample < 1, 'Crypto RNG sample must be in [0, 1)');
  }
  const cryptoRoll = SAGATREE_CORE_RULESET.dice.rollFormula('2d20kh1+3', cryptoRng);
  assert.ok(cryptoRoll.total >= 4 && cryptoRoll.total <= 23);
}

// Character & Combat contract checks on sagatree-core (canonical derived stats + required attributes)
{
  const core = getRuleset('sagatree-core');
  assert.equal(core.key, 'sagatree-core');
  assert.ok(core.character.sections.length >= 4);

  // Required attributes validation (contract matches SAGATREE_CORE_SECTIONS required: true)
  for (const badSheet of [
    { name: 'MissingAttrs' },
    { name: 'EmptyAttrs', attributes: {} },
    { name: 'NullAttrs', attributes: null },
    { name: 'ArrayAttrs', attributes: [] },
  ]) {
    const res = core.character.validate(badSheet);
    assert.equal(res.valid, false, `Sheet ${badSheet.name} must fail validation`);
    assert.ok(
      res.issues.some((i) => i.path === 'attributes' && i.code === 'missing_attributes' && i.severity === 'error'),
      `Sheet ${badSheet.name} must report missing_attributes error`,
    );
  }

  // Canonical SagaTree character (Level 5 => EB = 2)
  const validSheet = {
    name: 'Lyra',
    level: 5,
    attributes: {
      strength: 2,
      dexterity: 3,
      endurance: 2,
      mind: 1,
      perception: 2,
      charisma: 0,
    },
    skills: {
      melee: 2,
      acrobatics: 1,
      awareness: 1,
      athletics: 2,
    },
    hp: 20,
    maxHp: 20,
    armor: 2,
  };
  assert.equal(core.character.validate(validSheet).valid, true);
  const invalidRes = core.character.validate({ name: '   ', level: 0, hp: -5, maxHp: 0 });
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.issues.length >= 5);

  // Canonical formulas (compute-derived-stats.ts + items/carry-capacity.ts):
  // carryCapacity = 5 + 2 * strength = 5 + 4 = 9
  // health (maxHp) = 12 + 2 * endurance + 2 * EB = 12 + 4 + 4 = 20
  // defense = 10 + dexterity + EB + max(melee, acrobatics) = 10 + 3 + 2 + 2 = 17
  // initiativeBonus = perception + awareness + appliedEB(awareness=1, level=5 => min(2, 2)=2) = 2 + 1 + 2 = 5
  const derived = core.character.derive(validSheet);
  assert.equal(derived.carryCapacity, 9);
  assert.equal(derived.maxHp, 20);
  assert.equal(derived.defense, 17);
  assert.equal(derived.initiativeBonus, 5);
  assert.equal(derived.extra?.experienceBonus, 2);
  assert.equal(derived.extra?.bodyResistance, 14);
  assert.equal(derived.extra?.reflexResistance, 15);
  assert.equal(derived.extra?.mindResistance, 13);
  assert.equal(derived.extra?.maneuverResistance, 16);
  assert.equal(derived.extra?.recovery, 4);
  assert.equal(derived.extra?.movement, 9);
  assert.equal(core.combat.initiativeBonus(validSheet), 5);

  // Untrained awareness (rank 0) does NOT add experienceBonus to initiative
  const untrainedInitSheet = { ...validSheet, skills: { ...validSheet.skills, awareness: 0 } };
  assert.equal(core.combat.initiativeBonus(untrainedInitSheet), 2);
  assert.equal(core.character.derive(untrainedInitSheet).initiativeBonus, 2);

  // Explicit sheet.maxHp override is respected; omitting maxHp derives canonical health (20)
  const { maxHp: _omittedMaxHp, ...sheetWithoutMaxHp } = validSheet;
  assert.equal(core.character.derive(sheetWithoutMaxHp).maxHp, 20);
  assert.equal(core.character.derive({ ...validSheet, maxHp: 35 }).maxHp, 35);

  // Overloaded reduces movement from 9m to 6m
  assert.equal(core.character.derive({ ...validSheet, overloaded: true }).extra?.movement, 6);

  assert.ok(core.combat.actionSlots.length >= 3);
  assert.ok(core.combat.conditions.some((c) => c.id === 'unconscious'));

  const dmg = core.combat.applyDamage({
    currentHp: 6,
    maxHp: 20,
    amount: 10,
    armor: 2,
    existingConditions: ['prone'],
  });
  assert.equal(dmg.mitigatedDamage, 2);
  assert.equal(dmg.appliedDamage, 8);
  assert.equal(dmg.remainingHp, 0);
  assert.equal(dmg.unconscious, true);
  assert.deepEqual(dmg.addedConditions, ['unconscious']);
  assert.deepEqual(dmg.conditions, ['prone', 'unconscious']);
}

// Registry checks (sagatree-core & dnd-5.5e built-in)
{
  assert.deepEqual(KNOWN_RULESET_KEYS, ['sagatree-core', 'dnd-5.5e']);
  assert.equal(hasRuleset('sagatree-core'), true);
  assert.equal(findRuleset('sagatree-core'), SAGATREE_CORE_RULESET);
  assert.ok(listRulesets().includes(SAGATREE_CORE_RULESET));
  assert.ok(listRulesetKeys().includes('sagatree-core'));

  // dnd-5.5e is registered in defaultRulesetRegistry as 'D&D 5e (SRD 5.2)' (#1367)
  assert.equal(hasRuleset('dnd-5.5e'), true);
  assert.equal(findRuleset('dnd-5.5e')?.label, 'D&D 5e (SRD 5.2)');
  assert.equal(getRuleset('dnd-5.5e').label, 'D&D 5e (SRD 5.2)');
  assert.ok(listRulesetKeys().includes('dnd-5.5e'));
  assert.throws(
    () => getRuleset('unknown-system'),
    (err) => err instanceof RulesetNotFoundError && err.key === 'unknown-system',
  );

  // Isolated registry supports plugging in custom rulesets without mutating defaultRulesetRegistry
  const isolated = createRulesetRegistry([SAGATREE_CORE_RULESET]);
  const customStub = {
    ...SAGATREE_CORE_RULESET,
    key: 'custom-isolated-ruleset',
    label: 'Custom Isolated (Test Stub)',
    version: '0.0.1-test',
  };
  isolated.register(customStub);
  assert.equal(isolated.has('custom-isolated-ruleset'), true);
  assert.equal(isolated.get('custom-isolated-ruleset'), customStub);
  assert.equal(defaultRulesetRegistry.has('custom-isolated-ruleset'), false);

  assert.throws(
    () => isolated.register(customStub),
    (err) => err instanceof RulesetAlreadyRegisteredError && err.key === 'custom-isolated-ruleset',
  );
  isolated.register({ ...customStub, version: '0.0.2-test' }, { overwrite: true });
  assert.equal(isolated.get('custom-isolated-ruleset').version, '0.0.2-test');
}


// Kody review hardening checks:
// 1) adv/dis rejected on multi-die, non-d20, or explicit kh/kl formulas
for (const invalidModeFormula of ['2d20', '2d20kh1', '1d6']) {
  assert.throws(
    () => rollDiceFormula(invalidModeFormula, { mode: 'adv', rng: createSeededRng(1) }),
    (err) => err instanceof DiceFormulaError && err.code === 'invalid_mode',
    `adv mode on "${invalidModeFormula}" must throw invalid_mode`,
  );
}
// 2) CheckResult crit flags match computed grade on target checks
{
  // Natural 20 on an impossible DC 50 shifts crit-failure -> failure, so isCriticalSuccess must be false
  const hardCheck = SAGATREE_CORE_RULESET.dice.resolveCheck(
    { label: 'Impossible', modifier: 0, target: 50 },
    makeFixedRollRng([20], 20),
  );
  assert.equal(hardCheck.grade, 'failure');
  assert.equal(hardCheck.isCriticalSuccess, false);
  assert.equal(hardCheck.isCriticalFailure, false);
}
// 3) Negative armor rejected by validate; applyDamage ensures unconscious when HP is already 0
{
  const negArmor = SAGATREE_CORE_RULESET.character.validate({
    name: 'Armored',
    attributes: { strength: 1 },
    armor: -5,
  });
  assert.equal(negArmor.valid, false);
  assert.ok(negArmor.issues.some((i) => i.path === 'armor' && i.code === 'invalid_armor'));

  const alreadyZero = SAGATREE_CORE_RULESET.combat.applyDamage({
    currentHp: 0,
    maxHp: 20,
    amount: 3,
    existingConditions: [],
  });
  assert.equal(alreadyZero.unconscious, true);
  assert.deepEqual(alreadyZero.conditions, ['unconscious']);
}

// Quarantine safety invariants remain strictly false
assert.equal(
  dmQuarantine.DM_TOOLS_PUBLIC_ACTIVATION_AUTHORIZED,
  false,
  'DM_TOOLS_PUBLIC_ACTIVATION_AUTHORIZED must remain strictly false',
);
assert.equal(
  rulesetsQuarantine.RULESETS_PUBLIC_ACTIVATION_AUTHORIZED,
  false,
  'RULESETS_PUBLIC_ACTIVATION_AUTHORIZED must remain strictly false',
);

console.log('PASS: mp-r01-ruleset-kernel.self-test (all 4 #1354 acceptance criteria verified)');
