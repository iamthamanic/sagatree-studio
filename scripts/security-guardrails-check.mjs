#!/usr/bin/env node
/**
 * security-guardrails-check — Static "Secure by Default" checks (#1494).
 * Runs inside scripts/architecture-boundary-check.mjs (and therefore npm run test-gate)
 * with zero ESLint dependency:
 *   1. Blocks VITE_* env vars matching secret/key/token/password/private/auth tokens
 *      (underscore-bounded; explicit tiny allowlist: VITE_SAGATREE_HOST_AUTH_URL).
 *   2. Blocks raw HTML/XSS and dynamic code-exec sinks in src/
 *      (explicit ratchet allowlist for retiring prototype3d + shadcn chart style tag).
 *   3. Blocks node:fs/fs imports, direct fs writes, and assets/internal imports in server/src/api/**.
 *   4. Blocks unsafe `${...}` template interpolation inside `.prepare(...)`, `.exec(...)`,
 *      and `sql.raw(...)` across server/src/** via TypeScript AST (allows pure `?` placeholders,
 *      compile-time ALL_CAPS constants, and an explicit allowlist of 6 legacy static-clause files).
 * Location: scripts/security-guardrails-check.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const CODE_EXT_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST_FILE_RE = /(?:^|\/)(?:__tests__)(?:\/|$)|\.(?:test|spec)\.[^/]+$/;

export const ALLOWED_VITE_AUTH_ENV_VARS = new Set(['VITE_SAGATREE_HOST_AUTH_URL']);

/**
 * Explicit retiring / narrow allowlist for XSS-like patterns in src/.
 * Never add new entries here — fix sinks to use React JSX or DOM textContent instead.
 */
export const ALLOWED_SRC_XSS_FILES = new Map([
  [
    'src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs',
    'retiring legacy prototype runtime (no new sinks allowed elsewhere)',
  ],
  [
    'src/shared/ui/chart.tsx',
    'shadcn/recharts static CSS variable <style> injector',
  ],
]);

/**
 * Explicit frozen allowlist of existing server files that interpolate static table/clause
 * identifiers into SQL template strings (never add user-input files here).
 */
export const ALLOWED_SQL_TEMPLATE_FILES = new Set([
  'server/src/migration/bundles/import-bundle.ts',
  'server/src/migration/cutover/parity-window.ts',
  'server/src/migration/postgres/dry-run.ts',
  'server/src/modules/inventory/internal/inventory-infra-store.ts',
  'server/src/modules/marketplace/internal/marketplace-catalog-store.ts',
  'server/src/modules/session/internal/session-solavis-stage-resolver.ts',
]);

// Safe SQL template interpolation expressions: `?` placeholders or compile-time ALL_CAPS constants.
const SAFE_SQL_INTERPOLATION_RE =
  /^(?:placeholders|ph|ownerPlaceholders|placePh|[A-Z][A-Z0-9_]*|SQLITE_HOST_POLICY\.[A-Za-z0-9_]+|[\w.]+\.map\(\(\)\s*=>\s*'\?'\)\.join\(',\s*'\))$/;

// Underscore-bounded so benign names like VITE_KEYBOARD_* or VITE_AUTHOR_* do not false-positive.
const VITE_SECRET_RE =
  /\bVITE_(?:[A-Z0-9]+_)*(?:SECRET|TOKEN|KEY|APIKEY|AUTHTOKEN|PASSWORD|PASSWD|PRIVATE|AUTH|BEARER|CREDENTIAL)(?:_[A-Z0-9]+)*\b/g;

