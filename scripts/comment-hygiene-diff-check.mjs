#!/usr/bin/env node
/**
 * Diff-based advisory warning check for newly added comments (#1547).
 * Checks only added lines (`+`) in src/, server/src/, and scripts/:
 *   1. Mismatched `Location: <path>` headers.
 *   2. Long new comment blocks (>= 12 contiguous lines), exempting `.mjs` JSDoc
 *      type blocks, security/invariant notes, and rendering/a11y conditions.
 *   3. Workaround justifications without an issue reference (`#<num>`).
 * Location: scripts/comment-hygiene-diff-check.mjs
 */
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCANNED_PREFIX_RE = /^(?:src|server\/src|scripts)\//;
const CODE_EXT_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const LOCATION_RE = /\bLocation:\s*(\.?\/?[A-Za-z0-9._-]+\/[A-Za-z0-9._/\-]+\.[A-Za-z0-9]+)/;
const JSDOC_TYPE_RE = /@(?:param|returns?|typedef|type|template)\b/;
const SECURITY_EXEMPT_RE =
  /\b(?:security|fail-closed|invariant|authz|xss|ssrf|csp|csrf|redaction|spoiler|sanitiz\w*|prompt[- ]injection|rate[- ]limit)\b/i;
const RENDER_EXEMPT_RE =
  /\b(?:webgl|shader|three(?:\.js)?|solavis|gpu|fps|prefers-reduced-motion|wcag|a11y|viewport|z-fighting|frustum|mipmap|anisotropy|srgb|pmrem|ibl)\b/i;
const WORKAROUND_RE =
  /\b(?:workaround|quick\s*fix|temp(?:orary)?\s*(?:fix|hack)|band[- ]?aid|stopgap|dirty\s*fix|kludge|bodge|hack\s+to|HACK:|FIXME:)\b/i;
