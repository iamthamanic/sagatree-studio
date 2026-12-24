#!/usr/bin/env node
/**
 * PR 2 self-test — bilingual offline Novice phrase bank (225 DE + 225 EN),
 * 12-turn anti-repetition ring buffer, context interpolation, purity & < 10 ms speed.
 * Location: scripts/aiberto-novice-phrases.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-novice-phrases');
mkdirSync(outdir, { recursive: true });

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}
function check(condition, message) {
  if (!condition) fail(message);
}

// 1. Purity checks
const bankSrc = readFileSync(join(root, 'src/domains/ai-providers/novice-phrase-bank.ts'), 'utf8');
check(!/from\s+['"]react['"]/.test(bankSrc), 'novice-phrase-bank has zero React import');
check(!/\bfetch\s*\(/.test(bankSrc), 'novice-phrase-bank has zero fetch() calls');
check(!/\bwindow\./.test(bankSrc), 'novice-phrase-bank has zero window access');
check(!/\bdocument\./.test(bankSrc), 'novice-phrase-bank has zero document access');
check(!/eslint-disable/.test(bankSrc), 'novice-phrase-bank has zero eslint-disable comments');

const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild available');

const tiersOut = join(outdir, 'aiberto-tiers.mjs');
const rbOut = join(outdir, 'rulebook.mjs');
execFileSync(esbuild, [join(root, 'src/domains/ai-providers/aiberto-tiers.ts'), '--bundle', '--platform=node', '--format=esm', '--outfile=' + tiersOut], { stdio: 'inherit' });
execFileSync(esbuild, [join(root, 'src/domains/rulebook/index.ts'), '--bundle', '--platform=node', '--format=esm', '--outfile=' + rbOut], { stdio: 'inherit' });

const ai = await import(pathToFileURL(tiersOut).href);
const rb = await import(pathToFileURL(rbOut).href);
const index = rb.getSagaTreeCoreRulebookIndex();

// 2. Phrase counts & uniqueness
const stats = ai.getNovicePhraseBankStats();
check(stats.deTotal >= 200, `expected >= 200 DE phrases, got ${stats.deTotal}`);
check(stats.enTotal >= 200, `expected >= 200 EN phrases, got ${stats.enTotal}`);

for (const locale of ['de', 'en']) {
  const bank = ai.getNovicePhraseBank(locale);
  const allTexts = new Set();
  const allIds = new Set();
  for (const cat of ai.NOVICE_PHRASE_CATEGORIES) {
    const entries = bank[cat];
    check(entries.length >= 20, `${locale}:${cat} expected >= 20 phrases, got ${entries.length}`);
    for (const entry of entries) {
      check(!allIds.has(entry.id), `duplicate phrase id ${entry.id}`);
      check(!allTexts.has(entry.text), `duplicate phrase text in ${locale}:${cat}: ${entry.text}`);
      check(entry.text.trim().length >= 15, `phrase too short in ${locale}:${cat}: ${entry.id}`);
      allIds.add(entry.id);
      allTexts.add(entry.text);
    }
  }
}

// 3. Anti-repetition ring buffer (12 consecutive turns NEVER repeat phraseId, even WITH openers!)
for (const locale of ['de', 'en']) {
  for (const cat of ['greeting', 'no_hit', 'gm_player_tip', 'smalltalk']) {
    let recent = [];
    const seen = new Set();
    for (let i = 0; i < 12; i += 1) {
      const res = ai.composeNovicePhrase({
        category: cat,
        locale,
        seed: `same-seed-${i % 2}`,
        recentPhraseIds: recent,
        includeOpener: cat === 'gm_player_tip',
      });
      check(!seen.has(res.phraseId), `${locale}:${cat} repeated phraseId ${res.phraseId} within 12 turns`);
      seen.add(res.phraseId);
      recent = res.usedPhraseIds;
    }
  }
}

// 3b. Sage-only upgrade hints never recommend Scholar & contain zero raw markdown asterisks
for (const locale of ['de', 'en']) {
  let recent = [];
  for (let i = 0; i < 12; i += 1) {
    const res = ai.composeNovicePhrase({
      category: 'llm_upgrade_hint',
      locale,
      seed: `sage-upg-${i}`,
      recentPhraseIds: recent,
      includeOpener: false,
      requiredTier: 'sage',
    });
    check(!res.text.includes('**'), `upgrade hint ${res.phraseId} contains raw **`);
    check(!/\b(Gelehrter|Scholar)\b/i.test(res.text), `Sage upgrade hint ${res.phraseId} wrongly mentioned Scholar: ${res.text}`);
    recent = res.usedPhraseIds;
  }
}

// 4. Ring buffer API checks
const ring = ai.createNovicePhraseRingBuffer(12);
for (let i = 0; i < 15; i += 1) ring.push(`p-${i}`);
check(ring.recent().length === 12, 'ring buffer caps at 12');
check(!ring.has('p-0') && ring.has('p-14'), 'ring buffer evicts oldest entries');

// 5. Context interpolation & sanitization
const greeted = ai.composeNovicePhrase({
  category: 'greeting',
  locale: 'de',
  seed: 'ctx-test',
  context: { characterName: 'Lyra*`', sagaName: 'Nebelchronik' },
  includeOpener: false,
});
check(greeted.text.includes('Lyra') && !greeted.text.includes('`'), 'characterName interpolated & sanitized');
check(greeted.text.includes('Nebelchronik'), 'sagaName interpolated');

// 6. Conversational detector + hijack-proof guards + live engine wiring
check(ai.isStandaloneGreeting('Hallo Aiberto!'), 'DE greeting with vocative detected');
check(ai.isStandaloneGreeting('Hey there!'), 'EN greeting with vocative detected');
check(!ai.isStandaloneGreeting(''), 'empty prompt is not a greeting');
check(ai.detectNoviceConversationalCategory('Gib mir einen SL-Tipp') === 'gm_player_tip', 'DE GM tip detected');
check(ai.detectNoviceConversationalCategory('Give me a worldbuilding tip') === 'encouragement_world', 'EN world encouragement detected');
check(ai.detectNoviceConversationalCategory('Danke!') === 'smalltalk', 'DE thanks smalltalk detected');
check(ai.detectNoviceConversationalCategory('Wie würfle ich auf Schleichen?') === null, 'roll query not hijacked');
check(ai.detectNoviceConversationalCategory('initiative tip') === null, 'initiative tip not hijacked');
check(ai.detectNoviceConversationalCategory('cool crit rule') === null, 'cool crit rule not hijacked');
check(ai.detectNoviceConversationalCategory('danke, wie funktioniert initiative?') === null, 'mixed thanks+rule not hijacked');
const initTipRes = ai.runAibertoNoviceEngine({
  prompt: 'initiative tip',
  locale: 'en',
  index,
  activeTier: 'novice',
});
check(initTipRes.hits.length > 0, 'initiative tip still returns real rulebook hits');
const critRes = ai.runAibertoNoviceEngine({
  prompt: 'cool crit rule',
  locale: 'en',
  index,
  activeTier: 'novice',
});
check(critRes.hits.length > 0, 'cool crit rule still returns real rulebook hits');
const sageRes = ai.runAibertoNoviceEngine({
  prompt: 'Schreibe mir eine lange Geschichte',
  locale: 'de',
  index,
  activeTier: 'novice',
});
check(sageRes.summaryText === '', 'upgrade-card summaryText empty (no duplicate prose)');
check(sageRes.blocks[0]?.type === 'upgrade-card' && !sageRes.blocks[0].explanation.includes('**'), 'upgrade-card has zero raw markdown');

const missRes = ai.runAibertoNoviceEngine({
  prompt: 'xyzzyfoobarblarg999',
  locale: 'de',
  index,
  activeTier: 'novice',
});
check(missRes.hits.length === 0, 'gibberish query has 0 rule hits');
check(missRes.usedPhraseIds.length > 0, 'no-hit uses phrase bank');
check(missRes.blocks.some((b) => b.type === 'quick-actions' && b.actions.length >= 2), 'no-hit returns follow-up chips');

// 7. Speed budget (< 10 ms average per composeNovicePhrase call)
const t0 = performance.now();
for (let i = 0; i < 200; i += 1) {
  ai.composeNovicePhrase({
    category: 'gm_player_tip',
    locale: i % 2 === 0 ? 'de' : 'en',
    seed: `bench-${i}`,
    context: { sagaName: 'TestSaga', characterName: 'Kael' },
  });
}
const avgMs = (performance.now() - t0) / 200;
check(avgMs < 10, `expected < 10ms avg composition, got ${avgMs.toFixed(3)}ms`);

console.log(`PASS: aiberto-novice-phrases (DE=${stats.deTotal}, EN=${stats.enTotal}, avg=${avgMs.toFixed(3)}ms/call, 12-turn anti-repeat OK)`);
