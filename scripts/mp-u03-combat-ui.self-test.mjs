#!/usr/bin/env node
/**
 * mp-u03-combat-ui.self-test — #1362 Combat UI, InitiativeBar, CombatActionBar,
 * GmActionPalette start picker & PlaytableGmCarousel verification.
 * Location: scripts/mp-u03-combat-ui.self-test.mjs
 *
 * Run: node --experimental-strip-types --test scripts/mp-u03-combat-ui.self-test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  FORGED_ENCOUNTER_KEYS,
  parseCombatCommandInput,
  readEncounterState,
  resolveConditionLabel,
} from '../src/domains/session/contracts/combat-encounter.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

async function loadGenericGmActions() {
  const esbuild = require('esbuild');
  const cacheDir = join(ROOT, 'node_modules/.cache/mp-u03-combat-ui-self-test');
  mkdirSync(cacheDir, { recursive: true });
  const outfile = join(cacheDir, 'generic-gm-actions.mjs');
  await esbuild.build({
    entryPoints: [join(ROOT, 'src/domains/session/contracts/generic-gm-actions.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const MP_U03_FILES = [
  'src/app/session/playtable/InitiativeBar.tsx',
  'src/app/session/playtable/CombatActionBar.tsx',
  'src/app/session/playtable/PlaytableGmCarousel.tsx',
  'src/app/session/CombatEncounterGmPanel.tsx',
  'src/app/session/GmActionPalette.tsx',
  'src/app/session/playtable/index.ts',
  'src/app/session/hooks/usePlayerPanel.ts',
  'src/app/session/hooks/useCombatEncounter.ts',
  'src/app/session/PlayerLiveScreen.tsx',
  'src/app/session/GamemasterLiveScreen.tsx',
  'src/app/session/ViewerLiveScreen.tsx',
  'src/domains/session/contracts/combat-encounter.ts',
  'src/domains/session/contracts/generic-gm-actions.ts',
];

const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('mp-u03-combat-ui (#1362)', () => {
  it('contains zero client-side RNG, zero hex hardcodes, zero lucide-react, and zero as any / @ts-ignore', () => {
    for (const file of MP_U03_FILES) {
      const src = read(file);
      const code = stripComments(src);
      assert.ok(!code.includes('Math.random'), `Client RNG forbidden in ${file}`);
      assert.ok(!code.includes('crypto.getRandomValues'), `Client RNG forbidden in ${file}`);
      assert.ok(!src.includes('lucide-react'), `lucide-react forbidden in ${file}`);
      assert.ok(!code.includes('as any'), `as any forbidden in ${file}`);
      assert.ok(!src.includes('@ts-ignore'), `@ts-ignore forbidden in ${file}`);
      const hexMatches = code.match(HEX_COLOR_RE);
      assert.equal(hexMatches, null, `Hex hardcode forbidden in ${file}: ${JSON.stringify(hexMatches)}`);
    }
  });

  it('enforces touch targets, hpRedacted stage-only display, and neutral hidden turn in InitiativeBar', () => {
    const src = read('src/app/session/playtable/InitiativeBar.tsx');
    for (const needle of [
      'data-initiative-bar="v1"',
      'data-initiative-role={role}',
      'data-initiative-hidden-turn="true"',
      'Verdeckter Zug',
      'data-initiative-next-turn="true"',
      'Nächster Zug',
      'data-initiative-hp-stage=',
      'data-initiative-hidden-gm=',
      'min-h-11',
      'hpRedacted',
      "role !== 'gm' && encounter.currentTurnIndex === -1",
    ]) {
      assert.ok(src.includes(needle), `InitiativeBar missing ${needle}`);
    }
    const code = stripComments(src);
    assert.ok(
      code.includes("role !== 'gm' && participant.kind === 'npc'"),
      'InitiativeBar must fail-closed to stage-only HP for non-GM NPCs even when hpRedacted is omitted',
    );
    assert.ok(
      code.includes('.hidden !== true'),
      'InitiativeBar must defense-in-depth filter hidden participants for non-GM roles',
    );
    assert.ok(
      code.includes('aria-live="polite"') && code.includes('focus-visible:ring-ring/50'),
      'InitiativeBar must expose aria-live announcer and Cyan focus-visible ring',
    );
  });

  it('enforces off-turn reaction vs main lock and unconscious lock in CombatActionBar', () => {
    const src = read('src/app/session/playtable/CombatActionBar.tsx');
    for (const needle of [
      'data-combat-action-bar="v1"',
      'data-combat-action-slot={slot.id}',
      'data-combat-roll-action="full"',
      'data-combat-roll-action="attack"',
      'data-combat-roll-action="damage"',
      'data-combat-roll-action="crit-damage"',
      'combat.actionSlots',
      'isParticipantUnconscious',
      'bewusstlos',
      'unconscious',
      'reaction',
      'min-h-11',
    ]) {
      assert.ok(src.includes(needle), `CombatActionBar missing ${needle}`);
    }
  });

  it('preserves GmActionPalette guardrails (no JSON.stringify or textarea/Textarea) and adds start picker', () => {
    const src = read('src/app/session/GmActionPalette.tsx');
    const code = stripComments(src);
    for (const needle of [
      'data-gm-action-palette="v1"',
      'composeUnexpectedBeat',
      'resolveGmActionCommand',
      'data-gm-action-start-picker="v1"',
      'data-gm-action-pick-pc={charId}',
      'data-gm-action-pick-npc={inst.id}',
      'data-gm-action-hide-npc={inst.id}',
    ]) {
      assert.ok(src.includes(needle), `GmActionPalette missing ${needle}`);
    }
    assert.ok(!code.includes('JSON.stringify'), 'GmActionPalette must not use JSON.stringify');
    assert.ok(!code.includes('<textarea'), 'GmActionPalette must not use raw <textarea>');
    assert.ok(!code.includes('Textarea'), 'GmActionPalette must not use Textarea');
    assert.ok(!code.includes('type="checkbox"'), 'GmActionPalette must use shared Checkbox primitive');
  });

  it('wires InitiativeBar, CombatActionBar, PlaytableGmCarousel and CombatEncounterGmPanel across screens', () => {
    const playerSrc = read('src/app/session/PlayerLiveScreen.tsx');
    assert.ok(playerSrc.includes('InitiativeBar'), 'PlayerLiveScreen missing InitiativeBar');
    assert.ok(playerSrc.includes('CombatActionBar'), 'PlayerLiveScreen missing CombatActionBar');
    assert.ok(playerSrc.includes('panel.spendAction'), 'PlayerLiveScreen missing panel.spendAction');

    const gmSrc = read('src/app/session/GamemasterLiveScreen.tsx');
    for (const needle of [
      'InitiativeBar',
      'gmNpcInstances',
      'currentTurnParticipantId',
      'onQuickDamage',
      'rulesetKey={activeRulesetKey}',
      'listNpcCreatureInstances',
    ]) {
      assert.ok(gmSrc.includes(needle), `GamemasterLiveScreen missing ${needle}`);
    }

    const viewerSrc = read('src/app/session/ViewerLiveScreen.tsx');
    assert.ok(viewerSrc.includes('readEncounterState'), 'ViewerLiveScreen missing readEncounterState');
    assert.ok(viewerSrc.includes('role="spectator"'), 'ViewerLiveScreen missing spectator InitiativeBar');

    const combatPanelSrc = read('src/app/session/CombatEncounterGmPanel.tsx');
    for (const needle of [
      'data-combat-encounter-gm="v1"',
      'data-combat-start',
      'data-combat-next-turn',
      'data-combat-damage',
      'data-death-lifecycle-slot',
      'hiddenNpcs',
      'conditionPresets',
      'actionSlots',
    ]) {
      assert.ok(combatPanelSrc.includes(needle), `CombatEncounterGmPanel missing ${needle}`);
    }
  });

  it('preserves hidden:true in parseCombatCommandInput & resolveGmActionCommand while stripping forged keys', async () => {
    const { resolveGmActionCommand } = await loadGenericGmActions();
    const parsed = parseCombatCommandInput({
      action: 'start',
      round: 99,
      authoritative: false,
      participants: [
        { kind: 'pc', refId: 'pc-1' },
        { kind: 'npc', refId: 'npc-vis', name: 'Goblin-Späher' },
        { kind: 'npc', refId: 'npc-hid', name: 'Schatten-Assassine', hidden: true },
      ],
    });
    assert.equal(parsed.action, 'start');
    assert.equal(parsed.participants.length, 3);
    assert.equal(parsed.participants[1].hidden, undefined);
    assert.equal(parsed.participants[2].hidden, true);
    assert.equal('round' in parsed, false);

    const resolved = resolveGmActionCommand({
      actionId: 'start-encounter',
      participants: [
        { kind: 'pc', refId: 'pc-1' },
        { kind: 'npc', refId: 'npc-hid', name: 'Schatten', hidden: true },
      ],
    });
    assert.equal(resolved.kind, 'combat');
    assert.equal(resolved.payload.action, 'start');
    const sent = resolved.payload.participants;
    assert.ok(Array.isArray(sent));
    assert.equal(sent.length, 2);
    assert.equal(sent[1].hidden, true);

    const enc = readEncounterState({
      encounter: {
        status: 'active',
        round: 2,
        currentTurnIndex: -1,
        participants: [
          {
            id: 'npc:vis',
            kind: 'npc',
            refId: 'vis',
            name: 'Goblin',
            initiative: 12,
            hpRedacted: true,
            hpStage: 'Angeschlagen',
            hpCurrent: 99,
            hpMax: 100,
          },
        ],
      },
    });
    assert.ok(enc);
    assert.equal(enc.currentTurnIndex, -1);
    assert.equal(enc.participants[0].hpRedacted, true);
    assert.equal(enc.participants[0].hpCurrent, 0);
    assert.equal(enc.participants[0].hpMax, 0);
    assert.equal(enc.participants[0].hpStage, 'Angeschlagen');

    // Hidden flag on PCs must be dropped by both parseCombatCommandInput & resolveGmActionCommand.
    const pcHiddenParsed = parseCombatCommandInput({
      action: 'start',
      participants: [{ kind: 'pc', refId: 'pc-1', hidden: true }],
    });
    assert.equal(pcHiddenParsed.participants[0].hidden, undefined);
    const pcHiddenResolved = resolveGmActionCommand({
      actionId: 'start-encounter',
      participants: [{ kind: 'pc', refId: 'pc-1', hidden: true }],
    });
    assert.equal(pcHiddenResolved.requiresConfirm, false);
    assert.equal(pcHiddenResolved.payload.participants[0].hidden, undefined);

    // NPC lacking explicit numeric HP must fail closed to hpRedacted: true.
    const npcNoHp = readEncounterState({
      encounter: {
        status: 'active',
        round: 1,
        currentTurnIndex: 0,
        participants: [{ id: 'npc:x', kind: 'npc', refId: 'x', name: 'Geist', initiative: 9 }],
      },
    });
    assert.ok(npcNoHp);
    assert.equal(npcNoHp.participants[0].hpRedacted, true);
    assert.equal(npcNoHp.participants[0].hpCurrent, 0);
    assert.equal(npcNoHp.participants[0].hpMax, 0);

    // FORGED_ENCOUNTER_KEYS preserves exact MP-R04 contract parity.
    for (const key of ['initiative', 'hpCurrent', 'hpMax', 'round', 'currentTurnIndex', 'authoritative', 'actions', 'status', 'schemaVersion']) {
      assert.ok(FORGED_ENCOUNTER_KEYS.includes(key), `FORGED_ENCOUNTER_KEYS missing ${key}`);
    }

    assert.equal(resolveConditionLabel('bewusstlos'), 'Bewusstlos');
    assert.equal(resolveConditionLabel('Bewusstlos'), 'Bewusstlos');
    assert.equal(resolveConditionLabel('kampfunfähig'), 'Kampfunfähig');
  });
});
