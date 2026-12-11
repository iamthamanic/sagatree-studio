#!/usr/bin/env node
/**
 * aiberto-registry-fe-sync.self-test — host registry IDs must match FE catalog (Phase 2).
 * Location: scripts/aiberto-registry-fe-sync.self-test.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;
const regUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-tools/registry.ts'),
).href;
const metaUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-tools/registry-meta.ts'),
).href;
const schemasUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-tools/schemas.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const { AIBERTO_TOOL_IDS, AIBERTO_TOOL_REGISTRY } = await import(regUrl);
const { AIBERTO_TOOL_META } = await import(metaUrl);
const { AIBERTO_TOOL_INPUT_SCHEMAS, validateAibertoToolArgs } = await import(schemasUrl);

const catalogSrc = readFileSync(
  join(root, 'src/app/ai-assistant/aiberto-tool-catalog.ts'),
  'utf8',
);

for (const id of AIBERTO_TOOL_IDS) {
  assert(catalogSrc.includes(`'${id}'`) || catalogSrc.includes(`"${id}"`), `FE catalog has ${id}`);
  assert(AIBERTO_TOOL_META[id], `meta for ${id}`);
  assert(AIBERTO_TOOL_INPUT_SCHEMAS[id], `schema for ${id}`);
}

assert(
  AIBERTO_TOOL_REGISTRY.length === AIBERTO_TOOL_IDS.length,
  'registry length matches ids',
);

const bad = validateAibertoToolArgs('character.create', { name: 12 });
assert(!bad.ok, 'schema rejects bad create');
const good = validateAibertoToolArgs('character.create', {
  name: 'X',
  idempotencyKey: 'k',
});
assert(good.ok, 'schema accepts create');

console.log('aiberto-registry-fe-sync.self-test: PASS');
