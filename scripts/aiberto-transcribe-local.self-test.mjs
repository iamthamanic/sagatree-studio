#!/usr/bin/env node
/**
 * aiberto-transcribe-local.self-test — local Whisper STT use-case (OpenWhisper-compatible).
 * Location: scripts/aiberto-transcribe-local.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const modUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-transcribe/index.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const {
  createAibertoTranscribeUseCases,
  resolveAibertoWhisperBackend,
  AIBERTO_TRANSCRIBE_MAX_AUDIO_BYTES,
} = await import(modUrl);

const actor = { kind: 'solo-local', actorId: 'solo-stt-test' };

// Loopback HTTP only by default
assert(
  resolveAibertoWhisperBackend((k) =>
    k === 'AIBERTO_WHISPER_BASE_URL' ? 'http://127.0.0.1:8178' : undefined,
  )?.kind === 'http',
  'loopback http backend',
);
assert(
  resolveAibertoWhisperBackend((k) =>
    k === 'AIBERTO_WHISPER_BASE_URL' ? 'http://evil.example:8178' : undefined,
  ) === null,
  'remote http rejected without allow flag',
);
assert(
  resolveAibertoWhisperBackend((k) => {
    if (k === 'AIBERTO_WHISPER_BASE_URL') return 'http://evil.example:8178';
    if (k === 'AIBERTO_WHISPER_ALLOW_REMOTE') return '1';
    return undefined;
  })?.kind === 'http',
  'remote http allowed with flag',
);
assert(
  resolveAibertoWhisperBackend((k) => {
    if (k === 'AIBERTO_WHISPER_CLI') return '/usr/local/bin/whisper-cli';
    if (k === 'AIBERTO_WHISPER_MODEL_PATH') return '/tmp/ggml-base.bin';
    return undefined;
  })?.kind === 'cli',
  'cli backend',
);

const notConfigured = createAibertoTranscribeUseCases({
  envGet: () => undefined,
  authorize: () => ({ allow: true, reason: 'test' }),
});
assert(notConfigured.status().configured === false, 'status not configured');
const nc = await notConfigured.transcribe(actor, {
  bytes: new Uint8Array([1, 2, 3]),
  mimeType: 'audio/webm',
});
assert(nc.status === 'not-configured', 'transcribe not-configured');

let fetchCalls = 0;
const httpReady = createAibertoTranscribeUseCases({
  envGet: (k) => (k === 'AIBERTO_WHISPER_BASE_URL' ? 'http://127.0.0.1:8178' : undefined),
  authorize: () => ({ allow: true, reason: 'test' }),
  fetchFn: async (url, init) => {
    fetchCalls += 1;
    assert(String(url).includes('/v1/audio/transcriptions'), `url ${url}`);
    assert(init?.method === 'POST', 'POST');
    assert(init?.body instanceof FormData, 'FormData body');
    return new Response(JSON.stringify({ text: 'Hallo Aiberto', language: 'de' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  },
});
assert(httpReady.status().configured === true, 'status configured http');
assert(httpReady.status().backend === 'http', 'backend http');

const ok = await httpReady.transcribe(actor, {
  bytes: new Uint8Array([9, 9, 9, 9]),
  mimeType: 'audio/webm',
  filename: 'test.webm',
  language: 'de',
});
assert(ok.status === 'ok', `ok status got ${ok.status}`);
assert(ok.text === 'Hallo Aiberto', 'transcript text');
assert(fetchCalls === 1, 'one upstream call');

let cppCalls = 0;
const cppReady = createAibertoTranscribeUseCases({
  envGet: (k) => {
    if (k === 'AIBERTO_WHISPER_BASE_URL') return 'http://127.0.0.1:8178';
    if (k === 'AIBERTO_WHISPER_API_STYLE') return 'whisper-cpp';
    return undefined;
  },
  authorize: () => ({ allow: true, reason: 'test' }),
  fetchFn: async (url) => {
    cppCalls += 1;
    assert(String(url).endsWith('/inference'), `cpp url ${url}`);
    return new Response(JSON.stringify({ text: 'Lokal erkannt' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  },
});
const cppOk = await cppReady.transcribe(actor, {
  bytes: new Uint8Array([1, 2, 3]),
  mimeType: 'audio/webm',
});
assert(cppOk.status === 'ok' && cppOk.text === 'Lokal erkannt', 'whisper-cpp path');
assert(cppCalls === 1, 'cpp one call');

const denied = createAibertoTranscribeUseCases({
  envGet: (k) => (k === 'AIBERTO_WHISPER_BASE_URL' ? 'http://127.0.0.1:8178' : undefined),
  authorize: () => ({ allow: false, reason: 'deny' }),
  fetchFn: async () => {
    throw new Error('must not fetch');
  },
});
const forbidden = await denied.transcribe(actor, {
  bytes: new Uint8Array([1]),
  mimeType: 'audio/webm',
});
assert(forbidden.status === 'error' && forbidden.code === 'UNAUTHORIZED', 'policy deny');

const oversized = await httpReady.transcribe(actor, {
  bytes: new Uint8Array(AIBERTO_TRANSCRIBE_MAX_AUDIO_BYTES + 1),
  mimeType: 'audio/webm',
});
assert(
  oversized.status === 'error' && oversized.code === 'PAYLOAD_TOO_LARGE',
  'payload too large',
);

console.log('aiberto-transcribe-local.self-test: PASS');
