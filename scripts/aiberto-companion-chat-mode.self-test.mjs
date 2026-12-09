#!/usr/bin/env node
/**
 * aiberto-companion-chat-mode.self-test — freeform chat skips evidence gate.
 * Location: scripts/aiberto-companion-chat-mode.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const askUrl = pathToFileURL(join(root, 'server/src/application/aiberto-ask/index.ts')).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const { createAibertoAskUseCases } = await import(askUrl);

const actor = { kind: 'solo-local', actorId: 'solo-chat-test' };
let inferCalls = 0;

const ask = createAibertoAskUseCases({
  envGet: (key) => (key === 'AIBERTO_CHAT_ENABLED' ? '1' : undefined),
  authorize: () => ({ allow: true, reason: 'test' }),
  resolveProvider: async () => ({
    provider: 'openai-compatible',
    baseUrl: 'https://example.test/v1',
    model: 'test-model',
    apiKey: 'sk-test',
  }),
  inferTextFn: async (_cfg, req) => {
    inferCalls += 1;
    const sys = req.messages.find((m) => m.role === 'system');
    const content = typeof sys?.content === 'string' ? sys.content : '';
    assert(content.includes('Companion'), 'companion system prompt');
    return { ok: true, text: 'Hallo zurück!', provider: 'openai-compatible', model: 'test-model' };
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

const unanswered = await ask.ask(actor, {
  body: { question: 'hallo', mode: 'rulebook' },
});
assert(unanswered.status === 'unanswered', 'rulebook mode still evidence-gates');
assert(inferCalls === 0, 'rulebook unanswered must not call LLM');

const chat = await ask.ask(actor, {
  body: { question: 'hallo', mode: 'chat' },
});
assert(chat.status === 'ok', `chat mode ok got ${chat.status}`);
assert(chat.answer === 'Hallo zurück!', 'chat answer');
assert(inferCalls === 1, 'chat mode calls LLM once');

console.log('aiberto-companion-chat-mode.self-test: PASS');
