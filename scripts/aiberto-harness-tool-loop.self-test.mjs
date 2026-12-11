#!/usr/bin/env node
/**
 * aiberto-harness-tool-loop.self-test — chat agent loop emits tool SSE then final.
 * Location: scripts/aiberto-harness-tool-loop.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const askUrl = pathToFileURL(join(root, 'server/src/application/aiberto-ask/index.ts')).href;
const protoUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-ask/tool-protocol.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const { createAibertoAskUseCases, parseToolCallFromModelText } = await import(askUrl);
const { extractJsonObject } = await import(protoUrl);

assert(
  parseToolCallFromModelText('{"tool":"character.list","args":{}}').kind === 'tool',
  'parse tool',
);
assert(parseToolCallFromModelText('Hallo Welt').kind === 'text', 'parse text');
// Fenced / prose JSON must NOT be treated as an executable tool call (Phase 1).
assert(
  extractJsonObject('Hier:\n```json\n{"tool":"app.navigate","args":{"route":"library"}}\n```') ===
    null,
  'fenced JSON inert',
);
assert(
  parseToolCallFromModelText(
    'Beispiel:\n```json\n{"tool":"character.create","args":{"name":"X"}}\n```\nNur erklären.',
  ).kind === 'text',
  'fenced character.create inert',
);

const actor = { kind: 'solo-local', actorId: 'solo-harness-test' };
let inferRound = 0;
const invokeCalls = [];

const ask = createAibertoAskUseCases({
  envGet: (key) => (key === 'AIBERTO_CHAT_ENABLED' ? '1' : undefined),
  authorize: () => ({ allow: true, reason: 'test' }),
  resolveProvider: async () => ({
    provider: 'openai-compatible',
    baseUrl: 'https://example.test/v1',
    model: 'test-model',
    apiKey: 'sk-test',
  }),
  invokeTool: async (_actor, input) => {
    invokeCalls.push(input);
    if (input.toolId === 'character.list') {
      return {
        status: 'ok',
        toolId: 'character.list',
        data: {
          characters: [{ id: 'c1', name: 'Brenna Steelsong', level: 3 }],
        },
      };
    }
    return {
      status: 'error',
      code: 'TOOL_UNKNOWN',
      message: 'unexpected',
      httpStatus: 400,
    };
  },
  inferTextFn: async (_cfg, req) => {
    inferRound += 1;
    const lastUser = [...req.messages].reverse().find((m) => m.role === 'user');
    const content = typeof lastUser?.content === 'string' ? lastUser.content : '';
    if (inferRound === 1) {
      return {
        ok: true,
        text: '{"tool":"character.list","args":{}}',
        provider: 'openai-compatible',
        model: 'test-model',
      };
    }
    assert(content.includes('TOOL_RESULT'), 'model sees tool result');
    return {
      ok: true,
      text: 'Brenna ist Stufe 3 — ich würde Perception und Athletik priorisieren.',
      provider: 'openai-compatible',
      model: 'test-model',
    };
  },
  streamTextFn: async function* () {
    yield { type: 'done', text: '' };
  },
  rulebookApi: {
    getSagaTreeCoreRulebookIndex: () => ({
      manifest: { revisionHash: 'rev-test', rulesetId: 'stc', schemaVersion: 1 },
      sections: [],
    }),
    searchRulebook: () => [],
    evidenceGate: () => ({ ok: false, reason: 'no-evidence' }),
    formatEvidenceForPrompt: () => '',
    extractClaimedCitationIds: () => [],
    validateCitations: () => ({ accepted: [], dropped: [] }),
  },
});

const events = [];
for await (const evt of ask.askStream(actor, {
  body: { question: 'Zeig meine Charaktere und tipps für Brenna', mode: 'chat' },
})) {
  events.push(evt);
}

const kinds = events.map((e) => e.event);
assert(kinds.includes('meta'), 'meta');
assert(kinds.includes('tool'), 'tool events');
assert(kinds.includes('token') || kinds.includes('final'), 'answer');
assert(kinds[kinds.length - 1] === 'final' || kinds.includes('final'), 'ends with final');

const toolEvents = events.filter((e) => e.event === 'tool');
assert(toolEvents.some((e) => e.data.phase === 'start'), 'tool start');
assert(toolEvents.some((e) => e.data.phase === 'result' && e.data.status === 'ok'), 'tool result ok');
assert(
  toolEvents.some((e) => String(e.data.resultPreview || '').includes('Brenna')),
  'preview has Brenna',
);
assert(invokeCalls.length === 1 && invokeCalls[0].toolId === 'character.list', 'one invoke');

const final = events.find((e) => e.event === 'final');
assert(final?.data?.status === 'ok', 'final ok');
assert(String(final.data.answer).includes('Brenna') || String(final.data.answer).includes('Perception'), 'answer text');

// Rulebook mode must not invoke tools
inferRound = 0;
invokeCalls.length = 0;
const askNoToolsRound = createAibertoAskUseCases({
  envGet: (key) => (key === 'AIBERTO_CHAT_ENABLED' ? '1' : undefined),
  authorize: () => ({ allow: true, reason: 'test' }),
  resolveProvider: async () => ({
    provider: 'openai-compatible',
    baseUrl: 'https://example.test/v1',
    model: 'test-model',
    apiKey: 'sk-test',
  }),
  invokeTool: async () => {
    invokeCalls.push('nope');
    return { status: 'ok', toolId: 'character.list', data: {} };
  },
  inferTextFn: async () => ({
    ok: true,
    text: 'ignored for unanswered',
    provider: 'openai-compatible',
    model: 'test-model',
  }),
  streamTextFn: async function* () {
    yield { type: 'done', text: '' };
  },
  rulebookApi: {
    getSagaTreeCoreRulebookIndex: () => ({
      manifest: { revisionHash: 'rev-test', rulesetId: 'stc', schemaVersion: 1 },
      sections: [],
    }),
    searchRulebook: () => [],
    evidenceGate: () => ({ ok: false, reason: 'no-evidence' }),
    formatEvidenceForPrompt: () => '',
    extractClaimedCitationIds: () => [],
    validateCitations: () => ({ accepted: [], dropped: [] }),
  },
});

const unanswered = await askNoToolsRound.ask(actor, {
  body: { question: 'was ist ein Angriff?', mode: 'rulebook' },
});
assert(unanswered.status === 'unanswered', 'rulebook still evidence-gates');
assert(invokeCalls.length === 0, 'rulebook never invokes tools');

console.log('aiberto-harness-tool-loop.self-test: PASS');
