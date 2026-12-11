#!/usr/bin/env node
/**
 * aiberto-provider-capabilities.self-test — native vs text tool channel (Phase 3).
 * Location: scripts/aiberto-provider-capabilities.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const capsUrl = pathToFileURL(
  join(root, 'server/src/modules/ai/internal/provider-capabilities.ts'),
).href;
const budgetUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-ask/execution-budget.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const { detectAibertoProviderCapabilities } = await import(capsUrl);
const { resolveAibertoExecutionBudget } = await import(budgetUrl);

assert(
  detectAibertoProviderCapabilities({
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: 'sk-test',
  }).toolCalling === 'native-openai',
  'openai-compatible native',
);
assert(
  detectAibertoProviderCapabilities({
    provider: 'openai-compatible',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude',
    apiKey: 'sk-test',
  }).toolCalling === 'text-channel',
  'anthropic text channel',
);
assert(
  detectAibertoProviderCapabilities({
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2',
  }).toolCalling === 'text-channel',
  'ollama default text',
);
assert(
  detectAibertoProviderCapabilities(
    {
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'llama3.2',
    },
    (k) => (k === 'AIBERTO_NATIVE_TOOLS' ? '1' : undefined),
  ).toolCalling === 'native-openai',
  'ollama opt-in native',
);

const simple = resolveAibertoExecutionBudget('öffne Brenna');
const complex = resolveAibertoExecutionBudget(
  'Analysiere diese Lore und lege dann einen Charakter an und prüfe Attribute und Skills ausführlich. '.repeat(
    5,
  ),
);
assert(simple.maxToolRounds <= complex.maxToolRounds, 'complex gets more rounds');
assert(complex.maxWriteTools >= 2, 'write cap present');

console.log('aiberto-provider-capabilities.self-test: PASS');