const ISSUE_REF_RE = /(?:^|[\s(\[])#[1-9]\d{1,5}(?=\b|[)\]])|issues\/\d+/;
const HEX_COLOR_RE = /#[0-9a-f]{3,8}\b/gi;

export const LONG_COMMENT_THRESHOLD = 12;

function hasIssueRef(text) {
  const withoutHexColors = text.replace(HEX_COLOR_RE, (m) => (/^#[1-9]\d{1,5}$/.test(m) ? m : ''));
  return ISSUE_REF_RE.test(withoutHexColors);
}

function isExemptLongBlock(file, blockLines) {
  const joined = blockLines.join('\n');
  if (file.endsWith('.mjs') && JSDOC_TYPE_RE.test(joined)) return true;
  if (SECURITY_EXEMPT_RE.test(joined)) return true;
  if (RENDER_EXEMPT_RE.test(joined)) return true;
  return false;
}

function classifyCommentLine(content, inBlockComment) {
  const trimmed = content.trimStart();
  if (inBlockComment) {
    const ends = trimmed.includes('*/');
    return { isComment: true, commentText: content, nextInBlock: !ends };
  }
  if (trimmed.startsWith('//')) {
    return { isComment: true, commentText: content, nextInBlock: false };
  }
  if (trimmed.startsWith('/*')) {
    const ends = trimmed.indexOf('*/', 2) !== -1;
    return { isComment: true, commentText: content, nextInBlock: !ends };
  }
  const inlineIdx = content.indexOf('//');
  if (inlineIdx > 0 && !content.slice(0, inlineIdx).includes('://')) {
    return { isComment: false, commentText: content.slice(inlineIdx), nextInBlock: false };
  }
  return { isComment: false, commentText: '', nextInBlock: false };
}

/**
 * Analyze a unified diff (produced with `-U0` or standard context).
 * @param {string} diffText
 * @returns {Array<{file: string, line: number, rule: string, detail: string}>}
 */
export function analyzeCommentDiff(diffText) {
  const warnings = [];
  const lines = diffText.split(/\r?\n/);

  let currentFile = null;
  let newLine = 0;
  let inBlockComment = false;
  let blockStart = 0;
  let blockLines = [];

  const flushBlock = () => {
    if (currentFile && blockLines.length >= LONG_COMMENT_THRESHOLD) {
      if (!isExemptLongBlock(currentFile, blockLines)) {
        warnings.push({
          file: currentFile,
          line: blockStart,
          rule: 'long-comment-block',
          detail: `${blockLines.length} contiguous new comment lines (consider moving rationale to PR/wiki)`,
        });
      }
    }
    blockLines = [];
    blockStart = 0;
  };

  for (const raw of lines) {
    if (raw.startsWith('diff --git ')) {
      flushBlock();
      currentFile = null;
      newLine = 0;
      inBlockComment = false;
      continue;
    }
    if (raw.startsWith('+++ b/')) {
      flushBlock();
      const rel = raw.slice('+++ b/'.length).trim();
      currentFile = SCANNED_PREFIX_RE.test(rel) && CODE_EXT_RE.test(rel) ? rel : null;
      inBlockComment = false;
      continue;
    }
    if (raw.startsWith('+++ /dev/null')) {
      flushBlock();
      currentFile = null;
      inBlockComment = false;
      continue;
    }
    if (raw.startsWith('@@ ')) {
      flushBlock();
      const m = /\+(\d+)/.exec(raw);
      newLine = m ? Number.parseInt(m[1], 10) : 0;
      inBlockComment = false;
      continue;
    }
    if (!currentFile) continue;

    if (raw.startsWith('+') && !raw.startsWith('+++')) {
      const content = raw.slice(1);
      const { isComment, commentText, nextInBlock } = classifyCommentLine(content, inBlockComment);
      inBlockComment = nextInBlock;
      if (commentText) {
        const locMatch = LOCATION_RE.exec(commentText);
        if (locMatch && locMatch[1]) {
          const normalizedLoc = locMatch[1].replace(/^\.\//, '');
          if (normalizedLoc !== currentFile) {
            warnings.push({
              file: currentFile,
              line: newLine,
              rule: 'location-mismatch',
              detail: `Location: ${locMatch[1]} does not match ${currentFile}`,
            });
          }
        }
        if (WORKAROUND_RE.test(commentText) && !hasIssueRef(commentText)) {
          warnings.push({
            file: currentFile,
            line: newLine,
            rule: 'workaround-comment',
            detail: 'new comment justifies a workaround/quick fix without an issue ref (#<num>)',
          });
        }
      }
      if (isComment) {
        if (blockLines.length === 0) blockStart = newLine;
        blockLines.push(commentText);
      } else {
        flushBlock();
      }
      newLine += 1;
    } else if (raw.startsWith(' ')) {
      flushBlock();
      const { nextInBlock } = classifyCommentLine(raw.slice(1), inBlockComment);
      inBlockComment = nextInBlock;
      newLine += 1;
    }
    // Deletions (`-`) do not advance newLine or break contiguous added comment checks.
  }
  flushBlock();
  return warnings;
}

function resolveDiffBase(cwd) {
  const explicit =
    process.env.COMPOSITION_GATE_PR_BASE_SHA?.trim() ||
    process.env.GITHUB_BASE_REF?.trim() ||
    '';
  const candidates = [];
  if (explicit && !/^0+$/.test(explicit)) {
    candidates.push(explicit);
    if (!explicit.startsWith('origin/')) candidates.push(`origin/${explicit}`);
  }
  candidates.push('origin/main', 'HEAD~1');
  for (const ref of candidates) {
    try {
      const refSha = execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      const headSha = execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (ref === 'origin/main' && refSha === headSha) continue;
      return ref;
    } catch {
      /* try next candidate */
    }
  }
  return null;
}

function readGitDiff(cwd) {
  const base = resolveDiffBase(cwd);
  const parts = [];
  if (base) {
    parts.push(
      execFileSync(
        'git',
        ['diff', '-U0', `${base}...HEAD`, '--', 'src', 'server/src', 'scripts'],
        { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
      ),
    );
  }
  const workingDiff = execFileSync(
    'git',
    ['diff', '-U0', 'HEAD', '--', 'src', 'server/src', 'scripts'],
    { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (workingDiff.trim()) parts.push(workingDiff);
  if (!base && parts.length === 0) return null;
  return parts.join('\n');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const strict = process.argv.includes('--strict');
  let diffText = null;
  try {
    diffText = readGitDiff(process.cwd());
  } catch (err) {
    console.warn(`comment-hygiene-diff-check: skipped (${err instanceof Error ? err.message : String(err)})`);
    process.exit(0);
  }
  if (diffText === null) {
    console.warn('comment-hygiene-diff-check: skipped (no diff base available).');
    process.exit(0);
  }
  const warnings = analyzeCommentDiff(diffText);
  if (warnings.length === 0) {
    console.log('comment-hygiene-diff-check: OK (0 warnings on newly added lines).');
    process.exit(0);
  }
  console.warn(`comment-hygiene-diff-check: ${warnings.length} advisory warning(s) on newly added lines (#1547):`);
  for (const w of warnings) {
    console.warn(`- [${w.rule}] ${w.file}:${w.line}: ${w.detail}`);
  }
  process.exit(strict ? 1 : 0);
}
