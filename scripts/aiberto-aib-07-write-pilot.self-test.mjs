#!/usr/bin/env node
/**
 * AIB-07 self-test (#1130) — Confirmed write tools: inventory.add pilot.
 * Location: scripts/aiberto-aib-07-write-pilot.self-test.mjs
 *
 * Tests real SQLite migrations (incl. 0041), real Inventory/Character ports, and Hono HTTP routes:
 * - Write flag + allowlist default OFF (fail-closed)
 * - SCN-014: no write via invoke() or unconfirmed proposal
 * - Happy path: propose -> confirm adds item (notes in state.note) + 90-day metadata-only audit
 * - SCN-016: idempotent retry with matching idempotencyKey; reject different/missing/oversized key
 * - SCN-015: STALE_REVISION after intervening inventory mutation; FORBIDDEN on cross-owner / session mismatch
 * - H-1 regression: cross-owner confirm audit log never leaks victim proposalId/toolId
 * - M-1 regression: foreign vs missing definition 403 messages are byte-identical
 * - At-rest hashing: nonce & idempotencyKey are NOT stored plaintext in aiberto_write_proposals
 * - Inventory v2 compliance: stackLimit enforced, container initializes containers[instanceId]
 * - Corrupt inventory_json fails closed (never overwritten)
 * - Atomic rollback via afterUpdateUnderLock when proposal was already dismissed
 * - Cross-origin CSRF on confirm -> 403
 * - Expired proposal (> 15 min) -> 410 PROPOSAL_EXPIRED
 * - dismissProposal: flag-off 503, cross-owner 403, double-dismiss 409
 * - Audit log hygiene + 90-day retention + purgeExpiredAudit + purgeExpiredProposals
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

console.log('AIB-07: static UI + DS + security checks…');
const cardSrc = readFileSync(
  join(root, 'src/app/ai-assistant/AibertoWriteConfirmationCard.tsx'),
  'utf8',
);
check(cardSrc.includes('data-aiberto-write-card'), 'confirmation card marker');
check(cardSrc.includes('data-aiberto-proposal-confirm'), 'confirm button marker');
check(cardSrc.includes('data-aiberto-proposal-dismiss'), 'dismiss button marker');
check(cardSrc.includes('min-h-11'), '44px touch targets on confirmation card');
check(cardSrc.includes('break-words'), 'no truncation of human review preview');
check(cardSrc.includes('motion-reduce:animate-none'), 'reduced motion spinner');
check(cardSrc.includes('aria-busy={isSubmitting}'), 'aria-busy on confirm button');
check(!cardSrc.includes('dangerouslySetInnerHTML'), 'no HTML injection');
check(!/lucide-react/.test(cardSrc), 'no lucide-react');
const cardCodeOnly = cardSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
check(!/#[0-9a-fA-F]{3,8}\b/.test(cardCodeOnly), 'no hardcoded hex colors');
check(!/\bas any\b|@ts-ignore/.test(cardSrc), 'no as any / @ts-ignore');

const flagsSrc = readFileSync(join(root, 'src/app/ai-assistant/aiberto-flags.ts'), 'utf8');
check(flagsSrc.includes('VITE_AIBERTO_TOOLS_WRITE_ENABLED'), 'FE write flag present');
check(
  /isAibertoToolsWriteEnabled[\s\S]*false\)/.test(flagsSrc),
  'FE write flag defaults to false',
);

const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createCharacterPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/character/index.ts')).href
);
const { createInventoryPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/inventory/index.ts')).href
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
const {
  createAibertoToolsUseCases,
  isAibertoToolsWriteEnabled,
  resolveAibertoWriteAllowlist,
  AIBERTO_PROPOSAL_TTL_MS,
  AIBERTO_AUDIT_RETENTION_DAYS,
} = await import(pathToFileURL(join(root, 'server/src/application/aiberto-tools/index.ts')).href);
const { createSqliteAibertoWriteProposalStore } = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-tools/write-proposals.ts')).href
);
const { mountAiHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/ai-routes.ts')).href
);

check(isAibertoToolsWriteEnabled(() => undefined) === false, 'write flag default off');
check(resolveAibertoWriteAllowlist(() => undefined).size === 0, 'write allowlist default empty');
check(AIBERTO_PROPOSAL_TTL_MS === 15 * 60 * 1000, 'proposal TTL is 15 min');
check(AIBERTO_AUDIT_RETENTION_DAYS === 90, 'audit retention is 90 days');

const work = mkdtempSync(join(tmpdir(), 'aib-07-write-pilot-'));
let db = null;

try {
  mkdirSync(work, { recursive: true });
  const boot = bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  check(boot.ok, `bootstrap persistence: ${boot.ok ? '' : boot.error}`);
  db = boot.db;

  const ownerId = '11111111-1111-4111-8111-111111111111';
  const strangerId = '22222222-2222-4222-8222-222222222222';
  const ownerActor = {
    kind: 'remote-account',
    actorId: ownerId,
    sessionId: 'sess-owner',
    email: 'owner@local.test',
    linkedSoloActorIds: [],
  };
  const ownerOtherSession = {
    kind: 'remote-account',
    actorId: ownerId,
    sessionId: 'sess-owner-2',
    email: 'owner@local.test',
    linkedSoloActorIds: [],
  };
  const strangerActor = {
    kind: 'remote-account',
    actorId: strangerId,
    sessionId: 'sess-stranger',
    email: 'stranger@local.test',
    linkedSoloActorIds: [],
  };

  const permissions = createPermissionsPorts(db);
  const world = createWorldPorts({
    authorize: (op, a, r) => permissions.authorize(op, a, r),
    store: createSqliteWorldReadStore(db),
    writeStore: createSqliteWorldWriteStore(db),
    db,
  });
  const character = createCharacterPorts(db);
  const inventory = createInventoryPorts({
    db,
    world: { canReadWorldProfile: () => false, canEditWorldProfile: () => false },
    character: {
      getOwned: (actorId, characterId) =>
        character.getOwnedInventoryColumns(actorId, characterId),
      putOwned: (actorId, characterId, json, ver, updatedAt, revalidate, afterUpdate) =>
        character.putOwnedInventoryColumns(
          actorId,
          characterId,
          json,
          ver,
          updatedAt,
          revalidate,
          afterUpdate,
        ),
    },
  });

  const pc = character.seedPcForTests({
    ownerUserId: ownerId,
    name: 'Aldric',
    sheetStatus: 'complete',
  });
  const stackableItem = inventory.seedStandardDefinitionForTests({
    name: 'Heiltrank',
    payload: { type: 'consumable', load: 0, cost: 1, stackLimit: 5 },
  });
  const singleSword = inventory.seedStandardDefinitionForTests({
    name: 'Eisenschwert',
    payload: { type: 'weapon', load: 1, cost: 2 },
  });
  const backpack = inventory.seedStandardDefinitionForTests({
    name: 'Rucksack',
    payload: { type: 'container', load: 1, cost: 2, containerCapacity: 8 },
  });
  const privateItemRes = inventory.createDefinition(strangerId, {
    name: 'Geheimdolch',
    origin: 'personal',
    payload: { type: 'weapon', load: 1, cost: 3 },
  });
  check(privateItemRes.ok, 'seed private item for stranger');
  const strangerItem = privateItemRes.value;

  let currentNowMs = Date.parse('2026-12-23T20:00:00.000Z');
  const envMap = new Map();
  const proposalStore = createSqliteAibertoWriteProposalStore(db);
  const tools = createAibertoToolsUseCases({
    envGet: (k) => envMap.get(k),
    authorize: (a) => permissions.authorize('aiberto.tools', a, {}),
    authorizeWorldRead: (a, r) => permissions.authorize('world.read', a, r),
    character,
    inventory,
    world,
    session: null,
    db,
    proposalStore,
    now: () => new Date(currentNowMs),
    budgetPerMinute: 60,
  });

  // Fail-closed check when neither db nor proposalStore is provided
  const noStoreTools = createAibertoToolsUseCases({
    envGet: () => '1',
    authorize: () => ({ allow: true, reason: 'ok' }),
    authorizeWorldRead: () => ({ allow: true, reason: 'ok' }),
    character,
    inventory,
    world,
    session: null,
  });
  const noStoreRes = await noStoreTools.propose(ownerActor, {
    toolId: 'inventory.add',
    args: { characterId: pc.id, definitionId: stackableItem.id, quantity: 1 },
  });
  check(noStoreRes.status === 'error' && noStoreRes.httpStatus === 503, 'missing store fails closed 503');

  const app = new Hono();
  mountAiHttpRoutes(app, {
    identity: {
      resolveSoloActor: () => ({ kind: 'solo-local', actorId: ownerId }),
      resolveRemoteSession: async (headers) => {
        const origin = headers.get('origin');
        if (origin && origin !== 'http://localhost') {
          return { ok: false, code: 'ORIGIN_DENIED' };
        }
        const who = headers.get('x-test-actor');
        if (who === 'owner') return { ok: true, actor: ownerActor };
        if (who === 'owner2') return { ok: true, actor: ownerOtherSession };
        if (who === 'stranger') return { ok: true, actor: strangerActor };
        return { ok: false, code: 'UNAUTHENTICATED' };
      },
      linkSoloToRemoteAccount: () => ({ ok: false, error: 'unsupported' }),
    },
    hostMode: 'remote',
    credentials: {
      list: async () => ({ ok: false, status: 503, error: 'unused' }),
      upsert: async () => ({ ok: false, status: 503, error: 'unused' }),
      refresh: async () => ({ ok: false, status: 503, error: 'unused' }),
      delete: async () => ({ ok: false, status: 503, error: 'unused' }),
      listModels: async () => ({ ok: false, status: 503, error: 'unused' }),
    },
    ollama: {
      get: async () => ({ ok: false, status: 503, error: 'unused' }),
      upsert: async () => ({ ok: false, status: 503, error: 'unused' }),
      test: async () => ({ ok: false, status: 503, error: 'unused' }),
      listModels: async () => ({ ok: false, status: 503, error: 'unused' }),
      clear: async () => ({ ok: false, status: 503, error: 'unused' }),
    },
    aibertoTools: tools,
  });

  const post = (path, body, extraHeaders = {}) =>
    app.request(`http://localhost${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: 'localhost',
        Origin: 'http://localhost',
        'x-test-actor': 'owner',
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    });

  console.log('AIB-07: default-off flag + allowlist checks…');
  envMap.set('AIBERTO_TOOLS_READ_ENABLED', '1');
  const capsOff = await app.request('http://localhost/api/v1/ai/aiberto-tools/capabilities', {
    headers: { Host: 'localhost', 'x-test-actor': 'owner' },
  });
  check(!(await capsOff.json()).tools.some((t) => t.id === 'inventory.add'), 'write tool hidden when flag off');
  check(
    (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: stackableItem.id, quantity: 1 },
      })
    ).status === 503,
    'propose flag off -> 503',
  );
  check(
    (await post('/api/v1/ai/aiberto-tools/proposals/x/dismiss', {})).status === 503,
    'dismiss flag off -> 503',
  );

  envMap.set('AIBERTO_TOOLS_WRITE_ENABLED', '1');
  check(
    (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: stackableItem.id, quantity: 1 },
      })
    ).status === 403,
    'empty allowlist -> 403 TOOL_NOT_ALLOWLISTED',
  );

  envMap.set('AIBERTO_TOOLS_WRITE_ALLOWLIST', 'inventory.add');
  const capsOn = await app.request('http://localhost/api/v1/ai/aiberto-tools/capabilities', {
    headers: { Host: 'localhost', 'x-test-actor': 'owner' },
  });
  check((await capsOn.json()).tools.some((t) => t.id === 'inventory.add'), 'inventory.add advertised when enabled');

  console.log('AIB-07: SCN-014 + M-1 parity + stackLimit…');
  const directInvoke = await post('/api/v1/ai/aiberto-tools/invoke', {
    toolId: 'inventory.add',
    args: { characterId: pc.id, definitionId: stackableItem.id, quantity: 1, autoConfirm: true },
  });
  check(directInvoke.status === 409 && (await directInvoke.json()).code === 'CONFIRMATION_REQUIRED', 'direct invoke blocked');

  const foreignDefRes = await post('/api/v1/ai/aiberto-tools/proposals', {
    toolId: 'inventory.add',
    args: { characterId: pc.id, definitionId: strangerItem.id, quantity: 1 },
  });
  const missingDefRes = await post('/api/v1/ai/aiberto-tools/proposals', {
    toolId: 'inventory.add',
    args: { characterId: pc.id, definitionId: 'non-existent-def-id', quantity: 1 },
  });
  const foreignDefJson = await foreignDefRes.json();
  const missingDefJson = await missingDefRes.json();
  check(
    foreignDefRes.status === 403 &&
      missingDefRes.status === 403 &&
      foreignDefJson.message === missingDefJson.message,
    'M-1: foreign vs missing definition 403 messages are byte-identical',
  );

  const overStackRes = await post('/api/v1/ai/aiberto-tools/proposals', {
    toolId: 'inventory.add',
    args: { characterId: pc.id, definitionId: singleSword.id, quantity: 3 },
  });
  check(overStackRes.status === 400, 'non-stackable item quantity 3 -> 400 INVALID_ARGS');

  const propRes = await post('/api/v1/ai/aiberto-tools/proposals', {
    toolId: 'inventory.add',
    args: {
      characterId: pc.id,
      definitionId: stackableItem.id,
      quantity: 2,
      notes: 'Geschmiedet im Tal',
      ownerUserId: strangerId,
      autoConfirm: true,
    },
  });
  check(propRes.status === 201, `propose returns 201 (got ${propRes.status})`);
  const { proposal } = await propRes.json();

  // At-rest check: plaintext nonce NOT in DB
  const rawRow = db
    .prepare(`SELECT * FROM aiberto_write_proposals WHERE id = ?`)
    .get(proposal.proposalId);
  check(!JSON.stringify(rawRow).includes(proposal.nonce), 'plaintext nonce NOT persisted in SQLite');
  check(rawRow.session_id === 'sess-owner', 'session_id bound on proposal');

  // SCN-014: zero items written before confirm
  check(
    Object.keys(inventory.getOwnedInventory(ownerId, pc.id).value?.inventory?.instances ?? {}).length === 0,
    'SCN-014: zero items before explicit confirm',
  );

  // H-1: Cross-owner confirm denied AND attacker audit log leaks NO victim proposalId/toolId
  const strangerConfirm = await post(
    `/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`,
    { nonce: proposal.nonce, argsHash: proposal.argsHash, expectedRevision: proposal.expectedRevision },
    { 'x-test-actor': 'stranger' },
  );
  check(strangerConfirm.status === 403, 'cross-owner confirm -> 403');
  const strangerAudit = tools.listAuditForActor(strangerActor, 10);
  check(
    strangerAudit.length === 1 &&
      strangerAudit[0].proposalId === null &&
      strangerAudit[0].toolId === 'unknown',
    'H-1: attacker audit log leaks zero victim proposalId/toolId',
  );

  // Session binding check (same ownerId, different sessionId)
  const otherSessionConfirm = await post(
    `/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`,
    { nonce: proposal.nonce, argsHash: proposal.argsHash, expectedRevision: proposal.expectedRevision },
    { 'x-test-actor': 'owner2' },
  );
  check(otherSessionConfirm.status === 403, 'session_id mismatch -> 403 FORBIDDEN');

  // Cross-origin CSRF denied
  check(
    (
      await post(
        `/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`,
        { nonce: proposal.nonce, argsHash: proposal.argsHash, expectedRevision: proposal.expectedRevision },
        { Origin: 'https://evil.example' },
      )
    ).status === 403,
    'cross-origin CSRF -> 403',
  );

  // Oversized idempotencyKey rejected (no silent truncation)
  check(
    (
      await post(`/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`, {
        nonce: proposal.nonce,
        argsHash: proposal.argsHash,
        expectedRevision: proposal.expectedRevision,
        idempotencyKey: 'k'.repeat(129),
      })
    ).status === 400,
    'oversized idempotencyKey -> 400 INVALID_ARGS',
  );

  console.log('AIB-07: happy path confirm + state.note + SCN-016 replay…');
  const confirmKey = 'idem-key-secret-1';
  const confirmRes = await post(
    `/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`,
    {
      nonce: proposal.nonce,
      argsHash: proposal.argsHash,
      expectedRevision: proposal.expectedRevision,
      idempotencyKey: confirmKey,
    },
  );
  check(confirmRes.status === 200, `confirm returns 200 (got ${confirmRes.status})`);
  const confirmJson = await confirmRes.json();
  check(confirmJson.idempotentReplay === false && confirmJson.data.quantity === 2, 'confirm applied');

  // Plaintext idempotencyKey NOT persisted in SQLite
  const rawAfter = db
    .prepare(`SELECT * FROM aiberto_write_proposals WHERE id = ?`)
    .get(proposal.proposalId);
  check(!JSON.stringify(rawAfter).includes(confirmKey), 'plaintext idempotencyKey NOT persisted in SQLite');

  const invInstances = Object.values(inventory.getOwnedInventory(ownerId, pc.id).value.inventory.instances);
  check(
    invInstances.length === 1 &&
      invInstances[0].state?.note === 'Geschmiedet im Tal' &&
      !('notes' in invInstances[0]),
    'Inventory v2: notes stored under instance.state.note',
  );

  // Idempotent replay succeeds EVEN AFTER allowlist is temporarily removed
  envMap.delete('AIBERTO_TOOLS_WRITE_ALLOWLIST');
  const replayOk = await post(
    `/api/v1/ai/aiberto-tools/proposals/${proposal.proposalId}/confirm`,
    {
      nonce: proposal.nonce,
      argsHash: proposal.argsHash,
      expectedRevision: proposal.expectedRevision,
      idempotencyKey: confirmKey,
    },
  );
  check(replayOk.status === 200 && (await replayOk.json()).idempotentReplay === true, 'SCN-016 replay works after allowlist revoke');
  envMap.set('AIBERTO_TOOLS_WRITE_ALLOWLIST', 'inventory.add');

  // Container item initializes containers[instanceId]
  console.log('AIB-07: container init + SCN-015 + corrupt JSON fail-closed…');
  const bagProp = (
    await (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: backpack.id, quantity: 1 },
      })
    ).json()
  ).proposal;
  const bagConfirm = await post(`/api/v1/ai/aiberto-tools/proposals/${bagProp.proposalId}/confirm`, {
    nonce: bagProp.nonce,
    argsHash: bagProp.argsHash,
    expectedRevision: bagProp.expectedRevision,
  });
  check(bagConfirm.status === 200, 'container confirm 200');
  const bagData = (await bagConfirm.json()).data;
  const afterBagInv = inventory.getOwnedInventory(ownerId, pc.id).value.inventory;
  check(
    Array.isArray(afterBagInv.containers?.[bagData.instanceId]) &&
      afterBagInv.containers[bagData.instanceId].length === 8,
    'container initializes capacity array in containers[instanceId]',
  );

  // STALE_REVISION after intervening write
  const staleProp = (
    await (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: singleSword.id, quantity: 1 },
      })
    ).json()
  ).proposal;
  const curState = structuredClone(inventory.getOwnedInventory(ownerId, pc.id).value.inventory);
  curState.equipment = { mainHand: null };
  check(inventory.putOwnedInventory(ownerId, pc.id, curState).ok, 'intervening write');
  const staleRes = await post(`/api/v1/ai/aiberto-tools/proposals/${staleProp.proposalId}/confirm`, {
    nonce: staleProp.nonce,
    argsHash: staleProp.argsHash,
    expectedRevision: staleProp.expectedRevision,
  });
  check(staleRes.status === 409 && (await staleRes.json()).code === 'STALE_REVISION', 'SCN-015 STALE_REVISION');

  // Corrupt inventory_json fails closed on propose (never silently overwritten)
  const corruptPc = character.seedPcForTests({
    ownerUserId: ownerId,
    name: 'CorruptPc',
    sheetStatus: 'complete',
  });
  db.prepare(`UPDATE characters SET inventory_json = '{not-valid-json' WHERE id = ?`).run(corruptPc.id);
  const corruptProp = await post('/api/v1/ai/aiberto-tools/proposals', {
    toolId: 'inventory.add',
    args: { characterId: corruptPc.id, definitionId: singleSword.id, quantity: 1 },
  });
  check(corruptProp.status === 409, 'corrupt inventory_json fails closed on propose (409)');

  // Expired TTL (> 15 min)
  const expProp = (
    await (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: singleSword.id, quantity: 1 },
      })
    ).json()
  ).proposal;
  currentNowMs += 15 * 60 * 1000 + 1;
  check(
    (
      await post(`/api/v1/ai/aiberto-tools/proposals/${expProp.proposalId}/confirm`, {
        nonce: expProp.nonce,
        argsHash: expProp.argsHash,
        expectedRevision: expProp.expectedRevision,
      })
    ).status === 410,
    'expired proposal -> 410 PROPOSAL_EXPIRED',
  );

  // Dismiss cross-owner / happy / double-dismiss
  const disProp = (
    await (
      await post('/api/v1/ai/aiberto-tools/proposals', {
        toolId: 'inventory.add',
        args: { characterId: pc.id, definitionId: singleSword.id, quantity: 1 },
      })
    ).json()
  ).proposal;
  check(
    (await post(`/api/v1/ai/aiberto-tools/proposals/${disProp.proposalId}/dismiss`, {}, { 'x-test-actor': 'stranger' })).status === 403,
    'dismiss cross-owner -> 403',
  );
  check(
    (await post(`/api/v1/ai/aiberto-tools/proposals/${disProp.proposalId}/dismiss`, {})).status === 200,
    'dismiss happy -> 200',
  );
  check(
    (await post(`/api/v1/ai/aiberto-tools/proposals/${disProp.proposalId}/dismiss`, {})).status === 409,
    'double dismiss -> 409',
  );

  // Atomic rollback via afterUpdateUnderLock when proposal cannot transition
  const rollbackPc = character.seedPcForTests({
    ownerUserId: ownerId,
    name: 'RollbackPc',
    sheetStatus: 'complete',
  });
  const beforeRollbackJson = db
    .prepare(`SELECT inventory_json FROM characters WHERE id = ?`)
    .get(rollbackPc.id).inventory_json;
  const rollbackAttempt = inventory.putOwnedInventory(
    ownerId,
    rollbackPc.id,
    {
      schemaVersion: 1,
      instances: {},
      containers: {},
      equipment: {},
      baseSlots: Array.from({ length: 20 }, () => null),
      quickSlots: Array.from({ length: 4 }, () => null),
      legacyOverflow: [],
    },
    {
      afterUpdateUnderLock: () => ({ ok: false, error: 'proposal-already-consumed' }),
    },
  );
  check(!rollbackAttempt.ok && rollbackAttempt.error === 'proposal-already-consumed', 'afterUpdateUnderLock rejects commit');
  const afterRollbackJson = db
    .prepare(`SELECT inventory_json FROM characters WHERE id = ?`)
    .get(rollbackPc.id).inventory_json;
  check(afterRollbackJson === beforeRollbackJson, 'inventory UPDATE rolled back atomically');

  console.log('AIB-07: audit log hygiene + retention purge…');
  const auditRows = tools.listAuditForActor(ownerActor, 100);
  check(auditRows.length >= 6, 'audit rows recorded');
  const serializedAudit = JSON.stringify(auditRows);
  check(!serializedAudit.includes('Geschmiedet im Tal'), 'audit stores zero free-text notes');
  check(!serializedAudit.includes(proposal.nonce), 'audit stores zero nonces');
  for (const row of auditRows) {
    const deltaDays = (Date.parse(row.retainUntil) - Date.parse(row.createdAt)) / (24 * 60 * 60 * 1000);
    check(Math.abs(deltaDays - 90) < 0.01, 'audit retainUntil is +90 days');
  }
  const purgedAudit = proposalStore.purgeExpiredAudit(
    new Date(currentNowMs + 91 * 24 * 60 * 60 * 1000).toISOString(),
  );
  check(purgedAudit >= 1, 'purgeExpiredAudit actually deletes expired audit rows');
  const purgedProposals = proposalStore.purgeExpiredProposals(
    new Date(currentNowMs + 2 * 24 * 60 * 60 * 1000).toISOString(),
  );
  check(purgedProposals >= 1, 'purgeExpiredProposals actually deletes expired proposals');

  console.log('AIB-07 write-pilot self-test passed.');
} finally {
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  rmSync(work, { recursive: true, force: true });
}
