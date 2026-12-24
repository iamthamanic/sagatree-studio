#!/usr/bin/env node
/**
 * TOOL-01 self-test — world-agnostic zero-AI deterministic Live-Tools domain +
 * AIBERTO_TOOL_REGISTRY handlers + MCP facade + real SQLite AuthZ/spoiler negative tests.
 * Location: scripts/tool-01-live-tools.self-test.mjs
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { Hono } from 'hono';

const root = new URL('..', import.meta.url).pathname;

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

console.log('TOOL-01: static boundary & import checks…');
for (const rel of [
  'src/domains/world/live-tools/rng.ts',
  'src/domains/world/live-tools/instant-npc.ts',
  'src/domains/world/live-tools/shop-loot.ts',
  'src/domains/world/live-tools/travel-weather.ts',
  'src/domains/world/live-tools/quick-math.ts',
  'src/domains/world/live-tools/session-recap.ts',
  'src/domains/world/live-tools/index.ts',
  'server/src/application/aiberto-tools/live-tools.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(!/\bas any\b|@ts-ignore/.test(src), `${rel} must not use as any or @ts-ignore`);
  check(!/Math\.random\s*\(/.test(src), `${rel} must be deterministic (no Math.random())`);
  if (rel.startsWith('src/domains/')) {
    check(!/from\s+['"]react['"]/.test(src), `${rel} must not import React`);
    check(!/server\/src/.test(src), `${rel} must not import server/src`);
    check(!/node:sqlite|drizzle-orm/.test(src), `${rel} must not import DB libs`);
  } else {
    check(!/\/internal\//.test(src), `${rel} must not import module internal/ files`);
    check(!/node:sqlite|drizzle-orm/.test(src), `${rel} must not access SQLite directly`);
  }
}

const liveTools = await import(
  pathToFileURL(join(root, 'src/domains/world/live-tools/index.ts')).href
);
const { WORLD_NAMING_STYLE_TAGS, WORLD_SETTING_GENRES } = await import(
  pathToFileURL(join(root, 'src/domains/world/setting-presets.ts')).href
);

console.log('TOOL-01: pure domain determinism, bilingual & coverage tests…');

// 1) Instant NPC — determinism, all 10 naming styles, all 6 genres, deduplication
{
  const a = liveTools.generateInstantNpcDraft({
    settingGenre: 'cyberpunk',
    namingStyleTags: ['cyber-street'],
    seed: 'fixed-seed-42',
    locale: 'de',
  });
  const b = liveTools.generateInstantNpcDraft({
    settingGenre: 'cyberpunk',
    namingStyleTags: ['cyber-street'],
    seed: 'fixed-seed-42',
    locale: 'de',
  });
  check(JSON.stringify(a) === JSON.stringify(b), 'Instant NPC must be deterministic for same seed');
  check(Boolean(a.secretMotive), 'Instant NPC draft includes secretMotive');
  check(a.summaryDe !== a.summaryEn, 'Instant NPC provides both DE and EN summaries');

  for (const tag of WORLD_NAMING_STYLE_TAGS) {
    const npc = liveTools.generateInstantNpcDraft({
      namingStyleTags: [tag],
      seed: `tag-${tag}`,
      locale: 'en',
    });
    check(npc.namingStyleUsed === tag, `Instant NPC respects namingStyleTag=${tag}`);
    check(npc.name.trim().length >= 3, `Instant NPC name non-empty for ${tag}`);
  }
  for (const genre of WORLD_SETTING_GENRES) {
    const npc = liveTools.generateInstantNpcDraft({
      settingGenre: genre,
      seed: `genre-${genre}`,
      locale: 'de',
    });
    check(npc.settingGenre === genre, `Instant NPC respects settingGenre=${genre}`);
  }

  // Deduplication test (case-insensitive + NFC)
  const existing = [a.name.toLowerCase(), a.name.toUpperCase()];
  const deduped = liveTools.generateInstantNpcDraft({
    settingGenre: 'cyberpunk',
    namingStyleTags: ['cyber-street'],
    existingNames: existing,
    seed: 'fixed-seed-42',
    locale: 'de',
  });
  check(
    deduped.name.toLowerCase() !== a.name.toLowerCase(),
    'Instant NPC must deduplicate against existing world NPC names',
  );
  const loreDraft = liveTools.buildInstantNpcLoreDraft(deduped, 'de');
  check(loreDraft.visibility === 'party', 'Lore draft defaults public face to party');
  check(loreDraft.gmSecretNote === deduped.secretMotive, 'Lore draft separates gmSecretNote');
}

// 2) Shop / Tavern / Loot — setting adaptation + live catalog usage
{
  const catalog = [
    { id: 'cat-1', name: 'Aether-Schwert', category: 'weapon', basePrice: 120 },
    { id: 'cat-2', name: 'Mondstein-Amulett', category: 'relic', basePrice: 80 },
  ];
  const fantasyShop = liveTools.generateShopOrTavern({
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    catalogItems: catalog,
    stockSize: 4,
    seed: 'shop-1',
    locale: 'de',
  });
  check(fantasyShop.currencyLabel === 'Gold', 'Fantasy shop uses Gold');
  check(
    fantasyShop.stock.some((s) => s.definitionId === 'cat-1' && s.fromWorldCatalog),
    'Shop pulls live world catalog items',
  );

  const cyberShop = liveTools.generateShopOrTavern({
    settingGenre: 'cyberpunk',
    currencyLabel: 'Credits',
    catalogItems: [],
    stockSize: 4,
    seed: 'shop-cyber',
    locale: 'en',
  });
  check(cyberShop.currencyLabel === 'Credits', 'Cyberpunk shop uses Credits');
  check(cyberShop.stock.length === 4, 'Cyberpunk shop fills fallback staples when catalog empty');
  check(
    ['Neon Bar', 'Fixer Den', 'Ripperdoc Clinic', 'Black Market'].includes(cyberShop.venueKind),
    'Cyberpunk shop uses genre-appropriate venue kind',
  );
  // Regression checks: NaN stockSize, custom+en currency, DE Nord- hyphenation
  const nanShop = liveTools.generateShopOrTavern({ stockSize: Number.NaN, seed: 'nan-s' });
  check(nanShop.stock.length >= 2, `stockSize NaN must fall back to valid count, got ${nanShop.stock.length}`);
  const customEnShop = liveTools.generateShopOrTavern({ settingGenre: 'custom', locale: 'en', seed: 'ce-1' });
  check(customEnShop.currencyLabel === 'Coins', `custom+en must use Coins, got ${customEnShop.currencyLabel}`);
  check(!customEnShop.venueName.includes('- '), `Venue name must not have space after hyphen: ${customEnShop.venueName}`);
  const histDeShop = liveTools.generateShopOrTavern({ settingGenre: 'historical', locale: 'de', seed: 'h-de-1' });
  check(!histDeShop.venueName.startsWith('Zum '), `Historical feminine nouns must use Zur: ${histDeShop.venueName}`);

  const lowLoot = liveTools.generateDangerTierLoot({
    tier: 'low',
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    catalogItems: catalog,
    seed: 'loot-1',
  });
  const bossLoot = liveTools.generateDangerTierLoot({
    tier: 'boss',
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    catalogItems: catalog,
    seed: 'loot-1',
  });
  check(bossLoot.currencyAmount > lowLoot.currencyAmount, 'Boss loot awards more currency than low tier');
  check(bossLoot.handoffItems.length === bossLoot.items.length, 'Loot includes handoffItems for inventory');
}

// 3) Travel & weather — coords, scale, biome, genre
{
  const res = liveTools.calculateTravelAndWeather({
    from: { name: 'Hafenstadt', x: 100, y: 100 },
    to: { name: 'Nordpass', x: 110, y: 100 },
    mapScale: 'world',
    biome: 'wald',
    mode: 'foot',
    pace: 'normal',
    partySize: 4,
    settingGenre: 'fantasy',
    seed: 'travel-1',
    locale: 'de',
  });
  check(res.mapUnits === 10, `Expected mapUnits=10, got ${res.mapUnits}`);
  check(res.distanceKm === 24, `Expected distanceKm=24 (world 2.4 km/unit), got ${res.distanceKm}`);
  check(res.durationHours > 0 && res.rationsNeeded >= 4, 'Travel computes duration & rations');
  check(Boolean(res.event), 'Travel includes deterministic optional event');

  const noEvent = liveTools.calculateTravelAndWeather({
    from: { x: 0, y: 0 },
    to: { x: 5, y: 0 },
    includeEvent: false,
    settingGenre: 'cyberpunk',
    seed: 'travel-2',
    locale: 'en',
  });
  check(noEvent.event === null, 'includeEvent=false suppresses event');
  // Regression: incompatible mode/biome & unrounded rations
  const shipMountain = liveTools.calculateTravelAndWeather({
    from: { x: 0, y: 0 },
    to: { x: 5, y: 0 },
    biome: 'fels',
    mode: 'ship',
  });
  check(shipMountain.incompatibleModeBiome === true, 'ship on fels flagged incompatible');
  const shortDrive = liveTools.calculateTravelAndWeather({
    from: { x: 0, y: 0 },
    to: { x: 1, y: 0 },
    unitsPerKm: 1,
    mode: 'vehicle',
    partySize: 4,
  });
  check(shortDrive.rationsNeeded === 4, `Expected rationsNeeded=4 for >0 travel time, got ${shortDrive.rationsNeeded}`);
}

// 4) Quick-Math: probabilities, encounter balance, conditions, dice, oracle, encumbrance
{
  const normal = liveTools.calculateQuickCheckMath({
    attribute: 3,
    skill: 2,
    experienceBonus: 1,
    target: 16,
  });
  // flatBonus = 6; need d20 >= 10 -> 11/20 = 55.0%
  check(normal.flatBonus === 6, `Expected flatBonus=6, got ${normal.flatBonus}`);
  check(normal.successChancePct === 55, `Expected 55.0%, got ${normal.successChancePct}`);

  const adv = liveTools.calculateQuickCheckMath({
    attribute: 3,
    skill: 2,
    experienceBonus: 1,
    target: 16,
    circumstances: { advantage: true },
  });
  check(adv.effectiveMode === 'advantage', 'Advantage mode active');
  check(adv.successChancePct > normal.successChancePct, 'Advantage boosts success probability');

  const cancelled = liveTools.calculateQuickCheckMath({
    attribute: 3,
    skill: 2,
    experienceBonus: 1,
    target: 16,
    circumstances: { advantage: true, exhausted: true },
  });
  check(cancelled.effectiveMode === 'normal', 'Advantage + exhausted cancels to normal');

  const covered = liveTools.calculateQuickCheckMath({
    attribute: 3,
    skill: 2,
    experienceBonus: 1,
    target: 16,
    circumstances: { coverHalf: true },
  });
  check(covered.circumstanceDelta === -2 && covered.finalModifier === 4, 'Half cover applies -2');

  const easyEnc = liveTools.calculateEncounterBalance({
    party: [{ level: 5, count: 4 }],
    enemies: [{ name: 'Scout', level: 1, role: 'standard', count: 1 }],
  });
  const deadlyEnc = liveTools.calculateEncounterBalance({
    party: [{ level: 1, count: 2 }],
    enemies: [{ name: 'Dragon', level: 10, role: 'boss', count: 1 }],
  });
  check(easyEnc.difficulty === 'easy', `Expected easy, got ${easyEnc.difficulty}`);
  check(deadlyEnc.difficulty === 'deadly', `Expected deadly, got ${deadlyEnc.difficulty}`);

  const condDe = liveTools.listConditionCheatSheet('de');
  const condEn = liveTools.listConditionCheatSheet('en');
  check(condDe.length >= 8 && condEn.length === condDe.length, 'Condition cheat sheet bilingual parity');
  check(liveTools.getConditionCheatSheet('stunned', 'en')?.bullets.length === 3, '3-point condition card');

  const d1 = liveTools.rollDiceExpression('3W6+2', 'dice-seed');
  const d2 = liveTools.rollDiceExpression('3W6+2', 'dice-seed');
  check(d1.ok && d2.ok && d1.total === d2.total && d1.flatModifier === 2, 'German W-notation deterministic roll');
  const kh = liveTools.rollDiceExpression('2W20kh1', 'kh-seed');
  check(kh.ok && kh.terms[0].keptRolls.length === 1 && kh.terms[0].rolls.length === 2, '2W20kh1 keeps 1 of 2');
  check(!liveTools.rollDiceExpression('999W6').ok, 'Excessive dice count rejected');
  check(!liveTools.rollDiceExpression('1W20;process.exit(1)').ok, 'Malicious dice expression rejected');
  check(!liveTools.rollDiceExpression('1d6 1d6').ok, 'Whitespace-separated dice terms rejected');
  check(!liveTools.rollDiceExpression('2d6 3').ok, 'Whitespace inside dice term rejected');
  check(!liveTools.rollDiceExpression('2d6k h1').ok, 'Whitespace inside keep modifier rejected');

  // Regression: untrained skill=0 is not safetyEligible
  const untrained = liveTools.calculateQuickCheckMath({ attribute: 5, skill: 0, target: 12 });
  check(untrained.safetyEligible === false && untrained.safetySucceeds === false, 'Untrained skill=0 cannot use safety check');

  // Regression: mirror encounter is balanced
  const mirrorEnc = liveTools.calculateEncounterBalance({
    party: [{ level: 5, count: 4 }],
    enemies: [{ level: 5, role: 'standard', count: 4 }],
  });
  check(mirrorEnc.difficulty === 'balanced', `Mirror encounter should be balanced, got ${mirrorEnc.difficulty}`);

  // Regression: raw encumbrance load checked before rounding
  const edgeOver = liveTools.calculateEncumbranceStatus({ strength: 3, currentLoad: 11.004 });
  check(edgeOver.status === 'overloaded', `11.004 vs cap 11 must be overloaded, got ${edgeOver.status}`);

  // Regression: German exhausted-pool epithet fallback uses German epithet
  const fullNeutralPool = [];
  for (const f of ['Alden', 'Bram', 'Clara', 'Elena', 'Finn', 'Greta', 'Jonah', 'Mara', 'Nora', 'Timo']) {
    for (const l of ['Bauer', 'Brandt', 'Fuchs', 'Hartmann', 'Keller', 'Lindner', 'Richter', 'Weber']) {
      fullNeutralPool.push(`${f} ${l}`);
    }
  }
  const exhaustedDe = liveTools.generateInstantNpcDraft({
    settingGenre: 'custom',
    namingStyleTags: ['neutral'],
    existingNames: fullNeutralPool,
    locale: 'de',
    seed: 'exh-1',
  });
  check(!exhaustedDe.name.includes('the Younger'), `German exhausted epithet must be localized, got ${exhaustedDe.name}`);

  const oracle = liveTools.consultOracle('likely', 'oracle-1');
  check(oracle.threshold === 65 && oracle.roll >= 1 && oracle.roll <= 100, 'Oracle returns valid range');

  const encOk = liveTools.calculateEncumbranceStatus({ strength: 3, currentLoad: 10 });
  const encOver = liveTools.calculateEncumbranceStatus({ strength: 3, currentLoad: 12 });
  const encImm = liveTools.calculateEncumbranceStatus({ strength: 3, currentLoad: 25 });
  check(encOk.capacity === 11 && encOk.status === 'normal', 'Encumbrance normal');
  check(encOver.status === 'overloaded', 'Encumbrance overloaded');
  check(encImm.status === 'immobilized', 'Encumbrance immobilized');
}

// 5) Deterministic 3-point recap spoiler filter
{
  const playerRecap = liveTools.buildDeterministicSessionRecap({
    viewerRole: 'player',
    sessionName: 'Sitzung 4',
    locationName: 'Marktplatz',
    recentHighlights: [
      { summary: 'Sichtbares Highlight', visibility: 'party' },
      { summary: 'TOP_SECRET_GM_TRAP', visibility: 'gm_only' },
    ],
    recentLoreEntries: [
      { summary: 'Altes Wappen', visibility: 'party' },
      { summary: 'SECRET_BETRAYAL', visibility: 'gm_only' },
    ],
    openDeadlines: [
      { summary: 'Steuerfrist', visibility: 'public' },
      { summary: 'SECRET_ASSASSIN_TIMER', visibility: 'gm_only' },
    ],
    locale: 'de',
  });
  const serialized = JSON.stringify(playerRecap);
  check(playerRecap.points.length === 3, 'Recap always has 3 structured points');
  check(!serialized.includes('TOP_SECRET_GM_TRAP'), 'Recap filters gm_only highlights for player');
  check(!serialized.includes('SECRET_BETRAYAL'), 'Recap filters gm_only lore for player');
  check(!serialized.includes('SECRET_ASSASSIN_TIMER'), 'Recap filters gm_only deadlines for player');
  check(serialized.includes('Sichtbares Highlight'), 'Recap keeps party highlights');
}

console.log('TOOL-01: real SQLite host ports + AuthZ + spoiler + MCP negative tests…');
const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createCharacterPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/character/index.ts')).href
);
const { createInventoryPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/inventory/index.ts')).href
);
const { createProjectPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/project/index.ts')).href
);
const { createPermissionsPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href
);
const { createWorldPorts, createSqliteWorldWriteStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/index.ts')).href
);
const { createSqliteWorldReadStore } = await import(
  pathToFileURL(join(root, 'server/src/repositories/world/sqlite-world-read-store.ts')).href
);
const { createLorekeeperPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/lorekeeper/index.ts')).href
);
const { createNpcCreaturePorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/npc-creature/index.ts')).href
);
const { createSessionPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href
);
const { LIVE_TOOL_READ_IDS, createAibertoToolsUseCases } = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-tools/index.ts')).href
);
const { createMcpFacadeUseCases, getMcpExposableToolIds } = await import(
  pathToFileURL(join(root, 'server/src/application/mcp/index.ts')).href
);
const { mountMcpHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/mcp-routes.ts')).href
);

const exposable = getMcpExposableToolIds();
for (const id of LIVE_TOOL_READ_IDS) {
  check(exposable.includes(id), `MCP dynamically exposes ${id}`);
}

const work = mkdtempSync(join(tmpdir(), 'tool-01-live-tools-'));
let db = null;

try {
  mkdirSync(work, { recursive: true });
  const boot = bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  check(boot.ok, `bootstrap persistence: ${boot.ok ? '' : boot.error}`);
  db = boot.db;

  const project = createProjectPorts(db);
  const permissions = createPermissionsPorts(db, null, project);
  const character = createCharacterPorts(db);
  const world = createWorldPorts({
    store: createSqliteWorldReadStore(db),
    writeStore: createSqliteWorldWriteStore(db),
    authorize: permissions.authorize,
    db,
    actorCanAccessWorld: (ids, worldId) => project.actorCanAccessWorld(ids, worldId),
    resolveSagaProjectForWorld: (worldId, sagaPublicId) =>
      project.resolveProjectIdForWorldAndPublicId(worldId, sagaPublicId),
    isActiveProjectMember: (projectId, ids) => project.isActiveMember(projectId, ids),
    worldHasProjects: (worldId) => project.worldHasProjects(worldId),
  });
  const inventory = createInventoryPorts({
    db,
    world: {
      canReadWorldProfile: (ids, worldProfileId) =>
        project.actorCanAccessWorld(ids, worldProfileId) || world.canEditWorld(ids, worldProfileId),
      canEditWorldProfile: (ids, worldProfileId) => world.canEditWorld(ids, worldProfileId),
    },
    character: {
      getOwnedCharacterColumns: (ownerId, charId) => character.getOwnedCharacter(ownerId, charId),
      updateOwnedCharacterInventory: () => ({ ok: false, error: 'unused' }),
    },
  });
  const lorekeeper = createLorekeeperPorts({ db, project, world });
  const npcCreature = createNpcCreaturePorts({
    db,
    project,
    session: {
      sessionProjectId: () => null,
      sessionBelongsToProject: () => false,
    },
    world: {
      canReadWorldProfile: (ids, worldProfileId) =>
        project.actorCanAccessWorld(ids, worldProfileId) || world.canEditWorld(ids, worldProfileId),
      canEditWorldProfile: (ids, worldProfileId) => world.canEditWorld(ids, worldProfileId),
    },
  });
  const session = createSessionPorts({ db, project, onCommitted: () => {} });

  const env = {
    AIBERTO_TOOLS_READ_ENABLED: 'true',
    SAGATREE_MCP_ENABLED: 'true',
  };

  const aibertoTools = createAibertoToolsUseCases({
    envGet: (k) => env[k],
    authorize: (actor) => permissions.authorize('aiberto.tools', actor, {}),
    authorizeWorldRead: (actor, resource) => permissions.authorize('world.read', actor, resource),
    character,
    inventory,
    world,
    session,
    npcCreature,
    lorekeeper,
    db,
  });

  const mcp = createMcpFacadeUseCases({
    envGet: (k) => env[k],
    hostMode: 'solo',
    db,
    aibertoTools,
    resolveLinkedSoloActorIds: () => [],
  });

  const app = new Hono();
  mountMcpHttpRoutes(app, { mcp });

  const gm = { actorId: 'gm-1', kind: 'local-owner' };
  const playerA = { actorId: 'player-a', kind: 'local-owner' };
  const playerB = { actorId: 'player-b', kind: 'local-owner' };
  const outsider = { actorId: 'outsider-1', kind: 'local-owner' };

  // Seed world (cyberpunk, Credits, cyber-street)
  const worldRes = world.createOwnedWorld(gm, 'Neo-Arcadia', {
    settingGenre: 'cyberpunk',
    currencyLabel: 'Credits',
    namingStyleTags: ['cyber-street'],
  });
  check(worldRes.ok, `create world failed: ${worldRes.ok ? '' : worldRes.error}`);
  const worldId = worldRes.value.id;

  // Seed saga + members directly matching LORE-01 self-test schema
  const now = new Date().toISOString();
  const projectId = 'proj-tool-01';
  const sagaPublicId = 'SA-TL001';
  db.prepare(
    `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, public_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(projectId, worldId, gm.actorId, 'TOOL-01 Saga', now, sagaPublicId);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'gm', 1, ?), (?, ?, 'player', 1, ?), (?, ?, 'player', 1, ?)`,
  ).run(projectId, gm.actorId, now, projectId, playerA.actorId, now, projectId, playerB.actorId, now);

  // Seed atlas root map + 2 places (1 revealed, 1 secret/unrevealed)
  const mapsRes = world.ensureWorldAtlasRoot(gm, worldId);
  check(mapsRes.ok && mapsRes.value.length > 0, 'ensureWorldAtlasRoot failed');
  const rootMapId = mapsRes.value[0].id;

  const pPublic = world.upsertWorldPlace(gm, {
    worldProfileId: worldId,
    placeId: null,
    parentPlaceId: null,
    kind: 'settlement',
    name: 'Neon District',
    description: null,
    status: 'canonical',
    seedKey: null,
    sortOrder: 0,
  });
  const pHidden = world.upsertWorldPlace(gm, {
    worldProfileId: worldId,
    placeId: null,
    parentPlaceId: null,
    kind: 'dungeon',
    name: 'Secret Bunker X',
    description: null,
    status: 'canonical',
    seedKey: null,
    sortOrder: 1,
  });
  check(pPublic.ok && pHidden.ok, 'upsertWorldPlace failed');

  const l1 = world.upsertWorldPlaceMapLink(gm, {
    linkId: null,
    worldProfileId: worldId,
    placeId: pPublic.value.id,
    mapId: rootMapId,
    usage: 'overview',
    featureId: null,
    anchor: { x: 100, y: 100 },
  });
  const l2 = world.upsertWorldPlaceMapLink(gm, {
    linkId: null,
    worldProfileId: worldId,
    placeId: pHidden.value.id,
    mapId: rootMapId,
    usage: 'overview',
    featureId: null,
    anchor: { x: 110, y: 100 },
  });
  check(l1.ok && l2.ok, `upsertWorldPlaceMapLink failed: l1=${l1.ok ? 'ok' : l1.error} l2=${l2.ok ? 'ok' : l2.error}`);

  // Reveal only Neon District to party
  db.prepare(
    `INSERT INTO saga_asset_bindings (id, project_id, asset_kind, asset_id, reveal, world_place_id, updated_at)
     VALUES (?, ?, 'location', 'loc-neon', 'party', ?, ?)`,
  ).run('bind-public', projectId, pPublic.value.id, now);

  // Seed Lorekeeper articles: party, gm_only, selected_players([playerA])
  const loreAccessGm = lorekeeper.resolveAccess(gm, sagaPublicId);
  check(loreAccessGm.ok, 'GM lorekeeper access failed');
  lorekeeper.store.createArticle(
    projectId,
    gm.actorId,
    {
      title: 'Neon Syndikat Public',
      bodyMarkdown: 'Öffentlicher Eintrag über Neon Syndikat.',
      visibility: 'party',
    },
    loreAccessGm.value.access,
  );
  lorekeeper.store.createArticle(
    projectId,
    gm.actorId,
    {
      title: 'Neon Syndikat Secret Trap',
      bodyMarkdown: 'GM_SPOILER_XYZ',
      visibility: 'gm_only',
    },
    loreAccessGm.value.access,
  );
  lorekeeper.store.createArticle(
    projectId,
    gm.actorId,
    {
      title: 'Neon Syndikat Whisper',
      bodyMarkdown: 'PLAYER_A_ONLY_DATA',
      visibility: 'selected_players',
      visibleToUserIds: [playerA.actorId],
    },
    loreAccessGm.value.access,
  );

  // Seed world item catalog entry
  const itemRes = inventory.createDefinition(gm.actorId, {
    origin: 'world',
    worldProfileId: worldId,
    name: 'Plasma-Klinge',
    payload: { category: 'weapon', price: 350 },
  });
  check(itemRes.ok, `createDefinition failed: ${itemRes.ok ? '' : itemRes.error}`);

  // Seed session with 1 party highlight and 1 gm_only highlight
  const sessRes = session.lifecycle.createPlaySession(gm, projectId, 'Live Abend 1');
  check(sessRes.ok, `createPlaySession failed: ${sessRes.ok ? '' : sessRes.error}`);
  const sessionId = sessRes.value.sessionId;
  const stateJson = JSON.stringify({
    sessionId,
    revision: 1,
    status: 'active',
    roster: [
      { userId: gm.actorId, role: 'gm', displayName: 'GM' },
      { userId: playerA.actorId, role: 'player', displayName: 'Player A' },
    ],
    gameplay: {
      sceneId: 'Neon District',
      combatActive: true,
      shared: {},
      rolls: [
        { id: 'r1', summary: 'Public roll', gmOnly: false },
        { id: 'r2', summary: 'Hidden GM roll', gmOnly: true },
        { id: 'r3', summary: 'GM vis roll', visibility: 'gm' },
        { id: 'r4', summary: 'Private roll', visibility: 'private' },
        { id: 'r5', summary: 'Selected roll', visibility: 'selected_players' },
        { id: 'r6', summary: 'Hidden flag roll', hidden: true },
      ],
      consequences: [
        { id: 'c1', kind: 'story', summary: 'Alarm ausgelöst', visibility: 'public', createdAt: now },
        { id: 'c2', kind: 'trap', summary: 'SECRET_BOMB_COUNTDOWN', visibility: 'gm_only', createdAt: now },
      ],
    },
    updatedAt: now,
  });
  db.prepare(
    `INSERT OR REPLACE INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
     VALUES (?, ?, 1, ?, ?)`,
  ).run(sessionId, projectId, stateJson, now);
  db.prepare(
    `INSERT OR REPLACE INTO session_members (session_id, actor_user_id, can_write)
     VALUES (?, ?, 1), (?, ?, 0)`,
  ).run(sessionId, gm.actorId, sessionId, playerA.actorId);

  // A) GM instant NPC gets secretMotive + cyber-street + cyberpunk
  const gmNpc = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.instant_npc',
    args: { worldProfileId: worldId, sagaPublicId, seed: 'npc-gm-1', locale: 'de' },
  });
  check(gmNpc.status === 'ok', `GM instant_npc failed: ${JSON.stringify(gmNpc)}`);
  check(gmNpc.data.npc.settingGenre === 'cyberpunk', 'GM instant_npc reads cyberpunk world genre');
  check(gmNpc.data.npc.namingStyleUsed === 'cyber-street', 'GM instant_npc reads cyber-street tag');
  check(Boolean(gmNpc.data.npc.secretMotive), 'GM sees secretMotive');

  // B) Player instant NPC redacts secretMotive (even with playerView: false)
  const playerNpc = await aibertoTools.invoke(playerA, {
    toolId: 'live_tools.instant_npc',
    args: { worldProfileId: worldId, sagaPublicId, playerView: false, seed: 'npc-gm-1', locale: 'de' },
  });
  check(playerNpc.status === 'ok', `Player instant_npc failed: ${JSON.stringify(playerNpc)}`);
  check(playerNpc.data.npc.secretMotive === null, 'Player secretMotive MUST be redacted');
  check(playerNpc.data.npc.savePayload.gmSecret === null, 'Player savePayload.gmSecret MUST be redacted');

  // C) Outsider denied on world-scoped instant_npc & shop_or_loot
  const outNpc = await aibertoTools.invoke(outsider, {
    toolId: 'live_tools.instant_npc',
    args: { worldProfileId: worldId },
  });
  check(outNpc.status === 'error' && outNpc.httpStatus === 403, 'Outsider denied instant_npc on foreign world');

  // D) GM shop_or_loot reads world Credits & catalog Plasma-Klinge
  const gmShop = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.shop_or_loot',
    args: { mode: 'shop', worldProfileId: worldId, sagaPublicId, seed: 's1' },
  });
  check(gmShop.status === 'ok' && gmShop.data.shop.currencyLabel === 'Credits', 'Shop uses world Credits');
  check(
    gmShop.data.shop.stock.some((s) => s.name === 'Plasma-Klinge' && s.fromWorldCatalog),
    'Shop pulls live world catalog Plasma-Klinge',
  );

  // E) Travel weather: GM sees hidden place, Player denied hidden place (non-disclosing 403)
  const gmTravel = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.travel_weather',
    args: {
      worldProfileId: worldId,
      sagaPublicId,
      fromPlaceId: pPublic.value.id,
      toPlaceId: pHidden.value.id,
      biome: 'stadt',
      seed: 'tr-1',
    },
  });
  check(gmTravel.status === 'ok' && gmTravel.data.travel.distanceKm === 24, 'GM travel uses real atlas coords');

  const playerTravelHidden = await aibertoTools.invoke(playerA, {
    toolId: 'live_tools.travel_weather',
    args: {
      worldProfileId: worldId,
      sagaPublicId,
      fromPlaceId: pPublic.value.id,
      toPlaceId: pHidden.value.id,
      playerView: false,
    },
  });
  check(
    playerTravelHidden.status === 'error' && playerTravelHidden.httpStatus === 403,
    'Player denied unrevealed Atlas place in travel_weather',
  );

  // F) Lorekeeper search: GM sees all 3, Player A sees Public + Whisper (not Secret Trap), Player B sees only Public
  const gmLore = await aibertoTools.invoke(gm, {
    toolId: 'lorekeeper.search',
    args: { sagaPublicId, query: 'Neon Syndikat' },
  });
  check(gmLore.status === 'ok' && gmLore.data.results.articles.length === 3, 'GM lore search sees all 3 articles');

  const pALore = await aibertoTools.invoke(playerA, {
    toolId: 'lorekeeper.search',
    args: { sagaPublicId, query: 'Neon Syndikat' },
  });
  const pAStr = JSON.stringify(pALore);
  check(pALore.status === 'ok' && pALore.data.results.articles.length === 2, 'Player A sees Public + Whisper only');
  check(!pAStr.includes('GM_SPOILER_XYZ'), 'Player A never sees gm_only');
  check(
    pALore.data.results.articles.every((a) => !Array.isArray(a.visibleToUserIds) || a.visibleToUserIds.length === 0),
    'visibleToUserIds redacted for Player A',
  );

  const pBLore = await aibertoTools.invoke(playerB, {
    toolId: 'lorekeeper.search',
    args: { sagaPublicId, query: 'Neon Syndikat' },
  });
  check(pBLore.status === 'ok' && pBLore.data.results.articles.length === 1, 'Player B sees only Public');
  check(!JSON.stringify(pBLore).includes('PLAYER_A_ONLY_DATA'), 'Player B never sees Player A whisper');

  const outLore = await aibertoTools.invoke(outsider, {
    toolId: 'lorekeeper.search',
    args: { sagaPublicId, query: 'Neon Syndikat' },
  });
  check(outLore.status === 'error' && outLore.httpStatus === 403, 'Outsider denied lorekeeper.search');

  // G) Session recap: GM sees 6 rolls + SECRET_BOMB_COUNTDOWN; Player A sees ONLY 1 public roll & NO secret
  const gmRecap = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.session_recap',
    args: { sessionId, sagaPublicId, locale: 'de' },
  });
  check(gmRecap.status === 'ok' && gmRecap.data.recap.recentRollsCount === 6, 'GM recap sees all rolls');
  check(JSON.stringify(gmRecap).includes('SECRET_BOMB_COUNTDOWN'), 'GM recap sees GM highlights');

  // Regression: non-boolean playerView rejected
  const badBool = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.instant_npc',
    args: { worldProfileId: worldId, playerView: 'true' },
  });
  check(badBool.status === 'error' && badBool.httpStatus === 400, 'Non-boolean playerView rejected with 400');

  // Regression: cross-map travel_weather rejected (400)
  const subMapRes = world.upsertWorldAtlasMap(gm, {
    worldProfileId: worldId,
    mapId: null,
    parentMapId: rootMapId,
    kind: 'region',
    title: 'Sub Map',
    sortOrder: 1,
    expectedRevision: null,
    bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
    layers: { type: 'FeatureCollection', features: [] },
    basemapStoragePath: null,
    azgaarMapStoragePath: null,
    generatorMeta: { engine: 'unified_canvas' },
  });
  const pSub = world.upsertWorldPlace(gm, {
    worldProfileId: worldId,
    placeId: null,
    parentPlaceId: pPublic.value.id,
    kind: 'district',
    name: 'Sub District',
    description: null,
    status: 'canonical',
    seedKey: null,
    sortOrder: 2,
  });
  check(
    subMapRes.ok && pSub.ok,
    `subMap/place setup failed: subMap=${subMapRes.ok ? 'ok' : subMapRes.error} pSub=${pSub.ok ? 'ok' : pSub.error}`,
  );
  const lSub = world.upsertWorldPlaceMapLink(gm, {
    linkId: null,
    worldProfileId: worldId,
    placeId: pSub.value.id,
    mapId: subMapRes.value.id,
    usage: 'overview',
    featureId: null,
    anchor: { x: 50, y: 50 },
  });
  check(lSub.ok, 'lSub setup failed');
  const crossMapTravel = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.travel_weather',
    args: { worldProfileId: worldId, fromPlaceId: pPublic.value.id, toPlaceId: pSub.value.id },
  });
  check(crossMapTravel.status === 'error' && crossMapTravel.httpStatus === 400, 'Cross-map travel_weather rejected with 400');

  const pARecap = await aibertoTools.invoke(playerA, {
    toolId: 'live_tools.session_recap',
    args: { sessionId, sagaPublicId, locale: 'de' },
  });
  const pARecapStr = JSON.stringify(pARecap);
  check(pARecap.status === 'ok' && pARecap.data.recap.recentRollsCount === 1, 'Player recap filters hidden GM rolls');
  check(!pARecapStr.includes('SECRET_BOMB_COUNTDOWN'), 'Player recap never leaks gm_only consequences');
  check(!pARecapStr.includes('Secret Trap'), 'Player recap never leaks gm_only Lorekeeper entries');

  // H) Cross-owner quick_math characterId denied + canonical experienceBonus (level 5 => 2)
  const gmChar = character.createOwnedCharacter(gm.actorId, {
    name: 'GM Hero',
    description: 'Test hero',
    sheetStatus: 'draft',
    level: 5,
    sheet: { strength: 4 },
  });
  check(gmChar.ok, `createOwnedCharacter failed: ${gmChar.ok ? '' : gmChar.error}`);
  const gmCharCheck = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.quick_math',
    args: { mode: 'check', characterId: gmChar.value.id, attribute: 2, skill: 1, target: 15 },
  });
  check(
    gmCharCheck.status === 'ok' && gmCharCheck.data.check.flatBonus === 5,
    `Level 5 check should use expBonus=2 (flatBonus=5), got ${JSON.stringify(gmCharCheck)}`,
  );
  const crossChar = await aibertoTools.invoke(playerA, {
    toolId: 'live_tools.quick_math',
    args: { mode: 'encumbrance', characterId: gmChar.value.id },
  });
  check(crossChar.status === 'error' && crossChar.httpStatus === 403, 'Cross-owner characterId denied in quick_math');

  // Regression: non-owner shop_or_loot never leaks player's personal/other-world items into requested world
  const otherWorld = world.createOwnedWorld(playerA, 'Private World A', {
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    namingStyleTags: ['nordic'],
  });
  check(otherWorld.ok, 'otherWorld create failed');
  inventory.createDefinition(playerA.actorId, {
    origin: 'world',
    worldProfileId: otherWorld.value.id,
    name: 'LEAK_OTHER_WORLD_SWORD',
    payload: { category: 'weapon', price: 99 },
  });
  inventory.createDefinition(playerA.actorId, {
    origin: 'personal',
    name: 'LEAK_PERSONAL_CHARM',
    payload: { category: 'relic', price: 50 },
  });
  const pAShop = await aibertoTools.invoke(playerA, {
    toolId: 'live_tools.shop_or_loot',
    args: { mode: 'shop', worldProfileId: worldId, sagaPublicId, stockSize: 12, seed: 'iso-1' },
  });
  const pAShopStr = JSON.stringify(pAShop);
  check(pAShop.status === 'ok', 'Player A shop_or_loot ok');
  check(!pAShopStr.includes('LEAK_OTHER_WORLD_SWORD'), 'shop_or_loot must not mix other-world items');
  check(!pAShopStr.includes('LEAK_PERSONAL_CHARM'), 'shop_or_loot must not mix personal items');

  // Regression: lorekeeper.search filters gm_only notes, events & quests for players
  lorekeeper.store.createNote(projectId, gm.actorId, {
    title: 'Neon Syndikat Public Note',
    bodyMarkdown: 'ok',
    visibility: 'party',
  });
  lorekeeper.store.createNote(projectId, gm.actorId, {
    title: 'Neon Syndikat Secret Note',
    bodyMarkdown: 'GM_NOTE_SECRET',
    visibility: 'gm',
  });
  const cal = lorekeeper.store.createCalendar(projectId, gm.actorId, { name: 'Neon Calendar', config: {} });
  if (cal) {
    lorekeeper.store.createEvent(projectId, gm.actorId, {
      calendarId: cal.id,
      title: 'Neon Syndikat Secret Event',
      startSortKey: '00000000-001-001',
      visibility: 'gm',
    });
  }
  lorekeeper.store.createQuest(projectId, gm.actorId, {
    title: 'Neon Syndikat Secret Quest',
    visibility: 'gm',
  });
  const pALoreAll = await aibertoTools.invoke(playerA, {
    toolId: 'lorekeeper.search',
    args: { sagaPublicId, query: 'Neon Syndikat' },
  });
  const pALoreAllStr = JSON.stringify(pALoreAll);
  check(pALoreAll.status === 'ok', 'Player A lore search ok');
  check(!pALoreAllStr.includes('GM_NOTE_SECRET'), 'notes gm_only redacted');
  check(!pALoreAllStr.includes('Secret Event'), 'events gm_only redacted');
  check(!pALoreAllStr.includes('Secret Quest'), 'quests gm_only redacted');

  // I) Prototype pollution rejected
  const protoAttempt = await aibertoTools.invoke(gm, {
    toolId: 'live_tools.quick_math',
    args: JSON.parse('{"mode":"dice","expression":"1W6","__proto__":{"polluted":true}}'),
  });
  check(protoAttempt.status === 'error' && protoAttempt.httpStatus === 400, 'Prototype pollution rejected');

  // J) MCP scoped token exposes granted tool and denies ungranted tool
  const tokRes = mcp.createToken(gm, {
    label: 'LiveTools Readonly',
    scopes: ['live_tools.quick_math', 'lorekeeper.search'],
    ttlDays: 7,
  });
  check(tokRes.ok, `MCP createToken failed: ${tokRes.ok ? '' : tokRes.error}`);
  const bearer = `Bearer ${tokRes.plaintextToken}`;

  const callOk = await app.request('/api/v1/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: bearer },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'live_tools.quick_math', arguments: { mode: 'dice', expression: '2W6+3', seed: 'mcp-1' } },
    }),
  });
  check(callOk.status === 200, `MCP granted call status=${callOk.status}`);
  const callOkJson = await callOk.json();
  check(!callOkJson.error && !callOkJson.result?.isError, `MCP granted call returned error: ${JSON.stringify(callOkJson)}`);

  const callDenied = await app.request('/api/v1/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: bearer },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'live_tools.instant_npc', arguments: {} },
    }),
  });
  const callDeniedJson = await callDenied.json();
  check(Boolean(callDeniedJson.error || callDeniedJson.result?.isError), 'MCP denies ungranted scope live_tools.instant_npc');

  console.log('PASS: TOOL-01 live-tools self-test (pure domain + real SQLite AuthZ + spoiler + MCP scope).');
} finally {
  if (db) db.close();
  rmSync(work, { recursive: true, force: true });
}
