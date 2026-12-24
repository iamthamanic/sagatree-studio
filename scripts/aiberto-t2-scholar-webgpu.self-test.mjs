#!/usr/bin/env node
/**
 * AIB-T2 self-test — hardware probe (ready/limited/unsupported), lazy WebGPU Scholar runtime,
 * consent/progress/abort/clear-cache, and Hybrid-RAG coupling (de + en).
 * Location: scripts/aiberto-t2-scholar-webgpu.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './architecture-boundary-check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-t2-scholar-webgpu');
mkdirSync(outdir, { recursive: true });

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function check(condition, message) {
  if (!condition) fail(message);
}

const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild available');

console.log('AIB-T2: bundle hardware probe, scholar runtime, and rulebook…');
const probeOut = join(outdir, 'probe.mjs');
const runtimeOut = join(outdir, 'runtime.mjs');
const rulebookOut = join(outdir, 'rulebook.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/infrastructure/ai/aiberto-hardware-probe.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + probeOut,
  ],
  { stdio: 'inherit' },
);
execFileSync(
  esbuild,
  [
    join(root, 'src/infrastructure/ai/aiberto-scholar-webgpu-runtime.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + runtimeOut,
  ],
  { stdio: 'inherit' },
);
execFileSync(
  esbuild,
  [
    join(root, 'src/domains/rulebook/index.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + rulebookOut,
  ],
  { stdio: 'inherit' },
);

const probe = await import(pathToFileURL(probeOut).href);
const runtimeMod = await import(pathToFileURL(runtimeOut).href);
const rb = await import(pathToFileURL(rulebookOut).href);

const {
  evaluateHardwareCapabilities,
  probeAibertoHardware,
  SCHOLAR_STANDARD_MODEL,
  SCHOLAR_COMPACT_MODEL,
} = probe;
const { createAibertoScholarRuntime } = runtimeMod;
const index = rb.getSagaTreeCoreRulebookIndex();

console.log('AIB-T2: hardware capability evaluation…');
const ready = evaluateHardwareCapabilities({
  hasWebGpu: true,
  hasAdapter: true,
  isSoftwareAdapter: false,
  shaderF16: true,
  deviceMemoryGb: 8,
  adapterLabel: 'Apple M3',
  probeError: false,
  hasSageProvider: true,
});
check(ready.novice.status === 'ready', 'novice always ready');
check(ready.scholar.status === 'ready', 'scholar ready on f16+8GB');
check(ready.scholar.recommendedModel.modelId === SCHOLAR_STANDARD_MODEL.modelId, 'standard 1.5B recommended');
check(ready.sage.status === 'ready', 'sage ready when provider configured');

const limitedMem = evaluateHardwareCapabilities({
  hasWebGpu: true,
  hasAdapter: true,
  isSoftwareAdapter: false,
  shaderF16: true,
  deviceMemoryGb: 2,
  adapterLabel: 'LowRAM GPU',
  probeError: false,
  hasSageProvider: false,
});
check(limitedMem.scholar.status === 'limited', 'scholar limited on 2GB RAM');
check(limitedMem.scholar.recommendedModel.modelId === SCHOLAR_COMPACT_MODEL.modelId, 'compact 0.5B recommended');
check(limitedMem.sage.status === 'setup-required', 'sage setup-required when no provider');

const limitedNoF16 = evaluateHardwareCapabilities({
  hasWebGpu: true,
  hasAdapter: true,
  isSoftwareAdapter: false,
  shaderF16: false,
  deviceMemoryGb: 8,
  adapterLabel: 'NoF16 GPU',
  probeError: false,
  hasSageProvider: false,
});
check(limitedNoF16.scholar.status === 'limited', 'scholar limited without shader-f16');

const noWebGpu = await probeAibertoHardware({
  navigatorLike: { gpu: undefined, deviceMemory: 8 },
  checkSageProvider: async () => false,
});
check(noWebGpu.scholar.status === 'unsupported' && noWebGpu.scholar.reason === 'no-webgpu', 'undefined navigator.gpu -> no-webgpu');

const noAdapter = await probeAibertoHardware({
  navigatorLike: { gpu: { requestAdapter: async () => null }, deviceMemory: 8 },
  checkSageProvider: async () => false,
});
check(noAdapter.scholar.status === 'unsupported' && noAdapter.scholar.reason === 'no-adapter', 'null adapter -> no-adapter');

const softFallback = await probeAibertoHardware({
  navigatorLike: {
    gpu: {
      requestAdapter: async () => ({
        isFallbackAdapter: true,
        features: { has: () => true },
        info: { vendor: 'Google', description: 'SwiftShader' },
      }),
    },
    deviceMemory: 16,
  },
  checkSageProvider: async () => false,
});
check(
  softFallback.scholar.status === 'unsupported' && softFallback.scholar.reason === 'software-adapter',
  'software fallback adapter rejected',
);

const swiftShaderByName = await probeAibertoHardware({
  navigatorLike: {
    gpu: {
      requestAdapter: async () => ({
        isFallbackAdapter: false,
        features: { has: () => true },
        info: { vendor: 'google', description: 'ANGLE (SwiftShader)' },
      }),
    },
  },
  checkSageProvider: async () => true,
});
check(
  swiftShaderByName.scholar.status === 'unsupported' &&
    swiftShaderByName.scholar.reason === 'software-adapter' &&
    swiftShaderByName.sage.status === 'ready',
  'SwiftShader detected by name + sage ready',
);

console.log('AIB-T2: lazy Scholar worker runtime + Hybrid-RAG…');
function createStubWorker({ failInitWithAbort = false } = {}) {
  const listenersByType = {
    message: new Set(),
    error: new Set(),
    messageerror: new Set(),
  };
  const received = [];
  let terminated = false;
  const emit = (data) => {
    for (const fn of listenersByType.message) fn({ data });
  };
  const emitError = (message) => {
    for (const fn of listenersByType.error) fn({ message });
  };
  return {
    received,
    emit,
    emitError,
    isTerminated: () => terminated,
    postMessage(cmd) {
      received.push(cmd);
      if (cmd.type === 'init') {
        if (failInitWithAbort) {
          queueMicrotask(() => {
            emit({ type: 'progress', initId: cmd.initId, percent: 25, phase: 'downloading', loadedMb: 100, totalMb: cmd.sizeMb });
          });
          return;
        }
        queueMicrotask(() => {
          emit({ type: 'progress', initId: cmd.initId, percent: 50, phase: 'downloading', loadedMb: Math.round(cmd.sizeMb / 2), totalMb: cmd.sizeMb });
          emit({ type: 'progress', initId: cmd.initId, percent: 100, phase: 'compiling', loadedMb: cmd.sizeMb, totalMb: cmd.sizeMb });
          emit({ type: 'ready', initId: cmd.initId, modelId: cmd.modelId });
        });
      } else if (cmd.type === 'abort') {
        emit({ type: 'error', requestId: cmd.requestId, code: 'ABORTED', message: 'Aborted' });
      } else if (cmd.type === 'generate') {
        queueMicrotask(() => {
          const text = `[${cmd.locale}] Grounded answer using facts (${cmd.ruleFacts.length > 0 ? 'yes' : 'no'})`;
          emit({ type: 'token', requestId: cmd.requestId, text });
          emit({ type: 'done', requestId: cmd.requestId, text, modelId: 'stub-qwen-1.5b' });
        });
      } else if (cmd.type === 'clear-cache') {
        emit({ type: 'cache-cleared' });
      }
    },
    addEventListener(type, fn) {
      listenersByType[type]?.add(fn);
    },
    removeEventListener(type, fn) {
      listenersByType[type]?.delete(fn);
    },
    terminate() {
      terminated = true;
      Object.values(listenersByType).forEach((s) => s.clear());
    },
  };
}

let workerCreated = 0;
let lastStub = null;
const runtime = createAibertoScholarRuntime({
  workerFactory: () => {
    workerCreated += 1;
    lastStub = createStubWorker();
    return lastStub;
  },
});

runtime.requestConsent(SCHOLAR_STANDARD_MODEL);
check(runtime.hasWorker() === false && workerCreated === 0, 'worker NOT instantiated before consent');
check(runtime.getSnapshot().status === 'awaiting-consent', 'awaiting-consent state');

const progressEvents = [];
runtime.subscribe((snap) => progressEvents.push(snap.percent));

const initOk = await runtime.confirmDownload(SCHOLAR_STANDARD_MODEL);
check(initOk === true && workerCreated === 1, 'worker created lazily on confirmDownload');
check(runtime.getSnapshot().status === 'ready', 'ready state reached');
check(progressEvents.includes(50) && progressEvents.includes(100), 'progress 50->100 observed');

const streamedTokens = [];
const hybridDe = await runtime.askScholarHybrid({
  prompt: 'Wie würfle ich auf Schleichen?',
  locale: 'de',
  index,
  onToken: (t) => streamedTokens.push(t),
});
check(hybridDe.status === 'ok', 'hybrid de ask ok');
check(streamedTokens.length > 0, 'tokens streamed');
check(hybridDe.text.includes('[de]') && hybridDe.text.includes('yes'), 'rule facts + de locale passed to worker');
check(hybridDe.blocks.some((b) => b.type === 'roll-calculator'), 'verified roll-calculator attached');
check(hybridDe.blocks.some((b) => b.type === 'chart'), 'verified Recharts chart attached');
check(hybridDe.citations.length > 0, 'verified citations attached');

const hybridEn = await runtime.askScholarHybrid({
  prompt: 'How do I roll stealth?',
  locale: 'en',
  index,
});
check(hybridEn.status === 'ok' && hybridEn.text.includes('[en]'), 'en locale forwarded');

await runtime.clearCache();
check(runtime.getSnapshot().status === 'idle' && runtime.hasWorker() === false, 'clearCache resets runtime & terminates worker');
check(lastStub.isTerminated() === true, 'worker terminated on clearCache');

// Abort mid-download test
const abortRuntime = createAibertoScholarRuntime({
  workerFactory: () => createStubWorker({ failInitWithAbort: true }),
});
const abortPromise = abortRuntime.confirmDownload(SCHOLAR_COMPACT_MODEL);
abortRuntime.cancelDownload();
const abortedResult = await abortPromise;
check(abortedResult === false, 'cancelDownload resolves init false');
check(abortRuntime.getSnapshot().status === 'awaiting-consent', 'returns to awaiting-consent after abort');
abortRuntime.dispose();

// Double confirmDownload initId isolation
let doubleWorker = null;
const doubleRuntime = createAibertoScholarRuntime({
  workerFactory: () => {
    const listenersByType = {
      message: new Set(),
      error: new Set(),
      messageerror: new Set(),
    };
    const received = [];
    const emit = (data) => {
      for (const fn of listenersByType.message) fn({ data });
    };
    doubleWorker = {
      received,
      emit,
      postMessage(cmd) {
        received.push(cmd);
      },
      addEventListener(type, fn) {
        listenersByType[type]?.add(fn);
      },
      removeEventListener(type, fn) {
        listenersByType[type]?.delete(fn);
      },
      terminate() {
        Object.values(listenersByType).forEach((s) => s.clear());
      },
    };
    return doubleWorker;
  },
});
const firstInit = doubleRuntime.confirmDownload(SCHOLAR_STANDARD_MODEL);
const firstInitId = doubleWorker.received.find((c) => c.type === 'init')?.initId;
const secondInit = doubleRuntime.confirmDownload(SCHOLAR_COMPACT_MODEL);
const initCmds = doubleWorker.received.filter((c) => c.type === 'init');
const secondInitId = initCmds[1]?.initId;
check(Boolean(firstInitId && secondInitId && firstInitId !== secondInitId), 'distinct initId per confirmDownload');
check((await firstInit) === false, 'first confirmDownload superseded as false');
doubleWorker.emit({ type: 'ready', initId: firstInitId, modelId: 'stale-model' });
check(doubleRuntime.getSnapshot().status === 'downloading', 'stale ready event for old initId ignored');
doubleWorker.emit({ type: 'ready', initId: secondInitId, modelId: 'fresh-model' });
check((await secondInit) === true && doubleRuntime.getSnapshot().modelId === 'fresh-model', 'matching initId completes ready');

// requestConsent during generating must not clobber generating state + cancelActiveAsk resolves aborted
const slowAsk = doubleRuntime.askScholarHybrid({
  prompt: 'Erkläre Initiative',
  locale: 'de',
  index,
});
check(doubleRuntime.getSnapshot().status === 'generating', 'generating state active');
doubleRuntime.requestConsent(SCHOLAR_STANDARD_MODEL);
check(doubleRuntime.getSnapshot().status === 'generating', 'requestConsent does not clobber generating');
doubleRuntime.cancelActiveAsk();
const slowAskResult = await slowAsk;
check(slowAskResult.status === 'aborted', 'cancelActiveAsk resolves aborted');
check(doubleRuntime.getSnapshot().status === 'ready', 'runtime returns to ready after cancelActiveAsk');

// Worker error event settles pending ask cleanly
const errAsk = doubleRuntime.askScholarHybrid({
  prompt: 'Wie funktioniert Kritischer Schaden?',
  locale: 'de',
  index,
});
doubleWorker.emit({ type: 'error', code: 'GPU_LOST', message: 'Device lost' });
const errAskResult = await errAsk;
check(errAskResult.status === 'error' && errAskResult.fallbackBlocks.length > 0, 'worker error settles ask with fallback blocks');
doubleRuntime.dispose();

// clearCache timeout fallback when worker never sends cache-cleared
let silentWorkerTerminated = false;
const timeoutRuntime = createAibertoScholarRuntime({
  clearCacheTimeoutMs: 40,
  workerFactory: () => {
    const listenersByType = {
      message: new Set(),
      error: new Set(),
      messageerror: new Set(),
    };
    return {
      postMessage(cmd) {
        if (cmd.type === 'init') {
          queueMicrotask(() => {
            for (const fn of listenersByType.message) fn({ data: { type: 'ready', initId: cmd.initId, modelId: cmd.modelId } });
          });
        }
      },
      addEventListener(type, fn) {
        listenersByType[type]?.add(fn);
      },
      removeEventListener(type, fn) {
        listenersByType[type]?.delete(fn);
      },
      terminate() {
        silentWorkerTerminated = true;
        Object.values(listenersByType).forEach((s) => s.clear());
      },
    };
  },
});
check((await timeoutRuntime.confirmDownload(SCHOLAR_COMPACT_MODEL)) === true, 'timeout runtime ready');
await timeoutRuntime.clearCache();
check(silentWorkerTerminated === true && !timeoutRuntime.hasWorker() && timeoutRuntime.getSnapshot().status === 'idle', 'clearCache times out and terminates unresponsive worker');
timeoutRuntime.dispose();

// probeAibertoHardware with navigatorLike: null and useCache: true
const nullNavProbe = await probeAibertoHardware({
  navigatorLike: null,
  useCache: true,
  checkSageProvider: async () => false,
});
check(nullNavProbe.scholar.status === 'unsupported', 'navigatorLike: null -> unsupported even with useCache');
runtime.dispose();

console.log('AIB-T2: static strictness & worker hygiene…');
const files = [
  'src/infrastructure/ai/aiberto-hardware-probe.ts',
  'src/infrastructure/ai/aiberto-scholar-webgpu.worker.ts',
  'src/infrastructure/ai/aiberto-scholar-webgpu-runtime.ts',
  'src/app/ai-assistant/AibertoHardwarePopover.tsx',
  'src/app/ai-assistant/AibertoScholarConsentCard.tsx',
  'src/app/ai-assistant/AibertoChatPanel.tsx',
  'src/app/ai-assistant/AibertoCompanion.tsx',
  'src/app/profile/OllamaOrganizePanel.tsx',
];
for (const rel of files) {
  const src = readFileSync(join(root, rel), 'utf8');
  const codeOnly = stripJsComments(src);
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(codeOnly), `${rel}: no type escapes`);
  check(!/\bdangerouslySetInnerHTML\b/.test(codeOnly), `${rel}: no HTML injection`);
  check(!/from\s+['"]lucide-react['"]/.test(codeOnly), `${rel}: no lucide-react`);
}

writeFileSync(join(outdir, 'ok'), 'ok\n');
console.log('AIB-T2 hardware probe & Scholar WebGPU self-test passed.');
