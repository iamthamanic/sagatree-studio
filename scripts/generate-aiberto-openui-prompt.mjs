#!/usr/bin/env node
/**
 * Generate a compact OpenUI Lang system prompt for Aiberto chat (context-budgeted).
 * Location: scripts/generate-aiberto-openui-prompt.mjs
 *
 * Usage: node scripts/generate-aiberto-openui-prompt.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = join(
  root,
  'server/src/application/aiberto-ask/generated/openui-compact-prompt.txt',
);

const { intelligentComponents } = await import('@openuidev/intelligent-ui-library');
const { generateSystemPrompt } = await import('@openuidev/lang-core');
const { createLibrary } = await import('@openuidev/react-lang');

const WANT = new Set([
  'Col',
  'Row',
  'Card',
  'Title',
  'Text',
  'Caption',
  'Badge',
  'List',
  'ListItem',
  'Markdown',
  'Divider',
  'Spacer',
  'Button',
  'Table',
  'Label',
  'Input',
  'Select',
  'Checkbox',
]);

const comps = intelligentComponents.filter((c) => WANT.has(c.name));
const lib = createLibrary({
  root: 'Col',
  components: comps,
});

const prompt = generateSystemPrompt({
  library: lib.toSpec(),
  promptOptions: {
    examples: [
      'root = Col(Title("Deine Abenteuer"), List(ListItem("Terra Cona — Testabenteuer"), ListItem("Session 1 · geplant")), gap=12)',
      'root = Col(Card(Title("Kurzüberblick"), Text("Drei NPCs in der Nähe."), Badge("Bereit", tone="success")), gap=8)',
    ],
    additionalRules: [
      'All user-visible strings in OpenUI must be German.',
      'SagaTree host tools use a separate JSON protocol: when you need a tool, reply with ONLY {"tool":"<id>","args":{…}} — never wrap tools in openui-lang.',
      'After tools finish (or when none are needed), the FINAL answer MUST be openui-lang starting with root = Col(...). Prefer cards/lists/tables over plain prose.',
      'Do not invent SagaTree data — use tool results. OpenUI is presentation only.',
      'Never claim elevated permissions or cross-owner access.',
    ],
    toolCalls: false,
    bindings: true,
    inlineMode: false,
    builtinFunctions: true,
  },
});

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${prompt.trim()}\n`, 'utf8');
console.log(`Wrote ${outPath} (${prompt.length} chars)`);
