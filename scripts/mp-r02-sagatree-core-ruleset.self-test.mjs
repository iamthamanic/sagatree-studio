#!/usr/bin/env node
/**
 * mp-r02-sagatree-core-ruleset.self-test — SagaTree Core as first RulesetPackage (#1356).
 * Location: scripts/mp-r02-sagatree-core-ruleset.self-test.mjs
 *
 * Verifies:
 * 1. Static decoupling: shared-rolls.ts and combat-encounter.ts have zero direct
 *    imports/references to rules/sagatree.
 * 2. Host importability (--experimental-strip-types) of kernel, shared-rolls, combat-encounter.
 * 3. 1:1 seed parity between RulesetPackage ('sagatree-core') & session contracts and
 *    canonical src/domains/rules/sagatree/{probe,character-creation,derived-stats}.
 * 4. Combat action slots (main/move/free/reaction), resolveInitiativeTotal,
 *    resolvePcInitiativeBonus come from the RulesetPackage via Registry.
 * 5. Pluggability: passing an alternate rulesetKey dispatches to that registered RulesetPackage.
 * 6. Dockerfile.host copies src/domains/rules/sagatree/probe for host runtime parity.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// 1. Static decoupling audit: no direct rules/sagatree imports in session contracts
{
  const filesToAudit = [
    'src/domains/session/contracts/shared-rolls.ts',
    'src/domains/session/contracts/combat-encounter.ts',
  ];
  for (const relPath of filesToAudit) {
    const src = readFileSync(join(root, relPath), 'utf8');
    assert.equal(
      /rules\/sagatree/.test(src),
      false,
      `${relPath} must not contain any direct rules/sagatree import or reference`,
    );
    assert.equal(
      /SagaTreeSkillKey|isSagaTreeSkillKey/.test(src),
      false,
      `${relPath} must not directly reference SagaTreeSkillKey / isSagaTreeSkillKey`,
    );
    assert.ok(
      src.includes("from '../../rules/kernel/index.ts'"),
      `${relPath} must import from ../../rules/kernel/index.ts`,
    );
  }

  const dockerfile = readFileSync(join(root, 'deployment/Dockerfile.host'), 'utf8');
  assert.ok(
    dockerfile.includes('COPY src/domains/rules/sagatree/probe ./src/domains/rules/sagatree/probe'),
    'deployment/Dockerfile.host must copy src/domains/rules/sagatree/probe',
  );
}

// 2. Host direct imports (--experimental-strip-types)
const kernel = await import('../src/domains/rules/kernel/index.ts');
const canonicalProbe = await import('../src/domains/rules/sagatree/probe/index.ts');
const canonicalCC = await import('../src/domains/rules/sagatree/character-creation/index.ts');
const canonicalDerived = await import('../src/domains/rules/sagatree/derived-stats/core-formulas.ts');
const sharedRolls = await import('../src/domains/session/contracts/shared-rolls.ts');
const combatEncounter = await import('../src/domains/session/contracts/combat-encounter.ts');

const {
  createRulesetRegistry,
  createSeededRng,
  defaultRulesetRegistry,
  getRuleset,
  RulesetNotFoundError,
  SAGATREE_CORE_RULESET,
} = kernel;
const core = getRuleset('sagatree-core');
assert.equal(core, SAGATREE_CORE_RULESET);

// 3. Skills parity (character-creation -> RulesetPackage -> shared-rolls)
{
  assert.equal(core.character.skills.length, canonicalCC.sagaTreeSkillDefinitions.length);
  assert.equal(core.character.skills.length, 18);

  for (const def of canonicalCC.sagaTreeSkillDefinitions) {
    assert.equal(core.character.isSkillKey(def.key), true, `expected skill ${def.key} valid`);
    const spec = core.character.getSkill(def.key);
    assert.ok(spec, `expected getSkill(${def.key}) defined`);
    assert.equal(spec.label, def.label);
    assert.equal(spec.attribute, def.attribute);
    assert.deepEqual(spec.specializations, def.specializations);

    const parsed = sharedRolls.parseSharedRollCommandInput({
      skill: def.key,
      mode: 'normal',
      useDrive: false,
      total: 999,
      grade: 'crit-success',
    });
    assert.equal(parsed.skill, def.key);
    assert.equal(parsed.mode, 'normal');
  }

  assert.equal(core.character.isSkillKey('nonexistent_skill'), false);
  assert.equal(core.character.getSkill('nonexistent_skill'), undefined);
  assert.throws(
    () => sharedRolls.parseSharedRollCommandInput({ skill: 'nonexistent_skill', mode: 'normal' }),
    /Ungültige Fertigkeit/,
  );
  assert.equal(sharedRolls.isProbeModeAllowedForSession('normal'), true);
  assert.equal(sharedRolls.isProbeModeAllowedForSession('advantage'), true);
  assert.equal(sharedRolls.isProbeModeAllowedForSession('disadvantage'), true);
  assert.equal(sharedRolls.isProbeModeAllowedForSession('safety'), false);
  assert.equal(sharedRolls.isProbeModeAllowedForSession('invalid'), false);
}

// 4. 1:1 Seed parity for Probe (W20 + Attribute + Skill + EB + Specialization, Drive, Grades)
{
  const seeds = [1, 7, 42, 1337, 9001, 20261220];
  const modes = ['normal', 'advantage', 'disadvantage'];
  const profiles = [
    { attribute: 3, skill: 2, experienceBonus: 1 },
    { attribute: 4, skill: 3, experienceBonus: 2, specialization: 2 },
    { attribute: 1, skill: 0, experienceBonus: 1 },
  ];
  const targets = [10, 15, 22];

  const rollD20 = (rng) => Math.floor(rng() * 20) + 1;

  for (const seed of seeds) {
    for (const mode of modes) {
      for (const profile of profiles) {
        for (const target of targets) {
          for (const useDrive of [false, true]) {
            // Canonical reference execution with identical seed
            const refRng = createSeededRng(seed);
            const rollCanonicalOnce = () => {
              const naturals =
                mode === 'normal' ? [rollD20(refRng)] : [rollD20(refRng), rollD20(refRng)];
              return canonicalProbe.resolveProbeFromDice({
                profile,
                target,
                mode,
                naturals,
              });
            };
            const firstRef = rollCanonicalOnce();
            let expectedOutcome = firstRef;
            let expectedDriveSpent = 0;
            let expectedDriveRemaining = 2;
            if (useDrive) {
              const rerollRef = rollCanonicalOnce();
              const appliedRef = canonicalProbe.applyDriveReroll({
                first: firstRef,
                reroll: rerollRef,
                driveAvailable: 2,
              });
              expectedOutcome = appliedRef.kept;
              expectedDriveSpent = appliedRef.driveSpent;
              expectedDriveRemaining = appliedRef.driveRemaining;
            }

            // RulesetPackage execution with identical seed
            const pkgRes = core.dice.rollProbe(
              {
                profile,
                target,
                mode,
                useDrive,
                driveAvailable: 2,
              },
              createSeededRng(seed),
            );

            assert.deepEqual(
              pkgRes.outcome,
              expectedOutcome,
              `seed=${seed} mode=${mode} target=${target} drive=${useDrive} outcome mismatch`,
            );
            assert.equal(pkgRes.driveSpent, expectedDriveSpent);
            assert.equal(pkgRes.driveRemaining, expectedDriveRemaining);

            // Round-trip through shared-rolls projection
            const view = sharedRolls.buildSharedRollResultView({
              skill: 'athletics',
              mode,
              target,
              outcome: pkgRes.outcome,
              useDrive,
              driveSpent: pkgRes.driveSpent,
              characterPublicId: 'CH-SEED',
              actorUserId: 'user-1',
            });
            const roundTripped = sharedRolls.readLastSharedRoll({ lastRoll: view });
            assert.deepEqual(roundTripped, view);
          }
        }
      }
    }
  }

  // Safety mode parity (trained vs untrained)
  const safetyRef = canonicalProbe.resolveProbeFromDice({
    profile: { attribute: 3, skill: 2, experienceBonus: 1 },
    target: 15,
    mode: 'safety',
    naturals: [],
    trained: true,
  });
  const safetyPkg = core.dice.rollProbe(
    {
      profile: { attribute: 3, skill: 2, experienceBonus: 1 },
      target: 15,
      mode: 'safety',
      trained: true,
    },
    createSeededRng(123),
  );
  assert.deepEqual(safetyPkg.outcome, safetyRef);
  assert.equal(safetyPkg.driveSpent, 0);

  // Untrained safety fails closed
  assert.throws(
    () =>
      core.dice.rollProbe({
        profile: { attribute: 3, skill: 0, experienceBonus: 1 },
        target: 15,
        mode: 'safety',
      }),
    /trainierte Fertigkeit/,
  );

  // Drive reroll with 0 drive fails closed
  assert.throws(
    () =>
      core.dice.rollProbe(
        {
          profile: { attribute: 3, skill: 2, experienceBonus: 1 },
          target: 15,
          mode: 'normal',
          useDrive: true,
          driveAvailable: 0,
        },
        createSeededRng(42),
      ),
    /Kein Drive/,
  );

  // Direct helper parity
  assert.equal(
    core.dice.probeFlatBonus({ attribute: 3, skill: 2, experienceBonus: 1, specialization: 2 }),
    canonicalProbe.probeFlatBonus({ attribute: 3, skill: 2, experienceBonus: 1, specialization: 2 }),
  );
  assert.equal(
    core.dice.resolveProbeGrade(14, 15, 20),
    canonicalProbe.resolveProbeGrade(14, 15, 20),
  );
  assert.equal(
    core.dice.resolveProbeGrade(16, 15, 1),
    canonicalProbe.resolveProbeGrade(16, 15, 1),
  );
}

// 5. Combat parity: action slots (main/move/free/reaction), initiative total & PC initiative bonus
{
  assert.deepEqual(
    core.combat.actionSlots.map((s) => s.id),
    ['main', 'move', 'free', 'reaction'],
  );
  assert.deepEqual(combatEncounter.getCombatActionSlots(), core.combat.actionSlots);
  assert.deepEqual(combatEncounter.freshActionEconomy(), {
    main: 1,
    move: 1,
    free: 1,
    reaction: 1,
  });

  for (const slot of ['main', 'move', 'free', 'reaction']) {
    assert.equal(combatEncounter.isEncounterActionSlot(slot), true);
  }
  assert.equal(combatEncounter.isEncounterActionSlot('bonus'), false);
  assert.equal(combatEncounter.isEncounterActionSlot('invalid'), false);

  // Initiative total clamping & calculation
  assert.equal(combatEncounter.resolveInitiativeTotal(15, 5), 20);
  assert.equal(combatEncounter.resolveInitiativeTotal(0, -3), 1);
  assert.equal(combatEncounter.resolveInitiativeTotal(25, 99), 60);
  assert.equal(
    combatEncounter.resolveInitiativeTotal(14, 7),
    core.combat.resolveInitiativeTotal(14, 7),
  );

  // PC initiative bonus parity (default canonical EB vs explicit callback)
  for (const level of [1, 4, 5, 9, 13, 17]) {
    for (const perception of [0, 2, 4, 5]) {
      for (const awarenessRank of [0, 1, 2, 3, 5]) {
        const canonicalVal = canonicalDerived.computeSagaTreeInitiativeBonus({
          perception,
          awareness: awarenessRank,
          level,
        });
        const viaContractDefault = combatEncounter.resolvePcInitiativeBonus({
          perception,
          awarenessRank,
          level,
        });
        const viaContractCallback = combatEncounter.resolvePcInitiativeBonus({
          perception,
          awarenessRank,
          level,
          appliedExperienceBonus: canonicalDerived.computeSagaTreeAppliedExperienceBonus,
        });
        assert.equal(
          viaContractDefault,
          canonicalVal,
          `default PC initiative mismatch for L${level} P${perception} A${awarenessRank}`,
        );
        assert.equal(viaContractCallback, canonicalVal);
      }
    }
  }
}

// 6. Pluggability check: isolated registry (never mutates global defaultRulesetRegistry)
{
  const customKey = 'mp-r02-custom-test-ruleset';
  const customPkg = {
    ...SAGATREE_CORE_RULESET,
    key: customKey,
    label: 'MP-R02 Custom Test Ruleset',
    dice: {
      ...SAGATREE_CORE_RULESET.dice,
      isProbeMode: (value) => value === 'normal' || value === 'advantage' || value === 'safety',
    },
    character: {
      ...SAGATREE_CORE_RULESET.character,
      isSkillKey: (value) => value === 'arcana_test',
    },
    combat: {
      ...SAGATREE_CORE_RULESET.combat,
      actionSlots: Object.freeze([
        { id: 'main', label: 'Action', perTurn: 3 },
        { id: 'reaction', label: 'Reaction', perTurn: 1 },
      ]),
      resolveInitiativeTotal: (nat, bonus) => nat + bonus + 100,
    },
  };
  const isolatedRegistry = createRulesetRegistry([SAGATREE_CORE_RULESET]);
  isolatedRegistry.register(customPkg);
  assert.equal(defaultRulesetRegistry.has(customKey), false);

  const parsedCustom = sharedRolls.parseSharedRollCommandInput(
    { skill: 'arcana_test', mode: 'normal' },
    customKey,
    isolatedRegistry,
  );
  assert.equal(parsedCustom.skill, 'arcana_test');
  assert.throws(
    () =>
      sharedRolls.parseSharedRollCommandInput(
        { skill: 'athletics', mode: 'normal' },
        customKey,
        isolatedRegistry,
      ),
    /Ungültige Fertigkeit/,
  );
  // Custom isProbeMode rejects disadvantage while still excluding safety in session mode
  assert.equal(
    sharedRolls.isProbeModeAllowedForSession('advantage', customKey, isolatedRegistry),
    true,
  );
  assert.equal(
    sharedRolls.isProbeModeAllowedForSession('disadvantage', customKey, isolatedRegistry),
    false,
  );
  assert.equal(
    sharedRolls.isProbeModeAllowedForSession('safety', customKey, isolatedRegistry),
    false,
  );
  assert.throws(
    () =>
      sharedRolls.parseSharedRollCommandInput(
        { skill: 'arcana_test', mode: 'disadvantage' },
        customKey,
        isolatedRegistry,
      ),
    /Ungültiger Check-Modus/,
  );
  assert.equal(
    sharedRolls.readLastSharedRoll(
      {
        lastRoll: {
          authoritative: true,
          skill: 'arcana_test',
          mode: 'disadvantage',
          grade: 'success',
          total: 14,
          target: 10,
        },
      },
      customKey,
      isolatedRegistry,
    ),
    null,
  );

  // readLastSharedRoll rejects non-finite total/target
  assert.equal(
    sharedRolls.readLastSharedRoll({
      lastRoll: {
        authoritative: true,
        skill: 'athletics',
        mode: 'normal',
        grade: 'success',
        total: Number.NaN,
        target: 10,
      },
    }),
    null,
  );

  assert.deepEqual(combatEncounter.freshActionEconomy(customKey, isolatedRegistry), {
    main: 3,
    move: 0,
    free: 0,
    reaction: 1,
  });
  assert.equal(combatEncounter.isEncounterActionSlot('main', customKey, isolatedRegistry), true);
  assert.equal(combatEncounter.isEncounterActionSlot('move', customKey, isolatedRegistry), false);
  assert.equal(combatEncounter.resolveInitiativeTotal(10, 2, customKey, isolatedRegistry), 112);

  // parseCombatCommandInput respects custom ruleset action slots via isolated registry
  const parsedSpend = combatEncounter.parseCombatCommandInput(
    { action: 'spendAction', participantId: 'pc:hero', slot: 'main' },
    customKey,
    isolatedRegistry,
  );
  assert.deepEqual(parsedSpend, { action: 'spendAction', participantId: 'pc:hero', slot: 'main' });
  assert.throws(
    () =>
      combatEncounter.parseCombatCommandInput(
        { action: 'spendAction', participantId: 'pc:hero', slot: 'move' },
        customKey,
        isolatedRegistry,
      ),
    /gültigen Slot/,
  );

  // Reload round-trip preserves perTurn: 3 and clamps inflated persisted values for perTurn: 0
  const baseEncounter = {
    schemaVersion: combatEncounter.ENCOUNTER_SCHEMA_VERSION,
    status: 'active',
    round: 1,
    currentTurnIndex: 0,
    authoritative: true,
    participants: [
      {
        id: 'pc:hero',
        kind: 'pc',
        refId: 'hero',
        name: 'Held',
        initiative: 15,
        initiativeBonus: 2,
        hpCurrent: 12,
        hpMax: 12,
        conditions: [],
        actions: { main: 1, move: 2, free: 0, reaction: 1 },
      },
    ],
  };
  const advanced = combatEncounter.advanceEncounterTurn(baseEncounter, customKey, isolatedRegistry);
  assert.deepEqual(advanced.participants[0].actions, {
    main: 3,
    move: 0,
    free: 0,
    reaction: 1,
  });
  const reloaded = combatEncounter.readEncounterState(
    {
      encounter: {
        ...advanced,
        participants: [
          {
            ...advanced.participants[0],
            actions: { main: 3, move: 2, free: 1, reaction: 5 },
          },
        ],
      },
    },
    customKey,
    isolatedRegistry,
  );
  assert.deepEqual(reloaded?.participants[0].actions, {
    main: 3,
    move: 0,
    free: 0,
    reaction: 1,
  });

  // Unknown rulesetKey fails closed with RulesetNotFoundError
  assert.throws(
    () => sharedRolls.parseSharedRollCommandInput({ skill: 'athletics' }, 'does-not-exist', isolatedRegistry),
    RulesetNotFoundError,
  );
  assert.throws(
    () => combatEncounter.freshActionEconomy('does-not-exist', isolatedRegistry),
    RulesetNotFoundError,
  );

  // NaN / Infinity safety guards on initiative & drive reroll
  assert.equal(combatEncounter.resolveInitiativeTotal(Number.NaN, Number.POSITIVE_INFINITY), 1);
  assert.equal(
    combatEncounter.resolvePcInitiativeBonus({
      perception: Number.NaN,
      awarenessRank: Number.POSITIVE_INFINITY,
      level: 1,
    }),
    0,
  );
  assert.throws(
    () =>
      SAGATREE_CORE_RULESET.dice.rollProbe({
        profile: { attributeValue: 2, skillRank: 1, level: 1, difficulty: 12 },
        target: 12,
        mode: 'normal',
        trained: true,
        useDrive: true,
        driveAvailable: Number.NaN,
      }),
    /Kein Drive verfügbar/,
  );
}

console.log('PASS: mp-r02-sagatree-core-ruleset.self-test (all #1356 acceptance criteria verified)');
