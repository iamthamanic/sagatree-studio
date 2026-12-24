#!/usr/bin/env node
/**
 * AIB-T1 self-test — tier contract, intent classifier (de/en), widget validation,
 * offline Novice engine (BM25/synonym/fuzzy + roll calc + radar + inventory + upgrade cards).
 * Location: scripts/aiberto-t1-tiers-novice.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-t1-tiers-novice');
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

console.log('AIB-T1: bundle domains/ai-providers + rulebook…');
const domainOut = join(outdir, 'ai-providers.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/domains/ai-providers/aiberto-tiers.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + domainOut,
  ],
  { stdio: 'inherit' },
);
const rulebookOut = join(outdir, 'rulebook.mjs');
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

const ai = await import(pathToFileURL(domainOut).href);
const rb = await import(pathToFileURL(rulebookOut).href);

const {
  AIBERTO_TIERS,
  AIBERTO_TIER_LABELS,
  AIBERTO_TIER_CAPABILITIES,
  tierHasCapability,
  requiredTierForCapability,
  classifyAibertoIntent,
  computeD20SuccessProbabilityPct,
  buildStandardDcProbabilities,
  validateAibertoReplyBlock,
  isAllowlistedAibertoNavigateTarget,
  normalizeAibertoNavigateTarget,
  computeGlobalExperienceBonus,
  computeApplicableExperienceBonus,
  expandBilingualSynonyms,
  runAibertoNoviceEngine,
} = ai;

const index = rb.getSagaTreeCoreRulebookIndex();

console.log('AIB-T1: tier contract & capabilities…');
check(JSON.stringify(AIBERTO_TIERS) === JSON.stringify(['novice', 'scholar', 'sage']), 'tier order');
check(AIBERTO_TIER_LABELS.novice.de === 'Novize' && AIBERTO_TIER_LABELS.novice.en === 'Novice', 'novice labels');
check(AIBERTO_TIER_LABELS.scholar.de === 'Gelehrter' && AIBERTO_TIER_LABELS.scholar.en === 'Scholar', 'scholar labels');
check(AIBERTO_TIER_LABELS.sage.de === 'Weiser' && AIBERTO_TIER_LABELS.sage.en === 'Sage', 'sage labels');

check(tierHasCapability('novice', 'rulebook.lookup'), 'novice rulebook.lookup');
check(tierHasCapability('novice', 'character.roll_calc'), 'novice roll_calc');
check(tierHasCapability('novice', 'widgets.deterministic'), 'novice deterministic widgets');
check(!tierHasCapability('novice', 'chat.freeform_explain'), 'novice lacks freeform_explain');
check(!tierHasCapability('novice', 'story.longform'), 'novice lacks story.longform');
check(tierHasCapability('scholar', 'chat.freeform_explain'), 'scholar freeform_explain');
check(tierHasCapability('scholar', 'brainstorm.short'), 'scholar brainstorm.short');
check(!tierHasCapability('scholar', 'tools.write_confirmed'), 'scholar lacks write_confirmed');
check(!tierHasCapability('scholar', 'widgets.ai_dynamic'), 'scholar lacks ai_dynamic');
check(tierHasCapability('sage', 'story.longform'), 'sage story.longform');
check(tierHasCapability('sage', 'tools.write_confirmed'), 'sage tools.write_confirmed');
check(tierHasCapability('sage', 'widgets.ai_dynamic'), 'sage widgets.ai_dynamic');
check(requiredTierForCapability('story.longform') === 'sage', 'story requires sage');
check(AIBERTO_TIER_CAPABILITIES.sage.length > AIBERTO_TIER_CAPABILITIES.scholar.length, 'monotonic tiers');

console.log('AIB-T1: bilingual intent classifier (de + en)…');
check(classifyAibertoIntent('Wie würfle ich auf Schleichen?', 'novice', 'de').intent === 'roll_calc', 'de roll_calc');
check(classifyAibertoIntent('How do I roll stealth?', 'novice', 'en').intent === 'roll_calc', 'en roll_calc');
check(classifyAibertoIntent('Zeige meine Charakter-Attribute', 'novice', 'de').intent === 'sheet_inspect', 'de sheet_inspect');
check(classifyAibertoIntent('Show my inventory weight', 'novice', 'en').intent === 'sheet_inspect', 'en inventory sheet_inspect');
check(classifyAibertoIntent('Öffne die Bibliothek', 'novice', 'de').intent === 'app_navigate', 'de app_navigate');
check(classifyAibertoIntent('Go to settings', 'novice', 'en').intent === 'app_navigate', 'en app_navigate');
check(classifyAibertoIntent('Was ist ein kritischer Treffer?', 'novice', 'de').intent === 'rulebook_lookup', 'de rulebook crit');
check(classifyAibertoIntent('How does initiative work?', 'novice', 'en').intent === 'rulebook_lookup', 'en rulebook initiative');

const deBrainstorm = classifyAibertoIntent('Gib mir 5 NPC-Ideen für eine Taverne', 'novice', 'de');
check(deBrainstorm.allowed === false && deBrainstorm.upgradeRequired?.requiredTier === 'scholar', 'de brainstorm -> scholar upgrade');
const enBrainstorm = classifyAibertoIntent('Brainstorm 5 ideas for a harbor tavern', 'novice', 'en');
check(enBrainstorm.allowed === false && enBrainstorm.upgradeRequired?.requiredTier === 'scholar', 'en brainstorm -> scholar upgrade');

const deStory = classifyAibertoIntent('Schreibe mir eine lange Abenteuergeschichte', 'novice', 'de');
check(deStory.allowed === false && deStory.upgradeRequired?.requiredTier === 'sage', 'de story -> sage upgrade');
const enStory = classifyAibertoIntent('Write a long campaign backstory for my rogue', 'scholar', 'en');
check(enStory.allowed === false && enStory.upgradeRequired?.requiredTier === 'sage', 'en story on scholar -> sage upgrade');

const deWrite = classifyAibertoIntent('Füge ein Langschwert hinzu', 'novice', 'de');
check(deWrite.allowed === false && deWrite.upgradeRequired?.requiredTier === 'sage', 'de write -> sage upgrade');
const enWrite = classifyAibertoIntent('Add a potion to my inventory', 'scholar', 'en');
check(enWrite.allowed === false && enWrite.upgradeRequired?.requiredTier === 'sage', 'en write -> sage upgrade');
check(classifyAibertoIntent('Add a potion to my inventory', 'sage', 'en').allowed === true, 'en write allowed on sage');

console.log('AIB-T1: exact d20 probability & applicable EB math…');
check(computeD20SuccessProbabilityPct(0, 1) === 100, 'bonus 0 dc 1 = 100%');
check(computeD20SuccessProbabilityPct(0, 11) === 50, 'bonus 0 dc 11 = 50%');
check(computeD20SuccessProbabilityPct(0, 20) === 5, 'bonus 0 dc 20 = 5%');
check(computeD20SuccessProbabilityPct(0, 25) === 0, 'bonus 0 dc 25 = 0%');
check(computeD20SuccessProbabilityPct(5, 15) === 55, 'bonus +5 dc 15 = 55%');
check(computeD20SuccessProbabilityPct(-5, 12) === 20, 'bonus -5 dc 12 = 20%');
check(computeD20SuccessProbabilityPct(15, 18) === 90, 'bonus +15 dc 18 = 90%');
const dcs = buildStandardDcProbabilities(7, 'de');
check(dcs.length === 4 && dcs.map((d) => d.dc).join(',') === '8,12,15,18', 'standard DCs 8/12/15/18');
// Canonical SagaTree Core §4.1 / §5.3 EB: Lv 1-4=+1, 5-8=+2, 9-12=+3, 13-16=+4, 17-20=+5
check(computeGlobalExperienceBonus(1) === 1, 'Lv 1 global EB = 1');
check(computeGlobalExperienceBonus(4) === 1, 'Lv 4 global EB = 1');
check(computeGlobalExperienceBonus(5) === 2, 'Lv 5 global EB = 2');
check(computeGlobalExperienceBonus(9) === 3, 'Lv 9 global EB = 3');
check(computeGlobalExperienceBonus(17) === 5, 'Lv 17 global EB = 5');
check(computeApplicableExperienceBonus(4, 0) === 0, 'rank 0 -> EB 0');
check(computeApplicableExperienceBonus(4, 2) === 3, 'global 4 rank 2 -> EB 3');
check(computeApplicableExperienceBonus(2, 4) === 2, 'global 2 rank 4 -> EB 2');
check(classifyAibertoIntent('Gib mir ein Beispiel für Drive', 'novice', 'de').intent === 'rulebook_lookup', 'example query not write_action');
check(classifyAibertoIntent('Was ist eine Probe?', 'novice', 'de').intent === 'rulebook_lookup', 'rule explanation stays rulebook_lookup');

console.log('AIB-T1: widget validator fail-closed security…');
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'Test',
    xKey: 'label',
    series: [{ dataKey: 'v', label: 'Val', colorToken: 'cyan' }],
    data: [{ label: 'A', v: 10 }],
  }) !== null,
  'valid bar chart accepted',
);
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'pie',
    title: 'Bad',
    xKey: 'label',
    series: [{ dataKey: 'v', label: 'Val' }],
    data: [{ label: 'A', v: 10 }],
  }) === null,
  'unknown chartType rejected',
);
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'NaN',
    xKey: 'label',
    series: [{ dataKey: 'v', label: 'Val' }],
    data: [{ label: 'A', v: Number.NaN }],
  }) === null,
  'NaN chart value rejected',
);
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'TooBig',
    xKey: 'label',
    series: [{ dataKey: 'v', label: 'Val' }],
    data: Array.from({ length: 51 }, (_, i) => ({ label: `r${i}`, v: i })),
  }) === null,
  '>50 chart rows rejected',
);
check(
  validateAibertoReplyBlock({ type: 'markdown', text: '<script>alert(1)</script>' }) === null,
  'XSS script tag rejected',
);
check(
  validateAibertoReplyBlock({
    type: 'quick-actions',
    actions: [{ id: 'a1', label: 'Hack', kind: 'navigate', target: 'javascript:alert(1)' }],
  }) === null,
  'javascript: navigate target rejected',
);
check(
  validateAibertoReplyBlock({
    type: 'quick-actions',
    actions: [{ id: 'a2', label: 'Secret', kind: 'navigate', target: '/admin/secret' }],
  }) === null,
  'non-allowlisted navigate target rejected',
);
check(isAllowlistedAibertoNavigateTarget('/library/worlds') === true, 'allowlisted world path ok');
check(normalizeAibertoNavigateTarget('/library?redirect=https://evil.example') === '/library', 'query stripped');
check(normalizeAibertoNavigateTarget('/library/%2e%2e/admin') === null, 'encoded traversal rejected');
check(isAllowlistedAibertoNavigateTarget('//evil.com') === false, 'protocol-relative denied');
check(
  validateAibertoReplyBlock({ type: 'markdown', text: 'action = 1, condition = ok' }) !== null,
  'ordinary prose with on= words allowed',
);
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'Proto',
    xKey: '__proto__',
    series: [{ dataKey: 'v', label: 'Val' }],
    data: [{ __proto__: 'A', v: 1 }],
  }) === null,
  '__proto__ xKey rejected',
);
check(
  validateAibertoReplyBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'Dup',
    xKey: 'label',
    series: [
      { dataKey: 'v', label: 'A' },
      { dataKey: 'v', label: 'B' },
    ],
    data: [{ label: 'X', v: 1 }],
  }) === null,
  'duplicate series dataKey rejected',
);

console.log('AIB-T1: offline Novice engine & bilingual synonyms…');
const stealthSyns = expandBilingualSynonyms('stealth');
check(stealthSyns.includes('heimlichkeit') && stealthSyns.includes('schleichen'), 'stealth expands to DE');
const critSyns = expandBilingualSynonyms('kritisch');
check(critSyns.includes('crit') && critSyns.includes('erfolgsgrad'), 'kritisch expands to EN/core');

const deRollRes = runAibertoNoviceEngine({
  prompt: 'Wie würfle ich auf Schleichen?',
  locale: 'de',
  index,
  character: {
    name: 'Lyra',
    level: 5,
    attributes: { ST: 1, GE: 4, AU: 2, VE: 2, WA: 3, CH: 2 },
    skills: { heimlichkeit: { rank: 2, attribute: 'GE' } },
  },
});
check(deRollRes.usedFallbackCharacter === false, 'live character used');
const calcBlock = deRollRes.blocks.find((b) => b.type === 'roll-calculator');
check(Boolean(calcBlock), 'roll-calculator block rendered');
// Canonical SagaTree Core §4.1/§5.3: Level 5 => globalEB=2; rank 2 => min(2, 3)=2; GE 4 + rank 2 + EB 2 = +8
check(calcBlock.totalBonus === 8, `expected totalBonus 8, got ${calcBlock.totalBonus}`);
check(deRollRes.blocks.some((b) => b.type === 'chart' && b.chartType === 'bar'), 'bar chart attached');

const enRollRes = runAibertoNoviceEngine({ prompt: 'How do I roll stealth?', locale: 'en', index });
check(enRollRes.blocks.some((b) => b.type === 'roll-calculator' && b.skillName === 'Stealth'), 'en stealth calc');

const statsRes = runAibertoNoviceEngine({ prompt: 'Zeige Charakter-Attribute', locale: 'de', index });
check(statsRes.blocks.some((b) => b.type === 'chart' && b.chartType === 'radar'), 'attribute radar rendered');

const invRes = runAibertoNoviceEngine({ prompt: 'How full is my inventory?', locale: 'en', index });
check(invRes.blocks.some((b) => b.type === 'chart' && b.chartType === 'bar'), 'inventory bar chart rendered');
check(invRes.blocks.some((b) => b.type === 'table'), 'inventory table rendered');

const critLookup = runAibertoNoviceEngine({ prompt: 'crit', locale: 'en', index });
check(critLookup.hits.some((h) => h.sectionId === 'stc-2-2' || h.sectionId === 'stc-8-2'), 'crit finds §2.2 or §8.2');

const initLookup = runAibertoNoviceEngine({ prompt: 'initiative', locale: 'en', index });
check(initLookup.hits.some((h) => h.sectionId === 'stc-6-3'), 'initiative finds §6.3');

const upgRes = runAibertoNoviceEngine({
  prompt: 'Schreibe mir eine lange Abenteuergeschichte',
  locale: 'de',
  index,
});
check(
  upgRes.blocks.some((b) => b.type === 'upgrade-card' && b.requiredTier === 'sage'),
  'story prompt emits sage upgrade-card',
);

console.log('AIB-T1: static strictness & domain purity…');
const domainFiles = [
  'src/domains/ai-providers/aiberto-tier-contract.ts',
  'src/domains/ai-providers/aiberto-widget-contract.ts',
  'src/domains/ai-providers/aiberto-novice-engine.ts',
];
import { stripJsComments } from './architecture-boundary-check.mjs';

for (const rel of domainFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  const codeOnly = stripJsComments(src);
  check(!/from\s+['"]react['"]/.test(codeOnly), `${rel}: React-free`);
  check(!/\b(?:window|document|localStorage|fetch)\b/.test(codeOnly), `${rel}: DOM/HTTP-free`);
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(codeOnly), `${rel}: no type escapes`);
}
const uiFiles = [
  'src/app/ai-assistant/widgets/AibertoWidgetRenderer.tsx',
  'src/app/ai-assistant/AibertoTierHeader.tsx',
  'src/app/ai-assistant/AibertoChatPanel.tsx',
  'src/app/ai-assistant/AibertoCompanion.tsx',
  'src/app/ai-assistant/aiberto-prefs.ts',
];
for (const rel of uiFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  const codeOnly = stripJsComments(src);
  check(!/\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|document\.write)\b/.test(codeOnly), `${rel}: no raw HTML sinks`);
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(codeOnly), `${rel}: no type escapes`);
  check(!/from\s+['"]lucide-react['"]/.test(codeOnly), `${rel}: no lucide-react`);
}

writeFileSync(join(outdir, 'ok'), 'ok\n');
console.log('AIB-T1 tiers, novice engine & widgets self-test passed.');
