#!/usr/bin/env node
/**
 * AIberto Novice 2.0 self-test (#1566) — validates:
 * 1. >= 25 visual rule guides x exact 5 edge-case FAQs (>= 125 FAQs), 100% valid § citations.
 * 2. Zero raw ``` fences and zero broken mid-word snippets in Novice replies.
 * 3. Unified 5-source hybrid search benchmark (>= 30 real player queries, >= 90% Top-1, < 20 ms avg).
 * 4. Live character context binding, §8.3 Highest Protection wins, §10.2 carry capacity, exact odds.
 * 5. Legacy CharacterAssistantButton/Drawer removed & static AU/DS hygiene on new/modified UI.
 * Location: scripts/aiberto-novice-2-0.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-novice-2-0');
mkdirSync(outdir, { recursive: true });

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const esbuild = [
  join(root, 'node_modules', '.bin', 'esbuild'),
  join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
].find((p) => existsSync(p));
check(esbuild, 'esbuild binary available');

execFileSync(
  esbuild,
  [join(root, 'src/domains/rulebook/index.ts'), '--bundle', '--platform=node', '--format=esm', `--outfile=${join(outdir, 'rulebook.mjs')}`],
  { stdio: 'pipe' },
);
execFileSync(
  esbuild,
  [join(root, 'src/domains/rulebook/knowledge.ts'), '--bundle', '--platform=node', '--format=esm', `--outfile=${join(outdir, 'knowledge.mjs')}`],
  { stdio: 'pipe' },
);
execFileSync(
  esbuild,
  [join(root, 'src/domains/ai-providers/aiberto-tiers.ts'), '--bundle', '--platform=node', '--format=esm', `--outfile=${join(outdir, 'ai-providers.mjs')}`],
  { stdio: 'pipe' },
);

const rbBase = await import(pathToFileURL(join(outdir, 'rulebook.mjs')).href);
const rbKnowledge = await import(pathToFileURL(join(outdir, 'knowledge.mjs')).href);
const rb = { ...rbBase, ...rbKnowledge };
const ai = await import(pathToFileURL(join(outdir, 'ai-providers.mjs')).href);

const index = rb.getSagaTreeCoreRulebookIndex();
const guides = rb.listVisualRuleGuides();

console.log('Novice 2.0 [1/5]: visual rule guides & 100% § citation integrity…');
rb.assertVisualRuleGuides(guides, index);
const totalFaqs = guides.reduce((sum, g) => sum + g.faqs.length, 0);
check(guides.length >= 25, `Expected >= 25 visual guides, got ${guides.length}`);
check(totalFaqs === guides.length * 5 && totalFaqs >= 125, `Expected exact 5 FAQs/guide (>=125), got ${totalFaqs}`);
console.log(`  OK: ${guides.length} visual rule guides, ${totalFaqs} edge-case FAQs, 0 invalid citations.`);

console.log('Novice 2.0 [2/5]: fence-free & word-boundary snippet hygiene…');
const snippetQueries = [
  'Erkläre kurz Vorteil, Nachteil und sicheres Arbeiten',
  'Basischeck',
  'Traglast',
  'Stabilisieren',
  'Aktivierungscheck',
  'Gelegenheitsangriff',
  'Kritischer Schaden',
  'Verschnaufpause',
  'Drive',
  'Momentum',
  'Speziesmerkmale',
  'Kampfmanöver',
  'Erste Hilfe',
  'Erschöpfung',
  'Verteidigung',
  'Erfolgsgrade',
  'Widerstände',
  'Zielwerte',
  'Schutz und Rüstung',
  'Waffenmerkmale',
];
const BROKEN_START_RE = /^…\s?[a-zäöüß]{1,2}\s/;
for (const q of snippetQueries) {
  const res = ai.runAibertoNoviceEngine({ prompt: q, locale: 'de', index });
  check(!res.summaryText.includes('```'), `Raw fence leaked in summaryText for "${q}"`);
  check(!BROKEN_START_RE.test(res.summaryText.trim()), `Broken mid-word start in "${q}": ${res.summaryText.slice(0, 40)}`);
  for (const hit of rb.searchRulebook(index, q, { limit: 5 })) {
    check(!hit.snippet.includes('```'), `Raw fence leaked in searchRulebook snippet for "${q}"`);
    check(!BROKEN_START_RE.test(hit.snippet.trim()), `Broken mid-word start in rulebook hit for "${q}": ${hit.snippet.slice(0, 40)}`);
  }
}
console.log(`  OK: ${snippetQueries.length} queries fence-free & clean word boundaries.`);

console.log('Novice 2.0 [3/5]: 5-source unified index & >=30-query benchmark (< 20 ms avg)…');
const stats = rb.getUnifiedKnowledgeStats(index);
check(stats.visualGuides >= 25, `visualGuides=${stats.visualGuides}`);
check(stats.faqs >= 125, `faqs=${stats.faqs}`);
check(stats.rulebookSections === 204, `rulebookSections=${stats.rulebookSections}`);
check(stats.abilities === 155, `abilities=${stats.abilities}`);
check(stats.speciesTraits === 14, `speciesTraits=${stats.speciesTraits}`);
check(stats.speciesSubOptions === 29, `speciesSubOptions=${stats.speciesSubOptions}`);
check(stats.items >= 36, `items=${stats.items}`);
console.log(`  Index stats: ${JSON.stringify(stats)}`);

const BENCHMARK = [
  ['Basischeck Formel', (h) => h.guideId === 'basic-check'],
  ['Vorteil Nachteil aufheben', (h) => h.guideId === 'advantage-disadvantage'],
  ['Sicheres Arbeiten Take 10', (h) => h.guideId === 'safe-working'],
  ['Natürliche 20 kritisch', (h) => h.guideId === 'degrees-of-success'],
  ['Gruppencheck Gleichstand', (h) => h.guideId === 'difficulty-and-teamwork'],
  ['Gelegenheitsangrif', (h) => h.guideId === 'opportunity-attacks'], // typo
  ['Vorteill', (h) => h.guideId === 'advantage-disadvantage'], // typo
  ['Traglasst', (h) => h.guideId === 'carry-capacity-inventory'], // typo
  ['Plattenruestung Schutz', (h) => h.guideId === 'armor-and-protection'], // compound
  ['Kettenhemd + Plattenrüstung stapeln', (h) => h.guideId === 'armor-and-protection'],
  ['Bonusaktion im Zug', (h) => h.guideId === 'turn-actions'],
  ['Initiative Überraschung', (h) => h.guideId === 'initiative-surprise'],
  ['Greifen Schubsen Kampfmanöver', (h) => h.guideId === 'combat-maneuvers'],
  ['Kritischer Schaden verdoppeln', (h) => h.guideId === 'damage-and-crits'],
  ['Liegend Zustand aufstehen', (h) => h.guideId === 'conditions-stacking'],
  ['Erschöpfung Stufe 4', (h) => h.guideId === 'exhaustion-stealth'],
  ['Death save stabilisieren', (h) => h.guideId === 'dying-and-stabilize'], // D&D term
  ['Short rest Verschnaufpause', (h) => h.guideId === 'recovery-and-rest'], // D&D term
  ['Long rest volle Ruhe', (h) => h.guideId === 'recovery-and-rest'], // D&D term
  ['Erste Hilfe Medizin', (h) => h.guideId === 'first-aid'],
  ['Drive reroll Neuwurf', (h) => h.guideId === 'drive-resource'],
  ['Momentum Gruppenressource', (h) => h.guideId === 'momentum-resource'],
  ['Mana Zauberslots Aktivierungscheck', (h) => h.guideId === 'powers-and-activation'],
  ['Anwendbarer Erfahrungsbonus Rang 0', (h) => h.guideId === 'skills-and-eb'],
  ['Sekundäre Essenz Stufe 10', (h) => h.guideId === 'leveling-and-abilities'],
  ['AC Rüstungsklasse Verteidigung', (h) => h.guideId === 'derived-stats'], // D&D term
  ['Dunkelsicht', (h) => h.sourceKind === 'species-trait' || h.guideId === 'species-archetypes-essences'],
  ['Geschärfter Sinn', (h) => h.sourceKind === 'species-trait'],
  ['Gezielter Treffer', (h) => h.sourceKind === 'ability'],
  ['Kampfroutine', (h) => h.sourceKind === 'ability'],
  ['Langschwert', (h) => h.sourceKind === 'item'],
  ['Inventory 20 Slots', (h) => h.guideId === 'carry-capacity-inventory'],
  ['Bedrohungspunkte Boss', (h) => h.guideId === 'gm-encounters-hardness'],
  ['Verfolgungsjagd Distanzleiste', (h) => h.guideId === 'exploration-social'],
];

// Warm index
rb.searchUnifiedKnowledge('warmup', { index });
let passed = 0;
const t0 = performance.now();
for (const [query, predicate] of BENCHMARK) {
  const hits = rb.searchUnifiedKnowledge(query, { index, limit: 3 });
  if (hits[0] && predicate(hits[0])) {
    passed += 1;
  } else {
    console.warn(`  MISS: "${query}" -> top1=${hits[0]?.id} (${hits[0]?.title})`);
  }
}
const elapsedMs = performance.now() - t0;
const avgMs = elapsedMs / BENCHMARK.length;
const accuracy = (passed / BENCHMARK.length) * 100;
console.log(`  Benchmark: ${passed}/${BENCHMARK.length} Top-1 (${accuracy.toFixed(1)}%), avg=${avgMs.toFixed(2)} ms/query`);
check(accuracy >= 90, `Expected >= 90% Top-1 accuracy, got ${accuracy.toFixed(1)}%`);
check(avgMs < 20, `Expected < 20 ms avg latency, got ${avgMs.toFixed(2)} ms`);

console.log('Novice 2.0 [4/5]: live character context, §8.3 armor rule & exact probe odds…');
const lyra = {
  id: 'char-lyra',
  name: 'Lyra Sturmklinge',
  level: 5,
  isExample: false,
  archetype: 'Kämpfer',
  essence: 'Körperlich',
  speciesDisplayName: 'Mensch',
  attributes: { ST: 4, GE: 3, AU: 3, VE: 1, WA: 2, CH: 1 },
  skills: {
    nahkampf: { rank: 3, attribute: 'ST', specializationBonus: 2 },
    heimlichkeit: { rank: 1, attribute: 'GE' },
  },
  equippedArmor: [
    { name: 'Kettenhemd', protection: 2, minimumStrength: 2 },
    { name: 'Plattenrüstung', protection: 3, minimumStrength: 4 },
    { name: 'Leichter Schild', protection: 0, isShield: true },
  ],
  containers: [{ name: 'Rucksack', load: 4, capacity: 8 }],
  totalLoad: 11,
  maxCarryWeight: 13,
  unspentAttributePoints: 0,
  unspentSkillPoints: 0,
  unspentSpeciesTraitPoints: 0,
};

const rollRes = ai.runAibertoNoviceEngine({
  prompt: 'Probe Nahkampf gegen ZW 18 mit Vorteil',
  locale: 'de',
  index,
  character: lyra,
});
check(!rollRes.usedFallbackCharacter, 'Must use live character Lyra, never fallback');
check(rollRes.summaryText.includes('Lyra Sturmklinge'), 'Summary names Lyra Sturmklinge');
check(!rollRes.summaryText.includes('Beispiel-Held'), 'Never leaks Beispiel-Held when live character active');
const rcBlock = rollRes.blocks.find((b) => b.type === 'roll-calculator');
check(rcBlock && rcBlock.interactive?.targetDc === 18 && rcBlock.interactive?.mode === 'advantage', 'Parsed DC 18 + advantage into interactive roll-calculator');
check(ai.validateAibertoReplyBlock(rcBlock) !== null, 'Interactive roll-calculator passes strict validator');

const buildBlock = ai.buildCharacterBuildCheckBlock(lyra, 'de');
check(buildBlock.armorSummary.highestProtection === 3, '§8.3 Highest Protection wins (Plate 3 beats Chainmail 2, NOT 5)');
check(buildBlock.armorSummary.shieldBonus === 1, 'Shield grants +1 Defense');
check(buildBlock.loadSummary.carryCapacity === 13 && !buildBlock.loadSummary.overloaded, 'Carry capacity 5+2*4=13');
check(buildBlock.recommendedAbilities.length === 5, 'Top-5 recommended Core abilities populated');
check(ai.validateAibertoReplyBlock(buildBlock) !== null, 'Build-check block passes strict validator');

const oddsNormal = ai.computeExactProbeOdds(5, 15, 'normal', true);
const oddsAdv = ai.computeExactProbeOdds(5, 15, 'advantage', true);
check(oddsAdv.hitPct > oddsNormal.hitPct, 'Advantage strictly increases hit %');
check(oddsAdv.critPct > oddsNormal.critPct, 'Advantage strictly increases crit %');

const armorStackRes = ai.runAibertoNoviceEngine({
  prompt: 'Kettenhemd + Plattenrüstung?',
  locale: 'de',
  index,
  character: lyra,
});
check(armorStackRes.summaryText.includes('Schutz 3') && armorStackRes.blocks.some((b) => b.type === 'comparison'), 'Armor stack query returns direct §8.3 answer + comparison block');

const armorPlusShield = ai.parseNoviceQueryParams('Kettenhemd mit Schild?');
check(!armorPlusShield.isArmorStackQuestion, 'Armor + Shield must NOT be misclassified as armor stacking');

const longValidationHero = {
  ...lyra,
  validationIssues: [
    'Vervollständige die drei Startquellen (7 frei, 2 Hintergrund, 1 Archetyp) und alle Fertigkeitsentwicklungen bis zu deinem Level. Pro Entwicklungsstufe ist genau eine Entscheidung erlaubt; Spezialisierungen brauchen ihren Mindestrang (1/3/5) bereits zum Erwerbszeitpunkt.',
  ],
};
const longBuildBlock = ai.buildCharacterBuildCheckBlock(longValidationHero, 'de');
check(ai.validateAibertoReplyBlock(longBuildBlock) !== null, 'Build-check accepts 266-char CharacterEditor validation message');

const multiArmorHero = {
  ...lyra,
  attributes: { ...lyra.attributes, ST: 1 },
  equippedArmor: [
    { name: 'Kettenhemd', protection: 2, minimumStrength: 2 },
    { name: 'Plattenrüstung', protection: 3, minimumStrength: 4 },
  ],
};
const multiArmorWarn = ai.buildCharacterBuildCheckBlock(multiArmorHero, 'de').armorSummary.minStrengthWarning ?? '';
check(multiArmorWarn.includes('Kettenhemd') && multiArmorWarn.includes('Plattenrüstung'), 'Reports ALL failing min-strength armor warnings');

// Regression checks for PR #1619 Codex P2 findings:
// (1) Eligible ability pool only (canonical keys + DE display labels, zero out-of-pool leaks)
const lvl1FighterByLabel = ai.buildCharacterBuildCheckBlock(
  { ...lyra, level: 1, archetype: 'Kämpfer', essence: undefined, archetypeKey: undefined, essenceKey: undefined },
  'de',
);
check(lvl1FighterByLabel.recommendedAbilities.length > 0, 'Level-1 Kämpfer receives eligible fighter recommendations');
check(
  lvl1FighterByLabel.recommendedAbilities.every((ab) => ab.source === 'fighter'),
  `Level-1 Kämpfer (label) must ONLY recommend fighter abilities, got: ${lvl1FighterByLabel.recommendedAbilities.map((a) => `${a.name}:${a.source}`).join(', ')}`,
);
const lvl1FighterByKey = ai.buildCharacterBuildCheckBlock(
  { ...lyra, level: 1, archetypeKey: 'fighter', essenceKey: 'physical', archetype: 'Kämpfer', essence: 'Körperlich' },
  'de',
);
check(
  lvl1FighterByKey.recommendedAbilities.every((ab) => ab.source === 'fighter' || ab.source === 'physical'),
  'Level-1 fighter+physical must ONLY recommend fighter or physical abilities',
);
const noBuildMatch = ai.buildCharacterBuildCheckBlock(
  { ...lyra, level: 1, archetype: undefined, essence: undefined, archetypeKey: undefined, essenceKey: undefined },
  'de',
);
check(noBuildMatch.recommendedAbilities.length === 0, 'No archetype/essence returns zero recommendations instead of random pool');

// (2) Conditional specialization bonus (§2.1/§5.4): never baked unconditionally into whole skill
const specHero = {
  ...lyra,
  skills: {
    athletik: { rank: 2, attribute: 'ST', specializations: ['Schwimmen'] },
  },
};
const specOptions = ai.buildInteractiveSkillOptions(specHero, 'de');
const athOpt = specOptions.find((s) => s.key === 'athletik');
check(athOpt && athOpt.specializationBonus === 0, 'Owned specialization must NOT apply unconditionally to whole skill');
check(
  athOpt && Array.isArray(athOpt.specializations) && athOpt.specializations.includes('Schwimmen'),
  'Owned specialization names are preserved on interactive skill options',
);
const climbRes = ai.runAibertoNoviceEngine({
  prompt: 'Probe Athletik Klettern gegen ZW 15',
  locale: 'de',
  index,
  character: specHero,
});
const climbRc = climbRes.blocks.find((b) => b.type === 'roll-calculator');
check(
  climbRc && !climbRc.interactive?.activeSpecialization && climbRc.modifiers.every((m) => m.label !== 'Spezialisierung'),
  'Swimming specialization must NOT boost a Climbing check',
);
const swimRes = ai.runAibertoNoviceEngine({
  prompt: 'Probe Athletik Schwimmen gegen ZW 15',
  locale: 'de',
  index,
  character: specHero,
});
const swimRc = swimRes.blocks.find((b) => b.type === 'roll-calculator');
check(
  swimRc && swimRc.interactive?.activeSpecialization === 'Schwimmen' && swimRc.modifiers.some((m) => m.label === 'Spezialisierung' && m.value === 2),
  'Swimming specialization DOES apply (+2) when the check explicitly matches Schwimmen',
);
check(ai.validateAibertoReplyBlock(swimRc) !== null, 'Interactive roll-calculator with activeSpecialization passes validator');

// (3) Extreme targetDc (5–40) preserved in parser, engine, validator & widget bounds
for (const dcVal of [6, 35]) {
  const extremeRes = ai.runAibertoNoviceEngine({
    prompt: `Probe Heimlichkeit gegen ZW ${dcVal}`,
    locale: 'de',
    index,
    character: lyra,
  });
  const extremeRc = extremeRes.blocks.find((b) => b.type === 'roll-calculator');
  check(extremeRc && extremeRc.interactive?.targetDc === dcVal, `Engine preserves targetDc=${dcVal}`);
  check(ai.validateAibertoReplyBlock(extremeRc) !== null, `Validator accepts targetDc=${dcVal}`);
}
const rcWidgetSrc = readFileSync(
  join(root, 'src/app/ai-assistant/widgets/InteractiveRollCalculatorWidget.tsx'),
  'utf8',
);
check(
  rcWidgetSrc.includes('MIN_TARGET_DC = 5') && rcWidgetSrc.includes('MAX_TARGET_DC = 40'),
  'InteractiveRollCalculatorWidget aligns DC bounds to 5–40',
);

// Regression checks for PR #1619 Codex round 2 findings:
// (1) Multiline whitespace allowed in markdown blocks while rejecting null/BiDi controls
check(
  ai.validateAibertoReplyBlock({ type: 'markdown', text: 'First paragraph\n\nSecond\tline' }) !== null,
  'Markdown block validator preserves LF/CR/tab whitespace',
);
check(
  ai.validateAibertoReplyBlock({ type: 'markdown', text: 'Bad\u0000null' }) === null &&
    ai.validateAibertoReplyBlock({ type: 'markdown', text: 'Bad\u202ebidi' }) === null,
  'Markdown block validator still rejects null and BiDi control chars',
);

// (2) Source-investment prerequisite check (minimumLowerSourceAbilities)
const lvl17FighterOnlyCore = ai.buildCharacterBuildCheckBlock(
  {
    ...lyra,
    level: 17,
    archetypeKey: 'fighter',
    essenceKey: undefined,
    archetype: 'Kämpfer',
    essence: undefined,
    abilityIds: ['core-fighter'],
  },
  'de',
);
check(
  lvl17FighterOnlyCore.recommendedAbilities.every(
    (ab) => ab.source === 'fighter' && ab.rank <= 2,
  ),
  `Level-17 fighter owning only core-fighter must NOT receive rank 3–5 fighter abilities requiring more lower-rank abilities, got: ${lvl17FighterOnlyCore.recommendedAbilities.map((a) => `${a.name}:R${a.rank}`).join(', ')}`,
);

// (3) Container occupancy counts occupied slots against slot capacity
const bridgeSrc = readFileSync(
  join(root, 'src/app/character/edit/usePublishAibertoLiveCharacter.ts'),
  'utf8',
);
check(
  bridgeSrc.includes('occupiedSlots') && !bridgeSrc.includes('innerLoad'),
  'usePublishAibertoLiveCharacter reports occupied container slot count instead of load sum',
);

// Regression checks for PR #1619 Codex round 3 findings:
// (1) Curated FAQ exact-match questions route to guide/FAQ answer instead of upgrade card / attribute profile
for (const faqPrompt of [
  'Can I use Safe Working with an untrained skill (rank 0)?',
  'Do target values scale automatically with character level?',
]) {
  const faqRes = ai.runAibertoNoviceEngine({
    prompt: faqPrompt,
    locale: 'en',
    index,
    character: lyra,
  });
  check(
    faqRes.blocks.some((b) => b.type === 'visual-rule-guide'),
    `Curated FAQ "${faqPrompt}" must return visual-rule-guide instead of upgrade/profile fallback`,
  );
  check(
    !faqRes.blocks.some((b) => b.type === 'upgrade-card'),
    `Curated FAQ "${faqPrompt}" must NOT trigger an upgrade-card`,
  );
}

// (2) Rulebook excerpts generated around query term instead of fixed opening 220 chars
const kreditHits = ai.searchRulebookHybrid(index, 'Kredit', 3);
check(
  kreditHits.length > 0 && kreditHits[0].snippet.toLowerCase().includes('kredit'),
  `searchRulebookHybrid("Kredit") snippet must include matching term "Kredit", got: ${kreditHits[0]?.snippet}`,
);

// (3) Markdown citation stripping preserves newlines before fenced blocks
const mdSrc = readFileSync(join(root, 'src/app/ai-assistant/safe-chat-markdown.tsx'), 'utf8');
check(
  mdSrc.includes('[ \\t]{2,}') && !mdSrc.includes(".replace(/\\s{2,}/g, ' ')"),
  'stripCitationMarkers preserves newlines before fenced blocks',
);

// (4) Calculator uses unique useId() control IDs
check(
  rcWidgetSrc.includes('useId()') && !rcWidgetSrc.includes("id=\"aiberto-roll-dc-slider\"") && !rcWidgetSrc.includes("'aiberto-roll-skill-select'"),
  'InteractiveRollCalculatorWidget uses useId() for unique control/label IDs',
);

// Regression check for PR #1619 Codex round 4 finding:
// Recommended ability clicks resolve directly to that exact ability (never hijacked by unrelated FAQs)
for (const [prompt, expectedName, locale] of [
  ['Explain the ability Schutzgriff', 'Schutzgriff', 'en'],
  ['Erkläre die Fähigkeit Soforthilfe', 'Soforthilfe', 'de'],
]) {
  const abRes = ai.runAibertoNoviceEngine({ prompt, locale, index, character: lyra });
  check(
    abRes.summaryText.includes(expectedName) &&
      abRes.blocks.some((b) => b.type === 'table' && b.title.includes(expectedName)),
    `Recommended ability prompt "${prompt}" must resolve directly to ${expectedName}, got: ${abRes.summaryText}`,
  );
  check(
    !abRes.blocks.some((b) => b.type === 'upgrade-card' || b.type === 'visual-rule-guide'),
    `Recommended ability prompt "${prompt}" must NOT be hijacked by upgrade-card or unrelated FAQ`,
  );
  check(
    abRes.blocks.every((b) => ai.validateAibertoReplyBlock(b) !== null),
    `Recommended ability prompt "${prompt}" blocks must all pass strict validator`,
  );
}

// Regression checks for PR #1619 Codex round 5 findings:
// (1) General rules questions must NOT return an unrelated sibling FAQ verdict
const stabilizeRes = ai.runAibertoNoviceEngine({
  prompt: 'How do I stabilize?',
  locale: 'en',
  index,
  character: lyra,
});
check(
  !stabilizeRes.summaryText.startsWith('**Yes.**') &&
    !stabilizeRes.summaryText.toLowerCase().includes('current health + maximum health'),
  `General question "How do I stabilize?" must NOT assert unrelated massive-damage FAQ verdict, got: ${stabilizeRes.summaryText}`,
);
const driveRes = ai.runAibertoNoviceEngine({
  prompt: 'What is Drive?',
  locale: 'en',
  index,
  character: lyra,
});
check(
  driveRes.summaryText.includes('Drive (Personal Resource)') &&
    !driveRes.summaryText.toLowerCase().includes('advantage persists'),
  `General question "What is Drive?" must return parent guide summary, got: ${driveRes.summaryText}`,
);

// (2) Exact ability explanations include check, requirements, limit, and failure constraints
const sofortRes = ai.runAibertoNoviceEngine({
  prompt: 'Explain the ability Soforthilfe',
  locale: 'en',
  index,
  character: lyra,
});
check(
  sofortRes.summaryText.includes('Medizin') &&
    sofortRes.summaryText.includes('15') &&
    sofortRes.summaryText.toLowerCase().includes('szene'),
  `Soforthilfe explanation must include check/DC/limit constraints, got: ${sofortRes.summaryText}`,
);

// (3) Safe Working live example must NOT promise automatic success for untrained (rank 0) skill
const safeGuide = rb.getVisualRuleGuideById('safe-working');
const untrainedExample = rb.formatLiveGuideExample(
  safeGuide,
  { ...lyra, skills: { heimlichkeit: { rank: 0, attribute: 'GE' } } },
  'en',
);
check(
  untrainedExample.toLowerCase().includes('unavailable') &&
    !untrainedExample.toLowerCase().includes('automatically beats'),
  `Safe Working example for rank 0 must say unavailable, got: ${untrainedExample}`,
);

// Regression checks for PR #1619 Codex round 6 findings:
// (1) Inventory load computed via calculateTotalLoad independently of mounted Inventory tab
check(
  bridgeSrc.includes('calculateTotalLoad(input.inventoryV2, resolveDef)'),
  'usePublishAibertoLiveCharacter computes load directly via calculateTotalLoad',
);

// (2) Bar chart & roll-calculator odds stay synchronized with advantage/disadvantage
const advStealthRes = ai.runAibertoNoviceEngine({
  prompt: 'Roll Stealth with advantage DC 15',
  locale: 'en',
  index,
});
const advRc = advStealthRes.blocks.find((b) => b.type === 'roll-calculator');
const advChart = advStealthRes.blocks.find((b) => b.type === 'chart' && b.chartType === 'bar');
const rcDc15 = advRc?.dcProbabilities.find((d) => d.dc === 15)?.probabilityPct;
const chartDc15 = advChart?.data.find((d) => d.label === 'DC 15')?.probabilityPct;
check(
  rcDc15 === 84 && chartDc15 === 84,
  `Advantage Stealth DC 15 must report 84% in both roll-calculator (${rcDc15}) and chart (${chartDc15})`,
);

console.log('Novice 2.0 [5/5]: legacy Assistant removal & AU/DS static hygiene…');
check(!existsSync(join(root, 'src/app/character/assistant/CharacterAssistantButton.tsx')), 'Legacy CharacterAssistantButton deleted');
check(!existsSync(join(root, 'src/app/character/assistant/CharacterAssistantDrawer.tsx')), 'Legacy CharacterAssistantDrawer deleted');
const editorSrc = readFileSync(join(root, 'src/app/character/edit/CharacterEditor.tsx'), 'utf8');
check(!editorSrc.includes('CharacterAssistantButton') && !editorSrc.includes('Assistent öffnen'), 'CharacterEditor free of legacy Assistant');

const newUiFiles = [
  'src/app/ai-assistant/VisualRuleLexiconView.tsx',
  'src/app/ai-assistant/widgets/VisualRuleGuideCard.tsx',
  'src/app/ai-assistant/widgets/InteractiveRollCalculatorWidget.tsx',
  'src/app/ai-assistant/widgets/BuildCheckWidget.tsx',
];
for (const rel of newUiFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(!/lucide-react/.test(src), `${rel}: no lucide-react`);
  check(!/\bshadow-sm\b/.test(src), `${rel}: no shadow-sm`);
  check(!/dangerouslySetInnerHTML/.test(src), `${rel}: no dangerouslySetInnerHTML`);
  check(!/<select[\s>]/.test(src), `${rel}: no native <select>`);
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(src), `${rel}: no type escapes`);
  check(src.includes('min-h-11'), `${rel}: has >= 44px touch targets`);
  check(src.includes('@phosphor-icons/react'), `${rel}: uses @phosphor-icons/react`);
  check(src.includes('useLocale'), `${rel}: uses useLocale()`);
}
console.log('AIberto Novice 2.0 self-test PASSED.');
