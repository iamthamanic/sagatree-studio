#!/usr/bin/env node
/**
 * aiberto-chat-fast-path.self-test — open-adventure intent + harness skips LLM.
 * Location: scripts/aiberto-chat-fast-path.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const fastUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-ask/chat-fast-path.ts'),
).href;
const askUrl = pathToFileURL(join(root, 'server/src/application/aiberto-ask/index.ts')).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const {
  matchOpenActiveAdventureIntent,
  detectAibertoChatFastPath,
  formatOpenAdventureConfirm,
  needsModelEvaluation,
} = await import(fastUrl);

assert(matchOpenActiveAdventureIntent('öffne mal mein aktuelles abenteuer'), 'mein abenteuer');
assert(matchOpenActiveAdventureIntent('Zeig mir Terra Cona'), 'terra cona');
assert(!matchOpenActiveAdventureIntent('was ist ein kritischer Treffer?'), 'rules question');
assert(detectAibertoChatFastPath('öffne mein Abenteuer') === 'open-active-adventure', 'detect');
assert(
  detectAibertoChatFastPath('öffne mal meinen stärksten charakter') === 'open-strongest-character',
  'strongest char',
);
assert(detectAibertoChatFastPath('zeig meine Charaktere') === 'list-characters', 'list chars');
assert(detectAibertoChatFastPath('öffne die Bibliothek') === 'navigate-library', 'nav library');
assert(detectAibertoChatFastPath('öffne Aiberto Einstellungen') === 'navigate-settings-aiberto', 'nav aiberto');
assert(detectAibertoChatFastPath('lege eine neue saga an') === 'navigate-create-saga', 'create saga');
assert(
  detectAibertoChatFastPath('neuer charakter anlegen') === 'navigate-create-character',
  'create character',
);
assert(
  detectAibertoChatFastPath(
    'kannst du n neuen charakter anlegen nämlich kamara albionette. guck dir das an und sag was am besten wäre wie man den charakter anlegt. Beste Lösung für den Piloten. Bitte öffne den Blick.',
  ) === 'create-named-character',
  'create named beats strongest/beste/öffne in lore',
);
assert(detectAibertoChatFastPath('öffne den marketplace') === 'navigate-marketplace', 'marketplace');
assert(detectAibertoChatFastPath('hoste die session') === 'host-session-live', 'host session');
assert(
  needsModelEvaluation(
    'neuen charakter anlegen nämlich kamara. sag was am besten wäre für traits und archetyp',
  ),
  'advice needs model',
);
assert(!needsModelEvaluation('neuen charakter anlegen nämlich kamara'), 'simple create no lore');
assert(
  detectAibertoChatFastPath('Analysiere zuerst diese Lore für den Charakter') === null,
  'analyze-first is not create fast-path',
);
assert(
  detectAibertoChatFastPath('Bitte nicht anlegen, nur bewerten') === null,
  'negated create is not create fast-path',
);
assert(
  formatOpenAdventureConfirm({
    title: 'Terra Cona — Testabenteuer',
    publicId: 'SA-KD3K3',
    path: '/sagas/SA-KD3K3/overview',
  }).includes('Terra Cona'),
  'confirm',
);

const { createAibertoAskUseCases } = await import(askUrl);
const actor = { kind: 'solo-local', actorId: 'solo-fast-path' };
let inferCalls = 0;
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
    invokeCalls.push(input.toolId);
    if (input.toolId === 'project.list') {
      return {
        status: 'ok',
        toolId: 'project.list',
        data: {
          projects: [
            {
              id: 'p1',
              publicId: 'SA-KD3K3',
              title: 'Terra Cona — Testabenteuer',
              status: 'active',
              worldId: 'w1',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
      };
    }
    if (input.toolId === 'app.navigate') {
      return {
        status: 'ok',
        toolId: 'app.navigate',
        data: {
          path: '/sagas/SA-KD3K3/overview',
          project: {
            publicId: 'SA-KD3K3',
            title: 'Terra Cona — Testabenteuer',
            status: 'active',
          },
        },
        clientAction: { type: 'app.navigate', path: '/sagas/SA-KD3K3/overview' },
      };
    }
    return {
      status: 'error',
      code: 'TOOL_UNKNOWN',
      message: 'unexpected',
      httpStatus: 400,
    };
  },
  inferTextFn: async () => {
    inferCalls += 1;
    return {
      ok: true,
      text: 'should not be called',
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
  body: { mode: 'chat', question: 'öffne mal mein aktuelles abenteuer' },
})) {
  events.push(evt);
}

assert(inferCalls === 0, 'fast-path uses zero LLM calls');
assert(invokeCalls.includes('project.list') && invokeCalls.includes('app.navigate'), 'tools');
const final = events.find((e) => e.event === 'final');
assert(final?.data?.status === 'ok', 'final ok');
assert(String(final.data.answer).includes('Terra Cona'), 'answer names terra');
const nav = events.find(
  (e) =>
    e.event === 'tool' &&
    e.data?.toolId === 'app.navigate' &&
    e.data?.phase === 'result' &&
    e.data?.clientAction?.type === 'navigate' &&
    e.data?.clientAction?.path?.includes('SA-KD3K3'),
);
assert(nav, 'clientAction navigate emitted');

console.log('aiberto-chat-fast-path.self-test: PASS');
