import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const source = await readFile(new URL('../src/infrastructure/character/avatar/avatar-creator-hero-surface.ts', import.meta.url), 'utf8');
const { tintHeroPixels, genericShadingWeight, composeHeroSurface } =
  await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));

const input = new Uint8ClampedArray([224, 175, 146, 255, 101, 80, 72, 128, 24, 21, 20, 0]);
const copy = input.slice();
tintHeroPixels(copy, [224, 175, 146], [224, 175, 146]);
assert.deepEqual(copy, input);
tintHeroPixels(copy, [224, 175, 146], [146, 90, 197]);
assert.deepEqual([...copy.slice(0, 4)], [146, 90, 197, 255]);
assert.ok(copy[4] < copy[0] && copy[5] < copy[1] && copy[6] < copy[2]);
assert.deepEqual([...copy.slice(7)], [...input.slice(7)]);
assert.equal(genericShadingWeight(false, 1), 1);
assert.equal(genericShadingWeight(true, 0), 1);
assert.equal(genericShadingWeight(true, 0.25), 0.75);
assert.equal(genericShadingWeight(true, 1), 0);
assert.equal(genericShadingWeight(true, Infinity), 0);

const calls = [];
const base = { width: 1024 };
const hero = { naturalWidth: 2048, naturalHeight: 2048 };
const output = { width: 2048, height: 2048 };
const ctx = { canvas: output, globalAlpha: 1, drawImage(...args) { calls.push([...args, this.globalAlpha]); } };
assert.equal(composeHeroSurface(base, hero, 'mira-kelisan', [224, 175, 146], 0.7, ctx, () => assert.fail()), ctx);
assert.deepEqual(calls, [[base, 0, 0, 2048, 2048, 1], [hero, 0, 0, 2048, 2048, 0.7]]);
assert.equal(ctx.globalAlpha, 1);
assert.equal(composeHeroSurface(base, hero, 'mira-kelisan', [224, 175, 146], 0, ctx, () => assert.fail()), null);
assert.equal(composeHeroSurface(base, hero, 'mira-kelisan', [224, 175, 146], 1, null, () => null), null);
console.log('Hero surface checks passed');
