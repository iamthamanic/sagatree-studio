#!/usr/bin/env node
/**
 * mp-u02-dice-ui.self-test — #1361 Dice UI, Group Check Banner & Live RollFeed verification.
 * Location: scripts/mp-u02-dice-ui.self-test.mjs
 *
 * Run: node --experimental-strip-types --test scripts/mp-u02-dice-ui.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  readActiveGroupCheck,
  readRollFeed,
} from '../src/domains/session/contracts/shared-rolls.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

const deMessages = new Map();
for (const ns of ['common', 'sagaSession']) {
  const file = join(ROOT, `src/lib/i18n/locales/de/${ns}.ts`);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const re = /(?:^|\n)\s*(?:"([^"]+)"|'([^']+)')\s*:\s*(?:\r?\n\s*)?(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*,?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    deMessages.set(`${ns}.${m[1] ?? m[2]}`, (m[3] ?? m[4]).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n'));
  }
}

function withDe(src) {
  const values = [];
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const v = deMessages.get(m[1]);
    if (v !== undefined) values.push(v);
  }
  for (const m of src.matchAll(/\blabelKey\s*:\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const v = deMessages.get(m[1]);
    if (v !== undefined) values.push(v);
  }
  return `${src}\n${values.join('\n')}`;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const MP_U02_FILES = [
  'src/app/session/playtable/DiceConsole.tsx',
  'src/app/session/playtable/RollFeed.tsx',
  'src/app/session/playtable/GroupCheckBanner.tsx',
  'src/app/session/playtable/GmGroupCheckPromptCard.tsx',
  'src/app/session/playtable/PlaytablePlayerDock.tsx',
  'src/app/session/playtable/index.ts',
  'src/app/session/hooks/usePlayerPanel.ts',
  'src/app/session/hooks/useProgramPresentation.ts',
  'src/app/session/hooks/useSessionRuntime.ts',
  'src/infrastructure/session/session-runtime-channel.ts',
  'src/app/session/PlayerPanel.tsx',
  'src/app/session/PlayerLiveScreen.tsx',
  'src/app/session/GamemasterLiveScreen.tsx',
  'src/app/session/ViewerLiveScreen.tsx',
];

const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('mp-u02-dice-ui (#1361)', () => {
  it('contains zero client-side RNG, zero hex hardcodes, zero lucide-react, and zero as any / @ts-ignore', () => {
    for (const file of MP_U02_FILES) {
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

  it('exposes required MP-U02 components, touch targets, and design-system markers', () => {
    const consoleSrc = withDe(read('src/app/session/playtable/DiceConsole.tsx'));
    for (const needle of [
      'data-dice-console="v1"',
      'data-dice-quickbar="v1"',
      'data-dice-console-modes="v1"',
      'data-dice-formula-input="true"',
      'data-dice-formula-submit="true"',
      'data-damage-followup-trigger="true"',
      'data-gm-secret-roll-toggle="true"',
      'Schaden nachwürfeln',
      'min-h-11',
      'min-w-11',
      '1d4',
      '1d6',
      '1d8',
      '1d10',
      '1d12',
      '1d20',
      '1d100',
    ]) {
      assert.ok(consoleSrc.includes(needle), `DiceConsole missing ${needle}`);
    }

    const feedSrc = withDe(read('src/app/session/playtable/RollFeed.tsx'));
    for (const needle of [
      'data-roll-feed="v1"',
      'data-roll-feed-role={role}',
      'data-secret-roll-hint="true"',
      'Verdeckter Wurf der Spielleitung',
      'Nat 20',
      'Nat 1',
      'Verdeckt (nur GM)',
      'aria-live="polite"',
    ]) {
      assert.ok(feedSrc.includes(needle), `RollFeed missing ${needle}`);
    }

    const bannerRaw = read('src/app/session/playtable/GroupCheckBanner.tsx');
    const bannerSrc = withDe(bannerRaw);
    for (const needle of [
      'data-group-check-banner="v1"',
      'data-group-check-roll="true"',
      'Probe würfeln',
      'Drive-Reroll',
      'Normal',
      'Vorteil',
      'Nachteil',
      'min-h-11',
    ]) {
      assert.ok(bannerSrc.includes(needle), `GroupCheckBanner missing ${needle}`);
    }
    assert.ok(
      !stripComments(bannerRaw).includes('prompt.target'),
      'GroupCheckBanner must never render prompt.target (SG)',
    );
    assert.ok(
      !stripComments(bannerRaw).includes('type="checkbox"'),
      'GroupCheckBanner must use shared Checkbox primitive, not raw <input type="checkbox">',
    );
    assert.ok(
      !stripComments(bannerRaw).includes('aria-current'),
      'GroupCheckBanner must not misuse aria-current on non-interactive mode badges',
    );

    const gmCardSrc = withDe(read('src/app/session/playtable/GmGroupCheckPromptCard.tsx'));
    for (const needle of [
      'data-gm-group-check-card="v1"',
      'data-gm-group-check-target="true"',
      'data-gm-group-check-submit="true"',
      'data-gm-group-check-clear="true"',
      'SG (nur GM)',
      'min-h-11',
    ]) {
      assert.ok(gmCardSrc.includes(needle), `GmGroupCheckPromptCard missing ${needle}`);
    }

    const dockSrc = read('src/app/session/playtable/PlaytablePlayerDock.tsx');
    assert.ok(dockSrc.includes('data-quick-skill-roll={skill.key}'), 'PlaytablePlayerDock missing 1-click skill roll');
    assert.ok(dockSrc.includes('onQuickSkillRoll'), 'PlaytablePlayerDock missing onQuickSkillRoll prop');

    const playerSrc = read('src/app/session/PlayerLiveScreen.tsx');
    assert.ok(playerSrc.includes('externalPanel={panel}'), 'PlayerLiveScreen must reuse single SSE panel instance');
    assert.ok(playerSrc.includes('GroupCheckBanner'), 'PlayerLiveScreen missing GroupCheckBanner');

    const gmSrc = read('src/app/session/GamemasterLiveScreen.tsx');
    for (const needle of [
      'data-gm-topbar-group-check="true"',
      'data-gm-topbar-secret-roll="true"',
      'data-gm-dice-and-feed-rail="v1"',
      'GmGroupCheckPromptCard',
      'DiceConsole',
      'RollFeed',
      'allowUnredactedSecrets: canUseGmControls',
      'includeGmTarget: canUseGmControls',
    ]) {
      assert.ok(gmSrc.includes(needle), `GamemasterLiveScreen missing ${needle}`);
    }

    const viewerSrc = read('src/app/session/ViewerLiveScreen.tsx');
    assert.ok(viewerSrc.includes('data-viewer-roll-feed="v1"'), 'ViewerLiveScreen missing read-only roll feed');
    assert.ok(viewerSrc.includes('allowUnredactedSecrets: false'), 'ViewerLiveScreen must redact secrets');
    assert.ok(!viewerSrc.includes('DiceConsole'), 'ViewerLiveScreen must not mount DiceConsole');
    assert.ok(!viewerSrc.includes('GmGroupCheckPromptCard'), 'ViewerLiveScreen must not mount GM controls');
  });

  it('redacts secret rolls and hides groupCheck SG for non-GM viewers', () => {
    const shared = {
      groupCheck: {
        id: 'prompt-1',
        skill: 'athletics',
        skillLabel: 'Athletik',
        rulesetKey: 'sagatree-core',
        mode: 'advantage',
        note: 'Über die Brücke springen',
        gmOnlyTarget: 19,
        createdAt: '2026-12-23T12:00:00.000Z',
        createdByUserId: 'gm-1',
        responses: {},
      },
      rollFeed: [
        {
          id: 'r-secret',
          revision: 2,
          createdAt: '2026-12-23T12:00:01.000Z',
          actorUserId: 'gm-1',
          kind: 'dice',
          rulesetKey: 'sagatree-core',
          formula: '1d20+7',
          natural: 20,
          naturals: [20],
          total: 27,
          critKind: 'nat20',
          isSecret: true,
          redacted: false,
          authoritative: true,
        },
        {
          id: 'r-public',
          revision: 3,
          createdAt: '2026-12-23T12:00:02.000Z',
          actorUserId: 'p-1',
          kind: 'check',
          rulesetKey: 'sagatree-core',
          skill: 'athletics',
          skillLabel: 'Athletik',
          mode: 'normal',
          target: 19,
          natural: 1,
          naturals: [1],
          flatBonus: 3,
          total: 4,
          grade: 'crit-failure',
          critKind: 'nat1',
          isSecret: false,
          redacted: false,
          authoritative: true,
        },
      ],
    };

    const playerPrompt = readActiveGroupCheck(shared, 'sagatree-core', undefined, {
      includeGmTarget: false,
    });
    assert.ok(playerPrompt);
    assert.equal(playerPrompt.target, null);
    assert.equal(playerPrompt.mode, 'advantage');

    const failClosedPrompt = readActiveGroupCheck(
      { groupCheck: { ...shared.groupCheck, target: 19 } },
      'sagatree-core',
      undefined,
      { includeGmTarget: false },
    );
    assert.ok(failClosedPrompt);
    assert.equal(failClosedPrompt.target, null);

    const gmPrompt = readActiveGroupCheck(shared, 'sagatree-core', undefined, {
      includeGmTarget: true,
    });
    assert.ok(gmPrompt);
    assert.equal(gmPrompt.target, 19);

    const playerFeed = readRollFeed(shared, 'sagatree-core', undefined, {
      allowUnredactedSecrets: false,
    });
    assert.equal(playerFeed.length, 2);
    assert.equal(playerFeed[0].kind, 'secret-hint');
    assert.equal(playerFeed[0].redacted, true);
    assert.equal(playerFeed[0].total, null);
    assert.equal(playerFeed[0].formula, null);
    assert.equal(playerFeed[0].natural, null);
    assert.equal(playerFeed[0].critKind, null);
    assert.equal(playerFeed[1].critKind, 'nat1');

    const gmFeed = readRollFeed(shared, 'sagatree-core', undefined, {
      allowUnredactedSecrets: true,
    });
    assert.equal(gmFeed.length, 2);
    assert.equal(gmFeed[0].redacted, false);
    assert.equal(gmFeed[0].total, 27);
    assert.equal(gmFeed[0].formula, '1d20+7');
    assert.equal(gmFeed[0].critKind, 'nat20');
  });
});
