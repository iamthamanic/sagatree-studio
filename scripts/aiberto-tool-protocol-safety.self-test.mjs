#!/usr/bin/env node
/**
 * aiberto-tool-protocol-safety.self-test — Phase 1: prose/fence JSON never executes.
 * Location: scripts/aiberto-tool-protocol-safety.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const protoUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-ask/tool-protocol.ts'),
).href;
const fastUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-ask/chat-fast-path.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const {
  parseToolCallFromModelText,
  extractExecutableToolJsonCandidate,
  AIBERTO_TOOL_CALL_PREFIX,
} = await import(protoUrl);

const {
  matchCreateCharacterIntent,
  hasNegatedCreateIntent,
  hasAnalyzeWithoutCreateIntent,
  pickCharacterFromList,
  detectAibertoChatFastPath,
} = await import(fastUrl);

// --- Whole-message tool JSON still works ---
assert(
  parseToolCallFromModelText('{"tool":"character.list","args":{}}').kind === 'tool',
  'whole JSON tool',
);
assert(
  parseToolCallFromModelText(
    `${AIBERTO_TOOL_CALL_PREFIX}\n{"tool":"character.list","args":{}}`,
  ).kind === 'tool',
  'prefixed tool channel',
);

// --- Prose / fence with character.create must stay inert ---
const proseCreate = `
Hier ein Beispiel, wie man einen Charakter anlegt:

{"tool":"character.create","args":{"name":"Kamara Alboinette","description":"Pilot"}}

Bitte nur erklären, nichts ausführen.
`.trim();
assert(parseToolCallFromModelText(proseCreate).kind === 'text', 'prose create inert');
assert(extractExecutableToolJsonCandidate(proseCreate) === null, 'prose extract null');

const fencedCreate = `
So sieht der Call aus:

\`\`\`json
{"tool":"character.create","args":{"name":"Brenna Steelsong"}}
\`\`\`

Nur zur Dokumentation.
`.trim();
assert(parseToolCallFromModelText(fencedCreate).kind === 'text', 'fenced create inert');
assert(extractExecutableToolJsonCandidate(fencedCreate) === null, 'fence extract null');

const trailingChatter = '{"tool":"character.create","args":{"name":"X"}} und dann noch Text.';
assert(parseToolCallFromModelText(trailingChatter).kind === 'text', 'trailing chatter inert');

assert(
  parseToolCallFromModelText('{"tool":"not.a.real.tool","args":{}}').kind === 'invalid',
  'unknown tool invalid',
);
assert(
  parseToolCallFromModelText('{"tool":"character.create","args":[]}').kind === 'invalid',
  'bad args invalid',
);

// --- Fast-path: analyse / negation never write ---
assert(
  hasAnalyzeWithoutCreateIntent('Analysiere zuerst diese Lore und gib mir eine Empfehlung'),
  'analyze without create',
);
assert(
  !matchCreateCharacterIntent('Analysiere zuerst diese Lore und gib mir eine Empfehlung'),
  'no create match on analyze',
);
assert(
  detectAibertoChatFastPath('Analysiere zuerst diese Lore und gib mir eine Empfehlung') === null,
  'analyze not fast create',
);
assert(hasNegatedCreateIntent('Bitte nicht anlegen, nur analysieren'), 'negated create');
assert(!matchCreateCharacterIntent('Bitte nicht einen Charakter anlegen'), 'negated match');
assert(
  matchCreateCharacterIntent(
    'Analysiere die Lore und lege dann einen neuen Charakter an nämlich Kamara',
  ),
  'analyze then create still matches',
);

// --- Named miss: no fallback to first/strongest ---
const roster = [
  { id: '1', publicId: 'CH-AAAAA', name: 'Brenna Steelsong', level: 5 },
  { id: '2', publicId: 'CH-BBBBB', name: 'Torin Vale', level: 2 },
];
assert(
  pickCharacterFromList(roster, { nameQuery: 'Kamara', strongest: false }) === null,
  'named miss → null',
);
assert(
  pickCharacterFromList(roster, { nameQuery: 'Brenna', strongest: false })?.publicId ===
    'CH-AAAAA',
  'named hit',
);
assert(
  pickCharacterFromList(roster, { strongest: true })?.publicId === 'CH-AAAAA',
  'strongest still works',
);

console.log('aiberto-tool-protocol-safety.self-test: PASS');