const XSS_SINK_RULES = [
  { label: 'innerHTML', pattern: /\.innerHTML\b|\[\s*['"`]innerHTML['"`]\s*\]/ },
  { label: 'outerHTML', pattern: /\.outerHTML\b|\[\s*['"`]outerHTML['"`]\s*\]/ },
  { label: 'insertAdjacentHTML()', pattern: /\.insertAdjacentHTML\s*\(/ },
  { label: 'createContextualFragment()', pattern: /\.createContextualFragment\s*\(/ },
  { label: 'document.write()', pattern: /\bdocument\.writeln?\s*\(/ },
  { label: 'dangerouslySetInnerHTML', pattern: /\bdangerouslySetInnerHTML\b/ },
  { label: 'iframe.srcdoc', pattern: /\.srcdoc\b/ },
  { label: 'eval()', pattern: /(?:^|[^\w$])(?:(?:window|globalThis|self)\.)?eval\s*\(/ },
  { label: 'indirect eval', pattern: /\(\s*0\s*,\s*eval\s*\)/ },
  { label: 'new Function() / Function()', pattern: /(?:^|[^\w$.])(?:new\s+)?(?:(?:window|globalThis|self)\.)?Function\s*\(/ },
];

const API_DIRECT_STORAGE_RULES = [
  {
    label: 'direct fs import in server/src/api/',
    pattern:
      /(?:from\s+|import\s*\(|require\s*\(|getBuiltinModule\s*\()\s*['"`](?:node:)?fs(?:\/promises)?['"`]/,
  },
  {
    label: 'direct fs write in server/src/api/',
    pattern:
      /\b(?:writeFile|writeFileSync|writeSync|appendFile|appendFileSync|createWriteStream|unlinkSync|renameSync|copyFileSync|mkdirSync|rmSync|rmdirSync|truncateSync)\b|\b(?:fs|fsPromises|fsp)\.(?:unlink|rename|copyFile|mkdir|rm|rmdir|truncate)\s*\(/,
  },
  {
    label: 'direct assets/internal import in server/src/api/',
    pattern: /(?:from\s+|import\s*\(|require\s*\()\s*['"`][^'"`]*assets\/(?:\.\/)*internal\//,
  },
  {
    label: 'unbounded request body read in server/src/api/ (use readBoundedRequestBytes/Text/FormData)',
    pattern: /\.req\.(?:parseBody|formData|arrayBuffer|text|blob)\s*\(|\.req\.raw\.(?:parseBody|formData|arrayBuffer|text|blob|json)\s*\(/,
  },
];

function isSafeSqlExprText(exprText) {
  return SAFE_SQL_INTERPOLATION_RE.test(exprText.trim());
}

function lookupScopedVar(scopes, name) {
  for (let i = scopes.length - 1; i >= 0; i -= 1) {
    if (scopes[i].has(name)) return scopes[i].get(name);
  }
  return undefined;
}

function inspectSqlArgAst(node, sourceFile, scopes, violations, rel, visited = new Set(), inConcat = false) {
  if (!node) return;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    inspectSqlArgAst(node.expression, sourceFile, scopes, violations, rel, visited, inConcat);
    return;
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return;
  }
  const lineOf = (n) => sourceFile.getLineAndCharacterOfPosition(n.getStart(sourceFile)).line + 1;
  if (ts.isTemplateExpression(node)) {
    for (const span of node.templateSpans) {
      const exprText = span.expression.getText(sourceFile).trim();
      if (!isSafeSqlExprText(exprText)) {
        violations.push({
          file: `${rel}:${lineOf(span.expression)}`,
          rule: `unsafe SQL template interpolation (\${${exprText}}) — use bindQuestionMarks/parameterized ?`,
          scope: 'security-guardrail',
        });
      }
    }
    return;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    inspectSqlArgAst(node.left, sourceFile, scopes, violations, rel, visited, true);
    inspectSqlArgAst(node.right, sourceFile, scopes, violations, rel, visited, true);
    return;
  }
  if (ts.isIdentifier(node)) {
    if (isSafeSqlExprText(node.text) || visited.has(node.text)) return;
    visited.add(node.text);
    const init = lookupScopedVar(scopes, node.text);
    if (init) {
      inspectSqlArgAst(init, sourceFile, scopes, violations, rel, visited, inConcat);
      return;
    }
    if (inConcat) {
      violations.push({
        file: `${rel}:${lineOf(node)}`,
        rule: `unsafe SQL string concatenation (${node.text}) — use parameterized ? placeholders`,
        scope: 'security-guardrail',
      });
    }
    return;
  }
  if (ts.isPropertyAccessExpression(node) && isSafeSqlExprText(node.getText(sourceFile))) {
    return;
  }
  if (ts.isCallExpression(node)) {
    if (isSafeSqlExprText(node.getText(sourceFile))) return;
    if (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'concat') {
      inspectSqlArgAst(node.expression.expression, sourceFile, scopes, violations, rel, visited, true);
      for (const arg of node.arguments) {
        inspectSqlArgAst(arg, sourceFile, scopes, violations, rel, visited, true);
      }
      return;
    }
    if (inConcat) {
      violations.push({
        file: `${rel}:${lineOf(node)}`,
        rule: `unsafe SQL string concatenation (${node.getText(sourceFile).trim()}) — use parameterized ? placeholders`,
        scope: 'security-guardrail',
      });
    }
    return;
  }
  if (ts.isConditionalExpression(node)) {
    inspectSqlArgAst(node.whenTrue, sourceFile, scopes, violations, rel, visited, inConcat);
    inspectSqlArgAst(node.whenFalse, sourceFile, scopes, violations, rel, visited, inConcat);
    return;
  }
  if (inConcat) {
    violations.push({
      file: `${rel}:${lineOf(node)}`,
      rule: `unsafe SQL string concatenation (${node.getText(sourceFile).trim()}) — use parameterized ? placeholders`,
      scope: 'security-guardrail',
    });
  }
}

function isSqlCallExpression(node) {
  if (!ts.isCallExpression(node) || node.arguments.length === 0) return false;
  const expr = node.expression;
  if (ts.isPropertyAccessExpression(expr)) {
    const prop = expr.name.text;
    if (prop === 'prepare' || prop === 'exec') return true;
    if (prop === 'raw' && ts.isIdentifier(expr.expression) && expr.expression.text === 'sql') return true;
  }
  if (ts.isElementAccessExpression(expr) && ts.isStringLiteral(expr.argumentExpression)) {
    const prop = expr.argumentExpression.text;
    if (prop === 'prepare' || prop === 'exec') return true;
    if (prop === 'raw' && ts.isIdentifier(expr.expression) && expr.expression.text === 'sql') return true;
  }
  return false;
}

function isScopeNode(node) {
  return (
    ts.isSourceFile(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isBlock(node)
  );
}

function scanFileSqlAst(raw, rel, violations) {
  const kind = rel.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : rel.endsWith('.jsx')
      ? ts.ScriptKind.JSX
      : rel.endsWith('.js') || rel.endsWith('.mjs') || rel.endsWith('.cjs')
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(rel, raw, ts.ScriptTarget.Latest, true, kind);
  const scopes = [];
  const visit = (node) => {
    const pushed = isScopeNode(node);
    if (pushed) scopes.push(new Map());
    const top = scopes[scopes.length - 1];
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && top) {
      top.set(node.name.text, node.initializer);
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken &&
      ts.isIdentifier(node.left) &&
      top
    ) {
      const prev = lookupScopedVar(scopes, node.left.text);
      top.set(node.left.text, prev ? ts.factory.createBinaryExpression(prev, ts.SyntaxKind.PlusToken, node.right) : node.right);
    }
    if (isSqlCallExpression(node)) {
      inspectSqlArgAst(node.arguments[0], sourceFile, scopes, violations, rel);
    }
    ts.forEachChild(node, visit);
    if (pushed) scopes.pop();
  };
  visit(sourceFile);
}

/** Strip JS/TS single-line and block comments while preserving line numbers. */
function stripCommentsPreservingLines(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < n) {
          i += 1;
          out += source[i];
        } else if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function walkCodeFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'build' || entry === '.git') continue;
    const full = join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkCodeFiles(full, out);
    } else if (st.isFile() && CODE_EXT_RE.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRel(rootDir, absPath) {
  return relative(rootDir, absPath).replace(/\\/g, '/');
}

export function checkSecurityGuardrails(rootDir = process.cwd()) {
  const violations = [];
  const srcDir = join(rootDir, 'src');
  const apiDir = join(rootDir, 'server/src/api');
  const serverSrcDir = join(rootDir, 'server/src');

  const srcFiles = walkCodeFiles(srcDir);
  const viteTargets = [...srcFiles];
  for (const rel of ['.env.example', 'vite.config.ts', 'index.html']) {
    const abs = join(rootDir, rel);
    if (existsSync(abs)) viteTargets.push(abs);
  }

  for (const abs of viteTargets) {
    const rel = toPosixRel(rootDir, abs);
    const raw = readFileSync(abs, 'utf8');
    const isEnvFile = rel.endsWith('.env.example');
    const isHtmlFile = rel.endsWith('.html');
    const scanned = isEnvFile
      ? raw
          .split('\n')
          .map((l) => (l.trimStart().startsWith('#') ? '' : l))
          .join('\n')
      : isHtmlFile
        ? raw.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''))
        : stripCommentsPreservingLines(raw);
    const lines = scanned.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      VITE_SECRET_RE.lastIndex = 0;
      let match;
      while ((match = VITE_SECRET_RE.exec(line)) !== null) {
        const name = match[0];
        if (!ALLOWED_VITE_AUTH_ENV_VARS.has(name)) {
          violations.push({
            file: `${rel}:${i + 1}`,
            rule: `VITE_* secret/auth env var (${name})`,
            scope: 'security-guardrail',
          });
        }
      }
    }
  }

  for (const abs of srcFiles) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel) || ALLOWED_SRC_XSS_FILES.has(rel)) continue;
    const stripped = stripCommentsPreservingLines(readFileSync(abs, 'utf8'));
    const lines = stripped.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      for (const rule of XSS_SINK_RULES) {
        if (rule.pattern.test(line)) {
          violations.push({
            file: `${rel}:${i + 1}`,
            rule: `raw HTML/XSS or dynamic code sink (${rule.label})`,
            scope: 'security-guardrail',
          });
        }
      }
    }
  }

  for (const abs of walkCodeFiles(apiDir)) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel)) continue;
    const stripped = stripCommentsPreservingLines(readFileSync(abs, 'utf8'));
    for (const rule of API_DIRECT_STORAGE_RULES) {
      const match = rule.pattern.exec(stripped);
      if (match) {
        violations.push({
          file: `${rel}:${lineNumberAt(stripped, match.index)}`,
          rule: rule.label,
          scope: 'security-guardrail',
        });
      }
    }
  }

  const serverFiles = walkCodeFiles(serverSrcDir);
  for (const abs of serverFiles) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel) || ALLOWED_SQL_TEMPLATE_FILES.has(rel)) continue;
    scanFileSqlAst(readFileSync(abs, 'utf8'), rel, violations);
  }

  return {
    violations,
    counts: {
      viteTargetsScanned: viteTargets.length,
      srcFilesScanned: srcFiles.length,
      serverFilesScanned: serverFiles.length,
      xssAllowlisted: ALLOWED_SRC_XSS_FILES.size,
      sqlAllowlisted: ALLOWED_SQL_TEMPLATE_FILES.size,
    },
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { violations, counts } = checkSecurityGuardrails();
  if (violations.length > 0) {
    console.error('Security guardrails check failed:');
    for (const v of violations) {
      console.error(`- [${v.scope}] ${v.file}: forbidden ${v.rule}`);
    }
    process.exit(1);
  }
  console.log(
    `Security guardrails check passed (viteTargets=${counts.viteTargetsScanned}, srcFiles=${counts.srcFilesScanned}, serverFiles=${counts.serverFilesScanned}, xssAllowlisted=${counts.xssAllowlisted}, sqlAllowlisted=${counts.sqlAllowlisted}).`,
  );
}
