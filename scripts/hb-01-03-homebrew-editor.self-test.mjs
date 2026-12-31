#!/usr/bin/env node
/**
 * hb-01-03-homebrew-editor.self-test — Domain, Core catalog v0.1 import,
 * Geisterjäger reference tests, and real SQLite + Hono HTTP security/IDOR tests.
 * Location: scripts/hb-01-03-homebrew-editor.self-test.mjs
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const hb = await import(pathToFileURL(join(root, 'src/domains/homebrew/index.ts')).href);
const persistence = await import(pathToFileURL(join(root, 'server/src/persistence/index.ts')).href);
const permissionsMod = await import(pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href);
const rulesetsMod = await import(pathToFileURL(join(root, 'server/src/modules/rulesets/index.ts')).href);
const createAppMod = await import(pathToFileURL(join(root, 'server/src/api/create-app.ts')).href);
const kernel = await import(pathToFileURL(join(root, 'src/domains/rules/kernel/index.ts')).href);

// 1. RulesetPackage contentExtension integration
assert(Boolean(kernel.SAGATREE_CORE_RULESET.contentExtension), 'RulesetPackage.contentExtension attached');
assert(
  kernel.SAGATREE_CORE_RULESET.contentExtension.validateDiceFormula('1d6+2').ok === true,
  'valid dice formula passes',
);
assert(
  kernel.SAGATREE_CORE_RULESET.contentExtension.validateDiceFormula('1000d6').ok === false,
  'unbounded dice formula rejected',
);

// 2. HB-02: Reproducible Core catalog v0.1 import & coverage
const rawSource = JSON.parse(
  readFileSync(join(root, 'src/domains/homebrew/catalog/sagatree-core-abilities-v0.1.source.json'), 'utf8'),
);
const reimported = hb.importCoreAbilityCatalogV01(rawSource, hb.CORE_CATALOG_V01_SOURCE_META);
const cov = hb.SAGATREE_CORE_CATALOG_V01.coverage;
assert(cov.mechanicsImported === 150, `Expected 150 mechanics, got ${cov.mechanicsImported}`);
assert(cov.variantsImported === 450, `Expected 450 variants, got ${cov.variantsImported}`);
assert(cov.pathsValidated === 75 && cov.pathsValid === 75, `Expected 75/75 valid paths, got ${cov.pathsValid}/${cov.pathsValidated}`);
assert(cov.fixedCoreCount === 5 && cov.fixedCoreDuplicates === 0, '5 fixed core abilities with 0 duplicates');
assert(cov.coverageComplete === true, 'coverageComplete true');
assert(
  JSON.stringify(reimported.coverage) === JSON.stringify(cov),
  'deterministic re-import coverage matches generated catalog',
);
assert(
  hb.SAGATREE_CORE_CATALOG_V01.entries.every((e) => e.readOnlyBuiltin === true),
  'all built-in Core catalog entries marked read-only',
);

// 3. HB-01: Geisterjäger reference fixture & validation
const pack = hb.buildGeisterjaegerReferencePack();
const validation = hb.validateHomebrewPack(pack);
assert(validation.valid && validation.canRelease, `Geisterjäger valid: ${JSON.stringify(validation.issues)}`);
assert(pack.manifest.checksum.startsWith('sha256:'), 'canonical SHA-256 checksum generated');
assert(
  hb.computeHomebrewPackChecksum(
    {
      packId: pack.manifest.packId,
      publicId: pack.manifest.publicId,
      schemaVersion: pack.manifest.schemaVersion,
      contentVersion: pack.manifest.contentVersion,
      rulesetKey: pack.manifest.rulesetKey,
      rulesetVersionRange: pack.manifest.rulesetVersionRange,
      name: pack.manifest.name,
      description: pack.manifest.description,
      author: pack.manifest.author,
      license: pack.manifest.license,
      attribution: pack.manifest.attribution,
      origin: pack.manifest.origin,
      dependencies: pack.manifest.dependencies,
    },
    pack.entries,
  ) === pack.manifest.checksum,
  'checksum deterministic',
);

// Reject executable script / eval
const scriptPack = {
  ...pack,
  entries: [
    {
      ...pack.entries[0],
      narrativeText: 'eval("alert(1)")',
    },
  ],
};
assert(
  hb.validateHomebrewPack(scriptPack).issues.some((i) => i.code === 'forbidden_script_content'),
  'script/eval content rejected',
);

// Reject cyclic entry references
const cyclePack = {
  ...pack,
  entries: [
    { ...pack.entries[0], id: 'a', references: ['b'] },
    { ...pack.entries[1], id: 'b', references: ['a'] },
  ],
};
assert(
  hb.validateHomebrewPack(cyclePack).issues.some((i) => i.code === 'cyclic_reference'),
  'cyclic reference rejected',
);

// Reject unresolved item_ability_ref
const missingRefPack = {
  ...pack,
  entries: [pack.entries[2]], // Mondamulett without Wolfsbiss
};
assert(
  hb.validateHomebrewPack(missingRefPack).issues.some((i) => i.code === 'unresolved_reference'),
  'unresolved item_ability_ref rejected',
);

// Reject rank 1 damage > guidance emits warning (NOT blocking error)
const strongRank1Pack = {
  ...pack,
  entries: [
    {
      ...pack.entries[0],
      effects: [
        {
          ...pack.entries[0].effects[0],
          formula: '2d6+2',
        },
      ],
    },
  ],
};
const strongValidation = hb.validateHomebrewPack(strongRank1Pack);
assert(strongValidation.canRelease === true, 'balance warning does not block boss design');
assert(
  strongValidation.balanceHints.length === 1 && strongValidation.balanceHints[0].delta === 3.5,
  `expected +3.5 balance hint for 2d6+2 rank 1, got ${JSON.stringify(strongValidation.balanceHints)}`,
);

// 4. Geisterjäger preview execution (Mira lvl 6)
const mira = {
  ...hb.DEFAULT_TEST_CHARACTERS[0],
  learnedEntryIds: [hb.GEISTERJAEGER_IDS.wolfsbiss],
};
const fantasy = hb.DEFAULT_TEST_WORLD_PROFILES.find((w) => w.id === 'fantasy');
const noMagic = hb.DEFAULT_TEST_WORLD_PROFILES.find((w) => w.id === 'gegenwart_no_magic');

// Wolfsbiss: d20=9 -> 9 + 3(Per) + 2(globalEB) = 14 vs 14 -> success, 1d6+2
const hitPreview = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 9,
  damageRolls: [4],
});
assert(!hitPreview.blocked && hitPreview.roll.total === 14 && hitPreview.roll.grade === 'success', 'Wolfsbiss d20=9 => 14 vs 14 success');
assert(hitPreview.damage.appliedFormula === '1d6+2' && hitPreview.damage.total === 6, 'Wolfsbiss damage 1d6+2');
assert(hitPreview.usedAfter === 1 && hitPreview.liveDataMutated === false, 'Wolfsbiss consumes simulated use only');

// Critical success: dice doubled ONLY (2d6+2, not 2d6+4)
const critPreview = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 20,
  damageRolls: [3, 5],
});
assert(critPreview.roll.grade === 'crit-success', 'Wolfsbiss d20=20 => crit-success');
assert(critPreview.damage.appliedFormula === '2d6+2' && critPreview.damage.total === 10, 'Wolfsbiss crit doubles dice only (2d6+2)');

// Failure consumes use when consumeOnFailure=true
const failPreview = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 2,
});
assert(failPreview.roll.grade === 'failure' && failPreview.usedAfter === 1, 'Wolfsbiss failure still consumes scene use');

// No-magic world blocks BEFORE rolling
const blockedPreview = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: noMagic,
  d20Natural: 20,
});
assert(blockedPreview.blocked && blockedPreview.roll === null, 'No-magic world blocks Wolfsbiss before roll');
assert(blockedPreview.blockReasons.some((r) => r.code === 'world_magic_too_low'), 'block reason world_magic_too_low');

// Nachtfährte: +7 without specialization confirmation, +9 with confirmation
const nfOff = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.nachtfaehrte,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 5,
  situationalConfirmed: false,
});
const nfOn = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.nachtfaehrte,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 5,
  situationalConfirmed: true,
});
assert(nfOff.roll.flatBonus === 7 && nfOn.roll.flatBonus === 9, 'Nachtfährte +7 without vs +9 with situational specialization');

// Mondamulett: delegates to Wolfsbiss, shares counter, blocked when not learned
const unlearnedMira = { ...mira, learnedEntryIds: ['other-id'] };
const amuletUnlearned = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.mondamulett,
  character: unlearnedMira,
  worldProfile: fantasy,
  d20Natural: 12,
});
assert(amuletUnlearned.blocked && amuletUnlearned.blockReasons.some((r) => r.code === 'target_ability_not_learned'), 'Mondamulett blocked if Wolfsbiss unlearned');

const amuletExhausted = hb.evaluateHomebrewEntryPreview({
  pack,
  entryId: hb.GEISTERJAEGER_IDS.mondamulett,
  character: mira,
  worldProfile: fantasy,
  usedCount: 1,
  d20Natural: 15,
});
assert(amuletExhausted.blocked && amuletExhausted.blockReasons.some((r) => r.code === 'limit_exhausted'), 'Mondamulett shares Wolfsbiss usage counter');

// Regression (Codex P2 5088692111): keep selectors (kh/kl) preserved & sorted on damage preview
const keepPack = {
  ...pack,
  entries: [
    {
      ...pack.entries[0],
      effects: [
        {
          ...pack.entries[0].effects[0],
          formula: '2d6kh1',
        },
      ],
    },
  ],
};
const keepHit = hb.evaluateHomebrewEntryPreview({
  pack: keepPack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 9,
  damageRolls: [1, 6],
});
assert(
  keepHit.damage.appliedFormula === '2d6kh1' && keepHit.damage.total === 6,
  `Expected 2d6kh1 with [1,6] => 6, got ${JSON.stringify(keepHit.damage)}`,
);
const keepCrit = hb.evaluateHomebrewEntryPreview({
  pack: keepPack,
  entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
  character: mira,
  worldProfile: fantasy,
  d20Natural: 20,
  damageRolls: [1, 6, 2, 5],
});
assert(
  keepCrit.damage.appliedFormula === '4d6kh2' && keepCrit.damage.total === 11,
  `Expected crit 4d6kh2 with [1,6,2,5] => 11, got ${JSON.stringify(keepCrit.damage)}`,
);

// 5. Routing precedence check (verified statically here + live in Playwright E2E)
const routesSrc = readFileSync(join(root, 'src/app/shell/routing/routes.ts'), 'utf8');
const libraryRoutesSrc = readFileSync(join(root, 'src/app/shell/routing/library-routes.ts'), 'utf8');
const editIdx = routesSrc.indexOf('/^\\/library\\/homebrew\\/([^/]+)\\/edit$/');
const tabFallbackIdx = routesSrc.indexOf('const libraryTabMatch = path.match(/^\\/library\\/([^/]+)$/);');
assert(editIdx > 0 && tabFallbackIdx > editIdx, '/library/homebrew/:id/edit resolves before /library/:tab fallback');
assert(libraryRoutesSrc.includes("homebrew: 'homebrew'"), 'homebrew tab segment registered');

// 5b. UI/UX static guardrails: zero native <select>, zero raw snake_case target labels, zero lucide-react, zero shadow-sm, AbilityEmblem & sticky panes
const hbUiDir = join(root, 'src/app/library/homebrew');
const hbUiFiles = readdirSync(hbUiDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
assert(hbUiFiles.length >= 10, 'expected homebrew UI files present');
for (const file of hbUiFiles) {
  const src = readFileSync(join(hbUiDir, file), 'utf8');
  const lineCount = src.split(/\r?\n/).length;
  assert(lineCount <= 500, `src/app/library/homebrew/${file} exceeds 500 LOC (${lineCount})`);
  assert(!/<select\b/.test(src), `native <select> forbidden in src/app/library/homebrew/${file}`);
  assert(!/>(?:hostile_or_object|self_or_trigger|declared_plausible_target)</.test(src), `raw snake_case target group UI label forbidden in ${file}`);
  assert(!src.includes('lucide-react'), `lucide-react forbidden in ${file}`);
  assert(!/\bshadow-sm\b/.test(src), `shadow-sm forbidden in ${file} (matte flat surfaces)`);
}
const widgetsSrc = readFileSync(join(hbUiDir, 'HomebrewVisualWidgets.tsx'), 'utf8');
assert(widgetsSrc.includes('AbilityEmblem') && widgetsSrc.includes('source={entry.source}') && widgetsSrc.includes('sourceType={entry.sourceType}'), 'AbilityEmblem wired with source/sourceType in HomebrewVisualWidgets.tsx');
const browserCardsSrc = readFileSync(join(hbUiDir, 'HomebrewBrowserCards.tsx'), 'utf8');
assert(!/(?<!=)\{entry\.id\}/.test(browserCardsSrc), 'raw {entry.id} forbidden in HomebrewBrowserCards.tsx');
assert(browserCardsSrc.includes('HomebrewRuleChips') && browserCardsSrc.includes('getEntryEffectPreviewText'), 'HomebrewCatalogCard renders rule chips and effect preview text');
const listPaneSrc = readFileSync(join(hbUiDir, 'HomebrewEntryListPane.tsx'), 'utf8');
assert(listPaneSrc.includes('lg:sticky') && listPaneSrc.includes('lg:max-h-[calc(100vh-2rem)]'), 'HomebrewEntryListPane uses desktop sticky sidebar');
assert(!listPaneSrc.includes('max-h-[34rem]'), 'HomebrewEntryListPane avoids nested inner list scrollbar');
const previewPaneSrc = readFileSync(join(hbUiDir, 'HomebrewPreviewPane.tsx'), 'utf8');
assert(previewPaneSrc.includes('lg:sticky') && previewPaneSrc.includes('lg:max-h-[calc(100vh-2rem)]'), 'HomebrewPreviewPane uses desktop sticky sidebar');
const detailDialogSrc = readFileSync(join(hbUiDir, 'HomebrewCatalogDetailDialog.tsx'), 'utf8');
assert(detailDialogSrc.includes('data-homebrew-detail-copy-template'), 'HomebrewCatalogDetailDialog exposes copy-as-template CTA');
assert(detailDialogSrc.includes('data-homebrew-detail-tab="appearance"'), 'HomebrewCatalogDetailDialog has appearance tab');
assert(detailDialogSrc.includes('data-homebrew-detail-tab="rules"'), 'HomebrewCatalogDetailDialog has rules tab');

// 5c. Regression: AbilityEmblem archetype inner octagon uses opaque base surface (no yellow-on-yellow hover washout)
const abilityIconSrc = readFileSync(join(root, 'src/shared/ui/icons/AbilityIcon.tsx'), 'utf8');
assert(
  abilityIconSrc.includes("const innerBaseBg = selected ? 'bg-primary' : locked ? 'bg-muted' : 'bg-secondary';"),
  'AbilityEmblem archetype inner octagon must stay opaque so outer hover gold border never bleeds through',
);
assert(
  !/bg-secondary group-hover:bg-accent\/15/.test(abilityIconSrc),
  'AbilityEmblem must not replace opaque inner bg-secondary with translucent hover bg',
);

// 5d. §11.2 rank tiers, all 25 §11.4 guided profiles & 155/155 vivid appearance descriptions (DE & EN)
const guided = await import('../src/domains/rules/sagatree/abilities/guided-profiles.ts');
const appearances = await import('../src/domains/rules/sagatree/abilities/appearance-descriptions.ts');
assert(guided.SAGATREE_ABILITY_RANK_TIERS.length === 5, 'Expected 5 §11.2 ability rank tiers');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[2].minimumLevel === 9, 'Rank III minLevel 9');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[2].minimumLowerSourceAbilities === 2, 'Rank III minLower 2');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[3].minimumLevel === 13, 'Rank IV minLevel 13');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[3].minimumLowerSourceAbilities === 3, 'Rank IV minLower 3');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[4].minimumLevel === 17, 'Rank V minLevel 17');
assert(guided.SAGATREE_ABILITY_RANK_TIERS[4].minimumLowerSourceAbilities === 4, 'Rank V minLower 4');
assert(guided.SAGATREE_GUIDED_COMBINATIONS.length === 25, 'Expected all 25 §11.4 guided combinations');
assert(guided.getGuidedProfileCombination('kämpfer', 'gebunden')?.titleDe === 'Paktchampion', 'Kämpfer × Gebunden = Paktchampion');
assert(guided.getGuidedProfileCombination('kämpfer', 'mental')?.titleDe === 'Psionischer Duellant', 'Kämpfer × Mental = Psionischer Duellant');
assert(guided.getGuidedProfileCombination('diplomat', 'gebunden')?.titleDe === 'Gesandter', 'Diplomat × Gebunden = Gesandter');
assert(guided.getGuidedProfileCombination('rebell', 'mental')?.titleDe === 'Illusionist / Infiltrator', 'Rebell × Mental = Illusionist / Infiltrator');

const allCoreIds = [
  ...hb.SAGATREE_CORE_CATALOG_V01.fixedCoreAbilities.map((a) => a.id),
  ...hb.SAGATREE_CORE_CATALOG_V01.entries.map((a) => a.id),
];
assert(allCoreIds.length === 155, 'Expected 155 Core ability IDs for appearance coverage');
for (const id of allCoreIds) {
  const de = appearances.getCoreAbilityAppearance(id, 'de');
  const en = appearances.getCoreAbilityAppearance(id, 'en');
  assert(de && de.length >= 40, `Missing vivid DE appearance for ${id}`);
  assert(en && en.length >= 40, `Missing vivid EN appearance for ${id}`);
  assert(!de.includes('unveränderter mechanischer Effekt'), `Boilerplate DE appearance forbidden for ${id}`);
}
assert(
  appearances.getCoreAbilityAppearance('f-break', 'de')?.includes('Schild oder Deckung'),
  'Durchbruch appearance describes breaking shield/cover',
);

// 5e. visualDescription validation (accepts valid, rejects script injection & > 2000 chars)
const withBadVisual = {
  ...pack,
  entries: [
    {
      ...pack.entries[0],
      visualDescription: '<script>alert(1)</script>',
    },
  ],
};
assert(!hb.validateHomebrewPack(withBadVisual).ok, 'visualDescription must reject script tags');
const withLongVisual = {
  ...pack,
  entries: [
    {
      ...pack.entries[0],
      visualDescription: 'x'.repeat(2001),
    },
  ],
};
assert(!hb.validateHomebrewPack(withLongVisual).ok, 'visualDescription must reject > 2000 chars');

// 6. Real SQLite + Hono HTTP security, IDOR, V1 immutability & saga release tests
const work = mkdtempSync(join(tmpdir(), 'hb01-'));
try {
  const boot = persistence.bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert(boot.ok, `SQLite bootstrap failed: ${boot.ok ? '' : boot.error}`);

  // Create dummy world + saga project for GM policy check
  const now = new Date().toISOString();
  boot.db
    .prepare(
      `INSERT INTO worlds (id, owner_user_id, title, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run('world-gm-1', 'user-gm', 'Test World', now);
  boot.db
    .prepare(
      `INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)`,
    )
    .run('proj-gm-1', 'world-gm-1', 'user-gm', 'Test Saga', now, now);
  boot.db
    .prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
       VALUES (?, ?, 'gm', 1, ?)`,
    )
    .run('proj-gm-1', 'user-gm', now);
  boot.db
    .prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
       VALUES (?, ?, 'player', 1, ?)`,
    )
    .run('proj-gm-1', 'user-owner', now);

  const permissions = permissionsMod.createPermissionsPorts(boot.db);
  const rulesets = rulesetsMod.createRulesetPorts({
    db: boot.db,
    authorize: permissions.authorize,
  });

  const actorMap = new Map([
    ['tok-owner', { actorId: 'user-owner', kind: 'remote-account', linkedSoloActorIds: [] }],
    ['tok-stranger', { actorId: 'user-stranger', kind: 'remote-account', linkedSoloActorIds: [] }],
    ['tok-gm', { actorId: 'user-gm', kind: 'remote-account', linkedSoloActorIds: [] }],
    ['tok-ratelimit', { actorId: 'user-ratelimit', kind: 'remote-account', linkedSoloActorIds: [] }],
  ]);

  const fakeIdentity = {
    resolveSoloActor: () => ({ actorId: 'solo-local', kind: 'solo-local' }),
    async resolveRemoteSession(headers) {
      const token = headers.get('x-test-session');
      if (!token || !actorMap.has(token)) {
        return { ok: false, code: 'UNAUTHENTICATED' };
      }
      return { ok: true, actor: actorMap.get(token) };
    },
    linkSoloToRemoteAccount: () => ({ ok: false, code: 'INVALID_LINK_REQUEST' }),
  };

  const app = createAppMod.createHostApi({
    health: { execute: () => ({ ready: true }) },
    ops: { acceptMutations: () => true },
    permissions,
    identity: fakeIdentity,
    transport: {},
    hostMode: 'remote',
    recordPing: () => ({ ok: true }),
    tryAuthorizedProjectTouch: () => ({ ok: true, mutated: false }),
    tryAuthorizedWorldTouch: () => ({ ok: true, mutated: false }),
    rulesets,
  });

  const req = (path, init = {}, token = undefined) => {
    const headers = new Headers(init.headers ?? {});
    if (token) headers.set('x-test-session', token);
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    return app.fetch(new Request(`http://127.0.0.1${path}`, { ...init, headers }));
  };

  // Unauthenticated => 401
  const unauthRes = await req('/api/v1/homebrew/packs');
  assert(unauthRes.status === 401, `Expected 401 unauth, got ${unauthRes.status}`);

  // Owner creates pack (even passing bogus body.role / body.ownerUserId — ignored)
  const createRes = await req(
    '/api/v1/homebrew/packs',
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Geisterjäger',
        rulesetKey: 'sagatree-core',
        entries: pack.entries,
        role: 'admin',
        ownerUserId: 'user-stranger',
      }),
    },
    'tok-owner',
  );
  assert(createRes.status === 201, `Expected 201 create, got ${createRes.status}`);
  const createdJson = await createRes.json();
  const packId = createdJson.pack.publicId;
  assert(createdJson.pack.ownerUserId === 'user-owner', 'ownerUserId strictly bound to session actor');
  assert(packId.startsWith('HB-'), `Expected HB- public id, got ${packId}`);

  // Stranger list MUST be empty (never leak owner's private pack)
  const strangerListRes = await req('/api/v1/homebrew/packs', {}, 'tok-stranger');
  assert(strangerListRes.status === 200, 'stranger list 200');
  assert((await strangerListRes.json()).packs.length === 0, 'private pack not leaked in stranger list');

  // Stranger IDOR blocked on GET / PATCH / DELETE / releases
  assert((await req(`/api/v1/homebrew/packs/${packId}`, {}, 'tok-stranger')).status === 403, 'IDOR GET blocked');
  assert(
    (
      await req(
        `/api/v1/homebrew/packs/${packId}`,
        { method: 'PATCH', body: JSON.stringify({ name: 'Hijacked', role: 'admin' }) },
        'tok-stranger',
      )
    ).status === 403,
    'IDOR PATCH blocked',
  );
  assert((await req(`/api/v1/homebrew/packs/${packId}`, { method: 'DELETE' }, 'tok-stranger')).status === 403, 'IDOR DELETE blocked');
  assert((await req(`/api/v1/homebrew/packs/${packId}/releases`, { method: 'POST', body: '{}' }, 'tok-stranger')).status === 403, 'IDOR release blocked');

  // Invalid pack (eval script) rejected with 400 and no partial insert
  const invalidRes = await req(
    '/api/v1/homebrew/packs',
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Bad Pack',
        entries: [{ ...pack.entries[0], narrativeText: 'eval("x")' }],
      }),
    },
    'tok-owner',
  );
  assert(invalidRes.status === 400, `Expected 400 for invalid script pack, got ${invalidRes.status}`);

  // Regression (Codex P2 5088692077): malformed entry shapes rejected with 400 (no crash)
  const malformedEmptyRes = await req(
    '/api/v1/homebrew/packs',
    {
      method: 'POST',
      body: JSON.stringify({ name: 'Malformed Empty', entries: [{}] }),
    },
    'tok-owner',
  );
  assert(malformedEmptyRes.status === 400, `Expected 400 for empty entry object, got ${malformedEmptyRes.status}`);
  const malformedEmptyBody = await malformedEmptyRes.json();
  assert(
    JSON.stringify(malformedEmptyBody).includes('malformed_entry_shape'),
    `Expected malformed_entry_shape issue, got ${JSON.stringify(malformedEmptyBody)}`,
  );

  const malformedGatesRes = await req(
    '/api/v1/homebrew/packs',
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Malformed Gates',
        entries: [{ ...pack.entries[0], gates: null }],
      }),
    },
    'tok-owner',
  );
  assert(malformedGatesRes.status === 400, `Expected 400 for gates=null, got ${malformedGatesRes.status}`);
  const malformedGatesBody = await malformedGatesRes.json();
  assert(
    JSON.stringify(malformedGatesBody).includes('malformed_entry_shape'),
    `Expected malformed_entry_shape for gates=null, got ${JSON.stringify(malformedGatesBody)}`,
  );

  // Release V1
  const rel1Res = await req(
    `/api/v1/homebrew/packs/${packId}/releases`,
    { method: 'POST', body: JSON.stringify({ releaseNotes: 'Initial V1' }) },
    'tok-owner',
  );
  assert(rel1Res.status === 201, `Expected 201 V1 release, got ${rel1Res.status}`);
  const rel1 = (await rel1Res.json()).release;
  assert(rel1.version === 1, 'V1 version is 1');

  // Update draft to V2 content (rename Wolfsbiss) -> V1 MUST remain immutable
  const patchRes = await req(
    `/api/v1/homebrew/packs/${packId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        expectedDraftVersion: 1,
        entries: pack.entries.map((entry, idx) => (idx === 0 ? { ...entry, name: 'Wolfsbiss V2' } : entry)),
      }),
    },
    'tok-owner',
  );
  assert(patchRes.status === 200, `Expected 200 draft patch, got ${patchRes.status}`);

  // Stale optimistic concurrency version => 409
  const conflictRes = await req(
    `/api/v1/homebrew/packs/${packId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ expectedDraftVersion: 1, name: 'Stale' }),
    },
    'tok-owner',
  );
  assert(conflictRes.status === 409, `Expected 409 stale draft conflict, got ${conflictRes.status}`);

  // Verify V1 still untouched
  const getV1 = await (await req(`/api/v1/homebrew/packs/${packId}/releases/1`, {}, 'tok-owner')).json();
  assert(getV1.release.entries[0].name === 'Wolfsbiss', 'V1 remained immutable after draft edit');

  // Release V2
  const rel2Res = await req(
    `/api/v1/homebrew/packs/${packId}/releases`,
    { method: 'POST', body: JSON.stringify({ releaseNotes: 'V2' }) },
    'tok-owner',
  );
  assert(rel2Res.status === 201 && (await rel2Res.json()).release.version === 2, 'V2 released');

  // Regression (Codex P1 5088692068): pack owner cannot propose to a foreign/nonexistent saga
  const foreignPropRes = await req(
    `/api/v1/homebrew/sagas/proj-foreign/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 1, status: 'proposed' }) },
    'tok-owner',
  );
  assert(foreignPropRes.status === 403, `Expected 403 for foreign saga propose, got ${foreignPropRes.status}`);

  // Owner (player member of proj-gm-1) proposes V1 to saga; stranger cannot approve; GM approves V1
  const propRes = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 1, status: 'proposed' }) },
    'tok-owner',
  );
  assert(propRes.status === 200, `Expected 200 propose, got ${propRes.status}`);

  const fakeApprove = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 1, status: 'approved', role: 'gm' }) },
    'tok-stranger',
  );
  assert(fakeApprove.status === 403, 'Non-GM with claimed role=gm cannot approve');

  const gmApproveV1 = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 1, status: 'approved' }) },
    'tok-gm',
  );
  assert(gmApproveV1.status === 200 && (await gmApproveV1.json()).sagaRelease.releaseVersion === 1, 'GM approved V1');

  // Regression (Codex P1 5088692068): non-GM pack owner cannot reset an approved binding back to proposed
  const resetApprovedRes = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 2, status: 'proposed' }) },
    'tok-owner',
  );
  assert(resetApprovedRes.status === 409, `Expected 409 when non-GM proposes over approved binding, got ${resetApprovedRes.status}`);

  // Saga release list: stranger MUST get 403; GM gets 200
  const strangerSagaList = await req(`/api/v1/homebrew/sagas/proj-gm-1/releases`, {}, 'tok-stranger');
  assert(strangerSagaList.status === 403, `Expected 403 for stranger saga releases list, got ${strangerSagaList.status}`);
  const gmSagaList = await req(`/api/v1/homebrew/sagas/proj-gm-1/releases`, {}, 'tok-gm');
  assert(gmSagaList.status === 200 && (await gmSagaList.json()).sagaReleases.length === 1, 'GM lists saga releases');

  // Explicit upgrade V1 -> V2
  const gmUpgradeV2 = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 2, status: 'approved' }) },
    'tok-gm',
  );
  assert(gmUpgradeV2.status === 200 && (await gmUpgradeV2.json()).sagaRelease.releaseVersion === 2, 'GM upgraded V1 -> V2');

  // Explicit rollback V2 -> V1
  const gmRollbackV1 = await req(
    `/api/v1/homebrew/sagas/proj-gm-1/releases`,
    { method: 'POST', body: JSON.stringify({ packId, releaseVersion: 1, status: 'approved' }) },
    'tok-gm',
  );
  assert(gmRollbackV1.status === 200 && (await gmRollbackV1.json()).sagaRelease.releaseVersion === 1, 'GM rollback V2 -> V1 allowed');

  // Rate limit: >60 writes/min returns 429 on dedicated actor
  let saw429 = false;
  for (let i = 0; i < 65; i += 1) {
    const rlRes = await req(
      '/api/v1/homebrew/packs',
      { method: 'POST', body: JSON.stringify({ name: `RL ${i}`, entries: [] }) },
      'tok-ratelimit',
    );
    if (rlRes.status === 429) {
      saw429 = true;
      break;
    }
  }
  assert(saw429, 'Write rate limit returns 429 after >60 writes/min');

  // Host preview-roll matches domain preview
  const hostPreviewRes = await req(
    `/api/v1/homebrew/packs/${packId}/preview-roll`,
    {
      method: 'POST',
      body: JSON.stringify({
        entryId: hb.GEISTERJAEGER_IDS.wolfsbiss,
        characterId: 'mira-lvl6',
        worldProfileId: 'fantasy',
        d20Natural: 9,
      }),
    },
    'tok-owner',
  );
  assert(hostPreviewRes.status === 200, 'host preview-roll 200');
  const hostPreview = (await hostPreviewRes.json()).preview;
  assert(hostPreview.roll.total === 14 && hostPreview.roll.grade === 'success', 'host preview-roll matches domain');

  console.log('HB-01..HB-03 Homebrew Editor self-test: PASS (domain + 150/450/75 catalog + Geisterjäger + SQLite/HTTP security + V1 immutability + rollback)');
} finally {
  rmSync(work, { recursive: true, force: true });
}
