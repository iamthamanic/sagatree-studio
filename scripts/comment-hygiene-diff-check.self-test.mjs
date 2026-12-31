#!/usr/bin/env node
/**
 * Self-test for scripts/comment-hygiene-diff-check.mjs (#1547).
 * Location: scripts/comment-hygiene-diff-check.self-test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LONG_COMMENT_THRESHOLD,
  analyzeCommentDiff,
} from './comment-hygiene-diff-check.mjs';

test('1) flags mismatched Location: header only on newly added lines', () => {
  const diff = [
    'diff --git a/server/src/example.ts b/server/src/example.ts',
    '+++ b/server/src/example.ts',
    '@@ -1,2 +1,3 @@',
    ' // Location: src/wrong/unchanged.ts',
    '+// Location: src/wrong/added.ts',
    ' export const ok = true;',
  ].join('\n');
  const warnings = analyzeCommentDiff(diff);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.rule, 'location-mismatch');
  assert.equal(warnings[0]?.line, 2);
});

test('2) accepts matching Location: header and flags workaround without issue ref', () => {
  const diff = [
    'diff --git a/src/app/demo.ts b/src/app/demo.ts',
    '+++ b/src/app/demo.ts',
    '@@ -1,0 +1,4 @@',
    '+// Location: src/app/demo.ts',
    '+// Quick fix for layout flicker until refactored',
    '+// Workaround tracked in #1547',
    '+export const x = 1;',
  ].join('\n');
  const warnings = analyzeCommentDiff(diff);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.rule, 'workaround-comment');
  assert.equal(warnings[0]?.line, 2);
});

test('3) flags long generic comment block (>= threshold) on added lines', () => {
  const filler = Array.from(
    { length: LONG_COMMENT_THRESHOLD },
    (_, i) => `+// narrative line ${i + 1} explaining trivial assignment`,
  );
  const diff = [
    'diff --git a/src/app/verbose.ts b/src/app/verbose.ts',
    '+++ b/src/app/verbose.ts',
    '@@ -1,0 +1,12 @@',
    ...filler,
  ].join('\n');
  const warnings = analyzeCommentDiff(diff);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.rule, 'long-comment-block');
  assert.equal(warnings[0]?.line, 1);
});

test('4) exempts .mjs JSDoc types, security notes, and rendering conditions', () => {
  const jsdocBlock = [
    '+/**',
    '+ * Helper summary.',
    ...Array.from({ length: LONG_COMMENT_THRESHOLD }, (_, i) => `+ * @param {string} p${i} value`),
    '+ */',
  ];
  const securityBlock = [
    '+// Security invariant: fail-closed authz check before mutation.',
    ...Array.from({ length: LONG_COMMENT_THRESHOLD }, (_, i) => `+// detail ${i + 1}`),
  ];
  const renderBlock = [
    '+// WebGL shader constraint for z-fighting on distant terrain.',
    ...Array.from({ length: LONG_COMMENT_THRESHOLD }, (_, i) => `+// detail ${i + 1}`),
  ];
  const diff = [
    'diff --git a/scripts/helper.mjs b/scripts/helper.mjs',
    '+++ b/scripts/helper.mjs',
    '@@ -1,0 +1,15 @@',
    ...jsdocBlock,
    'diff --git a/server/src/auth/guard.ts b/server/src/auth/guard.ts',
    '+++ b/server/src/auth/guard.ts',
    '@@ -1,0 +1,13 @@',
    ...securityBlock,
    'diff --git a/src/infrastructure/render.ts b/src/infrastructure/render.ts',
    '+++ b/src/infrastructure/render.ts',
    '@@ -1,0 +1,13 @@',
    ...renderBlock,
  ].join('\n');
  const warnings = analyzeCommentDiff(diff);
  assert.equal(warnings.length, 0);
});

test('5) handles trailing inline comments, ./Location normalization, hex colors, and multiplication', () => {
  const diff = [
    'diff --git a/src/app/edges.ts b/src/app/edges.ts',
    '+++ b/src/app/edges.ts',
    '@@ -1,0 +1,5 @@',
    '+// Location: ./src/app/edges.ts',
    '+const area = width',
    '+  * height;',
    '+const x = 1; // workaround for #000 border contrast',
    '+const y = 2; // quick fix tracked in #1547',
  ].join('\n');
  const warnings = analyzeCommentDiff(diff);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.rule, 'workaround-comment');
  assert.equal(warnings[0]?.line, 4);
});
