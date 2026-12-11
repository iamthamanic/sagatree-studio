#!/usr/bin/env node
/**
 * aiberto-openui-detect.self-test — OpenUI Lang heuristic for Aiberto chat.
 * Location: scripts/aiberto-openui-detect.self-test.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const mod = await import(
  pathToFileURL(join(root, 'src/app/ai-assistant/openui/looks-like-openui.ts')).href
);

assert.equal(mod.looksLikeOpenUiLang('Hallo Welt'), false);
assert.equal(mod.looksLikeOpenUiLang('{"tool":"project.list","args":{}}'), false);
assert.equal(
  mod.looksLikeOpenUiLang('root = Col(Title("Hi"), Text("Test"))'),
  true,
);
assert.equal(
  mod.looksLikeOpenUiLang('card = Card(Title("X"))\nroot = Col(card)'),
  true,
);

console.log('aiberto-openui-detect.self-test: PASS');
