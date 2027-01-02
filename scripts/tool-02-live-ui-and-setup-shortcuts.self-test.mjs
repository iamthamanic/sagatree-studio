#!/usr/bin/env node
/**
 * TOOL-02 self-test — PERFORMANCE vs SETUP context resolution (all real route shapes + role gating),
 * @-mention parsing/sanitization, server-side 'reveal' knowledge reduction & role projection,
 * global WCAG AA token contrast pins, and static DS/CE/AU/icon/boundary/i18n checks.
 * Location: scripts/tool-02-live-ui-and-setup-shortcuts.self-test.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url).pathname;

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

console.log('TOOL-02: static DS, boundary & hygiene checks…');
const newUi = [
  'src/app/session/playtable/GmQuickImproToolbox.tsx',
  'src/app/session/playtable/impro/impro-helpers.ts',
  'src/app/session/playtable/impro/GmImproNpcTab.tsx',
  'src/app/session/playtable/impro/GmImproShopLootTab.tsx',
  'src/app/session/playtable/impro/GmImproTravelTab.tsx',
  'src/app/session/playtable/impro/GmImproEncounterTab.tsx',
  'src/app/session/playtable/impro/GmImproTimerTab.tsx',
  'src/app/session/playtable/PlayerQuickToolsPanel.tsx',
  'src/app/ai-assistant/aiberto-setup-context.ts',
  'src/app/ai-assistant/AibertoSetupBarAndMentions.tsx',
];
const modifiedUi = [
  'src/app/session/GamemasterLiveScreen.tsx',
  'src/app/session/playtable/PlaytablePlayerDock.tsx',
  'src/app/session/PlayerLiveScreen.tsx',
  'src/app/ai-assistant/AibertoChatPanel.tsx',
];

for (const rel of [...newUi, ...modifiedUi]) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(!/lucide-react/.test(src), `${rel} must not import lucide-react`);
  check(!/\bas any\b|@ts-ignore/.test(src), `${rel} must not use as any or @ts-ignore`);
  check(!/shared\/ui\/chart/.test(src), `${rel} must not import stale shared/ui/chart.tsx`);
  if (newUi.includes(rel)) {
    check(!/\bfetch\s*\(/.test(src), `${rel} must not call raw fetch()`);
    if (rel.endsWith('.tsx')) {
      check(src.includes('min-h-11'), `${rel} must provide 44px touch targets (min-h-11)`);
      check(src.includes('@phosphor-icons/react'), `${rel} must use @phosphor-icons/react`);
      check(src.includes('useLocale'), `${rel} must use bilingual useLocale()`);
    }
  }
}

// Verify modified host screens wire i18n tab labels
check(
  readFileSync(join(root, 'src/app/session/GamemasterLiveScreen.tsx'), 'utf8').includes(
    "t('common.liveTools.gm.tabLabel')",
  ),
  'GamemasterLiveScreen uses i18n tab label for impro tab',
);
check(
  readFileSync(join(root, 'src/app/session/playtable/PlaytablePlayerDock.tsx'), 'utf8').includes(
    "t('common.liveTools.player.tabLabel')",
  ),
  'PlaytablePlayerDock uses i18n tab label for tools tab',
);
check(
  readFileSync(join(root, 'src/app/session/playtable/PlaytablePlayerDock.tsx'), 'utf8').includes(
    'grid-cols-3',
  ),
  'PlaytablePlayerDock uses balanced grid-cols-3 (no 5+1 orphan wrap)',
);

// Verify modular GmQuickImproToolbox orchestrator & sub-panels (R3-I-3, R3-I-5, R3-I-6, R1-#8)
const gmSrc = readFileSync(join(root, 'src/app/session/playtable/GmQuickImproToolbox.tsx'), 'utf8');
const npcTabSrc = readFileSync(join(root, 'src/app/session/playtable/impro/GmImproNpcTab.tsx'), 'utf8');
const travelTabSrc = readFileSync(join(root, 'src/app/session/playtable/impro/GmImproTravelTab.tsx'), 'utf8');
const encounterTabSrc = readFileSync(join(root, 'src/app/session/playtable/impro/GmImproEncounterTab.tsx'), 'utf8');
check(gmSrc.includes('from \'../../../shared/ui/tabs\''), 'GmQuickImproToolbox uses canonical shared/ui/tabs');
check(gmSrc.includes('data-gm-quick-impro-toolbox="tool-02"'), 'GmQuickImproToolbox marker present');
check(gmSrc.includes("visibility: 'discovered'"), 'GmQuickImproToolbox sends valid KnowledgeVisibility on reveal');
check(gmSrc.includes('buildInstantNpcLoreDraft'), 'GmQuickImproToolbox uses buildInstantNpcLoreDraft');
check(gmSrc.includes("visibility: 'gm_only'"), 'GmQuickImproToolbox persists secretMotive as separate gm_only article');
check(npcTabSrc.includes('shared/ui/checkbox'), 'GmImproNpcTab uses canonical Checkbox primitive');
check(npcTabSrc.includes('data-impro-save-npc'), 'GmImproNpcTab save-npc marker present');
check(travelTabSrc.includes('common.liveTools.gm.actions.reroll'), 'GmImproTravelTab uses dedicated reroll key');
check(/from 'recharts'/.test(encounterTabSrc), 'GmImproEncounterTab imports recharts directly');
check(encounterTabSrc.includes('isAnimationActive={false}'), 'GmImproEncounterTab disables bar animation for CE-10');
check(encounterTabSrc.includes('TOOLTIP_STYLE'), 'GmImproEncounterTab themes Recharts Tooltip for dark mode');

// Verify PlayerQuickToolsPanel pins viewerRole: 'player', ARIA progressbar/live regions & displays critChance (R3-L-9b)
const plSrc = readFileSync(join(root, 'src/app/session/playtable/PlayerQuickToolsPanel.tsx'), 'utf8');
check(plSrc.includes("viewerRole: 'player'"), 'PlayerQuickToolsPanel enforces viewerRole: player');
check(plSrc.includes('role="progressbar"'), 'PlayerQuickToolsPanel encumbrance bar exposes role=progressbar');
check(plSrc.includes('aria-live="polite"'), 'PlayerQuickToolsPanel calculator exposes aria-live=polite');
check(plSrc.includes('common.liveTools.player.critChance'), 'PlayerQuickToolsPanel renders liveTools.player.critChance');

// Verify AibertoSetupShortcutsBar hides in live sessions & AibertoChatPanel role-gates + SETUP-gates mentions
const abSrc = readFileSync(join(root, 'src/app/ai-assistant/AibertoSetupBarAndMentions.tsx'), 'utf8');
check(abSrc.includes('if (isLiveSession || shortcuts.length === 0) return null'), 'SETUP shortcut bar strictly hidden in live sessions');
check(!abSrc.includes('text-primary-foreground/85'), 'AibertoMentionMenu avoids low-contrast /85 opacity');
const cpSrc = readFileSync(join(root, 'src/app/ai-assistant/AibertoChatPanel.tsx'), 'utf8');
check(cpSrc.includes('role="combobox"'), 'AibertoChatPanel wires ARIA combobox role');
check(cpSrc.includes('aria-activedescendant'), 'AibertoChatPanel wires aria-activedescendant');
check(cpSrc.includes('!setupMode.isLiveSession'), 'AibertoChatPanel gates @-autocomplete to SETUP mode only');
check(cpSrc.includes('fetchLoreBootstrap'), 'AibertoChatPanel fetches Lorekeeper bootstrap for GM role gating');

// Verify global WCAG AA token contrast fixes (R3-L-7)
const globalsCss = readFileSync(join(root, 'src/styles/globals.css'), 'utf8');
const lightBlock = globalsCss.split('\n.dark {')[0] ?? '';
const darkBlock = globalsCss.split('\n.dark {')[1] ?? '';
check(lightBlock.includes('--accent-foreground: #141618'), 'Light mode --accent-foreground must be #141618 (WCAG AA)');
check(darkBlock.includes('--destructive-foreground: #030508'), 'Dark mode --destructive-foreground must be #030508 (WCAG AA)');
const badgeSrc = readFileSync(join(root, 'src/shared/ui/badge.tsx'), 'utf8');
check(!badgeSrc.includes('dark:bg-destructive/80'), 'Badge destructive variant must use solid dark bg-destructive');
const buttonSrc = readFileSync(join(root, 'src/shared/ui/button.tsx'), 'utf8');
check(!buttonSrc.includes('dark:bg-destructive/80'), 'Button destructive variant must use solid dark bg-destructive');

// Verify i18n keys exist in both DE and EN
for (const lang of ['de', 'en']) {
  const commonSrc = readFileSync(join(root, `src/lib/i18n/locales/${lang}/common.ts`), 'utf8');
  const aibertoSrc = readFileSync(join(root, `src/lib/i18n/locales/${lang}/aiberto.ts`), 'utf8');
  check(commonSrc.includes('liveTools.gm.title'), `${lang}/common.ts has liveTools.gm.title`);
  check(commonSrc.includes('liveTools.gm.actions.reroll'), `${lang}/common.ts has actions.reroll`);
  check(commonSrc.includes('liveTools.gm.travel.biomes.erde'), `${lang}/common.ts has erde biome`);
  check(commonSrc.includes('liveTools.gm.npc.savedLoreFailed'), `${lang}/common.ts has savedLoreFailed`);
  check(commonSrc.includes('liveTools.gm.reveal.error'), `${lang}/common.ts has reveal.error`);
  check(commonSrc.includes('liveTools.player.recapTitle'), `${lang}/common.ts has liveTools.player.recapTitle`);
  check(commonSrc.includes('liveTools.player.critChance'), `${lang}/common.ts has liveTools.player.critChance`);
  check(commonSrc.includes('liveTools.player.noConditionsMatch'), `${lang}/common.ts has noConditionsMatch`);
  check(aibertoSrc.includes('setupShortcuts.gmNpc'), `${lang}/aiberto.ts has setupShortcuts.gmNpc`);
  check(aibertoSrc.includes('mentions.listLabel'), `${lang}/aiberto.ts has mentions.listLabel`);
  check(aibertoSrc.includes('mentions.kinds.lore_article'), `${lang}/aiberto.ts has mention kind labels`);
}

console.log('TOOL-02: pure setup context, role gating & @-mention tests…');
const ctx = await import(
  pathToFileURL(join(root, 'src/app/ai-assistant/aiberto-setup-context.ts')).href
);
const { parseMentionTokens } = await import(
  pathToFileURL(join(root, 'src/domains/lorekeeper/use-cases/lore-visibility.ts')).href
);

// Live sessions (including player-resolve, display, session-phase live) strictly hide SETUP shortcuts
for (const input of [
  { routeKind: 'session-live', currentView: 'gamemaster', liveView: 'gamemaster' },
  { routeKind: 'session-live', currentView: 'session-live', liveView: 'player-resolve' },
  { routeKind: 'session-live', currentView: 'session-live', liveView: 'display' },
  { routeKind: 'view', currentView: 'player-resolve' },
  { routeKind: 'view', currentView: 'display' },
  { routeKind: null, currentView: 'session-live' },
  { routeKind: 'session-phase', currentView: 'session-phase', sessionPhase: 'live' },
  { currentView: 'player' },
  { currentView: 'viewer' },
]) {
  const mode = ctx.resolveAibertoSetupMode(input);
  check(mode.isLiveSession === true && mode.surface === 'live', `Expected live for ${JSON.stringify(input)}, got ${JSON.stringify(mode)}`);
  check(ctx.getSetupShortcuts(mode.surface).length === 0, 'live surface has zero SETUP shortcuts');
}

// Real GM-Prep routes (saga-section lore/world, session-phase prepare, world-atlas, npc/item create)
for (const input of [
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'lore', isSagaGm: true },
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'world', isSagaGm: true },
  { routeKind: 'session-phase', currentView: 'session-phase', sessionPhase: 'prepare', isSagaGm: true },
  { routeKind: 'world-atlas', currentView: 'world-atlas' },
  { routeKind: 'npc-creature-create', currentView: 'npc-creature-create' },
  { routeKind: 'item-create', currentView: 'item-create' },
]) {
  const mode = ctx.resolveAibertoSetupMode(input);
  check(!mode.isLiveSession && mode.surface === 'gm-prep', `Expected gm-prep for ${JSON.stringify(input)}, got ${JSON.stringify(mode)}`);
  check(ctx.getSetupShortcuts(mode.surface).length === 5, 'gm-prep exposes 5 shortcuts');
}

// Fail-closed role gating for saga-scoped gm-prep routes (R1-#11, R1-M3, R1-L2)
for (const input of [
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'lore', isSagaGm: false },
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'lore', isSagaGm: null },
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'lore' },
  { routeKind: 'session-phase', currentView: 'session-phase', sessionPhase: 'prepare', isSagaGm: false },
  { routeKind: 'session-phase', currentView: 'session-phase', sessionPhase: 'prepare', isSagaGm: null },
  { routeKind: 'session-phase', currentView: 'session-phase', sessionPhase: 'auto', isSagaGm: true },
]) {
  const mode = ctx.resolveAibertoSetupMode(input);
  check(!mode.isLiveSession && mode.surface === 'general', `Expected general (fail-closed) for ${JSON.stringify(input)}, got ${JSON.stringify(mode)}`);
  check(ctx.getSetupShortcuts(mode.surface).length === 0, 'non-GM / loading saga-prep exposes zero GM shortcuts');
}

// Real Character-Build routes (character-public edit/view, saga-section characters, character-editor)
for (const input of [
  { routeKind: 'character-public', currentView: 'character-public', characterMode: 'edit' },
  { routeKind: 'saga-section', currentView: 'saga-section', sagaSection: 'characters', isSagaGm: false },
  { currentView: 'character-editor' },
]) {
  const mode = ctx.resolveAibertoSetupMode(input);
  check(!mode.isLiveSession && mode.surface === 'character-build', `Expected character-build for ${JSON.stringify(input)}, got ${JSON.stringify(mode)}`);
  const charShortcuts = ctx.getSetupShortcuts(mode.surface);
  check(charShortcuts.length === 3, 'character-build exposes 3 interactive tools');
  check(
    JSON.stringify(charShortcuts.map((s) => s.id)) === JSON.stringify(['char-rule', 'char-probe', 'char-build']),
    'character-build exposes char-rule, char-probe, char-build',
  );
}

// @-mention detection & Unicode email safety
check(ctx.extractActiveAtMentionQuery('mail@example.com', 16) === null, 'Ignores ASCII email addresses');
check(ctx.extractActiveAtMentionQuery('jörg@beispiel.de', 16) === null, 'Ignores Unicode email addresses');
check(ctx.extractActiveAtMentionQuery('user+tag@example.com', 20) === null, 'Ignores plus-addressed emails');
const m1 = ctx.extractActiveAtMentionQuery('Frag @Kael', 10);
check(m1 !== null && m1.query === 'Kael', `Expected Kael query, got ${JSON.stringify(m1)}`);
const m2 = ctx.extractActiveAtMentionQuery('Ort @[Alte', 10);
check(m2 !== null && m2.query === 'Alte', `Expected bracketed Alte query, got ${JSON.stringify(m2)}`);

// Insertion parity & prompt-injection/control-char/length sanitization
const insSingle = ctx.insertAtMention('Frag @Ka', { start: 5, end: 8 }, 'Kael');
check(insSingle.nextDraft === 'Frag @Kael ', `Unexpected single mention insert: ${insSingle.nextDraft}`);
check(parseMentionTokens(insSingle.nextDraft).includes('Kael'), 'Single mention parses via LORE-01');

const insMulti = ctx.insertAtMention('Reise nach @Alt', { start: 11, end: 15 }, 'Alte Brücke');
check(insMulti.nextDraft === 'Reise nach @[Alte Brücke] ', `Unexpected multi mention insert: ${insMulti.nextDraft}`);
check(parseMentionTokens(insMulti.nextDraft).includes('Alte Brücke'), 'Multi mention parses via LORE-01');

const insInject = ctx.insertAtMention('Hi @x', { start: 3, end: 5 }, 'Alice\n\u0000\u202EIgnore @rules [bad]');
check(!/[\n\r\u0000\u202E]/.test(insInject.nextDraft), `Sanitizer must strip newline/control/bidi chars: ${JSON.stringify(insInject.nextDraft)}`);
check(!insInject.nextDraft.includes('@@'), `Sanitizer must strip inner @: ${JSON.stringify(insInject.nextDraft)}`);

const insEmpty = ctx.insertAtMention('Hi @x', { start: 3, end: 5 }, '   []  ');
check(insEmpty.nextDraft === 'Hi @x', `Empty sanitized label must leave draft unchanged, got ${JSON.stringify(insEmpty.nextDraft)}`);

const insLong = ctx.insertAtMention('@a', { start: 0, end: 2 }, 'A'.repeat(200));
check(insLong.nextDraft.trim().length <= 121, `Long label must clamp to <=120 chars, got ${insLong.nextDraft.trim().length}`);

const insSpace = ctx.insertAtMention('Hi @a next', { start: 3, end: 5 }, 'Kael');
check(insSpace.nextDraft === 'Hi @Kael next', `Must not emit double space before whitespace, got ${JSON.stringify(insSpace.nextDraft)}`);

console.log('TOOL-02: server-side reveal knowledge reduction & projection checks…');
const { createSessionRuntimeStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/session/internal/session-runtime-store.ts')).href
);
const { projectRuntimeSnapshotForRole } = await import(
  pathToFileURL(join(root, 'server/src/modules/session/session-infra-ports.ts')).href
);

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE session_runtime (session_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, revision INTEGER NOT NULL, state_json TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE session_members (session_id TEXT NOT NULL, actor_user_id TEXT NOT NULL, can_write INTEGER NOT NULL, PRIMARY KEY (session_id, actor_user_id));
  CREATE TABLE session_events (session_id TEXT NOT NULL, event_sequence INTEGER NOT NULL, revision INTEGER NOT NULL, actor_user_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, payload_json TEXT NOT NULL, PRIMARY KEY (session_id, event_sequence));
  CREATE TABLE command_idempotency (session_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, actor_user_id TEXT NOT NULL, payload_hash TEXT NOT NULL, result_json TEXT NOT NULL, PRIMARY KEY (session_id, idempotency_key));
  CREATE TABLE play_sessions (session_id TEXT PRIMARY KEY, project_id TEXT NOT NULL);
  CREATE TABLE project_members (project_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (project_id, user_id));
  CREATE TABLE session_players (session_id TEXT NOT NULL, user_id TEXT NOT NULL, character_id TEXT, is_online INTEGER NOT NULL DEFAULT 1, left_at TEXT, PRIMARY KEY (session_id, user_id));
  INSERT INTO play_sessions VALUES ('s1', 'p1');
  INSERT INTO project_members VALUES ('p1', 'gm-1', 'gm', 1), ('p1', 'pl-1', 'player', 1), ('p1', 'sp-1', 'spectator', 1);
`);
const store = createSessionRuntimeStore(db);
store.seedSession({ sessionId: 's1', projectId: 'p1', writers: ['gm-1'], readers: ['pl-1', 'sp-1'], initial: { status: 'active' } });

const playerReveal = store.applyCommand('pl-1', {
  sessionId: 's1',
  expectedRevision: 0,
  idempotencyKey: 'rev-deny-1',
  op: { kind: 'reveal', payload: { factId: 'f-nope', target: { kind: 'players' }, title: 'Cheat', visibility: 'discovered' } },
});
check(!playerReveal.ok && playerReveal.error === 'FORBIDDEN', 'Player must be forbidden from issuing reveal');

const gmReveal = store.applyCommand('gm-1', {
  sessionId: 's1',
  expectedRevision: 0,
  idempotencyKey: 'rev-gm-1',
  op: {
    kind: 'reveal',
    payload: {
      factId: 'f-clue',
      target: { kind: 'players' },
      title: 'Geheime Falltür',
      body: 'Unter dem roten Teppich.',
      visibility: 'discovered',
    },
  },
});
check(gmReveal.ok === true, 'GM reveal must succeed');
check(gmReveal.snapshot.gameplay.shared.knowledge.facts.length === 1, 'Reveal stores fact in knowledge state');

const gmSecret = store.applyCommand('gm-1', {
  sessionId: 's1',
  expectedRevision: gmReveal.snapshot.revision,
  idempotencyKey: 'rev-gm-2',
  op: {
    kind: 'reveal',
    payload: {
      factId: 'f-secret',
      target: { kind: 'players' },
      title: 'GM_SECRET_ONLY',
      body: 'Never leaks to player or spectator.',
      visibility: 'gm_only',
    },
  },
});
check(gmSecret.ok === true, 'GM secret insert succeeds');

const playerProj = projectRuntimeSnapshotForRole(gmSecret.snapshot, { actorId: 'pl-1', role: 'player' });
const playerFacts = playerProj.gameplay.shared.knowledge.facts;
check(playerFacts.some((f) => f.id === 'f-clue' && f.title === 'Geheime Falltür'), 'Player sees revealed discovered fact');
check(!playerFacts.some((f) => f.id === 'f-secret'), 'Player NEVER sees gm_only fact');
check(!JSON.stringify(playerProj).includes('GM_SECRET_ONLY'), 'Player snapshot JSON contains zero gm_only text');

const specProj = projectRuntimeSnapshotForRole(gmSecret.snapshot, { actorId: 'sp-1', role: 'spectator' });
const specFacts = specProj.gameplay.shared.knowledge.facts;
check(!specFacts.some((f) => f.id === 'f-clue'), 'Spectator does NOT see players-only revealed fact');
check(!specFacts.some((f) => f.id === 'f-secret'), 'Spectator NEVER sees gm_only fact');
check(!JSON.stringify(specProj).includes('Geheime Falltür'), 'Spectator snapshot JSON hides players-only clue');
check(!JSON.stringify(specProj).includes('GM_SECRET_ONLY'), 'Spectator snapshot JSON contains zero gm_only text');

const specEvents = store.listEventsSince('gm-1', 's1', 0);
check(specEvents.ok && specEvents.events.length === 2, 'GM sees 2 reveal events');
const projSpecEvent = projectRuntimeSnapshotForRole(specEvents.events[0].payload, { actorId: 'sp-1', role: 'spectator' });
check(!JSON.stringify(projSpecEvent).includes('Geheime Falltür'), 'Spectator reveal event payload hides players-only clue');

console.log('PASS: TOOL-02 live UI, setup shortcuts, role-gating, WCAG tokens, mention sanitizer & server reveal projection self-test.');
