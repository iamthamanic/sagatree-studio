#!/usr/bin/env node
/**
 * AIB-T3 self-test — dynamic KI-widget extraction (fail-closed), comparison blocks,
 * `aiberto-ask` locale forwarding (de/en), central 3-tier orchestrator & Smart-Fallback.
 * Location: scripts/aiberto-t3-sage-orchestrator.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './architecture-boundary-check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-t3-sage-orchestrator');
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

console.log('AIB-T3: bundle widget contract, orchestrator, runtime, rulebook & host ask…');
const tiersOut = join(outdir, 'tiers.mjs');
const orchOut = join(outdir, 'orchestrator.mjs');
const runtimeOut = join(outdir, 'runtime.mjs');
const rulebookOut = join(outdir, 'rulebook.mjs');
const askOut = join(outdir, 'ask.mjs');

for (const [entry, outfile] of [
  ['src/domains/ai-providers/aiberto-tiers.ts', tiersOut],
  ['src/infrastructure/ai/aiberto-orchestrator.ts', orchOut],
  ['src/infrastructure/ai/aiberto-scholar-webgpu-runtime.ts', runtimeOut],
  ['src/domains/rulebook/index.ts', rulebookOut],
  ['server/src/application/aiberto-ask/index.ts', askOut],
]) {
  execFileSync(
    esbuild,
    [join(root, entry), '--bundle', '--platform=node', '--format=esm', `--outfile=${outfile}`],
    { stdio: 'inherit' },
  );
}

const tiers = await import(pathToFileURL(tiersOut).href);
const orch = await import(pathToFileURL(orchOut).href);
const rtMod = await import(pathToFileURL(runtimeOut).href);
const rb = await import(pathToFileURL(rulebookOut).href);
const askMod = await import(pathToFileURL(askOut).href);

const { extractDynamicWidgetsFromText, stripStreamingWidgetFences, validateAibertoReplyBlock } = tiers;
const { runAibertoOrchestrator } = orch;
const { createAibertoScholarRuntime } = rtMod;
const index = rb.getSagaTreeCoreRulebookIndex();

console.log('AIB-T3: dynamic ui.render_widget extraction (valid + fail-closed)…');
const validEnvelopeText = [
  'Hier ist die Schadenskurve für deine Begegnung.',
  '```aiberto-widget',
  JSON.stringify({
    tool: 'ui.render_widget',
    widget: {
      type: 'chart',
      chartType: 'line',
      title: 'Encounter Balancing',
      xKey: 'round',
      series: [{ dataKey: 'dmg', label: 'Schaden', colorToken: 'gold' }],
      data: [
        { round: 'R1', dmg: 12 },
        { round: 'R2', dmg: 19 },
      ],
    },
  }),
  '```',
  '```aiberto-widget',
  JSON.stringify({
    type: 'comparison',
    title: 'Waffenvergleich',
    columns: ['Kurzschwert', 'Langschwert'],
    rows: [
      { label: 'Schaden', values: ['1W6', '1W8'] },
      { label: 'Reichweite', values: ['Nah', 'Nah'] },
    ],
  }),
  '```',
  '```aiberto-widget',
  JSON.stringify({
    type: 'table',
    title: 'Gegner-Übersicht',
    columns: [{ key: 'name', label: 'Name' }, { key: 'lp', label: 'LP', align: 'right' }],
    rows: [{ name: 'Goblin', lp: 12 }],
  }),
  '```',
].join('\n');

const extracted = extractDynamicWidgetsFromText(validEnvelopeText);
check(extracted.blocks.length === 3, '3 valid dynamic widgets extracted');
check(extracted.droppedCount === 0, '0 valid widgets dropped');
check(extracted.blocks[0].type === 'chart', 'first widget is chart');
check(extracted.blocks[1].type === 'comparison', 'second widget is comparison');
check(extracted.blocks[2].type === 'table', 'third widget is table');
check(!extracted.cleanText.includes('```aiberto-widget'), 'fenced widget JSON stripped from cleanText');
check(extracted.cleanText.includes('Schadenskurve'), 'prose preserved');

// Fail-closed security & malformed widget checks
const evilText = [
  '```aiberto-widget',
  '{invalid json',
  '```',
  '```aiberto-widget',
  JSON.stringify({ tool: 'inventory.add', widget: { type: 'table', title: 'X', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] } }),
  '```',
  '```aiberto-widget',
  JSON.stringify({ type: 'upgrade-card', requiredTier: 'sage', title: 'Trick', explanation: 'Nope', ctaLabel: 'Go' }),
  '```',
  '```aiberto-widget',
  JSON.stringify({ type: 'comparison', title: '<script>alert(1)</script>', columns: ['A', 'B'], rows: [{ label: 'X', values: ['1', '2'] }] }),
  '```',
  '```aiberto-widget',
  JSON.stringify({ type: 'comparison', title: 'Mismatch', columns: ['A', 'B'], rows: [{ label: 'X', values: ['1'] }] }),
  '```',
].join('\n');
const evilResult = extractDynamicWidgetsFromText(evilText);
check(evilResult.blocks.length === 0, 'all malformed/disallowed/XSS widgets dropped');
check(evilResult.droppedCount === 5, 'droppedCount === 5');

check(
  validateAibertoReplyBlock({
    type: 'comparison',
    title: 'Valid',
    columns: ['DE', 'EN'],
    rows: [{ label: 'Role', values: ['Weiser', 'Sage'] }],
  })?.type === 'comparison',
  'comparison block validates cleanly',
);

// Cap max 4 blocks
const fiveWidgets = Array.from({ length: 5 }, (_, i) =>
  `\`\`\`aiberto-widget\n${JSON.stringify({ type: 'comparison', title: `C${i}`, columns: ['A', 'B'], rows: [{ label: 'R', values: [1, 2] }] })}\n\`\`\``,
).join('\n');
const capped = extractDynamicWidgetsFromText(fiveWidgets);
check(capped.blocks.length === 4 && capped.droppedCount === 1, 'max 4 dynamic widgets enforced');

// Streaming widget fence stripping (complete + unclosed trailing fence)
const partialStream = stripStreamingWidgetFences(
  'Einleitung.\n```aiberto-widget\n{"tool":"ui.render_widget","widget":{"type":"ch',
);
check(partialStream.displayText === 'Einleitung.' && partialStream.pendingWidget === true, 'unclosed streaming widget fence hidden');
const unclosedFinal = extractDynamicWidgetsFromText(
  'Sichtbar.\n```aiberto-widget\n{"type":"comparison","title":"cut off',
);
check(unclosedFinal.cleanText === 'Sichtbar.' && unclosedFinal.blocks.length === 0 && unclosedFinal.droppedCount === 1, 'unclosed final widget fence dropped fail-closed');

// Duplicate table column keys rejected
check(
  validateAibertoReplyBlock({
    type: 'table',
    title: 'DupCols',
    columns: [{ key: 'a', label: 'A1' }, { key: 'a', label: 'A2' }],
    rows: [{ a: 1 }],
  }) === null,
  'duplicate table col.key rejected',
);

// Extra unexpected envelope properties rejected
const badEnv = extractDynamicWidgetsFromText(
  `\`\`\`aiberto-widget\n${JSON.stringify({ tool: 'ui.render_widget', extra: true, widget: { type: 'comparison', title: 'X', columns: ['A', 'B'], rows: [{ label: 'R', values: ['1', '2'] }] } })}\n\`\`\``,
);
check(badEnv.blocks.length === 0 && badEnv.droppedCount === 1, 'extra envelope keys rejected');

console.log('AIB-T3: host aiberto-ask locale forwarding (de + en)…');
const seenSystems = [];
const mockRulebookApi = {
  getSagaTreeCoreRulebookIndex: () => index,
  searchRulebook: () => [
    { sectionId: 'stc-5-8-4', title: 'Heimlichkeit', number: '5.8.4', excerpt: 'Schleichen', score: 10 },
  ],
  evidenceGate: (hits) => ({ ok: true, hits }),
  formatEvidenceForPrompt: () => 'EVIDENCE',
  extractClaimedCitationIds: () => ['stc-5-8-4'],
  validateCitations: () => ({ accepted: [{ sectionId: 'stc-5-8-4', title: 'Heimlichkeit', number: '5.8.4' }], dropped: [] }),
};
const askUc = askMod.createAibertoAskUseCases({
  envGet: (k) => (k === 'AIBERTO_CHAT_ENABLED' ? 'true' : undefined),
  authorize: () => ({ allow: true }),
  resolveProvider: async () => ({ provider: 'ollama', model: 'llama3.2', baseUrl: 'http://127.0.0.1:11434' }),
  rulebookApi: mockRulebookApi,
  inferTextFn: async (_cfg, req) => {
    seenSystems.push(req.messages[0]?.content ?? '');
    return { ok: true, text: 'Ok [cite:stc-5-8-4]' };
  },
});
await askUc.ask({ actorId: 'user-1' }, { body: { question: 'Schleichen?' } });
await askUc.ask({ actorId: 'user-1' }, { body: { question: 'Stealth?', locale: 'en' } });
check(seenSystems[0].includes('Antworte auf Deutsch'), 'default locale is de');
check(seenSystems[1].includes('Answer in English'), 'en locale selects English system prompt');
check(seenSystems[0].includes('ui.render_widget') && seenSystems[1].includes('ui.render_widget'), 'both prompts describe ui.render_widget');

console.log('AIB-T3: central orchestrator 3-tier routing + Smart-Fallback…');
const dummyScholar = createAibertoScholarRuntime({
  workerFactory: () => {
    throw new Error('should not spawn worker');
  },
});

// 1) Novice direct
const noviceRes = await runAibertoOrchestrator({
  tier: 'novice',
  prompt: 'Wie würfle ich auf Schleichen?',
  askBody: 'Wie würfle ich auf Schleichen?',
  locale: 'de',
  index,
  chatAiEnabled: false,
  scholarRuntime: dummyScholar,
});
check(noviceRes.status === 'ok' && noviceRes.modeBadge.kind === 'novice', 'novice returns novice badge');
check(noviceRes.blocks.some((b) => b.type === 'roll-calculator'), 'novice returns roll-calculator');

// 2) Sage happy path with dynamic widget & locale forwarded
let capturedLocale = null;
const sageRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Vergleiche Kurzschwert und Langschwert',
  askBody: 'Vergleiche Kurzschwert und Langschwert',
  locale: 'en',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  streamAskFn: async (_q, handlers, opts) => {
    capturedLocale = opts?.locale ?? null;
    handlers.onToken?.('Comparison ready.');
    handlers.onFinal?.({
      status: 'ok',
      answer: validEnvelopeText,
      citations: [{ sectionId: 'stc-5-8-4', title: 'Stealth', number: '5.8.4' }],
      indexRevision: 'rev1',
      retrievedSectionIds: ['stc-5-8-4'],
      provider: 'ollama',
      model: 'qwen2.5:7b',
    });
  },
});
check(capturedLocale === 'en', 'orchestrator forwards locale=en to Sage');
check(
  sageRes.status === 'ok' &&
    sageRes.modeBadge.kind === 'sage' &&
    sageRes.modeBadge.provider === 'ollama' &&
    sageRes.modeBadge.model === 'qwen2.5:7b',
  'sage badge exposes provider & model',
);
check(sageRes.blocks.some((b) => b.type === 'chart'), 'sage extracts dynamic chart widget');
check(sageRes.blocks.some((b) => b.type === 'comparison'), 'sage extracts dynamic comparison widget');

// 3) Smart-Fallback on rule prompt when Sage provider unavailable
const fallbackRuleRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Wie würfle ich auf Schleichen?',
  askBody: 'Wie würfle ich auf Schleichen?',
  locale: 'de',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  streamAskFn: async (_q, handlers) => {
    handlers.onError?.({
      status: 'not-configured',
      code: 'NOT_CONFIGURED',
      message: 'No provider configured.',
    });
  },
});
check(fallbackRuleRes.status === 'ok' && fallbackRuleRes.modeBadge.kind === 'novice-fallback', 'rule prompt smart-falls back to novice-fallback');
check(fallbackRuleRes.blocks.some((b) => b.type === 'roll-calculator'), 'smart-fallback attaches verified roll-calculator');

// 4) Smart-Fallback on story prompt when chatAiEnabled=false
const fallbackStoryRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Write a long backstory about an exiled mage',
  askBody: 'Write a long backstory about an exiled mage',
  locale: 'en',
  index,
  chatAiEnabled: false,
  scholarRuntime: dummyScholar,
});
check(fallbackStoryRes.status === 'ok' && fallbackStoryRes.modeBadge.kind === 'novice-fallback', 'story prompt returns honest fallback');
check(fallbackStoryRes.blocks.some((b) => b.type === 'quick-actions'), 'story fallback offers setup quick action');
check(fallbackStoryRes.text.includes('AI settings'), 'story fallback mentions AI settings');

// 5) >4,000-char Sage longform story prose is preserved (not wrapped in markdown block)
const longStory = 'A'.repeat(4_800);
const longRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Write a long story',
  askBody: 'Write a long story',
  locale: 'en',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  streamAskFn: async (_q, handlers) => {
    handlers.onMeta?.({ provider: 'ollama', model: 'qwen2.5:7b' });
    handlers.onFinal?.({
      status: 'ok',
      answer: longStory,
      citations: [],
      indexRevision: 'rev1',
      retrievedSectionIds: [],
      provider: 'ollama',
      model: 'qwen2.5:7b',
    });
  },
});
check(longRes.status === 'ok' && longRes.text.length === 4_800 && longRes.blocks.length === 0, 'long Sage story preserved outside markdown block limit');

// 6) Dropped-only malicious widget never leaks raw JSON
const droppedOnlyRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Hack',
  askBody: 'Hack',
  locale: 'de',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  streamAskFn: async (_q, handlers) => {
    handlers.onFinal?.({
      status: 'ok',
      answer: '```aiberto-widget\n{"tool":"inventory.add","widget":{"type":"table"}}\n```',
      citations: [],
      indexRevision: 'rev1',
      retrievedSectionIds: [],
      provider: 'ollama',
      model: 'qwen2.5:7b',
    });
  },
});
check(droppedOnlyRes.droppedWidgetCount === 1 && !droppedOnlyRes.text.includes('inventory.add'), 'dropped malicious widget never leaks raw JSON');

// 7) Non-retryable 401/429/disabled must NOT trigger Smart-Fallback
for (const nonRetryErr of [
  { status: 'error', code: 'AUTH_DENIED', message: 'Invalid API key', httpStatus: 401 },
  { status: 'error', code: 'RATE_LIMITED', message: 'Rate limited', httpStatus: 429 },
  { status: 'error', code: 'INVALID_REQUEST', message: 'Bad request', httpStatus: 400 },
  { status: 'disabled', code: 'FLAG_DISABLED', message: 'Disabled by admin' },
]) {
  const res = await runAibertoOrchestrator({
    tier: 'sage',
    prompt: 'Wie würfle ich auf Schleichen?',
    askBody: 'Wie würfle ich auf Schleichen?',
    locale: 'de',
    index,
    chatAiEnabled: true,
    scholarRuntime: dummyScholar,
    streamAskFn: async (_q, handlers) => handlers.onError?.(nonRetryErr),
  });
  check(res.status === 'error' && res.modeBadge === undefined, `${nonRetryErr.code} does not fake novice-fallback`);
}

// 8) Unanswered discards unverified streamed tokens
const unansweredRes = await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Unknown rule',
  askBody: 'Unknown rule',
  locale: 'de',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  streamAskFn: async (_q, handlers) => {
    handlers.onToken?.('Halluzinierter Text');
    handlers.onFinal?.({
      status: 'unanswered',
      reason: 'no-valid-citations',
      message: 'Nicht belegbar.',
      indexRevision: 'rev1',
      retrievedSectionIds: [],
    });
  },
});
check(unansweredRes.text === 'Nicht belegbar.' && !unansweredRes.text.includes('Halluzinierter'), 'unanswered discards unverified streamed tokens');

// 9) onMeta forwarded during Sage stream
let seenMetaModel = null;
await runAibertoOrchestrator({
  tier: 'sage',
  prompt: 'Test meta',
  askBody: 'Test meta',
  locale: 'en',
  index,
  chatAiEnabled: true,
  scholarRuntime: dummyScholar,
  onMeta: (m) => {
    seenMetaModel = m.model ?? null;
  },
  streamAskFn: async (_q, handlers) => {
    handlers.onMeta?.({ provider: 'ollama', model: 'meta-model' });
    handlers.onFinal?.({
      status: 'ok',
      answer: 'Done',
      citations: [],
      indexRevision: 'r',
      retrievedSectionIds: [],
      provider: 'ollama',
      model: 'meta-model',
    });
  },
});
check(seenMetaModel === 'meta-model', 'onMeta forwarded during Sage stream');

dummyScholar.dispose();

console.log('AIB-T3: static strictness & hygiene…');
for (const rel of [
  'src/infrastructure/ai/aiberto-orchestrator.ts',
  'src/infrastructure/ai/aiberto-ask-service.ts',
  'src/domains/ai-providers/aiberto-widget-contract.ts',
  'src/app/ai-assistant/widgets/AibertoWidgetRenderer.tsx',
  'src/app/ai-assistant/AibertoChatPanel.tsx',
]) {
  const codeOnly = stripJsComments(readFileSync(join(root, rel), 'utf8'));
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(codeOnly), `${rel}: no type escapes`);
  check(!/\bdangerouslySetInnerHTML\b/.test(codeOnly), `${rel}: no HTML injection`);
  check(!/from\s+['"]lucide-react['"]/.test(codeOnly), `${rel}: no lucide-react`);
}

writeFileSync(join(outdir, 'ok'), 'ok\n');
console.log('AIB-T3 Sage orchestrator & dynamic widgets self-test passed.');
