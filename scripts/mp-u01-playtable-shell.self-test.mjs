#!/usr/bin/env node
/**
 * mp-u01-playtable-shell.self-test — #1360 Playtable Shell architecture & contract verification.
 * Location: scripts/mp-u01-playtable-shell.self-test.mjs
 *
 * Deterministic node:test suite importing playtable-shell.ts directly (no esbuild, no cwd paths).
 * Run: node --experimental-strip-types --test scripts/mp-u01-playtable-shell.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildInventoryGridSlots,
  buildObsGridParticipants,
  buildRecordingMicChannels,
  GM_OVERLAY_OPTIONS,
  INVENTORY_GRID_COLS,
  INVENTORY_GRID_ROWS,
  INVENTORY_GRID_SLOTS,
  OBS_GRID_PARTICIPANT_SLOTS,
  RECORDING_MIC_CHANNEL_COUNT,
  resolvePlaytableShellAccess,
  resolveStageSlotKind,
} from '../src/domains/session/contracts/playtable-shell.ts';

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
  const expanded = src.replace(/aria-label=\{t\(\s*['"]([a-zA-Z0-9_.-]+)['"]\s*\)\}/g, (full, key) => {
    const v = deMessages.get(key);
    return v !== undefined ? `aria-label="${v}"` : full;
  });
  const values = [];
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const v = deMessages.get(m[1]);
    if (v !== undefined) values.push(v);
  }
  return `${expanded}\n${values.join('\n')}`;
}

const SHELL_FILES = [
  'src/domains/session/contracts/playtable-shell.ts',
  'src/app/session/playtable/usePlaytableMembership.ts',
  'src/app/session/playtable/PlaytableStageSlot.tsx',
  'src/app/session/playtable/PlaytableParticipantTile.tsx',
  'src/app/session/playtable/PlaytableRoleBanner.tsx',
  'src/app/session/playtable/PlaytablePlayerDock.tsx',
  'src/app/session/playtable/PlaytableGmOverlayControls.tsx',
  'src/app/session/playtable/PlaytableGmCarousel.tsx',
  'src/app/session/playtable/PlaytableGmRecordingCard.tsx',
  'src/app/session/playtable/PlaytableGmWorldFactsCard.tsx',
  'src/app/session/playtable/index.ts',
  'src/app/session/PlayerLiveScreen.tsx',
  'src/app/session/GamemasterLiveScreen.tsx',
  'src/app/session/ViewerLiveScreen.tsx',
];

const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
const FORBIDDEN_IMPORTS = [
  'lucide-react',
  'domains/atlas',
  "from 'three'",
  'from "three"',
  '@react-three',
];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('mp-u01-playtable-shell (#1360)', () => {
  it('enforces SagaTree design-system tokens and Atlas/Three.js decoupling', () => {
    for (const file of SHELL_FILES) {
      const src = read(file);
      const hexMatches = stripComments(src).match(HEX_COLOR_RE);
      assert.equal(
        hexMatches,
        null,
        `Hex hardcode forbidden in ${file}: ${JSON.stringify(hexMatches)}`,
      );
      for (const forbidden of FORBIDDEN_IMPORTS) {
        assert.ok(
          !src.includes(forbidden),
          `Forbidden import/dependency ${JSON.stringify(forbidden)} found in ${file}`,
        );
      }
    }
  });

  it('resolves role gating strictly from Session membership (URL grants no rights)', () => {
    const playerOnGmUrl = resolvePlaytableShellAccess({
      requestedView: 'gamemaster',
      membershipRole: 'player',
      hasMembership: true,
    });
    assert.equal(playerOnGmUrl.effectiveView, 'player');
    assert.equal(playerOnGmUrl.canUseGmControls, false);
    assert.equal(playerOnGmUrl.canUsePlayerControls, true);
    assert.ok(playerOnGmUrl.roleMismatchBanner && playerOnGmUrl.roleMismatchBanner.length > 0);
    assert.ok(!playerOnGmUrl.allowedDocks.includes('gm-director-stage'));

    const viewerOnGmUrl = resolvePlaytableShellAccess({
      requestedView: 'gamemaster',
      membershipRole: 'viewer',
      hasMembership: true,
    });
    assert.equal(viewerOnGmUrl.effectiveView, 'viewer');
    assert.equal(viewerOnGmUrl.canUseGmControls, false);
    assert.equal(viewerOnGmUrl.canUsePlayerControls, false);
    assert.equal(viewerOnGmUrl.isReadOnly, true);

    const unauthOnGmUrl = resolvePlaytableShellAccess({
      requestedView: 'gamemaster',
      membershipRole: 'gamemaster',
      hasMembership: false,
    });
    assert.equal(unauthOnGmUrl.effectiveView, 'viewer');
    assert.equal(unauthOnGmUrl.canUseGmControls, false);
    assert.equal(unauthOnGmUrl.isReadOnly, true);

    const gmOnGmUrl = resolvePlaytableShellAccess({
      requestedView: 'gamemaster',
      membershipRole: 'gamemaster',
      hasMembership: true,
    });
    assert.equal(gmOnGmUrl.effectiveView, 'gamemaster');
    assert.equal(gmOnGmUrl.canUseGmControls, true);
    assert.ok(gmOnGmUrl.allowedDocks.includes('gm-webcam-strip'));
    assert.ok(gmOnGmUrl.allowedDocks.includes('gm-recording-overview'));
  });

  it('routes interchangeable stage slots strictly from opaque sceneRef.kind', () => {
    const atlasSlot = resolveStageSlotKind({
      scene: {
        schemaVersion: 1,
        title: 'Dornhain Marktplatz',
        locationLabel: 'Dornhain',
        description: null,
        backdropUrl: null,
        sceneRef: { kind: 'world-location', id: 'loc-dornhain' },
        visibleActors: [],
        updatedAt: null,
        authoritative: true,
      },
    });
    assert.equal(atlasSlot.kind, 'atlas-placeholder');
    assert.equal(atlasSlot.isAtlasPlaceholder, true);
    assert.equal(atlasSlot.sceneRefKind, 'world-location');

    const boardSlot = resolveStageSlotKind({
      scene: {
        schemaVersion: 1,
        title: 'Taverne',
        locationLabel: null,
        description: null,
        backdropUrl: null,
        sceneRef: { kind: 'session-local', id: 'board:tavern-01' },
        visibleActors: [],
        updatedAt: null,
        authoritative: true,
      },
    });
    assert.equal(boardSlot.kind, 'board-2d');
    assert.equal(boardSlot.isAtlasPlaceholder, false);

    const sceneSlot = resolveStageSlotKind({
      scene: {
        schemaVersion: 1,
        title: 'Szenenbild',
        locationLabel: 'Wald',
        description: null,
        backdropUrl: null,
        sceneRef: { kind: 'adventure-scene', id: 'scene-1' },
        visibleActors: [],
        updatedAt: null,
        authoritative: true,
      },
    });
    assert.equal(sceneSlot.kind, 'scene-image');

    const emptySlot = resolveStageSlotKind({ scene: null });
    assert.equal(emptySlot.kind, 'empty-stage');
  });

  it('preserves grid geometry and keeps mute state keyed by participant id across reordering', () => {
    assert.equal(OBS_GRID_PARTICIPANT_SLOTS, 3);
    assert.equal(buildObsGridParticipants([]).length, 3);
    assert.equal(INVENTORY_GRID_COLS, 6);
    assert.equal(INVENTORY_GRID_ROWS, 4);
    assert.equal(INVENTORY_GRID_SLOTS, 24);
    assert.equal(buildInventoryGridSlots([]).length, 24);
    assert.equal(RECORDING_MIC_CHANNEL_COUNT, 4);
    assert.deepEqual(
      GM_OVERLAY_OPTIONS.map((o) => o.label),
      ['Karte', 'LIVE', 'Charakter'],
    );

    const emptyChannels = buildRecordingMicChannels({ participants: [] });
    assert.equal(emptyChannels.length, 4);
    assert.equal(emptyChannels.every((c) => c.levelPercent === 0 && !c.active), true);

    const alice = { id: 'p-alice', name: 'Alice', micActive: true };
    const bob = { id: 'p-bob', name: 'Bob', micActive: true };
    const mutedById = { 'p-alice': true };

    const beforeReorder = buildRecordingMicChannels({ participants: [alice, bob], mutedById });
    assert.equal(beforeReorder[0].participantId, 'p-alice');
    assert.equal(beforeReorder[0].muted, true);
    assert.equal(beforeReorder[0].levelPercent, 0);
    assert.equal(beforeReorder[1].participantId, 'p-bob');
    assert.equal(beforeReorder[1].muted, false);
    assert.equal(beforeReorder[1].active, true);

    const afterReorder = buildRecordingMicChannels({ participants: [bob, alice], mutedById });
    assert.equal(afterReorder[0].participantId, 'p-bob');
    assert.equal(afterReorder[0].muted, false);
    assert.equal(afterReorder[0].active, true);
    assert.equal(afterReorder[1].participantId, 'p-alice');
    assert.equal(afterReorder[1].muted, true);
    assert.equal(afterReorder[1].levelPercent, 0);
  });

  it('keeps fail-closed loading, search filtering, stage permanence, and a11y markers', () => {
    const playerSrc = withDe(read('src/app/session/PlayerLiveScreen.tsx'));
    for (const needle of [
      'data-obs-grid="2x2"',
      'data-player-mode-toggle="v1"',
      'Spielermodus',
      'Charaktermodus',
      'PlaytableStageSlot',
      'PlaytablePlayerDock',
      'usePlaytableMembership',
      'overflow-x-hidden',
      'min-h-11',
      'membership.isLoading || !membership.decision.canUsePlayerControls',
      'data-playtable-membership-error="true"',
      'data-playtable-membership-retry="true"',
      'data-playtable-membership-loading="true"',
      'stageElement',
      'md:grid-cols-2',
    ]) {
      assert.ok(playerSrc.includes(needle), `PlayerLiveScreen missing ${needle}`);
    }
    assert.ok(!playerSrc.includes('|| entry.isOnline'), 'PlayerLiveScreen must not fake micActive from isOnline');

    const dockSrc = withDe(read('src/app/session/playtable/PlaytablePlayerDock.tsx'));
    for (const needle of [
      'data-inventory-grid="6x4"',
      'data-gold-counter="true"',
      'data-player-skills-grid="v1"',
      'data-full-character-sheet-trigger="mp-u04"',
      'sr-only',
      'aria-label="Würfel"',
      'aria-label="Skills"',
      'aria-label="Inventar"',
      'aria-label="Wissen"',
      'aria-label="Tisch"',
      'min-w-11',
      'role="region"',
    ]) {
      assert.ok(dockSrc.includes(needle), `PlaytablePlayerDock missing ${needle}`);
    }
    assert.ok(!dockSrc.includes('FALLBACK_SKILLS'), 'PlaytablePlayerDock must not show fake fallback skills');

    const tileSrc = read('src/app/session/playtable/PlaytableParticipantTile.tsx');
    assert.ok(tileSrc.includes('data-avatar-inset="true"'), 'ParticipantTile missing avatar inset');
    assert.ok(tileSrc.includes('aria-pressed={selected}'), 'ParticipantTile missing aria-pressed');
    assert.ok(tileSrc.includes('role="img"'), 'ParticipantTile mic icons must expose role="img"');

    const gmSrc = read('src/app/session/GamemasterLiveScreen.tsx');
    for (const needle of [
      'usePlaytableMembership',
      'data-playtable-gm-controls-allowed',
      'data-playtable-membership-loading="true"',
      'data-gm-webcam-strip="v1"',
      'PlaytableStageSlot',
      'PlaytableGmOverlayControls',
      'PlaytableGmCarousel',
      'PlaytableGmWorldFactsCard',
      'PlaytableGmRecordingCard',
      'filteredWorldFactsProjection',
      'data-playtable-membership-error="true"',
      'data-playtable-membership-retry="true"',
      'overflow-x-hidden',
    ]) {
      assert.ok(gmSrc.includes(needle), `GamemasterLiveScreen missing ${needle}`);
    }
    assert.ok(!gmSrc.includes('|| entry.isOnline'), 'GamemasterLiveScreen must not fake micActive from isOnline');

    const membershipSrc = read('src/app/session/playtable/usePlaytableMembership.ts');
    assert.ok(membershipSrc.includes('authLoading'), 'usePlaytableMembership must wait for auth hydration');
    assert.ok(membershipSrc.includes('resolvedKey'), 'usePlaytableMembership must guard against stale-key render');
    assert.ok(membershipSrc.includes('userId'), 'usePlaytableMembership must depend on primitive userId');
    assert.ok(membershipSrc.includes('retry'), 'usePlaytableMembership must expose retry');

    const overlaySrc = withDe(read('src/app/session/playtable/PlaytableGmOverlayControls.tsx'));
    for (const needle of [
      'data-gm-automatic-mode-toggle="true"',
      'Automatic Mode',
      'data-gm-overlay-options="v1"',
      'data-gm-overlay-countdown="true"',
      'aria-pressed',
    ]) {
      assert.ok(overlaySrc.includes(needle), `PlaytableGmOverlayControls missing ${needle}`);
    }

    const recSrc = read('src/app/session/playtable/PlaytableGmRecordingCard.tsx');
    for (const needle of [
      'data-gm-recording-overview="v1"',
      'data-gm-rec-indicator="true"',
      'data-gm-vu-meters="4"',
      'mutedById',
      'min-h-11 min-w-11',
    ]) {
      assert.ok(recSrc.includes(needle), `PlaytableGmRecordingCard missing ${needle}`);
    }

    const carouselSrc = read('src/app/session/playtable/PlaytableGmCarousel.tsx');
    assert.ok(!carouselSrc.includes('border-accent bg-accent/15'), 'PlaytableGmCarousel must use primary (Cyan) for active selection');
    assert.ok(carouselSrc.includes('aria-pressed={active}'), 'PlaytableGmCarousel must expose aria-pressed');

    const factsSrc = withDe(read('src/app/session/playtable/PlaytableGmWorldFactsCard.tsx'));
    for (const needle of [
      'Fakten zur Welt',
      'Create Charakter',
      'Create Item',
      'data-gm-world-facts-search="true"',
    ]) {
      assert.ok(factsSrc.includes(needle), `PlaytableGmWorldFactsCard missing ${needle}`);
    }

    const stageSrc = read('src/app/session/playtable/PlaytableStageSlot.tsx');
    for (const needle of [
      'data-stage-live-badge="true"',
      'data-stage-is-live=',
      "readModel?.status === 'live'",
      'data-stage-atlas-placeholder="v1"',
      'data-stage-board-2d-placeholder="mp-u05"',
    ]) {
      assert.ok(stageSrc.includes(needle), `PlaytableStageSlot missing ${needle}`);
    }

    const viewerSrc = read('src/app/session/ViewerLiveScreen.tsx');
    assert.ok(viewerSrc.includes('PlaytableStageSlot'), 'ViewerLiveScreen missing PlaytableStageSlot');
    assert.ok(viewerSrc.includes('data-viewer-live-screen="v1"'), 'ViewerLiveScreen missing v1 marker');
  });

  it('returns public active players from host getPlaySession and publicSessionDto', () => {
    const lifecycleSrc = read('server/src/modules/session/internal/session-lifecycle-store.ts');
    assert.ok(lifecycleSrc.includes('#readActivePlayers'), 'session-lifecycle-store missing #readActivePlayers');
    assert.ok(lifecycleSrc.includes('joinCode: null, notes: null, worldState: \'{}\', players'), 'getPlaySession must strip GM-only fields for non-GMs');
    assert.ok(!lifecycleSrc.includes('#isActiveSessionPlayer'), 'getPlaySession must not bypass project_members check');

    const routesSrc = (read('server/src/api/session-routes.ts') + '\n' + read('server/src/api/session-routes-helpers.ts') + '\n' + read('server/src/api/session-routes-runtime-handlers.ts'));
    assert.ok(routesSrc.includes('if (Array.isArray(raw.players))'), 'publicSessionDto must serialize players array');
    assert.ok(routesSrc.includes('infra.getPlaySession(actorResult.actor, sessionId)'), 'GET /sessions/:id must pass full Actor');
  });
});
