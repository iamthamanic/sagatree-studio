#!/usr/bin/env node
/**
 * aiberto-idempotency.self-test — create replay + conflict (Phase 4).
 * Location: scripts/aiberto-idempotency.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const toolsUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-tools/index.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const {
  createAibertoToolsUseCases,
  createMemoryAibertoIdempotencyStore,
  hashAibertoToolPayload,
} = await import(toolsUrl);

assert(
  hashAibertoToolPayload({ name: 'A', idempotencyKey: 'k1' }) ===
    hashAibertoToolPayload({ name: 'A', idempotencyKey: 'k2' }),
  'idempotencyKey excluded from hash',
);
assert(
  hashAibertoToolPayload({ name: 'A' }) !== hashAibertoToolPayload({ name: 'B' }),
  'different payload different hash',
);

let createCalls = 0;
const created = {
  id: 'uuid-1',
  publicId: 'CH-AAAAA',
  name: 'Kamara',
  characterType: 'pc',
  sheetStatus: 'draft',
  level: 1,
  description: '',
  updatedAt: '2026-01-01T00:00:00.000Z',
  sheet: { skills: { athletics: 2 }, attributes: { str: 12 } },
};

const tools = createAibertoToolsUseCases({
  envGet: () => '1',
  authorize: () => ({ allow: true, reason: 'test' }),
  authorizeWorldRead: () => ({ allow: true, reason: 'test' }),
  idempotencyStore: createMemoryAibertoIdempotencyStore(),
  budgetPerMinute: 60,
  character: {
    createOwnedCharacter: () => {
      createCalls += 1;
      return { ok: true, value: created };
    },
    getOwnedCharacter: () => ({ ok: true, value: created }),
    updateOwnedCharacter: () => ({ ok: true, value: created }),
    listOwnedCharacters: () => ({ ok: true, value: [created] }),
  },
  inventory: {},
  world: { read: { listOwnedWorlds: () => ({ ok: true, value: [] }) } },
  project: null,
  session: null,
  npcCreature: null,
  look: null,
});

const actor = { kind: 'solo-local', actorId: 'solo-idem' };

const first = await tools.invoke(actor, {
  toolId: 'character.create',
  args: { name: 'Kamara', idempotencyKey: 'create-kamara-1' },
});
assert(first.status === 'ok', 'first create ok');
assert(createCalls === 1, 'one create');
assert(first.data?.character?.skills?.athletics === 2, 'sheet skills in DTO');

const replay = await tools.invoke(actor, {
  toolId: 'character.create',
  args: { name: 'Kamara', idempotencyKey: 'create-kamara-1' },
});
assert(replay.status === 'ok', 'replay ok');
assert(createCalls === 1, 'no second create on replay');
assert(replay.data?.character?.publicId === 'CH-AAAAA', 'same publicId');

const conflict = await tools.invoke(actor, {
  toolId: 'character.create',
  args: { name: 'Other', idempotencyKey: 'create-kamara-1' },
});
assert(conflict.status === 'error', 'conflict is error');
assert(conflict.code === 'IDEMPOTENCY_CONFLICT', 'conflict code');
assert(createCalls === 1, 'conflict does not create');

const invalid = await tools.invoke(actor, {
  toolId: 'character.create',
  args: { name: '' },
});
assert(invalid.status === 'error' && invalid.code === 'INVALID_ARGS', 'zod rejects empty name');

console.log('aiberto-idempotency.self-test: PASS');
