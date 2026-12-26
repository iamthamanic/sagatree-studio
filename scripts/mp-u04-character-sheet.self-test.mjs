#!/usr/bin/env node
/**
 * mp-u04-character-sheet.self-test — #1363 Full In-Game Character Sheet & GM Controls.
 * Location: scripts/mp-u04-character-sheet.self-test.mjs
 *
 * Run: node --experimental-strip-types --test scripts/mp-u04-character-sheet.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isCompleteSheetPayload } from '../server/src/modules/character/internal/character-sheet-store.ts';
import {
  projectSheetDataForRole,
  resolveSheetCommand,
  sanitizeCharacterSheetForPlayer,
} from '../server/src/modules/session/internal/session-sheet-resolver.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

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
  return `${src}\n${values.join('\n')}`;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

async function loadOverlayModel() {
  const esbuild = require('esbuild');
  const cacheDir = join(ROOT, 'node_modules/.cache/mp-u04-self-test');
  mkdirSync(cacheDir, { recursive: true });
  const outfile = join(cacheDir, 'character-sheet-overlay.mjs');
  await esbuild.build({
    entryPoints: [join(ROOT, 'src/domains/session/contracts/character-sheet-overlay.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}

const MP_U04_FILES = [
  'src/app/session/playtable/FullCharacterSheetOverlay.tsx',
  'src/app/session/playtable/PlaytablePlayerDock.tsx',
  'src/app/session/playtable/PlaytableGmCarousel.tsx',
  'src/app/session/playtable/index.ts',
  'src/app/session/hooks/usePlayerPanel.ts',
  'src/app/session/PlayerLiveScreen.tsx',
  'src/app/session/GamemasterLiveScreen.tsx',
  'src/app/session/ViewerLiveScreen.tsx',
  'src/infrastructure/session/session-character-sheets.ts',
  'src/domains/session/contracts/character-sheet-overlay.ts',
];

const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('mp-u04-character-sheet (#1363)', () => {
  it('contains zero client RNG, zero hex hardcodes, zero lucide-react, and zero as any / @ts-ignore', () => {
    for (const file of MP_U04_FILES) {
      const src = read(file);
      const code = stripComments(src);
      assert.ok(!code.includes('Math.random'), `Client RNG forbidden in ${file}`);
      assert.ok(!code.includes('crypto.getRandomValues'), `Client RNG forbidden in ${file}`);
      assert.ok(!code.includes('lucide-react'), `lucide-react forbidden in ${file}`);
      assert.ok(!code.includes('as any'), `as any forbidden in ${file}`);
      assert.ok(!code.includes('@ts-ignore'), `@ts-ignore forbidden in ${file}`);
      const hexMatches = code.match(HEX_COLOR_RE);
      assert.equal(hexMatches, null, `Hex hardcode forbidden in ${file}: ${JSON.stringify(hexMatches)}`);
    }
  });

  it('accepts both sagatreeProfile and sagatree_profile in isCompleteSheetPayload', () => {
    assert.equal(
      isCompleteSheetPayload('Lyra', 3, {
        class: 'Waldläufer',
        race: 'Elf',
        sagatreeProfile: { drive: 3 },
        attributes: { strength: 2 },
        skills: { athletics: 1 },
      }),
      true,
    );
    assert.equal(
      isCompleteSheetPayload('Lyra', 3, {
        class: 'Waldläufer',
        race: 'Elf',
        sagatree_profile: { drive: 3 },
        attributes: { strength: 2 },
        skills: { athletics: 1 },
      }),
      true,
    );
    assert.equal(
      isCompleteSheetPayload('Lyra', 3, {
        class: 'Waldläufer',
        race: 'Elf',
        attributes: { strength: 2 },
        skills: { athletics: 1 },
      }),
      false,
    );
  });

  it('computes all 6 vitals strictly via the SagaTree rules kernel', async () => {
    const { buildCharacterSheetOverlayModel } = await loadOverlayModel();
    const model = buildCharacterSheetOverlayModel({
      id: 'pc-1',
      publicId: 'CH-10001',
      name: 'Lyra',
      level: 4, // EB = 1
      sheet: {
        classLabel: 'Waldläufer',
        raceLabel: 'Elf',
        attributes: {
          strength: 2,
          dexterity: 3,
          endurance: 2,
          perception: 3,
          intelligence: 1,
          willpower: 1,
          charisma: 0,
        },
        skills: {
          melee: 2,
          awareness: 2,
          stealth: 1,
        },
        sagatreeProfile: { drive: 2 },
      },
      resources: { tempHp: 5, drive: 2, driveMax: 3, lastRest: null },
      gmNotes: 'Geheime Notiz',
    });

    assert.equal(model.vitals.length, 6);
    assert.equal(model.experienceBonus, 1);
    assert.equal(model.hpMax, 12 + 2 * 2 + 2 * 1); // 18
    assert.equal(model.defense, 10 + 3 + 1 + 2); // 16
    assert.equal(model.initiativeBonus, 3 + 2 + 1); // 6
    assert.equal(model.passivePerception, 16);
    assert.equal(model.tempHp, 5);
    assert.equal(model.drive, 2);
    assert.equal(model.trainedSkills.length, 3);
  });

  it('recursively strips GM secret keys and nested gmNotesByCharacter for non-GM roles', () => {
    const sanitized = sanitizeCharacterSheetForPlayer({
      name: 'Lyra',
      gmNotes: 'TOP_SECRET',
      gm_notes: 'ALSO_SECRET',
      nested: {
        ok: true,
        secret: 'DROP_ME',
        gmOnly: 'DROP_ME_2',
        hiddenNotes: 'DROP_ME_3',
      },
    });
    const text = JSON.stringify(sanitized);
    assert.ok(!text.includes('TOP_SECRET'));
    assert.ok(!text.includes('ALSO_SECRET'));
    assert.ok(!text.includes('DROP_ME'));
    assert.equal(sanitized.name, 'Lyra');
    assert.equal(sanitized.nested.ok, true);

    const snapshot = {
      revision: 4,
      gameplay: {
        shared: {
          sceneVisible: true,
          gmNotesByCharacter: { 'pc-1': 'SECRET_NOTE_XYZ' },
        },
      },
      events: [{ kind: 'gameplay', gmOnlyDetails: { secret: 1 }, gmNotes: 'EV_SECRET' }],
    };
    const gmProj = projectSheetDataForRole(snapshot, 'gm');
    assert.ok(JSON.stringify(gmProj).includes('SECRET_NOTE_XYZ'));

    for (const role of ['player', 'spectator']) {
      const proj = projectSheetDataForRole(snapshot, role);
      const raw = JSON.stringify(proj);
      assert.ok(!raw.includes('gmNotesByCharacter'), `${role} must not receive gmNotesByCharacter`);
      assert.ok(!raw.includes('SECRET_NOTE_XYZ'), `${role} must not receive GM note text`);
      assert.ok(!raw.includes('gmOnlyDetails'), `${role} must not receive event gmOnlyDetails`);
      assert.ok(!raw.includes('EV_SECRET'), `${role} must not receive event gmNotes`);
      assert.equal(proj.gameplay.shared.sceneVisible, true);
    }
  });

  it('enforces server-authoritative AuthZ in resolveSheetCommand', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE session_players (
        session_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        character_id TEXT,
        left_at TEXT
      );
      INSERT INTO session_players VALUES ('s1', 'u-p1', 'pc-1', NULL);
    `);

    const roster = [{ userId: 'u-p1', characterId: 'pc-1' }];

    // Spectator denied everything
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-sp'],
        writeAccess: false,
        memberRole: 'spectator',
        roster,
        previousShared: {},
        payload: { sheetAction: 'shortRest', characterId: 'pc-1' },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'FORBIDDEN',
    );

    // Player denied GM-only actions
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-p1'],
        writeAccess: false,
        memberRole: 'player',
        roster,
        previousShared: {},
        payload: { sheetAction: 'setGmNote', characterId: 'pc-1', note: 'hack' },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'FORBIDDEN',
    );
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-p1'],
        writeAccess: false,
        memberRole: 'player',
        roster,
        previousShared: {},
        payload: { sheetAction: 'setSceneVisible', visible: false },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'FORBIDDEN',
    );

    // Player denied cross-PC rest
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-p1'],
        writeAccess: false,
        memberRole: 'player',
        roster,
        previousShared: {},
        payload: { sheetAction: 'longRest', characterId: 'pc-2' },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'FORBIDDEN',
    );

    // Player allowed own-PC tempHp / drive / shortRest
    const ownTemp = resolveSheetCommand({
      db,
      sessionId: 's1',
      actorIds: ['u-p1'],
      writeAccess: false,
      memberRole: 'player',
      roster,
      previousShared: {},
      payload: { sheetAction: 'setTempHp', characterId: 'pc-1', tempHp: 7 },
      updatedAt: '2026-12-23T00:00:00Z',
    });
    assert.equal(ownTemp.ok, true);
    assert.equal(ownTemp.nextShared.resourcesByCharacter['pc-1'].tempHp, 7);

    // GM allowed setGmNote & setSceneVisible
    const gmNote = resolveSheetCommand({
      db,
      sessionId: 's1',
      actorIds: ['u-gm'],
      writeAccess: true,
      memberRole: 'gm',
      roster,
      previousShared: {},
      payload: { sheetAction: 'setGmNote', characterId: 'pc-1', note: 'Geheim' },
      updatedAt: '2026-12-23T00:00:00Z',
    });
    assert.equal(gmNote.ok, true);
    assert.equal(gmNote.nextShared.gmNotesByCharacter['pc-1'], 'Geheim');
    assert.equal(gmNote.eventPayload.gmOnly, true);

    const sceneVis = resolveSheetCommand({
      db,
      sessionId: 's1',
      actorIds: ['u-gm'],
      writeAccess: true,
      memberRole: 'gm',
      roster,
      previousShared: {},
      payload: { sheetAction: 'setSceneVisible', visible: false },
      updatedAt: '2026-12-23T00:00:00Z',
    });
    assert.equal(sceneVis.ok, true);
    assert.equal(sceneVis.nextShared.sceneVisible, false);

    // Non-string note must be rejected (never wipe existing GM note).
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-gm'],
        writeAccess: true,
        memberRole: 'gm',
        roster,
        previousShared: { gmNotesByCharacter: { 'pc-1': 'KEEP' } },
        payload: { sheetAction: 'setGmNote', characterId: 'pc-1', note: null },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'INVALID_OPERATION',
    );

    // Player cannot longRest during active combat (prevents self-revive exploit).
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-p1'],
        writeAccess: false,
        memberRole: 'player',
        roster,
        previousShared: { encounter: { status: 'active', participants: [] } },
        combatActive: true,
        payload: { sheetAction: 'longRest', characterId: 'pc-1' },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'INVALID_OPERATION',
    );

    // setDrive syncs driveByCharacter and enforces driveMax.
    const driveSet = resolveSheetCommand({
      db,
      sessionId: 's1',
      actorIds: ['u-p1'],
      writeAccess: false,
      memberRole: 'player',
      roster,
      previousShared: { resourcesByCharacter: { 'pc-1': { driveMax: 3 } } },
      payload: { sheetAction: 'setDrive', characterId: 'pc-1', drive: 2 },
      updatedAt: '2026-12-23T00:00:00Z',
    });
    assert.equal(driveSet.ok, true);
    assert.equal(driveSet.nextShared.driveByCharacter['pc-1'], 2);
    assert.equal(driveSet.nextShared.resourcesByCharacter['pc-1'].drive, 2);
    assert.equal(
      resolveSheetCommand({
        db,
        sessionId: 's1',
        actorIds: ['u-p1'],
        writeAccess: false,
        memberRole: 'player',
        roster,
        previousShared: { resourcesByCharacter: { 'pc-1': { driveMax: 3 } } },
        payload: { sheetAction: 'setDrive', characterId: 'pc-1', drive: 5 },
        updatedAt: '2026-12-23T00:00:00Z',
      }).error,
      'INVALID_OPERATION',
    );
  });

  it('wires FullCharacterSheetOverlay into Player & GM screens and keeps Viewer clean', () => {
    const playerSrc = read('src/app/session/PlayerLiveScreen.tsx');
    assert.ok(playerSrc.includes('FullCharacterSheetOverlay'));
    assert.ok(playerSrc.includes('listSessionCharacterSheets'));

    const gmSrc = read('src/app/session/GamemasterLiveScreen.tsx');
    assert.ok(gmSrc.includes('FullCharacterSheetOverlay'));
    assert.ok(gmSrc.includes('data-gm-open-sheet'));
    assert.ok(gmSrc.includes('setHidden'));

    const viewerSrc = read('src/app/session/ViewerLiveScreen.tsx');
    assert.ok(!viewerSrc.includes('FullCharacterSheetOverlay'));
    assert.ok(!viewerSrc.includes('listSessionCharacterSheets'));

    const overlaySrc = withDe(read('src/app/session/playtable/FullCharacterSheetOverlay.tsx'));
    for (const needle of [
      'data-full-character-sheet-overlay="v1"',
      'data-sheet-vitals="v1"',
      'data-sheet-spells-placeholder="phase2"',
      'data-sheet-gm-controls="v1"',
      'data-sheet-scene-visibility-toggle="true"',
      'min-h-11',
      'Kurze Rast',
      'Lange Rast',
      'Zurücksetzen',
    ]) {
      assert.ok(overlaySrc.includes(needle), `FullCharacterSheetOverlay missing ${needle}`);
    }
  });
});
