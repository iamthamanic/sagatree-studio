/**
 * llm-model-list.self-test — OpenAI-compatible + Ollama endpoint model probes.
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modUrl = pathToFileURL(
  join(root, 'server/src/modules/ai/internal/llm-model-list.ts'),
).href;

const {
  fetchOllamaEndpointModels,
  fetchOpenAiCompatibleModels,
  resolveLlmModelsBaseUrl,
} = await import(modUrl);

const originalFetch = globalThis.fetch;

function mockFetch(handler) {
  globalThis.fetch = async (input, init) => handler(String(input), init);
}

try {
  // --- resolveLlmModelsBaseUrl ---
  const openai = resolveLlmModelsBaseUrl('openai');
  assert.equal(openai.ok, true);
  assert.match(openai.url, /api\.openai\.com\/v1$/);

  const customMissing = resolveLlmModelsBaseUrl('openai-compatible');
  assert.equal(customMissing.ok, false);

  const customOk = resolveLlmModelsBaseUrl('openai-compatible', 'https://ollama.com/v1');
  assert.equal(customOk.ok, true);
  assert.equal(customOk.url, 'https://ollama.com/v1');

  // --- OpenAI-compatible /models ---
  mockFetch(async (url) => {
    assert.match(url, /\/v1\/models$/);
    return new Response(JSON.stringify({ data: [{ id: 'gpt-test' }, { id: 'gpt-test' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const openAi = await fetchOpenAiCompatibleModels('https://ollama.com/v1', 'sk-test-key-long');
  assert.equal(openAi.ok, true);
  assert.deepEqual(openAi.models, ['gpt-test']);

  // --- Cloud /v1 requires key ---
  const noKey = await fetchOllamaEndpointModels('https://ollama.com/v1', null);
  assert.equal(noKey.ok, false);
  assert.match(noKey.message, /API-Key/);

  // --- Cloud /v1 uses OpenAI path ---
  mockFetch(async (url) => {
    assert.equal(url, 'https://ollama.com/v1/models');
    return new Response(JSON.stringify({ data: [{ id: 'cloud-a' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const cloud = await fetchOllamaEndpointModels('https://ollama.com/v1', 'sk-cloud-key-long');
  assert.equal(cloud.ok, true);
  assert.deepEqual(cloud.models, ['cloud-a']);

  // --- Local native /api/tags ---
  mockFetch(async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/tags');
    assert.equal(init?.method, 'GET');
    return new Response(
      JSON.stringify({ models: [{ name: 'llama3' }, { name: 'mistral' }, { name: 'llama3' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });
  const local = await fetchOllamaEndpointModels('http://127.0.0.1:11434', null);
  assert.equal(local.ok, true);
  assert.deepEqual(local.models, ['llama3', 'mistral']);

  console.log('llm-model-list.self-test: PASS');
} finally {
  globalThis.fetch = originalFetch;
}
