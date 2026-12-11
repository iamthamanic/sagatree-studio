#!/usr/bin/env node
/**
 * aiberto-mcp-ui-shield.self-test — activity store + mascot shield chain (no fake chat).
 * Location: scripts/aiberto-mcp-ui-shield.self-test.mjs
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const runtimeMod = await import(
  pathToFileURL(join(root, 'src/app/ai-assistant/mascot/aiberto-runtime.ts')).href
);
const storeMod = await import(
  pathToFileURL(join(root, 'src/app/ai-assistant/aiberto-mcp-activity-store.ts')).href
);

// Reset baseline.
runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 0, configured: true, lastStatus: null });
storeMod.replaceAibertoMcpActivity([], 0);

assert(runtimeMod.getAibertoMcpShieldVisible() === false, 'shield off initially');

runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 1, configured: true });
assert(runtimeMod.getAibertoMotionMode() === 'mcp-active', 'mode mcp-active');
assert(runtimeMod.getAibertoMcpShieldVisible() === true, 'shield on while active');

const event = {
  eventId: 'e-ui-1',
  runId: 'run-ui-1',
  ownerUserId: 'solo-1',
  connectionId: 'c1',
  claimedClientType: 'cursor',
  displayName: 'Cursor',
  transport: 'stdio',
  toolId: 'character.list',
  status: 'running',
  entityRefs: [],
  summary: null,
  errorCode: null,
  approvalStatus: null,
  startedAt: new Date().toISOString(),
  endedAt: null,
  durationMs: null,
};

storeMod.upsertAibertoMcpActivityEvent(event);
assert(storeMod.getAibertoMcpActiveExternalOps() === 1, 'store active ops');
storeMod.upsertAibertoMcpActivityEvent(event); // remount/duplicate id
assert(storeMod.getAibertoMcpActivityEvents().length === 1, 'no duplicate event ids');

storeMod.upsertAibertoMcpActivityEvent({
  ...event,
  status: 'ok',
  endedAt: new Date().toISOString(),
  durationMs: 12,
});
assert(storeMod.getAibertoMcpActiveExternalOps() === 0, 'ops clear on ok');

runtimeMod.syncAibertoMcpActivity({
  activeExternalOps: 0,
  lastStatus: 'success',
});
assert(runtimeMod.getAibertoMotionMode() === 'success', 'success hold');

runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 1 });
runtimeMod.syncAibertoMcpActivity({
  activeExternalOps: 0,
  lastStatus: 'error',
});
assert(runtimeMod.getAibertoMotionMode() === 'error', 'error hold');

runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 0, lastStatus: null });
assert(runtimeMod.getAibertoMcpShieldVisible() === false, 'shield down after idle');

// Parallel ops consistency.
storeMod.replaceAibertoMcpActivity(
  [
    { ...event, eventId: 'p1', runId: 'r1', status: 'running' },
    { ...event, eventId: 'p2', runId: 'r2', status: 'running' },
  ],
  2,
);
assert(storeMod.getAibertoMcpActiveExternalOps() === 2, 'parallel ops');
runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 2 });
assert(runtimeMod.getAibertoMcpShieldVisible() === true, 'shield during parallel');

storeMod.replaceAibertoMcpActivity([], 0);
runtimeMod.syncAibertoMcpActivity({ activeExternalOps: 0, lastStatus: 'success' });

// Evidence artifact for UI chain (screenshot substitute for headless CI).
const evidenceDir = join(root, '.qa', 'evidence', 'aiberto-mcp-ui');
mkdirSync(evidenceDir, { recursive: true });
const evidence = {
  at: new Date().toISOString(),
  chain: [
    'MCP tool dispatch → activity hub/store',
    'activeExternalOps>0 → motionMode mcp-active + shield visible',
    'status ok → success hold; error → error hold',
    'ops=0 → shield down; remount upsert by eventId dedupes',
  ],
  assertions: 'PASS',
};
writeFileSync(join(evidenceDir, 'shield-chain.json'), `${JSON.stringify(evidence, null, 2)}\n`);

console.log('aiberto-mcp-ui-shield.self-test: PASS');
console.log(`evidence: ${join(evidenceDir, 'shield-chain.json')}`);
